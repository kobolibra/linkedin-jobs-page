/* Homepage interaction acceptance on the real shipped page and canonical data:
   keyboard, touch, date navigation, drill-down, mobile density and overflow,
   tooltip bounds and load timing. Auth endpoints are local fixtures only. */
import {windows} from './breadth_windows.mjs';
import {buildPublicAssets} from './public_assets.mjs';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium,webkit} from 'playwright';
const root=resolve(new URL('..',import.meta.url).pathname);
const base='http://127.0.0.1:47652';
const index=JSON.parse(readFileSync(resolve(root,'jobs-index.json'),'utf8'));
// Verify the same concatenated stylesheet and allowlisted asset tree that
// Cloudflare deploys. Separate raw files can conceal an unclosed CSS layer.
const assets=process.env.INTERACTION_RAW==='1'?root:resolve(root,'public-assets');
if(assets!==root)buildPublicAssets(root,assets);
// Do not open speculative browser connections before the fixture route is active.
const html=readFileSync(resolve(assets,'index.html'),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
const out=resolve(root,'artifacts/homepage-interaction');mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff':'font/woff'};
const evidence=[];

async function open(browser,{width,height=900,theme='light',touch=false,reducedMotion='no-preference',jobIndex=index,fragment='',persistTheme=false}){
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme,locale:'zh-CN',timezoneId:'Asia/Shanghai',hasTouch:touch,isMobile:touch&&width<=720,reducedMotion});
 await context.addInitScript(({theme,persistTheme})=>{try{
  if(!persistTheme||!localStorage.getItem('theme'))localStorage.setItem('theme',theme);
 }catch{}},{theme,persistTheme});
 const page=await context.newPage(),errors=[];
 // A stateful local account fixture: write -> read -> acknowledge mirrors
 // the real sync contract, so late account events cannot erase seeded UI state.
 const preferenceRows=new Map(),preferenceOps=new Set();
 let preferenceRevision=0;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&m.text().includes('[jobs]'))errors.push(m.text());});
 await context.route('**/*',route=>{
  const url=new URL(route.request().url()),path=url.pathname;
  if(url.origin!==base){
   const cb=url.searchParams.get('jsonpCallback');
   const guestbook=url.hostname==='guestbook-api.claudecowork.workers.dev';
   return route.fulfill({
    status:200,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'Content-Type,X-Admin-Key'},
    contentType:cb?'application/javascript':'application/json',
    body:cb?`${cb}({site_pv:1})`:guestbook&&route.request().method()==='GET'?'[]':'{}'
   });
  }
  const json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
  if(path.startsWith('/__fixture_feedback')){
   return json(route.request().method()==='GET'?[]:{});
  }
  if(path==='/__fixture_visits'){
   const cb=url.searchParams.get('jsonpCallback');
   return route.fulfill({contentType:'application/javascript',body:cb?cb+'({site_pv:1})':''});
  }
  if(path==='/auth/providers')return json({enabled:true,providers:['google']});
  if(path==='/auth/session')return json({enabled:true,user:{id:'interaction-test',name:'Regression'},csrf:'test-only'});
  if(path==='/auth/preferences'){
   if(route.request().method()==='POST'){
    const operations=route.request().postDataJSON()?.operations||[];
    for(const operation of operations){
     const {id,kind,item,present}=operation;
     if(preferenceOps.has(id))continue;
     preferenceOps.add(id);
     preferenceRows.set(JSON.stringify([kind,item]),{kind,item,present,revision:++preferenceRevision});
    }
    return json({userId:'interaction-test',acknowledged:operations.map(row=>row.id)});
   }
   const since=Number(url.searchParams.get('since')||0);
   const entries=[...preferenceRows.values()].filter(row=>row.revision>since).sort((a,b)=>a.revision-b.revision);
   return json({userId:'interaction-test',entries,cursor:entries.at(-1)?.revision||since,more:false});
  }
  if(path==='/breadth.json')return json(windows(jobIndex));
  if(path==='/jobs-index.json')return json(jobIndex);
  if(path==='/jobs-version.json')return json({dataVersion:jobIndex.dataVersion});
  if(path==='/')return route.fulfill({contentType:'text/html',body:html.replace('<html lang="en">','<html lang="en" data-auth-state="authenticated">')});
  const file=resolve(assets,'.'+decodeURIComponent(path));
  if(file.startsWith(assets+'/')&&existsSync(file)){
   const fixtureUrls={
    '/guestbook.js':['https://guestbook-api.claudecowork.workers.dev',base+'/__fixture_feedback'],
    '/visitor-count.js':['https://busuanzi.ibruce.info/busuanzi',base+'/__fixture_visits']
   };
   const redirect=fixtureUrls[path];
   const body=redirect?readFileSync(file,'utf8').replace(...redirect):readFileSync(file);
   return route.fulfill({contentType:mime[extname(file)]||'application/octet-stream',body});
  }
  if(/\.(?:png|webp|ico|woff2?|svg)$/.test(path))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg"/>'});
  return route.fulfill({status:404,body:''});
 });
 const t0=Date.now();
 await page.goto(base+'/'+fragment,{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#dist svg',{state:'attached',timeout:30000});
 const charts=Date.now()-t0;
 await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&document.querySelector('#jobs .job'),null,{timeout:30000});
 const list=Date.now()-t0;
 await page.evaluate(()=>document.fonts.ready);
 return {context,page,errors,timing:{charts,list}};
}
// Let scroll events from scrollIntoView fire before pointer input.
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
// HTMLDialogElement.close() changes .open immediately, but dispatches close
// as a queued task. Verify the event (and its application listeners) before
// reading restored focus, ARIA or DOM, or opening another native sheet.
async function dismissNative(page,dialog,action){
 const state=await dialog.evaluateHandle(node=>{
  if(!node.open||node.tagName!=='DIALOG')throw Error('An open native dialog is required');
  const receipt={node,fired:false};node.addEventListener('close',()=>{receipt.fired=true;},{once:true});return receipt;
 });
 try{await action();await page.waitForFunction(r=>r.fired&&!r.node.open,state,{timeout:5000});}finally{await state.dispose();}
}

// WebKit can keep the CSS smooth-scroll animation running after a hash click.
// Do not dispatch a click against a moving target and call it a product bug.
async function waitScrollRest(page){
 await page.evaluate(()=>new Promise(resolve=>{
  let y=scrollY,stable=0;
  const tick=()=>{
   const current=scrollY;
   stable=Math.abs(current-y)<0.35?stable+1:0;y=current;
   if(stable>=10)resolve();else requestAnimationFrame(tick);
  };requestAnimationFrame(tick);
 }));
}
// On small member screens language is an account setting; exercise its visible entry point.
async function switchLanguage(page){
 const header=page.locator('#language');
 if(await header.isVisible()){await header.click();return;}
 const toggle=page.locator('.njw-site-menu summary'),prior=await page.locator('html').getAttribute('lang');
 await toggle.click();await page.locator('.njw-site-menu button').nth(1).click();
 await page.waitForFunction(was=>document.documentElement.lang!==was,prior);
}
const tip=page=>page.evaluate(()=>{const t=document.querySelector('.viz-tip');if(!t||t.hidden)return null;const r=t.getBoundingClientRect();return {text:t.innerText,left:r.left,right:r.right,top:r.top,bottom:r.bottom};});
const inViewport=(box,width)=>box&&box.left>=0&&box.right<=width&&box.top>=0&&box.bottom<=900;

async function checkPostingsTitle(page){
 const title=await page.locator('#postingsTitle').evaluate(h=>({
  lines:h.innerText.split('\n').map(s=>s.trim()).filter(Boolean),
  rows:Math.round(h.getBoundingClientRect().height/parseFloat(getComputedStyle(h).lineHeight)),
  overflow:h.scrollWidth>h.clientWidth+1
 }));
 assert.equal(title.lines.join(' '),'New Postings A Rolling 30-Day Snapshot');
 assert.ok(title.rows>=1&&title.rows<=3&&!title.overflow,'the baseline title wraps cleanly');
}

