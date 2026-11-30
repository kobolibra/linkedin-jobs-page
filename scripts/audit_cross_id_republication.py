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

    # Compare each NEW edge to the direct successor at the time of the
    # publication, not the ultimate terminal ID. Multi-ID chains may span weeks.
    offsets, listing_offsets, validated_offsets, companies = Counter(), Counter(), Counter(), Counter()
    ambiguities, questionable, details = [], [], []
    final_targets_missing = []
    direct_missing = []
    for predecessor, successor in sorted(added.items()):
        old_row = before.get(predecessor)
        direct = before.get(successor) or after.get(successor)
        terminal_id = successor
        visited = set()
        while terminal_id in links_after and terminal_id not in visited:
            visited.add(terminal_id)
            terminal_id = links_after[terminal_id]
        terminal = after.get(terminal_id)
        if terminal is None:
            final_targets_missing.append((predecessor, successor, terminal_id))
        if direct is None:
            direct_missing.append((predecessor, successor, terminal_id))
        newer = direct or terminal
        # An already-consolidated successor represents a recruitment cycle
        # beginning at postDate, which may predate its current LinkedIn ID.
        original_start = (direct.get("crossIdRepost") or {}).get("postDate") if direct else None
        old_closed = posting_day((old_row or {}).get("expiredAt"))
        effective_day = posting_day(original_start or (direct or {}).get("firstSeen"))
        effective_offset = (old_closed.toordinal() - effective_day.toordinal()
                            if old_closed and effective_day else None)
        listing_offset = days_apart(old_row, direct) if old_row and direct else None
        # A direct successor may itself have been linked to another current ID
        # in this same replay; its original recruitment cycle can start weeks
        # earlier than its own listing firstSeen. Check that intermediate ID's
        # PRE-PUBLICATION cycle start, not just the terminal ID's start.
        bridge_ids = []
        validated_offset = effective_offset
        if old_closed and (effective_offset is None or abs(effective_offset) > 3):
            for intermediate_id, row in before.items():
                if (intermediate_id == predecessor or
                        links_after.get(intermediate_id) != successor or
                        (direct and role_key(row) != role_key(direct))):
                    continue
                intermediate_start = posting_day(
                    (row.get("crossIdRepost") or {}).get("postDate") or row.get("firstSeen"))
                if not intermediate_start:
                    continue
                candidate_offset = old_closed.toordinal() - intermediate_start.toordinal()
                if abs(candidate_offset) <= 3:
                    bridge_ids.append(intermediate_id)
                    validated_offset = candidate_offset
        offsets[str(effective_offset) if effective_offset is not None else "unknown"] += 1
        listing_offsets[str(listing_offset) if listing_offset is not None else "unknown"] += 1
        validated_offsets[str(validated_offset) if validated_offset is not None else "unknown"] += 1
        company = (newer or old_row or {}).get("company", "<not-retained>")
        companies[company] += 1
        # Count ALTERNATIVE closed predecessors that also qualify for exactly
        # this direct cycle. The actual selected predecessor is not an alternative.
        matching = []
        if direct and effective_day:
            key = role_key(direct)
            if key:
                matching = [job_id for job_id, row in candidates.get(key, [])
                            if job_id not in (predecessor, successor)
                            and posting_day(row.get("firstSeen"))
                            and posting_day(row["firstSeen"]) <= posting_day(direct["firstSeen"])
                            and posting_day(row.get("expiredAt"))
                            and abs(posting_day(row["expiredAt"]).toordinal()
                                    - effective_day.toordinal()) <= 3]
        old_text, new_text = jd_text(old_row or {}), jd_text(direct or {})
        similarity = (round(SequenceMatcher(None, old_text, new_text, autojunk=True).ratio(), 3)
                      if min(len(old_text), len(new_text)) >= 120 else None)
        mismatch = (old_row is not None and direct is not None and
                    role_key(old_row) != role_key(direct))
        out_of_window = validated_offset is None or abs(validated_offset) > 3
        record = dict(
            oldId=predecessor, newId=successor, terminalId=terminal_id,
            directSuccessorAvailable=direct is not None,
            company=company,
            title=(newer or old_row or {}).get("title", ""),
            city=(newer or old_row or {}).get("city", ""),
            oldStatus=(old_row or {}).get("jobStatus"),
            oldClose=(old_row or {}).get("expiredAt"),
            newOriginalCycleStart=original_start or (direct or {}).get("firstSeen"),
            directListingStart=(direct or {}).get("firstSeen"),
            effectiveOffset=effective_offset, directListingOffset=listing_offset,
            validatedOffset=validated_offset, viaIntermediateIds=bridge_ids,
            alternativePredecessorCount=len(matching), alternativePredecessorIds=matching[:15],
            jdSimilarity=similarity, roleKeyMismatch=bool(mismatch),
            outsideValidatedWindow=out_of_window)
        details.append(record)
        if matching:
            ambiguities.append(record)
        if (similarity is not None and similarity < 0.3) or mismatch or out_of_window:
            questionable.append(record)

    missing_event_ids = {e[0] for e in before_events - after_events}
    added_event_ids = {e[0] for e in after_events - before_events}
    removed_ids = set(before) - set(after)
    removed_event_jobs = {identity[3:] for identity in missing_event_ids
                          if identity.startswith("ln:")}
    removed_roots_from_deleted_ids = len(removed_event_jobs & removed_ids)
    removed_roots_of_retained_ids = len(removed_event_jobs - removed_ids)
    before_pending = sum(bool((row.get("crossIdRepost") or {}).get("pending"))
                         for row in before.values())
    after_pending = sum(bool((row.get("crossIdRepost") or {}).get("pending"))
                        for row in after.values())
    # Collapsed cohorts may include provisional links and roots that remain
    # present as a listing; do not equate ledger removals to deletions.
    report = {
        "before": args.before, "after": args.after,
        "jobs": {"before": len(before), "after": len(after), "delta": len(after)-len(before),
                 "removedIds": len(removed_ids), "addedIds": len(set(after)-set(before)),
                 "removedSuperseded": len(removed_ids & new_superseded),
                 "removedNotSuperseded": len(removed_ids - new_superseded)},
        "replacements": {"before": len(links_before), "after": len(links_after),
                         "newOrChangedEdges": len(added),
                         "newSuperseded": len(new_superseded-old_superseded),
                         "effectiveCycleStartOffsets": dict(sorted(offsets.items())),
                         "directListingStartOffsets": dict(sorted(listing_offsets.items())),
                         "validatedCycleStartOffsets": dict(sorted(validated_offsets.items())),
                         "bridgedViaPreexistingCycle": sum(bool(r["viaIntermediateIds"]) for r in details),
                         "outOfWindowAfterBridge": sum(r["outsideValidatedWindow"] for r in details),
                         "directSuccessorUnavailable": len(direct_missing),
                         "topCompanies": companies.most_common(30),
                         "ambiguousAlternativePredecessors": len(ambiguities),
                         "lowJdSimilarityOrValidatedOffsetMismatch": len(questionable),
                         "lowJdSimilarity": sum(r["jdSimilarity"] is not None and r["jdSimilarity"] < 0.3 for r in details),
                         "ambiguousWithLowJdSimilarity": sum(r["alternativePredecessorCount"] > 0 and
                                                             r["jdSimilarity"] is not None and
                                                             r["jdSimilarity"] < 0.3 for r in details),
                         "danglingFinalTargets": final_targets_missing},
        "events": {"before": len(before_events), "after": len(after_events),
                   "net": len(after_events)-len(before_events),
                   "removed": len(before_events-after_events), "added": len(after_events-before_events),
                   "removedIds": len(missing_event_ids), "addedIds": len(added_event_ids),
                   "removedRootsFromRemovedJobs": removed_roots_from_deleted_ids,
                   "removedRootsWithRetainedJobs": removed_roots_of_retained_ids,
                   "pendingRowsBefore": before_pending, "pendingRowsAfter": after_pending},
        "details": details,
        "ambiguous": ambiguities,
        "questionable": list({r["oldId"]:r for r in questionable}.values())
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print("AUDIT SUMMARY", json.dumps({k: v for k, v in report.items() if k not in ("details", "ambiguous", "questionable")}, ensure_ascii=False))
    print("AUDIT AMBIGUOUS", json.dumps(ambiguities[:30], ensure_ascii=False))
    print("AUDIT QUESTIONABLE", json.dumps(report["questionable"][:30], ensure_ascii=False))
    print("AUDIT ROOT CHANGES", json.dumps(sorted(missing_event_ids - {'ln:'+k for k in removed_ids})[:35], ensure_ascii=False))

    # Effective-offset anomalies can arise from an intermediate fresh chain
    # connected earlier in this batch. Print all candidate bridging links so
    # a reviewer can distinguish a legitimate multi-hop chain from a bad link.
    bridges = []
    for item in details:
        if not item["viaIntermediateIds"] and not item["outsideValidatedWindow"]:
            continue
        old_row = before.get(item["oldId"])
        direct = before.get(item["newId"])
        incoming_start = posting_day((direct or {}).get("firstSeen"))
        old_close = posting_day((old_row or {}).get("expiredAt"))
        alternatives = []
        for id, row in before.items():
            if not direct or id == item["oldId"] or role_key(row) != role_key(direct):
                continue
            ended = posting_day(row.get("expiredAt"))
            started = posting_day(row.get("firstSeen"))
            if row.get("jobStatus") == "expired" and ended and started and incoming_start:
                if abs(ended.toordinal() - incoming_start.toordinal()) <= 3:
                    alternatives.append({"id": id, "start": row.get("firstSeen"),
                                         "close": row.get("expiredAt"),
                                         "oldCloseToStart": (old_close.toordinal() - started.toordinal()) if old_close else None,
                                         "replacement": links_after.get(id),
                                         "beforeLineage": row.get("crossIdRepost"),
                                         "oldCloseToPriorCycleStart": (
                                             old_close.toordinal() - posting_day(
                                                 (row.get("crossIdRepost") or {}).get("postDate") or
                                                 row.get("firstSeen")).toordinal()
                                             if old_close and posting_day(
                                                 (row.get("crossIdRepost") or {}).get("postDate") or
                                                 row.get("firstSeen")) else None)})
        bridges.append({"old": item["oldId"], "new": item["newId"],
                        "oldClose": item["oldClose"],
                        "newStart": item["directListingStart"],
                        "newAfterLineage": (after.get(item["newId"]) or {}).get("crossIdRepost"),
                        "intermediateCandidates": alternatives[:30]})
    print("AUDIT OUTSIDE-WINDOW BRIDGES", json.dumps(bridges, ensure_ascii=False))
    # A validated replacement must be connected either directly or through
    # a previously confirmed intermediate cycle. Fail loudly in an audit run.
    invalid = [r for r in details if r["outsideValidatedWindow"] or r["roleKeyMismatch"]]
    if invalid or final_targets_missing:
        raise SystemExit(f"Cross-ID audit failed: {len(invalid)} invalid links, "
                         f"{len(final_targets_missing)} dangling terminal IDs")



if __name__ == "__main__":
    main()
