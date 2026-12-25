// Shared input modality, light dismissal and same-document Back navigation.
(() => {
  const root = document.documentElement;
  history.scrollRestoration = 'manual';
  const layers = [];
  let lastTrigger, serial = 0, unwinding = false;
  const top = () => layers.at(-1);
  function dismiss(layer = top(), restore = true) {
    if (!layer || !layers.includes(layer)) return;
    layers.splice(layers.indexOf(layer), 1);
    layer.close();
    if (restore && layer.trigger?.isConnected) layer.trigger.focus({preventScroll:true});
    if (history.state?.njLayer === layer.key) { unwinding = true; history.back(); }
  }
  function track(node, trigger, close, menu = false) {
    if (layers.some(item => item.node === node)) return;
    const key = ++serial;
    layers.push({node, trigger, close, key, menu});
    if (!unwinding) history.pushState({...history.state, njLayer:key}, '', location.href);
  }
  addEventListener('popstate', e => {
    if (unwinding) {
      unwinding = false;
      e.stopImmediatePropagation();
      if (top() && top().key !== history.state?.njLayer)
        history.pushState({...history.state, njLayer:top().key}, '', location.href);
      window.dispatchEvent(new Event('nj-layer-return'));return;
    }
    if (top() && history.state?.njLayer !== top().key) {
      e.stopImmediatePropagation();
      dismiss();
    }
  }, true);
  addEventListener('keydown', e => {
    root.dataset.input = 'keyboard';
    if (e.key === 'Escape' && top()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      dismiss();
    }
  }, true);
  addEventListener('pointerdown', e => {
    root.dataset.input = 'pointer';
    lastTrigger = e.target.closest('button,a,summary,input');
    const layer = top();
    if (!layer || layer.trigger?.contains(e.target)) return;
    const {node} = layer;
    const rect = node.getBoundingClientRect();
    if (!node.contains(e.target) || (e.target === node &&
        (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom))) {
      dismiss(layer, !lastTrigger);
    }
  }, true);
  addEventListener('click', e => {
    const target = e.target.closest('button,a,summary');
    if (target) lastTrigger = target;
    if (top()?.menu && target && top().node.contains(target)) dismiss();
  }, true);
  const menus = '.njw-role-more,.njw-site-menu,.reader-site-menu';
  document.addEventListener('toggle', e => {
    const node = e.target;
    if (!node.matches(menus)) return;
    if (!node.open) return dismiss(layers.find(l => l.trigger === node.querySelector("summary")) || null);
    if (top()?.menu) dismiss();
    track(node.lastElementChild, node.querySelector('summary'), () => node.open = false, true);
  }, true);
  // Reader owns its URL and restoration. Other dialogs share a Back stack.
  new MutationObserver(records => {
    for (const {target:node} of records) {
      if (!(node instanceof HTMLDialogElement)) continue;
      const owned = layers.find(l => l.node === node);
      if (!node.open) { if (owned) dismiss(owned); continue; }
      if (owned || node.matches('.njw-reader,[data-reader-editor],.njw-role-unsave')) continue;
      track(node, lastTrigger, () => node.close());
      const title = node.querySelector('h1,h2,h3,[role=heading]');
      if (title && node.matches(':modal')) {
        title.tabIndex = -1;
        title.focus({preventScroll:true});
      }
    }
  }).observe(root, {subtree:true, attributes:true, attributeFilter:['open']});
  window.NJLayers = {
    afterClose(fn) {if(unwinding)addEventListener('nj-layer-return',fn,{once:true});else fn()},
    track, dismissNode(node) {const layer=layers.find(l=>l.node===node);if(layer)dismiss(layer);},
    closeMenu() { if (top()?.menu) dismiss(); },
    menu(node, trigger) {
      if (top()?.menu) dismiss();
      node.showPopover();
      track(node, trigger, () => node.hidePopover(), true);
      node.addEventListener('toggle', () => {
        const layer = layers.find(l => l.node === node);
        if (!node.matches(':popover-open') && layer) dismiss(layer);
      });
    }
  };
})();

// Fixed paths only. Labels and role data are inserted as text by callers.
window.RoleUI = (() => {
  const paths = {
    save:'M6 3h12v18l-6-4-6 4z', original:'M7 17 17 7M7 7h10v10',
    next:'m9 6 6 6-6 6', back:'M20 12H4m7-7-7 7 7 7', down:'m6 9 6 6 6-6',
    close:'M6 6l12 12M6 18 18 6', filters:'M3 6h18M3 12h18M3 18h18M8 4v4M15 10v4M6 16v4',
    block:'M3 3l18 18M9 5q8-2 13 7l-3 4M5 7l-3 5q6 10 15 6M10 10a3 3 0 0 0 4 4',
    more:'M5 12h.1M12 12h.1M19 12h.1', menu:'M4 6h16M4 12h16M4 18h16',
    stage:'M4 20V10m8 10V4m8 16V7', follow:'M4 5h16v15H4z M8 3v4 M16 3v4 M4 10h16 M9 15h6 M12 12v6',
    analyze:'M4 20V4 M4 20h16 M9 16v-5 M14 16V6 M19 16V9', jd:'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
    method:'M12 11v5M12 8h.1M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0'
  };
  const icon = key => '<svg class="nj-icon icon-'+key+'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
  const jd = job => job?.hasJd===true || !!(job?.descriptionText || job?.descriptionHtml);
  const chip = () => 'JD'+icon('next');
  const listings = n => n+(document.documentElement.lang.startsWith('zh')?' 条记录':' listings')+icon('next');
  return {icon, jd, chip, listings};
})();
