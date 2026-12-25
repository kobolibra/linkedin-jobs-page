// Run from repository root. All URLs terminate in this fixture or are denied.
// For private review set NJ_EVIDENCE to a directory outside the repository.
require('./local_browser_guard.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pw=require('playwright-core');
const root=process.cwd(),output=process.env.NJ_EVIDENCE;
if(output){
  assert(!path.resolve(output).startsWith(root+path.sep));
  fs.mkdirSync(output,{recursive:true,mode:0o700});
}
const day=n=>new Date(Date.now()-86400000*n).toISOString();
const jobs=Array.from({length:60},(_,i)=>({
  title:i<2?'Portfolio Analyst':['Risk Manager','Client Services Associate','Investment Analyst','Credit Research Analyst'][i%4]+' '+(i+1),
  company:i<2?'HSBC':['BNY','Citi','DBS Bank'][i%3],city:i<2?'Hong Kong':['Shanghai','Hong Kong','Singapore'][i%3],
  location:i<2?'HK':['CN','HK','SG'][i%3],link:'https://www.linkedin.com/jobs/view/'+(910000001+i),
  pushTime:day(i===1?15:i<5?0:i),firstSeen:day(i<2?40:i<5?0:i),
  ...(i===0?{repost:true,lastRepostedAt:day(0),salary:'35–50k'}:{}),
  jobStatus:i===1?'expired':'active',expiredAt:i===1?day(3):undefined,
  employerType:'direct_employer',hasJd:i!==4
}));
const index={jobs,updatedAt:day(0),dataVersion:'d'.repeat(64),employerModeSchema:1,
  companyLogos:JSON.parse(fs.readFileSync('company-logos.json'))};
const details=Object.fromEntries(jobs.map((job,i)=>['ln:'+(910000001+i),{descriptionText:
  'Responsibilities\n\nReview portfolio performance and prepare client reports. Work with researchers to assess risk and explain changes in market exposure.\n\nRequirements\n\nStrong analytical skills and clear written communication.\n\n'+
  'Coordinate daily checks with operations teams, document decisions and present findings. '.repeat(18)}]));
async function run(engine,width,zh=false){
 const {previewData,publicPreviewPayload}=await import('./guest_preview.mjs');
 const {recentJobs}=await import('./recent_jobs.mjs');
 const browser=await pw[engine].launch();
 const touch=width<500,tag=engine+width+(zh?'-zh':'');
 const ctx=await browser.newContext({viewport:{width,height:touch?844:960},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,
   locale:zh?'zh-CN':'en-GB',timezoneId:'Asia/Shanghai',colorScheme:zh?'dark':'light',reducedMotion:zh?'reduce':'no-preference',serviceWorkers:'block'});
 const entries=new Map(),errors=[],external=[],log=[],requests=[];
 let guest=false,postCount=0,delay=true;
 const origin='http://localhost:47813';
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),key=url.pathname.slice(1)||'index.html';
  if(url.origin!==origin){external.push(url.hostname);return route.abort()}
  requests.push(key);
  const send=json=>route.fulfill({json});
  if(key==='auth/session')return guest?route.fulfill({status:401,json:{}}):send({enabled:true,user:{id:'fixture',name:'Demo'},csrf:'fixture'});
  if(key==='auth/providers')return send({enabled:true,providers:['google']});
  if(key==='auth/start/google'){guest=false;return route.fulfill({contentType:'text/html',body:'<script>location.replace("/")</script>'})}
  if(key==='auth/preferences'){
   if(req.method()==='GET')return send({userId:'fixture',cursor:entries.size,entries:[...entries.values()]});
   const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.id,{...op,revision:entries.size+1});
   return send({userId:'fixture',acknowledged:ops.map(op=>op.id)});
  }
  if(key==='jobs-version.json')return send({dataVersion:index.dataVersion,recent:true});
  if(key==='recent-all.json')return send({dataVersion:index.dataVersion,jobs:recentJobs(index)});
  if(key==='jobs-index.json'){if(delay)await new Promise(r=>setTimeout(r,1400));return send(index)}
  if(key==='api/public-preview')return send(publicPreviewPayload(previewData(index),index));
  if(key.startsWith('jd-parts/'))return send({details});
  if(key.startsWith('fixture-feedback')){
    if(req.method()==='POST')return send({...req.postDataJSON(),id:String(++postCount),time:Date.now(),likes:0,replies:[]});
    return send([]);
  }
  if(key.startsWith('api/'))return send({});
  const file=path.resolve(root,['about','privacy','login'].includes(key)?key+'.html':key);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
  if(file.endsWith('.html')){
   let body=fs.readFileSync(file,'utf8').replace(/<link[^>]+rel="(?:preconnect|dns-prefetch)"[^>]+>/g,'');
   if(key==='index.html'&&guest)body=body.replace('<html ','<html data-auth-state="guest" ').replace('</head>','<link rel="stylesheet" href="/auth-guest.css"></head>').replace(/<script src="\/guest-resume[^<]*<\/script>/,'');
   return route.fulfill({contentType:'text/html',body});
  }
  if(key==='guestbook.js')return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(file,'utf8').replace('https://guestbook-api.claudecowork.workers.dev',origin+'/fixture-feedback')});
  return route.fulfill({path:file});
 });
 await ctx.addInitScript(zh=>{localStorage.setItem('nj-language',zh?'zh':'en');localStorage.setItem('theme',zh?'dark':'light')},zh);
 const page=await ctx.newPage();page.setDefaultTimeout(6500);
 page.on('pageerror',e=>{errors.push(e.message);console.error(tag,e.message)});
 const one=s=>typeof s==='string'?page.locator(s).first():s;
 const settle=()=>page.waitForTimeout(270);
 const click=async s=>{const item=one(s);await (touch?item.tap():item.click());await settle()};
 const shot=async name=>{
   await settle();
   const state=await page.evaluate(()=>({width:document.documentElement.scrollWidth,
    focus:document.activeElement.className,outline:getComputedStyle(document.activeElement).outlineWidth,
    title:document.querySelector('dialog[open] h2')?.innerText,
    duration:getComputedStyle(document.querySelector('dialog[open]')||document.body).animationDuration,
    heading:document.querySelector('.day-meta')?.innerText}));
   console.log(tag,name,JSON.stringify(state));log.push({name,...state});
   if(output)await page.screenshot({path:path.join(output,tag+'-'+name+'.jpg'),quality:86});
   assert.equal(state.width,width,name);
   if(zh)assert.equal(parseFloat(state.duration),0);
 };
 const esc=async()=>{await page.keyboard.press('Escape');await settle()};
 const back=async()=>{await page.goBack({waitUntil:'commit'});await settle()};
 const outside=async()=>{if(touch)await page.touchscreen.tap(8,65);else await page.mouse.click(8,65);await settle()};
 const menu='.njw-site-menu summary',jobsNav='.njw-destinations [href="#roles"]',my='.njw-destinations button';
 const ready=()=>page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.RoleActions);
 try{
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await one('.nj-hero-left .recent-roles').waitFor();await shot('loading');await ready();delay=false;
  assert(requests.indexOf('recent-all.json')<requests.indexOf('jobs-index.json'));
  assert.equal(await page.locator('[data-market-view=notes]').count(),0);
  assert.equal(await page.locator('.chart-method,.mw-method').count(),5);
  await click('[aria-controls=distTitleMethod]');await one('#distTitleMethod').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));await shot('method');
  await click(menu);await shot('help');
  assert.equal(await page.locator('.njw-site-menu [data-open-guestbook]').count(),1);
  await outside();assert(!await one('.njw-site-menu').evaluate(n=>n.open));
  await click(menu);await back();assert(!await one('.njw-site-menu').evaluate(n=>n.open));
  await click(menu);await click('[data-open-guestbook]');await one('#gbText').fill('Local fixture feedback');
  await click('#gbSubmit');assert.equal(postCount,1);await shot('feedback');await back();
  assert(!await one('.gb-overlay.open').isVisible());
  if(touch){await click(menu);await click('.njw-site-menu button:first-of-type')}else await click('.account-trigger');
  assert.equal(await page.locator('.njw-setting-row').count(),1);await shot('account');await esc();
  await click(jobsNav);
  const row=page.locator('.job[data-id="ln:910000001"]'),jd=row.locator('.job-jd-toggle,.job-jd summary');
  await row.waitFor();if(!touch)await row.hover();
  await click(row.locator('.star'));await shot('jobs');
  assert.equal(await row.locator('.star').getAttribute('aria-pressed'),'true');
  assert.equal(await row.locator('.repost-label:visible').count(),1);
  assert.equal(await row.locator('.mono').evaluate(n=>n.offsetWidth),32);
  assert.equal(await row.locator('.job-history-toggle').count(),1);
  assert.equal(await row.locator('.job-sub-link').evaluate(n=>n.tagName),'BUTTON');
  assert.equal(await row.locator('summary button,summary [role=button]').count(),0);
  assert.equal(await row.locator('a').count(),1);
  const names=await row.locator('.job-jd-toggle:visible,.job-jd summary:visible,.job-more-mobile:visible').evaluateAll(nodes=>nodes.map(n=>n.ariaLabel||n.getAttribute('aria-label')));
  assert.equal(names.length,2);
  for(const name of names)assert(name&&/[\u4e00-\u9fff]/.test(name)===zh,name);
  await click(row.locator('.job-history-toggle'));await shot('history');
  assert.equal(await page.locator('.job-history-item[aria-current=true]').count(),1);
  if(touch)await back();else await click(row.locator('.job-history-toggle'));
  await click(row.locator('.job-more-mobile'));await shot('actions');await esc();
  await click(row.locator('.application-trigger'));await click('.ap-steps button');await shot('stage');
  await outside();assert(!await one('.application-editor').isVisible());
  const reader=page.locator('.njw-reader[open]');
  for(const mode of ['button','escape','back']){
    const deep=page.locator('.job').nth(9),target=deep.locator('.job-jd-toggle,.job-jd summary');
    await deep.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await settle();
    const before=(await deep.boundingBox()).y;
    await click(target);await reader.waitFor();await reader.locator('.job-jd-text[data-loaded]').waitFor();
    assert.equal(await reader.locator('footer > *').count(),3);
    if(mode==='button'){
      await shot('reader');await click('.reader-more');await shot('reader-menu');await esc();
      if(await one('.role-popover').isVisible())await esc();
      await click('.njw-reader .njw-close');
    }else if(mode==='escape')await esc();else await back();
    await reader.waitFor({state:'hidden'});await settle();
    const delta=Math.abs((await deep.boundingBox()).y-before);
    console.log(tag,mode,delta);assert(delta<=4);assert(await target.evaluate(el=>el===document.activeElement));
    if(mode==='button'){assert.equal(await target.evaluate(el=>getComputedStyle(el).outlineWidth),'0px');await shot('returned')}
    if(mode==='escape')assert.equal(await target.evaluate(el=>getComputedStyle(el).outlineWidth),'2px');
  }
  await click(jobsNav);await click(row.locator('.job-sub-link'));await shot('company');assert.equal(await page.locator('.njw-firm-follow:visible').count(),1);
  await click('.njw-query-reset');
  if(touch){await click('.njw-filter-entry');await shot('filters');await click('.njw-switch-label input');await click('.njw-modal footer .njw-primary')}
  else await click('#favToggle');
  await shot('saved-filter');await click('.application-journey-toggle');await shot('journey');
  await click('.njw-sections [data-key=saved]');await shot('saved');assert(await one('.njw-personal-history-button').isVisible());await click('.njw-personal-history-button');await shot('saved-history');if(touch)await back();else await click('.njw-personal-history-button');
  await click('.njw-role-more summary');await shot('saved-menu');await outside();assert(!await one('[data-action=follow]').isVisible());
  await click('.njw-role-more summary');await esc();
  await click('.njw-role-more summary');await back();
  await click('.njw-role-more summary');await click('[data-action=follow]');await shot('follow');await esc();
  await click('.njw-saved-tool[aria-haspopup]');await shot('saved-filters');await back();
  await click('.njw-sections [data-key=search]');await shot('alerts');
  await click(jobsNav);await one('#search').fill('zzzznothing');await one('#empty.show').waitFor();await shot('empty');
  await click(menu);await click('.njw-site-menu a[href="/about"]');await one('.reader-sign-in').waitFor({state:'attached'});await shot('about');
  await click('.reader-site-menu summary');await click('.reader-site-menu [href="/about#faq"]');await shot('notes');
  await click('#guestbook [data-open-guestbook]');await one('#gbText').waitFor();await esc();
  guest=true;await page.goto(origin);await one(jobsNav).waitFor();await click(jobsNav);await one('.njw-sample').waitFor();await shot('guest');assert.equal(await page.locator('.job .star:visible').count(),0);
  await click('.njw-sample .njw-preview-access');await one('#googleLogin').waitFor();await shot('login');
  await click('#googleLogin');await ready();assert(!guest);
  assert.deepEqual(errors,[]);
 }catch(error){if(output)await page.screenshot({path:path.join(output,tag+'-failure.jpg')});throw error}
 finally{if(output)fs.writeFileSync(path.join(output,tag+'.json'),JSON.stringify({log,requests,external,errors},null,2));await browser.close()}
}
(async()=>{
 for(const [engine,width] of [['chromium',1440],['webkit',390],['chromium',390]]){
   if(process.env.NJ_CASE&&process.env.NJ_CASE!==engine+width)continue;
   await run(engine,width,process.env.NJ_ZH==='1');
 }
})().catch(error=>{console.error(error);process.exitCode=1});
