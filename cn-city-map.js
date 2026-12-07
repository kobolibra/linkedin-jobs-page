/* Offline city geography; reuse the existing index request and isolate map failures. */
(() => {
  'use strict';
  const simplify = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[’']/g,'').replace(/[臺]/g,'台').replace(/[^a-z0-9\u3400-\u9fff]+/g,' ').trim();
  const provinceNames = {
    '11':['beijing','北京'],'12':['tianjin','天津'],'13':['hebei','河北'],'14':['shanxi','山西'],
    '15':['inner mongolia','内蒙古'],'21':['liaoning','辽宁'],'22':['jilin','吉林'],'23':['heilongjiang','黑龙江'],
    '31':['shanghai','上海'],'32':['jiangsu','江苏'],'33':['zhejiang','浙江'],'34':['anhui','安徽'],
    '35':['fujian','福建'],'36':['jiangxi','江西'],'37':['shandong','山东'],'41':['henan','河南'],
    '42':['hubei','湖北'],'43':['hunan','湖南'],'44':['guangdong','广东'],'45':['guangxi','广西'],
    '46':['hainan','海南'],'50':['chongqing','重庆'],'51':['sichuan','四川'],'52':['guizhou','贵州'],
    '53':['yunnan','云南'],'54':['tibet','xizang','西藏'],'61':['shaanxi','陕西'],'62':['gansu','甘肃'],
    '63':['qinghai','青海'],'64':['ningxia','宁夏'],'65':['xinjiang','新疆']
  };
  function buildIndex(atlas) {
    const aliases = new Map(), byId = new Map();
    for(const city of atlas.cities) {
      byId.set(city.id,city);
      if(['71','81','82'].includes(city.province))continue;
      for(const raw of city.aliases) {
        const key=simplify(raw);if(!key)continue;
        if(!aliases.has(key))aliases.set(key,new Set());aliases.get(key).add(city.id);
      }
    }
    return {aliases,byId,orderedAliases:[...aliases].sort((a,b)=>b[0].length-a[0].length)};
  }
  function locate(job,index) {
    const raw=String(job.city||'').trim()||String(job.locationRaw||'').split(',')[0].trim();
    if(!raw)return [];
    const text=simplify(raw.replace(/\b(?:metropolitan area|greater|area)\b/gi,'').replace(/都市圈|都会区|都會區/g,''));
    const exact=index.aliases.get(text);
    let groups=[];
    if(exact)groups=[{ids:[...exact],key:text}];
    else {
      // Match complete city aliases, longest first; never match "Taipei" within "New Taipei".
      const covered=[];
      for(const [key,ids] of index.orderedAliases) {
        let start=text.indexOf(key);
        while(start!==-1) {
          const end=start+key.length;
          const bounded=(!start||!/[a-z0-9]/.test(text[start-1]))&&(end===text.length||!/[a-z0-9]/.test(text[end]));
          if(bounded&&!covered.some(([a,b])=>start<b&&end>a)) {
            groups.push({ids:[...ids],key});covered.push([start,end]);
          }
          start=text.indexOf(key,end);
        }
      }
      // A multi-city label must consist of named cities and separators, not a province or unknown district.
      let rest=text;
      for(const [a,b] of covered.sort((a,b)=>b[0]-a[0]))rest=rest.slice(0,a)+' '.repeat(b-a)+rest.slice(b);
      if(rest.replace(/\b(?:and|city|cities)\b/g,'').replace(/[和与及、\s]/g,''))return [];
    }
    if(!groups.length)return [];
    const context=simplify(job.locationRaw||'');
    const hinted=Object.entries(provinceNames).filter(([,names])=>names.some(n=>new RegExp('(?:^|[ ,])'+n+'(?:$|[ ,])').test(context))).map(([id])=>id);
    const peerProvinces=new Set(groups.filter(g=>g.ids.length===1).map(g=>index.byId.get(g.ids[0]).province));
    const resolved=[];
    for(const group of groups) {
      let ids=group.ids;
      if(ids.length>1&&hinted.length)ids=ids.filter(id=>hinted.includes(index.byId.get(id).province));
      if(ids.length>1&&peerProvinces.size===1)ids=ids.filter(id=>peerProvinces.has(index.byId.get(id).province));
      if(ids.length!==1)return []; // Never guess a homonymous city or partially place an ambiguous region.
      resolved.push(ids[0]);
    }
    return [...new Set(resolved)];
  }
  function summarize(rows,atlas) {
    const index=buildIndex(atlas),counts=new Map(),companies=new Map(),memo=new Map();let total=0,mapped=0,multi=0,mentions=0;
    // Per city: roles located only there, roles shared with named partner
    // cities, and roles per institution. These explain every ranking bar.
    const exclusive=new Map(),partners=new Map(),companyCounts=new Map();
    // Keep exactly the app's canonical ID deduplication when available.
    const data=typeof keepLatestSameCityTitle==='function'?keepLatestSameCityTitle(rows):rows;
    for(const job of data) {
      if(String(job.location||'').toUpperCase()!=='CN'||job.jobStatus==='expired')continue;
      total++;const key=String(job.city||'')+'\0'+String(job.locationRaw||'');
      if(!memo.has(key))memo.set(key,locate(job,index));
      const ids=memo.get(key);if(!ids.length)continue;
      mapped++;if(ids.length>1)multi++;
      const company=typeof canonicalCompany==='function'?canonicalCompany(job.company):String(job.company||'').trim();
      for(const id of ids){
        counts.set(id,(counts.get(id)||0)+1);mentions++;
        if(ids.length===1)exclusive.set(id,(exclusive.get(id)||0)+1);
        else{if(!partners.has(id))partners.set(id,new Map());const own=partners.get(id);for(const other of ids)if(other!==id)own.set(other,(own.get(other)||0)+1);}
        if(company){
          if(!companies.has(id))companies.set(id,new Set());companies.get(id).add(company);
          if(!companyCounts.has(id))companyCounts.set(id,new Map());const own=companyCounts.get(id);own.set(company,(own.get(company)||0)+1);
        }
      }
    }
    const ranked=[...counts].sort((a,b)=>b[1]-a[1]||index.byId.get(a[0]).name.localeCompare(index.byId.get(b[0]).name,'zh-CN'));
    return {total,mapped,multi,mentions,unmapped:total-mapped,counts,companies,ranked,index,max:ranked[0]?.[1]||0,exclusive,partners,companyCounts};
  }
  const bucket=(count,max)=>!count?0:Math.min(5,Math.max(1,Math.ceil(Math.sqrt(count/Math.max(1,max))*5)));
  const api={simplify,buildIndex,locate,summarize,bucket};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  window.CNCityMap=api;
  const panel=document.getElementById('cnCityMap'),toggle=document.getElementById('cnCityMapToggle');
  if(!panel||!toggle)return;
  let ready=false,pending=null,atlasCache=null;
  const ns='http://www.w3.org/2000/svg';
  const node=(tag,attrs={},text)=>{const n=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;};
  const html=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
  const number=n=>n.toLocaleString('zh-CN');
  function render(atlas,rows) {
    const s=summarize(rows,atlas);panel.replaceChildren();
    const summary=html('div','cn-map-summary');
    for(const [n,label]of [[s.mapped,'可定位职位'],[s.counts.size,'城市'],[s.multi,'跨城职位']]) {
      const item=html('div','cn-map-metric');item.append(html('strong','',number(n)),html('span','',label));summary.append(item);
    }
    panel.append(summary);
    // Say what the map leaves out: roles listed only as a province or "China".
    if(s.unmapped){
      const share=s.total?Math.round(s.unmapped/s.total*100):0;
      panel.append(html('p','cn-map-coverage','共 '+number(s.total)+' 个 CN 有效职位，其中 '+number(s.unmapped)+' 个（'+share+'%）只标注到省份或“中国”，未计入地图与排名。'));
    }
    const layout=html('div','cn-map-layout'),stage=html('div','cn-map-stage');
    const svg=node('svg',{viewBox:atlas.viewBox.join(' '),class:'cn-map-svg',role:'group','aria-label':'中国城市职位分布图，含台湾。颜色深浅区分涉及职位数量，详见图例。'});
    svg.append(node('title',{},'CN active roles by city'),node('desc',{},'按地级市展示有效CN职位；跨城职位分别计入明确涉及的城市。台湾保留整体轮廓。'));
    const paths=new Map();
    for(const city of atlas.cities) {
      const count=s.counts.get(city.id)||0;
      const p=node('path',{d:city.path,class:'cn-map-city heat-'+bucket(count,s.max),'data-city-id':city.id,'fill-rule':'evenodd'});
      p.append(node('title',{},city.name+' · '+number(count)+' 职位'));
      if(count){p.setAttribute('tabindex','0');p.setAttribute('role','button');p.setAttribute('aria-label',city.name+'，'+number(count)+'职位');}
      paths.set(city.id,p);svg.append(p);
    }
    svg.append(node('rect',{x:761,y:429,width:127,height:138,rx:3,class:'cn-map-inset-frame'}));
    for(const city of atlas.cities)if(city.inset)svg.append(node('path',{d:city.inset,class:'cn-map-city cn-map-inset heat-'+bucket(s.counts.get(city.id)||0,s.max),'data-city-id':city.id,'fill-rule':'evenodd'}));
    if(atlas.seaLines)svg.append(node('path',{d:atlas.seaLines,class:'cn-map-sea-lines'}));
    svg.append(node('text',{x:824.5,y:582,'text-anchor':'middle',class:'cn-map-inset-label'},'南海诸岛'));
    const taiwan=atlas.cities.find(c=>c.id==='710000');
    if(taiwan)svg.append(node('text',{x:taiwan.point[0]+19,y:taiwan.point[1]+3,class:'cn-map-place-label'},'台湾'));
    // Name the five busiest cities directly on the map, so the darkest
    // shapes are identified without a hover. Labels never take pointer events.
    // Neighbouring cities (Guangzhou and Foshan) try right, left, the corners,
    // above and below; a label that cannot be placed cleanly is left to the ranking.
    const marks=node('g',{class:'cn-map-city-marks','aria-hidden':'true'});
    const top=s.ranked.slice(0,5).map(([id,count])=>({city:s.index.byId.get(id),count})).filter(c=>c.city?.point);
    // Labels are placed at the map's drawn width: their size is fixed in CSS
    // pixels (home.css "Chart type"), so boxes are measured as size * u.
    const placeLabels=()=>{
      const width=svg.getBoundingClientRect().width;if(!width)return;
      const root=getComputedStyle(document.documentElement);
      const u=atlas.viewBox[2]/width,k=u*parseFloat(root.getPropertyValue('--chart-label')||'11.5')/11;
      if(Math.abs(u-(Number(svg.dataset.u)||0))<.005&&marks.childNodes.length)return;
      svg.style.setProperty('--u',u.toFixed(4));svg.dataset.u=u.toFixed(4);marks.replaceChildren();
      const boxes=top.map(({city})=>({x:city.point[0]-3,y:city.point[1]-3,w:6,h:6}));
      const hits=(a,b)=>a.x<b.x+b.w+2&&a.x+a.w+2>b.x&&a.y<b.y+b.h+2&&a.y+a.h+2>b.y;
      // 台湾 and 南海诸岛 keep 3px clear of the inset frame at their drawn size.
      // 台湾 stays on the island's east side while it fits (moving left onto
      // the island if needed), otherwise goes under it; city labels then keep
      // clear of it. The map grows just enough to keep 南海诸岛 below the frame.
      const fs=u*(parseFloat(root.getPropertyValue('--chart-title'))||10),gap=3*u;
      const place=svg.querySelector('.cn-map-place-label'),island=paths.get('710000');
      if(place&&taiwan&&island){
        const b=island.getBBox(),w=2.1*fs,nudged=Math.max(b.x+b.width*.35,761-gap-w);
        const spots=[[taiwan.point[0]+19,taiwan.point[1]+3,'start'],[nudged,taiwan.point[1]+3,'start'],[b.x+b.width*.58,b.y+b.height+gap+.92*fs,'middle']]
          .map(([x,y,anchor])=>({x,y,anchor,box:{x:anchor==='start'?x:x-w/2,y:y-.92*fs,w,h:1.2*fs}}));
        const spot=spots.find(s=>s.box.x+s.box.w<=761-gap+.01)||spots[2];
        place.setAttribute('x',spot.x.toFixed(1));place.setAttribute('y',spot.y.toFixed(1));place.setAttribute('text-anchor',spot.anchor);
        boxes.push({x:spot.box.x-gap,y:spot.box.y-gap,w:spot.box.w+2*gap,h:spot.box.h+2*gap});
      }
      const insetLabel=svg.querySelector('.cn-map-inset-label'),insetY=Math.max(582,567+gap+.92*fs);
      insetLabel?.setAttribute('y',insetY.toFixed(1));
      svg.setAttribute('viewBox',[atlas.viewBox[0],atlas.viewBox[1],atlas.viewBox[2],Math.max(atlas.viewBox[3],Math.ceil(insetY+.3*fs))].join(' '));
      for(const {city,count} of top){
        const [x,y]=city.point,text=city.name.replace(/市$/,'')+' '+number(count);
        const w=[...text].reduce((n,ch)=>n+(ch.charCodeAt(0)>255?11:6.2),0)*k,h=12*k,dx=6*k;
        // Right, left, the four corners, then above and below (baseline, anchor).
        const options=[[x+dx,y+4*k,'start'],[x-dx,y+4*k,'end'],[x+dx,y-6*k,'start'],[x+dx,y+14*k,'start'],
          [x-dx,y-6*k,'end'],[x-dx,y+14*k,'end'],[x,y-8*k,'middle'],[x,y+16*k,'middle']]
          .map(([lx,ly,anchor])=>[lx,ly,anchor,{x:anchor==='start'?lx-1:anchor==='end'?lx+1-w:lx-w/2,y:ly-11*k,w,h}]);
        const own=boxes.find(b=>b.x===x-3&&b.y===y-3);
        // A label reads as the nearest dot's: Guangzhou's may not sit nearer to Foshan.
        const reach=(pt,box)=>Math.hypot(pt[0]-Math.max(box.x,Math.min(pt[0],box.x+box.w)),pt[1]-Math.max(box.y,Math.min(pt[1],box.y+box.h)));
        const pick=options.find(([, , ,box])=>box.x>=0&&box.x+box.w<=atlas.viewBox[2]&&!boxes.some(b=>b!==own&&hits(box,b))
          &&!top.some(o=>o.city!==city&&reach(o.city.point,box)<reach(city.point,box)+1.5*u));
        marks.append(node('circle',{cx:x,cy:y,r:2.2,class:'cn-map-city-dot'}));
        if(!pick)continue;
        boxes.push(pick[3]);
        marks.append(node('text',{x:pick[0],y:pick[1],'text-anchor':pick[2],class:'cn-map-city-label'},text));
      }
    };
    svg.append(marks);
    requestAnimationFrame(placeLabels);
    panel._labelObserver?.disconnect();
    if(typeof ResizeObserver==='function'){panel._labelObserver=new ResizeObserver(()=>requestAnimationFrame(placeLabels));panel._labelObserver.observe(svg);}
    stage.append(svg);layout.append(stage);
    /* City ranking. Every city with a located role is ranked by the roles
       that name it. A role listed for a metropolitan area counts in each named
       city, so each bar shows that composition: the solid part is roles only
       in this city, the outlined part roles shared with other cities. Bars are
       scaled to the leading city. One row per city: rank, name, bar, count. */
    const aside=html('aside','cn-map-aside');
    const detail=html('div','cn-map-detail');detail.setAttribute('aria-live','polite');
    aside.append(detail);
    const shortName=id=>s.index.byId.get(id).name.replace(/市$/,'');
    const rankHead=html('div','cn-map-rank-head');
    rankHead.append(html('span','cn-map-rank-title','城市排名'),html('span','cn-map-rank-unit','涉及职位'));
    const rank=html('ol','cn-map-ranking');rank.setAttribute('aria-label','按涉及职位数排列的城市');
    const table=html('div','cn-map-rank-table');
    const rankButtons=new Map(),COLLAPSED=8;
    // Cities with the same count share a place (1, 2, 3, 3, 5); the list
    // order within a tie stays alphabetical, as summarize() sorts it.
    const places=[],tied=new Set();
    s.ranked.forEach(([id,count],i)=>{
      const prev=s.ranked[i-1];places.push(prev&&prev[1]===count?places[i-1]:i+1);
      if(prev&&prev[1]===count){tied.add(id);tied.add(prev[0]);}
    });
    // Columns line up across rows: the longest name and count set their width.
    table.style.setProperty('--name-ch',String(Math.max(2,...s.ranked.map(([id])=>[...shortName(id)].length))));
    table.style.setProperty('--count-ch',String(Math.max(1,...s.ranked.map(([,count])=>number(count).length))));
    table.style.setProperty('--place-ch',String(String(s.ranked.length).length));
    s.ranked.forEach(([id,count],i)=>{
      const own=s.exclusive.get(id)||0,shared=count-own,place=(tied.has(id)?'并列':'')+'第'+places[i]+'名';
      const item=html('li','cn-map-rank-item'+(i>=COLLAPSED?' is-extra':''));
      const button=html('button','cn-map-rank');button.type='button';button.dataset.cityId=id;
      button.setAttribute('aria-pressed','false');
      button.setAttribute('aria-label',place+' '+shortName(id)+'，'+number(count)+' 个职位'+(shared?'，其中 '+number(shared)+' 个跨城共享':''));
      // A part that exists stays visible: at least a 2px solid sliver or a 3px outlined box.
      button.style.setProperty('--own',String(own/Math.max(1,s.max)));button.style.setProperty('--own-min',own?'2px':'0px');
      button.style.setProperty('--shared',String(shared/Math.max(1,s.max)));button.style.setProperty('--shared-min',shared?'3px':'0px');
      const bar=html('span','cn-map-rank-bar');bar.setAttribute('aria-hidden','true');
      bar.append(html('i','cn-map-rank-own'),html('i','cn-map-rank-shared'));
      // Names longer than the column (four characters) end in an ellipsis and keep a tooltip.
      const name=html('span','cn-map-rank-name',shortName(id));if([...shortName(id)].length>4)name.title=shortName(id);
      button.append(html('span','cn-map-rank-index',String(places[i])),name,bar,html('strong','cn-map-rank-count',number(count)));
      item.append(button);rank.append(item);rankButtons.set(id,button);
    });
    // The table: header rule, rows, the full-list toggle in the name column,
    // closing rule. The bar key is in the city detail above (仅此城市 / 跨城共享).
    table.append(rankHead,rank);
    let showAll=false;
    if(s.ranked.length>COLLAPSED){
      const more=html('button','cn-map-rank-more');more.type='button';more.setAttribute('aria-expanded','false');
      const labelEl=html('span','cn-map-rank-more-label'),text=html('span','cn-map-rank-more-text');
      const chevron=node('svg',{class:'cn-map-rank-chevron',viewBox:'0 0 10 6','aria-hidden':'true',focusable:'false'});
      chevron.append(node('path',{d:'M1 1l4 4 4-4'}));labelEl.append(text,chevron);more.append(labelEl);
      const label=()=>{text.textContent=showAll?'收起':'全部 '+s.ranked.length+' 个城市';more.setAttribute('aria-expanded',String(showAll));rank.classList.toggle('is-expanded',showAll);};
      more.addEventListener('click',()=>{showAll=!showAll;label();});label();table.append(more);
    }
    if(s.ranked.length)aside.append(table);
    layout.append(aside);panel.append(layout);
    const legend=html('div','cn-map-legend');legend.setAttribute('aria-label','色阶图例，0至'+number(s.max)+'职位');
    legend.append(html('span','','0'));
    for(let b=0;b<=5;b++)legend.append(html('i','heat-'+b));
    legend.append(html('span','',number(s.max)),html('span','cn-map-legend-label','职位数'));stage.append(legend);
    const source=html('a','cn-map-source','地图数据来源与许可');source.href='assets/maps/NOTICE.txt';source.target='_blank';source.rel='noopener';panel.append(source);
    let selected='';
    const pct=n=>(n*100).toFixed(1)+'%';
    function select(id,{reveal=false}={}) {
      if(!s.index.byId.has(id)||selected===id)return;
      paths.get(selected)?.classList.remove('is-selected');rankButtons.get(selected)?.setAttribute('aria-pressed','false');
      selected=id;paths.get(id)?.classList.add('is-selected');
      const row=rankButtons.get(id);row?.setAttribute('aria-pressed','true');
      // A city chosen on the map that sits below the fold of the list is revealed.
      if(reveal&&row?.closest('.is-extra')&&!showAll)aside.querySelector('.cn-map-rank-more')?.click();
      const city=s.index.byId.get(id),count=s.counts.get(id)||0,own=s.exclusive.get(id)||0;
      const head=html('div','cn-map-detail-head');
      const position=s.ranked.findIndex(([key])=>key===id);
      head.append(html('h4','',shortName(id)),html('span','cn-map-detail-en',city.en||''),
        html('span','cn-map-detail-rank',position>=0?(tied.has(id)?'并列第 ':'第 ')+places[position]+' / '+s.ranked.length:''));
      const figures=html('p','cn-map-detail-count');
      const jobs=html('span','cn-map-detail-metric'),firms=html('span','cn-map-detail-metric cn-map-company-count');
      jobs.append(html('strong','',number(count)),document.createTextNode('职位'));
      firms.append(html('strong','',number(s.companies.get(id)?.size||0)),document.createTextNode('家机构'));
      figures.append(jobs,firms);
      const facts=html('dl','cn-map-detail-facts');
      // The two parts of a ranking bar carry their swatch here, in the bar's
      // left-to-right order, so the detail doubles as the ranking's key.
      const keyOf={'仅此城市':'own','跨城共享':'shared'};
      const fact=(k,v)=>{const d=html('div','');if(s.multi&&keyOf[k])d.dataset.key=keyOf[k];d.append(html('dt','',k),html('dd','',v));facts.append(d);};
      fact('占可定位职位',s.mapped?pct(count/s.mapped):'—');
      fact('仅此城市',number(own));
      const partners=[...(s.partners.get(id)||new Map())].sort((a,b)=>b[1]-a[1]);
      fact('跨城共享',partners.length?partners.slice(0,2).map(([other,n])=>shortName(other)+' '+number(n)).join(' · ')+(partners.length>2?' 等':''):'无');
      // Constant structure: three facts and three institution slots for every
      // city, so moving between rows never shifts the ranking under the pointer.
      const firmsList=html('ol','cn-map-detail-firms');
      const top=[...(s.companyCounts.get(id)||new Map())].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,3);
      // A city with fewer than three institutions keeps the empty rows' height.
      for(let k=0;k<3;k++){
        const li=html('li',top[k]?'':'is-empty');
        if(top[k])li.append(html('span','',top[k][0]),html('strong','',number(top[k][1])));
        else li.setAttribute('aria-hidden','true');
        firmsList.append(li);
      }
      detail.replaceChildren(head,figures,facts,html('p','cn-map-detail-label','主要招聘机构'),firmsList);
    }
    const inspect=e=>{const target=e.target.closest('[data-city-id]');if(target)select(target.dataset.cityId,{reveal:!target.closest('.cn-map-ranking')});};
    for(const event of ['pointerover','focusin','click'])layout.addEventListener(event,inspect);
    svg.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(e);}});
    // The ranking is one list: arrow keys, Home and End move between cities.
    rank.addEventListener('keydown',e=>{
      const buttons=[...rank.querySelectorAll('.cn-map-rank')].filter(b=>b.offsetParent!==null),at=buttons.indexOf(document.activeElement);
      if(at<0)return;
      const to=e.key==='ArrowDown'?at+1:e.key==='ArrowUp'?at-1:e.key==='Home'?0:e.key==='End'?buttons.length-1:null;
      if(to===null||to<0||to>=buttons.length)return;e.preventDefault();buttons[to].focus();
    });
    if(s.ranked.length)select(s.ranked[0][0]);else{detail.replaceChildren(html('h4','','暂无可定位职位'),html('p','cn-map-detail-count','有明确城市的有效CN职位会显示在这里。'));}
  }
  async function load() {
    if(ready||pending)return pending;
    panel.replaceChildren(html('p','cn-map-state','正在加载城市地图…'));
    pending=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
      try {
        const atlasPromise=fetch('assets/maps/cn-cities.json',{signal:controller.signal,cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Map HTTP '+r.status);return r.json();});
        const rowsPromise=window.__jobsDataPromise;if(!rowsPromise)throw Error('Job index is unavailable');
        atlasCache=await atlasPromise;const rows=await window.__jobsDataPromise;render(atlasCache,window.AuthGuest?.chartRows||window.__jobsScopedRows||rows);ready=true;
      } catch(error) {
        const message=html('p','cn-map-state','城市地图暂时无法加载。');const retry=html('button','top50-toggle cn-map-retry','Retry');retry.type='button';retry.addEventListener('click',()=>load());panel.replaceChildren(message,retry);
      } finally {clearTimeout(timer);pending=null;}
    })();return pending;
  }
  window.addEventListener('employermodescoped',()=>{if(ready&&atlasCache)render(atlasCache,window.AuthGuest?.chartRows||window.__jobsScopedRows||[]);});
  toggle.addEventListener('click',()=>{
    const expanded=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'Collapse':'Expand';panel.hidden=!expanded;if(expanded)load();
  });
})();

