import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const guestAuth = read('auth-guest.js');
const login = read('login.html');
const account = read('account.js');
const identity = read('account-identity.css');
const guestbook = read('guestbook.js');
const app = read('app.js');
const listCss = read('styles-list.css');
const index = read('index.html');

test('sign-in dialog moves initial focus off the brand and clears inherited text selection', () => {
  assert.match(guestAuth, /showModal\(\);loginDialog\.querySelector\('#signInTitle'\)\?\.focus\(\{preventScroll:true\}\);window\.getSelection\?\.\(\)\?\.removeAllRanges\(\)/);
  assert.match(guestAuth, /querySelector\('#signInTitle'\)\?\.setAttribute\('tabindex','-1'\)/);
  assert.match(read('auth-login-design.css'), /\.auth-modal #signInTitle:focus\{outline:none\}/);
});

test('shared sign-in copy has no trailing period', () => {
  assert.match(login, /New accounts are created automatically<\/p>/);
  assert.doesNotMatch(login, /New accounts are created automatically\./);
});

test('account button uses a theme-aware icon with an accessible name', () => {
  assert.match(account, /<svg class="account-person-icon"[^>]*aria-hidden="true"/);
  assert.match(account, /class="account-trigger"[^>]*aria-label="账号设置"/);
  assert.match(identity, /\.account-person-icon\{[^}]*stroke:currentColor/);
});

test('public feedback moves out of floating corners without dropping its dialog or deep link', () => {
  assert.doesNotMatch(guestbook,/gb-fab/);
  assert.match(guestbook,/data-open-guestbook/);
  assert.match(guestbook,/url.searchParams.get\("guestbook"\) === "1"/);
  assert.match(guestbook,/class="gb-modal" role="dialog" aria-modal="true" aria-labelledby="gbTitle"/);
  assert.match(guestbook,/aria-describedby="gbNotice"/);
  assert.match(guestbook,/Post publicly/);
  assert.match(guestbook,/Reply publicly/);
});

test('account and list assets are versioned and preloads match executed scripts', () => {
  const scripts = JSON.parse(index.match(/id="appScripts">([^<]+)/)[1]);
  for (const path of ['styles-list.css', 'auth.css', 'account.js', 'app.js', 'guestbook.js']) {
    assert.ok(index.includes(path+'?v='),path+' needs a cache key');
  }
  const preloads = [...index.matchAll(/rel="preload" as="script" href="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(preloads.sort(),scripts.sort());
});
