#!/usr/bin/env python3
"""Apply liveness observations to canonical jobs idempotently."""
from __future__ import annotations
import argparse, json
from datetime import datetime, timezone
from pathlib import Path
from cross_id_reposts import reconcile
from job_liveness import (
    LIVENESS_EXPIRED_REASONS, NON_TARGET_RETENTION_DAYS, apply_observation,
    checks_both_sources, deletion_check_confirmed, in_scope, jid, needs_target_probe,
    parse_time, snapshot_coverage,
)
from logo_sources import validate_hint

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--jobs",required=True); ap.add_argument("--liveness",required=True); ap.add_argument("--output",required=True); ap.add_argument("--gone-confirm-hours",type=float,default=12); ap.add_argument("--delete-after-days",type=float,default=NON_TARGET_RETENTION_DAYS); args=ap.parse_args()
    doc=json.loads(Path(args.jobs).read_text(encoding="utf-8")); out=dict(doc) if isinstance(doc,dict) else {"jobs":doc}
    try: live=json.loads(Path(args.liveness).read_text(encoding="utf-8"))
    except (FileNotFoundError,json.JSONDecodeError):
        live = None
    legacy = isinstance(live, dict) and live.get("schemaVersion") == "1.0" and live.get("mode") == "cn-job-liveness"
    regional = isinstance(live, dict) and live.get("schemaVersion") == "1.1" and live.get("mode") == "job-liveness"
    if not (legacy or regional) or not isinstance(live.get("observations"), list):
        reconcile(out)
        Path(args.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n",encoding="utf-8"); return
    scope = ["CN"] if legacy else [x for x in live.get("scopeLocations", []) if x in {"CN", "HK", "SG"}]
    coverage = snapshot_coverage(out) if regional else None
    def eligible_scope(row):
        return any(in_scope(row, loc, coverage) for loc in scope)
    by={jid(row):row for row in out.get("jobs",[]) if isinstance(row,dict) and jid(row)}; stats={"open":0,"reactivated":0,"expired_closed":0,"expired_not_accepting":0,"expired_gone":0,"pending":0,"unknown":0,"skipped_out_of_scope":0,"reposts":0,"stale_observations":0}
    for obs in live["observations"]:
        row=by.get(str(obs.get("jobId") or "")) or by.get(jid(obs)); result=obs.get("result")
        # A page checked after a full-list closure may prove the role reopened.
        # This exception never puts old snapshot closures in the cleanup queue.
        verified_reopen = bool(row and regional and "SG" in scope and result == "open"
                               and checks_both_sources(row) and row.get("jobStatus") == "expired"
                               and row.get("expiredReason") == "missing_from_full_company_snapshot"
                               and parse_time(row.get("expiredAt")))
        if not row or not (eligible_scope(row) or verified_reopen):
            stats["skipped_out_of_scope"] += 1
            continue
        fallback = needs_target_probe(row, coverage)
        if fallback:
            # This pass may have been collected before a newer RSS merge.
            checked = parse_time(obs.get("checkedAt"))
            evidence = [parse_time(row.get(field)) for field in
                        ("rssObservedAt", "observedAt", "lastSeenAt", "liveVerifiedAt", "expiredAt", "liveCheckedAt")]
            if not checked or any(t and t >= checked for t in evidence):
                stats["stale_observations"] += 1
                continue
            if result not in {"open", "gone", "closed", "unknown", "not_accepting"}:
                continue
            # Two misses must not straddle a positive listing or RSS observation.
            miss = parse_time(row.get("liveFirstMissAt"))
            if miss and any(t and t >= miss for t in evidence[:4]):
                row.pop("liveFirstMissAt", None)
                row["liveMissCount"] = 0
        before=row.get("jobStatus"); old_push=row.get("pushTime"); old_check=row.get("liveCheckedAt")
        apply_observation(row,result,obs.get("checkedAt"),args.gone_confirm_hours,obs.get("datePosted"),obs.get("dateSource"),args.delete_after_days,date_raw=obs.get("datePostedRaw"))
        if row.get("liveCheckedAt") == old_check:
            stats["stale_observations"] += 1
            continue
        if fallback and result == "open":
            if verified_reopen:
                row["jobStatus"] = "active"
                row.pop("expiredAt", None)
                row.pop("expiredReason", None)
            if not parse_time(row.get("missingSnapshotAt")) or checked >= parse_time(row["missingSnapshotAt"]):
                row.pop("missingSnapshotCount", None)
                row.pop("missingSnapshotAt", None)
        if fallback and before != "expired" and row.get("jobStatus") == "expired":
            row["fallbackExpiryAt"] = row["expiredAt"]
        if row.get("jobStatus") != "expired":
            row.pop("fallbackExpiryAt", None)
        hint=obs.get('companyLogoSource')
        if validate_hint(hint,row.get('company'),row.get('link')): row['companyLogoSource']=hint
        stats["reposts"] += int(row.get("pushTime") != old_push)
        if result=="open": stats["open"]+=1; stats["reactivated"]+=int(before=="expired" and row.get("jobStatus")=="active")
        elif result=="closed": stats["expired_closed"]+=int(row.get("expiredReason")=="linkedin_closed")
        elif result=="gone": stats["expired_gone"]+=int(row.get("expiredReason")=="linkedin_removed"); stats["pending"]+=int(row.get("expiredReason")!="linkedin_removed")
        elif result=="not_accepting": stats["expired_not_accepting"]+=int(row.get("expiredReason")=="linkedin_not_accepting"); stats["pending"]+=int(row.get("expiredReason")!="linkedin_not_accepting")
        else: stats["unknown"]+=1
    # A closed predecessor can still contribute its original posting day before
    # normal expired-job retention removes it.
    out["jobs"] = list(by.values())
    reconcile(out, live.get("observedAt"))
    now=datetime.now(timezone.utc); kept=[]; deleted=0
    for row in out["jobs"]:
        expired_at=parse_time(row.get("expiredAt"))
        eligible=(eligible_scope(row) and row.get("jobStatus")=="expired" and row.get("expiredReason") in LIVENESS_EXPIRED_REASONS and expired_at and (now-expired_at).total_seconds() >= args.delete_after_days*24*3600 and deletion_check_confirmed(row,now,args.delete_after_days))
        if eligible:
            deleted += 1
        else:
            kept.append(row)
    out["jobs"]=kept; out["count"]=len(kept); out["liveness"]={"observedAt":live.get("observedAt"),"scopeLocations":scope,"deleted_after_days":deleted,**stats}
    Path(args.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(out["liveness"],ensure_ascii=False))
if __name__ == "__main__": main()
