// Capture the original review matrix, with real browser rendering and real
// application controls. Use a separate frozen canonical-data checkout if the
// live snapshot has advanced; never embed its records in an output document.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,existsSync,mkdirSync,statSync} from 'node:fs';
import {extname,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
import {windows} from './breadth_windows.mjs';
import {buildPublicAssets} from './public_assets.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const data=resolve(process.argv[2]||root),out=resolve(process.argv[3]||root+'/artifacts/review-core');mkdirSync(out,{recursive:true});
const index=JSON.parse(readFileSync(resolve(data,'jobs-index.json'))),breadth=existsSync(resolve(data,'breadth.json'))?JSON.parse(readFileSync(resolve(data,'breadth.json'))):windows(index);
const assets=resolve(process.env.REVIEW_ASSET_ROOT||root+'/public-assets');if(!process.env.REVIEW_ASSET_ROOT)buildPublicAssets(root);
const html=readFileSync(resolve(assets,'index.html'),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
const metrics={},screens={m:[390,844],d:[1440,960],n:[320,844],t:[740,844],e:[820,844],z:[390,844],p:[761,844],l:[721,844],u:[760,844]};
const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.woff2':'font/woff2','.json':'application/json','.png':'image/png'};
const engine=process.env.REVIEW_ENGINE||'chromium';
const binary=engine==='webkit'?process.env.WEBKIT_PATH:process.env.CHROMIUM_PATH;
// Serve large canonical files over an actual loopback connection, not CDP base64.
const requests=new Set(),entries=new Map();
const server=createServer(async(req,res)=>{
 let path=new URL(req.url,'http://localhost').pathname;requests.add(path);
 const respond=(content,type='application/json',status=200)=>{res.writeHead(status,{'content-type':type,'cache-control':'no-store'});res.end(Buffer.isBuffer(content)||typeof content==='string'?content:JSON.stringify(content));};
 if(path==='/')return respond(html.replace('<html lang="en">','<html lang="en" data-auth-state="authenticated">'),'text/html');
 if(path==='/auth/session')return respond({enabled:true,user:{id:'visual-fixture',name:'Review'},csrf:'test-only'});
 if(path==='/auth/preferences'){const chunks=[];for await(const b of req)chunks.push(b);const ops=chunks.length?(JSON.parse(Buffer.concat(chunks)).operations||[]):[];for(const op of ops)entries.set(op.id,{...op,revision:entries.size+1});return respond({userId:'visual-fixture',entries:[...entries.values()],cursor:entries.size,more:false,acknowledged:ops.map(x=>x.id)});}
 if(path==='/auth/providers')return respond({enabled:true,providers:['google']});
 if(path==='/breadth.json')return respond(breadth);
 const source=path==='/company-logos.json'||path==='/jobs-index.json'||path==='/jobs-version.json'||path.startsWith('/assets/company-logos/')?data:assets;
 const file=resolve(source,'.'+decodeURIComponent(path));return file.startsWith(source+'/')&&existsSync(file)&&statSync(file).isFile()?respond(readFileSync(file),mime[extname(file)]||'application/octet-stream'):respond({},'application/json',404);
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));const base='http://127.0.0.1:'+server.address().port;
const browser=await ({chromium,webkit})[engine].launch({headless:true,...(engine==='chromium'?{args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']} : {}),...(binary?{executablePath:binary}:{})});
async function capture(code){
 const guest=false,[width,height]=screens[code],zh=code==='z',mobile=width<=760;
 const context=await browser.newContext({viewport:{width,height},hasTouch:width<=820,isMobile:mobile,locale:zh?'zh-CN':'en-GB',timezoneId:'Asia/Shanghai',reducedMotion:'reduce',colorScheme:zh?'dark':'light',serviceWorkers:'block'});
 const errors=[],privateRequests=[];await context.addInitScript(zh=>{if(location.origin==='null')return;localStorage.setItem('nj-language',zh?'zh':'en');localStorage.setItem('theme',zh?'dark':'light');},zh);
 const page=await context.newPage();page.setDefaultTimeout(90000);page.setDefaultNavigationTimeout(120000);page.on('pageerror',e=>{console.log('pageerror',e.message);errors.push(e.message)});
 await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/,route=>{const u=new URL(route.request().url()),cb=u.searchParams.get('jsonpCallback');return cb?route.fulfill({contentType:'text/javascript',body:cb+'({site_pv:1})'}):route.fulfill({json:[]});});
 entries.clear();
 const shots={};
 const snap=async(id,selector)=>{
   await page.locator(selector).first().waitFor({state:'visible'});await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   const measure=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,route:document.body.dataset.njwRoute,updated:snapshotUpdatedAt,total:listRuntime.view.rows.length}));
   assert.ok(measure.overflow<=1,JSON.stringify({id,...measure}));shots[id]={...measure,width,height,engine,auth:'synthetic member',dataVersion:index.dataVersion};
   await page.screenshot({path:resolve(out,id+'.png'),animations:'disabled',timeout:30000});console.log(id,measure.total);
 };
 const search=async(q)=>{await page.locator('#search').fill(q);await page.waitForFunction(v=>!!document.querySelector('.njw-chip[data-filter-key=q]')===!!v&&(v===''||document.querySelector('.njw-chip[data-filter-key=q]').title===v),q);await page.locator('#search').blur()};
 const close=async()=>{const d=page.locator('dialog[open]').last(),b=d.locator('button.njw-close,button.job-sheet-close').first();await b.click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'))};
 const rect=async(sel)=>{const r=await page.locator(sel).first().boundingBox();assert.ok(r,sel+' not visible');return r};
 const title=()=>page.locator('#jobsHeading').evaluate(e=>[e.textContent,getComputedStyle(e).fontSize]);
 try{
   console.log('loading',code);await page.goto(base+'/',{waitUntil:'domcontentloaded'});console.log('DOM',code);await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&window.NJWRoute);console.log('ready',code);await page.evaluate(()=>document.fonts.ready);await page.locator('.njw-destinations a[href="#roles"]').click();await page.locator('#roles.njw-member-toolbar').waitFor();
   const h=await title();if(mobile||width===1440)assert.equal(h[1],mobile?'26px':'23px',code+' default heading');
   const first=page.locator('#jobs .job').first(),more=first.locator('.job-more-mobile'),actions=first.locator('.job-actions');
   assert.equal(await more.isVisible(),mobile,'more at '+width);
   if(mobile){const r=await more.boundingBox();assert.ok(r.width>=40&&r.height>=40,JSON.stringify({width,more:r}));assert.equal(await actions.isVisible(),false,'duplicate mobile actions');}
   const ids={m:'mj0',d:'dj0',n:'320',t:'740',e:'820',z:'mzjobs',l:'721',u:'760',p:'761'};await snap(ids[code],'#roles');if(code==='m')await snap('mjobs','#roles');
   if(code==='n'){const a=await rect('#roles .desk-total'),b=await rect('#roles .njw-result-total'),c=await rect('#activeOnlyToggle');assert.ok(b.y>=a.y+a.height-1&&c.y<(b.y+b.height),'320 count stack and centered scope');}
   if(mobile){await more.click();const sheet=page.locator('.job-action-sheet[open]');await sheet.waitFor();assert.equal(await sheet.locator('[data-original]').getAttribute('href'),await first.locator('.job-title').getAttribute('href'));if(code==='m')await snap('msheet','.job-action-sheet[open]');await close();assert.ok(await more.evaluate(e=>document.activeElement===e),'return focus to touch action trigger');}
   if(!['m','d'].includes(code))return;
   if(mobile){await page.locator('.njw-filter-entry').click();await snap('mfilters','.njw-modal[data-scene=filters]');const form=page.locator('.njw-modal[open]');assert.match(await form.innerText(),/Across searches & alerts/);assert.match(await form.locator('summary').innerText(),/Saved roles only/);await form.locator('.njw-exclusion').first().click();}
   else await page.locator('#kwToggle').click();
   await snap(code+'rules','dialog[data-scene=rules]');assert.match(await page.locator('.njw-example-rules').innerText(),/Internal Audit/);
   if(mobile){const d=page.locator('dialog[open]');await d.locator('.njw-rule-form input').fill('member-test-only');await d.locator('.njw-rule-form button').click();await d.getByText('Back to filters',{exact:true}).click();await d.getByText('Reset filters',{exact:true}).click();await d.locator('.njw-exclusion').first().click();assert.ok(await d.getByRole('button',{name:'Remove member-test-only'}).isVisible(),'temporary filter reset retains persistent keyword');await d.getByRole('button',{name:'Remove member-test-only'}).click();}
   await close();
   await page.locator('#roles .search .njw-help').click();await snap(code+'tips','dialog[data-scene=tips]');await page.locator('button.njw-example').filter({hasText:'risk analyst'}).first().click();await page.waitForFunction(()=>document.querySelector('#search').value==='risk analyst'&&document.querySelector('.njw-chip[data-filter-key=q]')?.title==='risk analyst');await page.locator('#search').blur();await snap(code+'typed','.njw-save-here');
   assert.deepEqual(await title(),h);assert.equal(await page.locator('.njw-query-reset:visible').count(),1);assert.equal(await page.locator('.njw-save-here:visible').count(),1);
   const chip=await rect('[data-filter-key=q]'),reset=await rect('.njw-query-reset'),save=await rect('.njw-save-here');
   assert.ok(Math.abs(chip.y+chip.height/2-reset.y-reset.height/2)<2&&Math.abs(save.y+save.height/2-reset.y-reset.height/2)<2,JSON.stringify({chip,reset,save}));
   await page.locator('#activeOnlyToggle').click();await page.waitForFunction(()=>document.querySelector('#activeOnlyToggle').getAttribute('aria-pressed')==='true');await page.locator('[data-filter-key=q]').click();assert.ok(await page.locator('[data-filter-key=activeOnly]').isVisible(),'clear only keyword');await page.locator('.njw-query-reset').click();
   await search('title:"risk analyst" city:"Xiamen"');await page.locator('#empty.show').waitFor();await snap(code+'empty','#empty.show');assert.ok(await page.locator('.empty-reset').last().isVisible());await search('');
   if(mobile){await page.locator('.njw-filter-entry').click();const d=page.locator('dialog[open]');await d.locator('select').nth(1).selectOption('HSBC');await d.locator('footer .njw-primary').click();}
   else await page.locator('#company').selectOption('HSBC');
   await page.locator('[data-filter-key=company]').waitFor();await snap(code+'firm',mobile?'.njw-company-line':'#coPanel.on');
   const institution=await page.evaluate(()=>listRuntime.meta.filter(m=>m.comp==='HSBC'&&m.status==='active').length);
   assert.equal(Number((await page.locator('#coCount').textContent()).replaceAll(',','')),institution);if(mobile){assert.match(await page.locator('.njw-firm-insight').innerText(),new RegExp('^'+institution.toLocaleString('en-US')+' active'));await page.locator('.njw-firm-insight').click();await snap('minsight','dialog.njw-company-detail #coPanel.on');}
   const week=await page.evaluate(()=>{const end=JobDates.key(snapshotUpdatedAt),from=JobDates.addDays(end,-6),within=x=>{const k=JobDates.key(x);return k>=from&&k<=end},rows=listRuntime.meta.filter(x=>x.comp==='HSBC');return {posted:rows.filter(x=>within(x.coData.postingDate||x.coData.date)).length,fresh:rows.filter(x=>x.status==='active'&&within(x.coData.date)).length,range:[JobDates.shortDay(from),JobDates.shortDay(end)]}});
   assert.equal(await page.locator('#coFresh').textContent(),String(week.posted));assert.equal(await page.locator('.njw-firm-recent b').textContent(),week.fresh.toLocaleString('en-US'));for(const day of week.range)assert.ok((await page.locator('.njw-firm-caption').textContent()).includes(day));
   await page.locator('.njw-firm-recent').click();await page.waitForFunction(()=>document.querySelector('#age').value==='0-6');assert.equal(await page.evaluate(()=>listRuntime.view.rows.length),week.fresh);
   await page.locator('[data-filter-key=age]').click();await page.locator('[data-filter-key=activeOnly]').click();await search('risk analyst');if(mobile){assert.match(await page.locator('.njw-firm-insight').innerText(),new RegExp('^'+institution.toLocaleString('en-US')+' active'));assert.ok(await page.evaluate(()=>listRuntime.view.rows.length)<institution);}
   await page.locator('.njw-query-reset').click();
   // Select an older same-day posting from this snapshot. The first virtual
   // window changes after every publication, even if the role is still active.
   const sample=await page.evaluate(()=>{
     for(const i of listRuntime.view.rows){
       const row=listRuntime.meta[i];
       if(row.status!=='active'||!/^ln:\d+$/.test(row.id))continue;
       const entries=scopeHistoryUi.entries(row.id);
       if(entries.length<2||jobId(entries[0].link)===row.id)continue;
       const current=entries.find(j=>jobId(j.link)===row.id);
       const day=j=>JobDates.key(j.pushTime||j.firstSeen);
       if(current&&day(current)&&day(current)===day(entries[0])&&!/["\\]/.test(current.title)&&current.title.length<=160)
         return {id:row.id,title:current.title,href:new URL(safeJobLink(current.link),location.href).href};
     }
   });
   assert.ok(sample,'expected distinct same-day listings in the review snapshot');
   const {id}=sample;
   await search('title:"'+sample.title+'"');
   const card=page.locator('#jobs .job[data-id="'+id+'"]');await card.waitFor();
   assert.equal(await card.locator('.job-title').evaluate(a=>a.href),sample.href);
   if(mobile){await card.locator('.job-more-mobile').click();await page.locator('.job-action-sheet[open] [data-action=history]').click();}
   else await card.locator('.job-history-toggle').click();
   await snap(code+'hist','.job-history-item[aria-current=true]');const current=page.locator('.job-history-item[aria-current=true]');assert.equal(await current.count(),1);assert.equal(await current.getAttribute('data-history-id'),id);
   const links=await page.locator('.job-history-item .job-history-link').evaluateAll(nodes=>nodes.map(n=>n.href));assert.ok(links.length>=2);assert.equal(new Set(links).size,links.length);assert.ok(!/This post|Latest record/i.test(await page.locator('.job-history-list').innerText()));
   // Save the older of the two same-day postings, not the canonical group owner.
   if(mobile){await page.locator('.job-action-sheet[open] [data-action=favorite]').click();await close();}
   else{await card.locator('.job-history-toggle').click();await card.hover();await card.locator('.star').click();}
   await page.locator('.njw-destinations').getByRole('button',{name:'My Jobs',exact:true}).click();
   const saved=page.locator('.njw-saved-row[data-id="'+id+'"]');
   if(mobile){
     await saved.locator('.njw-role-more summary').click();
     await saved.getByRole('button',{name:'Role history',exact:true}).click();
   }else await saved.locator('.njw-personal-history-button').click();
   const own=page.locator('.njw-personal-history li[aria-current=true]');
   assert.equal(await own.count(),1);assert.equal(await own.locator('a').evaluate(a=>a.href),sample.href);
   const savedLinks=await page.locator('.njw-personal-history li a').evaluateAll(as=>as.map(a=>a.href));assert.deepEqual(savedLinks,links);

 }catch(e){console.log('diag',e.message,code,[...requests].slice(-30),await page.evaluate(()=>({auth:document.documentElement.dataset.authState,ready:typeof renderReady==='undefined'?null:renderReady,route:!!window.NJWRoute,jobs:document.querySelector('#jobs')?.textContent?.slice(0,200),loaded:typeof loadedJobs==='undefined'?null:loadedJobs?.length})).catch(()=>null));throw e;}finally{Object.assign(metrics,shots);writeFileSync(resolve(out,'metrics-'+code+'.json'),JSON.stringify(shots,null,2));await context.close();assert.deepEqual(errors,[]);assert.deepEqual(privateRequests,[]);}
}
const codes=(process.env.REVIEW_SCREENS||Object.keys(screens).join(',')).split(',');
try{for(const code of codes)await capture(code);}finally{await browser.close();server.close();}
