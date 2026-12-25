// Audit the real packed UI against decisions 01–06 of the db43999 review.
// node scripts/capture_market_decisions.cjs REPO FIXTURE_INDEX OUTPUT chromium|webkit
// Set REVIEW_ASSET_ROOT for an already-built pack. No account, outbound traffic or writes to services.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createServer}=require('node:http'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const [repo,fixture,output,engine='chromium']=process.argv.slice(2);
if(!repo||!fixture||!output)throw Error('REPO FIXTURE_INDEX OUTPUT [chromium|webkit]');
const root=path.resolve(repo),out=path.resolve(output),pw=require('playwright'),mod=p=>import(pathToFileURL(path.join(root,p)));
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.woff2':'font/woff2','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};
const sha=s=>createHash('sha256').update(s).digest('hex'),base='https://next-journey-review.test',privatePath=/^\/(jobs-index\.json|jobs-version\.json|jobs-details\.json|jobs\.json|jd-parts\/|account-sync\.js|auth\/preferences|assets\/maps\/cn-cities\.json)/;
(async()=>{
 const {buildPublicAssets}=await mod('scripts/public_assets.mjs'),{previewData,publicPreviewPayload}=await mod('scripts/guest_preview.mjs'),{windows}=await mod('scripts/breadth_windows.mjs'),{accountGate}=await mod('account-auth.mjs');
 const assets=path.resolve(process.env.REVIEW_ASSET_ROOT||root+'/public-assets');if(!process.env.REVIEW_ASSET_ROOT)buildPublicAssets(root);fs.mkdirSync(out,{recursive:true});
 const index=JSON.parse(fs.readFileSync(fixture)),fixed=Date.parse(index.updatedAt),cache=path.join(out,'local-fixture-'+sha(index.dataVersion+fixed+fs.readFileSync(root+'/scripts/guest_preview.mjs')+fs.readFileSync(root+'/scripts/breadth_windows.mjs')).slice(0,20)+'.json'),cacheData=fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache)):{preview:publicPreviewPayload(previewData(index,{},fixed),index,fixed),breadth:windows(index)}, {preview,breadth}=cacheData,html=fs.readFileSync(assets+'/index.html','utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
 if(!fs.existsSync(cache)){const temp=cache+'.'+process.pid;fs.writeFileSync(temp,JSON.stringify(cacheData));fs.renameSync(temp,cache);}
 const pack=Object.fromEntries(['porcelain.css','workspace.js','top30-layout.js','cn-city-map.js','market-width.js','index.html'].map(f=>[f,sha(fs.readFileSync(assets+'/'+f))]));
 const report={engine,sourceDataVersion:index.dataVersion,asOf:index.updatedAt,pack,scenarios:[],frames:[]};
 const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}}),serve=async p=>{if(p==='/index.html')return new Response(html,{headers:{'content-type':'text/html'}});if(p==='/preview-index.json')return json(preview);if(p==='/breadth.json')return json(breadth);
 const file=path.resolve(assets,'.'+decodeURIComponent(p));return file.startsWith(assets+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile()?new Response(fs.readFileSync(file),{headers:{'content-type':mime[path.extname(file)]||'application/octet-stream'}}):new Response('',{status:404});};
 const env={AUTH_ENABLED:'true',AUTH_ORIGIN:base,GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture-only',AUTH_DB:{prepare(){throw Error('Anonymous request must not query a session database');}},ASSETS:{fetch:r=>serve(new URL(r.url).pathname)}};
 const proxy=createServer((_,res)=>{res.writeHead(403);res.end()});proxy.on('connect',(_,sock)=>sock.destroy());await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
 let browser;
 try{console.log('PACK',pack);browser=await pw[engine].launch({headless:true,proxy:{server:'http://127.0.0.1:'+proxy.address().port},...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 for(const width of (process.env.REVIEW_WIDTHS||'390,1440').split(',').map(Number))for(const mode of (process.env.REVIEW_MODES||'guest,member').split(',')){
 const guest=mode==='guest',phone=width<=720,height=phone?844:960,letter=phone?'m':'d',errors=[],access=[];
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'en-US',timezoneId:'Asia/Shanghai',colorScheme:'light',hasTouch:phone,isMobile:phone,reducedMotion:'reduce',serviceWorkers:'block'});
 let id=engine+'-'+width+'-'+mode;
 try{
 await ctx.addInitScript(fixed=>{localStorage.setItem('theme','light');localStorage.setItem('nj-language','en');const D=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};},fixed);
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url()),p=u.pathname,req=r.request(),send=async a=>r.fulfill({status:a.status,headers:Object.fromEntries(a.headers),body:Buffer.from(await a.arrayBuffer())});
 if(u.origin!==base){const cb=u.searchParams.get('jsonpCallback');return cb?r.fulfill({contentType:'text/javascript',body:cb+'({site_pv:1})'}):r.fulfill({contentType:'application/json',body:'[]',headers:{'access-control-allow-origin':'*'}});}
 access.push(p);if(req.method()!=='GET')return r.fulfill({status:403,body:'Fixture prohibits writes'});
 if(guest){const gated=await accountGate(new Request(req.url(),{headers:await req.allHeaders()}),env);return send(gated.response);}
 if(p==='/')return r.fulfill({contentType:'text/html',body:html.replace('<html ','<html data-auth-state="authenticated" ')});
 if(p==='/auth/session')return send(json({enabled:true,user:{id:'market-review',name:'Demo account'},csrf:'local-fixture'}));if(p==='/auth/preferences')return send(json({userId:'market-review',entries:[],cursor:0,more:false}));if(p==='/auth/providers')return send(json({enabled:true,providers:['google']}));if(p==='/jobs-index.json')return send(json(index));if(p==='/jobs-version.json')return send(json({dataVersion:index.dataVersion}));return send(await serve(p));});
 const page=await ctx.newPage();page.setDefaultTimeout(90000);page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&window.NJWRoute&&document.querySelector('#roles .njw-help')&&document.querySelector('#jobs')._jobView?.rows?.length);await page.evaluate(()=>document.fonts.ready);
 const appearance=async(lang,theme)=>{
    await page.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});
    await page.evaluate(({lang,theme})=>{if(!document.documentElement.lang.startsWith(lang))document.querySelector('#language').click();if((document.documentElement.dataset.theme||'light')!==theme)document.querySelector('#themeToggle').click();},{lang,theme});
    await page.waitForFunction(({lang,theme})=>document.documentElement.lang.startsWith(lang)&&(document.documentElement.dataset.theme||'light')===theme,{lang,theme});
 };
 const combinations=process.env.REVIEW_CASES==='canonical'?[['en','light']]:process.env.REVIEW_CASES==='alternates'?[['zh','dark'],['zh','light'],['en','dark']]:[['en','light'],['zh','dark'],['zh','light'],['en','dark']];
 let firstState=true;
 for(const [lang,theme] of combinations){
 const zh=lang==='zh',primary=lang==='en'&&theme==='light';id=[engine,width,mode,lang,theme].join('-');const result={id,assertions:[],frames:[]};console.log('START',id);
 await appearance(lang,theme);await page.locator('.njw-destinations a[href="#market"]').click();
 if(!guest&&!firstState){await page.locator('#marketViews [data-market-view="overview"]').click();}
 const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const top=()=>page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));const anchor=async(sel,offset=0)=>{await page.locator(sel).evaluate((e,offset)=>{const nav=document.querySelector('#marketViews'),header=parseFloat(getComputedStyle(nav).getPropertyValue('--njw-global-header-height'))||0;scrollTo({top:Math.max(0,e.getBoundingClientRect().top+scrollY-nav.offsetHeight-header-offset),behavior:'instant'});},offset);await settle();};
 const frame=async(key,canonical=primary)=>{await page.mouse.move(0,0);await settle();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(overflow<=1,id+' '+key+' overflow '+overflow);
 if(canonical){const actual=await page.evaluate(()=>({lang:document.documentElement.lang.split('-')[0],theme:document.documentElement.dataset.theme||'light'}));const file=[engine,width,actual.lang,actual.theme,key].join('-')+'.png';await page.screenshot({path:path.join(out,file),animations:'disabled'});report.frames.push({key,file,id,...actual,viewport:[width,height],sha256:sha(fs.readFileSync(path.join(out,file)))});result.frames.push(key);} };
 const check=(v,msg)=>{assert.ok(v,id+' '+msg);result.assertions.push(msg);};
 const nav=async k=>{await page.locator('#marketViews [data-market-view="'+k+'"]').click();await page.waitForFunction(k=>document.querySelector('#marketCharts .analytics-card').dataset.marketView===k,k);await settle();};
 const roleNav=async()=>{await page.locator('.njw-destinations a[href="#roles"]').click();await page.waitForFunction(()=>document.body.dataset.njwRoute==='roles');await top();await settle();};
 const label=zh?'语法':'Tips';check((await page.locator('.njw-find .njw-help').textContent())===label,'visible labelled market search guide');check(await page.locator('.njw-find').evaluate(e=>getComputedStyle(e).borderTopWidth==='0px'),'hero without heavy outline');
 check(await page.locator('.nj-market-statement span').evaluateAll(sp=>sp.length===3&&getComputedStyle(sp.at(-1)).fontStyle==='italic'),'three complete brand lines with italic last line');check((await page.locator('html').getAttribute('lang')).startsWith(lang),'requested locale');
 if(guest){
 await top();await frame(letter+'home');if(zh&&theme==='dark')await frame(letter+'zmarket',true);
 for(const key of ['top','city','notes']){await page.locator('#marketViews [data-market-view="'+key+'"]').click();const modal=page.locator('dialog.auth-modal[open]');await modal.waitFor();check((await page.locator('#marketCharts .analytics-card').getAttribute('data-market-view'))==='overview','guest '+key+' cannot change view');await modal.locator('.auth-modal-close').click();await modal.waitFor({state:'hidden'});}
 await roleNav();const scope=page.locator('.njw-sample');await scope.waitFor();check(await page.locator('#roles .search .njw-help').innerText()===label,'visible labelled guest jobs guide');
 const direct=await page.evaluate(()=>EmployerMode.current()),activeJobs=index.jobs.filter(j=>(direct==='direct'?j.employerType==='direct_employer':direct==='agency'?j.employerType!=='direct_employer':true));
 const checkScope=async region=>{const count=await page.evaluate(()=>listRuntime.view.rows.length),expected=activeJobs.filter(j=>j.jobStatus!=='expired'&&['CN','HK','SG'].includes(j.location)&&(region==='all'||j.location===region)).length;const first=await scope.locator('strong').innerText(),rest=await scope.locator('span').innerText();check(Number(first.match(/\d+/)[0])===count&&count<=12,'sample bounded '+region);check(rest.includes(expected.toLocaleString(lang)),region+' full market denominator '+expected);check(await scope.evaluate(e=>e.nextElementSibling.classList.contains('njw-guest-result-actions')),'scope precedes Reset');return rest;};
 await page.locator('#regions [data-region="all"]').click();await settle();await checkScope('all');await frame(letter+'guest');for(const region of ['CN','HK','SG']){await page.locator('#regions [data-region="'+region+'"]').click();await settle();const old=await checkScope(region);if(region==='CN')await frame(letter+'cn');if(region==='CN'){const val=await page.locator('#company').evaluate(n=>[...n.options].find(o=>o.value!=='all')?.value);if(val){await page.locator('#company').evaluate((n,v)=>{n.value=v;n.dispatchEvent(new Event('change',{bubbles:true}));},val);await settle();check((await scope.locator('span').innerText())===old,'sample-only institution filter preserves market denominator');await page.locator('#company').evaluate(n=>{n.value='all';n.dispatchEvent(new Event('change',{bubbles:true}));});}}}
 check(!access.some(p=>privatePath.test(p)),'no member dataset or map atlas requested');
 if(primary&&process.env.REVIEW_CASES==='canonical'){await page.locator('.njw-destinations a[href="#market"]').click();await appearance('zh','dark');await top();await frame(letter+'zmarket',true);await appearance('en','light');}
 }else{
 await roleNav();check(await page.locator('#roles .search .njw-help').innerText()===label,'visible labelled member jobs guide');await frame(letter+'jobs');await page.locator('#search').fill('risk analyst');await page.waitForFunction(()=>document.querySelector('#roles .search .njw-clear-input')?.hidden===false);
 check(await page.locator('#roles .search .njw-help').innerText()===label&&await page.locator('#roles .search .njw-help').isVisible(),'Tips remains readable while a keyword is active');await page.locator('#roles .search .njw-clear-input').click();
 await page.locator('.njw-destinations a[href="#market"]').click();await nav('overview');await anchor(phone?'.ac-col-market':'#marketCharts');
 const latest=await page.locator('#marketWidthDate').getAttribute('aria-label');check(/^\d{4}-\d\d-\d\d$/.test(latest),'browsable latest day '+latest);for(const [n,key] of [[1,'breadth'],[7,'week'],[30,null]]){await page.locator('[data-span="'+n+'"]').click();check((await page.locator('#marketWidthDate').getAttribute('aria-label'))===latest,'unchanged cutoff '+n+'D');if(key)await frame(letter+key);}
 await nav('notes');await anchor('[data-market-panel=notes]');await frame(letter+'notes');
 await nav('top');await page.locator('#top50 .rank-ledger').waitFor({state:'attached'});await anchor('.ac-col-top50');if(!firstState)await page.locator('[data-rank-view="'+(phone?'table':'chart')+'"]').click();check(await page.locator('#top50').getAttribute('data-view')===(phone?'table':'chart'),(firstState?'original default ':'responsive view ')+(phone?'table':'chart'));await frame(letter+'top');
 await page.locator('[data-rank-view=chart]').click();const word=await page.locator('#top50ScopeDek').innerText();check((zh?/虚线/:/dashed line/).test(word)&&!(zh?/气泡大小/:/bubble size/i).test(word),'equal-age diagonal explained without duplicate bubble-size copy');check(await page.locator('#top50Legend .top50-legend-size').isVisible(),'bubble size legend present');
 await page.locator('[data-rank-view=table]').click();const tableGuide=await page.locator('#top50ScopeDek').innerText();check((phone?(zh?/轻触/:/Tap a name/):(zh?/列标题|排序/:/Sort by any column/)).test(tableGuide),'table-specific instructions');const rows=page.locator('.rank-ledger tbody tr');check(await rows.count()===30,'all 30 institutions');check(await rows.evaluateAll(rs=>rs.every(r=>r.querySelectorAll('td[data-key=name] > button').length===1)),'one institution name per row');if(phone){await rows.first().locator('.rank-mobile-name').click();check(await rows.first().locator('.rank-mobile-facts').isVisible(),'expanded row shows listing ages and roles');await frame('mexpand');await page.locator('.rank-mobile-sort').selectOption('mean:1');}else{await frame('drank');const th=page.locator('.rank-ledger thead [data-key=mean]');if(await th.getAttribute('aria-sort')!=='ascending')await th.locator('button').click();}const days=await rows.locator('td[data-key=mean]').allTextContents();check(days.every((x,i)=>!i||Number(x)>=Number(days[i-1])),'sort all 30 rows by mean age');
 await nav('city');await page.locator('.cn-map-svg').waitFor();await page.locator('.cn-map-rank[data-city-id="310000"]').focus();await page.waitForFunction(()=>document.querySelector('#cnCityMap').dataset.selectedCity==='310000');await page.evaluate(()=>document.activeElement?.blur());await anchor('.ac-col-cn-map',phone?18:26);
 const meta=page.locator('.cn-map-summary-meta'),raw=(await meta.locator('.cn-map-share-ratio').innerText()).replaceAll(',','').match(/\d+/g).map(Number),numbers=zh?raw.reverse():raw,share=await meta.evaluate(e=>parseFloat(e.style.getPropertyValue('--mapped-share')));
 check(numbers[0]>0&&numbers[1]>=numbers[0]&&Math.abs(share-100*numbers[0]/numbers[1])<.1,'mapped city numerator, denominator and proportional bar '+numbers.slice(0,2).join('/'));
 check(Math.abs(parseFloat(await meta.locator('.cn-map-share-pct').innerText())-share)<=.051,'city percentage agrees with underlying counts');
 check(await page.locator('.cn-map-visit').evaluate(e=>!['transparent','rgba(0, 0, 0, 0)'].includes(getComputedStyle(e).backgroundColor)),'blue Jobs action is distinct from mainland data bar');
 await frame(letter+'city');
 check(await page.locator('.cn-map-zoom-svg').count()===3,'all three regional map panels');check(await page.locator('.cn-map-zoom-svg').evaluateAll(es=>es.every(e=>e.querySelector('path')&&e.getBoundingClientRect().width>100)),'all three regional geographies laid out');await anchor('.cn-map-zooms');await frame(letter+'zooms');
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
  const checkMap=(s,tag)=>{
   assert.equal(s.language,lang==='zh'?'zh-CN':'en',tag+' language');
   assert.equal(s.theme,theme,tag+' theme');assert.ok(s.overflow<=1,tag+' document overflow');
   assert.equal(s.panels.length,3);
   if(width>=960)assert.ok(Math.abs(s.panels[0].rect.w/s.panels[1].rect.w-1.6)<.03,tag+' regional layout ratio');
   if(phone)assert.ok(s.panels.every(p=>Math.abs(p.rect.w-s.row.w)<1),tag+' full width panels, not clipped carousel');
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
  const initial=await measure();checkMap(initial,id);result.regions=initial.panels.map(p=>({caption:p.caption,labels:p.labels.length,clipped:p.clipped,overlaps:p.overlaps,cities:p.circles.length}));
  if(primary){for(const [i,fig] of (await page.locator('.cn-map-zoom').all()).entries()){const file=[engine,width,lang,theme,'region'+(i+1)].join('-')+'.png';await fig.screenshot({path:path.join(out,file),animations:'disabled'});result.regions[i].file=file;}}
 }
 check(errors.length===0,'no browser page errors: '+errors.join(';'));report.scenarios.push(result);fs.writeFileSync(out+'/market-decisions-'+engine+'.json',JSON.stringify(report,null,2));console.log('PASS',id,result.assertions.length,result.frames.join(','));firstState=false;
 }
 }catch(e){const pg=ctx.pages()[0];if(pg)console.error('STATE',await pg.evaluate(()=>({route:document.body.dataset.njwRoute,ready:typeof renderReady!=='undefined'&&renderReady,view:document.querySelector('#jobs')?._jobView?.rows?.length,tab:document.querySelector('#marketViews')?.dataset.marketView,htmlLang:document.documentElement.lang,modals:[...document.querySelectorAll('dialog[open]')].map(x=>x.className),firstRows:[...document.querySelectorAll('#jobs .job')].length,body:document.body.innerText.slice(0,450)})).catch(()=>null),errors);if(pg)await pg.screenshot({path:out+'/'+id+'-FAILED.png'}).catch(()=>{});throw e}finally{await ctx.close();}
 }
 }finally{if(browser)await browser.close();await new Promise(r=>proxy.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
