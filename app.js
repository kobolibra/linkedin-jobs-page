/*
 * LinkedIn 金融职位 · 页面逻辑
 * 依赖：jobs.json
 */
function storageGet(key, session=false){if(!session&&globalThis.AccountPreferences&&['favs','blocked','blockedKw','reads'].includes(key))return globalThis.AccountPreferences.get(key);try{return (session?sessionStorage:localStorage).getItem(key);}catch{return null;}}
function storageSet(key,value,session=false){if(!session&&globalThis.AccountPreferences?.set(key,value))return;try{(session?sessionStorage:localStorage).setItem(key,value);}catch{}}
function storageList(key){try{const list=JSON.parse(storageGet(key)||"[]");return Array.isArray(list)?list.filter(x=>typeof x==="string"):[];}catch{return [];}}
const IC={
  star:'<svg class="star-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2.6 15.09 8.86 22 9.87 17 14.74 18.18 21.62 12 18.37 5.82 21.62 7 14.74 2 9.87 8.91 8.86 12 2.6"/></svg>',
  ban:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  chevron:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="21" x2="12" y2="3"/><polyline points="3 12 12 3 21 12"/></svg>',
  rows:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>'
};
const HALF_CIRCLE='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 3.5 A8.5 8.5 0 0 1 12 20.5 Z" fill="currentColor" stroke="none"/></svg>';
const tbtn=document.getElementById('themeToggle');
tbtn.innerHTML='<span class="tt-ic tt-half">'+HALF_CIRCLE+'</span>';
function setTheme(t){
  document.documentElement.setAttribute('data-theme',t);
  tbtn.setAttribute('data-mode',t);
  tbtn.setAttribute('aria-checked',t==='dark'?'true':'false');
  tbtn.setAttribute('aria-label',t==='dark'?'Switch to light mode':'Switch to dark mode');
  storageSet('theme',t);
  // Browser chrome (mobile address bar, tab strip) matches the page ground.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',t==='dark'?'#132333':'#f6f6f6');
}
setTheme(storageGet('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
tbtn.addEventListener('click',()=>setTheme(document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark'));
document.getElementById('totop').innerHTML=IC.up;
document.getElementById('favToggle').innerHTML=IC.star+'<span>收藏</span>';
const dbtn=document.getElementById('densityToggle');
dbtn.innerHTML=IC.rows+'<span>紧凑</span>';
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
if(!reduce)document.body.classList.add('anim');
/* Chart text keeps one rendered size at every chart width. SVG text is sized in
   user units, so each chart SVG carries --u (user units per CSS pixel) and the
   stylesheet sizes text as calc(px * var(--u)). Kept current on resize/rotation. */
// ResizeObserver fires during layout. Batch the measurements, then write
// styles on the next frame so text reflow cannot re-enter this delivery.
const pendingCharts=new Set();
let chartFrame=0;
const chartUnits=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
  for(const {target} of entries){
    if(target.isConnected)pendingCharts.add(target);
    else chartUnits.unobserve(target);
  }
  if(!chartFrame&&pendingCharts.size)chartFrame=requestAnimationFrame(()=>{
    chartFrame=0;
    const updates=[];
    for(const svg of pendingCharts)if(svg.isConnected)updates.push([svg,chartScale(svg)]);
    pendingCharts.clear();
    for(const [svg,scale] of updates)setChartUnits(svg,scale);
  });
}):null;
function chartScale(svg){
  const width=svg.getBoundingClientRect().width,box=svg.viewBox?.baseVal;
  return width>0&&box?.width?(box.width/width).toFixed(4):null;
}
function setChartUnits(svg,scale=chartScale(svg)){
  if(scale&&svg.style.getPropertyValue('--u')!==scale)svg.style.setProperty('--u',scale);
}
window.watchChartUnits=svg=>{if(!svg)return;setChartUnits(svg);chartUnits?.observe(svg);};
const REGIONS={CN:{label:"中国大陆"},HK:{label:"香港"},SG:{label:"新加坡"},OTHER:{label:"其他"}};
const norm=loc=>{const u=(loc||"OTHER").toUpperCase();return REGIONS[u]?u:"OTHER";};
const cityOf=job=>{
  if(norm(job?.location)!=="CN")return "";
  const city=String(job?.city||"").trim();
  if(city)return city;
  const raw=String(job?.locationRaw||"").split(",")[0].trim();
  return raw||"N/A";
};
const companyKey=name=>String(name||"").trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"");
const canonicalCompany=name=>{
  const raw=String(name||"").trim(),key=companyKey(raw);
  const aliases={
    jpmorganchase:"JPMorgan Chase",jpmorgan:"JPMorgan Chase",
    bnp:"BNP Paribas",bnpparibas:"BNP Paribas",
    societegenerale:"Societe Generale",
    dbs:"DBS Bank",dbsbank:"DBS Bank",
    deutschebank:"Deutsche Bank",goldmansachs:"Goldman Sachs",
    blackrock:"BlackRock",blackrockassetmanagement:"BlackRock"
  };
  return aliases[key]||raw;
};
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
function jobTitleHtml(job){
  const grade=job.globalGrade;
  const suffix=typeof grade==='string'&&/^(?:Band [1-9]\d*(?: \/ [1-9]\d*)*(?: \/ Managing Director)?|Managing Director)$/.test(grade)?' · '+esc(grade):'';
  return '<span class="job-title-text">'+esc(String(job.title||"").replace(/(\p{Script=Han})([a-zA-Z])|([a-zA-Z])(\p{Script=Han})/gu,m=>m.split("").join(" ")))+'</span>'+suffix;
}
function safeJobLink(value){try{const url=new URL(String(value));return url.protocol==="https:"&&(url.hostname==="linkedin.com"||url.hostname.endsWith(".linkedin.com"))?url.href:"#";}catch{return "#";}}
// Salary belongs to the row model, not a post-render decoration. Both
// responsive slots use the same escaped fields and preserve disclosed history.
function jobSalaryMarkup(job,slot,id){
  const salary=String(job.salary??"").trim();
  if(!salary)return "";
  const history=Array.isArray(job.salaryHistory)?job.salaryHistory.filter(v=>typeof v==="string"&&v.trim()).map(v=>v.trim()):[];
  const previous=String(job.salaryPrevious??"").trim();
  if(!history.length&&previous&&previous!==salary)history.push(previous);
  const current='<span class="salary-current">'+esc(salary)+'</span>';
  const previousItems=history.map(v=>'<del>'+esc(v)+'</del>').join("");
  if(slot==="mobile"&&history.length){
    const panelId="salary-history-"+encodeURIComponent(id);
    return '<button type="button" class="salary-ref salary-ref-mobile has-history" title="'+esc(salary)+'" aria-expanded="false" aria-controls="'+esc(panelId)+'" aria-label="'+esc("薪资 "+salary+"；查看历史薪资")+'">'+current+'<span class="salary-caret" aria-hidden="true"></span></button>'+
      '<div class="salary-history-panel" id="'+esc(panelId)+'" hidden><span>历史薪资</span>'+previousItems+'<span>当前 '+esc(salary)+'</span></div>';
  }
  const label=history.length?"薪资历史 "+history.join("，")+"，当前薪资 "+salary:"薪资 "+salary;
  return '<span class="salary-ref salary-ref-'+slot+(history.length?' has-history':'')+'" title="'+esc(salary)+'" aria-label="'+esc(label)+'">'+previousItems+current+'</span>';
}
function safeJdHtml(raw){
  const tpl=document.createElement("template");tpl.innerHTML=String(raw||"");
  const allowed=new Set(["DIV","P","UL","OL","LI","STRONG","B","EM","I","BR","H3","H4","SPAN","INS","DEL"]);
  const clean=(node)=>{for(const child of [...node.childNodes]){if(child.nodeType===1){if(!allowed.has(child.tagName)){child.replaceWith(document.createTextNode(child.textContent||""));continue;}[...child.attributes].forEach(a=>child.removeAttribute(a.name));clean(child);}}};
  clean(tpl.content);trimJdBreaks(tpl.content);return tpl.innerHTML||esc(String(raw||""));
}
// Employer exports pad blocks with <br> runs ("…objectives<br><br><br></li></ul>").
// A block boundary already ends the line, so a <br> at a block's end or beside
// a block sibling only adds empty lines. Breaks inside inline runs are kept.
const JD_BLOCKS=new Set(["DIV","P","UL","OL","LI","H3","H4"]);
function trimJdBreaks(root){
  const blank=n=>n&&n.nodeType===3&&!n.textContent.trim();
  const isBr=n=>n&&n.nodeType===1&&n.tagName==="BR";
  const isBlock=n=>n&&n.nodeType===1&&JD_BLOCKS.has(n.tagName);
  const step=(n,dir)=>{let s=n[dir];while(blank(s))s=s[dir];return s;};
  for(const el of [...root.querySelectorAll("*")])if(JD_BLOCKS.has(el.tagName)){
    let last=el.lastChild;
    while(last&&(blank(last)||isBr(last))){const prev=last.previousSibling;if(isBr(last))last.remove();last=prev;}
  }
  for(const br of [...root.querySelectorAll("br")]){
    if(!br.parentNode)continue; // already removed with an earlier run (template nodes are never isConnected)
    let a=br,b=br;
    while(isBr(step(a,"previousSibling")))a=step(a,"previousSibling");
    while(isBr(step(b,"nextSibling")))b=step(b,"nextSibling");
    if(!isBlock(step(a,"previousSibling"))&&!isBlock(step(b,"nextSibling")))continue;
    for(let n=a,stop=step(b,"nextSibling");n&&n!==stop;){const next=n.nextSibling;if(isBr(n))n.remove();n=next;}
  }
}
const jdById=new Map();
// One small, deterministic partition per request; never download the entire JD corpus.
const jdDetailsPromises=new Map();
function jdShard(id){let hash=0;for(const char of String(id))hash=(hash*31+char.charCodeAt(0))>>>0;return (hash%256).toString(16).padStart(2,"0");}
function loadJdDetails(id){
  const shard=jdShard(id);
  if(!jdDetailsPromises.has(shard)){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    const promise=fetch(`jd-parts/${shard}.json`,{cache:"no-cache",signal:controller.signal})
      .then(r=>{if(!r.ok)throw new Error("Job description HTTP "+r.status);return r.json();})
      .then(doc=>{
        const details=doc&&typeof doc.details==="object"?doc.details:{};
        Object.entries(details).forEach(([key,entry])=>jdById.set(key,entry));
        return jdById;
      }).catch(error=>{jdDetailsPromises.delete(shard);throw error;})
      .finally(()=>clearTimeout(timer));
    jdDetailsPromises.set(shard,promise);
  }
  return jdDetailsPromises.get(shard);
}
const ROLE_CACHE_KEY="linkedin-role-intelligence-v82";
const ROLE_TAXONOMY_VERSION="ri-8.2.0";
const ROLE_CACHE_MAX_ENTRIES=400;
const ROLE_API_ENDPOINT="/api/role-intelligence/analyze";
function readRoleAnalysisCache(){try{const value=JSON.parse(storageGet(ROLE_CACHE_KEY)||"{}");return value&&typeof value==="object"?value:{};}catch{return {};}}
function writeRoleAnalysisCache(value){try{const entries=Object.entries(value);if(entries.length>ROLE_CACHE_MAX_ENTRIES){entries.sort((a,b)=>String(b[1]?.analyzedAt||"").localeCompare(String(a[1]?.analyzedAt||"")));value=Object.fromEntries(entries.slice(0,ROLE_CACHE_MAX_ENTRIES));}storageSet(ROLE_CACHE_KEY,JSON.stringify(value));}catch{}}
async function jdFingerprint(text){if(window.crypto?.subtle){const bytes=new TextEncoder().encode(String(text||""));const digest=await crypto.subtle.digest("SHA-256",bytes);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");}return String(text||"").slice(0,16000);}
// Block-aware plain text: keeps one line per paragraph / bullet so the worker's fallback cleaner can recognise
// headings and boilerplate paragraphs. (jdPlainText collapses everything onto one line and is only used for display.)
function jdBlockText(html){const tpl=document.createElement("template");tpl.innerHTML=String(html||"").replace(/<li\b[^>]*>/gi,"\n- ").replace(/<\/?(p|div|li|ul|ol|h[1-6]|tr|br)\b[^>]*>/gi,"\n");const text=tpl.content.textContent||"";return text.split("\n").map(line=>line.replace(/\s+/g," ").trim()).filter(Boolean).join("\n");}
// v4 request text: the preprocessed jd_text when the build produced one (schema jev-input-v4), otherwise the raw JD.
function roleRequestText(entry){const input=entry?.jevInput;if(input&&input.schema==="jev-input-v4"&&typeof input.jd_text==="string"&&input.jd_text.trim().length>=40)return input.jd_text;return jdBlockText(entry?.descriptionHtml||"")||String(entry?.descriptionText||entry?.description||"");}
function roleRequestData(card,entry){return {context:entry?.roleContext,truncated:entry?.jevInput?.evidence_flags?.includes("truncated"),jobId:card.dataset.id||"",title:card.querySelector(".job-title-text")?.textContent||card.querySelector(".job-title")?.textContent||"",company:card.dataset.comp||"",location:card.dataset.region||"",description:roleRequestText(entry).slice(0,ROLE_MAX_DESCRIPTION_CHARS),jevInput:roleRequestMeta(entry)};}
function roleRequestMeta(entry){const input=entry?.jevInput;if(!input||input.schema!=="jev-input-v4")return null;return {schema:input.schema,language:input.language||"",evidence_level:input.evidence_level||"",evidence_flags:Array.isArray(input.evidence_flags)?input.evidence_flags:[],employer_metadata:input.employer_metadata||""};}
function rolePayload(raw){return raw.analysis;}
const roleText=value=>esc(String(value||""));
function renderRoleAnalysisResult(container,result){
  const rows=result.claims;
  const axis=name=>rows.find(x=>x.axis===name);
  const find=code=>rows.find(x=>x.code===code);
  const show=(row,label=row?.label,value=row?.text,kind="",qualifier="")=>{
    const refs=row?.evidence||[];
    // Generated prose is not interface copy; preserve its language and
    // the evidence exactly. UI labels remain independently localizable.
    const authored=Boolean(row&&row.axis!=="team"&&value&&/[\p{Script=Han}]/u.test(value)&&value!==row.label);
    const valueHtml=authored?'<span data-source-language lang="zh-Hans">'+roleText(value)+'</span>':roleText(value);
    const prefix=qualifier?'<span class="ri-qualifier">'+roleText(qualifier)+'</span><span aria-hidden="true"> · </span>':'';
    const captions='<span class="ri-label">'+roleText(label)+'</span><span class="ri-value-text">'+prefix+valueHtml+'</span>';
    if(!refs.length)return '<div class="ri-empty">'+captions+'</div>';
    return '<details class="ri-row '+kind+'"><summary>'+captions+
      '<small class="ri-evidence-count">'+refs.length+' 条原文</small></summary>'+
      refs.map(e=>'<blockquote><b>'+roleText(e.id)+'</b> '+roleText(e.quote)+'</blockquote>').join('')+'</details>';
  };
  const posting=axis("posting"),essence=find("essence"),role=axis("role"),business=axis("business");
  const duty=axis("duty"),power=axis("authority"),team=axis("team"),value=find("career_capital");
  const risks=rows.filter(x=>x.axis==="risk"),question=find("verify");
  const gates=rows.filter(x=>["condition","requirement"].includes(x.axis));
  const model=({"gemini-3.5-flash-lite":"Gemini 3.5 Flash-Lite","gemini-3.8-flash":"Gemini 3.8 Flash","gemini-4-hydrogen":"Gemini 4 Hydrogen"})[result.model]||"Gemini";
  const generic=["multi_role","talent_pool","non_job"].includes(posting?.code);
  const intro=(posting?show(posting,"招聘类型",posting.label):"")+(essence?show(essence,"岗位本质",essence.text,"ri-lead"):"");
  const position=show(business,"业务条线",business?.label||"具体服务条线未披露")+
    show(role,"核心职能",role?.label||"职责不足以判定职能");
  const work=show(duty,"核心职责",duty?.text||"具体交付边界未明确","",duty?.label)+
    (power?show(power,"明确权责",power.label):"")+
    show(team,"团队管理",team?.text||"未明确是否有直属下属或考核权");
  const judgement=show(value,"职位价值",value?.text||"职责证据不足，暂不判断职业积累","ri-value")+
    (risks.length?risks.map(r=>show(r,"岗位风险",r.text,"ri-risk")).join(""):show(null,"岗位风险","原文未证实具体用工或履职约束"))+
    (question?show(question,"关键追问"):"");
  const generatedChinese=rows.some(row=>/[\p{Script=Han}]/u.test(String(row?.text||"")));
  container.innerHTML='<div class="ri"><header>职位解读 <small>'+roleText(model)+'</small></header>'+
    (generatedChinese?'<p class="ri-language"><small>分析正文为简体中文，原文摘录保留来源语言。</small></p>':'')+
    (result.truncated?'<p>仅分析已保留的正文。</p>':'')+
    (result.conflict?'<p>合同期限有冲突，请核对原文。</p>':'')+
    intro+(generic?"":'<div class="ri-position">'+position+'</div>'+work+
      '<div class="ri-section">价值与风险 <small>基于 JD 的研判</small></div>'+judgement+
      (gates.length?'<div class="ri-section">申请条件</div>'+gates.map(r=>show(r)).join(""):""))+
    '<footer>点按结论查看原文</footer></div>';
  container.querySelector(".ri").addEventListener("click",event=>event.stopPropagation());
  container.hidden=false;
}
function roleErrorMessage(status,body){
  if(status===401)return "请重新登录后分析。";
  if(status===429)return body?.error==="quota"?"Gemini 额度暂不可用，请稍后再试。":"请求过于频繁，请稍后再试。";
  if(status===503)return "Gemini 尚未配置或 API 权限不可用。";
  if(status===404||status===422)return "当前职位缺少可分析的正文，请刷新后查看。";
  if(status===504)return "备用模型也未及时返回，请稍后再试。";
  const errors={unsupported_region:"Gemini 当前不支持此请求的服务地区。",invalid_key:"Gemini 拒绝了 API 密钥，请检查密钥有效性。",billing_required:"当前项目没有可用的免费访问权限。",model_unavailable:"项目暂时无法使用已配置的模型。",invalid_output:"返回的结论没有通过原文证据校验。",cache_error:"分析缓存暂不可用。",incomplete:"Gemini 未完成分析，请稍后重试。",empty_output:"Gemini 未返回正文。"};
  return errors[body?.error]||("分析暂不可用（"+status+" · "+String(body?.error||"unknown").slice(0,32)+"）。");
}
function ensureRoleAnalysisPanel(card){
  const body=card.querySelector(".job-jd-text");if(!body||!body.parentNode)return null;
  let tools=body.parentNode.querySelector(".jev-analysis-tools");
  if(!tools){tools=document.createElement("section");tools.className="jev-analysis-tools";tools.innerHTML='<div class="jev-result" hidden></div>';body.parentNode.insertBefore(tools,body);}
  return tools.querySelector(".jev-result");
}
function showRoleAnalysisStatus(panel,message){if(!panel)return;panel.innerHTML=`<p class="jev-status" role="status">${esc(message)}</p>`;panel.hidden=false;}
function showRoleAnalysisError(panel,message,retry){if(!panel)return;panel.innerHTML=`<p class="jev-error" role="alert">${esc(message)}</p>`;if(retry){const button=document.createElement("button");button.type="button";button.className="jev-retry";button.textContent="Retry";button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();retry();});panel.appendChild(button);}panel.hidden=false;}
const ROLE_MAX_DESCRIPTION_CHARS=24000;// worker MAX_DESCRIPTION_CHARS; longest real jd_text in the corpus is 14.8k chars
const roleRuns=new Set();
// These are verbatim source lines, never a generated result or a cache entry.
function roleExcerpts(text){
  const lines=String(text).split(/\n/).map(x=>x.trim()).filter(x=>x.length>=8&&x.length<=260);
  const matches=lines.filter(x=>/years?.{0,30}experience|minimum|must have|fixed.term|mandatory|licen[sc]e|年.{0,15}经验|必须|持证|派遣/i.test(x));
  return [...new Set(matches)].slice(0,3);
}
function showRoleWait(panel,text,message){
  const lines=roleExcerpts(text);
  showRoleAnalysisStatus(panel,message);
  if(panel&&lines.length)panel.innerHTML+='<div class="ri"><small>JD 原文摘录</small>'+lines.map(x=>'<blockquote>'+esc(x)+'</blockquote>').join("")+'</div>';
}
// Every Analytics click goes through here (delegated from the list root), so a click always produces a visible
// state — even before the requested JD partition has finished loading, and even when the request fails.
async function runRoleAnalysis(card){
  const id=card?.dataset?.id||"";if(!id||roleRuns.has(id))return;roleRuns.add(id);
  const button=card.querySelector(".job-jd-analytics");
  const details=card.querySelector("details.job-jd");if(details&&!details.open)details.open=true;
  if(button){button.setAttribute("aria-busy","true");button.classList.add("is-loading");}
  let panel=ensureRoleAnalysisPanel(card);
  showRoleAnalysisStatus(panel,"Loading job description…");
  try{
    let entry=jdById.get(id);
    if(!entry){try{await loadJdDetails(id);}catch{}entry=jdById.get(id);}
    if(!entry){showRoleAnalysisError(panel,"Job description could not be loaded. Please try again.",()=>runRoleAnalysis(card));return;}
    await hydrateJd(card);panel=ensureRoleAnalysisPanel(card)||panel;
    const text=roleRequestText(entry).slice(0,ROLE_MAX_DESCRIPTION_CHARS);
    if(!text||text.trim().length<40){showRoleAnalysisError(panel,"This posting does not contain enough description text to analyse.");return;}
    const requestData=roleRequestData(card,entry),fingerprint=await jdFingerprint(JSON.stringify(requestData)),cache=readRoleAnalysisCache(),record=cache[id];
    if(record?.taxonomyVersion===ROLE_TAXONOMY_VERSION&&record.jdFingerprint===fingerprint&&record.result){renderRoleAnalysisResult(panel,record.result,record.analyzedAt);button?.classList.add("is-cached");return;}
    showRoleAnalysisStatus(panel,"正在核对业务条线、职责和管理权限…");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),35000);
    const progress=setTimeout(()=>showRoleWait(panel,text,"正在核对证据，先看原文中的要求。"),4000);
    let response,payload;
    try{response=await fetch(ROLE_API_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({jobId:id}),signal:controller.signal});
      payload=await response.json().catch(()=>null);}
    finally{clearTimeout(timer);clearTimeout(progress);}
    if(!response.ok){
      showRoleAnalysisError(panel,roleErrorMessage(response.status,payload),()=>runRoleAnalysis(card));
      if([429,502,504].includes(response.status)){
        const lines=roleExcerpts(text);
        if(lines.length)panel.insertAdjacentHTML("beforeend",'<div class="ri"><small>JD 原文摘录 · 未生成 AI 解读</small>'+lines.map(x=>'<blockquote>'+esc(x)+'</blockquote>').join("")+'</div>');
      }
      return;
    }
    if(!payload?.analysis||payload.analysis.taxonomyVersion!==ROLE_TAXONOMY_VERSION){showRoleAnalysisError(panel,"分析服务已更新，请刷新页面。");return;}
    const normalized=rolePayload(payload),analyzedAt=new Date().toISOString();
    renderRoleAnalysisResult(panel,normalized,analyzedAt);
    // Cache only after a successful render, so a failure can never poison later clicks.
    if(normalized.taxonomyVersion===ROLE_TAXONOMY_VERSION){const latest=readRoleAnalysisCache();latest[id]={schemaVersion:3,taxonomyVersion:normalized.taxonomyVersion,jdFingerprint:fingerprint,analyzedAt,result:normalized};writeRoleAnalysisCache(latest);button?.classList.add("is-cached");}
  }catch(error){
    showRoleAnalysisError(panel,error?.name==="AbortError"?"网络等待超过 35 秒，请稍后再试。":"Network error. Could not reach the analysis service. Please retry.",()=>runRoleAnalysis(card));
  }finally{if(button){button.removeAttribute("aria-busy");button.classList.remove("is-loading");}roleRuns.delete(id);}
}
function addRoleAnalysisControls(body,card,entry){
  const panel=ensureRoleAnalysisPanel(card);if(!panel||panel.dataset.cachedChecked==="true")return;panel.dataset.cachedChecked="true";
  const id=card.dataset.id||"",existing=readRoleAnalysisCache()[id];
  if(existing?.taxonomyVersion===ROLE_TAXONOMY_VERSION&&existing?.result){jdFingerprint(JSON.stringify(roleRequestData(card,entry))).then(fingerprint=>{if(existing.jdFingerprint===fingerprint&&panel.hidden){renderRoleAnalysisResult(panel,existing.result,existing.analyzedAt);card.querySelector(".job-jd-analytics")?.classList.add("is-cached");}});}
}
async function hydrateJd(card){
  const body=card.querySelector(".job-jd-text");
  if(!body||body.dataset.loaded==="true")return;
  if(body.dataset.loading==="true")return;
  body.dataset.loading="true";
  // Progress and failure read in the description's own slot, under the
  // metadata, so the row never gains an inline message that later vanishes.
  const note=(text,state)=>{body.innerHTML='<p class="job-jd-note" role="status" data-state="'+state+'">'+esc(text)+'</p>';};
  let entry=jdById.get(card.dataset.id);
  if(!entry){
    note("正在加载职位描述…","loading");body.setAttribute("aria-busy","true");
    try{await loadJdDetails(card.dataset.id);entry=jdById.get(card.dataset.id);}catch(e){}
    body.removeAttribute("aria-busy");
  }
  if(!entry){note("职位描述暂时无法加载，请稍后重试。","error");delete body.dataset.loading;return;}
  const html=entry.descriptionHtml||"",text=entry.descriptionText||entry.description||jdPlainText(html);
  const current=html?safeJdHtml(html):esc(text).replace(/\n{2,}/g,"</p><p>").replace(/\n/g,"<br>");
  const tracked=entry.jdDiffHtml?safeJdHtml(entry.jdDiffHtml):"";
  // Render one Word-like mixed revision: deleted source text remains visible
  // with <del>, while inserted text appears inline with <ins>. Do not append
  // a legend, explanatory copy, or a second "current version" block.
  body.innerHTML=tracked||current;
  addRoleAnalysisControls(body,card,entry);
  body.dataset.loaded="true";
  delete body.dataset.loading;
}
const monogram=n=>{const t=(n||"?").trim();return t?t[0].toUpperCase():"?";};
const jobId=link=>{
  if(!link)return"";
  const raw=String(link),path=raw.split(/[?#]/)[0],view=path.match(/\/jobs\/view\/([^/]+)\/?$/i),
    slugMatches=view?.[1].match(/\d{7,}/g),query=raw.match(/[?&]currentJobId=(\d+)/);
  const id=slugMatches?.at(-1)||query?.[1];
  return id?("ln:"+id):path.replace(/\/+$/i,"");
};
const keyOf=d=>window.JobDates.key(d);
const dayKey=iso=>window.JobDates.key(iso)||"—";
const dayLabel=iso=>window.JobDates.fullDay(iso,{weekday:true});
const isActiveJob=job=>job?.jobStatus!=="expired";
// A listing's age and lifetime start on its immutable first record, never on a repost.
const seenAt=j=>j.firstSeen;
// Posting/reposting event charts have a separate, deliberate source-date clock.
const postingAt=j=>j.postingLastDate||j.firstSeen||j.pushTime;
// List headings use pushTime; pure-new counts and every age use firstSeen.
const placeAt=j=>j.pushTime||j.firstSeen;
// Within a posted calendar day, retain captured update order and region ties.
const displayRegionRank={CN:0,HK:1,SG:2,OTHER:3};
const displayRegionOf=j=>norm(j?.location);
const displayRegionTieBreak=(a,b)=>(displayRegionRank[displayRegionOf(a)]??9)-(displayRegionRank[displayRegionOf(b)]??9);
// Use the published market day for both list age filters and insight drill-downs.
const ageDays=iso=>window.JobDates.calendarAge(iso,snapshotUpdatedAt||Date.now());
const ageLabel=d=>d===0?"今天":d+"天前";
const ageMatch=(sel,d)=>{if(sel==="all")return true;if(d==null)return false;if(sel.endsWith("+"))return d>=Number(sel.slice(0,-1));const p=sel.split("-").map(Number);return p[1]==null?d===p[0]:(d>=p[0]&&d<=p[1]);};
function levelOf(t){t=(t||"").toLowerCase();if(/\bintern(s|ship)?\b/.test(t)||/实习/.test(t))return"Intern";if(/\b(md|managing director|director|head of)\b/.test(t)||/总监|主管/.test(t))return"Director+";if(/\b(vp|svp|evp|vice president)\b/.test(t)||/副总裁/.test(t))return"VP";if(/associate/.test(t)||/经理/.test(t))return"Associate";if(/analyst/.test(t)||/分析师|专员/.test(t))return"Analyst";return"Other";}
let instantModeMetrics=false;
const numberFrames=new WeakMap();
function animNum(el,target,suffix=''){el.innerHTML=target.toLocaleString('en-US')+suffix;}
const favs=new Set(storageList("favs"));
const reads=new Set(storageList("reads"));
const blocked=new Set(storageList("blocked"));
const blockedKw=new Set(storageList("blockedKw"));
const saveFavs=()=>storageSet("favs",JSON.stringify([...favs]));
const saveReads=()=>storageSet("reads",JSON.stringify([...reads]));
const saveBlocked=()=>storageSet("blocked",JSON.stringify([...blocked]));
const saveBlockedKw=()=>storageSet("blockedKw",JSON.stringify([...blockedKw]));
// One confirmation for every saved-role removal surface. The account
// preference itself is unchanged until the user explicitly accepts.
function roleIsSaved(id){
  const account=window.AccountPreferences;
  return account?account.snapshot().favs.includes(account.jobKey(id)):favs.has(id);
}
let pendingSavedRoleRemoval=null;
function confirmSavedRoleRemoval(id,title,origin,remove,fallback){
  if(pendingSavedRoleRemoval)return;
  const zh=document.documentElement.lang.startsWith('zh'),label=(en,cn)=>zh?cn:en;
  const dialog=document.createElement('dialog');dialog.className='njw-modal njw-personal-sheet njw-role-unsave';
  dialog.dataset.sourceLanguage='';dialog.setAttribute('aria-labelledby','njw-role-unsave-title');dialog.setAttribute('aria-describedby','njw-role-unsave-name njw-role-unsave-note');
  const header=document.createElement('header'),heading=document.createElement('h2'),body=document.createElement('section'),role=document.createElement('strong'),note=document.createElement('p'),footer=document.createElement('footer');
  const makeButton=(text,cls)=>{const button=document.createElement('button');button.type='button';button.className=cls;button.textContent=text;return button;};
  heading.id='njw-role-unsave-title';heading.textContent=label('Remove saved role?','取消收藏此职位？');
  role.id='njw-role-unsave-name';role.textContent=title||label('This role','此职位');
  note.id='njw-role-unsave-note';note.className='njw-muted';note.textContent=label('Your recorded application progress and follow-ups will be kept.','已记录的申请进展和跟进事项将保留。');
  body.className='njw-body';body.append(role,note);
  const close=makeButton('×','njw-close'),cancel=makeButton(label('Cancel','取消'),'njw-text'),accept=makeButton(label('Remove','移除'),'njw-primary');
  close.setAttribute('aria-label',label('Close','关闭'));cancel.setAttribute('autofocus','');
  header.append(heading,close);footer.append(cancel,accept);dialog.append(header,body,footer);
  let accepted=false;const dismiss=()=>dialog.close();
  close.onclick=cancel.onclick=dismiss;accept.onclick=()=>{if(!dialog.open||accepted)return;accepted=true;accept.disabled=true;dialog.close();};
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dismiss();});
  dialog.addEventListener('close',()=>{
    pendingSavedRoleRemoval=null;dialog.remove();
    // A concurrent account sync might already have removed this role. Never
    // toggle it back on merely because an older confirmation was accepted.
    try{if(accepted&&roleIsSaved(id))remove();}
    finally{requestAnimationFrame(()=>{
      const visible=node=>node?.isConnected&&node.getClientRects().length;
      const next=visible(origin)?origin:fallback?.();
      (visible(next)?next:document.querySelector('#roles'))?.focus({preventScroll:true});
    });}
  },{once:true});
  document.body.append(dialog);pendingSavedRoleRemoval=dialog;
  try{dialog.showModal();cancel.focus({preventScroll:true});}
  catch{pendingSavedRoleRemoval=null;dialog.remove();}
}
// Remote changes update the existing state and row rendering; no new row layout.
let accountPreferenceFrame=0;
addEventListener('account-preferences',()=>{
  cancelAnimationFrame(accountPreferenceFrame);
  accountPreferenceFrame=requestAnimationFrame(()=>{
    const lists=window.AccountPreferences.snapshot();
    for(const [key,set] of [['favs',favs],['reads',reads],['blocked',blocked],['blockedKw',blockedKw]]){set.clear();for(const value of lists[key])set.add(value);}
    if(typeof renderReady!=='undefined'&&renderReady){
      for(const card of jobCards){const favorite=favs.has(card.dataset.id);card.classList.toggle('read',reads.has(card.dataset.id));card.classList.toggle('is-favorite',favorite);card.querySelectorAll('.star').forEach(button=>{button.classList.toggle('on',favorite);button.classList.toggle('is-favorite',favorite);button.title=favorite?'取消收藏':'收藏此职位';button.setAttribute('aria-pressed',String(favorite));button.setAttribute('aria-label',button.title);});}
      for(const section of daySections)if(section._jobCards)section._favoriteCards=new Set(section._jobCards.filter(card=>favs.has(card.dataset.id)));
      renderBlocked();renderKw();apply();
    }
  });
});

