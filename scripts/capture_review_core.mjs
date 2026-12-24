// Capture the original review matrix, with real browser rendering and real
// application controls. Use a separate frozen canonical-data checkout if the
// live snapshot has advanced; never embed its records in an output document.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,mkdirSync,statSync} from 'node:fs';
import {extname,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {windows} from './breadth_windows.mjs';
import {buildPublicAssets} from './public_assets.mjs';
import {previewData,publicPreviewPayload} from './guest_preview.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const data=resolve(process.argv[2]||root),out=resolve(process.argv[3]||root+'/artifacts/review-core');mkdirSync(out,{recursive:true});
const index=JSON.parse(readFileSync(resolve(data,'jobs-index.json'))),preview=publicPreviewPayload(previewData(index),index),breadth=windows(index);
const assets=resolve(process.env.REVIEW_ASSET_ROOT||root+'/public-assets');if(!process.env.REVIEW_ASSET_ROOT)buildPublicAssets(root);
const html=readFileSync(resolve(assets,'index.html'),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
const base='http://127.0.0.1:47901',metrics={},screens={m:[390,844],d:[1440,960],n:[320,720],t:[820,1060],c:[390,844],z:[1440,960]};
const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.woff2':'font/woff2','.json':'application/json','.png':'image/png'};
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
async function capture(code,guest){
 const [width,height]=screens[code],zh=['c','z'].includes(code);const context=await browser.newContext({viewport:{width,height},hasTouch:width<761,isMobile:width<761,locale:zh?'zh-CN':'en-GB',timezoneId:'Asia/Shanghai',reducedMotion:'reduce',colorScheme:zh?'dark':'light',serviceWorkers:'block'});
 const errors=[],privateRequests=[];await context.addInitScript(zh=>{localStorage.setItem('nj-language',zh?'zh':'en');localStorage.setItem('theme',zh?'dark':'light');},zh);
 const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url()),path=u.pathname;
  const json=(o,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(o)});
  if(u.origin!==base){const cb=u.searchParams.get('jsonpCallback');return cb?route.fulfill({contentType:'text/javascript',body:cb+'({site_pv:1})'}):json([]);}
  if(path==='/'){const doc=html.replace('<html lang="en">','<html lang="en" data-auth-state="'+(guest?'guest':'authenticated')+'">');return route.fulfill({contentType:'text/html',body:guest?doc.replace('</head>','<link rel="stylesheet" href="/auth-guest.css?v=2"></head>').replace(/<script src="\/guest-resume\.js\?v=[^"]*" defer><\/script>\n?/,''):doc});}
  if(path==='/auth/session')return guest?json({},401):json({enabled:true,user:{id:'visual-fixture',name:'Review'},csrf:'test-only'});
  if(guest&&(['/auth/preferences','/jobs-index.json','/jobs-version.json','/account-sync.js','/guest-resume.js'].includes(path)||path.startsWith('/jd-parts/'))){privateRequests.push(path);return json({},401);}
  if(path==='/api/public-preview')return json(preview);
  if(path==='/jobs-index.json')return json(index);if(path==='/jobs-version.json')return json({dataVersion:index.dataVersion});
  if(path==='/breadth.json')return json(breadth);
  if(path==='/auth/preferences')return json({userId:'visual-fixture',entries:[],cursor:0,more:false,acknowledged:[]});
  if(path==='/auth/providers')return json({enabled:true,providers:['google']});
  const assetRoot=path==='/company-logos.json'||path.startsWith('/assets/company-logos/')?data:assets;const file=resolve(assetRoot,'.'+decodeURIComponent(path));if(file.startsWith(assetRoot+'/')&&existsSync(file)&&statSync(file).isFile())return route.fulfill({contentType:mime[extname(file)]||'application/octet-stream',body:readFileSync(file)});return json({},404);
 });
 try{
  await page.goto(base+'/');await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&window.NJWRoute);await page.evaluate(()=>document.fonts.ready);
  const snap=async(name,selector)=>{await page.locator(selector).first().waitFor({state:'visible'});await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   const id='a'+code+name;const box=await page.evaluate(q=>{const r=document.querySelector(q).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,horizontalOverflow:document.documentElement.scrollWidth-innerWidth,locale:document.documentElement.lang,theme:document.documentElement.dataset.theme,route:document.body.dataset.njwRoute};},selector);
   assert.ok(box.horizontalOverflow<=1,JSON.stringify({id,box}));metrics[id]={...box,account:guest?'public preview':'synthetic member',dataVersion:index.dataVersion};
   await page.screenshot({path:resolve(out,id+'.png'),animations:'disabled'});console.log(id,box.route,box.locale,box.theme);};
  const go=async k=>{await page.locator('.njw-destinations a[href="#'+k+'"]').click();await page.waitForFunction(k=>document.body.dataset.njwRoute===k,k)};
  if(guest){await snap('home','.nj-hero-grid');await go('roles');await snap('jobs','.njw-guest-toolbar');assert.equal(await page.evaluate(()=>loadedJobs.length),12);assert.ok(await page.locator('#jobs .job').count()<=12);}
  else{
   await go('roles');
   await snap('member','#roles');
   const closeNative=async()=>{
     const dialog=page.locator('dialog.njw-modal[open]');
     const receipt=await dialog.evaluateHandle(d=>{const r={d,closed:false};d.addEventListener('close',()=>r.closed=true,{once:true});return r;});
     try{await dialog.locator('.njw-close').click();await page.waitForFunction(r=>r.closed&&!r.d.open,receipt,{timeout:5000});}
     finally{await receipt.dispose();}
   };
   if(width<761){
     await page.locator('.njw-filter-entry').click();
     await snap('filters','.njw-modal[data-scene=filters]');
     await page.locator('.njw-exclusion').first().click();
   }else{
     await page.locator('#kwToggle').click();
   }
   await snap('keyword','.njw-modal[data-scene=rules]');
   await closeNative();
   if(width>=761){
     await page.locator('#roles .search .njw-help').click();
     await snap('tips','.njw-modal[data-scene=tips]');
     await closeNative();
   }
   await page.locator('#search').fill('risk analyst');await page.waitForFunction(()=>document.querySelector('#roles').classList.contains('njw-refined')&&listRuntime.view.rows.length<300);await page.locator('#search').blur();await snap('typed','.njw-save-here');
   await page.locator('#search').fill('title:"risk analyst" city:"Xiamen"');await page.locator('#empty.show').waitFor();await page.locator('#search').blur();await snap('empty','#empty.show');
  }
  assert.deepEqual(privateRequests,[]);assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
try{for(const code of Object.keys(screens)){await capture(code,true);if(code==='m'||code==='d')await capture(code,false);}assert.equal(Object.keys(metrics).length,22);writeFileSync(resolve(out,'core-metrics.json'),JSON.stringify(metrics,null,2));}finally{await browser.close();}
