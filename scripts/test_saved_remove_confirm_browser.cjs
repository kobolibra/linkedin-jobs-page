// Exercise all saved-role removal surfaces on the shipped UI with one local
// synthetic account. No provider or external network calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),engines=require('playwright-core');
const root=path.resolve(process.env.UNSAVE_PROJECT_ROOT||path.resolve(__dirname,'..')),assets=path.resolve(process.env.UNSAVE_ASSET_ROOT||path.join(root,'public-assets')),out=path.resolve(process.env.UNSAVE_EVIDENCE||path.join(root,'artifacts/saved-removal'));
const engine=process.env.PERSONAL_BROWSER||'chromium';fs.mkdirSync(out,{recursive:true});
const now=new Date().toISOString(),id='ln:900100001',job={title:'Fixture payments lead',company:'BNY',link:'https://www.linkedin.com/jobs/view/900100001',location:'HK',city:'Hong Kong',jobStatus:'active',hasJd:true,employerType:'direct_employer',firstSeen:now};
const index={jobs:[job],employerModeSchema:1,updatedAt:now,dataVersion:'a'.repeat(64)};
(async()=>{
 const browser=await engines[engine].launch(engine==='chromium'?{...process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{},args:['--no-sandbox']}:{}),outcomes=[];
 try{for(const [width,zh] of [[1440,false],[390,true]]){
  let revision=0;const entries=new Map(),errors=[],page=await browser.newPage({viewport:{width,height:width<500?844:960},hasTouch:width<500,colorScheme:zh?'dark':'light',locale:zh?'zh-CN':'en-US'});page.setDefaultTimeout(Number(process.env.REVIEW_TIMEOUT||30000));page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(zh=>{localStorage.setItem('nj-language',zh?'zh':'en');localStorage.setItem('theme',zh?'dark':'light')},zh);
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),key=url.pathname.slice(1)||'index.html';if(url.hostname!=='localhost')return route.abort();const send=json=>route.fulfill({json});
   if(key==='auth/session')return send({enabled:true,user:{id:'unsave-fixture',name:'Demo'},csrf:'fixture'});
   if(key==='auth/providers')return send({enabled:true,providers:['google']});
   if(key==='auth/preferences'){if(req.method()==='GET'){const since=Number(url.searchParams.get('since')||0);return send({userId:'unsave-fixture',cursor:revision,entries:[...entries.values()].filter(x=>x.revision>since),more:false});}const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.kind+'\0'+op.item,{kind:op.kind,item:op.item,present:op.present,revision:++revision});return send({userId:'unsave-fixture',acknowledged:ops.map(op=>op.id)});}
   if(key==='jobs-version.json')return send({dataVersion:index.dataVersion});if(key==='jobs-index.json')return send(index);if(key.startsWith('jd-parts/'))return send({details:{[id]:{descriptionText:'Fixture authorized job description.'}}});
   if(key.startsWith('api/'))return send({});
   if(key==='index.html'){const html=fs.readFileSync(path.join(assets,key),'utf8').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');const csp="default-src 'self' data:; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src 'none'; form-action 'self'";return route.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':csp},body:html});}
   const file=path.join(assets,key);if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});return route.fulfill({status:404});
  });
  try{
   await page.goto('http://localhost/#roles',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&window.JobApplications?.workspaceSummary);
   const card=page.locator('#jobs .job[data-id="'+id+'"]'),sheet=page.locator('.job-action-sheet[open]'),confirmation=page.locator('.njw-role-unsave[open]'),catchup=()=>page.waitForFunction(()=>!document.querySelector('.njw-role-unsave'));
   const saved=()=>page.evaluate(id=>AccountPreferences.snapshot().favs.includes(id),id),thorough=()=>page.evaluate(()=>{const p=AccountPreferences.snapshot();return {applications:p.applications,workspace:p.workspace,blocked:p.blocked}});
   const assertSaved=async expected=>{await page.waitForFunction(({id,expected})=>AccountPreferences.snapshot().favs.includes(id)===expected,{id,expected});assert.equal(await saved(),expected)};
   const presave=async()=>{await page.evaluate(id=>{if(!AccountPreferences.snapshot().favs.includes(id))AccountPreferences.toggleFavorite(id)},id);await assertSaved(true)};
   await page.evaluate(id=>{const state=JobApplications.transition(undefined,'applied',{job:id,id:crypto.randomUUID().replaceAll('-',''),time:Date.now(),region:'HK'});AccountPreferences.set('applications',JSON.stringify([JSON.stringify(state)]));AccountPreferences.set('workspace',JSON.stringify([JSON.stringify({type:'task',source:'role',job:id,id:'follow-up-fixture',firm:'BNY',title:'Fixture payments lead',note:'Fixture only',date:'',stage:'applied',done:false})]));},id);
   const preserved=await thorough();
   const show=async origin=>{const fromSaved=await origin.evaluate(n=>n.matches('.njw-actions-trigger'));await origin.click();if(fromSaved)await page.locator('.saved-actions-sheet .njw-star').click();await confirmation.waitFor();assert.equal(await confirmation.count(),1);assert.equal(await saved(),true);assert.equal(await confirmation.locator('h2').textContent(),zh?'取消收藏此职位？':'Remove saved role?');assert.equal(await confirmation.locator('footer button').first().evaluate(n=>n===document.activeElement),true,'Cancel is default focus');if(!fromSaved)assert.equal(await origin.getAttribute('aria-pressed'),'true');};
   const cancel=async(origin,method='button')=>{if(method==='escape')await page.keyboard.press('Escape');else if(method==='close')await confirmation.locator('.njw-close').click();else await confirmation.locator('footer .njw-text').click();await catchup();await assertSaved(true);assert.deepEqual(await thorough(),preserved);await page.waitForFunction(el=>el===document.activeElement,await origin.elementHandle());};
   const accept=async()=>{await confirmation.locator('footer .njw-primary').click();await catchup();await assertSaved(false);assert.deepEqual(await thorough(),preserved);};
   let origin;
   if(width>720){
     await card.hover();origin=card.locator('.star');
     // The first hover can coincide with scroll-gutter and account layout
     // changes. Wait for the capsule to appear, then read both buttons in
     // one browser frame rather than across separate boundingBox RPCs.
     await page.waitForFunction(id=>{
      const actions=document.querySelector('#jobs .job[data-id="'+id+'"] .job-actions');
      return actions&&getComputedStyle(actions).opacity==='1';
     },id);
     const geometry=await card.evaluate(el=>{
      const block=el.querySelector('.ban'),star=el.querySelector('.star');
      const b=block.getBoundingClientRect(),s=star.getBoundingClientRect(),css=getComputedStyle(el.querySelector('.job-actions'));
      const hits=(button,r)=>r.width>0&&r.height>0&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      return {gap:b.left-s.right,alignment:Math.abs(b.y+b.height/2-s.y-s.height/2),
       glass:css.backdropFilter||css.webkitBackdropFilter,interactable:hits(block,b)&&hits(star,s)};
     });
     assert.ok(Math.abs(geometry.gap-6)<1,'Keep the original save then block spacing: '+JSON.stringify(geometry));
     assert.match(geometry.glass,/blur\(14px\)/);
     assert.ok(geometry.alignment<=1,'Keep both action centers aligned: '+JSON.stringify(geometry));
     assert.equal(geometry.interactable,true,'Both original hover controls remain reachable');
   }
   else{assert.equal(await card.locator('.job-more-mobile').isVisible(),false);await card.locator('.job-title').press('Shift+F10');await sheet.waitFor();origin=sheet.locator('[data-action=favorite]');}
   await origin.click();await assertSaved(true);assert.equal(await confirmation.count(),0,'first save needs no confirmation');await page.waitForFunction(el=>el.getAttribute('aria-pressed')==='true',await origin.elementHandle());
   if(width<=720)assert.equal(await card.locator('.job-more-mobile').isVisible(),true);
   await show(origin);await page.screenshot({path:path.join(out,engine+'-'+width+'-'+(zh?'zh-dark':'en-light')+'-jobs-unsave-confirm.png')});
   // A second event on the origin while the native confirmation is open must
   // not cause another prompt or mutate the role.
   await origin.evaluate(n=>{n.click();n.click()});assert.equal(await confirmation.count(),1);assert.equal(await saved(),true);
   await cancel(origin,'escape');await show(origin);await cancel(origin,'close');await show(origin);await accept();
   if(width<500){await page.waitForFunction(()=>document.querySelector('.job-action-sheet [data-action=favorite]')?.getAttribute('aria-pressed')==='false');await sheet.locator('.job-sheet-close').click();await sheet.waitFor({state:'detached'});}
   if(width>720){
    await presave();await card.locator('.job-jd summary').click();const reader=page.locator('.njw-reader[open]');await reader.locator('.job-jd-text[data-loaded="true"]').waitFor();
    // Saving lives on the row and in Role actions; the reader has no second save control.
    assert.equal(await reader.locator('footer [aria-pressed]').count(),0);
    // Browser Back cancels just the top layer, preserving the JD, the scroll
    // position and saved state. No pending reminder is committed.
    const readerUrl=page.url(),body=reader.locator('.njw-body');
    const scroll=await body.evaluate(n=>(n.scrollTop=100,n.scrollTop));
    await reader.locator('footer button').nth(1).click();await page.locator('dialog[open][data-reader-editor]').waitFor();
    await page.goBack({waitUntil:'commit'});await page.locator('dialog[open][data-reader-editor]').waitFor({state:'detached'});
    assert.equal(page.url(),readerUrl);assert.equal(await body.evaluate(n=>n.scrollTop),scroll);
    assert.deepEqual(await thorough(),preserved);assert.equal(await saved(),true);
    await reader.locator('.njw-close').click();await reader.waitFor({state:'detached'});
   }
   await presave();await page.locator('.njw-destinations button').click();const row=page.locator('#my-jobs .njw-saved-row[data-id="'+id+'"]');await row.waitFor();const mark=row.locator('.njw-actions-trigger');
   await show(mark);await page.screenshot({path:path.join(out,engine+'-'+width+'-'+(zh?'zh-dark':'en-light')+'-myjobs-unsave-confirm.png')});await cancel(mark);await show(mark);await accept();await row.waitFor({state:'detached'});await page.waitForFunction(()=>document.activeElement?.matches('#saved-search,.njw-actions-trigger'));
   await presave();await row.waitFor();assert.match(await row.locator('.njw-stage').textContent(),zh?/已投递/:/Applied/);
   {
    await row.locator('.njw-saved-jd-toggle').click();const reader=page.locator('.njw-reader[open]');await reader.locator('.job-jd-text[data-loaded="true"]').waitFor();
    assert.equal(await reader.locator('footer [aria-pressed]').count(),0);
    // Browser Back cancels just the top layer, preserving the JD, the scroll
    // position and saved state. No pending reminder is committed.
    const readerUrl=page.url(),body=reader.locator('.njw-body');
    const scroll=await body.evaluate(n=>(n.scrollTop=100,n.scrollTop));
    await reader.locator('footer button').nth(1).click();await page.locator('dialog[open][data-reader-editor]').waitFor();
    await page.goBack({waitUntil:'commit'});await page.locator('dialog[open][data-reader-editor]').waitFor({state:'detached'});
    assert.equal(page.url(),readerUrl);assert.equal(await body.evaluate(n=>n.scrollTop),scroll);
    assert.deepEqual(await thorough(),preserved);assert.equal(await saved(),true);
    await reader.locator('.njw-close').click();await reader.waitFor({state:'detached'});
   }
   await presave();await row.waitFor();await show(row.locator('.njw-actions-trigger'));await page.evaluate(id=>AccountPreferences.toggleFavorite(id),id);await assertSaved(false);await confirmation.locator('footer .njw-primary').click();await catchup();await assertSaved(false);assert.deepEqual(await thorough(),preserved);
   assert.equal(await confirmation.count(),0);assert.deepEqual(errors,[]);outcomes.push({engine,width,zh,pass:true,applicationsKept:true,followUpsKept:true,duplicatePromptPrevented:true,remoteRemovalNotReversed:true});console.log('PASS SAVED REMOVE',engine,width,zh?'ZH dark':'EN light');
  }finally{await page.close()}
 }}finally{await browser.close();fs.writeFileSync(path.join(out,'saved-remove-confirm-'+engine+'.json'),JSON.stringify(outcomes,null,2))}
})().catch(e=>{console.error(e);process.exitCode=1});
