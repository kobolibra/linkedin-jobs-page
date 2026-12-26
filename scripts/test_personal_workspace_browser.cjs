// Exercise the shipped UI with local synthetic accounts. Never contacts an identity provider.
const assert=require('node:assert/strict'),fs=require('node:fs'),engines=require('playwright-core');
(async()=>{
 const engine=process.env.PERSONAL_BROWSER||'chromium';
 if(!['chromium','webkit'].includes(engine))throw Error('Unsupported browser '+engine);
 const browser=await engines[engine].launch(engine==='chromium'?{...process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{},args:['--no-sandbox']}:{});
 try{
 for(const [width,zh,dark] of [[1440,false,false],[390,true,true],[320,false,false]]){
 const page=await browser.newPage({viewport:{width,height:860},hasTouch:width<500});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7000);
 const now=Date.now(),since=now-86400000;const entries=new Map();
 const jobs=['New active','Old active','New closed','Old closed'].map((title,i)=>({
   title:title+' analyst',link:'https://www.linkedin.com/jobs/view/'+(123456789+i),company:'BNY',location:'HK',city:'Hong Kong',
   hasJd:true,firstSeen:new Date(since+(i%2?-1:1)*3600000).toISOString(),jobStatus:i<2?'active':'expired',employerType:'direct_employer'
 }));
 let guest=false,version='a'.repeat(64),guestPreferenceReads=0;
 await page.route('**/*',async route=>{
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
 await page.addInitScript(({zh,dark})=>{if(zh)localStorage.setItem('nj-language','zh');if(dark)localStorage.setItem('theme','dark');},{zh,dark});
 await page.goto('http://localhost');await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.JobApplications?.workspaceSummary);
 const one=s=>page.locator(s).first(),tab=k=>one('.njw-sections [data-key="'+k+'"]').click(),close=async()=>{if(await page.locator('.njw-modal[open]').count())await one('.njw-modal[open] .njw-close').click();else await page.evaluate(()=>window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'roles'}})))};
 await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));
 assert.equal(await one('.njw-sections [aria-current]').getAttribute('data-key'),'saved');assert.equal(await page.evaluate(()=>document.body.dataset.njwRoute),'my-jobs');assert.equal(await page.locator('.njw-modal[open]').count(),0);await close();
 await page.evaluate(()=>AccountPreferences.toggleFavorite('ln:123456789'));await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));
 await one('.njw-saved-row').waitFor();assert.equal(await one('.njw-saved-row .job-title').getAttribute('href'),jobs[0].link);await one('.njw-actions-trigger').click();await one('.njw-follow-up').click();
 const dateField=one('.njw-date-field input[type=date]');
 const dateTextVisible=()=>dateField.evaluate(el=>getComputedStyle(el).webkitTextFillColor!=='rgba(0, 0, 0, 0)');
 await dateField.blur();
 assert.equal(await dateField.inputValue(),'');
 assert.equal(await dateTextVisible(),false,'empty native date must not overlap the placeholder');
 await dateField.focus();
 assert.equal(await dateTextVisible(),true,'native date is visible when editing');
 await dateField.fill('2027-01-04');await dateField.blur();
 assert.equal(await dateField.inputValue(),'2027-01-04');
 assert.equal(await dateTextVisible(),true,'a selected date remains visible');
 await dateField.fill('');await dateField.blur();
 assert.equal(await dateTextVisible(),false,'clearing restores the placeholder alone');
 await one('.njw-form-actions .njw-text').click();if(width<761){await one('.njw-actions-trigger').click();await one('.saved-stage-action').click()}else await one('.njw-stage').click();
 assert.equal(await page.locator('.ap-steps button').count(),6);assert.deepEqual(await page.locator('.ap-step-dot').allTextContents(),['1','2','3','4','5','6']);
 assert.equal(await one('#ap-editor-title').textContent(),zh?'申请阶段':'Application stage');
 assert.equal(await one('.ap-steps [data-stage="first"] span:nth-child(2)').textContent(),zh?'一面':'1st Interview');
 assert.equal(await one('.ap-outcomes [data-stage="no_response"]').textContent(),zh?'未回复':'No Response');
 assert.equal(await one('.ap-role').textContent(),jobs[0].title);
 await one('.ap-steps [data-stage="applied"]').click();await one('.application-editor .ap-close').click();
 assert.match(await one('.njw-stage').textContent(),/Applied|已投递/);
 await tab('journey');assert.equal(await one('.njw-journey-totals dd').textContent(),'1');
 const journeyCopy=one('.njw-journey-totals + p'),journeyTitle=one('#my-jobs .njw-page-toolbar h2');
 assert.equal(await journeyCopy.textContent(),zh?'0 个职位正在面试 · 0 个职位曾进入一面。':'0 interviewing now · 0 reached a first interview.');
 assert.equal(await journeyTitle.textContent(),width<500?(zh?'已到达阶段':'Stages reached'):(zh?'申请历程':'Application journey'));
 if(width<500){
 assert.equal(await one('#my-jobs .njw-page-toolbar + p').textContent(),zh?'各阶段累计占比，以 1 个收藏职位为基数':'Cumulative share of 1 saved role');
 assert.equal(await page.locator('.njw-stage-bars>div').count(),7);await one('#my-jobs .njw-page-actions .njw-text').click();await one('dialog.application-journey[open] .ap-chart svg').waitFor();assert.equal(await one('#ap-journey-title').textContent(),zh?'申请历程':'Your application journey');assert.equal(await one('.ap-legend .ap-key-progress').textContent(),zh?'已投递':'Applied');assert.equal(await one('.ap-chart svg .ap-node[data-tone="applied"] .ap-node-label').textContent(),zh?'已投递':'Applied');await one('.application-journey .ap-close').click();}
 else{await one('#my-jobs .njw-inline-flow svg').waitFor();assert.equal(await one('#my-jobs .njw-inline-flow .ap-node[data-tone="applied"] .ap-node-label').textContent(),zh?'已投递':'Applied');assert.equal(await page.locator('dialog.application-journey[open]').count(),0);}
 if(width===1440){
   // Rotate an open Journey across its actual layout breakpoint. Desktop choice survives.
   const switches=page.locator('#my-jobs .njw-flow-switch');
   await switches.last().click();await one('.njw-stage-bars').waitFor();
   await page.setViewportSize({width:720,height:860});await page.getByRole('heading',{name:'Stages reached',exact:true}).waitFor();
   assert.equal(await switches.count(),0);assert.equal(await one('#my-jobs .njw-page-toolbar + p').textContent(),'Cumulative share of 1 saved role');
   // WebKit's non-overlay vertical scrollbar can take 12 CSS px out of its media viewport.
   const gutter=await page.evaluate(()=>innerWidth-document.documentElement.clientWidth);
   await page.setViewportSize({width:721+gutter,height:860});await switches.last().waitFor();assert.equal(await switches.last().getAttribute('aria-pressed'),'true');
   await page.setViewportSize({width,height:860});await switches.first().click();await one('#my-jobs .njw-inline-flow svg').waitFor();
 }
 // Record two actual steps through the editor, then reopen Journey.
 await tab('saved');
 if(await page.evaluate(()=>matchMedia('(max-width:760px)').matches)){
   await one('.njw-actions-trigger').click();
   await one('.saved-actions-sheet .saved-stage-action').click();
 }else await one('.njw-stage').click();
 await one('.ap-steps [data-stage="first"]').click();await one('.ap-steps [data-stage="offer"]').click();await one('.application-editor .ap-close').click();
 await tab('journey');assert.equal(await journeyCopy.textContent(),zh?'0 个职位正在面试 · 1 个职位曾进入一面。其中 1 个随后获得了 Offer。':'0 interviewing now · 1 reached a first interview. One has since received an offer.');
 await tab('task');await one('#my-jobs .njw-page-toolbar .njw-primary').click();await page.locator('.njw-editor input').nth(0).fill('Outside firm');await page.locator('.njw-editor input').nth(1).fill('Risk analyst');await one('.njw-editor .njw-primary').click();
 assert.equal(await page.locator('#my-jobs .njw-page-body article').count(),1);
 let task=await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).find(r=>r.type==='task'));assert.equal(task.source,'outside');
 await close();
 const filter={q:'analyst',region:'all',city:'all',age:'all',company:'all',activeOnly:false,favoriteOnly:false,mode:'full'};
 await page.evaluate(({filter,since})=>{const old=AccountPreferences.snapshot().workspace;AccountPreferences.set('workspace',JSON.stringify([...old,JSON.stringify({id:'scoped-test',type:'search',filter,since})]));window.dispatchEvent(new Event('njw-open-my-jobs'));},{filter,since});
 await tab('search');
 const q='#my-jobs .njw-page-body article';const count=()=>page.locator(q+' .njw-result').count();
 assert.equal(await count(),1);
 async function acknowledge(){
   const card=one(q),toggle=card.locator('.njw-alert-toggle'),matches=card.locator('.njw-alert-results');
   const original=await page.evaluate(()=>AccountPreferences.snapshot().workspace);
   assert.equal(await matches.isVisible(),false);
   await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert.equal(await matches.isVisible(),true);
   await toggle.press('Enter');assert.equal(await matches.isVisible(),false);
   assert.deepEqual(await page.evaluate(()=>AccountPreferences.snapshot().workspace),original);
   await toggle.click();await matches.locator('.njw-group button').click();
 }
 const centers=await one(q+' .njw-card-heading').evaluate(row=>[...row.querySelectorAll('.njw-kicker,.njw-bell,svg')].map(n=>{
   const r=n.getBoundingClientRect();return r.y+r.height/2;
 }));
 assert.equal(centers.length,3);assert.ok(Math.max(...centers)-Math.min(...centers)<=1);
 async function options(h,c){
   await page.locator(q+' .njw-card-actions').first().locator('button').nth(1).click();
   const checks=page.locator('.njw-alert-options input');await checks.nth(0).setChecked(h);await checks.nth(1).setChecked(c);await one('.njw-modal footer .njw-primary').click();
 }
 await options(true,false);assert.equal(await count(),2);
 await options(false,true);assert.equal(await count(),2);
 await options(true,true);assert.equal(await count(),4);
 await acknowledge();assert.equal(await count(),0);
 assert.equal(await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).find(r=>r.type==='search').since),since);
 await options(false,false);assert.equal(await count(),0);
 await options(true,true);assert.equal(await count(),0);
 if(width===320){
   // Real reload into a later publication: B's firstSeen is older than
   // already-acknowledged A; C's is later. Both remain unread.
   await close();assert.ok(await page.evaluate(()=>AccountPreferences.flush()));
   for(const [i,title,offset] of [[4,'Late B',.5],[5,'Late C',2]])jobs.push({...jobs[0],title:title+' analyst',link:'https://www.linkedin.com/jobs/view/'+(123456789+i),firstSeen:new Date(since+offset*3600000).toISOString()});
   version='b'.repeat(64);await page.reload();
   await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&listRuntime?.meta.some(j=>j.displayTitle==='Late B analyst'));
   await page.evaluate(()=>window.dispatchEvent(new Event('njw-open-my-jobs')));await tab('search');
   assert.equal(await count(),2);
   assert.deepEqual((await page.locator(q+' .njw-result').allTextContents()).map(x=>x.match(/Late [BC]/)?.[0]).sort(),['Late B','Late C']);
   await acknowledge();assert.equal(await count(),0);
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
 await page.getByRole('button',{name:'Follow up',exact:true}).click();await one('.njw-editor').waitFor();
 assert.equal(await page.locator('.njw-editor input').nth(1).inputValue(),jobs[0].title);await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await one('.njw-reader h2').textContent(),before);
 await page.getByRole('button',{name:'Follow up',exact:true}).click();await one('.njw-editor .njw-primary').click();let linked=await page.evaluate(()=>AccountPreferences.snapshot().workspace.map(JSON.parse).find(r=>r.job));assert.equal(linked.job,'ln:123456789');assert.equal(linked.source,'role');
 await tab('task');
 const linkedCard=page.locator('#my-jobs article').filter({hasText:jobs[0].title});
 assert.match(await linkedCard.locator('.njw-muted').innerText(),/BNY · Hong Kong · /);
 assert.equal(Object.hasOwn(linked,'city'),false);
 }
 const box=await one('#my-jobs').boundingBox();assert.ok(box.width<=width+1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await close();
 if(width<500){await one('.njw-site-menu summary').click();await one('.njw-site-menu button:first-of-type').click();}else await page.locator('.account-trigger').click();assert.equal(await page.locator('.njw-settings-sheet .njw-setting-row').count(),1);
 if(width<500)assert.equal(await page.locator('#themeToggle').isVisible(),false);await one('.njw-settings-sheet .njw-close').click();
 if(width===390){
   // The local fixture swaps the authenticated server session without the
   // real logout UI. Quiesce the old account just as that UI does, instead
   // of cancelling its in-flight preference request across navigation.
   async function becomeGuest(){
     const drained=await page.evaluate(async()=>{const p=window.AccountPreferences;if(!p)return true;const synced=await p.flush();if(!synced||p.pending().length)return false;p.stop();return true;});
     assert.equal(drained,true,'the old fixture account finishes its sync before being signed out');
     guest=true;await page.goto('http://localhost/?guest=1');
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
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
