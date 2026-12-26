/* Daily first-seen cohorts. Quiet, unnumbered tiles indicate no new postings. */
(function(root){
'use strict';
const dates=(typeof module!=='undefined'&&module.exports)?require('./calendar-date.js'):root?.JobDates;
const FIRMS=Object.freeze([
 'HSBC','Standard Chartered','Citi','JPMorgan Chase','BNP Paribas',
 'Societe Generale','DBS Bank','Deutsche Bank','Goldman Sachs','BlackRock',
 'Bank of America','Fidelity International','Morgan Stanley','BBVA',
 'Natixis','UBS','Schroders','Invesco'
]);
// Match the official institution names in About. Never invent visual-only
// abbreviations: in particular, not "Standard C." or "Morgan St.".
const DISPLAY=Object.freeze([
 'HSBC','Standard Chartered','Citi','JPMorgan Chase','BNP Paribas',
 'Société Générale','DBS Bank','Deutsche Bank','Goldman Sachs',
 'BlackRock','Bank of America','Fidelity International',
 'Morgan Stanley','BBVA','Natixis','UBS','Schroders','Invesco'
]);
/* Carefully selected capital-markets/brand shorthand, NEVER arbitrary truncation.
   Full official DISPLAY names remain in accessible labels and tooltips.
   Examples: Morgan Stanley MS (NYSE), Standard Chartered SC (SEC filings),
   JPMorgan/JPM, BofA, SocGen, GS and FIL. */
const COMPACT=Object.freeze([
 'HSBC','Standard Chartered','Citi','JPMorgan','BNP Paribas',
 'SocGen','DBS','Deutsche Bank','Goldman Sachs','BlackRock',
 'BofA','Fidelity Intl.','Morgan Stanley','BBVA','Natixis',
 'UBS','Schroders','Invesco'
]);
const MICRO=Object.freeze([
 'HSBC','SC','Citi','JPM','BNP','SG','DBS','DB','GS','BLK',
 'BofA','FIL','MS','BBVA','Natixis','UBS','SDR','IVZ'
]);
const ALIASES={
 'HSBC':['the hongkong and shanghai banking corporation'],
 'Standard Chartered':['standard chartered bank','渣打环球商业服务有限公司'],
 'Citi':['citibank','citigroup'],
 'JPMorgan Chase':['jpmorgan','jpmorganchase','jp morgan chase'],
 'BNP Paribas':['bnp'],
 'Societe Generale':['société générale'],
 'DBS Bank':['dbs'],
 'BlackRock':['black rock','blackrock asset management'],
 'Bank of America':['bank of america corporation','bofa','bofa securities','bank of america merrill lynch'],
 'Fidelity International':['fil investment management','fidelity investment managers'],
 'UBS':['ubs group'],
 'Schroders':['schroder investment management','schroders investment management'],
 'Invesco':['invesco ltd']
};
const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]+/g,' ').trim();
const names=new Map();
FIRMS.forEach((name,i)=>[name,...(ALIASES[name]||[])].forEach(key=>names.set(norm(key),i)));
const firmIndex=name=>names.get(norm(name))??-1;
const REGIONS=['all','CN','HK','SG'];
const dateKey=d=>dates.key(d);
const firstSeenKey=j=>{
 return dates.key(j.firstSeen||'');
};
function aggregate(rows,days,keyOf=firstSeenKey){
 const keys=days.map(d=>typeof d==='string'?d:d.key||dateKey(d.date));
 const empty=()=>keys.map(()=>Array(FIRMS.length).fill(0));
 const counts={all:empty(),CN:empty(),HK:empty(),SG:empty()};
 const slots=new Map(keys.map((key,i)=>[key,i]));
 for(const job of rows||[]){
  if(!job)continue;
  const firm=firmIndex(job.company),region=String(job.location||'').toUpperCase(),slot=slots.get(keyOf(job));
  if(firm<0||slot===undefined||!REGIONS.includes(region))continue;
  counts.all[slot][firm]++;counts[region][slot][firm]++;
 }
 return {keys,counts};
}
function daily(series,region,day){
 const rows=series.counts[region]||series.counts.all,values=rows[day];
 const period=rows.slice(Math.max(0,day-6),day+1);
 const average=FIRMS.map((_,i)=>period.reduce((sum,row)=>sum+row[i],0)/period.length);
 return {values,average,total:values.reduce((sum,n)=>sum+n,0),firms:values.filter(Boolean).length};
}
function limit(n){
 if(n<=1)return 1;
 const p=10**Math.floor(Math.log10(n));
 return [1,2,5,10].map(unit=>unit*p).find(x=>x>=n)||10*p;
}

/* Squarified treemap: rectangles cover exactly the full positive-count area.
   The geometry is proportional to counts, NOT sqrt(counts), a count floor,
   or an artificial minimum size. Stable count-descending order breaks ties by
   the institution's canonical registry position. */
