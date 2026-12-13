// Benefic board core (M30 piece 7). Shared, unchanged, by the graphics page (boards.js draws from it) and Node
// (engine/lib/cardkit.mjs sizes the board for the layout tester and checks the items): one set of numbers, so the board the
// tester measured is the board that renders. Sizes are px at 1080 on the short side (the page multiplies by --u).
//   variants: top5 (numbered ranking, 5→1 or 1→5) · list (numbered list, names blank until said) · tier (S–F rows) ·
//             tchart (two columns) · ifthen (a grid filled cell by cell) · rapid (M31: a fast numbered list, every number from
//             the start, each name hard-pops on its word, no card; a 9:16 example card beside it swaps on each item; two columns
//             at 20+ items; an item with slot "cta" is the ending: the card turns into a blurred "full list" document and a
//             comment-box pill types that item's word, the keyword)
// An item: { text, t (s after on), vt? (verdict: when it shrinks into its slot), slot?, image? }.
(function (G) {
  const VARIANTS = ['top5', 'list', 'tier', 'tchart', 'ifthen', 'rapid'];
  const TIERS = ['S', 'A', 'B', 'C', 'D', 'F'];
  const PAD = 24, GAP = 10, TITLE = 72;
  const low = (s) => String(s == null ? '' : s).trim().toLowerCase();
  const isCta = (it) => low(it && it.slot) === 'cta';   // rapid: the ending item (the keyword), not a row

  /** Which slot each item goes to. → { slots: [...], errors: [...] }. top5/list: a rank 1..rows; tier: a tier index;
   *  tchart: a column 0/1; ifthen: { r, c } in reading order. */
  function assign(V, items, o = {}) {
    const n = items.length, errors = [], slots = [];
    if (V === 'rapid') {   // M31: rows in spoken order (or slot = a number), the cta item takes no row
      const L = items.filter((it) => !isCta(it)), rows = Math.max(L.length, +o.rows || 0);
      let j = 0;
      items.forEach((it) => {
        if (isCta(it)) { slots.push(null); return; }
        j++;
        let r = it.slot != null && it.slot !== '' ? parseInt(it.slot, 10) : j;
        if (!(r >= 1 && r <= rows)) { errors.push(`"${it.text}": number ${it.slot} is not 1-${rows}`); r = Math.min(rows, Math.max(1, r || 1)); }
        slots.push(r);
      });
      const seen = {};
      slots.forEach((r, k) => { if (r == null) return; if (seen[r] != null) errors.push(`number ${r} is given twice ("${items[seen[r]].text}" and "${items[k].text}")`); seen[r] = k; });
      if (items.filter(isCta).length > 1) errors.push('only one item can be the ending (slot "cta")');
      return { slots, errors, rows };
    }
    if (V === 'top5' || V === 'list') {
      const rows = Math.max(n, +o.rows || 0, V === 'top5' ? Math.min(5, Math.max(n, 3)) : n);
      items.forEach((it, k) => {
        let r = it.slot != null && it.slot !== '' ? parseInt(it.slot, 10) : (V === 'top5' && o.order !== 'up' ? n - k : k + 1);
        if (!(r >= 1 && r <= rows)) { errors.push(`"${it.text}": rank ${it.slot} is not 1-${rows}`); r = Math.min(rows, Math.max(1, r || 1)); }
        slots.push(r);
      });
      const seen = {};
      slots.forEach((r, k) => { if (seen[r] != null) errors.push(`rank ${r} is given twice ("${items[seen[r]].text}" and "${items[k].text}")`); seen[r] = k; });
      return { slots, errors, rows };
    }
    if (V === 'tier') {
      const T = (o.tiers && o.tiers.length ? o.tiers : TIERS).map(String);
      items.forEach((it) => {
        const k = T.findIndex((x) => low(x) === low(it.slot));
        if (k < 0) errors.push(`"${it.text}": tier "${it.slot == null ? '' : it.slot}" is not one of ${T.join(' ')}`);
        slots.push(Math.max(0, k));
      });
      return { slots, errors, tiers: T };
    }
    if (V === 'tchart') {
      const C = (o.columns && o.columns.length ? o.columns : ['Yes', 'No']).slice(0, 2).map(String);
      items.forEach((it, k) => {
        const s = low(it.slot);
        let c = s === '' ? k % 2 : s === '0' || s === 'left' || s === low(C[0]) ? 0 : s === '1' || s === 'right' || s === low(C[1]) ? 1 : -1;
        if (c < 0) { errors.push(`"${it.text}": column "${it.slot}" is not left/right or ${C.join('/')}`); c = k % 2; }
        slots.push(c);
      });
      return { slots, errors, columns: C };
    }
    if (V === 'ifthen') {
      const cols = Math.min(4, Math.max(2, +o.cols || 2));
      items.forEach((it, k) => slots.push({ r: Math.floor(k / cols), c: k % cols }));
      return { slots, errors, cols };
    }
    return { slots: items.map(() => 0), errors: [`board "${V}" is not one of ${VARIANTS.join(', ')}`] };
  }

  const R = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
  /** The whole board at 1080 px: { w, h, labelPx, card: {w,h}, title, rows/heads/cells (static parts), slots: [{ box, thumb, label }] }. */
  function geometry(V, items, o = {}) {
    const A = assign(V, items, o), n = items.length, hasImg = items.some((it) => it.image);
    const top = PAD + (o.title ? TITLE : 0);
    const out = { variant: V, w: 760, h: 400, labelPx: 44, title: o.title ? R(PAD, PAD, 0, TITLE - 8) : null, rows: [], heads: [], cells: [], slots: [], assign: A };
    if (V === 'top5' || V === 'list') {
      const rowH = V === 'top5' ? 96 : 84, w = V === 'top5' ? 760 : 720, bs = V === 'top5' ? 64 : 56;
      out.w = w; out.labelPx = V === 'top5' ? 48 : 46;
      const rowsN = A.rows;
      for (let k = 0; k < rowsN; k++) {
        const y = top + k * (rowH + GAP), box = R(PAD, y, w - 2 * PAD, rowH);
        out.rows.push({ rank: k + 1, box, badge: R(box.x + 12, y + (rowH - bs) / 2, bs, bs) });
      }
      out.h = top + rowsN * rowH + (rowsN - 1) * GAP + PAD;
      items.forEach((it, k) => {
        const row = out.rows[A.slots[k] - 1], b = row.box, x0 = row.badge.x + row.badge.w + 18;
        const th = hasImg ? R(x0, b.y + 8, ((rowH - 16) * 16) / 9, rowH - 16) : null;
        const lx = th ? th.x + th.w + 18 : x0;
        out.slots.push({ box: b, thumb: it.image ? th : null, label: R(lx, b.y + 8, b.x + b.w - 16 - lx, rowH - 16) });
      });
    } else if (V === 'rapid') {
      // one column beside a 9:16 example card; 20+ items: two columns (rows pre-sized so numbers never move), the card below
      const rowsN = A.rows, two = rowsN >= 20 || +o.cols === 2, per = two ? Math.ceil(rowsN / 2) : rowsN;
      const rowH = two ? 44 : rowsN <= 6 ? 76 : rowsN <= 10 ? 62 : 50, gap = two ? 6 : 8;
      out.labelPx = two ? 30 : Math.max(32, Math.round(rowH * 0.5));
      const RB = per * rowH + (per - 1) * gap;
      let listW, card;
      if (two) {
        listW = 1000 - 2 * PAD; out.w = 1000;
        const cw = 250, ch = Math.round((cw * 16) / 9);
        card = R((out.w - cw) / 2, top + RB + 18, cw, ch);
        out.h = card.y + card.h + PAD;
      } else {
        listW = 470;
        const cw = Math.max(170, Math.min(320, Math.round((RB * 9) / 16))), ch = Math.round((cw * 16) / 9);
        out.w = PAD + listW + 20 + cw + PAD;
        card = R(PAD + listW + 20, top + Math.max(0, (RB - ch) / 2), cw, ch);
        out.h = top + Math.max(RB, ch) + PAD;
      }
      const colW = two ? (listW - 16) / 2 : listW, bs = rowH - 16;
      for (let k = 0; k < rowsN; k++) {
        const c = two && k >= per ? 1 : 0, kk = c ? k - per : k, y = top + kk * (rowH + gap), box = R(PAD + c * (colW + 16), y, colW, rowH);
        out.rows.push({ rank: k + 1, box, badge: R(box.x + 8, y + 8, bs, bs) });
      }
      items.forEach((it, k) => {
        if (A.slots[k] == null) { out.slots.push(null); return; }
        const b = out.rows[A.slots[k] - 1].box, lx = b.x + 8 + bs + 14;
        out.slots.push({ box: b, thumb: null, label: R(lx, b.y + 4, b.x + b.w - 10 - lx, rowH - 8) });
      });
      out.example = card;
      // the ending: the "full list" document (over the whole board above the pill) and the comment-box pill
      const pillH = two ? 92 : 84;
      out.pill = R(PAD, out.h - PAD - pillH, out.w - 2 * PAD, pillH);
      out.doc = R(PAD, top, out.w - 2 * PAD, out.pill.y - 14 - top);
    } else if (V === 'tier') {
      const T = A.tiers, rowH = 84, w = 860, per = Math.max(3, ...T.map((_, i) => A.slots.filter((s) => s === i).length));
      out.w = w; out.labelPx = 44;
      const x0 = PAD + rowH + 12, cw = (w - PAD - x0 - (per - 1) * 8) / per;
      T.forEach((name, i) => { const y = top + i * (rowH + 8); out.rows.push({ tier: name, i, box: R(PAD, y, w - 2 * PAD, rowH), badge: R(PAD, y, rowH, rowH) }); });
      out.h = top + T.length * rowH + (T.length - 1) * 8 + PAD;
      const used = T.map(() => 0);
      items.forEach((it, k) => {
        const i = A.slots[k], j = used[i]++, row = out.rows[i], box = R(x0 + j * (cw + 8), row.box.y + 7, cw, rowH - 14);
        const th = it.image ? R(box.x + 4, box.y + 4, ((box.h - 8) * 16) / 9, box.h - 8) : null;
        const lx = th ? th.x + th.w + 10 : box.x + 10;
        out.slots.push({ box, thumb: th, label: R(lx, box.y, box.x + box.w - 10 - lx, box.h) });
      });
    } else if (V === 'tchart') {
      const C = A.columns, w = 860, headH = 92, rowH = items.some((it) => String(it.text).length > 20) ? 100 : 80, m = Math.max(2, ...[0, 1].map((c) => A.slots.filter((s) => s === c).length));
      const cw = (w - 2 * PAD - GAP) / 2;
      out.w = w; out.labelPx = 46;
      C.forEach((name, c) => out.heads.push({ text: name, c, box: R(PAD + c * (cw + GAP), top, cw, headH - 12) }));
      out.h = top + headH + m * rowH + (m - 1) * 6 + PAD;
      out.rule = R(PAD, top + headH - 8, w - 2 * PAD, 4);
      out.divider = R(w / 2 - 2, top + headH, 4, m * rowH + (m - 1) * 6);
      const used = [0, 0];
      items.forEach((it, k) => {
        const c = A.slots[k], j = used[c]++, box = R(PAD + c * (cw + GAP), top + headH + j * (rowH + 6), cw, rowH);
        const th = it.image ? R(box.x + 8, box.y + 6, ((rowH - 12) * 16) / 9, rowH - 12) : null;
        const lx = th ? th.x + th.w + 14 : box.x + 16;
        out.slots.push({ box, thumb: th, label: R(lx, box.y + 4, box.x + box.w - 12 - lx, rowH - 8) });
      });
    } else if (V === 'ifthen') {
      const cols = A.cols, rowsN = Math.max(1, Math.ceil(n / cols)), w = 860, headH = o.columns && o.columns.length ? 64 : 0, rowH = 124;
      const cw = (w - 2 * PAD - (cols - 1) * GAP) / cols;
      out.w = w; out.labelPx = 44;
      if (headH) for (let c = 0; c < cols; c++) out.heads.push({ text: String(o.columns[c] == null ? '' : o.columns[c]), c, box: R(PAD + c * (cw + GAP), top, cw, headH - 8) });
      for (let r = 0; r < rowsN; r++) for (let c = 0; c < cols; c++) out.cells.push({ r, c, box: R(PAD + c * (cw + GAP), top + headH + r * (rowH + GAP), cw, rowH) });
      out.h = top + headH + rowsN * rowH + (rowsN - 1) * GAP + PAD;
      items.forEach((it, k) => {
        const s = A.slots[k], box = out.cells.find((x) => x.r === s.r && x.c === s.c).box;
        const th = it.image ? R(box.x + 10, box.y + 10, ((box.h - 20) * 16) / 9 * 0.6, (box.h - 20) * 0.6) : null;
        out.slots.push({ box, thumb: th, label: R(box.x + 14, box.y + 8, box.w - 28, box.h - 16) });
      });
    }
    if (out.title) out.title.w = out.w - 2 * PAD;
    // the item card that pops on the name: 16:9 with a picture, a wide text card without; always inside the board
    if (V === 'rapid') { out.card = out.example; return out; }
    let cw = hasImg ? Math.min(560, out.w - 40) : Math.min(620, out.w - 40), ch = hasImg ? (cw * 9) / 16 : 190;
    if (ch > out.h - 40) { const k = (out.h - 40) / ch; ch *= k; if (hasImg) cw *= k; }
    out.card = R((out.w - cw) / 2, (out.h - ch) / 2, cw, ch);
    return out;
  }

  /** When each item pops (pt) and shrinks into its slot (vt), in seconds after the graphic's on. The pop starts 0.06 s
   *  before the name; the shrink runs on the verdict word (vt) when it is at least 0.5 s after the name, else at the name
   *  + 0.8 s (top5 / tier / tchart) or + 0.55 s (list / ifthen); it always ends before the next item pops. */
  const SHRINK = 0.42;
  function times(V, items, dur) {
    if (V === 'rapid') return items.map((it, k) => {   // M31: hard pop on the word, no card to shrink (show = time to the next name)
      const t = +it.t || 0, nx = items.slice(k + 1).find((x) => !isCta(x));
      const show = isCta(it) ? 1 : (nx ? +nx.t : dur - 0.35) - t;
      return { pt: t, t, vt: t, land: t, show: +show.toFixed(3), short: show < 0.5, cta: isCta(it) };
    });
    const slow = V === 'top5' || V === 'tier' || V === 'tchart';
    return items.map((it, k) => {
      const t = +it.t || 0, nx = items[k + 1] ? +items[k + 1].t : Infinity;
      let vt = it.vt != null && it.vt >= t + 0.5 ? +it.vt : t + (slow ? 0.8 : 0.55);
      const cap = Math.min(nx - 0.06 - SHRINK, dur - 0.35 - SHRINK);
      const short = vt > cap;
      if (short) vt = Math.max(t + 0.25, cap);
      return { pt: Math.max(0, t - 0.06), t, vt: +vt.toFixed(3), land: +(vt + SHRINK).toFixed(3), show: +(vt - t).toFixed(3), short };
    });
  }

  const BoardCore = { VARIANTS, TIERS, SHRINK, assign, geometry, times, isCta };
  G.BoardCore = BoardCore;
  if (typeof module !== 'undefined' && module.exports) module.exports = BoardCore;
})(typeof window !== 'undefined' ? window : globalThis);
