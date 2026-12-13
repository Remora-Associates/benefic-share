// Benefic graphic templates (M7). Each: MG.tpl(name, (el, g, c) => ({ seek(t) })), t = seconds since the graphic's on.
// g: { id, kind, template, variant, layout, panel, dur, items: [{ text, t }], count, title, eyebrow, sub, region, params }
// Only design tokens (CSS vars) for colours and fonts: check-page fails anything else.
// Text that is not spoken on purpose (index badges) is made with h(..., text, true) so the number check skips it.
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const px = (v) => `${Math.round(v)}px`;
  const out = (g, t) => 1 - ease.inout(prog(t, g.dur - 0.26, 0.26));   // exit
  const at = (it) => Math.max(0, it.t - 0.12);                           // an item lands 0.12 s before its word

  // ---- word: one big word (hero). variants: slam (default), tag (price-tag shape) ----
  MG.tpl('word', (el, g, c) => {
    const it = g.items[0];
    el.style.textAlign = 'center';
    const box = h('div', 'word-box', el);
    const w = h('div', 'word', box, it.text);
    const bar = h('div', 'word-bar', box);
    const tag = g.variant === 'tag';
    if (tag) { box.classList.add('pricetag'); h('i', 'hole', box); }
    MG.fit(w, (tag ? 150 : 250) * c.u, g.region.w * (tag ? 0.72 : 0.96));
    return {
      seek(t) {
        const p = prog(t, at(it), tag ? 0.34 : 0.26), e = out(g, t);
        const sc = tag ? mix(0.6, 1, ease.back(p)) : mix(1.55, 1, ease.out5(p));
        box.style.opacity = clamp(p * 3) * e;
        box.style.transform = `scale(${(sc * mix(0.94, 1, e)).toFixed(4)}) rotate(${tag ? mix(-14, -5, ease.back(p)) : 0}deg)`;
        bar.style.transform = `scaleX(${ease.out3(prog(t, at(it) + 0.14, 0.3)).toFixed(4)})`;
      },
    };
  });

  // ---- tag: a label pill (eyebrow + text [+ sub]) that wipes in. variants: name ----
  MG.tpl('tag', (el, g, c) => {
    const pill = h('div', 'tag', el);
    h('i', 'tag-dot', pill);
    const col = h('div', 'tag-col', pill);
    if (g.eyebrow) h('div', 'eyebrow', col, g.eyebrow);
    const main = h('div', 'tag-main', col, g.items[0].text);
    const sub = g.sub ? h('div', 'tag-sub', col, g.sub) : null;
    MG.fit(main, (g.variant === 'name' ? 74 : 66) * c.u, g.region.w - 140 * c.u);
    const it = g.items[0];
    return {
      seek(t) {
        const p = ease.out5(prog(t, at(it), 0.42)), e = out(g, t);
        pill.style.clipPath = `inset(0 ${((1 - p) * 100).toFixed(2)}% 0 0 round ${px(22 * c.u)})`;
        pill.style.transform = `translateX(${px(mix(-40, 0, p) * c.u)})`;
        pill.style.opacity = e;
        if (sub) { const q = ease.out3(prog(t, at(it) + 0.3, 0.3)); sub.style.opacity = q; sub.style.transform = `translateY(${px((1 - q) * 14 * c.u)})`; }
      },
    };
  });

  // ---- cards: a count or a list, one card per item landing on its word. variants: columns ----
  MG.tpl('cards', (el, g, c) => {
    const wrap = h('div', `cards${g.panel ? ' in-panel' : ''}`, el);
    let head = null, num = null;
    if (g.count || g.title) {
      head = h('div', 'cards-head', wrap);
      if (g.count) num = h('div', 'cards-num', head, String(g.count));
      if (g.title) h('div', 'cards-title', head, g.title);
    }
    const list = h('div', `cards-list${g.variant === 'columns' ? ' cols' : ''}`, wrap);
    const cards = g.items.map((it, i) => {
      const card = h('div', 'card', list);
      h('div', 'card-badge', card, String(i + 1), true);
      const tx = h('div', 'card-text', card, it.text);
      MG.fit(tx, (g.panel ? 64 : 56) * c.u, (g.variant === 'columns' ? g.region.w / g.items.length - 120 * c.u : g.region.w - 180 * c.u), 999, 30);
      return { card, it };
    });
    return {
      seek(t) {
        const e = out(g, t);
        wrap.style.opacity = e;
        if (head) { const p = ease.out3(prog(t, 0, 0.35)); head.style.opacity = p; head.style.transform = `translateY(${px((1 - p) * 20 * c.u)})`; }
        if (num) num.style.transform = `scale(${mix(1.4, 1, ease.out5(prog(t, 0, 0.3))).toFixed(4)})`;
        for (const { card, it } of cards) {
          const p = prog(t, at(it), 0.34);
          card.style.opacity = clamp(p * 2.5);
          card.style.transform = `translateY(${px((1 - ease.back(p)) * 46 * c.u)}) scale(${mix(0.95, 1, ease.out3(p)).toFixed(4)})`;
        }
      },
    };
  });

  // ---- chapter (M30): on a held pause, the picture dims, a dark card holds the chapter title typed at ~22 letters/s ----
  MG.tpl('chapter', (el, g, c) => {
    const W = g.region.w, H = g.region.h, wide = W > H;
    const dim = h('div', 'ch-dim', el);
    Object.assign(dim.style, { position: 'absolute', left: '0', top: '0', width: px(W), height: px(H) });
    const cw = W * (wide ? 0.885 : 0.88), chh = H * (wide ? 0.84 : 0.4);
    const card = h('div', 'ch-card', el);
    Object.assign(card.style, { position: 'absolute', left: px((W - cw) / 2), top: px((H - chh) / 2), width: px(cw), height: px(chh) });
    const eb = h('div', 'ch-eyebrow', card, g.eyebrow || '', true);
    const tl = h('div', 'ch-title', card);
    const full = String(g.title || g.items[0].text);
    const txt = h('span', 'ch-text', tl, full); const caret = h('span', 'ch-caret', tl);
    MG.fit(tl, (wide ? 104 : 96) * c.u, cw - 160 * c.u, chh - 200 * c.u, 40);
    tl.style.height = px(tl.offsetHeight);   // the finished title's height, kept while it types (the card doesn't shift)
    const T0 = 0.18, rate = 22, tEnd = T0 + full.length / rate;
    return {
      holdT: Math.min(g.dur - 0.05, Math.max(0.4, tEnd + 0.05)),
      seek(t) {
        const inP = ease.out3(prog(t, 0, 0.14)), outP = 1 - prog(t, g.dur - 0.08, 0.08);
        dim.style.opacity = (0.72 * inP * outP).toFixed(3);
        card.style.opacity = (inP * outP).toFixed(3);
        card.style.transform = `scale(${mix(0.97, 1, inP).toFixed(4)})`;
        eb.style.opacity = ease.out3(prog(t, 0.05, 0.2)).toFixed(3);
        const n = Math.max(0, Math.min(full.length, Math.floor((t - T0) * rate)));
        txt.textContent = full.slice(0, n);
        caret.style.opacity = t < tEnd ? '1' : (Math.floor((t - tEnd) / 0.45) % 2 ? '0' : '1');
      },
    };
  });

  // ---- brand: a wordmark card ("ALTA · furniture") ----
  MG.tpl('brand', (el, g, c) => {
    const [main, ...rest] = g.items[0].text.split(/\s*[·|]\s*/);
    const card = h('div', 'brand', el);
    const m = h('div', 'brand-main', card, main);
    const line = h('div', 'brand-line', card);
    const s = rest.length || g.sub ? h('div', 'brand-sub', card, rest.join(' · ') || g.sub) : null;
    MG.fit(m, 120 * c.u, g.region.w * 0.8);
    const it = g.items[0];
    return {
      seek(t) {
        const p = ease.out5(prog(t, at(it), 0.45)), e = out(g, t);
        card.style.opacity = clamp(p * 2) * e;
        m.style.letterSpacing = `${mix(0.5, 0.14, p).toFixed(3)}em`;
        line.style.transform = `scaleX(${ease.out3(prog(t, at(it) + 0.15, 0.4)).toFixed(4)})`;
        if (s) s.style.opacity = ease.out3(prog(t, at(it) + 0.3, 0.3));
      },
    };
  });

  // ---- stat: a big first item, then chips for the rest on their words ----
  MG.tpl('stat', (el, g, c) => {
    const box = h('div', 'stat', el);
    const big = h('div', 'stat-big', box, g.items[0].text);
    MG.fit(big, 170 * c.u, g.region.w * 0.9);
    const chips = h('div', 'stat-chips', box);
    const rest = g.items.slice(1).map((it) => ({ it, e: h('div', 'chip', chips, it.text) }));
    return {
      seek(t) {
        const e = out(g, t), p = prog(t, at(g.items[0]), 0.3);
        box.style.opacity = e;
        big.style.opacity = clamp(p * 3);
        big.style.transform = `translateY(${px((1 - ease.out5(p)) * 40 * c.u)})`;
        for (const r of rest) { const q = prog(t, at(r.it), 0.3); r.e.style.opacity = clamp(q * 3); r.e.style.transform = `scale(${mix(0.7, 1, ease.back(q)).toFixed(4)})`; }
      },
    };
  });

  // ---- steps: a diagram of steps joined by a line that draws to each step on its word ----
  MG.tpl('steps', (el, g, c) => {
    const box = h('div', `steps${g.panel ? ' in-panel' : ''}`, el);
    if (g.title) h('div', 'steps-title', box, g.title);
    const rail = h('div', 'steps-rail', box);
    const fill = h('div', 'steps-fill', rail);
    const nodes = g.items.map((it, i) => {
      const row = h('div', 'step', box);
      const dot = h('div', 'step-dot', row, String(i + 1), true);
      const tx = h('div', 'step-text', row, it.text);
      MG.fit(tx, (g.panel ? 62 : 52) * c.u, g.region.w - 220 * c.u, 999, 30);
      return { row, dot, it };
    });
    let ys = null;
    return {
      seek(t) {
        if (!ys) {   // rail from the first dot centre to the last
          const b0 = box.getBoundingClientRect();
          ys = nodes.map((n) => { const r = n.dot.getBoundingClientRect(); return (r.top + r.height / 2 - b0.top) / (g.placed?.scale || 1); });
          const left = (nodes[0].dot.offsetLeft + nodes[0].dot.offsetWidth / 2);
          Object.assign(rail.style, { top: px(ys[0]), height: px(ys[ys.length - 1] - ys[0]), left: px(left - 3 * c.u) });
        }
        box.style.opacity = out(g, t) * ease.out3(prog(t, 0, 0.25));
        let reach = 0;
        nodes.forEach((n, i) => {
          const p = prog(t, at(n.it), 0.3);
          n.row.style.opacity = clamp(p * 3) * 0.25 + (p > 0 ? 0.75 : 0);
          n.dot.style.transform = `scale(${mix(0.4, 1, ease.back(p)).toFixed(4)})`;
          n.row.querySelector('.step-text').style.transform = `translateX(${px((1 - ease.out5(p)) * 30 * c.u)})`;
          if (i > 0) { const q = ease.inout(prog(t, at(n.it) - 0.3, 0.3)); reach = Math.max(reach, (i - 1 + q) / (nodes.length - 1)); }
        });
        fill.style.transform = `scaleY(${reach.toFixed(4)})`;
      },
    };
  });

  // ---- cta: a call to action pill that pulses, a sub line, an arrow ----
  MG.tpl('cta', (el, g, c) => {
    el.style.textAlign = 'center';
    const box = h('div', 'cta', el);
    const pill = h('div', 'cta-pill', box, g.items[0].text);
    MG.fit(pill, 84 * c.u, g.region.w * 0.9);
    const sub = g.items[1] ? h('div', 'cta-sub', box, g.items[1].text) : null;
    const arrow = h('div', 'cta-arrow', box);
    return {
      seek(t) {
        const e = out(g, t), p = prog(t, at(g.items[0]), 0.36);
        box.style.opacity = e;
        const pulse = 1 + 0.03 * Math.sin(Math.max(0, t - at(g.items[0]) - 0.4) * Math.PI * 2 * 1.1) * (p >= 1 ? 1 : 0);
        pill.style.opacity = clamp(p * 3);
        pill.style.transform = `scale(${(mix(0.6, 1, ease.back(p)) * pulse).toFixed(4)})`;
        if (sub) { const q = prog(t, at(g.items[1]), 0.3); sub.style.opacity = q; sub.style.transform = `translateY(${px((1 - ease.out3(q)) * 18 * c.u)})`; }
        arrow.style.opacity = ease.out3(prog(t, at(g.items[0]) + 0.3, 0.3));
        arrow.style.transform = `translateY(${px(Math.abs(Math.sin(t * Math.PI * 1.6)) * 14 * c.u)}) rotate(45deg)`;
      },
    };
  });

  // ---- hook (M22): the opening hook block, 2 lines, on screen from frame 1 (claude-shorts HookOverlay / the pack's hook block:
  // white blocks, first line 84 px, second 80 px at 1080 wide); no entrance, so frame 1 already reads; a short exit ----
  MG.tpl('hook', (el, g, c) => {
    el.style.textAlign = 'center'; el.style.width = px(g.region.w);
    const box = h('div', `hook${g.variant && g.variant !== 'block' ? ` hook-${g.variant}` : ''}`, el);   // M29 variants: accent, glass, serif
    const P = g.params || {}, sz = (i) => (+P.size > 0 ? +P.size : i ? 80 : 84);   // M31 (tiktok-style boxed hook): params.size = both lines (75), params.bracket = a line 40 % smaller in inverted colours
    const lines = g.items.slice(0, 2).map((it, i) => { const l = h('div', 'hook-line', box, it.text); MG.fit(l, sz(i) * c.u, g.region.w * 0.94); return l; });
    if (P.bracket) { const l = h('div', 'hook-line hook-bracket', box, String(P.bracket)); MG.fit(l, Math.max(30, sz(1) * 0.6) * c.u, g.region.w * 0.94); lines.push(l); }
    return {
      seek(t) {
        const e = out(g, t);
        box.style.opacity = e;
        box.style.transform = `translateY(${px((1 - e) * -18 * c.u)})`;
        lines.forEach((l, i) => { l.style.transform = `scale(${mix(0.96, 1, e).toFixed(4)})`; void i; });
      },
    };
  });

  // ======== M24 graphics library: shared helpers + entrances ========
  // MG.m24: number parsing / formatting for the data templates (presets/default/templates/chart-*.js, funnel …), a content box
  // (a panel's padded area, or a backed card for an overlay), SVG elements, a string seed, and the line/area chart both
  // chart-line.js and chart-area.js draw. MG.entrance: g.params.entrance = 'blur' | 'scatter' on ANY text template (built-in or
  // library; GSAP blocks and 3D are left alone): the checked text is split into words / letters that blur in, or fly in from
  // seeded offsets, as their item is said; once landed the styles are cleared, so the hold frame (what check-page and placement
  // measure) is the template's own. Without params.entrance nothing changes.
  const NS = 'http://www.w3.org/2000/svg';
  const f2 = (v) => (+v).toFixed(2);
  const M = (MG.m24 = { out, at, f2 });
  M.seed = (s) => { let x = 2166136261; for (const ch of String(s)) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; } return x; };
  /** MG.fit for any element: caps its width at maxW first (a stretched block is otherwise always "too wide"), and never goes
   *  under `min` (check-page's readable size), so text stays readable and wraps instead. */
  M.fit = (e, size, maxW, maxH = Infinity, min = 30) => {
    e.style.maxWidth = `${Math.floor(maxW)}px`;
    let s = size * MG.ts(e); e.style.fontSize = `${f2(s)}px`;
    while ((e.scrollWidth > maxW + 0.5 || e.scrollHeight > maxH + 0.5) && s > min) { s = Math.max(min, s * 0.94); e.style.fontSize = `${f2(s)}px`; }
    return s;
  };
  M.svg = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v)); if (parent) parent.appendChild(e); return e; };
  const NUM_RE = /([$€£]?)(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s?)(%|[kKmMbB](?![\p{L}])|x(?![\p{L}]))?/gu;
  /** Every number in a text: { pre, value, dec, comma, sp, suf, i, len } ("$1,200" → pre $, value 1200, comma). */
  M.nums = (text) => [...String(text).matchAll(NUM_RE)].map((m) => ({ pre: m[1] || '', value: parseFloat(m[2].replace(/,/g, '')), dec: (m[2].split('.')[1] || '').length, comma: m[2].includes(','), sp: m[4] ? m[3] : '', suf: m[4] || '', i: m.index, len: m[0].length }));
  /** The words of a text without its numbers ("Instagram 40%" → "Instagram"). */
  M.label = (text, ns = M.nums(text)) => { let s = String(text); for (const n of [...ns].reverse()) s = s.slice(0, n.i) + ' ' + s.slice(n.i + n.len); return s.replace(/\s+/g, ' ').replace(/^[\s:–—-]+|[\s:–—-]+$/g, '').trim(); };
  /** A value written like the number it came from (decimals, thousands commas, prefix, suffix). */
  M.fmt = (v, n) => {
    if (!n) return String(Math.round(v));
    const [a, b] = Math.abs(v).toFixed(n.dec).split('.');
    return `${v < 0 ? '-' : ''}${n.pre}${n.comma ? a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : a}${b ? `.${b}` : ''}${n.sp}${n.suf}`;
  };
  /** One { label, n, value, t } per item that holds a number (the item's last number); a single item with several numbers
   *  gives one point per number. params.labels replaces the labels. */
  M.points = (g, spacing = 0.35) => {
    const P = g.params || {};
    let pts = g.items.map((it) => { const ns = M.nums(it.text), n = ns[ns.length - 1]; return n ? { label: M.label(it.text, [n]), n, value: n.value, t: at(it), text: it.text } : null; }).filter(Boolean);
    if (pts.length < 2 && g.items.length) { const ns = M.nums(g.items[0].text); if (ns.length >= 2) pts = ns.map((n, i) => ({ label: '', n, value: n.value, t: at(g.items[0]) + i * spacing, text: g.items[0].text })); }
    if (Array.isArray(P.labels)) pts.forEach((p, i) => { if (P.labels[i] != null) p.label = String(P.labels[i]); });
    return pts;
  };
  /** The drawing area: a panel's padded area, or (overlay) a card as wide as the region, `aspect` = width / height.
   *  → { root, box (draw into it), w, h (box size) } */
  M.box = (el, g, c, { aspect = 1.5, cls = '', pad = 34, backed = true, h: fixedH = null } = {}) => {
    if (g.panel) {
      const root = h('div', `m24 m24-in-panel ${cls}`, el);
      return { root, box: root, w: root.clientWidth || g.region.w, h: root.clientHeight || g.region.h };
    }
    const w = g.region.w, hh = Math.round(fixedH != null ? fixedH + 2 * (backed ? pad * c.u : 0) : Math.min(w / aspect, Math.max(g.region.h, (g.safe ? g.safe.h : g.region.h) * 0.62)));
    const root = h('div', `m24 ${backed ? 'm24-backed ' : ''}${cls}`, el);
    Object.assign(root.style, { width: px(w), height: px(hh) });
    const p = backed ? pad * c.u : 0, box = h('div', 'm24-inner', root);
    Object.assign(box.style, { left: px(p), top: px(p), width: px(w - 2 * p), height: px(hh - 2 * p) });
    return { root, box, w: w - 2 * p, h: hh - 2 * p };
  };

  // ---- the line / area chart (chart-line.js, chart-area.js): the line draws itself point by point as each value is said,
  // a dot rides the front with the value counting along, the last value lands in a pill ----
  M.lineChart = (el, g, c, area) => {
    const P = g.params || {}, u = c.u, pts = M.points(g);
    const B = M.box(el, g, c, { aspect: 1.45, cls: `m24-chart${area ? ' m24-area' : ''}` }), root = B.box;
    if (!pts.length) { h('div', 'm24-title', root, g.items[0]?.text || ''); return { seek(t) { B.root.style.opacity = out(g, t); } }; }
    let top = 0;
    if (g.title) { const ti = h('div', 'm24-title', root, g.title); M.fit(ti, 62 * u, B.w, 999, 34 * u); top = ti.offsetHeight + 10 * u; }
    const svg = M.svg('svg', { class: 'm24-svg', width: f2(B.w), height: f2(B.h), viewBox: `0 0 ${f2(B.w)} ${f2(B.h)}` }, root);
    const hasLab = pts.some((p) => p.label), n = pts.length;
    const x0 = 40 * u, x1 = B.w - 40 * u, y0 = top + 130 * u, y1 = B.h - (hasLab ? 66 : 14) * u;
    const vals = pts.map((p) => p.value), vmin = P.min != null ? +P.min : Math.min(0, ...vals), vmax = P.max != null ? +P.max : Math.max(...vals) + (Math.max(...vals) - vmin) * 0.06 || 1;
    const X = (i) => (n > 1 ? x0 + (i / (n - 1)) * (x1 - x0) : (x0 + x1) / 2), Y = (v) => y1 - ((v - vmin) / (vmax - vmin || 1)) * (y1 - y0);
    const xy = pts.map((p, i) => [X(i), Y(p.value)]);
    const grid = M.svg('g', { class: 'm24-grid' }, svg);
    for (let k = 1; k <= 3; k++) { const y = y1 - (k / 3) * (y1 - y0); M.svg('line', { x1: f2(x0), x2: f2(x1), y1: f2(y), y2: f2(y), class: 'm24-gl', 'stroke-width': f2(2 * u), 'stroke-dasharray': `${f2(6 * u)} ${f2(12 * u)}` }, grid); }
    M.svg('line', { x1: f2(x0 - 12 * u), x2: f2(x1 + 12 * u), y1: f2(y1), y2: f2(y1), class: 'm24-base', 'stroke-width': f2(4 * u) }, grid);
    const uid = `m24${M.seed(`${g.id}|${area ? 'a' : 'l'}`)}`;
    let clip = null;
    if (area) {
      const defs = M.svg('defs', {}, svg), lg = M.svg('linearGradient', { id: `${uid}g`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      M.svg('stop', { offset: '0%', class: 'm24-stop0' }, lg); M.svg('stop', { offset: '100%', class: 'm24-stop1' }, lg);
      clip = M.svg('rect', { x: 0, y: 0, width: 0, height: f2(B.h) }, M.svg('clipPath', { id: `${uid}c` }, defs));
      M.svg('path', { d: `M ${f2(xy[0][0])} ${f2(y1)} ${xy.map((q) => `L ${f2(q[0])} ${f2(q[1])}`).join(' ')} L ${f2(xy[n - 1][0])} ${f2(y1)} Z`, fill: `url(#${uid}g)`, 'clip-path': `url(#${uid}c)` }, svg);
    }
    const lens = xy.map((q, i) => (i ? Math.hypot(q[0] - xy[i - 1][0], q[1] - xy[i - 1][1]) : 0)), cum = lens.map((_, i) => lens.slice(0, i + 1).reduce((a, b) => a + b, 0)), L = cum[n - 1] || 1;
    const line = M.svg('path', { d: `M ${xy.map((q) => `${f2(q[0])} ${f2(q[1])}`).join(' L ')}`, class: 'm24-line', 'stroke-width': f2(9 * u), 'stroke-dasharray': f2(L + 2) }, svg);
    const dots = xy.map((q) => M.svg('circle', { cx: f2(q[0]), cy: f2(q[1]), r: 0, class: 'm24-pt', 'stroke-width': f2(5 * u) }, svg));
    const halo = M.svg('circle', { cx: f2(xy[0][0]), cy: f2(xy[0][1]), r: f2(30 * u), class: 'm24-halo' }, svg);
    const front = M.svg('circle', { cx: f2(xy[0][0]), cy: f2(xy[0][1]), r: f2(15 * u), class: 'm24-front' }, svg);
    // segment windows: point i is reached on its word; a segment draws over up to 0.7 s before that, never before the last one ends
    const win = [{ s: pts[0].t, e: pts[0].t }];
    for (let i = 1; i < n; i++) { const s = Math.max(win[i - 1].e, pts[i].t - Math.min(0.7, Math.max(0.25, pts[i].t - pts[i - 1].t))); win.push({ s, e: Math.max(pts[i].t, s + 0.12) }); }
    const showAll = P.values !== 'end' && n <= 7;
    const labs = pts.map((p, i) => {
      if (!showAll || i === n - 1) return null;
      const v = h('div', 'm24-val', root, M.fmt(p.value, p.n)); M.fit(v, 40 * u, Math.max(60 * u, (x1 - x0) / Math.max(1, n - 1) * 0.9), 999, 30 * u);
      const left = Math.min(B.w - v.offsetWidth, Math.max(0, xy[i][0] - v.offsetWidth / 2));
      Object.assign(v.style, { left: px(left), top: px(xy[i][1] - 24 * u - v.offsetHeight) });
      return v;
    });
    const xls = pts.map((p, i) => {
      if (!p.label) return null;
      const e = h('div', 'm24-xl', root, p.label); M.fit(e, 40 * u, n > 1 ? ((x1 - x0) / (n - 1)) * 0.95 : B.w, 999, 30 * u);
      Object.assign(e.style, { left: px(Math.min(B.w - e.offsetWidth, Math.max(0, xy[i][0] - e.offsetWidth / 2))), top: px(y1 + 14 * u) });
      return e;
    });
    const last = pts[n - 1], pill = h('div', 'm24-pill', root, M.fmt(last.value, last.n));
    M.fit(pill, 58 * u, B.w * 0.6, 999, 34 * u);
    const pw = pill.offsetWidth, ph = pill.offsetHeight;
    return {
      holdT: Math.min(g.dur - 0.3, win[n - 1].e + 0.3),
      seek(t) {
        B.root.style.opacity = out(g, t);
        grid.style.opacity = ease.out3(prog(t, 0, 0.3));
        let drawn = 0, fx = xy[0][0], fy = xy[0][1], fv = pts[0].value, fi = 0;
        for (let i = 1; i < n; i++) {
          const s = ease.inout(prog(t, win[i].s, win[i].e - win[i].s));
          if (s <= 0) break;
          drawn = cum[i - 1] + s * lens[i]; fx = mix(xy[i - 1][0], xy[i][0], s); fy = mix(xy[i - 1][1], xy[i][1], s); fv = mix(pts[i - 1].value, pts[i].value, s); fi = i;
        }
        const on = ease.out3(prog(t, pts[0].t - 0.1, 0.25));
        line.style.strokeDashoffset = f2(L + 2 - drawn);
        line.style.opacity = on > 0 ? 1 : 0;
        if (clip) clip.setAttribute('width', f2(fx + 1));
        for (const k of [front, halo]) { k.setAttribute('cx', f2(fx)); k.setAttribute('cy', f2(fy)); k.style.opacity = f2(on); }
        halo.setAttribute('r', f2(30 * u * (1 + 0.12 * Math.sin(Math.max(0, t - pts[0].t) * 5))));
        dots.forEach((d, i) => d.setAttribute('r', f2(10 * u * Math.max(0, ease.back(prog(t, win[i].e - 0.05, 0.3))))));
        labs.forEach((v, i) => { if (!v) return; const q = prog(t, win[i].e, 0.25); v.style.opacity = f2(q); v.style.transform = `translateY(${f2((1 - ease.out3(q)) * 12 * u)}px)`; });
        xls.forEach((e) => { if (e) e.style.opacity = f2(ease.out3(prog(t, 0.05, 0.3))); });
        pill.textContent = M.fmt(fv, pts[fi].n);
        const pl = Math.min(B.w - pw, Math.max(0, fx - pw / 2)), above = fy - 34 * u - ph >= 0;
        pill.style.opacity = f2(on);
        pill.style.transform = `translate(${f2(pl)}px, ${f2(above ? fy - 34 * u - ph : fy + 34 * u)}px)`;
      },
    };
  };

  // ---- entrances (params.entrance) ----
  MG.entrance = (el, g, c, kind) => {
    const leafs = [...el.querySelectorAll('[data-text="1"]')].filter((e) => !e.children.length && e.textContent.trim());
    const items = g.items || [], low = (s) => String(s).trim().toLowerCase();
    const split = (T) => {
      const txt = T.e.textContent, letters = kind === 'scatter' && txt.replace(/\s/g, '').length <= 28;
      T.e.textContent = ''; T.units = [];
      const span = (cls, parent, text) => { const s = document.createElement('span'); s.className = cls; if (text != null) s.textContent = text; parent.appendChild(s); return s; };
      for (const part of txt.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { T.e.appendChild(document.createTextNode(part)); continue; }
        if (letters) { const w = span('m24-w', T.e); for (const ch of part) T.units.push(span('m24-u', w, ch)); } else T.units.push(span('m24-u', T.e, part));
      }
      const r = MG.rng(M.seed(`${g.id}|${txt}`));
      T.fly = T.units.map(() => { const a = r() * Math.PI * 2, d = 1.4 + r() * 1.6; return { dx: Math.cos(a) * d * 1.3, dy: Math.sin(a) * d, rot: (r() * 2 - 1) * 55, sc: 0.45 + r() * 1.1 }; });
    };
    const T = leafs.map((e) => {
      const tx = low(e.textContent), it = items.find((x) => low(x.text) === tx) || items.find((x) => tx.includes(low(x.text)) || low(x.text).includes(tx));
      const o = { e, land: it ? at(it) : items[0] ? at(items[0]) : 0 }; split(o); return o;
    });
    const D = kind === 'blur' ? 0.45 : 0.55, stepOf = (n) => Math.min(kind === 'blur' ? 0.07 : 0.03, (kind === 'blur' ? 0.4 : 0.35) / Math.max(1, n));
    return {
      end: Math.max(0, ...T.map((o) => o.land + Math.max(0, o.units.length - 1) * stepOf(o.units.length) + D)),
      seek(t) {
        for (const o of T) {
          if (o.units.length && !o.e.contains(o.units[0])) split(o);   // the template rewrote the text (a count-up): split again
          const n = o.units.length, step = stepOf(n);
          o.units.forEach((s, k) => {
            const p = prog(t, o.land + k * step, D);
            if (p >= 1) { if (s.hasAttribute('style')) s.removeAttribute('style'); return; }
            if (kind === 'blur') { const e = ease.out3(p); s.style.cssText = `opacity:${f2(clamp(p * 1.6))};filter:blur(${f2((1 - e) * 0.32)}em);transform:translateY(${f2((1 - e) * 0.16)}em) scale(${f2(mix(1.14, 1, e))})`; }
            else { const e = ease.out5(p), f = o.fly[k]; s.style.cssText = `opacity:${f2(clamp(p * 2.5))};transform:translate(${f2((1 - e) * f.dx)}em,${f2((1 - e) * f.dy)}em) rotate(${f2((1 - e) * f.rot)}deg) scale(${f2(mix(f.sc, 1, ease.back(p)))})`; }
          });
        }
      },
    };
  };
  const withEntrance = (fn) => (el, g, c) => {
    const inst = fn(el, g, c), kind = g.params && g.params.entrance;
    if (!/^(blur|scatter)$/.test(kind || '') || el.querySelector('.hf-host, canvas.g3d')) return inst;
    const ent = MG.entrance(el, g, c, kind), s0 = inst.seek.bind(inst);
    inst.seek = (t) => { s0(t); ent.seek(t); };
    // hold (what placement and check-page measure) only once every word has landed
    const hold0 = inst.holdT != null ? inst.holdT : Math.min(g.dur - 0.3, Math.max(0.5, ...g.items.map((i) => i.t + 0.45)));
    inst.holdT = Math.min(g.dur - 0.05, Math.max(hold0, ent.end + 0.05));
    return inst;
  };
  for (const [k, fn] of Object.entries(MG.templates)) MG.templates[k] = withEntrance(fn);
  const tpl0 = MG.tpl; MG.tpl = (name, fn) => tpl0(name, withEntrance(fn));
})();
