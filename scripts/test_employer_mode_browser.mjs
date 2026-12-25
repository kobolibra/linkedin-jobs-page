import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,existsSync,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {chromium,webkit} from 'playwright';
import {publicPreviewPayload,previewData} from './guest_preview.mjs';
const root=resolve('.');
const dates=createRequire(import.meta.url)('../calendar-date.js');
const output=resolve('artifacts/employer-mode');mkdirSync(output,{recursive:true});
const firms=['HSBC','Citi','Goldman Sachs','Morgan Stanley','JPMorgan Chase','DBS Bank','BlackRock','Michael Page','Hays','Randstad','Unlisted'];
const now=new Date(),day=i=>new Date(now.getTime()-i*86400000).toISOString();
const synthetic=Array.from({length:99},(_,i)=>({title:'Finance Role '+i,company:firms[i%firms.length],employerType:i%firms.length<7?'direct_employer':i%firms.length===10?'unlisted':'recruitment_agency',link:'https://www.linkedin.com/jobs/view/'+(1234567890+i),location:['CN','HK','SG'][i%3],city:['Shanghai','Hong Kong','Singapore'][i%3],firstSeen:day(i%26),postingLastDate:day(i%26),pushTime:day(i%26),jobStatus:'active'}));
const modeOf=j=>j.employerType==='direct_employer'?'direct':'agency';
const postingHistoryDaily={},postingHistoryDailyByMode={direct:{},agency:{}};
for(const row of synthetic){const key=new Date(Date.parse(row.firstSeen)+8*3600000).toISOString().slice(0,10);for(const target of [postingHistoryDaily,postingHistoryDailyByMode[modeOf(row)]]){const daily=target[key]??={};daily[row.location]=(daily[row.location]||0)+1;}}
const canonical=JSON.parse(readFileSync(resolve(root,'jobs-index.json'),'utf8'));
const index=canonical.employerModeSchema===1?canonical:{employerModeSchema:1,source:'jobs.json',dataVersion:'a'.repeat(64),jobs:synthetic,updatedAt:now.toISOString(),companyLogos:{},postingHistoryDaily,postingHistoryDailyByMode};
const jobs=index.jobs;
const scoped=mode=>jobs.filter(j=>mode==='full'||modeOf(j)===mode);
const guest=publicPreviewPayload(previewData(index,{},now.getTime()),index,now.getTime());
const totals=Object.fromEntries(['full','direct','agency'].map(mode=>[mode,scoped(mode).filter(j=>j.jobStatus!=='expired').length]));
const types={'.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2'};
// A local rejecting proxy is a fail-closed safety net; the fixture intercepts
// every request. Never forward a real request to an external service.
const denyProxy=createServer((_req,res)=>{res.writeHead(403);res.end();});
denyProxy.on('connect',(_req,socket)=>socket.destroy());
await new Promise(resolve=>denyProxy.listen(0,'127.0.0.1',resolve));
try{
for(const engine of (process.env.MODE_BROWSERS||'chromium').split(',')){
const browser=await ({chromium,webkit}[engine]).launch({headless:true,proxy:{server:'http://127.0.0.1:'+denyProxy.address().port},...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
try{
 for(const [width,theme,isGuest] of [[1440,'light',false],[1280,'dark',false],[768,'light',true],[761,'dark',true],[721,'dark',false],[720,'light',true],[430,'light',false],[421,'dark',true],[420,'light',false],[393,'dark',false],[390,'dark',false],[390,'light',true],[375,'dark',true],[370,'light',false],[369,'dark',true],[360,'dark',false],[320,'light',false],[320,'dark',true]]){
  // Block service workers so they cannot intercept or escape the fixture.
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',hasTouch:width<=760,isMobile:width<=760,serviceWorkers:'block'});
  await context.addInitScript(({theme})=>{if(!localStorage.getItem('theme'))localStorage.setItem('theme',theme);},{theme});
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname!=='127.0.0.1'){const cb=url.searchParams.get('jsonpCallback');return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:cb?'application/javascript':url.pathname.includes('css')?'text/css':'application/json',body:cb?`${cb}({site_pv:1})`:url.pathname.includes('css')?'':'[]'});}
   const path=url.pathname;
   if(path==='/auth/session'){await new Promise(resolve=>setTimeout(resolve,200));return route.fulfill({status:isGuest?401:200,contentType:'application/json',body:JSON.stringify(isGuest?{error:'unauthorized'}:{enabled:true,user:{id:'mode-test',name:'Regression'},csrf:'test-only'})});}
   if(path==='/auth/preferences')return route.fulfill({contentType:'application/json',body:JSON.stringify({userId:'mode-test',entries:[],cursor:0,more:false,acknowledged:[]})});
   if(path==='/jobs-version.json')return route.fulfill({status:isGuest?401:200,contentType:'application/json',body:JSON.stringify(isGuest?{error:'unauthorized'}:{dataVersion:index.dataVersion})});
   if(path==='/jobs-index.json')return route.fulfill({status:isGuest?401:200,contentType:'application/json',body:JSON.stringify(isGuest?{error:'unauthorized'}:index)});
   if(path==='/api/public-preview')return route.fulfill({contentType:'application/json',body:JSON.stringify(guest)});
   const local=resolve(root,path==='/'?'index.html':path.slice(1));
   if(!local.startsWith(root+'/')||!existsSync(local)||!statSync(local).isFile())return route.fulfill({status:404,body:''});
   let body=readFileSync(local);
   if(path==='/'&&isGuest)body=Buffer.from(body.toString().replace('<html ','<html data-auth-state="guest" ').replace('</head>','<link rel="stylesheet" href="/auth-guest.css?v=2"></head>'));
   return route.fulfill({status:200,contentType:types[extname(local)]||'application/octet-stream',body});
  });
  const page=await context.newPage(),errors=[];let indexRequests=0;page.on('request',request=>{const p=new URL(request.url()).pathname;if(p==='/jobs-index.json'||p==='/api/public-preview')indexRequests++;});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&m.text().includes('[jobs]'))errors.push(m.text());});
  await page.goto('http://127.0.0.1:47653/');
  const wait=async mode=>{
   const overview=mode==='full'?guest.previewOverview:guest.previewOverviewByMode[mode];
   const total=isGuest?overview.total:totals[mode];
   await page.waitForFunction(({mode,total})=>document.documentElement.dataset.renderedEmployerMode===mode&&document.getElementById('stat-total')?.textContent.replace(/,/g,'')===String(total)&&typeof renderReady!=='undefined'&&renderReady,{mode,total},{timeout:30000});
   const expected=scoped(mode),expectedRows=isGuest?guest.jobs.filter(j=>mode==='full'||modeOf(j)===mode):expected;
   const snapshot=await page.evaluate(()=>({rows:loadedJobs.length,direct:loadedJobs.filter(j=>j.employerType==='direct_employer').length,regions:Number(document.querySelector('#dist svg')?.dataset.finalTotal),bars:document.querySelectorAll('#spark .rhythm-bar').length,top:top50Rows.length,topPainted:!!document.querySelector('#top50 svg,#top50 table'),cityPainted:!!document.querySelector('#cnCityMap svg'),marketView:document.getElementById('marketViews').dataset.marketView,span:document.querySelector('#marketWidthPeriods [aria-pressed=true]')?.dataset.span,breadthRegion:document.querySelector('#marketWidthRegions [aria-selected=true]')?.dataset.marketRegion,history:postingHistoryDaily,active:Number(document.getElementById('activeJobCount').textContent.replace(/,/g,''))}));
   assert.equal(snapshot.rows,expectedRows.length);
   assert.equal(snapshot.direct,expectedRows.filter(j=>j.employerType==='direct_employer').length);
   // The regional chart's calendar starts in 2026, but roles first recorded
   // earlier enter as its starting level: the right edge counts every open
   // HK/SG/CN role with a parseable firstSeen, like the masthead.
   const regional=expected.filter(j=>j.jobStatus!=='expired'&&['CN','HK','SG'].includes(j.location))
     .map(j=>dates.dayStart(dates.key(j.firstSeen))).filter(Number.isFinite).length;
   assert.equal(snapshot.regions,regional,'regional chart timeline population');
   if(isGuest){
    assert.equal(snapshot.top,0,'anonymous viewers cannot build the signed-in Top 30 population');
    assert.equal(snapshot.topPainted,false,'no hidden anonymous Top 30 chart or ledger');
    assert.equal(snapshot.cityPainted,false,'no anonymous Citywalk map');
    assert.deepEqual([snapshot.marketView,snapshot.span,snapshot.breadthRegion],['overview','1','all'],'each public mode keeps the static initial market view');
   }else assert.equal(snapshot.top,totals[mode],'authenticated Top 30 input population');
   assert.equal(snapshot.bars,30);
   assert.deepEqual(snapshot.history,mode==='full'?index.postingHistoryDaily:index.postingHistoryDailyByMode[mode]);
   assert.equal(snapshot.active,total);
   console.log(JSON.stringify({engine,width,theme,isGuest,mode,snapshot:{...snapshot,history:undefined}}));
  };
  // The toolbar lives below the masthead; Playwright's normal click scrolls it
  // into view. Measure a real visible masthead, without injecting that scroll.
  await wait('full');
  await page.evaluate(async()=>{window.scrollTo({top:0,left:0,behavior:'instant'});await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
  const initialFetches=indexRequests;
  const initialHeader=await page.evaluate(()=>{window.__modeQA={header:document.getElementById('headerTools'),theme:document.getElementById('themeToggle'),account:document.getElementById('headerAccount').firstElementChild,select:document.getElementById('employerMode')};const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};return [...document.getElementById('headerTools').children].map(rect);});
  let navigations=0;page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations++;});
  const assertBorderless=async (phase,requireFocus=false)=>{
   const style=await page.locator('#employerMode').evaluate(el=>{
    const c=getComputedStyle(el);
    const wrapper=getComputedStyle(el.parentElement,'::after'),divider=getComputedStyle(el.parentElement,'::before');
    return {desktop:matchMedia("(min-width:761px)").matches,focused:document.activeElement===el,focusVisible:el.matches(':focus-visible'),border:c.borderTopWidth,outline:c.outlineStyle,outlineWidth:c.outlineWidth,shadow:c.boxShadow,background:c.backgroundColor,radius:c.borderRadius,keyboardMark:wrapper.content,keyboardMarkHeight:wrapper.height,dividerContent:divider.content,dividerHeight:divider.height,dividerWidth:divider.width,dividerPointer:divider.pointerEvents};
   });
   if(requireFocus)assert.ok(style.focused,'focus must remain on picker: '+phase);
   assert.equal(style.border,'0px',phase);assert.equal(style.outline,'none',phase);
   assert.equal(style.outlineWidth,'0px',phase);assert.equal(style.shadow,'none',phase);
   assert.ok(style.background==='rgba(0, 0, 0, 0)'||style.background==='transparent',phase+': '+style.background);
   assert.equal(style.radius,'0px',phase);
   if(style.desktop){assert.notEqual(style.dividerContent,'none',phase+': desktop divider '+JSON.stringify(style));assert.equal(style.dividerHeight,'18px',phase);assert.equal(style.dividerWidth,'1px',phase);assert.equal(style.dividerPointer,'none',phase);}
   if(style.focusVisible){assert.notEqual(style.keyboardMark,'none',phase);assert.equal(style.keyboardMarkHeight,'1px',phase);}
  };
  await assertBorderless('rest');
  if(width>720){await page.locator('#employerMode').hover();await assertBorderless('hover');}
  for(const mode of ['direct','agency','full']){
   await page.evaluate(()=>{const sample=()=>{const q=window.__modeQA;const r=[...q.header.children].map(e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height];});window.__modeFrames.push(r);if(window.__modeSampling)requestAnimationFrame(sample);};window.__modeFrames=[];window.__modeSampling=true;requestAnimationFrame(sample);});
   // Playwright selectOption alone does not reproduce the native picker
   // retaining focus after a human selects a mode. Exercise that state
   // before, immediately after and several frames after each real switch.
   await page.locator('#employerMode').focus();
   await assertBorderless('focused before '+mode,true);
   await page.selectOption('#employerMode',mode);
   await assertBorderless('focused immediately after '+mode,true);
   await wait(mode);
   await assertBorderless('focused after render '+mode,true);
   const frames=await page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);window.__modeSampling=false;return window.__modeFrames;});
   for(const boxes of frames)for(let i=0;i<boxes.length;i++)for(let j=0;j<4;j++)assert.ok(Math.abs(boxes[i][j]-initialHeader[i][j])<=1,'transient header jump '+JSON.stringify({boxes,initialHeader}));
   assert.equal(await page.locator('#employerMode').inputValue(),mode);
   assert.equal(navigations,0,'mode switch must not navigate');
   const stability=await page.evaluate(()=>{const q=window.__modeQA,header=document.getElementById('headerTools'),rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};return {same:q.header===header&&q.theme===document.getElementById('themeToggle')&&q.account===document.getElementById('headerAccount').firstElementChild&&q.select===document.getElementById('employerMode'),boxes:[...header.children].map(rect),border:getComputedStyle(q.select).borderTopWidth,shadow:getComputedStyle(q.select).boxShadow,accountRight:q.account?.getBoundingClientRect().right};});
   assert.equal(stability.same,true,'header controls must remain mounted');
   assert.equal(stability.border,'0px');assert.equal(stability.shadow,'none');assert.ok(stability.accountRight<=width,'account must not leave viewport');
   for(let i=0;i<stability.boxes.length;i++)for(let j=0;j<4;j++)assert.ok(Math.abs(stability.boxes[i][j]-initialHeader[i][j])<=1,'header geometry changed: '+JSON.stringify(stability));
   const geometry=await page.evaluate(()=>{
    // Reference: logo + wordmark / three destinations / utilities on desktop;
    // logo + wordmark / mode / menu on phones, with the three destinations below.
    const compact=matchMedia('(max-width:760px)').matches;
    const q=(selector)=>document.querySelector(selector),r=e=>e.getBoundingClientRect();
    const visible=e=>!!(e&&r(e).width&&r(e).height&&getComputedStyle(e).visibility!=='hidden');
    const hit=(e,box=r(e))=>e.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));
    const centered=(a,b)=>Math.abs((a.y+a.height/2)-(b.y+b.height/2))<=1.5;
    const row=q('.nj-brand-row'),brand=q('.nj-brand'),name=q('.nj-brand-name'),mark=q('.nj-brand-mark');
    const mode=q('#employerMode'),label=q('.nj-mode-label'),chevron=q('.nj-mode-chevron');
    const about=q('.nj-about-link'),feedback=q('[data-open-guestbook][href]'),language=q('#language'),theme=q('#themeToggle');
    const account=q('#headerAccount .account-trigger,#headerAccount .auth-guest-sign'),menu=q('.njw-site-menu summary');
    const nav=q('.njw-destinations'),tabs=[...nav.children],boxes=tabs.map(r),n=r(nav);
    const nameRange=document.createRange();nameRange.selectNodeContents(name);
    const nameInk=nameRange.getBoundingClientRect();
    const range=document.createRange();range.selectNodeContents(label);const ink=range.getBoundingClientRect();
    const c=r(chevron),path=chevron.querySelector('path').getBBox(),scale=c.width/chevron.viewBox.baseVal.width;
    const chevronGap=c.left+(path.x-.7)*scale-ink.right,face=r(mode);
    const rails=compact?[brand,mode,menu]:[brand,nav,about,feedback,mode,language,theme,account];
    const boxesOK=rails.every((e,i)=>visible(e)&&r(e).left>=r(row).left-1&&r(e).right<=r(row).right+1&&centered(r(e),r(row))&&(i===0||r(e).left>=r(rails[i-1]).right-1));
    return {compact,boxesOK,railRects:rails.map(e=>e?[e.className,r(e).x,r(e).y,r(e).width,r(e).height]:null),
     brand:visible(name)&&visible(mark)&&name.textContent==='Next Journey'&&nameInk.width>50&&nameInk.left>=r(mark).right&&nameInk.right<=r(brand).right+1&&hit(brand),
     settings:compact?[about,language,theme,account].every(e=>!visible(e))&&visible(menu)&&hit(menu):[about,feedback,language,theme,account].every(e=>visible(e)&&hit(e)),
     destinations:tabs.map(t=>t.textContent.trim()),
     navLayout:tabs.length===3&&tabs.every(e=>visible(e)&&hit(e))&&boxes.every((b,i)=>i===0||b.left>=boxes[i-1].right-1)&&
       (compact?getComputedStyle(nav).position==='fixed'&&Math.abs(n.bottom-innerHeight)<=1&&Math.abs(n.width-document.documentElement.clientWidth)<=1&&boxes.every(b=>b.height>=44&&Math.abs(b.width-boxes[0].width)<=1)&&tabs.every(e=>visible(e.querySelector('svg'))):
         row.contains(nav)&&centered(n,r(row))&&tabs.every(e=>!visible(e.querySelector('svg')))),
     selected:tabs.filter(e=>e.hasAttribute('aria-current')).map(e=>e.textContent),
     labelMatches:label.textContent===mode.selectedOptions[0].textContent,
     labelFits:ink.left>=face.left&&ink.right<=c.left&&c.right<=face.right,
     compactChevron:chevronGap>=3&&chevronGap<=7&&centered(c,face),chevronGap,
     centeredFace:Math.abs((ink.left+c.right)/2-(face.left+face.right)/2)<=1,
     nativeHit:hit(mode,ink)&&hit(mode,c)&&getComputedStyle(mode).opacity==='0',
     widths:[document.documentElement.scrollWidth,document.documentElement.clientWidth,innerWidth,visualViewport?.width],
     withinViewport:document.documentElement.scrollWidth<=innerWidth+1};
   });
   for(const key of ['boxesOK','brand','settings','navLayout','labelMatches','labelFits','compactChevron','centeredFace','nativeHit','withinViewport'])
    assert.ok(geometry[key],engine+' '+width+' '+theme+' '+mode+' '+key+' '+JSON.stringify(geometry));
   assert.deepEqual(geometry.destinations,['Market','Jobs','My Jobs']);
   assert.deepEqual(geometry.selected,['Market'],'exactly one active destination');
   console.log('MASTHEAD_GEOMETRY '+JSON.stringify({engine,width,theme,isGuest,mode,...geometry}));
   // Capture before clicking any other element; the select is still focused.
   await page.locator('.nj-brand-row').screenshot({path:resolve(output,engine+'-'+width+'-'+theme+(isGuest?'-guest':'')+'-'+mode+'.png')});
   await assertBorderless('focused after screenshot '+mode,true);
   assert.equal(await page.evaluate(()=>localStorage.getItem('next-journey-employer-mode')),mode);
   assert.equal(await page.evaluate(()=>window.scrollY),0,'switching mode at the masthead must not scroll the page');
   if(!isGuest){
    // Exercise the region filter independently of the visible-header motion
    // test; DOM clicks preserve scroll rather than Playwright auto-scrolling.
    await page.evaluate(()=>document.querySelector('#regions .seg[data-region="CN"]').click());
    await page.waitForFunction(()=>activeRegion==='CN');
    assert.ok(await page.evaluate(()=>listRuntime.view.rows.every(i=>listRuntime.meta[i].region==='CN')));
    await page.evaluate(()=>document.querySelector('#regions .seg[data-region="all"]').click());
    await page.waitForFunction(()=>activeRegion==='all');
    await page.evaluate(async()=>{window.scrollTo({top:0,left:0,behavior:'instant'});await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
   }
  }
  // Use the visible disclosure and menu commands; hidden desktop controls
  // are not substitutes for a reachable mobile entry point, guest or member.
  if(await page.evaluate(()=>matchMedia('(max-width:760px)').matches)){
   const menu=page.locator('.njw-site-menu'),summary=menu.locator('summary');
   async function openMenu(){await summary.click();assert.equal(await menu.evaluate(e=>e.open),true);}
   await openMenu();
   for(const label of ['About','Feedback',isGuest?'Sign in':'Account & settings','English','Switch theme'])
    assert.ok(await menu.getByText(label,{exact:true}).isVisible(),label);
   const locale=await page.locator('html').getAttribute('lang');
   await menu.getByRole('button',{name:'English',exact:true}).click();
   await page.waitForFunction(l=>document.documentElement.lang!==l,locale);
   await openMenu();await menu.getByRole('button',{name:'简体中文',exact:true}).click();
   await page.waitForFunction(l=>document.documentElement.lang===l,locale);
   for(const target of [theme==='dark'?'light':'dark',theme]){
    await openMenu();await menu.getByRole('button',{name:'Switch theme',exact:true}).click();
    await page.waitForFunction(t=>document.documentElement.dataset.theme===t,target);
   }
   if(!isGuest){
    await openMenu();await menu.getByRole('button',{name:'Account & settings',exact:true}).click();
    const panel=page.locator('dialog.njw-settings-sheet[open]');assert.ok(await panel.isVisible(),'member settings dialog opens from actual phone menu');
    // Language and theme live in the phone menu only; the account sheet holds account content.
    assert.equal(await panel.getByRole('button',{name:/Language|Theme|语言|主题/}).count(),0,'account sheet has no second language or theme control');
    const bounds=await panel.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1&&bounds.y>=0&&bounds.y<900,'account panel stays on screen');
    await page.keyboard.press('Escape');
   }
   assert.equal(navigations,0,'settings should not navigate');
  }
  // Three consecutive changes in one task exercise the same document and latest scope.
  await page.evaluate(()=>{EmployerMode.set('direct');EmployerMode.set('agency');EmployerMode.set('direct');});await wait('direct');
  assert.equal(navigations,0);assert.equal(indexRequests,initialFetches,'mode switches must reuse one master snapshot');
  assert.equal(await page.locator('.nj-mode-label').textContent(),'Direct mode');
  await page.reload();await wait('direct');
  assert.equal(await page.locator('.nj-mode-label').textContent(),'Direct mode');
  assert.deepEqual(errors,[]);
  await context.close();
 }
}finally{await browser.close();}
}

}finally{await new Promise(resolve=>denyProxy.close(resolve));}