(function(){const values=[...blocked];blocked.clear();values.forEach(value=>blocked.add(canonicalCompany(value)));saveBlocked();})();
(function(){if(storageGet("favKeyV")==="2")return;[favs,reads].forEach(set=>{const arr=[...set];set.clear();arr.forEach(k=>set.add(jobId(k)));});saveFavs();saveReads();storageSet("favKeyV","2");})();
const jobsEl=document.getElementById("jobs"),emptyEl=document.getElementById("empty"),searchEl=document.getElementById("search"),companyEl=document.getElementById("company"),ageEl=document.getElementById("age"),cityEl=document.getElementById("city"),regionsEl=document.getElementById("regions"),favEl=document.getElementById("favToggle"),countEl=document.getElementById("count"),blockedBar=document.getElementById("blockedBar"),compClear=document.getElementById("compClear");
// `toggle` does not bubble, so capture it at the list root. The initial
// index payload intentionally excludes JD text; only opening a details row
// fetches a small JD partition and hydrates that one card.
jobsEl.addEventListener("toggle",event=>{
  const details=event.target;
  if(details instanceof HTMLDetailsElement&&details.matches("details.job-jd")){
    const analytics=details.querySelector(".job-jd-analytics");
    if(analytics)analytics.hidden=!details.open;
    if(details.open)hydrateJd(details.closest(".job"));
  }
},true);
compClear.addEventListener("click",()=>{companyEl.value="all";apply();});
jobsEl.addEventListener("keydown",e=>{
  if(e.key!=="Enter"&&e.key!==" ")return;
  const button=e.target.closest?.(".job-jd-analytics");
  if(!button||!jobsEl.contains(button))return;
  e.preventDefault();e.stopPropagation();runRoleAnalysis(button.closest(".job"));
},true);
function requestListFavorite(card,origin,after=()=>{}){
  const id=card.dataset.id;
  const toggle=()=>{
    const account=window.AccountPreferences,isFavorite=account?account.toggleFavorite(id):!favs.has(id);
    if(isFavorite)favs.add(id);else favs.delete(id);card.classList.toggle("is-favorite",isFavorite);
    card.querySelectorAll(".star").forEach(button=>{button.classList.toggle("on",isFavorite);button.classList.toggle("is-favorite",isFavorite);button.title=isFavorite?"取消收藏":"收藏此职位";button.setAttribute("aria-pressed",String(isFavorite));button.setAttribute("aria-label",button.title);});
    const section=card.closest(".day");if(section?._favoriteCards){if(isFavorite)section._favoriteCards.add(card);else section._favoriteCards.delete(card);}
    if(!account)saveFavs();if(favOnly)refreshFavoriteFilterView();after();
  };
  if(roleIsSaved(id))confirmSavedRoleRemoval(id,card.querySelector('.job-title')?.textContent,origin,toggle);
  else toggle();
}
jobsEl.addEventListener("click",e=>{
  const card=e.target.closest(".job");if(!card||!jobsEl.contains(card))return;
  const id=card.dataset.id;
  if(e.target.closest(".job-jd-analytics")){e.preventDefault();e.stopPropagation();runRoleAnalysis(card);return;}
  const pay=e.target.closest("button.salary-ref-mobile[aria-controls]");
  if(pay){
    const panel=card.querySelector(".salary-history-panel");
    if(panel){
      const expanded=pay.getAttribute("aria-expanded")!=="true";
      pay.setAttribute("aria-expanded",String(expanded));
      panel.hidden=!expanded;
      jobsEl._jobView?.schedule(true);
    }
    return;
  }
  if(e.target.closest(".job-jd-toggle")){hydrateJd(card);return;}
  if(e.target.closest(".job-title")){reads.add(id);saveReads();card.classList.add("read");return;}
  const star=e.target.closest(".star");
  if(star){e.preventDefault();requestListFavorite(card,star);return;}
  const ban=e.target.closest(".ban");
  if(ban){e.preventDefault();const c=card.dataset.comp;if(c){if(blocked.has(c))blocked.delete(c);else blocked.add(c);saveBlocked();renderBlocked();apply();}return;}
  const sub=e.target.closest(".job-sub-link");
  if(sub){e.preventDefault();e.stopPropagation();const c=card.dataset.comp;if(c){companyEl.value=c;apply();const tb=document.querySelector(".toolbar");if(tb)tb.scrollIntoView({behavior:"smooth",block:"start"});}}
});
jobsEl.addEventListener("keydown",e=>{if(e.key!=="Enter"&&e.key!==" ")return;const sub=e.target.closest(".job-sub-link");if(!sub)return;e.preventDefault();const card=sub.closest(".job"),c=card?.dataset.comp;if(c){companyEl.value=c;apply();const tb=document.querySelector(".toolbar");if(tb)tb.scrollIntoView({behavior:"smooth",block:"start"});}});
const kwToggle=document.getElementById("kwToggle"),kwPanel=document.getElementById("kwPanel"),kwForm=document.getElementById("kwForm"),kwInput=document.getElementById("kwInput"),kwList=document.getElementById("kwList");
let activeRegion="all",activeCity="all",activeOnly=false,favOnly=false,blockedOpen=false,simpleFilterActive=true,renderReady=false;
let daySections=[],jobCards=[],filteredCards=new Set(),loadedJobs=null;
let listRuntime=null;
const regionActiveTotals={CN:0,HK:0,SG:0,OTHER:0};
// Bind controls before fetching/rendering the list; keep choices made during loading.
favEl.addEventListener("click",()=>{favOnly=!favOnly;if(favOnly)ageEl.value="all";favEl.classList.toggle("active",favOnly);refreshFavoriteFilterView();});
let _searchTimer=null, _searchFrame=0, _composing=false;
searchEl.addEventListener("compositionstart",()=>{_composing=true;clearTimeout(_searchTimer);cancelAnimationFrame(_searchFrame);});
searchEl.addEventListener("compositionend",()=>{_composing=false;searchEl.dispatchEvent(new Event("input"));});
searchEl.addEventListener("input",event=>{
  if(_composing||event.isComposing)return;
  clearTimeout(_searchTimer);
  cancelAnimationFrame(_searchFrame);
  _searchTimer=setTimeout(()=>{_searchFrame=requestAnimationFrame(()=>{_searchFrame=0;apply();});},180);
});
companyEl.addEventListener("change",apply);
ageEl.addEventListener("change",apply);
cityEl.addEventListener("change",()=>{
  activeCity=cityEl.value;
  if(activeCity==="OTHER"){
    regionsEl.querySelectorAll(".seg").forEach(x=>{x.classList.remove("active");x.setAttribute("aria-selected","false");});
    activeRegion="OTHER";
  }else if(activeCity!=="all"){
    const cn=regionsEl.querySelector('.seg[data-region="CN"]');
    regionsEl.querySelectorAll(".seg").forEach(x=>{x.classList.toggle("active",x===cn);x.setAttribute("aria-selected",x===cn?"true":"false");});
    activeRegion="CN";
  }
  apply();
});