// Exercise the visible reviewed market scenes rather than hidden legacy accordions.
async function selectMarketScene(page,scene){
 const market=page.locator('.njw-destinations a[href="#market"]');
 if(!await page.locator('#marketViews').isVisible()){await market.click();await waitScrollRest(page);}
 const tab=page.locator('#marketViews [role=tab][data-market-view="'+scene+'"]');
 await tab.scrollIntoViewIfNeeded();await waitScrollRest(page);await tab.click();
 await page.waitForFunction(key=>document.getElementById('marketViews').dataset.marketView===key,scene);
 assert.equal(await tab.getAttribute('aria-selected'),'true');
 assert.equal(await page.locator('#marketViews [role=tab][aria-selected=true]').count(),1);
 await page.locator('#marketCharts').waitFor({state:'visible'});
 const panels=await page.locator('#marketCharts [data-market-panel]').evaluateAll(nodes=>nodes.map(n=>({key:n.dataset.marketPanel,hidden:n.hidden,visible:n.getClientRects().length>0})));
 assert.ok(panels.every(n=>n.key===scene?!n.hidden&&n.visible:n.hidden&&!n.visible),JSON.stringify(panels));
 await waitScrollRest(page);
}
async function selectRankView(page,view){
 const button=page.locator('.rank-view-options [data-rank-view="'+view+'"]');
 await button.scrollIntoViewIfNeeded();await waitScrollRest(page);await button.click();
 assert.equal(await button.getAttribute('aria-pressed'),'true');
 await page.locator(view==='table'?'#top50 table':'#top50 .bubble-svg').waitFor({state:'visible'});
}
async function desktop(browser,engine,theme){
 const width=1280,{context,page,errors,timing}=await open(browser,{width,theme});
 try{
  await checkPostingsTitle(page);
  if(theme==='light'){
   const brand=page.locator('.nj-brand');
   await brand.hover();
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.nj-brand-name')).color==='rgb(51, 78, 172)',null,{timeout:3000});
   await page.mouse.move(1,1);
  }
  await page.screenshot({path:resolve(out,engine+'-masthead-'+theme+'.png'),animations:'disabled'});
  // Layout density: no metric overflows its cell and the page never scrolls sideways.
  const density=await page.evaluate(()=>({
   overflow:document.documentElement.scrollWidth-innerWidth,
   stats:[...document.querySelectorAll('.stats .stat')].map(n=>({cls:n.className,clipped:n.scrollWidth>n.clientWidth+1})),
   top30Open:document.getElementById('top50').getClientRects().length>0,
   ageText:document.getElementById('stat-age').textContent
  }));
  assert.ok(density.overflow<=1,'no horizontal overflow at '+width);
  const editorial=await page.evaluate(()=>({
   folioBorder:getComputedStyle(document.querySelector('.nj-masthead-folio')).borderTopWidth,
   redundantLegend:document.querySelectorAll('.ac-col-density .region-chart-legend').length,
   top30Dek:document.getElementById('top50Dek').textContent,
   sparkMeanOverlayCount:document.querySelectorAll('#spark .rhythm-avg,#spark .rhythm-avg-halo,#spark .rhythm-avg-label').length,
   dateInk:getComputedStyle(document.querySelector('#jobs .day-date')).color,
   stampInk:getComputedStyle(document.querySelector('#stat-updated')).color,
   marketTrendInk:getComputedStyle(document.querySelector('.mw-trend-line')).stroke,
   marketPointInk:getComputedStyle(document.querySelector('.mw-trend-point')).fill
  }));
  const activeNav=await page.locator('.njw-destinations [aria-current]').evaluate(n=>[getComputedStyle(n).color,getComputedStyle(n,'::after').backgroundColor]);
  const blue=theme==='dark'?'rgb(186, 214, 235)':'rgb(51, 78, 172)';
  assert.deepEqual(activeNav,[blue,blue],'active navigation text and rule share the original blue');
  assert.equal(editorial.folioBorder,'0px','source/landscape folio must have no top separator');
  assert.equal(editorial.redundantLegend,0,'region colors are identified inside Fig. 01, not repeated above it');
  assert.match(editorial.top30Dek,/The dashed line marks where the two are equal/);
  assert.match(editorial.top30Dek,/leading market or a mix of markets/);
  assert.equal(editorial.sparkMeanOverlayCount,0,'New Postings no longer renders a 7-day mean overlay');
  assert.equal(editorial.marketTrendInk,theme==='light'?'rgb(38, 79, 121)':'rgb(181, 212, 234)');
  assert.equal(editorial.stampInk,theme==='light'?'rgb(40, 61, 80)':'rgb(211, 220, 228)');
  assert.equal(editorial.dateInk,theme==='light'?'rgb(82, 98, 115)':'rgb(173, 189, 201)');
  if(theme==='light'){
   const colors=await page.evaluate(()=>Object.fromEntries(['.job:not(.read):not(.expired) .job-title','.job:not(.expired) .job-sub-link','.job:not(.expired) .job-city','.job:not(.expired) .age','.closed-date','.job:not(.expired) .co-count'].map(selector=>{
    const node=document.querySelector('#jobs '+selector);
    return [selector,node?getComputedStyle(node).color:null];
   })));
   assert.equal(colors['.job:not(.read):not(.expired) .job-title'],'rgb(20, 44, 70)','unread role title');
   assert.equal(colors['.job:not(.expired) .job-sub-link'],'rgb(40, 61, 80)');
   for(const field of ['.job-city','.age','.co-count']){
    const color=colors['.job:not(.expired) '+field];
    if(color)assert.equal(color,'rgb(82, 98, 115)',field+' uses secondary ink');
   }
   if(colors['.closed-date']){
    const [r,g,b]=colors['.closed-date'].match(/\d+/g).map(Number);
    assert.ok(r===g&&g===b&&r<=101,'closed dates keep neutral ink');
   }
  }
  assert.equal(editorial.marketPointInk,editorial.marketTrendInk,'Market Breadth marker matches its blue line');
  assert.ok(density.stats.every(s=>!s.clipped),'no metric is clipped: '+JSON.stringify(density.stats));
  // Meter the headline ink, not just its box, so unused space does not hide behind a valid grid.
  const grid=await page.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect();
   const cv=document.createElement('canvas').getContext('2d');
   const baseline=(el,last)=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),texts=[];
    for(let t=walker.nextNode();t;t=walker.nextNode())if(t.data.trim())texts.push(t);
    const t=last?texts[texts.length-1]:texts[0],c=getComputedStyle(t.parentElement);
    cv.font=c.fontStyle+' '+c.fontWeight+' '+c.fontSize+' '+c.fontFamily;
    const i=last?t.data.trimEnd().length-1:t.data.search(/\S/),range=document.createRange();range.setStart(t,i);range.setEnd(t,i+1);
    const rects=range.getClientRects();return rects[rects.length-1].top+cv.measureText('H').fontBoundingBoxAscent;
   };
   const stats=box('.stats'),headline=document.createRange();
   headline.selectNodeContents(document.querySelector('.nj-title'));
   const inkRight=Math.max(...Array.from(headline.getClientRects(),r=>r.right));
   return {width:stats.width,left:stats.left,cells:[...document.querySelectorAll('.stats .stat')].filter(n=>n.getClientRects().length).map(n=>n.getBoundingClientRect().left),
    inkRight,panel:box('.nj-market-panel').left,market:box('.analytics-card > .ac-col-market').left,
    searchStart:box('.njw-find').left,searchEnd:box('.njw-find').right,
    top:[baseline(document.querySelector('.nj-eyebrow')),baseline(document.querySelector('.nj-market-heading'))],
    foot:[baseline(document.querySelector('.nj-title'),true),baseline(document.querySelector('.nj-market-statement'),true)],
    active:document.getElementById('nj-coverage-total')?.textContent,activeCanonical:document.getElementById('stat-total')?.textContent,header:box('.nj-global').toJSON()};
  });
  assert.equal(grid.cells.length,3,'reviewed ledger has three columns; active total appears in the coverage panel');
  assert.equal(grid.active,grid.activeCanonical,'active total matches canonical metric');
  grid.cells.forEach((x,i)=>assert.ok(Math.abs(x-(grid.left+grid.width*i/3))<=1,'ledger column '+i+' on the third line: '+JSON.stringify(grid)));
  // Approved 1440px scene leaves about 22% of the 1280px masthead between headline ink and coverage; preserve that balance at narrower desktop widths.
  assert.ok((grid.panel-grid.inkRight)/grid.header.width>=.13&&(grid.panel-grid.inkRight)/grid.header.width<=.29,'reviewed headline/coverage separation: '+JSON.stringify(grid));
  assert.ok(grid.market>grid.left+grid.width*.42&&grid.market<grid.left+grid.width*.62,'reviewed Overview has two substantial chart columns: '+JSON.stringify(grid));
  assert.ok(Math.abs(grid.searchStart-grid.left)<=1&&grid.searchEnd<grid.panel,'Search shares the headline column: '+JSON.stringify(grid));
  assert.ok(grid.header.height>=70&&grid.header.height<=80,'approved desktop navigation has a full header row');
  assert.ok(grid.foot[1]>=grid.foot[0],'three required statements remain below headline');
  assert.equal(density.top30Open,false,'Top 30 starts folded so the job list stays close to the fold');
  const toolbarTop=await page.evaluate(()=>Math.round(document.querySelector('.toolbar').getBoundingClientRect().top+scrollY));
  assert.ok(toolbarTop<1700,'job-list controls stay within two screens on desktop: '+toolbarTop);
  assert.match(density.ageText,/^\d+(?:\.\d)?$/,'active arithmetic mean is derived from whole calendar-day ages and may have one decimal place');

  // The editorial masthead is also a direct route to the job-search tools.
  assert.equal(await page.locator('.nj-browse-roles').getAttribute('href'),'#roles');
  assert.ok(!await page.locator('.nj-browse-roles').isVisible());
  assert.equal(await page.locator('.nj-market-row:visible').count(),3,'three market drilldowns visible');
  await page.locator('.njw-find button:last-child').click();
  assert.equal(await page.evaluate(()=>location.hash),'#roles','Browse all roles targets the full search toolbar without filtering');
  assert.equal(await page.locator('#regions .seg[data-region="all"]').getAttribute('aria-selected'),'true');
  await waitScrollRest(page);

  // Hero coverage rows filter the list by market. Wait for the return
  // scroll as well: the CSS animation must finish before pointerdown/up.
  await selectMarketScene(page,'overview');
  const hkRow=page.locator('.nj-market-row[data-region="HK"]');
  await hkRow.scrollIntoViewIfNeeded();
  await waitScrollRest(page);
  await hkRow.click();
  try{
   await page.waitForFunction(()=>activeRegion==='HK',null,{timeout:4000});
  }catch(error){
   const state=await page.evaluate(()=>({
    active:typeof activeRegion==='undefined'?'undefined':activeRegion,
    selected:[...document.querySelectorAll('#regions .seg')].filter(x=>x.getAttribute('aria-selected')==='true').map(x=>x.dataset.region),
    row:document.querySelector('.nj-market-row[data-region="HK"]')?.outerHTML?.slice(0,350),
    ready:typeof renderReady==='undefined'?null:renderReady,
    pending:document.getElementById('regions')?.dataset.pendingRegion
   }));
   throw new Error('Hero HK filter failed for '+engine+'/'+theme+': '+JSON.stringify(state)+' pageErrors='+errors.join(' | '),{cause:error});
  }
  assert.ok(await page.evaluate(()=>listRuntime.view.rows.every(i=>listRuntime.meta[i].region==='HK')),'hero row applies the HK filter');
  await page.locator('#regions .seg[data-region="all"]').click();

  await selectMarketScene(page,'overview');
  // Daily flow: one tab stop, arrow keys move by day, the tooltip follows focus.
  const spark=page.locator('#spark');await spark.scrollIntoViewIfNeeded();
  // Keyboard acceptance must not have an unrelated stationary mouse pointer
  // hovering over the SVG after earlier click-to-filter and scroll actions.
  // Park it outside the chart before focusing a day explicitly.
  await page.mouse.move(0,0);await settle(page);
  const stops=await page.evaluate(()=>[...document.querySelectorAll('#spark .rhythm-point')].filter(n=>n.tabIndex===0).length);
  assert.equal(stops,1,'thirty columns share one tab stop');
  await page.locator('#spark .rhythm-point[tabindex="0"]').focus();
  // Require the real keyboard-focused latest-day reading after the SVG focus
  // and pointerleave handlers settle; never weaken the content assertion.
  try{
   await page.waitForFunction(()=>{
    const node=document.querySelector('.viz-tip'),day=document.activeElement;
    return day?.dataset.day==='29'&&node&&!node.hidden&&/so far/.test(node.textContent);
   },null,{timeout:3000});
  }catch(error){
   const state=await page.evaluate(()=>({
    focus:document.activeElement?.outerHTML?.slice(0,300),
    tip:document.querySelector('.viz-tip')?.textContent,
    hidden:document.querySelector('.viz-tip')?.hidden,
    selected:[...document.querySelectorAll('#spark .rhythm-point[tabindex="0"]')].map(n=>n.dataset.day),
    live:!!window.VizTip,hash:location.hash
   }));
   throw new Error('Latest-day keyboard tooltip failed: '+JSON.stringify(state),{cause:error});
  }
  let t=await tip(page);assert.ok(t&&/so far/.test(t.text),'latest column reads as still collecting');
  await page.keyboard.press('ArrowLeft');
  const focused=await page.evaluate(()=>document.activeElement?.dataset.day);
  assert.equal(focused,'28','ArrowLeft moves to the previous day');
  // Tooltip positioning and pointerleave/focusout can settle on the next
  // paint in a headless browser. Wait for the ACTUAL focused-day content,
  // not an arbitrary delay or a weakened assertion.
  await page.waitForFunction(()=>{
   const node=document.querySelector('.viz-tip'),day=document.activeElement;
   return day?.dataset.day==='28'&&node&&!node.hidden&&
    /Total/.test(node.textContent)&&/7-day average/.test(node.textContent);
  },null,{timeout:3000});
  t=await tip(page);assert.ok(t&&/Total/.test(t.text)&&/7-day average/.test(t.text),
   'keyboard focus shows the exact previous-day daily breakdown');
  assert.ok(inViewport(t,width),'tooltip stays inside the viewport');
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.day),'0');
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.day),'29');
  // Segments always add up to the printed daily count.
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#spark .rhythm-point')].every(g=>[...g.querySelectorAll('.rhythm-seg')].reduce((n,s)=>n+Number(s.dataset.count),0)===Number(g.dataset.total))));

  // The actual WebKit desktop event can be offset by the leading native
  // scrollbar gutter (e.g. DOM x106 delivered as x94). Calibrate real
  // pointer input once, then hit the intended integer SVG coordinates.
  const capture=page.locator('#dist .region-hover-capture');
  await capture.scrollIntoViewIfNeeded();await waitScrollRest(page);await page.mouse.move(0,0);await settle(page);
  await page.evaluate(()=>{window.__regionPointerProbe=null;document.addEventListener('pointermove',e=>{window.__regionPointerProbe=[e.clientX,e.clientY]},{once:true,capture:true});});
  await page.mouse.move(300,100);
  await page.waitForFunction(()=>Array.isArray(window.__regionPointerProbe));
  const [probeX,probeY]=await page.evaluate(()=>window.__regionPointerProbe);
  const dx=300-probeX,dy=100-probeY;
  assert.ok(Math.abs(dx)<=24&&Math.abs(dy)<=24,'browser pointer offset within scrollbar gutter: '+JSON.stringify({dx,dy}));
  const targets=await capture.evaluate(rect=>{
   const svg=rect.ownerSVGElement,ctm=svg.getScreenCTM(),c=rect.getBoundingClientRect();
   const screenX=x=>new DOMPoint(x,0).matrixTransform(ctm).x;
   const right=Number(svg.dataset.plotRight),y=Math.round(c.top+c.height/2);
   // Read the first point as a control: a hard-coded last-day response must fail.
   const first=svg.querySelector('.region-spark-hit[data-bin="0"]');
   const left=Number(first.getAttribute('cx'));
   const last={guide:right,total:Number(svg.dataset.finalTotal),y};
   return [
    {x:Math.floor(screenX(left))-2,guide:left,total:Number(first.dataset.stacked),y},
    {...last,x:Math.ceil(screenX(right))},
    {...last,x:Math.ceil(screenX(right))+2}
   ];
  });
  for(const target of targets){
   await page.mouse.move(target.x+dx,target.y+dy);await settle(page);
   await page.waitForFunction(()=>{const t=document.querySelector('.viz-tip:not([hidden])');return t?.querySelector('.viz-tip-title')?.innerText.startsWith('Currently active roles first recorded by ');},null,{timeout:3000});
   const reading=await page.evaluate(()=>{
    const guide=document.querySelector('#dist .region-crosshair');
    const tip=document.querySelector('.viz-tip:not([hidden])');
    const row=Array.from(tip?.querySelectorAll('.viz-tip-row')||[]).find(r=>r.querySelector('.viz-tip-key')?.textContent==='Total');
    return {guide:guide.style.display==='none'?null:Number(guide.getAttribute('x1')),
     total:Number(row?.querySelector('b')?.textContent.replace(/,/g,'')),title:tip?.querySelector('.viz-tip-title')?.innerText};
   });
   const where=JSON.stringify({engine,theme,target,reading});
   assert.match(reading.title||'',/^Currently active roles first recorded by /,where);
   assert.equal(reading.guide,target.guide,'crosshair matches the plotted date: '+where);
   assert.equal(reading.total,target.total,'tooltip matches the plotted cumulative total: '+where);
  }
  await page.mouse.move(0,0);

  const selectedDay=()=>page.evaluate(()=>[...document.querySelectorAll('.mw-strip-day')].findIndex(b=>b.classList.contains('is-selected')));
  assert.equal(await page.locator('.mw-strip-day').count(),30);
  await page.locator('.ac-col-market').scrollIntoViewIfNeeded();
  const initial=await selectedDay();
  assert.equal(initial,29,'latest available calendar day opens even if incomplete');
  for(const selector of ['#periods','#inactive','#periodStatus'])assert.equal(await page.locator(selector).count(),0);
  assert.match(await page.locator('#marketWidthDate').getAttribute('aria-label'),/^\d{4}-\d{2}-\d{2}$/);
  await page.locator('.ac-col-market').screenshot({path:resolve(out,`market-breadth-static-${engine}-1280-${theme}.png`),animations:'disabled'});
  const stripDay=page.locator('.mw-strip-day').nth(5);
  await stripDay.scrollIntoViewIfNeeded();await waitScrollRest(page);
  const hitDay=await stripDay.evaluate(n=>{const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:document.elementFromPoint(x,y)?.closest('.mw-strip-day')===n}});
  assert.ok(hitDay.hit,'intended narrow date-strip day is physically clickable');
  await page.mouse.click(hitDay.x+dx,hitDay.y+dy);
  assert.equal(await selectedDay(),5,'manual strip accesses older dates');
  await page.locator('#marketWidthNext').click();
  assert.equal(await selectedDay(),6,'date arrows remain usable');
  assert.equal(await page.locator('#marketWidthMap').evaluate(el=>el.classList.contains('is-playing')),false,'inspection holds the loop');
  await page.waitForTimeout(1600);
  assert.equal(await selectedDay(),6,'date remains stationary after manual inspection');
  // Separate reviewed scene opens the chart; Overview retains the chosen day.
  await selectMarketScene(page,'top');
  await page.locator('#top50 .bubble-svg').waitFor({state:'visible'});
  await selectMarketScene(page,'overview');assert.equal(await selectedDay(),6,'manual day preserved after scene switch');
  await selectMarketScene(page,'top');
  await page.evaluate(()=>document.fonts.ready);await settle(page);
  const labels=await page.locator('#top50 .bubble-company').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
  assert.ok(labels.length>=8&&labels.length<=30,'desktop retains readable labels without a cap of eight');
  labels.forEach((a,i)=>labels.slice(i+1).forEach(b=>assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,'persistent labels must not overlap')));
  await selectRankView(page,'table');
  assert.equal(await page.locator('#top50 table').isVisible(),true);
  assert.equal(await page.locator('#top50 tbody tr').count(),30);
  await selectRankView(page,'chart');
  // Keyboard focus shows exact numbers; Enter drills into the institution.
  // Keep the previous table toggle click from hovering over a moving SVG.
  await page.mouse.move(0,0);
  const bubble=page.locator('#top50 .bubble-row').last();await bubble.scrollIntoViewIfNeeded();await settle(page);
  await bubble.focus();
  t=await tip(page);const company=await bubble.getAttribute('data-company');
  assert.ok(t&&t.text.includes(company)&&/Active roles/.test(t.text),'focused bubble shows its exact numbers');
  assert.ok(await page.evaluate(()=>document.querySelector('#top50').classList.contains('is-inspecting')));
  await page.keyboard.press('Enter');
  await page.waitForFunction(name=>document.getElementById('company').value===name,company);
  // Drill-down intentionally scrolls to the job toolbar; its CSS animation
  // must finish before WebKit can reliably click a tab back on the chart.
  await waitScrollRest(page);
  // CN tab: bubble position/size reflect CN roles, but composition and
  // dominant-market color must reflect the institution across all markets.
  await selectMarketScene(page,'top');
  const cnTab=page.locator('#top50Tabs [data-top-region="CN"]');
  await cnTab.scrollIntoViewIfNeeded();
  await waitScrollRest(page);
  await cnTab.click();
  await page.waitForFunction(()=>document.getElementById('top50').dataset.scopeRegion==='CN',null,{timeout:5000});
  const mix=await page.evaluate(()=>{
   const row=[...document.querySelectorAll('#top50 .bubble-row')]
    .find(n=>Number(n.dataset.hk)+Number(n.dataset.sg)>0);
   if(!row)return null;
   const cn=Number(row.dataset.cn),hk=Number(row.dataset.hk),sg=Number(row.dataset.sg);
   return {company:row.dataset.company,scoped:Number(row.dataset.total),
    all:Number(row.dataset.mixTotal),cn,hk,sg,region:row.dataset.region};
  });
  assert.ok(mix,'CN top-30 includes an institution with real HK/SG activity');
  assert.equal(mix.cn+mix.hk+mix.sg,mix.all,'market mix counts sum to all-market roles');
  assert.ok(mix.all>mix.scoped,'CN tab must not imply CN holds all jobs');
  const rowIndex=await page.evaluate(name=>[...document.querySelectorAll('#top50 .bubble-row')].findIndex(n=>n.dataset.company===name),mix.company);
  assert.ok(rowIndex>=0);
  await page.locator('#top50 .bubble-row').nth(rowIndex).focus();
  const cnTip=await tip(page);
  assert.ok(cnTip&&cnTip.text.includes('All-market roles'),'CN tooltip identifies the all-market denominator');
  assert.ok(cnTip.text.includes('Mainland China')&&(mix.hk>0?cnTip.text.includes('Hong Kong'):true),
   'CN tooltip preserves actual cross-region breakdown');

  await page.screenshot({path:resolve(out,`${engine}-${width}-${theme}.png`)});
  assert.equal(errors.length,0,errors.join('\n'));
  evidence.push({engine,width,theme,timing,marketWidthDefault:initial});
 }finally{await context.close();}
}