function treemap(values,width=640,height=340){
 const W=Math.max(1,Number(width)||640),H=Math.max(1,Number(height)||340);
 const items=(values||[]).map((item,index)=>({
  i:Number.isInteger(item.i)?item.i:index,
  count:Number(item.count)||0
 })).filter(item=>item.count>0).sort((a,b)=>b.count-a.count||a.i-b.i);
 if(!items.length)return [];
 const total=items.reduce((sum,item)=>sum+item.count,0),unit=W*H/total;
 const blocks=items.map(item=>({...item,area:item.count*unit}));
 let remaining={x:0,y:0,w:W,h:H};
 const out=[];let row=[];
 const worst=(line,side)=>{
  const a=line.map(item=>item.area),sum=a.reduce((x,y)=>x+y,0);
  return Math.max(side*side*Math.max(...a)/(sum*sum),
   sum*sum/(side*side*Math.min(...a)));
 };
 const commit=()=>{
  if(!row.length)return;
  const sum=row.reduce((a,b)=>a+b.area,0);
  if(remaining.w>=remaining.h){
   const depth=remaining.h,strip=Math.min(remaining.w,sum/Math.max(depth,1e-9));
   let offset=remaining.y;
   row.forEach((item,index)=>{
    const height=index===row.length-1
     ?Math.max(0,remaining.y+remaining.h-offset):item.area/Math.max(strip,1e-9);
    out.push({i:item.i,count:item.count,x:remaining.x,y:offset,w:strip,h:height});
    offset+=height;
   });
   remaining={x:remaining.x+strip,y:remaining.y,w:Math.max(0,remaining.w-strip),h:remaining.h};
  }else{
   const depth=remaining.w,strip=Math.min(remaining.h,sum/Math.max(depth,1e-9));
   let offset=remaining.x;
   row.forEach((item,index)=>{
    const width=index===row.length-1
     ?Math.max(0,remaining.x+remaining.w-offset):item.area/Math.max(strip,1e-9);
    out.push({i:item.i,count:item.count,x:offset,y:remaining.y,w:width,h:strip});
    offset+=width;
   });
   remaining={x:remaining.x,y:remaining.y+strip,w:remaining.w,h:Math.max(0,remaining.h-strip)};
  }
  row=[];
 };
 for(const item of blocks){
  if(!row.length){row=[item];continue;}
  const side=Math.max(1e-8,Math.min(remaining.w,remaining.h));
  if(worst([...row,item],side)<=worst(row,side)+1e-10)row.push(item);
  else{commit();row=[item];}
 }
 commit();
 return out;
}
/* Reviewed editorial mosaic. Reserve a vertical feature tile when it has
   enough space to read, then the next ranked strip(s). The wider rolling
   windows use a second vertical pair; the daily window uses a top row.
   Every strip occupies exactly the sum of its data shares, and the remaining
   cells retain the ordinary squarified packing. No institution, date or
   count is singled out by name. Sparse/extreme layouts keep pure squarify. */
function reviewedTreemap(values,width,height,span=1){
 const W=Math.max(1,width),H=Math.max(1,height);
 const rows=values.filter(t=>t.count>0).slice().sort((a,b)=>b.count-a.count||a.i-b.i);
 if(rows.length<4)return treemap(rows,W,H);
 const total=rows.reduce((sum,r)=>sum+r.count,0),first=rows[0].count/total;
 if(first<.18||first>.72||W*first<78||W*(1-first)<105)return treemap(rows,W,H);
 let box={x:0,y:0,w:W,h:H},rest=rows.slice(),out=[];
 function strip(n,vertical){
  if(rest.length<n)return false;
  const group=rest.slice(0,n),sum=group.reduce((a,b)=>a+b.count,0),remaining=rest.reduce((a,b)=>a+b.count,0);
  const thick=(vertical?box.w:box.h)*sum/remaining,other=vertical?box.h:box.w;
  // Thin remaining slivers are handled by the generic area-preserving packer.
  if(thick<38||group.some(t=>other*t.count/sum<28))return false;
  let shift=0;
  group.forEach((entry,i)=>{
   const long=i===group.length-1?other-shift:other*entry.count/sum;
   out.push({...entry,x:box.x+(vertical?0:shift),y:box.y+(vertical?shift:0),w:vertical?thick:long,h:vertical?long:thick});shift+=long;
  });
  rest=rest.slice(n);
  box=vertical?{...box,x:box.x+thick,w:box.w-thick}:{...box,y:box.y+thick,h:box.h-thick};
  return true;
 }
 strip(1,true);
 if(span===1)strip(2,false);
 else if(strip(2,true)&&rest.length>=2){
  // Adjacent equal-ranked institutions read together; otherwise give the
  // first one its own row and pair the next two only when both fit.
  if(rest[0].count===rest[1].count)strip(2,false);
  else if(rest.length>=3&&strip(1,false))strip(2,false);
 }
 if(rest.length&&box.w>0&&box.h>0)out.push(...treemap(rest,box.w,box.h).map(t=>({...t,x:t.x+box.x,y:t.y+box.y})));
 return out;
}
/* A zero datum has no quantitative area, but the user needs all eighteen
   institutions visible in one coherent mosaic. Give neutral placeholders a
   small, NON-QUANTITATIVE visual footprint, then distribute the remaining
   area among positive counts. A small display floor is used only when a
   strictly proportional positive cell would be too tiny to label. */
