/* Authentication boundary for the existing homepage; no second page or row renderer. */
(()=>{
 let payload,chartRows,marketBreadthRows,loginDialog,loginLoading;
 const loginUrl='/login?next=%2F';
 const intentKey='finance-preview-intent',stateKey='finance-preview-state';
 function remember(){try{sessionStorage.setItem(stateKey,JSON.stringify({scroll:scrollY,region:document.querySelector('#regions .seg.active')?.dataset.region||'all',at:Date.now()}));}catch{}}
 function rememberIntent(kind='browse',card){remember();try{sessionStorage.setItem(intentKey,JSON.stringify({action:kind,id:card?.dataset.id||'',title:card?.querySelector('.job-title')?.textContent||'',region:card?.dataset.region||document.querySelector('#regions .seg.active')?.dataset.region||'ALL',at:Date.now()}));}catch{}}
 async function open(kind,card){if(kind==='chart-scope'){remember();try{sessionStorage.removeItem(intentKey)}catch{}}else rememberIntent(kind,card);if(!('HTMLDialogElement' in window)){location.assign(loginUrl);return;}try{if(!loginLoading)loginLoading=prepareLogin();await loginLoading;if(!loginDialog.open){loginDialog.showModal();loginDialog.querySelector('#signInTitle')?.focus({preventScroll:true});window.getSelection?.()?.removeAllRanges();}}catch{loginLoading=null;location.assign(loginUrl);}}
 async function prepareLogin(){
  const styleReady=new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/auth-login-design.css?v=review-fidelity-3';link.onload=resolve;link.onerror=reject;document.head.append(link);});
  const [response]=await Promise.all([fetch(loginUrl,{credentials:'same-origin',cache:'no-store'}),styleReady]);if(!response.ok)throw Error('login unavailable');
  const page=new DOMParser().parseFromString(await response.text(),'text/html');page.querySelector('.auth-tools')?.remove();const dialog=document.createElement('dialog');dialog.className='auth-page auth-modal';dialog.setAttribute('aria-labelledby','signInTitle');page.querySelector('#signInTitle')?.setAttribute('tabindex','-1');
  for(const selector of ['.auth-header','.auth-layout','.auth-footer']){const node=page.querySelector(selector);if(!node)throw Error('login unavailable');dialog.append(document.importNode(node,true));}
  function forget(){try{for(const k of [intentKey,'nj-hero-query','njw-return-saved','njw-return-scope'])sessionStorage.removeItem(k);}catch{}}
  function dismiss(){forget();dialog.close();}
  const close=document.createElement('button');close.type='button';close.className='auth-modal-close';close.setAttribute('aria-label','Close sign-in');close.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m7 7 10 10M17 7 7 17"/></svg>';close.onclick=dismiss;dialog.append(close);dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();});dialog.addEventListener('cancel',forget);dialog.addEventListener('close',()=>{if(!dialog.open)forget();});const back=dialog.querySelector('.auth-footer a[href="/"]');if(back)back.onclick=event=>{event.preventDefault();dismiss();};document.body.append(dialog);loginDialog=dialog;
  const script=document.createElement('script');script.src='/auth-login.js?v=review-fidelity-3';await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.body.append(script);});
 }
 function entry(event){if(event&&(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey))return;event?.preventDefault();open('browse');}
 function count(){if(!chartRows)return null;const region=document.querySelector('#regions .seg.active')?.dataset.region||'all',company=document.getElementById('company')?.value||'all',city=document.getElementById('city')?.value||'all',age=document.getElementById('age')?.value||'all';return chartRows.filter(j=>(region==='all'||j.location===region)&&(company==='all'||canonicalCompany(j.company)===company)&&(city==='all'||(city==='OTHER'?j.location==='OTHER':cityOf(j)===city))&&ageMatch(age,ageDays(j.firstSeen))).length;}
 // Only the toolbar shows the aggregate market count. A date heading
 // belongs to the visible sample, grouped by pushTime just like a signed-in list.
 function install(){
  addEventListener('pagehide',remember);
  const shell=document.querySelector('.shell'),slot=document.getElementById('headerAccount');
  const sign=document.createElement('a');sign.href=loginUrl;sign.className='auth-guest-sign';sign.innerHTML='Sign in <span class="auth-sign-arrow" aria-hidden="true">↗</span>';sign.onclick=entry;
  if(slot)slot.replaceChildren(sign);else{const utility=shell?.querySelector('.header-utility')||document.createElement('div');utility.classList.add('header-utility');utility.append(sign);if(!utility.isConnected)shell?.append(utility);}
  shell?.classList.add('account-host');

  const gate=document.createElement('section');gate.className='auth-guest-gate';gate.setAttribute('aria-label','Full collection');gate.innerHTML='<div class="preview-skeleton" aria-hidden="true"></div><strong>Explore the full job directory</strong><a class="auth-guest-access" href="'+loginUrl+'"><span>Sign in to access all roles</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></a>';gate.querySelector('a').onclick=entry;document.querySelector('.content-row')?.after(gate);
  document.addEventListener('keydown',e=>{if(e.target.id==='search'&&(e.key.length===1||e.key==='Enter')){e.preventDefault();e.stopImmediatePropagation();open('search');}},true);
  document.addEventListener('click',e=>{const target=e.target.closest('.star,.ban,.job-title,.job-jd-toggle,.job-jd summary,.job-jd-analytics,.job-sub-link,#favToggle,#kwToggle,#search');if(!target)return;e.preventDefault();e.stopImmediatePropagation();const kind=target.matches('.star,#favToggle')?'save':target.matches('.ban,#kwToggle')?'block':target.matches('.job-sub-link,#search')?'search':'details';open(kind,target.closest('.job'));},true);
 }
 window.AuthGuest={install,count,openChartScope(candidate){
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