const setRegion=region=>{
  const b=regionsEl.querySelector('.seg[data-region="'+region+'"]');if(!b)return;
    regionsEl.querySelectorAll(".seg").forEach(x=>{x.classList.remove("active");x.setAttribute("aria-selected","false");});
    b.classList.add("active");b.setAttribute("aria-selected","true");activeRegion=region;
    if(region!=="CN"){activeCity="all";cityEl.value="all";}
    regionsEl.dataset.pendingRegion=region;
    apply();
  };
  regionsEl.addEventListener("click",e=>{const b=e.target.closest(".seg");if(b)setRegion(b.dataset.region);});
  regionsEl.addEventListener("keydown",e=>{
    const current=e.target.closest(".seg");if(!current)return;
    const tabs=[...regionsEl.querySelectorAll(".seg")];let next=null;
    if(e.key==="ArrowRight")next=tabs[(tabs.indexOf(current)+1)%tabs.length];
    else if(e.key==="ArrowLeft")next=tabs[(tabs.indexOf(current)-1+tabs.length)%tabs.length];
    else if(e.key==="Home")next=tabs[0];
    else if(e.key==="End")next=tabs[tabs.length-1];
    if(!next)return;e.preventDefault();next.focus();setRegion(next.dataset.region);
  });
let top50Mode="all",top50Rows=[];
const top50Tabs=document.getElementById("top50Tabs"),top50Title=document.getElementById("top50Title");
function updateTop50Slider(mode){
  if(!top50Tabs)return;
  const colors={all:'var(--h-control)',CN:'var(--cn-bg)',HK:'var(--hk-bg)',SG:'var(--sg-bg)'};
  const offsets={all:0,CN:100,HK:200,SG:300};
  top50Tabs.style.setProperty('--top50-slider-color',colors[mode]||colors.all);
  top50Tabs.style.setProperty('--top50-slider-x',(offsets[mode]??0)+'%');
}
if(top50Tabs){top50Tabs.dataset.active=top50Mode;updateTop50Slider(top50Mode);}
function setTop50Mode(mode){
  if(window.AuthGuest){AuthGuest.openCharts('top');return;}
  top50Mode=mode;
  if(top50Tabs){top50Tabs.dataset.active=mode;updateTop50Slider(mode);}
  top50Tabs?.querySelectorAll(".top50-tab").forEach(b=>{const active=b.dataset.topRegion===mode;b.classList.toggle("active",active);b.setAttribute("aria-selected",active?"true":"false");});
  if(top50Rows.length)renderTop50(top50Rows,top50Mode);
}
top50Tabs?.addEventListener("click",e=>{const b=e.target.closest(".top50-tab");if(b)setTop50Mode(b.dataset.topRegion);});
top50Tabs?.addEventListener("keydown",e=>{
  const current=e.target.closest(".top50-tab");if(!current)return;
  const tabs=[...top50Tabs.querySelectorAll(".top50-tab")];let next=null;
  if(e.key==="ArrowRight")next=tabs[(tabs.indexOf(current)+1)%tabs.length];
  else if(e.key==="ArrowLeft")next=tabs[(tabs.indexOf(current)-1+tabs.length)%tabs.length];
  else if(e.key==="Home")next=tabs[0];
  else if(e.key==="End")next=tabs[tabs.length-1];
  if(!next)return;e.preventDefault();next.focus();setTop50Mode(next.dataset.topRegion);
});
const top50Host=document.getElementById("top50");
function drillTop50Company(company){
  if(window.AuthGuest){AuthGuest.openCharts('top');return;}
  const name=String(company||"").trim();
  if(!name||![...companyEl.options].some(option=>option.value===name))return;
  companyEl.value=name;
  apply();
  const toolbar=document.querySelector(".toolbar");
  requestAnimationFrame(()=>toolbar?.scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"}));
}
top50Host?.addEventListener("click",e=>{
  const row=e.target.closest(".bubble-row[data-company]");
  if(row&&top50Host.contains(row))drillTop50Company(row.dataset.company);
});
top50Host?.addEventListener("keydown",e=>{
  if(e.key!=="Enter"&&e.key!==" ")return;
  const row=e.target.closest(".bubble-row[data-company]");
  if(!row||!top50Host.contains(row))return;
  e.preventDefault();
  drillTop50Company(row.dataset.company);
});
function setDensity(d){
  const anchor=jobsEl?._jobView?.capture();
  const c=d==="compact";
  document.body.classList.toggle("compact",c);
  dbtn.classList.toggle("active",c);
  dbtn.setAttribute("aria-pressed",String(c));
  storageSet("density",d);
  jobsEl?._jobView?.invalidate(anchor);
}
setDensity(storageGet("density")||"comfortable");
dbtn.addEventListener("click",()=>setDensity(document.body.classList.contains("compact")?"comfortable":"compact"));
function renderBlocked(){
  if(blocked.size===0){blockedBar.classList.remove("show","open");blockedBar.innerHTML="";blockedOpen=false;return;}
  blockedBar.classList.add("show");blockedBar.classList.toggle("open",blockedOpen);
  blockedBar.innerHTML='<button class="bl-toggle" id="blToggle">已屏蔽机构 ('+blocked.size+') <span class="bl-caret">'+IC.chevron+'</span></button><div class="bl-list">'+[...blocked].map(c=>'<span class="bl-chip">'+esc(c)+'<button data-c="'+esc(c)+'" aria-label="取消屏蔽">'+IC.x+'</button></span>').join('')+'<button class="bl-clear" id="blClear">全部清除</button></div>';
}
blockedBar.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.id==="blToggle"){blockedOpen=!blockedOpen;blockedBar.classList.toggle("open",blockedOpen);return;}if(b.id==="blClear"){blocked.clear();}else if(b.dataset.c!=null){blocked.delete(b.dataset.c);}saveBlocked();renderBlocked();apply();});
renderBlocked();
function renderKw(){
  kwToggle.classList.toggle("active",blockedKw.size>0);
  const count=blockedKw.size?' ('+blockedKw.size+')':'';
  kwToggle.innerHTML=IC.ban+'<span class="kw-label">屏蔽词'+count+'</span>';
  if(!blockedKw.size){kwList.innerHTML='<span class="kw-empty">暂无屏蔽词。可添加职位名称中的词或短语。</span>';return;}
  kwList.innerHTML=[...blockedKw].map(k=>'<span class="bl-chip">'+esc(k)+'<button type="button" data-k="'+esc(k)+'" aria-label="移除屏蔽词">'+IC.x+'</button></span>').join('')+'<button type="button" class="bl-clear" id="kwClear">全部清除</button>';
}
kwToggle.addEventListener("click",()=>{kwPanel.classList.toggle("open");kwToggle.setAttribute("aria-expanded",String(kwPanel.classList.contains("open")));if(kwPanel.classList.contains("open"))kwInput.focus();});
kwForm.addEventListener("submit",e=>{e.preventDefault();const v=kwInput.value.trim().toLowerCase();if(!v)return;blockedKw.add(v);saveBlockedKw();kwInput.value="";renderKw();apply();});
kwList.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.id==="kwClear"){blockedKw.clear();}else if(b.dataset.k!=null){blockedKw.delete(b.dataset.k);}saveBlockedKw();renderKw();apply();});
renderKw();
const keepLatestSameCityTitle=data=>{
  // The canonical pipeline already deduplicates by LinkedIn job ID.  Never
  // merge separate jobs merely because city, company and title are equal:
  // one company can legitimately have several requisitions in one city.
  const selected=new Map(),others=[];
  data.forEach(job=>{
    const key=jobId(job.link);
    if(!key){others.push(job);return;}
    const time=Date.parse(job.pushTime||job.firstSeen||"")||0,previous=selected.get(key);
    const shouldReplace=!previous||(!isActiveJob(previous.job)&&isActiveJob(job))||(isActiveJob(job)===isActiveJob(previous.job)&&time>previous.time);
    if(shouldReplace)selected.set(key,{job,time});
  });
  return [...others,...[...selected.values()].map(entry=>entry.job)];
};
// Top 30 drawing lives in top30-layout.js, which replaces this binding once
// loaded. Until then this placeholder intentionally renders nothing.
function renderTop50(rows,mode="all"){window.Top30Layout?.render(rows,mode);}
/* One shared chart tooltip for every homepage figure. It is a single fixed
   element (never inside an SVG), so it cannot be clipped by a chart frame and
   never changes chart layout. Content is built from numbers and fixed labels. */
window.VizTip=(()=>{
  let tip=null;
  const ensure=()=>{
    if(tip)return tip;
    tip=document.createElement('div');tip.className='viz-tip';tip.setAttribute('aria-hidden','true');tip.hidden=true;
    document.body.append(tip);return tip;
  };
  const row=(label,value,region)=>'<span class="viz-tip-row"'+(region?' data-region="'+region+'"':'')+'><span class="viz-tip-key">'+(region?'<i aria-hidden="true"></i>':'')+label+'</span><b>'+value+'</b></span>';
  // Keyboard readings pass their focused element as an anchor: on scroll the
  // tooltip follows it instead of vanishing. Pointer readings hide on scroll.
  let anchor=null;
  const place=(x,y)=>{
    const t=tip,margin=10;
    // Fixed-position origin and the visible viewport can diverge on touch
    // WebKit after native focus pans a horizontally scrollable chart. Measure
    // the untransformed origin in client coordinates instead of assuming 0,0.
    t.style.transform='translate(0px,0px)';
    const r=t.getBoundingClientRect();
    const viewportWidth=Math.min(innerWidth,document.documentElement.clientWidth||innerWidth,window.visualViewport?.width||innerWidth);
    const viewportHeight=Math.min(innerHeight,document.documentElement.clientHeight||innerHeight,window.visualViewport?.height||innerHeight);
    const maxLeft=Math.max(margin,viewportWidth-r.width-margin);
    const maxTop=Math.max(margin,viewportHeight-r.height-margin);
    let left=x+16,top=y-r.height-14;
    if(left+r.width>viewportWidth-margin)left=x-r.width-16;
    if(top<margin)top=y+18;
    left=Math.min(maxLeft,Math.max(margin,left));
    top=Math.min(maxTop,Math.max(margin,top));
    t.style.transform='translate('+Math.round(left-r.left)+'px,'+Math.round(top-r.top)+'px)';
    // Native viewport panning may settle while placing. Correct the actual
    // painted rectangle rather than trusting the transform's nominal origin.
    const placed=t.getBoundingClientRect();
    if(Math.abs(placed.left-left)>1||Math.abs(placed.top-top)>1){
      t.style.transform='translate('+Math.round(left-r.left+left-placed.left)+'px,'+Math.round(top-r.top+top-placed.top)+'px)';
    }
  };
  function show(html,x,y,target=null){
    if(window.AuthGuest)return;
    const t=ensure();t.innerHTML=html;t.hidden=false;anchor=target;
    if(anchor){const a=anchor.getBoundingClientRect();place(a.right,a.top);}else place(x,y);
  }
  function hide(){anchor=null;if(tip)tip.hidden=true;}
  addEventListener('scroll',()=>{
    if(!tip||tip.hidden)return;
    if(anchor?.isConnected){const a=anchor.getBoundingClientRect();place(a.right,a.top);}else hide();
  },{passive:true});
  // Touch readings stay up after the finger lifts; a tap elsewhere dismisses.
  document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('#dist,#spark,#top50'))hide();},true);
  return {show,hide,row};
})();
const meanOf=values=>{const valid=values.filter(Number.isFinite);return valid.length?valid.reduce((sum,age)=>sum+age,0)/valid.length:null;};
// Mirrors weeklyFlow() in scripts/guest_preview.mjs; keep the two identical.
function weeklyFlow(jobs,now=Date.now()){
  const regions=["CN","HK","SG"],seen=new Set();
  const day=v=>window.JobDates.dayStart(window.JobDates.key(v));
  const end=window.JobDates.timestamp(now),endDay=day(now),week=7*864e5;
  if(!Number.isFinite(end)||!Number.isFinite(endDay))return null;
  let current=0,prior=0,valid=0;
  for(const j of jobs){
    if(!j||!regions.includes(j.location))continue;
    const key=j.link||JSON.stringify([j.company,j.title,j.firstSeen]);if(seen.has(key))continue;seen.add(key);
    const t=day(j.firstSeen);if(!Number.isFinite(t))continue;valid++;
    const age=endDay-t;if(age<0)continue;
    if(age<week)current++;else if(age<2*week)prior++;
  }
  return valid?{current,prior,end:new Date(end).toISOString()}:null;
}
/* Masthead and metric band: every figure is derived from the same
   deduplicated rows as the charts below; nothing here is a static claim. */
function renderHeadline(allRows,chartRows){
  const overview=window.AuthGuest?.overview,now=Date.now();
  const ages=[];
  for(const job of chartRows){const age=window.JobDates.calendarAge(seenAt(job),now);if(age!=null)ages.push(age);}
  // One definition in both modes (see weeklyFlow in scripts/guest_preview.mjs):
  // CN/HK/SG roles first recorded in the 7 Beijing calendar days ending today,
  // including roles that have since closed. Guests receive the counts from the
  // server because their preview payload carries open roles only.
  const flow=overview?overview.weekly:weeklyFlow(allRows);
  const weekEl=document.getElementById("stat-week"),weekNote=document.getElementById("stat-week-note");
  if(weekEl){
    if(flow)animNum(weekEl,flow.current);else{if(typeof numberFrames!=='undefined')cancelAnimationFrame(numberFrames.get(weekEl)||0);weekEl.textContent='—';}
    const end=flow?.end?new Date(flow.end):null;
    if(end&&!Number.isNaN(end.getTime()))weekEl.closest('.stat').title='Roles in Mainland China, Hong Kong and Singapore new in the 7 calendar days to '+
      end.toLocaleString('en-GB',{timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})+' SGT, including roles that have since closed';
  }
  if(weekNote){weekNote.textContent='including closed listings';delete weekNote.dataset.trend;}
  const compactDelta=document.getElementById('stat-week-delta');if(compactDelta){compactDelta.textContent='';compactDelta.removeAttribute('data-trend');}
  if(weekNote&&flow&&flow.prior>0){
    const change=(flow.current-flow.prior)/flow.prior*100,flat=Math.abs(change)<0.5;
    if(flat)weekNote.textContent='level with the prior 7 days';
    else{
      // Only the signed figure carries the trend colour; the comparison reads as context.
      const delta=document.createElement('span');delta.className='stat-delta';
      delta.textContent=(change>0?'+':'\u2212')+Math.abs(change).toFixed(0)+'%';
      weekNote.replaceChildren(delta,' vs the prior 7 days');
    }
    weekNote.dataset.trend=flat?'flat':change>0?'up':'down';
    if(compactDelta){compactDelta.textContent=flat?'0%':(change>0?'+':'−')+Math.abs(change).toFixed(0)+'%';compactDelta.dataset.trend=weekNote.dataset.trend;}
  }
  const age=meanOf(ages),ageEl=document.getElementById("stat-age");
  if(ageEl)ageEl.textContent=age==null?'—':String(Math.round(age*10)/10);
}
/* Market Coverage reads as the hero's own figure: each market's active roles,
   from the same rows as the regional chart, and its share of the three
   markets drawn on the row's rule (--share, painted in home.css). */
