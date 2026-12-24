/* First-screen delivery contract: the brand serif is self-hosted and arrives with
   the document, its faces render exactly as the Google Fonts faces did, the
   reader's theme is applied before first paint, and phones see the same masthead
   content reflowed so the key figures fit on screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {brotliDecompressSync} from 'node:zlib';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const index = read('index.html'), about = read('about.html'), styles = read('styles.css'), home = read('home.css');
const workspace=read('workspace.css'), wiring=read('workspace.js');
const app = read('app.js'), headers = read('_headers'), build = read('scripts/build_brand_serif.py');

const faces = [...styles.matchAll(/@font-face\{([^}]*)\}/g)].map(m => m[1])
  .filter(body => /font-family:"Next Journey Serif"/.test(body))
  .map(body => ({
    style: body.match(/font-style:(\w+)/)?.[1],
    weight: body.match(/font-weight:([\d ]+)/)?.[1].trim(),
    display: body.match(/font-display:(\w+)/)?.[1],
    src: body.match(/src:url\("([^"]+)"\) format\("woff2"\)/)?.[1],
    range: body.match(/unicode-range:([^;]+)/)?.[1],
  }));
const preloads = html => [...html.matchAll(/<link rel="preload" href="([^"]+)" as="font"([^>]*)>/g)].map(m => ({href: m[1], attrs: m[2]}));
const file = src => new URL('../' + src.replace(/^\//, '').split('?')[0], import.meta.url);
const inRange = (range, cp) => range.split(',').some(part => {
  const [lo, hi] = part.trim().replace('U+', '').split('-').map(x => parseInt(x, 16));
  return cp >= lo && cp <= (hi ?? lo);
});

test('public pages load no Google Fonts and every serif stack starts with the self-hosted face', () => {
  for (const page of ['index.html', 'about.html', 'login.html', 'privacy.html']) {
    assert.doesNotMatch(read(page), /fonts\.(googleapis|gstatic)\.com/, page);
  }
  for (const sheet of ['styles.css', 'home.css', 'next-journey-masthead.css', 'about.css']) {
    for (const stack of read(sheet).matchAll(/[^;{]*"Source Serif 4"[^;}]*/g)) {
      assert.match(stack[0], /"Next Journey Serif","Source Serif 4"/, sheet + ': ' + stack[0].trim().slice(0, 90));
    }
  }
});

test('faces mirror what Google Fonts served: roman 400/600/700, italic 500, swap', () => {
  const roman = faces.filter(f => f.style === 'normal'), italic = faces.filter(f => f.style === 'italic');
  // A 500 request (figure titles) must keep resolving to the 400 face, as it did with Google's faces.
  assert.deepEqual([...new Set(roman.map(f => f.weight))].sort(), ['400', '600', '700']);
  assert.deepEqual([...new Set(italic.map(f => f.weight))], ['500']);
  for (const f of faces) {
    assert.equal(f.display, 'swap', f.src);
    assert.match(f.src, /^\/assets\/fonts\/next-journey-serif-[a-z-]+\.woff2\?v=\d+$/);
    assert.ok(existsSync(file(f.src)), f.src);
    assert.equal(readFileSync(file(f.src)).subarray(0, 4).toString('latin1'), 'wOF2', f.src);
    assert.ok(f.range, 'every face declares its unicode-range: ' + f.src);
  }
  const latin = roman.filter(f => inRange(f.range, 0x61)), ext = roman.filter(f => inRange(f.range, 0x113));
  assert.equal(latin.length, 3, 'one latin face per weight');
  assert.equal(ext.length, 3, 'Latin Extended (e.g. "Alētheia Capital") has its own faces');
  assert.ok(ext.every(f => !inRange(f.range, 0x61)), 'the extended file is never needed for basic Latin');
  assert.match(latin.find(f => f.weight === '400').src, /next-journey-serif-regular\.woff2/);
});

test('preloads fetch exactly the first-screen faces and match their @font-face URLs', () => {
  const srcs = new Set(faces.map(f => f.src));
  const home = preloads(index), aboutPage = preloads(about);
  assert.deepEqual(home.map(p => p.href.split('?')[0]), ['/assets/fonts/next-journey-serif-regular.woff2', '/assets/fonts/next-journey-serif-italic-masthead.woff2']);
  assert.deepEqual(aboutPage.map(p => p.href.split('?')[0]), ['/assets/fonts/next-journey-serif-regular.woff2']);
  let bytes = 0;
  for (const p of home.concat(aboutPage)) {
    assert.ok(srcs.has(p.href), 'preload must reuse the exact @font-face URL: ' + p.href);
    assert.match(p.attrs, /type="font\/woff2"/);
    assert.match(p.attrs, /crossorigin/, 'font preloads are CORS requests, or the browser fetches twice');
  }
  for (const p of home) bytes += statSync(file(p.href)).size;
  assert.ok(bytes <= 56 * 1024, 'critical font bytes stay small: ' + bytes);
  // The preload must come before the stylesheets so it starts with the document.
  assert.ok(index.indexOf('next-journey-serif-regular.woff2') < index.indexOf('<link rel="stylesheet"'));
});

