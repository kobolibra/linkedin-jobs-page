/* Remove inferred job levels, preserve the native <details> JD disclosure, and
   display optional WIP salary without interfering with JD/Analytics controls. */
(()=>{
  const host=document.getElementById('jobs');
  if(!host)return;

  const jobId=link=>{
    if(!link)return'';
    const text=String(link);
    const path=text.split(/[?#]/)[0];
    const match=path.match(/(\d{5,})\/?$/)||text.match(/[?&]currentJobId=(\d+)/);
    return match?`ln:${match[1]}`:path.replace(/\/+$/,'');
  };

  const style=document.createElement('style');
  style.textContent=`
    .salary-ref{
      display:inline-flex;
      align-items:center;
      justify-content:center;
      min-height:17px;
      padding:0 7px;
      border-radius:5px;
      font-family:var(--mono);
      font-size:9.5px;
      font-weight:700;
      letter-spacing:.015em;
      white-space:nowrap;
      color:var(--gold-deep);
      background:color-mix(in srgb,var(--gold) 9%,transparent);
      box-shadow:none;
    }
    [data-theme="dark"] .salary-ref{
      color:var(--gold-hi);
      background:color-mix(in srgb,var(--gold) 10%,transparent);
    }
    .salary-ref del{opacity:.72}
    .salary-ref.has-history{gap:5px;justify-content:flex-start;max-width:min(48vw,280px);overflow-x:auto;white-space:nowrap;scrollbar-width:thin}
    .salary-ref-mobile{display:none}
    body.compact .salary-ref{
      min-height:15px;
      padding:0 6px;
      font-size:8.7px;
    }

    /* Keep legacy arrow styles harmless; JD structure and open state belong to
       app.js so Analytics can remain visible only while the JD is expanded. */
    .job-jd-toggle{
      appearance:none;
      -webkit-appearance:none;
      background:none;
      border:0;
      padding:0;
      margin:0;
      cursor:pointer;
      color:var(--region,var(--navy));
      flex:0 0 auto;
      align-self:center;
      display:inline-flex;
      align-items:center;
      justify-content:center;
      width:14px;
      height:14px;
      -webkit-tap-highlight-color:transparent;
    }
    .job-jd-toggle::before{
      content:"";
      display:block;
      width:0;
      height:0;
      border-left:5px solid currentColor;
      border-top:3.5px solid transparent;
      border-bottom:3.5px solid transparent;
      transform:rotate(0deg);
      transform-origin:center;
      transition:transform .18s ease;
    }
    .job-jd-toggle[aria-expanded="true"]::before{transform:rotate(90deg)}
    @media (prefers-reduced-motion:reduce){
      .job-jd-toggle::before{transition:none}
    }
    .job-jd-text{
      display:none;
      flex:1 1 100%;
      order:9;
      width:100%;
      max-width:100%;
      min-width:0;
      margin-top:6px;
      color:var(--ink-soft);
      font-size:12px;
      line-height:1.5;
      white-space:normal;
      overflow-wrap:anywhere;
    }
    .job-jd-toggle[aria-expanded="true"] ~ .job-jd-text{display:block}

    @media(max-width:720px){
      /* Preserve the original title/company wrapping; only split the company row into left and right. */
      .job-sub{
        display:flex;
        align-items:center;
        gap:6px;
        min-width:0;
        overflow:hidden;
      }
      .job-company-text{
        flex:0 1 auto;
        min-width:0;
        white-space:nowrap;
        overflow:hidden;
        text-overflow:ellipsis;
      }
      .salary-ref-desktop{display:none}
      .salary-ref-mobile{
        display:inline-flex;
        flex:0 0 auto;
        align-self:center;
        line-height:15px;
        margin-left:0;
        min-width:0;
        min-height:15px;
        padding:0 6px;
        border-radius:4px;
        font-size:8.8px;
      }
      body.compact .job-sub{overflow:hidden}
      body.compact .job-company-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      body.compact .salary-ref-mobile{min-height:14px;padding:0 5px;font-size:8.5px}
      /* Row 3: city, salary, arrow. Row 4: JD body, full width, from the left. */
      .job-jd-toggle{order:6;margin-top:5px}
      .job-jd-text{order:9;margin-top:6px}
    }
  `;
  document.head.appendChild(style);

  let salaryById=new Map();

  // Mobile-only bridge: native <details> creates an anonymous internal box on
  // some mobile engines. Keep desktop unchanged, but use stable siblings on
  // mobile so the arrow/body cannot be reordered when cached JEV tools mount.
  const mobile=window.matchMedia?.('(max-width:720px)');
  const disclosures=new WeakMap();

  // Observe just the expanded descriptions. Corner tools must not cover
  // text while reading, but should return as soon as it clears the edge.
  const nearEdge=new Set();
  let edgeObserver;
  const updateCorners=()=>document.body.classList.toggle('jd-at-edge',nearEdge.size>0);
  const watchDescription=(body,open)=>{
    if(!edgeObserver||!body)return;
    if(open)edgeObserver.observe(body);
    else{
      edgeObserver.unobserve(body);
      if(nearEdge.delete(body))updateCorners();
    }
  };
  const resetEdge=()=>{
    edgeObserver?.disconnect();edgeObserver=null;
    nearEdge.clear();updateCorners();
    if(innerWidth>1120||!window.IntersectionObserver)return;
    edgeObserver=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.isIntersecting&&entry.target.isConnected)nearEdge.add(entry.target);
        else nearEdge.delete(entry.target);
        if(!entry.target.isConnected)edgeObserver?.unobserve(entry.target);
      }
      updateCorners();
    },{rootMargin:'-'+Math.max(0,innerHeight-84)+'px 0px 0px 0px'});
    host.querySelectorAll('details.job-jd[open] .job-jd-text,.job-jd-toggle[aria-expanded="true"] ~ .job-jd-text').forEach(body=>watchDescription(body,true));
  };
  resetEdge();
  window.addEventListener('resize',resetEdge,{passive:true});
  host.addEventListener('toggle',event=>{
    const el=event.target;
    if(el.matches('details.job-jd'))watchDescription(el.querySelector('.job-jd-text'),el.open);
  },true);
  const upgradeJd=article=>{
    // Reuse the same body on rotation, including in-flight and cached JDs.
    const saved=disclosures.get(article);
    if(!mobile?.matches){
      if(!saved)return;
      const {details,toggle,body}=saved;
      details.open=toggle.getAttribute('aria-expanded')==='true';
      const analytics=details.querySelector('.job-jd-analytics');
      if(analytics)analytics.hidden=!details.open;
      if(body)details.append(body);
      toggle.replaceWith(details);
      disclosures.delete(article);
      return;
    }
    if(saved){
      watchDescription(saved.body,saved.toggle.getAttribute('aria-expanded')==='true');
      return;
    }
    const details=article.querySelector('details.job-jd');
    if(!details)return;
    const parent=details.parentNode;
    if(!parent)return;
    const body=details.querySelector('.job-jd-text');
    const open=details.open;
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='job-jd-toggle';
    toggle.textContent='JD';
    toggle.setAttribute('aria-expanded',String(open));
    toggle.setAttribute('aria-label',open?'收起职位描述':'展开职位描述');
    disclosures.set(article,{details,toggle,body});
    parent.insertBefore(toggle,details);
    if(body)parent.insertBefore(body,details);
    details.remove();
    // A virtualized row may restore details.open before this observer runs.
    // Its native toggle event cannot reach the list after detachment.
    if(open){watchDescription(body,true);window.hydrateJd?.(article);}
  };
  host.addEventListener('click',event=>{
    const toggle=event.target?.closest?.('.job-jd-toggle');
    if(!toggle||!host.contains(toggle))return;
    event.preventDefault();
    const open=toggle.getAttribute('aria-expanded')==='true';
    watchDescription(toggle.parentElement.querySelector('.job-jd-text'),!open);
    toggle.setAttribute('aria-expanded',open?'false':'true');
    toggle.setAttribute('aria-label',open?'展开职位描述':'收起职位描述');
  });

  const ensureCompanyText=article=>{
    const sub=article.querySelector('.job-sub');
    if(!sub)return null;
    let companyText=sub.querySelector(':scope > .job-company-text');
    if(!companyText){
      companyText=document.createElement('span');
      companyText.className='job-company-text';
      const nodes=[...sub.childNodes].filter(node=>!(node.nodeType===1&&node.classList.contains('salary-ref-mobile')));
      nodes.forEach(node=>companyText.appendChild(node));
      sub.prepend(companyText);
    }
    return {sub,companyText};
  };

  const decorate=article=>{
    upgradeJd(article);
    const right=article.querySelector('.job-right');
    const company=ensureCompanyText(article);
    const detail=article.querySelector('.job-detail-line');
    if(!right||!company)return;

    /* Level remains removed everywhere. */
    right.querySelectorAll('.lvl').forEach(node=>node.remove());

    const link=article.querySelector('.job-title')?.href||'';
    const id=article.dataset.id||jobId(link);
    const entry=salaryById.get(id)||salaryById.get(jobId(link));
    const salary=entry?.salary;
    const history=entry?.history||[];
    let desktopBadge=article.querySelector('.salary-ref-desktop');
    let mobileBadge=article.querySelector('.salary-ref-mobile');

    if(!salary){
      desktopBadge?.remove();
      mobileBadge?.remove();
      return;
    }

    if(!desktopBadge){
      desktopBadge=document.createElement('span');
      desktopBadge.className='salary-ref salary-ref-desktop';
      // Preserve the original desktop order: salary, age, region.
      const status=right.querySelector('.job-status')||right;
      const age=status.querySelector('.age'),region=status.querySelector('.tag');
      status.insertBefore(desktopBadge,age||region||status.firstChild);
    }
    if(!mobileBadge){
      mobileBadge=document.createElement('span');
      mobileBadge.className='salary-ref salary-ref-mobile';
      const anchor=detail?.querySelector('.job-jd-toggle')||detail?.querySelector('details.job-jd')||detail?.querySelector('.job-right-mobile');
      if(anchor) anchor.parentNode.insertBefore(mobileBadge,anchor); else (detail||company.sub).appendChild(mobileBadge);
    }

    if(detail&&mobileBadge){
      const anchor=detail.querySelector('.job-jd-toggle')||detail.querySelector('details.job-jd')||detail.querySelector('.job-right-mobile');
      if(anchor && mobileBadge!==anchor) anchor.parentNode.insertBefore(mobileBadge,anchor);
    }
    for(const badge of [desktopBadge,mobileBadge]){
      badge.classList.toggle('has-history',history.length>0);
      badge.replaceChildren();
      for(const value of history){
        const old=document.createElement('del');old.textContent=value;badge.append(old);
      }
      const current=document.createElement('span');current.textContent=salary;badge.append(current);
      badge.setAttribute('aria-label',history.length ? `薪资历史 ${history.join('，')}，当前薪资 ${salary}` : `薪资 ${salary}`);
    }
  };

  const decorateAll=()=>host.querySelectorAll('.job').forEach(decorate);
  mobile?.addEventListener('change',()=>host.querySelectorAll('.job').forEach(upgradeJd));

  new MutationObserver(mutations=>{
    for(const mutation of mutations){
      for(const added of mutation.addedNodes){
        if(added.nodeType!==1)continue;
        if(added.matches?.('.job'))decorate(added);
        added.querySelectorAll?.('.job').forEach(decorate);
      }
    }
  }).observe(host,{childList:true,subtree:true});

  Promise.resolve(window.__jobsDataPromise)
    .then(rows=>{
      salaryById=new Map();
      if(Array.isArray(rows)){
        for(const row of rows){
          const salary=String(row?.salary??'').trim();
          const id=jobId(row?.link);
          if(id&&salary){const history=Array.isArray(row?.salaryHistory)?row.salaryHistory.filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()):[];const legacy=String(row?.salaryPrevious??'').trim();if(!history.length&&legacy&&legacy!==salary)history.push(legacy);salaryById.set(id,{salary,history});}
        }
      }
      decorateAll();
    })
    .catch(()=>{decorateAll();});
})();

