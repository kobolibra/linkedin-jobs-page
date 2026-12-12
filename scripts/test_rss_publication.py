import json
import tempfile
import unittest
import subprocess
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace

from rss_publication import capture, merge, read_target_history, filter_target_history
from posting_event_history import daily_counts, reconcile
from company_logos import collect, apply
import test_company_logos


class RssPublicationTests(unittest.TestCase):
    def write(self, root, path, doc):
        target=root/path;target.parent.mkdir(parents=True,exist_ok=True)
        if str(path) == 'data/n8n/rss-latest.json':
            history=root/'reports/cumulative-target-companies.tsv'
            history.parent.mkdir(parents=True,exist_ok=True)
            if not history.exists():
                history.write_text('公司名\t备注\t首次出现\t最近出现\n',encoding='utf-8')
        blacklist=root/'financial_blacklist.json'
        if not blacklist.exists():
            blacklist.write_text(json.dumps([{'company':'Existing','employerType':'unknown'}]),encoding='utf-8')
        target.write_text(json.dumps(doc),encoding='utf-8')
        return target

    def job(self, job_id, company='Existing', **extra):
        return {'sourceJobId':'li-'+job_id,'link':'https://www.linkedin.com/jobs/view/'+job_id,
                'company':company,'location':'CN','title':'Analyst','jobStatus':'active',**extra}

    def test_new_rss_company_is_in_logo_input_before_frontend_payload_is_built(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'merged.json'
            old=self.job('100000001');new=self.job('100000002','New Company')
            self.write(root,'jobs.json',{'jobs':[old]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[new]})
            asset='a'*24+'.svg'
            self.write(root,'data/company-logos/state.json',{'existing':{'status':'ready','asset':asset}})
            cached=root/'assets/company-logos'/asset;cached.parent.mkdir(parents=True,exist_ok=True)
            cached.write_bytes(test_company_logos.LogosTests().svg())
            capture(root,inputs);merge(root,inputs,out)
            args=SimpleNamespace(jobs=str(out),state=str(root/'data/company-logos/state.json'),
                mode='rss',output=str(root/'logos'),limit=1000,delay=0)
            url='https://static.licdn.com/aero-v1/sc/h/aajlclc14rr2scznz5qm2rj9u'
            fixture=test_company_logos.LogosTests()
            with patch('company_logos.fetch_bytes',side_effect=[fixture.html('New Company',url).encode(),fixture.svg()]) as fetch:
                collect(args)
            self.assertEqual(fetch.call_count,2)
            manifest=root/'company-logos.json'
            apply(SimpleNamespace(apply=args.output,state=args.state,assets=str(root/'assets/company-logos'),manifest=str(manifest)))
            self.assertIn('new company',json.loads(manifest.read_text()))
            state=json.loads(Path(args.state).read_text())
            self.assertEqual(state['new company']['status'],'ready')
            self.assertEqual(state['new company']['imageKind'],'placeholder')
            builder=Path(__file__).resolve().parent/'jobspy/build_frontend_payload.py'
            subprocess.run([sys.executable,str(builder),'--source',str(out),'--index',str(root/'index.json'),
                '--details',str(root/'details.json'),'--boilerplate',str(root/'boilerplate.json')],check=True,capture_output=True)
            index=json.loads((root/'index.json').read_text())
            self.assertEqual(index['companyLogos']['new company'],json.loads(manifest.read_text())['new company'])
            args.mode='rss'
            with patch('company_logos.fetch_bytes') as fetch:collect(args)
            fetch.assert_not_called()

    def test_publication_retry_uses_frozen_rss_and_preserves_newer_canonical_jobs(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'merged.json'
            original=self.job('100000001');a=self.job('100000002','A');b=self.job('100000003','B')
            self.write(root,'jobs.json',{'jobs':[original]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[a]})
            capture(root,inputs);merge(root,inputs,out)
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[b]})
            retained=self.job('100000004','Retained')
            self.write(root,'jobs.json',{'jobs':[original,retained]})
            merge(root,inputs,out)
            self.assertEqual({x['sourceJobId'] for x in json.loads(out.read_text())['jobs']},
                {'li-100000001','li-100000002','li-100000004'})

    def test_repost_overlap_and_confirmed_closure_publish_one_new_role(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            inputs, out = root / 'inputs', root / 'jobs.json'
            old = self.job('4492601518', 'RSS employer', city='Shanghai', firstSeen='2026-11-23')
            new = self.job('4494081522', 'RSS employer', locationRaw='Shanghai, Shanghai, China',
                           firstSeen='2026-11-24', pushTime='2026-11-24T04:02:07Z',
                           datePosted='2026-11-24', postingLastDate='2026-11-24',
                           observedAt='2026-11-24T04:02:07Z')
            self.write(root, 'jobs.json', {'jobs': [old], 'count': 1})
            self.write(root, 'data/n8n/rss-latest.json', {
                'generatedAt': '2026-11-24T04:02:07Z', 'jobs': [new],
            })
            capture(root, inputs)
            merge(root, inputs, out)
            overlap = json.loads(out.read_text())
            self.assertEqual([row['jobStatus'] for row in overlap['jobs']], ['active', 'active'])
            self.assertEqual([row['rolePostDate'] for row in overlap['jobs']], ['2026-11-23'] * 2)
            self.assertTrue(overlap['jobs'][1]['crossIdRepost']['pending'])
            history = reconcile({'events': []}, overlap['jobs'])
            self.assertEqual(daily_counts(history), {'2026-11-23': {'CN': 1}})

            self.write(root, 'data/jobspy/incremental/liveness.json', {
                'schemaVersion': '1.1', 'mode': 'job-liveness', 'scopeLocations': ['CN'],
                'observedAt': '2026-11-24T09:00:00Z', 'observations': [
                    {'jobId': '4492601518', 'result': 'closed', 'checkedAt': '2026-11-24T09:00:00Z'},
                ],
            })
            capture(root, inputs)
            merge(root, inputs, out)
            confirmed = json.loads(out.read_text())
            self.assertEqual(confirmed['supersededLinkedInIds'], ['4492601518'])
            self.assertEqual(confirmed['count'], 1)
            row = confirmed['jobs'][0]
            self.assertEqual(row['sourceJobId'], 'li-4494081522')
            self.assertFalse(row['crossIdRepost']['pending'])
            self.assertEqual(row['datePosted'], '2026-11-24')
            self.assertEqual(reconcile(history, confirmed['jobs']), history)

            self.write(root, 'data/posting-events-ledger.json', history)
            builder = Path(__file__).resolve().parent / 'jobspy/build_frontend_payload.py'
            index = root / 'jobs-index.json'
            subprocess.run([sys.executable, str(builder), '--source', str(out), '--index', str(index),
                            '--details', str(root / 'jobs-details.json')], check=True, capture_output=True)
            payload = json.loads(index.read_text())
            card = payload['jobs'][0]
            self.assertTrue(card['repost'])
            self.assertEqual(card['firstSeen'], '2026-11-23')
            self.assertEqual(card['pushTime'], '2026-11-24T04:02:07Z')
            self.assertEqual(card['postingLastDate'], '2026-11-24')
            self.assertEqual(payload['postingHistoryDaily'], {'2026-11-23': {'CN': 1}})

    def test_closed_three_days_before_new_id_publishes_a_single_favoritable_role(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'jobs.json.out'
            old=self.job('4000000000',city='Shanghai',firstSeen='2026-11-01',
                         jobStatus='expired',expiredReason='linkedin_closed',
                         expiredAt='2026-11-18T12:00:00Z',
                         crossIdRepost={'rootId':'3999999999','previousId':'3999999999',
                                        'postDate':'2026-10-20','pending':False})
            fresh=self.job('4000000001',city='Shanghai',firstSeen='2026-11-21',
                           datePosted='2026-11-21',pushTime='2026-11-21T06:00:00Z',
                           postingLastDate='2026-11-21')
            self.write(root,'jobs.json',{'jobs':[old],'count':1,
                                        'supersededLinkedInIds':['3999999999']})
            self.write(root,'data/n8n/rss-latest.json',{
                'generatedAt':'2026-11-21T06:00:00Z','jobs':[fresh]})
            capture(root,inputs);merge(root,inputs,out)
            result=json.loads(out.read_text())
            self.assertEqual(result['count'],1)
            self.assertEqual(result['supersededLinkedInIds'],['3999999999','4000000000'])
            self.assertEqual(result['linkedinJobReplacements'],
                             {'3999999999':'4000000000','4000000000':'4000000001'})
            survivor=result['jobs'][0]
            self.assertEqual(survivor['sourceJobId'],'li-4000000001')
            self.assertEqual(survivor['rolePostDate'],'2026-10-20')
            self.assertFalse(survivor['crossIdRepost']['pending'])
            self.assertEqual(survivor['pushTime'],'2026-11-21T06:00:00Z')
            self.assertEqual(daily_counts(reconcile({'events':[]},result['jobs'])),
                             {'2026-10-20':{'CN':1}})
            # The frontend replacement map is what account-sync.js uses to
            # preserve old-ID favorites, applications and employer classification.
            builder=Path(__file__).resolve().parent/'jobspy/build_frontend_payload.py'
            index=root/'jobs-index.json'
            subprocess.run([sys.executable,str(builder),'--source',str(out),
                            '--index',str(index),
                            '--details',str(root/'jobs-details.json')],
                           check=True,capture_output=True)
            frontend=json.loads(index.read_text())
            self.assertEqual(frontend['linkedinJobReplacements'],
                             {'ln:3999999999':'ln:4000000000','ln:4000000000':'ln:4000000001'})
            self.assertEqual(frontend['jobs'][0]['firstSeen'],'2026-10-20')
            self.assertEqual(frontend['jobs'][0]['postingLastDate'],'2026-11-21')

    def test_completed_jobspy_and_liveness_are_merged_without_altering_source_snapshots(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'merged.json'
            now=datetime.now(timezone.utc).isoformat()
            target=self.job('100000001','HSBC',companyCanonical='hsbc',descriptionHtml='<p><strong>Keep JD</strong></p>')
            other=self.job('100000002','Other')
            self.write(root,'jobs.json',{'jobs':[target,other]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            search=self.write(root,'data/jobspy/incremental/search_combined.json',{
                'jobs':[{**target,'title':'Updated'}],'scopeLocations':['CN'],'statusSummary':{'HSBC::CN':'ok: 1 jobs'}})
            marker=root/'data/jobspy/incremental/latest.completed_at';marker.write_text(now)
            self.write(root,'data/jobspy/incremental/liveness.json',{'schemaVersion':'1.1','mode':'job-liveness',
                'scopeLocations':['CN'],'observedAt':now,'observations':[{'jobId':'100000002','result':'closed','checkedAt':now}]})
            before=search.read_bytes();capture(root,inputs)
            self.write(root,'data/jobspy/incremental/search_combined.json',{'jobs':[self.job('100000003','HSBC')]})
            merge(root,inputs,out)
            rows={x['sourceJobId']:x for x in json.loads(out.read_text())['jobs']}
            self.assertEqual(rows['li-100000001']['title'],'Updated')
            self.assertEqual(rows['li-100000001']['descriptionHtml'],target['descriptionHtml'])
            self.assertEqual(rows['li-100000002']['jobStatus'],'expired')
            self.assertNotIn('li-100000003',rows)
            self.assertEqual((inputs/'jobspy.json').read_bytes(),before)

    def test_rss_cleanup_keeps_fifteen_days_and_requires_a_terminal_final_check(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); inputs=root/'inputs'; output=root/'out.json'
            now=datetime.now(timezone.utc)
            rows=[self.job('100000001',jobStatus='expired',expiredReason='linkedin_closed',expiredAt=(now-timedelta(days=14)).isoformat()),
                  self.job('100000002',jobStatus='expired',expiredReason='linkedin_removed',expiredAt=(now-timedelta(days=16)).isoformat()),
                  self.job('100000003',jobStatus='expired',expiredReason='linkedin_closed',expiredAt=(now-timedelta(days=16)).isoformat()),
                  self.job('100000004','HSBC',companyCanonical='hsbc',jobStatus='expired',expiredReason='linkedin_closed',expiredAt=(now-timedelta(days=16)).isoformat())]
            self.write(root,'jobs.json',{'jobs':rows})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            self.write(root,'data/jobspy/incremental/liveness.json',{'schemaVersion':'1.1','mode':'job-liveness','scopeLocations':['CN'],'observations':[
                {'jobId':key,'result':result,'checkedAt':now.isoformat()} for key,result in [('100000001','closed'),('100000002','closed'),('100000003','unknown'),('100000004','closed')]]})
            capture(root,inputs);merge(root,inputs,output)
            self.assertEqual({item['sourceJobId'] for item in json.loads(output.read_text())['jobs']},{'li-100000001','li-100000003','li-100000004'})

    def test_publication_uses_listing_times_and_accepts_partial_liveness_after_deadline(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';output=root/'out.json'
            start='2026-10-15T03:16:00Z';page='2026-10-15T03:17:00Z';rss='2026-10-15T03:25:00Z';finish='2026-10-15T03:35:00Z'
            current=self.job('100000001','HSBC',rssObservedAt=rss,title='Current title',descriptionHtml='<p><strong>Current JD</strong></p>')
            new_rss=self.job('100000002','HSBC',rssObservedAt=rss,firstSeen='2026-01-01')
            old_missing=self.job('100000003','HSBC',firstSeen='2026-01-01')
            checked=self.job('100000004','Other');not_checked=self.job('100000005','Other')
            self.write(root,'jobs.json',{'jobs':[current,new_rss,old_missing,checked,not_checked]})
            self.write(root,'data/n8n/rss-latest.json',{'generatedAt':finish,'jobs':[]})
            self.write(root,'data/jobspy/incremental/search_combined.json',{
                'jobs':[self.job('100000001','HSBC',title='Old title',descriptionHtml='<p>Old JD</p>',jobspyFetchedAt=page)],
                'scopeLocations':['CN'],'statusSummary':{'HSBC::CN':'ok: 1 jobs'},'companies':{'HSBC::CN':'ok: 1 jobs'},
                'queryStartedAt':{'HSBC::CN':start}})
            (root/'data/jobspy/incremental/latest.completed_at').write_text(finish)
            self.write(root,'data/jobspy/incremental/liveness.json',{
                'schemaVersion':'1.1','mode':'job-liveness','scopeLocations':['CN'],'stats':{'budgetExhausted':True},
                'observedAt':finish,'observations':[{'jobId':'100000004','result':'closed','checkedAt':finish}]})
            capture(root,inputs);merge(root,inputs,output)
            got=json.loads(output.read_text());items={row['sourceJobId']:row for row in got['jobs']}
            self.assertEqual(items['li-100000001']['title'],'Current title')
            self.assertEqual(items['li-100000001']['descriptionHtml'],current['descriptionHtml'])
            self.assertEqual(items['li-100000002']['jobStatus'],'active')
            self.assertEqual(items['li-100000003']['jobStatus'],'active')
            self.assertEqual(items['li-100000003']['missingSnapshotCount'],1)
            self.assertNotIn('missingSnapshotCount',items['li-100000002'])
            self.assertEqual(items['li-100000004']['jobStatus'],'expired')
            self.assertEqual(items['li-100000005']['jobStatus'],'active')
            # Replay the same frozen inputs before advancing the company query.
            self.write(root,'jobs.json',got)
            merge(root,inputs,output)
            replay={r['sourceJobId']:r for r in json.loads(output.read_text())['jobs']}
            self.assertEqual(replay['li-100000003']['missingSnapshotCount'],1)
            directory=root/'data/jobspy/incremental'
            second=json.loads((directory/'search_combined.json').read_text())
            second['queryStartedAt']['HSBC::CN']='2026-10-15T09:16:00Z'
            second['jobs'][0]['jobspyFetchedAt']='2026-10-15T09:17:00Z'
            self.write(root,'data/jobspy/incremental/search_combined.json',second)
            (directory/'latest.completed_at').write_text('2026-10-15T09:35:00Z')
            capture(root,inputs)
            merge(root,inputs,output)
            final={r['sourceJobId']:r for r in json.loads(output.read_text())['jobs']}
            self.assertEqual(final['li-100000003']['jobStatus'],'expired')
            self.assertEqual(final['li-100000002']['jobStatus'],'active')
            self.assertEqual(final['li-100000002']['missingSnapshotCount'],1)

    def test_tampered_or_invalid_inputs_fail_before_publication(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs'
            self.write(root,'data/n8n/rss-latest.json',{'invalid':True})
            with self.assertRaises(ValueError):capture(root,inputs)
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]});capture(root,inputs)
            (inputs/'rss.json').write_text('{"jobs": [{}]}')
            with self.assertRaises(ValueError):merge(root,inputs,root/'out.json')

    def test_target_history_hard_deletes_existing_and_new_jobs_without_touching_n8n_blocklist(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'out.json'
            history=root/'reports/cumulative-target-companies.tsv'
            existing_target=self.job('100000001','  SLB  ')
            new_target=self.job('100000002','slb')
            allowed=self.job('100000003','SLB Energy')
            bank=self.job('100000004','HSBC')
            blocked=self.job('100000005','Google Sheet Blocked')
            self.write(root,'jobs.json',{'jobs':[existing_target,allowed,bank,blocked]})
            self.write(root,'data/n8n/rss-latest.json',{
                'blocklist':['Google Sheet Blocked'],
                'jobs':[new_target, self.job('100000006','Fresh Allowed')]})
            history.write_text('公司名\t备注\t首次出现\t最近出现\nSLB\t能源\t2026-11-21\t2026-11-21\n',encoding='utf-8')
            capture(root,inputs);merge(root,inputs,out)
            got=json.loads(out.read_text(encoding='utf-8'))
            self.assertEqual({row['sourceJobId'] for row in got['jobs']},
                             {'li-100000003','li-100000004','li-100000006'})
            self.assertEqual(got['count'],3)
            self.assertEqual(got['n8nIncrementalMerge']['blocklistHardDelete'],1)

    def test_target_history_refreshes_on_publication_retry(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'out.json'
            history=root/'reports/cumulative-target-companies.tsv'
            self.write(root,'jobs.json',{'jobs':[self.job('100000001','Previously Allowed')]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            capture(root,inputs);merge(root,inputs,out)
            self.assertEqual(len(json.loads(out.read_text())['jobs']),1)
            history.write_text('公司名\t备注\t首次出现\t最近出现\nPreviously Allowed\t已核验行业\t2026-11-21\t2026-11-21\n',encoding='utf-8')
            merge(root,inputs,out)
            self.assertEqual(json.loads(out.read_text())['jobs'],[])

    def test_pending_history_does_not_hide_an_active_job(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.write(root, 'data/n8n/rss-latest.json', {'jobs': []})
            self.write(root, 'jobs.json', {'jobs': [self.job('100000001', 'Pending')]})
            (root/'reports/cumulative-target-companies.tsv').write_text(
                '公司名\t备注\t首次出现\t最近出现\nPending\t待查证\t2026-11-21\t2026-11-21\n')
            capture(root, root/'inputs')
            merge(root, root/'inputs', root/'out.json')
            self.assertEqual(json.loads((root/'out.json').read_text())['jobs'][0]['company'], 'Pending')

    def test_target_history_missing_or_corrupt_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'out.json'
            history=root/'reports/cumulative-target-companies.tsv'
            self.write(root,'jobs.json',{'jobs':[self.job('100000001')]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            capture(root,inputs)
            history.unlink()
            with self.assertRaises(FileNotFoundError):merge(root,inputs,out)
            history.write_text('公司名\t备注\nBad\tbroken\tunexpected\n')
            with self.assertRaises(ValueError):merge(root,inputs,out)

    def test_target_history_does_not_read_excluded_company_history(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'out.json'
            self.write(root,'jobs.json',{'jobs':[self.job('100000001','HSBC')]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            (root/'reports/cumulative-excluded-companies.tsv').write_text(
                '公司名\t排除原因\t首次出现\t最近出现\nHSBC\t金融\t2026-11-21\t2026-11-21\n')
            capture(root,inputs);merge(root,inputs,out)
            self.assertEqual(len(json.loads(out.read_text())['jobs']),1)

    def test_reclassified_financial_companies_are_recovered_and_not_deleted(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'jobs.json.out'
            history=root/'reports/cumulative-target-companies.tsv'
            original=self.job('100000011','Parich Group Limited',firstSeen='2026-11-22')
            n8n_blocked=self.job('100000012','Breeze')
            target=self.job('100000013','Fano (Fano Labs)')
            self.write(root,'jobs.json',{'jobs':[]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[target],
                'blocklist':['Breeze']})
            history.write_text('公司名\t备注\t首次出现\t最近出现\n'
                               'Parich Group Limited\t待查证\t2026-11-23\t2026-11-23\n'
                               'Breeze\t待查证\t2026-11-22\t2026-11-22\n'
                               'Fano (Fano Labs)\tAI\t2026-11-23\t2026-11-23\n')
            self.write(root, 'financial_blacklist.json', [
                {'company': 'Parich Group Limited', 'employerType': 'unknown'},
                {'company': 'Breeze', 'employerType': 'unknown'},
            ])
            self.write(root,'data/target-filter-quarantine.json',
                       {'schemaVersion':'1.0','jobs':[original,n8n_blocked]})
            capture(root,inputs)
            merge(root,inputs,out,root/'data/target-filter-quarantine.json')
            doc=json.loads(out.read_text())
            self.assertEqual([job['sourceJobId'] for job in doc['jobs']],['li-100000011'])
            self.assertEqual(doc['jobs'][0]['firstSeen'],'2026-11-22')
            self.assertEqual(doc['n8nIncrementalMerge']['blocklistHardDelete'],1)
            saved=json.loads((root/'data/target-filter-quarantine.json').read_text())['jobs']
            self.assertEqual([job['company'] for job in saved],['Fano (Fano Labs)'])

    def test_after_verification_can_restore_job_deleted_by_earlier_run(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'out.json'
            old=self.job('100000021','Parich Group Limited',firstSeen='2026-11-22')
            self.write(root,'jobs.json',{'jobs':[old]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            (root/'reports/cumulative-target-companies.tsv').write_text(
                '公司名\t备注\t首次出现\t最近出现\n'
                'Parich Group Limited\t工业软件\t2026-11-23\t2026-11-23\n')
            quarantine=root/'data/target-filter-quarantine.json'
            capture(root,inputs);merge(root,inputs,out,quarantine)
            self.assertEqual(json.loads(out.read_text())['jobs'],[])
            self.assertEqual(len(json.loads(quarantine.read_text())['jobs']),1)
            self.write(root,'jobs.json',{'jobs':[]})
            self.write(root,'financial_blacklist.json',['Parich Group Limited'])
            merge(root,inputs,out,quarantine)
            result=json.loads(out.read_text())
            self.assertEqual([j['company'] for j in result['jobs']],['Parich Group Limited'])
            self.assertEqual(result['jobs'][0]['firstSeen'],'2026-11-22')
            self.assertEqual(json.loads(quarantine.read_text())['jobs'],[])

    def test_missing_financial_verification_data_blocks_publication(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=root/'inputs';out=root/'out.json'
            self.write(root,'jobs.json',{'jobs':[self.job('100000021')]})
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            capture(root,inputs)
            (root/'financial_blacklist.json').unlink()
            with self.assertRaises(FileNotFoundError):
                merge(root,inputs,out)

    def test_workflow_runs_for_rss_or_target_history_and_deploys_after_logo_apply(self):
        root=Path(__file__).resolve().parents[1]/'.github/workflows'
        workflow=(root/'deploy.yml').read_text()
        compatibility=(root/'publish-n8n-rss.yml').read_text()
        triggers=workflow.split('on:',1)[1].split('concurrency:',1)[0]
        for path in ('data/n8n/rss-latest.json','reports/cumulative-target-companies.tsv','financial_blacklist.json'):
            self.assertIn(path,triggers)
        self.assertNotIn('data/jobspy/incremental/',triggers)
        self.assertNotIn('push:',compatibility)
        self.assertIn('force_rss=true',compatibility)
        self.assertIn('group: cloudflare-site',workflow)
        # Matcher changes must trigger a new publication and be exercised on deploy.
        for name in ('cross_id_reposts.py','company_identity.py','posting_dates.py','linkedin_ids.py'):
            self.assertIn("'scripts/jobspy/"+name+"'",workflow)
        self.assertIn('scripts/jobspy/test_cross_id_reposts.py',workflow)
        self.assertLess(workflow.index('id: publication'),workflow.index('id: logos'))
        self.assertLess(workflow.index('id: logos'),workflow.index('name: Commit merged jobs'))
        shell=workflow[workflow.index('name: Commit merged jobs'):]
        self.assertLess(shell.index('--require-capture'),shell.index('reconcile_classification.py'))
        self.assertLess(shell.index('company_logos.py --apply'),shell.index('build_frontend_payload.py'))
        self.assertLess(shell.index('build_frontend_payload.py'),shell.index('--record'))
        self.assertLess(shell.index('--record'),shell.index('git push'))
        self.assertLess(shell.index('git push'),shell.index('--require-publication'))
        self.assertLess(shell.index('--require-publication'),shell.index('deploy_cloudflare.py'))
        self.assertNotIn('gh workflow run deploy.yml',workflow)

    def test_publication_state_tracks_exact_sources_and_rejects_superseded_capture(self):
        from publication_state import fingerprint, current, require_capture, STAMP
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[]})
            rule=root/'scripts/jobspy/cross_id_reposts.py'
            rule.parent.mkdir(parents=True,exist_ok=True)
            rule.write_text('CROSS_ID_MAX_DAY_GAP = 3\n',encoding='utf-8')
            for dependency in ('reconcile_full_snapshots.py','merge_n8n_incremental.py','company_identity.py','posting_dates.py','linkedin_ids.py'):
                (rule.parent/dependency).write_text('# baseline\n',encoding='utf-8')
            original=fingerprint(root)
            self.assertIn('scripts/jobspy/cross_id_reposts.py',original)
            self.write(root,STAMP,{'version':1,'classificationCommit':'a'*40,'inputs':original})
            self.assertTrue(current(root))
            captured=self.write(root,'capture.json',original)
            # Changing only the lifecycle matching rule invalidates the watermark.
            rule.write_text('CROSS_ID_MAX_DAY_GAP = 4\n',encoding='utf-8')
            self.assertFalse(current(root))
            with self.assertRaisesRegex(ValueError,'advanced'):
                require_capture(root,captured)
            rule.write_text('CROSS_ID_MAX_DAY_GAP = 3\n',encoding='utf-8')
            self.assertTrue(current(root))
            helper=rule.parent/'company_identity.py'
            helper.write_text('# revised alias mapping\n',encoding='utf-8')
            self.assertFalse(current(root))
            with self.assertRaisesRegex(ValueError,'advanced'):
                require_capture(root,captured)
            helper.write_text('# baseline\n',encoding='utf-8')
            self.assertTrue(current(root))
            self.write(root,'data/n8n/rss-latest.json',{'jobs':[self.job('100000001')]})
            self.assertFalse(current(root))
            with self.assertRaisesRegex(ValueError,'advanced'):
                require_capture(root,captured)

    def test_explicit_requester_exclusion_retires_only_unknown_protection(self):
        from reclassify import validate_blacklist_transition
        evidence = {'url':'https://example.com/about','reviewedOn':'2026-11-26','note':'Fixture'}
        old = [{'company':'Ambiguous','employerType':'unknown'},
               {'company':'Bank','employerType':'direct_employer','evidence':evidence}]
        self.assertEqual(validate_blacklist_transition(old, old[1:], requester_exclusions={'ambiguous'}), old[1:])
        with self.assertRaises(ValueError):
            validate_blacklist_transition(old, old[1:])
        with self.assertRaises(ValueError):
            validate_blacklist_transition(old, old[:1], requester_exclusions={'bank'})
        with self.assertRaises(ValueError):
            validate_blacklist_transition(old, old, requester_exclusions={'ambiguous'})

    def test_classification_transition_rejects_truncation_and_downgrade(self):
        from reclassify import validate_blacklist_transition
        evidence={'url':'https://example.com/about','reviewedOn':'2026-11-26','note':'Fixture'}
        old=[{'company':'Bank','employerType':'direct_employer','evidence':evidence},
             {'company':'Agency','employerType':'recruitment_agency','evidence':evidence}]
        self.assertEqual(validate_blacklist_transition(old,old),old)
        with self.assertRaisesRegex(ValueError,'removed'):
            validate_blacklist_transition(old,old[:1])
        with self.assertRaisesRegex(ValueError,'downgraded'):
            validate_blacklist_transition(old,[dict(old[0],employerType='unknown'),old[1]])
        self.assertEqual(validate_blacklist_transition(old,[dict(old[0],employerType='recruitment_agency'),old[1]])[0]['employerType'],'recruitment_agency')
        with self.assertRaises(ValueError):
            validate_blacklist_transition(old,['Bank','Agency'])



if __name__=='__main__':unittest.main()
