/* Actual browser screenshots for every original #02–05 After frame.
   Usage: node scripts/capture_market_review.cjs REPOSITORY_ROOT REVIEW_JOBS_INDEX OUTPUT_DIR
   Only local user-authorized fixture data, no external requests, no real login. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {createServer}=require('node:http');
const {chromium,webkit}=require('playwright');
const [rootArg,fixtureArg,outArg]=process.argv.slice(2);
if(!rootArg||!fixtureArg||!outArg)throw Error('Pass repository root, original jobs-index.json, and output directory');
const root=path.resolve(rootArg),fixture=path.resolve(fixtureArg),out=path.resolve(outArg);
const types={'.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png'};
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const {windows}=await import(pathToFileURL(path.join(root,'scripts/breadth_windows.mjs')));
 const {buildPublicAssets}=await import(pathToFileURL(path.join(root,'scripts/public_assets.mjs')));
 const assets=path.resolve(process.env.REVIEW_ASSET_ROOT||path.join(root,'public-assets'));if(!process.env.REVIEW_ASSET_ROOT)buildPublicAssets(root);
 const index=JSON.parse(fs.readFileSync(fixture,'utf8')),fixed=Date.parse(index.updatedAt);
 assert.ok(Number.isFinite(fixed),'original snapshot timestamp required');
 const base='http://127.0.0.1:47678';
 const proxy=createServer((_req,res)=>{res.writeHead(403);res.end()});proxy.on('connect',(_req,socket)=>socket.destroy());
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
 const engines=(process.env.MARKET_REVIEW_ENGINES||'chromium').split(',');
 const evidence=[];
 try{for(const engine of engines){
 const type={chromium,webkit}[engine];assert.ok(type);
 const browser=await type.launch({headless:true,proxy:{server:'http://127.0.0.1:'+proxy.address().port},...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{for(const [width,height,m] of [[390,844,'m'],[1440,960,'d']]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:m==='m',isMobile:m==='m',locale:'en-US',timezoneId:'Asia/Shanghai',colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'}),errors=[];
  try{
   await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url()),method=route.request().method();
    if(u.origin!==base)return route.abort();
    const json=(x,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(x)});
    if(method!=='GET')return json({error:'fixture prohibits writes'},403);
    if(u.pathname==='/auth/session')return json({enabled:true,user:{id:'review-member',name:'Demo account'},csrf:'local-fixture'});
    if(u.pathname==='/auth/preferences')return json({userId:'review-member',entries:[],cursor:0,more:false});
    if(u.pathname==='/jobs-index.json')return json(index);
    if(u.pathname==='/jobs-version.json')return json({dataVersion:index.dataVersion});
    if(u.pathname==='/breadth.json')return json(windows(index));
    if(u.pathname==='/auth/providers')return json({enabled:true,providers:['google']});
    const file=path.resolve(assets,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(assets+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    let body=fs.readFileSync(file);
    if(u.pathname==='/')body=Buffer.from(body.toString().replace('<html ','<html data-auth-state="authenticated" ').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,''));
    return route.fulfill({status:200,contentType:types[path.extname(file)]||'application/octet-stream',body});
   });
   await ctx.addInitScript(fixed=>{
    localStorage.setItem('theme','light');localStorage.setItem('nj-language','en');
    const NativeDate=Date;window.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}};
   },fixed);
   const page=await ctx.newPage();page.setDefaultTimeout(35000);page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/',{waitUntil:'domcontentloaded'});await page.locator('#jobs .job').first().waitFor({state:'attached'});
   await page.waitForFunction(()=>!!document.querySelector('#dist svg')&&!!document.querySelector('#marketWidthMap .mw-tile'));
   await page.evaluate(()=>document.fonts.ready);
   const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const nav=async key=>{await page.locator('#marketViews button[data-market-view="'+key+'"]').click();await settle();await page.waitForFunction(k=>document.querySelector('#marketCharts .analytics-card').dataset.marketView===k,key);};
   const anchor=async selector=>{await page.locator(selector).evaluate(e=>{const n=document.getElementById('marketViews'),header=parseFloat(getComputedStyle(n).getPropertyValue('--njw-global-header-height'))||0;const gap=e.classList.contains('ac-col-cn-map')?(innerWidth<=720?18:26):0;const y=e.getBoundingClientRect().top+scrollY-header-n.offsetHeight-gap;scrollTo({top:Math.max(0,y),behavior:'instant'});});await settle();};
   const shot=async(key,detail={})=>{
    await page.mouse.move(0,0);await settle();
    const file=engine==='chromium'?key+'.png':engine+'-'+key+'.png';
    const observations=await page.evaluate(()=>{const rect=selector=>{const e=document.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {active:document.querySelector('#marketViews [aria-selected=true]')?.dataset.marketView,overflow:document.documentElement.scrollWidth-innerWidth,header:rect('.nj-brand-row'),nav:rect('#marketViews'),breadth:rect('#marketWidthMap'),rank:rect('.rank-ledger tbody tr'),city:rect('.cn-map-detail'),end:document.getElementById('marketWidthDate')?.getAttribute('aria-label'),counts:document.getElementById('marketWidthCount')?.textContent};});
    assert.ok(observations.overflow<=1,'no document horizontal overflow '+JSON.stringify(observations));
    await page.screenshot({path:path.join(out,file),animations:'disabled'});
    evidence.push({engine,key,file,viewport:[width,height],locale:'en',theme:'light',fixture:index.dataVersion,observations,...detail});console.log(JSON.stringify(evidence.at(-1)));
   };
   await nav('overview');if(m==='m')await anchor('.ac-col-market');
   const latest=await page.locator('#marketWidthDate').getAttribute('aria-label');
   // The user expressly requested the latest available day. Capture that
   // default separately; then use the historical original cutoff solely for
   // visual comparison against the original 1D/7D/30D reference images.
   assert.equal(latest,'2026-12-24');
   for(const span of [1,7,30]){await page.locator('[data-span="'+span+'"]').click();await shot('latest-'+m+'-'+span,{cutoff:'latest',span});}
   await page.locator('#marketWidthPrev').click();assert.equal(await page.locator('#marketWidthDate').getAttribute('aria-label'),'2026-12-23');
   for(const [span,key,count] of [[1,'a'+m+'breadth',43],[7,'a'+m+'b7',283],[30,'a'+m+'b30',1245]]){
    await page.locator('[data-span="'+span+'"]').click();
    assert.equal(Number((await page.locator('#marketWidthCount').textContent()).replace(/,/g,'')),count,'same original review data and cutoff');
    await shot(key,{cutoff:'original reference only',span,originalCount:count});
   }
   await nav('top');
   await page.locator('#top50 .rank-ledger').waitFor({state:'attached'});
   await page.locator('[data-rank-view="'+(m==='m'?'table':'chart')+'"]').click();
   await page.waitForFunction(v=>document.getElementById('top50').dataset.view===v,m==='m'?'table':'chart');
   await shot('a'+m+'top',{view:m==='m'?'table':'chart'});
   await page.locator('[data-rank-view=table]').click();
   await page.waitForFunction(()=>document.getElementById('top50').dataset.view==='table');
   assert.equal(await page.locator('.rank-ledger tbody tr').count(),30);
   assert.equal(await page.locator('.rank-ledger tbody tr:first-child [data-key=total]').textContent(),'679');
   await shot('a'+m+'table',{view:'table'});
   await nav('city');await page.locator('.cn-map-svg').waitFor();
   await page.locator('.cn-map-rank[data-city-id="310000"]').focus();
   await page.waitForFunction(()=>document.getElementById('cnCityMap').dataset.selectedCity==='310000');
   await anchor('.ac-col-cn-map');
   // Remove keyboard focus for the same neutral selected-state screenshot.
   await page.evaluate(()=>document.activeElement?.blur?.());
   assert.equal(await page.locator('.cn-map-zoom').count(),3);
   assert.equal(await page.locator('.cn-map-rank[data-city-id="310000"] .cn-map-rank-count').textContent(),'340');
   await shot('a'+m+'city',{city:'Shanghai',roles:340,regionalCharts:3});
   await page.locator('[data-city-view=employers]').click();assert.equal(await page.locator('.cn-map-employer-item').count(),15);
   await shot('city-employers-'+m,{city:'Shanghai',employers:15});
   const zoomFile=(engine==='chromium'?'':engine+'-')+'city-regions-'+m+'.png';
   await page.locator('.cn-map-zooms').screenshot({path:path.join(out,zoomFile),animations:'disabled'});
   evidence.push({engine,key:'city-regions-'+m,file:zoomFile,viewport:[width,height],regionalCharts:3});
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }}finally{await browser.close();}
 }}finally{await new Promise(r=>proxy.close(r));}
 fs.writeFileSync(path.join(out,'market-review-evidence.json'),JSON.stringify(evidence,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
