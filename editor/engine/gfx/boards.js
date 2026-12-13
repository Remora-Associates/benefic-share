// M30 piece 7: the board engine. One board (variant top5 | list | tier | tchart | ifthen; engine/gfx/board-core.js holds the
// geometry, shared with Node) is on screen from the graphic's on; each item card POPS large on its name (item t), then on its
// verdict (item vt, else name + 0.8 s) SHRINKS into its slot (0.42 s), its label is written beside it and the row flashes.
// Rebuilt from notes on the Edit Studio pack (top-five-ranking, ranking-format, this-versus-that, if-then grid, rapid-list):
// no pack code. Where the board sits is decided before rendering by the layout tester (engine/lib/cardkit.mjs: A safe zone →
// B bottom zone → C90 / C80 on the worst frame): g.board + g.placed. Only design tokens; seek(t) depends on t alone.
//   params: order "down" (5→1, default) | "up" · rows · tiers ["S","A",…] · columns ["Do","Don't"] · cols (ifthen, 2-4)
// M31: top5 badges take the style's medal tokens (--gold/--silver/--bronze, then --grey1/--grey2; M30 colours without them);
// tchart cards come up with a focus pull (blur → sharp 0.45 s); variant "rapid" (rapid-list) = buildRapid below.
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const BC = window.BoardCore;
  const px = (v) => `${Math.round(v)}px`;
  const f3 = (v) => (+v).toFixed(3);
  const place = (e, r, u) => Object.assign(e.style, { left: px(r.x * u), top: px(r.y * u), width: px(r.w * u), height: px(r.h * u) });

  // ---- M31 rapid list: numbers from the start, names hard-pop on their word, the example card swaps, the ending ----
  function buildRapid(el, g, u, its, G, T) {
    const root = h('div', 'bd bd-rapid', el);
    Object.assign(root.style, { width: px(G.w * u), height: px(G.h * u) });
    Object.assign(el.style, { width: px(G.w * u), height: px(G.h * u) });
    const stat = h('div', 'bd-static', root); Object.assign(stat.style, { position: 'absolute', inset: '0' });
    h('div', 'bd-panel', stat);
    if (G.title) { const ti = h('div', 'bd-title', stat, g.title); place(ti, G.title, u); MG.fit(ti, 52 * u, G.title.w * u, Infinity, 34 * u); }
    const list = h('div', 'bd-rlist', root); Object.assign(list.style, { position: 'absolute', inset: '0' });
    for (const row of G.rows) {
      const r = h('div', 'bd-row', list); place(r, row.box, u); row.flash = h('div', 'bd-flash', r);
      const b = h('div', 'bd-badge rn', list, String(row.rank), true); place(b, row.badge, u); b.style.fontSize = px(row.badge.h * 0.56 * u);
    }
    const ex = h('div', 'bd-ex', root); place(ex, G.example, u);
    const rows = [], cards = [];
    let cta = null;
    its.forEach((it, k) => {
      if (BC.isCta(it)) { cta = { it, T: T[k] }; return; }
      const S = G.slots[k], row = G.rows[G.assign.slots[k] - 1];
      const lab = h('div', 'bd-label', list, it.text); place(lab, S.label, u);
      MG.fit(lab, G.labelPx * u, S.label.w * u, Infinity, Math.min(G.labelPx, 32) * u);
      rows.push({ it, k, lab, flash: row.flash, T: T[k] });
      // this item's example card face: its picture (with the name on a bar) or its number + name on the accent
      const face = h('div', `bd-ex-face${it.image ? ' pic' : ''}`, ex);
      if (it.image) { const im = h('img', '', face); im.src = (MG.base || '') + it.image; }
      const num = h('div', 'bd-ex-num', face, String(row.rank), true); num.style.fontSize = px(G.example.w * 0.3 * u);
      const tx = h('div', 'bd-ex-text', face, it.text, true);
      const longest = Math.max(3, ...String(it.text).split(/\s+/).map((w) => w.length)), words = String(it.text).split(/\s+/).length;   // sized from the words (it wraps; the card may be hidden while building)
      tx.style.fontSize = px(Math.max(26, Math.min(G.example.w * 0.2, (G.example.w * 0.86) / (0.62 * longest), (G.example.h * 0.5) / (1.05 * Math.min(5, words)))) * u);
      cards.push({ t: +it.t, face, parts: [num, tx] });
    });
    // the ending parts
    let doc = null, pill = null, typed = null, send = null, caret = null, word = '';
    if (cta) {
      doc = h('div', 'bd-doc', root);
      const lines = h('div', 'bd-doc-lines', doc);
      for (let i = 0; i < 9; i++) { const l = h('div', 'bd-doc-line', lines); Object.assign(l.style, { top: `${8 + i * 10}%`, width: `${[86, 72, 80, 64, 78, 58, 82, 70, 48][i]}%` }); }
      pill = h('div', 'bd-pill', root); place(pill, G.pill, u);
      const av = h('div', 'bd-pill-av', pill); Object.assign(av.style, { width: px(G.pill.h * 0.62 * u), height: px(G.pill.h * 0.62 * u) });
      word = String(cta.it.text).replace(/[^\p{L}\p{N}'-]/gu, '').toUpperCase();
      typed = h('div', 'bd-pill-txt', pill, word); typed.style.fontSize = px(G.pill.h * 0.42 * u);
      caret = h('div', 'bd-pill-caret', pill); caret.style.height = px(G.pill.h * 0.44 * u);
      send = h('div', 'bd-pill-send', pill); Object.assign(send.style, { width: px(G.pill.h * 0.66 * u), height: px(G.pill.h * 0.66 * u) });
    }
    const lastT = Math.max(0, ...its.filter((x) => !BC.isCta(x)).map((x) => +x.t || 0));
    return {
      ready: Promise.resolve(),
      holdT: Math.min(g.dur - 0.28, cta ? Math.max(lastT + 0.3, cta.T.t - 0.3) : Infinity, lastT + 0.8),   // the full list (before the ending)
      seek(t) {
        const inP = ease.out3(prog(t, 0, 0.3)), outP = 1 - ease.inout(prog(t, g.dur - 0.24, 0.24));
        root.style.opacity = f3(inP * outP);
        stat.style.transform = `translateY(${f3((1 - inP) * 30 * u)}px)`;
        const c0 = cta ? cta.T.t : Infinity, eP = ease.inout(prog(t, c0, 0.4));
        for (const x of rows) {
          const on = t >= x.T.t;
          x.lab.style.display = on ? 'flex' : 'none';
          x.lab.style.transform = on ? `scale(${f3(mix(1.14, 1, ease.out3(prog(t, x.T.t, 0.12))))})` : 'none';
          const fp = prog(t, x.T.t, 0.3); x.flash.style.opacity = f3(fp > 0 && fp < 1 ? 0.4 * (1 - fp) : 0);
        }
        // the example card: the latest item's face, a hard swap on each name
        let cur = -1; cards.forEach((c, i) => { if (t >= c.t) cur = i; });
        cards.forEach((c, i) => { const d = i === cur ? 'block' : 'none'; c.face.style.display = d; for (const e of c.parts) e.style.display = d; });   // (the texts too: check-page reads each text's own display)
        ex.style.opacity = cur < 0 ? '0' : f3(1 - eP);
        ex.style.transform = cur >= 0 && t < cards[cur].t + 0.1 ? `scale(${f3(mix(1.06, 1, prog(t, cards[cur].t, 0.1)))})` : 'none';
        list.style.opacity = f3(mix(1, 0.4, eP));
        if (doc) {
          // the card grows into the "full list" document (blurred lines), then the comment pill rises and the keyword types
          const a = G.example, b = G.doc;
          place(doc, { x: mix(a.x, b.x, eP), y: mix(a.y, b.y, eP), w: mix(a.w, b.w, eP), h: mix(a.h, b.h, eP) }, u);
          doc.style.opacity = t >= c0 ? f3(clamp(prog(t, c0, 0.15))) : '0';
          doc.style.display = t >= c0 ? 'block' : 'none';
          const pp = ease.out3(prog(t, c0 + 0.5, 0.3));
          pill.style.display = t >= c0 + 0.5 ? 'flex' : 'none'; typed.style.display = t >= c0 + 0.5 ? 'block' : 'none';
          pill.style.opacity = f3(pp); pill.style.transform = `translateY(${f3((1 - pp) * 40 * u)}px)`;
          const n = Math.max(0, Math.min(word.length, Math.floor((t - c0 - 0.9) / 0.09) + 1));
          typed.style.clipPath = n >= word.length ? 'none' : `inset(0 ${f3(100 - (100 * n) / Math.max(1, word.length))}% 0 0)`;
          typed.style.width = 'auto';
          caret.style.opacity = t >= c0 + 0.8 && n < word.length ? '1' : '0';
          const done = c0 + 0.9 + 0.09 * word.length, sp = prog(t, done, 0.35);
          send.style.transform = `scale(${f3(sp > 0 && sp < 1 ? 1 + 0.18 * Math.sin(sp * Math.PI) : 1)})`;
        }
      },
      probe() {
        const r = (e) => { const b = e.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
        return { rows: rows.map((x) => ({ k: x.k, text: x.it.text, t: x.T.t, shown: x.lab.style.display !== 'none', label: r(x.lab) })), example: { op: +ex.style.opacity, face: cards.findIndex((c) => c.face.style.display === 'block') }, doc: doc ? { shown: doc.style.display !== 'none', box: r(doc) } : null, pill: pill ? { shown: pill.style.display !== 'none', clip: typed.style.clipPath, box: r(pill) } : null };
      },
    };
  }

  MG.tpl('board', (el, g, c) => {
    const u = c.u, P = g.params || {};
    const V = (g.board && g.board.variant) || g.variant || 'top5';
    const calm = P.calm ?? !!(c.design && c.design.calm);   // brand kits with design.calm: no overshoot pop, no blur, no head pulse
    const its = g.items.map((it, k) => ({ text: it.text, t: it.t, vt: it.vt, slot: it.slot ?? (P.slots || [])[k], image: it.image || (P.images || [])[k] || null }));
    const opt = { title: !!g.title, order: P.order, rows: P.rows, tiers: P.tiers, columns: P.columns, cols: P.cols };
    const G = BC.geometry(V, its, opt), T = BC.times(V, its, g.dur);
    if (V === 'rapid') return buildRapid(el, g, u, its, G, T);
    const root = h('div', `bd bd-${V}`, el);
    Object.assign(root.style, { width: px(G.w * u), height: px(G.h * u) });
    Object.assign(el.style, { width: px(G.w * u), height: px(G.h * u) });
    const stat = h('div', 'bd-static', root); Object.assign(stat.style, { position: 'absolute', inset: '0' });
    h('div', 'bd-panel', stat);
    if (G.title) { const ti = h('div', 'bd-title', stat, g.title); place(ti, G.title, u); MG.fit(ti, 52 * u, G.title.w * u, Infinity, 34 * u); }
    const imgs = [];
    const pic = (parent, src) => { const im = h('img', '', parent); im.src = (MG.base || '') + src; imgs.push(new Promise((r) => { im.onload = im.onerror = r; })); return im; };
    // ---- the board's own parts (on screen from the start: the open loop) ----
    const flashOf = [];   // per item: the element that flashes when it lands
    if (V === 'top5' || V === 'list') {
      for (const row of G.rows) {
        const r = h('div', 'bd-row', stat); place(r, row.box, u);
        row.flash = h('div', 'bd-flash', r);
        const b = h('div', `bd-badge ${V === 'top5' ? (row.rank <= 3 ? `r${row.rank}` : `rn r${row.rank}`) : 'rn'}`, stat, String(row.rank), true);
        place(b, row.badge, u); b.style.fontSize = px(row.badge.h * 0.56 * u);
      }
      its.forEach((_, k) => flashOf.push(G.rows[G.assign.slots[k] - 1].flash));
    } else if (V === 'tier') {
      for (const row of G.rows) {
        const r = h('div', 'bd-row', stat); place(r, row.box, u);
        const b = h('div', `bd-tier t${Math.min(5, row.i)}`, stat, row.tier); place(b, row.badge, u); b.style.fontSize = px(row.badge.h * 0.6 * u);
      }
    } else if (V === 'tchart') {
      G.heads.forEach((hd) => { const e = h('div', `bd-head c${hd.c}`, stat, hd.text); place(e, hd.box, u); MG.fit(e, 62 * u, hd.box.w * u, Infinity, 36 * u); hd.el = e; });
      const ru = h('div', 'bd-rule', stat); place(ru, G.rule, u);
      const dv = h('div', 'bd-divider', stat); place(dv, G.divider, u);
    } else if (V === 'ifthen') {
      G.heads.forEach((hd) => { const e = h('div', 'bd-head', stat, hd.text); place(e, hd.box, u); MG.fit(e, 44 * u, hd.box.w * u, Infinity, 32 * u); });
      for (const cell of G.cells) {
        const e = h('div', `bd-cell c${cell.c % 4}`, stat); place(e, cell.box, u);
        cell.el = e; cell.fill = h('div', 'bd-cfill', e); cell.fill.style.opacity = '0.18';
      }
    }
    const pointer = V === 'ifthen' ? h('div', 'bd-pointer', root) : null;
    // ---- per item: the slot's label (+ thumbnail, chip) and the card that pops ----
    const cards = its.map((it, k) => {
      const S = G.slots[k];
      let chip = null;
      if (V === 'tier' || V === 'tchart') { chip = h('div', 'bd-chip', root); place(chip, S.box, u); chip.style.opacity = '0'; }
      const flash = V === 'tier' || V === 'tchart' ? h('div', 'bd-flash', chip) : V === 'ifthen' ? null : flashOf[k];
      const thumb = S.thumb ? h('div', 'bd-thumb', root) : null;
      if (thumb) { place(thumb, S.thumb, u); pic(thumb, it.image); thumb.style.opacity = '0'; }
      const lab = h('div', `bd-label${V === 'ifthen' ? ' in-cell' : ''}`, root, it.text);
      place(lab, S.label, u);
      if (V === 'ifthen') lab.classList.add('on-light');
      MG.fit(lab, G.labelPx * u, S.label.w * u, V === 'ifthen' ? S.label.h * u : Infinity, Math.min(G.labelPx, 34) * u);
      if (V === 'ifthen' && lab.scrollHeight > S.label.h * u + 1) lab.style.fontSize = px(30 * u);
      // still too wide at the smallest size: wrap onto two lines inside the slot instead of being cut off (a long column item)
      if (V !== 'ifthen' && lab.scrollWidth > S.label.w * u + 1) { Object.assign(lab.style, { whiteSpace: 'normal', lineHeight: '1.02' }); MG.fit(lab, G.labelPx * u, S.label.w * u, S.label.h * u, 34 * u); }
      // the card: a 16:9 picture with the name under it, or the name on an accent card
      const card = h('div', `bd-card${it.image ? '' : ' txt'}`, root);
      place(card, G.card, u);
      let ctext;
      if (it.image) {
        pic(card, it.image);
        const bar = h('div', 'bd-card-bar', card); bar.style.height = px(G.card.h * 0.22 * u);
        ctext = h('div', 'bd-card-text', bar, it.text); MG.fit(ctext, G.card.h * 0.13 * u, G.card.w * 0.9 * u, Infinity, 30 * u);
      } else { ctext = h('div', 'bd-card-text', card, it.text); MG.fit(ctext, Math.min(96, G.card.h * 0.46) * u, G.card.w * 0.88 * u, Infinity, 36 * u); }
      const tgt = S.thumb || S.label;
      const sc = it.image ? S.thumb.w / G.card.w : Math.min(S.label.w / G.card.w, S.label.h / G.card.h);
      const dx = (tgt.x + tgt.w / 2) - (G.card.x + G.card.w / 2), dy = (tgt.y + tgt.h / 2) - (G.card.y + G.card.h / 2);
      return { it, k, S, T: T[k], chip, flash, thumb, lab, card, ctext, sc, dx, dy, cell: V === 'ifthen' ? G.cells.find((x) => x.r === G.assign.slots[k].r && x.c === G.assign.slots[k].c) : null };
    });
    const last = Math.max(0.5, ...T.map((x) => x.land + 0.45));
    // the card is drawn from its own top-left corner (transform-origin 0 0): pop = scale about its centre, shrink = move + scale to the slot
    const cardTf = (x, s, mx, my) => { const cw = G.card.w * u, ch = G.card.h * u; return `translate(${f3(mx * u + (cw * (1 - s)) / 2)}px, ${f3(my * u + (ch * (1 - s)) / 2)}px) scale(${f3(s)})`; };
    return {
      ready: Promise.all(imgs),
      holdT: Math.min(g.dur - 0.28, last),   // the hold is before the exit fade (the last 0.24 s)
      seek(t) {
        const inP = ease.out3(prog(t, 0, 0.3)), outP = 1 - ease.inout(prog(t, g.dur - 0.24, 0.24));
        root.style.opacity = f3(inP * outP);
        stat.style.transform = `translateY(${f3((1 - inP) * 30 * u)}px)`;
        let ptr = null;
        for (const x of cards) {
          const { pt, vt, land } = x.T;
          const popped = t >= pt, landed = t >= land;
          // card
          let cs = 0, op = 0, mx = 0, my = 0;
          if (popped && !landed) {
            if (t < vt) { const p = prog(t, pt, calm ? 0.26 : 0.2); cs = calm ? mix(0.94, 1, ease.out3(p)) : mix(0.55, 1, ease.back(p)); op = clamp(p * (calm ? 3 : 5)); }
            else { const q = ease.inout(prog(t, vt, BC.SHRINK)); cs = mix(1, x.sc, q); mx = x.dx * q; my = x.dy * q; op = x.it.image ? 1 : 1 - clamp((q - 0.6) / 0.4); }
          }
          const vis = popped && !landed && op > 0;
          x.card.style.display = vis ? (x.it.image ? 'block' : 'flex') : 'none'; x.ctext.style.display = vis ? 'block' : 'none';   // explicit values ('' re-orders the inline style)
          // every property is always written (never cleared): the inline style must not depend on the seek history
          x.card.style.opacity = vis ? f3(op) : '0'; x.card.style.transform = vis ? cardTf(x, cs, mx, my) : 'none';
          if (V === 'tchart') x.card.style.filter = !calm && vis && t < pt + 0.45 ? `blur(${f3((1 - ease.out3(prog(t, pt, 0.45))) * 14 * u)}px)` : 'none';   // M31 focus pull x.ctext.style.opacity = vis ? f3(t < vt ? 1 : 1 - clamp(prog(t, vt, 0.18))) : '0';
          // landed: the thumbnail stays, the label is written beside it, the row / chip / cell flashes
          if (x.thumb) x.thumb.style.opacity = landed ? '1' : '0';
          if (x.chip) { x.chip.style.opacity = f3(clamp(prog(t, vt + 0.2, 0.22))); }
          const lp = ease.out3(prog(t, land - 0.12, 0.3));
          x.lab.style.display = t >= land - 0.12 ? 'flex' : 'none';
          x.lab.style.clipPath = lp < 1 ? `inset(-10% ${f3((1 - lp) * 100)}% -10% 0)` : 'none';
          if (x.flash) { const fp = prog(t, land - 0.05, 0.45); x.flash.style.opacity = f3(fp > 0 && fp < 1 ? 0.38 * Math.sin(fp * Math.PI) : 0); }
          if (x.cell) x.cell.fill.style.opacity = f3(mix(0.18, 1, ease.out3(prog(t, land - 0.25, 0.25))));
          if (V === 'tchart' && !calm) { const hd = G.heads[G.assign.slots[x.k]]; if (hd && t >= land - 0.05 && t < land + 0.4) hd.pulse = Math.sin(prog(t, land - 0.05, 0.45) * Math.PI); }
          if (V === 'ifthen' && t >= vt - 0.3) ptr = x;
        }
        if (V === 'tchart') for (const hd of G.heads) { hd.el.style.transform = hd.pulse ? `scale(${f3(1 + 0.08 * hd.pulse)})` : 'none'; hd.pulse = 0; }
        if (pointer) {
          if (!ptr) { place(pointer, cards[0].S.box, u); pointer.style.opacity = '0'; }
          else {
            const k = ptr.k, prev = k ? cards[k - 1] : null, q = prev ? ease.inout(prog(t, ptr.T.vt - 0.3, 0.3)) : 1;
            const a = prev ? prev.S.box : ptr.S.box, b = ptr.S.box, pad = 6;
            place(pointer, { x: mix(a.x, b.x, q) - pad, y: mix(a.y, b.y, q) - pad, w: mix(a.w, b.w, q) + 2 * pad, h: mix(a.h, b.h, q) + 2 * pad }, u);
            pointer.style.opacity = f3(prev ? 1 : clamp(prog(t, ptr.T.vt - 0.3, 0.15)));
          }
        }
      },
      /** For tests: each item's card and slot boxes (screen px) and what is showing. */
      probe() {
        return cards.map((x) => {
          const r = (e) => { const b = e.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
          return { k: x.k, text: x.it.text, pt: x.T.pt, vt: x.T.vt, land: x.T.land, card: x.card.style.display === 'none' ? null : { ...r(x.card), op: +x.card.style.opacity }, thumb: x.thumb ? { ...r(x.thumb), op: +x.thumb.style.opacity } : null, label: x.lab.style.display === 'none' ? null : r(x.lab), slot: r(x.thumb || x.lab), clip: x.lab.style.clipPath === 'none' ? '' : x.lab.style.clipPath };
        });
      },
    };
  });
})();