async function phone(browser,engine,theme){
 const width=390,{context,page,errors,timing}=await open(browser,{width,theme,touch:true});
 try{
  await checkPostingsTitle(page);
  const activeIcon=await page.locator('.njw-destinations [aria-current] svg').first().evaluate(n=>getComputedStyle(n).color);
  assert.equal(activeIcon,theme==='dark'?'rgb(186, 214, 235)':'rgb(51, 78, 172)','mobile icon follows the blue current destination');
  // Check the titles and retained subtitles in their painted scenes.
  const titlesByScene={
   overview:{distTitle:'How Active Roles Are Distributed Mapping Geographic Density Over Time',postingsTitle:'New Postings A Rolling 30-Day Snapshot',marketWidthTitle:'Market Breadth 18 institutions we watch closely'},
   top:{top50Title:'Top 30 Institutions by Active Roles: Who Is Hiring and Where?'},
   city:{cnCityMapTitle:'Citywalk: A City-Level View of CN Roles'}
  };
  for(const scene of Object.keys(titlesByScene)){
   await selectMarketScene(page,scene);
   for(const w of [320,390,430,720]){
    await page.setViewportSize({width:w,height:900});await settle(page);
    for(const [id,canonical] of Object.entries(titlesByScene[scene])){
     const h=page.locator('#'+id);assert.equal((await h.innerText()).replace(/\s+/g,' ').trim(),canonical);
     const dims=await h.evaluate(n=>({width:n.clientWidth,scroll:n.scrollWidth,height:n.getBoundingClientRect().height}));
     assert.ok(dims.height>0&&dims.scroll<=dims.width+1,JSON.stringify({id,w,dims}));
    }
   }
  }
  await selectMarketScene(page,'overview');
  await page.setViewportSize({width,height:900});
  const badgeAlignment=await page.evaluate(()=>{
   const originalCompact=document.body.classList.contains('compact');
   const heading=document.createElement('div');
   heading.className='job-heading';
   heading.style.cssText='position:absolute;visibility:hidden;width:240px';
   heading.innerHTML='<a class="job-title"><span class="job-title-text"></span></a><span class="job-state-closed">关闭</span>';
   document.body.append(heading);
   try{
    const title=heading.querySelector('.job-title'),text=title.firstElementChild;
    const badge=heading.querySelector('.job-state-closed');
    return [false,true].flatMap(compact=>{
     document.body.classList.toggle('compact',compact);
     return [1,2,3].map(lines=>{
      text.innerHTML=Array(lines).fill('Engineering Lead').join('<br>');
      const titleBox=title.getBoundingClientRect(),badgeBox=badge.getBoundingClientRect();
      const lineHeight=parseFloat(getComputedStyle(title).lineHeight);
      return {compact,lines,height:titleBox.height,lineHeight,
       offset:badgeBox.top+badgeBox.height/2-titleBox.top-lineHeight/2};
     });
    });
   }finally{
    heading.remove();
    document.body.classList.toggle('compact',originalCompact);
   }
  });
  for(const row of badgeAlignment){
   assert.equal(Math.round(row.height/row.lineHeight),row.lines,'fixture should use the requested number of title lines');
   assert.ok(Math.abs(row.offset)<1,'closed badge should center on the first title line: '+JSON.stringify(row));
  }
  const state=await page.evaluate(()=>({
   overflow:document.documentElement.scrollWidth-innerWidth,
   top30Open:document.getElementById('top50').getClientRects().length>0,
   stats:[...document.querySelectorAll('.stats .stat')].map(n=>n.scrollWidth>n.clientWidth+1),
   copySizes:[...document.querySelectorAll('.fig-dek,.stat-note,.mw-summary,.nj-market-row')].map(n=>({class:n.className,size:parseFloat(getComputedStyle(n).fontSize)}))
  }));
  assert.ok(state.overflow<=1,'no horizontal page overflow on a phone');
  const mwRow=await page.evaluate(()=>{
   const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();
    return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width};};
   return {summary:rect('#marketWidthPeriods'),date:rect('.mw-date-nav'),
    full:rect('.mw-period-row'),line:document.querySelector('.mw-trend-line')?.getAttribute('d'),
    day:document.querySelector('.mw-trend-indicator')?.dataset.day,
    redundantLegend:document.querySelectorAll('.region-chart-legend').length,
    folioBorder:getComputedStyle(document.querySelector('.nj-masthead-folio')).borderTopWidth};
  });
  assert.equal(mwRow.redundantLegend,0);
  assert.equal(mwRow.folioBorder,'0px');
  assert.ok(mwRow.line?.includes(' C '),'mobile must show the same smooth line as desktop');
  assert.ok(mwRow.summary.top<mwRow.date.bottom&&mwRow.date.top<mwRow.summary.bottom,
   '390px summary and date controls must share the same row: '+JSON.stringify(mwRow));
  assert.ok(mwRow.date.left>=mwRow.summary.right-1&&mwRow.date.right<=mwRow.full.right+1,
   '390px date must align right without overlapping summary: '+JSON.stringify(mwRow));
  assert.equal(state.top30Open,false,'Top 30 starts folded on phones');
  assert.ok(state.stats.every(c=>!c),'metrics fit their cells on a phone');
  assert.ok(state.copySizes.every(item=>item.size>=11),'body copy on phones stays at least 11px: '+JSON.stringify(state.copySizes.filter(item=>item.size<11)));
  assert.equal(await page.locator('.nj-browse-roles').getAttribute('href'),'#roles');
  assert.equal(await page.locator('#marketWidthPlay').count(),0);
  await page.locator('.ac-col-market').scrollIntoViewIfNeeded();
  assert.equal(await page.locator('#marketWidthMap.is-playing').count(),0);
  const day=await page.evaluate(()=>[...document.querySelectorAll('.mw-strip-day')].findIndex(b=>b.classList.contains('is-selected')));
  assert.equal(day,29,'latest day is selected by default');
  if(engine==='webkit'&&theme==='dark')await page.locator('.ac-col-market').screenshot({path:resolve(out,'market-breadth-static-webkit-390-dark.png'),animations:'disabled'});
  await page.locator('.mw-strip-day').nth(5).tap();
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.mw-strip-day')].findIndex(b=>b.classList.contains('is-selected'))),5);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));

  // Touch: the first tap on a bubble reads it, the second opens its roles.
  await selectMarketScene(page,'top');
  assert.equal(await page.locator('#top50 table').isVisible(),true,'mobile opens the ranked ledger');
  const first=page.locator('.rank-mobile-name').first();await first.tap();
  assert.equal(await first.getAttribute('aria-expanded'),'true');
  assert.ok(await page.locator('.rank-mobile-facts:not([hidden])').first().isVisible());
  await selectRankView(page,'chart');
  // Production bubbles can overlap as the company mix changes. A forced tap
  // on the DOM's FIRST circle can physically land on a later-painted circle,
  // falsely diagnosing a two-tap bug. Pick a genuinely visible circle whose
  // center the browser hit-tests to that exact company; never force the tap.
  await page.evaluate(()=>document.querySelector('#top50').scrollLeft=0);
  await page.locator('#top50 .bubble-svg').scrollIntoViewIfNeeded();
  const hit=await page.evaluate(()=>{
   const host=document.querySelector('#top50'),field=host.getBoundingClientRect();
   const candidates=[...host.querySelectorAll('.bubble-row')].map((row,index)=>{
    const circle=row.querySelector('.bubble-point'),r=circle.getBoundingClientRect();
    const x=r.left+r.width/2,y=r.top+r.height/2;
    const within=x>=field.left+2&&x<=field.right-2&&y>=field.top+2&&y<=field.bottom-2
     &&x>=2&&x<=innerWidth-2&&y>=2&&y<=innerHeight-2;
    return {index,company:row.dataset.company,diameter:r.width,within,
     hit:within?document.elementFromPoint(x,y)?.closest('.bubble-row')?.dataset.company:null};
   });
   return candidates.filter(c=>c.within&&c.hit===c.company).sort((a,b)=>b.diameter-a.diameter)[0]
    ||{error:'no directly tappable bubbles',candidates};
  });
  assert.ok(Number.isInteger(hit.index),'Top 30 must expose a visible real touch target: '+JSON.stringify(hit));
  const bubble=page.locator('#top50 .bubble-row').nth(hit.index);
  const company=hit.company;
  const before=await page.evaluate(()=>document.getElementById('company').value);
  // Capture real mobile pointer/focus/scroll event ordering on failure.
  await page.evaluate(()=>{
   window.__bubbleTapAudit=[];
   const host=document.querySelector('#top50');
   for(const type of ['pointerdown','pointerup','click','focusin','focusout','pointerleave'])
    host.addEventListener(type,e=>window.__bubbleTapAudit.push({type,pointerType:e.pointerType||'',target:e.target.closest?.('.bubble-row')?.dataset.company||null,tooltipHidden:document.querySelector('.viz-tip')?.hidden??null,focus:document.activeElement?.closest?.('.bubble-row')?.dataset.company||null,scrollY}),true);
   document.addEventListener('scroll',()=>window.__bubbleTapAudit.push({type:'scroll',scrollY,tooltipHidden:document.querySelector('.viz-tip')?.hidden??null}),true);
  });
  await bubble.locator('.bubble-point').tap();
  const t=await tip(page);
  if(!t||!t.text.includes(company)){
   const detail=await page.evaluate(()=>({trace:window.__bubbleTapAudit,companyFilter:document.getElementById('company').value,focused:document.activeElement?.closest?.('.bubble-row')?.dataset.company||null,hostClass:document.getElementById('top50').className,tooltip:document.querySelector('.viz-tip')?.outerHTML.slice(0,300),lastHit:document.elementFromPoint(innerWidth/2,innerHeight/2)?.getAttribute('class')}));
   console.error('BUBBLE_FIRST_TAP_TRACE '+JSON.stringify({company,hit,detail}));
  }
  assert.ok(t&&t.text.includes(company),
   'first tap must read the actually targeted institution '+company+': '+JSON.stringify(t));
  assert.ok(t.left>=0&&t.right<=width,'tooltip stays on screen on a phone '+JSON.stringify({engine,width,theme,tooltip:t,viewport:await page.evaluate(()=>({innerWidth,clientWidth:document.documentElement.clientWidth,visualWidth:window.visualViewport?.width,visualLeft:window.visualViewport?.offsetLeft,visualTop:window.visualViewport?.offsetTop,scrollX,scrollY,transform:getComputedStyle(document.querySelector('.viz-tip')).transform}))}));
  assert.equal(await page.evaluate(()=>document.getElementById('company').value),before,'first tap does not navigate');
  await bubble.locator('.bubble-point').tap();
  await page.waitForFunction(name=>document.getElementById('company').value===name,company,{timeout:5000});
  // Daily flow on touch: a tap reads the column and the reading stays after lift.
  await selectMarketScene(page,'overview');
  const dayBar=page.locator('#spark .rhythm-point[data-day="20"] .rhythm-bar-hit');
  await dayBar.scrollIntoViewIfNeeded();await waitScrollRest(page);await dayBar.tap();
  assert.ok((await tip(page))?.text.includes('Total'),'tap on a day shows its breakdown');
  await page.locator('#postingsTitle').tap();
  assert.equal(await tip(page),null,'tapping elsewhere dismisses the reading');
  await page.screenshot({path:resolve(out,`${engine}-${width}-${theme}-touch.png`)});
  assert.equal(errors.length,0,errors.join('\n'));
  evidence.push({engine,width,theme,touch:true,timing});
 }finally{await context.close();}
}

