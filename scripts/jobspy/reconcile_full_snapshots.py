#!/usr/bin/env python3
"""Reconcile successful JobSpy company snapshots with the canonical jobs file.

Search/list discovery is deliberately full-snapshot based. Detail fields are not
re-fetched here: incoming rows only update listing metadata, while existing JD
fields remain untouched unless the detail pipeline supplied them beforehand.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from company_identity import normalize_company
from cross_id_reposts import linkedin_id, superseded_ids
from linkedin_ids import linkedin_job_id
from posting_dates import apply_posting_date, is_repost, posting_day, last_posted, source_date_unchanged


BEIJING_TZ = ZoneInfo("Asia/Shanghai")


def rows(doc):
    if isinstance(doc, list):
        return doc
    return doc.get("jobs", []) if isinstance(doc, dict) else []


def jid(item):
    raw = str(item.get("sourceJobId") or item.get("link") or "").strip()
    return linkedin_job_id(raw) or raw


def company_key(item):
    return str(item.get("companyCanonical") or item.get("requestedCompany") or item.get("company") or "").strip().casefold()


def location_key(item):
    value = str(item.get("location") or "").strip().casefold()
    if value in {"hk", "hong kong", "hong kong sar"}:
        return "HK"
    if value in {"sg", "singapore"}:
        return "SG"
    return "CN"


def company_location_key(company, location):
    return f"{str(company).strip().casefold()}::{str(location).strip().upper()}"


def now_iso(value=None):
    return value or datetime.now(timezone.utc).isoformat()


def timestamp(value):
    if not value:
        return None
    try:
        text = str(value).replace("Z", "+00:00")
        parsed = datetime.fromisoformat(text)
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def status_ok(status):
    return bool(re.fullmatch(r"ok: [1-9][0-9]* jobs?", str(status or "")))


def clear_miss(row):
    row.pop("missingSnapshotCount", None)
    row.pop("missingSnapshotAt", None)


def large_drop(previous, current):
    # A sudden contraction needs a new baseline before it can count against jobs.
    return previous - current >= 10 and current * 100 <= previous * 85


def recover_single_misses(doc, health):
    """Upgrade legacy snapshot closures once, using frozen publication evidence.

    The executor writes its health event just after latest.completed_at. Require
    a matching job run within 30s, and never infer from a missing or stale log.
    Only the most recent complete query per market can be a single miss.
    """
    previous = doc.get("jobspySnapshot", {})
    baseline = timestamp(previous.get("observedAt"))
    if not baseline or "completeCounts" in previous:
        return 0
    lag = timedelta(seconds=30)
    runs = []
    for run in health.get("runs", []):
        when = timestamp(run.get("observedAt"))
        if (when and when <= baseline + lag and run.get("task") == "jobs"
                and run.get("workflowStatus") == "success"):
            runs.append((when, run))
    if sum(when >= baseline for when, _ in runs) != 1:
        return 0
    history = defaultdict(list)
    for when, run in sorted(runs, key=lambda pair: pair[0]):
        for scope, status in run.get("queries", {}).items():
            if "::" in scope and status_ok(status):
                market = company_location_key(*scope.rsplit("::", 1))
                history[market].append((when, int(status.split()[1])))
    restored = 0
    for row in doc.get("jobs", []):
        if row.get("jobStatus") != "expired" or row.get("expiredReason") != "missing_from_full_company_snapshot":
            continue
        expiry = timestamp(row.get("expiredAt"))
        market = company_location_key(normalize_company(company_key(row)), location_key(row))
        observations = history.get(market, [])
        if not expiry or expiry > baseline or len(observations) < 2:
            continue
        (prior_time, prior), (when, size) = observations[-2:]
        if prior_time >= expiry or not expiry <= when <= expiry + lag:
            continue
        row["jobStatus"] = "active"
        row.pop("expiredAt")
        row.pop("expiredReason")
        clear_miss(row)
        first = timestamp(row.get("firstSeen"))
        if not large_drop(prior, size) and (not first or expiry >= first + timedelta(hours=24)):
            row.update(missingSnapshotCount=1, missingSnapshotAt=expiry.isoformat())
        restored += 1
    previous.update(completeCounts={k: v[-1][1] for k, v in history.items()},
                    recoveredSingleMisses=restored)
    return restored


def query_observation_times(snapshot, incoming, completed):
    """Absence is only evidence as of this company/region query's start.

    Old immutable snapshots have row timestamps but no query metadata. Their
    earliest row observation is a conservative compatibility boundary. Explicit
    but invalid/missing metadata is never replaced by the later run completion.
    """
    result = {}
    for item in incoming:
        key = company_location_key(company_key(item), location_key(item))
        when = timestamp(item.get('jobspyFetchedAt') or item.get('fetchedAt'))
        if when and when <= completed:
            result[key] = min(result.get(key, when), when)
    row_times = dict(result)
    if isinstance(snapshot,dict) and 'queryStartedAt' in snapshot:
        starts = snapshot['queryStartedAt']
        keys = set(snapshot.get('statusSummary', {})) | set(snapshot.get('companies', {}))
        explicit = {}
        for raw in keys:
            key = company_location_key(*str(raw).rsplit('::',1)) if '::' in str(raw) else company_location_key(raw,'CN')
            when = timestamp(starts.get(raw)) if isinstance(starts,dict) else None
            # A claimed start later than one of its rows is contradictory too.
            boundary = when if when and when <= row_times.get(key,completed) else None
            if key in explicit and explicit[key] != boundary:
                boundary = None
            explicit[key] = boundary
        result.update(explicit)
    return result



def reconcile(existing_doc, snapshot_doc, observed_at=None):
    existing = [dict(x) for x in rows(existing_doc) if isinstance(x, dict)]
    superseded = superseded_ids(existing_doc)
    incoming = [dict(x) for x in rows(snapshot_doc)]
    observed_at = now_iso(observed_at)
    observed_time = timestamp(observed_at)
    if observed_time is None:
        raise ValueError("snapshot observed_at must be a valid timestamp")
    # The existing executor marker is rounded down to whole seconds. A row
    # fetched within that final second is not a future observation.
    completed_through = observed_time if re.search(r'[T ]\d{2}:\d{2}:\d{2}[.,]\d+',str(observed_at)) else observed_time + timedelta(microseconds=999999)
    previous_snapshot = existing_doc.get("jobspySnapshot", {}) if isinstance(existing_doc, dict) else {}
    previous_time = timestamp(previous_snapshot.get("observedAt"))
    # RSS merges can run several times against one immutable JobSpy snapshot.
    # Replaying it must not undo discoveries or status changes made afterwards.
    if previous_time and observed_time <= previous_time:
        return {**existing_doc, "jobs": existing}
    by_id = {jid(x): x for x in existing if jid(x)}
    query_times = query_observation_times(snapshot_doc, incoming, completed_through)
    reactivated = 0
    protected_ids = set()
    scope_locations = {
        str(x).strip().upper()
        for x in (snapshot_doc.get("scopeLocations", ["CN"]) if isinstance(snapshot_doc, dict) else ["CN"])
    }
    snapshot_ids = {jid(x) for x in incoming if jid(x) and location_key(x) in scope_locations}
    successful = {
        company_location_key(*str(k).rsplit("::", 1)) if "::" in str(k) else company_location_key(k, "CN"): v
        for k, v in (snapshot_doc.get("statusSummary", {}) if isinstance(snapshot_doc, dict) else {}).items()
        if status_ok(v)
    }
    # A company must be explicitly successful. Missing status is not safe enough
    # to expire anything (protects against partial artifact downloads).
    observed_companies = {
        company_location_key(*str(k).rsplit("::", 1)) if "::" in str(k) else company_location_key(k, "CN")
        for k, value in (snapshot_doc.get("companies", {}) if isinstance(snapshot_doc, dict) else {}).items()
        if value == snapshot_doc.get("statusSummary", {}).get(k) and status_ok(value)
    }
    for item in incoming:
        key = jid(item)
        if not key or linkedin_id(item) in superseded or location_key(item) not in scope_locations:
            continue
        old = by_id.get(key, {})
        query_key = company_location_key(company_key(item),location_key(item))
        raw_time = item.get('jobspyFetchedAt') or item.get('fetchedAt')
        item_time = timestamp(raw_time) if raw_time else query_times.get(query_key,observed_time)
        # Run completion follows detail/liveness work; it is not a listing
        # observation. Never let an older row undo newer RSS/probe evidence.
        if item_time is None or item_time > completed_through or any((when := timestamp(old.get(field))) and when > item_time
               for field in ("lastSeenAt", "rssObservedAt", "liveVerifiedAt", "expiredAt")):
            protected_ids.add(key)
            continue
        miss = timestamp(old.get("missingSnapshotAt"))
        if miss and item_time <= miss:
            protected_ids.add(key)
            continue
        if old.get("jobStatus") == "expired":
            reactivated += 1
        merged = dict(old)
        # Listing fields are refreshed every run; detail fields are only present
        # for the incremental detail candidates and otherwise remain untouched.
        for field in ("title", "link", "company", "companyCanonical", "requestedCompany",
                      "location", "locationRaw", "source",
                      "sourceSite", "dataSources", "jobspyFetchedAt", "fetchedAt",
                      "jobspyFirstSeen", "companyLogoSource"):
            if item.get(field) not in (None, ""):
                merged[field] = item[field]
        # JD and city enrichment remain a CN-only pipeline. Preserve any
        # existing HK/SG values and never let a lifecycle-only row add them.
        if location_key(item) == "CN":
            for field in ("city", "descriptionText", "descriptionHtml", "detailStatus",
                          "detailFetchedAt", "detailError", "jdChangeStatus", "jdCheckedAt",
                          "jdChangedAt", "jdDiffHtml", "jdDiffPreviousText", "jdDiffCurrentText"):
                if item.get(field) not in (None, ""):
                    merged[field] = item[field]
        if location_key(item) == "CN" and item.get("detailStatus") == "ok":
            merged.pop("detailError", None)
        if location_key(item) == "CN" and item.get("jdChangeStatus") == "unchanged":
            for field in ("jdChangedAt", "jdDiffHtml", "jdDiffPreviousText", "jdDiffCurrentText"):
                merged.pop(field, None)
        # JobSpy is a lifecycle/status observer, not the feed that defines when
        # a job was pushed to the site.  Never let a snapshot row carrying an
        # incidental pushTime/firstSeen overwrite the canonical existing values.
        for field in ("pushTime", "firstSeen"):
            if old.get(field) not in (None, ""):
                merged[field] = old[field]
        merged["dataSources"] = list(dict.fromkeys(
            list(old.get("dataSources") or [])
            + list(item.get("dataSources") or [])
            + (["jobspy"] if item.get("source") == "jobspy-requests" else [])
        ))
        merged["sourceJobId"] = item.get("sourceJobId") or old.get("sourceJobId") or f"li-{key}"
        # CN/HK/SG share the same source-date advancement test. A delayed
        # observation still proves a repost; repeated dates do not reset time.
        raw_posted = item.get("linkedinPostedRaw")
        # Never treat a date-only UTC/source calendar reinterpreted as local as a repost.
        source_unchanged = bool(old and raw_posted and source_date_unchanged(old, raw_posted))
        repost = bool(old) and not source_unchanged and is_repost(old, item.get("datePosted"), observed_at)
        if not old.get("pushTime"):
            merged["pushTime"] = observed_at
        previous = last_posted(old)
        if previous:
            merged["postingLastDate"] = previous.isoformat()
        elif old:
            merged.pop("datePosted", None)
        if not source_unchanged:
            apply_posting_date(merged, item.get("datePosted"), observed_at, "linkedin-search")
        if not source_unchanged and posting_day(item.get("datePosted")) and posting_day(item["datePosted"]) <= posting_day(observed_at):
            merged["datePosted"] = item["datePosted"]
        # Persist evidence only for newly seen rows or genuine source-date advances.
        # Never rewrite a legacy canonical posting day during the transition.
        if not old or not source_unchanged:
            for field in ("linkedinPostedRaw", "linkedinPostedRelative", "linkedinPostedDateSource"):
                if item.get(field) not in (None, ""):
                    merged[field] = item[field]
        elif raw_posted and not old.get("linkedinPostedRaw"):
            merged["linkedinPostedRaw"] = raw_posted
        if item.get("datePosted"):
            merged["jobspyRepost"] = repost
        watermark = last_posted(merged)
        if watermark:
            merged["jobspyLastPosted"] = watermark.isoformat()
        if not old.get("firstSeen"):
            merged["firstSeen"] = item.get("jobspyFirstSeen") or item.get("datePosted") or observed_at

        # Partial listings are positive evidence too. An old retained prefix
        # must not clear a newer miss or undo a later closure.
        clear_miss(merged)
        merged["jobStatus"] = "active"
        merged["lastSeenAt"] = item_time.isoformat()
        merged.pop("expiredAt", None)
        merged.pop("expiredReason", None)
        by_id[key] = merged

    # Require a nonempty, internally consistent query for each employer/market.
    # Failures and stitched retries contribute presence only, never absence.
    distinct = defaultdict(set)
    for row in incoming:
        if jid(row):
            distinct[company_location_key(company_key(row), location_key(row))].add(jid(row))
    counts = dict(previous_snapshot.get("completeCounts", {}))
    boundaries = dict(previous_snapshot.get("completeQueryTimes", {}))
    eligible, held = {}, {}
    for scope, status in successful.items():
        cutoff = query_times.get(scope, observed_time)
        if scope not in observed_companies or scope.rsplit("::", 1)[1] not in scope_locations:
            continue
        size = len(distinct[scope])
        if not cutoff or size != int(status.split()[1]):
            held[scope] = "invalid time or count"
            continue
        last_query = timestamp(boundaries.get(scope))
        if last_query and cutoff <= last_query:
            held[scope] = "repeated or stale query"
            continue
        boundaries[scope] = cutoff.isoformat()
        prior = counts.get(scope, size)
        counts[scope] = size
        if large_drop(prior, size):
            held[scope] = f"volume drop {prior} to {size}"
            continue
        eligible[scope] = cutoff

    expired = pending = 0
    for key, item in by_id.items():
        if key in protected_ids or key in snapshot_ids or item.get("jobStatus") == "expired":
            continue
        scope = company_location_key(company_key(item), location_key(item))
        cutoff = eligible.get(scope)
        if cutoff is None:
            continue
        first = timestamp(item.get("firstSeen"))
        if first and cutoff < first + timedelta(hours=24):
            continue
        presence = [timestamp(item.get(field)) for field in (
            "rssObservedAt", "observedAt", "lastSeenAt", "liveVerifiedAt", "firstSeen",
        )]
        latest = max((t for t in presence if t), default=None)
        miss = timestamp(item.get("missingSnapshotAt"))
        if latest and miss and latest >= miss:
            clear_miss(item)
            miss = None
        if (latest and latest >= cutoff) or (miss and miss >= cutoff):
            continue
        if not miss or item.get("missingSnapshotCount") != 1:
            item.update(jobStatus="active", missingSnapshotCount=1, missingSnapshotAt=cutoff.isoformat())
            pending += 1
            continue
        item.update(jobStatus="expired", expiredAt=observed_at,
                    expiredReason="missing_from_full_company_snapshot", missingSnapshotCount=2)
        expired += 1

    result = existing_doc if isinstance(existing_doc, dict) else None
    if result is None:
        result = {"schemaVersion": "2.0", "jobs": list(by_id.values())}
    else:
        result = dict(result)
        result["jobs"] = list(by_id.values())
    result["count"] = len(result["jobs"])
    result["jobStatusUpdatedAt"] = observed_at
    result["jobspySnapshot"] = {
        "mode": "full-company-snapshot",
        "observedAt": observed_at,
        "successfulCompanies": sorted(eligible),
        "completeCounts": counts,
        "completeQueryTimes": boundaries,
        "heldQueries": held,
        "newPending": pending,
        "incoming": len(snapshot_ids),
        "scopeLocations": sorted(scope_locations),
        "expired": expired,
        "reactivated": reactivated,
        "queryStartedAt": {key: when.isoformat() if when else None for key,when in sorted(query_times.items())},
    }
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--existing", type=Path, required=True)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--observed-at")
    parser.add_argument("--health", type=Path)
    args = parser.parse_args()
    existing = json.loads(args.existing.read_text(encoding="utf-8"))
    snapshot = json.loads(args.snapshot.read_text(encoding="utf-8"))
    recovery = args.health
    if isinstance(existing, dict) and recovery and recovery.is_file():
        restored = recover_single_misses(existing, json.loads(recovery.read_text(encoding="utf-8")))
        if restored:
            print(f"Recovered {restored} audited single-miss jobs pending confirmation")
    result = reconcile(existing, snapshot, args.observed_at)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["jobspySnapshot"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()


