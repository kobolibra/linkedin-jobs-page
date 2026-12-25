/* Personal application tracking. Immutable events use the account's durable outbox. */
(()=>{
 'use strict';
 const stages=[['saved','Saved'],['applied','Applied'],['contact','Recruiter Contact'],['first','1st Interview'],['second','2nd Interview'],['final','Final Interview'],['offer','Offer'],['no_response','No Response'],['rejected','Rejected']];
 const positive=['applied','contact','first','second','final','offer'];
 const labels=Object.fromEntries(stages),rank=s=>positive.indexOf(s),terminal=s=>s==='rejected'||s==='no_response';
 const regionNames={CN:'Mainland China',HK:'Hong Kong',SG:'Singapore',OTHER:'Other regions',UNKNOWN:'Unspecified'};
 const regionOrder=Object.keys(regionNames);
 // Localize UI labels, never source company/job names, stage IDs or graph geometry.
 const chineseLabels=Object.freeze({
  'Saved':'已收藏','Applied':'已投递','Recruiter Contact':'招聘方联系','1st Interview':'一面','2nd Interview':'二面','Final Interview':'终面','Offer':'Offer','No Response':'未回复','Rejected':'已拒绝','Offer received':'已获 Offer',
  'Not applied':'尚未投递','In contact':'联系中','Awaiting response':'等待回复','Awaiting reply':'等待回复','In progress':'进行中',
  'Mainland China':'中国内地','Hong Kong':'香港','Singapore':'新加坡','Other regions':'其他地区','Unspecified':'未知地区',
  'Applications':'已有申请记录','Interviewing':'当前面试中','Offers':'当前 Offer','Interviews':'面试','In progress / Not applied':'进行中 / 未投递',
  'Your application journey':'申请历程','APPLICATION PROGRESS':'申请进展','YOUR APPLICATIONS':'我的申请','My Journey':'申请历程','Saved job':'已收藏职位',
  'Saved · Not yet applied':'已收藏 · 尚未投递','Reset to Saved':'重置为已收藏','Stage history':'阶段历史','Current stage breakdown':'当前阶段明细',
  'Select your current stage. Only the stages you record appear in your journey.':'选择当前阶段，申请历程只统计你实际记录的阶段。',
  'Mark this when you choose; this status is never set automatically.':'由你手动记录，不会自动标记为未回复。',
  'Close application progress':'关闭申请进展','Close application journey':'关闭申请历程','Application stage':'申请阶段',
  'Application flow chart, fitted to the screen.':'申请流图，适应当前屏幕。','Track your saved roles, from application to outcome.':'记录收藏职位从申请到结果的历程。',
  'Could not save this change. Please try again.':'无法保存此修改，请重试。',
  'Regions feed the saved-role total. Widths represent job counts; percentages use saved roles. Only recorded stages are included.':'地区流向收藏总数。流宽表示职位数，百分比以收藏职位数为基准，只包含已记录的阶段。',
  'Recruitment types unavailable':'招聘类型数据不可用','Loading recruitment types…':'正在加载招聘类型…','No saved roles in this mode':'当前模式暂无收藏','No saved roles in this region':'此地区暂无收藏','No saved roles yet':'尚未收藏职位',
  'Employer information is not available for all saved roles yet.':'部分收藏尚无招聘机构类型数据。','Switch to Full mode to see all your saved roles.':'切换至全部模式查看所有收藏。','Choose another region to see your application progress.':'请选择其他地区查看申请进展。','Save a role and record your progress to see it here.':'收藏职位并记录进展后即可查看历程。',
  'Private to your account · ':'仅本人账号可见 · ','Direct mode · ':'直招模式 · ','Agency mode · ':'中介模式 · ','Widths show role counts; percentages use saved roles in this view.':'流宽表示职位数，百分比以当前范围的收藏职位数为基准。'
 });
 const translate=(text,chinese)=>chinese?(chineseLabels[text]||text):text;
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function valid(e){return e?.v===1&&typeof e.id==='string'&&/^[a-zA-Z0-9_-]{16,80}$/.test(e.id)&&typeof e.j==='string'&&e.j.trim()===e.j&&e.j.length>0&&e.j.length<=300&&!/[\u0000-\u001f\u007f]/.test(e.j)&&Number.isSafeInteger(e.t)&&e.t>=0&&e.t<=8640000000000000&&(e.r===undefined||regionOrder.includes(e.r))&&Array.isArray(e.p)&&e.p.length<=positive.length&&e.p.every((s,i)=>positive.includes(s)&&(i===0||rank(s)>rank(e.p[i-1])))&&(e.s==='saved'?e.p.length===0:terminal(e.s)||(positive.includes(e.s)&&e.p.at(-1)===e.s));}
 function index(items){const map=new Map();for(const text of items||[]){try{const e=JSON.parse(text);if(!valid(e))continue;const old=map.get(e.j);if(!old||e.t>old.t||(e.t===old.t&&e.id>old.id))map.set(e.j,e);}catch{}}return map;}
 function transition(previous,stage,{job,id,time=Date.now(),region}={}){
  if(!Object.hasOwn(labels,stage))throw Error('Invalid stage');
  let path=[...(previous?.p||[])];
  if(stage==='saved')path=[];
  else if(!terminal(stage)){path=path.filter(s=>rank(s)<rank(stage));path.push(stage);}
  const event={v:1,id,j:job,s:stage,p:path,t:Math.max(time,(previous?.t??-1)+1)};
  const knownRegion=region||previous?.r;if(regionOrder.includes(knownRegion))event.r=knownRegion;
  if(!valid(event)||JSON.stringify(event).length>500)throw Error('Invalid application event');
  return event;
 }
 function jobKey(link){const raw=String(link||''),path=raw.split(/[?#]/)[0],view=path.match(/\/jobs\/view\/([^/]+)\/?$/i),id=view?.[1].match(/\d{7,}/g)?.at(-1)||raw.match(/[?&]currentJobId=(\d+)/)?.[1];return id?'ln:'+id:path.replace(/\/+$/,'');}
 function regionIndex(rows){
  const result=new Map(),canonical=typeof keepLatestSameCityTitle==='function'?keepLatestSameCityTitle(rows||[]):rows||[];
  for(const row of canonical){const id=jobKey(row.link);if(!id)continue;const region=String(row.location||'').toUpperCase();result.set(id,regionOrder.includes(region)&&region!=='UNKNOWN'?region:'UNKNOWN');}
  return result;
 }
 // A missing job is not an agency. Persist observed employer types separately
 // from stage events so Saved-only favorites have the same durable metadata.
 const employerTypes=new Set(['direct_employer','recruitment_agency','recruitment_platform','mixed','unknown','unlisted']);
 function employerIndex(rows){
  const result=new Map(),canonical=typeof keepLatestSameCityTitle==='function'?keepLatestSameCityTitle(rows||[]):rows||[];
  for(const row of canonical){const id=jobKey(row.link);if(id&&employerTypes.has(row.employerType))result.set(id,row.employerType);}
  return result;
 }
 function validFavoriteType(e){return e?.v===1&&typeof e.j==='string'&&e.j.trim()===e.j&&e.j.length>0&&e.j.length<=300&&!/[\u0000-\u001f\u007f]/.test(e.j)&&employerTypes.has(e.k)&&Number.isSafeInteger(e.t)&&e.t>=0&&e.t<=8640000000000000;}
 function favoriteTypeIndex(items){
  const result=new Map();for(const item of items||[]){try{const e=JSON.parse(item);if(!validFavoriteType(e))continue;const old=result.get(e.j);if(!old||e.t>old.t||(e.t===old.t&&e.k>old.k))result.set(e.j,e);}catch{}}return result;
 }
 function captureFavoriteTypes(favorites,current,items,time=Date.now(),observed=new Set()){
  const saved=new Set(items||[]),history=favoriteTypeIndex(saved);
  for(const j of favorites){const k=current.get(j),old=history.get(j);if(!employerTypes.has(k)||observed.has(j))continue;observed.add(j);if(old?.k===k)continue;const e={v:1,j,k,t:Math.max(time,(old?.t??-1)+1)};if(validFavoriteType(e))saved.add(JSON.stringify(e));}
  return [...saved];
 }
 function favoriteScope(favorites,mode,current,history,{fresh=true}={}){
  const visible=[],missing=[];
  for(const j of new Set(favorites)){const live=current.get(j),prior=history.get(j)?.k;const k=fresh?(live||prior):(prior||live);
   if(!employerTypes.has(k))missing.push(j);
   if(mode==='full'||(employerTypes.has(k)&&(mode==='direct'?k==='direct_employer':k!=='direct_employer')))visible.push(j);
  }
  return {visible,missing};
 }
 function regionOf(job,states,regions){const region=regions.get(job)||states.get(job)?.r;return regionOrder.includes(region)?region:'UNKNOWN';}
 // A saved role contributes exactly one unit. Missing rounds are never inferred.
 function graph(favorites,states,{regions=new Map()}={}){
  const nodes=new Map(),links=new Map(),counts=Object.fromEntries(stages.map(([s])=>[s,0]));
  const regionCounts=Object.fromEntries(regionOrder.map(r=>[r,0]));
  const unique=[...new Set(favorites)];for(const job of unique)regionCounts[regionOf(job,states,regions)]++;
  const selected=unique,offset=1;
  const splitOffers=selected.some(job=>{const state=states.get(job);return terminal(state?.s)&&state.p.includes('offer');});
  const node=(id,label,column,type='stage',context='')=>{if(!nodes.has(id))nodes.set(id,{id,label,column,type,context,value:0});return id;};
  const connect=(a,b)=>{const key=a+'>'+b;if(!links.has(key))links.set(key,{source:a,target:b,value:0});links.get(key).value++;};
  let interviewing=0,applied=0;
  for(const job of selected){
   const state=states.get(job)||{s:'saved',p:[]};counts[state.s]++;
   if(state.p.length)applied++;
   if(['first','second','final'].includes(state.s))interviewing++;
   let from=node('saved','Saved',offset),column=offset;
   const r=regionOf(job,states,regions);connect(node('region:'+r,regionNames[r],0,'region',r),from);
   for(const stage of state.p){column=rank(stage)+1+offset;const next=node(stage,labels[stage],column);connect(from,next);from=next;}
   if(state.s==='offer'){if(splitOffers)connect(from,node('outcome:offer','Offer received',positive.length+1+offset,'offer'));continue;}
   const type=terminal(state.s)?state.s:'waiting';
   const label=type==='rejected'?'Rejected':type==='no_response'?'No Response':from==='saved'?'Not applied':from==='contact'?'In contact':from==='applied'?'Awaiting response':'In progress';
   const end=node((type==='waiting'?'waiting:':type+':')+from,label,column+1,type,labels[from]);connect(from,end);
  }
  for(const n of nodes.values()){
   const incoming=[...links.values()].filter(l=>l.target===n.id).reduce((v,l)=>v+l.value,0),outgoing=[...links.values()].filter(l=>l.source===n.id).reduce((v,l)=>v+l.value,0);
   n.value=Math.max(incoming,outgoing);
  }
  return {nodes:[...nodes.values()],links:[...links.values()],counts,total:selected.length,allTotal:unique.length,interviewing,applied,regionCounts};
 }
 // A poster composition: regional sources, a central saved-role hub, rising stages.
 function layout(data,{compact=false}={}){
  const mass=compact?Math.min(210,128+data.total*3):Math.min(316,152+data.total*6),unit=mass/data.total,nodeWidth=compact?12:16,sourceX=compact?124:155,sourceGap=compact?48:74;
  const maxColumn=Math.max(...data.nodes.map(n=>n.column));
  // Spread a short, actually recorded path across its canvas; don't reserve
  // blank columns for stages the user has never recorded.
  const minWidth=compact?800:1080,tail=compact?180:250;
  const columnWidth=Math.max(compact?144:172,(minWidth-sourceX-tail)/Math.max(1,maxColumn));
  const sources=data.nodes.filter(n=>n.type==='region');
  const centre=(compact?72:98)+(mass+Math.max(0,sources.length-1)*sourceGap)/2;
  const order={stage:0,offer:1,waiting:2,no_response:3,rejected:4};
  const nodes=data.nodes.map(n=>({...n,x:sourceX+n.column*columnWidth,h:n.value*unit}));
  for(let column=0;column<=maxColumn;column++){
   const group=nodes.filter(n=>n.column===column);
   if(column===0&&sources.length){let y=compact?72:98;for(const n of group.sort((a,b)=>regionOrder.indexOf(a.context)-regionOrder.indexOf(b.context))){n.y=y;y+=n.h+sourceGap;}continue;}
   const main=group.filter(n=>n.type==='stage'||n.type==='offer');
   // A sole terminal receiving its predecessor's entire mass is a
   // straight continuation, not a drop into an invented secondary branch.
   if(!main.length&&group.length===1){
    const terminal=group[0],incoming=data.links.filter(l=>l.target===terminal.id);
    if(incoming.length===1){
     const source=nodes.find(n=>n.id===incoming[0].source);
     if(source&&Number.isFinite(source.y)&&incoming[0].value===source.value&&incoming[0].value===terminal.value){terminal.y=source.y;continue;}
    }
   }
   for(const n of main)n.y=Math.max(compact?108:150,centre-Math.max(0,column-1)*(compact?11:33)-n.h/2);
   const previous=nodes.filter(n=>n.column===column-1&&(n.type==='stage'||n.type==='offer'));
   let y=Math.max(centre+(compact?53:68),...main.map(n=>n.y+n.h+(compact?42:66)),...previous.map(n=>n.y+n.h+(compact?45:64)));
   for(const n of group.filter(n=>n.type!=='stage'&&n.type!=='offer').sort((a,b)=>order[a.type]-order[b.type])){n.y=y;y+=n.h+(compact?48:76);}
  }
  const byId=new Map(nodes.map(n=>[n.id,n])),links=data.links.map(l=>({...l}));
  for(const node of nodes){
   let offset=0;
   for(const link of links.filter(l=>l.source===node.id).sort((a,b)=>byId.get(a.target).y-byId.get(b.target).y||byId.get(a.target).column-byId.get(b.target).column)){link.sy=node.y+offset;offset+=link.value*unit;}
   offset=0;
   for(const link of links.filter(l=>l.target===node.id).sort((a,b)=>byId.get(a.source).y-byId.get(b.source).y||byId.get(a.source).column-byId.get(b.source).column)){link.ty=node.y+offset;offset+=link.value*unit;}
  }
  return {nodes,links,byId,unit,nodeWidth,width:Math.max(minWidth,sourceX+maxColumn*columnWidth+tail),height:Math.max(...nodes.map(n=>n.y+n.h))+(compact?64:76)};
 }

 function svg(data,{compact=false,chinese=false}={}){
  if(!data.total)return '';
  const tr=text=>translate(text,chinese);
  const {nodes,links,byId,unit,nodeWidth,width,height}=layout(data,{compact});
  // App Economy Salesforce: categorical region colors converge into a cohesive stage flow.
  const tone=n=>n.type==='region'?'source_'+n.context.toLowerCase():n.id==='saved'?'source':positive.includes(n.id)?n.id:n.type;
  const color=n=>'var(--ap-tone-'+tone(n)+')';
  let paths='';
  for(const link of links){
   const a=byId.get(link.source),b=byId.get(link.target),h=link.value*unit,x=a.x+nodeWidth,x2=b.x,dx=(x2-x)*.5,y=link.sy,y2=link.ty;
   const context=b.context&&b.type!=='region'?' after '+b.context:'';
   const label=chinese?tr(a.label)+' → '+tr(b.label)+(context?'（'+tr(b.context)+'之后）':'')+'：'+link.value+' 个职位':a.label+' → '+b.label+context+': '+link.value+' '+(link.value===1?'role':'roles');
   // Original pre-redesign flow semantics: region-source colors, destination-stage colors.
   const flowTone=tone(a.type==='region'?a:b);
   const shape='M'+x+','+y+' C'+(x+dx)+','+y+' '+(x2-dx)+','+y2+' '+x2+','+y2+' L'+x2+','+(y2+h)+' C'+(x2-dx)+','+(y2+h)+' '+(x+dx)+','+(y+h)+' '+x+','+(y+h)+' Z';
   paths+='<path class="ap-flow ap-flow-'+(a.type==='region'?'region':b.id==='offer'?'offer':b.type)+'" data-tone="'+flowTone+'" style="fill:var(--ap-flow-'+flowTone+')" tabindex="0" role="img" aria-label="'+escape(label)+'" d="'+shape+'"><title>'+escape(label)+'</title></path>';
  }
  const bars=nodes.map(n=>{
   const percent=Math.round(n.value/data.total*100);
   let title='<text x="'+n.x+'" y="'+(n.y-50)+'" class="ap-node-label">'+escape(tr(n.label))+'</text>';
   if(!chinese&&compact&&n.label.length>15&&n.type!=='region'){const words=n.label.split(' '),first=words.shift();title='<text x="'+n.x+'" y="'+(n.y-72)+'" class="ap-node-label"><tspan>'+escape(first)+'</tspan><tspan x="'+n.x+'" dy="20">'+escape(words.join(' '))+'</tspan></text>';}
   if(n.type==='region'){
    const code=n.context==='UNKNOWN'?'—':n.context==='OTHER'?'INTL':n.context;
    title='<text x="'+(compact?116:144)+'" y="'+(n.y+n.h/2-5)+'" text-anchor="end" class="ap-region-code">'+code+'</text><text x="'+(compact?116:144)+'" y="'+(n.y+n.h/2+25)+'" text-anchor="end" class="ap-region-name">'+escape(tr(n.label))+'</text>';
   }

   const side=['waiting','no_response','rejected'].includes(n.type);
   if(side)title='<text x="'+(n.x+nodeWidth+12)+'" y="'+(n.y+5)+'" class="ap-node-label ap-terminal-label">'+escape(tr(n.label==='Awaiting response'?'Awaiting reply':n.label))+'</text>';
   const valueX=side?n.x+nodeWidth+12:n.x,valueY=side?n.y+32:n.y-19;
   return '<g class="ap-node ap-node-'+n.type+(n.id==='offer'?' ap-node-offer':'')+(n.id==='saved'?' ap-node-hub':'')+'" data-tone="'+tone(n)+'" style="color:'+color(n)+'"><rect x="'+n.x+'" y="'+n.y+'" width="'+nodeWidth+'" height="'+n.h+'" rx="2" fill="'+color(n)+'"/>'+title+'<text x="'+valueX+'" y="'+valueY+'" class="ap-node-value'+(side?' ap-terminal-value':'')+'"><tspan>'+n.value+'</tspan><tspan class="ap-node-share" dx="11">'+percent+'%</tspan></text></g>';
  }).join('');
  const readingWidth=Math.ceil(width*(compact?.88:.78));
  return '<svg class="'+(compact?'ap-compact-svg':'ap-full-svg')+'" style="--ap-reading-width:'+readingWidth+'px" preserveAspectRatio="xMidYMid meet" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+(chinese?'申请历程：'+data.total+' 个收藏职位':'Application journey for '+data.total+' saved jobs')+'"><title>'+tr('Your application journey')+'</title><desc>'+tr('Regions feed the saved-role total. Widths represent job counts; percentages use saved roles. Only recorded stages are included.')+'</desc>'+paths+bars+'</svg>';
 }
 // The SVG needs a reading-size floor rather than being squeezed into
 // a fixed height. This cue is present only when the actual chart can pan.
 function observeFlow(chart,{chinese=false}={}){
  chart._apPanObserver?.disconnect();
  let cue=chart.previousElementSibling;
  if(!cue?.classList.contains('ap-flow-pan')){
   cue=document.createElement('p');cue.className='ap-flow-pan';cue.hidden=true;
   chart.before(cue);
  }
  chart.tabIndex=0;chart.setAttribute('role','region');
  chart.setAttribute('aria-label',chinese?'申请流图':'Application flow chart');
  const update=()=>{
   if(!chart.isConnected){chart._apPanObserver?.disconnect();return;}
   const horizontal=chart.scrollWidth>chart.clientWidth+2,vertical=chart.scrollHeight>chart.clientHeight+2;
   cue.hidden=!(horizontal||vertical);
   const touch=matchMedia('(pointer:coarse)').matches;
   cue.textContent=horizontal&&!vertical
    ?(chinese?'左右滑动查看全部阶段':touch?'Swipe sideways to see every stage':'Scroll horizontally to see every stage')
    :(chinese?'滑动查看完整流图':touch?'Swipe to explore the full flow':'Scroll to explore the full flow');
  };
  if(typeof ResizeObserver==='function'){
   chart._apPanObserver=new ResizeObserver(update);
   chart._apPanObserver.observe(chart);
   const drawing=chart.querySelector('svg');if(drawing)chart._apPanObserver.observe(drawing);
  }
  requestAnimationFrame(update);
 }
 const api={stages,valid,index,transition,graph,layout,svg,observeFlow,jobKey,regionOf,regionIndex,employerIndex,validFavoriteType,favoriteTypeIndex,captureFavoriteTypes,favoriteScope,button:()=>'',sheet:()=>{},open:()=>{}};globalThis.JobApplications=api;
 if(typeof document==='undefined'||!globalThis.AccountPreferences)return;
 const isChinese=()=>document.documentElement.lang.startsWith('zh'),l=text=>translate(text,isChinese()),stageLabel=stage=>l(labels[stage]),both=(en,zh)=>isChinese()?zh:en;
 const staticText=(root,selector,text)=>{root.querySelector(selector).textContent=l(text);};
 const attr=(root,selector,name,text)=>root.querySelector(selector).setAttribute(name,l(text));
 const preferences=globalThis.AccountPreferences,host=document.getElementById('jobs');if(!host)return;
 let regions=new Map();
 let currentEmployerTypes=new Map(),historicalEmployerTypes=new Map(),classificationReady=false,classificationFresh=false,classificationSettled=false;
 const observedFavorites=new Set();
 let states=new Map(),favorites=new Set(),editor=null,selected=null,anchor=null,hoverTimer=0,closeTimer=0,hoverOpened=false,journey=null,returnFocus=null;
 function refresh(){const lists=preferences.snapshot();states=index(lists.applications);favorites=new Set(lists.favs);historicalEmployerTypes=favoriteTypeIndex(lists.favoriteTypes);
  if(classificationFresh){const next=captureFavoriteTypes(favorites,currentEmployerTypes,lists.favoriteTypes,Date.now(),observedFavorites);if(next.length!==(lists.favoriteTypes||[]).length){historicalEmployerTypes=favoriteTypeIndex(next);preferences.set('favoriteTypes',JSON.stringify(next));}}
  for(const card of host.querySelectorAll('.job')){
   let button=card.querySelector('.application-trigger');const favorite=favorites.has(card.dataset.id);
   if(!favorite){button?.remove();continue;}
   if(!button){const actions=card.querySelector('.job-actions');if(actions){actions.insertAdjacentHTML('afterbegin',api.button(card.dataset.id,true));button=actions.querySelector('.application-trigger');}}
   if(button)decorate(button,card.dataset.id);
  }if(editor?.open&&selected){if(!favorites.has(selected.dataset.id))editor.close();else renderEditor();}if(journey?.open)renderJourney();}
 function decorate(button,id){const stage=states.get(id)?.s||'saved';button.dataset.stage=stage;button.dataset.sourceLanguage='';button.querySelector('.ap-trigger-label').textContent=stageLabel(stage);button.setAttribute('aria-label',both('Application progress: ','申请进展：')+stageLabel(stage));}
 api.button=(id,favorite)=>favorite?'<button type="button" class="application-trigger" data-source-language data-stage="'+(states.get(id)?.s||'saved')+'" aria-haspopup="dialog" aria-expanded="false" aria-label="'+both('Application progress: ','申请进展：')+stageLabel(states.get(id)?.s||'saved')+'"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 14V9m6 5V4m6 10V7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="ap-trigger-label">'+stageLabel(states.get(id)?.s||'saved')+'</span></button>':'';
 api.sheet=(sheet,card,favorite)=>{let button=sheet.querySelector('[data-action="application"]');if(!favorite){button?.remove();return;}if(!button){button=document.createElement('button');button.type='button';button.dataset.action='application';sheet.querySelector('.job-sheet-options').append(button);}button.dataset.sourceLanguage='';button.textContent=both('Application progress · ','申请进展 · ')+stageLabel(states.get(card.dataset.id)?.s||'saved');};
 function position(){if(!editor?.open||editor.classList.contains('is-modal')||!anchor?.isConnected)return;const box=anchor.getBoundingClientRect(),width=Math.min(420,innerWidth-24);editor.style.width=width+'px';editor.style.left=Math.max(12,Math.min(box.right-width,innerWidth-width-12))+'px';const h=editor.getBoundingClientRect().height;editor.style.top=Math.max(12,Math.min(box.bottom+10,innerHeight-h-12))+'px';}
 function renderEditor(){const state=states.get(selected.dataset.id)||{s:'saved',p:[]};editor.querySelector('.ap-role').textContent=selected.querySelector('.job-title')?.textContent||l('Saved job');editor.querySelector('.ap-company').textContent=selected.dataset.comp||'';
  staticText(editor,'#ap-editor-title','Application stage');
  attr(editor,'.ap-close','aria-label','Close application progress');
  attr(editor,'.ap-steps','aria-label','Application stage');
  staticText(editor,'[data-stage="no_response"]','No Response');
  attr(editor,'[data-stage="no_response"]','title','Mark this when you choose; this status is never set automatically.');
  staticText(editor,'[data-stage="rejected"]','Rejected');
  staticText(editor,'.ap-reset','Reset to Saved');
  staticText(editor,'.ap-editor-note','Select your current stage. Only the stages you record appear in your journey.');
  staticText(editor,'.ap-history summary','Stage history');
  const group=editor.querySelector('.ap-steps');
  if(!group.children.length)group.innerHTML=positive.map(s=>[s,stageLabel(s)]).map(([s,label],i)=>'<button type="button" data-stage="'+s+'" aria-pressed="false"><span class="ap-step-dot" aria-hidden="true">'+(i+1)+'</span><span>'+label+'</span><span class="ap-step-check" aria-hidden="true">✓</span></button>').join('');
  for(const button of group.children)button.children[1].textContent=stageLabel(button.dataset.stage);
  for(const button of editor.querySelectorAll('[data-stage]')){const current=button.dataset.stage===state.s;button.setAttribute('aria-pressed',String(current));button.classList.toggle('is-recorded',state.p.includes(button.dataset.stage));}
  const last=state.p.at(-1);editor.querySelector('.ap-stage-note').textContent=terminal(state.s)?stageLabel(state.s)+(last?both(' after '+labels[last],' · '+stageLabel(last)+'之后'):both(' before a recorded application',' · 尚未记录投递')):state.s==='saved'?l('Saved · Not yet applied'):stageLabel(state.s)+(state.t?' · '+window.JobDates.fullDay(state.t):'');
  if(state.t&&(terminal(state.s)||state.s==='saved'))editor.querySelector('.ap-stage-note').append(' · '+window.JobDates.fullDay(state.t));
  const currentLabel=document.createElement('span');currentLabel.className='ap-current-label';currentLabel.textContent=both('Current','当前');editor.querySelector('.ap-stage-note').append(currentLabel);
  editor.querySelector('.ap-reset').disabled=state.s==='saved';
  editor.querySelector('.ap-reset-note').textContent=document.documentElement.lang.startsWith('zh')?'重置回「已收藏」，清除当前路径，保留阶段历史。':'Reset returns this role to Saved and clears its current path. Stage history is kept.';
  const entries=(preferences.snapshot().applications||[]).map(s=>{try{return JSON.parse(s);}catch{return null;}}).filter(e=>valid(e)&&e.j===selected.dataset.id).sort((a,b)=>b.t-a.t||b.id.localeCompare(a.id));
  const history=editor.querySelector('.ap-history-list');history.replaceChildren();for(const entry of entries){const li=document.createElement('li'),label=document.createElement('span'),time=document.createElement('time');label.textContent=stageLabel(entry.s);time.dateTime=new Date(entry.t).toISOString();time.textContent=window.JobDates.formatStamp(entry.t);li.append(label,time);history.append(li);}editor.querySelector('.ap-history').hidden=!entries.length;
 }
 function ensureEditor(){if(editor)return;editor=document.createElement('dialog');editor.className='application-editor';editor.dataset.sourceLanguage='';editor.setAttribute('aria-labelledby','ap-editor-title');editor.innerHTML='<header class="ap-editor-head"><div><p class="ap-eyebrow" id="ap-editor-title">APPLICATION PROGRESS</p><h2 class="ap-role"></h2><p class="ap-company"></p></div><button type="button" class="ap-close" aria-label="Close application progress">×</button></header><p class="ap-stage-note" aria-live="polite"></p><div class="ap-steps" role="group" aria-label="Application stage"></div><div class="ap-outcomes"><button type="button" data-stage="no_response" aria-pressed="false" title="Mark this when you choose; this status is never set automatically.">No Response</button><button type="button" data-stage="rejected" aria-pressed="false">Rejected</button><button type="button" class="ap-reset" data-stage="saved">Reset to Saved</button></div><p class="ap-reset-note"></p><p class="ap-editor-note">Select your current stage. Only the stages you record appear in your journey.</p><details class="ap-history"><summary>Stage history</summary><ol class="ap-history-list"></ol></details><p class="ap-saved" role="status"></p><p class="ap-error" role="alert" hidden></p>';document.body.append(editor);
  editor.addEventListener('click',e=>{if(e.target.closest('.ap-close')){editor.close();return;}const button=e.target.closest('[data-stage]');if(!button||!selected)return;
   try{const job=selected.dataset.id,previous=states.get(job),stage=button.dataset.stage;if((previous?.s||'saved')===stage)return;if(!favorites.has(job))return;
    const event=transition(previous,stage,{job,id:crypto.randomUUID().replaceAll('-',''),region:regions.get(job)});
    const items=new Set(preferences.snapshot().applications||[]);items.add(JSON.stringify(event));preferences.set('applications',JSON.stringify([...items]));refresh();window.dispatchEvent(new CustomEvent('njw-stage-change',{detail:{id:job,stage}}));editor.querySelector('.ap-error').hidden=true;editor.querySelector('.ap-saved').textContent=both('Saved','已保存');position();
   }catch{const error=editor.querySelector('.ap-error');error.textContent=l('Could not save this change. Please try again.');error.hidden=false;}
  });
  editor.addEventListener('pointerenter',()=>clearTimeout(closeTimer));editor.addEventListener('pointerleave',()=>{if(hoverOpened)scheduleClose();});editor.addEventListener('focusout',()=>{if(hoverOpened)scheduleClose();});
  editor.addEventListener('close',()=>{if(editor.open)return;anchor?.setAttribute('aria-expanded','false');const focus=anchor;selected=null;anchor=null;if(!hoverOpened&&focus?.isConnected)focus.focus({preventScroll:true});});
 }
 api.open=(card,button,modal=false,hover=false)=>{if(!card||(!modal&&!card.isConnected)||!button?.isConnected||!favorites.has(card.dataset.id))return;clearTimeout(closeTimer);ensureEditor();if(editor.open&&(selected!==card||editor.matches(':modal')!==modal))editor.close();selected=card;anchor=button;editor.querySelector('.ap-saved').textContent='';hoverOpened=hover;renderEditor();anchor?.setAttribute('aria-expanded','true');if(!editor.open){if(modal){editor.classList.add('is-modal');editor.style.cssText='';editor.showModal();}else{editor.classList.remove('is-modal');const priorFocus=document.activeElement;editor.show();position();if(hover&&priorFocus?.isConnected)priorFocus.focus({preventScroll:true});}}else if(!modal)position();};
 function scheduleClose(){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(editor?.open&&!editor.matches(':hover')&&!editor.contains(document.activeElement)&&!anchor?.matches(':hover'))editor.close();},220);}
 host.addEventListener('pointerover',e=>{const trigger=e.target.closest('.application-trigger');if(!trigger||e.pointerType==='touch'||!matchMedia('(hover:hover)').matches)return;clearTimeout(hoverTimer);clearTimeout(closeTimer);hoverTimer=setTimeout(()=>api.open(trigger.closest('.job'),trigger,false,true),120);});
 host.addEventListener('pointerout',e=>{if(e.target.closest('.application-trigger')){clearTimeout(hoverTimer);if(hoverOpened)scheduleClose();}});
 host.addEventListener('click',e=>{const button=e.target.closest('.application-trigger');if(button){e.preventDefault();api.open(button.closest('.job'),button,matchMedia('(max-width:720px)').matches);}});
 document.addEventListener('click',e=>{if(editor?.open&&!editor.classList.contains('is-modal')&&!editor.contains(e.target)&&!e.target.closest('.application-trigger,[data-action="application"]'))editor.close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editor?.open){e.preventDefault();editor.close();}});
 addEventListener('scroll',()=>{if(editor?.open&&!editor.classList.contains('is-modal')){if(!anchor?.isConnected)editor.close();else position();}},{passive:true});addEventListener('resize',()=>{if(editor?.open&&!editor.classList.contains('is-modal'))position();},{passive:true});
 document.addEventListener('jobsfilterchange',()=>{if(editor?.open&&!editor.classList.contains('is-modal')){if(!selected?.isConnected||selected.classList.contains('hidden')||!selected.getClientRects().length)editor.close();else position();}});
 function renderJourney(){const phonePortrait=matchMedia('(pointer:coarse) and (orientation:portrait)').matches,compact=(phonePortrait?innerWidth:innerHeight)<850;journey.classList.toggle('is-compact',compact);const mode=window.EmployerMode?.current()||'full';const {visible,missing}=favoriteScope(favorites,mode,currentEmployerTypes,historicalEmployerTypes,{fresh:classificationFresh});const data=graph(visible,states,{regions});
  staticText(journey,'#ap-journey-title','Your application journey');
  attr(journey,'.ap-close','aria-label','Close application journey');
  attr(journey,'.ap-chart','aria-label','Application flow chart, fitted to the screen.');
  staticText(journey,'.ap-accessible-data summary','Current stage breakdown');
  for(const [selector,text] of [['progress','Applied'],['contact','Recruiter Contact'],['interviews','Interviews'],['waiting','In progress / Not applied'],['offer','Offer'],['no-response','No Response'],['rejected','Rejected']])staticText(journey,'.ap-key-'+selector,text);
  journey.querySelector('.ap-kpis').innerHTML=[['Saved',data.total],['Applications',data.applied],['Interviewing',data.interviewing],['Offers',data.counts.offer]].map(([label,value])=>'<div><dt>'+l(label)+'</dt><dd>'+value+'</dd></div>').join('');
  const chart=journey.querySelector('.ap-chart');chart.innerHTML=data.total?svg(data,{compact,chinese:isChinese()}):'<div class="ap-empty"><h3>'+ l(mode!=='full'&&!classificationReady?(classificationSettled?'Recruitment types unavailable':'Loading recruitment types…'):mode!=='full'&&favorites.size?'No saved roles in this mode':data.allTotal?'No saved roles in this region':'No saved roles yet') +'</h3><p>'+l(mode!=='full'&&!classificationReady?'Employer information is not available for all saved roles yet.':mode!=='full'&&favorites.size?'Switch to Full mode to see all your saved roles.':data.allTotal?'Choose another region to see your application progress.':'Save a role and record your progress to see it here.')+'</p></div>';
  if(data.total)observeFlow(chart,{chinese:isChinese()});else{chart._apPanObserver?.disconnect();chart.previousElementSibling?.classList.contains('ap-flow-pan')&&(chart.previousElementSibling.hidden=true);}
  journey.querySelector('footer').textContent=l('Private to your account · ')+(mode==='direct'?l('Direct mode · '):mode==='agency'?l('Agency mode · '):'')+l('Widths show role counts; percentages use saved roles in this view.')+(mode!=='full'&&missing.length?both(' '+missing.length+' saved '+(missing.length===1?'role has':'roles have')+' no recorded recruitment type; included in Full only.',' '+missing.length+' 个收藏未记录招聘类型，仅计入全部模式。'):'');
  journey.querySelector('.ap-legend').hidden=!data.total;
  journey.querySelector('.ap-stage-summary').innerHTML=stages.map(([s,label])=>'<div><dt>'+l(label)+'</dt><dd>'+data.counts[s]+'</dd></div>').join('');
 }
 function openJourney(){if(!journey){journey=document.createElement('dialog');journey.className='application-journey';journey.dataset.sourceLanguage='';journey.setAttribute('aria-labelledby','ap-journey-title');journey.innerHTML='<header class="ap-journey-head"><div><h2 id="ap-journey-title">Your application journey</h2></div><dl class="ap-kpis"></dl><button type="button" class="ap-close" aria-label="Close application journey">×</button></header><div class="ap-chart" tabindex="0" aria-label="Application flow chart, fitted to the screen."></div><div class="ap-legend"><span class="ap-key-progress">Applied</span><span class="ap-key-contact">Recruiter Contact</span><span class="ap-key-interviews">Interviews</span><span class="ap-key-waiting">In progress / Not applied</span><span class="ap-key-offer">Offer</span><span class="ap-key-no-response">No Response</span><span class="ap-key-rejected">Rejected</span></div><details class="ap-accessible-data"><summary>Current stage breakdown</summary><dl class="ap-stage-summary"></dl></details><footer>Private to your account · Widths show role counts; percentages use saved roles in this view.</footer>';document.body.append(journey);journey.querySelector('.ap-close').onclick=()=>journey.close();journey.addEventListener('click',e=>{if(e.target===journey){const b=journey.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)journey.close();}});journey.addEventListener('close',()=>{document.documentElement.classList.remove('ap-journey-open');returnFocus?.focus({preventScroll:true});});}returnFocus=document.activeElement;renderJourney();document.documentElement.classList.add('ap-journey-open');journey.showModal();}
 // Route icon: Lucide contributors, ISC; see licenses/lucide-route.txt.
 const JOURNEY_ICON='<svg class="ap-journey-mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>';
 api.workspaceSummary=()=>graph(favoriteScope(favorites,window.EmployerMode?.current()||'full',currentEmployerTypes,historicalEmployerTypes,{fresh:classificationFresh}).visible,states,{regions});
 api.openFlow=openJourney;
 function enterJourney(){window.dispatchEvent(new CustomEvent('njw-open-my-jobs',{detail:{tab:'journey'}}));}
 const journeyButton=document.createElement('button');journeyButton.type='button';journeyButton.className='pill application-journey-toggle';journeyButton.innerHTML=JOURNEY_ICON+'<span>My Journey</span>';journeyButton.setAttribute('aria-haspopup','dialog');journeyButton.onclick=enterJourney;const entry=document.createElement('div');entry.className='application-journey-entry';entry.hidden=true;entry.innerHTML='<div><p class="ap-eyebrow">YOUR APPLICATIONS</p><p class="ap-entry-caption">Track your saved roles, from application to outcome.</p></div>';entry.append(journeyButton);document.querySelector('.content-row')?.before(entry);const toggleEntry=()=>{entry.hidden=!document.getElementById('favToggle')?.classList.contains('active');};document.getElementById('favToggle')?.addEventListener('click',()=>queueMicrotask(toggleEntry));document.addEventListener('jobsfilterchange',toggleEntry);const accountEntry=document.createElement('button');accountEntry.type='button';accountEntry.className='account-journey';accountEntry.innerHTML=JOURNEY_ICON+'<span>My Journey</span>';accountEntry.onclick=openJourney;document.querySelector('.account-sync-now')?.before(accountEntry);
 let journeyResize=0;addEventListener('resize',()=>{cancelAnimationFrame(journeyResize);journeyResize=requestAnimationFrame(()=>{if(journey?.open)renderJourney();});},{passive:true});
 // Reuse the already-requested index; never fetch data just to draw a personal chart.
 (window.__jobsFullDataPromise||window.__jobsDataPromise)?.then(rows=>{regions=regionIndex(rows);if(window.__jobsFullDataPromise){currentEmployerTypes=employerIndex(rows);classificationReady=rows.every(row=>employerTypes.has(row.employerType));classificationFresh=classificationReady&&window.JobIndexStore?.cacheState!=='stale';}classificationSettled=true;refresh();}).catch(()=>{classificationSettled=true;if(journey?.open)renderJourney();});
 addEventListener('employermodescoped',()=>{if(journey?.open)renderJourney();});
 function localizeEntry(){entry.dataset.sourceLanguage='';staticText(entry,'.ap-eyebrow','YOUR APPLICATIONS');staticText(entry,'.ap-entry-caption','Track your saved roles, from application to outcome.');staticText(journeyButton,'span','My Journey');staticText(accountEntry,'span','My Journey');}
 addEventListener('languagechangeui',()=>{localizeEntry();refresh();});
 addEventListener('account-preferences',refresh);localizeEntry();refresh();
})();
