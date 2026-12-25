// Exercise the shipped UI with local synthetic accounts. Never contacts an identity provider.
const assert=require('node:assert/strict'),fs=require('node:fs'),engines=require('playwright-core');
(async()=>{
 const engine=process.env.PERSONAL_BROWSER||'chromium';
 if(!['chromium','webkit'].includes(engine))throw Error('Unsupported browser '+engine);
 const browser=await engines[engine].launch(engine==='chromium'?{...process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{},args:['--no-sandbox']}:{});
 try{
 for(const [width,zh,dark] of [[1440,false,false],[390,true,true],[320,false,false]]){
 const context=await browser.newContext({viewport:{width,height:860},hasTouch:width<500,serviceWorkers:'block'});
 let page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7000);
 async function freshTab(){
   await page.evaluate(()=>new Promise(resolve=>NJLayers.afterClose(resolve)));
   await page.close();
   page=await context.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(7000);
 }
 const now=Date.now(),since=now-86400000;const entries=new Map();
 const jobs=['New active','Old active','New closed','Old closed'].map((title,i)=>({
   title:title+' analyst',link:'https://www.linkedin.com/jobs/view/'+(123456789+i),company:'BNY',location:'HK',city:'Hong Kong',
   hasJd:true,firstSeen:new Date(since+(i%2?-1:1)*3600000).toISOString(),jobStatus:i<2?'active':'expired',employerType:'direct_employer'
 }));
 let guest=false,version='a'.repeat(64),guestPreferenceReads=0;
 await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname.slice(1)||'index.html';
   if(url.hostname!=='localhost')return route.abort();
   if(p==='auth/session')return route.fulfill(guest?{status:401,json:{}}:{json:{enabled:true,user:{id:'test',name:'Demo'},csrf:'demo'}});
   if(p==='auth/providers')return route.fulfill({json:{enabled:true,providers:['google']}});
   // Simulate a successful provider redirect locally, without starting OAuth.
   if(p==='auth/start/google'){guest=false;return route.fulfill({contentType:'text/html',body:'<!doctype html><script>location.replace("/")</script>'});}
   if(p==='auth/preferences'){
     if(guest){guestPreferenceReads++;return route.fulfill({status:401,json:{error:'unauthorized'}});}
     if(req.method()==='GET')return route.fulfill({json:{userId:'test',cursor:entries.size,entries:[...entries.values()]}});
     const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.id,{...op,revision:entries.size+1});
     return route.fulfill({json:{userId:'test',acknowledged:ops.map(o=>o.id)}});
   }
   if(p==='jobs-index.json')return route.fulfill({json:{jobs,employerModeSchema:1,dataVersion:version,updatedAt:new Date(now).toISOString()}});
   if(p==='jobs-version.json')return route.fulfill({json:{dataVersion:version}});
   if(p.startsWith('api/'))return route.fulfill({json:{}});
   if(p.startsWith('jd-parts/'))return route.fulfill({json:{details:{'ln:123456789':{descriptionText:'Analyst responsibilities'}}}});
   if(p==='login')return route.fulfill({contentType:'text/html',body:fs.readFileSync('login.html','utf8')});
   if(p==='index.html'&&guest)return route.fulfill({contentType:'text/html',body:fs.readFileSync(p,'utf8').replace('<html ','<html data-auth-state="guest" ').replace(/<script src="\/guest-resume[^<]*<\/script>/,'')});
   if(fs.existsSync(p)&&fs.statSync(p).isFile())return route.fulfill({path:p});
   return route.fulfill({status:404});
 });
 await context.addInitScript(({zh,dark})=>{if(zh)localStorage.setItem('nj-language','zh');if(dark)localStorage.setItem('theme','dark');},{zh,dark});
 await page.goto('http://localhost');await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.JobApplications?.workspaceSummary);
 const one=s=>page.locator(s).first(),tab=k=>one('.njw-sections [data-key="'+k+'"]').click(),close=async()=>{if(await page.locator('.njw-modal[open]').count())await one('.njw-modal[open] .njw-close').click();else await page.evaluate(()=>window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'roles'}})))};
 await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));
 assert.equal(await one('.njw-sections [aria-current]').getAttribute('data-key'),'saved');assert.equal(await page.evaluate(()=>document.body.dataset.njwRoute),'my-jobs');assert.equal(await page.locator('.njw-modal[open]').count(),0);await close();
 await page.evaluate(()=>AccountPreferences.toggleFavorite('ln:123456789'));await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));
 await one('.njw-saved-row').waitFor();await one('.njw-role-more summary').click();assert.equal(await one('.njw-saved-row a.job-title').getAttribute('href'),jobs[0].link);await one('[data-action=follow]').click();await one('.njw-form-actions .njw-text').click();await one('.njw-stage').click();
 assert.equal(await page.locator('.ap-steps button').count(),6);assert.deepEqual(await page.locator('.ap-step-dot').allTextContents(),['1','2','3','4','5','6']);
 assert.equal(await one('#ap-editor-title').textContent(),zh?'申请阶段':'Application stage');
 assert.equal(await one('.ap-steps [data-stage="first"] span:nth-child(2)').textContent(),zh?'一面':'1st Interview');
 assert.equal(await one('.ap-outcomes [data-stage="no_response"]').textContent(),zh?'未回复':'No Response');
 assert.equal(await one('.ap-role').textContent(),jobs[0].title);
 await one('.ap-steps [data-stage="applied"]').click();await one('.application-editor .ap-close').click();
 assert.match(await one('.njw-stage').textContent(),/Applied|已投递/);
 await tab('journey');assert.equal(await one('.njw-journey-totals dd').textContent(),'1');
 if(width<500){assert.equal(await page.locator('.njw-stage-bars>div').count(),7);await one('#my-jobs .njw-page-actions .njw-text').click();await one('dialog.application-journey[open] .ap-chart svg').waitFor();assert.equal(await one('#ap-journey-title').textContent(),zh?'申请历程':'Your application journey');assert.equal(await one('.ap-legend .ap-key-progress').textContent(),zh?'已投递':'Applied');assert.equal(await one('.ap-chart svg .ap-node[data-tone="applied"] .ap-node-label').textContent(),zh?'已投递':'Applied');await one('.application-journey .ap-close').click();}
 else{await one('#my-jobs .njw-inline-flow svg').waitFor();assert.equal(await one('#my-jobs .njw-inline-flow .ap-node[data-tone="applied"] .ap-node-label').textContent(),zh?'已投递':'Applied');assert.equal(await page.locator('dialog.application-journey[open]').count(),0);}
 await tab('task');await one('#my-jobs .njw-page-toolbar .njw-primary').click();await page.locator('.njw-editor input').nth(0).fill('Outside firm');await page.locator('.njw-editor input').nth(1).fill('Risk analyst');await one('.njw-editor .njw-primary').click();
 assert.equal(await page.locator('#my-jobs .njw-page-body article').count(),1);
 let task=await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).find(r=>r.type==='task'));assert.equal(task.source,'outside');
 await close();
 const filter={q:'analyst',region:'all',city:'all',age:'all',company:'all',activeOnly:false,favoriteOnly:false,mode:'full'};
 await page.evaluate(({filter,since})=>{const old=AccountPreferences.snapshot().workspace;AccountPreferences.set('workspace',JSON.stringify([...old,JSON.stringify({id:'scoped-test',type:'search',filter,since})]));window.dispatchEvent(new Event('njw-open-my-jobs'));},{filter,since});
 await tab('search');
 const q='#my-jobs .njw-page-body article';const count=()=>page.locator(q+' .njw-result').count();
 assert.equal(await count(),1);
 async function options(h,c){
   await page.locator(q+' .njw-card-actions').first().locator('button').nth(1).click();
   const checks=page.locator('.njw-alert-options input');await checks.nth(0).setChecked(h);await checks.nth(1).setChecked(c);await one('.njw-modal footer .njw-primary').click();
 }
 await options(true,false);assert.equal(await count(),2);
 await options(false,true);assert.equal(await count(),2);
 await options(true,true);assert.equal(await count(),4);
 await page.locator(q+' .njw-group:not(.njw-card-actions)').first().locator('button').click();assert.equal(await count(),0);
 assert.equal(await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).find(r=>r.type==='search').since),since);
 await options(false,false);assert.equal(await count(),0);
 await options(true,true);assert.equal(await count(),0);
 if(width===320){
   // Real reload into a later publication: B's firstSeen is older than
   // already-acknowledged A; C's is later. Both remain unread.
   await close();assert.ok(await page.evaluate(()=>AccountPreferences.flush()));
   // Linux WebKit stalls on a cross-document load following repeated
   // same-document Back events. Start the publication test with clean tab
   // history, preserving account storage and verifying receipts before reload.
   if(engine==='webkit'){
     await freshTab();
     await page.goto('http://localhost');
     await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.JobApplications?.workspaceSummary);
     await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));await tab('search');
     await page.locator(q).first().waitFor();
     assert.equal(await count(),0,'the previous publication is fully acknowledged');
   }
   // Keep Back and the publication reload in the same document session.
   await page.evaluate(()=>new Promise(resolve=>NJLayers.afterClose(resolve)));
   await one('.njw-site-menu summary').click();
   await page.waitForFunction(()=>document.querySelector('.njw-site-menu').open&&history.state?.njLayer);
   await page.goBack();
   await page.waitForFunction(()=>!document.querySelector('.njw-site-menu').open);
   for(const [i,title,offset] of [[4,'Late B',.5],[5,'Late C',2]])jobs.push({...jobs[0],title:title+' analyst',link:'https://www.linkedin.com/jobs/view/'+(123456789+i),firstSeen:new Date(since+offset*3600000).toISOString()});
   // Return to Jobs, as in the original fixture, in the same tab.
   await one('.njw-destinations [href="#roles"]').click();
   await page.waitForFunction(()=>document.body.dataset.njwRoute==='roles'&&location.hash==='#roles');
   version='b'.repeat(64);
   const previous=await page.evaluate(()=>performance.timeOrigin);
   page.once('crash',()=>console.error('WebKit renderer crashed during publication refresh'));
   await page.reload({waitUntil:'domcontentloaded',timeout:30000});
   assert.notEqual(await page.evaluate(()=>performance.timeOrigin),previous,'reload created a new document');
   await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&listRuntime?.meta.some(j=>j.displayTitle==='Late B analyst'));
   await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));await tab('search');
   assert.equal(await count(),2);
   assert.deepEqual((await page.locator(q+' .njw-result').allTextContents()).map(x=>x.match(/Late [BC]/)?.[0]).sort(),['Late B','Late C']);
   await page.locator(q+' .njw-group:not(.njw-card-actions)').first().locator('button').click();assert.equal(await count(),0);
 }
 await page.locator(q+' .njw-card-actions').first().locator('button').nth(1).click();
 await one('.njw-check input').setChecked(false);await one('.njw-modal footer .njw-primary').click();assert.equal(await count(),0);
 assert.equal(await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).filter(r=>r.type==='alertSeen').length),0);
 await page.locator(q+' .njw-card-actions').first().locator('button').nth(1).click();
 await one('.njw-check input').setChecked(true);await page.locator('.njw-alert-options input').nth(0).setChecked(true);await page.locator('.njw-alert-options input').nth(1).setChecked(true);
 await one('.njw-modal footer .njw-primary').click();assert.equal(await count(),width===320?6:4);
 await close();await page.evaluate(()=>{let all=AccountPreferences.snapshot().workspace.map(JSON.parse);let r=all.find(r=>r.id==='scoped-test');r.filter.activeOnly=true;AccountPreferences.set('workspace',JSON.stringify(all.map(v=>JSON.stringify(v))));window.dispatchEvent(new Event('njw-open-my-jobs'));});await tab('search');assert.equal(await count(),width===320?4:2);
 assert.match(await one('.njw-scope-markets').textContent(),/CN \d+.*HK \d+.*SG \d+/);
 await page.locator(q+' .njw-card-actions').first().locator('button').nth(1).click();
 const closed=page.locator('.njw-alert-options input').nth(1);
 assert.equal(await closed.isDisabled(),true);assert.equal(await closed.isChecked(),false);
 await one('.njw-modal .njw-close').click();
 if(width===1440){
 async function replaceFilter(patch){
   await close();await page.evaluate(patch=>{const rows=AccountPreferences.snapshot().workspace.map(JSON.parse);let r=rows.find(r=>r.id==='scoped-test');Object.assign(r.filter,patch);AccountPreferences.set('workspace',JSON.stringify(rows.map(v=>JSON.stringify(v))));window.dispatchEvent(new Event('njw-open-my-jobs'));},patch);await tab('search');
 }
 await replaceFilter({activeOnly:false,favoriteOnly:true});assert.equal(await count(),1);
 await replaceFilter({favoriteOnly:false,age:'31+'});assert.equal(await count(),0);
 await replaceFilter({age:'all',mode:'direct'});assert.equal(await count(),0);
 await one('#my-jobs .njw-page-body article .njw-group .njw-primary').click();await page.waitForFunction(()=>EmployerMode.current()==='direct'&&renderReady&&document.querySelectorAll('#my-jobs .njw-page-body article .njw-result').length===4);
 await close();const card=page.locator('#jobs .job[data-id="ln:123456789"]');
 await card.locator('.job-jd summary').click();await one('.njw-reader').waitFor();const before=await one('.njw-reader h2').textContent();
 await one('.reader-more').click();await one('[data-action=follow]').click();await one('.njw-editor').waitFor();
 assert.equal(await page.locator('.njw-editor input').nth(1).inputValue(),jobs[0].title);await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await one('.njw-reader h2').textContent(),before);
 await one('.reader-more').click();await one('[data-action=follow]').click();await one('.njw-editor .njw-primary').click();let linked=await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).find(r=>r.job));assert.equal(linked.job,'ln:123456789');assert.equal(linked.source,'role');
 }
 const box=await one('#my-jobs').boundingBox();assert.ok(box.width<=width+1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await close();
 if(width<500){await one('.njw-site-menu summary').click();await one('.njw-site-menu button:first-of-type').click();}else await page.locator('.account-trigger').click();assert.equal(await page.locator('.njw-settings-sheet .njw-setting-row').count(),1);
 if(width<500){assert.equal(await page.locator('#themeToggle').isVisible(),false);assert.equal(await page.locator('.njw-settings-sheet #themeToggle').count(),0);}await one('.njw-settings-sheet .njw-close').click();
 if(width===390){
   // The local fixture swaps the authenticated server session without the
   // real logout UI. Quiesce the old account just as that UI does, instead
   // of cancelling its in-flight preference request across navigation.
   async function becomeGuest(){
     const drained=await page.evaluate(async()=>{const p=window.AccountPreferences;if(!p)return true;const synced=await p.flush();if(!synced||p.pending().length)return false;p.stop();return true;});
     assert.equal(drained,true,'the old fixture account finishes its sync before being signed out');
     // A fixture sign-out starts a new guest session. Only the subsequent
     // provider callback should inherit the guest tab's sessionStorage.
     await freshTab();
     guest=true;await page.goto('http://localhost/?guest=1',{waitUntil:'domcontentloaded',timeout:30000});
   }
   await becomeGuest();await page.waitForFunction(()=>!!window.AuthGuest?.openMyJobs);
   await page.evaluate(()=>AuthGuest.openMyJobs());await one('.auth-modal[open]').waitFor();assert.match(await one('#authIntro').textContent(),/同步|in sync/);
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.auth-modal').open);assert.equal(await page.evaluate(()=>sessionStorage.getItem('njw-return-saved')),null);
   await page.evaluate(()=>AuthGuest.openMyJobs());await one('.auth-modal[open]').waitFor();
   guest=false;await page.goto('http://localhost/?member=1');await one('.njw-sections [data-key="saved"][aria-current]').waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('njw-return-saved')),null);
   await becomeGuest();await page.waitForFunction(()=>!!window.AuthGuest?.openChartScope);
   await page.evaluate(()=>AuthGuest.openChartScope({company:'BNY',region:'HK'}));await one('.auth-modal[open]').waitFor();
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.auth-modal').open);assert.equal(await page.evaluate(()=>sessionStorage.getItem('njw-return-scope')),null);
   await page.evaluate(()=>AuthGuest.openChartScope({company:'BNY',region:'HK'}));await one('.auth-modal[open]').waitFor();
   guest=false;await page.goto('http://localhost/?member=1');await page.waitForFunction(()=>typeof activeRegion!=='undefined'&&activeRegion==='HK'&&document.querySelector('#company').value==='BNY'&&activeOnly);
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('njw-return-scope')),null);

   const intentKeys=['finance-preview-intent','nj-hero-query','njw-return-saved','njw-return-scope'];
   async function scopeForStandalone(){
     await becomeGuest();await page.waitForFunction(()=>!!window.AuthGuest?.openChartScope);
     await page.evaluate(()=>AuthGuest.openChartScope({company:'BNY',region:'HK'}));await one('.auth-modal[open]').waitFor();
     assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('njw-return-scope')).company),'BNY');
   }
   async function noIntents(){assert.deepEqual(await page.evaluate(keys=>keys.map(k=>sessionStorage.getItem(k)),intentKeys),[null,null,null,null]);}
   async function unrelatedSignIn(){
     await page.goto('http://localhost/login?next=%2F');
     await page.waitForFunction(()=>document.querySelector('#googleLogin').getAttribute('aria-disabled')==='false');
     await Promise.all([page.waitForURL('http://localhost/'),one('#googleLogin').click()]);
     await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&window.JobApplications?.workspaceSummary);
     assert.deepEqual(await page.evaluate(()=>[activeRegion,document.querySelector('#company').value,activeCity]),['all','all','all']);
     assert.notEqual(await page.evaluate(()=>document.body.dataset.njwRoute),'my-jobs');
     await noIntents();
   }
   // Callback cancellation clears the previously requested market drill.
   await scopeForStandalone();await page.goto('http://localhost/login?error=cancelled');
   await page.waitForFunction(()=>document.getElementById('signIn').dataset.state==='error');await noIntents();await unrelatedSignIn();
   // Standalone fallback Back leaves no latent market drill for later sign-in.
   await scopeForStandalone();await page.goto('http://localhost/login?next=%2F');
   assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('njw-return-scope')).region),'HK');
   await Promise.all([page.waitForURL('http://localhost/'),one('.auth-footer a[href="/"]').click()]);
   await noIntents();await unrelatedSignIn();
   // The same standalone provider flow keeps a live intent on success.
   await scopeForStandalone();await page.goto('http://localhost/login?next=%2F');
   await page.waitForFunction(()=>document.querySelector('#googleLogin').getAttribute('aria-disabled')==='false');
   assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('njw-return-scope')).region),'HK');
   await Promise.all([page.waitForURL('http://localhost/'),one('#googleLogin').click()]);
   await page.waitForFunction(()=>typeof activeRegion!=='undefined'&&activeRegion==='HK'&&document.querySelector('#company').value==='BNY'&&activeOnly);
   await noIntents();
 }
 assert.equal(guestPreferenceReads,0,'anonymous fixture never requests account preferences');
 assert.deepEqual(errors,[]);console.log('Personal workspace passed',width,zh?'ZH':'EN',dark?'dark':'light');
 await context.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