function renderMarketCoverage(rows){
  // The regional chart's stack order, so rounding ties resolve identically.
  const regions=['HK','SG','CN'],counts={CN:0,HK:0,SG:0};
  for(const job of rows){const region=norm(job.location);if(Object.hasOwn(counts,region))counts[region]++;}
  const total=regions.reduce((sum,region)=>sum+counts[region],0);
  const coverageTotal=document.getElementById?.('nj-coverage-total');if(coverageTotal)coverageTotal.textContent=total.toLocaleString('en-US');
  // Same largest-remainder tenths as the regional chart labels, so the
  // hover reading and the chart never disagree by a rounding step.
  const raw=regions.map(region=>total?counts[region]*1000/total:0),tenths=raw.map(Math.floor);
  const order=raw.map((n,i)=>({i,f:n-Math.floor(n)})).sort((a,b)=>b.f-a.f||a.i-b.i);
  const leftover=total?1000-tenths.reduce((a,n)=>a+n,0):0;
  for(let i=0;i<leftover;i++)tenths[order[i].i]++;
  document.querySelectorAll('.nj-market-row[data-region]').forEach(row=>{
    const region=row.dataset.region,n=counts[region]||0,share=total?n/total:0,shareText=(tenths[regions.indexOf(region)]/10).toFixed(1);
    const name=({CN:'Mainland China',HK:'Hong Kong',SG:'Singapore'})[region]||region,value=row.querySelector('.nj-market-value');
    row.style.setProperty('--share',share.toFixed(4));
    const percentage=row.querySelector('.nj-share-value');if(percentage)percentage.textContent=shareText+'%';
    if(value){if(total)animNum(value,n);else value.textContent='—';}
    row.title=total?n.toLocaleString()+' active roles · '+shareText+'% of the three markets':'';
    row.setAttribute('aria-label',total?'Show '+n.toLocaleString()+' '+name+' roles':'Show '+name+' roles');
  });
}
// The coverage rows double as shortcuts into the filtered list.
document.querySelectorAll('.nj-market-row[data-region]').forEach(row=>row.addEventListener('click',()=>{
  resetSearch(row.dataset.region,true);
  visitRoles();
}));
// Presets describe a market-wide count. Clear temporary filters first, but
// keep the account's exclusions, saved roles, reading density and employer mode.
function resetSearch(region="all",onlyActive=false,age="all"){
  clearTimeout(_searchTimer);
  cancelAnimationFrame(_searchFrame);
  searchEl.value="";
  activeCity=cityEl.value="all";
  companyEl.value="all";
  favOnly=false;
  favEl.classList.remove("active");
  ageEl.value=age;
  activeOnly=onlyActive;
  setRegion(region);
}
// An atlas city can appear in several raw location strings; keep direct
// city dropdown choices unchanged and use exact atlas IDs for map actions.
window.addEventListener('citywalkready',()=>{
  if(!listRuntime)return;
  for(const r of listRuntime.meta)if(r.region==='CN')r.mapCities=window.CNCityMap.idsFor(r);
});
window.addEventListener('citywalkdrill',({detail})=>{
  if(window.AuthGuest){AuthGuest.openCharts('city');return;}
  if(!renderReady||!/^\d{6}$/.test(detail?.id||'')||!window.CNCityMap?.idsFor)return;
  const value='map:'+detail.id;
  resetSearch('CN',true);
  let option=[...cityEl.options].find(o=>o.value===value);
  if(!option){option=new Option(detail.name+' · Citywalk',value);cityEl.add(option);}
  if(typeof detail.company==='string'&&[...companyEl.options].some(o=>o.value===detail.company))companyEl.value=detail.company;
  activeCity=cityEl.value=value;apply();visitRoles();
});
function rawCityMatches(value,job){
  return value.startsWith('map:')?window.CNCityMap?.idsFor?.(job).includes(value.slice(4)):value===cityOf(job);
}
function visitRoles(){
  if(window.NJWRoute){window.NJWRoute.show("roles");return;}
  const toolbar=document.getElementById("roles");
  requestAnimationFrame(()=>{
    toolbar.focus({preventScroll:true});
    toolbar.scrollIntoView({behavior:reduce?"instant":"smooth",block:"start"});
  });
}
for(const button of document.querySelectorAll(".stat-link")){
  button.addEventListener("click",()=>{
    const week=button.dataset.preset==="week";
    resetSearch("all",!week,week?"0-6":"all");
    visitRoles();
  });
}
const clearFilters=document.getElementById("clearFilters"),emptyReset=document.getElementById("emptyReset");
for(const button of [clearFilters,emptyReset]){
  button.addEventListener("click",()=>{
    resetSearch();
    visitRoles();
  });
}
document.getElementById("roles").addEventListener("keydown",event=>{
  if(event.key!=="Escape")return;
  if(kwPanel.classList.contains("open")){
    kwPanel.classList.remove("open");
    kwToggle.setAttribute("aria-expanded","false");
    kwToggle.focus();
  }
});
function describeResults(){
  const guest=Boolean(window.AuthGuest);
  const extra=[companyEl.value!=="all",ageEl.value!=="all",favOnly].filter(Boolean).length;
  const filtered=Boolean(extra||searchEl.value.trim()||activeOnly||activeRegion!=="all"||activeCity!=="all");
  const size=listRuntime?.view.rows.length;
  const context=document.getElementById("deskContext");
  const message=emptyEl.querySelector(".big");
  const none=emptyEl.classList.contains("show");
  favEl.setAttribute("aria-pressed",String(favOnly));
  clearFilters.hidden=!filtered;
  emptyReset.hidden=!filtered||!none;
  // Compose the selected-state summary from locale-aware parts. A dictionary
  // lookup on a sentence like "45 listings · 收藏" cannot localize the suffix.
  const zh=document.documentElement.lang.startsWith("zh");
  const label=(english,chinese)=>zh?chinese:english;
  const localText=value=>value&&(window.translateUI?.(value)||value);
  const regionNames={CN:"Mainland China",HK:"Hong Kong",SG:"Singapore"};
  const labels=[favOnly?label("Saved roles","已收藏职位"):null,companyEl.value!=="all"?companyEl.value:null,
    ageEl.value!=="all"?localText(ageEl.selectedOptions[0]?.textContent):null];
  if(activeCity!=="all")labels.push(cityEl.selectedOptions[0]?.textContent);
  if(activeRegion!=="all"&&activeCity==="all")labels.unshift(zh?REGIONS[activeRegion]?.label:regionNames[activeRegion]);
  const summary=labels.filter(Boolean).join(" · ");
  const detail=summary||label("By date recorded or reposted","按收录或重发日期排列");
  const n=new Intl.NumberFormat(zh?"zh-CN":"en-US").format(size??0);
  const records=!activeOnly&&size!=null?label(n+(size===1?" listing":" listings")+" · ","共 "+n+" 条 · "):"";
  context.textContent=guest?label("Preview of "+n+" · Sign in for all roles","预览 "+n+" 条 · 登录查看全部"):records+detail;
  context.title=guest?label("Public preview shows up to 12 listings. Active-role totals cover the full market.","公开预览最多 12 条。有效职位数以完整市场为准。"):
    detail+label(". Listing age starts on the date first recorded.","。职位旁的天数从首次收录起算。");
  if(none&&message){
    message.textContent=guest?"预览中没有匹配的职位":favOnly?"没有符合条件的收藏":"没有符合条件的职位";
    message.nextElementSibling.textContent=guest?"登录后可在完整列表中筛选。":favOnly?"点击职位旁的星标即可收藏。":"试试更短的关键词，或重置筛选。";
  }
}
document.addEventListener("jobsfilterchange",describeResults);
window.addEventListener("languagechangeui",()=>{if(renderReady)describeResults();});
const jdPlainText=html=>String(html||"").replace(/<br\s*\/?>/gi," ").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
jobsEl.innerHTML=Array.from({length:6}).map(()=>'<div class="sk"><div class="sk-box sk-mono"></div><div><div class="sk-box sk-l1"></div><div class="sk-box sk-l2"></div></div></div>').join("");
// Keep immutable publication-event totals separate from mutable job records.
let postingHistoryDaily=null,snapshotUpdatedAt='';
// Keep conditional cache validation so repeat visits can reuse the browser's copy.
const jobsIndexDocument=(window.__jobsIndexDocument||window.JobIndexStore.load()).then(doc=>{
  const account=window.AccountPreferences;
  if(account&&doc?.linkedinJobReplacements){
    favs.clear();for(const id of account.snapshot().favs)favs.add(id);
  }
  return doc;
});
window.__jobsFullDataPromise=jobsIndexDocument.then(doc=>Array.isArray(doc)?doc:(Array.isArray(doc?.jobs)?doc.jobs:[]));
window.__jobsFullDataPromise.catch(()=>{});
let masterJobsDocument=null,jobsDataReceived=false,jobsCoreReady=false,scopeHistoryUi=null,scopeRevision=0,committedMode=null;
const jobsDataPromise=jobsIndexDocument.then(raw=>{masterJobsDocument=raw;jobsDataReceived=true;const data=window.EmployerMode?window.EmployerMode.scope(raw,window.EmployerMode.current()):raw;const rows=Array.isArray(data)?data:(Array.isArray(data?.jobs)?data.jobs:[]);return rows.map(job=>({...job,company:canonicalCompany(job.company)}));});
window.__jobsDataPromise=jobsDataPromise;
jobsDataPromise.catch(()=>{});
function currentMode(){return window.EmployerMode?.current()||'full';}
async function paintInitialCount(){
  updateJobCount(countLoadedActiveJobs());
  await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
  await new Promise(resolve=>setTimeout(resolve,0));
}
async function renderJobScope(raw,mode){
    // Validate before changing the live page. The immutable master document
    // is retained for every switch; no second network load or page reload.
    const doc=window.EmployerMode?window.EmployerMode.scope(raw,mode):raw;
    const initial=committedMode===null,revision=++scopeRevision;
    const companyBefore=companyEl.value,cityBefore=activeCity;
    instantModeMetrics=!initial;
    renderReady=false;
    scopeHistoryUi?.dispose?.();scopeHistoryUi=null;
    listRuntime?.view?.dispose?.();listRuntime=null;
    daySections=[];jobCards=[];filteredCards.clear();simpleFilterActive=true;
    for(const region of Object.keys(regionActiveTotals))regionActiveTotals[region]=0;
    window.VizTip?.hide();
    snapshotUpdatedAt=typeof doc?.updatedAt==='string'?doc.updatedAt:'';
    postingHistoryDaily=doc?.postingHistoryDaily||doc?.previewOverview?.postingHistoryDaily||null;
    window.AuthGuest?.setOverview(doc);
    window.CompanyLogos?.setManifest(doc?.companyLogos,doc?.companyLogoFallback);
    const rows=Array.isArray(doc)?doc:(Array.isArray(doc?.jobs)?doc.jobs:[]);
    const data=keepLatestSameCityTitle(rows.map(job=>({...job,company:canonicalCompany(job.company)})));
    loadedJobs=data;window.__jobsScopedRows=data;window.__jobsDataPromise=Promise.resolve(data);
    if(initial){await paintInitialCount();if(revision!==scopeRevision)return;}
    companyEl.replaceChildren(new Option('全部机构','all'));
    cityEl.replaceChildren(new Option('城市','all'));
    const title=emptyEl.querySelector('.big');if(title){title.textContent='没有符合条件的职位';if(title.nextElementSibling)title.nextElementSibling.textContent='试试更短的关键词，或重置筛选。';}
    emptyEl.querySelector('.jobs-load-retry')?.remove();
    // Modern rendering commits metrics, figures and the windowed list in
    // one event turn, rather than exposing partially switched data.
    const activeData=data.filter(isActiveJob);
    const chartData=window.AuthGuest?.chartRows||activeData;
    const companyRegionCount=new Map();
    chartData.forEach(j=>{const k=canonicalCompany(j.company)+"\x00"+norm(j.location);companyRegionCount.set(k,(companyRegionCount.get(k)||0)+1);});
    jobsEl.innerHTML="";
    animNum(document.getElementById("stat-total"),window.AuthGuest?.overview?.total??activeData.length);
    const companies=[...new Set(data.map(j=>canonicalCompany(j.company)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-Hans-CN"));
    const activeCompanies=new Set(activeData.map(j=>canonicalCompany(j.company)).filter(Boolean));
    animNum(document.getElementById("stat-comp"),window.AuthGuest?.overview?.companies??activeCompanies.size);
    const lastUpd=activeData.reduce((m,j)=>{const t=j.pushTime||j.firstSeen||"";return t>m?t:m;},"");
    // Prefer the exact source-observation timestamp; legacy pushTime may
    // contain only YYYY-MM-DD and cannot supply an HH:mm on its own.
    const lastUpdText=window.JobDates.formatStamp(window.AuthGuest?.overview?.updated||snapshotUpdatedAt||lastUpd,{compact:true});
    document.getElementById("stat-updated").textContent=lastUpdText;
    renderHeadline(data,chartData);
    renderMarketCoverage(chartData);
    companies.forEach(c=>{const o=document.createElement("option");o.value=c;o.textContent=c;companyEl.appendChild(o);});
    companyEl.value=companies.includes(companyBefore)?companyBefore:'all';
    activeData.forEach(j=>{const region=norm(j.location);if(regionActiveTotals[region]!=null)regionActiveTotals[region]++;});
    const cities=[...new Set(activeData.filter(j=>norm(j.location)==="CN").map(cityOf).filter(Boolean))].sort((a,b)=>{if(a==="N/A")return 1;if(b==="N/A")return -1;return a.localeCompare(b,"zh-Hans-CN");});
    cities.forEach(city=>{const o=document.createElement("option");o.value=city;o.textContent=city==="N/A"?"城市未标明":city;cityEl.appendChild(o);});
    if(cityBefore==='OTHER'&&chartData.some(j=>norm(j.location)==='OTHER'))activeCity='OTHER';else activeCity=[...cityEl.options].some(option=>option.value===cityBefore)?cityBefore:'all';
    if(activeRegion==='OTHER'&&activeCity!=='OTHER'){activeRegion='all';regionsEl.querySelectorAll('.seg').forEach(b=>{const yes=b.dataset.region==='all';b.classList.toggle('active',yes);b.setAttribute('aria-selected',String(yes));});}
    cityEl.value=activeCity;
    const rc={CN:0,HK:0,SG:0,OTHER:0};chartData.forEach(j=>rc[norm(j.location)]++);
    if(rc.OTHER>0){const o=document.createElement("option");o.value="OTHER";o.textContent="其他地区";cityEl.appendChild(o);if(typeof activeCity!=='undefined'&&activeCity==='OTHER')cityEl.value='OTHER';}
    const rmax=Math.max(...Object.values(rc),1);
    const distEl=document.getElementById("dist");
    // The stack groups active roles by their original date. The list is ordered by pushTime.
    // The daily 30-day chart below retains the separate daily-new metric.
    const regionOrder=["HK","SG","CN"];
    const regionRecords=Object.fromEntries(regionOrder.map(k=>[k,chartData.filter(j=>norm(j.location)===k)
      .map(j=>({j,t:window.JobDates.dayStart(window.JobDates.key(seenAt(j)))})).filter(x=>Number.isFinite(x.t))]));
    const allTimes=regionOrder.flatMap(k=>regionRecords[k].map(x=>x.t));
    const dayMs=86400000;
    const observedTimes=allTimes.filter(t=>t>=window.JobDates.dayStart('2026-01-01'));
    const timelineTimes=observedTimes.length?observedTimes:allTimes;
    const latestStamp=timelineTimes.length?Math.max(...timelineTimes):Date.now();
    const earliestStamp=timelineTimes.length?Math.min(...timelineTimes):latestStamp;
    const utcDay=stamp=>window.JobDates.dayStart(window.JobDates.key(stamp));
    const tMin=utcDay(earliestStamp),tMax=utcDay(latestStamp)+dayMs;
    const bins=Math.max(1,Math.round((tMax-tMin)/dayMs));
    // Both analytics plots reach the same right margin (17/520). Keep the
    // cumulative plot wide; annotations stay in the unused early-year area.
    const TW=520,TH=360,left=43,right=17,top=18,base=326,plotW=TW-left-right;
    const escSvg=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
    // Exact UTC daily observations. No rolling windows and no weekly buckets.
    const bucketCounts=regionOrder.map(()=>Array.from({length:bins},()=>0));
    // Roles first recorded before the plotted calendar are still open today.
    // They enter as each band's starting level, so the right edge equals
    // every active HK/SG/CN role and matches the masthead figures.
    const carryIn=regionOrder.map(()=>0);
    regionOrder.forEach((k,ri)=>regionRecords[k].forEach(x=>{
      const timestamp=x.t;
      if(timestamp<tMin){carryIn[ri]++;return;}
      if(timestamp>=tMax)return;
      bucketCounts[ri][Math.floor((timestamp-tMin)/dayMs)]++;
    }));
    const carryInTotal=carryIn.reduce((sum,n)=>sum+n,0);
    const cumulativeSeries=bucketCounts.map((daily,ri)=>{
      let running=carryIn[ri];
      return [running,...daily.map(n=>(running+=n))];
    });
    const endTotal=cumulativeSeries.reduce((n,values)=>n+values[bins],0);
    // Region plot gets a close-fitting, conventional 1/2/5 scale while
    // preserving the zero origin and all cumulative totals.
    // A quiet 1/2/5 axis with roughly four intervals rather than seven
    // competing gridlines. The true zero and final summed count remain exact.
    const regionMagnitude=10**Math.floor(Math.log10(Math.max(1,endTotal)/4));
    const regionStep=Math.max(1,Math.round(
      [1,2,5,10].find(n=>n*regionMagnitude>=Math.max(1,endTotal)/4)*regionMagnitude));
    // Keep a modest ~5% headroom instead of 20-25% unused upper space.
    // Retain a linear zero-origin scale and conventional 1/2/5 tick steps.
    const topIncrement=Math.max(.25,regionStep/4);
    const regionMax=Math.max(regionStep,Math.ceil(endTotal*1.05/topIncrement)*topIncrement);
    const regionTicks=Array.from({length:Math.floor(regionMax/regionStep)+1},
      (_,i)=>i*regionStep);
    // Keep the existing independent daily-new axis unchanged.
    const niceCountAxis=maxValue=>{
      const observed=Math.max(1,Math.ceil(Number(maxValue)||0));
      const rough=observed/4;
      const magnitude=10**Math.floor(Math.log10(rough));
      const selected=[1,2,5,10].find(v=>v*magnitude>=rough)*magnitude;
      const step=Math.max(1,Math.round(selected));
      const upper=Math.ceil(observed/step)*step;
      return {max:upper,step,ticks:Array.from({length:Math.round(upper/step)+1},(_,i)=>i*step)};
    };
    // First posting day sits exactly at the left edge, final day at the
    // right edge. Do not reserve an empty full-day margin before the data.
    const trendX=i=>left+(bins===1?0:Math.max(0,i-1)/(bins-1))*plotW;
    const trendY=value=>base-value/regionMax*(base-top);
    // Preserve an absolute-value y scale but remove the redundant long
    // horizontal gridlines. Only local dashed cumulative-height references
    // below explain the three final regional intervals.
    const gridTicks=regionTicks.map(v=>
      '<text class="region-spark-value" x="'+(left-9)+'" y="'+(trendY(v)+3).toFixed(2)+
      '" text-anchor="end">'+v.toLocaleString('en-US')+'</text>'
    ).join('');
    const regionTickFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'Asia/Singapore'});
    // This Date-only chart helper must NEVER shadow the ISO-safe list dayLabel.
    const regionAxisDayLabel=(date)=>regionTickFormat.format(date);
    const axisCssWidth=distEl.getBoundingClientRect().width||TW;
    // Calendar ticks describe a REGULAR cadence, not the two arbitrary data
    // endpoints. Keep the calendar axis free of supplementary range captions.
    const calendarCandidates=[];
    const calendarMode=bins>180?'quarter':bins>56?'month':bins>7?'week':'day';
    const calendarStep=calendarMode==='quarter'?(bins>730?12:bins>365?6:3):calendarMode==='week'
      ?(7/(bins-1)*plotW*axisCssWidth/TW>=43?7:14)
      :calendarMode==='day'?Math.max(1,Math.ceil(bins/5),Math.ceil(40*Math.max(1,bins-1)/(plotW*axisCssWidth/TW))):1;
    const monthFormat=new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:'UTC'});
    for(let day=0;day<bins;day++){
      const dateKey=window.JobDates.key(tMin+day*dayMs),date=new Date(dateKey+'T00:00:00Z'),serial=Math.floor(date.getTime()/dayMs);
      const month=date.getUTCMonth();
      const include=calendarMode==='quarter'||calendarMode==='month'
        ?date.getUTCDate()===1&&month%calendarStep===0
        :calendarMode==='week'?(serial-4)%calendarStep===0
        :day%calendarStep===0;
      if(!include)continue;
      calendarCandidates.push({day,date:date.toISOString().slice(0,10),label:
        calendarMode==='quarter'||calendarMode==='month'?monthFormat.format(date):regionAxisDayLabel(date)});
    }
    const dateTicks=calendarCandidates.map(item=>{
      const x=trendX(item.day+1),anchor=x-left<24?'start':TW-right-x<24?'end':'middle';
      return '<line class="region-date-tick" x1="'+x.toFixed(2)+'" x2="'+x.toFixed(2)+'" y1="333" y2="337"/>'+
        '<text class="region-spark-date" x="'+x.toFixed(2)+
        '" y="351" data-day="'+item.day+'" data-date="'+item.date+'" text-anchor="'+anchor+'">'+
        escSvg(item.label)+'</text>';
    }).join('');
    // Snapshot counts and share labels are generated from precisely the same
    // cumulative series and denominator as the stacked y-axis (including the
    // carried-in earlier roles). Never display a static percentage.
    const snapshotCounts=cumulativeSeries.map(values=>values[bins]);
    const countFormat=new Intl.NumberFormat('en-US');
    // Largest-remainder allocation keeps the three displayed shares at
    // exactly 100.0%, even for uneven counts after tenths-place rounding.
    const rawShareTenths=snapshotCounts.map(n=>endTotal?n*1000/endTotal:0);
    const shareTenths=rawShareTenths.map(n=>Math.floor(n));
    const leftover=endTotal?1000-shareTenths.reduce((a,n)=>a+n,0):0;
    const shareRank=rawShareTenths.map((n,i)=>({i,fraction:n-Math.floor(n)}))
      .sort((a,b)=>b.fraction-a.fraction||a.i-b.i);
    for(let i=0;i<leftover;i++)shareTenths[shareRank[i].i]++;
    // Exact final stacked levels: zero, HK, HK+SG, HK+SG+CN. Four SHORT
    // dashed references are confined to the open early-year zone, never
    // drawn through the area. Three staggered, detached double-end measures
    // indicate the true vertical distance of each regional interval; they
    // are not a second continuous value axis.
    const endBoundaries=regionOrder.map((_,i)=>
      snapshotCounts.slice(0,i+1).reduce((n,v)=>n+v,0));
    const cumulativeLevels=[0,...endBoundaries];
    const bandMiddleY=regionOrder.map((_,i)=>
      trendY((cumulativeLevels[i]+cumulativeLevels[i+1])/2));
    const shortHistory=bins<100;
    // Uneven editorial spacing follows the ascending curves: a measured
    // 65-unit step, then a more open 79-unit step. Keep every vertical
    // dimension attached to the true cumulative boundaries.
    const measureX={HK:78,SG:143,CN:222};
    const referenceLines=[...new Set(cumulativeLevels)].map(level=>{
      const adjacent=regionOrder.filter((k,i)=>snapshotCounts[i]>0&&
        (cumulativeLevels[i]===level||cumulativeLevels[i+1]===level)).map(k=>measureX[k]);
      if(!adjacent.length)return '';
      return '<line class="region-measure-reference" data-level="'+level+
        '" x1="'+(Math.min(...adjacent)-10)+'" x2="'+(Math.max(...adjacent)+14)+
        '" y1="'+trendY(level).toFixed(2)+'" y2="'+trendY(level).toFixed(2)+'"/>';
    }).join('');
    const verticalMeasures=regionOrder.map((k,i)=>{
      const count=snapshotCounts[i];
      if(!count)return '';
      const x=measureX[k];
      const low=trendY(cumulativeLevels[i]),high=trendY(cumulativeLevels[i+1]);
      // Editorial interval mark, not a directional arrow: two short terminal
      // rules touch the REAL cumulative boundaries. Their final CSS-pixel
      // width and paired visibility are resolved after SVG layout, and
      // recomputed on resize to avoid stale pre-render width measurements.
      const capHalf=4.2*TW/axisCssWidth;
      const capLines=[["upper",high],["lower",low]].map(([edge,y])=>
        '<line class="region-measure-cap" data-region="'+k+
        '" data-edge="'+edge+'" x1="'+(x-capHalf).toFixed(2)+
        '" x2="'+(x+capHalf).toFixed(2)+'" y1="'+y.toFixed(2)+
        '" y2="'+y.toFixed(2)+'"/>').join('');
      return '<g class="region-series '+k.toLowerCase()+' region-measure-group">'+
        '<line class="region-measure-height" data-region="'+k+
        '" data-count="'+count+'" data-lower="'+cumulativeLevels[i]+
        '" data-upper="'+cumulativeLevels[i+1]+'" x1="'+x+'" x2="'+x+
        '" y1="'+low.toFixed(2)+'" y2="'+high.toFixed(2)+'"/>'+
        capLines+'</g>';
    }).join('');
    const localMeasurements='<g class="region-measurements" aria-hidden="true">'+
      referenceLines+verticalMeasures+'</g>';
    // Two-line regional readings use genuine CSS pixels on mobile. They
    // sit between dashed levels, where the early-year chart is still empty.
    // The labels may shift to avoid collisions, but the dimension strokes
    // never move away from their actual cumulative y coordinates.
    // Nudge text optically by only a few real CSS pixels. Bound each nudge
    // to 15% of its own band height, including narrow/uneven data histories.
    const labelBiasPx={HK:-4,SG:3,CN:-3};
    const visibleRows=regionOrder.map((k,i)=>{
      const bandHeight=Math.abs(trendY(cumulativeLevels[i])-trendY(cumulativeLevels[i+1]));
      const requested=labelBiasPx[k]*TW/axisCssWidth;
      const opticalBias=Math.sign(requested)*Math.min(Math.abs(requested),bandHeight*.15);
      return {k,i,target:bandMiddleY[i]+opticalBias};
    })
      .filter(row=>snapshotCounts[row.i]>0).sort((a,b)=>a.target-b.target);
    const labelMargin=Math.max(22,22*TW/axisCssWidth);
    const minLabelY=top+labelMargin,maxLabelY=base-labelMargin;
    const minGap=Math.max(40,40*TW/axisCssWidth);
    let previous=minLabelY-minGap;
    visibleRows.forEach(row=>{
      row.y=Math.max(minLabelY,row.target,previous+minGap);
      previous=row.y;
    });
    const overflow=visibleRows.length?Math.max(0,visibleRows.at(-1).y-maxLabelY):0;
    visibleRows.forEach(row=>row.y-=overflow);
    const labelY=Object.fromEntries(visibleRows.map(row=>[row.k,row.y]));
    // As the accumulated bands rise towards the right, the inset editorial
    // readings advance gently rightward too, rather than forming a rigid column.
    // Keep every value inside the existing left whitespace, never in a side panel.
    const labelX=Object.fromEntries(regionOrder.map(k=>[k,measureX[k]+Math.max(.031*TW,16*TW/axisCssWidth)]));
    const directLabels='<div class="region-end-labels" aria-hidden="true">'+
      regionOrder.map((k,i)=>{
        const count=snapshotCounts[i];
        if(!count)return '';
        const share=(shareTenths[i]/10).toFixed(1)+'%';
        return '<div class="region-series '+k.toLowerCase()+
          ' region-end-label" data-region="'+k+'" data-count="'+count+
          '" data-share="'+share+'" data-band-center="'+bandMiddleY[i].toFixed(2)+
          '" style="top:'+(labelY[k]/TH*100).toFixed(4)+
          '%;left:'+(labelX[k]/TW*100).toFixed(4)+'%">'+
          '<span class="region-end-name">'+k+'</span>'+
          '<strong class="region-end-count">'+countFormat.format(count)+'</strong>'+
          '<span class="region-end-share">'+share+'</span></div>';
      }).join('')+'</div>';
    // Retain ALL daily counts and every exact date. Only the painted
    // contours use shared adaptive knots: each cumulative boundary deviates
    // by at most 0.58 SVG pixels from its real daily height.
    // Monotone cubic slopes preserve the original vertical stack and cannot
    // introduce an artificial dip in a cumulative series.
    const sumBoundary=(layers,arrays)=>Array.from({length:bins+1},(_,i)=>
      arrays.slice(0,layers).reduce((sum,values)=>sum+values[i],0));
    const upperBoundaries=regionOrder.map((_,i)=>sumBoundary(i+1,cumulativeSeries));
    const knotDays=bins===1?[1]:[1,bins];
    const slopeAtKnots=(values,knots)=>{
      const result=Array.from({length:bins+1},()=>0);
      if(knots.length===1)return result;
      const rates=knots.slice(1).map((day,j)=>
        (values[day]-values[knots[j]])/(day-knots[j]));
      result[knots[0]]=rates[0];
      result[knots.at(-1)]=rates.at(-1);
      for(let j=1;j<knots.length-1;j++){
        const before=rates[j-1],after=rates[j];
        result[knots[j]]=before<=0||after<=0?0:2*before*after/(before+after);
      }
      return result;
    };
    const cubicAt=(values,slopes,a,b,day)=>{
      const t=(day-a)/(b-a),t2=t*t,t3=t2*t,span=b-a;
      return (2*t3-3*t2+1)*values[a]+(t3-2*t2+t)*span*slopes[a]+
        (-2*t3+3*t2)*values[b]+(t3-t2)*span*slopes[b];
    };
    let regionSlopes=[],curveErrorPx=0;
    for(;;){
      regionSlopes=cumulativeSeries.map(values=>slopeAtKnots(values,knotDays));
      let worstDay=-1,worstError=0;
      for(let seg=0;seg<knotDays.length-1;seg++){
        const a=knotDays[seg],b=knotDays[seg+1];
        for(let day=a+1;day<b;day++){
          let interpolated=0;
          for(let ri=0;ri<regionOrder.length;ri++){
            interpolated+=cubicAt(cumulativeSeries[ri],regionSlopes[ri],a,b,day);
            const error=Math.abs(interpolated-upperBoundaries[ri][day])*
              (base-top)/regionMax;
            if(error>worstError){worstError=error;worstDay=day;}
          }
        }
      }
      curveErrorPx=worstError;
      if(worstDay<0||worstError<=.58||knotDays.length>=bins)break;
      knotDays.push(worstDay);
      knotDays.sort((x,y)=>x-y);
    }
    const fmtPoint=(x,y)=>x.toFixed(2)+','+y.toFixed(2);
    const contourPath=(values,slopes,reverse=false)=>{
      if(bins===1){
        const y=trendY(values[1]);
        return reverse
          ?'M'+fmtPoint(TW-right,y)+' L'+fmtPoint(left,y)
          :'M'+fmtPoint(left,y)+' L'+fmtPoint(TW-right,y);
      }
      const indices=reverse?[...knotDays].reverse():knotDays;
      let d='M'+fmtPoint(trendX(indices[0]),trendY(values[indices[0]]));
      for(let j=1;j<indices.length;j++){
        const a=indices[j-1],b=indices[j],dx=trendX(b)-trendX(a),days=b-a;
        d+=' C'+fmtPoint(trendX(a)+dx/3,
          trendY(values[a]+slopes[a]*days/3))+
          ' '+fmtPoint(trendX(b)-dx/3,
          trendY(values[b]-slopes[b]*days/3))+
          ' '+fmtPoint(trendX(b),trendY(values[b]));
      }
      return d;
    };
    const series=regionOrder.map((k,ri)=>{
      const daily=bucketCounts[ri],regional=cumulativeSeries[ri];
      const lower=sumBoundary(ri,cumulativeSeries);
      const upper=sumBoundary(ri+1,cumulativeSeries);
      const lowerSlope=sumBoundary(ri,regionSlopes);
      const upperSlope=sumBoundary(ri+1,regionSlopes);
      const className='region-series '+k.toLowerCase();
      const active=regional[bins]>0;
      // Each band covers the entire timeline; zero daily additions do NOT
      // interrupt the region's already cumulative area.
      const contour=active?contourPath(upper,upperSlope):'';
      const area=active?'<path class="region-stack-band" d="'+contour+
        ' '+contourPath(lower,lowerSlope,true).replace(/^M/,'L')+' Z"/>':'';
      const hits=daily.map((n,i)=>{
        if(!n)return '';
        const current=new Date(tMin+i*dayMs);
        const label=REGIONS[k].label+' · '+regional[i+1]+' currently active roles first recorded by '+
          regionTickFormat.format(current)+' · +'+n+' first recorded that day';
        return '<circle class="region-spark-hit" cx="'+trendX(i+1).toFixed(2)+
          '" cy="'+trendY((lower[i+1]+upper[i+1])/2).toFixed(2)+
          '" r="5" data-bin="'+i+'" data-count="'+n+
          '" data-cumulative="'+regional[i+1]+'" data-lower="'+lower[i+1]+
          '" data-upper="'+upper[i+1]+'" data-stacked="'+
          cumulativeSeries.reduce((sum,region)=>sum+region[i+1],0)+
          '" role="img" aria-label="'+escSvg(label)+
          '"><title>'+escSvg(label)+'</title></circle>';
      }).join('');
      return {
        area:'<g class="'+className+' region-fill">'+area+'</g>',
        outline:'<g class="'+className+' region-boundary">'+
          (contour?'<path class="region-spark-line" clip-path="url(#dist-region-contour-edge)" d="'+contour+'"/>':'')+hits+'</g>'
      };
    });
    distEl.innerHTML='<div class="region-plot-stage'+(shortHistory?' is-short-history':'')+
      '" data-visible-total="'+endTotal+'">'+
      '<svg class="region-time-svg" data-chart-kind="cumulative-stack"'+
      ' data-day-bins="'+bins+'" data-final-total="'+endTotal+'" data-carry-in="'+carryInTotal+
      '" data-plot-right="'+(TW-right)+'" data-calendar-mode="'+calendarMode+'" data-calendar-step="'+calendarStep+
      '" data-axis-max="'+regionMax+
      '" data-curve-knots="'+knotDays.length+'" data-curve-error="'+curveErrorPx.toFixed(3)+
      '" data-region-hk="'+cumulativeSeries[0][bins]+
      '" data-region-sg="'+cumulativeSeries[1][bins]+
      '" data-region-cn="'+cumulativeSeries[2][bins]+'" viewBox="0 0 '+TW+' '+TH+
      '" role="img" aria-label="Cumulative stack of currently active roles by date first seen: HK, then SG, then CN. '+countFormat.format(endTotal)+
      ' active roles in this chart: '+regionOrder.map((k,i)=>k+' '+countFormat.format(snapshotCounts[i])+' ('+(shareTenths[i]/10).toFixed(1)+'%)').join(', ')+
      (carryInTotal?'. The stack starts at '+countFormat.format(carryInTotal)+' roles first listed before '+regionTickFormat.format(new Date(tMin))+', still open':'')+
      '. The y-axis is the sum of these three regions, not historical active inventory">'+
      // The filled band and its contour end at the exact same x. A painted
      // stroke otherwise extends beyond its own path endpoint (especially
      // when round line caps are enabled and SVG overflow is visible).
      // Clip ONLY contour paint at the shared right boundary, retaining
      // interaction targets and all fill geometry.
      '<defs><clipPath id="dist-region-contour-edge" clipPathUnits="userSpaceOnUse">'+
      '<rect x="0" y="0" width="'+(TW-right)+'" height="'+TH+'"/></clipPath></defs>'+
      gridTicks+series.map(layer=>layer.area).join('')+localMeasurements+
      '<g class="region-projections" aria-hidden="true" pointer-events="none"></g>'+
      series.map(layer=>layer.outline).join('')+dateTicks+'</svg>'+
      directLabels+'</div>';
    // Each regional boundary now has ONE uninterrupted, subordinate guide to
    // its real plotted endpoint. The former bounding-box cutouts removed broad
    // spans of the line when a nearby two-line label merely touched its padding.
    // Align text in the open space between its actual rows instead; never carve
    // a hole in a guide and never draw a guide through visible letterforms.
    distEl._regionProjectionCleanup?.();
    const projectionSvg=distEl.querySelector('.region-time-svg');
    window.watchChartUnits?.(projectionSvg);
    const projectionLayer=projectionSvg.querySelector('.region-projections');
    let projectionFrame=0,projectionDisposed=false,projectionMarkup='';
    const updateRegionProjections=()=>{
      projectionFrame=0;
      if(projectionDisposed||!projectionSvg.isConnected)return;
      const box=projectionSvg.getBoundingClientRect();
      if(!box.width||!box.height)return;
      // Size end caps using the ACTUAL post-layout SVG pixel width, not
      // the pre-render host width (which can change in flex/grid layouts).
      // ResizeObserver maintains the 8.4px optical standard after rotation.
      const finalHalf=4.2*TW/box.width;
      for(const group of projectionSvg.querySelectorAll('.region-measure-group')){
        const stem=group.querySelector('.region-measure-height');
        const x=Number(stem.getAttribute('x1'));
        const heightPx=Math.abs(Number(stem.getAttribute('y1'))-
          Number(stem.getAttribute('y2')))*box.height/TH;
        for(const cap of group.querySelectorAll('.region-measure-cap')){
          cap.setAttribute('x1',(x-finalHalf).toFixed(3));
          cap.setAttribute('x2',(x+finalHalf).toFixed(3));
          cap.style.display=heightPx>=10?'':'none';
        }
      }
      const references=[...projectionSvg.querySelectorAll('.region-measure-reference')]
        .filter(node=>Number(node.dataset.level)>0).map(node=>({
          level:Number(node.dataset.level),y:Number(node.getAttribute('y1')),
          start:Number(node.getAttribute('x2')),end:TW-right
        }));
      const labels=[...distEl.querySelectorAll('.region-end-label')];
      // Reset optical offsets before measuring after viewport/font changes.
      labels.forEach(node=>{node.style.transform='translateY(-50%)';});
      const cssY=y=>box.top+y*box.height/TH;
      const cssX=x=>box.left+x*box.width/TW;
      // Measure all text once, then solve their positions jointly. A greedy
      // per-label nudge can strand the middle label after a late font change.
      // Prefer the original staircase; search wider only when it cannot fit.
      const geometry=labels.map(label=>{
        const frame=label.getBoundingClientRect();
        const rows=[...label.querySelectorAll('.region-end-name,.region-end-count,.region-end-share')]
          .map(node=>node.getBoundingClientRect());
        const guides=references.filter(ref=>rows.some(rect=>rect.right>cssX(ref.start)&&rect.left<cssX(ref.end)))
          .map(ref=>cssY(ref.y));
        return {label,frame,rows,guides};
      }).sort((a,b)=>a.frame.top-b.frame.top);
      const positions=(item,limit,allowCollision=false)=>{
        const options=[];
        for(let step=0;step<=Math.ceil(limit*2);step++){
          for(const delta of step===0?[0]:[-step*.5,step*.5]){
            if(item.frame.top+delta<box.top+5||item.frame.bottom+delta>box.bottom-5)continue;
            const collisions=item.guides.reduce((n,y)=>n+item.rows.filter(rect=>y>=rect.top+delta-.9&&y<=rect.bottom+delta+.9).length,0);
            if(!collisions||allowCollision)options.push({delta,collisions,top:item.frame.top+delta,bottom:item.frame.bottom+delta});
          }
        }
        return options.sort((a,b)=>a.collisions-b.collisions||Math.abs(a.delta)-Math.abs(b.delta));
      };
      const solve=(limit,allowCollision=false)=>{
        const choices=geometry.map(item=>positions(item,limit,allowCollision));
        if(!choices.length)return [];
        if(choices.some(items=>!items.length))return null;
        // Dynamic programming over the ordered labels: keep the least-cost
        // preceding option whose lower edge clears this option's upper edge.
        // This gives the same global optimum without an exponential search.
        let states=choices[0].map(option=>({option,cost:Math.abs(option.delta)+option.collisions*10000,prev:null}));
        for(let i=1;i<choices.length;i++){
          const earlier=states.slice().sort((a,b)=>a.option.bottom-b.option.bottom);
          let cursor=0,best=null;
          states=choices[i].slice().sort((a,b)=>a.top-b.top).flatMap(option=>{
            while(cursor<earlier.length&&earlier[cursor].option.bottom+1.5<=option.top){
              const candidate=earlier[cursor++];
              if(!best||candidate.cost<best.cost)best=candidate;
            }
            return best?[{option,cost:best.cost+Math.abs(option.delta)+option.collisions*10000,prev:best}]:[];
          });
          if(!states.length)return null;
        }
        let best=states.reduce((a,b)=>!a||b.cost<a.cost?b:a,null);
        if(!best)return null;
        const solution=[];
        while(best){solution.push(best.option);best=best.prev;}
        return solution.reverse();
      };
      const limit=Math.ceil(box.height);
      let layout=solve(24)||solve(limit);
      // On a truly overcrowded phone, leave the guide continuous behind
      // foreground text. Minimize actual glyph collisions, then displacement.
      if(!layout)layout=solve(limit,true);
      if(layout)geometry.forEach((item,i)=>{
        const shift=layout[i].delta;
        if(shift)item.label.style.transform='translateY(calc(-50% + '+shift.toFixed(1)+'px))';
      });
      const markup=references.map(ref=>
        '<g class="region-projection" data-level="'+ref.level+
        '" data-start="'+ref.start+'" data-end="'+ref.end+'" data-y="'+ref.y+'">'+
        '<line class="region-projection-line" x1="'+ref.start+'" x2="'+ref.end+
        '" y1="'+ref.y+'" y2="'+ref.y+'"/></g>'
      ).join('');
      if(markup!==projectionMarkup){projectionLayer.innerHTML=markup;projectionMarkup=markup;}
      projectionLayer.dataset.ready='true';
    };
    const scheduleRegionProjections=()=>{
      if(!projectionDisposed&&!projectionFrame)projectionFrame=requestAnimationFrame(updateRegionProjections);
    };
    // Relayout is deterministic on rotation, responsive resize and font load.
    const projectionObserver=typeof ResizeObserver==='function'
      ?new ResizeObserver(scheduleRegionProjections):null;
    projectionObserver?.observe(projectionSvg);
    distEl.querySelectorAll('.region-end-label').forEach(node=>projectionObserver?.observe(node));
    if(!projectionObserver)window.addEventListener('resize',scheduleRegionProjections);
    document.fonts?.ready.then(scheduleRegionProjections);
    distEl._regionProjectionCleanup=()=>{
      projectionDisposed=true;cancelAnimationFrame(projectionFrame);
      projectionObserver?.disconnect();
      window.removeEventListener('resize',scheduleRegionProjections);
    };
    updateRegionProjections();
    // Figure 01 headline and inspection: both read the same cumulative series
    // as the painted bands, so the tooltip can never disagree with the chart.
    // Shared labels for both figure tooltips, independent of editorial copy.
    const regionName={HK:'Hong Kong',SG:'Singapore',CN:'Mainland China',OTHER:'Other'};
    if(window.VizTip&&bins>1){
      const ns='http://www.w3.org/2000/svg';
      const guide=document.createElementNS(ns,'line');
      guide.setAttribute('class','region-crosshair');guide.setAttribute('y1',String(top));guide.setAttribute('y2',String(base));
      guide.style.display='none';
      const capture=document.createElementNS(ns,'rect');
      capture.setAttribute('class','region-hover-capture');
      // A day can be narrower than a whole CSS pixel. Keep the true day
      // boundaries inside the plot; give the endpoints extra room only in
      // the unused SVG margins, where inspect() clamps to the first/last day.
      const pad=Math.min(left,right,Math.max(6,plotW/(bins-1)/2));
      capture.setAttribute('x',(left-pad).toFixed(2));capture.setAttribute('y',String(top));
      capture.setAttribute('width',(plotW+2*pad).toFixed(2));capture.setAttribute('height',String(base-top));
      projectionSvg.append(guide,capture);
      const tipDate={format:date=>window.JobDates.fullDay(date)};
      const inspect=e=>{
        const box=projectionSvg.getBoundingClientRect();if(!box.width)return;
        const vx=(e.clientX-box.left)/box.width*TW;
        const i=Math.max(1,Math.min(bins,Math.round((vx-left)/plotW*(bins-1))+1));
        const x=trendX(i).toFixed(2);guide.setAttribute('x1',x);guide.setAttribute('x2',x);guide.style.display='';
        const values=regionOrder.map((_,ri)=>cumulativeSeries[ri][i]);
        const sum=values.reduce((a,b)=>a+b,0);
        const lines=regionOrder.map((k,ri)=>({k,ri})).reverse()
          .map(({k,ri})=>window.VizTip.row(regionName[k],countFormat.format(values[ri]),k)).join('');
        window.VizTip.show('<span class="viz-tip-title">Currently active roles first recorded by '+tipDate.format(new Date(tMin+(i-1)*dayMs))+'</span>'+
          lines+window.VizTip.row('Total',countFormat.format(sum)),e.clientX,e.clientY);
      };
      capture.addEventListener('pointermove',inspect);
      capture.addEventListener('pointerleave',e=>{if(e.pointerType==='touch')return;guide.style.display='none';window.VizTip.hide();});
    }
    /* 近 30 日招聘节奏 · 一日一点，折线与日刻度 */
    const RKEYS=["OTHER","SG","HK","CN"];
    const rcounts={};
    if(typeof postingHistoryDaily!=="undefined"&&postingHistoryDaily){
      for(const [date,values] of Object.entries(postingHistoryDaily)){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!values||typeof values!=="object")continue;
        rcounts[date]=Object.fromEntries(RKEYS.map(region=>[region,Math.max(0,Number(values[region])||0)]));
      }
    }else{
      // One-time compatibility while the ledger is first published. This
      // fallback counts retained firstSeen cohorts, including expired roles.
      (typeof data!=="undefined"?data:chartData).forEach(j=>{const k=dayKey(j.firstSeen);const r=norm(j.location);(rcounts[k]=rcounts[k]||{})[r]=(rcounts[k][r]||0)+1;});
    }
    const today=window.JobDates.key(window.AuthGuest?.overview?.updated||(typeof snapshotUpdatedAt==='string'&&snapshotUpdatedAt)||(typeof lastUpd==='string'&&lastUpd)||Date.now()),days=[];
    for(let i=29;i>=0;i--){const key=window.JobDates.addDays(today,-i),d=new Date(key+"T00:00:00Z"),rc=rcounts[key]||{};days.push({key,date:d,label:window.JobDates.shortDay(key).toUpperCase(),weekend:[0,6].includes(window.JobDates.weekday(key)),rc,total:RKEYS.reduce((s,r)=>s+(rc[r]||0),0)});}
    const smax=Math.max(...days.map(d=>d.total),1),peak=Math.max(...days.map(d=>d.total));
    /* Daily flow. Every column is the exact posting-day count for one local
       calendar day, stacked by market in the same order and pigments as
       Figure 01 (HK at the base, then SG, then CN; OTHER on top, neutral).
       Daily inspection retains exact date, count and a trailing 7-day
       average in tooltips; no average line is drawn over the columns. */
    const SW=520,SH=158,sLeft=33,sRight=17,sTop=24,sBase=130,sPlotW=SW-sLeft-sRight,sPlotH=sBase-sTop;
    const sx=i=>sLeft+(i/(days.length-1))*sPlotW;
    const rhythmAxis=niceCountAxis(smax);
    const sy=v=>sBase-(v/rhythmAxis.max)*sPlotH;
    const barWidth=Math.min(11.3,sPlotW/days.length*.72);
    const scaleValues=rhythmAxis.ticks;
    const STACK=["HK","SG","CN","OTHER"];
    const dayTotal=date=>{const rc=rcounts[keyOf(date)]||{};return RKEYS.reduce((sum,r)=>sum+(rc[r]||0),0);};
    const trailing=days.map(d=>{
      let sum=0;
      for(let back=0;back<7;back++){sum+=dayTotal(window.JobDates.addDays(d.key,-back));}
      return sum/7;
    });
    const lastIndex=days.length-1;
    const guides=scaleValues.map(v=>
      '<line class="rhythm-grid" x1="'+sLeft+'" y1="'+sy(v).toFixed(2)+
      '" x2="'+(SW-sRight)+'" y2="'+sy(v).toFixed(2)+'"/>'+
      '<text class="rhythm-scale-label" x="'+(sLeft-10)+'" y="'+(sy(v)+3).toFixed(2)+
      '" text-anchor="end">'+v+'</text>'
    ).join('');
    const step=sPlotW/(days.length-1);
    const weekendBands=days.map((d,i)=>d.weekend?'<rect class="rhythm-weekend" x="'+(sx(i)-step/2).toFixed(2)+
      '" y="'+sTop+'" width="'+step.toFixed(2)+'" height="'+sPlotH+'"/>':'').join('');
    const peakIndex=peak>0?days.findIndex(d=>d.total===peak):-1;
    const bars=days.map((d,i)=>{
      const x=sx(i)-barWidth/2,y=sy(d.total),h=Math.max(0,sBase-y);
      const isPeak=i===peakIndex,partial=i===lastIndex;
      let running=0;
      const segments=STACK.map(r=>{
        const n=d.rc[r]||0;if(!n)return '';
        const y1=sy(running+n),y0=sy(running);running+=n;
        return '<rect class="rhythm-seg '+r.toLowerCase()+'" data-region="'+r+'" data-count="'+n+
          '" x="'+x.toFixed(2)+'" y="'+y1.toFixed(2)+'" width="'+barWidth.toFixed(2)+
          '" height="'+Math.max(0,y0-y1).toFixed(2)+'"/>';
      }).join('');
      const label=d.label+': '+d.total+' new postings'+(partial?' so far':'')+
        STACK.filter(r=>d.rc[r]).map(r=>', '+r+' '+d.rc[r]).join('');
      return '<g class="rhythm-point'+(partial?' is-partial':'')+'" tabindex="'+(i===lastIndex?'0':'-1')+'" role="img" data-day="'+i+
        '" data-total="'+d.total+'" aria-label="'+label+'">'+segments+
        '<rect class="rhythm-bar'+(d.weekend?' weekend':'')+(isPeak?' peak':'')+
        '" x="'+x.toFixed(2)+'" y="'+y.toFixed(2)+'" width="'+barWidth.toFixed(2)+
        '" height="'+h.toFixed(2)+'" rx="0.8"/>'+
        '<rect class="rhythm-bar-hit" x="'+(sx(i)-step/2).toFixed(2)+'" y="'+sTop+
        '" width="'+step.toFixed(2)+'" height="'+(sBase-sTop)+'"/></g>';
    }).join('');
    const peakLabel=peakIndex>=0?'<text class="rhythm-peak-label" x="'+sx(peakIndex).toFixed(2)+'" y="'+(sy(peak)-5).toFixed(2)+
      '" text-anchor="middle">'+peak+'</text>':'';
    // A 30-day window always uses real Mondays, seven days apart. Do not
    // inject arbitrary endpoints or silently drop weeks to fit endpoint text.
    const rhythmTickFormat={format:d=>window.JobDates.shortDay(d)};
    const rhythmMarks=days.map((d,i)=>window.JobDates.weekday(d.key)===1?i:-1).filter(i=>i>=0);
    const dateLabels=rhythmMarks.map(i=>{
      const x=sx(i),anchor=x-sLeft<24?'start':SW-sRight-x<24?'end':'middle';
      return '<line class="rhythm-date-tick" x1="'+x.toFixed(1)+'" x2="'+x.toFixed(1)+'" y1="136" y2="140"/>'+
        '<text class="rhythm-axis-label" x="'+x.toFixed(1)+
        '" y="153" data-day="'+i+'" data-date="'+keyOf(days[i].date)+'" text-anchor="'+anchor+'">'+
        rhythmTickFormat.format(days[i].date)+'</text>';
    }).join('');
    const sparkEl=document.getElementById("spark");
    sparkEl._scopeEvents?.abort();const sparkEvents=new AbortController();sparkEl._scopeEvents=sparkEvents;
    sparkEl.innerHTML='<svg class="rhythm-svg" data-chart-kind="stacked-daily" viewBox="0 0 '+SW+' '+SH+
      '" role="img" aria-label="30-day new postings, one column per day stacked by market. Each column provides the exact date and count.">'+
      weekendBands+guides+bars+peakLabel+dateLabels+'</svg>';
    window.watchChartUnits?.(sparkEl.querySelector('.rhythm-svg'));
    if(window.VizTip){
      const tipFormat={format:d=>window.JobDates.fullDay(d,{weekday:true})};
      const inspectDay=(node,x,y,target=null)=>{
        const i=Number(node.dataset.day),d=days[i];if(!d)return;
        sparkEl.querySelectorAll('.rhythm-point.is-hover').forEach(n=>n.classList.remove('is-hover'));
        node.classList.add('is-hover');
        const lines=[...STACK].reverse().filter(r=>d.rc[r]).map(r=>window.VizTip.row(regionName[r],d.rc[r],r)).join('');
        window.VizTip.show('<span class="viz-tip-title">'+tipFormat.format(d.date)+(i===lastIndex?' · so far':'')+'</span>'+lines+
          window.VizTip.row('Total',d.total)+(i<lastIndex?window.VizTip.row('7-day average',Math.round(trailing[i])):''),x,y,target);
      };
      const clear=()=>{sparkEl.querySelectorAll('.rhythm-point.is-hover').forEach(n=>n.classList.remove('is-hover'));window.VizTip.hide();};
      // Keyboard inspection owns the tooltip until focus genuinely leaves the
      // figure. Pointerleave or empty-plot moves must not erase that reading.
      const keyboardInspecting=()=>sparkEl.contains(document.activeElement);
      sparkEl.addEventListener('pointermove',e=>{
        const node=e.target.closest('.rhythm-point');
        if(node&&!keyboardInspecting())inspectDay(node,e.clientX,e.clientY);
        else if(!node&&!keyboardInspecting())clear();
      },{signal:sparkEvents.signal});
      sparkEl.addEventListener('pointerleave',e=>{
        if(e.pointerType!=='touch'&&!keyboardInspecting())clear();
      },{signal:sparkEvents.signal});
      sparkEl.addEventListener('focusin',e=>{
        const node=e.target.closest('.rhythm-point');if(!node)return;
        inspectDay(node,0,0,node.querySelector('.rhythm-bar-hit')||node);
      },{signal:sparkEvents.signal});
      sparkEl.addEventListener('focusout',e=>{
        if(!sparkEl.contains(e.relatedTarget))clear();
      },{signal:sparkEvents.signal});
    }
    // One tab stop for all thirty columns; arrow keys, Home and End move by day.
    sparkEl.addEventListener('keydown',e=>{
      const node=e.target.closest?.('.rhythm-point');if(!node)return;
      const points=[...sparkEl.querySelectorAll('.rhythm-point')],at=points.indexOf(node);
      const to=e.key==='ArrowLeft'?at-1:e.key==='ArrowRight'?at+1:e.key==='Home'?0:e.key==='End'?points.length-1:null;
      if(to===null||to<0||to>=points.length)return;
      e.preventDefault();node.tabIndex=-1;points[to].tabIndex=0;points[to].focus();
    },{signal:sparkEvents.signal});    requestAnimationFrame(()=>sparkEl.classList.add('is-ready'));
    // Both daily charts count original roles. A repost never resets the start of a role.
    window.MarketWidth?.render(window.AuthGuest?.marketBreadthRows||data,days);
    if(window.AuthGuest){AuthGuest.coverPlot('dist');AuthGuest.coverPlot('spark');}
    if(!window.AuthGuest){top50Rows=chartData;renderTop50(top50Rows,top50Mode);}
    // Only the legacy non-windowed fallback yields between batches.
    // The normal virtualized path commits the scope in this event turn.
    // Yield between small batches so input is processed while older records load.
    const yieldToBrowser=()=>new Promise(resolve=>setTimeout(resolve,0));
    const groups=new Map();
    data.forEach(j=>{const t=placeAt(j);const k=dayKey(t);if(!groups.has(k))groups.set(k,{label:dayLabel(t),items:[]});groups.get(k).items.push(j);});
    const orderedGroups=[...groups.entries()].sort((a,b)=>{if(a[0]==="—")return 1;if(b[0]==="—")return -1;return a[0]<b[0]?1:a[0]>b[0]?-1:0;});
    orderedGroups.forEach(([,g])=>{g.items.sort((x,y)=>{const tx=Date.parse(x.pushTime||x.firstSeen||"")||0,ty=Date.parse(y.pushTime||y.firstSeen||"")||0;return ty-tx||displayRegionTieBreak(x,y);});});
    const renderGroups=[];
    orderedGroups.forEach(([key,g])=>{for(let i=0;i<g.items.length;i+=120)renderGroups.push([key,{label:g.label,items:g.items.slice(i,i+120),continuation:i>0}]);});
    let roleHistoryIndex=null;
    const roleHistoryGroup=job=>{
      if(document.documentElement.dataset.authState==='guest'||!window.JobRoleHistory||!matchMedia('(min-width:761px)').matches)return null;
      roleHistoryIndex??=JobRoleHistory.build(data,{company:j=>canonicalCompany(j.company),region:j=>norm(j.location),city:cityOf,id:j=>jobId(j.link)});
      return JobRoleHistory.lookup(roleHistoryIndex,jobId(job.link));
    };
    const roleHistoryUi=scopeHistoryUi=window.JobRoleHistory?.bind(jobsEl,{get:id=>{if(document.documentElement.dataset.authState==='guest')return null;roleHistoryIndex??=JobRoleHistory.build(data,{company:j=>canonicalCompany(j.company),region:j=>norm(j.location),city:cityOf,id:j=>jobId(j.link)});return JobRoleHistory.lookup(roleHistoryIndex,id)},id:j=>jobId(j.link),link:safeJobLink,onVisit:id=>{reads.add(id);saveReads();for(const card of jobCards)if(card.dataset.id===id)card.classList.add('read');}});
    function renderJobRow(job,idx,first){
        const r=norm(job.location),lvl=levelOf(job.title),id=jobId(job.link)||(job.title+"|"+job.company),_ad=ageDays(seenAt(job)),expired=job.jobStatus==="expired";
        const closedDay=expired?window.JobDates.key(job.expiredAt):"";
        const closedDate=closedDay?window.JobDates.shortDay(closedDay):"";
        const closedMarkup=closedDate?'<time class="closed-date" datetime="'+esc(closedDay)+'" aria-label="关闭日期 '+esc(closedDate)+'">'+esc(closedDate)+'</time>':"";
        const expiredCompanyHtml=closedMarkup?'<span class="status-expired status-expired-company">'+closedMarkup+'</span>':"";
        const _coKey=job.company?canonicalCompany(job.company)+"\x00"+r:"";const _coCnt=_coKey?companyRegionCount.get(_coKey)||0:0;const _coLabel=_coCnt>0?esc(canonicalCompany(job.company))+' 在 '+r+' 的有效职位：'+_coCnt:'';const _coHtml=_coCnt>0?'<span class="co-count" title="'+_coLabel+'" aria-label="'+_coLabel+'"><span class="co-separator" aria-hidden="true"></span>'+_coCnt+'</span>':'';
        const delay=first&&!reduce?' style="animation-delay:'+Math.min(idx*.006,.12)+'s"':'';
        const cityFilterValue=r==="OTHER"?"OTHER":cityOf(job),cityLabel=job.city||((job.locationRaw||'').split(',')[0].trim())||'';
        // Some canonical snapshots predate build_frontend_payload.py and omit
        // hasJd while retaining the fetched description fields. Treat either
        // representation as JD-available so the lazy details loader and its
        // expand-only Analytics control remain reachable.
        const hasJd=job.hasJd===true||Boolean(job.descriptionHtml||job.descriptionText);
        const jdBodyId="job-description-"+encodeURIComponent(id);
        return '<article class="job'+(reads.has(id)?' read':'')+(favs.has(id)?' is-favorite':'')+(expired?' expired':'')+'" data-status="'+(expired?'expired':'active')+'" data-region="'+r+'" data-city="'+esc(cityFilterValue)+'" data-raw-location="'+esc(job.locationRaw||'')+'" data-comp="'+esc(canonicalCompany(job.company))+'" data-level="'+lvl+'" data-age="'+(_ad==null?'':_ad)+'" data-id="'+esc(id)+'" data-search="'+esc(((job.title||'')+' '+canonicalCompany(job.company)+' '+cityLabel).toLowerCase())+'" data-title="'+esc((job.title||'').toLowerCase())+'"'+delay+'>'+(window.CompanyLogos?window.CompanyLogos.markup(canonicalCompany(job.company),monogram(canonicalCompany(job.company)),first&&idx<12):'<div class="mono">'+esc(monogram(canonicalCompany(job.company)))+'</div>')+'<div class="job-main"><div class="job-heading">'+(expired?'<span class="job-state-closed">已关闭</span>':'')+'<a class="job-title" href="'+esc(safeJobLink(job.link))+'" target="_blank" rel="noopener">'+jobTitleHtml(job)+'</a></div><div class="job-meta-line">'+(window.JobRoleHistory?JobRoleHistory.button(roleHistoryGroup(job),id):'')+'<div class="job-sub'+(job.company?' job-sub-link':'')+'"'+(job.company?' role="button" tabindex="0" title="查看'+esc(job.company)+'的全部职位"':'')+'><span class="job-company-text"><span class="company-name">'+esc(canonicalCompany(job.company)||"未知机构")+_coHtml+'</span></span></div><div class="job-detail-line"><div class="job-jd-row">'+(cityLabel?'<span class="job-city" title="'+esc(cityLabel)+'">'+esc(cityLabel)+'</span>':'')+jobSalaryMarkup(job,"mobile",id)+(hasJd?'<details class="job-jd"><summary aria-label="职位描述" aria-controls="'+esc(jdBodyId)+'" title="查看或收起职位描述"><span class="jd-label" aria-hidden="true">JD</span><span class="job-jd-analytics" role="button" tabindex="0" aria-label="使用 Gemini 分析职位" hidden>Analyze</span></summary></details>':'')+closedMarkup+(hasJd?'<div class="job-jd-text" id="'+esc(jdBodyId)+'"></div>':'')+'</div><div class="job-right-mobile">'+(_ad!=null?'<span class="age" title="首次收录于'+esc(window.JobDates.fullDay(seenAt(job)))+'">'+(ageLabel(_ad))+'</span>':'')+(!window.AuthGuest?'<button class="job-more-mobile" type="button" aria-label="'+(document.documentElement.lang.startsWith('zh')?'更多职位操作':'More role actions')+'" aria-haspopup="dialog">⋯</button>':'')+'<span class="tag">'+r+'</span>'+'</div></div><div class="job-meta-end">'+expiredCompanyHtml+'<div class="job-actions" role="group" aria-label="职位操作">'+(window.JobApplications?JobApplications.button(id,favs.has(id)):'')+'<button class="icon-btn star'+(favs.has(id)?' on':'')+'" aria-label="'+(favs.has(id)?'取消收藏':'收藏此职位')+'" aria-pressed="'+favs.has(id)+'" title="'+(favs.has(id)?'取消收藏':'收藏此职位')+'"></button><button class="icon-btn ban" aria-label="屏蔽机构" title="屏蔽该机构"></button></div></div></div></div><div class="job-right"><div class="job-status">'+jobSalaryMarkup(job,"desktop")+(_ad!=null?'<span class="age" title="首次收录于'+esc(window.JobDates.fullDay(seenAt(job)))+'">'+(ageLabel(_ad))+'</span>':'')+'<span class="tag">'+r+'</span></div></div></article>';
    }
    if(window.JobListView&&window.JobListQuery){
      const rowDays=new WeakMap();orderedGroups.forEach(([day,group])=>group.items.forEach(job=>rowDays.set(job,{day,label:group.label})));
      const rows=orderedGroups.flatMap(([,group])=>group.items);
      const meta=rows.map(job=>{const region=norm(job.location),title=(job.title||'').toLowerCase(),comp=canonicalCompany(job.company),cityLabel=job.city||((job.locationRaw||'').split(',')[0].trim())||'';return {id:jobId(job.link)||(job.title+'|'+job.company),region,comp,title,displayTitle:job.title||'',locationLabel:cityLabel,locationRaw:job.locationRaw||'',mapCities:region==='CN'?window.CNCityMap?.idsFor?.(job):null,search:(title+' '+comp+' '+cityLabel).toLowerCase(),city:region==='OTHER'?'OTHER':cityOf(job),age:ageDays(seenAt(job)),status:job.jobStatus==='expired'?'expired':'active',day:rowDays.get(job).day,label:rowDays.get(job).label,coData:{date:job.firstSeen,postingDate:postingAt(job),expiredAt:job.expiredAt,expiredReason:job.expiredReason,status:job.jobStatus==='expired'?'expired':'active',region}};});
      const byId=new Map(meta.map(r=>[r.id,r]));
      const view=new JobListView({host:jobsEl,render:(index,i)=>renderJobRow(rows[index],i,index<120),onMount:()=>{daySections=view.blocks.map(b=>b.el);jobCards=daySections.flatMap(sec=>sec._jobCards);jobCards.forEach(card=>card._coData=byId.get(card.dataset.id)?.coData);roleHistoryUi?.restore();}});
      listRuntime={meta,view,lastKey:null};renderReady=true;delete regionsEl.dataset.pendingRegion;apply();finishScope(mode,revision);return;
    }
    let first=true,batchJobs=0,batch=document.createDocumentFragment();
    for(const[key,g]of renderGroups){
      if(!first&&batchJobs>=120){jobsEl.appendChild(batch);batch=document.createDocumentFragment();batchJobs=0;await yieldToBrowser();if(revision!==scopeRevision)return;}
      const sec=document.createElement("section");sec.className="day";sec.dataset.dayKey=key;sec.dataset.dayLabel=g.label;sec.dataset.dayContinuation=g.continuation?"1":"0";const rowEstimate=document.body.classList.contains("compact")?50:78;sec.style.containIntrinsicSize="0 "+(44+g.items.length*rowEstimate)+"px";sec._regionCounts={CN:0,HK:0,SG:0,OTHER:0};sec._regionActiveCounts={CN:0,HK:0,SG:0,OTHER:0};sec._activeCount=0;g.items.forEach(j=>{const region=norm(j.location);sec._regionCounts[region]++;if(isActiveJob(j)){sec._regionActiveCounts[region]++;sec._activeCount++;}});daySections.push(sec);
      const head=g.continuation?'':'<div class="day-head"><span class="day-date">'+esc(g.label)+'</span><span class="day-meta tnum" data-role="daycount">有效 '+g.items.filter(isActiveJob).length+'</span>'+'</div>';
      const rows=[];
      g.items.forEach((job,idx)=>rows.push(renderJobRow(job,idx,first)));
      sec.innerHTML=head+rows.join('');
      sec._jobCards=[...sec.querySelectorAll('.job')];
      sec._favoriteCards=new Set(sec._jobCards.filter(card=>favs.has(card.dataset.id)));
      sec._jobCards.forEach((card,i)=>{const job=g.items[i];card._coData={date:job.firstSeen,postingDate:postingAt(job),expiredAt:job.expiredAt,expiredReason:job.expiredReason,status:card.dataset.status,region:card.dataset.region};});
      jobCards.push(...sec._jobCards);
      if(first&&window.CompanyLogos){await window.CompanyLogos.prepare(sec);if(revision!==scopeRevision)return;}
      batch.appendChild(sec);batchJobs+=g.items.length;first=false;
    }
    if(batchJobs)jobsEl.appendChild(batch);
    renderReady=true;
    delete regionsEl.dataset.pendingRegion;
    apply();finishScope(mode,revision);
    if(window.JobIndexStore?.cacheState==='stale'){
      const notice=document.createElement('div');
      notice.className='jobs-data-notice';
      notice.setAttribute('role','status');
      const label=document.createElement('span');
      label.textContent='当前使用上次保存的职位数据，最新同步暂不可用。';
      const refresh=document.createElement('button');
      refresh.type='button';refresh.textContent='重新获取';refresh.onclick=()=>location.reload();
      notice.append(label,refresh);jobsEl.prepend(notice);
    }
}
function finishScope(mode,revision){
  if(revision!==scopeRevision)return;
  committedMode=mode;instantModeMetrics=false;
  document.documentElement.dataset.renderedEmployerMode=mode;
  window.dispatchEvent(new CustomEvent('employermodescoped',{detail:{mode}}));
}
function showScopeError(error){
    instantModeMetrics=false;renderReady=false;
    // A chart/runtime exception is not a network timeout. Retain the actual
    // failure in the console and give users a specific, actionable state.
    const status=Number(error?.status||0);
    emptyReset.hidden=true;
    const stage=!jobsDataReceived?'index':!jobsCoreReady?'scripts':'render';
    console.error('[jobs] '+stage+' failed',error);
    jobsEl.replaceChildren();
    const title=emptyEl.querySelector('.big');
    const detail=title?.nextElementSibling;
    if(error?.code==='EMPLOYER_MODE_UNAVAILABLE'){
      title.textContent='招聘类型数据暂不可用';
      detail.textContent='当前缓存还没有招聘类型信息。请选择 Full mode 或重新连接网络获取最新数据。';
    }else if(stage==='render'){
      title.textContent='页面数据处理失败';
      detail.textContent='职位数据已获取，但页面渲染发生错误。请重新加载。';
    }else if(stage==='scripts'){
      title.textContent='页面资源加载失败';
      detail.textContent='必要的页面脚本未完整加载，请刷新重试。';
    }else if(status===401||status===403){
      title.textContent='职位数据访问受限';
      detail.textContent='请求被拒绝（HTTP '+status+'）。请检查登录状态或网络安全限制后重试。';
    }else if(status===404){
      title.textContent='职位数据文件暂不可用';
      detail.textContent='服务器未找到本次数据文件（HTTP 404），请稍后再试。';
    }else{
      title.textContent='职位数据加载失败';
      detail.textContent=/timeout|abort/i.test(String(error?.message||error?.name||''))
        ?'数据下载超时，请检查网络连接后重试。'
        :'数据请求或解析失败，请检查网络后重试。';
    }
    emptyEl.classList.add('show');
    let retry=emptyEl.querySelector('.jobs-load-retry');
    if(!retry){retry=document.createElement('button');retry.className='jobs-load-retry';
      retry.type='button';retry.textContent='重新加载';retry.onclick=()=>location.reload();emptyEl.appendChild(retry);}
}
async function startJobScope(){
  // Native fragment navigation runs against an empty chart frame. Realign
  // once the initial figures have height, unless the reader has moved on.
  const linked=location.hash==="#roles"&&performance.getEntriesByType("navigation")[0]?.type!=="back_forward";
  const input=new AbortController();
  if(linked){
    for(const event of ["wheel","touchstart","pointerdown","keydown"]){
      window.addEventListener(event,()=>input.abort(),{passive:true,signal:input.signal});
    }
  }
  try{
    const raw=await jobsIndexDocument;
    masterJobsDocument=raw;
    jobsDataReceived=true;
    await window.__appCoreReady;
    jobsCoreReady=true;
    await renderJobScope(raw,currentMode());
    if(linked){
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(resolve));
      if(!input.signal.aborted&&location.hash==="#roles"){
        document.getElementById("roles").scrollIntoView({behavior:"instant",block:"start"});
      }
    }
  }catch(error){showScopeError(error);}
  finally{input.abort();}
}
window.addEventListener('employermodechange',event=>{
  if(!jobsCoreReady||!masterJobsDocument)return;
  const mode=event.detail.mode;
  // Do not silently treat an old, untyped cached index as all Agency.
  try{window.EmployerMode.scope(masterJobsDocument,mode);}
  catch(error){if(committedMode!==null){window.EmployerMode.set(committedMode,{notify:false});const el=document.getElementById('employerMode');el.title='Recruitment classifications unavailable in this cached snapshot. Reconnect to update.';return;}showScopeError(error);return;}
  renderJobScope(masterJobsDocument,mode).catch(showScopeError);
});
startJobScope();
const activeOnlyEl=document.getElementById("activeOnlyToggle"),activeCountEl=document.getElementById("activeJobCount");
activeOnlyEl.addEventListener("click",()=>{activeOnly=!activeOnly;apply();});
function countLoadedActiveJobs(){
  const q=searchEl.value.trim().toLowerCase(),comp=companyEl.value,ageSel=ageEl.value,kwArr=[...blockedKw];
  const predicate=JobListQuery.compile(q),titleBlocked=JobListQuery.compileTitleBlocks(kwArr);
  let count=0;
  for(const job of loadedJobs){
    if(!isActiveJob(job))continue;
    const company=canonicalCompany(job.company),title=(job.title||'').toLowerCase(),region=norm(job.location);
    const city=region==='OTHER'?'OTHER':cityOf(job),cityLabel=job.city||((job.locationRaw||'').split(',')[0].trim())||'';
    const id=jobId(job.link)||(job.title+'|'+job.company);
    if(!blocked.has(company)&&!titleBlocked(title)&&(activeRegion==='all'||region===activeRegion)&&(activeCity==='all'||city===activeCity||(activeCity.startsWith('map:')&&rawCityMatches(activeCity,job)))&&(comp==='all'||company===comp)&&(!favOnly||favs.has(id))&&predicate.matches({title,comp:company,locationLabel:cityLabel})&&ageMatch(ageSel,ageDays(seenAt(job))))count++;
  }
  return count;
}
function updateJobCount(count){
  const total=window.AuthGuest?.count()??count;
  activeCountEl.textContent=total>=1000?total.toLocaleString("zh-CN"):total;
  const countLabel=document.getElementById("activeJobCountLabel");
  if(countLabel)countLabel.textContent=total===1?"active role":"active roles";
  activeOnlyEl.setAttribute("aria-pressed",String(activeOnly));
  activeOnlyEl.title=activeOnly?"取消仅显示有效职位":"仅显示有效职位";
}
function apply(){
  jobsEl.classList.toggle("fav-only",favOnly);
  if(!renderReady){if(loadedJobs)updateJobCount(countLoadedActiveJobs());return;}
  const q=searchEl.value.trim().toLowerCase(),comp=companyEl.value,ageSel=ageEl.value,kwArr=[...blockedKw];
  companyEl.classList.toggle("on",comp!=="all");ageEl.classList.toggle("on",ageSel!=="all");
  cityEl.classList.toggle("on",activeCity!=="all");
  cityEl.classList.toggle("is-default",cityEl.value==="all");
  compClear.classList.toggle("show",comp!=="all");compClear.parentElement.classList.toggle("filtering",comp!=="all");
  if(typeof listRuntime!=='undefined'&&listRuntime){
    const state={q,company:comp,age:ageSel,region:activeRegion,city:activeCity,favoriteOnly:favOnly,activeOnly,favorites:[...favs],blocked:[...blocked],keywords:kwArr};
    const result=JobListQuery.query(listRuntime.meta,state),key=result.indices.join(',');
    delete jobsEl.dataset.fastRegion;
    if(key!==listRuntime.lastKey){const anchor=listRuntime.view.capture();listRuntime.view.set(result.indices,listRuntime.meta,{anchor});listRuntime.lastKey=key;}
    updateJobCount(result.active);emptyEl.classList.toggle('show',result.indices.length===0);
    if(typeof renderCo==='function')renderCo(comp==='all'?null:comp,result.company.map(i=>listRuntime.meta[i].coData),ageSel);
    document.dispatchEvent(new CustomEvent('jobsfilterchange'));return;
  }
  const predicate=JobListQuery.compile(q),titleBlocked=JobListQuery.compileTitleBlocks(kwArr);
  const canFastFilter=!q&&comp==="all"&&ageSel==="all"&&kwArr.length===0&&blocked.size===0&&!activeOnly&&activeCity==="all"&&(activeRegion==="all"||REGIONS[activeRegion]);
  if(canFastFilter){
    if(!simpleFilterActive){filteredCards.forEach(card=>{card.classList.remove("hidden");card.style.display="";card._filterVisible=true;});filteredCards.clear();}
    simpleFilterActive=true;
    if(activeRegion==="all")delete jobsEl.dataset.fastRegion;else jobsEl.dataset.fastRegion=activeRegion;
    let visible=0,displayed=0;const dayActive=new Map();
    daySections.forEach(sec=>{
      let shown=activeRegion==="all"?sec._jobCards.length:sec._regionCounts[activeRegion];
      let active=activeRegion==="all"?sec._activeCount:sec._regionActiveCounts[activeRegion];
      if(favOnly){shown=0;active=0;sec._favoriteCards.forEach(card=>{if(activeRegion==="all"||card.dataset.region===activeRegion){shown++;if(card.dataset.status!=="expired")active++;}});}
      sec.querySelectorAll('[data-filter-head="true"]').forEach(head=>head.remove());delete sec.dataset.filterHead;sec._filteredShown=shown;sec._filterVisible=shown>0;sec.style.display=shown?"":"none";dayActive.set(sec.dataset.dayKey,(dayActive.get(sec.dataset.dayKey)||0)+active);visible+=active;displayed+=shown;
    });
    const visibleDays=new Set();
    daySections.forEach(sec=>{
      if(sec.style.display==="none"||visibleDays.has(sec.dataset.dayKey))return;
      visibleDays.add(sec.dataset.dayKey);
      const active=dayActive.get(sec.dataset.dayKey)||0;
      if(!sec.querySelector('.day-head')){
        sec.dataset.filterHead="true";
        sec.insertAdjacentHTML('afterbegin','<div class="day-head" data-filter-head="true"><span class="day-date">'+esc(sec.dataset.dayLabel||"—")+'</span><span class="day-meta tnum" data-role="daycount">有效 '+active+'</span></div>');
      }
      const c=sec.querySelector('[data-role="daycount"]');if(c)c.textContent="有效 "+active;
    });
    updateJobCount(visible);
    emptyEl.classList.toggle("show",displayed===0);
    if(typeof renderCo==="function")renderCo(null,[],ageSel);
    document.dispatchEvent(new CustomEvent("jobsfilterchange"));
    return;
  }
  if(simpleFilterActive){delete jobsEl.dataset.fastRegion;simpleFilterActive=false;}
  daySections.forEach(sec=>{sec.querySelectorAll('[data-filter-head="true"]').forEach(head=>head.remove());delete sec.dataset.filterHead;});
  let visible=0,displayed=0;
  const dayTotals=new Map();
  const coRecords=[];
  daySections.forEach(sec=>{
    let shown=0,shownActive=0;
    sec._jobCards.forEach(card=>{
      const age=card.dataset.age===""?null:+card.dataset.age;
      /* base：除“发布时间”之外的全部筛选条件。机构统计包含 base 下的有效与关闭记录，
         因此选中某一时间区间时，分布图仍然完整，不会塌缩为单根柱子。 */
      const base=!blocked.has(card.dataset.comp)&&!titleBlocked(card.dataset.title)&&(activeRegion==="all"||card.dataset.region===activeRegion)&&(activeCity==="all"||card.dataset.city===activeCity||(activeCity.startsWith('map:')&&rawCityMatches(activeCity,{city:card.dataset.city,locationRaw:card.dataset.rawLocation})))&&(comp==="all"||card.dataset.comp===comp)&&(!favOnly||favs.has(card.dataset.id))&&predicate.matches({title:card.dataset.title,comp:card.dataset.comp,locationLabel:card.querySelector('.job-city')?.textContent});
      const ok=base&&(!activeOnly||card.dataset.status!=="expired")&&ageMatch(ageSel,age);
      if(base&&comp!=="all")coRecords.push(card._coData);
      if(card._filterVisible!==ok){
        card._filterVisible=ok;
        filteredCards.add(card);
        card.classList.toggle("hidden",!ok);
        card.style.display=ok?"":"none";
      }
      if(ok){shown++;if(card.dataset.status!=="expired")shownActive++;}
    });
    const total=dayTotals.get(sec.dataset.dayKey)||{shown:0,active:0};
    total.shown+=shown;total.active+=shownActive;dayTotals.set(sec.dataset.dayKey,total);
    sec._filteredShown=shown;
    const sectionVisible=shown>0;
    if(sec._filterVisible!==sectionVisible){sec._filterVisible=sectionVisible;sec.style.display=sectionVisible?"":"none";}
    if(sec.style.height!=="auto")sec.style.height="auto";
    if(sec.style.minHeight!=="0px")sec.style.minHeight="0";
    visible+=shownActive;displayed+=shown;
  });
  const visibleDays=new Set();
  daySections.forEach(sec=>{
    const shown=sec.style.display!=="none";
    const key=sec.dataset.dayKey;
    if(!shown||visibleDays.has(key))return;
    visibleDays.add(key);
    const dayTotal=dayTotals.get(key)||{active:0};
    if(!sec.querySelector('.day-head')){
      sec.dataset.filterHead="true";sec.insertAdjacentHTML('afterbegin','<div class="day-head" data-filter-head="true"><span class="day-date">'+esc(sec.dataset.dayLabel||"—")+'</span><span class="day-meta tnum" data-role="daycount">有效 '+dayTotal.active+'</span></div>');
    }
    const c=sec.querySelector('[data-role="daycount"]');if(c)c.textContent="有效 "+dayTotal.active;
  });
  updateJobCount(visible);
  emptyEl.classList.toggle("show",displayed===0);
  if(typeof renderCo==="function")renderCo(comp==="all"?null:comp,coRecords,ageSel);
  document.dispatchEvent(new CustomEvent("jobsfilterchange"));
}
function refreshFavoriteFilterView(){
  // All filter combinations share one state; the simple favorites path uses
  // each section\'s small favorite set instead of visiting every job card.
  apply();
}
document.addEventListener("keydown",e=>{
  const tag=(e.target.tagName||"").toLowerCase();
  if(tag==="input"||tag==="select"||tag==="textarea")return;
  if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||e.target.isContentEditable||document.querySelector("dialog[open]"))return;
  if(e.key==="/"){e.preventDefault();searchEl.focus();}
  else if(e.key.toLowerCase()==="t"){setTheme(document.documentElement.getAttribute("data-theme")==='dark'?'light':'dark');}
});
const totop=document.getElementById("totop");
// Keep the bottom utilities out of the way as the filters enter the viewport.
const phoneList=matchMedia("(max-width:760px)");
const rolesBar=document.getElementById("roles");
let cornerFrame=0;
function syncCornerSpace(){
  if(cornerFrame)return;cornerFrame=requestAnimationFrame(()=>{cornerFrame=0;
  const edge=window.innerHeight;
  const box=phoneList.matches?rolesBar.getBoundingClientRect():null;
  const occupied=!!box&&box.top<edge&&box.bottom>edge-76;
  if(document.body.classList.contains("filters-at-edge")!==occupied)document.body.classList.toggle("filters-at-edge",occupied);
  });
}
phoneList.addEventListener("change",syncCornerSpace);
addEventListener("resize",syncCornerSpace);
if(window.ResizeObserver)new ResizeObserver(syncCornerSpace).observe(rolesBar);
function syncBackToTop(){
  syncCornerSpace();
  totop.classList.toggle("show",window.scrollY>600);
}
addEventListener("scroll",syncBackToTop,{passive:true});
syncBackToTop();
totop.addEventListener("click",()=>{
  if(jobsEl._jobView)jobsEl._jobView.jump++;
  scrollTo({top:0,left:0,behavior:"instant"});
});