// Reduced motion disables automatic animation at the narrowest viewport.
async function narrowPlayback(browser,engine){
 const {context,page,errors,timing}=await open(browser,{width:320,theme:'dark',touch:true,reducedMotion:'reduce'});
 try{
  await checkPostingsTitle(page);
  assert.equal(await page.locator('#marketWidthPlay').count(),0);
  await page.locator('.ac-col-market').scrollIntoViewIfNeeded();
  const bounds=await page.evaluate(()=>{
   const date=document.getElementById('marketWidthDate').getBoundingClientRect();
   const prev=document.getElementById('marketWidthPrev').getBoundingClientRect();
   const next=document.getElementById('marketWidthNext').getBoundingClientRect();
   return {left:prev.left,right:next.right,dateRight:date.right,
    overflow:document.documentElement.scrollWidth-innerWidth,
    selected:[...document.querySelectorAll('.mw-strip-day')].findIndex(b=>b.classList.contains('is-selected')),
    autoplay:document.getElementById('marketWidthMap').classList.contains('is-playing')};
  });
  assert.ok(bounds.left>=0&&bounds.right<=320,'date controls fit 320px: '+JSON.stringify(bounds));
  const row=await page.evaluate(()=>{
   const s=document.querySelector('#marketWidthPeriods').getBoundingClientRect();
   const d=document.querySelector('.mw-date-nav').getBoundingClientRect();
   const f=document.querySelector('.mw-period-row').getBoundingClientRect();
   return {summary:{right:s.right,top:s.top,bottom:s.bottom},
    date:{left:d.left,right:d.right,top:d.top,bottom:d.bottom},footerRight:f.right};
  });
  assert.ok(row.summary.top<row.date.bottom&&row.date.top<row.summary.bottom,
   '320px summary and date retain one flex row: '+JSON.stringify(row));
  assert.ok(row.summary.right<=row.date.left+1&&row.date.right<=row.footerRight+1,
   '320px mobile date stays right aligned without intersecting copy: '+JSON.stringify(row));
  assert.ok(bounds.overflow<=1,'no horizontal scroll at 320px: '+JSON.stringify(bounds));
  assert.equal(bounds.autoplay,false,'prefers-reduced-motion disables auto playback');
  await page.locator('.mw-strip-day').nth(5).tap();
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.mw-strip-day')].findIndex(b=>b.classList.contains('is-selected'))),5);
  await page.locator('.ac-col-market').screenshot({path:resolve(out,`market-breadth-reduced-motion-${engine}-320-dark.png`),animations:'disabled'});
  assert.deepEqual(errors,[],'320px browser has no app errors');
  evidence.push({engine,width:320,theme:'dark',touch:true,timing,reducedMotionBounds:bounds});
 }finally{await context.close();}
}
async function checkRoleAnalysisGrid(page,brief,engine,width){
 // Check the actual disclosure, not just the panel's outer scroll width.
 // Keep source excerpts and generated text intact across language changes.
 const language=page.locator('#language');
 for(const lang of ['en','zh']){
  if(lang==='zh')await language.evaluate(el=>el.click());
  for(const w of [320,768,1280]){
   await page.setViewportSize({width:w,height:844});
   await settle(page);
   const quote=brief.locator('.ri-value blockquote');
   if(!await quote.isVisible())await brief.locator('.ri-value summary').press('Enter');
   await quote.waitFor();
   assert.equal((await quote.textContent()).trim(),'b2 Coordinate custody settlement for clients.');
   const check=await brief.evaluate(panel=>{
    const rect=el=>el.getBoundingClientRect(),x=el=>rect(el).left;
    const rows=[...panel.querySelectorAll('.ri-row>summary,.ri-empty')];
    const origin=x(panel),valueLeft=x(panel.querySelector('.ri-value-text'));
    const faults=[];
    for(const row of rows){
     const label=row.querySelector('.ri-label'),value=row.querySelector('.ri-value-text'),count=row.querySelector('.ri-evidence-count');
     const a=rect(label),b=rect(value),c=count&&rect(count);
     const narrow=panel.clientWidth<512;
     if(Math.abs(a.left-origin)>1||Math.abs(b.left-valueLeft)>1||a.height>parseFloat(getComputedStyle(label).lineHeight)+1||
        (narrow?b.top<a.bottom||Math.abs(b.left-origin)>1:b.left-a.right<8||Math.abs(a.top-b.top)>3)||
        (c&&(Math.abs(c.right-rect(panel).right)>1||Math.abs(c.top-a.top)>3||c.left-(narrow?a.right:b.right)<7)))
      faults.push(label.textContent);
    }
    const ui=panel.cloneNode(true);
    ui.querySelectorAll('blockquote,[data-source-language]').forEach(el=>el.remove());
    return {faults,overflow:panel.scrollWidth>panel.clientWidth+1,quoteAligned:Math.abs(x(panel.querySelector('.ri-value blockquote'))-valueLeft)<1,
     header:panel.querySelector('header').firstChild.textContent.trim(),ui:ui.innerText||ui.textContent,body:panel.querySelector('.ri-value [data-source-language]').textContent};
   });
   const where=engine+' '+lang+' '+w+' role analysis';
   assert.deepEqual(check.faults,[],where+' labels, values and excerpt counts');
   assert.ok(!check.overflow&&check.quoteAligned,where+' aligned sources');
   assert.equal(check.header,lang==='en'?'Role analysis':'职位解读',where);
   if(lang==='en')assert.doesNotMatch(check.ui,/\p{Script=Han}/u,where+' interface');
   assert.equal(check.body,'可积累托管交收协调经验',where);
  }
 }
 await language.evaluate(el=>el.click());
 await page.setViewportSize({width,height:844});
 await settle(page);
}


