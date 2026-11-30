#!/usr/bin/env python3
"""Read-only audit of canonical LinkedIn replacement changes between two git revisions."""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
from datetime import date
from difflib import SequenceMatcher
import json
import re
import subprocess
from pathlib import Path

from cross_id_reposts import linkedin_id, role_key
from posting_dates import posting_day


def from_git(revision, path):
    return json.loads(subprocess.check_output(["git", "show", f"{revision}:{path}"]))


def rows_by_id(doc):
    return {linkedin_id(x): x for x in doc.get("jobs", []) if isinstance(x, dict) and linkedin_id(x)}


def days_apart(old, new):
    closed = posting_day(old.get("expiredAt"))
    started = posting_day(new.get("firstSeen"))
    return (closed.toordinal() - started.toordinal()) if closed and started else None


def jd_text(row):
    value = row.get("descriptionText") or row.get("descriptionHtml") or row.get("description") or ""
    value = re.sub(r"<[^>]*>", " ", str(value))
    return " ".join(value.casefold().split())[:12000]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--before", required=True)
    ap.add_argument("--after", required=True)
    ap.add_argument("--output", type=Path, required=True)
    args = ap.parse_args()

    old, new = (from_git(ref, "jobs.json") for ref in (args.before, args.after))
    before = rows_by_id(old)
    after = rows_by_id(new)
    links_before = old.get("linkedinJobReplacements") or {}
    links_after = new.get("linkedinJobReplacements") or {}
    added = {k: v for k, v in links_after.items() if links_before.get(k) != v}
    old_superseded = set(old.get("supersededLinkedInIds", []))
    new_superseded = set(new.get("supersededLinkedInIds", []))
    events_old = from_git(args.before, "data/posting-events-ledger.json").get("events", [])
    events_new = from_git(args.after, "data/posting-events-ledger.json").get("events", [])
    event_key = lambda e: (e.get("jobId"), e.get("day"), e.get("region"), e.get("kind"))
    before_events = set(map(event_key, events_old))
    after_events = set(map(event_key, events_new))

    candidates = defaultdict(list)
    for job_id, row in before.items():
        key = role_key(row)
        if key is not None and row.get("jobStatus") == "expired" and posting_day(row.get("expiredAt")):
            candidates[key].append((job_id, row))

    offsets, companies, ambiguities, questionable, details = Counter(), Counter(), [], [], []
    final_targets_missing = []
    for predecessor, successor in sorted(added.items()):
        a = before.get(predecessor)
        cur = successor
        visited = set()
        while cur in links_after and cur not in visited:
            visited.add(cur)
            cur = links_after[cur]
        b = after.get(cur) or after.get(successor)
        if b is None:
            final_targets_missing.append((predecessor, successor, cur))
        off = days_apart(a, b) if a and b else None
        offsets[str(off) if off is not None else "unknown"] += 1
        company = (b or a or {}).get("company", "<not-retained>")
        companies[company] += 1
        matching = []
        if b:
            day = posting_day(b.get("firstSeen"))
            key = role_key(b)
            if day and key:
                matching = [job_id for job_id, r in candidates.get(key, [])
                            if job_id != cur and days_apart(r, b) is not None
                            and abs(days_apart(r, b)) <= 3]
        a_text, b_text = jd_text(a or {}), jd_text(b or {})
        similarity = (round(SequenceMatcher(None, a_text, b_text, autojunk=True).ratio(), 3)
                      if min(len(a_text), len(b_text)) >= 120 else None)
        record = dict(oldId=predecessor, newId=successor, terminalId=cur, company=company,
                      title=(b or a or {}).get("title", ""), city=(b or a or {}).get("city", ""),
                      oldStatus=(a or {}).get("jobStatus"),
                      oldClose=(a or {}).get("expiredAt"), newStart=(b or {}).get("firstSeen"),
                      offset=off, candidateCount=len(matching),
                      candidateIds=matching[:12], jdSimilarity=similarity)
        details.append(record)
        if len(matching) > 1:
            ambiguities.append(record)
        if similarity is not None and similarity < 0.3:
            questionable.append(record)
        if a and b and (role_key(a) != role_key(b) or off is None or abs(off) > 3):
            questionable.append(record)

    missing_event_ids = {e[0] for e in before_events - after_events}
    added_event_ids = {e[0] for e in after_events - before_events}
    removed_ids = set(before) - set(after)
    report = {
        "before": args.before, "after": args.after,
        "jobs": {"before": len(before), "after": len(after), "delta": len(after)-len(before),
                 "removedIds": len(removed_ids), "addedIds": len(set(after)-set(before)),
                 "removedSuperseded": len(removed_ids & new_superseded),
                 "removedNotSuperseded": len(removed_ids - new_superseded)},
        "replacements": {"before": len(links_before), "after": len(links_after),
                         "newOrChangedEdges": len(added),
                         "newSuperseded": len(new_superseded-old_superseded),
                         "offsets": dict(sorted(offsets.items())),
                         "topCompanies": companies.most_common(30),
                         "ambiguousMultipleCandidates": len(ambiguities),
                         "lowJdSimilarityOrOffsetMismatch": len({r['oldId'] for r in questionable}),
                         "danglingFinalTargets": final_targets_missing},
        "events": {"before": len(before_events), "after": len(after_events),
                   "net": len(after_events)-len(before_events),
                   "removed": len(before_events-after_events), "added": len(after_events-before_events),
                   "removedIds": len(missing_event_ids), "addedIds": len(added_event_ids)},
        "details": details,
        "ambiguous": ambiguities,
        "questionable": list({r["oldId"]:r for r in questionable}.values())
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print("AUDIT SUMMARY", json.dumps({k: v for k, v in report.items() if k not in ("details", "ambiguous", "questionable")}, ensure_ascii=False))
    print("AUDIT AMBIGUOUS", json.dumps(ambiguities[:30], ensure_ascii=False))
    print("AUDIT QUESTIONABLE", json.dumps(report["questionable"][:30], ensure_ascii=False))


if __name__ == "__main__":
    main()
