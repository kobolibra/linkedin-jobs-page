/* Separate unfinished exposure from completed, observed listing lifetimes.
 * firstSeen is stable across reposts; expiredAt is an observed status transition.
 * Retained records are not a complete event log: weekly balance is not stock change.
 */
(function(){
  const DAY=864e5;
  const BINS=[
    {v:'0',label:'今天',en:'Today',min:0,max:1,tier:'fresh'},
    {v:'1-7',label:'1–7 天',en:'1–7 days',min:1,max:8,tier:'fresh'},
    {v:'8-14',label:'8–14 天',en:'8–14 days',min:8,max:15,tier:'mid'},
    {v:'15-21',label:'15–21 天',en:'15–21 days',min:15,max:22,tier:'stale'},
    {v:'22-28',label:'22–28 天',en:'22–28 days',min:22,max:29,tier:'stale'},
    {v:'29+',label:'≥29 天',en:'29+ days',min:29,max:Infinity,tier:'stale'}
  ];
  const quant=(a,p)=>{if(!a.length)return null;const i=(a.length-1)*p,lo=Math.floor(i);return a[lo]+(a[Math.ceil(i)]-a[lo])*(i-lo);};
  const num=n=>n==null?'—':String(Math.round(n*10)/10);
  const pct=(n,d)=>d?Math.round(n/d*100)+'%':'—';
  const signed=n=>(n>0?'+':'')+n;
  function stats(values){
    const a=[...values].sort((x,y)=>x-y);
    return {n:a.length,values:a,median:quant(a,.5),mean:a.length?a.reduce((s,n)=>s+n,0)/a.length:null,q1:quant(a,.25),q3:quant(a,.75)};
  }
  function summarize(records,now=Date.now()){
    const s={total:0,active:0,expired:0,regions:{},missingStart:0,missingEnd:0,invalidOrder:0,
      reasons:{confirmed:0,snapshot:0,other:0},weeks:Array.from({length:4},()=>({added:0,closed:0,durations:[]}))};
    // Every listing-age/lifetime metric begins on immutable firstSeen.
    // Only the separate weekly publishing-flow counts use latest posting evidence.
    const active=[],activeLifetimes=[],closed=[];
    for(const r of records||[]){
      if(!r)continue;
      const expired=r.status==='expired',region=['CN','HK','SG'].includes(r.region)?r.region:'OTHER';
      s.total++;s[expired?'expired':'active']++;s.regions[region]=(s.regions[region]||0)+1;
      const cal=window.JobDates;
      const today=cal.dayStart(cal.key(now));
      const start=cal.dayStart(cal.key(r.date));
      const end=cal.dayStart(cal.key(r.expiredAt));
      const validStart=Number.isFinite(start)&&start<=today,validEnd=Number.isFinite(end)&&end<=today;
      const age=validStart?(today-start)/DAY:NaN;
      // The weekly publishing flow is an event count, NOT a listing-age metric.
      const posted=cal.dayStart(cal.key(r.postingDate||r.date));
      const postingAge=Number.isFinite(posted)?(today-posted)/DAY:NaN;
      if(Number.isFinite(postingAge)&&postingAge>=0){
        const w=Math.floor(postingAge/7);
        if(w<4)s.weeks[w].added++;
      }
      if(!expired&&Number.isFinite(age))active.push(age);
      if(!validStart)s.missingStart++;
      if(!expired){
        if(validStart)activeLifetimes.push(age);
        continue;
      }
      s.reasons[/^linkedin_(closed|removed)$/.test(r.expiredReason)?'confirmed':r.expiredReason==='missing_from_full_company_snapshot'?'snapshot':'other']++;
      if(!validEnd){s.missingEnd++;continue;}
      if(validStart&&end<start){s.invalidOrder++;continue;}
      // Compare published and closed events using identical local-day windows.
      const closeAge=(today-end)/DAY;
      const w=Math.floor(closeAge/7);
      if(w<4)s.weeks[w].closed++;
      if(validStart){
        const duration=(end-start)/DAY;closed.push(duration);
        if(w<4)s.weeks[w].durations.push(duration);
      }
    }
    s.open=stats(active);s.close=stats(closed);
    s.open.buckets=BINS.map(b=>({...b,count:active.filter(n=>n>=b.min&&n<b.max).length}));
    s.weeks=s.weeks.map(w=>({...w,balance:w.added-w.closed,close:stats(w.durations)}));
    s.oldActive=active.filter(d=>d>=30).length;
    s.beyondQ3=s.close.n?activeLifetimes.filter(d=>d>s.close.q3).length:0;
    return s;
  }
  const english=()=>/^en\b/i.test(document.documentElement.lang);
  const roles=n=>n===1?'role':'roles';
  const dayUnit=n=>english()?(num(n)==='1'?'day':'days'):'天';
  const days=n=>n==null?'—':`${num(n)} ${dayUnit(n)}`;
  function range({q1,q3,n}){
    if(!n)return '';
    const span=num(q1)===num(q3)?days(q1):`${num(q1)}–${num(q3)} ${english()?'days':'天'}`;
    return (english()?'Middle 50%: ':'中间 50%：')+span;
  }
  function change(current,previous){
    const d=current-previous,en=english();
    if(!d)return en?'unchanged':'与前 7 天持平';
    const percent=previous>=5?Math.round(Math.abs(d)*100/previous):0;
    const delta=percent?signed(Math.sign(d)*percent)+'%':'';
    if(en)return (d>0?'up ':'down ')+Math.abs(d)+(delta?` (${delta})`:'');
    return '比前 7 天'+(d>0?'增加 ':'减少 ')+Math.abs(d)+' 个'+(delta?`（${delta}）`:'');
  }
  function insights(s){
    if(!s.total)return [];
    const en=english(),notes=[],a=s.weeks[0],b=s.weeks[1];
    if(!s.active)notes.push(en?'No active roles.':'当前没有有效职位。');
    if(!s.missingStart&&!s.missingEnd&&!s.invalidOrder&&a.added+a.closed+b.added+b.closed===0){
      notes.push(en?'No postings, reposts or closures were recorded in the past 14 days.':'近 14 天未记录到发布、重发或关闭。');
    }else{
      const added=change(a.added,b.added),closed=change(a.closed,b.closed);
      if(en){
        const flow=a.balance>0?`Postings exceeded closures by ${a.balance}`:a.balance<0?`Closures exceeded postings by ${-a.balance}`:'Postings and closures were equal';
        notes.push(`Past 7 days vs. prior 7 days: ${a.added} ${roles(a.added)} posted or reposted, ${added}; ${a.closed} marked closed, ${closed}. ${flow}.`);
      }else{
        const flow=a.balance>0?`发布和重发比关闭多 ${a.balance} 个`:a.balance<0?`关闭比发布和重发多 ${-a.balance} 个`:'发布和重发数与关闭数相同';
        notes.push(`近 7 天发布或重发 ${a.added} 个职位，${added}；标记关闭 ${a.closed} 个，${closed}。${flow}。`);
      }
    }
    if(a.close.n>=5&&b.close.n>=5){
      const d=a.close.median-b.close.median;
      if(en){
        const delta=Math.abs(d)<.05?'unchanged':days(Math.abs(d))+(d>0?' longer':' shorter');
        notes.push(`Median time to closure: ${days(a.close.median)} for ${a.close.n} roles in the past 7 days, ${delta} compared with ${days(b.close.median)} for ${b.close.n} roles in the previous 7 days.`);
      }else{
        const delta=Math.abs(d)<.05?'基本持平':(d>0?'延长 ':'缩短 ')+days(Math.abs(d));
        notes.push(`近 7 天关闭的 ${a.close.n} 个职位，关闭用时中位数为 ${days(a.close.median)}；前 7 天为 ${days(b.close.median)}（${b.close.n} 个职位），${delta}。`);
      }
    }else if(s.close.n){
      notes.push(en
        ?`Too few dated closures to compare time to closure: ${a.close.n} in the past 7 days and ${b.close.n} in the previous 7 days.`
        :`近 7 天和前 7 天可计算关闭用时的职位分别有 ${a.close.n} 个和 ${b.close.n} 个，样本不足以比较。`);
    }
    if(s.close.n>=5&&s.close.mean-s.close.median>=2&&s.close.mean>s.close.median*1.25){
      const gap=days(s.close.mean-s.close.median);
      notes.push(en
        ?`Longer listings raised the average time to closure ${gap} above the median. The median better reflects a typical listing.`
        :`长周期职位拉高了平均数：平均关闭用时比中位数高 ${gap}，中位数更能反映典型情况。`);
    }
    if(s.open.n){
      const n=s.open.n,old=s.oldActive,share=pct(old,n);
      if(en){
        const known=n===s.active?'':' with known dates';
        let note=`${old} of ${n} active ${roles(n)}${known} (${share}) ${old===1?'was':'were'} first recorded at least 30 days ago.`;
        if(s.close.n>=10)note+=` ${s.beyondQ3} active ${roles(s.beyondQ3)} ${s.beyondQ3===1?'is':'are'} older than the 75th percentile for time to closure (${days(s.close.q3)}).`;
        notes.push(note);
      }else{
        let note=`${n} 个${n===s.active?'':'有日期记录的'}有效职位中，${old} 个（${share}）距首次记录已满 30 天。`;
        if(s.close.n>=10)note+=`${s.beyondQ3} 个有效职位已超过历史关闭用时的第 75 百分位数（${days(s.close.q3)}）。`;
        notes.push(note);
      }
    }
    return notes;
  }
  window.CompanyInsight={summarize,insights};
  const $=id=>document.getElementById(id),panel=$('coPanel');
  if(!panel)return;
  // This panel owns both static and generated strings. Never translate a
  // completed sentence, a company name or a status via the global word map.
  function localizeLabels(){
    const en=english(),find=selector=>panel.querySelector(selector);
    const clear=en?'Clear organization filter':'清除机构筛选';
    $('coClose').title=clear;
    $('coClose').setAttribute('aria-label',clear);
    find('.co-eyebrow').textContent=en?'Company Insight':'机构概览';
    function metric(id,label,title){
      const el=$(id).previousElementSibling;
      el.textContent=label;
      if(title)el.title=title;
    }
    metric('coCount',en?'Active roles':'有效职位');
    metric('coFresh',en?'Posted or reposted':'发布或重发',
      en?'Roles posted or reposted in the past 7 days, including those since marked closed.':'近 7 天发布或重发的职位，包含其后标记关闭的职位。');
    metric('coMed',en?'Median age':'在招天数中位数',
      en?'Median days since active roles were first recorded. Reposts do not reset the clock.':'有效职位距首次记录的天数中位数，重发不重置。');
    metric('coMean',en?'Mean age':'平均在招天数',
      en?'Average days since active roles were first recorded. Reposts do not reset the clock.':'有效职位距首次记录的平均天数，重发不重置。');
    const median=en?'Median':'中位数',average=en?'Average':'平均数';
    // Preserve the nested hints, legend swatches and live sample size.
    find('#coHistSec .co-h').firstChild.textContent=en?'Active roles by age':'有效职位在招时长';
    find('#coHistSec .co-hint').textContent=en?'Select to filter':'点击筛选';
    find('#coAxisSec .co-h').firstChild.textContent=en?'Listing age distribution':'在招天数分布';
    find('.co-sw-med').nextSibling.textContent=median;
    find('.co-sw-mean').nextSibling.textContent=average;
    const heading=find('#coCloseSec .co-h');
    heading.firstChild.textContent=en?'Time to closure':'关闭用时';
    heading.title=en?'Days from the first record to the observed closure. Reposts do not reset the start date.':'从首次记录到标记关闭的天数。重新发布不重置起点。';
    $('coCloseSample').title=en?'Closed roles with a measurable duration / all closed roles':'可计算时长的关闭职位数 / 关闭职位总数';
    metric('coCloseMed',median);
    metric('coCloseMean',average);
    find('.co-foot .co-h').textContent=en?'Hiring activity':'招聘分析';
    find('.co-history summary').textContent=en?'Past four weeks':'近 4 周明细';
    $('coRhythm').setAttribute('aria-label',en?'Postings, reposts and closures in four consecutive 7-day periods':'最近四个 7 天时段的发布、重发与关闭职位');
  }
  function rhythm(weeks){
    const en=english();
    // Today is day zero. The labels must match floor(age / 7) exactly.
    const periods=en?['Past 7 days','Prior 7 days','14–20 days ago','21–27 days ago']:['近 7 天','前 7 天','14–20 天前','21–27 天前'];
    const balance=en?'Posted or reposted roles minus observed closures among retained records. Not the change in active roles: reopened and deleted listings are not tracked as separate events.':'保留记录中的发布和重发数减去关闭数。差额不等于有效职位数量变化，重开和已清理的记录不计为独立事件。';
    const posted=en?'Roles posted or reposted, counted once by latest posting date.':'按最近一次发布或重发日期统计，每个职位只计一次。';
    return `<thead><tr><th scope="col">${en?'Period':'时段'}</th><th scope="col" title="${posted}">${en?'Posted':'发布'}</th><th scope="col">${en?'Closed':'关闭'}</th><th scope="col" title="${balance}">${en?'Balance':'差额'}</th></tr></thead><tbody>`
      +weeks.map((w,i)=>`<tr><th scope="row">${periods[i]}</th><td>${w.added}</td><td>${w.closed}</td><td>${signed(w.balance)}</td></tr>`).join('')+'</tbody>';
  }
  function quality(s){
    const en=english(),gaps=[];
    if(s.missingStart)gaps.push(en?`${s.missingStart} with no valid start date`:`${s.missingStart} 条缺可用起始日期`);
    if(s.missingEnd)gaps.push(en?`${s.missingEnd} with no valid closure date`:`${s.missingEnd} 条缺可用关闭日期`);
    if(s.invalidOrder)gaps.push(en?`${s.invalidOrder} with closure before the start`:`${s.invalidOrder} 条起止日期倒置`);
    if(!gaps.length)return '';
    return en?`Excluded from the relevant duration metrics: ${gaps.join('; ')}.`:`未纳入对应时长计算：${gaps.join('；')}。`;
  }
  function draw(s,ageSel){
    const en=english();
    $('coRegions').innerHTML=['CN','HK','SG','OTHER'].filter(k=>s.regions[k]).map(k=>{
      const label=k==='OTHER'?(en?'Other':'其他'):k,n=s.regions[k];
      const title=en?`${label}: ${n} ${roles(n)} in total, including closed roles`:`${label} 全部记录 ${n} 个（含已关闭）`;
      return `<span class="co-chip" data-region="${k}" title="${title}"><i></i>${label} ${n}</span>`;
    }).join('');
    $('coStatus').innerHTML=`<span class="co-status-active">${en?'Active':'有效'} <b>${s.active}</b></span><span class="co-status-expired"><span>${en?'Closed':'已关闭'}</span><b>${s.expired.toLocaleString(en?'en-US':'zh-CN')}</b></span>`;
    const {confirmed,snapshot,other}=s.reasons;
    $('coStatus').title=en?`Closed or removed on LinkedIn: ${confirmed}; missing from a full company snapshot: ${snapshot}; other or unknown: ${other}`:`关闭依据：LinkedIn 关闭/移除 ${confirmed}；完整抓取中消失 ${snapshot}；其他或未记录 ${other}`;
    $('coCount').textContent=s.active;
    $('coFresh').textContent=s.weeks[0].added;
    const ageValue=n=>n==null?'—':`${num(n)} <small>${dayUnit(n)}</small>`;
    $('coMed').innerHTML=ageValue(s.open.median);
    $('coMean').innerHTML=ageValue(s.open.mean);
    $('coHistSec').hidden=!s.open.n;
    // All age bars share the actual active/dated population denominator.
    const max=Math.max(1,s.open.n);
    $('coHist').innerHTML=s.open.buckets.map(b=>{
      const selected=ageSel===b.v;
      const label=en?b.en:b.label;
      const title=en?`${b.count} active ${roles(b.count)}; filter listings by date first recorded`:`有效 ${b.count} 个；按首次记录日期筛选职位列表`;
      return `<button type="button" class="co-bar ${b.tier}${!b.count?' empty':''}${selected?' active':''}" data-age="${b.v}" aria-pressed="${selected}"${!b.count?' disabled':''} title="${title}">`
        +`<span class="co-bar-l">${label}</span><span class="co-bar-t"><span class="co-bar-f" data-w="${b.count/max*100}"></span></span>`
        +`<span class="co-bar-v tnum">${b.count}</span><span class="co-bar-p tnum">${pct(b.count,s.open.n)}</span></button>`;
    }).join('');
    $('coAxisSec').hidden=s.open.n<3;
    if(s.open.n>=3){
      const span=Math.max(s.open.values[s.open.n-1],1),pos=d=>d/span*100,groups=new Map();
      for(const age of s.open.values)groups.set(age,(groups.get(age)||0)+1);
      $('coPlot').innerHTML=`<span class="co-band" title="${range(s.open)}" style="left:${pos(s.open.q1)}%;width:${pos(s.open.q3)-pos(s.open.q1)}%"></span>`
        +[...groups].map(([age,n])=>{
          const title=en?`${days(age)} since first recorded: ${n} active ${roles(n)}`:`距首次记录 ${days(age)}：${n} 个有效职位`;
          return `<span class="co-tick" style="left:${pos(age)}%;width:${Math.min(4,1+Math.log2(n))}px" title="${title}"></span>`;
        }).join('')
        +`<span class="co-mk co-mean" title="${en?'Average: ':'平均数：'}${days(s.open.mean)}" style="left:${pos(s.open.mean)}%"></span><span class="co-mk co-med" title="${en?'Median: ':'中位数：'}${days(s.open.median)}" style="left:${pos(s.open.median)}%"></span>`;
      $('coScale').innerHTML=`<span>${days(0)}</span><span>${days(span)}</span>`;
    }else{
      $('coPlot').textContent=$('coScale').textContent='';
    }
    $('coOpenRange').textContent=range(s.open);
    $('coCloseSec').hidden=!s.expired;
    $('coCloseSample').textContent=`${s.close.n} / ${s.expired}${en?'':' 个'}`;
    $('coCloseMed').textContent=days(s.close.median);
    $('coCloseMean').textContent=days(s.close.mean);
    $('coCloseRange').textContent=range(s.close);
    $('coRhythm').innerHTML=rhythm(s.weeks);
    $('coFoot').innerHTML=insights(s).map(note=>`<p class="co-note">${note}</p>`).join('');
    $('coQuality').textContent=quality(s);
    requestAnimationFrame(()=>{
      if(!panel.classList.contains('on'))return;
      panel.classList.add('in');
      $('coHist').querySelectorAll('.co-bar-f').forEach(f=>{f.style.width=f.dataset.w+'%';});
    });
  }
  let current=null;
  function render(comp,records,ageSel){
    const asOf=(typeof snapshotUpdatedAt==='string'&&snapshotUpdatedAt)||Date.now();
    const s=summarize(records,asOf);
    if(!comp||!s.total){
      current=null;
      panel.classList.remove('on','in');document.body.classList.remove('co-open');return;
    }
    current={s,ageSel};
    $('coName').textContent=comp;$('coName').title=comp;
    panel.classList.add('on');document.body.classList.add('co-open');
    draw(s,ageSel);
  }
  // The filter toolbar wraps and grows when the block list opens. A fixed
  // sticky offset can put the company heading and close button underneath it.
  const toolbar=$('roles');
  if(toolbar&&window.ResizeObserver){
    let frame=0,previousHeight=-1;
    new ResizeObserver(()=>{
      if(frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;const height=toolbar.offsetHeight;
        if(height!==previousHeight){previousHeight=height;panel.style.setProperty('--co-toolbar',height+'px');}
      });
    }).observe(toolbar);
  }
  localizeLabels();
  window.addEventListener('languagechangeui',()=>{
    localizeLabels();
    if(current)draw(current.s,current.ageSel);
  });
  $('coHist').addEventListener('click',e=>{
    const b=e.target.closest('.co-bar');
    if(!b||b.disabled||b.classList.contains('empty'))return;
    ageEl.value=ageEl.value===b.dataset.age?'all':b.dataset.age;apply();
  });
  $('coClose').addEventListener('click',()=>{companyEl.value='all';apply();});
  window.renderCo=render;
})();
