"""Read-only verification of guest assets, privacy and the counter script.

Only fetch same-origin resources. Never execute the counter or submit a view.
"""
import hashlib
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.request import urlopen

from verify_application_assets import ORIGIN, StillPropagating, request, wait_for_release

ROOT = Path(__file__).resolve().parents[1]
GUEST_ASSETS = ('auth-guest.css', 'auth-guest.js', 'auth-login-design.css', 'auth-login.js')
PRIVATE_PATHS = ('/auth/session', '/jobs-index.json', '/jd-parts/00.json', '/account-auth.mjs')


def fetch_release(url, timeout):
    # Use the same descriptive deployment identity as the application check.
    return urlopen(request(url), timeout=timeout)


def check_asset(fetch, name):
    expected = (ROOT / name).read_bytes()
    digest = hashlib.sha256(expected).hexdigest()
    with fetch(f'{ORIGIN}/{name}?verify={digest}', timeout=15) as response:
        if response.status != 200 or response.read() != expected:
            raise StillPropagating(f'Production asset mismatch: {name}')


def verify(fetch=fetch_release, report=print):
    try:
        with fetch(ORIGIN + '/', timeout=15) as response:
            html = response.read().decode()
            if response.status != 200 or 'no-store' not in response.headers.get('cache-control', ''):
                raise AssertionError('Homepage unavailable or cacheable')
        preview = 'data-auth-state="guest"' in html
        login = 'data-auth-page="login"' in html
        if preview or not login:
            local = (ROOT / 'index.html').read_text('utf-8')
            pattern = re.compile(r'visitor-count\.js\?v=[A-Za-z0-9._-]+')
            references = pattern.findall(local)
            if not references or len(set(references)) != 1:
                raise RuntimeError('Missing or inconsistent local counter references')
            if pattern.findall(html) != references:
                raise StillPropagating('Production counter references differ from this release')
            check_asset(fetch, 'visitor-count.js')
        if preview:
            for name in GUEST_ASSETS:
                check_asset(fetch, name)
            with fetch(ORIGIN + '/api/public-preview?page=999', timeout=15) as response:
                data = json.loads(response.read())
                if response.status != 200 or not 0 < len(data['jobs']) <= 12:
                    raise AssertionError('Invalid preview size')
                for job in data['jobs']:
                    if any(field in job for field in ('descriptionHtml', 'description', 'descriptionText')) or len(job.get('previewSnippet', '')) > 241:
                        raise AssertionError('Full details in preview')
        if preview or login:
            for path in PRIVATE_PATHS:
                try:
                    with fetch(ORIGIN + path, timeout=15):
                        raise AssertionError('Unauthenticated protected endpoint was accessible: ' + path)
                except HTTPError as blocked:
                    if blocked.code != 401:
                        raise
            report('Protected job assets verified. Anonymous requests returned 401 on all four routes.')
    except HTTPError as exc:
        if exc.code == 403 and 'error code: 1010' in exc.read(4096).decode('utf-8', 'replace').lower():
            report('::error::Cloudflare 1010 blocked the deployment verifier. Live verification NOT performed.')
            return False
        raise
    report('Login gate verified.' if login and not preview else 'Production counter script verified without registering a view.')
    return True


def main():
    def check(report):
        if not verify(report=report):
            raise RuntimeError('Live guest verification blocked')
        return True

    verified = False
    try:
        wait_for_release(check)
        verified = True
    finally:
        summary = os.environ.get('GITHUB_STEP_SUMMARY')
        if summary:
            with Path(summary).open('a') as file:
                file.write('\nGuest and counter checks: ' + ('verified.' if verified else '**NOT VERIFIED**') + '\n')


if __name__ == '__main__':
    main()
