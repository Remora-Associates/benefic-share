// Benefic graphics runtime (M7). One page draws graphics and captions as a pure function of time:
//   MG.load(bundle, { mode: 'all' | 'beat' | 'captions', beat })   then   MG.seek(t)
// The Studio overlays this page on the monitor (preview = render); the renderer screenshots it frame by frame.
// Every graphic is a template: MG.tpl(name, (el, g, c) => ({ seek(t) {}, ready? })) where t is seconds since the graphic's `on`.
// M16: a template may return `ready` (a promise: fonts, images, a WebGL scene) that MG.load awaits before measuring it, and
// MG.tplGsap(name, spec) runs a GSAP timeline (vendor/gsap.min.js) seeked to t: an imported HyperFrames block (engine/lib/hfimport.mjs)
// or a hand-written GSAP template (spec.build).
// M46: MG.ease also holds 12 measured eases ported (changed) from motionmaxxing (Apache-2.0; licence text LICENSES/Apache-2.0.txt;
// NOTICE in docs/CREDITS.md; see the block below).
(() => {
  const MG = (window.MG = { templates: {}, version: 3, graphics: [], caps: null, mode: 'all' });
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = {
    lin: (p) => p,
    out3: (p) => 1 - (1 - p) ** 3,
    out5: (p) => 1 - (1 - p) ** 5,
    inout: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2),
    back: (p) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2; },
    expo: (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p)),
  };
  // M46: the 12 measured eases. Curve formulas and constants ported from motionmaxxing runtime/motion.js (Apache-2.0,
  // © Tejas Makwana; NOTICE in docs/CREDITS.md) and CHANGED: our own helper names, plain functions (no GSAP), clamped to
  // 0..1 outside the move. Each f(0) = 0, f(1) = 1 (the overshooting three pass 1 in between). Default lengths in frames @30.
  const lift = (f) => (p) => (p <= 0 ? 0 : p >= 1 ? 1 : f(p));
  const powOut = (k) => (p) => 1 - (1 - p) ** k, powIn = (k) => (p) => p ** k;
  const expOut = (k) => { const n = 1 - Math.exp(-k); return (p) => (1 - Math.exp(-k * p)) / n; };
  const snapTail = (w, tau) => { const n = w * (1 - Math.exp(-1 / tau)) + 1 - w; return (p) => (w * (1 - Math.exp(-p / tau)) + (1 - w) * p) / n; };
  const slam = (a, rise, decay) => { const f = (p) => (1 + a * Math.exp(-p / decay)) * (1 - Math.exp(-p / rise)); const n = f(1); return (p) => f(p) / n; };
  const damped = (c, w) => { const f = (p) => 1 - Math.exp(-c * p) * (Math.cos(w * p) + (c / w) * Math.sin(w * p)); const n = f(1); return (p) => f(p) / n; };
  // house (2026-12-17): the bhairoo camera curve, fitted to 37 measured moves (docs/studies/richard-bhairoo.md): cubic-bezier(.4,0,.2,1)
  const bez = (x1, y1, x2, y2) => { const B = (a, b, t) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t; return (p) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (B(x1, x2, m) < p) lo = m; else hi = m; } return B(y1, y2, (lo + hi) / 2); }; };
  const sCurve = (k) => (p) => { const a = p ** k, b = (1 - p) ** k; return a / (a + b); };
  Object.assign(ease, {
    cruise: lift((p) => p), glide: lift(powOut(1.7)), softInOut: lift(sCurve(1.42)), softLand: lift(expOut(3.41)),
    gentleIn: lift(powIn(2.07)), snapSettle: lift(snapTail(0.942, 0.118)), whip: lift(powOut(2.52)), accelExit: lift(powIn(2.6)),
    crashOut: lift(powIn(3.97)), popOver: lift(damped(2.67, 4.36)), crashIn: lift(slam(2.0, 0.19, 0.218)), bounceHard: lift(damped(1.34, 5.07)), house: lift(bez(0.4, 0, 0.2, 1)),
  });
  MG.easeFrames = { crashIn: 10, popOver: 15, bounceHard: 22, snapSettle: 11, softLand: 12, whip: 7, glide: 10, cruise: 9, softInOut: 9, gentleIn: 9, accelExit: 13, crashOut: 17, house: 30 };
  const prog = (t, a, d) => clamp((t - a) / Math.max(1e-6, d));
  const mix = (a, b, p) => a + (b - a) * p;
  MG.clamp = clamp; MG.ease = ease; MG.prog = prog; MG.mix = mix;
  MG.tpl = (name, fn) => { MG.templates[name] = fn; };

  /** Make an element. `text` marks it as checked text (check-page reads data-text elements). */
  function h(tag, cls, parent, text, nocheck) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) { e.textContent = text; e.dataset.text = nocheck ? 'nocheck' : '1'; }
    if (parent) parent.appendChild(e);
    return e;
  }
  MG.h = h;
  /** Shrink an element's font until it fits `maxW` (and optionally `maxH`). */
  /** Studio "look": a graphic's text-size multiplier (data-ts on its wrapper); the box limits still win, so text never runs out. */
  MG.ts = (e) => { const w = e && e.closest ? e.closest('[data-ts]') : null; const k = w ? +w.dataset.ts : 1; return k > 0 ? k : 1; };
  MG.fit = (e, size, maxW, maxH = Infinity, min = 24) => {
    let s = size * MG.ts(e); e.style.fontSize = `${s}px`;
    while ((e.scrollWidth > maxW || e.scrollHeight > maxH) && s > min) { s *= 0.94; e.style.fontSize = `${s}px`; }
    return s;
  };
  /** In/out envelope for a graphic of `dur` seconds. */
  MG.env = (t, dur, inD = 0.28, outD = 0.26) => Math.min(ease.out3(prog(t, 0, inD)), 1 - ease.inout(prog(t, dur - outD, outD)));

  // ---------- design tokens → CSS ----------
  function designCss(d, fontBase) {
    const v = [];
    for (const [k, x] of Object.entries(d.colors || {})) v.push(`--${k}:${x}`);
    for (const [k, x] of Object.entries(d.css || {})) v.push(`--${k}:${x}`);
    for (const [k, f] of Object.entries(d.fonts || {})) v.push(`--font-${k}:"${f.family}", ${f.fallback || 'sans-serif'}`);
    const faces = (d.fontFiles || []).map((f) => `@font-face{font-family:"${f.family}";src:url("${fontBase}${f.file}");font-style:${f.style || 'normal'};font-weight:${f.weight || '100 900'}}`);
    return `${faces.join('\n')}\n:root{${v.join(';')}}`;
  }
  async function applyDesign(d, fontBase) {
    let st = document.getElementById('mg-design');
    if (!st) { st = h('style'); st.id = 'mg-design'; document.head.appendChild(st); }
    st.textContent = designCss(d, fontBase);
    const loads = [];
    for (const f of d.fontFiles || []) loads.push(document.fonts.load(`${f.style === 'italic' ? 'italic ' : ''}700 40px "${f.family}"`).catch(() => {}));
    await Promise.all(loads); await document.fonts.ready;
  }
  const loadScript = (src) => new Promise((res, rej) => { const s = h('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(`could not load ${src}`)); document.head.appendChild(s); });

  // ---------- placement: keep an overlay inside the safe area and off the face ----------
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function place(g, w, hgt, c) {
    const R = g.region, S = g.safe, A = g.avoid, gap = 24 * c.u;
    let x = R.x, y = g.layout === 'center' ? R.y + (R.h - hgt) / 2 : g.layout === 'lower' ? R.y + R.h - hgt : R.y, scale = 1, conflict = false, moved = null;
    const fitY = (yy) => clamp(yy, S.y, S.y + S.h - hgt);
    y = fitY(y);
    if (A && overlaps({ x, y, w, h: hgt }, A)) {
      const tries = [];
      if (c.format === '16:9') { const xr = A.x + A.w + gap; if (xr + w <= S.x + S.w) tries.push({ x: xr, y }); const xl = A.x - gap - w; if (xl >= S.x) tries.push({ x: xl, y }); }
      const below = A.y + A.h + gap, above = A.y - gap - hgt;
      if (below + hgt <= S.y + S.h) tries.push({ x, y: below });
      if (above >= S.y) tries.push({ x, y: above });
      if (tries.length) { tries.sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y)); moved = 'face'; ({ x, y } = tries[0]); }
      else {   // shrink into the bigger free band
        const bandB = S.y + S.h - (A.y + A.h + gap), bandA = A.y - gap - S.y;
        const band = Math.max(bandB, bandA), s = band / hgt;
        if (s >= 0.6) { scale = Math.min(1, s); y = bandB >= bandA ? A.y + A.h + gap : A.y - gap - hgt * scale; moved = 'face, shrunk'; }
        else conflict = true;
      }
    }
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hgt * scale), scale: +scale.toFixed(3), conflict, moved };
  }

  // ---------- one graphic ----------
  async function mountGraphic(stage, g, c) {
    const wrap = h('div', `g g-${g.template}${g.panel ? ' panel' : ''}${g.variant ? ` v-${g.variant}` : ''}`, stage);
    wrap.dataset.beat = g.id;
    const R = g.region;
    Object.assign(wrap.style, { position: 'absolute', left: `${R.x}px`, top: `${R.y}px`, width: `${R.w}px`, transformOrigin: '0 0' });
    if (g.panel) {
      wrap.style.height = `${R.h}px`;
      const S = g.safe, pad = 40 * c.u;
      wrap.style.setProperty('--pt', `${Math.max(pad, S.y - R.y + pad / 2)}px`);
      // 9:16 split: the bottom strip of the panel is kept for the captions (they sit just above the seam)
      const capRoom = g.layout === 'split' && c.format === '9:16' ? 0.11 * c.H : 0;
      wrap.style.setProperty('--pb', `${Math.max(pad, capRoom, R.y + R.h - (S.y + S.h) + pad / 2)}px`);
      wrap.style.setProperty('--pl', `${Math.max(pad, S.x - R.x + pad / 2)}px`);
      wrap.style.setProperty('--pr', `${Math.max(pad, R.x + R.w - (S.x + S.w) + pad / 2)}px`);
    }
    const L = g.look || {};   // Studio "look" (gfx.json graphics.<id>.look): text size, size, colours from the kit's tokens, a nudge
    if (L.text && L.text !== 1) wrap.dataset.ts = String(L.text);
    const tokVal = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
    for (const [k, v] of Object.entries(L.colors || {})) { const x = tokVal(v); if (x) wrap.style.setProperty(`--${k}`, x); }
    if (L.bg) { const x = tokVal(L.bg); if (x) for (const k of ['card', 'field']) wrap.style.setProperty(`--${k}`, x); }
    const inner = h('div', 'gi', wrap);
    if (g.panel) {
      Object.assign(inner.style, { position: 'absolute', inset: '0' });
      const bl = h('div', 'gbleed', null); wrap.insertBefore(bl, inner);
      const gx = Math.max(0, (L.size || 1) - 1) * c.W / 2, gy = Math.max(0, (L.size || 1) - 1) * c.H / 2;
      bl.style.inset = `calc(-1 * var(--bleed, 0px) - ${gy.toFixed(1)}px) calc(-1 * var(--bleed, 0px) - ${gx.toFixed(1)}px)`;
    }
    const tpl = MG.templates[g.template];
    if (!tpl) throw new Error(`unknown template "${g.template}" for ${g.id}`);
    const inst = tpl(inner, g, c);
    if (inst.ready) await inst.ready;
    if (g.panel) {   // the bleed copies the background the card really shows at its edge (a template may cover the field with its own card)
      const bl = wrap.querySelector(':scope > .gbleed'), R0 = g.region;
      const full = [inner, ...inner.querySelectorAll('*')].filter((e) => e.offsetWidth >= R0.w - 2 && e.offsetHeight >= R0.h - 2);
      const top = full.reverse().find((e) => { const cs = getComputedStyle(e); return cs.backgroundImage !== 'none' || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor); });
      if (bl && top && top !== inner) { const cs = getComputedStyle(top); bl.style.backgroundColor = cs.backgroundColor; bl.style.backgroundImage = cs.backgroundImage; }
    }
    const holdT = inst.holdT != null ? Math.min(g.dur - 0.05, Math.max(0, inst.holdT)) : Math.min(g.dur - 0.3, Math.max(0.5, ...g.items.map((i) => i.t + 0.45)));
    if (!g.panel) {   // measure the finished graphic once, then place it
      inst.seek(holdT);
      const w = wrap.offsetWidth, hh = wrap.offsetHeight;
      let p = g.placed || place(g, w, hh, c);
      if (!g.placed && (L.size || L.dx || L.dy)) {   // the look's size and nudge, kept inside the safe area (nothing off the frame edge)
        const k = p.scale * (L.size || 1), S = g.safe, ww = w * k, hk = hh * k;
        const x = clamp(p.x + (L.dx || 0) * c.W - (ww - w * p.scale) / 2, S.x, Math.max(S.x, S.x + S.w - ww));
        const y = clamp(p.y + (L.dy || 0) * c.H - (hk - hh * p.scale) / 2, S.y, Math.max(S.y, S.y + S.h - hk));
        p = { ...p, x: Math.round(x), y: Math.round(y), scale: +k.toFixed(4), look: true };
      }
      g.placed = p;
      wrap.style.left = `${p.x}px`; wrap.style.top = `${p.y}px`;
      if (p.scale !== 1) wrap.style.transform = `scale(${p.scale})`;
    } else {
      g.placed = { x: R.x, y: R.y, w: R.w, h: R.h, scale: 1, conflict: false, moved: null };
      const k = Math.min(1, L.size || 1);   // a full-screen card shrinks as a whole; above 100% only its background grows (the bleed layer)
      if (k !== 1 || L.dx || L.dy) { inner.style.transformOrigin = '50% 50%'; inner.style.transform = `translate(${((L.dx || 0) * c.W).toFixed(1)}px,${((L.dy || 0) * c.H).toFixed(1)}px) scale(${k})`; }
    }
    let shown = true;
    return {
      g, el: wrap, holdT, inst,
      seek(t) {
        const on = t >= 0 && t < g.dur;
        if (on !== shown) { wrap.style.display = on ? '' : 'none'; shown = on; }
        if (on) inst.seek(t);
      },
    };
  }

  // ---------- M16: GSAP templates (imported HyperFrames blocks + hand-written ones) ----------
  if (window.gsap) { gsap.globalTimeline.paused(true); gsap.ticker.lagSmoothing(0); gsap.config({ force3D: false }); }   // force3D: 2D transforms always ("auto" moves elements on/off GPU layers by seek history, so text rasterised differently: measured on lt-soft-pill)   // nothing plays on its own: time comes only from seek
  /** A token's real colour (for scripts that interpolate colours themselves). */
  MG.tok = (name, a = 1) => {
    const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || '#ff00ff';
    if (a >= 1) return v;
    const m = v.replace('#', ''), x = m.length === 3 ? m.split('').map((q) => q + q).join('') : m;
    return `rgba(${parseInt(x.slice(0, 2), 16)},${parseInt(x.slice(2, 4), 16)},${parseInt(x.slice(4, 6), 16)},${a})`;
  };
  /**
   * spec: { id, width, height, css, html, slots: [{ sel, demo }], script(document, window, gsap, PARAMS), config(g, P) → CONFIG overrides,
   *         build(root, g, c, gsap) → timeline (hand-written instead of script), assets }
   * The block lives in a shadow root (its CSS and ids can't clash with other graphics), its timeline is paused and seeked:
   * intro plays from `on`, the end state holds, the exit plays at the graphic's `off`. The drawn part is cropped and fitted
   * into the region (params: scale, fit 0.9 = share of the region width, align left|center|right, set {selector: text}, config {}).
   */
  MG.tplGsap = (name, spec) => MG.tpl(name, (el, g, c) => {
    const P = Object.assign({}, spec.defaults || {}, g.params || {});
    const host = h('div', 'hf-host', el);
    Object.assign(host.style, { position: 'absolute', left: '0', top: '0', width: `${spec.width}px`, height: `${spec.height}px`, transformOrigin: '0 0' });
    el.style.position = 'relative';
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>*,*::before,*::after{margin:0;padding:0;box-sizing:border-box;will-change:auto!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}#hf-frame{position:absolute;left:0;top:0;width:${spec.width}px;height:${spec.height}px;font-family:var(--font-text)}${spec.css || ''}</style><div id="hf-frame">${spec.html || ''}</div>`;
    const frame = sh.getElementById('hf-frame');
    // text: the beat's words go into the block's text slots, biggest text first; a demo line that says "replace" is hidden
    const texts = [...g.items.map((i) => i.text), g.title, g.sub, g.eyebrow].filter((x) => x != null && String(x).trim());
    const slots = (spec.slots || []).map((s) => ({ ...s, el: sh.querySelector(s.sel) })).filter((s) => s.el);
    slots.sort((a, b) => !!a.el.closest('svg') - !!b.el.closest('svg') || parseFloat(getComputedStyle(b.el).fontSize) - parseFloat(getComputedStyle(a.el).fontSize) || (b.demo || '').length - (a.demo || '').length);
    slots.forEach((s, k) => {
      if (k < texts.length) { s.el.textContent = texts[k]; s.el.dataset.text = '1'; }
      else if (/replace|prompt|hyperframes|heygen|maya chen|lorem|your\b|@[a-z]|^[A-Z]{1,3}$/i.test(s.demo || '')) s.el.style.display = 'none';   // demo copy: hidden unless params.set fills it
      else s.el.dataset.text = 'nocheck';
    });
    for (const [sel, txt] of Object.entries(P.set || {})) for (const e of sh.querySelectorAll(sel)) { e.textContent = txt; e.dataset.text = '1'; }
    // selectors in the block's code resolve inside its shadow root
    const R = (t) => (typeof t === 'string' ? [...sh.querySelectorAll(t)] : Array.isArray(t) ? t.flatMap(R) : t);
    const wrapTl = (tl) => { for (const m of ['to', 'from', 'fromTo', 'set']) { const o = tl[m].bind(tl); tl[m] = (t, ...a) => o(R(t), ...a); } return tl; };
    const G = Object.create(gsap);
    for (const m of ['to', 'from', 'fromTo', 'set', 'killTweensOf', 'getProperty', 'quickSetter']) G[m] = (t, ...a) => gsap[m](R(t), ...a);
    G.timeline = (o) => wrapTl(gsap.timeline(o));
    G.utils = Object.assign(Object.create(gsap.utils), { toArray: (t, ...a) => gsap.utils.toArray(R(t), ...a), selector: () => (q) => R(q) });
    const doc = {
      getElementById: (id) => sh.getElementById(id), querySelector: (q) => sh.querySelector(q), querySelectorAll: (q) => sh.querySelectorAll(q),
      createElement: (t) => document.createElement(t), createElementNS: (a, b) => document.createElementNS(a, b), createTextNode: (t) => document.createTextNode(t),
      fonts: document.fonts, body: frame, documentElement: frame, head: frame,
    };
    const win = { __timelines: {}, getComputedStyle: (e) => getComputedStyle(e), innerWidth: spec.width, innerHeight: spec.height, devicePixelRatio: 1, requestAnimationFrame: () => 0, setTimeout: () => 0 };
    const before = new Set(gsap.globalTimeline.getChildren(false, true, true));
    let tl = null;
    if (spec.build) tl = spec.build(frame, g, c, G, P);
    else if (spec.script) { const cfg = spec.config ? spec.config(g, P) : {}; spec.script(doc, win, G, { config: Object.assign({}, cfg, P.config || {}) }); tl = win.__timelines[spec.id] || Object.values(win.__timelines)[0] || null; }
    // globalTimeline fallback (motion-skills): tweens made outside a timeline are moved into one, so they only move on seek
    const stray = gsap.globalTimeline.getChildren(false, true, true).filter((k) => !before.has(k) && k !== tl);
    if (!tl) tl = gsap.timeline({ paused: true });
    for (const k of stray) { const at = k.startTime() - gsap.globalTimeline.time(); gsap.globalTimeline.remove(k); tl.add(k, Math.max(0, at)); }
    tl.paused(true);
    // text the block built itself (CONFIG blocks): checked when it is the beat's words, decoration otherwise
    for (const e of sh.querySelectorAll('*')) if (!e.dataset.text && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) e.dataset.text = texts.some((x) => x.includes(e.textContent.trim()) || e.textContent.includes(x)) ? '1' : 'nocheck';
    // timing: intro → hold → exit. The exit = tweens starting ≥ 0.8 s after everything before them has ended, in the last 45 %.
    const D = tl.duration(), ev = tl.getChildren(false, true, true).filter((k) => k.duration() > 0).map((k) => [k.startTime(), k.endTime()]).sort((a, b) => a[0] - b[0]);
    let maxEnd = 0, E = null;
    for (const [s0, e0] of ev) { if (maxEnd > 0 && s0 >= maxEnd + 0.8 && s0 > D * 0.55) { E = s0; break; } maxEnd = Math.max(maxEnd, e0); }
    const H = E == null ? Math.min(D, maxEnd || D) : maxEnd;
    const exitLen = E == null ? 0 : Math.max(0, ...ev.filter(([s0]) => s0 >= E).map(([, e0]) => e0)) - E;
    const map = (t) => {
      const xl = Math.min(exitLen, g.dur * 0.4), introSpan = Math.max(0.05, g.dur - xl);
      if (t < g.dur - xl) return introSpan >= H ? Math.min(t, H) : (t * H) / introSpan;
      return E + ((t - (g.dur - xl)) * exitLen) / Math.max(1e-6, xl);
    };
    // crop to what is drawn at the hold, then fit into the region
    tl.totalTime(H, false);
    const hb = host.getBoundingClientRect(), area = spec.width * spec.height;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of sh.querySelectorAll('*')) {
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || e.tagName === 'STYLE') continue;
      const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.width * r.height > 0.6 * area) continue;   // driver divs (1 px, opacity 0) and full-frame wrappers
      x0 = Math.min(x0, r.left - hb.left); y0 = Math.min(y0, r.top - hb.top); x1 = Math.max(x1, r.right - hb.left); y1 = Math.max(y1, r.bottom - hb.top);
    }
    if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = spec.width; y1 = spec.height; }
    const pad = 6; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const bw = x1 - x0, bh = y1 - y0;
    let sc = P.scale ? Number(P.scale) : clamp(Math.min((g.region.w * (P.fit || 0.9)) / bw, (g.region.h * 0.95) / bh), P.minScale || 0.5, P.maxScale || 2.6);
    if (!P.scale) {   // blocks are designed for 1920-wide screens: grow until the smallest checked text reads (≥ 32 px at 1080), as far as the region allows
      const fs = [...sh.querySelectorAll('[data-text="1"]')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((x) => x > 0);
      const room = Math.min(g.region.w / bw, (g.region.h * 0.98) / bh);
      if (fs.length) sc = Math.max(sc, Math.min((32 * c.u) / Math.min(...fs), room));
    }
    host.style.transform = `scale(${sc}) translate(${-x0}px, ${-y0}px)`;
    Object.assign(el.style, { width: `${Math.round(bw * sc)}px`, height: `${Math.round(bh * sc)}px` });
    if ((P.align || 'center') === 'center') el.style.margin = '0 auto'; else if (P.align === 'right') el.style.marginLeft = 'auto';
    const imgs = [...sh.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))).filter(Boolean);
    tl.totalTime(0, false);
    // fully in: the first graphic time that maps to the block's hold point (+ a frame)
    const xl0 = Math.min(exitLen, g.dur * 0.4), span0 = Math.max(0.05, g.dur - xl0);
    const holdT = (span0 >= H ? H : span0) + 0.04;
    return { textScale: sc, holdT, ready: Promise.all([document.fonts.ready, ...imgs]), seek(t) { tl.totalTime(clamp(map(t), 0, D), false); } };
  });

  // ---------- M17: three.js templates ----------
  // three.js (vendor/three.min.js, r185) loads only when a 3D graphic is on the page. Every 3D graphic shares ONE WebGL renderer
  // on an offscreen canvas: seek(t) poses the scene from t alone, renders it synchronously and copies the pixels into the
  // graphic's own 2D canvas. So a page never holds more than one WebGL context (Chrome drops the oldest past ~16), the frame is
  // finished when seek returns (no rAF), and the alpha is premultiplied from a clear of (0,0,0,0): no dark edge halo.
  let threeP = null;
  MG.three = () => (window.THREE ? Promise.resolve(window.THREE) : (threeP ||= loadScript(new URL('vendor/three.min.js', document.baseURI).href).then(() => window.THREE)));
  MG.gl = () => {
    if (MG._gl) return MG._gl;
    const T = window.THREE;
    const r = new T.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(1); r.setClearColor(0x000000, 0); r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.NoToneMapping;
    MG._gl = r; return r;
  };
  /** Free every 3D graphic's GPU memory and the shared context (MG.load does the first part itself). */
  MG.release = () => { for (const x of MG.graphics) x.inst?.dispose?.(); if (MG._gl) { MG._gl.dispose(); MG._gl.forceContextLoss(); MG._gl = null; } };
  /** Seeded random numbers (mulberry32): the same seed gives the same scene every load. */
  MG.rng = (seed = 1) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  /**
   * spec: { aspect: box width / height (default 16/9; the box is the region's width, as tall as the region allows), defaults,
   *         build(x) → { scene, camera, update(t), holdT? } }   where x = { T (THREE), g, c, P (params), W, H (canvas px),
   *         color(token, mixWith?, k?) → THREE.Color, font(role), label(text, opts), mirror(obj, lab, opts), fit(camera, w, h, margin),
   *         rng(seed), dispose(...things) }.
   * update(t) must set every moving thing from t (graphic seconds) alone. Colours come from tokens only (x.color), text from
   * x.label (white canvas text: tint it with material.color), and every readable label gets x.mirror so check-page can read it.
   */
  MG.tpl3d = (name, spec) => MG.tpl(name, (el, g, c) => {
    const P = Object.assign({}, spec.defaults || {}, g.params || {});
    el.style.position = 'relative';
    const box = g.panel ? { w: el.clientWidth || g.region.w, h: el.clientHeight || g.region.h } : (() => { const w = g.region.w, hh = Math.min(g.region.h, Math.round(w / (P.aspect || spec.aspect || 16 / 9))); return { w, h: hh }; })();
    const W = Math.round(box.w), H = Math.round(box.h);
    Object.assign(el.style, { width: `${W}px`, height: `${H}px` });
    const cv = h('canvas', 'g3d', el); cv.width = W; cv.height = H;
    Object.assign(cv.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px` });
    const ctx2 = cv.getContext('2d', { willReadFrequently: true });   // CPU canvas: the GPU-backed one varied by a level on a pixel or two from paint to paint
    const mirrors = [], owned = [];
    let inst = null;
    const ready = MG.three().then((T) => {
      const css = getComputedStyle(document.documentElement);
      const x = {
        T, g, c, P, W, H, ease, prog, mix, clamp, rng: MG.rng,
        color(tok, other, k = 0) { const a = new T.Color(MG.tok(tok)); return other ? a.lerp(new T.Color(MG.tok(other)), k) : a; },
        font: (role = 'display') => css.getPropertyValue(`--font-${role}`).trim() || 'sans-serif',
        /** Text as a coverage mask → { texture, aspect (w/h), fontFrac (font px / canvas height), lines, text, set(text) }; draw it with
         *  x.textMat. opts: px, weight, role, lines, maxW, align, width (fixed canvas text width), dynamic (it will change: set()). */
        label(text, o = {}) {
          const px0 = o.px || 160, weight = o.weight || 800, role = o.role || 'display', maxW = o.maxW || px0 * 9, maxLines = o.lines || 2, pad = (o.pad ?? 0.16) * px0;
          const q = document.createElement('canvas').getContext('2d', { willReadFrequently: true });   // for measuring
          let px = px0, rows = [String(text)];
          const wrap = () => { q.font = `${weight} ${px}px ${x.font(role)}`; const out = []; let line = ''; for (const wd of String(text).split(/\s+/)) { const tryL = line ? `${line} ${wd}` : wd; if (line && q.measureText(tryL).width > maxW) { out.push(line); line = wd; } else line = tryL; } out.push(line); return out; };
          for (;;) { rows = wrap(); if ((rows.length <= maxLines && Math.max(...rows.map((r) => q.measureText(r).width)) <= maxW) || px < px0 * 0.4) break; px *= 0.92; }
          const lh = px * (o.lineHeight || 1.08), tw = Math.max(...rows.map((r) => q.measureText(r).width));
          const CW = Math.ceil((o.width ? o.width : tw) + pad * 2), CH = Math.ceil(rows.length * lh + pad * 2);
          // An opaque coverage mask (white text on black), used as alphaMap with the token colour (x.textMat): a colour texture
          // with transparent texels would filter their black into the letter edges (a dark fringe).
          // One texture per distinct string, uploaded once. A label that changes (opts.dynamic: a count-up) has no mip levels: with
          // mips, swapping its textures between frames left a few pixels a level off depending on the seek order (measured with GPU
          // mips, CPU canvas mips and raw-data mips alike; without mips, or with a label that never changes, the render is bit-exact).
          // So size a dynamic label near its on-screen size (opts.px), as bilinear filtering only reads ~2x minification cleanly.
          const texOf = new Map();
          const make = (rs) => {
            const key = rs.join('|'); if (texOf.has(key)) return texOf.get(key);
            const cvs = document.createElement('canvas'); cvs.width = CW; cvs.height = CH;
            const q2 = cvs.getContext('2d', { willReadFrequently: true });   // CPU canvas: Chrome moves much-redrawn canvases to the GPU, whose text rasterises differently
            q2.fillStyle = '#000'; q2.fillRect(0, 0, CW, CH);
            q2.font = `${weight} ${px}px ${x.font(role)}`; q2.fillStyle = '#fff'; q2.textBaseline = 'middle'; q2.textAlign = o.align || 'center';
            const ax = q2.textAlign === 'left' ? pad : q2.textAlign === 'right' ? CW - pad : CW / 2;
            rs.forEach((r, i) => q2.fillText(r, ax, pad + lh * (i + 0.5), CW - pad * 2));
            const mips = [cvs];
            if (!o.dynamic) for (let w = CW, hh = CH; w > 1 || hh > 1;) {
              w = Math.max(1, w >> 1); hh = Math.max(1, hh >> 1);
              const m = document.createElement('canvas'); m.width = w; m.height = hh;
              const mq = m.getContext('2d', { willReadFrequently: true }); mq.imageSmoothingEnabled = true; mq.imageSmoothingQuality = 'medium'; mq.drawImage(mips.at(-1), 0, 0, w, hh);
              mips.push(m);
            }
            const tex = new T.CanvasTexture(cvs); tex.colorSpace = T.NoColorSpace; tex.anisotropy = Math.min(8, MG.gl().capabilities.getMaxAnisotropy()); tex.generateMipmaps = false; if (o.dynamic) tex.minFilter = T.LinearFilter; else { tex.minFilter = T.LinearMipmapLinearFilter; tex.mipmaps = mips; }
            owned.push(tex); texOf.set(key, tex); return tex;
          };
          const lab = { texture: make(rows), aspect: CW / CH, fontFrac: px / CH, lines: rows.length, text: rows.join(' '), role, weight, mirrors: [], mats: [] };
          /** Show another one-line string (a count-up): swaps in that string's texture, so the frame depends on t only. */
          lab.set = (s) => { s = String(s); if (s === lab.text) return; lab.text = s; lab.texture = make([s]); for (const m of lab.mats) m.alphaMap = lab.texture; for (const m of lab.mirrors) m.textContent = s; };
          return lab;
        },
        /** The material for a label: the token's flat colour (or opts.color, a THREE.Color), the label as its alpha (opts: opacity, side). */
        textMat: (lab, tok = 'ink', o = {}) => { const m = new T.MeshBasicMaterial({ color: o.color || x.color(tok), alphaMap: lab.texture, transparent: true, depthWrite: false, side: o.side ?? T.FrontSide, opacity: o.opacity ?? 1 }); lab.mats.push(m); return m; },
        /** A transparent DOM twin of a 3D label, laid over its projected box each frame: check-page reads its words, size and font.
         *  opts: { check: true, facing: 0.35 (hidden when the label turns further from the camera), when: (t) → bool } */
        mirror(obj, lab, o = {}) {
          const s = h('span', 'g3d-text', el, lab.text, o.check === false);
          Object.assign(s.style, { position: 'absolute', color: 'transparent', whiteSpace: 'nowrap', overflow: 'hidden', lineHeight: '1', fontFamily: `var(--font-${lab.role})`, fontWeight: String(lab.weight), pointerEvents: 'none', display: 'none' });
          mirrors.push({ obj, lab, s, o }); lab.mirrors.push(s);
          return s;
        },
        /** Move the camera back until a w × h box (world units, centred on the target) fills `margin` of the view. */
        fit(cam, w, hh, margin = 0.86) { const tn = Math.tan(T.MathUtils.degToRad(cam.fov) / 2); return Math.max(hh / (2 * tn), w / (2 * tn * cam.aspect)) / margin; },
        dispose: (...xs) => owned.push(...xs),
      };
      inst = spec.build(x);
      return inst;
    });
    // project a mirrored object's box into canvas pixels
    const corners = [];
    function placeMirrors(T, cam) {
      if (!corners.length) for (let i = 0; i < 8; i++) corners.push(new T.Vector3());
      const bb = new T.Box3(), n = new T.Vector3(), toCam = new T.Vector3(), wp = new T.Vector3();
      for (const m of mirrors) {
        let vis = m.obj.visible; for (let p = m.obj.parent; vis && p; p = p.parent) vis = p.visible;
        const op = m.obj.material ? m.obj.material.opacity ?? 1 : 1;
        if (vis && op > 0.5 && (!m.o.when || m.o.when(curT))) {
          m.obj.updateWorldMatrix(true, false);
          n.set(0, 0, 1).transformDirection(m.obj.matrixWorld); m.obj.getWorldPosition(wp); toCam.copy(cam.position).sub(wp).normalize();
          if (n.dot(toCam) < (m.o.facing ?? 0.35)) vis = false;
        } else vis = false;
        if (!vis) { if (m.s.style.display !== 'none') m.s.style.display = 'none'; continue; }
        if (!m.obj.geometry.boundingBox) m.obj.geometry.computeBoundingBox();
        bb.copy(m.obj.geometry.boundingBox);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, k = 0;
        for (const X of [bb.min.x, bb.max.x]) for (const Y of [bb.min.y, bb.max.y]) for (const Z of [bb.min.z, bb.max.z]) {
          const v = corners[k++].set(X, Y, Z).applyMatrix4(m.obj.matrixWorld).project(cam);
          const sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
          x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
        }
        const r = (v) => Math.round(v);
        Object.assign(m.s.style, { display: '', left: `${r(x0)}px`, top: `${r(y0)}px`, width: `${Math.max(1, r(x1 - x0))}px`, height: `${Math.max(1, r(y1 - y0))}px`, fontSize: `${Math.max(1, r((y1 - y0) * m.lab.fontFrac))}px` });
      }
    }
    let curT = 0;
    return {
      textScale: 1,
      ready: ready.then((i) => i),
      get holdT() { return inst?.holdT; },
      seek(t) {
        if (!inst) return;
        curT = t;
        inst.update(t);
        const r = MG.gl(), sz = r.getSize(new window.THREE.Vector2());
        if (sz.x !== W || sz.y !== H) r.setSize(W, H, false);
        r.render(inst.scene, inst.camera);
        ctx2.clearRect(0, 0, W, H); ctx2.drawImage(r.domElement, 0, 0);
        placeMirrors(window.THREE, inst.camera);
      },
      dispose() {
        if (!inst) return;
        inst.scene.traverse((o) => { o.geometry?.dispose?.(); for (const m of [].concat(o.material || [])) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); } });
        for (const o of owned) o.dispose?.();
        inst = null;
      },
    };
  });

  // ---------- captions ----------
  // M30 modes: rows built by captions.mjs (the DP grouper), drawn here; every word's entrance is a pure function of T.
  const V2 = new Set(['one-word', 'phrase-1-3', 'tiktok', 'plain-3-5', 'two-size', 'bold-stack', 'keyword-slot', 'glow-stack', 'ear-to-ear']);
  const ALIGN = { left: '0 auto 0 0', right: '0 0 0 auto', center: '0 auto' };
  /** A word's entrance at T: rise (up a few px), blur (un-blurs), pop (scales up), none (appears). t0 = when it starts. */
  function entrance(kind, T, t0) {
    if (kind === 'none') return { op: T >= t0 ? 1 : 0, ty: 0, bl: 0, sc: 1 };
    if (kind === 'pop') { const a = prog(T, t0, 0.12); const op = a > 0 ? 1 : 0; return { op, ty: 0, bl: 0, sc: op ? mix(0.72, 1, ease.back(a)) : 1 }; }
    if (kind === 'blur') { const a = prog(T, t0, 0.3), e = ease.out3(a); return { op: a > 0 ? e : 0, ty: (1 - e) * 0.12, bl: (1 - e) * 0.14, sc: 1 }; }
    const a = prog(T, t0, 0.24), e = ease.out3(a); return { op: a > 0 ? e : 0, ty: (1 - e) * 0.3, bl: 0, sc: 1 };   // rise
  }
  function captionLayer(stage, caps, c) {
    const st = caps.style || {}, v2 = V2.has(caps.look);
    const layer = h('div', `caps look-${caps.look}${st.box ? ' box' : ''}${/serif/.test(st.emphStyle || '') ? ' emph-serif' : ''}${/big/.test(st.emphStyle || '') ? ' emph-big' : ''}`, stage);
    Object.assign(layer.style, { position: 'absolute', left: '0', top: '0', width: `${c.W}px`, height: `${c.H}px`, pointerEvents: 'none' });
    const vars = { '--cap-weight': st.weight, '--cap-stroke': st.stroke, '--cap-shadow': st.shadow, '--cap-case': st.case, '--cap-color': st.color, '--cap-now': st.now, '--cap-emph': st.emph, '--cap-emph-scale': st.emphScale, '--cap-lh': st.lineHeight, '--cap-track': st.tracking != null ? `${st.tracking}em` : null, '--cap-align': st.align };
    for (const [k, v] of Object.entries(vars)) if (v != null) layer.style.setProperty(k, String(v));
    let cur = -1, block = null, spans = [], slots = [], pxs = [], key = '';
    const P = caps.phrases;
    const find = (T) => { let lo = 0, hi = P.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (P[m].e <= T) lo = m + 1; else if (P[m].s > T) hi = m - 1; else return m; } return -1; };
    const cwCls = (w) => `cw${w.emph ? ' emph' : ''}${w.b ? ' b' : ''}${w.hol ? ' hollow' : ''}${w.fn ? ' fn' : ''}`;
    /** M30: rows (each a line, its own class / size / alignment), shrunk to fit the width. Ear-to-ear: two sides around the head. */
    function buildRows(p, inner) {
      spans = new Array(p.words.length); slots = [];
      const ex = caps.look === 'ear-to-ear' ? p.ex : null;
      const rows = p.rows.map((r) => {
        const row = h('div', `row${r.cls ? ` ${r.cls}` : ''}`, inner);
        if (r.scale) row.style.fontSize = `${r.scale}em`;
        if (r.align) { row.style.margin = ALIGN[r.align] || ''; row.style.textAlign = r.align; }
        r.k.forEach((k, j) => {
          const w = p.words[k], s = h('span', cwCls(w) + (r.kw === k ? ' kw' : ''), row, w.text);
          if (r.kw === k && r.kscale) s.style.fontSize = `${r.kscale}em`;
          if (j) row.insertBefore(document.createTextNode(' '), s);
          if (r.cls === 'slot') slots.push({ k, s }); else spans[k] = s;
        });
        return { r, row };
      });
      if (ex && p.where === 'ear-to-ear') {   // left side ends just before the head, right side starts just after it
        const [L, R] = rows;
        Object.assign(L.row.style, { position: 'absolute', top: '0', right: `${c.W - ex.l}px`, textAlign: 'right', margin: '0' });
        if (R) Object.assign(R.row.style, { position: 'absolute', top: '0', left: `${ex.r}px`, textAlign: 'left', margin: '0' });
        const f = Math.min(1, ex.lw / Math.max(1, L.row.offsetWidth), R ? ex.rw / Math.max(1, R.row.offsetWidth) : 1);
        if (f < 1) for (const x of rows) x.row.style.fontSize = `${f.toFixed(3)}em`;
        block.style.height = `${Math.max(...rows.map((x) => x.row.offsetHeight))}px`;
      } else if (ex && p.where === 'beside') {   // off-centre speaker: both halves stacked beside the head on the free side
        const right = p.side === 'right', w = right ? ex.rw : ex.lw;
        Object.assign(inner.style, { position: 'absolute', top: '0', width: `${w}px`, [right ? 'left' : 'right']: `${right ? ex.r : c.W - ex.l}px` });
        for (const x of rows) { x.row.style.margin = right ? ALIGN.left : ALIGN.right; x.row.style.textAlign = right ? 'left' : 'right'; }
        const f = Math.min(1, ...rows.map((x) => w / Math.max(1, x.row.offsetWidth)));
        if (f < 1) for (const x of rows) x.row.style.fontSize = `${((x.r.scale || 1) * f).toFixed(3)}em`;
        block.style.height = `${inner.offsetHeight}px`;
      } else {
        for (const x of rows) { const f = caps.maxW / Math.max(1, x.row.offsetWidth); if (f < 1) x.row.style.fontSize = `${((x.r.scale || 1) * f).toFixed(3)}em`; }
      }
      pxs = p.words.map((_, k) => (spans[k] ? parseFloat(getComputedStyle(spans[k]).fontSize) : 0));
    }
    function build(i) {
      if (block) block.remove();
      const p = P[i]; block = h('div', 'cap', layer);
      const wide = caps.look === 'ear-to-ear' && p.ex;
      Object.assign(block.style, { position: 'absolute', left: wide ? '0px' : `${(c.W - caps.maxW) / 2}px`, width: `${wide ? c.W : caps.maxW}px`, fontSize: `${+(caps.size * (p.fit || 1)).toFixed(2)}px` });
      const inner = h(v2 ? 'div' : 'span', 'capin', block);
      if (v2) buildRows(p, inner);
      else if (caps.look === 'stacked') {   // M23 (pack broll-stacked-text): a small line, then the key words ~2.7x bigger, fitted to the width
        const bs = p.big != null ? p.big : Math.max(1, p.words.length - 1);
        const small = h('span', 'st-small', inner), bigL = h('span', 'st-big', inner);
        spans = p.words.map((w, k) => { const par = k < bs ? small : bigL; const s = h('span', `cw${w.emph ? ' emph' : ''}`, par, w.text); if (k && k !== bs) par.insertBefore(document.createTextNode(' '), s); return s; });
        if (bigL.offsetWidth > caps.maxW) bigL.style.fontSize = `${(1.67 * caps.maxW / bigL.offsetWidth).toFixed(3)}em`;
      } else {   // M30: line breaks from the DP grouper (rows), not the browser's wrapping
        const starts = new Set((p.rows || []).slice(1).map((r) => r.k[0]));
        spans = p.words.map((w, k) => { const s = h('span', cwCls(w), inner, w.text); if (k) inner.insertBefore(starts.has(k) ? document.createElement('br') : document.createTextNode(' '), s); return s; });
      }
      if (p.scrim) {   // M23: measured too low against the picture: a soft box in a token colour behind the words
        Object.assign(inner.style, { background: `color-mix(in srgb, var(--${p.scrim.tok}) ${Math.round(p.scrim.a * 100)}%, transparent)`, padding: '0.08em 0.36em 0.12em', borderRadius: '0.24em', boxDecorationBreak: 'clone', webkitBoxDecorationBreak: 'clone' });
        block.classList.add('scrim');
      }
      block.style.top = `${p.top != null ? p.top * c.H : p.y * c.H - block.offsetHeight / 2}px`;
    }
    function seekV2(T, p, parts) {
      const kind = st.enter || 'rise', byPhrase = st.reveal === 'phrase';
      const lastE = Math.max(...p.words.map((w) => w.e));
      const lv = caps.look === 'glow-stack' && T > lastE ? prog(T, Math.max(lastE, p.e - 0.2), 0.2) : 0;   // glow-stack: all leave together
      p.words.forEach((w, k) => {
        const s = spans[k]; if (!s) return;
        let { op, ty, bl, sc } = entrance(kind, T, (byPhrase ? p.s : w.s) - 0.04);
        if (lv) { op *= 1 - lv; bl += lv * 0.12; }
        op = +op.toFixed(3); ty = +ty.toFixed(3); sc = +sc.toFixed(3); const blur = +(bl * pxs[k]).toFixed(2);
        s.style.opacity = op;
        s.style.transform = ty || sc !== 1 ? `translateY(${ty}em) scale(${sc})` : '';
        s.style.filter = blur ? `blur(${blur}px)` : '';
        parts.push(op, ty, sc, blur);
      });
      if (slots.length) {   // keyword-slot: the latest spoken key word, swapping in place
        let a = -1; slots.forEach((x, j) => { if (T >= p.words[x.k].s - 0.04) a = j; });
        slots.forEach((x, j) => {
          const on = j === a; x.s.style.display = on ? '' : 'none';
          const g = on ? prog(T, p.words[x.k].s - 0.04, 0.16) : 0, sc = on ? +mix(0.7, 1, ease.back(g)).toFixed(3) : 1;
          x.s.style.transform = sc !== 1 ? `scale(${sc})` : '';
          parts.push(on ? 1 : 0, sc);
        });
      }
    }
    return {
      layer,
      seek(T) {
        const i = find(T);
        if (i < 0 || P[i].y == null || (P[i].v0 != null && T < P[i].v0) || (P[i].v1 != null && T >= P[i].v1)) { if (block) { block.remove(); block = null; cur = -1; } key = ''; return key; }
        if (i !== cur) { build(i); cur = i; }
        const p = P[i]; const parts = [i];
        if (v2) { seekV2(T, p, parts); key = parts.join('|'); return key; }
        p.words.forEach((w, k) => {
          const s = spans[k]; let op = 1, sc = 1, cls = '', hl = 0, clip = 0, tx = 0;
          if (caps.look === 'pop') {
            const a = prog(T, w.s - 0.04, 0.11); op = a > 0 ? 1 : 0; sc = op ? mix(0.72, 1, ease.back(a)) : 1;
            if (T >= w.s && T < w.e + 0.05) cls = 'now';
          } else if (caps.look === 'karaoke') {
            op = T >= w.s - 0.02 ? 1 : 0.42; if (T >= w.s - 0.02 && T < Math.max(w.e, (p.words[k + 1]?.s ?? w.e) - 0.02)) cls = 'now';
          } else if (caps.look === 'highlight') {   // M16 (HF caption-highlight): a box sweeps in behind the spoken word
            op = T >= w.s - 0.06 ? 1 : 0;
            hl = T < w.s - 0.03 ? 0 : T < w.e ? ease.out3(prog(T, w.s - 0.03, 0.09)) : 1 - prog(T, w.e, 0.1);
            if (T >= w.s - 0.03 && T < w.e) cls = 'now';
          } else if (caps.look === 'pill') {   // M16 (HF caption-pill-karaoke): the phrase in a pill, words light up as spoken
            op = 1; const nx = Math.max(w.e, (p.words[k + 1]?.s ?? w.e) - 0.02);
            cls = T >= w.s - 0.02 && T < nx ? 'now' : T >= nx ? 'said' : '';
          } else if (caps.look === 'wipe') {   // M16 (HF caption-clip-wipe): each word wipes on left to right
            op = 1; clip = +((1 - ease.out3(prog(T, w.s - 0.05, 0.14))) * 100).toFixed(1);
            cls = T >= w.s && T < w.e + 0.05 ? 'now' : T >= w.e + 0.05 ? 'said' : '';
          } else if (caps.look === 'neon') {   // M16 (HF caption-neon-glow): glowing words, the spoken one in the accent
            op = T >= w.s - 0.04 ? 1 : 0; if (T >= w.s - 0.04 && T < w.e + 0.05) cls = 'now';
          } else if (caps.look === 'slam') {   // M16 (HF caption-kinetic-slam): one big word at a time, from alternating sides
            const a = prog(T, w.s - 0.06, 0.16); op = a > 0 ? 1 : 0;
            if (op) { tx = +((1 - ease.out5(a)) * (i % 2 ? 1 : -1) * 0.9).toFixed(3); sc = mix(1.5, 1, ease.out5(a)); }
          } else if (caps.look === 'stacked') {   // M23: the small line with the phrase, the big line 0.5 s later (or when its words start)
            const bs = p.big != null ? p.big : Math.max(1, p.words.length - 1);
            const tb = Math.max(p.s + 0.5, p.words[bs].s - 0.05);
            const a = k < bs ? prog(T, p.s - 0.04, 0.14) : prog(T, tb, 0.18);
            op = a > 0 ? +Math.min(1, a * 2).toFixed(3) : 0; sc = op ? mix(k < bs ? 0.9 : 0.7, 1, ease.back(a)) : 1;
          } else { op = 1; }
          sc = +sc.toFixed(3); hl = +hl.toFixed(3);
          s.style.opacity = op;
          s.style.transform = sc === 1 && !tx ? '' : `${tx ? `translateX(${tx}em) ` : ''}scale(${sc})`;
          if (hl || s.style.getPropertyValue('--hl')) s.style.setProperty('--hl', String(hl));
          if (caps.look === 'wipe') s.style.clipPath = clip ? `inset(-0.2em ${clip}% -0.2em -0.1em)` : '';
          if (s.dataset.st !== cls) { s.classList.toggle('now', cls === 'now'); s.classList.toggle('said', cls === 'said'); s.dataset.st = cls; }
          parts.push(op, sc, cls, hl, clip, tx);
        });
        key = parts.join('|');
        return key;
      },
    };
  }
  /** M30 caption check-page: the shown caption block's text boxes, colours (text, outline, shadows, boxes) and fonts. */
  MG.capInspect = () => {
    const b = MG.caps?.layer?.querySelector('.cap'); if (!b) return null;
    const colors = new Set(), fonts = new Set(), texts = [];
    for (const e of [b, ...b.querySelectorAll('*')]) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (e.dataset.text && +cs.opacity <= 0.01) continue;
      colors.add(cs.color);
      if (cs.backgroundColor) colors.add(cs.backgroundColor);
      if (parseFloat(cs.webkitTextStrokeWidth) > 0) colors.add(cs.webkitTextStrokeColor);
      if (cs.textShadow && cs.textShadow !== 'none') colors.add(cs.textShadow);
      if (e.dataset.text) {
        fonts.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
        const r = e.getBoundingClientRect();
        texts.push({ text: e.textContent, x: r.x, y: r.y, w: r.width, h: r.height, size: parseFloat(cs.fontSize) });
      }
    }
    return { top: b.getBoundingClientRect().top, texts, colors: [...colors], fonts: [...fonts] };
  };
  /** M30: the caption layer's exact DOM state (the seek-order check compares it). */
  MG.capState = () => (MG.caps?.layer ? [MG.caps.layer, ...MG.caps.layer.querySelectorAll('*')].map((e) => `${e.tagName}.${e.getAttribute('class') || ''}[${e.getAttribute('style') || ''}]${[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ')}`).join('\n') : '');

  // ---------- load + seek ----------
  MG.load = async (B, opts = {}) => {
    const stage = document.getElementById('stage');
    for (const x of MG.graphics) x.inst?.dispose?.();   // M17: free the old 3D scenes (the shared WebGL context stays)
    stage.innerHTML = ''; stage.style.width = `${B.W}px`; stage.style.height = `${B.H}px`;
    await applyDesign(B.design, B.fontBase);
    const c = { W: B.W, H: B.H, u: Math.min(B.W, B.H) / 1080, format: B.format, design: B.design, h, ease, prog, mix, clamp, fit: MG.fit, env: MG.env };
    stage.style.setProperty('--u', String(c.u));
    MG.ctx = c; MG.bundle = B; MG.mode = opts.mode || 'all'; MG.graphics = []; MG.caps = null;
    MG.base = B.base || '';   // M30 card kit / boards: pictures and logos are job files (gfx/assets/…), loaded from the bundle's base
    const want = MG.mode === 'beat' ? B.graphics.filter((g) => g.id === opts.beat) : MG.mode === 'captions' ? [] : B.graphics;
    const need = (g) => g.script && (!MG.templates[g.template] || (g.params?.inner && !MG.templates[g.params.inner]));   // night-class: a library template drawn inside it
    for (const g of [...want, ...want.flatMap((x) => Object.values(x.altSpecs || {}))]) if (need(g)) await loadScript(B.base + g.script + (B.bust ? `?v=${B.bust}` : ''));
    for (const g of want) MG.graphics.push(await mountGraphic(stage, g, c));
    if (MG.mode !== 'beat' && B.captions && B.captions.on !== false && B.captions.phrases?.length) MG.caps = captionLayer(stage, B.captions, c);
    MG.seek(MG.mode === 'beat' ? -1 : -1);
    MG.ready = true;
    return MG.graphics.map((x) => ({ id: x.g.id, placed: x.g.placed, holdT: x.holdT }));
  };
  /** Studio: redraw one graphic with a new look (live preview of the look panel; the render reads the same look from spec.json). */
  MG.restyle = async (id, look) => {
    const i = MG.graphics.findIndex((x) => x.g.id === id); if (i < 0) return null;
    const old = MG.graphics[i], g = { ...old.g, look: look || null }; delete g.placed;
    old.inst?.dispose?.();
    const next = old.el.nextSibling, stage = old.el.parentNode; old.el.remove();
    const x = await mountGraphic(stage, g, MG.ctx); if (next) stage.insertBefore(x.el, next);
    MG.graphics[i] = x;
    return { id, placed: g.placed };
  };
  /** Studio: draw another version of a graphic in its place (spec altSpecs; the render reads gfx.json "use"). */
  MG.swap = async (id, g2) => {
    const i = MG.graphics.findIndex((x) => x.g.id === id); if (i < 0 || !g2) return null;
    const old = MG.graphics[i], g = { ...g2, id }; delete g.placed;
    old.inst?.dispose?.();
    const next = old.el.nextSibling, stage = old.el.parentNode; old.el.remove();
    const x = await mountGraphic(stage, g, MG.ctx); if (next) stage.insertBefore(x.el, next);
    MG.graphics[i] = x;
    return { id };
  };
  /** Studio: which graphic is drawn at stage pixel (px, py), topmost first. */
  MG.hitAt = (px, py) => { for (const x of [...MG.graphics].reverse()) { if (x.el.style.display === 'none') continue; const r = x.el.getBoundingClientRect(); if (px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height) return x.g.id; } return null; };
  MG.boxOf = (id) => { const x = MG.graphics.find((y) => y.g.id === id); if (!x || x.el.style.display === 'none') return null; const r = x.el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  /** 'all': t is cut time; 'beat': t is seconds since the graphic's on; 'captions': cut time, returns a state key. */
  MG.seek = (t) => {
    if (MG.mode === 'beat') { for (const x of MG.graphics) x.seek(t); return ''; }
    for (const x of MG.graphics) x.seek(t - x.g.on);
    return MG.caps ? MG.caps.seek(t) : '';
  };
  /** For check-page: every text element now on screen, with its box and resolved styles. */
  const deepAll = (root) => { const out = []; const walk = (n) => { for (const e of n.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) walk(e.shadowRoot); } }; walk(root); return out; };
  /** Exact state of one graphic (or all): every element's tag, classes, inline style and own text, shadow roots included.
   *  Seek-order checks compare this (a changed number in small text is only ~20 pixels: below screenshot noise). */
  MG.state = (id) => MG.graphics.filter((x) => !id || x.g.id === id).map((x) => deepAll(x.el).map((e) => `${e.tagName}.${e.getAttribute('class') || ''}[${e.getAttribute('style') || ''}]${[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ')}`).join('\n')).join('\n---\n');
  MG.inspect = () => {
    const out = [];
    for (const x of MG.graphics) {
      if (x.el.style.display === 'none') continue;
      const r0 = x.el.getBoundingClientRect();
      const colors = new Set(), fonts = new Set();
      const all = deepAll(x.el), ts = x.inst?.textScale || 1;
      all.forEach((e) => {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        colors.add(cs.color);
        if (cs.backgroundColor) colors.add(cs.backgroundColor);
        if (parseFloat(cs.borderTopWidth) > 0) colors.add(cs.borderTopColor);
        if (parseFloat(cs.borderLeftWidth) > 0) colors.add(cs.borderLeftColor);
        if (e.dataset.text) fonts.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
      });
      const texts = all.filter((e) => e.dataset && e.dataset.text && getComputedStyle(e).display !== 'none').map((e) => {
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        return { text: e.textContent, check: e.dataset.text !== 'nocheck', x: r.x, y: r.y, w: r.width, h: r.height, size: parseFloat(cs.fontSize) * ts * (x.g.placed?.scale || 1), opacity: +cs.opacity, color: cs.color };
      });
      out.push({ id: x.g.id, box: { x: r0.x, y: r0.y, w: r0.width, h: r0.height }, texts, colors: [...colors], fonts: [...fonts] });
    }
    return out;
  };
})();
