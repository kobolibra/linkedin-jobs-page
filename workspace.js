/* Next Journey: reuse the main list engine, account outbox and JD renderer. */
(()=>{
 'use strict';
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
 const more=el('details','njw-site-menu'),summary=el('summary','','⋯'),links=el('div'),feedback=el('a'),about=el('a');
 about.href='/about';feedback.href='/?guestbook=1';feedback.dataset.openGuestbook='';links.append(about,feedback);more.append(summary,links);nav.append(more);
 links.addEventListener('click',()=>more.open=false);
 document.addEventListener('click',e=>{if(more.open&&!more.contains(e.target))more.open=false});
 more.addEventListener('keydown',e=>{if(e.key==='Escape'){more.open=false;summary.focus()}});

 function navText(){summary.ariaLabel=t('More navigation','更多导航');about.textContent=t('About','关于');feedback.textContent=t('Public feedback','公开留言板');nav.ariaLabel=t('Primary navigation','主导航');market.textContent=t('Market','市场');roles.textContent=t('Roles','职位');personal.textContent=t('My Jobs','我的求职');}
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
   if(s.city!=='all'&&s.city!=='OTHER')parts.push(['city',s.city]);
   if(s.company!=='all')parts.push(['company',s.company]);
   if(s.age!=='all')parts.push(['age',Array.from(ageEl.options).find(o=>o.value===s.age)?.textContent||s.age]);
   if(s.activeOnly)parts.push(['activeOnly',t('Active only','仅看有效')]);
   if(s.favoriteOnly)parts.push(['favoriteOnly',t('Saved roles','已收藏')]);
   return parts;
 }
 const description=s=>[modeName(s.mode),...tokens(s).map(x=>x[1])].join(' · ');
 const records=()=>JSON.parse(prefs.get('workspace')||'[]').flatMap(raw=>{
   try{const r=JSON.parse(raw);if(!r||typeof r.id!=='string'||!['search','firm','task'].includes(r.type))return [];
     if(r.type!=='task'&&(!r.filter||typeof r.filter.q!=='string'||typeof r.filter.company!=='string'))return [];
     if(r.type==='task'&&(typeof r.title!=='string'||typeof r.firm!=='string'||typeof r.date!=='string'))return [];
     return [r];
   }catch{return [];}
 });
 function write(item,remove=false){
   const encoded=JSON.stringify(item);
   if(encoded.length>500&&!remove){notify(t('Shorten the text to save.','请缩短输入内容后保存'));return false;}
   const values=JSON.parse(prefs.get('workspace')||'[]').filter(raw=>{try{return JSON.parse(raw)?.id!==item.id}catch{return true}});
   if(!remove)values.push(encoded);
   prefs.set('workspace',JSON.stringify(values));refresh();return true;
 }
 function matches(s){
   if(!listRuntime||s.mode!==currentMode())return [];
   const result=JobListQuery.query(listRuntime.meta,{...s,q:s.q.toLowerCase(),favorites:[...favs],keywords:[...blockedKw],blocked:[...blocked]});
   return result.indices.map(i=>listRuntime.meta[i]);
 }
 function newRoles(r){
   if(!r.since)return [];
   return matches(r.filter).filter(j=>j.status==='active'&&JobDates.timestamp(j.coData.date)>r.since);
 }
 function register(filter,type='search'){
   const same=records().find(r=>r.type===type&&JSON.stringify(r.filter)===JSON.stringify(filter));
   if(same){manage(same);return;}
   manage({id:crypto.randomUUID(),type,filter,since:0},true);
 }
 function manage(r,fresh=false){
   show(fresh?t('Save search','保存搜索'):t('Search settings','搜索设置'));
   const found=matches(r.filter),check=el('input'),label=el('label','njw-check');
   check.type='checkbox';check.checked=!!r.since;
   label.append(check,t('Notify me in My Jobs','在「我的求职」显示新增提醒'));
   content.append(el('h3','',description(r.filter)),small(t('Active matches now','当前匹配的有效职位')+' · '+found.filter(j=>j.status==='active').length),label,
     small(t('On your next visit, see active roles first recorded after you enable this alert. Current blocks and the selected employer mode apply. No email.','下次打开网站时，查看开启后首次收录且仍有效的职位。沿用屏蔽设置，仅在对应招聘模式下提醒，不发邮件。')));
   if(r.filter.age!=='all'||r.filter.favoriteOnly)content.append(small(t('Your date or saved-only filter can exclude new roles.','当前日期或收藏条件可能会排除新职位。')));
   foot.append(button(t('Cancel','取消'),()=>modal.close()),button(t('Save','保存'),()=>{
     if(write({...r,since:check.checked?(r.since||Date.now()):0})){modal.close();notify(t('Saved in My Jobs','已保存至我的求职'));}
   },'njw-primary'));
 }
 const actions=el('div','njw-actions'),firmBar=el('div','njw-firm'),menu=el('div','njw-menu');
 actions.dataset.sourceLanguage='';menu.dataset.sourceLanguage='';
 $('#roles').after(actions);$('#coPanel .co-kpis').after(firmBar);$('#accountPanel .account-identity').after(menu);
 const trigger=$('.account-trigger');
 const menuLabel=el('p','account-caption');
 const home=button('',()=>{trigger.click();dashboard('search')});
 const plans=button('',()=>{trigger.click();dashboard('task')});
 const saved=button('',()=>{trigger.click();restore({...defaults(),favoriteOnly:true})});
 menu.append(menuLabel,saved,home,plans);
 const journey=$('#accountPanel .account-journey');
 if(journey)menu.append(journey);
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
   const excluded=el('details','njw-exclusions'),caption=el('summary','',t('Persistent exclusions','长期屏蔽设置')+' · '+(blocked.size+blockedKw.size));excluded.append(caption,small(t('Account-wide. Changes to exclusions apply immediately; resetting filters leaves them intact.','随账号同步。修改屏蔽立即生效；重置筛选不会清除屏蔽。')));
   function rules(){
     excluded.querySelector('.njw-rules')?.remove();const body=el('div','njw-rules'),input=el('input');input.type='text';input.maxLength=40;input.placeholder=t('Title word or phrase','职位名称中的词或短语');input.ariaLabel=input.placeholder;
     const sync=()=>{renderKw();renderBlocked();apply();caption.textContent=t('Persistent exclusions','长期屏蔽设置')+' · '+(blocked.size+blockedKw.size);rules();update()};
     body.append(small(t('English: intern matches a whole word; intern* also matches internship. Chinese text matches within a phrase.','英文按整词匹配：intern 不会屏蔽 international；intern* 才按前缀匹配。中文按连续字词匹配。')),input,button(t('Add exclusion','添加屏蔽词'),()=>{const v=input.value.trim().toLowerCase();if(!v)return;blockedKw.add(v);saveBlockedKw();sync()}));
     for(const [set,save] of [[blockedKw,saveBlockedKw],[blocked,saveBlocked]])for(const v of set)body.append(button(v+' ×',()=>{set.delete(v);save();sync()},'njw-chip'));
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
   const data=records(),unseen=new Set(data.flatMap(newRoles).map(j=>j.id)),due=data.filter(r=>r.type==='task'&&r.date&&r.date<=JobDates.key(Date.now())&&!r.done).length;
   home.textContent=t('Searches & firms','搜索与机构')+(unseen.size?' · '+unseen.size+t(' new',' 条新增'):'');
   plans.textContent=t('Application follow-ups','申请跟进')+(due?' · '+due+t(' due',' 项待办'):'');
   saved.textContent=t('Saved roles','已收藏职位');
   menuLabel.textContent=t('MY JOBS','我的求职');
   icon(saved,'M6 4h12v16l-6-4-6 4Z');
   icon(home,'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6');
   icon(plans,'M4 6h16v14H4zM8 3v5m8-5v5M4 11h16m-11 4 2 2 4-4');
   trigger.classList.toggle('njw-dot',!!(unseen.size+due));trigger.title=t('My Jobs & account','我的求职与账号')+' · '+home.textContent+' · '+plans.textContent;
   trigger.ariaLabel=trigger.title;filters();
 }
 function removeRow(r,tab){
   show(t('Remove this item?','移除此项？'));content.append(small(r.title||description(r.filter)));
   foot.append(button(t('Cancel','取消'),()=>dashboard(tab)),button(t('Remove','移除'),()=>{write(r,true);dashboard(tab)},'njw-primary'));
 }
 function dashboard(tab){
   show(t('My Jobs','我的求职'));
   const tasks=tab==='task',data=records().filter(r=>tasks===(r.type==='task'));
   content.append(group(button(t('Searches & firms','搜索与机构'),()=>dashboard('search'),tasks?'':'njw-primary'),
     button(t('Follow-ups','申请跟进'),()=>dashboard('task'),tasks?'njw-primary':'')));
   if(tasks){taskList(data);return;}
   content.append(small(t('In-site alerts · '+modeName(currentMode()),'站内提醒 · '+modeName(currentMode()))));
   if(!data.length)content.append(el('h3','',t('No saved searches yet','尚未保存搜索')),small(t('Choose filters, then save a search or follow a firm.','先选择筛选条件，再保存搜索或关注机构。')));
   for(const r of data){
     const box=el('article'),list=newRoles(r),same=r.filter.mode===currentMode();
     box.append(small(r.type==='firm'?t('Following','关注机构'):t('Saved search','已保存搜索')),el('h3','',description(r.filter)));
     if(!same)box.append(small(t('Switch employer mode to view these matches.','请先在首页切换至对应招聘模式查看。')));
     else if(r.since){
       box.append(small(t('New active roles','新增有效职位')+' · '+list.length));
       const more=el('details'),summary=el('summary','',t('More matches','更多匹配')+' · '+(list.length-6));
       more.append(summary);
       for(const [i,j] of list.entries())(i<6?box:more).append(button(j.displayTitle+' · '+j.comp,()=>restore({...r.filter,q:JSON.stringify(j.displayTitle),company:j.comp}),'njw-result'));
       if(list.length>6)box.append(more);
       if(list.length)box.append(button(t('Mark all seen','全部标为已查看'),()=>{write({...r,since:Date.now()});dashboard(tab)}));
     }
     const controls=group();
     if(same)controls.append(button(t('View matches','查看职位'),()=>restore(r.filter)),button(r.since?t('Edit alert','管理提醒'):t('Enable alert','开启提醒'),()=>manage(r)));
     controls.append(button(t('Remove','移除'),()=>removeRow(r,tab)));box.append(controls);content.append(box);
   }
   foot.append(button(t('Browse roles →','浏览职位 →'),()=>{modal.close();visitRoles()},'njw-primary'));
 }
 function editTask(r={}){
   show(r.id?t('Edit follow-up','编辑跟进'):t('Plan a follow-up','安排跟进'));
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
   for(const [k,v] of JobApplications.stages)stage.add(new Option(v,k));
   stage.value=r.stage||'applied';caption.append(stage);editor.append(caption);
   const note=field(t('Next step · private','跟进事项 · 仅自己可见'),r.note,'textarea',115);
   editor.append(small(t('Synced with your account. Do not enter sensitive information.','随账号同步，请勿填写敏感信息。')));
   const save=el('button','njw-primary',t('Save follow-up','保存跟进'));
   editor.oninput=()=>{save.textContent=t('Save follow-up','保存跟进')};editor.append(save);
   editor.onsubmit=e=>{
     e.preventDefault();
     const item={type:'task',stage:stage.value,id:r.id||crypto.randomUUID(),firm:firm.value.trim(),title:title.value.trim(),note:note.value.trim(),date:date.value,done:false};
     if(!item.firm||!item.title){(item.firm?title:firm).focus();return;}
     if(records().some(x=>x.type==='task'&&x.id!==item.id&&x.firm.toLowerCase()===item.firm.toLowerCase()&&x.title.toLowerCase()===item.title.toLowerCase()&&!x.done)){
       save.textContent=t('Already planned · edit the existing item','已有跟进，请编辑原记录');return;
     }
     if(write(item))dashboard('task');
   };
   content.append(editor);foot.append(button(t('← Follow-ups','← 跟进列表'),()=>dashboard('task')));
 }
 function taskList(data){
   content.append(group(button(t('＋ Outside application','＋ 站外申请'),()=>editTask(), 'njw-primary'),
     button(t('Application journey ↗','申请统计 ↗'),()=>{modal.close();$('.application-journey-toggle')?.click()})));
   content.append(small(t('Personal reminders across all modes. Separate from your application stages.','跨招聘模式的个人待办，独立于申请阶段统计。')));
   const today=JobDates.key(Date.now());
   for(const r of data.sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'z').localeCompare(b.date||'z'))){
     const box=el('article'),due=r.date&&r.date<=today&&!r.done;
     box.append(el('strong',due?'njw-due':'',r.done?t('Completed','已完成'):r.date||t('No date','未定日期')),
       el('h3','',r.title),small(r.firm+' · '+(JobApplications.stages.find(x=>x[0]===r.stage)?.[1]||'')),el('p','njw-note',r.note),
       group(button(r.done?t('Reopen','重新打开'):t('Done','完成'),()=>{write({...r,done:!r.done});dashboard('task')}),
         button(t('Edit','编辑'),()=>editTask(r)),button(t('Remove','移除'),()=>removeRow(r,'task'))));
     content.append(box);
   }
   const lists=prefs.snapshot(),savedIds=new Set(lists.favs),states=JobApplications.index(lists.applications);
   const suggested=(listRuntime?.meta||[]).filter(j=>savedIds.has(j.id)&&!data.some(r=>r.firm===j.comp&&r.title===j.displayTitle));
   content.append(el('h3','',t('From saved roles','从已收藏职位添加')));
   if(!suggested.length)content.append(small(t('Save a role or add an outside application above.','先收藏职位，或在上方添加站外申请。')));
   for(const j of suggested){
     const stage=states.get(j.id)?.s||'saved',label=JobApplications.stages.find(x=>x[0]===stage)?.[1]||'';
     content.append(button('+  '+j.comp+' · '+j.displayTitle+' — '+label,()=>editTask({title:j.displayTitle,firm:j.comp,stage}),'njw-result'));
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
     const existing=records().find(r=>r.type==='task'&&r.firm===firm&&r.title===role&&!r.done);
     editTask(existing||{firm,title:role,stage:JobApplications.index(prefs.snapshot().applications).get(id)?.s||'saved'});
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
   try{
     const pending=JSON.parse(sessionStorage.getItem(intent)||'null');sessionStorage.removeItem(intent);
     if(pending&&Date.now()-pending.at<600000&&typeof pending.q==='string')restore({...defaults(),q:pending.q.slice(0,180)});
   }catch{}
 }
 addEventListener('employermodescoped',ready);
 if(renderReady)ready();
})();
