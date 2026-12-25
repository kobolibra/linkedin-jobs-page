"""Offline end-to-end checks for the executor's probe and the publisher."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import apply_liveness
import probe_job_liveness
from job_liveness import in_scope, select_regional_candidates, snapshot_coverage

STAMP = "2026-12-25T03:00:00Z"
QUERY = "standard chartered::SG"


def role(i, company="Standard Chartered Singapore", **values):
    return dict(sourceJobId=f"li-{500000000+i}", company=company,
                location="SG", firstSeen="2026-08-01", jobStatus="active") | values


def snapshot(jobs):
    return {"jobs": jobs, "jobspySnapshot": {"completeQueryTimes": {QUERY: STAMP}}}


class CoverageTests(unittest.TestCase):
    def test_only_uncovered_rows_and_never_old_closures(self):
        coverage = snapshot_coverage(snapshot([]))
        self.assertTrue(in_scope(role(1), "SG", coverage))
        self.assertTrue(in_scope(role(1,"Invesco"), "SG", coverage))
        self.assertTrue(in_scope(role(1,companyCanonical="standard chartered"), "SG", coverage))
        self.assertFalse(in_scope(role(1,"Standard Chartered"), "SG", coverage))
        self.assertFalse(in_scope(role(1), "CN", coverage))
        self.assertTrue(in_scope(role(1), "SG", snapshot_coverage({})))
        self.assertFalse(in_scope(role(1,"Invesco"), "SG", snapshot_coverage({})))
        self.assertFalse(in_scope(role(2,jobStatus="expired",expiredReason="linkedin_closed",
                                       expiredAt="2026-10-10"), "SG", coverage))

    def test_one_budget_and_priority_for_all_eligible_jobs(self):
        coverage = {QUERY, "standard chartered singapore::SG"}
        ordinary = [role(i, "Independent Co", liveCheckedAt="2026-12-20") for i in range(160)]
        extra = [role(200+i) for i in range(160)]
        def pick(rows):
            return select_regional_candidates(rows, ["CN","HK","SG"], now=STAMP,
                                              max_probes=150, coverage=coverage)
        self.assertEqual(pick(ordinary+extra),extra[:150])
        for row in extra[:150]:
            row["liveCheckedAt"] = STAMP
        self.assertEqual(pick(ordinary+extra),extra[150:]+ordinary[:140])
        self.assertEqual(pick(ordinary),ordinary[:150])

    def test_executor_and_publisher_agree_and_recheck_new_coverage(self):
        with tempfile.TemporaryDirectory() as tmp:
            jobs,live,out = [Path(tmp)/x for x in ("jobs","live","out")]
            doc = snapshot([role(1),role(2,"Standard Chartered",companyCanonical="standard chartered")])
            jobs.write_text(json.dumps(doc))
            session = Mock()
            session.get.return_value = Mock(status_code=404, text="")
            args = ["probe","--jobs",str(jobs),"--output",str(live),"--max-probes","150",
                    "--location","CN","--location","HK","--location","SG"]
            with patch.object(sys,"argv",args),patch.object(probe_job_liveness,"LinkedInSession",return_value=session):
                probe_job_liveness.main()
            data = json.loads(live.read_text())
            self.assertEqual(data["stats"]["targetProbesSelected"],1)
            self.assertEqual([r["jobId"] for r in data["observations"]],["500000001"])
            def apply(doc, time, result="gone"):
                jobs.write_text(json.dumps(doc))
                data["observations"][0].update(checkedAt=time,result=result)
                live.write_text(json.dumps(data))
                with patch.object(sys,"argv",["apply","--jobs",str(jobs),"--liveness",str(live),"--output",str(out)]):
                    apply_liveness.main()
                return json.loads(out.read_text())
            first = apply(doc,STAMP)
            self.assertEqual(first["jobs"][0]["jobStatus"],"active")
            self.assertEqual(first["jobs"][0]["liveMissCount"],1)
            self.assertEqual(apply(first,STAMP)["jobs"],first["jobs"])
            final = apply(first,"2026-12-25T16:00:00Z")
            self.assertEqual(final["jobs"][0]["jobStatus"],"expired")
            self.assertEqual(final["jobs"][1],doc["jobs"][1])
            self.assertEqual(final["jobs"][0]["firstSeen"],"2026-08-01")
            self.assertTrue(in_scope(final["jobs"][0],"SG",snapshot_coverage(final)))
            first["jobs"][0]["lastSeenAt"]="2026-12-25T05:00:00Z"
            after_positive=apply(first,"2026-12-25T16:00:00Z")
            self.assertEqual(after_positive["jobs"][0]["liveMissCount"],1)
            self.assertEqual(after_positive["jobs"][0]["jobStatus"],"active")
            closed = snapshot([role(3),role(1,jobStatus="expired",expiredAt="2026-12-25T06:00:00Z",
                               expiredReason="missing_from_full_company_snapshot",missingSnapshotCount=2)])
            self.assertEqual(apply(closed,STAMP,"open")["jobs"],closed["jobs"])
            reopened = apply(closed,"2026-12-25T16:00:00Z","open")["jobs"][1]
            self.assertEqual(reopened["jobStatus"],"active")
            self.assertNotIn("missingSnapshotCount",reopened)
            doc["jobs"][0]["rssObservedAt"]="2026-12-25T04:00:00Z"
            self.assertEqual(apply(doc,STAMP,"closed")["jobs"],doc["jobs"])
            doc["jobspySnapshot"]["completeQueryTimes"]["standard chartered singapore::SG"]=STAMP
            self.assertEqual(apply(doc,"2026-12-25T17:00:00Z","closed")["jobs"][0]["jobStatus"],"expired")
            doc["jobs"][0]["company"]="Invesco"
            doc["jobspySnapshot"]["completeQueryTimes"]["invesco::SG"]=STAMP
            self.assertEqual(apply(doc,"2026-12-25T17:00:00Z","closed")["jobs"],doc["jobs"])

    def test_sg_full_snapshot_discovers_roles_without_cross_closing_group_jobs(self):
        from combine_search_results import combine
        from fetch_linkedin_requests import main as fetch
        from reconcile_full_snapshots import reconcile
        from test_fetch_linkedin_requests import HTML
        from test_linkedin_http import response
        from types import SimpleNamespace
        name = "Standard Chartered Singapore"
        sg = HTML.replace("HSBC", name).replace("Hong Kong, Hong Kong SAR","Singapore")
        session = SimpleNamespace(headers={})
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "standard_chartered_singapore.json"
            argv = ["search","--company",name,"--location","China","--location","Hong Kong",
                    "--location","Singapore","--output",str(path)]
            with patch.object(sys,"argv",argv),patch("fetch_linkedin_requests.LinkedInSession",return_value=session),patch.object(
                    session,"get",create=True,side_effect=[response(200,text=sg),response(200,text=""),response(200,text="")]) as get:
                self.assertEqual(fetch(),0)
                for call in get.call_args_list:
                    params=call.kwargs["params"]
                    self.assertEqual((params["location"],params["f_C"]),("Singapore","102867016"))
            doc,ok,_=combine(tmp,"expanded")
            self.assertTrue(ok)
            self.assertEqual(set(doc["statusSummary"]),{name+"::SG"})
            self.assertEqual(len(doc["jobs"]),1)
            self.assertEqual(doc["jobs"][0]["companyCanonical"],name.lower())
            initial=snapshot([role(1),role(2,"Standard Chartered")])
            def at(day):
                stamp = f"2027-01-0{day}T02:00:00Z"
                return dict(doc,queryStartedAt={name+"::SG":stamp},
                            jobs=[dict(row,fetchedAt=stamp,jobspyFetchedAt=stamp) for row in doc["jobs"]])
            first=reconcile(initial,at(1),"2027-01-01T03:00:00Z")
            self.assertEqual(first["jobs"][0]["missingSnapshotCount"],1)
            self.assertTrue(in_scope(first["jobs"][0],"SG",snapshot_coverage(first)))
            self.assertEqual(len(first["jobs"]),3)
            for status in ("no-results-untrusted","partial@cap: 1 jobs","failed@start=0: HTTP 429"):
                failed=dict(at(2),statusSummary={name+"::SG":status},companies={name+"::SG":status})
                self.assertEqual(reconcile(first,failed,"2027-01-02T03:00:00Z")["jobs"][0]["jobStatus"],"active")
            second=reconcile(first,at(3),"2027-01-03T03:00:00Z")
            self.assertEqual(second["jobs"][0]["jobStatus"],"expired")
            self.assertEqual(second["jobs"][1],initial["jobs"][1])