test('the masthead italic subset covers its line and is declared last so it wins', () => {
  const line = index.match(/<p class="nj-market-statement">(?:<span>[^<]*<\/span>)*<span>([^<]*)<\/span><\/p>/)?.[1];
  assert.equal(line, 'Find your next move.');
  assert.equal(build.match(/MASTHEAD_ITALIC_TEXT = '([^']*)'/)?.[1], line, 'build script subsets the same text');
  const italic = faces.filter(f => f.style === 'italic');
  const masthead = italic.at(-1);
  assert.match(masthead.src, /next-journey-serif-italic-masthead\.woff2/);
  for (const ch of line) assert.ok(inRange(masthead.range, ch.codePointAt(0)), 'masthead italic covers ' + JSON.stringify(ch));
  assert.ok(italic.some(f => /next-journey-serif-italic\.woff2/.test(f.src) && inRange(f.range, 0x61)), 'full italic remains for any other text');
});

// Minimal WOFF2 reader: table directory + one brotli stream (W3C WOFF2 §5).
function woff2Tables(buffer) {
  const known = ['cmap','head','hhea','hmtx','maxp','name','OS/2','post','cvt ','fpgm','glyf','loca','prep','CFF ','VORG','EBDT','EBLC','gasp','hdmx','kern','LTSH','PCLT','VDMX','vhea','vmtx','BASE','GDEF','GPOS','GSUB','EBSC','JSTF','MATH','CBDT','CBLC','COLR','CPAL','SVG ','sbix','acnt','avar','bdat','bloc','bsln','cvar','fdsc','feat','fmtx','fvar','gvar','hsty','just','lcar','mort','morx','opbd','prop','trak','Zapf','Silf','Glat','Gloc','Feat','Sill'];
  const count = buffer.readUInt16BE(12), compressed = buffer.readUInt32BE(20);
  let at = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const b = buffer[at++]; v = v * 128 + (b & 127); if (!(b & 128)) return v; } throw Error('bad UIntBase128'); };
  const tables = [];
  for (let i = 0; i < count; i++) {
    const flags = buffer[at++];
    const tag = (flags & 63) === 63 ? buffer.toString('latin1', at, at += 4) : known[flags & 63];
    const version = flags >> 6, length = base128();
    const transformed = ['glyf', 'loca'].includes(tag) ? version !== 3 : version !== 0;
    tables.push({tag, length: transformed ? base128() : length});
  }
  const data = brotliDecompressSync(buffer.subarray(at, at + compressed));
  let offset = 0;
  return Object.fromEntries(tables.map(t => { const slice = data.subarray(offset, offset + t.length); offset += t.length; return [t.tag, slice]; }));
}
function names(table) {
  const count = table.readUInt16BE(2), strings = table.readUInt16BE(4), out = [];
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    if (table.readUInt16BE(r) !== 3) continue;
    const id = table.readUInt16BE(r + 6), length = table.readUInt16BE(r + 8), offset = table.readUInt16BE(r + 10);
    out.push([id, table.subarray(strings + offset, strings + offset + length).swap16().toString('utf16le')]);
  }
  return out;
}

test('font files carry the renamed family, keep the licence notices and Google\'s unhinted-font fix', () => {
  for (const src of new Set(faces.map(f => f.src))) {
    const tables = woff2Tables(readFileSync(file(src)));
    const records = names(Buffer.from(tables.name));
    assert.equal(records.find(([id]) => id === 1)?.[1], 'Next Journey Serif', src);
    // SIL OFL Reserved Font Name 'Source': only the copyright and trademark notices may mention it.
    assert.deepEqual([...new Set(records.filter(([, s]) => /Source/.test(s)).map(([id]) => id))].sort((a, b) => a - b), [0, 7], src);
    assert.match(records.find(([id]) => id === 13)?.[1] || '', /SIL Open Font License/, src);
    assert.ok(tables.gasp && tables.prep, 'gasp + prep keep Windows and FreeType rendering identical: ' + src);
  }
});

