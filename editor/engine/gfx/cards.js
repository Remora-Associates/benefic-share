// M30 piece 6: the full-screen card kit. Each card fills the frame (a "fullscreen" beat, layout full) and every word lands on
// its spoken word (the item's t; typecard words on their own word times, item.wt). Rebuilt from notes on the Edit Studio pack
// (seven-phase kit, line-by-line, cinematic-type, word-swap): no pack code. Only design tokens; seek(t) depends on t alone.
//   flip       one word at a time on a flat card; the colour holds 2-3 s then FLIPS to its inverse (params.flip, default 2.5 s);
//              tone by meaning: params.tone / item.tone "struggle" (white ↔ black) or "win" (accent ↔ white); item.style
//              bold | it | thinit | big. Keep a run ≤ 6 s.
//   statement  a dark card, words in groups sized L 150 / M 118 / S 88 (item.size), the key word in the accent (item.key or
//              params.key = the word)
//   caps       a two-line caps stack, line 2 in the accent
//   payoff     the payoff word on an accent block (the last item); earlier items = a small set-up line
//   typecard   an accent card, a serif italic headline + sans lines building word by word in place
//   paper      a light paper card: the line, then the object (item 2: its picture item.image, or the word on a disc) arrives
//              and the line shrinks up out of its way (the morph)
//   spotlight  the logo spotlight: the logo (M25: the brand / kit logo, or params.logo) swings in from 165 % and 35°, a pale
//              circle behind it, set-up / payoff / small line on their words. variants: classic ring ripple dark orbit card iris handoff
//   uicard     a grey canvas, a white UI card tilting in, its lines arriving on their words
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const px = (v) => `${Math.round(v)}px`;
  const f3 = (v) => (+v).toFixed(3);
  const at = (it) => Math.max(0, (it ? it.t : 0) - 0.06);   // a word starts 0.06 s before it is said: it is up as it is heard
  const hold = (g, extra = 0.4) => Math.min(g.dur - 0.05, Math.max(0.5, ...g.items.map((it) => at(it) + extra), ...g.items.flatMap((it) => (it.wt || []).map((x) => x + 0.25))));

  /** The full-frame base: the card fills the region (the whole frame), content goes inside the safe area. */
  function frame(el, g, c, bgCls) {
    const W = g.region.w, H = g.region.h, S = g.safe, R = g.region;
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: px(W), height: px(H), overflow: 'hidden' });
    const bg = h('div', `k-bg ${bgCls || ''}`, el);
    const sx = S.x - R.x, sy = S.y - R.y;
    return { W, H, bg, S: { x: sx, y: sy, w: S.w, h: S.h }, wide: W > H, u: c.u };
  }
  /** A line of text fitted to a width (never under 40 px at 1080: it is a full-screen card). */
  const fitLine = (e, size, maxW, u, min = 40) => MG.fit(e, size, maxW, Infinity, min * u);

  // ======== flip cards ========
  MG.tpl('flip', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-paper'), u = F.u, P = g.params || {};
    const every = Math.min(3, Math.max(2, +P.flip || 2.5));
    let side = 0, last = 0;
    const sides = g.items.map((it, k) => { if (k && it.t - last >= every) { side ^= 1; last = it.t; } return side; });
    const scheme = (tone, s) => (tone === 'win' ? (s ? ['k-fill-ink', 'k-txt-accent'] : ['k-fill-accent', 'k-txt-ink']) : (s ? ['k-fill-paper', 'k-txt-ink'] : ['k-fill-ink', 'k-txt-paper']));
    const card = h('div', 'k-flip-card', el);
    const cy = F.wide ? 0.5 : 918 / 1920;
    const words = g.items.map((it, k) => {
      const st = it.style || null;
      const w = h('div', `k-word${st ? ` s-${st}` : ''}`, card, it.text);
      const ww = Math.round(F.S.w * 0.92);
      Object.assign(w.style, { left: px(F.S.x + (F.S.w - ww) / 2), right: 'auto', width: px(ww) });   // measured against its own box (whole pixels)
      fitLine(w, (st === 'big' ? 150 : 104) * u, ww, u);
      w.style.top = px(cy * F.H - w.offsetHeight / 2);
      return { w, it, k, sc: scheme(it.tone || P.tone || 'struggle', sides[k]) };
    });
    let cls = '';
    return {
      holdT: hold(g, 0.3),
      seek(t) {
        let cur = 0; words.forEach((x, k) => { if (t >= at(x.it)) cur = k; });
        // a flip (the card squashes shut and opens in the new colours) is centred 0.1 s before the word that changes side
        let sq = 1, show = cur;
        words.forEach((x, k) => {
          if (!k || sides[k] === sides[k - 1]) return;
          const mid = at(x.it) - 0.1, d = Math.abs(t - mid);
          if (d < 0.15) { sq = Math.min(sq, d / 0.15); if (t < mid) show = k - 1; else show = k; }
        });
        const want = words[show].sc.join(' ');
        if (want !== cls) { card.className = `k-flip-card ${words[show].sc[0]}`; cls = want; }
        card.style.transform = sq < 1 ? `scaleX(${f3(ease.inout(sq))})` : 'none';   // never '' then set again: the inline style order would depend on the seek history
        words.forEach((x, k) => {
          const on = k === cur;
          x.w.style.display = on ? 'block' : 'none';   // explicit values: '' would drop the property and re-add it later in another order
          if (!on) { x.w.style.opacity = '0'; x.w.style.transform = 'none'; x.w.className = 'k-word'; return; }   // no state left from an earlier seek
          const p = ease.out3(prog(t, at(x.it), 0.2));
          x.w.className = `k-word${x.it.style ? ` s-${x.it.style}` : ''} ${words[show].sc[1]}`;
          x.w.style.opacity = f3(clamp(p * 1.6));
          x.w.style.transform = `translateY(${f3((1 - p) * 26 * u)}px)`;
        });
      },
    };
  });

  // ======== statement card ========
  const SIZES = { L: 150, M: 118, S: 88 };
  MG.tpl('statement', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-paper'), u = F.u, P = g.params || {};
    const stack = h('div', 'k-stack', el);
    Object.assign(stack.style, { left: px(F.S.x), top: px(F.S.y), width: px(F.S.w), height: px(F.S.h), gap: px(14 * u) });
    const keyW = String(P.key || '').toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
    const lines = g.items.map((it, k) => {
      const size = SIZES[String(it.size || '').toUpperCase()] || (it.key ? 150 : it.text.split(/\s+/).length <= 2 ? 118 : 88);
      const line = h('div', 'k-line', stack);
      it.text.split(/\s+/).forEach((wd, j) => {
        if (j) line.appendChild(document.createTextNode(' '));
        const isKey = it.key === true || (keyW && wd.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '') === keyW) || (typeof it.key === 'string' && wd.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '') === it.key.toLowerCase());
        h('span', isKey ? 'k-key' : '', line, wd);
      });
      const s = fitLine(line, size * u, F.S.w * 0.94, u);
      return { line, it, s };
    });
    // all of it must fit the safe height: shrink every line by the same factor
    const tot = stack.scrollHeight;
    if (tot > F.S.h * 0.92) { const k = (F.S.h * 0.92) / tot; for (const L of lines) L.line.style.fontSize = px(Math.max(40 * u, L.s * k)); }
    return {
      holdT: hold(g, 0.35),
      seek(t) {
        for (const L of lines) {
          const p = prog(t, at(L.it), 0.22), e = ease.out3(p);
          L.line.style.opacity = f3(clamp(p * 2.2));
          L.line.style.transform = `translateY(${f3((1 - e) * 34 * u)}px) scale(${f3(mix(0.96, 1, e))})`;
        }
      },
    };
  });

  // ======== caps stack ========
  MG.tpl('caps', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-paper'), u = F.u;
    const stack = h('div', 'k-stack', el);
    Object.assign(stack.style, { left: px(F.S.x), top: px(F.S.y), width: px(F.S.w), height: px(F.S.h), gap: px(6 * u) });
    const lines = g.items.map((it, k) => { const e = h('div', `k-caps${k % 2 ? ' k-l2' : ''}`, stack, it.text); fitLine(e, (F.wide ? 170 : 150) * u, F.S.w * 0.94, u); return { e, it, k }; });
    return {
      holdT: hold(g, 0.35),
      seek(t) {
        for (const L of lines) {
          const p = ease.out5(prog(t, at(L.it), 0.3));
          L.e.style.clipPath = `inset(-10% ${f3((1 - p) * 100)}% -10% 0)`;
          L.e.style.transform = `translateX(${f3((1 - p) * -40 * u)}px)`;
        }
      },
    };
  });

  // ======== payoff block ========
  MG.tpl('payoff', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-paper'), u = F.u;
    const stack = h('div', 'k-stack', el);
    Object.assign(stack.style, { left: px(F.S.x), top: px(F.S.y), width: px(F.S.w), height: px(F.S.h), gap: px(34 * u) });
    const n = g.items.length, sets = g.items.slice(0, n - 1).map((it) => { const e = h('div', 'k-set', stack, it.text); fitLine(e, 64 * u, F.S.w * 0.9, u); return { e, it }; });
    const pit = g.items[n - 1], block = h('div', 'k-block', stack), word = h('div', 'k-pay', block, pit.text);
    // calm (params.calm, or design.calm from a brand kit): no tilt, no overshoot, normal case: a flat block that rises in
    const calm = (g.params || {}).calm ?? !!(c.design && c.design.calm);
    if (calm) Object.assign(word.style, { textTransform: 'none', letterSpacing: '-.01em', fontWeight: '800' });
    block.style.padding = `${px(22 * u)} ${px(54 * u)} ${px(28 * u)}`; block.style.borderRadius = px((calm ? 18 : 26) * u);
    fitLine(word, (F.wide ? 180 : calm ? 120 : 160) * u, F.S.w * 0.86, u);
    return {
      holdT: hold(g, 0.4),
      seek(t) {
        for (const s of sets) { const p = ease.out3(prog(t, at(s.it), 0.22)); s.e.style.opacity = f3(clamp(p * 2)); s.e.style.transform = `translateY(${f3((1 - p) * 20 * u)}px)`; }
        const p = prog(t, at(pit), calm ? 0.32 : 0.24);
        block.style.opacity = calm ? f3(clamp(p * 1.6)) : p > 0 ? '1' : '0';
        if (calm) { const e = ease.out3(p); block.style.transform = `translateY(${f3((1 - e) * 24 * u)}px) scale(${f3(mix(0.97, 1, e))})`; }
        else { const e = ease.back(p); block.style.transform = `scale(${f3(p > 0 ? mix(1.4, 1, e) : 1.4)}) rotate(${f3(mix(-7, -2, ease.out3(p)))}deg)`; }
      },
    };
  });

  // ======== type card (headline building word by word in place) ========
  MG.tpl('typecard', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-accent'), u = F.u;
    const box = h('div', 'k-tc', el);
    const mx = Math.round(F.S.w * 0.06);   // whole pixels: a box width rounded up would always look 'too wide' to MG.fit
    Object.assign(box.style, { left: px(F.S.x + mx), width: px(F.S.w - 2 * mx), gap: px(18 * u) });
    const ws = [];
    const lines = g.items.map((it, k) => {
      const line = h('div', `k-tc-line${k ? '' : ' k-head'}`, box);
      const parts = it.text.split(/\s+/).filter(Boolean);
      parts.forEach((wd, j) => {
        if (j) line.appendChild(document.createTextNode(' '));
        const s = h('span', 'k-tc-w', line, wd);
        const wt = it.wt && it.wt[j] != null ? it.wt[j] : it.t + j * 0.2;
        ws.push({ s, t: Math.max(0, wt - 0.04) });
      });
      line.style.width = px(F.S.w - 2 * mx);   // a block as wide as the card's text column: it wraps, and shrinks only past 2-3 lines
      MG.fit(line, (k ? 96 : 138) * u, F.S.w - 2 * mx, (k ? 3 : 2) * (k ? 96 : 138) * u * 1.12, 44 * u);
      return line;
    });
    void lines;
    box.style.top = px(F.S.y + (F.S.h - box.offsetHeight) / 2);
    return {
      holdT: Math.min(g.dur - 0.05, Math.max(0.5, ...ws.map((w) => w.t + 0.3))),
      seek(t) {
        for (const w of ws) {
          const p = prog(t, w.t, 0.16), e = ease.out3(p);
          w.s.style.opacity = f3(p > 0 ? e : 0);
          w.s.style.filter = p > 0 && p < 1 ? `blur(${f3((1 - e) * 8 * u)}px)` : 'none';
          w.s.style.transform = p < 1 ? `translateY(${f3((1 - e) * 14 * u)}px)` : 'none';
        }
      },
    };
  });

  // ======== paper card (a line, then the object arrives and the line shrinks up: the morph) ========
  MG.tpl('paper', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-ink'), u = F.u, P = g.params || {};
    const ghosts = [[-0.12, -0.06, 0.42], [0.78, 0.82, 0.46], [0.86, -0.08, 0.22]].map(([x, y, d]) => {
      const e = h('div', 'k-ghost', el); const D = d * Math.min(F.W, F.H) * (F.wide ? 0.9 : 1.6);
      Object.assign(e.style, { left: px(x * F.W), top: px(y * F.H), width: px(D), height: px(D), opacity: '0.16' }); return e;
    });
    void ghosts;
    const lineIt = g.items[0], objIt = g.items[1] || null;
    const line = h('div', 'k-paper-line', el, lineIt.text);
    Object.assign(line.style, { left: px(F.S.x), width: px(F.S.w) });
    line.style.whiteSpace = 'normal';
    MG.fit(line, (F.wide ? 112 : 104) * u, F.S.w, F.H * 0.22, 44 * u);
    const ly = (F.wide ? 0.44 : 0.46) * F.H - line.offsetHeight / 2;
    line.style.top = px(ly);
    const D = Math.min(F.wide ? 0.44 * F.H : 0.6 * F.W, F.wide ? 0.44 * F.H : 0.3 * F.H);
    const oy = (F.wide ? 0.6 : 0.6) * F.H - D / 2, ox = (F.W - D) / 2;
    const disc = h('div', 'k-disc', el); Object.assign(disc.style, { left: px(ox - D * 0.08), top: px(oy - D * 0.08), width: px(D * 1.16), height: px(D * 1.16) });
    const obj = h('div', 'k-obj', el); Object.assign(obj.style, { left: px(ox), top: px(oy), width: px(D), height: px(D), borderRadius: px(D * 0.14) });
    const img = objIt && (objIt.image || P.image) ? h('img', '', obj) : !objIt && P.image ? h('img', '', obj) : null;
    let ready = null;
    if (img) { img.src = (MG.base || '') + (objIt?.image || P.image); ready = new Promise((r) => { img.onload = img.onerror = r; }); }
    else if (objIt) { const w = h('div', 'k-obj-word', obj, objIt.text); MG.fit(w, 120 * u, D * 0.86, Infinity, 40 * u); obj.style.borderRadius = '50%'; }
    const tm = objIt ? at(objIt) : at(lineIt) + 0.9;
    const lift = (F.wide ? 0.26 : 0.2) * F.H;
    return {
      ready,
      holdT: Math.min(g.dur - 0.05, Math.max(0.6, tm + 0.6)),
      seek(t) {
        const a = ease.out3(prog(t, at(lineIt), 0.24));
        const m = ease.inout(prog(t, tm, 0.45));
        line.style.opacity = f3(clamp(a * 2));
        line.style.transform = `translateY(${f3((1 - a) * 24 * u - m * lift)}px) scale(${f3(mix(1, 0.6, m))})`;
        const o = prog(t, tm, 0.4), e = ease.back(o);
        const show = (objIt || P.image) ? o > 0 : false;
        obj.style.opacity = show ? f3(clamp(o * 3)) : '0';
        obj.style.transform = `scale(${f3(show ? mix(0.2, 1, e) : 0.2)})`;
        disc.style.opacity = show ? f3(clamp(o * 2) * 0.9) : '0';
        disc.style.transform = `scale(${f3(show ? mix(0.4, 1, ease.out3(o)) : 0.4)})`;
      },
    };
  });

  // ======== logo spotlight (8 variants) ========
  MG.tpl('spotlight', (el, g, c) => {
    const V = g.variant || 'classic', dark = V === 'dark';
    const F = frame(el, g, c, dark ? 'k-fill-paper' : 'k-fill-ink'), u = F.u, P = g.params || {};
    const drift = h('div', 'k-bg', el);   // the background layer drifts 100 → 106 %
    const cx = F.W / 2, cy = (F.wide ? 0.42 : 0.4) * F.H, CD = (F.wide ? 470 : 560) * u;
    const circ = (cls, x, y, d, op) => { const e = h('div', cls, drift); Object.assign(e.style, { left: px(x - d / 2), top: px(y - d / 2), width: px(d), height: px(d), opacity: String(op) }); return e; };
    const edge1 = circ('k-sp-circle', 0, F.H * 0.16, Math.min(F.W, F.H) * 0.62, dark ? 0.16 : 0.12);
    const edge2 = circ('k-sp-circle k-alt', F.W, F.H * (F.wide ? 0.92 : 0.86), Math.min(F.W, F.H) * 0.5, dark ? 0.14 : 0.22);
    void edge1; void edge2;
    const main = circ('k-sp-circle', cx, cy, CD, dark ? 0.32 : 0.24);
    const alt = V === 'handoff' ? circ('k-sp-circle k-alt', cx, cy, CD, 0) : null;
    if (dark) main.style.boxShadow = `0 0 ${px(140 * u)} ${px(40 * u)} var(--accent)`;
    let ringSvg = null, ringLen = 0;
    if (V === 'ring') {
      main.style.opacity = '0';
      const NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg'), r = CD / 2 - 6 * u;
      sv.setAttribute('width', String(Math.round(CD))); sv.setAttribute('height', String(Math.round(CD)));
      Object.assign(sv.style, { position: 'absolute', left: px(cx - CD / 2), top: px(cy - CD / 2), overflow: 'visible' });
      const ci = document.createElementNS(NS, 'circle'); ci.setAttribute('cx', f3(CD / 2)); ci.setAttribute('cy', f3(CD / 2)); ci.setAttribute('r', f3(r));
      ci.setAttribute('fill', 'none'); ci.setAttribute('stroke-width', f3(10 * u)); ci.style.stroke = 'var(--accent)'; ci.setAttribute('transform', `rotate(-90 ${f3(CD / 2)} ${f3(CD / 2)})`);
      ringLen = 2 * Math.PI * r; ci.setAttribute('stroke-dasharray', f3(ringLen));
      sv.appendChild(ci); drift.appendChild(sv); ringSvg = ci;
    }
    const ripples = V === 'ripple' ? [0, 1, 2].map(() => { const e = h('div', 'k-sp-ring', drift); Object.assign(e.style, { left: px(cx - CD / 2), top: px(cy - CD / 2), width: px(CD), height: px(CD), borderWidth: px(5 * u), opacity: '0' }); return e; }) : [];
    const dots = V === 'orbit' ? ['accent', 'accent2', 'muted'].map((tok) => { const e = h('div', 'k-sp-dot', el); const d = 34 * u; Object.assign(e.style, { width: px(d), height: px(d), background: `var(--${tok})` }); return e; }) : [];
    const LB = (F.wide ? 300 : 360) * u;
    const cardEl = V === 'card' ? h('div', 'k-sp-card', el) : null;
    if (cardEl) Object.assign(cardEl.style, { left: px(cx - LB * 0.78), top: px(cy - LB * 0.78), width: px(LB * 1.56), height: px(LB * 1.56) });
    const imgs = [];
    const logoBox = (src, fallback) => {
      const b = h('div', 'k-sp-logo', el); Object.assign(b.style, { left: px(cx - LB / 2), top: px(cy - LB / 2), width: px(LB), height: px(LB) });
      if (src) { const im = h('img', '', b); im.src = (MG.base || '') + src; imgs.push(new Promise((r) => { im.onload = im.onerror = r; })); }
      else { const m = h('div', 'k-sp-mark', b, fallback || ''); MG.fit(m, 120 * u, LB * 1.4, Infinity, 44 * u); }
      return b;
    };
    const logo1 = logoBox(g.logo || P.logo, P.brand || g.title || '');
    const logo2 = V === 'handoff' ? logoBox(g.logo2 || P.logo2 || g.logo || P.logo, P.brand2 || P.brand || g.title || '') : null;
    // the words: set-up (thin), payoff (bold), an optional small line low down
    const ty = [cy + CD / 2 + 70 * u, cy + CD / 2 + 150 * u];
    const texts = g.items.slice(0, 3).map((it, k) => {
      const e = h('div', `k-sp-text ${k === 0 && g.items.length > 1 ? 'k-thin' : k === 2 ? 'k-small' : 'k-bold'}`, el, it.text);   // set-up 64 thin, payoff 86 bold, small line 40 (the pack's 50 / 66 read small full-screen)
      Object.assign(e.style, { left: px(F.S.x), width: px(F.S.w) });
      fitLine(e, (k === 2 ? 40 : k === 0 && g.items.length > 1 ? 64 : 86) * u, F.S.w, u, k === 2 ? 34 : 40);
      const y = k === 2 ? Math.max((F.wide ? 0.86 : 1500 / 1920) * F.H, ty[1] + 130 * u) : (g.items.length > 1 ? ty[k] : ty[0] + 30 * u);   // the small line stays clear of the payoff
      e.style.top = px(Math.min(F.S.y + F.S.h - e.offsetHeight, y));
      return { e, it };
    });
    const t0 = Math.max(0.05, at(g.items[0]) - 0.25);
    const th = V === 'handoff' ? (g.items[1] ? at(g.items[1]) - 0.1 : g.dur * 0.5) : Infinity;
    const enter = (t, s) => { const p = prog(t, s, 0.75), e = ease.out5(p); return { op: clamp(p * 4), sc: mix(1.65, 1, e), rot: mix(35, 0, e), p }; };
    return {
      ready: Promise.all(imgs),
      holdT: Math.min(g.dur - 0.05, Math.max(t0 + 0.85, ...texts.map((x) => at(x.it) + 0.35), V === 'handoff' ? th + 0.9 : 0)),
      seek(t) {
        drift.style.transform = `scale(${f3(1 + 0.06 * clamp(t / Math.max(0.1, g.dur)))})`;
        const E = enter(t, t0);
        const spin = V === 'card' || V === 'iris' ? 0 : E.rot;
        if (V === 'handoff') {
          const out = ease.inout(prog(t, th, 0.35)), E2 = enter(t, th + 0.15);
          logo1.style.opacity = f3(E.op * (1 - out));
          logo1.style.transform = `scale(${f3(E.sc * mix(1, 0.6, out))}) rotate(${f3(spin - 25 * out)}deg)`;
          logo2.style.opacity = f3(E2.op);
          logo2.style.transform = `scale(${f3(E2.sc)}) rotate(${f3(E2.rot)}deg)`;
          main.style.opacity = f3(0.24 * (1 - out)); alt.style.opacity = f3(0.3 * out);
        } else {
          logo1.style.opacity = f3(E.op);
          logo1.style.transform = `scale(${f3(V === 'card' ? 1 : E.sc)}) rotate(${f3(spin)}deg)`;
        }
        const cp = ease.out3(prog(t, t0, 0.55));
        if (V !== 'ring' && V !== 'handoff') main.style.transform = `scale(${f3(mix(0.6, 1, cp))})`;
        if (ringSvg) ringSvg.setAttribute('stroke-dashoffset', f3(ringLen * (1 - ease.inout(prog(t, t0 + 0.1, 0.9)))));
        ripples.forEach((r, k) => {
          const ph = t - (t0 + 0.55) - k * 0.5;
          if (ph < 0) { r.style.opacity = '0'; r.style.transform = 'scale(1)'; return; }
          const q = (ph % 1.5) / 1.5;
          r.style.opacity = f3(0.55 * (1 - q)); r.style.transform = `scale(${f3(1 + q * 0.75)})`;
        });
        dots.forEach((d, k) => {
          const a = -Math.PI / 2 + k * (Math.PI * 2 / 3) + Math.max(0, t - t0) * 1.3, R = CD / 2 + 26 * u, dd = 34 * u;
          d.style.left = px(cx + Math.cos(a) * R - dd / 2); d.style.top = px(cy + Math.sin(a) * R - dd / 2);
          d.style.opacity = f3(cp);
        });
        if (cardEl) {
          const q = ease.out3(prog(t, t0, 0.8));
          const tf = `perspective(${px(1400 * u)}) rotateX(${f3(mix(62, 0, q))}deg) translateY(${f3((1 - q) * 90 * u)}px)`;
          cardEl.style.transform = tf; cardEl.style.opacity = f3(clamp(q * 3));
          logo1.style.transform = tf; logo1.style.opacity = f3(clamp(q * 3));
        }
        if (V === 'iris') { const q = ease.inout(prog(t, 0, 0.7)); el.style.clipPath = q < 1 ? `circle(${f3(q * 120)}% at 50% ${f3((cy / F.H) * 100)}%)` : 'none'; }
        for (const x of texts) { const p = ease.out3(prog(t, at(x.it), 0.24)); x.e.style.opacity = f3(clamp(p * 2)); x.e.style.transform = `translateY(${f3((1 - p) * 22 * u)}px)`; }
      },
    };
  });

  // ======== grey canvas + UI card ========
  MG.tpl('uicard', (el, g, c) => {
    const F = frame(el, g, c, 'k-fill-ink'), u = F.u;
    const grey = h('div', 'k-bg k-grey', el); grey.style.opacity = '0.55';
    const persp = h('div', 'k-bg', el); persp.style.perspective = px(1600 * u);
    const ui = h('div', 'k-ui', persp);
    const cw = Math.min(F.S.w * 0.92, (F.wide ? 1100 : 900) * u), pad = 44 * u;
    ui.style.width = px(cw); ui.style.padding = `${px(pad * 0.8)} ${px(pad)} ${px(pad)}`;
    const bar = h('div', 'k-ui-bar', ui); bar.style.marginBottom = px(30 * u);
    for (const tok of ['accent', 'accent2', 'muted']) { const d = h('div', 'k-ui-dot', bar); Object.assign(d.style, { width: px(22 * u), height: px(22 * u), background: `var(--${tok})` }); }
    if (g.title) { const ti = h('div', 'k-ui-title', bar, g.title); ti.style.fontSize = px(44 * u); ti.style.marginLeft = px(12 * u); }
    const rows = g.items.map((it) => {
      const r = h('div', 'k-ui-row', ui); r.style.gap = px(22 * u); r.style.marginTop = px(18 * u);
      const tk = h('div', 'k-ui-tick', r); Object.assign(tk.style, { width: px(26 * u), height: px(26 * u) });
      const tx = h('div', 'k-ui-text', r, it.text);
      MG.fit(tx, 70 * u, cw - 2 * pad - 50 * u, 70 * u * 2.4, 40 * u);
      return { r, it };
    });
    ui.style.left = px((F.W - cw) / 2); ui.style.top = px(F.S.y + (F.S.h - ui.offsetHeight) / 2);
    return {
      holdT: hold(g, 0.4),
      seek(t) {
        const q = ease.out3(prog(t, 0, 0.6));
        ui.style.opacity = f3(clamp(q * 2.5));
        ui.style.transform = `rotateX(${f3(mix(28, 0, q))}deg) rotateZ(${f3(mix(-4, 0, q))}deg) translateY(${f3((1 - q) * 90 * u)}px)`;
        for (const r of rows) { const p = ease.out3(prog(t, at(r.it), 0.22)); r.r.style.opacity = f3(clamp(p * 2)); r.r.style.transform = `translateX(${f3((1 - p) * 30 * u)}px)`; }
      },
    };
  });
})();
