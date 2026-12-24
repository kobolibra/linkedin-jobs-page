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
 const modal=el('dialog','njw-modal'),head=el('header'),heading=el('h2'),content=el('section','njw-body'),foot=el('footer');
 heading.id='njw-title';modal.setAttribute('aria-labelledby',heading.id);
 modal.append(head,content,foot);document.body.append(modal);
 function show(title,reader=false){
   modal.classList.toggle('njw-reader',reader);
   const close=button('×',()=>modal.close(),'njw-close');close.ariaLabel=t('Close','关闭');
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
 function notify(msg){(modal.open?modal:document.body).append(toast);toast.textContent=msg;clearTimeout(timer);timer=setTimeout(()=>toast.textContent='',3600);}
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
 function tips(input){
   show(t('Search tips','精准搜索'));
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
       modal.close();input.value=example;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus({preventScroll:true});
     },'njw-result njw-example');
     b.dataset.sourceLanguage='';content.append(b,small(label));
   }
   foot.append(small(t('NOT → AND → OR. Use parentheses to change the order.','优先顺序为 NOT、AND、OR。用括号改变顺序。')));
 }
 const form=el('form','njw-find'),query=el('input'),submit=el('button'),help=button('',()=>tips(query),'njw-help');
 form.setAttribute('role','search');form.dataset.sourceLanguage='';query.type='search';query.maxLength=180;
 form.append(query,help,submit);$('.nj-masthead-folio').prepend(form);
 function searchHero(){
   const has=!!query.value.trim();
   query.placeholder=t('Role, firm or city','职位、机构或城市');query.ariaLabel=query.placeholder;
   help.textContent=t('Tips','语法');help.title=help.ariaLabel=t('Search tips and examples','搜索语法与示例');
   submit.textContent=!has?t('Browse all roles ↓','浏览全部职位 ↓'):prefs?t('Search →','搜索 →'):t('Sign in to search →','登录搜索 →');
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
     if(location.hash!=='#roles')history.pushState(null,'','#roles');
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
 const nav=el('nav','njw-destinations'),market=el('a'),roles=el('a'),personal=button('',()=>{
   if(prefs)window.dispatchEvent(new Event('njw-open-my-jobs'));else {
     if(window.AuthGuest?.openMyJobs)AuthGuest.openMyJobs();else $('.auth-guest-sign')?.click();
   }
 });
 market.href='#market';roles.href='#roles';$('.masthead').id='market';nav.append(market,roles,personal);
 const narrowNav=matchMedia('(max-width:760px)');
 function mountNav(){if(narrowNav.matches)document.body.append(nav);else $('.nj-brand').after(nav);}
 mountNav();narrowNav.addEventListener('change',mountNav);
 const more=el('details','njw-site-menu'),summary=el('summary','','⋯'),links=el('div'),feedback=el('a'),siteAbout=el('a');
 siteAbout.href='/about';feedback.href='/?guestbook=1';feedback.dataset.openGuestbook='';links.append(siteAbout,feedback);more.append(summary,links);nav.append(more);
 links.addEventListener('click',()=>more.open=false);
 document.addEventListener('click',e=>{if(more.open&&!more.contains(e.target))more.open=false});
 more.addEventListener('keydown',e=>{if(e.key==='Escape'){more.open=false;summary.focus()}});

 function navText(){summary.ariaLabel=t('More navigation','更多导航');siteAbout.textContent=t('About','关于');feedback.textContent=t('Public feedback','公开留言板');nav.ariaLabel=t('Primary navigation','主导航');market.textContent=t('Market','市场');roles.textContent=t('Roles','职位');personal.textContent=t('My Jobs','我的求职');}
 navText();addEventListener('languagechangeui',navText);
 function routePersonal(){if(location.hash!=='#my-jobs')return;if(prefs&&!renderReady)return;if(!prefs&&!$('.auth-guest-sign'))return;history.replaceState(history.state,'',location.pathname+location.search);personal.click();}
 addEventListener('hashchange',routePersonal);addEventListener('employermodescoped',()=>setTimeout(routePersonal,0));setTimeout(routePersonal,0);

 const selectDest=()=>{const inRoles=$('#roles').getBoundingClientRect().top<=innerHeight*.45;for(const [a,on] of [[market,!inRoles],[roles,inRoles]]){if(on)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');}};
 let navFrame=0;addEventListener('scroll',()=>{if(!navFrame)navFrame=requestAnimationFrame(()=>{navFrame=0;selectDest()})},{passive:true});selectDest();

 if(!prefs){
   const gate=button('',()=>$('.auth-guest-sign')?.click(),'njw-preview-access');
   const translate=()=>gate.textContent=t('Sign in for all roles ↗','登录查看全部 ↗');
   translate();addEventListener('languagechangeui',translate);$('#deskContext')?.after(gate);return;
 }

 const listHelp=button('',()=>tips(searchEl),'njw-help');
 $('.search .s-key').after(listHelp);
 function translateHelp(){listHelp.textContent=t('Tips','语法');listHelp.title=listHelp.ariaLabel=t('Search tips and examples','搜索语法与示例')}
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
   if(modal.open&&content.querySelector('.njw-sections [aria-current]')?.dataset.key==='search')dashboard('search');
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
 function manage(r,fresh=false){
   show(fresh?t('Save search','保存搜索'):t('Search settings','搜索设置'));
   const found=matches(r.filter);toast.textContent='';
   content.append(small(r.type==='firm'?t('Followed firm','关注机构'):t('Saved search','保存的搜索')),el('h3','',description(r.filter)),
     small(t('Active matches now','当前有效匹配')+' · '+found.filter(j=>j.status==='active').length));
   function option(label,value,host=content){
     const wrap=el('label','njw-check'),input=el('input');input.type='checkbox';input.checked=value;
     wrap.append(input,label);host.append(wrap);return input;
   }
   const enabled=option(t('Notify me in My Jobs','在「我的求职」提醒我'),!!r.since);
   const options=el('fieldset','njw-alert-options');options.append(el('legend','',t('Alert scope','提醒范围')));
   const historical=option(t('Include roles first seen before this alert','包含开启前已收录的职位'),!!r.includeHistory,options);
   const closed=option(t('Include closed roles','包含已失效职位'),!!r.includeClosed,options);
   options.disabled=!enabled.checked;
   enabled.onchange=()=>{options.disabled=!enabled.checked};
   content.append(options,small(t('Defaults to new, active matches. Shown here on your next visit, not by email or push. Saved filters, blocks and employer mode still apply.','默认只提醒新增且有效的匹配。下次访问时在站内查看，不发送邮件或推送。仍遵循已保存筛选、屏蔽和招聘模式。')));
   if(r.filter.activeOnly)options.append(small(t('Your saved Active only filter excludes closed roles.','已保存「仅有效」筛选：失效职位仍不进入提醒。')));
   if(r.filter.age!=='all'||r.filter.favoriteOnly)options.append(small(t('Date and saved-only filters may further limit matches.','日期或仅收藏条件仍会限制匹配范围。')));
   foot.append(button(t('Cancel','取消'),()=>fresh?modal.close():dashboard('search')),button(t('Save','保存'),()=>{
     const next={...r,since:enabled.checked?(r.since||Date.now()):0};
     delete next.includeHistory;delete next.includeClosed;
     if(enabled.checked&&historical.checked)next.includeHistory=true;
     if(enabled.checked&&closed.checked)next.includeClosed=true;
     // Legacy wall-clock receipts cannot identify what was actually displayed.
     // New receipts use exact IDs; scope expansion does not reset them.
     delete next.seenThrough;
     if(write(next)){if(fresh)modal.close();else dashboard('search');notify(t('Saved in My Jobs','已保存至我的求职'));}
   },'njw-primary'));
 }
 const actions=el('div','njw-actions'),firmBar=el('div','njw-firm'),menu=el('div','njw-menu');
 actions.dataset.sourceLanguage='';menu.dataset.sourceLanguage='';
 $('#roles').after(actions);$('#coPanel .co-kpis').after(firmBar);$('#accountPanel .account-identity').after(menu);
 const trigger=$('.account-trigger'),home=button('',()=>{trigger.click();dashboard('saved')});
 const settings=el('div','njw-settings'),language=button('',()=>$('#language')?.click()),theme=button('',()=>$('#themeToggle')?.click());
 const about=el('a'),privacy=el('a');about.href='/about';privacy.href='/privacy';
 settings.append(language,theme,about,privacy);menu.append(home,settings);
 const journey=$('#accountPanel .account-journey');if(journey)journey.remove();
 let pendingWorkspace=false;
 addEventListener('njw-open-my-jobs',event=>{if(renderReady)dashboard(event.detail?.tab==='journey'?'journey':'saved');else pendingWorkspace=true;});
 window.addEventListener('employermodescoped',()=>{if(modal.open&&content.querySelector('.njw-sections'))dashboard(content.querySelector('.njw-sections [aria-current]')?.dataset.key||'saved');});
 function icon(b,path){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
   const d=document.createElementNS(svg.namespaceURI,'path');d.setAttribute('d',path);svg.append(d);b.prepend(svg);
 }
 const saveHere=button('',()=>register(state()),'njw-save-here');saveHere.hidden=true;
 $('.desk-heading').append(saveHere);
 const clearQuery=button('',()=>{searchEl.value='';apply();searchEl.focus()},'empty-reset');
 const companyLine=el('div','njw-company-line');actions.after(companyLine);
 const filterButton=button('',filterSheet,'njw-filter-entry');$('.desk-quick').after(filterButton);
 function controlsLanguage(){clearQuery.textContent=t('Clear query only','仅清除搜索词');filterButton.textContent=t('Filters & exclusions','筛选与屏蔽');}
 controlsLanguage();addEventListener('languagechangeui',controlsLanguage);clearQuery.hidden=true;emptyEl.append(clearQuery);
 function filterSheet(){
   if(!renderReady)return;
   show(t('Filter roles','筛选职位'));
   const draft={...state()},form=el('form','njw-editor'),fields={};
   function select(key,label,source){
     const field=el('label','',label),input=source.cloneNode(true);input.removeAttribute('id');input.className='';
     input.value=draft[key];field.append(input);form.append(field);fields[key]=input;
     input.onchange=()=>{draft[key]=input.value;if(key==='city'&&input.value!=='all')draft.region=input.value==='OTHER'?'OTHER':'CN';update();};
   }
   select('city',t('City','城市'),cityEl);select('company',t('Firm','机构'),companyEl);select('age',t('Days since first recorded','距首次收录天数'),ageEl);
   const flag=el('input'),label=el('label','njw-check');flag.type='checkbox';flag.checked=draft.activeOnly;
   label.append(flag,t('Active roles only','仅看有效职位'));flag.onchange=()=>{draft.activeOnly=flag.checked;update()};form.append(label);
   const compact=el('input'),density=el('label','njw-check');compact.type='checkbox';compact.checked=document.body.classList.contains('compact');density.append(compact,t('Compact list on this device','本机使用紧凑排列'));form.append(density);
   const exclusionSummary=()=>t('Persistent exclusions','长期屏蔽设置')+' · '+t('Title rules','标题规则')+' '+blockedKw.size+' · '+t('Firms','机构')+' '+blocked.size;
   const excluded=el('details','njw-exclusions'),caption=el('summary','',exclusionSummary());excluded.append(caption,small(t('Account-wide. Changes to exclusions apply immediately; resetting filters leaves them intact.','随账号同步。修改屏蔽立即生效；重置筛选不会清除屏蔽。')));
   function rules(){
     excluded.querySelector('.njw-rules')?.remove();const body=el('div','njw-rules'),input=el('input');input.type='text';input.maxLength=40;input.placeholder=t('Title word or phrase','职位名称中的词或短语');input.ariaLabel=input.placeholder;
     const sync=()=>{renderKw();renderBlocked();apply();caption.textContent=exclusionSummary();rules();update()};
     body.append(small(t('English: intern matches a whole word; intern* also matches internship. Chinese text matches within a phrase.','英文按整词匹配：intern 不会屏蔽 international；intern* 才按前缀匹配。中文按连续字词匹配。')),input,button(t('Add exclusion','添加屏蔽词'),()=>{const v=input.value.trim().toLowerCase();if(!v)return;blockedKw.add(v);saveBlockedKw();sync()}));
     for(const [set,save,name] of [[blockedKw,saveBlockedKw,t('Title rules','标题规则')],[blocked,saveBlocked,t('Blocked firms','已屏蔽机构')]]){
       const group=el('div','njw-rule-group');group.append(small(name+' · '+set.size));
       for(const v of set)group.append(button(v+' ×',()=>{set.delete(v);save();sync()},'njw-chip'));body.append(group);
     }
     excluded.append(body);
   }
   rules();form.append(excluded);content.append(form);
   const commit=button('',()=>{setDensity(compact.checked?'compact':'comfortable');restore(draft)},'njw-primary');
   function update(){commit.textContent=t('Show matches','查看匹配职位')+' · '+matches(draft).length;}
   foot.append(button(t('Reset filters','重置筛选'),()=>{Object.assign(draft,defaults());for(const key in fields)fields[key].value=draft[key];flag.checked=false;update()}),commit);form.onsubmit=e=>{e.preventDefault();commit.click()};update();
 }
 function showCompany(){
   const panel=$('#coPanel'),place=document.createComment('Company Insight position');
   panel.before(place);show(companyEl.value);content.append(panel);modal.classList.add('njw-company-detail');
   function done(){place.replaceWith(panel);modal.classList.remove('njw-company-detail');}
   modal.addEventListener('close',done,{once:true});
   panel.addEventListener('click',function change(e){if(e.target.closest('.co-bar-t,#coClose'))modal.close()},{signal:(()=>{const c=new AbortController();modal.addEventListener('close',()=>c.abort(),{once:true});return c.signal})()});
 }
 function filters(){
   if(!renderReady)return;
   const s=state(),parts=tokens(s);
   if(document.activeElement!==query){query.value=s.q;searchHero();}
   actions.replaceChildren();saveHere.hidden=true;
   for(const [k,label] of parts){
     const chip=button(label+'  ×',()=>{
       const next={...s,[k]:defaults()[k]};
       if(k==='region')next.city='all';
       restore(next);
     },'njw-chip');
     chip.ariaLabel=t('Remove ','移除')+label;actions.append(chip);
   }
   const invalid=issue(s.q);
   searchEl.setAttribute('aria-invalid',String(!!invalid));
   if(invalid){
     const hint=button(invalid+'  '+t('See examples','查看示例'),()=>tips(searchEl),'njw-link');
     hint.setAttribute('aria-live','polite');actions.append(hint);
   }else if(parts.length){saveHere.hidden=false;saveHere.textContent=t('Save search','保存搜索');}
   clearQuery.hidden=!s.q||!!invalid||!emptyEl.classList.contains('show');
   firmBar.replaceChildren();companyLine.replaceChildren();
   if(s.company==='all')return;
   const f={...defaults(),company:s.company},followed=records().find(r=>r.type==='firm'&&r.filter.company===s.company&&r.filter.mode===s.mode);
   const recent={...f,age:'0-6',activeOnly:true};
   companyLine.append(el('strong','',s.company),button(t('Firm details','机构详情'),showCompany),button(followed?t('Following ✓','已关注 ✓'):t('Follow','关注'),()=>firmBar.lastChild?.click()));

   firmBar.append(button(t('New & active · 7d','近七日新收录且有效')+'  '+matches(recent).length+' ↗',()=>restore(recent)),
     button(followed?t('Following ✓','已关注 ✓'):t('＋ Follow firm','＋ 关注机构'),()=>{
       if(followed)manage(followed);
       else if(write({id:crypto.randomUUID(),type:'firm',filter:f,since:0}))notify(t('Following in My Jobs','已加入我的求职'));
     }));
 }
 function refresh(){
   if(!renderReady)return;
   const values=workspaceValues(),receipts=alerts.read(values,canonicalRole),data=records(values);for(const record of data)if(record.filter?.mode===currentMode())warmCity(record.filter);
   const unseen=new Set(data.filter(r=>cityReady(r.filter)).flatMap(r=>newRoles(r,receipts)).map(j=>canonicalRole(j.id))),due=data.filter(r=>r.type==='task'&&r.date&&r.date<=JobDates.key(Date.now())&&!r.done).length;
   home.textContent=t('My Jobs','我的求职');
   icon(home,'M6 4h12v16l-6-4-6 4Z');
   language.textContent=t('Language · English','语言 · 简体中文');theme.textContent=t('Switch theme','切换主题');
   about.textContent=t('About','关于');privacy.textContent=t('Privacy','隐私');
   trigger.classList.toggle('njw-dot',!!(unseen.size+due));
   trigger.title=trigger.ariaLabel=t('Account settings','账户设置');filters();
 }
 function removeRow(r,tab){
   show(t('Remove this item?','移除此项？'));content.append(small(r.title||description(r.filter)));
   foot.append(button(t('Cancel','取消'),()=>dashboard(tab)),button(t('Remove','移除'),()=>{write(r,true);dashboard(tab)},'njw-primary'));
 }
 let savedQuery='', savedStatus='all';
 const stageText=key=>{
   const names={saved:'已收藏',applied:'已投递',contact:'招聘方联系',first:'一面',second:'二面',final:'终面',offer:'Offer',no_response:'未回复',rejected:'已拒绝'};
   return t(JobApplications.stages.find(([k])=>k===key)?.[1]||key,names[key]||key);
 };
 function savedList(){
   const tools=el('div','njw-saved-tools'),input=el('input'),status=el('select'),results=el('div');
   input.type='search';input.value=savedQuery;input.placeholder=input.ariaLabel=t('Search saved roles','搜索收藏职位');
   for(const [value,label] of [['all',t('All statuses','全部状态')],['active',t('Active','有效')],['expired',t('Closed','已失效')]])status.add(new Option(label,value));
   status.value=savedStatus;status.ariaLabel=t('Role status','职位状态');
   tools.append(input,status);content.append(tools,small(t('Saved roles in this employer mode and snapshot. Current blocks apply.','当前招聘模式和数据快照中的收藏；沿用屏蔽规则。')),results);
   const links=new Map((loadedJobs||[]).map(j=>[jobId(j.link)||(j.title+'|'+j.company),safeJobLink(j.link)]));
   const listKey=s=>JSON.stringify([s.favs,s.blockedKw,s.blocked]);
   let lastListKey='';
   function draw(){
     savedQuery=input.value;savedStatus=status.value;
     const snapshot=prefs.snapshot();lastListKey=listKey(snapshot);
     const matched=matches({...defaults(),favoriteOnly:true,q:savedQuery},snapshot).filter(j=>savedStatus==='all'||j.status===savedStatus);
     const states=JobApplications.index(snapshot.applications);
     results.replaceChildren();
     const count=small(t('Matches','匹配')+' · '+matched.length);count.setAttribute('role','status');results.append(count);
     if(!matched.length){results.append(el('h3','',t('No matching saved roles','没有匹配的收藏')),small(t('Try another search, status or employer mode.','可更改搜索、状态或招聘模式。')));return;}
     let start=0;const more=button(t('Show more','显示更多'),append);
     function append(){more.remove();for(const j of matched.slice(start,start+30)){
       const row=el('article','njw-saved-row');Object.assign(row.dataset,{id:j.id,comp:j.comp,region:j.region});
       const title=el('h3','job-title',j.displayTitle);title.dataset.sourceLanguage='';
       const mark=button('★',()=>{prefs.toggleFavorite(j.id);draw()},'njw-star');mark.ariaLabel=t('Remove from saved roles','取消收藏')+' · '+j.displayTitle;mark.setAttribute('aria-pressed','true');
       const stage=button(stageText(states.get(j.id)?.s||'saved'),()=>JobApplications.open(row,stage,true),'njw-stage');stage.setAttribute('aria-haspopup','dialog');
       const follow=button(t('Follow up','跟进'),()=>{
         const old=records().find(r=>r.type==='task'&&!r.done&&(r.job===j.id||(!r.job&&!r.source&&r.firm===j.comp&&r.title===j.displayTitle)));
         editTask({...old,firm:j.comp,title:j.displayTitle,source:'role',job:j.id,stage:old?.stage||states.get(j.id)?.s||'saved'},()=>dashboard('saved'));
       });
       const moreActions=el('details','njw-role-more');moreActions.append(el('summary','',t('More','更多')),follow);
       const href=links.get(j.id);if(href&&href!=='#'){
         const original=el('a','',t('Original post ↗','查看原帖 ↗'));original.href=href;original.target='_blank';original.rel='noopener noreferrer';moreActions.append(original);
       }
       row.append(mark,small(j.comp+' · '+(j.locationLabel||j.region)+' · '+(j.status==='active'?t('Active','有效'):t('Closed','已失效'))),title,group(stage,moreActions));results.append(row);
     }start+=30;if(start<matched.length)results.append(more);}
     append();
   }
   input.oninput=draw;status.onchange=draw;draw();
   function updateStage(event){const row=[...results.querySelectorAll('[data-id]')].find(n=>n.dataset.id===event.detail.id);if(row)row.querySelector('.njw-stage').textContent=stageText(event.detail.stage);}
   const stop=new AbortController();window.addEventListener('njw-stage-change',updateStage,{signal:stop.signal});
   window.addEventListener('account-preferences',e=>{
     if(!modal.open||!results.isConnected)return;
     const snapshot=e.detail||prefs.snapshot();
     if(listKey(snapshot)!==lastListKey){draw();return;}
     const states=JobApplications.index(snapshot.applications);
     for(const row of results.querySelectorAll('[data-id]'))row.querySelector('.njw-stage').textContent=stageText(states.get(row.dataset.id)?.s||'saved');
   },{signal:stop.signal});
   const observer=new MutationObserver(()=>{if(!results.isConnected){stop.abort();observer.disconnect()}});
   observer.observe(content,{childList:true});
 }
 function dashboard(tab='saved'){
   show(t('My Jobs','我的求职'));
   const nav=el('nav','njw-sections');nav.ariaLabel=t('My Jobs sections','我的求职栏目');
   for(const [key,label] of [['saved',t('Saved roles','收藏职位')],['search',t('Searches & firms','搜索与机构')],['task',t('Follow-ups','待跟进')],['journey',t('Journey','申请历程')]]){
     const item=button(label,()=>key==='journey'&&!matchMedia('(max-width:720px)').matches?JobApplications.openFlow():dashboard(key));
     item.dataset.key=key;if(key===tab)item.setAttribute('aria-current','page');nav.append(item);
   }
   content.append(nav);
   const browse=button(t('Browse roles →','浏览职位 →'),()=>{modal.close();visitRoles()});
   foot.append(browse);
   if(tab==='saved'){savedList();return;}
   if(tab==='journey'){
     const data=JobApplications.workspaceSummary?.();
     if(!data){content.append(small(t('Loading application history…','正在载入申请历程…')));return;}
     const nums=el('dl','njw-journey-totals');
     for(const [label,value] of [[t('Saved','已收藏'),data.total],[t('Applications','已有申请记录'),data.applied],[t('Interviewing now','当前面试中'),data.interviewing],[t('Offers now','当前 Offer'),data.counts.offer]]){
       const entry=el('div');entry.append(el('dt','',label),el('dd','',String(value)));nums.append(entry);
     }
     const byRegion=el('ul','njw-region-counts');
     const names={CN:t('Mainland China','中国内地'),HK:t('Hong Kong','香港'),SG:t('Singapore','新加坡'),OTHER:t('Other regions','其他地区'),UNKNOWN:t('Unspecified','未知地区')};
     for(const [code,n] of Object.entries(data.regionCounts))if(n){const li=el('li');li.dataset.region=code;li.append(el('span','',names[code]),el('strong','',String(n)));byRegion.append(li);}
     content.append(small(modeName(currentMode())),nums,byRegion,small(t('Counts use saved roles. Interviewing and offers are current states, not cumulative milestones.','以收藏职位为统计范围。「面试中」和 Offer 是当前状态，不是各轮累计人数。')));
     if(data.total)content.append(button(t('Open full flow chart','查看完整流图'),()=>JobApplications.openFlow(),'njw-primary'));
     const br=el('details'),dl=el('dl','njw-stage-counts');br.append(el('summary','',t('Current stage breakdown','当前阶段明细')),dl);
     for(const [key] of JobApplications.stages){const g=el('div');g.append(el('dt','',stageText(key)),el('dd','',String(data.counts[key])));dl.append(g);}content.append(br);
     return;
   }
   const values=workspaceValues(),receipts=alerts.read(values,canonicalRole),data=records(values).filter(r=>(tab==='task')===(r.type==='task'));
   if(tab==='task'){taskList(data);return;}
   content.append(small(t('In-site alerts · ','站内提醒 · ')+modeName(currentMode())));
   if(!data.length)content.append(el('h3','',t('No saved searches yet','尚未保存搜索')),small(t('Choose filters, then save a search or follow a firm.','先选择筛选条件，再保存搜索或关注机构。')));
   for(const r of data){
     const box=el('article'),same=r.filter.mode===currentMode(),list=newRoles(r,receipts);
     box.append(small(r.type==='firm'?t('Following','关注机构'):t('Saved search','已保存搜索')),el('h3','',description(r.filter)));
     if(!same)box.append(small(t('Saved in a different employer mode.','这项收藏来自其他招聘模式。')));
     else if(!renderReady||!cityReady(r.filter)){
       if(renderReady)warmCity(r.filter);
       const failed=cityLoads.get(mapId(r.filter))==='failed';
       box.append(small(failed?t('City data unavailable. Match count not calculated.','城市数据暂不可用，尚未计算匹配数。'):t('Preparing the selected data…','正在准备所选数据…')));
       if(failed)box.append(button(t('Retry city data','重试城市数据'),()=>warmCity(r.filter,true)));
     }else{
       box.append(small(t('All matches','当前全部匹配')+' · '+matches(r.filter).length));
       if(r.since){
         box.append(el('strong','',t('Unseen alert matches','未读提醒匹配')+' · '+list.length));
         let start=0;const more=button(t('More matches','更多匹配'),append);
         function append(){more.remove();for(const j of list.slice(start,start+6))box.insertBefore(button(j.displayTitle+' · '+j.comp+' · '+(j.status==='active'?t('Active','有效'):t('Closed','已失效')),()=>restore({...r.filter,q:JSON.stringify(j.displayTitle),company:j.comp}),'njw-result'),controls.parentElement===box?controls:null);
           start+=6;if(start<list.length)box.insertBefore(more,controls.parentElement===box?controls:null);}
         const controls=group();append();
         if(r.seenThrough&&!receipts.seen.has(alerts.generation(r)))box.append(small(t('Some previously seen matches may reappear once as we correct alert history.','为纠正提醒记录，之前部分已阅匹配可能重新出现一次。')));
         if(list.length)controls.append(button(t('Mark all ','全部标记 ')+list.length+t(' matches seen',' 条匹配为已查看'),()=>markSeen(r,list,tab)));box.append(controls);
       }
     }
     const controls=group();
     if(same)controls.append(button(t('View matches','查看匹配'),()=>restore(r.filter),'njw-primary'),button(t('Edit settings','编辑设置'),()=>manage(r)));
     else controls.append(button(t('Switch to ','切换至 ')+modeName(r.filter.mode),()=>{EmployerMode.set(r.filter.mode);dashboard(tab);},'njw-primary'));
     controls.append(button(t('Remove','移除'),()=>removeRow(r,tab)));box.append(controls);content.append(box);
   }
 }
 function editTask(r={},back=()=>dashboard('task')){
   show(r.id?t('Edit follow-up','编辑跟进'):t('Plan a follow-up','安排跟进'));
   const linked=r.source==='role'||!!r.job;
   content.append(small(linked?t('From a listed role · linked follow-up','来源：站内职位 · 关联跟进'):r.id&&!r.source?t('Personal follow-up · source not recorded','个人跟进 · 未记录来源'):t('Outside application · not counted in your application journey','来源：站外申请 · 不计入站内申请历程')));
   const editor=el('form','njw-editor');
   function field(label,value,type,size){
     const input=el(type==='textarea'?'textarea':'input'),wrap=el('label','',label);
     if(type!=='textarea')input.type=type;
     input.value=value||'';if(size)input.maxLength=size;
     wrap.append(input);editor.append(wrap);return input;
   }
   const firm=field(t('Firm','机构'),r.firm,'text',75),title=field(t('Role','职位'),r.title,'text',140);
   firm.required=title.required=true;
   const date=field(t('Next action date · UTC+8','下次跟进日期 · UTC+8'),r.date,'date');
   const stage=el('select'),caption=el('label','',t('Stage for this follow-up','跟进阶段'));
   for(const [k] of JobApplications.stages)stage.add(new Option(stageText(k),k));
   stage.value=r.stage||'applied';caption.append(stage);editor.append(caption);
   const note=field(t('Next step · private','跟进事项 · 仅自己可见'),r.note,'textarea',115);
   editor.append(small(t('Synced with your account. Do not enter sensitive information.','随账号同步，请勿填写敏感信息。')));
   const save=el('button','njw-primary',t('Save follow-up','保存跟进'));
   editor.oninput=()=>{save.textContent=t('Save follow-up','保存跟进')};editor.append(save);
   editor.onsubmit=e=>{
     e.preventDefault();
     const item={type:'task',stage:stage.value,id:r.id||crypto.randomUUID(),firm:firm.value.trim(),title:title.value.trim(),note:note.value.trim(),date:date.value,done:!!r.done};
     if(linked){item.source='role';if(r.job)item.job=r.job;}else if(!r.id||r.source)item.source='outside';
     if(!item.firm||!item.title){(item.firm?title:firm).focus();return;}
     if(records().some(x=>x.type==='task'&&x.id!==item.id&&!x.done&&
       (item.job&&x.job?item.job===x.job:(!x.source||!item.source||x.source===item.source)&&x.firm.toLowerCase()===item.firm.toLowerCase()&&x.title.toLowerCase()===item.title.toLowerCase()))){
       save.textContent=t('Already planned · edit the existing item','已有跟进，请编辑原记录');return;
     }
     if(write(item))dashboard('task');
   };
   content.append(editor);foot.append(button(t('Cancel','取消'),back));
 }
 function taskList(data){
   content.append(group(button(t('＋ Outside application','＋ 站外申请'),()=>editTask(), 'njw-primary'),
     button(t('Browse roles','浏览职位'),()=>{modal.close();visitRoles()})));
   content.append(small(t('Personal reminders across all modes. Separate from your application stages.','跨招聘模式的个人待办，独立于申请阶段统计。')));
   const today=JobDates.key(Date.now());
   let section='';
   for(const r of data.sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'z').localeCompare(b.date||'z'))){
     const category=r.done?t('Completed','已完成'):!r.date?t('Undated','未设日期'):r.date<today?t('Overdue','已逾期'):r.date===today?t('Today','今天'):t('Upcoming','以后');
     if(section!==category){section=category;content.append(el('h3','njw-section-name',section));}
     const box=el('article'),due=r.date&&r.date<=today&&!r.done;
     box.append(el('strong',due?'njw-due':'',r.done?t('Completed','已完成'):r.date||t('No date','未定日期')),
       el('h3','',r.title),small(r.firm+' · '+stageText(r.stage)),el('p','njw-note',r.note),
       group(button(r.done?t('Reopen','重新打开'):t('Done','完成'),()=>{write({...r,done:!r.done});dashboard('task')}),
         button(t('Edit','编辑'),()=>editTask(r)),button(t('Remove','移除'),()=>removeRow(r,'task'))));
     content.append(box);
   }
   const lists=prefs.snapshot(),savedIds=new Set(lists.favs),states=JobApplications.index(lists.applications);
   const suggested=(listRuntime?.meta||[]).filter(j=>savedIds.has(j.id)&&!data.some(r=>!r.done&&(r.job===j.id||(!r.job&&!r.source&&r.firm===j.comp&&r.title===j.displayTitle))));
   content.append(el('h3','',t('From saved roles','从已收藏职位添加')));
   if(!suggested.length)content.append(small(t('Save a role or add an outside application above.','先收藏职位，或在上方添加站外申请。')));
   for(const j of suggested){
     const stage=states.get(j.id)?.s||'saved',label=stageText(stage);
     content.append(button('+  '+j.comp+' · '+j.displayTitle+' — '+label,()=>editTask({title:j.displayTitle,firm:j.comp,stage,source:'role',job:j.id}),'njw-result'));
   }
 }
 // The original list keeps ownership of the live card. The sheet renders
 // independently so list virtualization cannot discard a pending JD request.
 function read(card,origin){
   const title=card.querySelector('.job-title'),id=card.dataset.id;
   show(title.textContent.trim(),true);
   const reader=el('div','njw-document');
   const contextTitle=el('span','job-title-text',title.textContent);contextTitle.hidden=true;reader.append(contextTitle);
   Object.assign(reader.dataset,{id,comp:card.dataset.comp,region:card.dataset.region});
   heading.dataset.sourceLanguage='';
   const job=loadedJobs.find(j=>jobId(j.link)===id);
   const city=card.querySelector('.job-city')?.textContent.trim()||card.dataset.region;
   const date=job?.firstSeen?t('First seen ','首次收录 ')+JobDates.fullDay(job.firstSeen):'';
   content.append(el('div','njw-meta',[card.dataset.comp,city,date].filter(Boolean).join('  ·  ')));
   const holder=el('div','njw-copy'),body=el('div','job-jd-text');
   holder.append(body);reader.append(holder);content.append(reader);
   const save=button('',()=>{prefs.toggleFavorite(id);syncStar()});
   function syncStar(){
     const on=prefs.snapshot().favs.includes(id);
     save.textContent=on?t('★ Saved','★ 已收藏'):t('☆ Save','☆ 收藏');
     save.setAttribute('aria-pressed',String(on));
   }
   syncStar();
   const link=el('a','njw-primary',t('Original post ↗','查看原帖 ↗'));
   link.href=title.href;link.target='_blank';link.rel='noopener noreferrer';
   link.onclick=()=>{reads.add(id);saveReads()};
   const analyze=button(t('Analyze','职位解读'),()=>{runRoleAnalysis(reader);content.scrollTop=0},'njw-analyze');
   const follow=button(t('Follow up','跟进'),()=>{
     const firm=card.dataset.comp,role=title.textContent.trim();
     const existing=records().find(r=>r.type==='task'&&!r.done&&(r.job===id||(!r.job&&!r.source&&r.firm===firm&&r.title===role)));
     const y=content.scrollTop;
     editTask({...existing,firm,title:role,source:'role',job:id,stage:existing?.stage||JobApplications.index(prefs.snapshot().applications).get(id)?.s||'saved'},()=>{read(card,origin);content.scrollTop=y;});
   });
   foot.append(save,follow,analyze,link);
   hydrateJd(reader).then(()=>{
     if(body.isConnected&&!body.dataset.loaded)holder.append(button(t('Retry','重试'),()=>read(card,origin)));
   });
   if(!history.state?.njwReader)history.pushState({njwReader:true},'',location.href);
   modal.onclose=()=>{
     modal.onclose=null;
     if(history.state?.njwReader)history.back();
     delete heading.dataset.sourceLanguage;
     (origin.isConnected?origin:$('#roles')).focus({preventScroll:true});
   };
 }
 window.addEventListener('popstate',()=>{if(modal.open&&modal.onclose)modal.close()});
 document.addEventListener('click',event=>{
   const target=event.target.closest?.('#jobs .job-jd:not([open]) summary');
   if(!target||event.target.closest('.job-jd-analytics')||event.defaultPrevented||!matchMedia('(min-width: 721px)').matches)return;
   const card=target.closest('.job');if(!card||!card.querySelector('.job-title'))return;
   event.preventDefault();event.stopImmediatePropagation();read(card,target);
 },true);
 document.addEventListener('jobsfilterchange',filters);
 addEventListener('languagechangeui',refresh);
 addEventListener('account-preferences',()=>requestAnimationFrame(refresh));
 function ready(){
   refresh();
   if(pendingWorkspace){pendingWorkspace=false;dashboard('saved');}
   try{
     const requested=Number(sessionStorage.getItem('njw-return-saved'));sessionStorage.removeItem('njw-return-saved');
     if(requested>0&&Date.now()>=requested&&Date.now()-requested<1800000){dashboard('saved');return;}
     const scope=JSON.parse(sessionStorage.getItem('njw-return-scope')||'null');sessionStorage.removeItem('njw-return-scope');
     if(scope&&Date.now()>=scope.at&&Date.now()-scope.at<1800000&&scope.mode===currentMode()){
       if(/^\d{6}$/.test(scope.city||'')){restore({...defaults(),region:'CN',city:'map:'+scope.city,activeOnly:true});return;}
       if(typeof scope.company==='string'&&scope.company&&['all','HK','SG','CN'].includes(scope.region)){restore({...defaults(),region:scope.region,company:scope.company,activeOnly:true});return;}
     }
     const pending=JSON.parse(sessionStorage.getItem(intent)||'null');sessionStorage.removeItem(intent);
     if(pending&&Date.now()-pending.at<600000&&typeof pending.q==='string')restore({...defaults(),q:pending.q.slice(0,180)});
   }catch{}
 }
 addEventListener('employermodescoped',()=>{cityLoads.clear();ready()});
 if(renderReady)ready();
})();
