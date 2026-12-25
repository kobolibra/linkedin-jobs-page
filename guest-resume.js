/* Restore only the visitor's explicit intent, once, after authentication. */
(()=>{
 let intent;try{intent=JSON.parse(sessionStorage.getItem('finance-preview-intent')||'null');sessionStorage.removeItem('finance-preview-intent');}catch{return;}
 if(!intent||Date.now()-intent.at>1800000||Date.now()<intent.at)return;
 // The hero and chart/My Jobs flows have their own exact, one-shot resume
 // state; a generic sign-in action must never override those destinations.
 try{if(['my-jobs','chart-scope','chart-view'].includes(intent.action)||sessionStorage.getItem('nj-hero-query')||sessionStorage.getItem('njw-return-saved')||sessionStorage.getItem('njw-return-scope')||sessionStorage.getItem('njw-return-market-view'))return;}catch{return;}
 const jobsIntent=['search','details','save','block'].includes(intent.action)||(intent.action==='browse'&&intent.route==='roles');
 if(!jobsIntent)return;
 const root=document.getElementById('jobs');if(!root)return;
 let filtered=false,awaitingQuery=false,done=false,observer,timer,queryReady;const deadline=Date.now()+20000;
 function finish(){done=true;observer?.disconnect();if(queryReady)document.removeEventListener('jobsfilterchange',queryReady);clearTimeout(timer);}
 function resume(){
  if(done||Date.now()>deadline){finish();return;}
  // The member bootstrap loads these scripts asynchronously. Restoring a
  // hidden/virtualized list or focusing it before the route exists loses the
  // requested destination, and can bypass the normal desktop JD reader.
  if(!window.NJWRoute||typeof renderReady==='undefined'||!renderReady){requestAnimationFrame(resume);return;}
  window.NJWRoute.show('roles');
  requestAnimationFrame(restore);
 }
 function restore(){
  if(done||awaitingQuery)return;
  if(!filtered){
   filtered=true;
   const context=intent.filters&&typeof intent.filters==='object'?intent.filters:{};
   const region=['all','CN','HK','SG'].includes(context.region)?context.region:intent.region;
   if(['all','CN','HK','SG'].includes(region))document.querySelector('#regions .seg[data-region="'+region+'"]')?.click();
   for(const name of ['city','company','age']){
    const select=document.getElementById(name),value=context[name];
    if(select&&typeof value==='string'&&Array.from(select.options).some(o=>o.value===value)&&select.value!==value){
     select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
    }
   }
   const active=document.getElementById('activeOnlyToggle');
   if(context.activeOnly===true&&active?.getAttribute('aria-pressed')!=='true')active?.click();
   if(!intent.id){
    finish();
    if(intent.action==='search')document.getElementById('search')?.focus({preventScroll:true});
    else if(intent.action==='save'){const toggle=document.getElementById('favToggle');if(toggle?.getAttribute('aria-pressed')!=='true')toggle?.click();}
    else if(intent.action==='block'){const control=document.getElementById('kwToggle');(control?.getClientRects().length?control:document.querySelector('.njw-filter-entry'))?.focus({preventScroll:true});}
    return;
   }
   // Preserve the original exact title lookup so the intended record is
   // reachable even when it was outside the currently mounted virtual rows.
   observer=new MutationObserver(restore);observer.observe(root,{childList:true,subtree:true});
   timer=setTimeout(finish,Math.max(0,deadline-Date.now()));
   if(typeof intent.title==='string'&&intent.title){
    const input=document.getElementById('search');if(input){
     // The input handler is debounced and remounts virtual rows when the
     // query changes. Do not open a transient pre-query mobile JD or act on
     // its old card: wait for the actual completed filtering event.
     awaitingQuery=true;queryReady=()=>{awaitingQuery=false;restore();};
     document.addEventListener('jobsfilterchange',queryReady,{once:true});
     input.value=/^[a-z0-9]+$/i.test(intent.title)&&! /^(and|or|not)$/i.test(intent.title)?intent.title:JSON.stringify(intent.title);
     input.dispatchEvent(new Event('input',{bubbles:true}));return;
    }
   }
  }
  const card=[...root.querySelectorAll('.job')].find(c=>c.dataset.id===intent.id&&c.getClientRects().length);if(!card)return;
  finish();card.scrollIntoView({block:'center',behavior:'instant'});
  if(intent.action==='save'){
   const star=card.querySelector('.star');if(star?.getAttribute('aria-pressed')!=='true'&&!star?.classList.contains('on'))star?.click();
  }
  if(intent.action==='details'){
   const mobileToggle=card.querySelector('.job-jd-toggle'),details=card.querySelector('.job-jd'),summary=details?.querySelector('summary');
   if(mobileToggle){
    if(mobileToggle.getAttribute('aria-expanded')!=='true')mobileToggle.click();
    if(document.querySelector('.njw-reader[open]'))return;
    mobileToggle.focus({preventScroll:true});return;
   }
   if(summary&&!details.open)summary.click();
   if(document.querySelector('.njw-reader[open]'))return; // retain native reader focus
   if(details?.open){summary?.focus({preventScroll:true});return;}
  }
  // Hiding is destructive to the current view; focus its control for confirmation.
  const block=card.querySelector('.ban'),target=intent.action==='block'?(block?.getClientRects().length?block:card.querySelector('.is-favorite .job-more-mobile')):card.querySelector('.job-title');
  (target||card.querySelector('.job-title'))?.focus({preventScroll:true});
 }
 resume();
})();
