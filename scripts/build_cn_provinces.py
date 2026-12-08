"""Derive province outlines for the Citywalk map from its city boundaries.

Citywalk draws China as province shapes (land with hairline borders) and
uses prefecture outlines only for cities that carry roles. The province
shapes are the union of each province's prefecture polygons, so they share
the city data's exact coastline and projection; nothing is fetched.

Usage (dev tool, needs shapely):
    python scripts/build_cn_provinces.py            # rewrite the atlas
    python scripts/build_cn_provinces.py --check    # fail if out of date
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from functools import reduce
from pathlib import Path

from shapely.geometry import MultiPolygon, Polygon
from shapely.ops import unary_union

ATLAS = Path(__file__).resolve().parent.parent / "assets/maps/cn-cities.json"
# Adjacent prefectures meet on coordinates rounded to 0.1 units and leave
# slivers up to about a unit wide; grow, merge and shrink by the same amount
# to close them. Pinholes left inside a province are dropped below.
SEAM = 0.5
SIMPLIFY = 0.5
# Real enclaves are far larger; anything smaller is a seam artefact.
MIN_HOLE = 6.0


def rings(path: str) -> list[list[tuple[float, float]]]:
    out = []
    for part in re.findall(r"M[^M]*", path or ""):
        pts = [tuple(map(float, p.split(","))) for p in re.findall(r"-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?", part)]
        if len(pts) >= 3:
            out.append(pts)
    return out


def shape(path: str):
    """One city's area under the even-odd rule its paths are drawn with."""
    polys = [Polygon(r).buffer(0) for r in rings(path)]
    polys = [p for p in polys if not p.is_empty]
    return reduce(lambda a, b: a.symmetric_difference(b), polys) if polys else None


def to_path(geom) -> str:
    parts = []
    geoms = geom.geoms if isinstance(geom, MultiPolygon) else [geom]
    for poly in geoms:
        if poly.is_empty or poly.area < 0.05:
            continue
        holes = [r for r in poly.interiors if Polygon(r).area >= MIN_HOLE]
        for ring in [poly.exterior, *holes]:
            coords = list(ring.coords)[:-1]
            if len(coords) < 3:
                continue
            parts.append("M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in coords) + "Z")
    return "".join(parts)


def provinces(cities: list[dict], key: str) -> list[dict]:
    groups: dict[str, list] = {}
    for city in cities:
        geom = shape(city.get(key) or "")
        if geom is not None and not geom.is_empty:
            groups.setdefault(city["province"], []).append(geom)
    result = []
    for pid in sorted(groups):
        merged = unary_union([g.buffer(SEAM, join_style="mitre") for g in groups[pid]]).buffer(-SEAM, join_style="mitre")
        merged = merged.simplify(SIMPLIFY, preserve_topology=True)
        path = to_path(merged)
        if path:
            result.append({"id": pid, "path": path})
    return result


def build(atlas: dict) -> dict:
    out = dict(atlas)
    out["provinces"] = provinces(atlas["cities"], "path")
    out["insetProvinces"] = provinces(atlas["cities"], "inset")
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    atlas = json.loads(ATLAS.read_text(encoding="utf-8"))
    built = build({k: v for k, v in atlas.items() if k not in ("provinces", "insetProvinces")})
    text = json.dumps(built, ensure_ascii=False, separators=(",", ":")) + "\n"
    if args.check:
        if ATLAS.read_text(encoding="utf-8") != text:
            print("cn-cities.json province outlines are out of date", file=sys.stderr)
            return 1
        return 0
    ATLAS.write_text(text, encoding="utf-8")
    print(f"provinces={len(built['provinces'])} inset={len(built['insetProvinces'])} bytes={len(text.encode())}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
