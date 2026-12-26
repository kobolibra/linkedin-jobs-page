/* Next Journey: reuse the main list engine, account outbox and JD renderer. */
(()=>{
 'use strict';
 // Account-private, immutable acknowledgement batches. Receipt keys are search
 // ID + activation timestamp + employer mode, not a wall-clock cutoff.
 // This keeps a later-delivered role unread even if its firstSeen predates A.
 // Bound the live storage below the browser's account cache/outbox budget.
 const alerts=(()=>{
   const ITEM_BYTES=450,ALERT_BYTES=600000,ACCOUNT_BYTES=800000;
   const bytes=text=>new TextEncoder().encode(text).length;
   const parse=raw=>{try{return JSON.parse(raw)}catch{return null}};
   const roleKey=(id,canonical)=>typeof id==='string'&&id?canonical(id):'';
   const modeOf=r=>r.filter?.mode||r.mode;
   const generation=r=>r&&Number.isSafeInteger(r.since)&&r.since>0&&typeof(r.rid||r.id)==='string'&&['full','direct','agency'].includes(modeOf(r))?JSON.stringify([r.rid||r.id,r.since,modeOf(r)]):null;
   const receipt=r=>r?.type==='alertSeen'&&r.v===1&&typeof r.rid==='string'&&generation(r)&&Array.isArray(r.ids)&&r.ids.length>0&&r.ids.every(x=>typeof x==='string'&&x.length>0);
   function read(values,canonical=id=>id){
     const seen=new Map(),sizes=new Map();let total=0;
     for(const raw of values){
       const r=parse(raw);if(!receipt(r))continue;
       const key=generation(r),size=bytes(raw);
       if(!seen.has(key))seen.set(key,new Set());
       const set=seen.get(key);
       for(const id of r.ids){const stable=roleKey(id,canonical);if(stable)set.add(stable)}
       sizes.set(key,(sizes.get(key)||0)+size);total+=size;
     }
     return {seen,sizes,total};
   }
   function unseen(r,rows,state,timestamp,canonical=id=>id){
     const key=generation(r);if(!key)return [];
     const seen=state.seen.get(key),dedupe=new Set(),cutoff=r.includeHistory?0:r.since;
     return rows.filter(j=>{
       const id=roleKey(j.id,canonical);
       if(!id||dedupe.has(id)||seen?.has(id)||(!r.includeClosed&&j.status!=='active')||!(timestamp(j.coData.date)>cutoff))return false;
       dedupe.add(id);return true;
     });
   }
   function acknowledge(values,r,displayed,canonical=id=>id){
     const key=generation(r);
     if(!key||!values.some(raw=>{const item=parse(raw);return ['search','firm'].includes(item?.type)&&generation(item)===key}))return {error:'stale'};
     const state=read(values,canonical),seen=state.seen.get(key)||new Set();
     const ids=[...new Set(displayed.map(j=>roleKey(j.id,canonical)))].filter(id=>!seen.has(id)).sort();
     const chunks=[];let batch=[];
     function encode(ids){return JSON.stringify({v:1,type:'alertSeen',rid:r.id,since:r.since,mode:r.filter.mode,ids})}
     for(const id of ids){
       if(!id||/[\u0000-\u001f\u007f]/.test(id)||bytes(encode([id]))>ITEM_BYTES)return {error:'tooLong'};
       const next=[...batch,id];
       if(bytes(encode(next))>ITEM_BYTES){chunks.push(encode(batch));batch=[id]}else batch=next;
     }
     if(batch.length)chunks.push(encode(batch));
     const added=chunks.reduce((n,raw)=>n+bytes(raw),0);
     if((state.sizes.get(key)||0)+added>ALERT_BYTES||state.total+added>ACCOUNT_BYTES)return {error:'capacity'};
     return {values:[...values,...chunks],count:ids.length};
   }
   function replace(values,item,remove=false){
     const alert=['search','firm'].includes(item.type),key=generation(item);
     const next=values.filter(raw=>{
       const old=parse(raw);
       if(old?.id===item.id)return false;
       // Remove old generations on disable/delete/re-enable. Retain receipts
       // for the same activation when the user opts into a wider scope.
       if(alert&&receipt(old)&&old.rid===item.id&&(remove||generation(old)!==key))return false;
       return true;
     });
     if(!remove)next.push(JSON.stringify(item));
     return next;
   }
   return {read,unseen,acknowledge,replace,generation};
 })();
 if(typeof module==='object'&&module.exports){module.exports=alerts;return;}
 const $=s=>document.querySelector(s),prefs=window.AccountPreferences;
 const t=(en,zh)=>document.documentElement.lang.startsWith('zh')?zh:en;
 function el(tag,cls='',text=''){
   const e=document.createElement(tag);if(cls)e.className=cls;
   if(text)e.textContent=text;return e;
 }
 function button(text,action,cls=''){
   const b=el('button',cls,text);b.type='button';b.onclick=action;return b;
 }
 function group(...items){const e=el('div','njw-group');e.append(...items);return e;}
 const small=text=>el('p','njw-muted',text);
 const BOOK_ICON='M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',FILTER_ICON='M4 7h10 M18 7h2 M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M4 17h2 M10 17h10 M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0';
 // Touch and mouse focus moved by code (reader open/close) draws no ring; any key restores it.
 addEventListener('pointerdown',()=>{document.documentElement.dataset.input='pointer'},true);
 addEventListener('keydown',()=>{delete document.documentElement.dataset.input},true);
 // Light menus (row ⋯, site menu): one open at a time; outside press, Esc
 // and route changes close them. pointerdown, because WebKit sends no click
 // for a tap on empty page.
 function closeMenus(keep){for(const d of document.querySelectorAll('.njw-role-more[open],.njw-site-menu[open]'))if(d!==keep)d.open=false;}
 document.addEventListener('pointerdown',e=>closeMenus(e.target.closest?.('details>summary,.njw-role-menu,.njw-site-menu>div')?.closest('details')),true);
 document.addEventListener('keydown',e=>{const d=e.key==='Escape'&&document.querySelector('.njw-role-more[open],.njw-site-menu[open]');if(d){d.open=false;d.querySelector('summary').focus({preventScroll:true});}});
 const modal=el('dialog','njw-modal'),head=el('header'),heading=el('h2'),content=el('section','njw-body'),foot=el('footer');
 heading.id='njw-title';modal.setAttribute('aria-labelledby',heading.id);
 modal.append(head,content,foot);document.body.append(modal);
 function show(title,reader=false){
   modal.classList.toggle('njw-reader',reader);modal.removeAttribute('data-scene');modal.classList.remove('njw-personal-sheet','njw-settings-sheet','njw-saved-filter-sheet');
   const back=reader&&narrowNav.matches;
   const close=button(back?'':'×',()=>modal.close(),'njw-close');close.ariaLabel=back?t('Back','返回'):t('Close','关闭');if(back)icon(close,'M19 12H5 M11 6l-6 6 6 6');
   heading.textContent=title;head.replaceChildren(heading,close);content.replaceChildren();foot.replaceChildren();
   if(!modal.open){
     const width=document.documentElement.clientWidth;
     modal.showModal();
     const shift=document.documentElement.clientWidth-width;
     if(shift>0)document.documentElement.style.setProperty("--njw-scrollbar",shift+"px");
   }
   content.scrollTop=0;close.focus({preventScroll:true});
 }
 modal.addEventListener("close",()=>document.documentElement.style.removeProperty("--njw-scrollbar"));
 modal.addEventListener('click',e=>{
   if(e.target!==modal)return;
   const r=modal.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();
 });
 const toast=el('div','njw-toast');toast.setAttribute('role','status');document.body.append(toast);
 let timer;
 function notify(msg,undo){(modal.open?modal:document.body).append(toast);toast.textContent=msg;
   if(undo)toast.append(button(t('Undo','撤销'),undo,'njw-undo'));
   clearTimeout(timer);timer=setTimeout(()=>toast.textContent='',undo?6500:3600);}
 const intent='nj-hero-query';
 function issue(q){
   const key=JobListQuery.compile(q).error;
   if(!key)return '';
   return ({
     quote:t('Close the quotation marks.','请补全引号。'),
     group:t('Check the parentheses.','请检查左右括号。'),
     length:t('Shorten this search.','请简化搜索条件。'),
     term:t('A term is missing. Use * only at the end of a word.','请补全关键词，星号只能放在词尾。')
   })[key];
 }
 function tips(input,onChoose){
   show(t('Search tips','精准搜索'));modal.dataset.scene='tips';
   content.append(small(t('Search titles, firms and cities. English words match in full, ignoring case. Chinese text matches within a phrase. Choose an example to try it.','搜索职位名、机构和城市。英文按整词匹配，不区分大小写，中文支持连续字词。点击示例可填入搜索框。')));
   for(const [example,label] of [
     ['intern',t('Whole word · excludes internal and internship','完整单词，不会命中 internal 或 internship')],
     ['intern*',t('Prefix · includes internship and internal','前缀匹配，包含 internship 和 internal')],
     ['risk analyst',t('Both terms, in any order · same as AND','同时含两个词，顺序不限，等同 AND')],
     ['"fixed income"',t('Exact phrase','连续短语')],
     ['(credit OR market) AND risk -intern',t('Either term plus risk, excluding intern · NOT also works','任选其一，同时含 risk，排除 intern，也可用 NOT')],
     ['title:analyst city:"Hong Kong" -firm:HSBC',t('Limit terms to a title, city or firm','指定职位、城市或机构字段')]
   ]){
     const b=button(example,()=>{
       modal.close();
       if(onChoose){onChoose(example);return;}
       input.value=example;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus({preventScroll:true});
     },'njw-result njw-example');
     b.dataset.sourceLanguage='';content.append(b,small(label));
   }
   foot.append(small(t('NOT → AND → OR. Use parentheses to change the order.','优先顺序为 NOT、AND、OR。用括号改变顺序。')));
 }
 const form=el('form','njw-find'),query=el('input'),submit=el('button'),help=button('',()=>tips(query),'njw-help');
 form.setAttribute('role','search');form.dataset.sourceLanguage='';query.type='search';query.maxLength=180;
 form.append(query,help,submit);$('.nj-hero-left').append(form);
 $('.nj-market-panel').append($('.nj-numbers-foot'));
 // Measure the first line, independent of the title's line count and loaded font.
 const hero=$('.nj-hero-grid'),marketPanel=$('.nj-market-panel');
 function firstBaseline(node){
   const probe=el('i');probe.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
   node.prepend(probe);const y=probe.getBoundingClientRect().top;probe.remove();return y;
 }
 function alignHero(){
   if(!hero.offsetWidth||innerWidth<=760)return;
   const top=firstBaseline($('.nj-title'))-firstBaseline($('#nj-coverage-total'))+parseFloat(getComputedStyle(marketPanel).paddingTop);
   const offset=Math.max(0,top)+'px';
   if(marketPanel.style.getPropertyValue('--hero-offset')!==offset)
    marketPanel.style.setProperty('--hero-offset',offset);
 }
 // Align at the layout breakpoint before observer delivery. Font and content
 // changes may resize the grid too, so never write padding inside the observer.
 let heroFrame=0;
 function queueHeroAlignment(){
   if(!heroFrame)heroFrame=requestAnimationFrame(()=>{heroFrame=0;alignHero();});
 }
 const heroSize=new ResizeObserver(queueHeroAlignment);
 addEventListener('resize',alignHero);
 for(const node of [$('.nj-hero-left'),$('.nj-market-heading')])heroSize.observe(node);
 document.fonts.ready.then(alignHero);addEventListener('languagechangeui',alignHero);
 function searchHero(){
   const has=!!query.value.trim();
   query.placeholder=t('Role, firm or city','职位、机构或城市');query.ariaLabel=query.placeholder;const field=$('#search');if(field)field.placeholder=query.placeholder;
   if(!help.firstChild)icon(help,BOOK_ICON);help.title=help.ariaLabel=t('Search tips and examples','搜索语法与示例');
   submit.textContent=!has?t(innerWidth<=760?'Jobs →':'Browse jobs →','浏览职位 →'):prefs?t('Search →','搜索 →'):t('Sign in to search →','登录搜索 →');
   query.setCustomValidity('');
 }
 searchHero();addEventListener('languagechangeui',searchHero);
 query.addEventListener('input',searchHero);
 form.addEventListener('keydown',e=>e.stopPropagation());
 form.onsubmit=e=>{
   e.preventDefault();
   const q=query.value.trim();
   if(!q){
     if(prefs&&renderReady)resetSearch();
       visitRoles();return;
   }
   const message=issue(q);
   if(message){query.setCustomValidity(message);query.reportValidity();return;}
   if(!prefs){
     try{sessionStorage.setItem(intent,JSON.stringify({q,at:Date.now()}));}catch{}
     $('.auth-guest-sign')?.click();return;
   }
   if(!renderReady){notify(t('Loading roles…','职位加载中…'));return;}
   restore({...defaults(),q});
 };
 // Both public and signed-in modes use the same destination names. A guest
 // must still pass the existing authentication gate for any personal action.
 const nav=el('nav','njw-destinations'),market=el('a'),roles=el('a'),personal=button('',()=>openPersonal());
 market.href='#market';roles.href='#roles';nav.append(market,roles,personal);
 const narrowNav=matchMedia('(max-width:760px)');
 // With classic scrollbars WebKit includes the second gutter in media
 // queries. Pin both edges only where adding that gutter flips the layout.
 function stabilizeNavGutter(){
   const root=document.documentElement, width=innerWidth;
   if(width<=760||width>820){root.removeAttribute('data-njw-gutter');return;}
   const pinned=root.hasAttribute('data-njw-gutter');
   root.setAttribute('data-njw-gutter','');
   const gutter=(width-root.clientWidth)/2;
   root.toggleAttribute('data-njw-gutter',width-gutter>760&&width-2*gutter<=760);
   // When widening from mobile, WebKit can keep desktop rules active
   // after the viewport has settled. Re-evaluate only a stale navigation.
   if(!pinned&&root.hasAttribute('data-njw-gutter'))requestAnimationFrame(()=>{
     if(!root.hasAttribute('data-njw-gutter')||!narrowNav.matches||getComputedStyle(nav).position==='fixed')return;
     const sheet=document.createElement('style');
     sheet.textContent='@media(max-width:760px){.njw-destinations{position:fixed}}';
     document.head.append(sheet);
     void nav.offsetHeight;
     sheet.remove();
   });
 }
 stabilizeNavGutter();
 window.addEventListener('resize',stabilizeNavGutter);
 narrowNav.addEventListener('change',stabilizeNavGutter);
 const more=el('details','njw-site-menu'),summary=el('summary'),links=el('div'),feedback=el('a'),siteAbout=el('a');
 const siteAccount=button('',e=>{e.stopPropagation();more.open=false;if(prefs)$('.account-trigger')?.click();else $('.auth-guest-sign')?.click()}),siteLanguage=button('',()=>{$('#language')?.click();more.open=false}),siteTheme=button('',()=>{$('#themeToggle')?.click();more.open=false});
 siteAbout.href='/about';feedback.href='/?guestbook=1';feedback.dataset.openGuestbook='';links.append(siteAbout,feedback,siteAccount,siteLanguage,siteTheme);more.append(summary,links);$('#headerTools').append(more);
 const paths={market:'M4 19.5v-6 M9.3 19.5V8 M14.6 19.5V4 M20 19.5v-9',roles:'M5 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5a2 2 0 0 1 2-2ZM8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5q9 2 18 0M12 13.8v2',personal:'M8 7.5a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M4 20.5c0-3.9 3.6-6.4 8-6.4s8 2.5 8 6.4'};
 function navIcon(node,key,label){node.replaceChildren();const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',paths[key]);svg.append(path);node.append(svg,el('span','',label));}
 function mountNav(){
   if(narrowNav.matches)siteAbout.after(feedback);else $('.nj-top-nav').append(feedback);
   more.open=false;if(narrowNav.matches)document.body.append(nav);else $('.nj-brand').after(nav);}
 mountNav();narrowNav.addEventListener('change',()=>{mountNav();searchHero()});
 links.addEventListener('click',e=>{if(e.target.closest('a'))more.open=false});
 more.addEventListener('toggle',()=>{if(more.open)closeMenus(more)});
 function navText(){summary.ariaLabel=t('Menu','菜单');siteAbout.textContent=t('About','关于');feedback.textContent=t('Feedback','反馈');siteAccount.textContent=prefs?t('Account & settings','账户与设置'):t('Sign in','登录');siteLanguage.textContent=t('English','简体中文');siteLanguage.title=t('Switch to Simplified Chinese','切换为英文');siteTheme.textContent=t('Switch theme','切换主题');nav.ariaLabel=t('Primary navigation','主导航');navIcon(market,'market',t('Market','市场'));navIcon(roles,'roles',t('Jobs','职位'));navIcon(personal,'personal',t('My Jobs','我的求职'));$('.nj-by-market').firstChild.textContent=t('By market ','按市场 ');}
 navText();addEventListener('languagechangeui',navText);$('.nj-by-market').onclick=e=>{const b=e.currentTarget,v=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!v));$('#coverageRegions').hidden=v;};
 function route(key,push=true){
   key=['roles','my-jobs'].includes(key)?key:'market';
   if(key==='my-jobs'&&!prefs){openPersonal();return;}
   const changed=document.body.dataset.njwRoute!==key;document.body.dataset.njwRoute=key;closeMenus();
   if(push&&location.hash!=='#'+key)history.pushState(history.state,'','#'+key);
   for(const [n,k] of [[market,'market'],[roles,'roles'],[personal,'my-jobs']]){if(k===key)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');}
   if(changed||push){window.scrollTo({top:0,behavior:'instant'});requestAnimationFrame(()=>{if(key==='roles'){$('#jobs')._jobView?.resize();$('#roles').focus({preventScroll:true});}});}
 }
 function openPersonal(){if(!prefs){if(window.AuthGuest?.openMyJobs)AuthGuest.openMyJobs();else $('.auth-guest-sign')?.click();return;}route('my-jobs');window.dispatchEvent(new Event('njw-open-my-jobs'));}
 window.NJWRoute={show:route};window.addEventListener('njw-route',e=>route(e.detail?.route));window.addEventListener('njw-open-my-jobs',()=>{if(prefs)route('my-jobs');});
 for(const [b,k] of [[market,'market'],[roles,'roles']])b.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();route(k)};
 function hashRoute(){
   const hash=location.hash.slice(1);
   if(prefs&&readerRoute()){
     const from=readerRoute()[1];
     route(from,false);
     if(typeof renderReady!=='undefined'&&renderReady)requestAnimationFrame(resumeReader);
     return;
   }
   if(hash==='my-jobs'){
     // popstate and hashchange may straddle a paint. Returning to the mounted
     // workspace is not a new visit: rebuilding it detaches the focused JD
     // and resets its scroll. A cold #my-jobs still mounts after data is ready.
     if(prefs&&document.body.dataset.njwRoute==='my-jobs'&&$('#my-jobs[data-tab]'))return;
     if(prefs&&!(typeof renderReady!=='undefined'&&renderReady)){route('my-jobs',false);return;}
     if(!prefs&&!$('.auth-guest-sign'))return;
     openPersonal();
   }else route(hash,false);
 }
 hashRoute();addEventListener('hashchange',hashRoute);addEventListener('popstate',hashRoute);
 if(location.hash==='#my-jobs')addEventListener('employermodescoped',()=>{if(location.hash==='#my-jobs')setTimeout(hashRoute,0)},{once:true});
 if(!prefs){
   const gate=button('',()=>$('.auth-guest-sign')?.click(),'njw-preview-access'),toolbar=$('#roles'),guestCount=el('strong','njw-guest-count'),guestFilters=button('',previewFilters,'njw-filter-entry');
   toolbar.classList.add('njw-guest-toolbar');$('.desk-heading').append(gate);$('.desk-quick').after(guestFilters);
   // The guest Jobs toolbar must not silently fill the hidden Market hero.
   // Display the chosen query, but do not dispatch input/filter the sample:
   // the same named intent is applied to the full list only after sign-in.
   const peekTips=button('',()=>tips(searchEl,example=>{
     searchEl.value=example;
     try{sessionStorage.setItem(intent,JSON.stringify({q:example,at:Date.now()}));}catch{}
     $('.auth-guest-sign')?.click();
   }),'njw-help');$('.search').append(peekTips);
   const previewActions=el('div','njw-actions njw-guest-result-actions'),previewControls=el('div','njw-result-controls'),previewReset=$('#clearFilters');
   previewReset.classList.add('njw-query-reset');previewControls.append(previewReset);previewActions.append(previewControls);const scope=el('aside','njw-sample'),coverage=el('span'),guidance=el('div');scope.setAttribute('aria-live','polite');scope.setAttribute('aria-atomic','true');scope.append(guestCount,coverage,guidance);toolbar.after(scope,previewActions);
   let cachedOverview,marketTotals;
   function translate(){
     $('#jobsHeading').textContent=t('Jobs','职位');gate.textContent=t('Sign in →','登录 →');guestFilters.textContent=t('Filters','筛选');if(!peekTips.firstChild)icon(peekTips,BOOK_ICON);peekTips.ariaLabel=peekTips.title=t('Search tips and examples','搜索语法与示例');
     const overview=window.AuthGuest?.overview;scope.hidden=!overview||!listRuntime;if(scope.hidden)return;
     // Market coverage describes the currently published aggregate in this recruitment
     // mode. City, institution and age narrow the sample, not that denominator.
     if(overview!==cachedOverview){cachedOverview=overview;marketTotals={all:overview.total,CN:0,HK:0,SG:0};for(const [r,,,,,count] of overview.chartBuckets||[])if(r==='CN'||r==='HK'||r==='SG')marketTotals[r]+=Number(count)||0;}
     const region=document.querySelector('#regions .seg.active')?.dataset.region||'all',shown=listRuntime.view.rows.length;
     const market=({all:t('all three markets','全部三个市场'),CN:t('mainland China','中国内地'),HK:t('Hong Kong','中国香港'),SG:t('Singapore','新加坡')})[region];
     const n=Number(marketTotals[region]).toLocaleString(document.documentElement.lang);
     guestCount.textContent=shown+t(shown===1?' preview role':' preview roles',' 个预览职位');
     coverage.textContent=t(' · '+n+' active in '+market,' · '+market+'共有 '+n+' 个有效职位');
     guidance.textContent=t('Filters apply to this sample. Sign in for full search.','筛选仅作用于此样本。登录后可搜索完整职位。');
   }
   function previewFilters(){show(t('Preview filters','预览筛选'));modal.dataset.scene='filters';const form=el('form','njw-editor');content.append(form);const entries=[];
     for(const [sel,name] of [['#city',t('City','城市')],['#company',t('Institution','机构')],['#age',t('Days since first seen','距首次收录天数')]]){
       const source=$(sel),input=source.cloneNode(true),label=el('label','',name);input.removeAttribute('id');input.className='';input.value=source.value;label.append(input);form.append(label);entries.push([source,input]);
     }content.append(small(t('Applies to the public sample only. Sign in to search all roles or save exclusions.','仅筛选公开样本。搜索完整职位或保存屏蔽规则需要登录。')));
     const done=button(t('Show preview roles','查看预览职位'),()=>{for(const [s,i] of entries)if(s.value!==i.value){s.value=i.value;s.dispatchEvent(new Event('change',{bubbles:true}));}modal.close();},'njw-primary');
     foot.append(button(t('Reset filters','重置筛选'),()=>{for(const [,i] of entries)i.value='all'}),done);form.onsubmit=e=>{e.preventDefault();done.click();};
   }
   translate();addEventListener('languagechangeui',translate);document.addEventListener('jobsfilterchange',translate);return;
 }

 const listHelp=button('',()=>tips(searchEl),'njw-help');
 const inlineClear=button('×',()=>{searchEl.value='';searchEl.dispatchEvent(new Event('input',{bubbles:true}));searchEl.focus({preventScroll:true});},'njw-clear-input');
 inlineClear.ariaLabel=t('Clear search','清除搜索词');inlineClear.hidden=!searchEl.value;listHelp.classList.add('njw-list-guide');
 $('.search').append(inlineClear);searchEl.addEventListener('input',()=>{inlineClear.hidden=!searchEl.value;});
 $('.search .s-key').after(listHelp);
 function translateHelp(){if(!listHelp.firstChild)icon(listHelp,BOOK_ICON);listHelp.title=listHelp.ariaLabel=t('Search tips and examples','搜索语法与示例')}
 translateHelp();addEventListener('languagechangeui',translateHelp);
 const defaults=()=>({q:'',region:'all',city:'all',age:'all',company:'all',activeOnly:false,favoriteOnly:false,mode:currentMode()});
 const state=()=>({q:searchEl.value.trim(),region:activeRegion,city:activeCity,age:ageEl.value,company:companyEl.value,activeOnly,favoriteOnly:favOnly,mode:currentMode()});
 async function restore(s){
   if(!renderReady||s.mode!==currentMode()){notify(t('Select the matching recruitment mode first.','请先切换到对应招聘模式'));return;}
   if(/^map:\d{6}$/.test(s.city)&&!Array.from(cityEl.options).some(o=>o.value===s.city)){
     const ready=await window.CNCityMap?.ensureFilter?.(s.city.slice(4));
     if(!ready||s.mode!==currentMode()){notify(t('This city is unavailable in this snapshot.','当前快照无法定位这个城市。'));return;}
   }
   for(const [control,v] of [[cityEl,s.city],[companyEl,s.company],[ageEl,s.age]]){
     if(!Array.from(control.options).some(o=>o.value===v)){notify(t('This filter is unavailable in this snapshot.','当前数据中没有对应条件'));return;}
   }
   modal.close();clearTimeout(_searchTimer);cancelAnimationFrame(_searchFrame);
   searchEl.value=s.q;query.value=s.q;companyEl.value=s.company;ageEl.value=s.age;
   activeOnly=s.activeOnly;favOnly=s.favoriteOnly;favEl.classList.toggle('active',favOnly);
   activeCity=cityEl.value=s.city;
   if(s.city.startsWith('map:'))cityEl.dispatchEvent(new Event('change'));
   else if(s.region==='OTHER')cityEl.dispatchEvent(new Event('change'));else setRegion(s.region);
   if(document.body.dataset.njwRoute==='my-jobs')window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'roles'}}));
   visitRoles();
 }
 const modeName=m=>({full:t('All employers','全部模式'),direct:t('Direct','直招'),agency:t('Agency','中介')})[m];
 function tokens(s){
   const parts=[];
   if(s.q)parts.push(['q',s.q]);
   if(s.region!=='all')parts.push(['region',s.region]);
   if(s.city!=='all'&&s.city!=='OTHER')parts.push(['city',Array.from(cityEl.options).find(o=>o.value===s.city)?.textContent||s.city]);
   if(s.company!=='all')parts.push(['company',s.company]);
   if(s.age!=='all')parts.push(['age',Array.from(ageEl.options).find(o=>o.value===s.age)?.textContent||s.age]);
   if(s.activeOnly)parts.push(['activeOnly',t('Active only','仅看有效')]);
   if(s.favoriteOnly)parts.push(['favoriteOnly',t('Saved roles','已收藏')]);
   return parts;
 }
 const description=s=>[modeName(s.mode),...tokens(s).map(x=>x[1])].join(' · ');
 const workspaceValues=()=>JSON.parse(prefs.get('workspace')||'[]'),canonicalRole=id=>prefs.jobKey(id);
 const records=(values=workspaceValues())=>values.flatMap(raw=>{
   try{const r=JSON.parse(raw);if(!r||typeof r.id!=='string'||!['search','firm','task'].includes(r.type))return [];
     if(r.type!=='task'&&(!r.filter||typeof r.filter.q!=='string'||typeof r.filter.company!=='string'))return [];
     if(r.type==='task'&&(typeof r.title!=='string'||typeof r.firm!=='string'||typeof r.date!=='string'))return [];
     return [r];
   }catch{return [];}
 });
 function write(item,remove=false){
   const encoded=JSON.stringify(item);
   if(encoded.length>500&&!remove){notify(t('Shorten the text to save.','请缩短输入内容后保存'));return false;}
   const values=alerts.replace(workspaceValues(),item,remove);
   prefs.set('workspace',JSON.stringify(values));refresh();return true;
 }
 const cityLoads=new Map();
 const mapId=f=>/^map:(\d{6})$/.exec(f?.city||'')?.[1];
 const cityReady=f=>!mapId(f)||[...cityEl.options].some(o=>o.value===f.city);
 function paintSavedSearches(){
   refresh();
   if(document.body.dataset.njwRoute==='my-jobs'&&activePersonalTab==='search'&&!modal.open)dashboard('search');
 }
 function warmCity(f,retry=false){
   const id=mapId(f);
   if(!id||cityReady(f)||!window.CNCityMap?.ensureFilter||cityLoads.get(id)==='pending'||(!retry&&cityLoads.get(id)==='failed'))return;
   cityLoads.set(id,'pending');
   Promise.resolve().then(()=>window.CNCityMap.ensureFilter(id)).then(ok=>{cityLoads.set(id,ok?'ready':'failed');paintSavedSearches()},()=>{cityLoads.set(id,'failed');paintSavedSearches()});
 }
 addEventListener('citywalkready',()=>requestAnimationFrame(paintSavedSearches));
 function matches(s,preferences){
   if(!renderReady||!listRuntime||s.mode!==currentMode())return [];
   const result=JobListQuery.query(listRuntime.meta,{...s,q:s.q.toLowerCase(),favorites:preferences?.favs||[...favs],keywords:preferences?.blockedKw||[...blockedKw],blocked:preferences?.blocked||[...blocked]});
   return result.indices.map(i=>listRuntime.meta[i]);
 }
 function newRoles(r,receipts){
   if(!Number.isSafeInteger(r.since)||r.since<=0||!r.filter)return [];
   return alerts.unseen(r,matches(r.filter),receipts,JobDates.timestamp,canonicalRole);
 }
 function markSeen(r,list,tab){
   const result=alerts.acknowledge(workspaceValues(),r,list,canonicalRole);
   if(result.error){
     notify(result.error==='capacity'?t('Seen-history storage is full. Remove or disable an unused alert; no matches were marked.','已阅记录达到容量上限。移除或停用不再使用的提醒后重试；此次未标记任何匹配。'):result.error==='tooLong'?t('A role identifier is too long to store safely. No matches were marked.','部分职位标识过长，无法安全同步；此次未标记任何匹配。'):t('Alert settings changed. Reopen the alert to review its matches.','提醒设置已变更，请重新打开后查看匹配。'));
     return;
   }
   prefs.set('workspace',JSON.stringify(result.values));refresh();dashboard(tab);
 }
 function register(filter,type='search'){
   const same=records().find(r=>r.type===type&&JSON.stringify(r.filter)===JSON.stringify(filter));
   if(same){manage(same);return;}
   manage({id:crypto.randomUUID(),type,filter,since:0},true);
 }
 function alertScope(history,closed){
   return [history?t('New & historical','新增及历史'):t('New only','仅新增'),closed?t('Active & closed','有效及失效'):t('Active only','仅有效')].join(' · ');
 }
 function manage(r,fresh=false){
   show(fresh?t('Save search','保存搜索'):t('Search settings','搜索设置'));modal.classList.add('njw-personal-sheet');
   const found=matches(r.filter);toast.textContent='';
   const abstract=el('section','njw-summary');abstract.append(el('p','njw-kicker',modeName(r.filter.mode)),el('h3','',tokens(r.filter).map(x=>x[1]).join(' · ')||t('All roles','全部职位')),small(found.filter(j=>j.status==='active').length+' '+t('active matches now','条当前有效匹配')));content.append(abstract);
   function option(label,value,host=content){
     const wrap=el('label','njw-check'),input=el('input');input.type='checkbox';input.checked=value;
     wrap.append(input,label);host.append(wrap);return input;
   }
   const enabled=option(t('Notify me in My Jobs','在「我的求职」提醒我'),!!r.since);
   const options=el('fieldset','njw-alert-options');options.append(el('legend','',t('Alert scope','提醒范围')));
   const historical=option(t('Include roles first seen before this alert','包含开启前已收录的职位'),!!r.includeHistory,options);
   const closed=option(t('Include closed roles','包含已失效职位'),!!r.includeClosed&&!r.filter.activeOnly,options);
   closed.disabled=!!r.filter.activeOnly;
   if(r.filter.activeOnly){
     const hint=small(t('To include closed roles, turn off Active only in Jobs and save a new search.','如需失效职位，请先在职位列表关闭「仅有效」，再保存新搜索。'));hint.id='njw-closed-scope-hint';closed.setAttribute('aria-describedby',hint.id);options.append(hint);
   }
   if(r.filter.age!=='all'||r.filter.favoriteOnly)options.append(small(t('Date and saved-only filters may further limit matches.','日期或仅收藏条件仍会限制匹配范围。')));
   const summary=el('div','njw-alert-summary'),scopeLabel=el('strong');scopeLabel.setAttribute('aria-live','polite');
   summary.append(scopeLabel,small(t('In My Jobs when you return. Saved filters and exclusions still apply. No email or push.','下次访问时在「我的求职」查看。已保存的筛选与屏蔽条件仍适用，不发送邮件或推送。')));
   const updateScope=()=>{scopeLabel.textContent=!historical.checked&&!closed.checked?t('New active roles only','仅新增且有效的职位'):alertScope(historical.checked,closed.checked);};
   closed.onchange=historical.onchange=updateScope;updateScope();
   const enabledState=()=>{options.disabled=!enabled.checked;options.hidden=summary.hidden=!enabled.checked;};
   enabled.onchange=enabledState;enabledState();content.append(options,summary);
   foot.append(button(t('Cancel','取消'),()=>fresh?modal.close():dashboard('search')),button(t('Save','保存'),()=>{
     const next={...r,since:enabled.checked?(r.since||Date.now()):0};
     delete next.includeHistory;delete next.includeClosed;
     if(enabled.checked&&historical.checked)next.includeHistory=true;
     if(enabled.checked&&!closed.disabled&&closed.checked)next.includeClosed=true;
     // Legacy wall-clock receipts cannot identify what was actually displayed.
     // New receipts use exact IDs; scope expansion does not reset them.
     delete next.seenThrough;
     if(write(next)){if(fresh)modal.close();else dashboard('search');notify(t('Saved in My Jobs','已保存至我的求职'));}
   },'njw-primary'));
 }
 const actions=el('div','njw-actions'),firmBar=el('div','njw-firm');
 actions.dataset.sourceLanguage='';$('#roles').after(actions);
 const trigger=$('.account-trigger'),accountPanel=$('#accountPanel');modal.id='njw-dialog';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',modal.id);
 const page=el('section','njw-page');page.id='my-jobs';page.dataset.sourceLanguage='';
 const pageHeading=el('div','njw-page-heading'),pageNav=el('nav','njw-sections'),pageContent=el('div','njw-page-body');
 page.append(pageHeading,pageNav,pageContent);($('.wrap')||$('.shell')).append(page);
 let activePersonalTab='saved',pendingWorkspace=false,profileObserver=null;
 const personalActive=()=>document.body.dataset.njwRoute==='my-jobs';
 function navigateRoles(){if(modal.open)modal.close();window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'roles'}}));visitRoles();}
 function closeForPersonal(){
   if(!modal.open)return;
   if(modal.onclose){
     modal.onclose=null;
     if(history.state?.njwReader)history.replaceState(null,'',readerRoute()?'#'+readerRoute()[1]:location.href);
     delete heading.dataset.sourceLanguage;delete modal.dataset.savedReader;
   }
   modal.close();
 }
 function showSettings(){
   show(t('Account & settings','账户与设置'));modal.classList.add('njw-personal-sheet','njw-settings-sheet');
   trigger.setAttribute('aria-expanded','true');
   const name=accountPanel.querySelector('.account-user')?.textContent||t('My account','我的账户'),status=accountPanel.querySelector('.account-status');
   const identity=el('div','njw-profile-row'),monogram=el('span','njw-profile-monogram',Array.from(name.trim())[0]?.toUpperCase()||'•'),copy=el('div','njw-profile-copy'),statusCopy=small(status?.textContent||'');
   copy.append(el('strong','',name),statusCopy);identity.append(monogram,copy,button(t('Sync now','立即同步'),()=>accountPanel.querySelector('.account-sync-now')?.click(),'njw-text'));
   profileObserver?.disconnect();profileObserver=new MutationObserver(()=>{statusCopy.textContent=status?.textContent||''});if(status)profileObserver.observe(status,{childList:true,subtree:true,characterData:true});
   content.append(identity);
   const row=(glyph,label,value,onClick)=>{
     const item=button('',onClick,'njw-setting-row');
     const symbol=el('span','njw-setting-icon');icon(symbol,glyph);item.append(symbol,el('span','',label),el('span','njw-setting-value',value||''),el('span','njw-chevron','›'));return item;
   };
   content.append(el('h3','njw-kicker',t('Help & privacy','帮助与隐私')),
     row('M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',t('Account & privacy','账户与隐私'),'',()=>location.assign('/privacy')));
   foot.append(button(t('Sign out','退出登录'),()=>accountPanel.querySelector('.account-logout')?.click(),'njw-text'),
     button(t('Go to My Jobs  →','进入我的求职 →'),()=>dashboard('saved'),'njw-text'));
 }
 trigger.onclick=showSettings;
 if(location.hash==='#settings'){history.replaceState(null,'','#market');showSettings();}
 modal.addEventListener('close',()=>{trigger.setAttribute('aria-expanded','false');profileObserver?.disconnect();profileObserver=null;});
 // The company summary keeps a single data source: rearrange its existing
 // metric nodes instead of inventing a second set of counts.
 const coKpis=$('#coPanel .co-kpis'),weekly=el('section','njw-firm-weekly'),weekTitle=el('h3','njw-firm-caption'),postedNote=small(''),newNote=small('');
 const fresh=$('#coFresh').parentElement,coStatus=$('#coStatus');
 coKpis.firstElementChild.after(coStatus);
 weekly.append(weekTitle,fresh,postedNote,firmBar,newNote);coKpis.after(weekly);
 const regionDetails=el('details','njw-firm-regions'),regionTitle=el('summary');
 regionDetails.append(regionTitle,$('#coRegions'));$('#coAxisSec').after(regionDetails);
 const deep=button('',()=>{const section=$('#coCloseSec');(section.hidden?$('#coPanel .co-foot'):section).scrollIntoView({block:'start',behavior:'auto'});},'njw-firm-deep');
 $('#coHistSec').after(deep);
 function companyLabels(){
   const end=JobDates.key((typeof snapshotUpdatedAt==='string'&&snapshotUpdatedAt)||Date.now()),start=JobDates.addDays(end,-6);
   weekTitle.textContent=t('Last 7 days · '+JobDates.shortDay(start)+' – '+JobDates.shortDay(end),'最近 7 天 · '+start.slice(5)+' 至 '+end.slice(5));
   postedNote.textContent=t('Includes roles that have since closed.','包含其后已关闭的职位。');
   newNote.textContent=t('Excludes reposts and closed roles.','不含重发或已关闭的职位。');
   regionTitle.textContent=t('Market footprint','地区分布');
   deep.textContent=t('Closures & hiring activity','关闭与招聘活动')+' ›';
 }
 companyLabels();addEventListener('languagechangeui',companyLabels);
 addEventListener('njw-open-my-jobs',event=>{if(renderReady)dashboard(event.detail?.tab==='journey'?'journey':'saved');else pendingWorkspace=true;});
 window.addEventListener('employermodescoped',()=>{if(personalActive()&&!modal.open)dashboard(activePersonalTab)});
 function icon(b,path){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
   const d=document.createElementNS(svg.namespaceURI,'path');d.setAttribute('d',path);svg.append(d);b.prepend(svg);
 }
 const saveHere=button('',()=>register(state()),'njw-save-here');saveHere.hidden=true;
 // Result actions stay together below the toolbar; keep every active filter removable.
 const clearQuery=button('',()=>{searchEl.value='';apply();searchEl.focus()},'empty-reset');
 const companyLine=el('div','njw-company-line');$('#roles').append(companyLine);
 const filterButton=button('',filterSheet,'njw-filter-entry');$('.desk-quick').after(filterButton);
 function controlsLanguage(){clearQuery.textContent=t('Clear search  ×','清除搜索词  ×');filterButton.textContent=t('Filters','筛选');}
 controlsLanguage();addEventListener('languagechangeui',controlsLanguage);clearQuery.hidden=true;emptyEl.append(clearQuery);
 function filterSheet(previous){
   if(!renderReady)return;
   show(t('Filters','筛选'));modal.dataset.scene='filters';
   const draft=previous?.q!=null?previous:{...state(),compact:document.body.classList.contains('compact')},form=el('form','njw-editor'),fields={};
   function select(key,title,source){
     const field=el('label','',title),input=source.cloneNode(true);input.removeAttribute('id');input.className='';
     input.value=draft[key];const first=input.querySelector('option[value="all"]');if(first)first.textContent=({city:t('All cities','全部城市'),company:t('All institutions','全部机构'),age:t('Any age','不限天数')})[key];field.append(input);form.append(field);fields[key]=input;
     input.onchange=()=>{draft[key]=input.value;if(key==='city'&&input.value!=='all')draft.region=input.value==='OTHER'?'OTHER':'CN';update();};
   }
   select('city',t('City','城市'),cityEl);select('company',t('Institution','机构'),companyEl);select('age',t('Days since first seen','距首次收录天数'),ageEl);
   const exclusions=el('div','njw-exclusion-rows');
   exclusions.append(el('h3','njw-kicker',t('Across searches & alerts','适用于所有搜索和提醒')));
   for(const [isKeyword,title,n] of [[true,t('Hidden keywords','已屏蔽关键词'),blockedKw.size],[false,t('Hidden institutions','已屏蔽机构'),blocked.size]]){
     const b=button('',()=>ruleSheet(isKeyword,draft),'njw-exclusion');b.append(el('span','',title),el('span','',n+'  ›'));exclusions.append(b);
   }
   const density=el('div','njw-density'),segments=el('div');density.append(el('b','',t('Density','排列密度')),segments);
   for(const [compact,title] of [[false,t('Default','默认')],[true,t('Compact','紧凑')]]){
     const b=button(title,()=>{draft.compact=compact;for(const x of segments.children)x.setAttribute('aria-pressed',String(x===b));});b.setAttribute('aria-pressed',String(draft.compact===compact));segments.append(b);
   }
   form.append(density);
   form.append(exclusions);content.append(form);
   const commit=button('',()=>{setDensity(draft.compact?'compact':'comfortable');restore(draft)},'njw-primary');
   function update(){const n=matches(draft).length.toLocaleString();commit.textContent=t('Show '+n+' roles','查看 '+n+' 个职位');}
   foot.append(button(t('Reset filters','重置筛选'),()=>{Object.assign(draft,defaults());for(const key in fields)fields[key].value=draft[key];update()}),commit);form.onsubmit=e=>{e.preventDefault();commit.click()};update();
 }
 function ruleSheet(keyword,draft,back=()=>filterSheet(draft)){
   const title=keyword?t('Hidden keywords','已屏蔽关键词'):t('Hidden institutions','已屏蔽机构'),set=keyword?blockedKw:blocked,save=keyword?saveBlockedKw:saveBlocked;
   show(title);modal.dataset.scene='rules';
   const intro=keyword?t('Match whole English words or a continuous Chinese phrase. A final * matches prefixes.','英文默认匹配完整单词，中文匹配连续字词。末尾加 * 匹配前缀。'):t('Hide roles at selected institutions. These exclusions apply across saved searches and alerts.','屏蔽所选机构的职位。已保存搜索和提醒也会遵循这些规则。');
   content.append(small(intro));
   let examples;
   if(keyword){
     examples=el('dl','njw-example-rules');
     for(const [term,example] of [
       ['intern',t('Hides Summer Intern. Keeps Internship, Internal Audit and International.','屏蔽 Summer Intern；保留 Internship、Internal Audit 和 International。')],
       ['intern*',t('Also hides Internship, Internal Audit and International. Use * only if you mean to hide all of these.','也会屏蔽 Internship、Internal Audit 和 International。仅在希望全部排除时使用 *。')],
       ['实习',t('Hides titles containing 实习, including 实习生.','匹配含「实习」的职位，例如「实习生」。')]
     ]){
       examples.append(el('dt','',term),el('dd','',example));
     }
   }
   const label=el('label','njw-rule-label',keyword?t('Job title keyword','职位名称关键词'):t('Institution','机构')),field=el('form','njw-rule-form'),input=keyword?el('input'):companyEl.cloneNode(true);
   input.id=label.htmlFor='njw-rule-value';input.className='';input.ariaLabel=label.textContent;
   if(keyword){input.type='text';input.maxLength=40;input.placeholder=t('Enter a term','输入关键词');}else input.value='all';
   const add=el('button','njw-primary',t('Add  ＋','添加  ＋'));add.type='submit';field.append(input,add);const list=el('div','njw-rule-list');content.append(label,field);if(examples)content.append(examples);content.append(list);
   function display(){list.replaceChildren();if(!set.size){list.append(el('b','',keyword?t('No hidden keywords','还没有屏蔽关键词'):t('No hidden institutions','还没有屏蔽机构')),small(t('Items added here sync across devices.','在此添加的规则会同步到您的其他设备。')));return;}
     for(const value of set){const b=button(value+'  ×',()=>{set.delete(value);persist();},'njw-chip');b.ariaLabel=t('Remove ','移除')+value;list.append(b);}
   }
   function persist(){save();renderKw();renderBlocked();apply();display();}
   if(keyword&&!narrowNav.matches)requestAnimationFrame(()=>input.focus({preventScroll:true}));
   field.onsubmit=e=>{e.preventDefault();const v=keyword?input.value.trim().toLowerCase():input.value;if(!v||(!keyword&&v==='all'))return;set.add(v);persist();if(keyword)input.value='';};display();
   foot.append(button(t('Back to filters','返回筛选'),back),button(t('Done','完成'),()=>modal.close(),'njw-primary'));
 }
 $('#kwToggle').addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();if(renderReady){const source=e.currentTarget;source.setAttribute('aria-expanded','true');source.setAttribute('aria-controls',modal.id);modal.addEventListener('close',()=>source.setAttribute('aria-expanded','false'),{once:true});ruleSheet(true,{...state(),compact:document.body.classList.contains('compact')});}},true);
 function showCompany(event){
   const panel=$('#coPanel'),place=document.createComment('Company Insight position');
   const origin=event.currentTarget;
   panel.before(place);modal.classList.add('njw-company-detail');
   show(companyEl.value+t(' results',' 职位结果'));
   const back=head.querySelector('.njw-close');back.replaceChildren();
   back.classList.add('njw-firm-back');back.ariaLabel=t('Back to results','返回职位结果');
   icon(back,'M19 12H5 M11 6l-6 6 6 6');head.prepend(back);content.append(panel);
   function done(){place.replaceWith(panel);modal.classList.remove('njw-company-detail');(origin?.isConnected?origin:companyLine.querySelector('.njw-firm-insight'))?.focus({preventScroll:true});}
   modal.addEventListener('close',done,{once:true});
   panel.addEventListener('click',function change(e){const band=e.target.closest('.co-bar');if((band&&!band.disabled)||e.target.closest('#coClose'))modal.close()},{signal:(()=>{const c=new AbortController();modal.addEventListener('close',()=>c.abort(),{once:true});return c.signal})()});
 }
 // The mobile headline describes the whole selected institution in this employer mode.
 // Faceted list totals and the scoped insights panel still reflect the current query.
 let countsFor=null,activeByInstitution=new Map();
 function institutionActive(company){
   if(countsFor!==listRuntime?.meta){
     countsFor=listRuntime?.meta;activeByInstitution=new Map();
     for(const row of countsFor||[])if(row.status!=='expired')activeByInstitution.set(row.comp,(activeByInstitution.get(row.comp)||0)+1);
   }
   return activeByInstitution.get(company)||0;
 }
 function filterChip(key,label,remove){
   const chip=button('',remove,'njw-chip');
   chip.append(el('span','',label),' ×');chip.title=label;chip.dataset.filterKey=key;
   if(key==='q')chip.dataset.sourceLanguage='';
   chip.ariaLabel=t('Remove ','移除')+label;return chip;
 }
 function filters(){
   if(!renderReady)return;
   const s=state();inlineClear.hidden=!s.q;inlineClear.ariaLabel=t('Clear search','清除搜索词');const parts=tokens(s),refined=!!s.q||s.company!=='all';$('#roles').classList.toggle('njw-refined',refined);$('#roles').classList.add('njw-member-toolbar');$('#jobsHeading').textContent=t('Jobs','职位');
   let total=$('.njw-result-total');if(!total){total=el('span','njw-result-total');$('.desk-total').after(total);}
   const rows=listRuntime?.view.rows.length??0;total.textContent=t(rows.toLocaleString()+' total','共 '+rows.toLocaleString()+' 条');total.hidden=!narrowNav.matches;filterButton.textContent=t('Filters','筛选')+(parts.length?' · '+parts.filter(x=>x[0]!=='q').length:'');if(filterButton.textContent.endsWith(' · 0'))filterButton.textContent=t('Filters','筛选');
   if(document.activeElement!==query){query.value=s.q;searchHero();}
   actions.replaceChildren();saveHere.hidden=true;
   const meta=el('div','njw-result-meta'),controls=el('div','njw-result-controls');
   for(const [k,label] of parts){
     if(k==='company')continue; // The institution panel / card already names the firm.
     meta.append(filterChip(k,label,()=>{
       const next={...s,[k]:defaults()[k]};
       if(k==='region')next.city='all';
       restore(next);
     }));
   }
   if(parts.length){const reset=button(t('Reset','重置'),()=>restore(defaults()),'njw-query-reset');controls.append(reset);}
   const invalid=issue(s.q);
   searchEl.setAttribute('aria-invalid',String(!!invalid));
   if(invalid){
     const hint=button(invalid+'  '+t('See examples','查看示例'),()=>tips(searchEl),'njw-link');
     hint.setAttribute('aria-live','polite');meta.append(hint);
   }else if(parts.length){saveHere.hidden=false;saveHere.textContent=t('Save search','保存搜索');controls.append(saveHere);}
   if(meta.childElementCount)actions.append(meta);if(controls.childElementCount)actions.append(controls);
   clearQuery.hidden=!s.q||!!invalid||!emptyEl.classList.contains('show');
   if(!clearQuery.hidden&&(s.city!=='all'||/(^|\s)city:/.test(s.q))){const help=emptyEl.querySelector('.big')?.nextElementSibling;if(help)help.textContent=t('Try removing the city or searching for a shorter title.','试试去掉城市条件，或改用更短的职位名称。');}
   firmBar.replaceChildren();companyLine.replaceChildren();
   if(s.company==='all')return;
   const f={...defaults(),company:s.company},followed=records().find(r=>r.type==='firm'&&r.filter.company===s.company&&r.filter.mode===s.mode);
   const recent={...s,age:'0-6',activeOnly:true};
   const mark=el('span','njw-firm-mark');mark.innerHTML=window.CompanyLogos?.markup(s.company,monogram(s.company),true)||'';
   const panelMark=$('#coMono');panelMark.innerHTML=mark.innerHTML;
   companyLabels();
   const count=institutionActive(s.company).toLocaleString(t('en-US','zh-CN'));
   const insight=button(count+t(' active',' 有效')+' ›',showCompany,'njw-firm-insight');
   insight.ariaLabel=t('Insights','机构洞察')+' · '+s.company+' · '+count+t(' active roles',' 个有效职位');
   insight.disabled=!$('#coPanel').classList.contains('on');if(insight.disabled)insight.title=t('No matches under the current filters','当前筛选下没有匹配职位');
   function followControl(className){
     const control=button(followed?t('Following ✓','已关注 ✓'):t('Follow ＋','关注 ＋'),()=>{
       const item=followed||{id:crypto.randomUUID(),type:'firm',filter:f,since:0};
       if(!write(item,!!followed))return;
       if(followed)notify(t('Unfollowed','已取消关注'),()=>{
         if(!records().some(r=>r.type==='firm'&&r.filter.company===s.company&&r.filter.mode===s.mode))write(followed);
         notify(t('Following restored','已恢复关注'));
       });
       else notify(t('Following in My Jobs','已加入我的求职'));
       document.querySelector('.'+className)?.focus({preventScroll:true});
     },className);
     control.setAttribute('aria-pressed',String(!!followed));
     if(followed)control.title=control.ariaLabel=t('Unfollow ','取消关注 ')+s.company;
     return control;
   }
   const follow=followControl('njw-firm-follow-inline');
   companyLine.append(mark,el('strong','',s.company),insight,follow);
   const firstSeen=button('',()=>restore(recent),'njw-firm-recent');
   firstSeen.append(el('span','',t('First seen & active','新收录且有效')+' →'),el('b','',matches(recent).length.toLocaleString('en-US')));
   firmBar.append(firstSeen,followControl('njw-firm-follow'));
 }
 function refresh(){
   if(!renderReady)return;
   const values=workspaceValues(),receipts=alerts.read(values,canonicalRole),data=records(values);for(const record of data)if(record.filter?.mode===currentMode())warmCity(record.filter);
   const unseen=new Set(data.filter(r=>cityReady(r.filter)).flatMap(r=>newRoles(r,receipts)).map(j=>canonicalRole(j.id))),due=data.filter(r=>r.type==='task'&&r.date&&r.date<=JobDates.key(Date.now())&&!r.done).length;
   trigger.classList.toggle('njw-dot',!!(unseen.size+due));
   trigger.title=trigger.ariaLabel=t('Account settings','账户设置');filters();
 }
 function removeRow(r,tab){
   show(t('Remove this item?','移除此项？'));content.append(small(r.title||description(r.filter)));
   foot.append(button(t('Cancel','取消'),()=>dashboard(tab)),button(t('Remove','移除'),()=>{write(r,true);dashboard(tab)},'njw-primary'));
 }
 let savedQuery='',savedStatus='all',savedMarket='all',journeyView='';
 const savedFields={age:'all',company:'all',city:'all'};
 const stageText=key=>{
   const names={saved:'已收藏',applied:'已投递',contact:'招聘方联系',first:'一面',second:'二面',final:'终面',offer:'Offer',no_response:'未回复',rejected:'已拒绝'};
   return t(JobApplications.stages.find(([k])=>k===key)?.[1]||key,names[key]||key);
 };
 function dateLabel(value){return !value||value==='—'?'—':t(JobDates.fullDay(value),JobDates.key(value));}
 function savedList(){
   // Share Jobs' control markup and layout, keeping the two queries independent.
   const toolbar=el('div','toolbar njw-member-toolbar');
   toolbar.id='saved-roles';toolbar.setAttribute('role','search');toolbar.setAttribute('aria-labelledby','saved-jobsHeading');
   for(const part of $('#roles').querySelectorAll(':scope>.desk-heading,:scope>.toolbar-inner'))toolbar.append(part.cloneNode(true));
   const get=sel=>toolbar.querySelector(sel);
   for(const node of toolbar.querySelectorAll('[id]'))node.id='saved-'+node.id;
   if(!get('.njw-result-total'))get('.desk-total').after(el('span','njw-result-total'));
   get('.njw-result-total').hidden=false;
   get('#saved-jobsHeading').textContent=t('Saved','已收藏');
   get('#saved-clearFilters')?.remove();get('#saved-favToggle')?.remove();
   get('.comp-clear')?.remove();get('.comp-group').classList.remove('filtering');
   const active=get('#saved-activeOnlyToggle'),density=get('#saved-densityToggle');
   active.querySelector('span:not(.active-track)').textContent=t('Active only','仅看有效');
   active.ariaLabel=t('Active roles only','只看有效职位');
   active.onclick=()=>{savedStatus=savedStatus==='active'?'all':'active';draw()};
   density.onclick=()=>{dbtn.click();density.classList.toggle('active',dbtn.classList.contains('active'));density.setAttribute('aria-pressed',dbtn.getAttribute('aria-pressed'))};
   get('#saved-kwToggle').onclick=()=>ruleSheet(true,null,openFilters);
   const fields={};
   function syncFields(){
     for(const [key,select] of Object.entries(fields)){
       select.value=savedFields[key];
       select.classList.toggle('on',select.value!=='all');
       select.classList.toggle('is-default',select.value==='all');
     }
   }
   // Cloned controls are outside the auto-translated Jobs subtree. Localize
   // UI options explicitly without translating organization or city names.
   const allLabels={city:t('City','城市'),age:t('All dates','全部时间'),company:t('All organizations','全部机构')};
   for(const key of Object.keys(savedFields)){
     const select=fields[key]=get('#saved-'+key);
     for(const option of select.options){
       if(option.value==='all')option.textContent=allLabels[key];
       else if(key==='city'&&option.value==='N/A')option.textContent=t('Unspecified','城市未标明');
       else if(key==='age')option.textContent=window.translateUI?.(option.textContent)||option.textContent;
     }
     if(![...select.options].some(o=>o.value===savedFields[key]))savedFields[key]='all';
     select.onchange=()=>{
       savedFields[key]=select.value;
       if(key==='city'&&select.value!=='all')savedMarket=select.value==='OTHER'?'OTHER':'CN';
       draw();
     };
   }
   function resetScope(){savedMarket=savedStatus='all';for(const k in savedFields)savedFields[k]='all'}
   const markets=[['all',t('All','全部'),t('All markets','全部市场')],['CN','CN',t('Mainland China','中国内地')],['HK','HK',t('Hong Kong','香港')],['SG','SG',t('Singapore','新加坡')],['OTHER',t('Other','其他'),t('Other markets','其他市场')]];
   const statuses=[['all',t('All','全部'),t('All statuses','全部状态')],['active',t('Active','有效'),t('Active only','仅看有效')],['expired',t('Closed','已失效'),t('Closed only','仅失效')]];
   const marketName=key=>markets.find(([k])=>k===key)?.[2]||markets[0][2],statusName=key=>statuses.find(([k])=>k===key)?.[2]||statuses[0][2];
   const format=n=>n.toLocaleString(document.documentElement.lang.startsWith('zh')?'zh-CN':'en-US');
   const rolesText=n=>format(n)+' '+t(n===1?'saved role':'saved roles','条收藏职位');
   const input=get('#saved-search'),queryHint=small(''),results=el('div','njw-saved-results');
   results.id='njw-saved-results';queryHint.id='njw-saved-query-hint';
   input.value=savedQuery;input.placeholder=input.ariaLabel=t('Search saved roles','搜索收藏职位');input.setAttribute('aria-describedby',queryHint.id);
   input.parentElement.classList.add('njw-saved-search-field');
   const clearSearch=get('.njw-clear-input');clearSearch.onclick=()=>{input.value='';draw();input.focus()};
   get('.njw-help').onclick=()=>tips(input);
   const totalButton=button('',openFilters,'desk-context saved-scope');
   totalButton.setAttribute('aria-haspopup','dialog');totalButton.title=t('Filter saved roles','筛选收藏职位');
   get('#saved-deskContext').replaceWith(totalButton);
   const filterButton=get('.njw-filter-entry');
   filterButton.classList.add('njw-saved-tool');filterButton.onclick=openFilters;
   filterButton.setAttribute('aria-haspopup','dialog');filterButton.setAttribute('aria-controls',modal.id);
   const rail=get('#saved-regions'),quick=new Map();
   rail.setAttribute('role','group');
   for(const [key,abbr,label] of markets){
     let pick=rail.querySelector('[data-region="'+key+'"]');
     if(!pick){pick=el('button','seg',abbr);pick.dataset.region=key;rail.insertBefore(pick,fields.city)}
     pick.removeAttribute('role');pick.removeAttribute('aria-selected');pick.tabIndex=0;
     pick.classList.add('njw-saved-market-pick');pick.dataset.market=key;
     pick.onclick=()=>{savedMarket=key;savedFields.city='all';draw()};
     const num=el('span','njw-market-pick-count');num.hidden=true;pick.append(num);quick.set(key,{pick,num,label});
   }
   const filterLine=el('div','njw-actions njw-saved-filter-line'),summaryText=el('div','njw-result-meta');
   const controls=el('div','njw-result-controls');
   const resetFilters=button(t('Reset','重置'),()=>{resetScope();draw();active.focus({preventScroll:true})},'njw-query-reset');
   const clearQuery=button(t('Clear search','清除搜索'),()=>{input.value='';draw();input.focus()},'njw-query-reset');
   controls.append(resetFilters,clearQuery);filterLine.append(summaryText,controls);
   pageContent.append(toolbar,queryHint,filterLine,results);
   const marketMatch=(row,market)=>market==='all'||row.region===market;
   const statusMatch=(row,status)=>status==='all'||row.status===status;
   const matching=(rows,market,status)=>rows.filter(row=>marketMatch(row,market)&&statusMatch(row,status));
   let eligible=[],searched=[],refreshDraft=null;
   function openFilters(){
     let draftMarket=savedMarket,draftStatus=savedStatus;const draft={...savedFields};
     show(t('Filters','筛选'));modal.classList.add('njw-personal-sheet','njw-saved-filter-sheet');
     filterButton.setAttribute('aria-expanded','true');modal.addEventListener('close',()=>{refreshDraft=null;filterButton.setAttribute('aria-expanded','false');if(filterButton.isConnected)(narrowNav.matches?filterButton:totalButton).focus({preventScroll:true})},{once:true});
     const intro=small(t('Filter your saved roles · ','筛选收藏职位 · ')+modeName(currentMode())+' · '+rolesText(eligible.length));intro.classList.add('njw-saved-filter-intro');content.append(intro);
     const marketField=el('fieldset','njw-saved-filter-field'),statusField=el('fieldset','njw-saved-filter-field');
     marketField.append(el('legend','',t('Market','市场')));statusField.append(el('legend','',t('Role status','职位状态')));
     const marketList=el('div','njw-saved-filter-markets'),statusList=el('div','njw-saved-filter-status');
     const marketItems=new Map(),statusItems=new Map();
     function option(group,name,key,label,change){
       const row=el('label','njw-saved-filter-option'),radio=el('input'),title=el('span','njw-saved-filter-label',label),num=el('span','njw-saved-filter-num');
       row.dataset[name]=key;radio.type='radio';radio.name='njw-filter-'+name;radio.value=key;radio.onchange=()=>{if(radio.checked)change(key)};
       row.append(radio,title,num);group.append(row);return {row,radio,num};
     }
     for(const [key,,label] of markets)marketItems.set(key,option(marketList,'market',key,label,key=>{draftMarket=key;draft.city='all';refreshDraft()}));
     for(const [key,label] of statuses)statusItems.set(key,option(statusList,'status',key,label,key=>{draftStatus=key;refreshDraft()}));
     marketField.append(marketList);statusField.append(statusList);content.append(marketField,statusField);
     const selects=el('div','njw-draft-selects');
     for(const [key,source] of Object.entries(fields)){
       const select=source.cloneNode(true);select.removeAttribute('id');select.className='ctrl';select.dataset.field=key;
       select.onchange=()=>{draft[key]=select.value;if(key==='city'&&select.value!=='all')draftMarket=select.value==='OTHER'?'OTHER':'CN';refreshDraft()};
       selects.append(select);
     }
     content.append(selects);
     const resultNote=small(t('Closed roles remain saved unless you remove them.','已失效职位仍会保留，直到你取消收藏。'));resultNote.classList.add('njw-saved-filter-note');content.append(resultNote);
     const reset=button(t('Reset filters','重置筛选'),()=>{draftMarket=draftStatus='all';for(const k in draft)draft[k]='all';refreshDraft()},'njw-text');
     const done=button('',()=>{savedMarket=draftMarket;savedStatus=draftStatus;Object.assign(savedFields,draft);modal.close();draw()},'njw-primary');foot.append(reset,done);
     refreshDraft=()=>{
       for(const select of selects.children)select.value=draft[select.dataset.field];
       const candidates=matches({...defaults(),favoriteOnly:true,q:savedQuery,...draft},prefs.snapshot());
       for(const [key,{row,radio,num}] of marketItems){
         radio.checked=key===draftMarket;num.textContent=format(matching(candidates,key,draftStatus).length);
         if(key==='OTHER')row.hidden=draftMarket!=='OTHER'&&!eligible.some(j=>j.region==='OTHER');
       }
       for(const [key,{radio,num}] of statusItems){radio.checked=key===draftStatus;num.textContent=format(matching(candidates,draftMarket,key).length)}
       const n=matching(candidates,draftMarket,draftStatus).length;
       done.textContent=t('Show '+rolesText(n),'查看 '+rolesText(n));reset.disabled=draftMarket==='all'&&draftStatus==='all'&&Object.values(draft).every(v=>v==='all');
     };
     refreshDraft();
   }
   const indices=new Map((listRuntime?.meta||[]).map((job,i)=>[job,i]));

   const savedHistory=scopeHistoryUi?.bindTo(results);
   results.addEventListener('click',handleJobClick);
   results.addEventListener('keydown',e=>{
     if(['Enter',' '].includes(e.key)&&e.target.matches('.job-sub-link')){e.preventDefault();e.target.click();}
   });
   const listKey=s=>JSON.stringify([s.favs,s.blockedKw,s.blocked]);let lastListKey='';
   function draw(){
     savedQuery=input.value;
     const snapshot=prefs.snapshot();lastListKey=listKey(snapshot);
     eligible=matches({...defaults(),favoriteOnly:true},snapshot);
     syncFields();searched=matches({...defaults(),favoriteOnly:true,q:savedQuery,...savedFields},snapshot);
     const matched=matching(searched,savedMarket,savedStatus);
     const states=JobApplications.index(snapshot.applications),activeFilters=Number(savedMarket!=='all')+Number(savedStatus!=='all')+Object.values(savedFields).filter(v=>v!=='all').length;results.replaceChildren();
     const invalid=issue(savedQuery);queryHint.textContent=invalid;queryHint.hidden=!invalid;input.setAttribute('aria-invalid',String(!!invalid));clearSearch.hidden=!savedQuery;
     filterButton.textContent=t('Filters','筛选')+(activeFilters?' · '+activeFilters:'');
     const onlyActive=savedStatus==='active',activeCount=matched.filter(j=>j.status!=='expired').length;
     active.setAttribute('aria-pressed',String(onlyActive));
     active.title=onlyActive?t('Show closed roles too','取消仅显示有效职位'):t('Active roles only','仅显示有效职位');
     get('#saved-activeJobCount').textContent=format(activeCount);
     get('#saved-activeJobCountLabel').textContent=t(activeCount===1?'active role':'active roles','个有效职位');
     const total=t(format(matched.length)+' total','共 '+format(matched.length)+' 条');
     totalButton.textContent=(onlyActive?'':total+' · ')+t('By date recorded or reposted','按收录或重发日期排列');
     get('.njw-result-total').textContent=total;
     for(const {pick} of quick.values())pick.classList.toggle('active',pick.dataset.market===savedMarket);
     const statusMatches=matching(searched,'all',savedStatus);
     for(const [key,{pick,num,label}] of quick){
       const n=matching(statusMatches,key,'all').length;num.textContent=format(n);pick.setAttribute('aria-pressed',String(key===savedMarket));pick.setAttribute('aria-label',label+' · '+rolesText(n));
       if(key==='OTHER')pick.hidden=key!==savedMarket&&!eligible.some(j=>j.region==='OTHER');
     }
     const queryActive=!!savedQuery;
     filterLine.hidden=!activeFilters&&!queryActive;
     summaryText.replaceChildren();
     const chip=(key,label,remove,focus)=>summaryText.append(filterChip(key,label,()=>{
       remove();draw();(focus.getClientRects().length?focus:filterButton).focus({preventScroll:true});
     }));
     if(queryActive)chip('q',savedQuery,()=>{input.value=''},input);
     if(savedMarket!=='all')chip('region',marketName(savedMarket),()=>{savedMarket=savedFields.city='all'},quick.get('all').pick);
     for(const [key,field] of Object.entries(fields)){
       if(field.value!=='all')chip(key,field.selectedOptions[0].textContent,()=>{savedFields[key]='all'},field);
     }
     if(savedStatus!=='all')chip(onlyActive?'activeOnly':'expired',statusName(savedStatus),()=>{savedStatus='all'},active);
     resetFilters.hidden=!activeFilters;clearQuery.hidden=!queryActive;
     if(refreshDraft&&modal.open)refreshDraft();
     if(!matched.length){
       const empty=el('div','njw-page-empty');empty.append(el('h3','',t('No matching saved roles','没有匹配的收藏')),small(activeFilters||queryActive?t('Try another market, status or search.','试试其他市场、状态或搜索词。'):t('Save a role or switch employer mode.','收藏职位或切换招聘模式。')));
       if(activeFilters||queryActive)empty.append(button(t('Clear search & filters','清除搜索和筛选'),()=>{input.value='';resetScope();draw()},'njw-primary'));
       else empty.append(button(t('Browse jobs  →','浏览职位 →'),navigateRoles));
       results.append(empty);return;
     }

     const template=el('template');
     const totals=new Map();
     for(const j of matched)totals.set(j.day,(totals.get(j.day)||0)+1);
     let start=0,lastDay=null;const more=button(t('Show more','显示更多'),append,'njw-line-more');
     function append(){more.remove();for(const j of matched.slice(start,start+40)){
       if(j.day!==lastDay){lastDay=j.day;const date=el('div','day-head');date.append(el('span','day-date',t(JobDates.fullDay(j.day,{weekday:true}),JobDates.key(j.day))),el('span','day-meta tnum',format(totals.get(j.day))+t(' saved',' 条收藏')));results.append(date);}
       template.innerHTML=listRuntime.view.render(indices.get(j),0);
       const row=template.content.firstElementChild;
       row.classList.add('njw-saved-row');
       // Both lists stay mounted. Each control must point into its own row.
       for(const node of row.querySelectorAll('[id]'))node.id='saved-'+node.id;
       for(const node of row.querySelectorAll('[aria-controls]'))node.setAttribute('aria-controls','saved-'+node.getAttribute('aria-controls'));
       row.querySelector('.job-actions').remove();
       row.querySelector('.job-city')?.classList.add('njw-saved-city');
       row.querySelector('.job-jd summary')?.classList.add('njw-saved-jd-toggle');
       const closed=row.querySelector('.job-meta-end .closed-date');
       closed?.classList.add('njw-saved-close-date');
       row.querySelector('.job-jd-row .closed-date')?.remove();
       row.querySelector('.job-more-mobile')?.remove();
       const company=row.querySelector('.job-sub-link');
       if(company)company.onclick=e=>{e.stopPropagation();restore({...defaults(),company:j.comp})};
       const shownStage=states.get(j.id)?.s||'saved';const stage=button(stageText(shownStage),()=>JobApplications.open(row,stage,true),'njw-stage');stage.setAttribute('aria-haspopup','dialog');stage.setAttribute('aria-label',t('Application stage: ','申请阶段：')+stageText(shownStage));
       const tracking=row.querySelector('.job-meta-end');
       tracking.classList.add('njw-tracking');
       const more=button('⋯',openActions,'njw-actions-trigger');
       more.ariaLabel=t('Role actions','职位操作')+' · '+j.displayTitle;
       more.setAttribute('aria-haspopup','dialog');
       tracking.prepend(stage);tracking.append(more);
       function openActions(){
         const sheet=el('dialog','saved-actions-sheet');
         sheet.dataset.sourceLanguage='';
         sheet.ariaLabel=more.ariaLabel;
         const action=(label,fn,cls)=>button(label,()=>{sheet.close();fn()},cls);
         const old=records().find(r=>r.type==='task'&&!r.done&&(r.job===j.id||(!r.job&&!r.source&&r.firm===j.comp&&r.title===j.displayTitle)));
         const mobile=el('div','saved-action-info');
         mobile.append(el('strong','',j.displayTitle));
         if(closed)mobile.append(el('span','',t('Closed ','关闭日期 ')+dateLabel(closed.dateTime)));
         mobile.append(action(stage.ariaLabel,()=>JobApplications.open(row,more,true),'saved-stage-action'));
         const follow=action(t('Follow up','跟进')+(old?.date?' · '+dateLabel(old.date):old?' ✓':''),()=>{
           const current=JobApplications.index(prefs.snapshot().applications).get(j.id)?.s||'saved';
           editTask({...old,firm:j.comp,title:j.displayTitle,source:'role',job:j.id,stage:old?.stage||current},()=>dashboard('saved'));
         },'njw-follow-up');
         sheet.append(mobile,follow);
         const historyAction=scopeHistoryUi?.entries(j.id).length?action(t('Role history','同岗历史'),()=>{
           show(t('Role history','同岗历史'));modal.classList.add('job-action-sheet');
           const list=scopeHistoryUi.historyList(j.id),title=el('div','job-history-title',j.displayTitle);
           title.dataset.sourceLanguage='';content.append(title,list);
           modal.addEventListener('close',()=>modal.classList.remove('job-action-sheet'),{once:true});
         }):null;
         const link=el('a','',t('Original post ↗','查看原帖 ↗'));
         link.href=row.querySelector('.job-title').href;link.target='_blank';link.rel='noopener noreferrer';
         link.onclick=()=>{sheet.close();reads.add(j.id);saveReads();row.classList.add('read')};
         sheet.append(link,action(t('Remove from saved','取消收藏'),()=>{
           confirmSavedRoleRemoval(j.id,j.displayTitle,more,()=>prefs.toggleFavorite(j.id),()=>results.querySelector('.njw-actions-trigger')||input);
         },'njw-star'));
         sheet.onclick=e=>{if(e.target===sheet)sheet.close()};
         // The desktop anchor is data for CSS, not an inline inset. A mobile
         // bottom sheet therefore never inherits a stale desktop position.
         let frame=0;
         function place(){
           if(!sheet.open)return;
           if(historyAction){
             if(narrowNav.matches&&!historyAction.isConnected)link.before(historyAction);
             else if(!narrowNav.matches)historyAction.remove();
           }
           if(narrowNav.matches)return;
           const trigger=more.isConnected?more:results.querySelector('.njw-saved-row[data-id="'+CSS.escape(j.id)+'"] .njw-actions-trigger');
           if(!trigger){sheet.close();return;}
           const b=trigger.getBoundingClientRect();
           sheet.style.setProperty('--saved-menu-left',Math.max(8,b.right-sheet.offsetWidth)+'px');
           const y=b.bottom+sheet.offsetHeight+8>innerHeight?b.top-sheet.offsetHeight-4:b.bottom+4;
           sheet.style.setProperty('--saved-menu-top',Math.max(8,Math.min(y,innerHeight-sheet.offsetHeight-8))+'px');
         }
         const onResize=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(place);};
         sheet.onclose=()=>{removeEventListener('resize',onResize);cancelAnimationFrame(frame);sheet.remove();};
         document.body.append(sheet);sheet.showModal();place();
         addEventListener('resize',onResize);
       }
       results.append(row);
     }start+=40;if(start<matched.length)results.append(more);savedHistory?.restore();}
     append();
   }
   input.oninput=draw;draw();
   const stop=new AbortController();
   narrowNav.addEventListener('change',draw,{signal:stop.signal});
   window.addEventListener('account-preferences',e=>{
     if(!personalActive()||!results.isConnected)return;
     const snapshot=e.detail||prefs.snapshot();if(listKey(snapshot)!==lastListKey){draw();return;}
     const states=JobApplications.index(snapshot.applications);
     for(const row of results.querySelectorAll('.njw-saved-row')){const state=states.get(row.dataset.id)?.s||'saved',button=row.querySelector('.njw-stage');button.textContent=stageText(state);button.setAttribute('aria-label',t('Application stage: ','申请阶段：')+stageText(state));}
   },{signal:stop.signal});
   const observer=new MutationObserver(()=>{if(!results.isConnected){savedHistory?.dispose();stop.abort();observer.disconnect()}});
   observer.observe(pageContent,{childList:true});
 }
 function currentStageDetails(data){
   const details=el('details','njw-stage-detail'),dl=el('dl','njw-stage-counts');details.append(el('summary','',t('Current stage breakdown','当前阶段明细')),dl);
   for(const [key] of JobApplications.stages){const line=el('div');line.append(el('dt','',stageText(key)),el('dd','',String(data.counts[key])));dl.append(line);}return details;
 }
 const journeyPhone=matchMedia('(max-width:720px)');
 journeyPhone.addEventListener('change',()=>{
   // Rotate/resize in place without reopening the workspace or closing its flow dialog.
   if(personalActive()&&activePersonalTab==='journey'){pageContent.replaceChildren();journeyPage();}
 });
 function journeyPage(){
   const data=JobApplications.workspaceSummary?.();
   if(!data){pageContent.append(small(t('Loading application history…','正在载入申请历程…')));return;}
   const nums=el('dl','njw-journey-totals');
   for(const [label,value] of [[t('Saved','已收藏'),data.total],[t('Applied','已投递'),data.applied],[t('Interviewing','面试中'),data.interviewing],[t('Offers','录用'),data.counts.offer]]){
     const item=el('div');item.append(el('dd','',String(value)),el('dt','',label));nums.append(item);
   }
   pageContent.append(nums);
   if(data.total){
     const note=el('p','njw-interview-summary'),[current,reached]=JobApplications.interviewSummary(data,{chinese:document.documentElement.lang.startsWith('zh')});
     note.append(el('strong','',current),' · '+reached);pageContent.append(note);
   }
   const title=el('div','njw-page-toolbar'),h=el('h2','',t('Application journey','申请历程')),actions=el('div','njw-page-actions');
   const phone=journeyPhone.matches;
   const chosen=journeyView||(phone?'totals':'flow');
   const roleCount=data.total+' '+(data.total===1?'saved role':'saved roles');
   const subtitle=small(phone
     ?t('Cumulative share of '+roleCount,'各阶段累计占比，以 '+data.total+' 个收藏职位为基数')
     :t('Share of '+roleCount+' · Stages you recorded','占 '+data.total+' 条收藏职位 · 仅记录的阶段'));
   if(phone){title.append(h,actions);pageContent.append(title,subtitle);}else{
     const copy=el('div','njw-journey-heading');copy.append(h,subtitle);title.append(copy,actions);pageContent.append(title);
   }
   if(phone){
     h.textContent=t('Stages reached','已到达阶段');
     actions.append(button(t('View flow ↗','查看流图 ↗'),()=>JobApplications.openFlow(),'njw-text'));
   }else for(const [key,label] of [['flow',t('Flow','流图')],['totals',t('Stage totals','阶段累计')]]){
     const b=button(label,()=>{journeyView=key;dashboard('journey')},'njw-flow-switch');b.setAttribute('aria-pressed',String(chosen===key));actions.append(b);
   }
   if(!data.total){const empty=el('div','njw-page-empty');empty.append(el('h3','',t('No saved roles yet','尚未收藏职位')),small(t('Save a role and record your progress.','收藏职位并记录申请进展。')),button(t('Browse jobs  →','浏览职位 →'),navigateRoles));pageContent.append(empty);return;}
   if(chosen==='flow'&&!phone){
     const frame=el('div','application-journey njw-inline-flow'),chart=el('div','ap-chart');
     const chinese=document.documentElement.lang.startsWith('zh'),compact=matchMedia('(max-width:1280px)').matches;
     chart.innerHTML=JobApplications.svg(data,{compact,chinese});
     const pan=el('div','njw-flow-pan');pan.hidden=true;
     for(const dir of [-1,1]){
       const arrow=button(dir<0?'←':'→',()=>chart.scrollBy({
         left:dir*chart.clientWidth*.62,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'
       }));
       arrow.ariaLabel=dir<0?t('Earlier stages','较早阶段'):t('Later stages','较后阶段');
       pan.append(arrow);
     }
     function updatePan(){
       const end=chart.scrollWidth-chart.clientWidth;
       pan.hidden=end<=2;
       pan.firstElementChild.disabled=chart.scrollLeft<=1;
       pan.lastElementChild.disabled=chart.scrollLeft>=end-1;
     }
     frame.append(pan,chart);pageContent.append(frame);
     chart.addEventListener('scroll',updatePan,{passive:true});
     JobApplications.observeFlow(chart,{chinese,onResize:updatePan});
   }else{
     const totals=el('dl','njw-stage-bars');
     for(const [key] of JobApplications.stages.slice(0,7)){
       const n=data.nodes.find(node=>node.id===key)?.value||0,line=el('div'),track=el('span','njw-stage-track'),fill=el('i');fill.style.width=Math.min(100,n/data.total*100)+'%';track.append(fill);
       const amount=el('dd','',n+' · '+Number((100*n/data.total).toFixed(1))+'%');
       line.append(el('dt','',stageText(key)),track,amount);totals.append(line);
     }
     pageContent.append(totals);
   }
   const regions=el('div','njw-saved-markets');
   regions.append(el('p','njw-kicker',t('Saved by market','按市场收藏')));
   for(const [code,n] of Object.entries(data.regionCounts))if(n){const pill=el('span','njw-market-total',code==='UNKNOWN'?t('Unknown','未知'):code);pill.dataset.region=code;pill.append(el('strong','',String(n)));regions.append(pill);}
   if(chosen==='flow'&&!phone){
     const legend=el('div','njw-flow-footer');legend.append(currentStageDetails(data),small(t('Line width shows role count.','线条宽度代表职位数。')));pageContent.append(legend);
   }else pageContent.append(regions,currentStageDetails(data));
 }
 function dashboard(tab='saved'){
   if(!renderReady)return;
   closeForPersonal();
   const previous=activePersonalTab;activePersonalTab=tab;
   if(!personalActive())window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'my-jobs'}}));
   if(previous!==tab)window.scrollTo(0,0);
   page.dataset.tab=tab;pageHeading.replaceChildren(el('h1','',t('My Jobs','我的求职')),small(tab==='task'?t('Across modes','跨模式'):tab==='journey'?t('Private','仅本人'):modeName(currentMode())));
   pageNav.replaceChildren();pageNav.ariaLabel=t('My Jobs sections','我的求职栏目');
   for(const [key,label] of [['saved',t('Saved','收藏')],['search',t('Alerts','提醒')],['task',t('Follow-ups','待跟进')],['journey',t('Journey','申请历程')]]){
     const item=button(label,()=>dashboard(key));item.dataset.key=key;if(key===tab)item.setAttribute('aria-current','page');pageNav.append(item);
   }
   pageContent.replaceChildren();pageContent.classList.toggle('njw-narrow',tab==='search'||tab==='task');
   if(tab==='saved'){savedList();return;}
   if(tab==='journey'){journeyPage();return;}
   const values=workspaceValues(),receipts=alerts.read(values,canonicalRole),data=records(values).filter(r=>(tab==='task')===(r.type==='task'));
   if(tab==='task'){taskList(data);return;}
   pageContent.append(el('h2','',t('Alerts','提醒')),small(t('In-site alerts for ','站内提醒 · ')+modeName(currentMode())+t('. Check here for new matches when you return.','。下次访问时在这里查看匹配。')));
   function alertStatus(on){const label=small(on?t('Alert on','提醒已开启'):t('Alert off','提醒未开启'));if(on){label.classList.add('njw-bell');icon(label,'M6 10a6 6 0 0 1 12 0v5l2 2H4l2-2z M10 20h4');}return label;}
   const addCard=r=>{
     const box=el('article','njw-search-card njw-alert'),same=r.filter.mode===currentMode(),list=newRoles(r,receipts),cardHead=el('div','njw-card-heading');
     cardHead.append(el('span','njw-kicker',r.type==='firm'?t('Followed firm','关注机构'):t('Saved search','保存的搜索')),alertStatus(r.since));
     box.append(cardHead,el('h3','',tokens(r.filter).map(x=>x[1]).join(' · ')||modeName(r.filter.mode)));
     if(!same)box.append(small(t('Saved in a different employer mode.','这项收藏来自其他招聘模式。')));
     else if(!renderReady||!cityReady(r.filter)){
       if(renderReady)warmCity(r.filter);const failed=cityLoads.get(mapId(r.filter))==='failed';
       box.append(small(failed?t('City data unavailable. Match count not calculated.','城市数据暂不可用，尚未计算匹配数。'):t('Preparing the selected data…','正在准备所选数据…')));
       if(failed)box.append(button(t('Retry city data','重试城市数据'),()=>warmCity(r.filter,true),'njw-text'));
     }else{
       const current=matches(r.filter),active=current.filter(j=>j.status==='active').length;
       const results=el('div','njw-alert-results');results.hidden=true;results.id='njw-matches-'+r.id;
       if(r.since){
         const unreadActive=list.filter(j=>j.status==='active').length;
         const count=list.length+' '+t('unseen alert matches','条未阅提醒匹配')+' · '+unreadActive+' '+t('active','有效')+' · '+(list.length-unreadActive)+' '+t('closed','已失效');
         if(list.length){
           const toggle=button(count,()=>{
             results.hidden=!results.hidden;toggle.setAttribute('aria-expanded',String(!results.hidden));
           },'njw-alert-toggle');
           toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',results.id);
           box.append(toggle);
         }else box.append(small(count));
         box.append(el('p','njw-scope-label',t('Alert scope: ','提醒范围：')+alertScope(r.includeHistory,r.includeClosed&&!r.filter.activeOnly)));
       }else box.append(small(current.length+' '+t('matches now','条当前匹配')+' · '+active+' '+t('active','有效')+' · '+(current.length-active)+' '+t('closed','已失效')));
       const markets=['CN','HK','SG'],counts=markets.map(code=>code+' '+current.filter(j=>j.region===code).length);
       const other=current.filter(j=>!markets.includes(j.region)).length;
       if(other)counts.push(t('Other','其他')+' '+other);
       box.append(el('p','njw-scope-markets',t('Current matches: ','当前匹配：')+counts.join('   ·   ')));
       if(r.since&&r.seenThrough&&!receipts.seen.has(alerts.generation(r)))box.append(small(t('Some previously seen matches may reappear once as we correct alert history.','为纠正提醒记录，之前部分已阅匹配可能重新出现一次。')));
       if(r.since&&list.length){
         let start=0;const more=button(t('More matches','更多匹配'),append,'njw-text');
         function append(){
           more.remove();
           for(const j of list.slice(start,start+6)){
             const result=button('',()=>restore({...r.filter,q:JSON.stringify(j.displayTitle),company:j.comp}),'njw-result');
             const status=j.status==='active'?t('Active','有效'):t('Closed','已失效');
             result.append(el('span','',j.displayTitle),el('small','',[j.comp,j.region,status].filter(Boolean).join(' · ')));
             results.insertBefore(result,controls);
           }
           start+=6;if(start<list.length)results.insertBefore(more,controls);
         }
         const controls=group();results.append(controls);append();
         controls.append(button(t('Mark all ','全部标记 ')+list.length+t(' matches seen',' 条匹配为已查看'),()=>markSeen(r,list,tab),'njw-text'));box.append(results);
       }
     }
     const controls=group();controls.classList.add('njw-card-actions');
     if(same)controls.append(button(t('View matches  →','查看匹配 →'),()=>restore(r.filter),'njw-primary'),button(r.since?t('Edit alert','编辑提醒'):t('Edit settings','编辑设置'),()=>manage(r),'njw-text'));
     else controls.append(button(t('Switch to ','切换至 ')+modeName(r.filter.mode),()=>{EmployerMode.set(r.filter.mode);dashboard(tab)},'njw-primary'));
     controls.append(button(t('Remove','移除'),()=>removeRow(r,tab),'njw-text njw-alert-remove'));
     box.append(controls);pageContent.append(box);
   };
   for(const r of data.filter(r=>r.type==='search'))addCard(r);
   if(!data.some(r=>r.type==='search'))pageContent.append(small(t('No saved searches yet','尚未保存搜索')));
   pageContent.append(el('h2','njw-divider-heading',t('Followed firms','关注机构')));
   for(const r of data.filter(r=>r.type==='firm'))addCard(r);
   if(!data.some(r=>r.type==='firm'))pageContent.append(small(t('Choose an institution in Jobs to follow its openings here.','在职位页面选择机构，关注它的招聘信息。')),button(t('Browse jobs  →','浏览职位 →'),navigateRoles,'njw-text'));
 }
 function editTask(r={},back=()=>dashboard('task')){
   const titleText=r.id?t('Edit follow-up','编辑跟进'):t('Plan a follow-up','安排跟进'),nested=modal.open&&modal.classList.contains('njw-reader');
   let active=modal,body=content;
   if(nested){
     active=el('dialog','njw-modal njw-personal-sheet');active.dataset.readerEditor='';body=el('section','njw-body');const header=el('header'),title=el('h2','',titleText),close=button('×',()=>active.close(),'njw-close');title.id='njw-followup-title';active.setAttribute('aria-labelledby',title.id);close.ariaLabel=t('Close','关闭');header.append(title,close);active.append(header,body);document.body.append(active);
     active.addEventListener('close',()=>active.remove(),{once:true});active.showModal();
   }else{show(titleText);modal.classList.add('njw-personal-sheet');}
   const linked=r.source==='role'||!!r.job;
   body.append(el('p','njw-kicker',linked?t('From a job description','来自站内职位'):r.id&&!r.source?t('Personal follow-up','个人跟进'):t('Outside application','站外申请')));
   body.append(el('p','njw-reminder-purpose',t('Reminder only · Does not change the application stage.','仅创建提醒，不改变申请阶段。')));
   const editor=el('form','njw-editor');
   function field(label,value,type,size){
     const input=el(type==='textarea'?'textarea':'input'),wrap=el('label','',label);
     if(type!=='textarea')input.type=type;
     input.value=value||'';if(size)input.maxLength=size;
     if(type==='date'){wrap.classList.add('njw-date-field');wrap.dataset.placeholder=t('Select date','选择日期');const update=()=>{input.dataset.empty=String(!input.value)};update();input.addEventListener('input',update);}
     wrap.append(input);editor.append(wrap);return input;
   }
   const firm=field(t('Institution','机构'),r.firm,'text',75),title=field(t('Role','职位'),r.title,'text',140);
   for(const input of [firm,title])input.before(el('small','njw-required',t('Required','必填')));
   firm.required=title.required=true;firm.placeholder=t('Enter name','输入机构名称');title.placeholder=t('Enter job title','输入职位名称');
   const date=field(t('Next action · UTC+8','下次跟进 · UTC+8'),r.date,'date');
   const stage=el('select'),caption=el('label','',t('Stage for this reminder','本次提醒阶段'));
   for(const [k] of JobApplications.stages)stage.add(new Option(stageText(k),k));
   stage.value=r.stage||'saved';caption.append(stage);editor.append(caption);
   const note=field(t('Private note','私密备注'),r.note,'textarea',115);
   editor.append(small(t('Synced to your account. Avoid sensitive details.','随账号同步，请勿填写敏感信息。')));
   const save=el('button','njw-primary',t('Save follow-up','保存跟进'));
   editor.oninput=()=>{save.textContent=t('Save follow-up','保存跟进')};
   const buttons=el('div','njw-form-actions');buttons.append(button(t('Cancel','取消'),()=>nested?active.close():back(),'njw-text'),save);editor.append(buttons);
   editor.onsubmit=e=>{
     e.preventDefault();
     const item={type:'task',stage:stage.value,id:r.id||crypto.randomUUID(),firm:firm.value.trim(),title:title.value.trim(),note:note.value.trim(),date:date.value,done:!!r.done};
     if(linked){item.source='role';if(r.job)item.job=r.job;}else if(!r.id||r.source)item.source='outside';
     if(!item.firm||!item.title){(item.firm?title:firm).focus();return;}
     if(records().some(x=>x.type==='task'&&x.id!==item.id&&!x.done&&
       (item.job&&x.job?item.job===x.job:(!x.source||!item.source||x.source===item.source)&&x.firm.toLowerCase()===item.firm.toLowerCase()&&x.title.toLowerCase()===item.title.toLowerCase()))){
       save.textContent=t('Already planned · edit the existing item','已有跟进，请编辑原记录');return;
     }
     if(write(item)){if(nested)active.close();dashboard('task');}
   };
   body.append(editor);
 }
 // Follow-ups span employer modes. Resolve only the linked listing in the
 // loaded index, without copying a city into the user's reminder.
 function taskLocations(tasks){
   const ids=new Set(tasks.filter(r=>r.job&&r.source!=='outside').map(r=>r.job));
   const locations=new Map();
   if(!ids.size)return locations;
   const jobs=Array.isArray(masterJobsDocument)?masterJobsDocument:masterJobsDocument?.jobs;
   for(const job of jobs||[]){
     const id=jobId(job.link);
     if(!ids.has(id))continue;
     const city=String(job.city||'').trim()||String(job.locationRaw||'').split(',')[0].trim();
     if(city){locations.set(id,city);ids.delete(id);}
     if(!ids.size)break;
   }
   return locations;
 }
 function taskList(data){
   const title=el('div','njw-page-toolbar'),outside=button(t('Outside application','站外申请'),()=>editTask(),'njw-primary njw-followup-cta');icon(outside,'M12 4v16 M4 12h16');outside.append(outside.firstChild);title.append(el('h2','',t('Follow-ups','待跟进')),outside);pageContent.append(title);
   pageContent.append(small(t('Reminders across all employer modes. Your application stages are tracked separately.','跨所有招聘模式的跟进提醒，申请阶段单独记录。')));
   if(!data.length){const empty=el('div','njw-page-empty');const calendar=el('span','njw-empty-icon'),browse=button(t('Browse jobs','浏览职位'),navigateRoles,'njw-followup-cta');icon(calendar,'M3 5h18v16H3z M8 2v6 M16 2v6 M3 10h18 M8 14h2 M14 14h2 M8 17h2');icon(browse,'M3 12h17m-7-7 7 7-7 7');browse.append(browse.firstChild);empty.append(calendar,el('h3','',t('Nothing planned yet','尚未安排跟进')),small(t('Choose a saved role or add an application you found elsewhere.','选择一条收藏职位，或添加站外申请。')),browse);pageContent.append(empty);}
   const today=JobDates.key(Date.now()),locations=taskLocations(data);
   let section='';
   for(const r of data.sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'z').localeCompare(b.date||'z'))){
     const category=r.done?t('Completed','已完成'):!r.date?t('Undated','未设日期'):r.date<today?t('Overdue','已逾期'):r.date===today?t('Today','今天'):t('Upcoming','以后');
     if(section!==category){section=category;pageContent.append(el('h3','njw-section-name',section));}
     const box=el('article','njw-search-card'),due=r.date&&r.date<=today&&!r.done;
     box.append(el('strong',due?'njw-due':'',r.done?t('Completed','已完成'):r.date||t('No date','未定日期')),
       el('h3','',r.title),small([r.firm,locations.get(r.job),stageText(r.stage)].filter(Boolean).join(' · ')),el('p','njw-note',r.note),
       group(button(r.done?t('Reopen','重新打开'):t('Done','完成'),()=>{write({...r,done:!r.done});dashboard('task')}),
         button(t('Edit','编辑'),()=>editTask(r)),button(t('Remove','移除'),()=>removeRow(r,'task'))));
     pageContent.append(box);
   }
   const lists=prefs.snapshot(),savedIds=new Set(lists.favs),states=JobApplications.index(lists.applications);
   const suggested=(listRuntime?.meta||[]).filter(j=>savedIds.has(j.id)&&!data.some(r=>!r.done&&(r.job===j.id||(!r.job&&!r.source&&r.firm===j.comp&&r.title===j.displayTitle))));
   if(!data.length&&suggested.length){
     const compact=pageContent.querySelector('.njw-page-empty');compact.classList.add('njw-suggestions');
     compact.querySelector('h3').textContent=t('No follow-ups scheduled','尚无待跟进事项');
     compact.querySelector('.njw-muted').textContent=t('Choose a saved role below, or add an outside application.','选择下方的收藏职位，或添加一条站外申请。');
   }
   const saved=el('div','njw-page-toolbar njw-divider-heading');saved.append(el('h3','',t('From saved roles','从收藏职位添加')),button(t('View saved  →','查看收藏 →'),()=>dashboard('saved'),'njw-text'));pageContent.append(saved);
   if(!suggested.length)pageContent.append(small(data.length?t('No other saved roles to add.','没有其他可添加跟进的收藏职位。'):t('Saved roles will appear here.','收藏职位将显示在这里。')));
   for(const j of suggested.slice(0,8)){
     const stage=states.get(j.id)?.s||'saved',label=stageText(stage);
     const add=button('',()=>editTask({title:j.displayTitle,firm:j.comp,stage,source:'role',job:j.id}),'njw-result njw-from-saved');
     const meta=[j.comp,j.locationLabel,j.region,stage==='saved'?'':label].filter(Boolean);
     add.append(el('strong','',j.displayTitle),el('span','',meta.join(' · ')));pageContent.append(add);
   }
 }
 // The original list keeps ownership of the live card. The sheet renders
 // independently so list virtualization cannot discard a pending JD request.
 // Keep IDs in the fragment. Resolve a reload/Forward only against the
 // signed-in list for the active employer mode, even for unmounted rows.
 let readerNavigation;
 function readerRoute(){return /^#(roles|my-jobs)\/read\/([^/]+)$/.exec(location.hash);}
 function resumeReader(){
   const match=readerRoute();
   if(!match||modal.open||!renderReady)return;
   const [,from,encoded]=match;
   const i=listRuntime.meta.findIndex(j=>encodeURIComponent(j.id)===encoded);
   if(from==='my-jobs'&&!pageContent.childElementCount)dashboard('saved');
   const template=el('template');
   if(i>=0)template.innerHTML=listRuntime.view.render(i,0);
   const card=template.content.querySelector('.job:has(.job-jd)');
   if(!card){
     history.replaceState(null,'','#'+from);
     notify(t('Description unavailable in this employer mode.','当前招聘模式下暂无这条职位描述。'));return;
   }
   if(from==='my-jobs')card.classList.add('njw-saved-row');
   if(!history.state?.njwReader){
     history.replaceState(null,'','#'+from);
   }
   read(card,card);
 }
 function read(card,origin){
   const title=card.querySelector('.job-title'),id=card.dataset.id,savedOrigin=card.classList.contains('njw-saved-row');
   // Closing by ←, Esc or browser Back returns the list to where the reader opened.
   const keepY=scrollY;history.scrollRestoration='manual';
   show(title.textContent.trim(),true);if(savedOrigin)modal.dataset.savedReader='true';
   const reader=el('div','njw-document');
   const contextTitle=el('span','job-title-text',title.textContent);contextTitle.hidden=true;reader.append(contextTitle);
   Object.assign(reader.dataset,{id,comp:card.dataset.comp,region:card.dataset.region});
   heading.dataset.sourceLanguage='';
   const firm=el('span','njw-reader-firm',card.dataset.comp);
   firm.dataset.sourceLanguage='';firm.title=card.dataset.comp;
   head.prepend(firm);content.append(heading);
   const job=loadedJobs.find(j=>jobId(j.link)===id);
   const city=card.querySelector('.job-city')?.textContent.trim()||card.dataset.region;
   const date=job?.firstSeen?t('First seen '+JobDates.fullDay(job.firstSeen),'首次收录 '+JobDates.key(job.firstSeen)):'';
   content.append(el('div','njw-meta',[city,date].filter(Boolean).join('  ·  ')));
   const holder=el('div','njw-copy'),body=el('div','job-jd-text');
   holder.append(body);reader.append(holder);content.append(reader);
   const link=el('a','njw-primary',t('Original post','查看原帖'));
   icon(link,'M6 18 18 6M7 6h11v11');
   link.href=title.href;link.target='_blank';link.rel='noopener noreferrer';
   link.onclick=()=>{reads.add(id);saveReads()};
   // A successful live result, retry or cached result uses the same switch.
   // Keep the actual DOM (including open evidence) and each reading position.
   let originalTop=0;
   reader.addEventListener('roleanalysisready',event=>{
     if(!reader.isConnected||!modal.open)return;
     const result=event.target,views=el('nav','njw-reading-views');
     views.ariaLabel=t('Reading view','阅读视图');
     const original=button(t('Job description','职位原文'),()=>choose(false));
     const analysis=button(t('Role analysis','职位解读'),()=>choose(true));
     let analysisTop=0;
     function choose(showResult,remember=true){
       if(showResult===body.hidden)return;
       if(remember){
         if(showResult)originalTop=content.scrollTop;
         else analysisTop=content.scrollTop;
       }
       body.hidden=showResult;result.hidden=!showResult;
       original.setAttribute('aria-pressed',String(!showResult));
       analysis.setAttribute('aria-pressed',String(showResult));
       content.scrollTop=showResult?analysisTop:originalTop;
     }
     views.append(original,analysis);reader.before(views);
     const focused=document.activeElement===analyze||result.contains(document.activeElement);
     analyze.hidden=true;
     // The loading view scrolls to its status, not the original reading position.
     choose(true,false);
     if(focused)analysis.focus({preventScroll:true});
   },{once:true});
   const analyze=button(t('Analyze','职位解读'),async()=>{
     originalTop=content.scrollTop;
     analyze.setAttribute('aria-busy','true');analyze.disabled=true;content.scrollTop=0;
     try{await runRoleAnalysis(reader);}finally{analyze.disabled=false;analyze.removeAttribute('aria-busy');}
   },'njw-analyze');
   const follow=button(t('Follow up','跟进'),()=>{
     const firm=card.dataset.comp,role=title.textContent.trim();
     const existing=records().find(r=>r.type==='task'&&!r.done&&(r.job===id||(!r.job&&!r.source&&r.firm===firm&&r.title===role)));
     const y=content.scrollTop;
     editTask({...existing,firm,title:role,source:'role',job:id,stage:existing?.stage||JobApplications.index(prefs.snapshot().applications).get(id)?.s||'saved'},()=>{read(card,origin);content.scrollTop=y;});
   });
   icon(follow,'M4 5h16v15H4z M8 3v4 M16 3v4 M4 10h16 M9 15h6 M12 12v6');
   icon(analyze,'M4 20V4 M4 20h16 M9 16v-5 M14 16V6 M19 16V9');
   foot.append(analyze,follow);if(title.matches('a[href]'))foot.append(link);
   hydrateJd(reader).then(()=>{
     if(body.isConnected&&!body.dataset.loaded)holder.append(button(t('Retry','重试'),()=>read(card,origin)));
   });
   const underlying=narrowNav.matches?'#'+(savedOrigin?'my-jobs':'roles'):location.hash;
   if(!history.state?.njwReader){
     const path='#'+(savedOrigin?'my-jobs':'roles')+'/read/'+encodeURIComponent(id);
     history.pushState({njwReader:true},'',narrowNav.matches?path:location.href);
   }
   readerNavigation={underlying,href:location.href};
   modal.onclose=()=>{
     modal.onclose=null;
     const returnToRole=()=>{
       const live=origin.isConnected&&origin.getClientRects().length?origin:savedOrigin?[...pageContent.querySelectorAll('.njw-saved-row')].find(row=>row.dataset.id===id)?.querySelector('.job-jd summary'):[...document.querySelectorAll('#jobs .job')].find(row=>row.dataset.id===id)?.querySelector('.job-jd summary,.job-jd-toggle');
       if(savedOrigin&&personalActive())(live||pageContent.querySelector('.njw-saved-tool'))?.focus({preventScroll:true});
       else if(!savedOrigin)(live||$('#roles')).focus({preventScroll:true});
       if(Math.abs(scrollY-keepY)>1)scrollTo({top:keepY,behavior:'instant'});
       history.scrollRestoration='auto';
     };
     if(history.state?.njwReader){
       addEventListener('popstate',()=>requestAnimationFrame(returnToRole),{once:true});history.back();
     }else requestAnimationFrame(returnToRole);
     delete heading.dataset.sourceLanguage;delete modal.dataset.savedReader;returnToRole();
   };
 }
 window.addEventListener('popstate',()=>{
   if(modal.open&&modal.onclose){
     const nested=document.querySelector('dialog[open][data-reader-editor], dialog.njw-role-unsave[open]');
     if(nested){
       // Browser Back is a cancellation, not a remove or a trip away from
       // the role. Restore the just-popped reader entry (not an extra entry);
       // don't resurrect the form on Forward or discard the reading position.
       if(!history.state?.njwReader&&location.hash===readerNavigation?.underlying){
         history.pushState({njwReader:true},'',readerNavigation.href);nested.close();return;
       }
       nested.close();
     }
     modal.close();
   }
 });
 document.addEventListener('click',event=>{
   const target=event.target.closest?.(':is(#jobs,.njw-saved-results) .job-jd:not([open]) summary,#jobs .job-jd-toggle');
   if(!target||event.target.closest('.job-jd-analytics')||event.defaultPrevented)return;
   const card=target.closest('.job');if(!card||!card.querySelector('.job-title'))return;
   event.preventDefault();event.stopImmediatePropagation();read(card,target);
 },true);
 document.addEventListener('jobsfilterchange',filters);
 narrowNav.addEventListener('change',filters);
 addEventListener('languagechangeui',()=>{refresh();if(personalActive()&&!modal.open)dashboard(activePersonalTab)});
 addEventListener('account-preferences',()=>requestAnimationFrame(refresh));
 function ready(){
   refresh();
   if(readerRoute()){resumeReader();return;}
   if(pendingWorkspace){pendingWorkspace=false;dashboard('saved');}
   try{
     const requested=Number(sessionStorage.getItem('njw-return-saved'));sessionStorage.removeItem('njw-return-saved');
     if(requested>0&&Date.now()>=requested&&Date.now()-requested<1800000){dashboard('saved');return;}
     const scope=JSON.parse(sessionStorage.getItem('njw-return-scope')||'null');sessionStorage.removeItem('njw-return-scope');
     if(scope&&Date.now()>=scope.at&&Date.now()-scope.at<1800000&&scope.mode===currentMode()){
       if(/^\d{6}$/.test(scope.city||'')){const company=typeof scope.company==='string'&&Array.from(companyEl.options).some(o=>o.value===scope.company)?scope.company:'all';restore({...defaults(),region:'CN',city:'map:'+scope.city,company,activeOnly:true});return;}
       if(typeof scope.company==='string'&&scope.company&&['all','HK','SG','CN'].includes(scope.region)){restore({...defaults(),region:scope.region,company:scope.company,activeOnly:true});return;}
     }
     const pending=JSON.parse(sessionStorage.getItem(intent)||'null');sessionStorage.removeItem(intent);
     if(pending&&Date.now()-pending.at<600000&&typeof pending.q==='string')restore({...defaults(),q:pending.q.slice(0,180)});
   }catch{}
 }
 addEventListener('employermodescoped',()=>{cityLoads.clear();ready()});
 if(renderReady)ready();
})();