// The date shares the time column with the age on a pointer device. Touch
// landscape keeps both the closing date and the capsule visible side by side.
async function checkClosedActions(page,engine,hasHover){
 const row=page.locator('#jobs .job.expired[data-id="ln:4444304388"]');
 // Account initialization may replace this row. Do not hold a stale DOM node
 // while waiting for scrolling; every subsequent read resolves its stable ID.
 await row.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await waitScrollRest(page);
 assert.equal(await page.evaluate(()=>matchMedia('(hover:hover)').matches),hasHover);
 const sample=async state=>{
  await settle(page);
  await row.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
  const s=await row.evaluate(el=>{
   const node=sel=>el.querySelector(sel),box=sel=>node(sel).getBoundingClientRect();
   const holder=node('.job-meta-end .status-expired-company'),stamp=node('.job-meta-end .closed-date');
   const date=stamp.getBoundingClientRect(),actions=box('.job-actions'),age=box('.job-status .age'),rail=box('.job-status');
   const hit=sel=>{const button=node(sel),r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
   return {text:stamp.innerText,dateX:date.x,dateRight:date.right,dateWidth:date.width,dateHeight:date.height,
    dateOpacity:+getComputedStyle(holder).opacity,actionOpacity:+getComputedStyle(node('.job-actions')).opacity,
    actionLeft:actions.left,actionRight:actions.right,railRight:rail.right,ageCenter:(age.left+age.right)/2,
    buttonsReachable:hit('.job-actions .star')&&hit('.job-actions .ban')};
  });
  const label=engine+' '+(hasHover?'mouse':'touch')+' '+state+': '+JSON.stringify(s);
  const showingActions=!hasHover||state==='hover'||state==='keyboard';
  assert.equal(s.text,'12 Dec',label);assert.ok(s.dateWidth>0&&s.dateHeight>0,label);
  assert.equal(s.dateOpacity,hasHover&&showingActions?0:1,label);
  assert.equal(s.actionOpacity,showingActions?1:0,label);
  assert.equal(s.buttonsReachable,showingActions,label);
  assert.ok(Math.abs(s.actionRight-s.railRight)<1,label);
  if(hasHover)assert.ok(Math.abs(s.dateX+s.dateWidth/2-s.ageCenter)<1,label);
  else assert.ok(s.actionLeft-s.dateRight>=0&&s.actionLeft-s.dateRight<=12,label);
  return s.dateX;
 };
 await page.mouse.move(0,0);await page.evaluate(()=>document.activeElement?.blur?.());
 const atRest=await sample('rest');
 await row.hover();assert.ok(Math.abs(await sample('hover')-atRest)<1,'the closing date does not shift');
 await page.mouse.move(0,0);
 const star=row.locator('.job-actions .star'),block=row.locator('.job-actions .ban');
 await star.focus();await page.keyboard.press('Tab');
 // Safari on macOS skips buttons by default. Option+Tab includes them when
 // full keyboard access is off. Require the same destination in either mode.
 if(engine==='webkit'&&process.platform==='darwin'&&!await block.evaluate(el=>el===document.activeElement)){
   await star.focus();await page.keyboard.press('Alt+Tab');
 }
 assert.ok(await block.evaluate(el=>el===document.activeElement),'keyboard reaches the block action');
 assert.ok(Math.abs(await sample('keyboard')-atRest)<1,'keyboard focus does not move the date');
 await row.locator('.job-actions .ban').blur();await sample('restored');
}

async function mobileDisclosure(browser,engine){
 const width=390;
 const jobs=['Shanghai','Hangzhou-Shaoxing Metropolitan Area','Beijing'].map((city,i)=>({
  title:'Institutional client services '+i,company:'BBVA',city,location:'CN',
  link:'https://www.linkedin.com/jobs/view/'+(4444304387+i),
  firstSeen:'2026-07-24',jobStatus:'active',employerType:'direct_employer',hasJd:true,
  ...(i===1?{jobStatus:'expired',expiredAt:'2026-12-11T17:00:00Z'}:{}),
  salary:['30-55k','40-70k·18薪',''][i],salaryHistory:i===1?['18-30k','35-50k']:[]
 }));
 jobs.push({...jobs[1],title:'Senior Relationship Manager, Institutional Sales and Client Service, Greater China',city:'Changzhou-Wuxi-Suzhou Metropolitan Area',link:'https://www.linkedin.com/jobs/view/4444304390',salaryHistory:[]},
  {...jobs[1],city:'',link:'https://www.linkedin.com/jobs/view/4444304391',hasJd:false,salaryHistory:[]});
 const {context,page,errors,timing}=await open(browser,{fragment:'#roles',width,touch:true,reducedMotion:'reduce',jobIndex:{...index,jobs}});
 try{
  await page.route('**/jd-parts/*.json',route=>route.fulfill({json:{details:{
   'ln:4444304387':{descriptionHtml:'<p>Institutional client services. Coordinate custody settlement for clients.</p>'}
  }}}));
  const card=page.locator('.job[data-id="ln:4444304387"]'),toggle=card.locator('.job-jd-toggle');
  await toggle.waitFor();
  const measure=async w=>{
   await page.setViewportSize({width:w,height:900});
   await settle(page);
   const rows=await page.locator('#jobs .job').evaluateAll(items=>items.map(row=>{
    const rect=q=>row.querySelector(q)?.getBoundingClientRect();
    const city=rect('.job-city'),salary=rect('.salary-ref-mobile'),jd=rect('.job-jd-toggle');
    const centers=[city,salary,jd].filter(Boolean).map(b=>b.top+b.height/2);
    const current=row.querySelector('.salary-ref-mobile .salary-current');
    const line=current&&current.getBoundingClientRect();
    const nowrap=!current||getComputedStyle(current).whiteSpace==='nowrap'&&current.scrollWidth<=current.clientWidth+1&&line.height<=17;

    const stamp=row.querySelector('.job-jd-row>.closed-date');
    const date=stamp?.getBoundingClientRect();
    const aligned=!stamp||(!date.width&&!date.height);
    if(!jd)return {noJD:true,aligned:aligned&&nowrap,closed:stamp.textContent};
    return {delta:Math.max(...centers)-Math.min(...centers),gap:jd.left-(salary||city).right,width:jd.width,
     room:(!salary||!city||city.right<=salary.left+.5)&&(!salary||salary.width>24)&&nowrap,
     closed:stamp?.textContent,aligned,
     overflow:document.documentElement.scrollWidth-innerWidth};
   }));
   assert.equal(rows.length,5);
   const closedLabel=(await page.locator('html').getAttribute('lang')).startsWith('zh')?'12月12日':'12 Dec';
   assert.deepEqual(rows.map(r=>r.closed).filter(Boolean),Array(3).fill(closedLabel));
   assert.ok(rows.find(r=>r.noJD)?.aligned,'unsaved role without JD hides closure date and keeps salary inline at '+w+': '+JSON.stringify(rows));
   for(const row of rows){
    if(row.noJD)continue;
    assert.ok(row.delta<.75&&row.width>=44&&row.room&&row.overflow<=1,engine+' '+w+' city, salary and JD: '+JSON.stringify(row));
    assert.ok(row.gap>=-.5&&row.gap<=8&&row.aligned,'inline disclosure follows metadata, unsaved date hidden: '+JSON.stringify(row));
   }
   return Math.max(...rows.map(r=>r.delta??0));
  };
  const offsets=[];
  for(const w of [320,360,390,430,480,481,720,740,760])offsets.push(await measure(w));
  await measure(width);
  const reader=page.locator('.njw-reader[open]');
  const body=reader.locator('.job-jd-text[data-loaded="true"]');
  const action=reader.locator('.njw-analyze');
  assert.equal(await reader.count(),0);
  async function assertReaderLabel(where){
   const control=card.locator('.job-jd-toggle, .job-jd summary');
   const label=control.locator('.jd-label');
   assert.equal(await label.isVisible(),true,where+' JD label');
   assert.equal(await label.textContent(),'JD');
   const glyph=await control.evaluate(el=>{
     const arrow=getComputedStyle(el,'::before');
     return [parseFloat(arrow.borderRightWidth),parseFloat(arrow.borderTopWidth),arrow.transform];
   });
   assert.ok(glyph[0]>0&&glyph[1]>0&&glyph[2]!=='none',where+' directional stroke');
  }
  await assertReaderLabel('mobile');
  for(const lang of ['en','zh','en']){
   if((await page.locator('html').getAttribute('lang')).split('-')[0]!==lang)await switchLanguage(page);
   await toggle.tap();await body.waitFor();
   assert.match(new URL(page.url()).hash,/^#roles\/read\/ln%3A4444304387$/);
   assert.equal(await action.count(),1);
   assert.equal(await card.locator('.job-jd-text').isVisible(),false);
   assert.match(await action.textContent(),lang==='en'?/^Analyze$/:/[\p{Script=Han}]/u);
   for(const w of [320,390,430,740]){
    await measure(w);
    const frame=await reader.boundingBox();
    assert.ok(frame.x===0&&frame.y===0&&frame.width===w&&frame.height===900);
    const boxes=await reader.locator('footer > *').evaluateAll(items=>items.map(el=>{
      const r=el.getBoundingClientRect();return [r.x,r.right,r.y,r.height,el.scrollWidth-el.clientWidth];
    }));
    assert.equal(boxes.length,3);
    boxes.forEach(([x,right,y,h,overflow],i)=>assert.ok(x>=0&&right<=w&&h>=44&&overflow<=1&&y===boxes[0][2]&&(!i||x>=boxes[i-1][1]),JSON.stringify(boxes)));
    assert.ok(await body.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=15&&el.scrollWidth<=el.clientWidth+1));
   }
   await measure(width);
   await reader.screenshot({path:resolve(out,'jd-open-'+engine+'-'+lang+'.png'),animations:'disabled'});
   await reader.locator('.njw-close').tap();await reader.waitFor({state:'hidden'});
   await page.waitForFunction(()=>!history.state?.njwReader);
  }
  assert.equal(await card.locator('.salary-ref-mobile').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  const historyCard=page.locator('.job[data-id="ln:4444304388"]');
  const pay=historyCard.locator('button.salary-ref-mobile');
  const payPanel=historyCard.locator('.salary-history-panel');
  assert.equal(await pay.locator('.salary-current').textContent(),'40-70k·18薪');
  await payPanel.waitFor({state:'hidden'});
  assert.equal(await pay.getAttribute('aria-expanded'),'false');
  await measure(320);
  await pay.tap();
  await payPanel.waitFor();
  assert.equal(await pay.getAttribute('aria-expanded'),'true');
  assert.deepEqual(await payPanel.locator('del').allTextContents(),['18-30k','35-50k']);
  await pay.tap();
  await payPanel.waitFor({state:'hidden'});
  await historyCard.screenshot({path:resolve(out,'salary-one-line-'+engine+'-320.png'),animations:'disabled'});
  await measure(width);
  assert.equal(await card.locator('.salary-ref-mobile').evaluate(el=>el.nextElementSibling.className),'job-jd-toggle');
  await page.evaluate(()=>document.body.classList.add('compact'));
  await measure(320);
  await page.evaluate(()=>document.body.classList.remove('compact'));
  await measure(width);
  await toggle.tap();await body.waitFor();
  await page.setViewportSize({width:768,height:600});
  await settle(page);
  await card.locator('details summary').waitFor();
  assert.ok((await reader.boundingBox()).width<768);
  await assertReaderLabel('desktop');
  await reader.locator('.njw-close').click();await reader.waitFor({state:'hidden'});
  const wrapped=await page.locator('.job[data-id="ln:4444304390"]').evaluate(row=>{
   const title=row.querySelector('.job-title').getBoundingClientRect();
   return {height:title.height,gap:row.querySelector('.job-sub').getBoundingClientRect().top-title.bottom};
  });
  assert.ok(wrapped.height>32&&wrapped.gap>=5,'company follows both lines of the tablet title: '+JSON.stringify(wrapped));
  await page.setViewportSize({width:844,height:390});
  await settle(page);
  await card.locator('details summary').waitFor();
  await checkClosedActions(page,engine,false);
  const mouse=await open(browser,{fragment:'#roles',width:844,height:390,reducedMotion:'reduce',jobIndex:{...index,jobs}});
  try{
   await checkClosedActions(mouse.page,engine,true);assert.deepEqual(mouse.errors,[]);
  }finally{await mouse.context.close()}
  await page.setViewportSize({width,height:844});
  await toggle.waitFor();
  await toggle.tap();await body.waitFor();
  assert.match(await body.innerText(),/Institutional client services/);
  await page.route('**/api/role-intelligence/analyze',route=>route.fulfill({json:{analysis:{
   taxonomyVersion:'ri-8.2.0',model:'gemini-3.5-flash-lite',claims:[
    {axis:'insight',code:'essence',label:'岗位本质',text:'服务机构客户',evidence:[{id:'b1',quote:'Institutional client services'}]},
    {axis:'business',code:'securities_services',label:'Securities Services',evidence:[{id:'b1',quote:'Institutional client services'}]},
    {axis:'role',code:'OP2_securities_fund_services',label:'Securities & Fund Operations',evidence:[{id:'b2',quote:'Coordinate custody settlement for clients.'}]},
    {axis:'duty',code:'coordinate',label:'协调',text:'协调托管客户的交收流程',evidence:[{id:'b2',quote:'Coordinate custody settlement for clients.'}]},
    {axis:'requirement',code:'mandatory',label:'硬性门槛',text:'要求托管交收经验',evidence:[{id:'b1',quote:'Institutional client services'},{id:'b2',quote:'Coordinate custody settlement for clients.'}]},
    {axis:'insight',code:'career_capital',text:'可积累托管交收协调经验',evidence:[{id:'b2',quote:'Coordinate custody settlement for clients.'}]}
   ]}}}));
  const request=page.waitForRequest(r=>r.url().endsWith('/api/role-intelligence/analyze'));
  await action.tap();
  assert.deepEqual((await request).postDataJSON(),{jobId:await card.getAttribute('data-id')});
  const brief=reader.locator('.ri');
  await brief.waitFor();
  for(const label of ['Role overview','Business line','Core function','Key responsibilities','Team management','Career value','Role risks'])assert.ok((await brief.innerText()).includes(label),label);
  assert.ok(await brief.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await reader.locator('.ri-value summary').tap();
  await reader.locator('.ri-value blockquote').waitFor();
  assert.match(await reader.locator('.ri-value blockquote').innerText(),/custody settlement/);
  await checkRoleAnalysisGrid(page,brief,engine,width);
  const views=reader.locator('.njw-reading-views button');
  assert.equal(await views.count(),2);assert.equal(await body.isVisible(),false);
  const viewport=reader.locator('.njw-body');
  const top=await viewport.evaluate(el=>{el.scrollTop=120;return el.scrollTop});
  assert.ok(top>0,'the expanded evidence is scrollable');
  await views.first().focus();await page.keyboard.press('Enter');await body.waitFor();
  assert.equal(await brief.isVisible(),false);
  await views.last().tap();await brief.waitFor();
  assert.ok(Math.abs(await viewport.evaluate(el=>el.scrollTop)-top)<=1,'focusing a sticky view keeps the reading position');
  assert.equal(await reader.locator('.ri-value blockquote').isVisible(),true,'switching preserves evidence');
  assert.equal(await action.isVisible(),false);
  await reader.locator('.njw-close').tap();
  await action.waitFor({state:'hidden'});
  await body.waitFor({state:'hidden'});
  // Exercise the restored mobile sheet without the provider. Keyboard opening
  // and touch activation share exactly the same dialog as the swipe gesture.
  await card.locator('.job-title').press('Shift+F10');
  const sheet=page.locator('.job-action-sheet[open]');
  const save=sheet.locator('[data-action=favorite]');
  await save.waitFor();
  assert.equal(await sheet.evaluate(e=>getComputedStyle(e).borderRadius),'20px 20px 0px 0px');
  const bounds=await sheet.boundingBox();assert.equal(bounds.x,0);assert.equal(bounds.width,width);
  assert.equal(await save.evaluate(e=>getComputedStyle(e).borderRadius),'0px');
  assert.equal(await save.locator('.job-sheet-label').innerText(),'Save role');
  await save.tap();
  await page.waitForFunction(()=>document.querySelector('.job-action-sheet [data-action=favorite] .job-sheet-label')?.textContent==='Remove saved role');
  await save.tap();
  const confirmation=page.locator('.njw-role-unsave[open]');
  await confirmation.waitFor();assert.equal(await save.getAttribute('aria-pressed'),'true');
  await dismissNative(page,confirmation,()=>confirmation.locator('footer .njw-primary').tap());
  await page.waitForFunction(()=>document.querySelector('.job-action-sheet [data-action=favorite] .job-sheet-label')?.textContent==='Save role');
  await dismissNative(page,sheet,()=>sheet.locator('.job-sheet-close').tap());
  await sheet.waitFor({state:'hidden'});
  // Cross the mobile breakpoint repeatedly. Check for async page errors
  // after resize callbacks and their scheduled chart work have settled.
  for(const w of [721,720,844,320,width]){
   await page.setViewportSize({width:w,height:844});
   await settle(page);
  }
  await toggle.waitFor();
  await settle(page);
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.deepEqual(errors,[],engine+' mobile JD rotation');
  evidence.push({engine,width,case:'mobile-jd',offsets,timing});
 }finally{await context.close();}
}

async function jdDisclosure(browser,engine){
 const width=800,id='ln:4444304387';
 const job={title:'Global Transaction Banking, Business Execution Manager',company:'BBVA',
  link:'https://www.linkedin.com/jobs/view/4444304387',location:'CN',city:'Shanghai',
  firstSeen:'2026-07-24',pushTime:'2026-10-21',jobStatus:'active',employerType:'direct_employer',hasJd:true};
 const jobIndex={...index,jobs:[job]};
 const {context,page,errors,timing}=await open(browser,{fragment:'#roles',width,reducedMotion:'reduce',jobIndex});
 try{
  await page.route('**/jd-parts/*.json',route=>route.fulfill({json:{details:{[id]:{
   descriptionHtml:'<p>'+('Review transaction banking activity and coordinate business execution across regional teams. ').repeat(35)+'</p>'
  }}}}));
  const card=page.locator('.job[data-id="'+id+'"]');
  const toggle=card.locator('summary');
  const dialog=page.locator('dialog.njw-reader[open]');
  const body=dialog.locator('.job-jd-text[data-loaded="true"]');
  const analytics=dialog.locator('.njw-analyze');
  const positions=()=>card.evaluate(el=>{
   const row=el.getBoundingClientRect();
   return ['.job-sub','.job-city','summary','.job-meta-end'].map(selector=>{
    const box=el.querySelector(selector).getBoundingClientRect();
    return {left:box.left-row.left,top:box.top-row.top,bottom:box.bottom-row.top};
   });
  });
  await toggle.scrollIntoViewIfNeeded();
  await settle(page);
  const collapsed=await positions();
  assert.equal(await toggle.getAttribute('aria-controls'),await card.locator('.job-jd-text').getAttribute('id'));
  await toggle.press('Enter');
  await body.waitFor();
  assert.deepEqual(await positions(),collapsed,'reading JD keeps company, city, toggle and actions in place');
  assert.equal(await card.locator('details').evaluate(el=>el.open),false);
  assert.ok(await dialog.evaluate(el=>el.matches(':modal')&&Math.abs(innerWidth-el.getBoundingClientRect().right)<20));
  assert.match(await body.innerText(),/Review transaction banking/);
  assert.equal(await dialog.locator('footer a').getAttribute('href'),job.link);
  assert.ok(await analytics.isVisible());
  await page.route('**/api/role-intelligence/analyze',route=>route.fulfill({status:503,json:{error:'service_unavailable'}}));
  const analysis=page.waitForResponse(response=>response.url().endsWith('/api/role-intelligence/analyze'));
  await analytics.click();
  await analysis;
  await dialog.locator('.jev-error').waitFor();
  assert.deepEqual(await positions(),collapsed,'analysis errors leave the underlying list stable');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!history.state?.njwReader && document.activeElement.matches('.job summary'));
  await toggle.press('Enter');
  await body.waitFor();
  assert.deepEqual(await positions(),collapsed,'reopening cached JD keeps the same layout');
  await page.goBack();
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement.matches('.job summary'));
  assert.deepEqual(errors,[]);
  evidence.push({engine,width,case:'jd-disclosure',timing});
 }finally{await context.close();}
}

// A contrasting strip behind the sticky rail exposes even one uncovered pixel.
async function checkStickyEdges(page,engine,width){
 const box=await page.locator('#roles').evaluate(el=>{
  const {left,right,top,height}=el.getBoundingClientRect();
  return {left,right,y:top,height,vw:innerWidth,vh:innerHeight};
 });
 const header=await page.locator('.nj-global').boundingBox();assert.ok(Math.abs(box.y-header.height)<1);
 const y=Math.round(box.y+box.height/2);
 const probe=await page.evaluateHandle(y=>{
  const band=document.createElement('div');
  band.style.cssText='position:fixed;left:0;right:0;height:5px;background:magenta;z-index:1;pointer-events:none;top:'+y+'px';
  // Mark two independently measured DOM points, away from the tested row.
  // This proves the CSS-pixel → screenshot-pixel transform in browsers with
  // a native leading scrollbar gutter instead of assuming an x=0 origin.
  const group=document.createElement('div');
  group.append(band);document.body.append(group);
  for(const [i,color] of ['rgb(31,241,227)','rgb(229,53,243)'].entries()){
   const marker=document.createElement('div');marker.dataset.stickyCalibration=String(i);
   marker.style.cssText='position:fixed;width:9px;height:9px;z-index:2147483647;pointer-events:none;background:'+color+';'+(i?'right:64px;bottom:12px':'left:64px;top:12px');
   group.append(marker);
  }
  return group;
 },y);
 try{
  // Sample an uncut viewport in image coordinates. A cropped WebKit
  // capture can exclude the scrollbar and leave a transparent canvas tail.
  const markers=await probe.evaluate(el=>[...el.querySelectorAll('[data-sticky-calibration]')].map(m=>{
   const r=m.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};
  }));
  const shot=await page.screenshot({path:resolve(out,engine+'-edge-probe-'+width+'.png')});
  const reading=await page.evaluate(async({data,box,y,markers})=>{
   const image=new Image();
   image.src='data:image/png;base64,'+data;
   await image.decode();
   const canvas=document.createElement('canvas');
   canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
   const ctx=canvas.getContext('2d');
   ctx.drawImage(image,0,0);
   const imagePixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
   const centers=[[31,241,227],[229,53,243]].map(([r,g,b])=>{
    let n=0,totalX=0,totalY=0;
    for(let j=0;j<imagePixels.length;j+=4){
     if(imagePixels[j]===r&&imagePixels[j+1]===g&&imagePixels[j+2]===b&&imagePixels[j+3]===255){
      const pixel=j/4;n++;totalX+=pixel%canvas.width+.5;totalY+=Math.floor(pixel/canvas.width)+.5;
     }
    }
    if(n<16)throw Error('Calibration marker not painted: '+JSON.stringify({r,g,b,n}));
    return {x:totalX/n,y:totalY/n,n};
   });
   const sx=(centers[1].x-centers[0].x)/(markers[1].x-markers[0].x);
   const sy=(centers[1].y-centers[0].y)/(markers[1].y-markers[0].y);
   const ox=centers[0].x-sx*markers[0].x,oy=centers[0].y-sy*markers[0].y;
   if(Math.abs(sx-canvas.width/box.vw)>.04||Math.abs(sy-canvas.height/box.vh)>.04||Math.abs(ox)>32||Math.abs(oy)>32)
    throw Error('Unexpected screenshot transform '+JSON.stringify({sx,sy,ox,oy,markers,centers}));
   const colors=[];
   const row=Math.floor((y+2)*sy+oy);
   for(let i=.5;i<12;i++)for(const pos of [box.left-i,box.right+i]){
    const col=Math.floor(pos*sx+ox);
    if(col<0||col>=canvas.width)throw Error('Gutter outside viewport '+JSON.stringify(box));
    colors.push([...ctx.getImageData(col,row,1,1).data].join(','));
   }
   return {colors:[...new Set(colors)],sx,sy,ox,oy,markers,centers,box,row};
  },{data:shot.toString('base64'),box,y,markers});
  const paper=await page.locator('#roles').evaluate(e=>getComputedStyle(e).backgroundColor.match(/\d+/g).slice(0,3).join(',')+',255');console.log('STICKY_CALIBRATION',engine,width,JSON.stringify(reading));assert.deepEqual(reading.colors,[paper],engine+' '+width+' sticky edges cover protruding rows');
 }finally{await probe.evaluate(el=>el.remove());await probe.dispose()}
}

