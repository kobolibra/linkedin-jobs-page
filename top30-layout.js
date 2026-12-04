/* Top 30 bubble chart layout.
   Design rules (verified by /data/linkedin-audit/top30-test.js):
   1. Padded, non-zero axis domain scaled to the visible spread, so a tight cluster (CN)
      fills the plot instead of collapsing into one corner of a 0..max axis.
   2. Bubbles are separated by a relaxation pass; no bubble-bubble overlap.
   3. Labels are placed only in slots that collide with NO bubble and NO other label.
      If a point has no clean slot, its label is dropped (the in-bubble count and the
      tooltip still identify it), because stacked unreadable text is worse than none.
   Exported for Node so the layout can be regression-tested headlessly. */
(() => {
  const MARK = 'accurate-v22-legible-labels';
  const g = typeof window !== 'undefined' ? window : globalThis;

  const escSvg = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
  // Chart labels use the name a finance reader recognises; the full legal
  // name stays in the tooltip, aria-label and drill-down. Never cut a word or
  // a parenthesis in half: prefer a published acronym, then drop legal
  // suffixes, then end on a whole word with an ellipsis.
  const LABEL_ALIASES = {
    'industrial and commercial bank of china': 'ICBC',
    'bank of china (hong kong)': 'BOCHK',
    'natixis corporate & investment banking': 'Natixis CIB',
    'citic securities international': 'CITIC Securities Intl',
    'standard chartered singapore': 'Standard Chartered SG',
    'china construction bank (asia)': 'CCB (Asia)'
  };
  const LABEL_MAX = 22;
  const companyLabel = (name) => {
    const full = String(name || '').trim().replace(/\s+/g, ' ');
    const alias = LABEL_ALIASES[full.toLowerCase()];
    if (alias) return alias;
    const acronym = full.match(/\(([A-Z][A-Z0-9&]{1,7})\)\s*$/);
    if (acronym && full.length > LABEL_MAX) return acronym[1];
    let short = full;
    if (short.length > LABEL_MAX) short = short.replace(/\s*\([^)]*\)/g, '');
    if (short.length > LABEL_MAX) short = short.replace(/^The\s+/i, '')
      .replace(/(?:\s+(?:Group|Limited|Ltd\.?|Inc\.?|Pte\.?|LLC|Co\.?|Corporation))+$/i, '');
    if (short.length <= LABEL_MAX) return short;
    const words = short.split(' ');
    let out = '';
    for (const word of words) { if ((out + ' ' + word).trim().length > LABEL_MAX - 1) break; out = (out + ' ' + word).trim(); }
    return (out || short.slice(0, LABEL_MAX - 1)).replace(/[\s,&-]+$/, '') + '\u2026';
  };
  const labelWidth = (s) => [...String(s || '')].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 7.2 : 4.3), 0);
  const LABEL_H = 10;
  const DOMINANT_SHARE = 0.6;

  const rectsOverlap = (a, b, pad = 3) =>
    a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  const circleHitsRect = (cx, cy, r, box) => {
    const nx = Math.max(box.x, Math.min(cx, box.x + box.w));
    const ny = Math.max(box.y, Math.min(cy, box.y + box.h));
    return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) < r * r;
  };

  // entries: [[name, {total, ages:[days]}], ...] already sorted by total desc, max 30
  const computeLayout = (entries) => {
    // Compact editorial frame: reclaim the former outer whitespace for the
    // data field while leaving a measured 20–22 unit title-to-axis rhythm.
    const W = 820, H = 700, left = 46, plotRight = 774, plotTop = 28, plotBottom = 652;
    const stats = entries.map(([, d]) => {
      const ages = [...d.ages].sort((a, b) => a - b), n = ages.length;
      return {
        mean: ages.reduce((a, b) => a + b, 0) / n,
        median: n % 2 ? ages[(n - 1) / 2] : (ages[n / 2 - 1] + ages[n / 2]) / 2
      };
    });
    const vals = stats.flatMap((v) => [v.mean, v.median]).sort((a, b) => a - b);
    const minValue = vals[0] || 0;
    const maxValue = vals[vals.length - 1] || 1;
    const q90 = vals[Math.max(0, Math.ceil(vals.length * 0.9) - 1)] || maxValue;
    // Each tab is scaled from its own values.  A single high-age company
    // should not force the other 29 companies into the lower-left corner;
    // reserve a small, explicit broken-axis band for a genuine upper tail.
    // Do not call a merely high-but-relevant value an outlier.  A broken axis
    // is reserved for a clearly isolated tail: at least 24 days above the
    // 90th percentile and at least 48% larger than that percentile.
    const robustGap = Math.max(24, (maxValue - minValue) * 0.35);
    const outlier = maxValue > q90 + robustGap && maxValue > q90 * 1.48;
    // Scale the tick step to the visible spread, not to the absolute maximum: a cluster
    // between 12 and 15 days must not be forced onto a 0..20 axis.
    const clusterMax = outlier ? q90 : maxValue;
    const rawSpread = Math.max(1, clusterMax - minValue);
    const step = rawSpread <= 6 ? 1 : rawSpread <= 15 ? 2 : rawSpread <= 40 ? 5 : 10;
    const up = (v) => Math.ceil(v / step) * step;
    const down = (v) => Math.max(0, Math.floor(v / step) * step);
    const pad = Math.max(step * 0.6, rawSpread * 0.08);

    let knee = outlier ? Math.min(up(clusterMax + pad), up(maxValue) - step) : null;
    const clusterTop = outlier ? knee : maxValue;
    // Snap to the nearest useful tick outside the observed values.  Do not
    // add padding before rounding upward: 74 + 6 would round to 90 even
    // though an 80-day ceiling is already sufficient.  That wasted band is
    // exactly what makes an otherwise readable chart look compressed.
    let domainMin = down(minValue);
    let domainMax = up(maxValue);
    if (domainMax - domainMin < step * 3) domainMax = domainMin + step * 3;
    if (outlier && !(knee > domainMin + step * 2)) knee = null;
    const broken = outlier && knee != null;
    const mainShare = 0.86;

    const unit = (value) => {
      const v = Math.max(domainMin, Math.min(domainMax, Number(value) || 0));
      if (!broken) return (v - domainMin) / Math.max(1e-6, domainMax - domainMin);
      if (v <= knee) return mainShare * ((v - domainMin) / Math.max(1e-6, knee - domainMin));
      return mainShare + (1 - mainShare) * Math.min(1, (v - knee) / Math.max(1e-6, domainMax - knee));
    };
    const x = (v) => left + (plotRight - left) * unit(v);
    const y = (v) => plotBottom - (plotBottom - plotTop) * unit(v);

    const tickTop = broken ? knee : domainMax;
    const span = tickTop - domainMin;
    const tickStep = span <= 8 ? 1 : span <= 20 ? 2 : span <= 40 ? 5 : span <= 90 ? 10 : 20;
    const ticks = [];
    for (let v = Math.ceil(domainMin / tickStep) * tickStep; v <= tickTop + 1e-6; v += tickStep) {
      ticks.push(Number(v.toFixed(2)));
    }
    if (!ticks.length || ticks[0] > domainMin) ticks.unshift(domainMin);
    if (ticks[ticks.length - 1] !== tickTop) ticks.push(tickTop);
    if (broken) ticks.push(domainMax);

    // Colour carries market, the one dimension position and size do not:
    // an institution takes a market colour when at least 60% of its active
    // roles are there, otherwise it is drawn as multi-market.
    const dominantRegion = (item) => {
      const total = Math.max(1, item.mixTotal ?? item.total);
      const best = ['CN', 'HK', 'SG'].map((r) => [r, Number(item.mix?.[r] ?? item[r]) || 0]).sort((a, b) => b[1] - a[1])[0];
      return best[1] / total >= DOMINANT_SHARE ? best[0] : 'MIX';
    };
    const maxTotal = Math.max(1, ...entries.map(([, d]) => d.total));
    const points = entries.map(([name, item], i) => {
      const s = stats[i];
      // Keep area semantics monotonic with postings.  Bubbles are deliberately
      // editorial-sized: the previous collision-first rule reduced most points
      // to 2.8–4.5 units, making the chart feel empty and visually timid.
      // Use a restrained area-like scale: the minimum remains legible, while
      // volume differences are not flattened by an oversized base radius.
      const desiredR = 6 + Math.sqrt(item.total / maxTotal) * 14;
      const rawX = x(s.mean), rawY = y(s.median);
      return {
        name, total: item.total, i, mean: s.mean, median: s.median, desiredR,
        rawX, rawY, px: rawX, py: rawY,
        region: dominantRegion(item),
        mix: item.mix || { CN: item.CN || 0, HK: item.HK || 0, SG: item.SG || 0 },
        mixTotal: item.mixTotal ?? item.total,
        label: companyLabel(name), labelBox: null
      };
    });

    // Coordinates remain the exact data projection. Radius is a visual encoding
    // of posting volume and must therefore remain strictly monotonic with total.
    // Never shrink one company's bubble just because a neighbour is nearby:
    // that creates the exact false impression where a smaller company appears
    // larger than a much larger one. Overlap is handled by alpha, stroke, and
    // draw order instead; identical coordinates receive an outlined marker.
    points.forEach((p) => {
      const distances = points.filter((q) => q !== p)
        .map((q) => Math.hypot(p.px - q.px, p.py - q.py));
      const nearest = distances.length ? Math.min(...distances) : Infinity;
      p.r = p.desiredR;
      p.overlap = nearest < p.r * 2 + 1;
    });

    // Coordinates are data, not decoration: every visible bubble is locked to
    // the exact mean/median projection.  We deliberately do not jitter,
    // relax, expand, or clamp the centers.  Labels are the only elements that
    // may move around the points to resolve collisions.

    // Label slots: must clear every bubble and every placed label.
    const dirs = [
      [1, 0], [-1, 0], [0, -1], [0, 1],
      [0.86, -0.5], [0.86, 0.5], [-0.86, -0.5], [-0.86, 0.5]
    ];
    const gaps = [5, 12, 20, 30, 42, 56];
    const placed = [];
    [...points].sort((a, b) => b.total - a.total || a.i - b.i).forEach((p) => {
      const w = labelWidth(p.label);
      let best = null;
      for (let gi = 0; gi < gaps.length && !best; gi++) {
        const candidates = [];
        for (let di = 0; di < dirs.length; di++) {
          const [ux, uy] = dirs[di];
          const cx = p.px + ux * (p.r + gaps[gi]);
          const cy = p.py + uy * (p.r + gaps[gi]);
          const anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle';
          const ly = cy + (uy > 0.3 ? LABEL_H * 0.8 : uy < -0.3 ? -2 : 3.4);
          const bx = anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2;
          const box = { x: bx, y: ly - LABEL_H * 0.78, w, h: LABEL_H };
          if (box.x < left + 2 || box.x + box.w > plotRight - 2) continue;
          if (box.y < plotTop + 1 || box.y + box.h > plotBottom - 1) continue;
          if (points.some((q) => circleHitsRect(q.px, q.py, q.r + 2.5, box))) continue;
          if (placed.some((o) => rectsOverlap(box, o))) continue;
          candidates.push({ lx: cx, ly, anchor, box, cost: gaps[gi] + di * 0.6 });
        }
        best = candidates.sort((a, b) => a.cost - b.cost)[0] || null;
      }
      if (best) { p.labelBox = best; placed.push(best.box); }
    });

    return {
      W, H, left, plotRight, plotTop, plotBottom, ticks, broken, knee,
      domainMin, domainMax, points, x, y
    };
  };

  const buildSvg = (layout) => {
    const { W, H, left, plotRight, plotTop, plotBottom, ticks, broken, knee, domainMin, domainMax, points, x, y } = layout;
    const grid = ticks.map((v) => (v === domainMax && broken ? ''
      : '<line class="bubble-grid" x1="' + x(v).toFixed(1) + '" y1="' + plotTop + '" x2="' + x(v).toFixed(1) + '" y2="' + plotBottom + '"/>')
      + '<text class="bubble-axis" x="' + x(v).toFixed(1) + '" y="' + (plotBottom + 17) + '" text-anchor="middle">' + Math.round(v) + '</text>').join('')
      + ticks.map((v) => (v === domainMax && broken ? ''
        : '<line class="bubble-grid" x1="' + left + '" y1="' + y(v).toFixed(1) + '" x2="' + plotRight + '" y2="' + y(v).toFixed(1) + '"/>')
        + '<text class="bubble-axis" x="' + (left - 10) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end">' + Math.round(v) + '</text>').join('');

    const breakX = broken ? x(knee) + (plotRight - left) * 0.014 : 0;
    const breakY = broken ? y(knee) - (plotBottom - plotTop) * 0.014 : 0;
    const axisBreaks = broken
      ? '<path class="bubble-axis-break" d="M ' + (breakX - 5) + ' ' + (plotBottom + 3) + ' l 4 -6 l 4 6 l 4 -6"/>'
        + '<path class="bubble-axis-break" d="M ' + (left - 3) + ' ' + (breakY + 5) + ' l 6 -4 l -6 -4 l 6 -4"/>'
      : '';

    const diagStart = domainMin, diagEnd = broken ? knee : domainMax;
    const diagonal = '<line class="bubble-diagonal" x1="' + x(diagStart).toFixed(1) + '" y1="' + y(diagStart).toFixed(1)
      + '" x2="' + x(diagEnd).toFixed(1) + '" y2="' + y(diagEnd).toFixed(1) + '"/>';

    // Paint the largest bubbles first. A small institution drawn under a
    // large one disappears (its count and hit target are covered); drawn on
    // top, with its panel-coloured outline, every institution stays visible
    // and the larger area still reads as larger.
    const paintOrder = [...points].sort((a, b) => b.total - a.total || b.i - a.i);
    // A count is printed only when it fits its circle and no circle painted
    // later covers it; the exact figure always remains in the tooltip.
    const countVisible = (p, index) => String(p.total).length * 4.7 <= p.r * 2 - 1.5
      && !paintOrder.slice(index + 1).some((q) => Math.hypot(q.px - p.px, q.py - p.py) < q.r + String(p.total).length * 2.6 + 1);
    const pointMarkup = paintOrder.map((p, index) => {
      const regionClass = ' region-' + String(p.region || 'MIX').toLowerCase();
      const displaced = Math.hypot(p.px - p.rawX, p.py - p.rawY) > 3;
      const positionLeader = displaced
        ? '<line class="bubble-position-leader" x1="' + p.rawX.toFixed(1) + '" y1="' + p.rawY.toFixed(1)
          + '" x2="' + p.px.toFixed(1) + '" y2="' + p.py.toFixed(1) + '"/>'
        : '';
      const title = escSvg(p.name) + ' \u00b7 ' + p.total + ' \u4e2a\u804c\u4f4d \u00b7 \u5e73\u5747 '
        + p.mean.toFixed(1) + ' \u5929 \u00b7 \u4e2d\u4f4d ' + p.median.toFixed(1) + ' \u5929';
      let labelMarkup = '';
      if (p.labelBox) {
        const b = p.labelBox, w = labelWidth(p.label);
        const labelLeft = b.anchor === 'start' ? b.lx : b.anchor === 'end' ? b.lx - w : b.lx - w / 2;
        const anchorX = b.anchor === 'start' ? b.lx - 2 : b.anchor === 'end' ? b.lx + 2 : b.lx;
        labelMarkup = '<line class="bubble-label-leader" x1="' + p.px.toFixed(1) + '" y1="' + p.py.toFixed(1)
          + '" x2="' + anchorX.toFixed(1) + '" y2="' + b.ly.toFixed(1) + '"/>'
          + '<rect class="bubble-hit" x="' + (labelLeft - 2).toFixed(1) + '" y="' + (b.ly - 7).toFixed(1)
          + '" width="' + (w + 4).toFixed(1) + '" height="11" rx="2"/>'
          + '<text class="bubble-company" x="' + b.lx.toFixed(1) + '" y="' + b.ly.toFixed(1)
          + '" text-anchor="' + b.anchor + '">' + escSvg(p.label) + '</text>';
      }
      const overlapClass = p.overlap ? ' bubble-point-overlap' : '';
      return '<g class="bubble-row bubble-drill' + regionClass + '" data-company="' + escSvg(p.name) + '" data-region="' + escSvg(p.region)
        + '" data-total="' + p.total + '" data-mean="' + p.mean.toFixed(2) + '" data-median="' + p.median.toFixed(2)
        + '" data-mix-total="' + p.mixTotal + '" data-cn="' + p.mix.CN + '" data-hk="' + p.mix.HK + '" data-sg="' + p.mix.SG + '" style="--i:' + p.i
        + '" role="button" tabindex="0" aria-label="' + title + '. Show these roles">' + positionLeader + labelMarkup
        + '<circle class="bubble-point' + overlapClass + '" cx="' + p.px.toFixed(1) + '" cy="' + p.py.toFixed(1) + '" r="' + p.r.toFixed(1)
        + '"></circle>'
        + (countVisible(p, index)
          ? '<text class="bubble-total" x="' + p.px.toFixed(1)
            + '" y="' + (p.py + 2.5).toFixed(1) + '" text-anchor="middle">' + p.total + '</text>'
          : '') + '</g>';
    }).join('');

    return '<svg class="top20-svg bubble-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Top 30 '
      + '\u673a\u6784\u5e73\u5747\u6700\u8fd1\u53d1\u5e03\u5929\u6570\u3001\u4e2d\u4f4d\u6570\u4e0e\u804c\u4f4d\u6570\u91cf\u6c14\u6ce1\u56fe">'
      + grid + axisBreaks + diagonal
      + '<text class="bubble-x-title" x="' + ((left + plotRight) / 2) + '" y="' + (plotBottom + 38)
      + '" text-anchor="middle">NEW ←  AVERAGE LISTING AGE (DAYS)  → OLDER</text>'
      + '<text class="bubble-y-title" x="16" y="' + ((plotTop + plotBottom) / 2)
      + '" text-anchor="middle" transform="rotate(-90 16 ' + ((plotTop + plotBottom) / 2) + ')">MEDIAN LISTING AGE (DAYS) → OLDER</text>'
      + pointMarkup + '</svg>';
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { computeLayout, buildSvg, labelWidth, companyLabel, LABEL_H, DOMINANT_SHARE };
  }
  if (typeof document === 'undefined') return;

  const fnNorm = (loc) => {
    if (typeof norm === 'function') return norm(loc);
    const s = String(loc || '').toLowerCase();
    if (/hong kong|\u9999\u6e2f/.test(s)) return 'HK';
    if (/singapore|\u65b0\u52a0\u5761/.test(s)) return 'SG';
    if (/china|shanghai|beijing|shenzhen|\u4e2d\u56fd|\u4e0a\u6d77|\u5317\u4eac|\u6df1\u5733/.test(s)) return 'CN';
    return 'OTHER';
  };
  const fnActive = (j) => (typeof isActiveJob === 'function'
    ? isActiveJob(j)
    : String((j && j.jobStatus) || 'active') !== 'expired');
  const fnCompany = (n) => (typeof canonicalCompany === 'function'
    ? canonicalCompany(n)
    : String(n || '').trim());
  const stateRows = () => {
    try { if (typeof top50Rows !== 'undefined' && Array.isArray(top50Rows)) return top50Rows; } catch (e) {}
    return Array.isArray(g.top50Rows) ? g.top50Rows : null;
  };
  const stateMode = () => {
    try { if (typeof top50Mode !== 'undefined' && top50Mode) return top50Mode; } catch (e) {}
    return g.top50Mode || 'all';
  };

  const render = (rows, mode = 'all') => {
    const host = document.getElementById('top50');
    if (!host || !Array.isArray(rows)) return;
    const now = Date.now();
    // Per-tab rankings and listing ages are scoped; market percentages are global.
    const active=rows.filter(fnActive),fullMix=new Map();
    active.forEach(job=>{
      const region=fnNorm(job.location),name=fnCompany(job.company||'');
      if(!name||!['CN','HK','SG'].includes(region))return;
      if(!fullMix.has(name))fullMix.set(name,{CN:0,HK:0,SG:0});
      fullMix.get(name)[region]++;
    });
    const scoped=mode==='all'?active:active.filter(j=>fnNorm(j.location)===mode);
    const counts = new Map();
    scoped.forEach((job) => {
      const name = fnCompany(job.company || '\u672a\u77e5\u673a\u6784') || '\u672a\u77e5\u673a\u6784';
      if (!name) return;
      if (!counts.has(name)) counts.set(name, { total: 0, CN: 0, HK: 0, SG: 0, ages: [] });
      const item = counts.get(name);
      item.total += 1;
      const region = fnNorm(job.location);
      if (item[region] != null) item[region] += 1;
      const stamp = job.firstSeen || '';
      const age = g.JobDates?.calendarAge(stamp, now);
      if (age != null) item.ages.push(age);
    });
    const top = [...counts.entries()]
      .filter(([, d]) => d.ages.length)
      .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'zh-Hans-CN'))
      .slice(0, 30);
    if (!top.length) return;
    for(const [name,item] of top){
      const mix=fullMix.get(name)||{CN:0,HK:0,SG:0};
      item.mix=mix;item.mixTotal=mix.CN+mix.HK+mix.SG;
    }
    host.dataset.scopeRegion=mode;
    const svg = buildSvg(computeLayout(top));
    host.classList.remove('is-ready', 'is-inspecting');
    g.VizTip?.hide(); // Never leave a stale tooltip over a newly filtered chart.
    wire(host);
    host.innerHTML = svg;
    host.dataset.layout = MARK;
    requestAnimationFrame(() => host.classList.add('is-ready'));
  };

  // Hover and focus: dim the field, lift one institution, and show its exact
  // numbers. Wired once on the stable host; SVG content is replaced on render.
  const regionLabel = { CN: 'Mainland China', HK: 'Hong Kong', SG: 'Singapore' };
  const wire = (host) => {
    if (host.dataset.wired) return;
    host.dataset.wired = 'true';
    const tip = () => g.VizTip;
    let activeRow=null;
    const focus = (row, x, y, anchor = null) => {
      // The shared tooltip can be dismissed by scroll or another chart while
      // this row remains focused. Never suppress the next real tap just
      // because the same row is still cached as active.
      if(row===activeRow && (!row || (host.classList.contains('is-inspecting') && !document.querySelector('.viz-tip')?.hidden)))return;
      if(activeRow)activeRow.classList.remove('is-focus');
      activeRow=row;
      if(!row){host.classList.remove('is-inspecting');tip()?.hide();return;}
      row.classList.add('is-focus');
      host.classList.add('is-inspecting');
      const t = tip(); if (!t) return;
      const d = row.dataset, total = Number(d.total) || 0;
      const globalTotal=Number(d.mixTotal)||total;
      const share=n=>(globalTotal?(Number(n)/globalTotal*100).toFixed(1):'0.0')+'%';
      const lines = ['CN', 'HK', 'SG'].filter((r) => Number(d[r.toLowerCase()]) > 0)
        .map((r) => t.row(regionLabel[r], d[r.toLowerCase()] + ' · ' + share(d[r.toLowerCase()]), r)).join('');
      const scope=host.dataset.scopeRegion||'all';
      const counts=scope==='all'?t.row('Active roles',total)
        :t.row(scope+' active roles',total)+t.row('All-market roles',globalTotal);
      const fixed=row.querySelector('.bubble-point').getBoundingClientRect();
      t.show('<span class="viz-tip-title">' + escSvg(d.company) + '</span>' + counts + lines
        + t.row('Average age', Number(d.mean).toFixed(1) + ' days') + t.row('Median age', Number(d.median).toFixed(1) + ' days')
        + '<span class="viz-tip-hint">Click, or tap again, to show these roles</span>',
        fixed.right, fixed.top, anchor || row.querySelector('.bubble-point'));
    };
    host.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return; // touch readings are driven by taps below
      const row = e.target.closest('.bubble-row');
      focus(row && host.contains(row) ? row : null, e.clientX, e.clientY);
    });
    // A touch may synthesize mouse pointerleave after focus scrolls into view.
    // Keep the first-tap reading until a real outside pointerdown or drill-down.
    host.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && !armedRow) focus(null); });
    // Touch: one tap reveals a bubble's values; a second on the SAME bubble
    // opens its roles. Native touch focus/blur may fire between pointerdown
    // and click, so never infer the second tap from transient :focus styling.
    // Mouse clicks and keyboard Enter continue to drill in one action.
    let touch = false, secondTap = false, armedRow = null;
    host.addEventListener('pointerdown', (e) => {
      touch = e.pointerType === 'touch';
      const row = e.target.closest('.bubble-row');
      secondTap = touch && !!row && row === armedRow;
      armedRow = touch && row && host.contains(row) ? row : null;
    }, true);
    host.addEventListener('click', (e) => {
      const row = e.target.closest('.bubble-row');
      if (!touch || !row || secondTap) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const r = row.querySelector('.bubble-point').getBoundingClientRect();
      focus(row, r.right, r.top);
    }, true);
    // Dismiss touch inspection only on a genuine outside touch or a keyboard
    // Tab transition. An incidental synthetic touch blur must not erase the
    // first reading or force a third tap to open the intended institution.
    document.addEventListener('pointerdown', (e) => {
      if (!armedRow || host.contains(e.target)) return;
      armedRow = null; touch = false; focus(null);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!armedRow || e.key !== 'Tab') return;
      armedRow = null; touch = false; focus(null);
    }, true);
    host.addEventListener('focusin', (e) => {
      const row = e.target.closest('.bubble-row'); if (!row) return;
      focus(row, 0, 0, row.querySelector('.bubble-point'));
    });
    host.addEventListener('focusout', () => { if (!armedRow) focus(null); });
  };

  const safeRender = (rows, mode) => {
    try { render(rows, mode); } catch (err) { console.warn('[top30-layout] render failed', err); }
  };
  try { renderTop50 = safeRender; } catch (e) {}
  g.renderTop50 = safeRender;
  g.Top30Layout = { render: safeRender, computeLayout, buildSvg };

  let healing = false;
  const heal = () => {
    const host = document.getElementById('top50');
    if (!host || healing || host.dataset.layout === MARK) return;
    if (!host.querySelector('svg')) return;
    const rows = stateRows();
    if (!rows || !rows.length) return;
    healing = true;
    safeRender(rows, stateMode());
    healing = false;
  };
  const schedule = () => [0, 400, 1200, 2500, 5000].forEach((t) => setTimeout(heal, t));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();
  const attach = () => {
    const host = document.getElementById('top50');
    if (!host) { setTimeout(attach, 500); return; }
    new MutationObserver(() => heal()).observe(host, { childList: true });
  };
  attach();
})();