// A single delegated gesture handler keeps large lists inexpensive.
(() => {
  let gesture=null, suppressUntil=0, swipedCard=null, sheet=null, selected=null, returnFocus=null,confirmBlock=false;
  const mobile=()=>window.matchMedia('(max-width:760px)').matches;
  const refresh=()=>{
    if(!selected||!sheet)return;
    const favorite=favs.has(selected.dataset.id), hidden=blocked.has(selected.dataset.comp);
    const zh=document.documentElement.lang.startsWith('zh'),label=(en,cn)=>zh?cn:en;
    const draw=(node,key,text,detail='')=>{
      const paths={original:'M7 17 17 7M7 7h10v10',favorite:'M6 3h12v18l-6-4-6 4z',history:'M3 11a9 9 0 1 1 2 6m-2-6V4m0 7h7m2-4v5l3 2',block:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M6 6l12 12',application:'M4 20V10m8 10V4m8 16V7'};
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
      svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',paths[key]);svg.append(path);
      const caption=document.createElement('span');caption.className='job-sheet-label';caption.textContent=text;
      const trailing=document.createElement('span');trailing.className='job-sheet-detail';trailing.textContent=detail;
      const arrow=document.createElement('span');arrow.className='job-sheet-arrow';arrow.textContent='›';arrow.setAttribute('aria-hidden','true');
      node.replaceChildren(svg,caption,trailing,arrow);
    };
    const fav=sheet.querySelector('[data-action="favorite"]');draw(fav,'favorite',favorite?label('Remove saved role','取消收藏'):label('Save role','收藏此职位'));fav.setAttribute('aria-pressed',String(favorite));
    const block=sheet.querySelector('[data-action="block"]');draw(block,'block',hidden?label('Unhide institution','取消屏蔽机构'):confirmBlock?label('Confirm: hide all roles from ','确认屏蔽该机构全部职位：')+selected.dataset.comp:label('Hide institution','屏蔽机构'));block.setAttribute('aria-pressed',String(hidden));
    const original=sheet.querySelector('[data-original]');original.href=selected.querySelector('.job-title').href;draw(original,'original',label('Open original','查看原帖'));
    const history=sheet.querySelector('[data-action=history]'),entries=scopeHistoryUi?.entries(selected.dataset.id)||[];
    history.hidden=!entries.length;draw(history,'history',label('Role history','同岗历史'),entries.length+label(' listings',' 条记录'));
    window.JobApplications?.sheet(sheet,selected,favorite);
    const application=sheet.querySelector('[data-action=application]');if(application){
      if(application.nextElementSibling!==block)block.before(application);
      draw(application,'application',application.textContent);
    }
  };
  const open=(card,opener)=>{
    if(window.AuthGuest)return;selected=card;returnFocus=opener||card.querySelector('.job-more-mobile')||document.activeElement;confirmBlock=false;
    if(!sheet){
      sheet=document.createElement('dialog');sheet.className='job-action-sheet';
      sheet.setAttribute('aria-labelledby','job-action-heading');
      sheet.innerHTML='<div class="job-sheet-handle" aria-hidden="true"></div><header><h2 id="job-action-heading"></h2><button type="button" class="job-sheet-close" aria-label="'+(document.documentElement.lang.startsWith('zh')?'关闭':'Close')+'">×</button></header><div class="job-sheet-context"><strong class="job-sheet-role"></strong><p class="job-sheet-company"></p></div><div class="job-sheet-options"><a data-original target="_blank" rel="noopener noreferrer"></a><button type="button" data-action="favorite"></button><button type="button" data-action="history"></button><button type="button" data-action="block"></button></div>';
      document.body.appendChild(sheet);
      sheet.addEventListener('click',event=>{
        if(event.target===sheet){const r=sheet.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)sheet.close();return;}
        if(event.target.closest('.job-sheet-close')){sheet.close();return;}
        const action=event.target.closest('[data-action]');if(!action||!selected)return;
        if(action.dataset.action==='history'){
          const list=sheet.querySelector('.job-history-list');if(list){list.remove();return;}
          const panel=scopeHistoryUi?.historyList(selected.dataset.id);if(panel)sheet.append(panel);return;
        }
        if(action.dataset.action==='block'&&!confirmBlock&&!blocked.has(selected.dataset.comp)){confirmBlock=true;refresh();return;}
        if(action.dataset.action==='application'){window.JobApplications?.open(selected,action,true);return;}
        if(action.dataset.action==='favorite'){
          const card=selected;
          requestListFavorite(card,action,()=>{if(!sheet.open)return;if(!card.isConnected){sheet.close();return;}refresh();});
          return;
        }
        selected.querySelector('.ban')?.click();
        // Blocking can remove the virtualized row. Undo stays in the list's
        // blocked-organizations control rather than on a stale dialog target.
        if(action.dataset.action==='block'||!selected.isConnected){sheet.close();return;}
        refresh();
      });
      sheet.addEventListener('close',()=>{if(returnFocus?.isConnected&&returnFocus.getClientRects().length)returnFocus.focus({preventScroll:true});selected=null;});
    }
    sheet.querySelector('.job-history-list')?.remove();
    sheet.querySelector('h2').textContent=document.documentElement.lang.startsWith('zh')?'职位操作':'Role actions';
    sheet.querySelector('.job-sheet-role').textContent=card.querySelector('.job-title')?.textContent||'';
    sheet.querySelector('.job-sheet-company').textContent=card.dataset.comp||'';
    refresh();if(!sheet.open)sheet.showModal();
  };
  const resetSwipe=start=>{
    if(!start)return;
    if(start.frame)cancelAnimationFrame(start.frame);
    start.card.classList.remove('is-swiping');
    if(start.amount>0){
      start.card.classList.add('swipe-return');
      start.card.style.setProperty('--job-swipe-size','0px');
      const token=start.card._swipeResetToken=(start.card._swipeResetToken||0)+1;
      window.setTimeout(()=>{if(start.card._swipeResetToken!==token)return;start.card.classList.remove('swipe-return');start.card.style.removeProperty('--job-swipe-size');},220);
    }else {
      start.card.style.removeProperty('--job-swipe-size');
    }
  };
  jobsEl.addEventListener('pointerdown',event=>{
    resetSwipe(gesture);gesture=null;
    if(!mobile()||event.pointerType==='mouse'||!event.isPrimary||event.target.closest('details,button,input,textarea,select,[contenteditable]'))return;
    const card=event.target.closest('.job');if(!card)return;
    card._swipeResetToken=(card._swipeResetToken||0)+1;
    card.classList.remove('swipe-return');
    gesture={card,id:event.pointerId,x:event.clientX,y:event.clientY,time:event.timeStamp,frame:0,amount:0};
  },{passive:true});
  jobsEl.addEventListener('pointermove',event=>{
    const start=gesture;if(!start||start.id!==event.pointerId)return;
    const dx=start.x-event.clientX,dy=Math.abs(start.y-event.clientY);
    if(dy>12&&dy>Math.abs(dx)){resetSwipe(start);gesture=null;return;}
    if(!start.amount&&(dx<12||dx<dy*1.5))return;
    start.amount=Math.max(0,Math.min(96,dx));start.card.classList.add('is-swiping');
    if(!start.frame)start.frame=requestAnimationFrame(()=>{start.frame=0;start.card.style.setProperty('--job-swipe-size',start.amount+'px');});
  },{passive:true});
  jobsEl.addEventListener('pointerup',event=>{
    const start=gesture;gesture=null;if(!start||start.id!==event.pointerId)return;
    const dx=start.x-event.clientX,dy=Math.abs(start.y-event.clientY);
    resetSwipe(start);
    if(dx<56||dx<dy*1.8||event.timeStamp-start.time>1000||window.getSelection()?.toString())return;
    swipedCard=start.card;suppressUntil=performance.now()+500;open(start.card);
  },{passive:true});
  jobsEl.addEventListener('pointercancel',()=>{resetSwipe(gesture);gesture=null;},{passive:true});
  jobsEl.addEventListener('click',event=>{
    if(performance.now()<suppressUntil&&event.target.closest('.job')===swipedCard&&event.isTrusted){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  jobsEl.addEventListener('click',event=>{const more=event.target.closest('.job-more-mobile');if(more&&mobile()){event.preventDefault();open(more.closest('.job'),more)}});
  // Keyboard shortcut for compact layouts.
  jobsEl.addEventListener('keydown',event=>{if(mobile()&&event.shiftKey&&event.key==='F10'){const card=event.target.closest('.job');if(card){event.preventDefault();open(card,event.target);}}});
  window.addEventListener('resize',()=>{if(!mobile()&&sheet?.open)sheet.close();},{passive:true});
})();
