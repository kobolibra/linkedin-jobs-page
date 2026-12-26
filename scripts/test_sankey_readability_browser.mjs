/* Actual bundled member route, local synthetic account only.
   Review fixture reproduces approved #25 (20 saved, 15 applied, 6 interviewing,
   1 offer; five CN, nine HK, six SG). Other cases test short and dense paths. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium,webkit} from 'playwright';
import {buildPublicAssets} from './public_assets.mjs';
const repo=resolve(new URL('..',import.meta.url).pathname),assets=resolve(repo,'public-assets');
const captureOnly=process.env.SANKEY_BEFORE==='1',out=resolve(process.env.SANKEY_OUT||resolve(repo,'artifacts/sankey-readability'));
const widths=(process.env.SANKEY_WIDTHS||'390,820,1280,1440').split(',').map(Number),themes=(process.env.SANKEY_THEMES||'light,dark').split(','),languages=(process.env.SANKEY_LANGUAGES||'en,zh').split(',');
const cases=(process.env.SANKEY_SCENARIOS||'review,sparse,dense').split(','),base='http://127.0.0.1:48950',size={390:844,820:960,1280:720,1440:960};
const auth={user:{id:'sankey-local',name:'Fixture member'},enabled:true,csrf:'local-fixture'};
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2'};
if(process.env.SANKEY_REUSE_BUILD!=='1')buildPublicAssets(repo);mkdirSync(out,{recursive:true});
const html=readFileSync(resolve(assets,'index.html'),'utf8').replace('<html lang="en">','<html lang="en" data-auth-state="authenticated">').replace(/<link\b[^>]*\brel=["'](?:preconnect|dns-prefetch)["'][^>]*>/gi,'');
assert.match(html,/porcelain\.css/);
const ver='c'.repeat(64),firstSeen='2026-12-24T02:00:00Z',regionList=['CN','HK','SG','OTHER','UNKNOWN'];
const jobs=Array.from({length:60},(_,i)=>{
 const r=i<5?'CN':i<14?'HK':i<20?'SG':regionList[i%5],city={CN:'Shanghai',HK:'Hong Kong',SG:'Singapore',OTHER:'London',UNKNOWN:''}[r];
 return {title:'Synthetic role '+i,link:'https://www.linkedin.com/jobs/view/'+(765432100+i),company:'BNY',location:r,city,firstSeen,jobStatus:'active',employerType:'direct_employer'};
});
const ids=jobs.map((_,i)=>'ln:'+(765432100+i));
const evidence=[];
const pixelMeasure=()=> {
 const chart=document.querySelector('dialog.application-journey[open] .ap-chart')||document.querySelector('#my-jobs .njw-inline-flow .ap-chart'),svg=chart?.querySelector('svg');
 if(!svg)return null;
 const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
 const m=svg.getScreenCTM(),scale=Math.hypot(m.a,m.b),v=svg.viewBox.baseVal,b=svg.getBBox();
 const groups=[...svg.querySelectorAll('.ap-node')];
 const labels=[...svg.querySelectorAll('.ap-node-label,.ap-region-name,.ap-region-code,.ap-node-value,.ap-node-share')].map(e=>{
  const b=e.getBBox();return {text:e.textContent,font:parseFloat(getComputedStyle(e).fontSize)*scale,x:b.x,y:b.y,w:b.width,h:b.height,node:groups.indexOf(e.closest('.ap-node')),kind:e.classList.contains('ap-node-share')?'share':e.classList.contains('ap-region-name')?'region-name':e.classList.contains('ap-node-label')?'label':'value'};
 });
 return {box:rect(chart),svg:rect(svg),viewBox:[v.x,v.y,v.width,v.height],ink:[b.x,b.y,b.width,b.height],scale,chartClient:[chart.clientWidth,chart.clientHeight],chartScroll:[chart.scrollWidth,chart.scrollHeight],font:Math.min(...labels.filter(l=>l.kind==='label').map(x=>x.font)),share:Math.min(...labels.filter(l=>l.kind==='share').map(x=>x.font)),labels,overflow:document.documentElement.scrollWidth-innerWidth,flows:svg.querySelectorAll('.ap-flow').length,nodes:svg.querySelectorAll('.ap-node').length,rotated:Math.abs(m.b)>Math.abs(m.a),
  heights:groups.map(g=>Number(g.querySelector('rect').getAttribute('height'))),
  linkThickness:[...svg.querySelectorAll('.ap-flow')].map(p=>{const n=p.getAttribute('d').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi).map(Number);return n[9]-n[7];}),
  cue:chart.previousElementSibling?.classList.contains('ap-flow-pan')&&!chart.previousElementSibling.hidden};
};
async function capture(browser,engine,width,theme,language){
 const key=[engine,width,theme,language].join('-'),touch=width<500,height=size[width]||960;
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,locale:language==='zh'?'zh-CN':'en-US',colorScheme:theme,timezoneId:'Asia/Shanghai',reducedMotion:'reduce',serviceWorkers:'block'});
 try{
  await ctx.addInitScript(({theme,language})=>{localStorage.setItem('theme',theme);localStorage.setItem('nj-language',language);},{theme,language});
  const entries=new Map();let revision=0;
  await ctx.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(u.origin!==base)return route.abort();
   if(p==='/auth/session')return json(auth);
   if(p==='/auth/providers')return json({enabled:true,providers:['google']});
   if(p==='/auth/preferences'){if(req.method()==='GET')return json({userId:auth.user.id,cursor:revision,entries:[...entries.values()]});const ops=req.postDataJSON().operations;for(const op of ops)entries.set(op.kind+'\0'+op.item,{...op,revision:++revision});return json({userId:auth.user.id,acknowledged:ops.map(o=>o.id)});}
   if(p==='/jobs-index.json')return json({jobs,employerModeSchema:1,dataVersion:ver,updatedAt:firstSeen});
   if(p==='/jobs-version.json')return json({dataVersion:ver});
   if(p==='/')return route.fulfill({status:200,contentType:'text/html',body:html});
   if(p.startsWith('/api/'))return json({});
   const file=resolve(assets,'.'+decodeURIComponent(p));if(!file.startsWith(assets+'/')||!existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:readFileSync(file)});
  });
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000);
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof renderReady!=='undefined'&&renderReady&&!!window.JobApplications?.workspaceSummary);
  for(const scenario of cases){
   const expected=await page.evaluate(({scenario,ids})=>{
    const n=scenario==='sparse'?3:scenario==='review'?20:60,order=['applied','contact','first','second','final','offer'],events=[];
    const chosen=scenario==='sparse'?[0,5,14]:Array.from({length:n},(_,i)=>i);
    for(const i of chosen){
     const steps=scenario==='sparse'?0:scenario==='review'?i<5?0:i<10?1:i<13?2:i<16?3:i<18?4:i===18?5:6:i%7;
     let ev;
     for(let j=0;j<steps;j++)ev=JobApplications.transition(ev,order[j],{job:ids[i],region:loadedJobs.find(x=>jobId(x.link)===ids[i])?.location||'UNKNOWN',time:Date.now()+i*20+j,id:'test_'+String(i).padStart(8,'0')+'_'+String(j).padStart(8,'0')});
     if(ev&&scenario==='dense'&&i%4===0)ev=JobApplications.transition(ev,'rejected',{job:ids[i],time:Date.now()+i*20+10,id:'reject_'+String(i).padStart(16,'0')});
     else if(ev&&scenario==='dense'&&i%7===0)ev=JobApplications.transition(ev,'no_response',{job:ids[i],time:Date.now()+i*20+11,id:'silent_'+String(i).padStart(16,'0')});
     if(ev)events.push(JSON.stringify(ev));
    }
    AccountPreferences.set('favs',JSON.stringify(chosen.map(i=>ids[i])));AccountPreferences.set('applications',JSON.stringify(events));
    return n;
   },{scenario,ids});
   await page.waitForFunction(n=>JobApplications.workspaceSummary().total===n,expected);
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('njw-open-my-jobs',{detail:{tab:'journey'}})));
   await page.locator('#my-jobs .njw-sections [data-key=journey]').click();
   await page.waitForFunction(n=>document.querySelector('#my-jobs .njw-journey-totals dd')?.textContent===String(n),expected);
   const counts=await page.evaluate(()=>{const d=JobApplications.workspaceSummary();return {total:d.total,applied:d.applied,interviewing:d.interviewing,offers:d.counts.offer,nodes:d.nodes.map(n=>[n.id,n.value]),links:d.links.map(l=>[l.source,l.target,l.value])};});
   if(scenario==='review')assert.deepEqual([counts.total,counts.applied,counts.interviewing,counts.offers],[20,15,6,1]);
   if(touch){
    assert.equal(await page.locator('#my-jobs .njw-stage-bars>div').count(),7);
    await page.screenshot({path:resolve(out,key+'-'+scenario+'-totals.png'),animations:'disabled'});
    await page.locator('#my-jobs .njw-page-actions .njw-text').click();await page.locator('dialog.application-journey[open] .ap-chart svg').waitFor();
   }else await page.locator('#my-jobs .njw-inline-flow svg').waitFor();
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   const s=await page.evaluate(pixelMeasure),name=key+'-'+scenario;
   assert.ok(s);assert.equal(s.nodes,counts.nodes.length);assert.equal(s.flows,counts.links.length);
   function verify(s,name){
    assert.ok(s);assert.equal(s.nodes,counts.nodes.length);assert.equal(s.flows,counts.links.length);
    assert.ok(s.font>=12.5,name+' unreadable label font '+s.font);assert.ok(s.share>=9.5,name+' unreadable percentage '+s.share);
    assert.ok(s.overflow<=1,name+' document overflow');
    assert.equal(s.rotated,false,name+' orientation must remain native');
    const [vx,vy,vw,vh]=s.viewBox,[bx,by,bw,bh]=s.ink;
    assert.ok(bx>=vx-1&&by>=vy-1&&bx+bw<=vx+vw+1&&by+bh<=vy+vh+1,name+' actual SVG ink clipped '+JSON.stringify(s.ink));
    const unit=s.heights[0]/counts.nodes[0][1];
    for(let i=0;i<s.heights.length;i++)assert.ok(Math.abs(s.heights[i]-counts.nodes[i][1]*unit)<.01,name+' node mass '+counts.nodes[i][0]);
    for(let i=0;i<s.linkThickness.length;i++)assert.ok(Math.abs(s.linkThickness[i]-counts.links[i][2]*unit)<.01,name+' link mass '+JSON.stringify(counts.links[i]));
    const labs=s.labels.filter(l=>l.kind!=='share');
    for(let i=0;i<labs.length;i++)for(let j=i+1;j<labs.length;j++){
      const a=labs[i],b=labs[j];if(a.node===b.node)continue;
      const ox=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),oy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
      assert.ok(ox<=2||oy<=2,name+' labels from separate nodes overlap '+a.text+' / '+b.text);
    }
    const pan=s.chartScroll.some((n,i)=>n>s.chartClient[i]+2);assert.equal(s.cue,pan,name+' cue follows actual overflow');
   }
   if(!captureOnly)verify(s,name);
   await page.screenshot({path:resolve(out,name+'.png'),animations:'disabled'});
   const chart=touch?page.locator('dialog.application-journey[open] .ap-chart'):page.locator('#my-jobs .njw-inline-flow .ap-chart');
   if(!touch&&!captureOnly){
    const pan=page.locator('#my-jobs .njw-flow-pan');
    const overflow=s.chartScroll[0]>s.chartClient[0]+2;
    assert.equal(await pan.isVisible(),overflow,name+' horizontal controls only when needed');
    if(overflow){
     const buttons=pan.locator('button');
     assert.ok(await buttons.first().isDisabled());
     await buttons.last().click();
     await page.waitForFunction(()=>document.querySelector('#my-jobs .ap-chart').scrollLeft>0);
     await page.waitForFunction(()=>!document.querySelector('#my-jobs .njw-flow-pan button').disabled);
     await buttons.first().click();
     await page.waitForFunction(()=>document.querySelector('#my-jobs .njw-flow-pan button').disabled);
     assert.ok(await chart.evaluate(el=>el.scrollLeft<=1));
    }
   }
   if(s.chartScroll.some((n,i)=>n>s.chartClient[i]+2)){
    const pos=await chart.evaluate(el=>{el.scrollLeft=el.scrollWidth;el.scrollTop=el.scrollHeight;return [el.scrollLeft,el.scrollTop]});
    assert.ok(pos.some(n=>n>0),name+' full graph is reachable using native scroll');
    await page.waitForTimeout(80);await page.screenshot({path:resolve(out,name+'-end.png'),animations:'disabled'});
    await chart.evaluate(el=>{el.scrollLeft=el.scrollTop=0;});
   }
   evidence.push({name,counts,...s});console.log(name, 'label px',s.font,'share px',s.share,'ink',s.ink,'svg',s.svg.w,s.svg.h,'scroll',s.chartScroll,'client',s.chartClient);
   if(touch){
    if(!captureOnly){
     // Rotate the physical phone while the dialog remains open; test the
     // application's own resize path, not an injected rotated SVG.
     await page.setViewportSize({width:844,height:390});
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     await page.waitForTimeout(120);
     const landscape=await page.evaluate(pixelMeasure);verify(landscape,name+'-landscape');
     await page.screenshot({path:resolve(out,name+'-landscape.png'),animations:'disabled'});
     evidence.push({name:name+'-landscape',counts,...landscape});
     await page.setViewportSize({width,height});await page.waitForTimeout(100);
    }
    await page.locator('dialog.application-journey[open] .ap-close').click();
    assert.equal(await page.locator('dialog.application-journey[open]').count(),0,name+' dismiss');
    assert.equal(await page.locator('#my-jobs .njw-sections [aria-current]').getAttribute('data-key'),'journey',name+' return to journey');
   }
  }
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();}
}
for(const engine of (process.env.SANKEY_BROWSERS||'chromium,webkit').split(',')){
 const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const matrix=widths.flatMap(w=>themes.flatMap(t=>languages.map(l=>[w,t,l])));
  for(let i=0;i<matrix.length;i+=2)await Promise.all(matrix.slice(i,i+2).map(args=>capture(browser,engine,...args)));
 }finally{await browser.close();}
 writeFileSync(resolve(out,'evidence-'+engine+'.json'),JSON.stringify(evidence.filter(x=>x.name.startsWith(engine+'-')),null,2));
}
