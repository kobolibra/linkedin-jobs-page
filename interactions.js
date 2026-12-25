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
      return;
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
