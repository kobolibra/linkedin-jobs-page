"""Verify deployed assets AND live RSS-derived public preview before declaring success.

The full jobs index is authenticated. The public-preview route exposes a
bounded, redacted sample plus a version/role count, so it is safe to confirm
the deployed dataset without signing in or publishing private job details.
"""
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ORIGIN = 'https://linkedin.claudecowork.workers.dev'
# A new Worker version takes seconds to reach every Cloudflare location
# ("deployment propagation"); until then the edge serving this runner can
# return the previous build. Polling only ~5 s failed 4 of 100 deploys, each
# with the previous app.js or dataset still live. Wait for propagation with
# backoff, but never past this bound.
PROPAGATION_DEADLINE_S = 180
PROPAGATION_BACKOFF_S = (2, 3, 5, 8, 13, 20, 30)


class StillPropagating(RuntimeError):
    """Production still serves the previous build; retry until the deadline."""


# The default Python-urllib User-Agent is blocked by workers.dev Browser
# Integrity Check (Cloudflare 1010). Use a truthful, descriptive verifier UA.
HEADERS = {'Cache-Control': 'no-cache', 'User-Agent': 'NextJourney-DeployVerifier/1.0'}
LINKEDIN_JOB = re.compile(r'^https://(?:[a-z]{2,3}\.)?linkedin\.com/jobs/view/', re.I)


def request(url):
    return Request(url, headers=HEADERS)


def _expected_public_total(index):
    return sum(
        1 for job in index['jobs']
        if isinstance(job, dict)
        and job.get('jobStatus') != 'expired'
        and job.get('location') in ('CN', 'HK', 'SG')
        and job.get('title') and job.get('company')
        and LINKEDIN_JOB.match(str(job.get('link') or ''))
    )


# Check the shared visual and interaction layers as well as the app shell.
# Keep the page reference and byte checks on the same manifest.
RELEASE_PAGES = {
    '/': ('index.html', (
        'workspace.js', 'list-query.js', 'job-applications.js', 'porcelain.css', 'calendar-date.js', 'app.js',
        'employer-mode.js', 'account.js', 'locale.js', 'top30-layout.js', 'company-logos.js', 'cn-city-map.js',
        'list-view.js', 'salary-display.js', 'market-width.js', 'guestbook.js',
    )),
    '/about': ('about.html', ('about.css', 'about.js', 'locale.js')),
}


def homepage_release(root):
    """Reproduce the ordered public CSS bundle independently of the Worker."""
    html = (root / 'index.html').read_text('utf-8')
    sheets = []

    def link(match):
        sheets.append((root / match[1]).read_bytes())
        return '<link rel="stylesheet" href="/porcelain.css?v=1" />' if len(sheets) == 1 else ''

    html = re.sub(r'<link rel="stylesheet" href="/?([\w-]+\.css)[^"]*" />', link, html)
    if not sheets:
        raise RuntimeError('Missing homepage styles')
    return html, b'\n'.join(sheets)


def verify_page(root, route, document, assets):
    local = homepage_release(root)[0] if route == '/' else (root / document).read_text('utf-8')
    with urlopen(request(ORIGIN + route), timeout=20) as response:
        if response.status != 200:
            raise RuntimeError(f'Production page is unavailable: {route}')
        live = response.read().decode('utf-8')
    for name in assets:
        # A matching preload alone must not mask a stale execution URL.
        pattern = re.compile(r'(?<![a-zA-Z0-9._-])' + re.escape(name) + r'\?v=[A-Za-z0-9._-]+')
        references = pattern.findall(local)
        if not references or len(set(references)) != 1:
            raise RuntimeError(f'Missing or inconsistent release references for {name} in {document}')
        if pattern.findall(live) != references:
            raise StillPropagating(f'Production asset reference mismatch: {name} on {route} (expected {references[0]})')


