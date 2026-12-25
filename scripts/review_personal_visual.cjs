/* Reproducible, source-image keyed visual audit #18–27.
 * From the candidate checkout:
 *   CHROME_EXECUTABLE=/path/to/chrome node scripts/review_personal_visual.cjs \
 *     --snapshot /path/to/34e2e65 --output /tmp/review-en --lang en --theme light
 *   Add --journey-only to check #25 alone; PERSONAL_BROWSER=webkit selects WebKit.
 *   Repeat with --lang zh --theme dark. Optional --baseline for the
 *   previous implementation (dialog-based My Jobs). All requests are local
 *   fixtures, including a demo account; no production sign-in or writes.
 */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),engines=require('playwright-core');
const args=process.argv.slice(2),arg=(key,fallback)=>{const i=args.indexOf('--'+key);return i>=0?args[i+1]:fallback;};
const root=process.cwd(),snapshot=path.resolve(arg('snapshot',root)),out=path.resolve(arg('output','artifacts/personal-review'));
const language=arg('lang','en'),theme=arg('theme','light'),baseline=args.includes('--baseline');fs.mkdirSync(out,{recursive:true});
const index=JSON.parse(fs.readFileSync(path.join(snapshot,'jobs-index.json'))),jobs=index.jobs;
const stableId=j=>'ln:'+j.link.split(/[?#]/)[0].match(/\d{7,}/g).at(-1);
const exactRoles=[
 ['AVP, CL, FrontEnd Eng, WRB Tech','渣打环球商业服务有限公司'],
 ['Senior Manager, Regulatory Compliance Coverage','渣打环球商业服务有限公司'],
 ['Business Manager (12-month Fixed Term Contract)','Nomura'],
 ['SVP, Head of Custody and Securities Services Operations','China Construction Bank (Asia)'],
 ['Tokenization Engineer — Digital Asset Infrastructure','Alpha Access Limited'],
 ['ALYST, Specialist, Equity Capital Markets - Structuring & Execution, DBS Asia Capital, Global Financial Markets','DBS Bank']
];
const chosen=exactRoles.map(([title,company])=>jobs.filter(j=>j.title===title&&j.company===company&&j.jobStatus==='active').sort((a,b)=>String(b.pushTime||b.firstSeen).localeCompare(String(a.pushTime||a.firstSeen)))[0]);
const journeyOnly=args.includes('--journey-only'),engine=process.env.PERSONAL_BROWSER||'chromium';
assert.ok(['chromium','webkit'].includes(engine));
if(!journeyOnly)assert.equal(chosen.filter(Boolean).length,6,'review saved-role source is missing');
const keys=[],manifest=[];
(async()=>{
 const assets=baseline?root:path.resolve(process.env.REVIEW_ASSET_ROOT||path.join(root,'public-assets'));
 if(!baseline&&!process.env.REVIEW_ASSET_ROOT){const {buildPublicAssets}=await import(pathToFileURL(path.join(root,'scripts/public_assets.mjs')));buildPublicAssets(root);}
 const shardRoot=fs.mkdtempSync(path.join(os.tmpdir(),'personal-review-jd-'));
 const {buildJdShards}=await import(pathToFileURL(path.join(snapshot,'scripts/build_jd_shards.mjs')));
 buildJdShards(path.join(snapshot,'jobs-details.json'),path.join(shardRoot,'jd-parts'));
 const {previewData,publicPreviewPayload}=await import(pathToFileURL(path.join(snapshot,'scripts/guest_preview.mjs')));
 const snapshotTime=Date.parse(index.updatedAt)||Date.now(),publicIndex=publicPreviewPayload(previewData(index,{},snapshotTime),index,snapshotTime);
 const browser=await engines[engine].launch(engine==='chromium'?{...process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{},args:['--no-sandbox']}:{});
 try{
  for(const [device,width,height] of [['m',390,844],['d',1440,960]]){
   async function setup(guest=false){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:device==='m'});
    const errors=[],requests=[],entries=new Map();let revision=0;page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),key=url.pathname.slice(1)||'index.html';if(url.hostname!=='localhost')return route.abort();requests.push(key);
      const send=json=>route.fulfill({json});
      if(key==='auth/session')return guest?route.fulfill({status:401,json:{error:'sign_in_required'}}):send({enabled:true,user:{id:'fixture',name:'Demo'},csrf:'fixture'});
      if(key==='auth/providers')return send({enabled:true,providers:['google']});
      if(key==='auth/preferences'){
        if(guest)return route.fulfill({status:401});if(req.method()==='GET')return send({userId:'fixture',cursor:revision,entries:[...entries.values()]});
        const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.kind+'\0'+op.item,{...op,revision:++revision});return send({userId:'fixture',acknowledged:ops.map(op=>op.id)});
      }
      if(key==='api/public-preview')return send(publicIndex);
      if(key==='jobs-index.json'||key==='jobs-version.json'||key.startsWith('jd-parts/')){
        if(guest)return route.fulfill({status:401});
        if(key==='jobs-version.json')return send({dataVersion:index.dataVersion});
        if(key==='jobs-index.json')return send(index);
        const file=path.join(shardRoot,key);if(fs.existsSync(file))return route.fulfill({path:file});return route.fulfill({status:404});
      }
      if(key==='login')return route.fulfill({path:path.join(root,'login.html')});
      if(key==='index.html'&&guest){const html=fs.readFileSync(path.join(assets,key),'utf8').replace('<html ','<html data-auth-state="guest" ').replace(/<script src="\/guest-resume[^<]*<\/script>/,'').replace('</head>','<link rel="stylesheet" href="/auth-guest.css?v=2"></head>');return route.fulfill({contentType:'text/html',body:html});}
      if(key.startsWith('api/'))return send([]);
      let file=path.join(assets,key);if(!fs.existsSync(file)&&key.startsWith('assets/'))file=path.join(snapshot,key);if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});return route.fulfill({status:404});
    });
    await page.addInitScript(({language,theme})=>{localStorage.setItem('nj-language',language==='zh'?'zh':'en');localStorage.setItem('theme',theme)},{language,theme});
    await page.goto('http://localhost/'+(guest?'#roles':''));
    if(guest)await page.waitForFunction(()=>!!window.AuthGuest?.openMyJobs&&document.querySelector('#jobs .job'));
    else await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.JobApplications?.workspaceSummary&&typeof AccountPreferences!=='undefined');
    const one=s=>page.locator(s).first(),tab=k=>one('.njw-sections [data-key="'+k+'"]').click(),show=()=>page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));
    const route=async name=>{await page.evaluate(({name,baseline})=>{if(!baseline&&window.NJWRoute)window.NJWRoute.show(name);else if(name==='roles')visitRoles();else window.scrollTo(0,0)},{name,baseline});};
    const close=async()=>{const dialog=page.locator('dialog[open]').last();if(await dialog.count()){const btn=dialog.locator('.njw-close,.ap-close,.auth-modal-close').first();if(await btn.count())await btn.click();else await page.keyboard.press('Escape');}};
    async function shot(scene){
      const key='a'+device+scene;assert.ok(!keys.includes(key),'duplicate reference '+key);
      await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);
      const bounds=await page.evaluate(()=>({w:innerWidth,h:innerHeight,doc:document.documentElement.scrollWidth,dialogs:[...document.querySelectorAll('dialog[open]')].map(el=>({title:el.querySelector('h2')?.textContent||'',rect:el.getBoundingClientRect().toJSON()})),page:document.querySelector('#my-jobs')?.getBoundingClientRect().toJSON()||null}));
      assert.equal(bounds.w,width);assert.equal(bounds.h,height);assert.ok(bounds.doc<=width+1,scene+' horizontal overflow');
      assert.equal(errors.length,0,scene+' '+errors.join(', '));
      await page.screenshot({path:path.join(out,key+'.png')});keys.push(key);manifest.push({reference:key,device,width,height,language,theme,baseline,bounds,screenshot:key+'.png'});
      console.log('PASS original '+key+' -> '+targetLabel());
    }
    function targetLabel(){return (baseline?'before':'actual')+' '+language+' '+theme;}
    return {page,one,tab,show,route,close,shot,errors,requests};
   }
   let f,page,one,tab,show,route,close,shot;
   if(!journeyOnly){
   // #18–19: exact six roles from the original pinned snapshot, current Saved.
   f=await setup();({page,one,tab,show,route,close,shot}=f);
   await page.evaluate(ids=>AccountPreferences.set('favs',JSON.stringify(ids)),chosen.map(stableId));await page.waitForTimeout(180);await show();await one('.njw-saved-row').waitFor();assert.equal(await page.locator('.njw-saved-row').count(),6);await shot('fav');
   await one('.njw-stage').click();assert.deepEqual(await page.locator('.ap-step-dot').allTextContents(),['1','2','3','4','5','6']);await shot('stage');await page.locator('.application-editor .ap-close').click();
   // #21: one saved risk-analyst alert, no new matches; no followed firms.
   const filter={q:'risk analyst',region:'all',city:'all',age:'all',company:'all',activeOnly:false,favoriteOnly:false,mode:'full'};
   await page.evaluate(filter=>AccountPreferences.set('workspace',JSON.stringify([JSON.stringify({id:'review-alert',type:'search',filter,since:Date.now()})])),filter);
   await tab('search');await shot('alerts');
   // #22–23: empty task and empty favorites in the original demo; outside form.
   await page.evaluate(()=>AccountPreferences.set('favs','[]'));await tab('task');await shot('tasks');
   await page.getByRole('button',{name:language==='zh'?/站外申请/:/Outside application/}).first().click();await one('.njw-editor').waitFor();await shot('outside');await page.close();
   // #20: fresh unsaved "risk analyst" search (alert off); the form's context
   // is the actual Jobs destination, not the alert management screen.
   f=await setup();({page,one,tab,show,route,close,shot}=f);await route('roles');
   await one('#search').fill('risk analyst');
   await page.getByRole('button',{name:language==='zh'?/保存搜索/:/Save search/}).first().click();await one('.njw-check input').waitFor();assert.equal(await one('.njw-check input').isChecked(),false);await shot('save');
   await one('.njw-check input').setChecked(true);await page.locator('.njw-alert-options input').nth(0).setChecked(true);await page.locator('.njw-alert-options input').nth(1).setChecked(true);
   await page.screenshot({path:path.join(out,'a'+device+'save-scope.png')});await close();
   // #24 is desktop-only. Real role data, reader, and prefilled linked form.
   if(device==='d'){
     await route('roles');await one('#search').fill('title:"Product Owner, Digital Banking" firm:"Standard Chartered"');
     await page.waitForSelector('#jobs .job[data-id="ln:4504650480"] .job-jd summary',{state:'attached'});
     await one('#jobs .job[data-id="ln:4504650480"] .job-jd summary').click();await one('.njw-reader[open]').waitFor();
     await page.getByRole('button',{name:language==='zh'?/跟进/:/Follow up/}).first().click();await one('.njw-editor').waitFor();
     assert.ok((await one('.njw-editor input').inputValue()).includes('Standard Chartered'));await shot('edit');
   }
   await page.close();
   }
   // #25: same original 20 saved, 15 recorded, 6 interviewing, 1 Offer;
   // stages actually recorded 15/10/7/4/2/1, region totals 5/9/6.
   f=await setup();({page,one,tab,show,route,close,shot}=f);
   await page.evaluate(()=>{
     const rows=loadedJobs.filter(j=>j.jobStatus!=='expired'),chosen=[];
     for(const [region,n] of [['CN',5],['HK',9],['SG',6]]){const seen=new Set();for(const j of rows.filter(x=>x.location===region)){const id=AccountPreferences.jobKey(jobId(j.link));if(!id||seen.has(id))continue;seen.add(id);chosen.push({id,region});if(seen.size===n)break;}}
     const steps=['saved','saved','saved','saved','saved','applied','applied','applied','applied','applied','contact','contact','contact','first','first','first','second','second','final','offer'],order=['applied','contact','first','second','final','offer'],events=[];
     chosen.forEach((j,i)=>{if(steps[i]==='saved')return;let state;for(const stage of order.slice(0,order.indexOf(steps[i])+1))state=JobApplications.transition(state,stage,{job:j.id,id:crypto.randomUUID().replaceAll('-',''),time:Date.now(),region:j.region});events.push(JSON.stringify(state));});
     AccountPreferences.set('favs',JSON.stringify(chosen.map(j=>j.id)));AccountPreferences.set('applications',JSON.stringify(events));
   });
   await page.waitForFunction(()=>{const d=JobApplications.workspaceSummary();return d.total===20&&d.applied===15&&d.interviewing===6&&d.counts.offer===1;});await show();await tab('journey');
   if(!baseline&&device==='d')await one('#my-jobs .njw-inline-flow svg').waitFor();
   if(!baseline){
     assert.equal(await one('.njw-journey-totals + p').textContent(),language==='zh'?'6 个职位正在面试 · 7 个职位曾进入一面。其中 1 个随后获得了 Offer。':'6 interviewing now · 7 reached a first interview. One has since received an offer.');
     assert.equal(await one('.njw-interview-summary strong').textContent(),language==='zh'?'6 个职位正在面试':'6 interviewing now');
     if(device==='m'){
       assert.equal(await one('#my-jobs .njw-page-toolbar h2').textContent(),language==='zh'?'已到达阶段':'Stages reached');
       assert.equal(await one('#my-jobs .njw-page-toolbar + p').textContent(),language==='zh'?'各阶段累计占比，以 20 个收藏职位为基数':'Cumulative share of 20 saved roles');
       assert.deepEqual(await page.locator('#my-jobs .njw-stage-bars dd').allTextContents(),['20 · 100%','15 · 75%','10 · 50%','7 · 35%','4 · 20%','2 · 10%','1 · 5%']);
     }
   }
   await shot('journey');await page.close();if(journeyOnly)continue;
   // #26: settings over Market; original authenticated account name Demo.
   f=await setup();({page,one,tab,show,route,close,shot}=f);await page.evaluate(()=>AccountPreferences.flush());await route('market');
   if(!baseline&&device==='m'){await one('.njw-site-menu summary').click();await one('.njw-site-menu button:first-of-type').click();}
   else await one('.account-trigger').click();
   await shot('account');await page.close();
   // #27: visitor sign-in sheet on actual protected Jobs preview.
   f=await setup(true);({page,one,tab,show,route,close,shot}=f);await page.evaluate(()=>AuthGuest.openMyJobs());await one('.auth-modal[open]').waitFor();await one('#googleLogin[aria-disabled="false"]').waitFor();await shot('sign');
   assert.ok(!f.requests.some(x=>x==='jobs-index.json'||x==='account-sync.js'||x.startsWith('jd-parts/')),'guest requested protected data');await page.close();
  }
  assert.equal(keys.length,journeyOnly?2:19);fs.writeFileSync(path.join(out,'personal-manifest.json'),JSON.stringify(manifest,null,2));console.log('All '+keys.length+' original image keys rendered.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
