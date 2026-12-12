import unittest
from copy import deepcopy
from reconcile_full_snapshots import reconcile, recover_single_misses
from linkedin_ids import linkedin_job_id
from merge_n8n_incremental import merge_documents


class ReconcileTests(unittest.TestCase):
    def snapshot(self):
        return {
            "scopeLocations": ["CN"],
            "jobs": [{"sourceJobId": "li-100000001", "company": "Acme", "location": "CN"}],
            "statusSummary": {"Acme": "ok: 1 jobs"},
            "companies": {"Acme": "ok: 1 jobs"},
        }

    def test_independent_queries_only_and_partial_presence_resets(self):
        doc = {"jobs":[{"sourceJobId":"li-100000002", "company":"Acme", "jobStatus":"active"}]}
        snap = self.snapshot()
        snap["queryStartedAt"] = {"Acme":"2026-09-10T00:00:00Z"}
        doc = reconcile(doc, snap, "2026-09-10T01:00:00Z")
        doc = reconcile(doc, snap, "2026-09-10T02:00:00Z")
        for hour, status in enumerate(("failed@start=0", "partial@resumed-end: 1 jobs",
                                       "ok: 2 jobs", "empty"), 3):
            snap["statusSummary"]["Acme"] = status
            snap["queryStartedAt"]["Acme"] = f"2026-09-10T{hour:02}:00:00Z"
            doc = reconcile(doc, snap, f"2026-09-10T{hour:02}:01:00Z")
            self.assertEqual(doc["jobs"][0]["missingSnapshotCount"], 1)
            self.assertEqual(doc["jobs"][0]["jobStatus"], "active")
        confirmed = reconcile(doc, self.snapshot(), "2026-09-10T07:00:00Z")
        self.assertEqual(confirmed["jobs"][0]["jobStatus"], "expired")
        snap = self.snapshot()
        snap["statusSummary"]["Acme"] = "partial@cap: 2 jobs"
        snap["jobs"].append({"sourceJobId":"li-100000002","company":"Acme"})
        for baseline in (doc, confirmed):
            seen = reconcile(baseline, snap, "2026-09-10T08:00:00Z")
            self.assertNotIn("missingSnapshotAt", seen["jobs"][0])
            self.assertEqual(seen["jobs"][0]["jobStatus"], "active")

    def test_grace_and_rss_watermark(self):
        row = {"sourceJobId":"li-100000002", "company":"Acme", "jobStatus":"active",
               "firstSeen":"2026-09-09T12:00:00Z"}
        doc = reconcile({"jobs":[row]}, self.snapshot(), "2026-09-10T01:00:00Z")
        self.assertNotIn("missingSnapshotAt", doc["jobs"][0])
        doc = reconcile(doc, self.snapshot(), "2026-09-10T13:00:00Z")
        for hour, expected in ((12,1),(14,None)):
            batch = {"generatedAt":f"2026-09-10T{hour}:00:00Z","jobs":[row]}
            merged = merge_documents(doc,batch)
            self.assertEqual(merged["jobs"][0].get("missingSnapshotCount"),expected)

    def test_abrupt_drop_and_recovery_are_idempotent(self):
        doc = {"jobspySnapshot":{"observedAt":"2026-09-09T00:00:00Z"},
               "jobs":[{"sourceJobId":"li-100000002","company":"Acme","jobStatus":"expired",
                        "expiredAt":"2026-09-08","expiredReason":"missing_from_full_company_snapshot"},
                       {"sourceJobId":"li-100000003","company":"Acme","jobStatus":"expired",
                        "expiredAt":"2026-09-08","expiredReason":"linkedin_closed"}]}
        evidence = {"runs":[{"task":"jobs","observedAt":date,"workflowStatus":"success",
                             "queries":{"Acme::CN":status}} for date,status in (
            ("2026-09-07T00:00:02Z","ok: 425 jobs"),
            ("2026-09-08T00:00:02Z","ok: 348 jobs"),
            ("2026-09-09T00:00:02Z","partial@resumed-end: 386 jobs"))]}
        self.assertEqual(recover_single_misses(doc,{"runs":evidence["runs"][:-1]}),0)
        self.assertEqual(recover_single_misses(doc,evidence),1)
        self.assertEqual(recover_single_misses(doc,evidence),0)
        self.assertNotIn("missingSnapshotAt",doc["jobs"][0])
        self.assertEqual(doc["jobs"][1]["jobStatus"],"expired")
        doc = reconcile(doc,self.snapshot(),"2026-09-10T00:00:00Z")
        self.assertIn("acme::CN",doc["jobspySnapshot"]["heldQueries"])
        self.assertNotIn("missingSnapshotAt",doc["jobs"][0])
        doc = reconcile(doc,self.snapshot(),"2026-09-10T06:00:00Z")
        self.assertEqual(doc["jobs"][0]["missingSnapshotCount"],1)

    def test_all_employers_hk_sg_remain_lifecycle_only_even_with_detail_payload(self):
        items = [
            {"sourceJobId":"li-400000001","company":"State Street","requestedCompany":"State Street",
             "companyCanonical":"state street","location":"HK","fetchedAt":"2026-11-19T01:00:00Z",
             "descriptionHtml":"<p>HK JD</p>","detailStatus":"ok"},
            {"sourceJobId":"li-400000002","company":"State Street","requestedCompany":"State Street",
             "companyCanonical":"state street","location":"SG","fetchedAt":"2026-11-19T01:00:00Z",
             "descriptionHtml":"<p>SG JD</p>","detailStatus":"ok"},
            {"sourceJobId":"li-400000003","company":"Other","requestedCompany":"Other",
             "companyCanonical":"other","location":"HK","fetchedAt":"2026-11-19T01:00:00Z",
             "descriptionHtml":"<p>Not allowed</p>","detailStatus":"ok"},
        ]
        snapshot={"scopeLocations":["HK","SG"],"jobs":items,"statusSummary":{
            "State Street::HK":"ok: 1 jobs","State Street::SG":"ok: 1 jobs","Other::HK":"ok: 1 jobs"}}
        result=reconcile({"jobs":[]},snapshot,"2026-11-19T02:00:00Z")
        found={x["sourceJobId"]:x for x in result["jobs"]}
        self.assertNotIn("descriptionHtml", found["li-400000001"])
        self.assertNotIn("descriptionHtml", found["li-400000002"])
        self.assertNotIn("descriptionHtml",found["li-400000003"])

    def test_repeated_snapshot_cannot_expire_later_rss_discovery(self):
        snapshot = self.snapshot()
        baseline = reconcile({"jobs": []}, snapshot, "2026-09-21T03:36:04Z")
        batch = {"generatedAt": "2026-09-21T10:02:26.605Z", "jobs": [{
            "sourceJobId": "li-100000002", "company": "Acme", "location": "CN",
            "firstSeen": "2026-09-01", "descriptionHtml": "<p>Current JD</p>",
        }]}
        baseline = merge_documents(baseline, batch)
        before = deepcopy(baseline)
        repeated = reconcile(baseline, snapshot, "2026-09-21T03:36:04+00:00")
        self.assertEqual(repeated, before)
        final = merge_documents(repeated, {"generatedAt": "2026-09-21T16:20:18Z", "jobs": []})
        self.assertEqual(final["jobs"][1]["jobStatus"], "active")
        self.assertEqual(baseline, before)

    def test_new_snapshot_cannot_expire_even_newer_presence(self):
        baseline = reconcile({"jobs": []}, self.snapshot(), "2026-09-21T00:00:00Z")
        baseline = merge_documents(baseline, {"generatedAt": "2026-09-21T10:00:00Z", "jobs": [{
            "sourceJobId": "li-100000002", "company": "Acme", "location": "CN", "firstSeen": "2026-09-01",
        }]})
        protected = reconcile(baseline, self.snapshot(), "2026-09-21T06:00:00Z")
        self.assertEqual(protected["jobs"][1]["jobStatus"], "active")
        # A genuinely later successful observation may expire it normally.
        fresh = reconcile(protected, self.snapshot(), "2026-09-21T12:00:00Z")
        self.assertEqual(fresh["jobs"][1]["jobStatus"], "active")
        self.assertEqual(fresh["jobs"][1]["missingSnapshotCount"], 1)
        fresh = reconcile(fresh, self.snapshot(), "2026-09-21T18:00:00Z")
        self.assertEqual(fresh["jobs"][1]["jobStatus"], "expired")
        self.assertEqual(fresh["jobs"][1]["expiredAt"], "2026-09-21T18:00:00Z")

    def test_legacy_presence_timestamps_protect_newer_jobs(self):
        for field in ("observedAt", "lastSeenAt", "liveVerifiedAt", "firstSeen"):
            with self.subTest(field=field):
                baseline = {"jobs": [{"sourceJobId": "li-100000002", "company": "Acme", "jobStatus": "active", field: "2026-09-21T10:00:00Z"}]}
                result = reconcile(baseline, self.snapshot(), "2026-09-21T03:36:04Z")
                self.assertEqual(result["jobs"][0]["jobStatus"], "active")

    def test_older_snapshot_cannot_reactivate_or_overwrite_current_job(self):
        baseline = reconcile({"jobs": []}, self.snapshot(), "2026-09-21T12:00:00Z")
        baseline["jobs"][0].update(jobStatus="expired", expiredAt="2026-09-21T13:00:00Z", title="Current title", descriptionHtml="<p>Current JD</p>")
        old_snapshot = self.snapshot()
        old_snapshot["jobs"][0].update(title="Old title", descriptionHtml="<p>Old JD</p>")
        self.assertEqual(reconcile(baseline, old_snapshot, "2026-09-21T06:00:00Z"), baseline)

    def test_invalid_snapshot_time_fails_before_changing_records(self):
        baseline = {"jobs": [{"sourceJobId": "li-100000002", "company": "Acme", "jobStatus": "active"}]}
        with self.assertRaises(ValueError):
            reconcile(baseline, self.snapshot(), "invalid")
        self.assertEqual(baseline["jobs"][0]["jobStatus"], "active")

    def test_slug_numbers_use_final_linkedin_job_id(self):
        source = "li-international-private-bank-investor-210740045-at-jpmorganchase-4468639951"
        link = "https://hk.linkedin.com/jobs/view/international-private-bank-investor-210740045-at-jpmorganchase-4468639951?position=4"
        self.assertEqual(linkedin_job_id(source), "4468639951")
        self.assertEqual(linkedin_job_id(link), "4468639951")

    def test_reconcile_matches_slug_source_id_to_url_id(self):
        existing = {"jobs": [{
            "sourceJobId": "li-title-210740045-at-company-4468639951",
            "link": "https://hk.linkedin.com/jobs/view/title-210740045-at-company-4468639951",
            "company": "Acme", "companyCanonical": "acme", "location": "HK",
            "jobStatus": "active",
        }]}
        snapshot = {
            "scopeLocations": ["HK"],
            "jobs": [{
                "sourceJobId": "li-title-210740045-at-company-4468639951",
                "link": "https://hk.linkedin.com/jobs/view/title-210740045-at-company-4468639951",
                "title": "Updated", "company": "Acme", "companyCanonical": "acme", "location": "HK",
            }],
            "statusSummary": {"acme::HK": "ok: 1 jobs"},
            "companies": {"acme::HK": "ok: 1 jobs"},
        }
        result = reconcile(existing, snapshot, "2026-09-23T00:00:00+00:00")
        self.assertEqual(len(result["jobs"]), 1)
        self.assertEqual(result["jobs"][0]["title"], "Updated")

    def test_expire_reactivate_and_preserve_detail(self):
        existing = {
            "jobs": [
                {"sourceJobId": "li-100000001", "company": "Acme", "companyCanonical": "acme", "title": "Old", "descriptionHtml": "<p>JD</p>", "jobStatus": "active"},
                {"sourceJobId": "li-100000002", "company": "Acme", "companyCanonical": "acme", "title": "Gone", "jobStatus": "active"},
                {"sourceJobId": "li-100000003", "company": "Blocked", "companyCanonical": "blocked", "title": "Keep", "jobStatus": "active"},
            ]
        }
        snapshot = {
            "jobs": [{"sourceJobId": "li-100000001", "company": "Acme", "companyCanonical": "acme", "title": "Old v2"}],
            "statusSummary": {"Acme": "ok: 1 jobs", "Blocked": "failed@start=0: HTTP 999"},
            "companies": {"Acme": "ok: 1 jobs", "Blocked": "failed@start=0: HTTP 999"},
        }
        result = reconcile(existing, snapshot, "2026-09-10T00:00:00+00:00")
        by_id = {x["sourceJobId"]: x for x in result["jobs"]}
        self.assertEqual(by_id["li-100000001"]["title"], "Old v2")
        self.assertEqual(by_id["li-100000001"]["descriptionHtml"], "<p>JD</p>")
        self.assertEqual(by_id["li-100000001"]["jobStatus"], "active")
        self.assertEqual(by_id["li-100000002"]["jobStatus"], "active")
        self.assertNotIn("expiredAt", by_id["li-100000002"])
        result = reconcile(result, snapshot, "2026-09-10T12:00:00+00:00")
        by_id = {x["sourceJobId"]: x for x in result["jobs"]}
        self.assertEqual(by_id["li-100000002"]["jobStatus"], "expired")
        self.assertEqual(by_id["li-100000002"]["expiredAt"], "2026-09-10T12:00:00+00:00")
        self.assertEqual(by_id["li-100000003"]["jobStatus"], "active")

        snapshot["jobs"].append({"sourceJobId": "li-100000002", "company": "Acme", "companyCanonical": "acme", "title": "Gone"})
        result = reconcile(result, snapshot, "2026-09-11T00:00:00+00:00")
        restored = {x["sourceJobId"]: x for x in result["jobs"]}["li-100000002"]
        self.assertEqual(restored["jobStatus"], "active")
        self.assertNotIn("expiredAt", restored)
        self.assertEqual(result["jobspySnapshot"]["reactivated"], 1)

    def test_failed_company_never_expires(self):
        existing = {"jobs": [{"sourceJobId": "li-100000010", "company": "Acme", "companyCanonical": "acme", "jobStatus": "active"}]}
        snapshot = {"jobs": [], "statusSummary": {"Acme": "failed@start=0: HTTP 999"}, "companies": {"Acme": "failed@start=0: HTTP 999"}}
        result = reconcile(existing, snapshot, "2026-09-10T00:00:00+00:00")
        self.assertEqual(result["jobs"][0]["jobStatus"], "active")
        self.assertEqual(result["jobspySnapshot"]["expired"], 0)

    def test_cn_snapshot_does_not_expire_hk_job(self):
        existing = {"jobs": [
            {"sourceJobId": "li-100000011", "company": "Acme", "companyCanonical": "acme", "location": "CN", "jobStatus": "active"},
            {"sourceJobId": "li-100000012", "company": "Acme", "companyCanonical": "acme", "location": "HK", "jobStatus": "active"},
        ]}
        snapshot = {"scopeLocations": ["CN"], "jobs": [], "statusSummary": {"Acme": "ok: 0 jobs"}, "companies": {"Acme": "ok: 0 jobs"}}
        result = reconcile(existing, snapshot, "2026-09-10T00:00:00+00:00")
        by_id = {x["sourceJobId"]: x for x in result["jobs"]}
        self.assertEqual(by_id["li-100000011"]["jobStatus"], "active")
        self.assertEqual(by_id["li-100000012"]["jobStatus"], "active")
        self.assertEqual(result["jobspySnapshot"]["scopeLocations"], ["CN"])

    def test_new_job_gets_observation_push_time_and_posting_first_seen(self):
        existing = {"jobs": []}
        snapshot = {
            "scopeLocations": ["CN"],
            "jobs": [{
                "sourceJobId": "li-100000013",
                "company": "Acme",
                "companyCanonical": "acme",
                "datePosted": "2026-09-01",
                "jobspyFirstSeen": "2026-08-28",
            }],
            "statusSummary": {"acme": "ok: 1 jobs"},
            "companies": {"acme": "ok: 1 jobs"},
        }
        result = reconcile(existing, snapshot, "2026-09-10T02:00:00+00:00")
        row = result["jobs"][0]
        self.assertEqual(row["pushTime"], "2026-09-10T02:00:00+00:00")
        self.assertEqual(row["firstSeen"], "2026-08-28")

    def test_earlier_jobspy_date_preserves_existing_first_seen(self):
        existing = {"jobs": [{
            "sourceJobId": "li-100000014",
            "company": "Acme",
            "companyCanonical": "acme",
            "firstSeen": "2026-09-05T00:00:00+00:00",
            "pushTime": "2026-09-06T00:00:00+00:00",
        }]}
        snapshot = {
            "jobs": [{
                "sourceJobId": "li-100000014",
                "company": "Acme",
                "companyCanonical": "acme",
                "datePosted": "2026-09-01T00:00:00+00:00",
            }],
            "statusSummary": {"acme": "ok: 1 jobs"},
            "companies": {"acme": "ok: 1 jobs"},
        }
        result = reconcile(existing, snapshot, "2026-09-10T02:00:00+00:00")
        row = result["jobs"][0]
        self.assertEqual(row["firstSeen"], "2026-09-05T00:00:00+00:00")
        self.assertEqual(row["pushTime"], "2026-09-06T00:00:00+00:00")

    def test_date_advance_uses_source_date_without_derived_flag(self):
        existing = {"jobs": [{
            "sourceJobId": "li-100000015", "company": "Acme", "companyCanonical": "acme",
            "firstSeen": "2026-08-01T00:00:00+00:00", "pushTime": "2026-09-01T00:00:00+00:00",
        }]}
        snapshot = {"jobs": [{
            "sourceJobId": "li-100000015", "company": "Acme", "companyCanonical": "acme",
            "datePosted": "2026-09-10",
        }], "statusSummary": {"acme": "ok: 1 jobs"}, "companies": {"acme": "ok: 1 jobs"}}
        # datePosted without a clock is treated as 2026-09-10 00:00 Beijing;
        # 03:00 UTC is 11:00 Beijing and is after the source date.
        row = reconcile(existing, snapshot, "2026-09-10T03:00:00+00:00")["jobs"][0]
        self.assertEqual(row["pushTime"], "2026-09-10")

    def test_next_day_observation_accepts_advanced_source_date(self):
        existing = {"jobs": [{
            "sourceJobId": "li-100000017", "company": "Acme", "companyCanonical": "acme",
            "firstSeen": "2026-08-01T00:00:00+00:00", "pushTime": "2026-09-01T00:00:00+00:00",
        }]}
        snapshot = {"jobs": [{
            "sourceJobId": "li-100000017", "company": "Acme", "companyCanonical": "acme",
            "datePosted": "2026-09-10",
        }], "statusSummary": {"acme": "ok: 1 jobs"}, "companies": {"acme": "ok: 1 jobs"}}
        # 2026-09-10 16:00 UTC = 2026-09-11 00:00 Beijing: exactly 24 hours.
        row = reconcile(existing, snapshot, "2026-09-10T16:00:00+00:00")["jobs"][0]
        self.assertEqual(row["pushTime"], "2026-09-10")

    def test_delayed_jobspy_repost_is_accepted_without_flag(self):
        existing = {"jobs": [{
            "sourceJobId": "li-100000018", "company": "Acme", "companyCanonical": "acme",
            "firstSeen": "2026-08-01T00:00:00+00:00", "pushTime": "2026-09-01T00:00:00+00:00",
        }]}
        snapshot = {"jobs": [{
            "sourceJobId": "li-100000018", "company": "Acme", "companyCanonical": "acme",
            "datePosted": "2026-09-10",
        }], "statusSummary": {"acme": "ok: 1 jobs"}, "companies": {"acme": "ok: 1 jobs"}}
        row = reconcile(existing, snapshot, "2026-09-10T16:01:00+00:00")["jobs"][0]
        self.assertEqual(row["pushTime"], "2026-09-10")

    def test_future_jobspy_date_posted_is_rejected_without_flag(self):
        existing = {"jobs": [{
            "sourceJobId": "li-100000019", "company": "Acme", "companyCanonical": "acme",
            "firstSeen": "2026-08-01T00:00:00+00:00", "pushTime": "2026-09-01T00:00:00+00:00",
        }]}
        snapshot = {"jobs": [{
            "sourceJobId": "li-100000019", "company": "Acme", "companyCanonical": "acme",
            "datePosted": "2026-09-11",
        }], "statusSummary": {"acme": "ok: 1 jobs"}, "companies": {"acme": "ok: 1 jobs"}}
        row = reconcile(existing, snapshot, "2026-09-10T12:00:00+00:00")["jobs"][0]
        self.assertEqual(row["pushTime"], "2026-09-01T00:00:00+00:00")

    def test_normal_jobspy_reobservation_does_not_advance_push_time(self):
        existing = {"jobs": [{
            "sourceJobId": "li-100000016", "company": "Acme", "companyCanonical": "acme",
            "firstSeen": "2026-08-01T00:00:00+00:00", "pushTime": "2026-09-01T00:00:00+00:00",
        }]}
        snapshot = {"jobs": [{
            "sourceJobId": "li-100000016", "company": "Acme", "companyCanonical": "acme",
            "datePosted": "2026-08-25",
        }], "statusSummary": {"acme": "ok: 1 jobs"}, "companies": {"acme": "ok: 1 jobs"}}
        row = reconcile(existing, snapshot, "2026-09-10T22:00:00+00:00")["jobs"][0]
        self.assertEqual(row["pushTime"], "2026-09-01T00:00:00+00:00")

    def test_untrusted_empty_and_failed_regions_do_not_expire(self):
        existing = {"jobs": [
            {"sourceJobId": "li-200000001", "company": "Acme", "companyCanonical": "acme", "location": "China", "jobStatus": "active"},
            {"sourceJobId": "li-200000002", "company": "Acme", "companyCanonical": "acme", "location": "Hong Kong", "jobStatus": "active"},
            {"sourceJobId": "li-200000003", "company": "Acme", "companyCanonical": "acme", "location": "Singapore", "jobStatus": "active"},
        ]}
        snapshot = {
            "scopeLocations": ["CN", "HK", "SG"],
            "jobs": [{"sourceJobId": "li-200000001", "company": "Acme", "companyCanonical": "acme", "location": "China"}],
            "statusSummary": {"Acme::CN": "ok: 1 jobs", "Acme::HK": "ok: 0 jobs", "Acme::SG": "failed: blocked"},
            "companies": {"Acme::CN": "ok: 1 jobs", "Acme::HK": "ok: 0 jobs", "Acme::SG": "failed: blocked"},
        }
        result = reconcile(existing, snapshot, "2026-09-23T00:00:00+00:00")
        by_id = {row["sourceJobId"]: row for row in result["jobs"]}
        self.assertEqual(by_id["li-200000001"]["jobStatus"], "active")
        self.assertEqual(by_id["li-200000002"]["jobStatus"], "active")
        self.assertEqual(by_id["li-200000003"]["jobStatus"], "active")

    def test_non_cn_rows_do_not_receive_detail_or_city_fields(self):
        existing = {"jobs": [{
            "sourceJobId": "li-200000004", "company": "Acme", "companyCanonical": "acme",
            "location": "Hong Kong", "city": "Existing City", "descriptionHtml": "Existing JD",
        }]}
        snapshot = {
            "scopeLocations": ["CN", "HK", "SG"],
            "jobs": [{
                "sourceJobId": "li-200000004", "company": "Acme", "companyCanonical": "acme",
                "location": "Hong Kong", "city": "Should Not Write", "descriptionHtml": "Should Not Write",
            }],
            "statusSummary": {"Acme::HK": "ok: 1 jobs"},
            "companies": {"Acme::HK": "ok: 1 jobs"},
        }
        row = reconcile(existing, snapshot, "2026-09-23T00:00:00+00:00")["jobs"][0]
        self.assertEqual(row["city"], "Existing City")
        self.assertEqual(row["descriptionHtml"], "Existing JD")


if __name__ == "__main__":
    unittest.main()
