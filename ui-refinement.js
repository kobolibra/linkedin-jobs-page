/* Market has four task views. Keep the same DOM and data owners so a reader
   returning to Overview or Citywalk retains region, window and city state. */
(()=>{
 const nav=document.getElementById('marketViews'),charts=document.getElementById('marketCharts');
 const card=charts?.querySelector('.analytics-card'),toggle=document.getElementById('chartsToggle');
 if(!nav||!charts||!card||!toggle)return;
 const tabs=[...nav.querySelectorAll('[role=tab]')],panels=[...card.querySelectorAll('[data-market-panel]')];
 const key='next-journey-charts-folded';
 const guest=()=>!!window.AuthGuest||document.documentElement.dataset.authState==='guest';
 const zh=()=>document.documentElement.lang.startsWith('zh');
 const refreshLabel=()=>{toggle.querySelector('span').textContent=charts.hidden?(zh()?'显示图表':'Show charts'):(zh()?'隐藏图表':'Hide charts')};
 function expanded(open){charts.hidden=!open;toggle.setAttribute('aria-expanded',String(open));refreshLabel();if(!open)window.VizTip?.hide();}
 function scrollToScene(){
   const head=parseFloat(getComputedStyle(nav).getPropertyValue('--njw-global-header-height'))||(innerWidth<=760?58:76);
   // Offset from the natural document position before sticky clamping occurs.
   if(nav.getBoundingClientRect().top>head+2)window.scrollTo({top:scrollY+nav.getBoundingClientRect().top-head,behavior:'instant'});
   else {const gap=parseFloat(getComputedStyle(charts).marginTop)||0,target=head+nav.offsetHeight+gap;if(charts.getBoundingClientRect().top<target-4)window.scrollBy({top:charts.getBoundingClientRect().top-target,behavior:'instant'});}
 }
 function show(view,{scroll=true}={}){
   if(!tabs.some(t=>t.dataset.marketView===view))return;
   if(guest()){if(view!=='overview')window.AuthGuest?.openCharts(view);return false;}
   nav.dataset.marketView=card.dataset.marketView=view;
   for(const tab of tabs){const on=tab.dataset.marketView===view;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;}
   for(const panel of panels)panel.hidden=panel.dataset.marketPanel!==view;
   expanded(true);try{localStorage.setItem(key,'0')}catch{}
   window.VizTip?.hide();
   const top=document.getElementById('top50'),legend=document.getElementById('top50Legend');
   if(view==='top'){
     top.hidden=false;
     if(legend)legend.hidden=top.dataset.view==='table';
     if(typeof top50Rows!=='undefined'&&top50Rows.length)window.Top30Layout?.render(top50Rows,top50Mode);
   }
   if(view==='city'){
     const map=document.getElementById('cnCityMap'),button=document.getElementById('cnCityMapToggle');
     if(map.hidden){if(window.CNCityMap?.show)window.CNCityMap.show();else button.click();} // Citywalk owns its atlas loader
   }
   if(scroll)requestAnimationFrame(scrollToScene);
 }
 for(const tab of tabs)tab.onclick=()=>show(tab.dataset.marketView);
 nav.addEventListener('keydown',e=>{
   const at=tabs.indexOf(e.target);if(at<0)return;
   const i=e.key==='ArrowRight'?(at+1)%tabs.length:e.key==='ArrowLeft'?(at+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:null;
   if(i===null)return;e.preventDefault();tabs[i].focus();show(tabs[i].dataset.marketView);
 });
 // Preserve the old programmatic control IDs, but not their redundant
 // visible accordion buttons. Their jobs are now owned by the market tabs.
 const oldTop=document.getElementById('top50Toggle');
 if(oldTop){oldTop.hidden=true;oldTop.addEventListener('click',()=>show('top'));}
 toggle.onclick=()=>{if(guest()){window.AuthGuest?.openCharts('overview');return;}expanded(charts.hidden);try{localStorage.setItem(key,charts.hidden?'1':'0')}catch{}};
 window.MarketViews={show};
 window.addEventListener('languagechangeui',refreshLabel);
 if(guest()){expanded(true);return;}
 try{expanded(localStorage.getItem(key)!=='1')}catch{expanded(true)}
 // A named destination is safe to restore once the account has authenticated.
 // Never replay a captured mouse position or an old filter automatically.
 const restore=()=>{
  let intent;try{intent=JSON.parse(sessionStorage.getItem('njw-return-market-view')||'null');sessionStorage.removeItem('njw-return-market-view');}catch{return;}
  if(intent&&Date.now()>=intent.at&&Date.now()-intent.at<1800000&&['overview','top','city'].includes(intent.view)){
   window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'market'}}));show(intent.view,{scroll:intent.view!=='overview'});
  }
 };
 Promise.resolve(window.__appScriptsReady).then(restore).catch(()=>{});
})();

for (const button of document.querySelectorAll('.chart-method')) {
  const note=document.getElementById(button.getAttribute('aria-controls'));
  const localize=()=>button.innerHTML=(document.documentElement.lang.startsWith('zh')?'口径':'Method')+RoleUI.icon('method');
  localize();
  addEventListener('languagechangeui',localize);
  button.onclick=()=>{
    note.hidden=!note.hidden;
    button.setAttribute('aria-expanded',String(!note.hidden));
  };
}
