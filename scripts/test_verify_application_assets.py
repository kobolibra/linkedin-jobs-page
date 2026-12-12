import io
import json
import re
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
import verify_application_assets as subject


class Response(io.BytesIO):
    status = 200


def release_response(request, timeout=20):
    """Production serving exactly this checkout's release."""
    url = request if isinstance(request, str) else request.full_url
    if '/auth/preferences' in url:
        raise HTTPError(url, 401, 'Unauthorized', {}, io.BytesIO(b'{}'))
    if '/api/public-preview' in url:
        root = Path(subject.__file__).parents[1]
        index = json.loads((root / 'jobs-index.json').read_text('utf-8'))
        return Response(json.dumps({
            'jobs': [{'title': 'Public redacted listing', 'employerType': 'unlisted'}],
            'dataVersion': 'preview-' + index['dataVersion'],
            'previewOverview': {'total': subject._expected_public_total(index)},
            **({'employerModeSchema': 1, 'previewOverviewByMode': {
                'direct': {'total': subject._expected_public_total({**index, 'jobs': [r for r in index['jobs'] if r.get('employerType') == 'direct_employer']})},
                'agency': {'total': subject._expected_public_total({**index, 'jobs': [r for r in index['jobs'] if r.get('employerType') != 'direct_employer']})},
            }} if index.get('employerModeSchema') == 1 else {}),
        }).encode())
    if url == subject.ORIGIN + '/about':
        return Response((Path(subject.__file__).parents[1] / 'about.html').read_bytes())
    for name in ('job-applications.js', 'job-applications.css', 'calendar-date.js', 'app.js',
                 'employer-mode.js', 'next-journey-masthead.css', 'account.js', 'home.css',
                 'list-view.js', 'salary-display.js', 'market-width.js', 'guestbook.js', 'about.css', 'about.js'):
        if '/' + name in url:
            return Response((Path(subject.__file__).parents[1] / name).read_bytes())
    return Response((Path(subject.__file__).parents[1] / 'index.html').read_bytes())


