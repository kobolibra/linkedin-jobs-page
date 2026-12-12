from contextlib import redirect_stdout
import io
import json
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit

import verify_visitor_counter as subject


class Response(io.BytesIO):
    status = 200
    headers = {'cache-control': 'no-store'}


class VerificationTests(unittest.TestCase):
    def setUp(self):
        self.urls = []
        self.home = (subject.ROOT / 'index.html').read_bytes()
        self.preview = [{'title': 'Public role'}]
        self.files = {name: (subject.ROOT / name).read_bytes() for name in (
            'visitor-count.js', 'auth-guest.css', 'auth-guest.js', 'auth-login-design.css', 'auth-login.js')}
        self.private = ('/auth/session', '/jobs-index.json', '/jd-parts/00.json', '/account-auth.mjs')

    def fetch(self, url, **kwargs):
        self.urls.append(url)
        self.assertTrue(url.startswith(subject.ORIGIN + '/'))
        path = urlsplit(url).path
        if path == '/':
            return Response(self.home)
        if path in self.private:
            raise HTTPError(url, 401, 'Unauthorized', {}, io.BytesIO())
        if path == '/api/public-preview':
            return Response(json.dumps({'jobs': self.preview}).encode())
        return Response(self.files[path[1:]])

    def guest(self):
        self.home = self.home.replace(b'<html ', b'<html data-auth-state="guest" ')

    def test_protected_login_checks_direct_assets_without_loading_a_counter(self):
        self.home = b'<main data-auth-page="login">Sign in</main>'
        self.assertTrue(subject.verify(self.fetch))
        self.assertEqual([urlsplit(url).path for url in self.urls], ['/', *self.private])

    def test_guest_checks_actual_release_files_and_denies_all_protected_routes(self):
        self.guest()
        self.assertTrue(subject.verify(self.fetch))
        self.assertCountEqual([urlsplit(url).path for url in self.urls],
                              ['/', '/api/public-preview', *self.private, *('/'+s for s in self.files)])

    def test_descriptive_read_only_client_never_registers_a_view(self):
        def read(req, timeout):
            self.assertEqual(req.get_method(), 'GET')
            self.assertIn('NextJourney-DeployVerifier', req.get_header('User-agent'))
            return self.fetch(req.full_url)
        with patch.object(subject, 'urlopen', side_effect=read):
            self.assertTrue(subject.verify())
        self.assertEqual([urlsplit(url).path for url in self.urls], ['/', '/visitor-count.js'])

    def test_known_client_block_fails_the_step_and_summary(self):
        def block(*args, **kwargs):
            raise HTTPError('https://test', 403, 'Forbidden', {}, io.BytesIO(b'error code: 1010'))
        reports = []
        self.assertFalse(subject.verify(block, reports.append))
        self.assertIn('::error::', reports[0])
        with tempfile.TemporaryDirectory() as tmp, patch.object(subject, 'urlopen', side_effect=block) as network:
            path = subject.Path(tmp) / 'summary'
            with patch.dict(subject.os.environ, GITHUB_STEP_SUMMARY=str(path)), redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(RuntimeError, 'blocked'):
                    subject.main()
            self.assertEqual(network.call_count, 1)
            self.assertIn('NOT VERIFIED', path.read_text())

    def test_unrelated_http_errors_still_fail(self):
        for code in [403, 404, 502]:
            def fail(*args, **kwargs):
                raise HTTPError('https://test', code, 'Failed', {}, io.BytesIO(b'other failure'))
            with self.assertRaises(HTTPError):
                subject.verify(fail)

    def test_wrong_or_stale_published_assets_still_fail(self):
        self.guest()
        for name in self.files:
            with patch.dict(self.files, {name: b'old release'}), self.assertRaises(subject.StillPropagating):
                subject.verify(self.fetch)
        self.home = self.home.replace(b'visitor-count.js?v=', b'visitor-count.js?v=old-', 1)
        with self.assertRaises(subject.StillPropagating):
            subject.verify(self.fetch)

    def test_empty_oversized_or_unredacted_preview_fails(self):
        self.guest()
        for preview in ([], [{}]*13, [{'descriptionHtml':'private'}], [{'previewSnippet':'x'*242}]):
            self.preview = preview
            with self.assertRaises(AssertionError):
                subject.verify(self.fetch)

    def test_anonymous_access_still_fails(self):
        self.guest()
        for path in self.private:
            def leak(url, **kwargs):
                return Response(b'{}') if url.endswith(path) else self.fetch(url)
            with self.assertRaisesRegex(AssertionError, 'accessible'):
                subject.verify(leak)


if __name__ == '__main__':
    unittest.main()