// Check real hit areas, the link between headline definitions and the rows,
// and the folded layout on both sides of the toolbar breakpoint.
async function boardShortcuts(browser,engine,width){
 const {context,page,errors,timing}=await open(browser,{width,touch:width<=720,fragment:'#roles'});
 try{
  await waitScrollRest(page);
  const toolbarTop=await page.locator('#roles').evaluate(el=>el.getBoundingClientRect().top);
  const headHeight=await page.locator('.nj-global').evaluate(n=>n.offsetHeight);assert.ok(toolbarTop>=headHeight-1&&toolbarTop<=headHeight+12,'direct #roles lands immediately below the global header, got '+toolbarTop);
  await page.evaluate(()=>scrollBy({top:700,behavior:'instant'}));
  await settle(page);
  await checkStickyEdges(page,engine,width);
  if(width>720){
   await page.screenshot({path:resolve(out,engine+'-desktop-listing.png'),animations:'disabled'});
   await page.evaluate(()=>scrollBy({top:-700,behavior:'instant'}));await settle(page);
  }
  if(width<=720){
   assert.equal(await page.locator('#roles :is(.gb-fab,#totop)').count(),0);
   await page.screenshot({path:resolve(out,engine+'-listing-page.png'),animations:'disabled'});
   await settle(page);
   assert.ok(Math.abs(await page.locator('#roles').evaluate(n=>n.getBoundingClientRect().top)-headHeight)<1);
   await page.locator('.njw-site-menu summary').tap();
   await page.locator('[data-open-guestbook]').tap();
   await page.locator('.gb-overlay.open').waitFor();
   await page.locator('.gb-close').tap();
   await page.locator('.gb-overlay.open').waitFor({state:'hidden'});
   await page.locator('.njw-destinations a[href="#market"]').tap();
   await page.waitForFunction(()=>scrollY<2);
  }
  await page.locator('.njw-destinations a[href="#market"]').click();
  const overview=page.locator('#marketViews button[data-market-view=overview]'),topTab=page.locator('#marketViews button[data-market-view=top]');
  await topTab.click();
  assert.equal(await topTab.getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#marketWidthMap').isVisible(),false);
  await overview.click();assert.equal(await page.locator('#marketWidthMap').isVisible(),true);
  if(width<=720)await page.locator('[data-preset="week"]').click();
  else{
   await page.locator('.njw-find button:last-child').click();
   await waitScrollRest(page);
   await page.selectOption('#age','0-6');
  }
  await waitScrollRest(page);
  assert.equal(await page.locator('#age').inputValue(),'0-6');
  const week=await page.evaluate(()=>({
   headline:Number(document.getElementById('stat-week').textContent.replace(/\D/g,'')),
   total:listRuntime.view.rows.length,
   firstSeen:listRuntime.view.rows.every(i=>listRuntime.meta[i].age<=6),
   label:document.getElementById('deskContext').textContent
  }));
  assert.equal(week.total,week.headline);
  assert.ok(week.firstSeen&&week.label.includes(week.total.toLocaleString('zh-CN')));
  await page.locator('.njw-actions .njw-query-reset').click();
  await waitScrollRest(page);
  assert.equal(await page.locator('#age').inputValue(),'all');
  await page.locator('.njw-destinations a[href="#market"]').click();
  await page.locator('.nj-market-row[data-region="CN"]').click();
  await waitScrollRest(page);
  assert.equal(await page.locator('#activeOnlyToggle').getAttribute('aria-pressed'),'true');
  assert.ok(await page.evaluate(()=>activeRegion==='CN'&&listRuntime.view.rows.every(i=>listRuntime.meta[i].region==='CN'&&listRuntime.meta[i].status!=='expired')));
  if(width<=720){
   await page.locator('.njw-filter-entry').click();const sheet=page.locator('.njw-modal[data-scene=filters]');assert.equal(await sheet.locator('select').count(),3);assert.equal(await sheet.locator('.njw-switch-label input').count(),0,'Active only lives in the page header only');assert.equal(await page.locator('#activeOnlyToggle').getAttribute('aria-pressed'),'true');await sheet.locator('.njw-exclusion').first().click();await dismissNative(page,page.locator('.njw-modal[open]'),()=>page.keyboard.press('Escape'));await page.locator('.njw-modal[open]').waitFor({state:'hidden'});
  }
  await page.locator('#search').fill('unmatched-zzzz-156094');
  await page.waitForFunction(()=>listRuntime.view.rows.length===0&&!document.getElementById('emptyReset').hidden);
  await page.locator('.njw-query-reset').click();
  await page.waitForFunction(()=>!activeOnly&&activeRegion==='all'&&listRuntime.view.rows.length===listRuntime.meta.length);
  await waitScrollRest(page);
  await page.reload();
  await page.waitForSelector('#jobs .job');
  await page.evaluate(()=>document.fonts.ready);
  await waitScrollRest(page);
  await page.locator('.njw-destinations a[href="#market"]').click();
  await overview.click();assert.equal(await overview.getAttribute('aria-selected'),'true');
  assert.equal(await topTab.getAttribute('aria-selected'),'false');
  await page.waitForSelector('#marketWidthMap[data-empty]');
  // The fragment and fold/expand sequences above exercise real scrolling.
  // Reopening shifts #roles again; end any residual Safari scroll animation
  // before testing the independent date controls with real pointer input.
  await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';});
  const activate=control=>width<=720?control.tap():control.click();
  const date=page.locator('#marketWidthDate');
  const moveDate=async(id,offset)=>{
   const button=page.locator('#'+id);
   await button.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   await waitScrollRest(page);
   await page.waitForFunction(id=>{
    const button=document.getElementById(id),r=button.getBoundingClientRect();
    return !button.disabled&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   },id);
   const before=await date.getAttribute('aria-label');
   const expected=await page.evaluate(([before,offset])=>window.JobDates.addDays(before,offset),[before,offset]);
   assert.notEqual(expected,before);
   await activate(button);
   await page.waitForFunction(expected=>document.getElementById('marketWidthDate').getAttribute('aria-label')===expected,expected,{timeout:5000});
   assert.equal(await date.getAttribute('aria-label'),expected,engine+' '+width+' '+id);
  };
  assert.equal(await page.locator('#trendMotion').count(),0);
  const before=await date.getAttribute('aria-label');
  await moveDate('marketWidthPrev',-1);
  await moveDate('marketWidthNext',1);
  assert.equal(await date.getAttribute('aria-label'),before);
  assert.ok(await page.evaluate(()=>!document.getElementById('marketWidthMap').classList.contains('is-playing')));
  if(width===390){
   const languageControl=page.locator('#language');
   assert.equal(await languageControl.textContent(),'EN');
   await switchLanguage(page);
   assert.equal(await languageControl.textContent(),'简中');
   assert.match(await page.locator('#postingsTitle').textContent(),/新增发布/);
   assert.match(await page.locator('#kwToggle').textContent(),/屏蔽词/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await switchLanguage(page);
   assert.equal(await languageControl.textContent(),'EN');
   assert.equal((await page.locator('#kwToggle').textContent()).trim(),'Keywords');
  }
  assert.deepEqual(errors,[]);
  evidence.push({engine,width,case:'board-shortcuts',timing});
 }finally{await context.close();}
}

async function rolesPalette(browser,engine,theme){
 const {context,page,errors,timing}=await open(browser,{fragment:'#roles',width:1280,theme,reducedMotion:'reduce'});
 try{
  const appearance=async css=>page.locator(css).evaluate(el=>{
   const c=getComputedStyle(el);return [c.color,c.backgroundColor];
  });
  const borderless=async css=>{
   const edges=await page.locator(css).evaluateAll(items=>items.map(el=>{
    const c=getComputedStyle(el);return [c.borderTopWidth,c.borderRightWidth,c.borderBottomWidth,c.borderLeftWidth,c.boxShadow];
   }));
   assert.ok(edges.length>0);
   for(const edge of edges)assert.deepEqual(edge,['0px','0px','0px','0px','none'],css+' has no resting border or inset ring');
  };
  const luminance=rgb=>{
   const values=rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number).map(n=>n/255);
   return values.map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
    .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
  };
  const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const [rail,knob,surface]=await page.locator('#activeOnlyToggle .active-track').evaluate(track=>[
   getComputedStyle(track).backgroundColor,getComputedStyle(track,'::before').backgroundColor,
   getComputedStyle(track.closest('#roles')).backgroundColor
  ]);
  assert.equal(await page.locator('#activeOnlyToggle').getAttribute('aria-pressed'),'false');
  assert.ok(ratio(rail,surface)>=3&&ratio(knob,rail)>=3,'off state rail and thumb each retain visible contrast');
  const scope=page.locator('#activeOnlyToggle');
  await scope.hover();
  await scope.click();
  assert.equal(await scope.getAttribute('aria-pressed'),'true');
  const [onInk,onRail,onThumb]=await scope.evaluate(el=>{
   const track=el.querySelector('.active-track');
   return [getComputedStyle(el).color,getComputedStyle(track).backgroundColor,
    getComputedStyle(track,'::before').backgroundColor];
  });
  assert.equal(onInk,onRail,'hover does not erase selected switch ink');
  assert.ok(ratio(onInk,surface)>=4.5&&ratio(onThumb,onRail)>=3,'on switch label and thumb remain legible');
  await scope.click();
  assert.equal(await scope.getAttribute('aria-pressed'),'false');
  const all=await appearance('#regions [data-region="all"]');
  assert.ok(ratio(...all)>=4.5,'All label retains text contrast');
  const idle=await appearance('#age');
  if(theme==='dark'){
   assert.deepEqual(all,['rgb(18, 40, 61)','rgb(192, 215, 229)'],'dark All uses the shared Jobs and Saved selection');
   assert.equal(await page.locator('#totop').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(34, 54, 74)','corner actions share the original raised dark surface');
  }
  assert.notDeepEqual(all,idle,'market selection is visible beyond text weight');
  await borderless('#roles :is(.search input,.segmented,select,.pill,.seg)');
  const marketFills=new Set([all[1]]);
  for(const r of ['CN','HK','SG']){
   const selector='#regions [data-region="'+r+'"]',option=page.locator(selector);
   await option.click();
   assert.equal(await option.getAttribute('aria-selected'),'true');
   const [ink,fill]=await appearance(selector);
   const reference=await page.locator(selector).evaluate((el,region)=>{
    const swatch=document.createElement('span');swatch.style.backgroundColor='var(--'+region.toLowerCase()+')';
    el.append(swatch);const color=getComputedStyle(swatch).backgroundColor;swatch.remove();return color;
   },r);
   assert.equal(fill,reference,'selected market retains its original market color');
   assert.ok(ratio(ink,fill)>=4.5,r+' market label retains text contrast');
   marketFills.add(fill);
   await borderless(selector);
  }
  assert.equal(marketFills.size,4);
  await page.locator('#regions [data-region="all"]').click();
  await page.locator('#age').selectOption('0-6');
  const selection=await appearance('#age');
  assert.deepEqual(selection,theme==='light'
    ?['rgb(128, 91, 25)','rgba(185, 138, 47, 0.1)']
    :['rgb(234, 208, 158)','rgba(225, 185, 113, 0.16)'],'ordinary filter selection uses the same warm accent family');
  assert.notDeepEqual(selection,idle);
  assert.notDeepEqual(selection,all,'ordinary filters do not borrow market colors');
  // Composite the translucent selection against the toolbar before checking its label.
  const channels=color=>color.match(/[\d.]+/g).map(Number);
  const [r,g,b,alpha]=channels(selection[1]);
  const background=channels(surface);
  const painted=[r,g,b].map((v,i)=>Math.round(v*alpha+background[i]*(1-alpha)));
  assert.ok(ratio(selection[0],painted.join(','))>=4.5,'selected label on the warm wash');
  const density=page.locator('#densityToggle');
  const weight=()=>density.evaluate(el=>Number(getComputedStyle(el).fontWeight));
  const restingWeight=await weight();
  await density.click();
  assert.equal(await density.getAttribute('aria-pressed'),'true');
  assert.ok(await weight()>restingWeight,'pressed state also changes weight');
  assert.deepEqual(await appearance('#densityToggle'),selection);
  await page.locator('#kwToggle').press('Enter');
  assert.equal(await page.locator('#kwToggle').getAttribute('aria-expanded'),'true');
  const entry=page.locator('.njw-rule-form input');
  await entry.waitFor();await page.waitForFunction(()=>document.activeElement?.matches('.njw-rule-form input'));
  const focus=await entry.evaluate(el=>{const c=getComputedStyle(el);return {visible:el.matches(':focus-visible'),style:c.outlineStyle,width:parseFloat(c.outlineWidth),ink:c.outlineColor,face:c.backgroundColor};});
  assert.ok(focus.visible&&focus.style!=='none'&&focus.width>=2&&ratio(focus.ink,focus.face)>=3,'real exclusion field has a contrasting keyboard focus indicator');
  await entry.fill('example filter');await entry.press('Enter');await dismissNative(page,page.locator('.njw-modal[open]'),()=>page.locator('.njw-close').click());
  await page.waitForFunction(()=>document.getElementById('kwToggle').getAttribute('aria-expanded')==='false');assert.equal(await page.locator('#kwToggle').getAttribute('aria-expanded'),'false');
  assert.deepEqual(await appearance('#kwToggle'),selection,'applied keywords show as active even after collapse');
  await borderless('#roles :is(.search input,.segmented,select,.pill,.seg)');
  await page.locator('#roles').screenshot({path:resolve(out,'roles-palette-'+engine+'-'+theme+'.png'),animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  for(const selector of ['#age','#company','#densityToggle','#kwToggle'])assert.equal(await page.locator(selector).isVisible(),false,selector+' has moved into the explicit filter sheet');
  await page.locator('.njw-filter-entry').click();const filter=page.locator('.njw-modal[data-scene=filters]');
  assert.equal(await filter.locator('select').count(),3);assert.equal(await filter.locator('select').nth(2).inputValue(),'0-6');
  assert.equal(await filter.locator('.njw-density [aria-pressed=true]').innerText(),'Compact');assert.match(await filter.locator('.njw-exclusion').first().innerText(),/1/);
  for(const control of await filter.locator('select,.njw-exclusion').all()){const box=await control.boundingBox();assert.ok(box.width>70&&box.height>=42&&box.x>=0&&box.x+box.width<=390,'sheet controls retain full labels and hit targets');}
  await dismissNative(page,filter,()=>filter.locator('footer .njw-primary').click());assert.equal(await page.locator('#densityToggle').getAttribute('aria-pressed'),'true');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),'phone has no page overflow');
  await page.locator('#roles').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));
  await settle(page);
  await page.locator('#roles').screenshot({path:resolve(out,'roles-palette-'+engine+'-390-'+theme+'.png'),animations:'disabled'});
  assert.deepEqual(errors,[]);
  evidence.push({engine,width:1280,theme,case:'roles-palette',timing});
 }finally{await context.close();}
}

async function continuationDividers(browser,engine,theme){
 // Use the same UTC+8 recording or repost day as list headings.
 const key=j=>new Date(Date.parse(j.pushTime||j.firstSeen)+28800000).toISOString().slice(0,10);
 const groups=Map.groupBy(index.jobs.filter(j=>Number.isFinite(Date.parse(j.pushTime||j.firstSeen))),key);
 const day=groups.get('2026-09-24')?.length>=66?'2026-09-24':[...groups].find(([,jobs])=>jobs.length>=66)[0];
 const prior=[...groups.keys()].filter(k=>k<day).sort().at(-1);
 const jobs=[...groups.get(day).slice(0,66),...groups.get(prior).slice(0,2)];
 const {context,page,errors,timing}=await open(browser,{fragment:'#roles',width:theme==='dark'?320:1280,theme,touch:theme==='dark',reducedMotion:'reduce',jobIndex:{...index,jobs}});
 try{
  await page.evaluate(()=>document.getElementById('jobs')._jobView.expandAll());
  const details=await page.locator('#jobs > .day').evaluateAll(sections=>sections.map(section=>{
   const cards=[...section.querySelectorAll(':scope > .job')];
   const border=el=>[getComputedStyle(el).borderBottomWidth,getComputedStyle(el).borderBottomColor];
   return {day:section.dataset.dayKey,continued:section.dataset.dayContinuation,count:cards.length,
    head:!!section.querySelector('.day-head'),first:border(cards[0]),last:border(cards.at(-1))};
  }));
  assert.deepEqual(details.map(x=>x.count),[64,2,2]);
  assert.deepEqual(details.map(x=>x.continued),['0','1','0']);
  assert.equal(details[0].day,details[1].day);
  assert.notEqual(details[1].day,details[2].day);
  assert.deepEqual(details[0].last,details[0].first,'same-day virtual boundary keeps the original divider');
  assert.deepEqual(details[1].first,details[0].first,'normal interior line keeps its existing color');
  assert.equal(details[1].last[0],'0px','actual date end still uses the date break');
  assert.equal(details[2].head,true,'the next date has its own header');
  assert.deepEqual(errors,[]);
  evidence.push({engine,width:theme==='dark'?320:1280,theme,case:'continuation-dividers',timing});
 }finally{await context.close();}
}