class VerificationTests(unittest.TestCase):
    def fetch(self, request, timeout=20):
        return release_response(request, timeout)

    def test_exact_assets_and_private_boundary(self):
        with patch.object(subject, 'urlopen', side_effect=self.fetch):
            self.assertTrue(subject.verify())

    def test_production_verifier_uses_descriptive_client_identity(self):
        requests = []
        def fetch(request, **kwargs):
            if isinstance(request, str):
                raise AssertionError('All live fetches must set a descriptive user agent')
            requests.append(request)
            return self.fetch(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            self.assertTrue(subject.verify())
        self.assertTrue(requests)
        self.assertTrue(all('NextJourney-DeployVerifier' in req.get_header('User-agent', '') for req in requests))
        self.assertTrue(any('/api/public-preview?' in req.full_url for req in requests))

    def test_stale_published_jobs_version_fails(self):
        def fetch(request, **kwargs):
            url = request.full_url
            if '/api/public-preview' in url:
                return Response(b'{"jobs":[{}],"dataVersion":"preview-stale","previewOverview":{"total":1}}')
            return self.fetch(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            with self.assertRaisesRegex(RuntimeError, 'version does not match'):
                subject.verify()

    def test_empty_published_job_preview_fails(self):
        def fetch(request, **kwargs):
            url = request.full_url
            if '/api/public-preview' in url:
                root = Path(subject.__file__).parents[1]
                index = json.loads((root / 'jobs-index.json').read_text('utf-8'))
                return Response(json.dumps({'jobs': [], 'dataVersion': 'preview-' + index['dataVersion'], 'previewOverview': {'total': subject._expected_public_total(index)}}).encode())
            return self.fetch(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            with self.assertRaisesRegex(RuntimeError, 'preview is empty'):
                subject.verify()

    def test_stale_homepage_script_reference_fails(self):
        def fetch(request, **kwargs):
            url = request.full_url
            if url == subject.ORIGIN + '/':
                page = (Path(subject.__file__).parents[1] / 'index.html').read_text('utf-8')
                return Response(page.replace('calendar-date.js?v=market-calendar-3', 'calendar-date.js?v=stale').encode())
            return self.fetch(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            with self.assertRaisesRegex(RuntimeError, 'asset reference mismatch'):
                subject.verify()

    def test_preload_cannot_hide_a_stale_execution_url(self):
        def fetch(request, **kwargs):
            if request.full_url == subject.ORIGIN + '/':
                html = self.fetch(request, **kwargs).read().decode()
                preload, separator, manifest = html.partition('id="appScripts"')
                self.assertIn('market-width.js?v=', preload)
                self.assertIn('market-width.js?v=', manifest)
                return Response((preload + separator + manifest.replace('market-width.js?v=', 'market-width.js?v=old-')).encode())
            return self.fetch(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            with self.assertRaisesRegex(subject.StillPropagating, 'reference mismatch: market-width'):
                subject.verify()

    def test_stale_reading_or_about_assets_block_release(self):
        for name in ('home.css', 'list-view.js', 'salary-display.js', 'market-width.js', 'guestbook.js', 'about.css', 'about.js'):
            def fetch(request, **kwargs):
                if request.full_url.startswith(subject.ORIGIN + '/' + name + '?'):
                    return Response(b'previous build')
                return self.fetch(request, **kwargs)
            with self.subTest(name=name), patch.object(subject, 'urlopen', side_effect=fetch):
                with self.assertRaisesRegex(subject.StillPropagating, 'asset mismatch: ' + re.escape(name)):
                    subject.verify()

    def test_wrong_asset_bytes_fail(self):
        with patch.object(subject, 'urlopen', return_value=Response(b'stale')):
            with self.assertRaisesRegex(RuntimeError, 'asset mismatch'):
                subject.verify()

    def test_known_client_block_is_explicitly_not_verified(self):
        report = []
        error = HTTPError('https://test', 403, 'Forbidden', {}, io.BytesIO(b'error code: 1010'))
        with patch.object(subject, 'urlopen', side_effect=error):
            self.assertFalse(subject.verify(report.append))
        self.assertIn('NOT verified', report[0])

    def test_other_forbidden_responses_still_fail(self):
        error = HTTPError('https://test', 403, 'Forbidden', {}, io.BytesIO(b'Other failure'))
        with patch.object(subject, 'urlopen', side_effect=error):
            with self.assertRaises(HTTPError):
                subject.verify()

    def test_private_data_becoming_public_fails(self):
        def fetch(request, **kwargs):
            url = request if isinstance(request, str) else request.full_url
            return Response(b'{}') if '/auth/preferences' in url else self.fetch(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            with self.assertRaisesRegex(RuntimeError, 'anonymous'):
                subject.verify()


class PropagationTests(unittest.TestCase):
    """Cloudflare needs seconds to propagate a new Worker version. The 7 Dec
    deploy (run 47769198774) failed because the edge still served the previous
    app.js 5 s after `wrangler deploy`; later checks served the new bytes."""

    def setUp(self):
        self.now, self.slept, self.reports = 0.0, [], []

    def sleep(self, seconds):
        self.slept.append(seconds)
        self.now += seconds

    def wait(self, check):
        return subject.wait_for_release(check, sleep=self.sleep, clock=lambda: self.now, report=self.reports.append)

    def test_previous_build_during_propagation_is_rechecked_until_live(self):
        seen = []
        def fetch(request, **kwargs):
            url = request.full_url
            # The first two rounds still see the previous build of app.js.
            if '/app.js?' in url and len([u for u in seen if '/app.js?' in u]) < 2:
                seen.append(url)
                return Response(b'previous build')
            seen.append(url)
            return release_response(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            checks, elapsed = self.wait(subject.verify)
        self.assertEqual(checks, 3)
        self.assertEqual(self.slept, [2, 3])
        self.assertEqual(elapsed, 5)
        self.assertIn('Production asset mismatch: app.js (live sha256', self.reports[0])
        self.assertIn('Rechecking in 2s', self.reports[0])

    def test_stale_dataset_is_rechecked_too(self):
        stale = {'n': 0}
        def fetch(request, **kwargs):
            if '/api/public-preview' in request.full_url and stale['n'] < 1:
                stale['n'] += 1
                return Response(b'{"jobs":[{}],"dataVersion":"preview-old","previewOverview":{"total":1}}')
            return release_response(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            self.assertEqual(self.wait(subject.verify)[0], 2)

    def test_release_that_never_arrives_fails_within_the_bound(self):
        with patch.object(subject, 'urlopen', side_effect=lambda request, **kwargs: Response(b'previous build')):
            with self.assertRaisesRegex(RuntimeError, r'asset mismatch.*did not serve this release after \d+ checks'):
                self.wait(subject.verify)
        self.assertLessEqual(sum(self.slept), subject.PROPAGATION_DEADLINE_S)
        self.assertGreater(sum(self.slept), subject.PROPAGATION_DEADLINE_S / 2, 'propagation gets minutes, not seconds')

    def test_privacy_boundary_failures_are_never_retried(self):
        def fetch(request, **kwargs):
            url = request.full_url
            if '/api/public-preview' in url:
                body = json.loads(release_response(request, **kwargs).read())
                body['jobs'] = [{'title': 'x', 'employerType': 'unlisted', 'descriptionHtml': '<p>private</p>'}]
                return Response(json.dumps(body).encode())
            return release_response(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=fetch):
            with self.assertRaisesRegex(RuntimeError, 'private descriptions'):
                self.wait(subject.verify)
        self.assertEqual(self.slept, [])

    def test_client_errors_fail_at_once_and_server_errors_are_retried(self):
        not_found = HTTPError('https://test', 404, 'Not Found', {}, io.BytesIO(b''))
        with patch.object(subject, 'urlopen', side_effect=not_found):
            with self.assertRaises(HTTPError):
                self.wait(subject.verify)
        self.assertEqual(self.slept, [])
        calls = {'n': 0}
        def flaky(request, **kwargs):
            calls['n'] += 1
            if calls['n'] == 1:
                raise HTTPError(request.full_url, 503, 'Unavailable', {}, io.BytesIO(b''))
            return release_response(request, **kwargs)
        with patch.object(subject, 'urlopen', side_effect=flaky):
            self.assertEqual(self.wait(subject.verify)[0], 2)


if __name__ == '__main__':
    unittest.main()

