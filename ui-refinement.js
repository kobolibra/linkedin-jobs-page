/* Progressive disclosure only; chart data and rendering stay in top30-layout.js.
   The Top 30 field adds roughly 960px above the job list, so it starts folded,
   as before. Its headline, summary and controls stay visible, and a reader who
   opens it finds it open on the next visit. */
(() => {
  const toggle = document.getElementById('top50Toggle');
  const chart = document.getElementById('top50');
  const legend = document.getElementById('top50Legend');
  if (!toggle || !chart) return;
  const KEY = 'top30-expanded';
  const remembered = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
  const remember = open => { try { localStorage.setItem(KEY, open ? '1' : '0'); } catch {} };
  const setExpanded = expanded => {
    chart.hidden = !expanded;
    if (legend) legend.hidden = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.textContent = expanded ? 'Collapse' : 'Expand';
  };
  setExpanded(remembered());
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    setExpanded(open);
    remember(open);
  });
})();

// A reader returning to the job list can keep the charts folded. Use the
// same DOM when reopened so region, date and city selections are retained.
(() => {
  const charts = document.getElementById('marketCharts');
  const toggle = document.getElementById('chartsToggle');
  if (!charts || !toggle) return;
  const key = 'next-journey-charts-folded';
  function show(expanded) {
    charts.hidden = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.querySelector('span').textContent = expanded ? 'Hide charts' : 'Show charts';
    if (!expanded) window.VizTip?.hide();
  }
  try { show(localStorage.getItem(key) !== '1'); } catch {}
  toggle.addEventListener('click', () => {
    show(charts.hidden);
    try { localStorage.setItem(key, charts.hidden ? '1' : '0'); } catch {}
  });
})();
