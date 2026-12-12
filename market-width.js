/* Market Width: one integrated 18-institution market map. Muted neutral
   placeholders indicate zero new postings (no visible zero digits). Positive
   posting tiles preserve their relative count proportions, with a tiny visual
   floor for genuinely unreadable cells. Positive and zero-value tiles share
   the regular squarified treemap with no forced center or perimeter bands.
   Counts use each role's original firstSeen day, never its repost day. */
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
/* Shared typographic scale: generous and large rectangles use the SAME
   18/26px hierarchy. Only genuinely constrained cells step down; approved
   compact names are tried before squeezing letterforms to micro type. */
function tileTypography(w,h){
 const area=w*h;
 if(w>=210&&h>=95&&area>=24500)return {tier:'feature',name:18,count:26,gap:6};
 if(w>=145&&h>=76&&area>=11500)return {tier:'large',name:18,count:26,gap:6};
 if(w>=78&&h>=56&&area>=6000)return {tier:'medium',name:15,count:21,gap:3};
 return {tier:'small',name:11,count:15,gap:2};
}
function fitTileContent(button,rect,zero){
 const face=button.querySelector('.mw-tile-face');
 const name=button.querySelector('.mw-tile-name');
 const count=button.querySelector('.mw-tile-count');
 const lockup=button.querySelector('.mw-tile-lockup');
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
   The default is the latest ended day, regardless of daily posting volume. */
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
function initialDay(series,updatedAt){
 const last=series.keys.length-1;
 if(!Number.isFinite(updatedAt))return last;
 for(let day=last;day>=0;day--)if(dayEnd(series.keys[day])<=updatedAt)return day;
 return last;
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
 const listen=(node,type,handler)=>node?.addEventListener(type,handler,{signal:events.signal});
 const series=aggregate(rows,days),last=series.keys.length-1;
 const strip=el('marketWidthStrip');
 const updatedAt=latestUpdate(rows);
 let day=initialDay(series,updatedAt);
 let region='all',selectedFirm=null,lastSize='';
 const loopDays=playbackIndices(series.keys.length),PLAY_INTERVAL_MS=7600,INSPECTION_HOLD_MS=12000,DISSOLVE_MS=1300;
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const motionButton=el('trendMotion');
 // Keep the reader's explicit pause through tab and employer-mode changes.
 // A temporary inspection hold must never undo it.
 let paused=motionButton?.getAttribute('aria-pressed')==='true';
 let playing=!motion.matches&&!paused,started=false,playTimer=null,manualTimer=null;
 let inView=typeof IntersectionObserver!=='function',boardHover=false;
 let sizeObserver=null,visibilityObserver=null,previousFrame=null,dissolveTimer=null;
 let markerRaf=null,trendDay=null,trendRegion=null;
 const clearPlayTimer=()=>{if(playTimer!==null){clearTimeout(playTimer);playTimer=null;}};
 const clearManualTimer=()=>{if(manualTimer!==null){clearTimeout(manualTimer);manualTimer=null;}};
 const finishDissolve=()=>{
  if(dissolveTimer!==null){clearTimeout(dissolveTimer);dissolveTimer=null;}
  previousFrame?.remove();previousFrame=null;
  board.classList.remove('mw-new-frame','is-revealed');
 };
 function dissolveDay(next){
  if(next===day)return;
  finishDissolve();
  if(motion.matches){day=next;draw();return;}
  // Keep the previous complete treemap painted in an inert overlay while
  // the next complete snapshot slowly emerges underneath. No sliding tiles,
  // intermediate false shapes, label reflow or changes to the data model.
  const previous=board.cloneNode(true);
  previous.removeAttribute('id');
  previous.className='mw-previous-frame';
  previous.setAttribute('aria-hidden','true');
  previous.inert=true;
  previous.querySelectorAll('button').forEach(button=>{button.tabIndex=-1;});
  board.after(previous);previousFrame=previous;
  board.classList.add('mw-new-frame');
  day=next;draw();
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(previousFrame!==previous)return;
   previous.classList.add('is-fading');
   board.classList.add('is-revealed');
  }));
  dissolveTimer=setTimeout(finishDissolve,DISSOLVE_MS+80);
 }
 const canAdvance=()=>playing&&inView&&!document.hidden&&!boardHover&&!board.contains(document.activeElement);
 const schedulePlay=()=>{
  clearPlayTimer();
  if(!canAdvance()||loopDays.length<2)return;
  playTimer=setTimeout(()=>{
   playTimer=null;
   if(!canAdvance())return;
   dissolveDay(nextPlaybackDay(day,loopDays));schedulePlay();
  },PLAY_INTERVAL_MS);
 };
 const startIfVisible=()=>{
  if(!inView||!playing||loopDays.length<2)return;
  // The initial frame already shows the latest complete day. Do not flash
  // backward to day one when the chart first enters the viewport.
  if(!started)started=true;
  board.classList.add('is-playing');schedulePlay();
 };
 // Manual inspection takes precedence. Restart the seven-day sequence after
 // an idle window, preserving the complete 30-day strip for exploration.
 const pauseForInspection=()=>{
  clearPlayTimer();clearManualTimer();finishDissolve();playing=false;
  board.classList.remove('is-playing');
  if(motion.matches||paused)return;
  manualTimer=setTimeout(()=>{
   manualTimer=null;if(motion.matches||paused)return;
   playing=true;started=true;
   board.classList.add('is-playing');
   dissolveDay(loopDays[0]);schedulePlay();
  },INSPECTION_HOLD_MS);
 };
 listen(motionButton,'click',()=>{
  paused=!paused;
  motionButton.setAttribute('aria-pressed',String(paused));
  motionButton.title=paused?'Resume automatic dates':'Pause automatic dates';
  clearPlayTimer();clearManualTimer();finishDissolve();
  playing=!motion.matches&&!paused;
  board.classList.remove('is-playing');
  if(playing)startIfVisible();
 });
 listen(motion,'change',()=>{
  clearPlayTimer();clearManualTimer();finishDissolve();playing=!motion.matches&&!paused;
  board.classList.toggle('is-playing',playing);
  if(playing)startIfVisible();
 });
 const datum=i=>series.counts[region][day][i];
 const label=i=>{
  const n=datum(i),what=n>0?fmt(n)+' new '+(n===1?'role':'roles'):'No new roles';
  return DISPLAY[i]+' · '+what+' · '+series.keys[day]+' · '+(region==='all'?'all regions':region);
 };
 const quietDetail=()=>{if(selectedFirm===null){detail.textContent='';detail.hidden=true;}};
 const explain=i=>{detail.textContent=label(i);detail.hidden=false;};
 function draw(){
  const data=daily(series,region,day),values=data.values;
  rootEl.classList.toggle('is-all-zero',data.firms===0);
  const width=Math.max(1,Math.round(board.getBoundingClientRect().width||540));
  const height=Math.max(1,Math.round(board.getBoundingClientRect().height||320));
  const tiles=marketTiles(values,width,height);
  // Keep the 18 live tile nodes stable. During autoplay, an inert overlay
  // retains the old frame while the new, complete geometry dissolves in.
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
   if(!zero)button.style.setProperty('--mw-tone',colorPosition(tile.count));
   else button.style.removeProperty('--mw-tone');
   button.dataset.layout=type.tier;button.dataset.zero=String(zero);
   button.setAttribute('aria-label',label(tile.i));
   button.setAttribute('aria-pressed',String(selectedFirm===tile.i));
   button.title=label(tile.i);
   button.style.left=(tile.x/width*100).toFixed(5)+'%';
   button.style.top=(tile.y/height*100).toFixed(5)+'%';
   button.style.width=(tile.w/width*100).toFixed(5)+'%';
   button.style.height=(tile.h/height*100).toFixed(5)+'%';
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
   if(button)fitTileContent(button,tile,tile.zero);
  }
  count.textContent=fmt(data.total);firms.textContent=data.firms+'/18';
  date.textContent=prettyDate(series.keys[day]);date.title=dates.fullDay(series.keys[day]);date.setAttribute('aria-label',series.keys[day]);
  date.dataset.partial=String(!isComplete(series.keys[day],updatedAt));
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
   button.title=prettyDate(series.keys[i])+' · '+fmt(n)+' new '+(n===1?'role':'roles');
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
  pauseForInspection();
  const to=Math.max(0,Math.min(last,next));if(to===day)return;day=to;draw();
 }
 function chooseRegion(value){
  if(!REGIONS.includes(value)||value===region)return;
  finishDissolve();region=value;draw();schedulePlay();
 }
 listen(board,'pointerenter',()=>{boardHover=true;clearPlayTimer();});
 listen(board,'pointerleave',()=>{boardHover=false;schedulePlay();});
 listen(document,'visibilitychange',schedulePlay);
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
  clearPlayTimer();
 });
 listen(board,'focusout',e=>{
  if(e.target.closest('.mw-tile'))quietDetail();
  requestAnimationFrame(schedulePlay);
 });
 listen(board,'click',e=>{
  pauseForInspection(); // Inspecting a firm must never be interrupted by a loop tick.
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
 if(inView)startIfVisible();
 if(typeof IntersectionObserver==='function'){
  visibilityObserver=new IntersectionObserver(entries=>{
   inView=entries.some(entry=>entry.isIntersecting);
   startIfVisible();
  },{threshold:0.01});
  visibilityObserver.observe(rootEl.closest('.ac-col-market')||rootEl);
 }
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
   if(size!==lastSize){finishDissolve();draw();}
  });
 }
 if(typeof ResizeObserver==='function'){
  sizeObserver=new ResizeObserver(queueSize);
  sizeObserver.observe(board);
 }else if(root?.addEventListener)listen(root,'resize',queueSize);
 rootEl._mwPlaybackCleanup=()=>{
  cancelAnimationFrame(sizeFrame);
  clearPlayTimer();clearManualTimer();finishDissolve();stopMarker();events.abort();
  visibilityObserver?.disconnect();sizeObserver?.disconnect();
 };
}
const api={FIRMS,DISPLAY,COMPACT,MICRO,REGIONS,firmIndex,aggregate,daily,limit,treemap,marketTiles,colorLevel,colorPosition,tileTypography,initialDay,latestUpdate,playbackIndices,nextPlaybackDay,trendGeometry,trendPointAt,render};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root)root.MarketWidth=api;
})(typeof window!=='undefined'?window:typeof globalThis!=='undefined'?globalThis:null);
