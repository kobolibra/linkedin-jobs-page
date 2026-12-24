/* Top 30 bubble chart layout.
   Design rules (verified by /data/linkedin-audit/top30-test.js):
   1. Padded, non-zero axis domain scaled to the visible spread, so a tight cluster (CN)
      fills the plot instead of collapsing into one corner of a 0..max axis.
   2. Bubble centers and sizes stay fixed. Counts can move inside the visible
      portion of their own bubble when a foreground bubble covers the center.
   3. Labels are placed only in slots that collide with NO bubble and NO other label,
      at their true rendered size, and that a reader cannot give to another
      institution: no other bubble as near to the label, no leader passing under
      another bubble, across another label or across another leader.
      If a point has no clean slot, its company label is dropped and the tooltip
      still identifies it.
   Exported for Node so the layout can be regression-tested headlessly. */
(() => {
  const MARK = 'accurate-v23-visible-counts';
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
  // Distance from a point to a segment: a leader must not pass through
  // another institution's bubble.
  const segmentDistance = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  const segmentHitsRect = (ax, ay, bx, by, box, pad = 0) => {
    for (let i = 1; i < 24; i++) {
      const t = i / 24, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (x > box.x - pad && x < box.x + box.w + pad && y > box.y - pad && y < box.y + box.h + pad) return true;
    }
    return false;
  };
  // Gap between a circle's edge and a box (negative when they overlap).
  const rectGap = (cx, cy, r, box) => Math.hypot(cx - Math.max(box.x, Math.min(cx, box.x + box.w)),
    cy - Math.max(box.y, Math.min(cy, box.y + box.h))) - r;
  // Two leaders that cross read as a knot; neither may cross another.
  const segmentsCross = (a, b) => {
    const side = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    return side(a[0], a[1], a[2], a[3], b[0], b[1]) * side(a[0], a[1], a[2], a[3], b[2], b[3]) < 0
      && side(b[0], b[1], b[2], b[3], a[0], a[1]) * side(b[0], b[1], b[2], b[3], a[2], a[3]) < 0;
  };
  const circleHitsRect = (cx, cy, r, box) => {
    const nx = Math.max(box.x, Math.min(cx, box.x + box.w));
    const ny = Math.max(box.y, Math.min(cy, box.y + box.h));
    return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) < r * r;
  };

  // Rendered CSS sizes of the chart text (home.css "Chart type"). Layout works in
  // user units, so every text box is measured at size * u, where u is user units
  // per CSS pixel for the width the chart is actually drawn at.
  const TEXT_PX = { label: 11.5, count: 10, tick: 11, title: 10 };
  const PHONE_TEXT_PX = { label: 11, count: 10, tick: 10.5, title: 10 };

  const placeCount = (p, foreground, u) => {
    const { width, ascent, descent, offsetX = 0 } = p.countMetrics;
    // Leave room for the 1.5px non-scaling outline and a small gap on both sides.
    const edge = u, innerR = p.r - edge;
    const circles = foreground.filter(q => Math.hypot(q.px - p.px, q.py - p.py) < p.r + q.r);
    const leaders = foreground.map(q => q.labelBox?.leader).filter(s => s && segmentDistance(p.px, p.py, ...s) < p.r);
    const step = Math.max(0.25, 0.5 * u);
    // Keep the normal 10px whenever it fits, with compact sizes for tighter gaps.
    for (const scale of [1, 0.9, 0.85, 0.8]) {
      const halfW = width * u * scale / 2, halfH = (ascent + descent) * u * scale / 2;
      const baseline = (ascent - descent) * u * scale / 2;
      const anchorX = p.px + offsetX * u * scale;
      if (innerR < Math.hypot(halfW, halfH)) continue;
      const fits = (dx, dy) => {
        if ((Math.abs(dx) + halfW) ** 2 + (Math.abs(dy) + halfH) ** 2 > innerR ** 2) return false;
        const box = { x: p.px + dx - halfW, y: p.py + dy - halfH, w: 2 * halfW, h: 2 * halfH };
        return !circles.some(q => circleHitsRect(q.px, q.py, q.r + edge, box))
          && !leaders.some(s => segmentHitsRect(...s, box, 0.5 * u));
      };
      if (fits(0, 0)) return { x: anchorX, y: p.py + baseline, scale };

      // Find the closest clear position to the center at half-pixel intervals.
      const xSteps = Math.floor((innerR - halfW) / step);
      const ySteps = Math.floor((innerR - halfH) / step);
      let best = null, bestDistance = Infinity;
      for (let i = -xSteps; i <= xSteps; i++) {
        for (let j = -ySteps; j <= ySteps; j++) {
          const distance = i * i + j * j;
          if (distance >= bestDistance || !fits(i * step, j * step)) continue;
          best = { x: anchorX + i * step, y: p.py + j * step + baseline, scale };
          bestDistance = distance;
        }
      }
      if (best) return best;
    }
    return null;
  };

  // entries: [[name, {total, ages:[days]}], ...] already sorted by total desc, max 30
  const computeLayout = (entries, opts = {}) => {
    // Compact editorial frame: reclaim the former outer whitespace for the
    // data field while leaving a measured 20–22 unit title-to-axis rhythm.
    const W = 820, H = 700, plotRight = 774, plotTop = 28, plotBottom = 652;
    const u = opts.width > 0 ? W / opts.width : 1;
    const px = opts.phone ? PHONE_TEXT_PX : TEXT_PX;
    const labelScale = px.label * u / 8.4;
    // Label boxes cover the whole glyph cell (ascent + descent, 1.37em).
    // In the browser, label widths come from the real font (opts.measure, CSS px);
    // the character-count estimate remains for headless use.
    const em = px.label * u;
    const textWidth = (label) => (opts.measure ? opts.measure(label) * u : labelWidth(label) * labelScale);
    // Room for the rotated axis title and three-digit ticks at their true size.
    const left = Math.max(46, Math.ceil(4 + px.title * u * 1.25 + 6 + 3 * 0.6 * px.tick * u + 10));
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
    // Labels follow one regular step. An off-step domain minimum is drawn as
    // the unlabeled plot frame instead of a 10, 20, 40, 60 sequence.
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
      const totalText = String(item.total);
      const countMetrics = opts.measureCount?.(totalText)
        || { width: totalText.length * 0.65 * px.count, ascent: 0.78 * px.count, descent: 0.03 * px.count };
      return {
        name, kind:item.kind, total: item.total, i, mean: s.mean, median: s.median, desiredR,
        rawX, rawY, px: rawX, py: rawY, countMetrics,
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
    // Preferred slots first (right, left, above, below, then diagonals and finer
    // turns); a crowded institution may take a further slot rather than a
    // leader through a bubble.
    const dirs = [
      [1, 0], [-1, 0], [0, -1], [0, 1],
      [0.86, -0.5], [0.86, 0.5], [-0.86, -0.5], [-0.86, 0.5],
      [0.5, -0.86], [0.5, 0.86], [-0.5, -0.86], [-0.5, 0.86],
      [0.97, -0.26], [0.97, 0.26], [-0.97, -0.26], [-0.97, 0.26],
      [0.71, -0.71], [0.71, 0.71], [-0.71, -0.71], [-0.71, 0.71],
      [0.26, -0.97], [0.26, 0.97], [-0.26, -0.97], [-0.26, 0.97]
    ];
    const gaps = [5, 9, 14, 20, 27, 35, 44, 56];
    const placed = [], leaders = [];
    const slotFor = (p) => {
      const w = p.labelW;
      let best = null;
      for (let gi = 0; gi < gaps.length && !best; gi++) {
        const candidates = [];
        for (let di = 0; di < dirs.length; di++) {
          const [ux, uy] = dirs[di];
          const cx = p.px + ux * (p.r + gaps[gi]);
          const cy = p.py + uy * (p.r + gaps[gi]);
          const anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle';
          // Alphabetic baseline; the glyph cell is ascent 1.07em, descent .3em.
          // Side labels centre their capitals on the slot; others clear it.
          const ly = cy + (uy > 0.3 ? 1.07 * em : uy < -0.3 ? -0.3 * em : 0.36 * em);
          const bx = anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2;
          const box = { x: bx, y: ly - 1.07 * em, w, h: 1.37 * em };
          if (box.x < left + 2 || box.x + box.w > plotRight - 2) continue;
          if (box.y < plotTop + 1 || box.y + box.h > plotBottom - 1) continue;
          if (points.some((q) => circleHitsRect(q.px, q.py, q.r + 2.5, box))) continue;
          if (placed.some((o) => rectsOverlap(box, o))) continue;
          if (leaders.some((s) => segmentHitsRect(s[0], s[1], s[2], s[3], box, 0.3 * em))) continue;
          // A reader gives a label to the nearest bubble, so every other bubble
          // stays clearly farther from it than its own (by half an em) or 1.5em clear.
          const ownGap = rectGap(p.px, p.py, p.r, box);
          if (points.some((q) => q !== p && rectGap(q.px, q.py, q.r, box) < Math.min(ownGap + 0.5 * em, 1.5 * em))) continue;
          const ax = anchor === 'start' ? cx - 2 : anchor === 'end' ? cx + 2 : cx;
          const ay = uy > 0.3 ? ly - 1.07 * em : uy < -0.3 ? ly + 0.1 * em : ly - 0.36 * em;
          // Only the visible part of the leader counts: from the bubble's edge.
          const reach = Math.hypot(ax - p.px, ay - p.py) || 1;
          const sx = p.px + (ax - p.px) / reach * p.r, sy = p.py + (ay - p.py) / reach * p.r;
          // A leader is painted under every smaller bubble: passing under one, it
          // would appear to start there and name the wrong institution. It may
          // cross a larger bubble only where that bubble overlaps its own (one
          // cluster), since it is drawn over it, unbroken from its own edge.
          if (reach > p.r + 3 && points.some((q) => q !== p
            && segmentDistance(q.px, q.py, sx, sy, ax, ay) < q.r + 0.15 * em
            && (q.total < p.total || (q.total === p.total && q.i < p.i)
              || Math.hypot(q.px - p.px, q.py - p.py) > p.r + q.r))) continue;
          // Leaders keep clear of every other label, in both placement orders.
          if (placed.some((o) => segmentHitsRect(sx, sy, ax, ay, o, 0.3 * em))) continue;
          if (leaders.some((s) => segmentsCross(s, [sx, sy, ax, ay]))) continue;
          candidates.push({ lx: cx, ly, leadY: ay, anchor, box, leader: [sx, sy, ax, ay], cost: gaps[gi] + di * 0.6 });
        }
        best = candidates.sort((a, b) => a.cost - b.cost)[0] || null;
      }
      return best;
    };
    const commit = (p, slot) => {
      p.labelBox = slot;
      placed.push(slot.box);
      const [x1, y1, x2, y2] = slot.leader;
      if (Math.hypot(x2 - x1, y2 - y1) > 3) leaders.push(slot.leader);
    };
    // Larger institutions choose first and keep the best slots.
    [...points].sort((a, b) => b.total - a.total || a.i - b.i).forEach((p) => {
      p.labelW = textWidth(p.label);
      p.labelBox = null;
      const slot = slotFor(p);
      if (slot) commit(p, slot);
    });

    return {
      W, H, left, plotRight, plotTop, plotBottom, ticks, broken, knee,
      domainMin, domainMax, points, x, y, u, labelScale,
      tickU: px.tick * u, titleU: px.title * u
    };
  };

  const buildSvg = (layout) => {
    const { W, H, left, plotRight, plotTop, plotBottom, ticks, broken, knee, domainMin, domainMax, points, x, y } = layout;
    const u = layout.u || 1, labelScale = layout.labelScale || 1;
    // Axis numerals and titles sit by their true rendered size: the rotated
    // title in its own column, tick numerals centred on their lines.
    const tickU = layout.tickU || 9.5, titleU = layout.titleU || 9;
    const yTitleX = Math.max(16, Math.round(4 + titleU * 0.6));
    const xTickY = plotBottom + Math.max(17, Math.round(8 + tickU * 0.95));
    const xTitleY = Math.max(plotBottom + 38, Math.round(xTickY + 8 + titleU * 0.9));
    const frame = ticks.includes(domainMin) ? ''
      : '<line class="bubble-grid" x1="' + x(domainMin).toFixed(1) + '" y1="' + plotTop + '" x2="' + x(domainMin).toFixed(1) + '" y2="' + plotBottom + '"/>'
        + '<line class="bubble-grid" x1="' + left + '" y1="' + y(domainMin).toFixed(1) + '" x2="' + plotRight + '" y2="' + y(domainMin).toFixed(1) + '"/>';
    const grid = frame + ticks.map((v) => (v === domainMax && broken ? ''
      : '<line class="bubble-grid" x1="' + x(v).toFixed(1) + '" y1="' + plotTop + '" x2="' + x(v).toFixed(1) + '" y2="' + plotBottom + '"/>')
      + '<text class="bubble-axis" x="' + x(v).toFixed(1) + '" y="' + xTickY + '" text-anchor="middle">' + Math.round(v) + '</text>').join('')
      + ticks.map((v) => (v === domainMax && broken ? ''
        : '<line class="bubble-grid" x1="' + left + '" y1="' + y(v).toFixed(1) + '" x2="' + plotRight + '" y2="' + y(v).toFixed(1) + '"/>')
        + '<text class="bubble-axis" x="' + (left - 10) + '" y="' + (y(v) + tickU * 0.34).toFixed(1) + '" text-anchor="end">' + Math.round(v) + '</text>').join('');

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
    const pointMarkup = paintOrder.map((p, index) => {
      const count = placeCount(p, paintOrder.slice(index + 1), u);
      const regionClass = (['Agency','Intermediary'].includes(p.kind)?' agency':'')+' region-' + String(p.region || 'MIX').toLowerCase();
      const displaced = Math.hypot(p.px - p.rawX, p.py - p.rawY) > 3;
      const positionLeader = displaced
        ? '<line class="bubble-position-leader" x1="' + p.rawX.toFixed(1) + '" y1="' + p.rawY.toFixed(1)
          + '" x2="' + p.px.toFixed(1) + '" y2="' + p.py.toFixed(1) + '"/>'
        : '';
      const title = escSvg(p.name) + ' \u00b7 ' + p.total + ' \u4e2a\u804c\u4f4d \u00b7 \u5e73\u5747 '
        + p.mean.toFixed(1) + ' \u5929 \u00b7 \u4e2d\u4f4d ' + p.median.toFixed(1) + ' \u5929';
      let labelMarkup = '';
      if (p.labelBox) {
        const b = p.labelBox, w = p.labelW || labelWidth(p.label) * labelScale;
        const labelLeft = b.anchor === 'start' ? b.lx : b.anchor === 'end' ? b.lx - w : b.lx - w / 2;
        const anchorX = b.anchor === 'start' ? b.lx - 2 : b.anchor === 'end' ? b.lx + 2 : b.lx;
        labelMarkup = '<line class="bubble-label-leader" x1="' + p.px.toFixed(1) + '" y1="' + p.py.toFixed(1)
          + '" x2="' + anchorX.toFixed(1) + '" y2="' + (b.leadY ?? b.ly).toFixed(1) + '"/>'
          + '<rect class="bubble-hit" x="' + (labelLeft - 2).toFixed(1) + '" y="' + b.box.y.toFixed(1)
          + '" width="' + (w + 4).toFixed(1) + '" height="' + b.box.h.toFixed(1) + '" rx="2"/>'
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
        + (count
          ? '<text class="bubble-total" x="' + count.x.toFixed(1)
            + '" y="' + count.y.toFixed(1) + '" text-anchor="middle"'
            + (count.scale < 1 ? ' style="font-size:calc(var(--chart-count) * var(--u,1) * ' + count.scale + ')"' : '')
            + '>' + p.total + '</text>'
          : '') + '</g>';
    }).join('');

    return '<svg class="top20-svg bubble-svg" viewBox="0 0 ' + W + ' ' + H + '" style="--u:' + u.toFixed(4) + '" role="img" aria-label="Top 30 institutions by active roles. Axes show average and median listing age.">'
      + grid + axisBreaks + diagonal
      + '<text class="bubble-x-title" x="' + ((left + plotRight) / 2) + '" y="' + xTitleY
      + '" text-anchor="middle">NEW ←  AVERAGE LISTING AGE (DAYS)  → OLDER</text>'
      + '<text class="bubble-y-title" x="' + yTitleX + '" y="' + ((plotTop + plotBottom) / 2)
      + '" text-anchor="middle" transform="rotate(-90 ' + yTitleX + ' ' + ((plotTop + plotBottom) / 2) + ')">MEDIAN LISTING AGE (DAYS) → OLDER</text>'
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

  // Measures a label at its rendered CSS size in the page's own sans face.
  const labelMeasure = (phone) => {
    const ctx = typeof document !== 'undefined' && document.createElement('canvas').getContext?.('2d');
    if (!ctx) return null;
    const family = getComputedStyle(document.documentElement).getPropertyValue('--sans').trim() || 'sans-serif';
    ctx.font = '550 ' + (phone ? PHONE_TEXT_PX : TEXT_PX).label + 'px ' + family;
    return (label) => ctx.measureText(String(label || '')).width;
  };
  const countMeasure = (phone) => {
    const ctx = document.createElement('canvas').getContext?.('2d');
    if (!ctx) return null;
    const family = getComputedStyle(document.documentElement).getPropertyValue('--sans').trim() || 'sans-serif';
    ctx.font = '650 ' + (phone ? PHONE_TEXT_PX : TEXT_PX).count + 'px ' + family;
    ctx.textAlign = 'center';
    // Use the same proportional digits and natural spacing as the SVG.
    return (text) => {
      const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right,
        actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = ctx.measureText(text);
      if (!(ascent > 0 && Number.isFinite(descent) && Number.isFinite(left) && Number.isFinite(right))) return null;
      return { width: left + right, ascent, descent, offsetX: (left - right) / 2 };
    };
  };
  // Text boxes are laid out for one rendered width; lay out again when that
  // width changes (first opening of the folded field, rotation, resize).
  let lastRender = null, resizeFrame = 0, refreshAfterFonts = false;
  const watchWidth = (host) => {
    if (host.dataset.widthWatched || typeof ResizeObserver !== 'function') return;
    host.dataset.widthWatched = 'true';
    new ResizeObserver(() => {
      if (!lastRender || !host.clientWidth) return;
      const phone = !!g.matchMedia?.('(max-width:720px)').matches;
      const width = Math.max(phone ? 640 : 0, host.clientWidth);
      if (Math.abs(width - lastRender.width) / Math.max(1, lastRender.width) < 0.02) return;
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => render(lastRender.rows, lastRender.mode, { quiet: true }));
    }).observe(host);
  };
  const render = (rows, mode = 'all', opts = {}) => {
    const host = document.getElementById('top50');
    if (!host || !Array.isArray(rows)) return;
    watchWidth(host);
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
      const type=job.employerType;
      item.kind=type==='direct_employer'?'Direct':type==='recruitment_agency'?'Agency':type==='intermediary'?'Intermediary':type==='recruitment_platform'?'Platform':'Other';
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
    if (!top.length) {
      host.replaceChildren();host.textContent=document.documentElement.lang.startsWith('zh')?'当前范围没有可排名的机构。':'No ranked institutions in this market.';
      host.dataset.scopeRegion=mode;host.dataset.layout=MARK;lastRender=null;return;
    }
    for(const [name,item] of top){
      const mix=fullMix.get(name)||{CN:0,HK:0,SG:0};
      item.mix=mix;item.mixTotal=mix.CN+mix.HK+mix.SG;
    }
    host.dataset.scopeRegion=mode;
    // Lay out at the width the field is drawn at (it may still be folded):
    // phones pan a field of at least 640px, as styled in home.css.
    const phone = !!g.matchMedia?.('(max-width:720px)').matches;
    const column = host.parentElement, pad = column ? parseFloat(getComputedStyle(column).paddingLeft) + parseFloat(getComputedStyle(column).paddingRight) : 0;
    const available = host.clientWidth || (column ? column.clientWidth - pad : 0);
    const width = Math.max(phone ? 640 : 0, available || 0);
    lastRender = { rows, mode, width };
    const sideWidth=!phone&&width>=900?Math.round(width*.267):0;
    const layout = computeLayout(top, { width:width-sideWidth, phone, measure: labelMeasure(phone), measureCount: countMeasure(phone) });
    const svg=buildSvg(layout);
    if (!opts.quiet) host.classList.remove('is-ready');
    host.classList.remove('is-inspecting');
    g.VizTip?.hide(); // Never leave a stale tooltip over a newly filtered chart.
    wire(host);
    host.innerHTML = svg;
    const zh=document.documentElement.lang.startsWith('zh'),t=(en,cn)=>zh?cn:en;
    const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
    const graph=host.firstElementChild,stage=make('div','top-rank-stage'),side=make('aside','top-rank-side');
    stage.classList.toggle('with-side',sideWidth>0);stage.append(graph,side);host.append(stage);
    const records=layout.points.map((p,i)=>({name:p.name,rank:i+1,kind:p.kind,total:p.total,mean:+p.mean.toFixed(1),median:+p.median.toFixed(1)}));
    const openRoles=r=>{
      if(document.documentElement.dataset.authState==='guest'){if(window.AuthGuest?.openChartScope)window.AuthGuest.openChartScope({company:r.name,region:mode});else document.querySelector('.auth-guest-sign')?.click();return;}
      window.dispatchEvent(new CustomEvent('njw-route',{detail:{route:'roles'}}));
      if(typeof resetSearch==='function')resetSearch(mode,true);
      if(typeof drillTop50Company==='function')drillTop50Company(r.name);
    };
    side.append(make('h4','',t('Most active','活跃职位最多')));
    const heading=make('div','rank-side-head');heading.append(make('span','','#'),make('span','',t('Institution','机构')),make('span','',t('Active roles ↓','有效职位 ↓')));side.append(heading);
    const leaders=make('ol','');
    for(const r of records.slice(0,10)){
      const li=make('li',''),link=make('button','');link.type='button';link.title=r.name;
      const bar=make('span','rank-side-bar'),ink=make('i','');bar.setAttribute('aria-hidden','true');ink.style.width=(r.total/records[0].total*100)+'%';bar.append(ink);
      link.append(make('span','rank-num',String(r.rank)),make('span','rank-label',companyLabel(r.name)),bar,make('b','',String(r.total)));
      link.onclick=()=>openRoles(r);li.append(link);leaders.append(li);
    }
    side.append(leaders);
    const full=make('button','rank-full-table',t('Full table  →','完整榜单  →'));full.type='button';side.append(full);
    const viewControls=[...document.querySelectorAll('[data-rank-view]')];
    const table=make('table','rank-ledger'),thead=table.createTHead().insertRow(),body=table.createTBody();
    const keys=['rank','name','kind','total','mean','median'];
    const labels=[t('#','#'),t('Institution','机构'),t('Type','类型'),t('Active roles','有效职位'),t('Mean days','平均天数'),t('Median days','中位天数')];
    const sort=host._rankSort||{key:'total',dir:-1};
    const kind=k=>zh?({Direct:'直招',Agency:'中介',Intermediary:'中介',Platform:'平台',Other:'其他'}[k]||k):k;
    const mobileSort=make('select','rank-mobile-sort'),sortLabel=make('span','rank-mobile-sort-label');mobileSort.setAttribute('aria-label',t('Rank table order','榜单排序'));
    const setSort=(key,dir)=>{sort.key=key;sort.dir=dir;host._rankSort=sort;fill();};
    for(const [i,key] of keys.entries()){
      const th=document.createElement('th'),b=make('button','',labels[i]);th.scope='col';th.dataset.key=key;b.type='button';th.append(b);thead.append(th);
      b.onclick=()=>setSort(key,key===sort.key?-sort.dir:(key==='total'?-1:1));if(key==='total')th.append(sortLabel,mobileSort);
      for(const d of [1,-1])mobileSort.add(new Option(labels[i]+' '+(d===1?'↑':'↓'),key+':'+d));
    }
    mobileSort.onchange=()=>{const [k,d]=mobileSort.value.split(':');setSort(k,+d);};
    const fill=()=>{
      const k=sort.key,d=sort.dir;
      const sorted=records.slice().sort((a,b)=>d*(typeof a[k]==='string'?a[k].localeCompare(b[k]):a[k]-b[k])||a.rank-b.rank);
      for(const h of thead.cells)if(h.dataset.key===k)h.setAttribute('aria-sort',d===1?'ascending':'descending');else h.removeAttribute('aria-sort');
      mobileSort.value=k+':'+d;sortLabel.textContent=labels[keys.indexOf(k)]+(d===1?' ↑':' ↓');body.replaceChildren();
      for(const r of sorted){
        const tr=body.insertRow();for(const key of keys){
          const td=tr.insertCell();td.dataset.key=key;
          if(key==='name'){
            const exp=make('button',phone?'rank-mobile-name':'rank-desktop-name',companyLabel(r.name));
            exp.type='button';exp.title=r.name;td.append(exp);
            if(!phone){exp.onclick=()=>openRoles(r);continue;}
            exp.setAttribute('aria-expanded','false');
            const details=make('div','rank-mobile-facts');details.hidden=true;
            details.append(make('span','',kind(r.kind)+' · '+labels[4]+' '+r.mean+' · '+labels[5]+' '+r.median));
            const visit=make('button','rank-visit',t('View roles','查看职位'));visit.type='button';visit.onclick=()=>openRoles(r);details.append(visit);
            exp.onclick=()=>{details.hidden=!details.hidden;exp.setAttribute('aria-expanded',String(!details.hidden));};
            td.append(details);
          }else{
            if(key==='total'){
             const wrap=make('div','rank-value-wrap'),bar=make('span','rank-value-bar'),ink=make('i','');bar.setAttribute('aria-hidden','true');ink.style.width=(r.total/records[0].total*100)+'%';bar.append(ink);wrap.append(bar,make('b','rank-value',String(r.total)));td.append(wrap);
            }else td.textContent=key==='kind'?kind(r[key]):String(r[key]);
          }
        }
      }
    };
    fill();
    const switchView=()=>{
      const isTable=(host.dataset.preferredView||(phone?'table':'chart'))==='table';
      host.dataset.view=isTable?'table':'chart';
      table.hidden=!isTable;stage.hidden=isTable;mobileSort.hidden=!isTable;
      for(const b of viewControls){const on=(b.dataset.rankView==='table')===isTable;b.setAttribute('aria-pressed',String(on));b.classList.toggle('chart-view',!on);}
      document.getElementById('top50Legend').hidden=isTable;
      const deck=document.getElementById('top50ScopeDek');if(deck)deck.textContent=mode==='all'?t('Ranked by active roles across all three markets.','按三地有效职位数排名。'):t('Ranked by active roles in '+({CN:'Mainland China',HK:'Hong Kong',SG:'Singapore'}[mode])+'.','按'+({CN:'中国大陆',HK:'香港',SG:'新加坡'}[mode])+'有效职位数排名。');
      if(deck){
        deck.dataset.sourceLanguage='';
        if(!isTable)deck.textContent+=t(' The dashed line marks equal mean and median age.','虚线表示平均与中位天数相等。');
        else if(phone)deck.textContent+=t(' Tap a name for listing ages and jobs.','轻触机构名查看在架天数与职位。');
      }
      host.classList.toggle('tabular',isTable);
    };
    const choose=view=>{host.dataset.preferredView=view;switchView();};
    for(const b of viewControls)b.onclick=()=>choose(b.dataset.rankView);
    full.onclick=()=>choose('table');
    host.append(table);switchView();
    host.dataset.layout = MARK;
    if (!refreshAfterFonts && document.fonts?.status === 'loading') {
      refreshAfterFonts = true;
      document.fonts.ready.then(() => {
        if (lastRender) render(lastRender.rows, lastRender.mode, { quiet: true });
      });
    }
    // A width-only re-layout keeps the field in place: no second entrance.
    if (opts.quiet) host.querySelectorAll('.bubble-row').forEach((row) => { row.style.animation = 'none'; });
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

  g.addEventListener('languagechangeui',()=>{if(lastRender)render(lastRender.rows,lastRender.mode,{quiet:true});});
  const safeRender = (rows, mode) => {
    if(g.AuthGuest||document.documentElement.dataset.authState==='guest')return;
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
