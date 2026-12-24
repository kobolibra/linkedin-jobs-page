// Local provider callback regression using the production packed UI, a synthetic
// account and a public preview containing only its permitted sample.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),engines=require('playwright-core');
const root=path.resolve(__dirname,'..'),assets=path.resolve(process.env.ACTION_ASSET_ROOT||path.join(root,'public-assets'));
const engine=process.env.PERSONAL_BROWSER||'chromium',out=path.resolve(process.env.ACTION_EVIDENCE||path.join(root,'audit-evidence'));fs.mkdirSync(out,{recursive:true});
const today=new Date().toISOString(),fixtureJobs=[
 {title:'Fixture payments lead',company:'BNY',link:'https://www.linkedin.com/jobs/view/900100001',location:'HK',city:'Hong Kong',jobStatus:'active',hasJd:true,employerType:'direct_employer',firstSeen:today},
 {title:'Fixture research analyst',company:'HSBC',link:'https://www.linkedin.com/jobs/view/900100002',location:'HK',city:'Hong Kong',jobStatus:'active',hasJd:false,employerType:'direct_employer',firstSeen:today},
 {title:'Fixture mainland analyst',company:'Citi',link:'https://www.linkedin.com/jobs/view/900100003',location:'CN',city:'Shanghai',jobStatus:'active',hasJd:false,employerType:'direct_employer',firstSeen:today}
],index={jobs:fixtureJobs,employerModeSchema:1,updatedAt:today,dataVersion:'a'.repeat(64)},id='ln:900100001';
(async()=>{
 const {previewData,publicPreviewPayload}=await import(pathToFileURL(path.join(root,'scripts/guest_preview.mjs')));
 const preview=publicPreviewPayload(previewData(index,{},Date.parse(today)),index),browser=await engines[engine].launch(engine==='chromium'?{...process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{},args:['--no-sandbox']}:{}),outcomes=[];
 try{
  for(const [width,zh] of (process.env.ACTION_MOBILE_ONLY==='1'?[[390,true]]:[[1440,false],[390,true]]))for(const action of ['search','details','save','block','browse','cancel','market','hero','myjobs']){
   let guest=true,revision=0;const entries=new Map(),errors=[],requests=[],page=await browser.newPage({viewport:{width,height:width<500?844:960},hasTouch:width<500,colorScheme:zh?'dark':'light',locale:zh?'zh-CN':'en-US'});
   page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
   const startMarket=['market','hero','myjobs'].includes(action);
   await page.addInitScript(zh=>{localStorage.setItem('nj-language',zh?'zh':'en');localStorage.setItem('theme',zh?'dark':'light')},zh);
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),key=url.pathname.slice(1)||'index.html';if(url.hostname!=='localhost')return route.abort();requests.push({key,guest});
    const send=json=>route.fulfill({json});
    if(key==='auth/session')return guest?route.fulfill({status:401,json:{error:'sign_in_required'}}):send({enabled:true,user:{id:'action-fixture',name:'Demo'},csrf:'fixture'});
    if(key==='auth/providers')return send({enabled:true,providers:['google']});
    if(key==='auth/start/google'){guest=false;return route.fulfill({contentType:'text/html',body:'<!doctype html><script>location.replace("/")</script>'});}
    if(key==='auth/preferences'){if(guest)return route.fulfill({status:401});if(req.method()==='GET'){const since=Number(url.searchParams.get('since')||0);return send({userId:'action-fixture',cursor:revision,entries:[...entries.values()].filter(x=>x.revision>since),more:false});}const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.kind+'\0'+op.item,{kind:op.kind,item:op.item,present:op.present,revision:++revision});return send({userId:'action-fixture',acknowledged:ops.map(op=>op.id)});}
    if(key==='api/public-preview')return send(preview);
    if(key==='jobs-index.json'||key==='jobs-version.json'||key.startsWith('jd-parts/')||key==='guest-resume.js'||key==='account-sync.js'){if(guest)return route.fulfill({status:401});if(key==='jobs-version.json')return send({dataVersion:index.dataVersion});if(key==='jobs-index.json')return send(index);if(key.startsWith('jd-parts/'))return send({details:{[id]:{descriptionText:'Fixture authorized job description.'}}});}
    if(key==='login')return route.fulfill({path:path.join(assets,'login.html')});
    if(key==='index.html'){
     let html=fs.readFileSync(path.join(assets,key),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
     if(guest)html=html.replace('<html ','<html data-auth-state="guest" ').replace(/<script src="\/guest-resume[^<]*<\/script>/,'').replace('</head>','<link rel="stylesheet" href="/auth-guest.css?v=2"></head>');
     const csp="default-src 'self' data:; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src 'none'; form-action 'self'";
     return route.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':csp},body:html});
    }
    if(key.startsWith('api/'))return send({});const file=path.join(assets,key);if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});return route.fulfill({status:404});
   });
   try{
    await page.goto('http://localhost/'+(startMarket?'#market':'#roles'));await page.waitForFunction(()=>!!window.AuthGuest?.openMyJobs&&!!document.querySelector('#jobs .job'));
    if(!startMarket){
     await page.locator('#regions [data-region="HK"]').click();
     if(width>720){await page.locator('#company').selectOption('BNY');await page.locator('#age').selectOption('0-6');}
     else {await page.locator('.njw-filter-entry').click();await page.locator('.njw-editor select').nth(1).selectOption('BNY');await page.locator('.njw-editor select').nth(2).selectOption('0-6');await page.locator('.njw-modal footer .njw-primary').click();await page.locator('.njw-modal[open]').waitFor({state:'detached'});}
     await page.waitForFunction(()=>document.querySelector('#company').value==='BNY'&&document.querySelector('#age').value==='0-6');
    }
    const card=page.locator('#jobs .job[data-id="'+id+'"]');
    if(action==='search'||action==='cancel')await page.locator('#search').click();
    else if(action==='details')await card.locator('.job-title').click();
    // The public preview deliberately locks personal actions on pointer/touch.
    // Dispatch the real gated DOM control to test its callback contract, without
    // claiming that a restricted guest control is a visible hit target.
    else if(action==='save'||action==='block')await card.locator(action==='save'?'.star':'.ban').evaluate(n=>n.click());
    else if(action==='browse')await page.locator('.njw-preview-access').click();
    else if(action==='market'){if(width>720)await page.locator('.auth-guest-sign').click();else{await page.locator('.njw-site-menu summary').click();await page.locator('.njw-site-menu button:first-of-type').click();}}
    else if(action==='hero'){await page.locator('.njw-find input').fill('Fixture payments');await page.locator('.njw-find button:last-child').click();}
    else if(action==='myjobs')await page.locator('.njw-destinations button').click();
    await page.locator('.auth-modal[open]').waitFor();await page.locator('#googleLogin[aria-disabled="false"]').waitFor();
    if(action==='cancel'){
     await page.keyboard.press('Escape');await page.locator('.auth-modal[open]').waitFor({state:'detached'});
     assert.equal(await page.evaluate(()=>document.body.dataset.njwRoute),'roles');
     assert.equal(await page.evaluate(()=>sessionStorage.getItem('finance-preview-intent')),null);
    }else{
     await Promise.all([page.waitForURL('http://localhost/'),page.locator('#googleLogin').click()]);
     await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&window.JobApplications?.workspaceSummary);
     const expected=action==='myjobs'?'my-jobs':action==='market'?'market':'roles';
     await page.waitForFunction(route=>document.body.dataset.njwRoute===route,expected);
     if(!startMarket){
      await page.waitForFunction(()=>activeRegion==='HK'&&document.querySelector('#company').value==='BNY'&&document.querySelector('#age').value==='0-6');
      if(action==='search')await page.waitForFunction(()=>document.activeElement===document.querySelector('#search'));
      if(action==='details'){
       if(width>720)await page.locator('.njw-reader[open] .job-jd-text[data-loaded="true"]').waitFor();
       else{await card.locator('.job-jd-toggle[aria-expanded="true"]').waitFor();await card.locator('.job-jd-text[data-loaded="true"]').waitFor();}
      }
      if(action==='save')await page.waitForFunction(id=>AccountPreferences.snapshot().favs.includes(id),id);
      if(action==='block')await page.waitForFunction(()=>document.activeElement?.matches('.ban,.job-more-mobile,.job-title'));
      const prefs=await page.evaluate(()=>AccountPreferences.snapshot());
      assert.deepEqual(prefs.favs,action==='save'?[id]:[],action+' only writes the explicitly requested save');
      assert.deepEqual(prefs.blocked,[],action+' never auto-commits a block');
      assert.equal(await page.locator('#search').isVisible(),true);
      if(['details','save','block'].includes(action))assert.ok(await card.isVisible(),action+' exact intended row is visible');
     }else if(action==='hero'){assert.equal(await page.locator('#search').inputValue(),'Fixture payments');}
     else if(action==='myjobs')await page.locator('.njw-sections [data-key="saved"][aria-current]').waitFor();
    }
    assert.ok(!requests.some(x=>x.guest&&/^(?:jobs-index|jobs-version|jd-parts|account-sync|auth\/preferences|guest-resume)/.test(x.key)),'guest never reads account/protected data');
    assert.deepEqual(errors,[]);
    await page.screenshot({path:path.join(out,engine+'-'+width+'-'+action+'-fixed.png')});outcomes.push({engine,width,action,pass:true});console.log('PASS',engine,width,action);
   }finally{await page.close()}
  }
 }finally{await browser.close();fs.writeFileSync(path.join(out,'guest-action-fixed-'+engine+'.json'),JSON.stringify(outcomes,null,2))}
})().catch(e=>{console.error(e);process.exitCode=1});
