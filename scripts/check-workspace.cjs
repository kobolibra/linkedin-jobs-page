// Local-only browser fixtures. No sign-in, external requests, or account writes.
const {chromium}=require('playwright-core'), fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 for(const width of [1440,390,820,320]){
  const page=await b.newPage({viewport:{width,height:900}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('runtime',e.stack.slice(0,400))});
  const record={title:'Senior Specialist, Client Operations',location:'HK',company:'BNY',city:'Hong Kong',link:'https://www.linkedin.com/jobs/view/123456789',firstSeen:new Date().toISOString(),jobStatus:'active',hasJd:true,employerType:'direct_employer'};
  const rows=new Map();
  await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname.slice(1)||'index.html';
    if(u.hostname!=='localhost')return route.abort();
    const send=json=>route.fulfill({json});
    if(p==='auth/session')return send({enabled:true,user:{id:'demo',name:'Test'},csrf:'demo'});
    if(p==='auth/preferences'){
     if(req.method()==='GET')return send({userId:'demo',cursor:rows.size,entries:[...rows.values()]});
     const ops=req.postDataJSON().operations;for(const op of ops)rows.set(op.id,{...op,revision:rows.size+1});
     return send({userId:'demo',acknowledged:ops.map(o=>o.id)});
    }
    if(p==='jobs-index.json')return send({jobs:[record],employerModeSchema:1,dataVersion:'a'.repeat(64),updatedAt:record.firstSeen});
    if(p.startsWith('jd-parts/'))return send({details:{'ln:123456789':{descriptionText:'Client service in Hong Kong'}}});
    if(p==='jobs-version.json'||p.startsWith('api/'))return send({});
    if(fs.existsSync(p)&&fs.statSync(p).isFile())return route.fulfill({path:p});
    return route.fulfill({status:404});
  });
  page.setDefaultTimeout(7500);
  await page.goto('http://localhost/');
  const l=s=>page.locator(s).first(), click=s=>l(s).click();
  await l('.job').waitFor({state:'attached'});
  if(width>760){await l('.njw-find input').fill('Operations');await click('.njw-find button:last-child')}else{assert.ok(!await l('.njw-find').isVisible());await l('#search').fill('Operations')}
  await page.waitForFunction(()=>document.querySelector('#search').value==='Operations'&&document.querySelector('.njw-link'));
  await l('#search').fill('Operation');await l('#empty.show').waitFor();
  await l('#search').fill('(operations OR analyst) NOT intern city:"Hong Kong"');
  await l('.job').waitFor({state:'attached'});
  await page.waitForFunction(()=>document.querySelector('.njw-chip')?.textContent.includes('NOT intern'));
  await click('.njw-link');await click('.njw-check input');await click('.njw-modal footer .njw-primary');
  console.log('saved',width);
  await click('.account-trigger');await click('.njw-menu button:nth-of-type(2)');
  assert.equal(await page.locator('.njw-body article').count(),1);
  await click('.njw-body article .njw-group button');
  await page.selectOption('#company',{label:await page.locator('#company option').last().textContent()});
  if(width>720){
    await click('.njw-firm button:last-child');
    await click('.njw-firm button:first-child');
    assert.equal(await l('#age').inputValue(),'0-6');
  }
  await click('#clearFilters');
  await click('.account-trigger');await click('.njw-menu button:nth-of-type(3)');
  await click('.njw-body .njw-group:nth-child(2) button');
  await l('.njw-editor input').fill('Acme');await page.locator('.njw-editor input').nth(1).fill('Analyst');
  await click('.njw-editor button');await l('.njw-body article').waitFor();
  await click('.njw-close');
  await click('.job-jd summary, .job-jd-toggle');
  if(width>720){
    await l('.njw-reader .job-jd-text[data-loaded=true]').waitFor();
    await click('.njw-reader footer button');await page.keyboard.press('Escape');
  }else await l('#jobs .job-jd-text[data-loaded=true]').waitFor();
  const size=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
  console.log('layout',width,size);assert.ok(size[0]<=size[1]+1);assert.deepEqual(errors,[]);
  await page.close();
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