def _verify():
    root = Path(__file__).resolve().parents[1]
    index = json.loads((root / 'jobs-index.json').read_text('utf-8'))
    version_doc = json.loads((root / 'jobs-version.json').read_text('utf-8'))
    version = index.get('dataVersion')
    expected_total = _expected_public_total(index)
    if not isinstance(version, str) or not re.fullmatch(r'[a-f0-9]{64}', version):
        raise RuntimeError('Invalid local jobs index version')
    if version_doc.get('dataVersion') != version or expected_total <= 0:
        raise RuntimeError('Local index/version mismatch or empty jobs dataset')

    # Keep SHA checks and HTML references aligned with the checked-in release.
    # A pinned literal asset version caused a false failure after the date fix.
    tracked_assets = dict.fromkeys(name for _, assets in RELEASE_PAGES.values() for name in assets)
    for name in tracked_assets:
        expected = homepage_release(root)[1] if name == 'porcelain.css' else (root / name).read_bytes()
        digest = hashlib.sha256(expected).hexdigest()
        with urlopen(request(f'{ORIGIN}/{name}?verify={digest}'), timeout=20) as response:
            actual = hashlib.sha256(response.read()).hexdigest()
            if response.status != 200 or actual != digest:
                raise StillPropagating(f'Production asset mismatch: {name} (live sha256 {actual[:12]}, release {digest[:12]})')

    for route, (document, assets) in RELEASE_PAGES.items():
        verify_page(root, route, document, assets)
    print(f'Production release verified: {len(tracked_assets)} asset hashes and references on {", ".join(RELEASE_PAGES)}')

    # This endpoint is expressly public and exposes no protected job index.
    # Exact version and eligible-role count prove the deployment contains the
    # freshly published RSS dataset, not merely a successful Worker upload.
    with urlopen(request(f'{ORIGIN}/api/public-preview?verify={version}'), timeout=20) as response:
        if response.status != 200:
            raise RuntimeError('Production public preview is unavailable')
        preview = json.loads(response.read().decode('utf-8'))
        jobs = preview.get('jobs')
        overview = preview.get('previewOverview') or {}
        if preview.get('dataVersion') != 'preview-' + version:
            live = str(preview.get('dataVersion') or '')[8:24]
            raise StillPropagating(f'Production jobs version does not match the canonical RSS index (live {live}, release {version[:16]})')
        if not isinstance(jobs, list) or not 0 < len(jobs) <= 12:
            raise RuntimeError('Production jobs preview is empty or exceeds its public limit')
        if overview.get('total') != expected_total:
            raise RuntimeError('Production jobs count does not match the canonical RSS index')
        if index.get('employerModeSchema') == 1:
            if preview.get('employerModeSchema') != 1:
                raise RuntimeError('Production preview missing employer-mode schema')
            scoped = preview.get('previewOverviewByMode') or {}
            direct_index = {**index, 'jobs': [row for row in index['jobs'] if row.get('employerType') == 'direct_employer']}
            direct = _expected_public_total(direct_index)
            if scoped.get('direct', {}).get('total') != direct or scoped.get('agency', {}).get('total') != expected_total - direct:
                raise RuntimeError('Production employer-mode totals do not match canonical index')
            if any('employerType' not in row for row in jobs):
                raise RuntimeError('Production sample missing employer types')
            print(f'Production employer modes verified: Direct {direct}, Agency {expected_total-direct}, Full {expected_total}')
        if any('descriptionHtml' in item or 'description' in item for item in jobs):
            raise RuntimeError('Production preview unexpectedly contains private descriptions')
    print(f'Production RSS payload verified: {expected_total} eligible roles, version {version[:16]}')

    try:
        with urlopen(request(ORIGIN + '/auth/preferences?since=0'), timeout=20):
            raise RuntimeError('Private preferences unexpectedly accepted an anonymous request')
    except HTTPError as error:
        if error.code != 401:
            raise


def verify(report=print):
    try:
        _verify()
        return True
    except HTTPError as error:
        body = error.read(4096).decode('utf-8', 'replace')
        if error.code == 403 and 'error code: 1010' in body.lower():
            report('::error::Cloudflare 1010 blocked deployment verification. Live app and RSS payload were NOT verified. This must not be reported as a completed release.')
            return False
        raise


def wait_for_release(check=verify, deadline_s=PROPAGATION_DEADLINE_S, backoff=PROPAGATION_BACKOFF_S,
                     sleep=time.sleep, clock=time.monotonic, report=print):
    """Re-check production until it serves this release, within a fixed bound.

    Only conditions that propagation explains are retried: the previous build's
    bytes, homepage or dataset, network errors and 5xx/429 responses. A broken
    privacy boundary, a wrong count for the released dataset or any other 4xx
    fails at once.
    """
    started, attempt = clock(), 0
    while True:
        attempt += 1
        try:
            if check(report):
                return attempt, clock() - started
            error = RuntimeError('Live RSS payload verification blocked by Cloudflare')
        except StillPropagating as exc:
            error = exc
        except HTTPError as exc:
            if exc.code < 500 and exc.code != 429:
                raise
            error = exc
        except (URLError, TimeoutError, ConnectionError) as exc:
            error = exc
        elapsed = clock() - started
        wait = backoff[min(attempt - 1, len(backoff) - 1)]
        if elapsed + wait > deadline_s:
            raise RuntimeError(f'{error}; production still did not serve this release after {attempt} checks in {elapsed:.0f}s') from error
        report(f'Check {attempt} at {elapsed:.0f}s: {error}. Rechecking in {wait}s while the deployment propagates.')
        sleep(wait)


if __name__ == '__main__':
    checks, elapsed = wait_for_release()
    print(f'Production application assets AND published RSS job data verified (check {checks}, {elapsed:.0f}s after verification began).')
