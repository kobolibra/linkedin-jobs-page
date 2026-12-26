import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publicDependencyTarget,verifyPublicAssets} from './public_assets.mjs';

test('public route references map to packaged files without weakening missing-asset checks',()=>{
  assert.equal(publicDependencyTarget('about'),'about.html');
  assert.equal(publicDependencyTarget('about/'),'about.html');
  assert.equal(publicDependencyTarget('login'),'login.html');
  assert.equal(publicDependencyTarget('privacy'),'privacy.html');
  assert.equal(publicDependencyTarget('auth/start/google'),null);
  assert.equal(publicDependencyTarget('missing-file.css'),'missing-file.css');
  assert.equal(publicDependencyTarget('jobs-index.json'),'jobs-index.json');
});

test('homepage /about link points to a registered public page and no invented NJ icon',()=>{
  const home=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const about=readFileSync(new URL('../about.html',import.meta.url),'utf8');
  const published=readFileSync(new URL('./browser_assets.mjs',import.meta.url),'utf8');
  assert.match(home,/class="nj-top-nav"[^>]*>\s*<a class="nj-about-link nav-control" href="\/about">About<\/a>/);
  assert.match(about,/href="\/" class="about-brand"[^>]*><img src="\/assets\/next-journey-mark\.svg\?v=9"/);
  assert.doesNotMatch(about,/about-brand-mark/);
  assert.match(home,/class="nj-brand-mark" src="\/assets\/next-journey-mark\.svg\?v=9"/);
  assert.match(about,/id="guestbook"/);
  assert.match(about,/href="\/\?guestbook=1"/);
  assert.match(readFileSync(new URL("../guestbook.js",import.meta.url),"utf8"),/url\.searchParams\.get\("guestbook"\) === "1"/);
  assert.doesNotMatch(about,/(?:THE NEXT CHAPTER|JEV)/);
  assert.match(published,/\'\/about.html\'/);
  assert.match(published,/\'\/about.css\'/);
  assert.match(published,/\'\/about.js\'/);
});

test('About sourcing and firm list match collector configuration',()=>{
 const about=readFileSync(new URL('../about.html',import.meta.url),'utf8');
 const source=readFileSync(new URL('./jobspy/fetch_linkedin_requests.py',import.meta.url),'utf8');
 const roster=about.match(/<div class="about-company-list">([\s\S]*?)<\/div>/)?.[1]||'';
 const companyConfig=source.match(/^COMPANIES = \{([\s\S]*?)^\}/m);
 assert.ok(companyConfig,'tracked company configuration exists');
 assert.equal([...companyConfig[1].matchAll(/^    "[^"]+": \{/gm)].length,20);
 assert.match(companyConfig[1],/"Standard Chartered Singapore": \{"canonical": "standard chartered singapore",\s*"company_id": "102867016", "variants": \[\], "regions": \("SG",\), "probe_regions": \("SG",\)/);
 assert.match(roster,/<span>Standard Chartered<\/span>/);
 assert.equal((roster.match(/<span>/g)||[]).length,18);
 assert.match(about,/track 18 selected institutions/);
 assert.match(roster,/<span>Schroders<\/span>/);
 assert.match(roster,/<span>Invesco<\/span>/);
 assert.match(source,/"Schroders": \{"canonical": "schroders", "company_id": "5494"/);
 assert.match(source,/"Invesco": \{"canonical": "invesco", "company_id": "3582438"/);
 assert.match(about,/supplement their LinkedIn listings with keyword searches/);
 assert.match(about,/Coverage is selective/);
});
test('About uses homepage vocabulary with one product thesis and six coherent sections',()=>{
 const about=readFileSync(new URL('../about.html',import.meta.url),'utf8');
 const home=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const styles=readFileSync(new URL('../about.css',import.meta.url),'utf8');
 assert.match(about,/<html lang="en">/);
 assert.doesNotMatch(about,/[\u4e00-\u9fff]/);
 assert.match(home,/Where finance<br><em>is hiring<\/em>/);
 assert.match(about,/From opportunity<br><em>to outcome/);
 // The reviewed single deck names every covered market and leaves availability
 // verification with the source listing. Keep both languages and access limits.
 const locale=readFileSync(new URL('../locale.js',import.meta.url),'utf8');
 const deck='Track hiring in mainland China, Hong Kong and Singapore. Check availability on the original listing.';
 assert.equal(about.match(/<p class="reader-deck">([^<]+)<\/p>/)?.[1],deck);
 assert.ok(locale.includes(deck+'|跟踪中国内地、香港和新加坡的招聘动态。请以原帖为准核实职位是否仍然开放。'));
 assert.match(about,/<span>Before sign-in<\/span><p>[^<]*up to 12 latest active listings[^<]*same public sample[^<]*Sign in with Google to search the full list/);
 assert.ok(locale.includes('查看市场概览和最多 12 条最新有效职位。各模式对同一公开样本进行筛选。使用 Google 登录后可搜索全部职位并管理申请。'));
 assert.equal((about.match(/<span>We don't /g)||[]).length,3,'three clear first-person product limitations');
 assert.doesNotMatch(about,/It does not /);
 assert.match(about,/No\. We don't submit applications/);

 assert.doesNotMatch(about,/Keep a record of the work|What you do next|Search, filter, investigate|One place to manage your journey|visualize the journey through My Journey/);
 assert.match(home,/The Landscape in Numbers/);
 assert.match(about,/The Landscape in Numbers/);
 assert.match(about,/Company Insight/);
 assert.match(about,/Role history/);
 assert.match(about,/My Journey/);
 assert.equal((about.match(/class="reader-hero"/g)||[]).length,1);
 assert.equal((about.match(/class="reader-deck"/g)||[]).length,1);
 assert.equal((about.match(/class="about-section" id="/g)||[]).length,6);
 assert.equal((about.match(/<details><summary>/g)||[]).length,4);
 const ids=['market','search','save','account','faq','guestbook'];
 for(const id of ids){assert.match(about,new RegExp('id="'+id+'"'));assert.match(about,new RegExp('href="#'+id+'"'));}
 assert.doesNotMatch(about,/See the market\.|Understand the market|Start with the wider view|Know where you stand|see the bigger picture|Narrow the field|More than a saved list/);
 assert.doesNotMatch(about,/class="about-start-nav"|class="about-closing"/);
 assert.match(styles,/\.about-facts\{/);
 assert.match(about,/\/about\.css\?v=[\w.-]+/);
});
test('About states source, update limitations and unsupported work explicitly',()=>{
 const about=readFileSync(new URL('../about.html',import.meta.url),'utf8');
 assert.match(about,/Listings come from LinkedIn, not employers’ career sites/);
 assert.match(about,/Check the original posting for availability/);
 assert.match(about,/We don't monitor new openings in real time/);
 assert.match(about,/We don't match roles to your résumé/);
 assert.match(about,/We don't tailor your CV or cover letter to individual job descriptions/);
 assert.doesNotMatch(about,/We check feeds|Every 6 hours/i);
 assert.match(about,/Site visits · last recorded/);
});
test('About accurately describes posting-day analytics, historical dates and manually tracked Sankey',()=>{
 const about=readFileSync(new URL('../about.html',import.meta.url),'utf8');
 const jobs=readFileSync(new URL('../job-applications.js',import.meta.url),'utf8');
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 assert.match(about,/The axes show average and median days since first recorded; reposting does not reset listing age/);
 assert.match(about,/a line points to its plotted position/);
 assert.match(about,/Job descriptions are not searched/);
 assert.match(about,/groups roles by the date we recorded the listing or its repost\. Listing age and the date filter use the first recorded date/);
 assert.match(about,/Record each stage yourself/);
 assert.match(about,/Your history is preserved/);
 assert.match(about,/width of each flow represents the number of roles, not the likelihood of an offer/);
 assert.match(about,/regardless of the job-list filters/);
 assert.match(about,/does not assess your suitability for the role/);
 assert.match(about,/12 latest active listings/);
 assert.match(about,/Swipe left/);
 assert.match(about,/limited to 500 characters/);
 assert.match(jobs,/const stages=\[\['saved','Saved'\]/);
 assert.match(jobs,/const data=graph\(visible,states,\{regions\}\)/);
 assert.match(about,/Direct mode/);assert.match(about,/Agency mode/);assert.match(about,/Full mode/);
 assert.match(app,/const ROLE_API_ENDPOINT="\/api\/role-intelligence\/analyze"/);
});
test('About preserves all external routes and private asset boundaries',()=>{
 const about=readFileSync(new URL('../about.html',import.meta.url),'utf8');
 const home=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const published=readFileSync(new URL('./browser_assets.mjs',import.meta.url),'utf8');
 assert.match(home,/class="nj-top-nav"[^>]*>\s*<a class="nj-about-link nav-control" href="\/about">About<\/a>/);
 for(const link of ['\/','\/login','\/privacy','\/\?guestbook=1'])assert.ok(about.includes('href="'+link+'"'),link);
 assert.match(about,/href="\/" class="about-brand"[^>]*><img src="\/assets\/next-journey-mark\.svg\?v=9"/);
 assert.match(readFileSync(new URL('../guestbook.js',import.meta.url),'utf8'),/url\.searchParams\.get\("guestbook"\) === "1"/);
 for(const asset of ['about.html','about.css','about.js'])assert.ok(published.includes("'\/"+asset+"'"));
 assert.doesNotMatch(about,/JEV|about-brand-mark/);
});

test('NJ wordmark keeps the same outline across themes and a separate small icon',()=>{
  const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const paths=name=>[...read('assets/next-journey-'+name+'.svg').matchAll(/<path [^>]*d="([^"]+)"/g)].map(m=>m[1]);
  const mark=paths('mark');
  assert.equal(mark.length,2);
  assert.deepEqual(paths('mark-light'),mark);
  assert.deepEqual(paths('mark-mono'),mark);
  assert.match(read('assets/next-journey-favicon.svg'),/viewBox="0 0 16 16"/);
  assert.notDeepEqual(paths('favicon'),mark);
  for(const css of ['workspace.css','about.css','auth-login-design.css'])
    assert.ok(read(css).includes('/assets/next-journey-mark-light.svg?v=9'),css);
});

test('NJ tab and installed icons use the same version and fallback artwork',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url));
  for(const page of ['index','about','login','privacy']){
    const html=read(page+'.html').toString();
    assert.ok(html.includes('src="/assets/next-journey-mark.svg?v=9"'),page);
    assert.ok(html.includes('rel="icon" type="image/svg+xml" sizes="any" href="/assets/next-journey-favicon.svg?v=9"'),page);
    for(const [,url] of html.matchAll(/href="(\/(?:assets\/next-journey-[^"]+\.png|site\.webmanifest)[^"]*)"/g)){
      assert.ok(url.endsWith('?v=9'),page+' '+url);
    }
  }
  for(const {src} of JSON.parse(read('site.webmanifest')).icons){
    assert.ok(src.endsWith('?v=9'),src);
    assert.ok(read(src.slice(1).split('?')[0]).length>0);
  }
  assert.deepEqual(read('apple-touch-icon.png'),read('assets/next-journey-apple-touch-icon.png'));
  const ico=read('favicon.ico');
  assert.equal(ico.readUInt16LE(4),3);
  for(const [i,size] of [16,32,48].entries()){
    const entry=6+16*i,offset=ico.readUInt32LE(entry+12);
    const png=ico.subarray(offset,offset+ico.readUInt32LE(entry+8));
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
    if(size>16)assert.deepEqual(png,read('assets/next-journey-favicon-'+size+'.png'));
  }
});

test('both public guides share navigation and Privacy has four readable chapters and a public deletion warning',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 for(const name of ['privacy.html','about.html']){
  const h=read(name);
  for(const target of ['/#market','/#roles','/#my-jobs'])assert.ok(h.includes('href="'+target+'"'));
  assert.match(h,/class="reader-contents" open/);assert.match(h,/class="reader-article"/);
 }
 const privacy=read('privacy.html');
 for(const id of ['sign-in','sync','analysis','deletion']){
  assert.ok(privacy.includes('href="#'+id+'"'));assert.ok(privacy.includes('id="'+id+'"'));
 }
 assert.match(privacy,/Messages are public/);assert.match(privacy,/Do not post your email address/);
 assert.match(privacy,/href="\/\?guestbook=1"/);
});
