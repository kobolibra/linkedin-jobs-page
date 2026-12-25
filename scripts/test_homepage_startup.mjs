import {assertRegionProjections,assertRegionVisualBalance} from './assert_region_projections.mjs';
/* Full homepage boot: charts AND populated job-list, using actual shipped scripts.
   Auth APIs are local fixtures, never a real user session or security bypass. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium,webkit} from 'playwright';
import {previewData,publicPreviewPayload,weeklyFlow} from './guest_preview.mjs';
const root=resolve(new URL('..',import.meta.url).pathname);
const base='http://127.0.0.1:47651';
const index=JSON.parse(readFileSync(resolve(root,'jobs-index.json'),'utf8'));
// The startup fixture exercises app behavior, not speculative network connections.
const html=readFileSync(resolve(root,'index.html'),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
const source=readFileSync(resolve(root,'app.js'),'utf8');
const out=resolve(root,'artifacts/homepage-startup');mkdirSync(out,{recursive:true});
const mime={'.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff':'font/woff'};
const evidence=[];
function originalBug(text){
 const start=text.indexOf("    const regionTickFormat=new Intl.DateTimeFormat(");
 const end=text.indexOf('    // Snapshot counts and share labels',start);
 assert.ok(start>=0&&end>start);
 const part=text.slice(start,end);
 assert.ok(part.includes('const regionAxisDayLabel='));
 return text.slice(0,start)+part.replaceAll('regionAxisDayLabel','dayLabel')+text.slice(end);
}
async function check(browser,engine,{guest=false,width=390,theme='light',broken=false,document=index,label='canonical'}={}){
 const context=await browser.newContext({viewport:{width,height:width===1440?960:844},deviceScaleFactor:1,colorScheme:theme,locale:'zh-CN',timezoneId:'Asia/Shanghai'});
 const page=await context.newPage(),errors=[],requests=[],consoleErrors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&message.text().includes('[jobs]'))consoleErrors.push(message.text());});
 const preview=publicPreviewPayload(previewData(document),document);
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(url.origin!==base){
   // Real cross-origin API responses require CORS headers. Fulfil requests
   // locally with the correct response contract; never contact the service.
   const callback=url.searchParams.get('jsonpCallback');
   const guestbook=url.hostname==='guestbook-api.claudecowork.workers.dev';
   return route.fulfill({
    status:200,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'Content-Type,X-Admin-Key'},
    contentType:callback?'application/javascript':path.includes('css')?'text/css':'application/json',
    body:callback?`${callback}({site_pv:1})`:path.includes('css')?'':guestbook&&request.method()==='GET'?'[]':JSON.stringify({messages:[],data:[],total:0})
   });
  }
  requests.push(path);
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(path.startsWith('/__startup_feedback'))return json(request.method()==='GET'?[]:{});
  if(path==='/__startup_visits'){
   const cb=url.searchParams.get('jsonpCallback');
   return route.fulfill({contentType:'application/javascript',body:cb?cb+'({site_pv:1})':''});
  }
  if(path==='/auth/session')return json(guest?{error:'unauthorized'}:{enabled:true,user:{id:'startup-test',name:'Regression'},csrf:'test-only'},guest?401:200);
  if(path==='/auth/preferences')return json({userId:'startup-test',entries:[],cursor:0,more:false,acknowledged:[]});
  if(path==='/api/public-preview')return json(preview);
  if(path==='/jobs-index.json')return guest?json({error:'unauthorized'},401):json(document);
  if(path==='/jobs-version.json')return guest?json({error:'unauthorized'},401):json({dataVersion:document.dataVersion});
  if(path==='/')return route.fulfill({contentType:'text/html',body:html.replace('<html lang="en">',`<html lang="en" data-auth-state="${guest?'guest':'authenticated'}">`)});
  if(path==='/app.js')return route.fulfill({contentType:'application/javascript',body:broken?originalBug(source):source});
  const file=resolve(root,'.'+decodeURIComponent(path));
  if(!file.startsWith(root+'/'))return route.fulfill({status:403,body:''});
  if(existsSync(file)){
   const fixtureUrls={
    '/guestbook.js':['https://guestbook-api.claudecowork.workers.dev',base+'/__startup_feedback'],
    '/visitor-count.js':['https://busuanzi.ibruce.info/busuanzi',base+'/__startup_visits']
   };
   const redirect=fixtureUrls[path];
   const body=redirect?readFileSync(file,'utf8').replace(...redirect):readFileSync(file);
   return route.fulfill({contentType:mime[extname(file)]||'application/octet-stream',body});
  }
  // Decorative assets are not necessary for behavior; never stub application code.
  if(/\.(?:png|webp|ico|woff2?|svg)$/.test(path))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>'});
  return route.fulfill({status:404,body:'Not found'});
 });
 try{
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(bad=>bad?document.querySelector('#empty.show'):(typeof renderReady!=='undefined'&&renderReady),broken,{timeout:30000});
  if(!broken){
   const hiddenRows=await page.locator('#jobs .job').count();
   assert.ok(hiddenRows<=120,'Market boot can prewarm at most one job block, not all '+document.jobs.length+' jobs: '+hiddenRows);
  }
  const state=await page.evaluate(()=>({ready:typeof renderReady!=='undefined'&&renderReady,rows:document.querySelectorAll('#jobs .job').length,days:document.querySelectorAll('#jobs .day').length,empty:document.querySelector('#empty')?.classList.contains('show'),message:document.querySelector('#empty .big')?.textContent,chart:!!document.querySelector('#dist svg'),bars:document.querySelectorAll('#spark .rhythm-bar').length,active:document.querySelector('#activeJobCount')?.textContent,loaded:typeof loadedJobs==='undefined'?null:loadedJobs?.length,total:typeof listRuntime==='undefined'?null:listRuntime?.meta.length,firstHeading:document.querySelector('#jobs .day-date')?.textContent}));
  assert.equal(state.chart,true,'regional chart renders');assert.equal(state.bars,30);
  if(broken){
   assert.equal(state.rows,0);assert.equal(state.empty,true);
   assert.ok(consoleErrors.some(s=>/Invalid time value|date value is not finite|invalid date/i.test(s)),'negative control must reproduce the actual date exception');
  }else{
   // The approved Market and Jobs are independent destinations, not anchors
   // into one long page. Exercise real navigation before measuring each surface.
   const destinations=page.locator('nav.njw-destinations');
   const go=async (label,key,visible,hidden)=>{
    await destinations.getByRole('link',{name:label,exact:true}).click();
    await page.waitForFunction(k=>document.body.dataset.njwRoute===k,key);
    assert.equal(await destinations.locator('[aria-current="page"]').textContent(),label);
    assert.equal(await page.locator(visible).isVisible(),true);
    assert.equal(await page.locator(hidden).isVisible(),false);
   };
   await page.locator('#market .njw-find').waitFor();
   assert.ok(await page.locator('#market').isVisible());assert.ok(!await page.locator('#roles').isVisible());
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(requestAnimationFrame);});
   const composition=await page.evaluate(()=>{
    const r=s=>document.querySelector(s).getBoundingClientRect(),rr=s=>Array.from(document.querySelectorAll(s)).map(e=>e.getBoundingClientRect());
    const compact=matchMedia('(max-width:760px)').matches,headline=r('.nj-title'),search=r('.njw-find'),coverage=r('.nj-market-panel'),header=r('.nj-global'),source=r('.nj-market-panel .nj-numbers-foot'),ledger=rr('.stats>.stat').filter(r=>r.width>0),rows=rr('.nj-market-list .nj-market-row');
    return {compact,header:header.height,headline:headline.x,search:search.x,coverage:coverage.x,ledger:ledger.length,
      searchBelow:search.top>=headline.bottom-1,
      regions:rows.map((v,i)=>v.height>0&&(!i||v.top>=rows[i-1].bottom-1)),
      coveragePosition:compact?coverage.top>=search.bottom:coverage.left>=search.right&&coverage.top<=search.top,
      sourceBelow:source.top>=rows.at(-1).bottom-1,ledgerBelow:ledger.length===3&&ledger.every(v=>v.top>=source.bottom-1&&v.width>50)&&ledger.every((v,i)=>!i||v.left>=ledger[i-1].right-1),
      nav:document.querySelector('.njw-destinations').getBoundingClientRect().bottom,
      viewport:innerHeight,label:document.querySelector('.nj-eyebrow').textContent.trim()};
   });
   assert.equal(composition.label,'The Hiring Landscape','owner copy, not the review placeholder');
   for(const key of ['searchBelow','coveragePosition','sourceBelow','ledgerBelow'])assert.ok(composition[key],key+': '+JSON.stringify(composition));
   assert.deepEqual(composition.regions,[true,true,true]);assert.equal(composition.ledger,3);
   const near=(actual,target,tol,key)=>assert.ok(Math.abs(actual-target)<=tol,key+': '+JSON.stringify(composition));
   // The archived desktop/phone After originals are 1440x960 / 390x844.
   // New copy/data can change text height, but not the rails, scale or alignments.
   if(width===390){near(composition.header,58,3,'mobile header height');near(composition.headline,18,3,'mobile left gutter');near(composition.nav,composition.viewport,1,'fixed phone destinations');}
   if(width===1440){near(composition.header,76,3,'desktop header height');near(composition.headline,80,16,'1280px centered data rail');near(composition.coverage,812,48,'right market rail');}
   if(label==='canonical')await page.screenshot({path:resolve(out,`market-${engine}-${guest?'guest':'signed'}-${width}-${theme}.png`)});
   await go('Jobs','roles','#roles','#market');
   await page.locator('#jobs .job').first().waitFor();
   Object.assign(state,await page.evaluate(()=>({rows:document.querySelectorAll('#jobs .job').length,days:document.querySelectorAll('#jobs .day').length,firstHeading:document.querySelector('#jobs .day-date')?.textContent})));
   // Verify actual CSS geometry at desktop and mobile breakpoints before chart checks.
   await page.locator('#jobs .day-head').first().scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>[...document.querySelectorAll('#jobs .day')].some(day=>
     day.querySelector('.day-meta')&&day.querySelector(matchMedia('(min-width:761px)').matches?'.job-right .tag':'.job-right-mobile .tag')
   ),null,{timeout:10000});
   const rightEdge=await page.evaluate(()=>{
     const mobile=matchMedia('(max-width:760px)').matches,tagSel=mobile?'.job-right-mobile .tag':'.job-right .tag';
     const day=[...document.querySelectorAll('#jobs .day')].find(d=>d.querySelector('.day-meta')&&d.querySelector(tagSel));
     const header=day.querySelector('.day-head'),card=day.querySelector('.job'),count=day.querySelector('.day-meta');
     const tag=day.querySelector(tagSel),footer=card.querySelector('.job-meta-end'),closed=card.querySelector('.status-expired-company');
     // The tag is centered in the action column. The closure date sits below the age.
     const center=node=>{const r=node.getBoundingClientRect();return r.left+r.width/2};
     const columnWidth=parseFloat(getComputedStyle(card).getPropertyValue('--action-col'));
     return {mobile,countRight:count.getBoundingClientRect().right,tagColumnRight:center(tag)+columnWidth/2,
       footerRight:mobile?null:footer?.getBoundingClientRect().right,
       closedCenter:mobile||!closed?null:center(closed),
       ageCenter:mobile||!closed?null:center(card.querySelector('.job-status .age')),
       headerPadding:getComputedStyle(header).paddingRight,cardPadding:getComputedStyle(card).paddingRight};
   });
   assert.ok(Math.abs(rightEdge.countRight-rightEdge.tagColumnRight)<=1,
     'date total must align with region column: '+JSON.stringify(rightEdge));
   if(!rightEdge.mobile){
     assert.ok(Math.abs(rightEdge.countRight-rightEdge.footerRight)<=1,
       'date total must align with metadata right edge: '+JSON.stringify(rightEdge));
     if(rightEdge.closedCenter!=null)assert.ok(Math.abs(rightEdge.ageCenter-rightEdge.closedCenter)<=1,
       'age must align with closed-date text: '+JSON.stringify(rightEdge));
   }
   assert.equal(rightEdge.headerPadding,rightEdge.cardPadding,'date header and card end padding must match');
   console.log('Day heading right-edge geometry:',JSON.stringify(rightEdge));
   await page.evaluate(()=>scrollTo({top:0,left:0,behavior:'instant'}));
   await go('Market','market','#market','#roles');
   await assertRegionProjections(page);
   await assertRegionVisualBalance(page);
   // New This Week has one definition for guests and signed-in readers:
   // roles first seen in the 7 days to the latest update, including closed ones.
   const flow=weeklyFlow(document.jobs,document.updatedAt||Date.now());
   await page.waitForFunction(n=>Number(document.getElementById('stat-week')?.textContent.replace(/\D/g,''))===n,flow?.current??-1,{timeout:5000});
   if(flow?.prior)assert.match(await page.locator('#stat-week-note').textContent(),/% vs the prior 7 days|level with the prior 7 days/);
   // The source snapshot has an exact update clock even when jobs have
   // legacy date-only pushTime; both signed and guest views must retain HH:mm.
   const stamp=await page.locator('#stat-updated').textContent();
   assert.match(stamp,/\d{1,2} [A-Za-z]{3} \d{2}:\d{2}$/,'Last Updated must preserve hours and minutes');
   if(document.updatedAt){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(document.updatedAt)).map(p=>[p.type,p.value]));
    assert.equal(stamp,parts.day+' '+parts.month+' '+parts.hour+':'+parts.minute,'source observation is authoritative');
   }
   assert.equal(state.ready,true);assert.equal(state.empty,false);assert.ok(state.rows>0);assert.ok(state.days>0);
   assert.match(state.firstHeading||'',/\d{1,2} [A-Z][a-z]{2} 20\d\d/,'job-list uses the canonical day–month–year display');
   assert.equal(consoleErrors.length,0,consoleErrors.join('\n'));assert.equal(errors.length,0,errors.join('\n'));
   await go('Jobs','roles','#roles','#market');
   if(guest){
    assert.ok(!requests.includes('/jobs-index.json')&&!requests.includes('/jobs-version.json')&&!requests.includes('/auth/preferences'),'guest never requests protected index or account data');
    assert.ok(state.total<=12);assert.ok(state.loaded<=12);
    assert.ok((await page.locator('#deskContext').textContent()).includes('Preview of '+state.total+' ·'));
    const dayTotals=await page.locator('#jobs .day-meta').allTextContents();
    assert.ok(dayTotals.every(text=>Number(text.replace(/\D/g,''))<=state.total),'day counts belong to the sample');
   }else{
    assert.ok(state.total>0);assert.equal(state.total,state.loaded);
    // Move to real (not synthetic) filter targets, independent of the prior
    // chart measurement. Sticky toolbar placement and scroll must settle
    // before a WebKit pointer sequence; only one input is sent per control.
    const chooseRegion=async region=>{
     const selector='#regions .seg[data-region="'+region+'"]',button=page.locator(selector);
     await button.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
     await page.evaluate(selector=>new Promise((resolve,reject)=>{
      const el=document.querySelector(selector),start=performance.now();let priorKey='',stable=0;
      const frame=()=>{
       const rect=el.getBoundingClientRect();
       const center=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
       const key=[scrollY,rect.top,rect.left,rect.width,rect.height].join(',');
       stable=key===priorKey&&el.contains(center)?stable+1:0;priorKey=key;
       if(stable>=4){resolve();return;}
       if(performance.now()-start>5000){reject(new Error("Filter target did not settle: "+JSON.stringify({selector,rect:[rect.x,rect.y,rect.width,rect.height],scrollY,hit:center?.getAttribute("class")})));return;}
       requestAnimationFrame(frame);
      };requestAnimationFrame(frame);
     }),selector);
     await button.click();
     await page.waitForFunction(region=>{
      const active=document.querySelector('#regions .seg[data-region="'+region+'"]');
      return activeRegion===region&&active?.getAttribute('aria-selected')==='true';
     },region,{timeout:5000});
    };
    await chooseRegion('CN');
    const cn=await page.evaluate(()=>listRuntime.view.rows.length>0&&listRuntime.view.rows.every(i=>listRuntime.meta[i].region==='CN'));
    assert.ok(cn,'region filter still works');
    await chooseRegion('all');
    await page.locator('#search').fill('HSBC');
    await page.waitForFunction(()=>searchEl.value==='HSBC'&&listRuntime.view.rows.every(i=>listRuntime.meta[i].search.includes('hsbc')));
    await page.locator('#search').fill('');
    await page.waitForFunction(()=>listRuntime.view.rows.length===listRuntime.meta.length);
   }
   if(!guest){
    if(label==='canonical'){
     await page.locator('#search').fill('CFO - Financial Reporting Manager - VP');
     await page.waitForFunction(()=>listRuntime.view.rows.length===1);
     const role=await page.evaluate(()=>{
      const m=listRuntime.meta[listRuntime.view.rows[0]];
      const original=loadedJobs.find(job=>job.title==='CFO - Financial Reporting Manager - VP');
     return {day:m.day,age:m.age,expectedAge:window.JobDates.calendarAge('2026-08-26'),
       expectedDay:window.JobDates.key(original?.pushTime||original?.firstSeen),
       expectedLabel:window.JobDates.fullDay(original?.pushTime||original?.firstSeen),label:m.label};
     });
     assert.equal(role.day,role.expectedDay,'verified repost headings follow the current pushTime');
     assert.equal(role.age,role.expectedAge,'repost never resets age');
     assert.ok(role.label.includes(role.expectedLabel),'current posting day label matches the source record');
     await page.locator('#search').fill('Asset Management - AI Product Manager');
     await page.waitForFunction(()=>listRuntime.view.rows.length===1&&listRuntime.meta[listRuntime.view.rows[0]].search.includes('asset management - ai product manager'));
     const ai=await page.evaluate(()=>{
      const m=listRuntime.meta[listRuntime.view.rows[0]];
      const original=loadedJobs.find(job=>job.title==='Asset Management - AI Product Manager');
     return {day:m.day,age:m.age,expectedAge:window.JobDates.calendarAge('2026-11-16'),
       expectedDay:window.JobDates.key(original?.pushTime||original?.firstSeen)};
     });
     assert.equal(ai.day,ai.expectedDay,'Beijing heading day follows the current pushTime');
     assert.equal(ai.age,ai.expectedAge,'AI role age stays on November 16');

     await page.locator('#search').fill('');
     await page.waitForFunction(()=>listRuntime.view.rows.length===listRuntime.meta.length);
    }
   }
   await page.locator('#jobs').scrollIntoViewIfNeeded();
   await page.screenshot({path:resolve(out,`${engine}-${guest?'guest':'signed'}-${width}-${theme}-${label}.png`)});
   if(label==='canonical'){
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&document.querySelector('#jobs .job'),null,{timeout:30000});
    await destinations.getByRole('link',{name:'Jobs',exact:true}).waitFor();
    assert.equal(await page.locator('#roles').isVisible(),true,'Jobs deep link restores the visible role surface');
    assert.equal(await page.locator('#market').isVisible(),false,'restored Jobs must not expose Market');
    assert.equal(await page.locator('#empty').evaluate(el=>el.classList.contains('show')),false,'reload must remain functional');
   }
   assert.equal(consoleErrors.length,0);assert.equal(errors.length,0,errors.join('\n'));
  }
  const result={engine,guest,width,theme,label,negativeControl:broken,state,pageErrors:errors,renderErrors:consoleErrors};
  evidence.push(result);console.log(JSON.stringify(result));
 }catch(error){
  await page.screenshot({path:resolve(out,`FAIL-${engine}-${width}-${label}.png`)}).catch(()=>{});
  console.error('Startup diagnostics',JSON.stringify({engine,guest,width,label,errors,consoleErrors}));throw error;
 }finally{await context.close();}
}
for(const engine of (process.env.STARTUP_BROWSERS||'chromium,webkit').split(',')){
 assert.ok(['chromium','webkit'].includes(engine));
 const browser=await ({chromium,webkit}[engine]).launch({headless:true,...(process.env.STARTUP_EXECUTABLE?{executablePath:process.env.STARTUP_EXECUTABLE}:{})});
 try{
  await check(browser,engine,{broken:true,guest:true,label:'pre-fix'});
  for(const config of [{width:390},{width:390,guest:true},{width:1280},{width:1440,guest:true},{width:390,theme:'dark'}])await check(browser,engine,config);
  const edge={...index,updatedAt:'2026-11-21T04:01:55.879Z',jobs:[
   {title:'HSBC Analyst',company:'HSBC',location:'CN',city:'Shanghai',link:'https://www.linkedin.com/jobs/view/123456701',firstSeen:'2026-11-12T16:30:00Z',pushTime:'2026-11-13T00:30:00+08:00'},
   {title:'HSBC Associate',company:'HSBC',location:'SG',link:'https://www.linkedin.com/jobs/view/123456702',firstSeen:'2026-11-12T09:00:00.123456+00:00',pushTime:'2026-11-12T09:00:00.123456+00:00'},
   {title:'HSBC Intern',company:'HSBC',location:'HK',link:'https://www.linkedin.com/jobs/view/123456703',firstSeen:'invalid',pushTime:'invalid'}
  ]};
  await check(browser,engine,{document:edge,label:'date-edge-cases'});
  await check(browser,engine,{guest:true,document:edge,label:'date-edge-cases'});
 }finally{await browser.close();}
}
writeFileSync(resolve(out,'results.json'),JSON.stringify(evidence,null,2));
console.log(`Homepage startup passed: ${evidence.length} full-boot cases, including pre-fix negative controls.`);
