/* Apply the shared preference before paint; navigation remains usable without JS. */
(() => {
  const root = document.documentElement;
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  let saved;
  try { saved = localStorage.getItem('theme'); } catch {}
  let explicit = saved === 'dark' || saved === 'light';
  const apply = theme => {
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
    const toggle = document.getElementById('aboutThemeToggle');
    const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    toggle?.setAttribute('aria-label', label);
    toggle?.setAttribute('title', label);
    toggle?.setAttribute('aria-pressed', String(theme === 'dark'));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#132333' : '#f6f6f6');
  };
  apply(explicit ? saved : system?.matches ? 'dark' : 'light');
  system?.addEventListener('change', event => { if (!explicit) apply(event.matches ? 'dark' : 'light'); });
  window.addEventListener('storage', event => {
    if (event.key !== 'theme' && event.key !== null) return;
    explicit = event.newValue === 'dark' || event.newValue === 'light';
    apply(explicit ? event.newValue : system?.matches ? 'dark' : 'light');
  });
  function ready() {
    apply(root.getAttribute('data-theme'));
    document.getElementById('aboutThemeToggle')?.addEventListener('click', () => {
      const theme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      explicit = true;
      apply(theme);
      try { localStorage.setItem('theme', theme); } catch {}
    });
    const menu=document.querySelector('.reader-site-menu');
    const tools=document.querySelector('#headerTools');
    const controls=['.reader-sign-in','#language','#aboutThemeToggle'].map(s=>document.querySelector(s));
    const compact=matchMedia('(max-width:760px)');
    function arrange(){
      const zh=document.documentElement.lang.startsWith('zh');
      menu.querySelector('summary').innerHTML=compact.matches?RoleUI.icon('menu'):(zh?'帮助':'Help')+RoleUI.icon('down');
      menu.querySelector('summary').ariaLabel=compact.matches?(zh?'菜单':'Menu'):(zh?'帮助':'Help');
      if(compact.matches)menu.lastElementChild.append(...controls);
      else{menu.before(controls[1],controls[2]);tools.append(controls[0])}
    }
    arrange();compact.addEventListener('change',arrange);addEventListener('languagechangeui',arrange);
    // Carry a mode selected without local storage through ordinary links.
    document.addEventListener('click',event=>{
      const link=event.target.closest('a[href^="/"]');
      const mode=new URL(location.href).searchParams.get('employerMode');
      if(link && mode && ['full','agency','direct'].includes(mode)){
        const url=new URL(link.href);url.searchParams.set('employerMode',mode);link.href=url.href;
      }
    });
    const contents = document.querySelector('.reader-contents');
    if (contents) {
      const compact = window.matchMedia('(max-width:760px)');
      const adapt = () => { contents.open = !compact.matches; contents.querySelector('summary').tabIndex = compact.matches ? 0 : -1; };
      adapt(); compact.addEventListener('change', adapt);
      contents.addEventListener('click', event => {
        const link = event.target.closest('a[href^="#"]');
        if (!link || !compact.matches) return;
        const target = document.getElementById(link.hash.slice(1));
        if (!target) return;
        contents.open = false;
        target.setAttribute('tabindex','-1'); target.focus({preventScroll:true});
      });
    }
    // Reuse the homepage's last observed count; opening a guide must not
    // register a second homepage visit, or load a third-party tracking script.
    const visits = document.querySelector('.reader-visits');
    if (visits) {
      const paintVisits = () => {
        let record;
        try {record = JSON.parse(localStorage.getItem('next-journey:busuanzi:last-success'));} catch {}
        const valid = Number.isSafeInteger(record?.value) && record.value >= 0 &&
          Number.isFinite(record.at) && record.at > 0 && record.at <= Date.now();
        visits.hidden = !valid;
        if(valid) visits.querySelector('strong').textContent = record.value.toLocaleString(document.documentElement.lang);
      };
      paintVisits(); window.addEventListener('storage',paintVisits); window.addEventListener('languagechangeui',paintVisits);
    }
    const links = [...document.querySelectorAll('.about-toc a')];
    if (!links.length) return;
    const sections = links.map(link => document.getElementById(link.hash.slice(1)));
    let pending = false;
    const update = () => {
      pending = false;
      let current = null;
      sections.forEach(section => { if (section && section.getBoundingClientRect().top <= 140) current = section.id; });
      links.forEach(link => {
        if (link.hash === '#' + current) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    };
    const queue = () => { if (!pending) { pending = true; requestAnimationFrame(update); } };
    window.addEventListener('scroll', queue, {passive:true});
    window.addEventListener('resize', queue);
    update();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once:true});
  else ready();
})();

addEventListener('DOMContentLoaded',()=>fetch('/auth/session',{cache:'no-store',credentials:'same-origin'})
  .then(r=>r.ok?r.json():null).then(session=>{
    const link=document.querySelector('.reader-sign-in');
    if(!link||!session?.user)return;
    link.href='/#my-jobs';
    link.textContent=Array.from(session.user.name||'Account')[0];
    link.title=session.user.name;
    link.ariaLabel=document.documentElement.lang.startsWith('zh')?'我的求职':'My Jobs';
  }).catch(()=>{}));
