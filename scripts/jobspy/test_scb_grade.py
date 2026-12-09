import json
import tempfile
import unittest
from pathlib import Path

from build_frontend_payload import build
from scb_grade import RSS_STAGING, SNAPSHOT, grade_for_job, load_grade_candidates


def official(req, city, grade, market='CN', title='Analyst', enabled=True):
    return dict(requisitionNo=req, title=title, market=market, city=city, globalGrade=grade, enabled=enabled)


def listing(city, market='CN', company='Standard Chartered', title='Analyst'):
    return dict(title=title, city=city, location=market, company=company,
                link='https://www.linkedin.com/jobs/view/1234567')


class ScbGradesTest(unittest.TestCase):
    def write_snapshot(self, root, rows):
        snapshot = root / SNAPSHOT
        snapshot.parent.mkdir(parents=True, exist_ok=True)
        snapshot.write_text(json.dumps({'schemaVersion': 1, 'jobs': rows}), encoding='utf-8')

    def test_exact_title_city_projection(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            self.write_snapshot(root, [
                official('1', 'Bukit Jalil KL, MYS | Tianjin', 'Band 4'),
                official('2', '天津市', 'Band 4'),
                official('3', 'Guangzhou, CHN | Singapore', 'Band 5', 'SG'),
                official('4', 'Shanghai, CHN | Central', 'Band 6', 'HK'),
                official('5', 'Shanghai', 'Band 7'),
                official('6', 'Shanghai', 'Band 8'),
                official('7', 'Beijing', 'Other'),
                official('8', 'Wuhan', 'Band 9', enabled=False),
                official('9', 'Shanghai', 'Band 10'),
                official('10', 'Nanjing', 'Managing   Director'),
                official('11', 'Dalian', 'Band 7'),
                official('12', 'Dalian', 'Other'),
                official('13', 'Suzhou', 'BAND 5'),
                official('14', 'Suzhou', 'Managing Director'),
            ])
            grades = load_grade_candidates(root)
            self.assertEqual(grade_for_job(listing('天津', title=' analyst '), grades), 'Band 4')
            self.assertEqual(grade_for_job(listing('Downtown Core', 'SG', 'Standard Chartered Singapore'), grades), 'Band 5')
            self.assertEqual(grade_for_job(listing('Kwun Tong', 'HK'), grades), 'Band 6')
            self.assertEqual(grade_for_job(listing('Shanghai'), grades), 'Band 7 / 8 / 10')
            self.assertEqual(grade_for_job(listing('Nanjing'), grades), 'Managing Director')
            self.assertEqual(grade_for_job(listing('Dalian'), grades), 'Band 7')
            self.assertEqual(grade_for_job(listing('Suzhou'), grades), 'Band 5 / Managing Director')
            for job in (listing('Bukit Jalil KL'), listing('Guangzhou'),
                        listing('Beijing'), listing('Wuhan'), listing('', title='Analyst'),
                        listing('Tianjin', title='Senior Analyst'), listing('Tianjin', company='HSBC')):
                self.assertIsNone(grade_for_job(job, grades), job)

            source, index, details = (root / name for name in ('jobs.json', 'jobs-index.json', 'jobs-details.json'))
            source.write_text(json.dumps({'jobs': [listing('Tianjin'), listing('Shanghai'), listing('Nanjing'),
                                                  listing('Dalian'), listing('Beijing')]}), encoding='utf-8')
            build(source, index, details)
            rows = json.loads(index.read_text())['jobs']
            self.assertEqual((rows[0]['title'], rows[0]['globalGrade']), ('Analyst', 'Band 4'))
            self.assertEqual(rows[1]['globalGrade'], 'Band 7 / 8 / 10')
            self.assertEqual(rows[2]['globalGrade'], 'Managing Director')
            self.assertEqual(rows[3]['globalGrade'], 'Band 7')
            self.assertNotIn('globalGrade', rows[4])

    def test_mainland_areas_combine_exact_city_matches(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            title = 'Senior Relationship Manager, Priority'
            self.write_snapshot(root, [
                official('1', 'Suzhou', 'Band 7', title=title),
                official('2', 'Shanghai', 'Band 4', title=title),
                official('3', 'Guangzhou', 'Band 10'),
                official('4', 'Guangzhou', 'Band 8'),
                official('5', 'Foshan', 'Band 8'),
                official('6', 'Foshan', 'Other'),
                official('7', 'Zhoushan', 'Managing Director'),
                official('8', 'Hangzhou', 'Band 5'),
            ])
            grades = load_grade_candidates(root)
            cases = [
                (listing('Changzhou-Wuxi-Suzhou Metropolitan Area', title=title), 'Band 7'),
                (listing('Guangzhou–Foshan Metropolitan Area'), 'Band 8 / 10'),
                (listing('Ningbo-Zhoushan Area'), 'Managing Director'),
                (listing('Greater Hangzhou Area'), 'Band 5'),
                ({**listing(None, title=title), 'locationRaw': 'Changzhou–Wuxi–Suzhou Metropolitan Area, China'}, 'Band 7'),
                ({**listing('Foshan'), 'locationRaw': 'Guangzhou-Foshan Metropolitan Area'}, 'Band 8'),
                (listing('Changzhou-Wuxi-Suzhou Metropolitan Area'), None),
                (listing('Yangtze River Delta Metropolitan Area', title=title), None),
                (listing('Guangzhou-Foshan Metropolitan Area', company='HSBC'), None),
                (listing('Guangzhou-Foshan Metropolitan Area', market='SG'), None),
            ]
            for job, expected in cases:
                with self.subTest(city=job.get('city'), title=job['title'], company=job['company'], market=job['location']):
                    self.assertEqual(grade_for_job(job, grades), expected)

    def test_requisition_can_cover_multiple_markets_and_cities(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            self.write_snapshot(root, [
                official('1', 'Tianjin', 'Band 4'),
                official('1', 'Guangzhou', 'BAND 4', title=' analyst '),
                official('1', 'Singapore', 'Band 4', 'SG'),
                official('1', 'Central', 'Band 4', 'HK', enabled=False),
            ])
            grades = load_grade_candidates(root)
            self.assertEqual(grade_for_job(listing('Tianjin'), grades), 'Band 4')
            self.assertEqual(grade_for_job(listing('Guangzhou'), grades), 'Band 4')
            self.assertEqual(grade_for_job(listing('Downtown Core', 'SG'), grades), 'Band 4')
            self.assertIsNone(grade_for_job(listing('Central', 'HK'), grades))

    def test_duplicate_requisition_at_same_location_fails_the_build(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            row = official('1', 'Tianjin', 'Band 4')
            self.write_snapshot(root, [row, {**row, 'city': ' tianjin '}])
            with self.assertRaisesRegex(ValueError, 'duplicate SCB grade'):
                load_grade_candidates(root)

    def test_conflicting_title_or_grade_for_requisition_fails_the_build(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            row = official('1', 'Tianjin', 'Band 4')
            cross_market = official('1', 'Singapore', 'Band 4', 'SG')
            for changes in ({'title': 'Senior Analyst'}, {'globalGrade': 'Band 5'}):
                with self.subTest(changes=changes):
                    self.write_snapshot(root, [row, {**cross_market, **changes}])
                    with self.assertRaisesRegex(ValueError, 'Conflicting SCB grade'):
                        load_grade_candidates(root)

    def test_jobs_staging_takes_precedence_over_bootstrap(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            self.write_snapshot(root, [official('1', 'Tianjin', 'Band 5')])
            staging = root / RSS_STAGING
            staging.parent.mkdir(parents=True)
            staging.write_text(json.dumps({'jobs': []}), encoding='utf-8')
            self.assertEqual(grade_for_job(listing('Tianjin'), load_grade_candidates(root)), 'Band 5')
            staging.write_text(json.dumps({'jobs': [], 'scbGlobalGrades': {'schemaVersion': 1, 'jobs': [
                official('1', 'Tianjin', 'Band 4'),
            ]}}), encoding='utf-8')
            self.assertEqual(grade_for_job(listing('Tianjin'), load_grade_candidates(root)), 'Band 4')
