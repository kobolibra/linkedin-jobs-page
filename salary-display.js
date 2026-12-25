/* JD disclosure bridge: keep native desktop Analytics and a stable mobile row.
   Salary is rendered synchronously in app.js; this module never moves it. */
(()=>{
  const host=document.getElementById('jobs');
  if(!host)return;

  // Mobile-only bridge: native <details> creates an anonymous internal box on
  // some mobile engines. Keep desktop unchanged, but use stable siblings on
  // mobile so the arrow/body cannot be reordered when cached JEV tools mount.
  const mobile=window.matchMedia?.('(max-width:760px)');
  const disclosures=new WeakMap();

  // Watch the expanded row, not just its source text. Analysis mounts
  // before that text and can span several screens on a phone. The CSS
  // only yields *floating* tools at the edge; docked controls stay put.
  const nearEdge=new Set();
  let edgeObserver;
  const updateCorners=()=>document.body.classList.toggle('jd-at-edge',nearEdge.size>0);
  const watchDescription=(row,open)=>{
    if(!edgeObserver||!row)return;
    if(open)edgeObserver.observe(row);
    else{
      edgeObserver.unobserve(row);
      if(nearEdge.delete(row))updateCorners();
    }
  };
  const resetEdge=()=>{
    edgeObserver?.disconnect();edgeObserver=null;
    nearEdge.clear();updateCorners();
    if(innerWidth>1360||!window.IntersectionObserver)return;
    edgeObserver=new IntersectionObserver((entries,observer)=>{
      if(observer!==edgeObserver)return;
      for(const entry of entries){
        if(entry.isIntersecting&&entry.target.isConnected&&entry.target.querySelector('details.job-jd[open],.job-jd-toggle[aria-expanded="true"]'))nearEdge.add(entry.target);
        else nearEdge.delete(entry.target);
        if(!entry.target.isConnected)edgeObserver?.unobserve(entry.target);
      }
      updateCorners();
    },{rootMargin:'-'+Math.max(0,innerHeight-84)+'px 0px 0px 0px'});
    host.querySelectorAll('details.job-jd[open],.job-jd-toggle[aria-expanded="true"]').forEach(el=>watchDescription(el.closest('.job'),true));
  };
  resetEdge();
  window.addEventListener('resize',resetEdge,{passive:true});
  host.addEventListener('toggle',event=>{
    const el=event.target;
    if(el.matches('details.job-jd'))watchDescription(el.closest('.job'),el.open);
  },true);
  const upgradeJd=article=>{
    // Reuse the same body on rotation, including in-flight and cached JDs.
    const saved=disclosures.get(article);
    if(!mobile?.matches){
      if(!saved){if(article.querySelector('details.job-jd[open]'))watchDescription(article,true);return;}
      const {details,toggle,analytics}=saved;
      details.open=toggle.getAttribute('aria-expanded')==='true';
      if(analytics){
        details.querySelector('summary').append(analytics);
        analytics.hidden=!details.open;
      }
      toggle.replaceWith(details);
      disclosures.delete(article);
      return;
    }
    if(saved){
      watchDescription(article,saved.toggle.getAttribute('aria-expanded')==='true');
      return;
    }
    const details=article.querySelector('details.job-jd');
    if(!details)return;
    const parent=details.parentNode;
    if(!parent)return;
    const body=parent.querySelector('.job-jd-text');
    const open=details.open;
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='job-jd-toggle';
    // The triangle is the whole control; its name is in aria-label.
    if(document.getElementById('njw-dialog')){
      toggle.setAttribute('aria-haspopup','dialog');toggle.setAttribute('aria-controls','njw-dialog');
    }else if(body?.id)toggle.setAttribute('aria-controls',body.id);
    toggle.setAttribute('aria-expanded',String(open));
    toggle.setAttribute('aria-label',document.documentElement.lang.startsWith('zh')?'查看职位描述':'Read job description');
    // Move the original action with its busy/cache state across breakpoints.
    const analytics=details.querySelector('.job-jd-analytics');
    disclosures.set(article,{details,toggle,body,analytics});
    details.replaceWith(toggle);
    if(analytics){toggle.after(analytics);analytics.hidden=!open;}
    // A virtualized row may restore details.open before this observer runs.
    // Its native toggle event cannot reach the list after detachment.
    if(open){watchDescription(article,true);window.hydrateJd?.(article);}
  };
  host.addEventListener('click',event=>{
    const toggle=event.target?.closest?.('.job-jd-toggle');
    if(!toggle||!host.contains(toggle))return;
    event.preventDefault();
    const open=toggle.getAttribute('aria-expanded')==='true';
    watchDescription(toggle.closest('.job'),!open);
    toggle.setAttribute('aria-expanded',open?'false':'true');
    const analytics=toggle.parentElement.querySelector('.job-jd-analytics');
    if(analytics)analytics.hidden=open;
    toggle.setAttribute('aria-label',document.documentElement.lang.startsWith('zh')?'查看职位描述':'Read job description');
  });

  mobile?.addEventListener('change',()=>host.querySelectorAll('.job').forEach(upgradeJd));
  const convert=node=>{
    if(node.nodeType!==1)return;
    if(node.matches('.job'))upgradeJd(node);
    node.querySelectorAll('.job').forEach(upgradeJd);
  };
  host.querySelectorAll('.job').forEach(upgradeJd);
  new MutationObserver(mutations=>{
    for(const mutation of mutations)mutation.addedNodes.forEach(convert);
    // A filter or virtual-list replacement may remove the last open
    // article before IntersectionObserver delivers its exit callback.
    for(const row of nearEdge)if(!row.isConnected)watchDescription(row,false);
  }).observe(host,{childList:true,subtree:true});
})();
