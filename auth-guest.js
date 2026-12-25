/* Authentication boundary for the existing homepage; no second page or row renderer. */
(()=>{
 let payload,chartRows,marketBreadthRows,loginDialog,loginLoading;
 const loginUrl='/login?next=%2F';
 const intentKey='finance-preview-intent',stateKey='finance-preview-state',viewKey='njw-return-market-view';
 const chartViews=['overview','top','city'];
 function remember(){try{sessionStorage.setItem(stateKey,JSON.stringify({scroll:scrollY,region:document.querySelector('#regions .seg.active')?.dataset.region||'all',at:Date.now()}));}catch{}}
 function rememberIntent(kind='browse',card){remember();try{
  const route=document.body?.dataset?.njwRoute==='roles'?'roles':'market',region=document.querySelector('#regions .seg.active')?.dataset.region||'all';
  const filters=route==='roles'?{region,city:document.getElementById('city')?.value||'all',company:document.getElementById('company')?.value||'all',age:document.getElementById('age')?.value||'all',activeOnly:document.getElementById('activeOnlyToggle')?.getAttribute?.('aria-pressed')==='true'}:undefined;
  sessionStorage.setItem(intentKey,JSON.stringify({action:kind,id:card?.dataset.id||'',title:card?.querySelector('.job-title')?.textContent||'',region:card?.dataset.region||region,route,filters,at:Date.now()}));
 }catch{}}
 function describeReturn(kind){
  const intro=loginDialog.querySelector('#authIntro');
  if(!intro||loginDialog.querySelector('#continueBrowsing:not([hidden])'))return;
  const zh=document.documentElement.lang.startsWith('zh'),n=typeof listRuntime==='undefined'?0:listRuntime?.meta?.length;
  const jobsCopy=zh?(n?'搜索 '+n+' 个预览职位以外的岗位，收藏职位并跟踪申请。':'搜索全部职位、收藏职位并跟踪申请。')+'登录后返回职位列表。':(n?'Search beyond the '+n+'-role preview, save jobs and track applications. ':'Search all roles, save jobs and track applications. ')+'Return to Jobs after sign-in.';
  const destinations={
   'my-jobs':['Open My Jobs and keep saved roles and follow-ups in sync.','进入我的求职，同步收藏和跟进记录。'],
   'chart-view':['Return to the selected market view.','返回所选市场图表。'],
   'chart-scope':['See all jobs in the selected market scope.','查看所选范围内的全部职位。'],
   details:['Return to this role in Jobs.','返回职位列表中的这条职位。'],
   save:['Return to Jobs and access your saved roles.','返回职位列表，使用收藏功能。'],
   block:['Return to Jobs to manage exclusions.','返回职位列表，管理屏蔽规则。']
  };
  let fromHero=false;
  try{fromHero=!!sessionStorage.getItem('nj-hero-query');}catch{}
  const copy=destinations[kind];
  intro.textContent=copy?copy[zh?1:0]:fromHero||kind==='search'||document.body.dataset.njwRoute==='roles'?jobsCopy:(zh?'登录后返回市场概览，查看完整职位数据。':'Sign in for full access and return to the market.');
 }
 async function open(kind,card){if(kind!=='chart-view')try{sessionStorage.removeItem(viewKey)}catch{}if(kind==='chart-scope'||kind==='chart-view'){remember();try{sessionStorage.removeItem(intentKey)}catch{}}else rememberIntent(kind,card);if(!('HTMLDialogElement' in window)){location.assign(loginUrl);return;}try{if(!loginLoading)loginLoading=prepareLogin();await loginLoading;describeReturn(kind);if(!loginDialog.open){loginDialog.showModal();loginDialog.querySelector('#signInTitle')?.focus({preventScroll:true});window.getSelection?.()?.removeAllRanges();}}catch{loginLoading=null;location.assign(loginUrl);}}
 async function prepareLogin(){
  const styleReady=new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/auth-login-design.css?v=review-fidelity-3';link.onload=resolve;link.onerror=reject;document.head.append(link);});
  const [response]=await Promise.all([fetch(loginUrl,{credentials:'same-origin',cache:'no-store'}),styleReady]);if(!response.ok)throw Error('login unavailable');
  const page=new DOMParser().parseFromString(await response.text(),'text/html');const brand=page.querySelector('.nj-brand');brand.className='auth-brand';const header=page.querySelector('.support-header');header.className='auth-header';header.replaceChildren(brand);const dialog=document.createElement('dialog');dialog.className='auth-page auth-modal';dialog.setAttribute('aria-labelledby','signInTitle');page.querySelector('#signInTitle')?.setAttribute('tabindex','-1');
  for(const selector of ['.auth-header','.auth-layout','.auth-footer']){const node=page.querySelector(selector);if(!node)throw Error('login unavailable');dialog.append(document.importNode(node,true));}
  function forget(){try{
   // A chosen Jobs search example is visible behind the login dialog but
   // never applied to the guest sample. Clear this transient value on cancel.
   const pending=JSON.parse(sessionStorage.getItem('nj-hero-query')||'null'),field=document.getElementById('search');
   if(pending?.q&&field?.value===pending.q)field.value='';
  }catch{}try{
   for(const k of [intentKey,'nj-hero-query','njw-return-saved','njw-return-scope',viewKey])sessionStorage.removeItem(k);
  }catch{}}
  function dismiss(){forget();dialog.close();}
  const close=document.createElement('button');close.type='button';close.className='auth-modal-close';close.setAttribute('aria-label','Close sign-in');close.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m7 7 10 10M17 7 7 17"/></svg>';close.onclick=dismiss;dialog.append(close);dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();});dialog.addEventListener('cancel',forget);dialog.addEventListener('beforetoggle',e=>{if(e.newState==='closed')forget()});dialog.addEventListener('close',()=>{if(!dialog.open)forget();});const back=dialog.querySelector('.auth-footer a[href="/"]');if(back)back.onclick=event=>{event.preventDefault();dismiss();};document.body.append(dialog);loginDialog=dialog;
  const script=document.createElement('script');script.src='/auth-login.js?v=guest-market-1';await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.body.append(script);});
 }
 function entry(event){if(event&&(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey))return;event?.preventDefault();open('browse');}
 function count(){if(!chartRows)return null;const region=document.querySelector('#regions .seg.active')?.dataset.region||'all',company=document.getElementById('company')?.value||'all',city=document.getElementById('city')?.value||'all',age=document.getElementById('age')?.value||'all';return chartRows.filter(j=>(region==='all'||j.location===region)&&(company==='all'||canonicalCompany(j.company)===company)&&(city==='all'||(city==='OTHER'?j.location==='OTHER':cityOf(j)===city))&&ageMatch(age,ageDays(j.firstSeen))).length;}
 function openCharts(view='overview'){
  if(!chartViews.includes(view))view='overview';
  try{for(const k of [intentKey,'nj-hero-query','njw-return-saved','njw-return-scope'])sessionStorage.removeItem(k);sessionStorage.setItem(viewKey,JSON.stringify({view,at:Date.now()}));}catch{}
  open('chart-view');
 }
 // Native buttons supply a real touch/keyboard activation surface over the
 // two static SVG plots. Mobile WebKit does not consistently dispatch click
 // for noninteractive SVG shapes, even with cursor:pointer.
 function coverPlot(id){
  const plot=document.getElementById(id);if(!plot||plot.querySelector('.auth-chart-plot-lock'))return;
  const gate=document.createElement('button');gate.type='button';gate.className='auth-chart-plot-lock';gate.dataset.lockedPlot=id;gate.setAttribute('aria-describedby','guestChartAccess');
  const update=()=>gate.setAttribute('aria-label',document.documentElement.lang.startsWith('zh')?(id==='dist'?'登录后探索招聘地理分布':'登录后探索每日新增职位'):(id==='dist'?'Sign in to explore geographic density':'Sign in to explore daily postings'));
  update();plot.append(gate);return gate;
 }
 function installChartGate(){
  const nav=document.getElementById('marketViews'),charts=document.getElementById('marketCharts');if(!nav||!charts)return;
  const note=document.createElement('button');note.type='button';note.id='guestChartAccess';note.className='auth-chart-access';
  note.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/></svg><span></span>';
  const translate=()=>{const zh=document.documentElement.lang.startsWith('zh');note.querySelector('span').textContent=zh?'登录后探索图表':'Sign in to explore charts';for(const b of charts.querySelectorAll('[data-locked-plot]'))b.setAttribute('aria-label',zh?(b.dataset.lockedPlot==='dist'?'登录后探索招聘地理分布':'登录后探索每日新增职位'):(b.dataset.lockedPlot==='dist'?'Sign in to explore geographic density':'Sign in to explore daily postings'));};translate();addEventListener('languagechangeui',translate);charts.prepend(note);
  for(const tab of nav.querySelectorAll('[role=tab]:not([data-market-view=overview])'))tab.setAttribute('aria-describedby',note.id);
  for(const control of charts.querySelectorAll('button,summary'))if(control!==note)control.setAttribute('aria-describedby',note.id);
  // Keep native scrolling and normal Tab navigation. Capture genuine and
  // programmatic UI events before any chart-specific listeners; passive
  // inspection never reveals a reading, while deliberate activation signs in.
  function targetFor(e){
   const target=e.target?.closest?.('#marketViews button,#marketCharts :is(button,summary,a,#dist,#spark,#marketWidthMap,#marketWidthStrip,#top50,#cnCityMap),#top50Toggle,#cnCityMapToggle');return target||null;
  }
  function requested(e,target){
   const tab=e.target?.closest?.('#marketViews [data-market-view]');
   if(tab){
    const at=chartViews.indexOf(tab.dataset.marketView);
    const to=e.key==='ArrowRight'?(at+1)%chartViews.length:e.key==='ArrowLeft'?(at+chartViews.length-1)%chartViews.length:e.key==='Home'?0:e.key==='End'?chartViews.length-1:at;
    return chartViews[to]||'overview';
   }
   if(target.id==='top50Toggle')return 'top';
   if(target.id==='cnCityMapToggle')return 'city';
   return e.target?.closest?.('[data-market-panel]')?.dataset.marketPanel||'overview';
  }
  function capture(e){
   const target=targetFor(e);if(!target)return;
   const atOverview=target.matches('#marketViews [data-market-view=overview]');
   if(e.type==='keydown'){
    if(e.key==='Tab'||!['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Escape'].includes(e.key))return;
    if(atOverview&&['Enter',' ','Home'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();if(e.key!=='Escape'&&!e.repeat)openCharts(requested(e,target));return;
   }
   if(e.type==='click'||e.type==='auxclick'){
    if(atOverview)return;
    e.preventDefault();e.stopImmediatePropagation();openCharts(requested(e,target));return;
   }
   e.stopImmediatePropagation();
  }
  for(const type of ['click','auxclick','keydown','pointerdown','pointerup','pointermove','pointerover','pointerout','pointerenter','pointerleave','mouseover','mouseout','mousemove','focusin','focusout','touchstart','touchmove','touchend','dragstart'])document.addEventListener(type,capture,true);
 }
 // Only the toolbar shows the aggregate market count. A date heading
 // belongs to the visible sample, grouped by pushTime just like a signed-in list.
 function install(){
  installChartGate();
  addEventListener('pagehide',remember);
  const shell=document.querySelector('.shell'),slot=document.getElementById('headerAccount');
  const sign=document.createElement('a');sign.href=loginUrl;sign.className='auth-guest-sign';sign.innerHTML='Sign in';sign.onclick=entry;
  if(slot)slot.replaceChildren(sign);else{const utility=shell?.querySelector('.header-utility')||document.createElement('div');utility.classList.add('header-utility');utility.append(sign);if(!utility.isConnected)shell?.append(utility);}
  shell?.classList.add('account-host');

  const gate=document.createElement('section');gate.className='auth-guest-gate';gate.setAttribute('aria-label','Full collection');gate.innerHTML='<div class="preview-skeleton" aria-hidden="true"></div><strong>Explore the full job directory</strong><a class="auth-guest-access" href="'+loginUrl+'"><span>Sign in to access all roles</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></a>';gate.querySelector('a').onclick=entry;document.querySelector('.content-row')?.after(gate);
  document.addEventListener('keydown',e=>{if(e.target.id==='search'&&(e.key.length===1||e.key==='Enter')){e.preventDefault();e.stopImmediatePropagation();open('search');}},true);
  // Text insertion through an IME, paste, or an accessibility input method
  // need not emit keydown. Intercept it before the app's input listener can
  // filter the anonymous sample, and keep the exact intended query for login.
  function gateSearchInput(e){
   if(e.target.id!=='search')return;
   e.preventDefault();e.stopImmediatePropagation();
   const field=e.target;
   try{
    const pending=JSON.parse(sessionStorage.getItem('nj-hero-query')||'null');
    const inserted=e.type==='paste'?e.clipboardData?.getData('text/plain'):e.type==='beforeinput'?(e.data??e.dataTransfer?.getData('text/plain')):field.value;
    const q=(pending?.q||inserted||'').trim().slice(0,180);
    field.value=q;
    if(q)sessionStorage.setItem('nj-hero-query',JSON.stringify({q,at:Date.now()}));
   }catch{field.value='';}
   open('search');
  }
  for(const type of ['paste','beforeinput','input'])document.addEventListener(type,gateSearchInput,true);
  document.addEventListener('click',e=>{const target=e.target.closest('.star,.ban,.job-title,.job-jd-toggle,.job-jd summary,.job-jd-analytics,.job-sub-link,#favToggle,#kwToggle,#search');if(!target)return;e.preventDefault();e.stopImmediatePropagation();const kind=target.matches('.star,#favToggle')?'save':target.matches('.ban,#kwToggle')?'block':target.matches('.job-sub-link,#search')?'search':'details';open(kind,target.closest('.job'));},true);
 }
 window.AuthGuest={install,count,openCharts,coverPlot,openChartScope(candidate){
   const city=/^\d{6}$/.test(candidate.city||'')?candidate.city:'',company=typeof candidate.company==='string'?candidate.company.trim().slice(0,160):'';
   if(!city&&!company)return;
   const region=city?'CN':['HK','SG','CN'].includes(candidate.region)?candidate.region:'all';
   try{sessionStorage.setItem('njw-return-scope',JSON.stringify({city,company,region,mode:window.EmployerMode?.current?.()||'full',at:Date.now()}));}catch{}
   open('chart-scope');
 },openMyJobs(){try{sessionStorage.setItem('njw-return-saved',String(Date.now()));}catch{}open('my-jobs');},get overview(){return payload?.previewOverview;},get chartRows(){return chartRows;},get marketBreadthRows(){return marketBreadthRows;},setOverview(data){payload=data;
 const direct=new Set(data.previewOverviewByMode?.direct?.chartBuckets?.map(r=>r[1]));
 const agencies=new Set(data.previewOverviewByMode?.agency?.chartBuckets?.map(r=>r[1]));
 chartRows=(data.previewOverview?.chartBuckets||[]).flatMap(([location,company,postingLastDate,city,locationRaw,count,pushTime,firstSeen])=>Array.from({length:Math.max(0,Math.min(20000,Number(count)||0))},()=>({location,company,employerType:direct.has(company)?'direct_employer':agencies.has(company)?'intermediary':null,firstSeen:firstSeen||'',postingLastDate,city,locationRaw,pushTime,jobStatus:'active'})));marketBreadthRows=(data.previewOverview?.marketBreadthBuckets||[]).flatMap(([location,company,firstSeen,count,pushTime])=>Array.from({length:Math.max(0,Math.min(20000,Number(count)||0))},()=>({location,company,firstSeen,pushTime,jobStatus:'active'})));}};
})();