async function bilingualMasthead(browser,engine){
 const {context,page,errors,timing}=await open(browser,{width:1280});
 try{
  const read=()=>page.evaluate(()=>{
   const h=document.querySelector('.nj-title'),panel=document.querySelector('.nj-market-panel'),ink=document.createRange();
   ink.selectNodeContents(h);
   return {title:h.textContent,gap:panel.getBoundingClientRect().left-Math.max(...Array.from(ink.getClientRects(),r=>r.right)),
    chart:document.querySelector('.region-spark-hit').getAttribute('aria-label'),
    visits:document.querySelector('#busuanzi_value_site_pv').getAttribute('aria-label')};
  });
  await page.setViewportSize({width:1024,height:900});
  await page.evaluate(()=>document.fonts.ready);await settle(page);
  const english=await read();
  assert.doesNotMatch(english.chart+english.visits,/[\p{Script=Han}]/u);
  assert.ok(english.gap>=15,engine+' English tablet headline crosses into coverage: '+JSON.stringify(english));
  await switchLanguage(page);
  for(const width of [1024,1200,1280]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>document.fonts.ready);await settle(page);
   const state=await read();
   assert.match(state.title,/金融机构在哪里招聘/);
   assert.match(state.chart,/首次收录不晚于/);
   assert.ok(state.gap>=15,engine+' '+width+' Chinese headline crosses into coverage: '+JSON.stringify(state));
  }
  // First transition from a one-column Chinese masthead to tablet coverage.
  for(const width of [390,768]){
   await page.setViewportSize({width,height:850});await settle(page);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  assert.equal(await page.locator('.nj-title em').evaluate(n=>getComputedStyle(n).fontStyle),'normal');
  assert.deepEqual(errors,[]);
  evidence.push({engine,width:1280,case:'bilingual-masthead',timing});
 }finally{await context.close();}
}

async function localizedSavedAndExclusions(browser,engine){
 const rows=[
  ['Financial Analyst', 'Sample Bank'],
  ['Hideable Analyst', 'Sample Bank']
 ].map(([title,company],i)=>({title,company,location:'SG',city:'Singapore',link:'https://www.linkedin.com/jobs/view/'+(4444406001+i),
   firstSeen:'2026-12-15',jobStatus:'active',employerType:'direct_employer',hasJd:false}));
 const {context,page,errors,timing}=await open(browser,{fragment:'#roles',width:1280,reducedMotion:'reduce',jobIndex:{...index,jobs:rows}});
 try{
  const row=page.locator('#jobs .job').filter({hasText:'Financial Analyst'}),star=row.locator('.star');
  const summary=page.locator('#deskContext'),badge=page.locator('.desk-total');
  const company=page.locator('#company option[value="all"]');
  const kw=page.locator('#kwToggle'),saveList=page.locator('#favToggle');
  assert.equal(await company.textContent(),'All organizations');
  assert.equal((await badge.textContent()).trim(),'2 active roles');
  assert.match(await kw.textContent(),/^Keywords$/);
  const rail=row.locator('.job-actions');
  // The restored capsule should appear for either pointer or keyboard, with
  // the same anchored layout. Tab into it without first hovering the row.
  await row.locator('.job-title').press('Tab');
  await star.focus();
  assert.ok(await star.evaluate(e=>e.matches(':focus-visible')));
  assert.equal(await rail.evaluate(e=>getComputedStyle(e).opacity),'1');
  await row.hover();
  const buttonStyle=await rail.evaluate(e=>({radius:getComputedStyle(e).borderRadius,
   background:getComputedStyle(e).backgroundImage, icon:getComputedStyle(e.querySelector('.star'),'::before').width}));
  assert.equal(buttonStyle.radius,'999px');
  assert.match(buttonStyle.background,/linear-gradient/);
  assert.equal(buttonStyle.icon,'12px');
  assert.equal(await star.getAttribute('title'),'Save');
  await star.click();
  await page.waitForFunction(()=>document.querySelector('.is-favorite .star')?.title==='Remove from saved');
  // Saved roles are listed in My Jobs only; Jobs has no second saved-only switch.
  assert.equal(await saveList.isVisible(),false);
  await switchLanguage(page);
  assert.match(await kw.textContent(),/屏蔽词/);
  await switchLanguage(page);
  await kw.click();
  // Check each visible explanation against the matcher, independently of prose order.
  const rules=page.locator('.njw-modal[data-scene=rules] .njw-example-rules');
  await rules.waitFor();
  assert.deepEqual(await rules.locator('dt').allInnerTexts(),['intern','intern*','实习']);
  const examples=[
   ['Summer Intern','Internship','Internal Audit','International'],
   ['Internship','Internal Audit','International'],
   ['实习生']
  ];
  for(const [i,titles] of examples.entries()){
   const term=await rules.locator('dt').nth(i).innerText();
   const copy=await rules.locator('dd').nth(i).innerText();
   for(const title of titles)assert.ok(copy.includes(title),term+' example must explain '+title);
   const hidden=await page.evaluate(({term,titles})=>titles.map(JobListQuery.compileTitleBlocks([term])),{term,titles});
   assert.deepEqual(hidden,titles.map((_,j)=>term!=='intern'||j===0),term+' must match the illustrated title boundaries');
  }
  assert.match(await rules.locator('dd').nth(0).innerText(),/Hides Summer Intern.*Keeps Internship/);
  assert.match(await rules.locator('dd').nth(1).innerText(),/hides Internship.*International/i);
  const field=page.locator('.njw-rule-form input');
  await field.fill('hideable');await field.press('Enter');
  await page.waitForFunction(()=>listRuntime.view.rows.length===1&&!document.querySelector('#jobs .job-title').textContent.includes('Hideable'));
  assert.match(await kw.textContent(),/Keywords \(1\)/);
  assert.equal(await kw.getAttribute('aria-label'),'Hide jobs by title keyword');
  await page.locator('.njw-rule-list .njw-chip').filter({hasText:'hideable'}).click();
  await page.waitForFunction(()=>listRuntime.view.rows.length===2);
  // Use the same form and account operations as a real user. Do not write
  // to the transient render set: the account sync will legitimately replace it.
  for(let i=0;i<16;i++){
   await field.fill('unmatched-keyword-test-'+i);
   await field.press('Enter');
  }
  await page.evaluate(()=>window.AccountPreferences.flush());
  await page.waitForFunction(()=>window.AccountPreferences.snapshot().blockedKw.length===16&&document.getElementById('kwToggle').textContent.includes('Keywords (16)'));
  await dismissNative(page,page.locator('.njw-modal[open]'),()=>page.locator('.njw-close').click());
  for(const width of [320,360,375,390,430,440,720,721,1024,1140,1280]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>document.fonts.ready);await settle(page);
   assert.equal((await kw.textContent()).trim(),'Keywords (16)');
   if(width<=760){
    assert.equal(await kw.isVisible(),false);await page.locator('.njw-filter-entry').click();const sheet=page.locator('.njw-modal[open]');assert.match(await sheet.locator('.njw-exclusion').first().innerText(),/16/);
    await sheet.locator('.njw-exclusion').first().click();assert.equal(await sheet.locator('.njw-rule-list .njw-chip').count(),16);
    assert.equal(await field.evaluate(el=>el.offsetHeight>=44&&el.getBoundingClientRect().right<=innerWidth),true,engine+' '+width+' comfortable keyword entry');
    if([320,390,430].includes(width))await sheet.screenshot({path:resolve(out,engine+'-scope-'+width+'.png'),animations:'disabled'});await dismissNative(page,sheet,()=>sheet.locator('.njw-close').click());continue;
   }
   const clip=await kw.evaluate(button=>{
    const range=document.createRange();range.selectNodeContents(button.querySelector('.kw-label'));
    const box=button.getBoundingClientRect();
    const old=button.scrollWidth>button.clientWidth+1;
    return old||[...range.getClientRects()].some(r=>r.left<box.left-1||r.right>box.right+1||r.top<box.top-1||r.bottom>box.bottom+1);
   });
   assert.equal(clip,false,engine+' '+width+' keeps the complete exclusion label inside its control');
  }
  assert.deepEqual(errors,[]);
  evidence.push({engine,width:1280,case:'localized-saved-and-exclusions',timing});
 }finally{await context.close();}
}

async function localizedSupportPages(browser,engine){
 const {context,page,timing}=await open(browser,{width:960,persistTheme:true});
 async function toolButton(selector){
  const button=page.locator(selector);
  // CSS changes at the breakpoint before the matchMedia callback can move
  // the single control rail. During that frame both the desktop button and
  // the compact menu can be hidden. Wait for the actual responsive mount,
  // not an instantaneous isVisible() branch that may target the wrong menu.
  const compact=page.viewportSize().width<=760;
  const entry=await page.waitForFunction(({selector,compact})=>{
   const button=document.querySelector(selector),menu=document.querySelector('.reader-site-menu');
   if(!button)return false;
   if(!menu)return 'direct'; // the sign-in page has standalone controls
   const mobile=matchMedia('(max-width:760px)').matches;
   if(mobile!==compact||menu.contains(button)!==mobile)return false;
   return mobile&&!menu.open?'menu':'direct';
  },{selector,compact},{timeout:5000});
  try{if(await entry.jsonValue()==='menu')await page.locator('.reader-site-menu summary').click();}
  finally{await entry.dispose();}
  await button.click();
  const menu=page.locator('.reader-site-menu[open] summary');
  if(await menu.isVisible())await menu.click();
 }

 try{
  await page.goto(base+'/about.html',{waitUntil:'domcontentloaded'});
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:850});
   for(const dark of [false,true]){
    if((await page.locator('html').getAttribute('data-theme')==='dark')!==dark)
     await toolButton('#aboutThemeToggle');
    assert.equal(await page.locator('.about-primary-link').count(),0);
    assert.equal(await page.locator('.about-boundaries span').count(),3);
    assert.equal(await page.locator('.reader-back').getAttribute('href'),'/#roles');
    const metrics=await page.evaluate(()=>{
     const rgb=s=>s.match(/[0-9.]+/g).slice(0,3).map(Number);
     const lum=c=>c.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
       .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
     const c=getComputedStyle(document.querySelector('.reader-back'));
     const swatch=document.createElement('div');swatch.style.background='var(--reader-bg,var(--bg))';document.body.append(swatch);
     const background=getComputedStyle(swatch).backgroundColor;swatch.remove();
     const pair=[lum(rgb(c.color)),lum(rgb(background))].sort((a,b)=>b-a);
     return {ratio:(pair[0]+.05)/(pair[1]+.05),overflow:document.documentElement.scrollWidth-innerWidth,
      menu:[...document.querySelectorAll('.about-header-nav .nav-control')].map(n=>[n.getBoundingClientRect().height,n.scrollWidth-n.clientWidth])};
    });
    assert.ok(metrics.ratio>=4.5,JSON.stringify(metrics));
    assert.ok(metrics.overflow<=1&&metrics.menu.every(([h,overflow])=>h>=40&&overflow<=1),JSON.stringify(metrics));
    await page.locator('.reader-hero').screenshot({path:resolve(out,'about-'+engine+'-'+width+'-'+dark+'.png'),animations:'disabled'});
   }
  }
  await toolButton('#aboutThemeToggle');
  await page.setViewportSize({width:960,height:900});
  for(const [path,title,anchor] of [
   ['/about.html','About · Next Journey','Find and review roles'],
   ['/login.html','Sign in · Next Journey','Skip to sign in'],
   ['/privacy.html','Privacy policy · Next Journey','application history'],
  ]){
   await page.goto(base+path,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(t=>document.title===t,title);
   assert.ok((await page.locator('body').innerText()).includes(anchor),path+' English '+anchor);
   if(path==='/login.html'){
    await page.waitForFunction(()=>document.getElementById('signInTitle').textContent==='Welcome back');
    assert.equal(await page.locator('#authExistingName').innerText(),'Regression');
   }
   await toolButton('#language');
   assert.match(await page.title(),/[\p{Script=Han}]/u,path+' localized browser title');
   assert.equal(await page.locator('#language').innerText(),'简中');
   if(path==='/login.html')assert.equal(await page.locator('#signInTitle').innerText(),'欢迎回来');
   await toolButton('#language');
   assert.equal(await page.title(),title);
  }
  // Check rendered visibility: a component display rule can override [hidden].
  await page.route('**/auth/session',route=>route.fulfill({status:401,json:{}}));
  await page.setViewportSize({width:320,height:720});
  const checkSupportTheme=async(path,theme)=>{
   const dark=theme==='dark';
   assert.equal(await page.locator('html').getAttribute('data-theme'),theme,path+' theme');
   const canvas=dark?'rgb(19, 35, 51)':path==='/privacy.html'?'rgb(248, 249, 246)':'rgb(250, 250, 248)';
   await page.waitForFunction(color=>getComputedStyle(document.body).backgroundColor===color,canvas,{timeout:2000});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path+' overflow');
   await page.screenshot({path:resolve(out,path.slice(1,-5)+'-'+engine+'-320-'+theme+'.png'),animations:'disabled'});
  };
  await page.goto(base+'/login.html',{waitUntil:'domcontentloaded'});
  await page.locator('#googleLogin[aria-disabled="false"]').waitFor();
  for(const id of ['authExisting','continueBrowsing','authRetry'])
   assert.equal(await page.locator('#'+id).isVisible(),false,id);
  await checkSupportTheme('/login.html','light');
  await toolButton('#aboutThemeToggle');
  await checkSupportTheme('/login.html','dark');
  await page.goto(base+'/privacy.html',{waitUntil:'domcontentloaded'});
  await checkSupportTheme('/privacy.html','dark');
  await toolButton('#aboutThemeToggle');
  await checkSupportTheme('/privacy.html','light');
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light','privacy reload persists theme');
  // Follow the guest-accessible support path, intercepting every external
  // request. Posting/liking live messages has no place in an acceptance test.
  await page.locator('.reader-contents summary').click();
  await page.locator('.about-toc a[href="#deletion"]').click();
  assert.equal(await page.locator('.reader-contents').evaluate(n=>n.open),false);
  await toolButton('#language');
  assert.equal(await page.locator('#deletion-heading').innerText(),'账号删除');
  assert.ok((await page.locator('#deletion').innerText()).includes('留言是公开的'));
  const privateReads=[],posts=[];
  await page.route(base+'/',route=>route.fulfill({contentType:'text/html',body:html.replace('<html ', '<html data-auth-state="guest" ')}));
  await page.route(base+'/?guestbook=1',route=>route.fulfill({contentType:'text/html',body:html.replace('<html ', '<html data-auth-state="guest" ')}));
  await page.route('**/api/public-preview',route=>route.fulfill({json:{preview:true,jobs:[],previewOverview:{chartBuckets:[]}}}));
  await page.route(/\/(?:jobs-index\.json|auth\/preferences|jd-parts\/[^/]+)(?:\?|$)/,route=>{
   privateReads.push(new URL(route.request().url()).pathname);return route.fulfill({status:401,json:{}});
  });
  const message={id:'local-feedback',name:'',text:'Local fixture',likes:0,time:'2026-12-01T12:00:00Z',replies:[]};
  await page.route('**/__fixture_feedback**',route=>{
   if(route.request().method()==='GET')return route.fulfill({json:[message]});
   posts.push({path:new URL(route.request().url()).pathname,data:route.request().postDataJSON()});
   return route.fulfill({json:{...message,id:'local-post'}});
  });
  await page.locator('.reader-text-link').click();
  await page.locator('.gb-overlay.open').waitFor();
  assert.ok(!(new URL(page.url())).searchParams.has('guestbook'));
  assert.equal(await page.locator('#gbSubmit').innerText(),'公开发布');
  assert.equal(await page.locator('.gb-modal [data-act="del"],.gb-modal [data-act="pin"]').count(),0);
  await page.locator('.gb-modal [data-act="reply"]').first().click();
  assert.equal(await page.locator('.gb-rsubmit').innerText(),'公开回复');
  await page.locator('.gb-rcancel').click();
  await page.locator('#gbText').fill('Fixture only');
  await page.locator('#gbSubmit').click();
  await page.waitForFunction(()=>document.querySelector('#gbText').value==='');
  assert.deepEqual(posts,[{path:'/__fixture_feedback/',data:{name:'',text:'Fixture only'}}]);
  assert.deepEqual(privateReads,[],'opening public feedback does not request private data');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.gb-overlay').evaluate(n=>n.inert),true);
  evidence.push({engine,width:960,case:'localized-support-pages',timing});
 }finally{await context.close();}
}

