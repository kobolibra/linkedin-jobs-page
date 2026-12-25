/* Guest market is a static, public preview. Exercise the actual browser entry
   points and anonymous accountGate; the successful Google callback is local
   fixture-only. No provider or production service receives any request. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
import {accountGate} from '../account-auth.mjs';
import {publicPreviewPayload,previewData} from './guest_preview.mjs';
import {windows} from './breadth_windows.mjs';
import dates from '../calendar-date.js';
import market from '../market-width.js';
import {buildPublicAssets} from './public_assets.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base='https://guest-market.test';
const assets=resolve(root,'public-assets');buildPublicAssets(root);
const out=resolve(root,'artifacts/guest-market');mkdirSync(out,{recursive:true});
const index=JSON.parse(readFileSync(resolve(root,'jobs-index.json'),'utf8'));
const preview=publicPreviewPayload(previewData(index),index),breadth=windows(index);
const lastDay=dates.key(index.updatedAt);
const dayCounts=Array(market.FIRMS.length).fill(0);
for(const job of index.jobs){
 const firm=market.firmIndex(job.company);
 if(firm>=0&&['CN','HK','SG'].includes(job.location)&&dates.key(job.firstSeen)===lastDay)dayCounts[firm]++;
}
// Keep deterministic positive and zero controls separate from the unmodified
// canonical payload. The published day never rolls back to find a tile.
const fixedStamp='2026-12-24T16:01:00Z',fixedDay='2026-12-25';
const priorStamp='2026-12-24T14:00:00Z',priorDay='2026-12-24';
const breadthProfiles=Object.fromEntries([['empty',0],['populated',2]].map(([key,n])=>{
 const counts=Array(market.FIRMS.length).fill(0);counts[0]=n;
 const firm=market.FIRMS[0],bucket=(day,q,ts)=>['CN',firm,day,q,ts];
 // Both independent controls have 31 real additions yesterday; even when
 // today has none it must remain selected, never backfill to yesterday.
 const marketBreadthBuckets=[bucket(priorDay,31,priorStamp),...(n?[bucket(fixedDay,n,fixedStamp)]:[])];
 const chartBuckets=marketBreadthBuckets.map(([region,company,,count,ts])=>[region,company,ts,'Beijing','Beijing',count,ts,ts]);
 const overview={total:31+n,companies:1,updated:fixedStamp,weekly:{current:31+n,prior:0,end:fixedStamp},chartBuckets,marketBreadthBuckets,postingHistoryDaily:null};
 return [key,{counts,preview:{...preview,previewOverview:overview,previewOverviewByMode:{direct:overview}}}];
}));
const html=readFileSync(resolve(assets,'index.html'),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff':'font/woff','.woff2':'font/woff2','.ico':'image/x-icon'};
const forbidden=/^\/(?:jobs-index\.json|jobs-version\.json|jobs-details\.json|jobs\.json|jd-parts\/|account-sync\.js|auth\/preferences|account-auth\.mjs|worker\.js)/;
const atlas='/assets/maps/cn-cities.json',results=[],searchTips=[],breadthControls=[];
const json=body=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
const readAsset=async(request,guestPreview=preview)=>{
 const path=new URL(request.url).pathname;
 if(path==='/index.html')return new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}});
 if(path==='/preview-index.json')return json(guestPreview);
 if(path==='/breadth.json')return json(breadth);
 const file=resolve(assets,'.'+decodeURIComponent(path));
 if(file.startsWith(assets+'/')&&existsSync(file)&&statSync(file).isFile())return new Response(readFileSync(file),{headers:{'content-type':mime[extname(file)]||'application/octet-stream'}});
 return new Response('Not found',{status:404});
};
const env={AUTH_ENABLED:'true',AUTH_ORIGIN:base,GOOGLE_CLIENT_ID:'local-fixture',GOOGLE_CLIENT_SECRET:'test-only',AUTH_DB:{prepare(){throw Error('Anonymous request must not query a session database');}},ASSETS:{fetch:readAsset}};
const send=async(route,response)=>route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
const settle=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const idleScroll=page=>page.evaluate(()=>new Promise(done=>{let last=scrollY,n=0;const tick=()=>{const y=scrollY;n=Math.abs(y-last)<.35?n+1:0;last=y;if(n>=8)done();else requestAnimationFrame(tick);};requestAnimationFrame(tick);}));
const modal=page=>page.locator('dialog.auth-modal[open]');
const rawIntent=page=>page.evaluate(()=>sessionStorage.getItem('njw-return-market-view'));
const snapshot=page=>page.evaluate(()=>{
 const q=s=>document.querySelector(s);
 const vis=el=>!!(el&&el.getClientRects().length&&!el.hidden&&getComputedStyle(el).visibility!=='hidden');
 return {
  guest:document.documentElement.dataset.authState,
  view:q('#marketViews')?.dataset.marketView,
  chartView:q('#marketCharts .analytics-card')?.dataset.marketView,
  tabs:[...document.querySelectorAll('#marketViews [role=tab][aria-selected=true]')].map(n=>n.dataset.marketView),
  panels:[...document.querySelectorAll('#marketCharts [data-market-panel]')].map(n=>[n.dataset.marketPanel,vis(n)]),
  span:q('#marketWidthPeriods [aria-pressed=true]')?.dataset.span,
  region:q('#marketWidthRegions [aria-selected=true]')?.dataset.marketRegion,
  date:q('#marketWidthDate')?.getAttribute('aria-label'),
  selectedStrip:q('.mw-strip-day.is-selected')?.dataset.day,
  count:q('#marketWidthCount')?.textContent,
  firms:q('#marketWidthFirms')?.textContent,
  tiles:[...document.querySelectorAll('.mw-tile')].map(n=>[n.dataset.firm,n.querySelector('.mw-tile-count')?.textContent,n.getAttribute('aria-pressed')]),
  ledger:!!q('#marketWidthLedger')?.open,
  detail:vis(q('#marketWidthDetail')),
  tooltip:vis(q('.viz-tip')),
  cumulativeGuide:vis(q('#dist .region-crosshair')),
  flowReading:document.querySelectorAll('#spark .rhythm-point.is-hover').length,
  dist:q('#dist svg')?.dataset.finalTotal,
  spark:[...document.querySelectorAll('#spark .rhythm-point')].map(n=>n.dataset.total),
  topVisible:vis(q('#marketCharts [data-market-panel=top]')),
  cityVisible:vis(q('#marketCharts [data-market-panel=city]')),
  notesVisible:vis(q('#marketCharts [data-market-panel=notes]'))
 };
});
async function closeLogin(page,mode='button'){
 const dialog=modal(page);await dialog.waitFor({state:'visible'});
 const receipt=await dialog.evaluateHandle(node=>{const r={closed:false};node.addEventListener('close',()=>{r.closed=true},{once:true});return r;});
 try{
  if(mode==='escape')await page.keyboard.press('Escape');
  else await dialog.locator('.auth-modal-close').click();
  await page.waitForFunction(r=>r.closed,receipt);
  await dialog.waitFor({state:'hidden'});
  assert.equal(await rawIntent(page),null,'dismissal consumes return-market intent');
 }finally{await receipt.dispose()}
}
async function mockBrowser(browser,{engine,width,queryOnly=false,breadthProfile=null}){
 const gateEnv=breadthProfile?{...env,ASSETS:{fetch:req=>readAsset(req,breadthProfiles[breadthProfile].preview)}}:env;
 const touch=width<721,height=touch?844:960;
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'en-GB',timezoneId:'Asia/Shanghai',colorScheme:'light',reducedMotion:'reduce',hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 await context.addInitScript(()=>{localStorage.setItem('nj-language','en');localStorage.setItem('theme','light');localStorage.setItem('next-journey-charts-folded','1')});
 let page=await context.newPage();
 const errors=[],unapprovedExternal=[],guestRequests=[],memberRequests=[],explicitProbes=[],signIns=[];
 page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 async function freshTab(){
  await page.evaluate(()=>new Promise(resolve=>NJLayers.afterClose(resolve)));
  await page.close();
  page=await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
 }
 let member=false,probe=false,providerStarted=false;
 const preferences=new Map();let revision=0;
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname;
  if(url.origin!==base){
   const cb=url.searchParams.get('jsonpCallback');
   if(url.hostname==='busuanzi.ibruce.info'&&cb)return route.fulfill({contentType:'text/javascript',body:cb+'({site_pv:1})'});
   if(url.hostname==='guestbook-api.claudecowork.workers.dev'&&req.method()==='GET')return route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'[]'});
   unapprovedExternal.push(req.url());return route.abort();
  }
  (member?memberRequests:probe?explicitProbes:guestRequests).push(path);
  if(path==='/auth/start/google'){
   assert.equal(member,false);providerStarted=true;signIns.push(path);
   return route.fulfill({contentType:'text/html',body:'<!doctype html><script>location.replace("/auth/callback/google?code=local-fixture&state=local")</script>'});
  }
  if(path==='/auth/callback/google'){
   assert.ok(providerStarted);member=true;signIns.push(path);
   return route.fulfill({contentType:'text/html',body:'<!doctype html><script>location.replace("/")</script>'});
  }
  if(!member){
   const input=new Request(req.url(),{method:req.method(),headers:await req.allHeaders()});
   const gate=await accountGate(input,gateEnv);
   assert.ok(gate?.response,'anonymous gate must decide '+path);
   return send(route,gate.response);
  }
  if(path==='/auth/session')return send(route,json({enabled:true,user:{id:'member-fixture',name:'Market Regression'},csrf:'fixture-csrf'}));
  if(path==='/auth/providers')return send(route,json({enabled:true,providers:['google']}));
  if(path==='/auth/preferences'){
   if(req.method()==='POST'){
    const ops=req.postDataJSON()?.operations||[];
    for(const op of ops){const key=JSON.stringify([op.kind,op.item]);preferences.set(key,{kind:op.kind,item:op.item,present:op.present,revision:++revision});}
    return send(route,json({userId:'member-fixture',acknowledged:ops.map(o=>o.id)}));
   }
   const since=Number(url.searchParams.get('since')||0);
   return send(route,json({userId:'member-fixture',entries:[...preferences.values()].filter(r=>r.revision>since),cursor:revision,more:false}));
  }
  if(path==='/jobs-index.json')return send(route,json(index));
  if(path==='/jobs-version.json')return send(route,json({dataVersion:index.dataVersion}));
  if(path==='/')return route.fulfill({contentType:'text/html',body:html.replace('<html ','<html data-auth-state="authenticated" ')});
  if(['/about','/privacy','/login'].includes(path))return send(route,await readAsset(new Request(base+path+'.html')));
  return send(route,await readAsset(new Request(req.url(),{method:'GET'})));
 });
 const noGuestData=()=>{
  assert.deepEqual(guestRequests.filter(path=>forbidden.test(path)),[],'guest UI never asks for protected assets');
  assert.deepEqual(guestRequests.filter(path=>path===atlas),[],'guest UI never loads Citywalk atlas');
  assert.deepEqual(unapprovedExternal,[],'no third-party provider or unintended request');
  assert.deepEqual(errors,[],'no uncaught browser error');
 };
 try{
  await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.NJWRoute&&!!window.MarketViews&&document.querySelector('#dist svg')&&document.querySelector('#spark svg')&&document.querySelector('#marketWidthDate')?.getAttribute('aria-label'),null,{timeout:30000}).catch(async error=>{console.error('GUEST_MARKET_BOOT_FAILURE',JSON.stringify({errors,guestRequests,unapprovedExternal,state:await page.evaluate(()=>({title:document.title,url:location.href,state:document.documentElement.dataset.authState,route:!!window.NJWRoute,views:!!window.MarketViews,ready:typeof renderReady==='undefined'?null:renderReady,dist:!!document.querySelector('#dist svg'),spark:!!document.querySelector('#spark svg'),date:document.querySelector('#marketWidthDate')?.getAttribute('aria-label'),loading:document.readyState,resourceCount:performance.getEntriesByType('resource').length,heading:document.querySelector('h1')?.textContent}))}));throw error;});
  await page.evaluate(()=>document.fonts.ready);await settle(page);
  if(queryOnly){
   const physical=async target=>{await target.scrollIntoViewIfNeeded();await idleScroll(page);if(touch)await target.tap();else await target.click();};
   const choose=async(help,example)=>{
    await physical(page.locator(help).first());const tips=page.locator('dialog.njw-modal[open]');await tips.waitFor();
    assert.equal(await tips.locator('.njw-example').count(),6);
    await physical(tips.getByRole('button',{name:example,exact:true}));
    await tips.waitFor({state:'hidden'});
   };
   const guestRows=async()=>page.locator('#jobs .job').evaluateAll(rows=>rows.map(r=>r.dataset.id));
   const intent=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('nj-hero-query')||'null'));
   // The original Market hero help still inserts into its visible editable
   // field, and submits the identical named intent only upon form activation.
   await choose('.njw-find .njw-help','risk analyst');
   assert.equal(await page.locator('.njw-find input').inputValue(),'risk analyst');
   assert.equal(await modal(page).count(),0);
   await physical(page.locator('.njw-find button:last-child'));await modal(page).waitFor();
   assert.equal((await intent())?.q,'risk analyst');await closeLogin(page);
   assert.equal(await intent(),null);
   await physical(page.locator('.njw-destinations a[href="#roles"]'));
   await page.waitForFunction(()=>document.body.dataset.njwRoute==='roles');
   const before=await guestRows();assert.equal(before.length,12);
   // Guest preview is a short list, not a member table; avoid the old
   // misleading Role & institution / Market / Salary / First seen / Actions row.
   assert.equal(await page.locator('.njw-guest-columns').count(),0);
   await page.screenshot({path:resolve(out,engine+'-'+width+'-guest-jobs-no-column-header.png'),animations:'disabled'});
   // Real text insertion (IME/paste-style, without keydown) must gate too.
   await page.locator('#search').focus();await page.keyboard.insertText('credit risk');
   await modal(page).waitFor();
   assert.equal(await page.locator('#search').inputValue(),'credit risk');assert.equal((await intent())?.q,'credit risk');
   assert.deepEqual(await guestRows(),before);assert.equal(await page.evaluate(()=>listRuntime.view.rows.length),12);
   await closeLogin(page);assert.equal(await page.locator('#search').inputValue(),'');assert.equal(await intent(),null);
   // The paste event may carry the complete query rather than InputEvent.data.
   await page.locator('#search').evaluate(node=>{const clipboard=new DataTransfer();clipboard.setData('text/plain','fixed income');node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}));});
   await modal(page).waitFor();assert.equal((await intent())?.q,'fixed income');assert.equal(await page.locator('#search').inputValue(),'fixed income');
   assert.deepEqual(await guestRows(),before);await closeLogin(page);
   assert.equal(await page.locator('#search').inputValue(),'');assert.equal(await intent(),null);noGuestData();
   // Jobs help used to populate the hidden Market field and did nothing.
   // The current user-visible query opens sign-in without filtering the
   // fixed sample or making any private request.
   await choose('#roles .search .njw-help','risk analyst');await modal(page).waitFor();
   assert.equal(await page.locator('#search').inputValue(),'risk analyst');
   assert.equal((await intent())?.q,'risk analyst');
   assert.deepEqual(await guestRows(),before);assert.equal(await page.evaluate(()=>listRuntime.view.rows.length),12);
   noGuestData();
   await closeLogin(page,touch?'button':'escape');
   assert.equal(await intent(),null);assert.equal(await page.locator('#search').inputValue(),'');
   assert.deepEqual(await guestRows(),before);
   // Isolate the Linux WebKit cross-document navigation from the preceding
   // repeated Back events. The entire new intent and callback use one tab.
   if(engine==='webkit'){
    await freshTab();
    await page.goto(base+'/#roles',{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&document.body.dataset.njwRoute==='roles'&&document.querySelectorAll('#jobs .job').length===12);
    assert.deepEqual(await guestRows(),before);assert.equal(await intent(),null);
   }
   // A later selection starts a fresh intent; click the actual provider
   // entry and locally intercept the callback, retaining the same tab.
   await choose('#roles .search .njw-help','intern*');const dialog=modal(page);await dialog.waitFor();
   assert.equal(await page.locator('#search').inputValue(),'intern*');assert.equal((await intent())?.q,'intern*');
   assert.deepEqual(await guestRows(),before);noGuestData();
   await dialog.locator('#googleLogin[aria-disabled=false]').waitFor({state:'visible'});
   await dialog.locator('#googleLogin').click();
   await page.waitForFunction(()=>document.documentElement.dataset.authState==='authenticated'&&typeof renderReady!=='undefined'&&renderReady&&document.body.dataset.njwRoute==='roles'&&document.querySelector('#search')?.value==='intern*'&&listRuntime?.view?.rows?.length<loadedJobs?.length,null,{timeout:30000});
   assert.deepEqual(signIns,['/auth/start/google','/auth/callback/google']);assert.equal(await intent(),null);
   assert.ok(memberRequests.includes('/jobs-index.json'));
   // Signed-in help retains normal live search; no auth modal and each
   // visible row is drawn from the current matching list, not public sample.
   await choose('#roles .search .njw-help','risk analyst');
   await page.waitForFunction(()=>document.querySelector('#search')?.value==='risk analyst'&&listRuntime.view.rows.length<loadedJobs.length);
   assert.equal(await modal(page).count(),0);
   await physical(page.locator('.njw-destinations a[href="#market"]'));
   await choose('.njw-find .njw-help','intern');
   assert.equal(await page.locator('.njw-find input').inputValue(),'intern');
   assert.equal(await modal(page).count(),0);noGuestData();
   const result={engine,width,guestExampleVisible:true,guestHeaderRemoved:true,imePasteGated:true,cancelClears:true,returnedQuery:'intern*',memberExamples:true,privateRequests:0};searchTips.push(result);console.log('GUEST_SEARCH_TIPS_PASS',JSON.stringify(result));
   return;
  }
  const initial=await snapshot(page);console.log('GUEST_MARKET_PHASE',engine,width,'static',initial.date);
  assert.equal(initial.guest,'guest');
  assert.ok(await page.locator('#marketCharts').isVisible(),'guest overview ignores stale chart-fold preference');
  assert.ok(await page.locator('#guestChartAccess').isVisible());
  assert.equal(initial.view,'overview');assert.equal(initial.chartView,'overview');assert.deepEqual(initial.tabs,['overview']);
  assert.equal(initial.span,'1');assert.equal(initial.region,'all');
  assert.equal(initial.date,breadthProfile?fixedDay:lastDay,'latest observed day opens even when partial');
  assert.equal(initial.selectedStrip,'29');assert.ok(Number(initial.dist)>0&&initial.spark.length===30);
  const expected=breadthProfile?breadthProfiles[breadthProfile].counts:dayCounts;
  const expectedTiles=expected.map((count,id)=>[id,count]).filter(([,count])=>count>0);
  assert.deepEqual(initial.tiles.map(([id,count])=>[Number(id),Number(String(count).replaceAll(',',''))]).sort((a,b)=>a[0]-b[0]),
   expectedTiles,'all and only positive firms have tiles with their exact counts');
  assert.equal(Number(initial.count.replaceAll(',','')),expected.reduce((a,b)=>a+b,0));
  assert.equal(Number(initial.firms),expectedTiles.length);
  assert.equal(await page.locator('#marketWidthMap').getAttribute('data-empty'),String(!expectedTiles.length));
  const marketTarget=expectedTiles.length?'#marketWidthMap .mw-tile':'#marketWidthMap';
  assert.equal(initial.topVisible,false);assert.equal(initial.cityVisible,false);assert.equal(initial.notesVisible,false);
  assert.equal(initial.ledger,false);assert.equal(initial.detail,false);assert.equal(initial.tooltip,false);
  const assertStatic=async label=>assert.deepEqual(await snapshot(page),initial,label+' cannot change the static guest chart');
  const click=async(selector,{mode='pointer'}={})=>{
   const target=page.locator(selector).first();try{await target.waitFor({state:'visible'});}catch(error){console.error('GUEST_MARKET_VISIBILITY_FAILURE',selector,JSON.stringify(await page.evaluate(sel=>({url:location.href,route:document.body.dataset.njwRoute,target:document.querySelector(sel)?.outerHTML,view:document.querySelector('#marketViews')?.dataset.marketView,scroll:scrollY,viewport:[innerWidth,innerHeight,visualViewport?.offsetTop],rects:[...document.querySelectorAll('#marketCharts,#marketWidth,#marketWidthPrev,dialog')].map(n=>[n.id||n.className,n.hidden,n.getBoundingClientRect().toJSON(),getComputedStyle(n).display])}),selector)));await page.screenshot({path:resolve(out,'visibility-failure-'+engine+'-'+width+'.png')});throw error;}
   await target.evaluate(n=>n.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));await idleScroll(page);
   // Real physical input; no forced click on inert/overlaid controls. The
   // painted target must be within the viewport and the gate's chart region.
   if(mode==='hover'){await target.hover();return;}
   if(touch)await target.tap();
   else if(selector.startsWith('.mw-strip-day')){
    // Desktop WebKit reports DOM pointer coordinates shifted by its native
    // leading scrollbar gutter. Measure the real event rather than forcing
    // a click or accidentally accepting the adjacent date.
    await page.mouse.move(0,0);await settle(page);
    await page.evaluate(()=>{window.__guestPointerProbe=null;window.addEventListener('pointermove',e=>{window.__guestPointerProbe=[e.clientX,e.clientY]},{once:true,capture:true});});
    await page.mouse.move(300,100);await page.waitForFunction(()=>Array.isArray(window.__guestPointerProbe));
    const [px,py]=await page.evaluate(()=>window.__guestPointerProbe),dx=300-px,dy=100-py;
    assert.ok(Math.abs(dx)<=24&&Math.abs(dy)<=24,'native pointer offset bounded by scrollbar gutter');
    const hit=await target.evaluate(n=>{const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,day:n.dataset.day,hit:document.elementFromPoint(x,y)?.closest('.mw-strip-day')===n}});
    assert.ok(hit.hit,'the intended date button is physically hittable');
    await page.evaluate(()=>{window.__guestClickedDay=null;window.addEventListener('click',e=>{window.__guestClickedDay=e.target?.closest?.('.mw-strip-day')?.dataset.day||'not-a-strip-day'},{once:true,capture:true});});
    await page.mouse.click(hit.x+dx,hit.y+dy);
    await page.waitForFunction(()=>window.__guestClickedDay!==null);
    assert.equal(await page.evaluate(()=>window.__guestClickedDay),hit.day,'physical click hits the exact older date, not an adjacent control');
   } else await target.click();
  };
  // Focus and hover must not inspect or mutate data before the user clicks.
  for(const selector of [marketTarget,'[data-locked-plot=dist]','[data-locked-plot=spark]']){
   const target=page.locator(selector).first();
   await target.evaluate(n=>{n.scrollIntoView({block:'center',behavior:'instant'});n.focus?.()});await settle(page);
   assert.equal(await modal(page).count(),0,'mere focus never starts sign-in');
   await assertStatic(selector+' focus');
   if(!touch){await click(selector,{mode:'hover'});await settle(page);assert.equal(await modal(page).count(),0,'mere hover never starts sign-in');await assertStatic(selector+' hover');}
  }
  if(breadthProfile){
   await click(marketTarget);await modal(page).waitFor({state:'visible'});
   assert.equal(JSON.parse(await rawIntent(page))?.view,'overview');
   await assertStatic('alternate tile state before dismissal');await closeLogin(page);
   await assertStatic('alternate tile state after dismissal');noGuestData();
   const control={engine,width,profile:breadthProfile,previousDate:priorDay,previousCount:31,date:initial.date,count:Number(initial.count),firms:expectedTiles.length,loginOpened:true,dismissalPreserved:true};
   breadthControls.push(control);console.log('GUEST_BREADTH_CONTROL_PASS',JSON.stringify(control));return;
  }
  // The transparent native plot targets are keyboard-accessible on guest;
  // the plotted SVG itself remains present and must not expose a reading.
  for(const id of ['dist','spark']){
   assert.ok((await page.locator('[data-locked-plot='+id+']').getAttribute('aria-label'))?.trim(),'accessible plot sign-in target');
   assert.equal(await page.locator('#'+id+' svg').isVisible(),true,'real static plot remains visible');
  }
  // Static section headings do not present a false sign-in affordance.
  await click('#marketWidthTitle');await settle(page);assert.equal(await modal(page).count(),0);await assertStatic('static chart heading');
  // Drag the real date strip on a desktop without releasing a click.
  const strip=page.locator('#marketWidthStrip');await strip.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));await idleScroll(page);
  const r=await strip.boundingBox();assert.ok(r&&r.width>60);
  {await page.mouse.move(r.x+r.width*.85,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width*.2,r.y+r.height/2,{steps:8});await settle(page);await assertStatic('date-strip drag');await page.mouse.up();await settle(page);if(await rawIntent(page)!==null||await modal(page).count())await closeLogin(page);}
  await page.screenshot({path:resolve(out,engine+'-'+width+'-guest-market.png'),fullPage:true,animations:'disabled',timeout:60000});
  const actions=[
   ['Sign-in charts','#guestChartAccess'],['Top 30','#marketViews [data-market-view=top]'],['Citywalk','#marketViews [data-market-view=city]'],
   ['market region','#marketWidthRegions [data-market-region=HK]'],['7D','#marketWidthPeriods [data-span="7"]'],['30D','#marketWidthPeriods [data-span="30"]'],
   ['previous date','#marketWidthPrev'],...(touch?[['method','.mw-method']]:[['ledger','#marketWidthLedger summary']]),[expectedTiles.length?'firm tile':'empty firm board',marketTarget],
   ['date strip','.mw-strip-day[data-day="5"]'],['cumulative chart','[data-locked-plot=dist]'],['new postings','[data-locked-plot=spark]']
  ];
  if(touch)assert.equal(await page.locator('#marketWidthLedger summary').isVisible(),false,'mobile uses Method for collapsed ledger');
  else assert.equal(await page.locator('.mw-method').isVisible(),false,'desktop uses ledger summary');
  for(const [label,selector] of actions){
   console.log('GUEST_MARKET_ACTION',engine,width,label);
   await click(selector);try{await modal(page).waitFor({state:'visible',timeout:8000})}catch(error){console.error('GUEST_MARKET_GATE_FAILURE',JSON.stringify({label,selector,url:page.url(),intent:await rawIntent(page),errors,guestRequests:guestRequests.slice(-14),dom:await page.evaluate(()=>({dialogs:[...document.querySelectorAll('dialog')].map(d=>[d.className,d.open]),target:document.querySelector('#guestChartAccess')?.outerHTML,heading:document.querySelector('h1')?.textContent}))}));await page.screenshot({path:resolve(out,'gate-failure-'+engine+'-'+width+'.png')});throw error;}
   await assertStatic(label+' before dismissal');
   const want={ 'Top 30':'top',Citywalk:'city','Data notes':'notes' }[label]||'overview';
   const intent=JSON.parse(await rawIntent(page));assert.equal(intent?.view,want,label+' stores only requested market view');assert.ok(Date.now()-intent.at<30000);assert.deepEqual(Object.keys(intent).sort(),['at','view']);
   await closeLogin(page,label==='Citywalk'?'escape':'button');await settle(page);
   await assertStatic(label+' after dismissal');noGuestData();
  }
  await page.locator('#marketViews [data-market-view=overview]').focus();await page.keyboard.press('ArrowRight');
  await modal(page).waitFor({state:'visible'});assert.equal(JSON.parse(await rawIntent(page))?.view,'top');await assertStatic('keyboard chart tab activation');await closeLogin(page);
  console.log('GUEST_MARKET_PHASE',engine,width,'direct entry');
  // Keyboard navigators and direct calls are not a back door to hidden
  // chart scenes or the city atlas. They may gate with a sign-in dialog.
  for(const attempt of [
   ()=>window.MarketViews.show('city'),
   ()=>{location.hash='#city'},
   ()=>{window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'city'}}))},
   ()=>window.CNCityMap?.show?.()
  ]){
   await page.evaluate(attempt);await settle(page);
   if(await modal(page).count())await closeLogin(page);
   await assertStatic('programmatic guest entry');noGuestData();
  }
  assert.equal(await page.evaluate(()=>window.CNCityMap.ensureFilter('310000')),false,'anonymous programmatic city filter is denied');
  noGuestData();
  // Anonymous guest accountGate itself denies direct protected file/API
  // requests. Separate these explicit probes from unintended app requests.
  console.log('GUEST_MARKET_PHASE',engine,width,'worker probes');
  probe=true;
  const denied=await page.evaluate(async paths=>Promise.all(paths.map(async p=>[p,(await fetch(p,{cache:'no-store'})).status])),['/jobs-index.json','/jobs-version.json','/jobs-details.json','/jd-parts/00.json','/auth/preferences','/account-auth.mjs','/worker.js','/account-sync.js']);
  for(const [path,status] of denied)assert.equal(status,401,path+' must fail closed before authentication');
  const publicSample=await page.evaluate(async()=>{const r=await fetch('/api/public-preview',{cache:'no-store'});return {status:r.status,payload:await r.json()}});
  probe=false;assert.equal(publicSample.status,200);assert.equal(publicSample.payload.jobs.length,12);
  for(const j of publicSample.payload.jobs){assert.equal('descriptionHtml'in j,false);assert.equal('descriptionText'in j,false);assert.equal('description'in j,false);}
  // Jobs retains the real public preview and public guides remain readable.
  await page.locator('.njw-destinations a[href="#roles"]').click();
  await page.waitForFunction(()=>document.body.dataset.njwRoute==='roles');
  const resetRow=page.locator('.njw-guest-result-actions');
  assert.equal(await resetRow.isVisible(),false,'default guest preview reserves no result-action row');
  await click('#regions .seg[data-region=CN]');await resetRow.locator('#clearFilters:not([hidden])').waitFor();
  assert.equal(await page.locator('#roles #clearFilters').count(),0);assert.equal(await resetRow.locator('.njw-save-here').count(),0);
  const resetGeometry=await resetRow.evaluate(n=>({top:n.getBoundingClientRect().top,toolbarBottom:document.getElementById('roles').getBoundingClientRect().bottom}));
  assert.ok(resetGeometry.top>=resetGeometry.toolbarBottom-1,'guest Reset sits directly under the existing toolbar');
  await click('.njw-guest-result-actions #clearFilters');await resetRow.waitFor({state:'hidden'});

  assert.equal(await page.evaluate(()=>loadedJobs.length),12);
  assert.ok(await page.locator('#jobs .job:visible').count()>0);
  assert.ok(await page.locator('#jobs .job').count()<=12);
  await freshTab();
  await page.goto(base+'/about',{waitUntil:'domcontentloaded',timeout:30000});await page.locator('#about-title').waitFor({state:'visible'});assert.equal(await modal(page).count(),0);
  await page.goto(base+'/privacy');await page.locator('#deletion-heading').waitFor({state:'visible'});assert.equal(await modal(page).count(),0);
  await page.goto(base+'/');await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.MarketViews,null,{timeout:30000});
  console.log('GUEST_MARKET_PHASE',engine,width,'mock login');
  // Mock a successful OAuth callback only after clicking the actual Google
  // control; keep the tab/sessionStorage so the app must consume the intent.
  await click('#marketViews [data-market-view=top]');
  const dialog=modal(page);await dialog.waitFor({state:'visible'});
  assert.equal(JSON.parse(await rawIntent(page))?.view,'top','Top 30 explicitly requested before sign-in');
  await dialog.locator('#googleLogin[aria-disabled=false]').waitFor({state:'visible'});
  await dialog.locator('#googleLogin').click();
  try{await page.waitForFunction(()=>document.documentElement.dataset.authState==='authenticated'&&typeof renderReady!=='undefined'&&renderReady&&document.querySelector('#marketViews')?.dataset.marketView==='top',null,{timeout:20000});}catch(error){console.error('GUEST_MARKET_RESTORE_FAILURE',JSON.stringify({url:page.url(),member,signIns,memberRequests:memberRequests.slice(-18),guestRequests:guestRequests.slice(-12),errors,dom:await page.evaluate(()=>({auth:document.documentElement.dataset.authState,view:document.querySelector('#marketViews')?.dataset.marketView,route:document.body.dataset.njwRoute,ready:typeof renderReady!=='undefined'?renderReady:null,intent:sessionStorage.getItem('njw-return-market-view'),account:typeof window.AccountPreferences,marketViews:typeof window.MarketViews}))}));throw error;}
  assert.deepEqual(signIns,['/auth/start/google','/auth/callback/google']);
  assert.equal(await rawIntent(page),null,'signed-in requested market view consumed exactly once');
  assert.equal(await page.locator('#marketCharts [data-market-panel=top]').isVisible(),true);
  assert.equal(await page.locator('#top50 table').isVisible(),touch);
  if(!touch)assert.equal(await page.locator('#top50 .bubble-svg').isVisible(),true);
  assert.ok(memberRequests.includes('/jobs-index.json'),'actual full dataset loads only after mocked successful sign-in');
  await click('#marketViews [data-market-view=city]');
  await page.locator('.cn-map-rank').first().waitFor({state:'visible'});
  assert.ok(memberRequests.includes(atlas));
  assert.equal(await page.locator('.cn-map-zoom').count(),3);
  assert.equal(await page.locator('[data-market-view=notes]').count(),0);
  await click('#marketViews [data-market-view=overview]');
  await click('#marketWidthPeriods [data-span="7"]');assert.equal((await snapshot(page)).span,'7');
  await click('#marketWidthRegions [data-market-region=HK]');assert.equal((await snapshot(page)).region,'HK');
  const before=(await snapshot(page)).date;
  await click('#marketWidthPrev');assert.notEqual((await snapshot(page)).date,before);
  await click(touch?'.mw-method':'#marketWidthLedger summary');assert.equal((await snapshot(page)).ledger,true);
  assert.equal(await modal(page).count(),0);
  noGuestData();assert.ok(guestRequests.includes('/api/public-preview'));assert.ok(guestRequests.includes('/about')&&guestRequests.includes('/privacy'));
  const detail={engine,width,guestPreview:publicSample.payload.jobs.length,protectedStatus:denied,guestNoPrivate:true,guestNoAtlas:true,guestGateActions:actions.map(x=>x[0]),memberReturn:'top',memberAtlas:true};
  results.push(detail);console.log(JSON.stringify(detail));
  await page.screenshot({path:resolve(out,engine+'-'+width+'-member-market.png'),animations:'disabled',timeout:60000});
 }finally{await context.close();}
}
assert.equal(preview.jobs.length,12,'fixture uses the shipped fixed public sample');
for(const [engine,type] of Object.entries({chromium,webkit}).filter(([name])=>(process.env.INTERACTION_BROWSERS||'chromium,webkit').split(',').includes(name))){
 const browser=await type.launch({headless:true,...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{for(const width of (process.env.GUEST_MARKET_WIDTHS||'390,1440').split(',').map(Number)){
  if(!process.env.GUEST_TIPS_ONLY){
   await mockBrowser(browser,{engine,width});
   for(const breadthProfile of ['empty','populated'])await mockBrowser(browser,{engine,width,breadthProfile});
  }
  await mockBrowser(browser,{engine,width,queryOnly:true});
 }}
 finally{await browser.close();}
}
writeFileSync(resolve(out,'results.json'),JSON.stringify(results,null,2));
writeFileSync(resolve(out,'breadth-controls.json'),JSON.stringify(breadthControls,null,2));
writeFileSync(resolve(out,'search-tips-results.json'),JSON.stringify(searchTips,null,2));
console.log('Guest market browser passed: '+results.length+' market cases and '+searchTips.length+' search-tip cases.');