test('the reader\'s theme is applied before first paint and the browser chrome follows it', () => {
  const head = index.slice(0, index.indexOf('</head>'));
  const bootstrap = head.indexOf("localStorage.getItem('theme')");
  assert.ok(bootstrap > 0 && bootstrap < head.indexOf('<link rel="stylesheet"'), 'theme script runs before any stylesheet');
  assert.match(head, /prefers-color-scheme: dark/);
  assert.match(head, /<meta name="theme-color" content="#f6f6f6" \/>/);
  assert.match(head, /t==='dark'\?'#132333':'#f6f6f6'/);
  assert.match(app, /meta\[name="theme-color"\]'\)\?\.setAttribute\('content',t==='dark'\?'#132333':'#f6f6f6'\)/);
  assert.match(headers, /\/assets\/fonts\/next-journey-serif-\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
});

test('one active total above market rows, three secondary metrics, and a source timestamp not a fourth column', () => {
  const stats = index.slice(index.indexOf('<div class="stats'), index.indexOf('<p class="nj-numbers-foot'));
  assert.deepEqual([...stats.matchAll(/<div class="stat ([^"]+)">/g)].map(m => m[1].split(' ').pop()), ['stat-postings', 'stat-orgs', 'stat-week', 'stat-age']);
  assert.doesNotMatch(index, /stat-meta-group|stat-status|class="stat-meta"/, 'freshness and visits no longer sit in a fifth, different column');
  const foot = index.slice(index.indexOf('<p class="nj-numbers-foot'), index.indexOf('</p>', index.indexOf('<p class="nj-numbers-foot')));
  for (const part of ['class="nj-source">Source <span aria-hidden="true">/</span> LinkedIn</span>', 'id="stat-updated"', 'Last Updated', 'Visits', 'id="busuanzi_value_site_pv"']) {
    assert.ok(foot.includes(part), 'footnote carries ' + part);
  }
  assert.match(foot, /class="nj-visits" hidden aria-hidden="true"/, 'count homepage visits without displaying them in the masthead');
  const folio = index.slice(index.indexOf('<div class="nj-masthead-folio">'), index.indexOf('</div>', index.indexOf('<div class="nj-masthead-folio">')));
  assert.ok(folio.indexOf('nj-data-intro') >= 0 && folio.indexOf('nj-data-intro') < folio.indexOf('nj-browse-roles'), 'the ledger title leads the folio');
  assert.doesNotMatch(folio, /nj-source/);
  const band = home.slice(home.indexOf('/* ---------- Metric band'), home.indexOf('/* ---------- Figure frame'));
  assert.match(workspace, /#market>\.stats\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(workspace, /#market \.stats>\.stat\.stat-postings\{display:none\}/);
  assert.match(index, /id="nj-coverage-total"/);
  assert.ok(wiring.includes("$('.nj-market-panel').append($('.nj-numbers-foot'))"),'provenance belongs to coverage, not the ledger');
  assert.match(band, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\);/);
  // The ledger stays in the quiet fine-line system the owner chose ("Make metric divider quiet").
  assert.doesNotMatch(band, /border-top:1px solid var\(--h-ink\)/);
  // Only the signed figure carries the trend colour.
  assert.match(band, /\.stat-note\[data-trend="down"\] \.stat-delta\{color:var\(--h-down\)\}/);
  assert.doesNotMatch(home, /\.stat-note\[data-trend="(?:up|down)"\]\{color/);
  assert.match(app, /delta\.className='stat-delta';/);
  assert.match(app, /\(change>0\?'\+':'\\u2212'\)/);
});

test('the hero keeps the approved owner copy and puts search, not a second all-jobs footer, under it', () => {
  const hero=index.slice(index.indexOf('<div class="nj-hero-left">'),index.indexOf('<aside class="nj-market-panel"'));
  assert.match(hero, /The Hiring Landscape/);
  assert.match(hero, /Where finance<br><em>is hiring<\/em>/);
  assert.ok(hero.includes('<span>Watch the market.</span><span>Glean signal from the noise.</span><span>Find your next move.</span>'));
  assert.match(wiring,/['"]\.nj-hero-left['"]\)\.append\(form\)/);
  assert.match(workspace, /\.nj-masthead-top>\.nj-masthead-folio\{display:none\}/);
  // 1,360px including two 40px gutters yields the agreed 1,280px data measure.
  assert.match(workspace, /\.shell\{max-width:1360px;[^}]*padding-inline:40px/);
  assert.match(workspace, /#market \.nj-hero-grid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,\.92fr\)/);
});

test('phone keeps the headline and tagline, search, three vertical coverage rows, and the three-metric ledger', () => {
  const list=index.match(/<div class="nj-market-list"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'';
  assert.deepEqual([...list.matchAll(/class="nj-market-row" data-region="(\w+)"/g)].map(m=>m[1]),['CN','HK','SG']);
  assert.equal([...list.matchAll(/class="nj-share-track"/g)].length,3);
  assert.match(index, /class="nj-by-market" aria-expanded="true" aria-controls="coverageRegions"/);
  const phone=workspace.slice(workspace.indexOf('@media(max-width:760px){',workspace.indexOf('/* Approved editorial composition')));
  assert.match(phone, /#market \.nj-hero-grid\{display:block/);
  assert.match(phone, /#market \.nj-market-panel\{margin-top:/);
  assert.match(phone, /#market \.nj-market-list \.nj-market-row\{grid-template-columns:/);
  assert.match(phone, /\.njw-destinations\{display:grid;grid-template-columns:repeat\(3,1fr\)/);
});