function marketTiles(values,width=640,height=340){
 const W=Math.max(1,Number(width)||640),H=Math.max(1,Number(height)||340);
 const input=(values||[]).map(n=>Math.max(0,Number(n)||0));
 const positive=input.map((count,i)=>({i,count})).filter(t=>t.count>0);
 const zeros=input.map((count,i)=>({i,count})).filter(t=>t.count===0);
 if(!positive.length){
  return treemap(input.map((_,i)=>({i,count:1})),W,H)
   .map(r=>({...r,count:0,zero:true,visualFloor:false}));
 }
 const total=positive.reduce((sum,t)=>sum+t.count,0);
 const zeroShare=Math.min(.30,zeros.length*.020);
 // Preserve the original squarified placement. Raise the display-only
 // floor only for extreme skew so a 700:1 positive cell is not a 7px sliver.
 const minEdge=Math.max(18,Math.min(22,W*.045));
 const readableFloor=Math.max(.0135,minEdge*Math.max(W,H)/(W*H));
 const floor=Math.min(readableFloor,(1-zeroShare)/Math.max(1,positive.length*1.4));
 let free=1-zeroShare,remainingTotal=total;
 let unassigned=[...positive],allocated=[];
 // Water filling makes floor-adjustments local while preserving the ratios
 // of all other positive institutions.
 while(unassigned.length){
  const tiny=unassigned.filter(t=>free*t.count/remainingTotal<floor-1e-10);
  if(!tiny.length){
   allocated.push(...unassigned.map(t=>({i:t.i,weight:free*t.count/remainingTotal,visualFloor:false})));
   break;
  }
  allocated.push(...tiny.map(t=>({i:t.i,weight:floor,visualFloor:true})));
  free-=tiny.length*floor;
  remainingTotal-=tiny.reduce((sum,t)=>sum+t.count,0);
  unassigned=unassigned.filter(t=>!tiny.some(a=>a.i===t.i));
 }
 const weighted=[
  ...allocated.map(t=>({i:t.i,count:t.weight})),
  ...zeros.map(t=>({i:t.i,count:zeroShare/zeros.length}))
 ];
 const floored=new Set(allocated.filter(t=>t.visualFloor).map(t=>t.i));
 return treemap(weighted,W,H).map(r=>({
  ...r,count:input[r.i],zero:input[r.i]===0,visualFloor:floored.has(r.i)
 }));
}
/* Numeric color semantics, fixed across firms, dates, and regions:
   0 = neutral absence. For n>0, the same count always yields the same
   position on a *single* perceptually blended sequential ramp. The smooth
   rational curve spreads common daily counts (1, 2, 3, 5) without abrupt
   buckets, while large counts progress asymptotically toward the deep
   endpoint without any per-day normalization or hard cutoff.
   This never changes sorting, tile geometry, labels, or recorded data. */
function colorLevel(count){
 const n=Math.max(0,Number(count)||0);
 return n<=0?null:(n-1)/(n+2);
}
function colorPosition(count){
 const level=colorLevel(count);
 return level===null?null:(level*100).toFixed(4)+'%';
}
// The reviewed ramp compares institutions within the selected window.
 // Identical shares use identical colours; tile areas and labels remain exact.
function windowPalette(count,max,dark=false){
 const scale=dark?[[0,'#263952'],[.06,'#3b5070'],[.17,'#45608c'],[.46,'#5479be'],[.62,'#7397d7'],[1,'#bad6eb']]:
 [[0,'#dce4f4'],[.06,'#c2d0e9'],[.17,'#a5bbe3'],[.30,'#7e9bd5'],[.46,'#7a99d3'],[.62,'#5069b9'],[1,'#334eac']];
 const ratio=Math.max(0,Math.min(1,count/Math.max(1,max)));
 const i=Math.max(0,scale.findIndex(([v])=>ratio<=v)-1),a=scale[i],b=scale[i+1],u=(ratio-a[0])/(b[0]-a[0]);
 const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),x=rgb(a[1]),y=rgb(b[1]),c=x.map((n,j)=>Math.round(n+(y[j]-n)*u));
 const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,j)=>sum+v*[.2126,.7152,.0722][j],0);
 const L=lum(c),INK='#132944',navy=(L+.05)/(lum(rgb(INK))+.05),white=1.05/(L+.05),ink=navy>=4.5&&navy>=white?INK:white>=4.5?'#ffffff':navy>=4.5?INK:'#000000';
 return {fill:'rgb('+c.join(',')+')',ink};
}
/* Shared typographic scale: generous and large rectangles use the SAME
   18/26px hierarchy. Only genuinely constrained cells step down; approved
   compact names are tried before squeezing letterforms to micro type. */
