// K3 kallaway graphics kit: kw-scene = the whole graphics field of one panel beat (dot-grid ground, a typed title, word-timed
// elements on one big canvas, a camera that whips / pushes / pulls back). Drawn over the FULL 1080x1920 frame; the K2 speaker
// panel + cut-out go on top of the bottom part, so nothing important below canvas y ~1250 (the caption baseline is ~1305).
// A pure function of t (seconds since the beat's on): no state between seeks, no timers, no random numbers (seeded MG.rng only), no network.
// Spec (gfx.json graphics.<id>.params.scene; without one the scene is built from the beat's items = auto layout):
//   { theme: "dark"|"light", focus: [540, 760],
//     title: "Line one | Line *Two*" | { lines: [..], mark: "bar"|"underline"|"none", markLine: 2, at: 0, words: [t..], out },
//     titles: [ {…, at} ]  (a later title cuts over the earlier one),
//     elements: [{ id, kind, x, y, w?, h?, at, out?, enter?: "pop"|"fade"|"rise"|"none", blur?: true, reveal?: s, … }],
//     camera: [{ at, x, y, zoom, move: "whip"|"ease"|"cut", dur? }] }
// Canvas units = px at 1080 wide, origin top-left of the canvas; (x, y) is an element's CENTRE. The camera's (x, y) is the
// canvas point shown at the focus (540, 760 by default); zoom 1 + camera (540, 760) = canvas px are screen px.
// Kinds: box node icon line pill chip list counter pulse phone card grid ring crowd doc cta text scanner (README: STYLE.md
// "## Graphics kit (K3)"). Colours / fonts: var(--token) only (presets/kallaway/design.json).
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const NS = 'http://www.w3.org/2000/svg';
  const f2 = (v) => (+v).toFixed(2);
  const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v)); if (parent) parent.appendChild(e); return e; };
  const seedOf = (s) => { let x = 2166136261; for (const ch of String(s)) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; } return x; };

  // ---------- styles (@N = N canvas px, scaled by --u) ----------
  const CSS = `
.kw-host{--white:var(--ink);--black:var(--paper)}
.kw-root{position:absolute;left:0;top:0;overflow:hidden;color:var(--ink);font-family:var(--font-text);background-color:var(--paper)}
.kw-root.kw-light{--ink:var(--lightInk);--paper:var(--lightPaper);--muted:var(--lightMuted);--accent2:var(--lightGood);--dots:var(--lightDots);--line:var(--lightLine)}
.kw-ground{position:absolute;inset:0}
.kw-view{position:absolute;inset:0;overflow:hidden}
.kw-cam{position:absolute;left:0;top:0;width:1px;height:1px;transform-origin:0 0}
.kw-svg{position:absolute;left:0;top:0;overflow:visible}
.kw-el{position:absolute;left:0;top:0;transform-origin:50% 50%}
.kw-fx{position:absolute;inset:0;pointer-events:none}
.kw-streak{position:absolute;left:0;height:@3;background-image:linear-gradient(90deg,transparent,var(--streak) 30%,var(--streak) 70%,transparent);box-shadow:var(--edgeGlow)}
.kw-title{position:absolute;left:0;text-align:center;font-family:var(--font-display);font-weight:800;letter-spacing:-0.035em;color:var(--ink);white-space:nowrap}
.kw-tl{display:block}
.kw-tli{display:inline-block;position:relative;z-index:0}
.kw-w{display:inline-block;text-shadow:var(--glow)}
.kw-serif{font-family:var(--font-serif);font-style:italic;font-weight:400;letter-spacing:0;font-size:1.12em;line-height:0.9}
.kw-bar{position:absolute;z-index:-1;background-color:var(--accent);transform-origin:0 50%}
.kw-ul{position:absolute;z-index:-1;background-color:var(--accent);transform-origin:0 50%;height:@4}
.kw-cursor{position:absolute;width:@4;background-color:var(--accent)}
.kw-light .kw-red{color:var(--lightEmph)}
.kw-light .kw-w{text-shadow:none}
.kw-box{border:@2.5 solid var(--ink);background-color:var(--paper);padding:@10 @18;font-weight:700;font-size:@32;line-height:1.12;letter-spacing:-0.02em;text-align:center;white-space:nowrap}
.kw-box.red{background-color:var(--accent);border-color:var(--accent)}
.kw-box.green{border-color:var(--accent2)}
.kw-tag{position:absolute;left:50%;top:0;transform:translate(-50%,-62%);background-color:var(--accent);color:var(--white);font-weight:700;font-size:@30;padding:@2 @14;border-radius:@6;white-space:nowrap}
.kw-node{border:@2.5 solid var(--ink);background-color:var(--paper);border-radius:@8;padding:@12 @16;font-weight:800;font-size:@30;line-height:1.02;letter-spacing:-0.03em;text-align:center;display:flex;flex-direction:column;align-items:center;gap:@8}
.kw-dot{position:absolute;width:@18;height:@18;border-radius:50%;background-color:var(--accent);border:@2.5 solid var(--ink);box-shadow:var(--redGlow);transform:translate(-50%,-50%)}
.kw-icon{border-radius:50%;background-color:var(--paper);border:@2.5 solid var(--line);box-shadow:var(--edgeGlow);display:flex;align-items:center;justify-content:center}
.kw-icon.bare{border:0;box-shadow:none;background-color:transparent}
.kw-glyph{fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
.kw-glyph .fill{fill:currentColor;stroke:none}
.tone-red{color:var(--warnText)} .tone-green{color:var(--accent2)} .tone-white{color:var(--ink)} .tone-muted{color:var(--muted)}
.kw-pill{display:inline-block;background-color:var(--accent);color:var(--white);font-weight:800;font-size:@32;padding:@8 @22;border-radius:@999;white-space:nowrap;letter-spacing:-0.02em}
.kw-pill.green{background-color:var(--accent2);color:var(--black)}
.kw-sub{position:absolute;left:@10;top:0;transform:translateY(-70%);border:@2 solid var(--accent);background-color:var(--paper);color:var(--ink);font-weight:700;font-size:@30;padding:@0 @12;border-radius:@6;white-space:nowrap}
.kw-chip{display:flex;align-items:center;gap:@22;background-image:var(--chip);border-left:@9 solid var(--accent);border-radius:@14;padding:@16 @28;box-shadow:var(--lift);text-align:left}
.kw-chip .n{font-weight:800;font-size:@34;color:var(--muted);letter-spacing:-0.02em}
.kw-chip .l{font-family:var(--font-display);font-weight:800;font-size:@40;letter-spacing:-0.03em;color:var(--white)}
.kw-list{display:flex;flex-direction:column;gap:@18}
.kw-count-pill{background-color:var(--accent);color:var(--white);font-weight:800;font-size:@34;padding:@6 @18;border-radius:@10;border:@2 solid var(--ink);letter-spacing:-0.02em;white-space:nowrap}
.kw-count-pill.good{background-color:var(--accent2);color:var(--black)}
.kw-count-card{background-image:var(--glass);border:@1.5 solid var(--line);border-radius:@22;box-shadow:var(--edgeGlow);padding:@24 @30;text-align:left}
.kw-count-card .lab{font-weight:700;font-size:@30;color:var(--muted)}
.kw-count-card .num{font-family:var(--font-display);font-weight:800;font-size:@72;letter-spacing:-0.04em;line-height:1.05}
.kw-count-plain{font-family:var(--font-display);font-weight:800;font-size:@110;letter-spacing:-0.045em;text-shadow:var(--glow)}
.good-text{color:var(--accent2)}
.kw-pulse{border-radius:50%;background-color:var(--accent);border:@3 solid var(--ink)}
.kw-pulse.green{background-color:var(--accent2)}
.kw-phone{position:relative;border:@2.5 solid var(--ink);border-radius:@30;background-color:var(--black);box-shadow:var(--edgeGlow);overflow:hidden;color:var(--white)}
.kw-ph-head{display:flex;align-items:center;gap:@14;padding:@26 @18 @10}
.kw-ph-av{border-radius:50%;background-image:var(--placeholder);border:@2 solid var(--muted);flex:none}
.kw-ph-name{font-weight:800;font-size:@30;letter-spacing:-0.02em;white-space:nowrap}
.kw-ph-stats{display:flex;gap:@14;margin-top:@4}
.kw-ph-st{text-align:center;font-size:@20;font-weight:700;line-height:1.05}
.kw-ph-st i{display:block;font-style:normal;font-size:@15;color:var(--muted);font-weight:600}
.kw-ph-bar{height:@10;border-radius:@4;background-color:var(--muted);opacity:0.55}
.kw-ph-btns{display:flex;gap:@8;padding:@4 @18 @12}
.kw-ph-btns b{flex:1;height:@26;border-radius:@6;background-color:var(--muted);opacity:0.35}
.kw-ph-tabs{display:flex;justify-content:space-around;padding:@6 0 @8;color:var(--muted)}
.kw-ph-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:@3}
.kw-tile{aspect-ratio:3/4;background-image:var(--placeholder);background-size:cover;background-position:center}
.kw-card{position:relative;border:@1.5 solid var(--ink);border-radius:@14;background-color:var(--black);box-shadow:var(--edgeGlow);overflow:visible}
.kw-card .media{position:absolute;left:0;right:0;bottom:0;border-radius:0 0 @13 @13;overflow:hidden;background-image:var(--placeholder);display:flex;align-items:center;justify-content:center;color:var(--white)}
.kw-card .media img,.kw-card .media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.kw-card .ttl{margin:@26 @14 0;border:@2 solid var(--ink);padding:@6 @8;font-weight:800;font-size:@30;line-height:1.05;text-align:center;letter-spacing:-0.02em}
.kw-card.flash{border-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-ringline{fill:none;stroke-width:2.5;stroke-dasharray:3 9;stroke-linecap:round}
.kw-av{border-radius:50%;border:@2 solid var(--ink);background-image:var(--placeholder);background-size:cover;background-position:center;position:absolute;transform:translate(-50%,-50%);box-shadow:var(--edgeGlow)}
.kw-ringcard{position:absolute;transform:translate(-50%,-50%);border:@1.5 solid var(--ink);border-radius:@8;background-image:var(--placeholder);background-size:cover;background-position:center;box-shadow:var(--edgeGlow)}
.kw-center{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background-color:var(--accent);border:@2 solid var(--ink);border-radius:@10;padding:@10 @20;text-align:center;font-size:@44;line-height:0.95;box-shadow:var(--redGlow);color:var(--white)}
.kw-person{position:absolute;transform:translate(-50%,-50%)}
.kw-doc{background-color:var(--white);color:var(--black);border-radius:@12;padding:@28 @32;box-shadow:var(--lift);text-align:left}
.kw-doc .dt{font-family:var(--font-display);font-weight:800;font-size:@38;letter-spacing:-0.03em;margin-bottom:@14}
.kw-doc .dl{font-weight:700;font-size:@30;line-height:1.22;letter-spacing:-0.01em;margin-top:@6}
.kw-cta{background-color:var(--sheet);color:var(--black);border-radius:@26;padding:@34 @40 @40;text-align:center;box-shadow:var(--lift)}
.kw-cta .c1{font-family:var(--font-display);font-weight:800;font-size:@64;letter-spacing:-0.035em;line-height:1.05}
.kw-cta .c2{font-family:var(--font-display);font-weight:800;font-size:@46;letter-spacing:-0.03em;margin-top:@6}
.kw-cta .pages{position:relative;height:@300;margin-top:@26}
.kw-page{position:absolute;top:0;width:@200;height:@270;background-color:var(--white);border-radius:@8;border:@2 solid var(--muted);padding:@20 @16;box-shadow:var(--lift)}
.kw-page b{display:block;height:@9;margin-bottom:@12;border-radius:@4;background-color:var(--muted);opacity:0.6}
.kw-page.flash{border-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-text{font-family:var(--font-display);font-weight:800;font-size:@56;letter-spacing:-0.035em;line-height:1.05;text-align:center;white-space:nowrap}
.kw-text.serif{font-family:var(--font-serif);font-style:italic;font-weight:400;letter-spacing:0;font-size:@64}
.kw-scan{position:absolute;overflow:hidden;transform:translate(-50%,-50%)}
.kw-scan .wash{position:absolute;left:0;top:0;bottom:0;background-color:var(--accent2);opacity:0.16}
.kw-scan .bar{position:absolute;top:0;bottom:0;width:@8;background-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-scan.red .wash,.kw-scan.red .bar{background-color:var(--accent);box-shadow:var(--redGlow)}
`.replace(/@(-?\d+(?:\.\d+)?)/g, 'calc(var(--u) * $1px)');
  const css = () => { if (document.getElementById('kw-css')) return; const s = document.createElement('style'); s.id = 'kw-css'; s.textContent = CSS; document.head.appendChild(s); };

  // ---------- icons (24-unit glyphs, drawn here: no logos, no downloads) ----------
  const ICONS = {
    anchor: '<circle cx="12" cy="4.6" r="2"/><path d="M12 6.6V21M8 10h8M4.5 13.5c0 4.2 3.3 7.5 7.5 7.5s7.5-3.3 7.5-7.5M2.8 15.4l1.7-1.9 1.9 1.7M17.6 15.2l1.9-1.7 1.7 1.9"/>',
    person: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
    brain: '<path d="M9.5 4a3 3 0 0 0-3 3 3 3 0 0 0-2.3 5 3 3 0 0 0 2.3 5 3 3 0 0 0 3 3 2.5 2.5 0 0 0 2.5-2.5V6.5A2.5 2.5 0 0 0 9.5 4zM14.5 4a3 3 0 0 1 3 3 3 3 0 0 1 2.3 5 3 3 0 0 1-2.3 5 3 3 0 0 1-3 3 2.5 2.5 0 0 1-2.5-2.5V6.5A2.5 2.5 0 0 1 14.5 4z"/>',
    doc: '<path d="M6 2.5h8.5l4.5 4.5v14.5H6zM14.5 2.5V7H19M9 11.5h7M9 15h7M9 18.5h4.5"/>',
    phone: '<rect x="6.5" y="2" width="11" height="20" rx="2.2"/><path d="M10.5 18.5h3"/>',
    play: '<path class="fill" d="M8 5v14l11-7z"/>',
    eye: '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    dollar: '<path d="M12 2v20M16.5 6H10a3.5 3.5 0 0 0 0 7h4a3.5 3.5 0 0 1 0 7H6.5"/>',
    chart: '<path d="M3 3v18h18M7 15.5l4-4.5 3 3 6-7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2.6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle class="fill" cx="12" cy="12" r="1.6"/>',
    check: '<path d="M4.5 12.5l4.8 4.8L19.5 7"/>',
    cross: '<path d="M6 6l12 12M18 6L6 18"/>',
    star: '<path d="M12 2.8l2.8 6.1 6.7.7-5 4.5 1.4 6.6L12 17.3l-5.9 3.4 1.4-6.6-5-4.5 6.7-.7z"/>',
    grid: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>',
    save: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
  };
  const glyph = (name, size, parent, stroke = 2) => {
    const s = svgEl('svg', { class: 'kw-glyph', viewBox: '0 0 24 24', width: f2(size), height: f2(size), 'stroke-width': stroke }, parent);
    s.innerHTML = ICONS[name] || ICONS.star; return s;
  };

  // ---------- rich text: "*phrase*" = Instrument Serif Italic; returns the word spans ----------
  function rich(e, text, wordCls = 'kw-w') {
    const words = []; let serif = false;
    String(text ?? '').split('*').forEach((seg, k) => {
      if (k > 0) serif = !serif;
      for (const part of seg.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { e.appendChild(document.createTextNode(' ')); continue; }
        const s = document.createElement('span'); s.className = `${wordCls}${serif ? ' kw-serif' : ''}`; s.textContent = part; e.appendChild(s); words.push(s);
      }
    });
    e.dataset.text = '1';
    return words;
  }
  const plain = (s) => String(s ?? '').replace(/\*/g, '');
  const wordTimes = (n, at, step, given) => Array.from({ length: n }, (_, i) => (Array.isArray(given) && given[i] != null ? +given[i] : at + i * step));
  // a typed word: fades from ~35 % with a blur to sharp white in ~0.14 s
  const typeWord = (s, t, wt, d = 0.14) => {
    const p = prog(t, wt, d);
    s.style.opacity = t < wt ? '0' : f2(mix(0.35, 1, ease.out3(p)));
    s.style.filter = p > 0 && p < 1 ? `blur(${f2((1 - p) * 0.09)}em)` : 'none';
  };

  MG.tpl('kw-scene', (el, g, c) => {
    css();
    el.classList.add('kw-host');
    const U = c.u, W = g.region.w, H = g.region.h, P = g.params || {}, D = c.design || {};
    const S = P.scene && typeof P.scene === 'object' ? P.scene : autoScene(g);
    const theme = S.theme || P.theme || 'dark', light = theme === 'light';
    const focus = Array.isArray(S.focus) ? S.focus : [540, 760];
    const px = (v) => `${f2(v * U)}px`;
    const root = h('div', `kw-root${light ? ' kw-light' : ''}`, el);
    Object.assign(root.style, { width: `${W}px`, height: `${H}px` });
    const ground = h('div', 'kw-ground', root);
    const view = h('div', 'kw-view', root);
    const cam = h('div', 'kw-cam', view);
    const fid = `kwmb-${String(g.id).replace(/[^\w-]/g, '')}-${seedOf(JSON.stringify(S)) % 1e6}`;
    const fsvg = svgEl('svg', { width: 0, height: 0, style: 'position:absolute' }, root);
    const blurF = svgEl('feGaussianBlur', { stdDeviation: '0 0' }, svgEl('filter', { id: fid, x: '-20%', y: '-20%', width: '140%', height: '140%' }, svgEl('defs', {}, fsvg)));
    const lineSvg = svgEl('svg', { class: 'kw-svg', width: 1, height: 1 }, cam);
    const defs = svgEl('defs', {}, lineSvg);
    const fx = h('div', 'kw-fx', root);
    const streak = h('div', 'kw-streak', fx);
    const pitch = parseFloat(getComputedStyle(root).getPropertyValue('--dotPitch')) || 20;

    // ---------- camera ----------
    const kfs = (Array.isArray(S.camera) ? S.camera : []).map((k) => ({ ...k, at: +k.at || 0 })).sort((a, b) => a.at - b.at);
    const home = { x: focus[0], y: focus[1], z: 1 };
    const DUR = { whip: 0.3, ease: 0.6, cut: 0 };
    const EASE = { whip: ease.inout, ease: ease.inout, cut: ease.lin, out: ease.out5, in: (p) => p * p * p, lin: ease.lin };
    const pose = (t) => {
      let p0 = { ...home };
      for (const k of kfs) {
        const tgt = { x: k.x ?? p0.x, y: k.y ?? p0.y, z: k.zoom ?? p0.z };
        if (k.at <= 0 && (k.move || 'cut') === 'cut') { p0 = tgt; continue; }
        if (t < k.at) break;
        const d = k.dur ?? DUR[k.move || 'ease'] ?? 0.6, e = (EASE[k.ease] || EASE[k.move || 'ease'] || ease.inout)(d > 0 ? prog(t, k.at, d) : 1);
        p0 = { x: mix(p0.x, tgt.x, e), y: mix(p0.y, tgt.y, e), z: Math.exp(mix(Math.log(p0.z), Math.log(tgt.z), e)) };
      }
      return p0;
    };
    const toCanvas = (sx, sy, q) => ({ x: q.x + (sx - focus[0]) / q.z, y: q.y + (sy - focus[1]) / q.z });   // screen (1080 units) → canvas

    // ---------- elements ----------
    const specs = (S.elements || []).map((e, i) => ({ ...e, id: e.id ?? `e${i}`, at: +e.at || 0 }));
    const byId = {}; const els = [];
    const imgs = [];
    const srcOf = (p) => (/^(file:|data:)/.test(p) ? p : /^https?:/i.test(p) ? null : (MG.base || '') + p);   // no network
    const media = (parent, file, kind) => {
      const src = file ? srcOf(file) : null; if (!src) return null;
      const m = document.createElement(kind === 'video' ? 'video' : 'img'); m.src = src;
      if (kind === 'video') { m.muted = true; m.preload = 'auto'; imgs.push(new Promise((r) => { m.onloadeddata = r; m.onerror = r; })); } else imgs.push(new Promise((r) => { if (m.complete) r(); m.onload = r; m.onerror = r; }));
      parent.appendChild(m); return m;
    };
    const bgImg = (e, file) => { const src = file ? srcOf(file) : null; if (src) { e.style.backgroundImage = `url("${src}")`; const im = new Image(); im.src = src; imgs.push(new Promise((r) => { im.onload = r; im.onerror = r; })); } };

    const BUILD = {
      box(E, w) {
        const b = h('div', `kw-box${E.tone ? ` ${E.tone}` : ''}`, w);
        if (E.w) { b.style.width = px(E.w); b.style.whiteSpace = 'normal'; }
        if (E.size) b.style.fontSize = px(E.size);
        const words = rich(b, E.text);
        if (E.tag) h('div', 'kw-tag', w, plain(E.tag));
        const wt = wordTimes(words.length, E.at + 0.1, E.step ?? 0.07, E.words);
        return { seek(t) { words.forEach((s, i) => (E.type === false ? (s.style.opacity = '1', s.style.filter = 'none') : typeWord(s, t, wt[i]))); }, end: (wt.at(-1) ?? E.at) + 0.2 };
      },
      node(E, w) {
        const b = h('div', 'kw-node', w); b.style.position = 'relative';
        if (E.w) b.style.width = px(E.w);
        if (E.icon) { const ic = h('div', `tone-${E.tone || 'red'}`, b); glyph(E.icon, (E.iconSize || 56) * U, ic); }
        if (E.text) { const tx = h('div', '', b); rich(tx, E.text, 'kw-nw'); if (E.size) tx.style.fontSize = px(E.size); }
        if (E.dot) for (const side of [].concat(E.dot === true ? 'top' : E.dot)) { const d = h('div', 'kw-dot', b); const pos = { top: ['50%', '0%'], bottom: ['50%', '100%'], left: ['0%', '50%'], right: ['100%', '50%'] }[side] || ['50%', '0%']; d.style.left = pos[0]; d.style.top = pos[1]; }
        return {};
      },
      icon(E, w) {
        const size = E.w || 130, b = h('div', `kw-icon${E.ring === false ? ' bare' : ''} tone-${E.tone || 'red'}`, w);
        Object.assign(b.style, { width: px(size), height: px(size) });
        glyph(E.icon || E.glyph || 'star', size * (E.ring === false ? 1 : 0.56) * U, b, E.stroke || 2);
        return { circle: true };
      },
      pill(E, w) {
        const b = h('div', `kw-pill${E.tone === 'green' ? ' green' : ''}`, w); b.style.position = 'relative';
        if (E.size) b.style.fontSize = px(E.size);
        rich(b, E.text);
        if (E.sub) h('div', 'kw-sub', w, plain(E.sub));
        return {};
      },
      chip(E, w) {
        const b = chipEl(E, w, E.n ?? E.index ?? 1);
        if (E.w) b.style.width = px(E.w);
        return {};
      },
      list(E, w) {
        const L = h('div', 'kw-list', w); if (E.w) L.style.width = px(E.w); else L.style.width = px(760);
        const items = (E.items || []).map((it, i) => (typeof it === 'object' ? { text: it.text, at: it.at } : { text: it, at: (E.times || [])[i] }));
        const rows = items.map((it, i) => { const ch = chipEl({ text: it.text }, L, i + (E.start || 1)); return { ch, lab: ch.querySelector('.l'), at: it.at != null ? +it.at : E.at + 0.25 + i * 0.25 }; });
        const A = E.active && E.active.index != null ? { i: +E.active.index, at: +E.active.at } : null;
        const headY = E.headerY ?? S.headerY ?? 170;
        let rel = null;   // chip centres relative to the list centre (canvas units), measured once
        return {
          seek(t, q) {
            if (!rel) { const lw = L.offsetWidth / U, lh = L.offsetHeight / U; rel = rows.map((r) => ({ x: (r.ch.offsetLeft + r.ch.offsetWidth / 2) / U - lw / 2, y: (r.ch.offsetTop + r.ch.offsetHeight / 2) / U - lh / 2 })); }
            rows.forEach((r, i) => {
              const s = prog(t, r.at - 0.15, 0.3);   // the label sharpens on its word
              r.lab.style.filter = s >= 1 ? 'none' : `blur(${f2((1 - ease.out3(s)) * 14 * U)}px)`;
              r.lab.style.opacity = f2(mix(0.55, 1, ease.out3(s)));
              const rowIn = ease.out3(prog(t, E.at + i * 0.06, 0.3));
              let tr = `translateY(${px((1 - rowIn) * 24)})`, op = rowIn, sc = 1;
              if (A) {
                const pa = prog(t, A.at, 0.45);
                if (i === A.i) {
                  const tgt = toCanvas(540, headY, q), from = { x: E.x + rel[i].x, y: E.y + rel[i].y }, e = ease.inout(pa);
                  sc = mix(1, 1.08 / q.z, e);
                  tr = `translate(${px((tgt.x - from.x) * e)}, ${px((tgt.y - from.y) * e)}) scale(${f2(sc)})`;
                } else op *= 1 - ease.out3(prog(t, A.at, 0.25));
              }
              r.ch.style.transform = tr; r.ch.style.opacity = f2(op);
            });
          },
          end: Math.max(E.at + 0.4, ...rows.map((r) => r.at + 0.3), A ? A.at + 0.5 : 0),
          hidesTitle: A ? A.at : null,
        };
      },
      counter(E, w) {
        const text = String(E.text ?? E.value ?? ''), ns = MG.m24 ? MG.m24.nums(text) : [], n = ns[ns.length - 1];
        const look = E.look || 'pill';
        let b, num;
        if (look === 'card') {
          b = h('div', 'kw-count-card', w); if (E.w) b.style.width = px(E.w);
          if (E.label) rich(h('div', 'lab', b), E.label);
          num = h('div', 'num', b, text);
          if (E.chart) {
            const cw = (E.w || 420) - 60, ch = 120, r = MG.rng(seedOf(E.id)), pts = Array.from({ length: 9 }, (_, i) => [i / 8 * cw, ch - (0.08 + 0.84 * (i / 8) ** 1.6 + (r() - 0.5) * 0.12) * ch]);
            const sv = svgEl('svg', { width: f2(cw * U), height: f2(ch * U), viewBox: `0 0 ${cw} ${ch}`, style: 'display:block;margin-top:calc(var(--u)*12px);overflow:visible' }, b);
            const pth = svgEl('path', { d: `M ${pts.map((p) => p.map(f2).join(' ')).join(' L ')}`, fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', style: `stroke:var(--${E.tone === 'good' ? 'accent2' : 'accent'})` }, sv);
            b._chart = pth;
          }
        } else if (look === 'plain') { b = h('div', 'kw-count-plain', w); num = b; num.textContent = text; num.dataset.text = '1'; }
        else { b = h('div', 'kw-count-pill', w); num = b; num.textContent = text; num.dataset.text = '1'; }
        if (num !== b) num.dataset.text = '1';
        if (E.size) num.style.fontSize = px(E.size);
        const from = E.from != null ? (MG.m24.nums(String(E.from)).at(-1)?.value ?? +E.from) : 0, dur = E.dur ?? 1.0, t0 = E.at + 0.05;
        const fmtAt = (v) => (n ? text.slice(0, n.i) + MG.m24.fmt(v, n) + text.slice(n.i + n.len) : text);
        return {
          seek(t) {
            const p = prog(t, t0, dur), land = p >= 1;
            num.textContent = !n || land ? text : fmtAt(mix(from, n.value, ease.out3(p)));
            const good = E.tone === 'good' && land;
            if (look === 'pill') b.classList.toggle('good', good); else num.classList.toggle('good-text', good);
            const bump = land ? 1 + 0.08 * (1 - ease.out3(prog(t, t0 + dur, 0.25))) : 1;
            num.style.transform = bump !== 1 ? `scale(${f2(bump)})` : 'none';
            if (b._chart) b._chart.setAttribute('stroke-dashoffset', f2(1 - ease.inout(prog(t, t0, dur))));
          },
          end: t0 + dur + 0.3,
        };
      },
      pulse(E, w) {
        const size = E.w || 200, b = h('div', `kw-pulse${E.tone === 'green' ? ' green' : ''}`, w);
        Object.assign(b.style, { width: px(size), height: px(size) });
        return {
          own: true,
          seek(t) {
            const lt = t - E.at, d = E.dur ?? 0.62;
            const on = lt >= 0 && lt < d;
            w.style.display = on ? 'block' : 'none';
            const a = prog(lt, 0, 0.12), b2 = prog(lt, 0.12, d - 0.12);
            const sc = lt < 0.12 ? mix(0.2, 1, ease.out3(a)) : mix(1, 2.5, ease.out3(b2));
            w.style.transform = `translate(-50%,-50%) scale(${f2(sc)})`;
            w.style.opacity = f2(lt < 0.12 ? 1 : 0.8 * (1 - b2 * b2));
          },
          end: E.at + 0.65,
        };
      },
      phone(E, w) {
        const pw = E.w || 330, ph = E.h || pw * 1.85;
        const b = h('div', 'kw-phone', w); Object.assign(b.style, { width: px(pw), height: px(ph) });
        if (E.reel) {
          const m = h('div', 'kw-tile', b); Object.assign(m.style, { position: 'absolute', inset: '0', aspectRatio: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' });
          bgImg(m, E.image); if (!E.image) { const gl = h('div', 'tone-white', m); glyph('play', 70 * U, gl); }
        } else {
          const hd = h('div', 'kw-ph-head', b), av = h('div', 'kw-ph-av', hd); Object.assign(av.style, { width: px(pw * 0.22), height: px(pw * 0.22) }); bgImg(av, E.avatar);
          const col = h('div', '', hd);
          if (E.name) h('div', 'kw-ph-name', col, E.name); else { const bar = h('div', 'kw-ph-bar', col); bar.style.width = px(pw * 0.4); }
          const st = h('div', 'kw-ph-stats', col);
          (Array.isArray(E.stats) && E.stats.length ? E.stats : [0, 1, 2]).forEach((s) => {
            const x = h('div', 'kw-ph-st', st);
            if (typeof s === 'object') { h('span', '', x, String(s.n ?? ''), true); h('i', '', x, String(s.l ?? ''), true); }   // decoration: phone micro-labels (not checked)
            else { const bar = h('div', 'kw-ph-bar', x); bar.style.width = px(pw * 0.13); }
          });
          const bt = h('div', 'kw-ph-btns', b); h('b', '', bt); h('b', '', bt);
          const tabs = h('div', 'kw-ph-tabs', b); for (const n of ['grid', 'play', 'save']) glyph(n, 24 * U, tabs);
          const gr = h('div', 'kw-ph-grid', b), tiles = E.tiles || [], N = E.n || 12, r = MG.rng(seedOf(`${E.id}tiles`));
          for (let i = 0; i < N; i++) { const tl = h('div', 'kw-tile', gr); if (tiles[i]) bgImg(tl, tiles[i]); else tl.style.opacity = f2(0.45 + r() * 0.55); }
        }
        let cnt = null;
        if (E.counter) {
          const cw = h('div', '', b.parentNode); Object.assign(cw.style, { position: 'absolute', left: '50%', top: '0', transform: 'translate(-50%,-55%)' });
          cnt = BUILD.counter({ id: `${E.id}-c`, at: E.at, look: 'pill', ...(typeof E.counter === 'object' ? E.counter : { text: E.counter }) }, cw);
        }
        return { seek(t) { cnt?.seek(t); }, end: cnt ? cnt.end : E.at + 0.6, enter: 'rise' };
      },
      card(E, w) { return cardEl(E, w); },
      grid(E, w) {
        const n = E.n || 6, cols = E.cols || 3, cw = E.cw || 220, chh = E.ch || 390, gap = E.gap ?? 26, rows = Math.ceil(n / cols);
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(cols * cw + (cols - 1) * gap), height: px(rows * chh + (rows - 1) * gap) });
        const cards = Array.from({ length: n }, (_, i) => {
          const cw2 = h('div', '', box); Object.assign(cw2.style, { position: 'absolute', left: px((i % cols) * (cw + gap)), top: px(Math.floor(i / cols) * (chh + gap)) });
          const k = cardEl({ id: `${E.id}-${i}`, w: cw, h: chh, image: (E.images || [])[i], video: (E.videos || [])[i] }, cw2);
          return { e: cw2, card: cw2.firstChild, k };
        });
        const st = E.stagger ?? 0.08;
        return {
          seek(t) {
            cards.forEach((x, i) => { const p = prog(t, E.at + i * st, 0.3); x.e.style.opacity = f2(ease.out3(p)); x.e.style.transform = `scale(${f2(mix(0.86, 1, ease.out3(p)))})`; x.k.seek?.(t);
              const fl = E.flash != null && +E.flash === i && t >= +E.flashAt && (E.flashHold || t < +E.flashAt + 0.6); x.card.classList.toggle('flash', !!fl); });
          },
          end: E.at + n * st + 0.3,
        };
      },
      ring(E, w) {
        const R = E.r || 330, n = E.n || 8, avatar = E.item === 'avatar', iw = E.iw || (avatar ? 110 : 120), ih = E.ih || (avatar ? iw : 200);
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(2 * R + iw), height: px(2 * R + ih) });
        const sv = svgEl('svg', { width: f2((2 * R + iw) * U), height: f2((2 * R + ih) * U), style: 'position:absolute;left:0;top:0;overflow:visible' }, box);
        svgEl('circle', { cx: f2((R + iw / 2) * U), cy: f2((R + ih / 2) * U), r: f2(R * U), class: 'kw-ringline', style: 'stroke:var(--line)', 'stroke-width': f2(2.5 * U), 'stroke-dasharray': `${f2(3 * U)} ${f2(9 * U)}` }, sv);
        const its = Array.from({ length: n }, (_, i) => { const e = h('div', avatar ? 'kw-av' : 'kw-ringcard', box); Object.assign(e.style, { width: px(iw), height: px(ih) }); bgImg(e, (E.images || [])[i]); if (!(E.images || [])[i]) e.style.opacity = '1'; return e; });
        let ctr = null;
        if (E.center) { ctr = h('div', 'kw-center', box); rich(ctr, E.center); }
        const st = E.stagger ?? 0.05, spin = E.spin ?? 8;
        return {
          seek(t) {
            const a0 = ((E.angle ?? -90) + spin * Math.max(0, t - E.at)) * Math.PI / 180;
            its.forEach((e, i) => { const a = a0 + (i / n) * Math.PI * 2, p = ease.out3(prog(t, E.at + i * st, 0.3));
              e.style.left = px(R + iw / 2 + Math.cos(a) * R); e.style.top = px(R + ih / 2 + Math.sin(a) * R); e.style.opacity = f2(p); e.style.transform = `translate(-50%,-50%) scale(${f2(mix(0.6, 1, p))})`; });
            if (ctr) { const p = prog(t, E.centerAt ?? E.at + 0.3, 0.3); ctr.style.opacity = f2(ease.out3(p)); ctr.style.transform = `translate(-50%,-50%) scale(${f2(mix(0.7, 1, ease.back(p)))})`; }
          },
          end: E.at + n * st + 0.6,
        };
      },
      crowd(E, w) {
        const R = E.r || 260, n = E.n || 16, sz = E.iw || 64, rings = E.rings || 1;
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(2 * R + sz), height: px(2 * R + sz) });
        const ppl = [];
        for (let k = 0; k < rings; k++) { const rr = R * (1 - k * 0.42), m = Math.max(5, Math.round(n * (1 - k * 0.42))); for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + (i / m) * Math.PI * 2 + k * 0.3; const e = h('div', 'kw-person tone-white', box); Object.assign(e.style, { left: px(R + sz / 2 + Math.cos(a) * rr), top: px(R + sz / 2 + Math.sin(a) * rr) }); glyph('person', sz * U, e, 2.2); ppl.push(e); } }
        const r = MG.rng(seedOf(`${E.id}red`)), order = ppl.map((_, i) => [r(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), redSet = new Map(order.slice(0, E.red || 0).map((i, k) => [i, k]));
        return {
          seek(t) {
            ppl.forEach((e, i) => { const p = prog(t, E.at + i * 0.025, 0.25); e.style.opacity = f2(ease.out3(p)); const k = redSet.get(i); const red = k != null && t >= (E.redAt ?? E.at + 1) + k * 0.05; e.className = `kw-person ${red ? 'tone-red' : 'tone-white'}`; });
          },
          end: Math.max(E.at + ppl.length * 0.025 + 0.3, (E.redAt ?? 0) + (E.red || 0) * 0.05 + 0.1),
        };
      },
      doc(E, w) {
        const b = h('div', 'kw-doc', w); b.style.width = px(E.w || 560);
        if (E.title) rich(h('div', 'dt', b), E.title);
        const words = []; for (const ln of E.lines || []) words.push(...rich(h('div', 'dl', b), ln));
        const wt = wordTimes(words.length, E.at + 0.35, E.step ?? 0.12, E.words);
        return { seek(t) { words.forEach((s, i) => typeWord(s, t, wt[i], 0.1)); }, end: (wt.at(-1) ?? E.at) + 0.2 };
      },
      cta(E, w) {
        const b = h('div', 'kw-cta', w); b.style.width = px(E.w || 900);
        const kw = E.keyword || 'Guide';
        const c1 = h('div', 'c1', b); rich(c1, `Comment "*${kw}*"`);
        let c2 = null; if (E.sub || E.text) { c2 = h('div', 'c2', b); rich(c2, E.sub || E.text); }
        const pn = E.pages ?? 3; let pages = [];
        if (pn) {
          const pg = h('div', 'pages', b), pw = 200, span = Math.min((E.w || 900) - 80 - pw, pn * 150);
          pages = Array.from({ length: pn }, (_, i) => { const p = h('div', 'kw-page', pg); p.style.left = `calc(50% - ${px(pw / 2)} + ${px((pn > 1 ? i / (pn - 1) - 0.5 : 0) * span)})`; p.style.zIndex = String(i); for (let k = 0; k < 9; k++) { const bl = h('b', '', p); bl.style.width = `${[100, 82, 94, 70, 100, 88, 60, 96, 74][k]}%`; } return p; });
        }
        return {
          seek(t) {
            pages.forEach((p, i) => { const s = E.at + 0.5 + i * 0.15, q = prog(t, s, 0.35); p.style.opacity = f2(ease.out3(q)); p.style.transform = `translateY(${px((1 - ease.out3(q)) * -90)}) rotate(${f2((i - (pages.length - 1) / 2) * 4)}deg)`; p.classList.toggle('flash', t >= s + 0.45 && t < s + 0.9); });
          },
          end: E.at + 0.5 + pn * 0.15 + 0.4,
        };
      },
      text(E, w) {
        const b = h('div', `kw-text${E.style === 'serif' ? ' serif' : ''} tone-${E.tone || 'white'}`, w);
        if (E.size) b.style.fontSize = px(E.size);
        const words = rich(b, E.text);
        const wt = wordTimes(words.length, E.at, E.step ?? 0.08, E.words);
        return { seek(t) { words.forEach((s, i) => (E.type === false ? (s.style.opacity = '1', s.style.filter = 'none') : typeWord(s, t, wt[i]))); }, end: (wt.at(-1) ?? E.at) + 0.2 };
      },
      scanner(E, w) {
        const T = E.target && byId[E.target];
        const R = T ? { x: T.x, y: T.y, w: T.w + 16, h: T.h + 16 } : { x: E.x, y: E.y, w: E.w || 400, h: E.h || 200 };
        E.x = R.x; E.y = R.y;
        const b = h('div', `kw-scan${E.tone === 'red' ? ' red' : ''}`, w); Object.assign(b.style, { width: px(R.w), height: px(R.h), left: '0', top: '0', position: 'relative', transform: 'none' });
        const wash = h('div', 'wash', b), bar = h('div', 'bar', b);
        const dur = E.dur ?? 0.8;
        return {
          seek(t) { const p = ease.inout(prog(t, E.at, dur)), x = p * R.w; wash.style.width = px(x); bar.style.left = px(x - 4); b.style.opacity = f2(1 - prog(t, E.at + dur + (E.hold ?? 0.3), 0.25)); },
          end: E.at + dur, z: 5,
        };
      },
    };
    function chipEl(E, parent, n) {
      const b = h('div', 'kw-chip', parent);
      h('div', 'n', b, String(n).padStart(2, '0'), true);   // index badge: decoration, not a spoken number
      const l = h('div', 'l', b); rich(l, E.text);
      return b;
    }
    function cardEl(E, parent) {
      const cw = E.w || 300, chh = E.h || 530;
      const b = h('div', 'kw-card', parent); Object.assign(b.style, { width: px(cw), height: px(chh) });
      if (E.tag) h('div', 'kw-tag', b, plain(E.tag));
      let top = 0;
      if (E.title) { const tt = h('div', 'ttl', b); rich(tt, E.title); top = 1; }
      const m = h('div', 'media', b);
      m.style.top = top ? px(150) : '0';
      if (!top) m.style.borderRadius = px(13);
      const vid = media(m, E.video, 'video') || null;
      if (!vid && !media(m, E.image, 'img')) { const gl = h('div', 'tone-white', m); gl.style.opacity = '0.75'; glyph('play', 54 * U, gl); }
      return { seek(t) { if (vid) { const want = Math.max(0, t - E.at); if (Math.abs(vid.currentTime - want) > 0.02) vid.currentTime = want; } }, end: E.at + 0.5 };
    }

    // lines after the boxes they join (but drawn under them: the SVG is first in the camera layer)
    for (const E of specs.filter((e) => e.kind !== 'line')) {
      const w = h('div', 'kw-el', cam);
      const k = (BUILD[E.kind] || BUILD.box)(E, w);
      const o = { E, w, k, texts: [] };
      els.push(o);
      byId[E.id] = o;
    }
    // measure (canvas units), place
    for (const o of els) {
      o.wd = o.w.offsetWidth / U; o.ht = o.w.offsetHeight / U;
      o.x = +o.E.x || 0; o.y = +o.E.y || 0;
      Object.assign(o.w.style, { left: px(o.x), top: px(o.y) });
      if (o.E.z != null || o.k.z) o.w.style.zIndex = String(o.E.z ?? o.k.z);
      o.texts = [...o.w.querySelectorAll('[data-text]')].map((e) => [e, e.dataset.text]);
    }
    // the scanner was built before it could know its target's size: rebuild it now that sizes exist
    for (const o of els.filter((x) => x.E.kind === 'scanner' && x.E.target)) {
      const T = byId[o.E.target]; if (!T) continue;
      o.w.innerHTML = ''; const E2 = { ...o.E }; byId[o.E.target] = { ...T, w: T.wd, h: T.ht }; o.k = BUILD.scanner(E2, o.w); byId[o.E.target] = T;
      o.x = E2.x; o.y = E2.y; o.w.style.left = px(o.x); o.w.style.top = px(o.y); o.wd = o.w.offsetWidth / U; o.ht = o.w.offsetHeight / U;
    }
    const geo = (id) => { const o = byId[id]; return o ? { x: o.x, y: o.y, w: o.wd, h: o.ht, circle: !!o.k.circle } : null; };
    const endpoint = (ref, toward) => {
      if (Array.isArray(ref)) return { x: +ref[0], y: +ref[1] };
      const [id, side] = String(ref).split('.'), G = geo(id); if (!G) return { x: 0, y: 0 };
      if (side) { const s = { top: [0, -0.5], bottom: [0, 0.5], left: [-0.5, 0], right: [0.5, 0], center: [0, 0] }[side] || [0, 0]; return { x: G.x + s[0] * G.w, y: G.y + s[1] * G.h }; }
      if (!toward) return { x: G.x, y: G.y };
      const dx = toward.x - G.x, dy = toward.y - G.y, L = Math.hypot(dx, dy) || 1;
      if (G.circle) return { x: G.x + (dx / L) * G.w / 2, y: G.y + (dy / L) * G.h / 2 };
      const k = Math.min(Math.abs(dx) > 1e-6 ? G.w / 2 / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? G.h / 2 / Math.abs(dy) : Infinity);
      return { x: G.x + dx * k, y: G.y + dy * k };
    };
    const centreOf = (ref) => (Array.isArray(ref) ? { x: +ref[0], y: +ref[1] } : (() => { const [id, side] = String(ref).split('.'); return side ? endpoint(ref) : geo(id) || { x: 0, y: 0 }; })());
    const lines = specs.filter((e) => e.kind === 'line').map((E, i) => {
      const ca = centreOf(E.from), cb = centreOf(E.to), a = endpoint(E.from, cb), b = endpoint(E.to, ca);
      let d, mid;
      const route = E.route || (E.curve ? 'curve' : 'straight');
      if (route === 'curve') { const k = E.curve || 0.25, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, nx = -(b.y - a.y) * k, ny = (b.x - a.x) * k; d = `M ${f2(a.x * U)} ${f2(a.y * U)} Q ${f2((mx + nx) * U)} ${f2((my + ny) * U)} ${f2(b.x * U)} ${f2(b.y * U)}`; mid = { x: (a.x + 2 * (mx + nx) + b.x) / 4, y: (a.y + 2 * (my + ny) + b.y) / 4 }; }
      else if (route === 'elbow') { const mx = (a.x + b.x) / 2; d = `M ${f2(a.x * U)} ${f2(a.y * U)} H ${f2(mx * U)} V ${f2(b.y * U)} H ${f2(b.x * U)}`; mid = { x: mx, y: (a.y + b.y) / 2 }; }
      else if (route === 'hv') { d = `M ${f2(a.x * U)} ${f2(a.y * U)} H ${f2(b.x * U)} V ${f2(b.y * U)}`; mid = { x: b.x, y: a.y }; }
      else { d = `M ${f2(a.x * U)} ${f2(a.y * U)} L ${f2(b.x * U)} ${f2(b.y * U)}`; mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      const mid0 = `${fid}-m${i}`, mk = svgEl('mask', { id: mid0, maskUnits: 'userSpaceOnUse', x: -20000, y: -20000, width: 40000, height: 40000 }, defs);
      const mp = svgEl('path', { d, fill: 'none', stroke: 'white', 'stroke-width': f2(14 * U), pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, mk);
      const dotted = E.style !== 'solid' && (E.style === 'dotted' || E.dotted !== false);
      const tone = E.tone === 'red' ? 'accent' : E.tone === 'green' ? 'accent2' : 'line';
      const path = svgEl('path', { d, fill: 'none', 'stroke-width': f2((E.width || 2.5) * U), 'stroke-linecap': 'round', mask: `url(#${mid0})`, style: `stroke:var(--${tone})`, ...(dotted ? { 'stroke-dasharray': `${f2(7 * U)} ${f2(8 * U)}` } : {}) }, lineSvg);
      const ends = [];
      for (const which of E.dots === 'both' ? ['a', 'b'] : E.dots ? [E.dots === 'start' ? 'a' : 'b'] : []) { const p = which === 'a' ? a : b; ends.push({ which, c: svgEl('circle', { cx: f2(p.x * U), cy: f2(p.y * U), r: f2(9 * U), 'stroke-width': f2(2.5 * U), style: 'fill:var(--accent);stroke:var(--ink)' }, lineSvg) }); }
      let lab = null;
      if (E.label) { const w = h('div', 'kw-el', cam); const k = BUILD.box({ text: E.label, at: (E.at || 0) + (E.dur ?? 0.45) * 0.5, type: E.labelType ?? true, size: E.labelSize }, w); lab = { w, k }; Object.assign(w.style, { left: px(mid.x), top: px(mid.y) }); lab.texts = [...w.querySelectorAll('[data-text]')].map((e) => [e, e.dataset.text]); }
      return { E, path, mp, ends, lab, dur: E.dur ?? 0.45 };
    });

    // ---------- title(s) ----------
    const TD = D.title || {};
    const tdefs = (Array.isArray(S.titles) ? S.titles : S.title != null ? [S.title] : g.title != null && !P.scene ? [g.title] : []).map((x) => (typeof x === 'string' ? { lines: x.split(/\s*\|\s*|\n/) } : { ...x }));
    tdefs.forEach((T, i) => { T.at = +T.at || 0; if (T.out == null && tdefs[i + 1]) T.out = +tdefs[i + 1].at || 0; });
    const titles = tdefs.map((T) => {
      const size = T.size || TD.size || 56, lh = TD.lineHeight || 1.04, top = T.top ?? TD.top ?? 132;
      const mark = T.mark || (T.markLine != null ? 'bar' : TD.mark || 'bar'), mline = (T.markLine ?? TD.markLine ?? 2) - 1;
      const box = h('div', 'kw-title', root); Object.assign(box.style, { top: px(top), width: `${W}px`, fontSize: px(size), lineHeight: String(lh) });
      const words = [], lineEls = [];
      (T.lines || []).forEach((ln, li) => {
        const l = h('div', 'kw-tl', box), inner = h('span', 'kw-tli', l);
        const isMark = li === mline && (T.lines.length > 1 || T.markLine != null || mark !== 'none');
        let bar = null;
        if (isMark && !light && mark === 'bar') bar = h('i', 'kw-bar', inner);
        if (isMark && mark === 'underline') bar = h('i', 'kw-ul', inner);
        const ws = rich(inner, ln);
        if (light && isMark && mark !== 'none') { const ser = ws.filter((s) => s.classList.contains('kw-serif')); (ser.length ? ser : ws).forEach((s) => s.classList.add('kw-red')); }
        ws.forEach((s) => words.push({ s, li }));
        lineEls.push({ l, inner, bar, ws });
      });
      // fit: a line wider than 980 units shrinks the whole title
      const maxW = Math.max(...lineEls.map((x) => x.inner.offsetWidth)) / U; if (maxW > 980) box.style.fontSize = px(size * 980 / maxW);
      const BP = TD.bar || { padY: 13, padX: 22 };
      for (const L of lineEls) if (L.bar) {
        const iw = L.inner.offsetWidth / U, ih = L.inner.offsetHeight / U;
        if (L.bar.classList.contains('kw-bar')) Object.assign(L.bar.style, { left: px(-BP.padX), top: px(ih * 0.5 - (size * 0.36 + BP.padY)), width: px(iw + 2 * BP.padX), height: px(size * 0.72 + 2 * BP.padY) });
        else Object.assign(L.bar.style, { left: px(-6), top: px(ih * 0.98), width: px(iw + 12) });
      }
      const n = words.length, step = (T.enterDur ?? TD.enterDur ?? 0.5) / Math.max(1, n);
      const wt = wordTimes(n, T.at, step, T.words);
      // each word's span in its line (for the bar wipe and the cursor)
      const geom = words.map((w) => ({ l: w.s.offsetLeft / U, r: (w.s.offsetLeft + w.s.offsetWidth) / U, y: w.s.offsetTop / U, hh: w.s.offsetHeight / U, li: w.li }));
      const cursor = TD.cursor !== false ? h('i', 'kw-cursor', box) : null;
      return { T, box, words, lineEls, wt, geom, size, end: (wt.at(-1) ?? T.at) + 0.18, cursor };
    });
    const hideAt = Math.min(Infinity, ...els.map((o) => (o.k.hidesTitle != null ? o.k.hidesTitle : Infinity)));

    // ---------- seek ----------
    const inFrame = (r, R0) => r.left >= R0.left - 1 && r.top >= R0.top - 1 && r.right <= R0.right + 1 && r.bottom <= R0.bottom + 1;
    const ENTER = { pop: 0.3, fade: 0.25, rise: 0.6, none: 0 };
    const holdT = Math.min(g.dur - 0.05, Math.max(0.5,
      ...els.map((o) => Math.max(o.E.at + (ENTER[o.E.enter || o.k.enter || 'pop'] ?? 0.3), o.k.end ?? 0, o.E.reveal != null ? +o.E.reveal + 0.35 : 0)).filter((x) => x < g.dur),
      ...lines.map((l) => l.E.at + l.dur + 0.3), ...titles.map((x) => x.end), ...kfs.map((k) => k.at + (k.dur ?? DUR[k.move || 'ease'] ?? 0.6) + 0.05)));
    return {
      holdT,
      ready: Promise.all([document.fonts.ready, ...imgs]),
      seek(t) {
        const q = pose(t), q0 = pose(t - 0.04);
        const tx = focus[0] * U - q.x * q.z * U, ty = focus[1] * U - q.y * q.z * U;
        cam.style.transform = `translate(${f2(tx)}px, ${f2(ty)}px) scale(${f2(q.z)})`;
        // motion blur + light streak while the camera moves fast
        const vx = (q.x - q0.x) * q.z, vy = (q.y - q0.y) * q.z, vz = Math.abs(Math.log(q.z / q0.z));
        const bx = Math.min(22, Math.abs(vx) * 0.16) * U, by = Math.min(22, Math.abs(vy) * 0.16) * U, bz = Math.min(8, vz * 160) * U;
        const sx = Math.max(bx, bz), sy = Math.max(by, bz);
        blurF.setAttribute('stdDeviation', `${f2(sx)} ${f2(sy)}`);
        cam.style.filter = sx > 0.4 || sy > 0.4 ? `url(#${fid})` : 'none';
        const so = clamp((Math.abs(vx) - 12) / 60);
        streak.style.opacity = f2(so);
        Object.assign(streak.style, { top: px(focus[1] - 1.5), width: `${W}px`, transform: `scaleX(${f2(mix(0.4, 1, so))})` });
        // ground: the dot grid moves with the camera
        const gp = pitch * q.z * U;
        ground.style.backgroundImage = light
          ? `linear-gradient(var(--dots) ${f2(1.5 * U)}px, transparent ${f2(1.5 * U)}px), linear-gradient(90deg, var(--dots) ${f2(1.5 * U)}px, transparent ${f2(1.5 * U)}px)`
          : `radial-gradient(circle, var(--dots) 0 ${f2(1.4 * U)}px, transparent ${f2(2 * U)}px)`;
        const gs = light ? gp * 3 : gp;
        ground.style.backgroundSize = `${f2(gs)}px ${f2(gs)}px`;
        ground.style.backgroundPosition = `${f2(((tx % gs) + gs) % gs)}px ${f2(((ty % gs) + gs) % gs)}px`;
        // elements
        for (const o of els) {
          const E = o.E, enter = E.enter || o.k.enter || 'pop', d = ENTER[enter] ?? 0.3;
          const gone = E.out != null && t >= +E.out + 0.2, before = t < E.at;
          if (o.k.own) { o.k.seek(t, q); if (gone) o.w.style.display = 'none'; continue; }
          o.w.style.display = before || gone ? 'none' : 'block';
          const p = d ? prog(t, E.at, d) : 1, po = E.out != null ? prog(t, +E.out, 0.2) : 0;
          let op = 1, sc = 1, dy = 0;
          if (enter === 'pop') { op = clamp(p * 2.5); sc = mix(0.86, 1, ease.back(p)); }
          else if (enter === 'fade') op = ease.out3(p);
          else if (enter === 'rise') { op = mix(0.35, 1, ease.out3(p)) * clamp(p * 4); sc = mix(0.62, 1, ease.out5(p)); dy = (1 - ease.out5(p)) * 60; }
          op *= 1 - po;
          o.w.style.opacity = f2(op);
          o.w.style.transform = `translate(-50%,-50%) translateY(${px(dy)}) scale(${f2(sc * (E.scale || 1))})`;
          const rv = E.blur ? (E.reveal != null ? prog(t, +E.reveal, 0.35) : 0) : 1;
          o.w.style.filter = rv < 1 ? `blur(${f2((1 - ease.out3(rv)) * (E.blurPx || 14) * U)}px)` : 'none';
          o.k.seek?.(t, q);
        }
        for (const L of lines) {
          const E = L.E, p = ease.inout(prog(t, E.at, L.dur)), gone = E.out != null && t >= +E.out + 0.2, op = E.out != null ? 1 - prog(t, +E.out, 0.2) : 1;
          L.mp.setAttribute('stroke-dashoffset', f2(1 - p));
          L.path.style.opacity = f2(t < E.at || gone ? 0 : op);
          for (const e of L.ends) { const s = e.which === 'a' ? prog(t, E.at, 0.2) : prog(t, E.at + L.dur - 0.1, 0.2); e.c.setAttribute('r', f2(9 * U * ease.back(s))); e.c.style.opacity = f2(gone ? 0 : op); }
          if (L.lab) { const la = E.at + L.dur * 0.5, pl = prog(t, la, 0.25); L.lab.w.style.display = t < la || gone ? 'none' : 'block'; L.lab.w.style.opacity = f2(clamp(pl * 2.5) * op); L.lab.w.style.transform = `translate(-50%,-50%) scale(${f2(mix(0.86, 1, ease.back(pl)))})`; L.lab.k.seek(t); }
        }
        // titles: type on word by word with a red cursor, the bar wipes L→R; hard cut out
        for (const X of titles) {
          const T = X.T, on = t >= T.at && (T.out == null || t < +T.out);
          X.box.style.display = on ? 'block' : 'none';
          X.box.style.opacity = f2(Number.isFinite(hideAt) ? 1 - ease.out3(prog(t, hideAt, 0.25)) : 1);
          X.words.forEach((w, i) => typeWord(w.s, t, X.wt[i]));
          X.lineEls.forEach((L, li) => {
            if (!L.bar) return;
            let reach = 0, started = false;
            X.words.forEach((w, i) => { if (w.li !== li) return; const p = prog(t, X.wt[i], 0.14); if (t >= X.wt[i]) { started = true; reach = Math.max(reach, mix(X.geom[i].l, X.geom[i].r, p)); } });
            const full = L.inner.offsetWidth / U, isBar = L.bar.classList.contains('kw-bar');
            const pad = isBar ? (TD.bar?.padX ?? 22) : 6, total = full + 2 * pad, hgt = isBar ? X.size * 0.72 + 2 * (TD.bar?.padY ?? 13) : 4;
            const sxv = started ? Math.max(Math.min(hgt, total) / total, (reach + pad) / total) : 0;
            L.bar.style.transform = `scaleX(${f2(clamp(sxv))})`;
          });
          if (X.cursor) {
            let k = -1; X.wt.forEach((wt, i) => { if (t >= wt) k = i; });
            const show = on && k >= 0 && t < X.end + 0.15;
            X.cursor.style.display = show ? 'block' : 'none';
            { const kk = Math.max(0, k), G = X.geom[kk], L = X.lineEls[G.li].inner, lx = L.offsetLeft / U; Object.assign(X.cursor.style, { left: px(lx + mix(G.l, G.r, k >= 0 ? prog(t, X.wt[kk], 0.14) : 0) + 6), top: px(L.offsetTop / U + G.y + G.hh * 0.12), height: px(G.hh * 0.76) }); }
          }
        }
        // text only counts as on screen (check-page) while it is fully inside the frame: a pan leaves half-cut words at the edge
        const R0 = root.getBoundingClientRect();
        for (const o of [...els, ...lines.map((l) => l.lab).filter(Boolean)]) for (const [e, v] of o.texts) {
          const vis = o.w.style.display !== 'none' && inFrame(e.getBoundingClientRect(), R0);
          if (vis) { if (e.dataset.text !== v) e.dataset.text = v; } else if (e.dataset.text) delete e.dataset.text;
        }
      },
    };
  });

  // ---------- auto layout: a scene from the beat's items (only the beat's own words) ----------
  function autoScene(g) {
    const items = (g.items || []).filter((x) => String(x.text || '').trim());
    const at = (it) => Math.max(0, (+it.t || 0) - 0.12);
    const S = { elements: [], camera: [] };
    if (g.title) S.title = String(g.title);
    if (!items.length) return S;
    const nums = (s) => (MG.m24 ? MG.m24.nums(s) : []);
    const short = items.every((it) => it.text.split(/\s+/).length <= 4);
    if (items.length === 1 && nums(items[0].text).length) {
      const it = items[0], n = nums(it.text).at(-1), label = MG.m24.label(it.text, [n]);
      S.elements.push({ id: 'c', kind: 'counter', look: 'card', x: 540, y: 720, w: 520, text: MG.m24.fmt(n.value, n), label: label || undefined, at: at(it), chart: true, tone: 'good' });
      S.elements.push({ id: 'p', kind: 'pulse', x: 540, y: 720, w: 220, at: at(it) + 1.05, tone: 'green' });
    } else if (items.length >= 3 && short) {
      S.elements.push({ id: 'list', kind: 'list', x: 540, y: 700, at: Math.max(0, at(items[0]) - 0.4), items: items.map((it) => ({ text: it.text, at: at(it) })) });
    } else {
      // a chain of labelled boxes, left to right, joined by dotted lines; the camera keeps the newest two in view
      const gap = 500;
      items.forEach((it, i) => {
        const x = 290 + i * gap, y = 760 + (i % 2 ? 60 : -60);
        S.elements.push({ id: `n${i}`, kind: 'box', x, y, w: 380, text: it.text, at: at(it) });
        if (i > 0) S.elements.push({ id: `l${i}`, kind: 'line', from: `n${i - 1}`, to: `n${i}`, at: Math.max(at(items[i - 1]) + 0.2, at(it) - 0.35), dur: 0.35, dots: 'end' });
        if (i >= 2) S.camera.push({ at: Math.max(0, at(it) - 0.45), x: 290 + (i - 0.5) * gap, y: 760, move: 'ease' });
      });
      if (items.length >= 2) S.elements.push({ id: 'pulse', kind: 'pulse', x: 290 + (items.length - 1) * gap, y: 760 + ((items.length - 1) % 2 ? 60 : -60), w: 180, at: at(items.at(-1)) + 0.45 });
    }
    return S;
  }
  MG.kwAutoScene = autoScene;
})();