async function reviewedJourney(browser,engine,width){
 const {page,context,errors,timing}=await open(browser,{width,touch:width<=720});
 try{
   const hero=page.locator('#market .njw-find input[type=search]');
   assert.equal(await hero.count(),1);
   const focusRings=()=>hero.evaluate(input=>[input.closest('form'),input].map(el=>{const s=getComputedStyle(el);return [s.outlineStyle,s.outlineWidth];}));
   assert.deepEqual(await focusRings(),[['none','0px'],['none','0px']],'Market search is unframed at rest');
   await hero.focus();
   assert.deepEqual(await focusRings(),[['solid','2px'],['none','0px']],'one visible focus indicator around the whole search, never inside it');
   // WebKit's macOS keyboard-navigation preference may skip buttons on Tab.
   // Check the actual native button focus state without assuming a Tab order.
   const help=page.locator('#market .njw-find .njw-help');await help.focus();
   assert.equal(await help.evaluate(el=>el===document.activeElement),true);
   if(await help.evaluate(el=>el.matches(':focus-visible')))
     assert.notEqual(await help.evaluate(el=>getComputedStyle(el).outlineStyle),'none','the separate help action keeps its visible keyboard focus');
   await hero.fill('zzzz-unmatched-phrase');await page.locator('.njw-find button:last-child').click();
   await page.locator('#empty.show').waitFor();
   const rail=page.locator('.njw-actions'),save=rail.locator('.njw-save-here'),reset=rail.locator('.njw-query-reset'),scope=page.locator('#roles .desk-heading #activeOnlyToggle');
   await save.waitFor();await reset.waitFor();await scope.waitFor();
   const pair=await rail.locator('.njw-result-controls button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {name:n.className,x:r.x,y:r.y,width:r.width,height:r.height}}));
   const chip=await rail.locator('[data-filter-key=q]').boundingBox();
   assert.ok(Math.abs(chip.y+chip.height/2-pair[0].y-pair[0].height/2)<1&&chip.x+chip.width<=pair[0].x);
   assert.equal(pair.length,2);assert.match(pair[0].name,/njw-query-reset/);assert.match(pair[1].name,/njw-save-here/);
   assert.ok(Math.abs(pair[0].y-pair[1].y)<1&&pair[0].x+pair[0].width<=pair[1].x,'Reset and Save search stay together below the toolbar');
   assert.equal(await page.locator('#roles .desk-heading #clearFilters').isVisible(),false,'no duplicate Reset in heading while searching');
   assert.equal(await scope.isVisible(),true,'Active-only remains available in the heading while searching');
   assert.equal(await page.locator('#roles .njw-save-here').count(),0);
   assert.match(await rail.locator('.njw-chip[data-filter-key=q]').textContent(),/zzzz-unmatched-phrase/);
   if(width===390){
     const original=page.viewportSize();
     for(const landscape of [720,844]){
       await page.setViewportSize({width:landscape,height:390});
       await page.evaluate(()=>window.scrollTo(0,0));await settle(page);
       for(const control of [reset,save]){
         assert.ok(await control.evaluate(el=>{
           const {left,top,width,height}=el.getBoundingClientRect();
           return el.contains(document.elementFromPoint(left+width/2,top+height/2));
         }),`Toolbar must not cover search actions at ${landscape}×390`);
       }
     }
     await page.setViewportSize(original);await settle(page);
   }
   await save.scrollIntoViewIfNeeded();await waitScrollRest(page);await save.click();
   await page.locator('.njw-modal[open]').waitFor();await dismissNative(page,page.locator('.njw-modal[open]'),()=>page.locator('.njw-close').click());
   await page.locator('#empty button').filter({hasText:/Clear search|清除搜索词/}).click();assert.equal(await page.locator('#search').inputValue(),'');
   await rail.waitFor({state:'hidden'});assert.equal(await rail.isVisible(),false,'no empty action row when there is nothing to reset or save');
   await page.locator('#regions .seg[data-region=CN]').click();await scope.click();
   await page.locator('#search').fill('title:analyst');const queryChip=rail.locator('.njw-chip[data-filter-key=q]');await queryChip.waitFor({state:'visible'});
   assert.equal(await scope.isVisible(),true);assert.match(await queryChip.textContent(),/title:analyst/);
   await queryChip.click();await page.waitForFunction(()=>document.getElementById('search').value===''&&activeRegion==='CN'&&activeOnly);
   assert.match(await rail.locator('.njw-chip[data-filter-key=region]').textContent(),/CN/);
   await reset.waitFor();await save.waitFor();assert.equal(await page.locator('#roles .desk-heading #clearFilters').isVisible(),false);
   const remainingPair=await rail.locator('.njw-result-controls button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.left,r.right,r.top]}));
   assert.equal(remainingPair.length,2);assert.ok(Math.abs(remainingPair[0][2]-remainingPair[1][2])<1&&remainingPair[0][1]<=remainingPair[1][0],'Reset stays beside Save when keyword is removed but other filters remain');await reset.click();
   await page.waitForFunction(()=>activeRegion==='all'&&!activeOnly&&!document.getElementById('search').value);
   await page.locator('#search').fill('title:"');await page.waitForFunction(()=>document.getElementById('search').getAttribute('aria-invalid')==='true');
   assert.ok(await reset.isVisible());assert.equal(await save.isVisible(),false,'invalid search can reset but cannot be saved');
   await reset.click();await page.waitForFunction(()=>document.getElementById('search').value==='');await rail.waitFor({state:'hidden'});assert.equal(await rail.isVisible(),false);
   if(width<=720){
     await page.locator('.njw-filter-entry').click();const company=page.locator('.njw-editor select').nth(1);
     const firm=await company.locator('option').last().getAttribute('value');await company.selectOption(firm);await dismissNative(page,page.locator('.njw-modal[open]'),()=>page.locator('.njw-close').click());
     assert.equal(await page.locator('#company').inputValue(),'all');
     await page.locator('.njw-filter-entry').click();await company.selectOption(firm);await dismissNative(page,page.locator('.njw-modal[open]'),()=>page.locator('.njw-modal footer .njw-primary').click());
     assert.equal(await page.locator('#company').inputValue(),firm);
     const insight=page.locator('.njw-company-line .njw-firm-insight');await insight.click();
     const detailDialog=page.locator('.njw-modal[open]');await detailDialog.locator('#coPanel').waitFor();
     assert.equal(await detailDialog.locator('header button:visible').count(),1);
     await dismissNative(page,detailDialog,()=>detailDialog.locator('.njw-firm-back').click());
     assert.equal(await page.locator('.content-row #coPanel').count(),1);
     assert.equal(await page.locator('.njw-modal #coPanel').count(),0);
     assert.ok(await insight.isVisible());assert.equal(await insight.evaluate(n=>document.activeElement===n),true,'dismissed insight panel restores focus to the visible trigger');
     assert.equal(await page.locator('#jobs .job:not(.is-favorite) .job-more-mobile:visible').count(),0);await page.locator('#jobs .job-title:visible').first().press('Shift+F10');await page.locator('.job-action-sheet[open] [data-action="favorite"]').waitFor();await dismissNative(page,page.locator('.job-action-sheet[open]'),()=>page.locator('.job-sheet-close').click());
   }
   await page.locator('.njw-destinations a[href="#market"]').click();await waitScrollRest(page);
   assert.ok(await page.locator('.njw-destinations').isVisible());
   const hit=await page.locator('.njw-destinations button').evaluate(n=>{const r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))});assert.equal(hit,true,'primary My Jobs destination is visible and not covered');
   assert.equal(await page.locator('.nj-visits').isVisible(),false);
   assert.deepEqual(errors,[]);
   evidence.push({engine,width,case:'reviewed-search-and-actions',timing});
 }finally{await context.close()}
}
// Cross-component acceptance on the shipped entry point and canonical snapshot.
async function marketReview(browser,engine,width,theme){
 const {context,page,errors,timing}=await open(browser,{width,theme,touch:width<721});
 try{
  const end=await page.evaluate(()=>JobDates.key(snapshotUpdatedAt));
  assert.equal(await page.locator('#marketWidthDate').getAttribute('aria-label'),end);
  for(const span of [7,30,1]){
   await page.locator('#marketWidthPeriods [data-span="'+span+'"]').click();
   const counts=await page.evaluate(({span,end})=>{
    const start=JobDates.addDays(end,1-span);
    return window.__jobsScopedRows.filter(j=>MarketWidth.firmIndex(j.company)>=0&&['CN','HK','SG'].includes(j.location)&&JobDates.key(j.firstSeen)>=start&&JobDates.key(j.firstSeen)<=end).length;
   },{span,end});
   assert.equal(+((await page.locator('#marketWidthCount').textContent()).replace(/,/g,'')),counts);
  }
  assert.equal(await page.locator('[data-market-view=notes]').count(),0);
  assert.equal(await page.locator('.market-data-notes a').count(),0);
  await selectMarketScene(page,'top');
  const ledger=page.locator('#top50 table');
  const mobile=width<=720;
  assert.equal(await ledger.isVisible(),mobile);
  if(!mobile){
   assert.equal(await page.locator('.top-rank-side li').count(),10);
   assert.equal(await page.locator('.top-rank-side').isVisible(),true);
   await selectRankView(page,'table');
  }
  await page.locator('#top50Tabs [data-top-region="HK"]').click();
  await page.waitForFunction(()=>document.querySelector('#top50').dataset.scopeRegion==='HK');
  const volume=async()=>await page.locator('#top50 tbody td[data-key=total]').evaluateAll(ns=>ns.map(n=>Number(n.textContent)));
  const baseline=await volume(); assert.deepEqual(baseline,[...baseline].sort((a,b)=>b-a));
  if(mobile){
   const expand=page.locator('.rank-mobile-name').first();await expand.scrollIntoViewIfNeeded();await waitScrollRest(page);await expand.click();
   await page.locator('.rank-mobile-facts').first().waitFor({state:'visible'});
   await page.locator('.rank-mobile-sort').selectOption('total:1');
  }else{
   const h=page.locator('#top50 th[data-key=total] button');await h.scrollIntoViewIfNeeded();await waitScrollRest(page);await h.click();
  }
  await page.waitForFunction(()=>document.querySelector('#top50 th[data-key=total]')?.getAttribute('aria-sort')==='ascending',null,{timeout:5000});
  assert.deepEqual(await volume(),[...baseline].sort((a,b)=>a-b));
  assert.equal(await page.locator('#top50 th[data-key=total]').getAttribute('aria-sort'),'ascending');
  await selectRankView(page,'chart');assert.equal(await page.locator('#top50 .bubble-svg').isVisible(),true);
  await switchLanguage(page);
  await page.waitForFunction(()=>/榜单|表格/.test(document.querySelector('.rank-view-options [data-rank-view=table]')?.textContent));
  assert.match(await page.locator('#marketWidthLedger summary').textContent(),/机构/);
  await selectMarketScene(page,'city');
  await page.locator('.cn-map-rank[aria-pressed=true]').waitFor({state:'visible'});
  const id=await page.locator('.cn-map-rank[aria-pressed=true]').getAttribute('data-city-id');
  const count=await page.locator('.cn-map-rank[aria-pressed=true] .cn-map-rank-count').textContent();
  assert.equal(await page.locator('.cn-map-zoom').count(),3);
  await page.locator('#cnCityMap').screenshot({path:resolve(out,'citywalk-'+width+'-'+theme+'.png'),animations:'disabled'});
  await page.locator('.cn-map-visit').click();
  await page.waitForFunction(id=>activeCity==='map:'+id,id);
  assert.equal(await page.evaluate(()=>listRuntime.view.rows.length),Number(count.replace(/,/g,'')));
  assert.deepEqual(errors,[]);evidence.push({engine,width,theme,case:'market-review',timing});
 }finally{await context.close();}
}

const engines=(process.env.INTERACTION_BROWSERS||'chromium,webkit').split(',');
for(const [engine,type] of Object.entries({webkit,chromium}).filter(([name])=>engines.includes(name))){
 const browser=await type.launch({headless:true,...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  if(process.env.SUPPORT_PAGES_ONLY){await localizedSupportPages(browser,engine);continue;}
  if(!process.env.ROLES_READER_ONLY)for(const width of [390,1280])await reviewedJourney(browser,engine,width);
  if(process.env.REVIEWED_FLOW_ONLY)continue;
  if(!process.env.ROLES_READER_ONLY)for(const [w,t] of [[390,'dark'],[1280,'light']])await marketReview(browser,engine,w,t);
  if(process.env.MARKET_REVIEW_ONLY)continue;
  if(!process.env.ROLES_READER_ONLY)for(const width of [390,1280])await boardShortcuts(browser,engine,width);
  await mobileDisclosure(browser,engine);
  await jdDisclosure(browser,engine);
  for(const theme of ['light','dark']){
   await rolesPalette(browser,engine,theme);
   await continuationDividers(browser,engine,theme);
  }
  if(!process.env.ROLES_READER_ONLY){
   await localizedSavedAndExclusions(browser,engine);
   await localizedSupportPages(browser,engine);
   await bilingualMasthead(browser,engine);
   for(const theme of ['light','dark'])await desktop(browser,engine,theme);
   for(const theme of ['light','dark'])await phone(browser,engine,theme);
   await narrowPlayback(browser,engine);
  }
 }finally{await browser.close();}
}
// Generous ceiling for a cold local boot of the full 15k-row index; the logged
// timings are the evidence, the ceiling only catches gross regressions.
for(const e of evidence)assert.ok(e.timing.charts<15000&&e.timing.list<25000,'load timing regression: '+JSON.stringify(e));
writeFileSync(resolve(out,'results.json'),JSON.stringify(evidence,null,2));
console.log(JSON.stringify(evidence));
console.log(`Homepage interaction passed: ${evidence.length} cases.`);