function tileTypography(w,h){
 const area=w*h;
 if(w>=205&&h>=110&&area>=30000)return {tier:'feature',name:18,count:38,gap:7};
 if(w>=145&&h>=76&&area>=11500)return {tier:'large',name:15,count:28,gap:5};
 if(w>=78&&h>=56&&area>=6000)return {tier:'medium',name:13,count:20,gap:3};
 return {tier:'small',name:11,count:15,gap:2};
}
function fitTileContent(button,rect,zero){
 const face=button.querySelector('.mw-tile-face');
 const name=button.querySelector('.mw-tile-name');
 const count=button.querySelector('.mw-tile-count');
 const lockup=button.querySelector('.mw-tile-lockup');
 const tiny=rect.w<28||rect.h<32;
 button.classList.toggle('is-micro',tiny);
 lockup.hidden=tiny;
 if(tiny)return;
 const initial=tileTypography(rect.w,rect.h);
 const allowed=rect.w>=82&&rect.h>=70
  ?[DISPLAY[rect.i],COMPACT[rect.i],MICRO[rect.i]]
  :rect.w>=70&&rect.h>=48
   ?[COMPACT[rect.i],MICRO[rect.i]]
   :[MICRO[rect.i]];
 const computed=getComputedStyle(face);
 const availableH=face.clientHeight-parseFloat(computed.paddingTop)-parseFloat(computed.paddingBottom);
 // Preserve a readable count. Reduce name size and use approved names before
 // allowing any overlap or clipping. Measurements use the real rendered font.
 for(let size=initial.name;size>=8;size-=.5){
  name.style.fontSize=size+'px';
  if(count)count.style.fontSize=Math.max(10,initial.count-(initial.name-size)*.9)+'px';
  lockup.style.gap=Math.max(1,initial.gap-(initial.name-size)*.22)+'px';
  for(const label of [...new Set(allowed)]){
   name.textContent=label;
   if(name.scrollWidth<=name.clientWidth+.75 &&
      lockup.scrollHeight<=availableH+.75 &&
      lockup.scrollWidth<=lockup.clientWidth+.75){
    button.dataset.labelForm=label===DISPLAY[rect.i]?'full':label===COMPACT[rect.i]?'compact':'micro';
    button.dataset.fontFit=String(size);
    return;
   }
  }
 }
 // Subpixel and extraordinarily narrow rectangles may not fit two glyphs at
 // any standard size; keep both fields stacked and retain full accessible text.
 name.textContent=MICRO[rect.i];name.style.fontSize='8px';
 if(count)count.style.fontSize='10px';
 lockup.style.gap='1px';
 button.dataset.labelForm='micro';
 button.dataset.fontFit='8';
}
const fmt=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(n);
const prettyDate=key=>dates.shortDay(key);
/* A date is considered ended once the latest index update is beyond its
   local midnight. This is NOT proof every collector finished successfully.
   This observation marker never changes the selected date: the newest bucket opens first. */
const dayEnd=key=>dates.dayEnd(key);
function latestUpdate(rows){
 let latest=0;
 for(const job of rows||[]){
  if(!job||job.jobStatus==='expired')continue;
  const t=Date.parse(job.pushTime||job.firstSeen||'');
  if(Number.isFinite(t)&&t>latest)latest=t;
 }
 return latest||null;
}
function initialDay(series){return series.keys.length-1;}
// Prepend 29 calendar days so a 30D window ending on the oldest navigable
// date is still thirty days, not one clipped day. Never count repost dates.
function periodSeries(rows,days){
 const keys=days.map(d=>typeof d==='string'?d:d.key||dateKey(d.date));
 const prefix=Array.from({length:29},(_,i)=>dates.addDays(keys[0],i-29));
 return aggregate(rows,[...prefix,...keys]);
}
function periodAt(series,region,day,span=1){
 const end=day+29,values=Array(FIRMS.length).fill(0);
 for(const row of series.counts[region].slice(end+1-span,end+1))row.forEach((n,i)=>{values[i]+=n});
 return {values,firms:values.filter(Boolean).length,total:values.reduce((a,b)=>a+b,0)};
}
const isComplete=(key,updatedAt)=>Number.isFinite(updatedAt)&&dayEnd(key)<=updatedAt;
// Playback uses precisely the newest seven calendar-day buckets (including
// today's still-collecting bucket). The 30-day manual history is unchanged.
function playbackIndices(length){
 const n=Math.max(0,Math.floor(Number(length)||0)),size=Math.min(n,7);
 return Array.from({length:size},(_,i)=>n-size+i);
}
const nextPlaybackDay=(current,days)=>days.length?days[(days.indexOf(current)+1)%days.length]:current;

/* Shape-preserving monotone cubic interpolation. Values at each observed
   calendar day are exact; the curve cannot overshoot between adjacent days. */
function trendGeometry(values,width=600,height=44){
 const totals=(values||[]).map(v=>Math.max(0,Number(v)||0));
 if(!totals.length)return {path:'',points:[],slopes:[]};
 const w=Math.max(1,Number(width)||600),h=Math.max(20,Number(height)||44);
 const pad=Math.min(10,w/Math.max(2,totals.length*2)),top=6,bottom=h-7;
 const max=Math.max(1,...totals);
 const step=totals.length>1?(w-2*pad)/(totals.length-1):0;
 const points=totals.map((v,i)=>({x:pad+i*step,y:bottom-v/max*(bottom-top)}));
 const delta=points.slice(1).map((p,i)=>(p.y-points[i].y)/(p.x-points[i].x));
 const slopes=points.map((_,i)=>{
  if(!delta.length)return 0;
  if(i===0)return delta[0];
  if(i===points.length-1)return delta[delta.length-1];
  const a=delta[i-1],b=delta[i];
  return a*b<=0?0:2*a*b/(a+b);
 });
 const fmt=v=>v.toFixed(3);
 let path='M '+fmt(points[0].x)+' '+fmt(points[0].y);
 for(let i=0;i<points.length-1;i++){
  const p=points[i],q=points[i+1],dx=q.x-p.x;
  path+=' C '+fmt(p.x+dx/3)+' '+fmt(p.y+slopes[i]*dx/3)+' '+
   fmt(q.x-dx/3)+' '+fmt(q.y-slopes[i+1]*dx/3)+' '+
   fmt(q.x)+' '+fmt(q.y);
 }
 return {path,points,slopes};
}
/* Evaluate the same cubic, not a straight chord: the moving point
   follows the visible line throughout a daily transition. */
