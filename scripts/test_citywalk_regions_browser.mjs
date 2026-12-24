/* Production-bundle regression, not separate CSS source files. All member
   data and account responses are local; never query a real private session. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium,webkit} from 'playwright';
import {buildPublicAssets} from './public_assets.mjs';

const repo=resolve(new URL('..',import.meta.url).pathname),root=resolve(repo,'public-assets');
const index=JSON.parse(readFileSync(process.env.CITYWALK_INDEX||resolve(repo,'jobs-index.json'),'utf8'));
const base='http://127.0.0.1:47678',out=resolve(repo,'artifacts/citywalk-regions');
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2'};
const auth={enabled:true,user:{id:'citywalk-regression',name:'Regression member'},csrf:'local-fixture'};
const widths=(process.env.CITYWALK_WIDTHS||'320,390,820,1440').split(',').map(Number);
const languages=(process.env.CITYWALK_LANGUAGES||'en,zh').split(',');
const themes=(process.env.CITYWALK_THEMES||'light,dark').split(',');
if(process.env.CITYWALK_REUSE_BUILD!=='1')buildPublicAssets(repo);
mkdirSync(out,{recursive:true});
const html=readFileSync(resolve(root,'index.html'),'utf8');
assert.match(html,/href="\/porcelain\.css/);
assert.doesNotMatch(html,/href="\/?(?:home|market-width|cn-city-map)\.css/);
const evidence=[];

async function capture(browser,engine,width,theme,language){
 const touch=width<=720,key=[engine,width,theme,language].join('-');
 const ctx=await browser.newContext({viewport:{width,height:width>=820?960:844},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,locale:language==='zh'?'zh-CN':'en-US',colorScheme:theme,timezoneId:'Asia/Shanghai',reducedMotion:'reduce',serviceWorkers:'block'});
 try{
  await ctx.addInitScript(({theme,language})=>{localStorage.setItem('theme',theme);localStorage.setItem('nj-language',language);},{theme,language});
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url()),path=u.pathname;
   const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(u.origin!==base){const cb=u.searchParams.get('jsonpCallback');return route.fulfill({status:200,contentType:cb?'application/javascript':'application/json',body:cb?cb+'({site_pv:1})':'[]'});}
   if(path==='/auth/session')return json(auth);
   if(path==='/auth/providers')return json({enabled:true,providers:['google']});
   if(path==='/auth/preferences')return json({userId:auth.user.id,entries:[],cursor:0,more:false});
   if(path==='/jobs-index.json')return json(index);
   if(path==='/jobs-version.json')return json({dataVersion:index.dataVersion});
   if(path==='/')return route.fulfill({status:200,contentType:'text/html',body:html.replace('<html lang="en">','<html lang="en" data-auth-state="authenticated">').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'')});
   const file=resolve(root,'.'+decodeURIComponent(path));if(!file.startsWith(root+'/')||!existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:readFileSync(file)});
  });
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(40000);await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!window.AuthGuest&&!!document.querySelector('#dist svg')&&!!document.querySelector('#jobs .job'));
  await page.locator('#marketViews button[data-market-view=city]').click();
  await page.waitForFunction(()=>document.querySelectorAll('.cn-map-zoom-svg').length===3&&[...document.querySelectorAll('.cn-map-zoom-svg')].every(x=>x.hasAttribute('viewBox')&&x.querySelector('.cn-map-city-label')));
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  const measure=()=>page.evaluate(()=>{
   const box=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height};};
   const row=document.querySelector('.cn-map-zooms'),national=document.querySelector('.cn-map-svg');
   const mainR=new Map([...national.querySelectorAll('.cn-map-bubble')].map(b=>[b.dataset.cityId,box(b).w/2]));
   const count=s=>Number(s.replace(/[^0-9]/g,''));
   const ranks=Object.fromEntries([...document.querySelectorAll('.cn-map-rank[data-city-id]')].map(b=>[b.dataset.cityId,count(b.querySelector('.cn-map-rank-count').textContent)]));
   const overlaps=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.5&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.5;
   const panels=[...row.querySelectorAll('.cn-map-zoom')].map(fig=>{
    const svg=fig.querySelector('svg'),r=box(svg),v=svg.viewBox.baseVal,scale=svg.getScreenCTM().a;
    const labels=[...svg.querySelectorAll('.cn-map-city-label')].map(t=>({name:t.textContent,id:t.dataset.cityId||null,count:count(t.querySelector('.cn-map-city-count').textContent),box:box(t),font:parseFloat(getComputedStyle(t).fontSize)*scale}));
    const vb=svg.getAttribute('viewBox'),circles=[...svg.querySelectorAll('.cn-map-bubble')].map(c=>({id:c.dataset.cityId,radius:box(c).w/2,national:mainR.get(c.dataset.cityId)}));
    return {caption:fig.querySelector('figcaption').innerText,rect:r,vb,viewBox:[v.x,v.y,v.width,v.height],scale,labels,circles,clipped:labels.filter(({box:b})=>b.x<r.x-.5||b.y<r.y-.5||b.x+b.w>r.x+r.w+.5||b.y+b.h>r.y+r.h+.5).map(l=>l.name),overlaps:labels.flatMap((l,i)=>labels.slice(i+1).filter(o=>overlaps(l.box,o.box)).map(o=>[l.name,o.name]))};
   });
   return {ranks,language:document.documentElement.lang,theme:document.documentElement.dataset.theme,token:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chart-label')),row:box(row),overflow:document.documentElement.scrollWidth-innerWidth,panels};
  });
  const check=(s,tag)=>{
   assert.equal(s.language,language==='zh'?'zh-CN':'en',tag+' language');
   assert.equal(s.theme,theme,tag+' theme');assert.ok(s.overflow<=1,tag+' document overflow');
   assert.equal(s.panels.length,3);
   if(width>=960)assert.ok(Math.abs(s.panels[0].rect.w/s.panels[1].rect.w-1.6)<.03,tag+' regional layout ratio');
   if(touch)assert.ok(s.panels.every(p=>Math.abs(p.rect.w-s.row.w)<1),tag+' full width panels, not clipped carousel');
   const regionMembership=[
    id=>['31','32','33','34'].includes(id.slice(0,2)),
    id=>['440100','440300','440400','440600','440700','441200','441300','441900','442000'].includes(id),
    id=>['11','12','13'].includes(id.slice(0,2))
   ];
   for(const [i,p] of s.panels.entries()){
    assert.deepEqual(p.circles.map(c=>c.id).sort(),Object.keys(s.ranks).filter(regionMembership[i]).sort(),tag+' all ranked cities in regional geometry '+p.caption);
    for(const l of p.labels)if(l.id)assert.equal(l.count,s.ranks[l.id],tag+' exact regional label count for '+l.id);
    assert.ok(p.labels.length>=Math.ceil(p.circles.length*.8),tag+' regional labels remain visible '+p.caption);
    assert.ok(p.labels.every(l=>Math.abs(l.font-s.token)<.35),tag+' rendered font in CSS pixels '+JSON.stringify(p.labels.map(x=>[x.name,x.font])));
    assert.deepEqual(p.clipped,[],tag+' no text outside view '+p.caption);
    assert.deepEqual(p.overlaps,[],tag+' no overlapping text '+p.caption);
    for(const c of p.circles)assert.ok(Number.isFinite(c.national)&&Math.abs(c.radius-c.national)<.3,tag+' circle radius fidelity '+JSON.stringify(c));
   }
  };
  const initial=await measure();check(initial,key);
  const figs=page.locator('.cn-map-zoom');
  for(let i=0;i<3;i++){
   const fig=figs.nth(i);
   await fig.evaluate(el=>el.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   await page.waitForTimeout(100);
   await fig.screenshot({path:resolve(out,key+'-region'+(i+1)+'.png'),animations:'disabled'});
   const old=await page.locator('#cnCityMap').getAttribute('data-selected-city');
   const id=initial.panels[i].circles.find(c=>c.id!==old).id;
   const bubble=fig.locator('.cn-map-bubble[data-city-id="'+id+'"]');
   // WebKit may hit-test a prefecture path rather than its overlaid
   // translucent circle. Both identify the *same city*, and users tap the
   // visible coordinate, not a DOM node. Verify the real hit first.
   await bubble.scrollIntoViewIfNeeded();
   const point=await bubble.evaluate(b=>{const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,id:document.elementFromPoint(x,y)?.closest('[data-city-id]')?.dataset.cityId};});
   assert.equal(point.id,id,key+' visible bubble belongs to selected city');
   if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
   await page.waitForFunction(id=>document.getElementById('cnCityMap').dataset.selectedCity===id,id);
   assert.equal(await page.locator('.cn-map-rank[data-city-id="'+id+'"]').getAttribute('aria-pressed'),'true',key+' map synchronizes selection');
   assert.equal(await bubble.evaluate(b=>b.classList.contains('is-selected')),true);
   assert.equal(await page.locator('.cn-map-svg .cn-map-bubble[data-city-id="'+id+'"]').evaluate(b=>b.classList.contains('is-selected')),true);
  }
  const selected=await measure();check(selected,key+' selected');
  if(width>720){
   const row=page.locator('.cn-map-zooms');
   await row.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   await page.waitForTimeout(120);
   await row.screenshot({path:resolve(out,key+'-row.png'),animations:'disabled'});
  }
  // Changing only regional width (while the country stays fixed) must
  // invalidate the cached label placement and projection.
  if(width===1440&&theme==='light'&&language==='en'){
   const before=await page.locator('.cn-map-zoom-svg').first().getAttribute('viewBox');
   await page.locator('.cn-map-zooms').evaluate(e=>{e.style.width='90%';});
   await page.waitForFunction(old=>document.querySelector('.cn-map-zoom-svg').getAttribute('viewBox')!==old,before);
   check(await measure(),key+' resize');
  }
  assert.deepEqual(errors,[],key+' page exceptions');
  evidence.push({key,initial,selected});console.log(key,'PASS',initial.panels.map(p=>({caption:p.caption,labels:p.labels.length,circles:p.circles.length,font:p.labels[0].font})));
 }finally{await ctx.close();}
}

for(const engine of (process.env.CITYWALK_BROWSERS||'chromium,webkit').split(',')){
 const launcher=engine==='webkit'?webkit:chromium;
 const browser=await launcher.launch({headless:true,...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const cases=widths.flatMap(width=>themes.flatMap(theme=>languages.map(language=>[width,theme,language])));
  const parallel=Math.max(1,Math.min(4,Number(process.env.CITYWALK_PARALLEL)||2));
  for(let i=0;i<cases.length;i+=parallel)await Promise.all(cases.slice(i,i+parallel).map(args=>capture(browser,engine,...args)));
 }
 finally{await browser.close();}
 writeFileSync(resolve(out,'evidence-'+engine+'.json'),JSON.stringify(evidence.filter(x=>x.key.startsWith(engine+'-')),null,2));
}
