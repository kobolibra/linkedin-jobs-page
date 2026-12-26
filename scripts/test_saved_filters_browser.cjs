// Real packaged member UI: isolated synthetic role/account data, never an actual account or provider.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),engines=require('playwright-core');
const root=path.resolve(process.env.SAVED_FILTER_ASSET_ROOT||'public-assets'),output=path.resolve(process.env.SAVED_FILTER_OUTPUT||'artifacts/saved-filters'),baseline=process.env.SAVED_FILTER_BASELINE==='1';
const engine=process.env.PERSONAL_BROWSER||'chromium',version='f'.repeat(64),now=Date.now();
if(!['chromium','webkit'].includes(engine))throw Error('Unsupported browser');
const roles=[
 ['Investment Banking Analyst','HSBC','CN','Shanghai','direct_employer','active',true],
 ['Compliance Associate','Michael Page','CN','Beijing','recruitment_agency','expired',true],
 ['Risk Analyst','Citi','HK','Hong Kong','direct_employer','active',true],
 ['Operations Associate','Hays','HK','Kowloon','recruitment_agency','expired',false],
 ['Portfolio Analyst','DBS Bank','SG','Singapore','direct_employer','active',true],
 ['Relationship Manager','Randstad','SG','','recruitment_agency','expired',false],
 ['Senior Analyst','Nomura','OTHER','Tokyo','direct_employer','active',false],
 ['Compliance Associate','Michael Page','CN','Beijing','recruitment_agency','active',true],
 ['Hidden Analyst','BlackRock','CN','Shanghai','direct_employer','active',false]
].map(([title,company,location,city,employerType,jobStatus,hasJd],i)=>({title,company,location,city,locationRaw:city,employerType,jobStatus,hasJd,link:'https://www.linkedin.com/jobs/view/'+(910000001+i),firstSeen:new Date(now-i*3600000).toISOString(),postingLastDate:new Date(now-i*3600000).toISOString(),pushTime:new Date(now-i*3600000).toISOString(),...(jobStatus==='expired'?{expiredAt:new Date(now).toISOString()}:{})}));
// Exercise Jobs' exact locationRaw fallback as well as truly missing data.
// Same ID repost and projected cross-ID cycle. Neither resets listing age.
Object.assign(roles[0],{firstSeen:'2026-08-19T16:03:30.747Z',postingLastDate:'2026-12-06',pushTime:'2026-12-06'});
Object.assign(roles[1],{firstSeen:'2026-07-17',postingLastDate:'2026-09-17',pushTime:'2026-09-18T03:35:22Z',repost:true});
roles[3].city='';roles[3].locationRaw='Kowloon, Hong Kong';delete roles[5].expiredAt;
const roleID=i=>'ln:'+(910000001+i),favorites=[0,1,2,3,4,5,6,8].map(roleID),jdText=i=>'Fixture description for '+roles[i].title+'. Original supplied responsibilities include analysis, reporting, and stakeholder communication.';
const shard=id=>{let n=0;for(const c of id)n=(n*31+c.charCodeAt(0))>>>0;return (n%256).toString(16).padStart(2,'0')};
const jdShards={};roles.forEach((r,i)=>{if(r.hasJd){const id=roleID(i),k=shard(id);(jdShards[k]??={})[id]={descriptionText:jdText(i)}}});
const catalog=JSON.parse(fs.readFileSync(path.join(root,'company-logos.json'),'utf8'));
const types={'.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.webp':'image/webp'};
fs.mkdirSync(output,{recursive:true});
async function run(){
 const browser=await engines[engine].launch(engine==='chromium'?{...process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{},args:['--no-sandbox']}:{});
 try{
 const sizes=process.env.SAVED_FILTER_MATRIX==='full'?[1440,768,390,320].flatMap(w=>[false,true].flatMap(zh=>[false,true].map(dark=>[w,zh,dark]))):[[1440,false,false],[1440,true,true],[768,false,true],[390,false,false],[390,true,true],[320,false,false],[320,true,true]];
 for(const [width,zh,dark] of sizes){
   const page=await browser.newPage({viewport:{width,height:width>720?960:844},hasTouch:width<=720});
   const entries=new Map(),errors=[],jdRequests=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url()),p=url.pathname.slice(1)||'index.html';
     if(url.hostname!=='localhost')return route.abort();
     if(p==='auth/session')return route.fulfill({json:{enabled:true,user:{id:'saved-filter-test',name:'Demo'},csrf:'demo'}});
     if(p==='auth/providers')return route.fulfill({json:{enabled:true,providers:['google']}});
     if(p==='auth/preferences'){
       if(req.method()==='GET')return route.fulfill({json:{userId:'saved-filter-test',cursor:entries.size,entries:[...entries.values()]}});
       const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.id,{...op,revision:entries.size+1});return route.fulfill({json:{userId:'saved-filter-test',acknowledged:ops.map(o=>o.id)}});
     }
     if(p==='jobs-index.json')return route.fulfill({json:{jobs:roles,employerModeSchema:1,dataVersion:version,updatedAt:new Date(now).toISOString(),companyLogos:catalog}});
     if(p==='jobs-version.json')return route.fulfill({json:{dataVersion:version}});
     if(p.startsWith('jd-parts/')){jdRequests.push(p);return route.fulfill({json:{details:jdShards[p.replace(/^jd-parts\/|\.json$/g,'')]||{}}});}
     if(p.startsWith('api/'))return route.fulfill({json:{}});
     const local=path.resolve(root,p);if(local.startsWith(root+'/')&&fs.existsSync(local)&&fs.statSync(local).isFile())return route.fulfill({contentType:types[path.extname(local)]||'application/octet-stream',body:fs.readFileSync(local)});
     return route.fulfill({status:404});
   });
   await page.addInitScript(({zh,dark})=>{localStorage.setItem('nj-language',zh?'zh':'en');localStorage.setItem('theme',dark?'dark':'light')},{zh,dark});
   await page.goto('http://localhost/#my-jobs');await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.AccountPreferences&&!!window.JobApplications?.workspaceSummary);
   await page.locator('#my-jobs[data-tab="saved"] .njw-saved-search-field input').waitFor(); // cold #my-jobs must still mount
   await page.evaluate(ids=>{for(const id of ids)AccountPreferences.toggleFavorite(id);AccountPreferences.set('blocked',JSON.stringify(['BlackRock']));window.dispatchEvent(new Event('njw-open-my-jobs'));},favorites);
   const one=s=>page.locator(s).first(),rows=()=>page.locator('.njw-saved-row'),row=i=>page.locator('.njw-saved-row[data-id="'+roleID(i)+'"]');
   const shot=async name=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(output,[engine,width,zh?'zh':'en',dark?'dark':'light',name].join('-')+'.png'),animations:'disabled'});};
   const count=async n=>{await page.waitForFunction(({n})=>document.querySelectorAll('#my-jobs .njw-saved-row').length===n,{n});assert.equal(await rows().count(),n)};
   await count(7);assert.equal(await row(8).count(),0);assert.equal(await row(7).count(),0);
   for(const [i,day] of [[0,'2026-12-06'],[1,'2026-09-18']]){
     const actual=await row(i).evaluate((el,{day,firstSeen,zh})=>{
       const meta=listRuntime.meta.find(m=>m.id===el.dataset.id);
       let group=el.previousElementSibling;
       while(group&&!group.matches('.day-head'))group=group.previousElementSibling;
       return [meta.day,group.querySelector('.day-date').textContent,
         zh?day:JobDates.fullDay(day,{weekday:true}),meta.age,JobDates.calendarAge(firstSeen)];
     },{day,firstSeen:roles[i].firstSeen,zh});
     assert.equal(actual[0],day);assert.equal(actual[1],actual[2]);assert.equal(actual[3],actual[4]);
   }
   await shot('00-default');
   if(baseline){
     await one('.njw-page-actions button').click();await one('.njw-saved-tools select').waitFor();await shot('01-filters');await page.close();continue;
   }
   assert.equal(await page.locator('.njw-saved-row.job .job-heading a.job-title[target="_blank"]').count(),7);
   assert.equal(await page.locator('.njw-saved-row .njw-actions-trigger').count(),7);
   async function marketColor(k,selector){
     if(k==='OTHER')return;
     const actual=await page.evaluate(({k,selector})=>{
       const jobs=getComputedStyle(document.querySelector('#roles .seg[data-region="'+k+'"]')),saved=getComputedStyle(document.querySelector(selector));
       const probe=document.createElement('span');probe.style.backgroundColor=jobs.getPropertyValue('--region-on');probe.style.color=jobs.getPropertyValue('--region-on-ink');document.body.append(probe);
       const expected=getComputedStyle(probe),a=[saved.backgroundColor,saved.color],e=[expected.backgroundColor,expected.color];probe.remove();return {a,e};
     },{k,selector});assert.deepEqual(actual.a,actual.e,'Saved market selection must match Jobs region palette for '+k);
     // Snapshot of actual rendered b60fbc8 colors: parity alone would let a
     // coordinated but unintended recolor on both pages slip through.
     const fills=dark?{all:[192,215,229],CN:[238,160,154],HK:[229,189,104],SG:[173,208,132]}:{all:[25,56,82],CN:[161,59,56],HK:[148,100,28],SG:[81,110,42]};
     const ink=dark?(k==='all'?[18,40,61]:[18,35,52]):[255,255,255];
     const rgb=channels=>'rgb('+channels.join(', ')+')';
     assert.deepEqual(actual.a,[rgb(fills[k]),rgb(ink)],'retain the approved foreground and fill for '+k);
   }
   const pick=async k=>{const selector='.njw-saved-market-pick[data-market="'+k+'"]';await one(selector).click();assert.equal(await one(selector).getAttribute('aria-pressed'),'true');await marketColor(k,selector)};
   const railCounts=async expected=>{for(const [k,n] of Object.entries(expected))assert.equal(await one('.njw-saved-market-pick[data-market="'+k+'"] .njw-market-pick-count').textContent(),String(n));};
   for(const key of ['search','task','journey','saved']){
     const tab=one('#my-jobs .njw-sections [data-key="'+key+'"]');await tab.click();
     assert.equal(await tab.getAttribute('aria-current'),'page');
     assert.equal(await page.locator('#my-jobs .njw-sections [aria-current]').count(),1);
     const rule=await tab.evaluate(el=>getComputedStyle(el).boxShadow);
     assert.ok(rule.includes(dark?'rgb(171, 195, 255)':'rgb(51, 78, 172)')&&rule.includes('0px -2px 0px 0px')&&rule.includes('inset'),'historical My Jobs active underline: '+key+' '+rule);
   }
   const compact=await page.evaluate(()=>matchMedia("(max-width:760px)").matches);
   // Both toolbars share Jobs’ resting All dates face. For a transparent region
   // or mobile input, compare its painted ancestor rather than transparent black.
   const neutral=await page.evaluate(()=>{
     const bg=el=>{for(;el;el=el.parentElement){const c=getComputedStyle(el).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'&&c!=='transparent')return c;}return null;};
     return Object.fromEntries(['','saved-'].flatMap(prefix=>{
       const root=document.getElementById(prefix+'roles');
       const fields=['age','company','search','regions','densityToggle','kwToggle'].map(id=>[prefix+id,bg(root.querySelector('#'+prefix+id))]);
       for(const region of ['CN','HK','SG'])fields.push([prefix+region,bg(root.querySelector('[data-region="'+region+'"]'))]);
       return fields;
     }));
   });
   assert.ok(neutral.age,'Jobs All dates must have a real painted surface');
   assert.equal(neutral.age,dark?'rgb(26, 43, 58)':'rgb(255, 255, 255)','resting reference is the original Jobs All dates surface');
   for(const [control,face] of Object.entries(neutral))assert.equal(face,neutral.age,'neutral surface '+control+' at '+width+'px '+(dark?'dark':'light'));
   const filters=async()=>{await one(!compact?'.saved-scope':'.njw-saved-tool[aria-haspopup="dialog"]').click();await one('.njw-saved-filter-sheet[open]').waitFor()};
   const select=async (group,key)=>{const selector='.njw-saved-filter-sheet [data-'+group+'="'+key+'"]';await one(selector+' input').check();if(group==='market')await marketColor(key,selector);};
   const applyFilter=async()=>{await one('.njw-saved-filter-sheet footer .njw-primary').click();await page.waitForFunction(()=>!document.querySelector('.njw-saved-filter-sheet')?.open)};
   const bounds=async()=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);const close=await page.locator('.njw-saved-filter-sheet[open] footer .njw-primary').count()?await one('.njw-saved-filter-sheet[open] footer .njw-primary').boundingBox():null;if(close){assert.ok(close.x>=-1&&close.x+close.width<=width+1);assert.ok(close.y+close.height<=await page.evaluate(()=>innerHeight)+1);}};
   await railCounts({all:7,CN:2,HK:2,SG:2,OTHER:1});await marketColor('all','.njw-saved-market-pick[data-market="all"]');await bounds();assert.equal(jdRequests.length,0);
   const active=one('#saved-activeOnlyToggle');
   assert.equal(await one('#saved-activeJobCountLabel').textContent(),zh?'个有效职位':'active roles');
   assert.equal(await one('#saved-city option[value=all]').textContent(),zh?'城市':'City');
   assert.equal(await one('#saved-company option[value=all]').textContent(),zh?'全部机构':'All organizations');
   await active.click();await count(4);
   assert.equal(await active.getAttribute('aria-pressed'),'true');
   assert.equal(await active.getAttribute('title'),zh?'取消仅显示有效职位':'Show closed roles too');
   assert.equal(await one('.saved-scope').textContent(),zh?'按收录或重发日期排列':'By date recorded or reposted');
   const chip=one('#my-jobs [data-filter-key=activeOnly]');
   assert.equal(await chip.locator('span').innerText(),zh?'仅看有效':'Active only');
   await pick('HK');await count(1);
   assert.equal(await one('#saved-activeJobCountLabel').textContent(),zh?'个有效职位':'active role');
   await chip.press('Enter');await count(2);
   assert.equal(await active.getAttribute('aria-pressed'),'false');
   assert.equal(await one('#activeOnlyToggle').getAttribute('aria-pressed'),'false');
   await pick('all');await count(7);
   assert.equal(await page.locator('.njw-saved-row .job-state-closed').count(),3);
   for(const i of [1,3,5]){assert.equal(await row(i).locator('.job-state-closed').count(),1);assert.equal(await row(i).locator('.njw-saved-close-date').count(),i===5?0:1);}
   for(const i of [0,2,4,6])assert.equal(await row(i).locator('.job-state-closed,.njw-saved-close-date').count(),0);
   assert.equal(await row(1).locator('.njw-saved-close-date').getAttribute('datetime'),await page.evaluate(value=>JobDates.key(value),roles[1].expiredAt));
   for(const stage of await page.locator('.njw-saved-row .njw-stage').all()){
     if(compact){assert.equal(await stage.isVisible(),false);continue;}
     const css=await stage.evaluate(e=>({display:getComputedStyle(e).display,wrap:getComputedStyle(e).whiteSpace,chevron:getComputedStyle(e,'::after').display,align:getComputedStyle(e).alignItems}));assert.deepEqual(css,{display:'flex',wrap:'nowrap',chevron:'block',align:'center'});
   }
   assert.equal(await row(0).locator('.njw-saved-city').textContent(),'Shanghai');assert.equal(await row(2).locator('.njw-saved-city').textContent(),'Hong Kong');assert.equal(await row(4).locator('.njw-saved-city').textContent(),'Singapore');assert.equal(await row(3).locator('.njw-saved-city').textContent(),'Kowloon');assert.equal(await row(5).locator('.njw-saved-city').count(),0);assert.equal(await row(5).locator('.njw-saved-jd-toggle').count(),0);
   // The menu stays below the market even when city, salary and JD are all missing.
   const center=async (i,selector,axis='y')=>{
     const b=await row(i).locator(selector).first().boundingBox();assert.ok(b,selector);
     return b[axis]+b[axis==='y'?'height':'width']/2;
   };
   const aligned=(a,b)=>assert.ok(Math.abs(a-b)<=1.5,`Expected aligned centers, saw ${a} and ${b}`);
   if(compact){
     const column=await center(0,'.job-right-mobile .tag','x');
     for(let i=0;i<7;i++){
       const tag=await row(i).locator('.job-right-mobile .tag').boundingBox();
       const menu=await row(i).locator('.njw-actions-trigger').boundingBox();
       aligned(tag.x+tag.width/2,column);
       aligned(menu.x+menu.width/2,column);
       assert.ok(menu.y>=tag.y+tag.height,'Menu must sit below market for row '+i);
     }
     aligned(await center(1,'.njw-saved-city'),await center(1,'.njw-actions-trigger'));
   }else{
     aligned(await center(1,'.job-status .age','x'),await center(1,'.njw-saved-close-date','x'));
     aligned(await center(1,'.njw-stage'),await center(1,'.njw-actions-trigger'));
     aligned(await center(1,'.njw-stage'),await center(1,'.njw-saved-close-date'));
   }
   if(!compact){
     const toggle=row(1).locator('.job-history-toggle'),panel=row(1).locator(':scope > .job-history-panel');
     await toggle.click();
     assert.equal(await panel.isVisible(),true);
     const frame=await panel.evaluate(el=>{const s=getComputedStyle(el);return [s.borderTopStyle,s.borderTopWidth,s.borderRadius,s.paddingTop,s.paddingLeft,s.paddingBottom,s.borderLeftWidth];});
     assert.deepEqual(frame,['solid','1px','4px','14px','20px','4px','1px'],'same-title history retains its single historical card frame');
     await shot('06-history-card');
     assert.equal(await panel.getAttribute('id'),await toggle.getAttribute('aria-controls'));
     assert.equal(await panel.locator('.job-history-item').count(),2);
     assert.equal(await panel.locator('.job-history-title').textContent(),roles[1].title);
     assert.equal(await panel.locator('.job-history-current').textContent(),zh?'当前':'Current');
     assert.equal(await panel.locator('[aria-current=true] .job-history-role span').textContent(),'#910000002');
     assert.equal(await toggle.locator('path').getAttribute('d'),'M4 12h.01M12 12h.01M20 12h.01');
     assert.equal(await panel.locator('.job-history-item[aria-current=true]').getAttribute('data-history-id'),roleID(1));
     assert.equal(await panel.locator('[aria-current=true] .job-history-date').getAttribute('datetime'),roles[1].pushTime);
     assert.equal(await page.locator('dialog[open]').count(),0);
     await toggle.press('Escape');assert.equal(await panel.isVisible(),false);
     assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   }
   await row(1).locator('.njw-actions-trigger').click();
   assert.equal(await page.locator('.saved-actions-sheet button').filter({hasText:/Role history|同岗历史/}).count(),compact?1:0);
   assert.equal(await one('.saved-actions-sheet .saved-stage-action').isVisible(),compact);
   assert.equal(await one('.saved-actions-sheet .saved-action-info span').isVisible(),compact);
   const sheet=one('.saved-actions-sheet[open]');
   async function checkSheetPosition(){
     await page.waitForFunction(id=>{
       const s=document.querySelector('.saved-actions-sheet[open]'),trigger=document.querySelector('.njw-saved-row[data-id="'+id+'"] .njw-actions-trigger');
       if(!s||!trigger)return false;
       // The media-query layout may settle before the resize event's menu
       // reflow. Require correct geometry, semantics and hit targets in
       // the same observed frame, not a box followed by a separate RPC.
       const mobile=matchMedia('(max-width:760px)').matches;
       const history=[...s.querySelectorAll('button')].filter(n=>/Role history|同岗历史/.test(n.textContent));
       const hit=node=>{
         if(!node)return false;
         const b=node.getBoundingClientRect();
         return b.width>0&&b.height>0&&node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
       };
       if(history.length!==(mobile?1:0)||!hit(s.querySelector('.njw-follow-up'))||(mobile&&!hit(history[0])))return false;
       const b=s.getBoundingClientRect(),r=trigger.getBoundingClientRect(),near=(a,b)=>Math.abs(a-b)<=1;
       if(mobile)return near(b.left,0)&&near(b.right,document.documentElement.clientWidth)&&near(b.bottom,innerHeight);
       const y=r.bottom+s.offsetHeight+8>innerHeight?r.top-s.offsetHeight-4:r.bottom+4;
       const top=Math.max(8,Math.min(y,innerHeight-s.offsetHeight-8));
       // A stable scrollbar gutter can offset the fixed containing block.
       return near(parseFloat(getComputedStyle(s).left),Math.max(8,r.right-s.offsetWidth))&&near(b.top,top)&&b.bottom<=innerHeight;
     },roleID(1));
   }
   await checkSheetPosition();
   if(!zh&&!dark&&(width===390||width===1440)){
     const original=page.viewportSize(),other=width===390?{width:844,height:390}:{width:390,height:844};
     await page.setViewportSize(other);await checkSheetPosition();
     await page.setViewportSize(original);await checkSheetPosition();
   }
   if(width===390&&!zh&&!dark){
     // After portrait → landscape → portrait, activate rather than merely
     // count the restored menu entry. It must open this exact saved record.
     await sheet.getByRole('button',{name:/Role history|同岗历史/}).click();
     const historyModal=one('dialog.njw-modal.job-action-sheet[open]');
     await historyModal.locator('.job-history-item').first().waitFor();
     assert.equal(await historyModal.locator('.job-history-item').count(),2);
     assert.equal(await historyModal.locator('.job-history-item[aria-current=true]').getAttribute('data-history-id'),roleID(1));
     await historyModal.locator('.njw-close').click();
     await historyModal.waitFor({state:'hidden'});
   }else await page.keyboard.press('Escape');
   await filters();await bounds();await shot('01-filters');await select('market','HK');await select('status','expired');assert.match(await one('.njw-saved-filter-sheet footer .njw-primary').textContent(),/1/);await count(7);
   // Dismissing a draft leaves applied results unchanged.
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.njw-saved-filter-sheet')?.open);await count(7);
   await pick('HK');await count(2);await filters();await select('status','expired');await applyFilter();await count(1);assert.equal(await row(3).count(),1);await railCounts({all:3,CN:1,HK:1,SG:1,OTHER:0});await shot('02-filtered');
   // Query and status/market are intersections, and empty results offer recovery.
   await one('.njw-saved-search-field input').fill('Risk');await count(0);await shot('03-empty');
   await one('#njw-saved-results .njw-page-empty button').click();await count(7);await railCounts({all:7,CN:2,HK:2,SG:2,OTHER:1});

   // Real source ID, lazy shard fetch, desktop and full-screen mobile readers.
   for(const [i,market] of [[0,'CN'],[1,'CN'],[2,'HK'],[4,'SG']]){
     await pick(market);await count(2);const jd=row(i).locator('.njw-saved-jd-toggle');const before=await page.evaluate(()=>scrollY);
     await jd.click();
     {
       await one('.njw-reader[open] .job-jd-text[data-loaded="true"]').waitFor();
       assert.equal(await one('.njw-reader .njw-document').getAttribute('data-id'),roleID(i));assert.match(await one('.njw-reader .job-jd-text').textContent(),new RegExp(roles[i].title));
       if(i===0)await shot('04-jd');
       if(i===2)await page.keyboard.press('Escape');else if(i===4)await page.goBack();else await one('.njw-reader .njw-close').click();
       await page.waitForFunction(()=>!document.querySelector('.njw-reader')?.open&&location.hash==='#my-jobs'&&!history.state?.njwReader);
       await page.waitForFunction(id=>document.activeElement?.closest('.njw-saved-row')?.dataset.id===id,roleID(i));
       await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
       assert.equal(await jd.evaluate(el=>el===document.activeElement),true,'Reader focus must remain on its JD trigger after returning to Saved');
       if(i===0){
         // A real same-destination traversal must not rebuild the already mounted
         // Saved workspace. WebKit can deliver a reader's route notification
         // after focus has returned, which previously detached the trigger.
         const originalTrigger=await jd.elementHandle();
         await page.evaluate(()=>history.pushState(history.state,'',location.href));
         await page.goBack();
         await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
         // Unlike returning from a dialog, a plain browser Back may clear
         // focus natively. What the router must not do is detach the trigger.
         assert.equal(await originalTrigger.evaluate(el=>el.isConnected),true,'Same-route Back must not recreate the Saved list');
         await originalTrigger.dispose();
       }
       assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before)<3);assert.equal(await page.evaluate(()=>document.body.dataset.njwRoute),'my-jobs');
       assert.equal(await row(i).locator('.njw-saved-jd-content').count(),0);
     }
     assert.equal(await one('.njw-saved-market-pick[data-market="'+market+'"]').getAttribute('aria-pressed'),'true');await count(2);
     assert.ok(jdRequests.includes('jd-parts/'+shard(roleID(i))+'.json'));
   }
   const fetched=jdRequests.length;assert.equal(await row(5).locator('.njw-saved-jd-toggle').count(),0);assert.equal(jdRequests.length,fetched);
   await pick('all');await count(7);
   await page.selectOption('#employerMode','direct');await page.waitForFunction(()=>document.documentElement.dataset.renderedEmployerMode==='direct'&&renderReady);await count(4);await railCounts({all:4,CN:1,HK:1,SG:1,OTHER:1});
   await page.selectOption('#employerMode','agency');await page.waitForFunction(()=>document.documentElement.dataset.renderedEmployerMode==='agency'&&renderReady);await count(3);await railCounts({all:3,CN:1,HK:1,SG:1});
   await page.selectOption('#employerMode','full');await page.waitForFunction(()=>document.documentElement.dataset.renderedEmployerMode==='full'&&renderReady);await count(7);
   // Reset on sheet is a draft until applied; native radio accessibility works with keyboard.
   await filters();await select('market','SG');await select('status','active');await one('.njw-saved-filter-sheet footer .njw-text').click();assert.equal(await one('.njw-saved-filter-sheet [data-market="all"] input').isChecked(),true);assert.equal(await one('.njw-saved-filter-sheet [data-status="all"] input').isChecked(),true);await applyFilter();await count(7);
   assert.deepEqual((await page.evaluate(()=>AccountPreferences.snapshot().favs)).sort(),favorites.slice().sort());assert.deepEqual(errors,[]);
   await page.locator('.njw-destinations a[href="#roles"]').click();
   await page.waitForFunction(()=>document.body.dataset.njwRoute==='roles');
   await page.goBack();
   await page.waitForFunction(()=>document.body.dataset.njwRoute==='my-jobs'&&!document.querySelector('.njw-reader[open]'));
   await count(7);
   console.log('Saved filter packed UI passed',engine,width,zh?'ZH':'EN',dark?'dark':'light');
   await page.close();
 }
 if(!baseline){
   // Fresh guest (separate browser context). Only the public packed preview is
   // served; requests for account preferences, directory or JD shards fail.
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),privateRequests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
     const url=new URL(route.request().url()),p=url.pathname.slice(1)||'index.html';if(url.hostname!=='localhost')return route.abort();
     if(p==='auth/session')return route.fulfill({status:401,json:{}});
     if(p==='auth/providers')return route.fulfill({json:{enabled:true,providers:['google']}});
     if(['auth/preferences','jobs-index.json','jobs-version.json'].includes(p)||p.startsWith('jd-parts/')){privateRequests.push(p);return route.fulfill({status:401,json:{}});}
     if(p==='api/public-preview')return route.fulfill({contentType:'application/json',body:fs.readFileSync(path.join(root,'preview-index.json'))});
     const file=p==='login'?'login.html':p,target=path.resolve(root,file);
     if(target.startsWith(root+'/')&&fs.existsSync(target)&&fs.statSync(target).isFile()){
       let body=fs.readFileSync(target);
       if(file==='index.html')body=Buffer.from(body.toString().replace('<html ','<html data-auth-state="guest" ').replace('</head>','<link rel="stylesheet" href="/auth-guest.css?v=2"></head>').replace(/<script src="\/guest-resume\.js\?v=[^"]*" defer><\/script>\n?/,''));
       return route.fulfill({contentType:types[path.extname(target)]||'application/octet-stream',body});
     }
     return route.fulfill(p.startsWith('api/')?{json:{}}:{status:404});
   });
   await page.goto('http://localhost/');await page.waitForFunction(()=>!!window.AuthGuest?.openMyJobs&&typeof renderReady!=='undefined'&&renderReady);
   await page.evaluate(()=>AuthGuest.openMyJobs());await page.locator('.auth-modal[open]').waitFor();
   assert.equal(await page.locator('#my-jobs').count(),0);assert.equal(await page.locator('.njw-saved-jd-toggle').count(),0);assert.deepEqual(privateRequests,[]);assert.deepEqual(errors,[]);
   console.log('Saved filter guest boundary passed',engine);await page.close();
 }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