function trendPointAt(geometry,index){
 const pts=geometry.points;
 if(!pts.length)return {x:0,y:0};
 const pos=Math.max(0,Math.min(pts.length-1,Number(index)||0));
 const i=Math.min(pts.length-2,Math.floor(pos));
 if(i<0)return pts[0];
 const p=pts[i],q=pts[i+1],t=pos-i,dx=q.x-p.x;
 const t2=t*t,t3=t2*t;
 return {x:p.x+dx*t,
  y:(2*t3-3*t2+1)*p.y+(t3-2*t2+t)*dx*geometry.slopes[i]+
   (-2*t3+3*t2)*q.y+(t3-t2)*dx*geometry.slopes[i+1]};
}
function render(rows,days){
 if(typeof document==='undefined'||!Array.isArray(days)||days.length===0)return;
 const el=id=>document.getElementById(id),rootEl=el('marketWidth'),board=el('marketWidthMap');
 const detail=el('marketWidthDetail');
 const prev=el('marketWidthPrev'),next=el('marketWidthNext'),date=el('marketWidthDate');
 const count=el('marketWidthCount'),firms=el('marketWidthFirms'),tabs=el('marketWidthRegions');
 if(!rootEl||!board||!detail||!prev||!next||!date||!count||!firms||!tabs)return;
 // Authentication/data refreshes must not retain stale timers or handlers.
 rootEl._mwPlaybackCleanup?.();
 const events=new AbortController();
 const guest=()=>!!root.AuthGuest||document.documentElement.dataset.authState==='guest';
 const listen=(node,type,handler)=>node?.addEventListener(type,e=>{if(guest()&&!['languagechangeui','resize','toggle'].includes(type))return;handler(e);},{signal:events.signal});
 listen(el('marketWidthLedger'),'toggle',()=>{const ledger=el('marketWidthLedger');if(guest()&&ledger.open){ledger.open=false;return;}});
 const history=periodSeries(rows,days),series={keys:history.keys.slice(29),counts:Object.fromEntries(REGIONS.map(r=>[r,history.counts[r].slice(29)]))},last=series.keys.length-1;
 const strip=el('marketWidthStrip'),dailyLabel=el('marketWidthDaily');
 const updatedAt=latestUpdate(rows);
 const earliest=(rows||[]).reduce((first,r)=>{const k=dates.key(r?.firstSeen);return k&&(!first||k<first)?k:first},'');
 let day=initialDay(series,updatedAt);
 let span=1,region='all',selectedFirm=null,lastSize='';
 const motion=matchMedia('(prefers-reduced-motion: reduce)'),DISSOLVE_MS=200;
 let markerRaf=null,trendDay=null,trendRegion=null,sizeObserver;
 const zh=()=>document.documentElement.lang.startsWith('zh');
 let current;
 const datum=i=>current.values[i];
 const label=i=>{
  const n=datum(i),what=zh()?'新增 '+fmt(n)+' 个职位':n>0?fmt(n)+' new '+(n===1?'role':'roles'):'No new roles';
  return DISPLAY[i]+' · '+what+' · '+span+'D · '+series.keys[day]+' · '+(region==='all'?'all regions':region);
 };
 const quietDetail=()=>{if(selectedFirm===null){detail.textContent='';detail.hidden=true;}};
 const explain=i=>{detail.textContent=label(i);detail.hidden=false;};
 function draw(){
  const data=current=periodAt(history,region,day,span),values=data.values;
  rootEl.classList.toggle('is-all-zero',data.firms===0);
  const width=Math.max(1,Math.round(board.getBoundingClientRect().width||540));
  const height=Math.max(1,Math.round(board.getBoundingClientRect().height||320));
  const tiles=reviewedTreemap(values.map((count,i)=>({count,i})),width,height,span);
  const active=new Set(tiles.map(t=>String(t.i)));
  for(const old of board.querySelectorAll('.mw-tile'))if(!active.has(old.dataset.firm))old.remove();
  board.dataset.empty=String(!tiles.length);
  const ledger=el('marketWidthLedger');
  if(ledger){
   ledger.querySelector('summary').textContent=zh()?'全部 '+DISPLAY.length+' 家机构 · 数量与统计口径':'All '+DISPLAY.length+' institutions · Counts & method';
   const list=ledger.querySelector('ul');list.replaceChildren();
   [...FIRMS.keys()].sort((a,b)=>values[b]-values[a]||a-b).forEach(i=>{
    const li=document.createElement('li'),name=document.createElement('span'),n=document.createElement('b');
    name.textContent=DISPLAY[i];n.textContent=fmt(values[i]);li.classList.toggle('quiet',!values[i]);li.append(name,n);list.append(li);
   });
  }
  if(!motion.matches&&lastSize&&board.animate){
   board.getAnimations().forEach(a=>a.cancel());
   board.animate([{opacity:.8},{opacity:1}],{duration:180,easing:'ease-out'});
  }
  for(const tile of tiles){
   let button=board.querySelector('.mw-tile[data-firm="'+tile.i+'"]');
   if(!button){
    button=document.createElement('button');button.type='button';
    const face=document.createElement('span');face.className='mw-tile-face';
    const lockup=document.createElement('span');lockup.className='mw-tile-lockup';
    const name=document.createElement('span');name.className='mw-tile-name';
    lockup.append(name);face.append(lockup);button.append(face);
    button.dataset.firm=String(tile.i);board.append(button);
   }
   const zero=tile.zero,type=tileTypography(tile.w,tile.h);
   button.className='mw-tile '+(zero?'mw-is-zero':'mw-is-active')+
    ' mw-tile-'+type.tier+(!zero&&tile.visualFloor?' mw-display-floor':'');
   if(!zero){
     button.style.setProperty('--mw-tone',colorPosition(tile.count));
     for(const [theme,dark] of [['light',false],['dark',true]]){
      const palette=windowPalette(tile.count,Math.max(...values),dark);
      button.style.setProperty('--mw-fill-'+theme,palette.fill);button.style.setProperty('--mw-ink-'+theme,palette.ink);
     }
   }
   else button.style.removeProperty('--mw-tone');
   button.dataset.layout=type.tier;button.dataset.zero=String(zero);
   button.setAttribute('aria-label',label(tile.i));
   button.setAttribute('aria-pressed',String(selectedFirm===tile.i));
   if(!guest())button.title=label(tile.i);else{button.removeAttribute('title');button.setAttribute('aria-describedby','guestChartAccess');}
   button.style.left=(tile.x/width*100).toFixed(5)+'%';
   button.style.top=(tile.y/height*100).toFixed(5)+'%';
   button.style.width=(tile.w/width*100).toFixed(5)+'%';
   button.style.height=(tile.h/height*100).toFixed(5)+'%';
   button.style.setProperty('--mw-tile-inset',(Math.min(tile.w,tile.h)<2?0:Math.min(1,Math.min(tile.w,tile.h)/4))+'px');
   const lockup=button.querySelector('.mw-tile-lockup');
   lockup.querySelector('.mw-tile-name').textContent=DISPLAY[tile.i];
   let amount=lockup.querySelector('.mw-tile-count');
   if(!zero){
    if(!amount){amount=document.createElement('strong');amount.className='mw-tile-count';lockup.append(amount);}
    amount.textContent=fmt(tile.count);
   }else amount?.remove();
  }
  // Measure and fit against actual DOM dimensions once per date, region or
  // board resize, never during hover. Every positive tile remains stacked.
  for(const tile of tiles){
   const button=board.querySelector('.mw-tile[data-firm="'+tile.i+'"]');
   if(button){const tiny=tile.w<38||tile.h<34;button.dataset.tiny=String(tiny);if(!tiny)fitTileContent(button,tile,false);}
  }
  const outside=(target,label,items,valuesShown)=>{
    if(!target)return;target.hidden=!items.length;target.replaceChildren();
    if(!items.length)return;
    const head=document.createElement('b');head.textContent=label;target.append(head,' · ');
    items.forEach((i,n)=>{if(n)target.append(' · ');target.append(DISPLAY[i]);if(valuesShown){const amount=document.createElement('b');amount.textContent=' '+fmt(values[i]);target.append(amount);}});
  };
  const tiny=tiles.filter(t=>board.querySelector('.mw-tile[data-firm="'+t.i+'"]')?.dataset.tiny==='true').map(t=>t.i);
  outside(el('marketWidthSmall'),zh()?'较小方块':'Smaller tiles',tiny,true);
  outside(el('marketWidthZeros'),zh()?'无新增职位':'No new roles',DISPLAY.map((_,i)=>i).filter(i=>!values[i]),false);
  count.textContent=fmt(data.total);firms.textContent=String(data.firms);
  el('marketWidthSummaryRoles').textContent=zh()?'个新增职位，覆盖':'new roles across';
  el('marketWidthSummaryFirms').textContent=zh()?' / 18 家机构':'of 18 firms';
  const end=series.keys[day],start=dates.addDays(end,1-span);
  if(span===1)date.textContent=zh()?end.slice(5).replace('-','/'):prettyDate(end);
  else if(zh())date.textContent=start.slice(5).replace('-','/')+' – '+end.slice(5).replace('-','/');
  else date.textContent=(start.slice(0,7)===end.slice(0,7)?String(+start.slice(8)):prettyDate(start))+' – '+prettyDate(end);
  date.title=(span>1?start+' – ':'')+end;date.setAttribute('aria-label',end);
  date.dataset.partial=String(!isComplete(series.keys[day],updatedAt));
  el('marketWidthPeriods')?.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.span===span)));
  const note=el('marketWidthWindowNote');
  if(note){
   note.hidden=span===1;const start=dates.addDays(series.keys[day],1-span);
   if(!note.hidden){
    const range=start+' – '+series.keys[day];
    note.textContent=zh()?range+'（含首尾，UTC+8）。方块按期内新增合计；折线按日。':range+' inclusive (UTC+8). Tiles show window totals; the line shows daily additions.';
    if(!earliest||earliest>start)note.append(zh()?' 较早日期的记录覆盖情况未确认。':' Earlier coverage is unconfirmed.');
   }
  }
  if(strip)drawStrip();
  prev.disabled=day===0;next.disabled=day===last;
  tabs.querySelectorAll('[data-market-region]').forEach(tab=>{
   const on=tab.dataset.marketRegion===region;
   tab.classList.toggle('active',on);tab.setAttribute('aria-selected',String(on));
   tab.tabIndex=on?0:-1;
  });
  selectedFirm=null;detail.hidden=true;detail.textContent='';
  lastSize=width+'x'+height;
 }
 /* The 30 real calendar-day totals form one continuous, shape-preserving
    sparkline. Transparent day hit targets keep 30-day inspection available;
    a single dot moves ON the interpolated path as playback selects a day. */
 const svgNS='http://www.w3.org/2000/svg';
 const stopMarker=()=>{if(markerRaf!==null){cancelAnimationFrame(markerRaf);markerRaf=null;}};
 function drawStrip(){
  const totals=series.counts[region].map(line=>line.reduce((sum,n)=>sum+n,0));
  // The treemap can span multiple days. The marker always represents just one.
  if(dailyLabel){
   const key=series.keys[day],value=fmt(totals[day]),partial=!isComplete(key,updatedAt);
   dailyLabel.textContent=guest()?'':zh()
    ?key.slice(5).replace('-','/')+' 当日新增 '+value+(partial?' · 截至更新':'')
    :prettyDate(key)+' · '+value+' new'+(partial?' so far':'');
  }
  let svg=strip.querySelector('.mw-trend-svg');
  if(!svg){
   svg=document.createElementNS(svgNS,'svg');
   svg.setAttribute('class','mw-trend-svg');
   svg.setAttribute('aria-hidden','true');
   svg.setAttribute('focusable','false');
   svg.setAttribute('preserveAspectRatio','none');
   const path=document.createElementNS(svgNS,'path');
   path.setAttribute('class','mw-trend-line');
   const point=document.createElementNS(svgNS,'g');
   point.setAttribute('class','mw-trend-indicator');
   for(const klass of ['mw-trend-halo','mw-trend-point']){
    const circle=document.createElementNS(svgNS,'circle');
    circle.setAttribute('class',klass);
    circle.setAttribute('r',klass==='mw-trend-halo'?'5.6':'3.5');
    point.append(circle);
   }
   svg.append(path,point);strip.prepend(svg);
  }
  const buttons=[...strip.querySelectorAll('.mw-strip-day')];
  if(buttons.length!==totals.length){
   buttons.forEach(button=>button.remove());
   const fragment=document.createDocumentFragment();
   totals.forEach((_,i)=>{
    const button=document.createElement('button');button.type='button';button.tabIndex=-1;
    button.className='mw-strip-day';button.dataset.day=String(i);
    fragment.append(button);
   });
   strip.append(fragment);
  }
  [...strip.querySelectorAll('.mw-strip-day')].forEach((button,i)=>{
   const n=totals[i],complete=isComplete(series.keys[i],updatedAt);
   button.className='mw-strip-day'+(i===day?' is-selected':'')+(n?'':' is-empty')+(complete?'':' is-partial');
   if(!guest())button.title=prettyDate(series.keys[i])+' · '+fmt(n)+' new '+(n===1?'role':'roles');else button.removeAttribute('title');
  });
  const width=Math.max(1,Math.round(strip.getBoundingClientRect().width||board.getBoundingClientRect().width||600));
  const geometry=trendGeometry(totals,width);
  svg.setAttribute('viewBox','0 0 '+width+' 44');
  svg.querySelector('.mw-trend-line').setAttribute('d',geometry.path);
  const marker=svg.querySelector('.mw-trend-indicator');
  const oldDay=trendDay,oldRegion=trendRegion;
  trendDay=day;trendRegion=region;
  marker.dataset.day=String(day);
  stopMarker();
  const paint=(position,opacity=1)=>{
   const p=trendPointAt(geometry,position);
   marker.setAttribute('transform','translate('+p.x.toFixed(3)+' '+p.y.toFixed(3)+')');
   marker.style.opacity=String(opacity);
  };
  if(oldRegion!==region||oldDay===null||oldDay===day||motion.matches){
   paint(day);return;
  }
  const wrap=Math.abs(day-oldDay)>1;
  let start=null;
  const tick=now=>{
   if(start===null)start=now;
   const t=Math.min(1,(now-start)/DISSOLVE_MS);
   if(wrap){
    // 29 -> 23 closes the seven-day loop: dissolve the dot rather than
    // racing backwards through six unrelated dates.
    if(t<.5)paint(oldDay,1-2*t);
    else paint(day,2*t-1);
   }else{
    const eased=t*t*(3-2*t);
    paint(oldDay+(day-oldDay)*eased);
   }
   if(t<1)markerRaf=requestAnimationFrame(tick);
   else{markerRaf=null;paint(day);}
  };
  markerRaf=requestAnimationFrame(tick);
 }
 strip?.setAttribute('aria-hidden','true');
 listen(strip,'click',e=>{
  const target=e.target.closest('.mw-strip-day');if(target)chooseDay(Number(target.dataset.day));
 });
 function chooseDay(next){
  // Navigation always allows all 30 days, even while autoplay is enabled.

  const to=Math.max(0,Math.min(last,next));if(to===day)return;day=to;draw();
 }
 function chooseRegion(value){
  if(!REGIONS.includes(value)||value===region)return;
  region=value;draw();
 }



 let dragFrame=0,dragDay;
 listen(strip,'pointermove',e=>{
  if(e.buttons!==1)return;
  const r=strip.getBoundingClientRect();dragDay=Math.round(last*(e.clientX-r.left)/r.width);
  if(!dragFrame)dragFrame=requestAnimationFrame(()=>{dragFrame=0;chooseDay(dragDay)});
 });
 listen(el('marketWidthPeriods'),'click',e=>{
  const requested=Number(e.target.closest('[data-span]')?.dataset.span);
  if([1,7,30].includes(requested)&&requested!==span){span=requested;draw();}
 });
 listen(root,'languagechangeui',draw);
 listen(prev,'click',()=>chooseDay(day-1));
 listen(next,'click',()=>chooseDay(day+1));
 listen(tabs,'click',e=>{
  const target=e.target.closest('[data-market-region]');
  if(target)chooseRegion(target.dataset.marketRegion);
 });
 listen(tabs,'keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  const index=REGIONS.indexOf(region);
  chooseRegion(REGIONS[e.key==='Home'?0:e.key==='End'?3:(index+(e.key==='ArrowRight'?1:3))%4]);
  tabs.querySelector('[data-market-region="'+region+'"]')?.focus();e.preventDefault();
 });
 listen(board,'pointerover',e=>{
  const tile=e.target.closest('.mw-tile');if(tile)explain(Number(tile.dataset.firm));
 });
 listen(board,'pointerout',e=>{
  if(e.target.closest('.mw-tile')&&!board.querySelector('.mw-tile:hover'))quietDetail();
 });
 listen(board,'focusin',e=>{
  const tile=e.target.closest('.mw-tile');if(tile)explain(Number(tile.dataset.firm));

 });
 listen(board,'focusout',e=>{
  if(e.target.closest('.mw-tile'))quietDetail();

 });
 listen(board,'click',e=>{
   // Inspecting a firm must never be interrupted by a loop tick.
  const tile=e.target.closest('.mw-tile');if(!tile)return;
  const chosen=Number(tile.dataset.firm);
  selectedFirm=selectedFirm===chosen?null:chosen;
  board.querySelectorAll('.mw-tile').forEach(item=>item.setAttribute('aria-pressed',String(Number(item.dataset.firm)===selectedFirm)));
  if(selectedFirm===null)quietDetail();else explain(selectedFirm);
 });
 listen(board,'keydown',e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Escape'].includes(e.key))return;
  if(e.key==='Escape'){
   selectedFirm=null;quietDetail();
   board.querySelectorAll('.mw-tile').forEach(t=>t.setAttribute('aria-pressed','false'));
   e.preventDefault();return;
  }
  const available=[...board.querySelectorAll('.mw-tile')],idx=available.indexOf(document.activeElement);
  if(idx<0||available.length<2)return;
  const step=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
  available[(idx+step+available.length)%available.length].focus();e.preventDefault();
 });
 draw();
 // Never rebuild tiles inside a resize notification. A breakpoint may
 // also change the footer height and other charts during the same layout.
 let sizeFrame=0;
 function queueSize(){
  if(sizeFrame)return;
  sizeFrame=requestAnimationFrame(()=>{
   sizeFrame=0;
   if(!board.isConnected)return;
   const box=board.getBoundingClientRect();
   if(!box.width||!box.height)return;
   const size=Math.round(box.width)+'x'+Math.round(box.height);
   if(size!==lastSize){draw();}
  });
 }
 if(typeof ResizeObserver==='function'){
  sizeObserver=new ResizeObserver(queueSize);
  sizeObserver.observe(board);
 }else if(root?.addEventListener)listen(root,'resize',queueSize);
 rootEl._mwPlaybackCleanup=()=>{
  cancelAnimationFrame(sizeFrame);cancelAnimationFrame(dragFrame);
  stopMarker();events.abort();
  sizeObserver?.disconnect();
 };
}
const api={FIRMS,DISPLAY,COMPACT,MICRO,REGIONS,firmIndex,aggregate,daily,periodSeries,periodAt,limit,treemap,reviewedTreemap,marketTiles,colorLevel,colorPosition,windowPalette,tileTypography,initialDay,latestUpdate,playbackIndices,nextPlaybackDay,trendGeometry,trendPointAt,render};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root)root.MarketWidth=api;
})(typeof window!=='undefined'?window:typeof globalThis!=='undefined'?globalThis:null);
