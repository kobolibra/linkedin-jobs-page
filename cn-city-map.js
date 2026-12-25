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
  const api={simplify,buildIndex,locate,summarize};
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
  const pct=n=>(n*100).toFixed(1)+'%';
  // Metro clusters whose cities overlap on a national map. Each is drawn again
  // at a scale where every city separates; circles keep their on-screen size,
  // so they read against the same key.
  const PRD=new Set(['440100','440300','440400','440600','440700','441200','441300','441900','442000']);
  const ZOOMS=[
    {key:'yrd',name:'长三角',has:c=>['31','32','33','34'].includes(c.province)},
    {key:'prd',name:'珠三角',has:c=>PRD.has(c.id)},
    {key:'jjj',name:'京津冀',has:c=>['11','12','13'].includes(c.province)}
  ];
  const ringBox=path=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const m of String(path||'').matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)){const x=+m[1],y=+m[2];if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}return {x0,y0,x1,y1};};
  /* Citywalk, as one figure on the homepage grid: a ledger of four figures;
     the map with its metro close-ups, and the city detail in the last quarter
     column (the masthead's numbers column); a footnote that says what the map
     leaves out and where its geography is from.
     The national map draws provinces (a light land tone with hairline borders
     in the panel colour); the close-ups draw prefectures. Roles are circles in
     the CN pigment used by every other figure, area proportional to roles. */
  function render(atlas,rows) {
    const previousCity=panel.dataset.selectedCity,s=summarize(rows,atlas);panel.replaceChildren();
    // The list and the map share one resolver, including ambiguous Suzhou names
    // and multi-city metropolitan roles. Cache on the location signature.
    const geoCache=new Map();
    api.idsFor=(job)=>{
      const key=String(job.city||'')+'\0'+String(job.locationRaw||'');
      if(!geoCache.has(key))geoCache.set(key,locate(job,s.index));
      return geoCache.get(key);
    };
    window.dispatchEvent(new CustomEvent('citywalkready'));
    const english=document.documentElement.lang==='en';
    const shortName=id=>{
      const city=s.index.byId.get(id);
      return english&&city.en?city.en:city.name.replace(/市$/,'');
    };
    // 1 · Ledger
    const ledger=html('div','cn-map-ledger');
    for(const [label,value,note] of [
      ['CN 有效职位',s.total,''],
      ['已定位到城市',s.mapped,s.total?pct(s.mapped/s.total):''],
      ['涉及城市',s.counts.size,''],
      ['跨城职位',s.multi,s.mapped?pct(s.multi/s.mapped):'']
    ]){
      const cell=html('div','cn-map-metric');
      const value_=html('strong','',number(value));
      cell.append(html('span','cn-map-metric-label',label),value_);
      if(note)value_.append(html('small','',note));
      ledger.append(cell);
    }
    const coverage=html('p','cn-map-intro',english
      ?number(s.mapped)+' of '+number(s.total)+' active mainland roles mapped to '+number(s.counts.size)+' cities. A role can appear in more than one city.'
      :'中国大陆 '+number(s.total)+' 个有效职位中，有 '+number(s.mapped)+' 个可定位到 '+number(s.counts.size)+' 座城市。城市占比以已定位职位为分母，跨城职位分别计入各城市。');
    coverage.dataset.sourceLanguage='';panel.append(coverage);
    // 2 · Map, close-ups and detail
    const layout=html('div','cn-map-layout'),stage=html('div','cn-map-stage');
    // The frame starts where the land does: the atlas leaves 100 units of empty
    // sea on the west. The size key sits in the open south-west below Tibet.
    const VB=[100,6,800,584];
    const svg=node('svg',{viewBox:VB.join(' '),class:'cn-map-svg',role:'group','aria-label':'CN city map. Circle area represents the number of active roles linked to each city.'});
    svg.append(node('title',{},'CN active roles by city'),node('desc',{},'Active roles by prefecture-level city. A role tied to multiple cities is counted in each.'));
    const land=node('g',{class:'cn-map-land','aria-hidden':'true'});
    for(const province of atlas.provinces||[])land.append(node('path',{d:province.path,class:'cn-map-province','fill-rule':'evenodd'}));
    if(!atlas.provinces)for(const city of atlas.cities)land.append(node('path',{d:city.path,class:'cn-map-province','fill-rule':'evenodd'}));
    svg.append(land);
    // 南海诸岛 inset: frame, the southern coast and the island groups.
    const inset=node('g',{class:'cn-map-inset','aria-hidden':'true'});
    inset.append(node('rect',{x:761,y:429,width:127,height:138,rx:2,class:'cn-map-inset-frame'}));
    const insetLand=atlas.insetProvinces||atlas.cities.filter(c=>c.inset).map(c=>({path:c.inset}));
    for(const province of insetLand)inset.append(node('path',{d:province.path,class:'cn-map-province cn-map-inset-land','fill-rule':'evenodd'}));
    if(atlas.seaLines)inset.append(node('path',{d:atlas.seaLines,class:'cn-map-sea-lines'}));
    inset.append(node('text',{x:824.5,y:582,'text-anchor':'middle',class:'cn-map-inset-label'},'南海诸岛'));
    svg.append(inset);
    const taiwan=atlas.cities.find(c=>c.id==='710000');
    const placeLabel=taiwan?node('text',{x:taiwan.point[0]+19,y:taiwan.point[1]+3,class:'cn-map-place-label','aria-hidden':'true'},'台湾'):null;
    if(placeLabel)svg.append(placeLabel);
    // Cities with roles keep their prefecture shape: invisible until chosen,
    // and the keyboard and pointer target for cities too small to point at.
    const cityLayer=node('g',{class:'cn-map-cities'}),mainShapes=new Map();
    for(const [id,count] of s.ranked){
      const city=s.index.byId.get(id);if(!city?.path)continue;
      const p=node('path',{d:city.path,class:'cn-map-city','data-city-id':id,'fill-rule':'evenodd',tabindex:'0',role:'button','aria-label':shortName(id)+'，'+number(count)+' 个职位'});
      mainShapes.set(id,p);cityLayer.append(p);
    }
    svg.append(cityLayer);
    const sizeKey=node('g',{class:'cn-map-size-key','aria-hidden':'true'});
    const located=s.ranked.map(([id,count],i)=>({id,count,i,city:s.index.byId.get(id)})).filter(c=>c.city?.point);
    const R=24,LABELLED=8;
    // Radius in CSS pixels at the national map's scale; every view draws it at this size.
    const radiusPx=(count,u)=>Math.max(2.2,R*Math.sqrt(count/Math.max(1,s.max))/u);
    // A view is one drawing of the circles: the national map or a close-up.
    const makeView=(el,shapes,{covered=true}={})=>{
      const bubbles=node('g',{class:'cn-map-bubbles','aria-hidden':'true'}),marks=node('g',{class:'cn-map-city-marks','aria-hidden':'true'});
      el.append(bubbles,marks);
      return {el,shapes,bubbles,marks,covered,bubbleOf:new Map(),named:new Set(),spotFor:()=>null,u:1,k:1};
    };
    const mainView=makeView(svg,mainShapes);svg.append(sizeKey);
    const views=[mainView];
    let selected='';
    const labelNode=(text,count,attrs)=>{
      const t=node('text',attrs);
      t.append(node('tspan',{class:'cn-map-city-name'},text),node('tspan',{class:'cn-map-city-count',dx:'.32em'},number(count)));
      return t;
    };
    const hits=(a,b,gap)=>a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y;
    const reach=(c,box)=>Math.hypot(c.x-Math.max(box.x,Math.min(c.x,box.x+box.w)),c.y-Math.max(box.y,Math.min(c.y,box.y+box.h)))-c.r;
    const crosses=(x1,y1,x2,y2,box)=>{for(let t=.1;t<1;t+=.1){const x=x1+(x2-x1)*t,y=y1+(y2-y1)*t;if(x>box.x&&x<box.x+box.w&&y>box.y&&y<box.y+box.h)return true;}return false;};
    // Directions: right, left, the four corners, above, below.
    const dirs=[[1,0],[-1,0],[.71,-.71],[.71,.71],[-.71,-.71],[-.71,.71],[0,-1],[0,1]];
    /* Names a view's circles: the first free slot beside each circle, else a
       little farther out on a short leader. A name must read as its own
       circle's, stay inside the view and clear every other name. */
    const nameCircles=(view,circles,{bounds,boxes,limit,extras})=>{
      const {u,k}=view,em=11*k,pad=5*u,leaders=[];
      const textWidth=c=>([...shortName(c.id)].reduce((n,ch)=>n+(ch.charCodeAt(0)>255?11.4:6.4),0)+.32*11+number(c.count).length*6.6)*k;
      view.spotFor=(c,steps)=>{
        // In the close-ups the actual translated label and numeric tspan
        // can be wider than a glyph-count estimate (especially English).
        // Measure it in SVG user units, with the same font and --u as ink.
        let measured=null;
        if(!view.covered){
          const probe=labelNode(shortName(c.id),c.count,{x:0,y:0,class:'cn-map-city-label'});
          view.marks.append(probe);
          const b=probe.getBBox();
          measured={x:b.x,y:b.y,w:b.width,h:b.height,advance:probe.getComputedTextLength()};
          probe.remove();
        }
        const w=textWidth(c),h=12*k;
        for(const extra of steps)for(const [dx,dy] of dirs){
          const d=c.r+pad+extra,ax=c.x+dx*d,ay=c.y+dy*d;
          const anchor=dx>.3?'start':dx<-.3?'end':'middle';
          const ly=ay+(dy>.3?.9*em:dy<-.3?-.12*em:.36*em);
          const margin=2*u;
          const box=measured
            ?{x:ax+measured.x-(anchor==='start'?0:anchor==='end'?measured.advance:measured.advance/2)-margin,
              y:ly+measured.y-margin,w:measured.w+2*margin,h:measured.h+2*margin}
            :{x:anchor==='start'?ax-1:anchor==='end'?ax+1-w:ax-w/2,y:ly-11*k,w,h};
          if(box.x<bounds[0]||box.x+box.w>bounds[0]+bounds[2]||box.y<bounds[1]||box.y+box.h>bounds[1]+bounds[3]||boxes.some(b=>hits(box,b,measured?0:2)))continue;
          if(extra===0){if(circles.some(o=>o!==c&&reach(o,box)<Math.max(pad,reach(c,box)+pad)))continue;}
          else{if(circles.some(o=>reach(o,box)<pad))continue;if(boxes.some(b=>crosses(c.x+dx*c.r,c.y+dy*c.r,ax,ay,b)))continue;}
          return {x:ax,y:ly,anchor,box,lead:extra?[c.x+dx*(c.r+1.5*u),c.y+dy*(c.r+1.5*u),ax-dx*2*u,ay-dy*2*u]:null};
        }
        return null;
      };
      view.named=new Set();
      for(const c of circles.slice(0,limit)){
        const pick=view.spotFor(c,extras);if(!pick)continue;
        boxes.push(pick.box);view.named.add(c.id);
        if(pick.lead)leaders.push(node('line',{x1:pick.lead[0].toFixed(1),y1:pick.lead[1].toFixed(1),x2:pick.lead[2].toFixed(1),y2:pick.lead[3].toFixed(1),class:'cn-map-city-leader'}));
        view.marks.append(labelNode(shortName(c.id),c.count,{x:pick.x.toFixed(1),y:pick.y.toFixed(1),'text-anchor':pick.anchor,class:'cn-map-city-label','data-city-id':c.id}));
      }
      view.marks.prepend(...leaders);
    };
    const drawCircles=(view,circles)=>{
      view.bubbles.replaceChildren();view.marks.replaceChildren();view.bubbleOf.clear();
      // Largest first, so every smaller city stays visible inside a larger circle.
      for(const c of circles){
        c.el=node('circle',{cx:c.x.toFixed(2),cy:c.y.toFixed(2),r:c.r.toFixed(2),class:'cn-map-bubble'+(c.r/view.u<4?' is-small':''),'data-city-id':c.id,style:'--i:'+c.i});
        view.bubbles.append(c.el);view.bubbleOf.set(c.id,c);
      }
      view.bubbles.append(node('circle',{class:'cn-map-bubble-ring',r:0}));
    };
    // The choice shows in every view: a ring above all circles (so neighbours
    // inside it stay visible), the prefecture where it reaches beyond its
    // circle, and the city's name if it is not named already.
    const markView=(view,id)=>{
      view.bubbles.querySelector('.cn-map-bubble.is-selected')?.classList.remove('is-selected');
      view.marks.querySelector('.cn-map-city-label.is-selected')?.classList.remove('is-selected');
      view.marks.querySelector('.is-focus')?.remove();
      for(const [key,shape] of view.shapes)shape.classList.toggle('is-selected',key===id);
      const ring=view.bubbles.querySelector('.cn-map-bubble-ring'),c=view.bubbleOf.get(id);
      if(!c){ring?.setAttribute('r','0');return;}
      const shape=view.shapes.get(id);
      if(shape&&view.covered){const b=shape.getBBox();shape.classList.toggle('is-covered',Math.max(b.width,b.height)/2<=c.r*1.15);}
      c.el.classList.add('is-selected');
      if(ring){ring.setAttribute('cx',c.x.toFixed(2));ring.setAttribute('cy',c.y.toFixed(2));ring.setAttribute('r',(c.r+(c.r/view.u<4?2*view.u:0)).toFixed(2));}
      if(view.named.has(id)){view.marks.querySelector('.cn-map-city-label[data-city-id="'+id+'"]')?.classList.add('is-selected');return;}
      const pick=view.spotFor(c,[0]);if(!pick)return;
      view.marks.append(labelNode(shortName(id),c.count,{x:pick.x.toFixed(1),y:pick.y.toFixed(1),'text-anchor':pick.anchor,class:'cn-map-city-label is-focus is-selected'}));
    };
    const markSelected=id=>{for(const view of views)markView(view,id);};
    // Close-ups: the clusters with at least two located cities.
    const cityBoxes=new Map(atlas.cities.map(c=>[c.id,ringBox(c.path)]));
    const zooms=ZOOMS.map(z=>({...z,cities:located.filter(c=>z.has(c.city))})).filter(z=>z.cities.length>1);
    const zoomRow=html('div','cn-map-zooms');
    // The delta has the most cities, so it takes the widest close-up.
    zoomRow.style.setProperty('--zoom-cols',zooms.map(z=>z.cities.length>4?'minmax(0,1.6fr)':'minmax(0,1fr)').join(' '));
    for(const z of zooms){
      const fig=html('figure','cn-map-zoom'),cap=html('figcaption','cn-map-zoom-head');
      z.meta=html('span','cn-map-zoom-meta',z.cities.length+' 个城市');
      cap.append(html('span','cn-map-zoom-name',z.name),z.meta);
      z.svg=node('svg',{class:'cn-map-zoom-svg',role:'group','aria-label':z.name+'城市放大图'});
      z.land=node('g',{class:'cn-map-zoom-land'});z.svg.append(z.land);
      z.shapes=new Map();z.view=makeView(z.svg,z.shapes,{covered:false});views.push(z.view);
      fig.append(cap,z.svg);zoomRow.append(fig);
    }
    const drawZoom=(z,uMain)=>{
      const W=z.svg.clientWidth,H=z.svg.clientHeight;if(!W||!H)return;
      const xs=z.cities.map(c=>c.city.point[0]),ys=z.cities.map(c=>c.city.point[1]);
      const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      const rMax=Math.max(...z.cities.map(c=>radiusPx(c.count,uMain)));
      // Room for the largest circle and a name on every side; at most 7×, so a
      // two-city cluster keeps its surroundings instead of two lonely circles.
      const padX=rMax+44,padY=rMax+16;
      const zoom=Math.min(7,Math.max(1,W-2*padX)/Math.max(1,x1-x0),Math.max(1,H-2*padY)/Math.max(1,y1-y0));
      const vw=W/zoom,vh=H/zoom,cx=(x0+x1)/2,cy=(y0+y1)/2,vb=[cx-vw/2,cy-vh/2,vw,vh];
      z.svg.setAttribute('viewBox',vb.map(v=>v.toFixed(2)).join(' '));
      // Magnification against the national map as drawn, so scales are never implied equal.
      const times=zoom*uMain;
      z.meta.textContent=z.cities.length+' 个城市 · 放大 '+(times<10?times.toFixed(1).replace(/\.0$/,''):Math.round(times))+'×';
      const u=vw/W,k=u*parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chart-label')||'11.5')/11;
      z.view.u=u;z.view.k=k;z.svg.style.setProperty('--u',u.toFixed(4));
      // Prefectures in view: the land of the close-up, its borders in the panel colour.
      z.land.replaceChildren();z.shapes.clear();
      for(const city of atlas.cities){
        const b=cityBoxes.get(city.id);if(!city.path||b.x1<vb[0]||b.x0>vb[0]+vw||b.y1<vb[1]||b.y0>vb[1]+vh)continue;
        const count=s.counts.get(city.id)||0;
        const p=node('path',{d:city.path,class:'cn-map-prefecture'+(count?' has-roles':''),'fill-rule':'evenodd'});
        if(count&&z.cities.some(c=>c.id===city.id)){
          p.dataset.cityId=city.id;
          p.setAttribute('tabindex','0');p.setAttribute('role','button');
          p.setAttribute('aria-label',shortName(city.id)+'，'+number(count)+' 个职位');
          z.shapes.set(city.id,p);
        }else p.classList.remove('has-roles');
        z.land.append(p);
      }
      const circles=z.cities.map(c=>({...c,x:c.city.point[0],y:c.city.point[1],r:radiusPx(c.count,uMain)*u}));
      drawCircles(z.view,circles);
      nameCircles(z.view,circles,{bounds:vb,boxes:[],limit:circles.length,extras:[0,6*u,12*u,20*u]});
    };
    let lastGeometry='';
    const placeLabels=(force=false)=>{
      const width=svg.getBoundingClientRect().width;if(!width)return;
      const root=getComputedStyle(document.documentElement);
      const u=VB[2]/width,k=u*parseFloat(root.getPropertyValue('--chart-label')||'11.5')/11;
      const geometry=[width,k,...zooms.flatMap(z=>[z.svg.clientWidth,z.svg.clientHeight])].join('/');
      if(!force&&geometry===lastGeometry&&mainView.bubbles.childNodes.length)return;
      lastGeometry=geometry;
      const entering=!mainView.bubbles.childNodes.length;
      svg.style.setProperty('--u',u.toFixed(4));svg.dataset.u=u.toFixed(4);mainView.u=u;mainView.k=k;
      stage.classList.toggle('is-entering',entering);
      const circles=located.map(c=>({...c,x:c.city.point[0],y:c.city.point[1],r:radiusPx(c.count,u)*u}));
      drawCircles(mainView,circles);
      const boxes=[];
      // 台湾 and 南海诸岛 keep 3px clear of the inset frame at their drawn size.
      const fs=u*(parseFloat(root.getPropertyValue('--chart-title'))||10),gap=3*u;
      if(placeLabel&&taiwan){
        const w=2.1*fs,spots=[[taiwan.point[0]+19,taiwan.point[1]+3,'start'],[Math.min(taiwan.point[0]+19,761-gap-w),taiwan.point[1]+3,'start'],[taiwan.point[0]+2,taiwan.point[1]+22+.92*fs,'middle']]
          .map(([x,y,anchor])=>({x,y,anchor,box:{x:anchor==='start'?x:x-w/2,y:y-.92*fs,w,h:1.2*fs}}));
        const spot=spots.find(p=>p.box.x+p.box.w<=761-gap+.01)||spots[2];
        placeLabel.setAttribute('x',spot.x.toFixed(1));placeLabel.setAttribute('y',spot.y.toFixed(1));placeLabel.setAttribute('text-anchor',spot.anchor);
        boxes.push({x:spot.box.x-gap,y:spot.box.y-gap,w:spot.box.w+2*gap,h:spot.box.h+2*gap});
      }
      const insetLabel=svg.querySelector('.cn-map-inset-label'),insetY=Math.max(582,567+gap+.92*fs);
      insetLabel?.setAttribute('y',insetY.toFixed(1));
      const vb=[VB[0],VB[1],VB[2],Math.max(VB[3],Math.ceil(insetY+.3*fs)-VB[1])];
      svg.setAttribute('viewBox',vb.join(' '));
      // The inset frame is reserved, so no city name lands in it.
      boxes.push({x:761-gap,y:429-gap,w:127+2*gap,h:138+2*gap});
      // Size key: circles for round counts in a row, values beneath, the title
      // on the baseline of 南海诸岛, in the open sea below Tibet.
      sizeKey.replaceChildren();
      const nice=v=>{const p=10**Math.floor(Math.log10(Math.max(1,v)));return [5,3,2,1].map(m=>m*p).find(n=>n<=v)||p;};
      const keyValues=[...new Set([nice(s.max),nice(s.max/3),nice(s.max/12)])].filter(v=>v>0&&v<=s.max);
      if(keyValues.length){
        const left=VB[0]+18,titleY=insetY,base=titleY-1.3*fs-1.05*fs;let x=left;
        sizeKey.append(node('text',{x:left,y:titleY.toFixed(1),class:'cn-map-size-title'},'圆面积 = 涉及职位'));
        for(const v of keyValues){
          const r=radiusPx(v,u)*u,cell=Math.max(2*r,number(v).length*.62*fs);
          sizeKey.append(node('circle',{cx:(x+cell/2).toFixed(2),cy:(base-r).toFixed(2),r:r.toFixed(2),class:'cn-map-size-circle'}));
          sizeKey.append(node('text',{x:(x+cell/2).toFixed(1),y:(base+1.05*fs).toFixed(1),'text-anchor':'middle',class:'cn-map-size-label'},number(v)));
          x+=cell+10*u;
        }
        boxes.push({x:left-gap,y:base-2*radiusPx(keyValues[0],u)*u-gap,w:x-left+2*gap,h:titleY-base+2*radiusPx(keyValues[0],u)*u+2*gap});
      }
      // A phone-width map names its four busiest cities, a wider one eight.
      nameCircles(mainView,circles,{bounds:vb,boxes,limit:width<480?4:LABELLED,extras:[0,8*u,16*u,26*u]});
      for(const z of zooms)drawZoom(z,u);
      markSelected(selected);
    };
    requestAnimationFrame(()=>placeLabels());
    panel._labelObserver?.disconnect();
    if(typeof ResizeObserver==='function'){
      panel._labelObserver=new ResizeObserver(()=>requestAnimationFrame(()=>placeLabels()));
      panel._labelObserver.observe(svg);
      for(const z of zooms)panel._labelObserver.observe(z.svg);
    }
    // Typeface loading changes label metrics without changing panel dimensions.
    document.fonts?.ready.then(()=>{if(svg.isConnected)placeLabels(true);});
    stage.append(svg);layout.append(stage);
    /* City detail and ranking, in the last quarter column. Every city with a
       located role is ranked by the roles that name it. A role listed for a
       metropolitan area counts in each named city, so each bar shows that
       composition: solid for roles only in this city, outlined for roles
       shared with other cities. Bars are scaled to the leading city. */
    const aside=html('aside','cn-map-aside');
    const detail=html('div','cn-map-detail');detail.setAttribute('aria-live','polite');
    aside.append(detail);
    const viewTabs=html('div','cn-map-view-tabs');viewTabs.dataset.sourceLanguage='';viewTabs.setAttribute('role','group');viewTabs.setAttribute('aria-label',english?'Citywalk rankings':'城市漫步榜单');
    const citiesTab=html('button','',english?'City ranking':'城市排名'),firmsTab=html('button','',english?'Employers':'招聘机构');
    for(const button of [citiesTab,firmsTab])button.type='button';
    citiesTab.dataset.cityView='cities';firmsTab.dataset.cityView='employers';viewTabs.append(citiesTab,firmsTab);aside.append(viewTabs);
    const employers=html('ol','cn-map-employers');employers.setAttribute('aria-label',english?'Employers in the selected city':'所选城市招聘机构');
    employers.dataset.sourceLanguage='';
    const rankHead=html('div','cn-map-rank-head');
    rankHead.append(html('span','cn-map-rank-title','城市排名'),html('span','cn-map-rank-unit','涉及职位'));
    const rank=html('ol','cn-map-ranking');rank.setAttribute('aria-label','Cities ranked by role count');
    const table=html('div','cn-map-rank-table');
    const rankButtons=new Map(),COLLAPSED=12;
    // Cities with the same count share a place (1, 2, 3, 3, 5); within a tie
    // the order stays alphabetical, as summarize() sorts it.
    const places=[],tied=new Set();
    s.ranked.forEach(([id,count],i)=>{
      const prev=s.ranked[i-1];places.push(prev&&prev[1]===count?places[i-1]:i+1);
      if(prev&&prev[1]===count){tied.add(id);tied.add(prev[0]);}
    });
    // Columns line up across rows: the longest name and count set their width.
    table.style.setProperty('--name-ch',String(Math.min(english?7:4,Math.max(2,...s.ranked.map(([id])=>[...shortName(id)].length)))));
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
    aside.append(employers);
    const switchRanking=view=>{
      panel.dataset.cityView=view;
      citiesTab.setAttribute('aria-pressed',String(view==='cities'));firmsTab.setAttribute('aria-pressed',String(view==='employers'));
      table.hidden=view!=='cities';employers.hidden=view!=='employers';
    };
    citiesTab.onclick=()=>switchRanking('cities');firmsTab.onclick=()=>switchRanking('employers');
    switchRanking(panel.dataset.cityView||'cities');
    layout.append(aside);panel.append(layout);
    if(zooms.length)panel.append(zoomRow);
    const method=html('details','cn-map-method');method.append(html('summary','',english?'Coverage and city-count method':'覆盖范围与城市统计口径'),ledger);panel.append(method);
    // 3 · Footnote: what the map leaves out, how cross-city roles count, the geography's source.
    const foot=html('div','cn-map-foot'),notes=html('p','cn-map-coverage');
    const sentences=[];
    if(s.unmapped){
      const share=s.total?Math.round(s.unmapped/s.total*100):0;
      sentences.push('共 '+number(s.total)+' 个 CN 有效职位，其中 '+number(s.unmapped)+' 个（'+share+'%）只标注到省份或“中国”，未计入地图与排名。');
    }
    notes.textContent=sentences.join('');
    if(s.multi)notes.append('跨城职位（如',html('span','nowrap','“广州–佛山”'),'）分别计入每个涉及的城市，因此各城市职位之和大于已定位职位。');
    const source=html('a','cn-map-source','地图数据来源与许可');source.href='assets/maps/NOTICE.txt';source.target='_blank';source.rel='noopener';
    foot.append(notes,source);panel.append(foot);
    function select(id,{reveal=false}={}) {
      if(!s.index.byId.has(id)||selected===id)return;
      for(const view of views){view.shapes.get(selected)?.classList.remove('is-selected');view.shapes.get(id)?.classList.add('is-selected');}
      rankButtons.get(selected)?.setAttribute('aria-pressed','false');
      selected=id;panel.dataset.selectedCity=id;markSelected(id);
      const row=rankButtons.get(id);row?.setAttribute('aria-pressed','true');
      // A city chosen on the map that sits below the fold of the list is revealed.
      if(reveal&&row?.closest('.is-extra')&&!showAll)aside.querySelector('.cn-map-rank-more')?.click();
      const city=s.index.byId.get(id),count=s.counts.get(id)||0,own=s.exclusive.get(id)||0;
      const head=html('div','cn-map-detail-head');head.append(html('h4','',shortName(id)));
      const goRoles=company=>{
        if(document.documentElement.dataset.authState==='guest'){
          if(window.AuthGuest?.openChartScope)window.AuthGuest.openChartScope({city:id,...(company?{company,region:'CN'}:{})});else document.querySelector('.auth-guest-sign')?.click();return;
        }
        window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'roles'}}));
        window.dispatchEvent(new CustomEvent('citywalkdrill',{detail:{id,name:shortName(id),company}}));
      };
      const visit=html('button','cn-map-visit',english?number(count)+' roles  →':number(count)+' 个职位  →');
      visit.type='button';visit.dataset.sourceLanguage='';visit.onclick=()=>goRoles();
      head.append(visit);
      const firmCount=number(s.companies.get(id)?.size||0),share=s.mapped?pct(count/s.mapped):'—';
      const firms=html('p','cn-map-summary-firms',english?firmCount+' institutions':firmCount+' 家机构');
      const meta=html('div','cn-map-summary-meta'),track=html('div','cn-map-share-track');
      track.setAttribute('aria-hidden','true');track.append(html('i',''));
      const ratio=english?number(count)+' of '+number(s.mapped)+' mapped roles':'已定位的 '+number(s.mapped)+' 个职位中有 '+number(count)+' 个';
      meta.append(track,html('span','cn-map-share-ratio',ratio),html('strong','cn-map-share-pct',share));
      meta.style?.setProperty?.('--mapped-share',s.mapped?100*count/s.mapped+'%':'0%');
      firms.dataset.sourceLanguage='';meta.dataset.sourceLanguage='';
      const extra=html('details','cn-map-extra');extra.append(html('summary','',english?'City details':'城市统计明细'));
      const facts=html('dl','cn-map-detail-facts');
      const fact=(k,v)=>{const d=html('div','');d.append(html('dt','',k),html('dd','',v));facts.append(d);};
      fact(english?'This city only':'仅此城市',number(own));
      const partners=[...(s.partners.get(id)||new Map())].sort((a,b)=>b[1]-a[1]);
      fact(english?'Shared cities':'跨城共享',partners.length?partners.map(([other,n])=>shortName(other)+' '+number(n)).join(' · '):(english?'None':'无'));
      extra.append(facts);
      detail.replaceChildren(head,firms,meta);method.querySelector('.cn-map-extra')?.remove();method.append(extra);
      employers.replaceChildren();
      const all=[...(s.companyCounts.get(id)||new Map())].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
      all.forEach(([name,n],i)=>{
        const item=html('li','cn-map-employer-item'),button=html('button','cn-map-employer');
        button.type='button';button.title=name;button.append(html('span','cn-map-rank-index',String(i+1)),html('span','cn-map-rank-name',name),html('strong','cn-map-rank-count',number(n)));button.onclick=()=>goRoles(name);item.append(button);employers.append(item);
      });
    }
    const inspect=e=>{
      let el=e.target;
      // A finger on the map: the browser may retarget a touch to a smaller
      // circle nearby. The point under the finger decides, and the retargeted
      // click is ignored.
      if(e.pointerType==='touch'&&(stage.contains(el)||zoomRow.contains(el))){
        if(e.type==='pointerover')return;
        if(e.type==='pointerdown')el=document.elementFromPoint(e.clientX,e.clientY)||el;
        if(e.type==='click')return;
      }
      const target=el.closest?.('[data-city-id]');if(!target)return;
      select(target.dataset.cityId,{reveal:!target.closest('.cn-map-ranking')});
    };
    for(const event of ['pointerover','pointerdown','focusin','click']){
      layout.addEventListener(event,inspect);
      zoomRow.addEventListener(event,inspect);
    }
    for(const view of views)view.el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(e);}});
    // The ranking is one list: arrow keys, Home and End move between cities.
    rank.addEventListener('keydown',e=>{
      const buttons=[...rank.querySelectorAll('.cn-map-rank')].filter(b=>b.offsetParent!==null),at=buttons.indexOf(document.activeElement);
      if(at<0)return;
      const to=e.key==='ArrowDown'?at+1:e.key==='ArrowUp'?at-1:e.key==='Home'?0:e.key==='End'?buttons.length-1:null;
      if(to===null||to<0||to>=buttons.length)return;e.preventDefault();buttons[to].focus();
    });
    if(s.ranked.length)select(s.counts.has(previousCity)?previousCity:s.ranked[0][0]);else{detail.replaceChildren(html('h4','','暂无可定位职位'),html('p','cn-map-detail-count','有明确城市的有效CN职位会显示在这里。'));}
  }
  async function load() {
    if(window.AuthGuest)return false;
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
  api.ensureFilter=async id=>{
    if(window.AuthGuest||!/^\d{6}$/.test(id))return false;
    await load();
    const city=atlasCache?.cities.find(c=>c.id===id),menu=document.getElementById('city');
    if(!ready||!city||!menu)return false;
    const value='map:'+id,label=(document.documentElement.lang==='en'?city.en:city.name)||city.name;
    if(![...menu.options].some(o=>o.value===value))menu.add(new Option(label+' · Citywalk',value));
    return true;
  };
  window.addEventListener('languagechangeui',()=>{if(ready&&atlasCache)render(atlasCache,window.AuthGuest?.chartRows||window.__jobsScopedRows||[]);});
  window.addEventListener('employermodescoped',()=>{if(ready&&atlasCache)render(atlasCache,window.AuthGuest?.chartRows||window.__jobsScopedRows||[]);});
  api.show=()=>{if(window.AuthGuest){window.AuthGuest.openCharts?.('city');return false;}toggle.setAttribute('aria-expanded','true');toggle.textContent='Collapse';panel.hidden=false;return load();};
  toggle.addEventListener('click',()=>{if(panel.hidden)api.show();else{toggle.setAttribute('aria-expanded','false');toggle.textContent='Expand';panel.hidden=true;}});
  if(document.getElementById('marketViews')?.dataset.marketView==='city')api.show();
})();

