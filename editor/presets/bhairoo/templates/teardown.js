// M63 bhairoo graphics kit. Two templates, both pure functions of t (seconds since the beat's on); no timers, no random numbers, no network.
//
// teardown: the top panel of a split-screen teardown reel (design.json "split": the panel is the top `top` share of the frame, the
// head panel below shows the speaker; region "full" lets the claim box sit over the head panel). The work being torn down (a long
// email / pop-up screenshot) sits on a flat charcoal ground; a camera scrolls and zooms over it; fake multiplayer cursors with role
// tags drift to what is being talked about; a spotlight dims everything but one area; text types in; pasted elements slide in;
// shots swap by fade, circle wipe or push.
//   params.scene = {
//     shots:   [{ id, image: "gfx/assets/x.png", at: 0, enter: "cut"|"fade"|"circle"|"push"|"fly"|"wipe"|"dip", dur?, from?: [fx, fy], frame?: "card"|"none", radius? }],
//     camera:  [{ at, w: px | "fit" | "width", x?: 0..1, y?: 0..1, dur?: s, ease?: "house"|"softInOut"|…, move?: "ease"|"cut",
//                follow?: section id, fy?, py?, lock?, aim?: "live"|"end" (end = aim where the section lands; use it across a replace) }],
//              default move = his house curve cubic-bezier(.4,0,.2,1) over 1.0 s (scene.camEase / scene.camDur change it for the beat;
//              measured 2026-12-16 on 37 moves, docs/studies/richard-bhairoo.md). wipe = top-down reveal with a soft edge (0.17 s);
//              dip = the old shot fades to a white card that reshapes to the new shot, which fades in (0.3 s).
//              w = the shot's width on screen in px at 1080 ("fit" = the whole shot in the panel, "width" = 92 % of the panel width);
//              (x, y) = the point of the shot (share of its width / height) shown at the panel centre.
//     elements:[{ kind: "cursor", label, tone: "orange"|"blue"|"green", path: [{ at, x, y, sec?, move? }], out?,   (x, y = shot shares)
//                 scale?: size (1 = his), clicks?: [at…] press + ring, fly?: default move seconds }
//              { kind: "select", rect: [x, y, w, h], at, out? }                                         blue selection box + handles
//              { kind: "spotlight", rect: [x, y, w, h], at, out?, dim?: 0.62 }                          everything else dims
//              { kind: "type", text, rect: [x, y, w, h], at, dur?, size: share of shot width, color?: token, bg?: token, align?, italic?, upper? }
//              { kind: "paste", image, rect: [x, y, w, h], at, out?, enter?: "slide"|"fade"|"pop", from?: "right"|"left"|"top"|"bottom" }],
//              every element is on the shot that is active at its `at` (or `on: <shot id>`).
//     claim:   { lines: ["…", "…"], y?: share of the frame height (centre), out?: s }   coral boxes, one per line, over the head panel
//     drift?:  px/s of slow scroll creep while the camera rests (keeps the panel alive; 0 = off)
//   }
// teardown-end: the finale (its own beat, layout full): the head fades out under a dark maroon ground, BEFORE and AFTER slide in side
// by side, the labels land (AFTER pops), a caption spot is left under the pair (params.capY, read by the caption placer).
//   params = { before: "gfx/assets/before.png", after: "gfx/assets/after.png", labels?: ["BEFORE", "AFTER"], afterTone?: "green"|"yellow", capY?: 0.8 }
// Colours / fonts: var(--token) only (presets/bhairoo/design.json). Canvas units = px at 1080 wide (× c.u).
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const f2 = (v) => (+v).toFixed(2);
  const CSS = `
.g.panel .gi.td-host{background:none}.g.panel .gi.td-host::after{display:none}.g.panel:has(.td-host) .gbleed{display:none}
.td-root{position:absolute;left:0;top:0;overflow:hidden;font-family:var(--font-display)}
.td-panel{position:absolute;left:0;top:0;overflow:hidden;background-color:var(--slate)}
.td-shot{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
.td-shot img{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.td-shot.card{box-shadow:0 18px 40px var(--shadowTok)}
.td-ov{position:absolute;left:0;top:0;pointer-events:none}
.td-sec{position:absolute;left:0;top:0;overflow:hidden}
.td-sec .in{position:absolute;left:0;top:0;transform-origin:50% 0}
.td-sec img{position:absolute;left:0;display:block}
.td-sec.lift{box-shadow:0 14px 34px var(--shadowTok)}
.td-spot{position:absolute;box-shadow:0 0 0 4000px var(--dimmer)}
.td-sel{position:absolute;border:3px solid var(--select)}
.td-sel i{position:absolute;width:12px;height:12px;background-color:var(--ink);border:2px solid var(--select)}
.td-type{position:absolute;overflow:hidden;white-space:pre-wrap;line-height:1.02;font-family:var(--font-display);font-weight:900;letter-spacing:-0.02em}
.td-caret{display:inline-block;width:0.08em;height:0.9em;margin-left:0.04em;vertical-align:-0.08em;background-color:var(--select)}
.td-paste{position:absolute;overflow:hidden;box-shadow:0 14px 30px var(--shadowTok)}
.td-paste img{width:100%;height:100%;display:block}
.td-cur{position:absolute;left:0;top:0;width:1px;height:1px}
.td-cur svg{position:absolute;left:-3px;top:-2px;overflow:visible}
.td-tag{position:absolute;left:22px;top:24px;padding:3px 9px 4px;border-radius:5px;color:var(--ink);font-family:var(--font-text);font-weight:700;white-space:nowrap}
.td-claim{position:absolute;left:0;width:100%;text-align:center}
.td-claim span{display:inline-block;background-color:var(--accent);color:var(--ink);font-weight:700;letter-spacing:-0.01em;line-height:1.12}
.td-end{position:absolute;inset:0;overflow:hidden}
.td-endbg{position:absolute;inset:0;background-image:radial-gradient(ellipse 80% 60% at 50% 40%,var(--curtain) 0%,var(--curtainDeep) 100%)}
.td-strip{position:absolute;overflow:hidden;box-shadow:0 18px 40px var(--shadowTok)}
.td-strip img{width:100%;height:100%;display:block}
.td-lab{position:absolute;text-align:center;white-space:nowrap;font-family:var(--font-display);font-weight:900;letter-spacing:0.02em}
.td-lab.b{color:var(--muted)}
.td-lab.a{color:var(--win);text-shadow:0 0 18px var(--win)}
`;
  let cssDone = false;
  const css = () => { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };
  const src = (p) => (/^(data:|blob:)/.test(p) ? p : (MG.base || '') + String(p).replace(/\\/g, '/'));
  const loadImg = (parent, p) => new Promise((res) => {
    const im = document.createElement('img'); im.decoding = 'sync'; parent.appendChild(im);
    im.onload = () => res({ im, w: im.naturalWidth || 1, h: im.naturalHeight || 1 }); im.onerror = () => res({ im, w: 1, h: 1, missing: true });
    im.src = src(p);
  });
  const EF = MG.easeFrames || {};
  const curve = (n, fb) => (n && ease[n]) || fb;
  const TONES = { orange: 'tagText', blue: 'tagStrategy', green: 'tagImages' };
  const CURSOR = (tone) => `<svg width="30" height="34" viewBox="0 0 30 34"><path d="M3 2 L3 27 L9.5 21 L14 31 L18.5 29 L14 19.5 L23 19.5 Z" style="fill:var(--${tone});stroke:var(--ink);stroke-width:2;stroke-linejoin:round"/></svg>`;

  // ---------- M63b stack: the email as sections (the reels animate sections, not one flat picture) ----------
  // shot.sections = [{ id, image, hidden?: true | "gone" }] or shot.image + shot.cuts = [y0, y1, …] (px of the image, or shares <= 1) + shot.ids (+ shot.hidden { id: true|"gone" })
  // shot.ops (in time order, not overlapping; use "replace" for an old-to-new swap, never an insert + remove at the same time):
  //   { op: "move", id, to: index | after: id, at, dur: 1.0 }                             lift one section and drag it; the others reflow
  //   { op: "remove", ids | keep, at, style: "squash"|"fade", spread: 0.22, dur: 0.3 }    gaps open, then the sections squash to a line and go
  //   { op: "insert", id, after | index, at, dur: 0.35 }                                   a "gone" section grows in
  //   { op: "build", ids, at, stagger: 0.2, dur: 0.2 }                                     hidden sections fade in one by one (space kept)
  //   { op: "swap", id, image, at, dur: 0.2 }                                               the section crossfades to a new version
  //   { op: "replace", ids: [old…], id: new, after? | index?, at, dur: 1.0 }                 section swap: the old section(s) squash away while the
  //        new one (hidden: "gone") grows in their slot, both on his house curve over 1.0 s (2026-12-17; his section moves median 1.03 s)
  // every section op (move, insert, remove, replace) runs his house curve (op.ease or shot.secEase change it); drag on house since 2026-12-17
  function makeStack(s, host) {
    const gap = +s.gap || 0;
    const defs = Array.isArray(s.sections) ? s.sections.map((x, i) => ({ id: x.id || `r${i}`, image: x.image, hidden: x.hidden || false }))
      : (s.cuts || []).slice(0, -1).map((y, i) => ({ id: (s.ids || [])[i] || `r${i}`, image: s.image, c0: +y, c1: +s.cuts[i + 1], hidden: (s.hidden || {})[(s.ids || [])[i] || `r${i}`] || false }));
    const secs = defs.map((d) => { const el = h('div', 'td-sec', host), inn = h('div', 'in', el); return { ...d, el, inn }; });
    const by = Object.fromEntries(secs.map((q) => [q.id, q]));
    const swaps = (s.ops || []).filter((o) => o.op === 'swap').map((o) => ({ ...o, at: +o.at || 0 }));
    const st = { natW: 1, H0: 1 };
    const S0 = { order: secs.filter((q) => q.hidden !== 'gone').map((q) => q.id), hf: Object.fromEntries(secs.map((q) => [q.id, q.hidden === 'gone' ? 0 : 1])), vis: Object.fromEntries(secs.map((q) => [q.id, q.hidden ? 0 : 1])), sw: {} };
    const clone = (S) => ({ order: [...S.order], hf: { ...S.hf }, vis: { ...S.vis }, sw: { ...S.sw } });
    function lay(order, hOf, g) { const Y = {}; let y = 0; order.forEach((id, i) => { Y[id] = y; y += hOf(id) + (i < order.length - 1 ? gap + g : 0); }); return { Y, total: y }; }
    const ready = Promise.all([
      ...secs.map((q) => loadImg(q.inn, q.image).then((r) => {
        q.img = r.im; q.iw = r.w; q.ih = r.h;
        const shares = q.c1 != null && q.c1 <= 1;
        q.y0 = q.c0 != null ? (shares ? q.c0 * r.h : q.c0) : 0; q.nh = q.c1 != null ? (shares ? q.c1 * r.h : q.c1) - q.y0 : r.h; q.nw = r.w;
      })),
      ...swaps.map((o) => { const q = by[o.id]; return q ? loadImg(q.inn, o.image).then((r) => { o.img = r.im; r.im.style.opacity = '0'; }) : null; }),
    ]).then(() => {
      st.natW = Math.max(...secs.map((q) => q.nw)); st.H0 = Math.max(1, lay(S0.order, (id) => S0.hf[id] * by[id].nh, 0).total);
      s.nw = st.natW; s.nh = st.H0; s.a = st.H0 / st.natW;
    });
    const ops = (s.ops || []).map((o) => ({ ...o, at: +o.at || 0 })).sort((a, b) => a.at - b.at);
    ops.forEach((o) => {
      o.dur = +o.dur || { move: 1.0, remove: 0.3, insert: 0.35, build: 0.2, swap: 0.2, replace: 1.0 }[o.op] || 0.3;
      o.spread = o.op === 'remove' && o.style !== 'fade' ? (o.spread ?? 0.22) : 0;
      o.total = o.op === 'build' ? (o.ids || []).length * (o.stagger ?? 0.2) + o.dur : o.spread + o.dur;
    });
    // replace: the new section goes in the slot of the first old one (or after / index), the old ones stay until the op ends
    function slotIn(order, o) {
      const O = order.filter((x) => x !== o.id), first = (o.ids || []).find((x) => O.includes(x));
      const i = o.after != null ? O.indexOf(o.after) + 1 : o.index != null ? Math.max(0, Math.min(O.length, +o.index)) : first != null ? O.indexOf(first) : O.length;
      O.splice(i, 0, o.id); return O;
    }
    function apply(S, o) {
      const N = clone(S);
      if (o.op === 'move') { N.order = N.order.filter((x) => x !== o.id); const i = o.after != null ? N.order.indexOf(o.after) + 1 : Math.max(0, Math.min(N.order.length, +o.to || 0)); N.order.splice(i, 0, o.id); }
      else if (o.op === 'remove') { const gone = o.ids || N.order.filter((x) => !(o.keep || []).includes(x)); o._gone = gone; N.order = N.order.filter((x) => !gone.includes(x)); gone.forEach((x) => { N.hf[x] = 0; N.vis[x] = 0; }); }
      else if (o.op === 'replace') { const gone = (o.ids || []).filter((x) => x !== o.id); o._gone = gone; N.order = slotIn(N.order, o).filter((x) => !gone.includes(x)); gone.forEach((x) => { N.hf[x] = 0; N.vis[x] = 0; }); N.hf[o.id] = 1; N.vis[o.id] = 1; }
      else if (o.op === 'insert') { N.order = N.order.filter((x) => x !== o.id); const i = o.after != null ? N.order.indexOf(o.after) + 1 : Math.max(0, Math.min(N.order.length, +o.index || 0)); N.order.splice(i, 0, o.id); N.hf[o.id] = 1; N.vis[o.id] = 1; }
      else if (o.op === 'build') (o.ids || []).forEach((x) => { N.vis[x] = 1; });
      else if (o.op === 'swap') N.sw[o.id] = o.at;
      return N;
    }
    const hz = (o) => { const f = curve(o.ease || s.secEase || 'house', ease.inout); return (p) => f(clamp(p)); };   // swaps: his house curve
    // the stack at time t (natural px): order, top Y, drawn height Hd, visibility, lift, swap progress
    st.at = (t) => {
      let S = clone(S0), live = null;
      for (const o of ops) { if (t < o.at) break; const N = apply(S, o); if (t < o.at + o.total) { live = { o, P: S, N }; break; } S = N; }
      const nh = (id) => by[id].nh, out = { Y: {}, Hd: {}, vis: {}, sq: {}, lift: null, swp: {} };
      for (const [id, at] of Object.entries(S.sw)) out.swp[id] = { at, p: 1 };
      if (!live) { const L = lay(S.order, (id) => S.hf[id] * nh(id), 0); out.Y = L.Y; out.total = L.total; S.order.forEach((id) => { out.Hd[id] = nh(id); out.vis[id] = S.vis[id]; }); return out; }
      const { o, P, N } = live;
      if (o.op === 'move') {
        const p = hz(o)(prog(t, o.at, o.dur)), A = lay(P.order, (id) => P.hf[id] * nh(id), 0), B = lay(N.order, (id) => N.hf[id] * nh(id), 0);
        P.order.forEach((id) => { out.Y[id] = mix(A.Y[id], B.Y[id], p); out.Hd[id] = nh(id); out.vis[id] = P.vis[id]; });
        out.total = mix(A.total, B.total, p); out.lift = { id: o.id, p }; return out;
      }
      if (o.op === 'remove') {
        const gone = new Set(P.order.filter((x) => !N.order.includes(x))), G = o.spreadPx ?? st.natW * 0.06, line = st.natW * 0.012, e = hz(o);
        let g = 0, hf, vis;
        if (o.style === 'fade') { const p = prog(t, o.at, o.dur); hf = (id) => (gone.has(id) ? 1 - e(p * 2 - 1) : 1); vis = (id) => (gone.has(id) ? 1 - ease.out3(clamp(p * 2)) : P.vis[id]); }
        else {
          const p1 = prog(t, o.at, o.spread), p2 = prog(t, o.at + o.spread, o.dur);
          g = G * e(p1) * (1 - e(p2));
          hf = (id) => (gone.has(id) ? 1 - e(p2) : 1);
          vis = (id) => (gone.has(id) ? P.vis[id] * (p2 < 0.82 ? 1 : 1 - (p2 - 0.82) / 0.18) : P.vis[id]);
        }
        const dh = (id) => (gone.has(id) ? (o.style === 'fade' ? hf(id) * nh(id) : Math.max(line, hf(id) * nh(id))) : nh(id));
        const L = lay(P.order, dh, g);
        out.Y = L.Y; out.total = L.total;
        P.order.forEach((id) => { out.Hd[id] = dh(id); out.vis[id] = vis(id); out.sq[id] = gone.has(id) && o.style !== 'fade'; });
        return out;
      }
      if (o.op === 'replace') {
        const q = hz(o)(prog(t, o.at, o.dur)), gone = new Set(o._gone), order = slotIn(P.order, o);
        const dh = (id) => (id === o.id ? q * nh(id) : gone.has(id) ? (1 - q) * nh(id) : P.hf[id] * nh(id));
        const L = lay(order, dh, 0); out.Y = L.Y; out.total = L.total;
        order.forEach((id) => {   // the new one shows from the first frames (no empty gap opening in the slot)
          out.Hd[id] = Math.max(0.5, dh(id));
          out.vis[id] = id === o.id ? clamp(q * 5) : gone.has(id) ? P.vis[id] * (q < 0.82 ? 1 : 1 - (q - 0.82) / 0.18) : P.vis[id];
          out.sq[id] = id === o.id || gone.has(id);
        });
        return out;
      }
      if (o.op === 'insert') {
        const p = hz(o)(prog(t, o.at, o.dur)), L = lay(N.order, (id) => (id === o.id ? p : N.hf[id]) * nh(id), 0);
        out.Y = L.Y; out.total = L.total;
        N.order.forEach((id) => { out.Hd[id] = id === o.id ? Math.max(0.5, p * nh(id)) : nh(id); out.vis[id] = id === o.id ? clamp(p * 2 - 0.4) : N.vis[id]; out.sq[id] = id === o.id; });
        return out;
      }
      const L = lay(P.order, (id) => P.hf[id] * nh(id), 0); out.Y = L.Y; out.total = L.total;
      P.order.forEach((id) => { out.Hd[id] = nh(id); out.vis[id] = P.vis[id]; });
      if (o.op === 'build') (o.ids || []).forEach((id, j) => { out.vis[id] = ease.out3(prog(t, o.at + j * (o.stagger ?? 0.2), o.dur)); });
      if (o.op === 'swap') out.swp[o.id] = { at: o.at, p: ease.out3(prog(t, o.at, o.dur)) };
      return out;
    };
    // a section's box in shot shares (x of natW, y of H0)
    st.box = (id, t) => {
      const q = by[id]; if (!q || !q.nh) return null; const A = st.at(t);
      if (A.Y[id] == null) { const o = [...ops].reverse().find((x) => x._gone && x._gone.includes(id) && t >= x.at + x.total); return o ? st.box(id, o.at + o.total - 1e-4) : null; }   // gone: hold where it went (a camera following it must not snap back)
      return { x: (st.natW - q.nw) / 2 / st.natW, y: A.Y[id] / st.H0, w: q.nw / st.natW, h: A.Hd[id] / st.H0 }; };
    st.paint = (t, k) => {   // k = screen px per natural px
      const A = st.at(t);
      for (const q of secs) {
        const live = A.Y[q.id] != null && (A.vis[q.id] ?? 0) > 0.001;
        if (!live) { q.el.style.cssText = 'display:none'; continue; }
        const dh = A.Hd[q.id], lf = A.lift && A.lift.id === q.id;
        q.el.className = `td-sec${lf ? ' lift' : ''}`;
        q.el.style.cssText = `display:block;left:${f2((st.natW - q.nw) / 2 * k)}px;top:${f2(A.Y[q.id] * k)}px;width:${f2(q.nw * k)}px;height:${f2(dh * k)}px;opacity:${f2(A.vis[q.id])};z-index:${lf ? 3 : 1};transform:${lf ? `scale(${f2(1 + 0.025 * Math.sin(Math.PI * A.lift.p))})` : 'none'}`;
        q.inn.style.cssText = `width:${f2(q.nw * k)}px;height:${f2(q.nh * k)}px;transform:${A.sq[q.id] ? `scaleY(${f2(Math.max(0.001, dh / q.nh))})` : 'none'}`;
        q.img.style.cssText = `width:${f2(q.iw * k)}px;height:${f2(q.ih * k)}px;top:${f2(-q.y0 * k)}px`;
        for (const o of swaps.filter((x) => x.id === q.id)) {
          if (!o.img) continue;
          const w = A.swp[q.id], p = w && w.at === o.at ? w.p : (w && w.at > o.at ? 0 : 0);
          o.img.style.cssText = `width:${f2(q.nw * k)}px;height:${f2(q.nh * k)}px;top:0px;opacity:${f2(p)}`;
        }
      }
    };
    st.secs = secs; st.ready = ready;
    return st;
  }

  MG.tpl('teardown', (el, g, c) => {
    css(); el.classList.add('td-host');
    const U = c.u, W = g.region.w, H = g.region.h, P = g.params || {}, S = P.scene && typeof P.scene === 'object' ? P.scene : {};
    const full = H > c.H * 0.8, top = g.reframe?.top ?? 0.56, PH = full ? Math.round(c.H * top) : H, PW = W;
    const px = (v) => `${f2(v * U)}px`;
    const root = h('div', 'td-root', el); Object.assign(root.style, { width: `${W}px`, height: `${H}px` });
    const panel = h('div', 'td-panel', root); Object.assign(panel.style, { width: `${PW}px`, height: `${PH}px` });
    const ov = h('div', 'td-ov', panel); Object.assign(ov.style, { width: `${PW}px`, height: `${PH}px`, zIndex: '5' });
    const pw = PW / U, ph = PH / U;   // panel size in canvas units

    // ---------- shots ----------
    const shots = (Array.isArray(S.shots) && S.shots.length ? S.shots : g.params?.image ? [{ image: g.params.image }] : []).map((x, i) => ({ id: x.id || `s${i}`, at: +x.at || 0, enter: x.enter || (i ? 'fade' : 'cut'), ...x, at0: +x.at || 0 })).sort((a, b) => a.at0 - b.at0);   // in time order, whatever order they are written in
    shots.forEach((s, i) => { s.at = s.at0; s.dur = s.dur ?? { cut: 0, fade: 0.22, circle: 0.6, push: 0.45, fly: 0.2, wipe: 0.17, dip: 0.3 }[s.enter] ?? 0.22; s.i = i; });
    const shotEls = shots.map((s) => { const d = h('div', `td-shot${s.frame === 'card' ? ' card' : ''}`, panel); d.style.zIndex = String(1 + s.i); if (s.radius) d.style.borderRadius = px(s.radius); d.style.overflow = 'hidden'; return d; });
    const dipEl = h('div', 'td-dip', panel); dipEl.style.cssText = 'position:absolute;left:0;top:0;display:none;background:var(--ink);z-index:0';
    const loads = shots.map((s, i) => { if (s.sections || s.cuts) { s.stack = makeStack(s, shotEls[i]); shotEls[i].style.overflow = 'visible'; return s.stack.ready; } return loadImg(shotEls[i], s.image).then((r) => { s.nw = r.w; s.nh = r.h; s.a = r.h / r.w; s.missing = r.missing; }); });
    const activeAt = (t) => { let k = 0; shots.forEach((s, i) => { if (t >= s.at) k = i; }); return k; };

    // ---------- camera ----------
    const kfs = (Array.isArray(S.camera) ? S.camera : []).map((k) => ({ ...k, at: +k.at || 0 })).sort((a, b) => a.at - b.at);
    const wOf = (v, s) => { const a = s?.a || 1.6; if (v === 'width') return pw * 0.92; if (v === 'fit' || v == null) return Math.min(pw * 0.92, (ph * 0.92) / a); return +v; };
    const camAt = (t, s) => {
      const w0 = wOf(kfs[0]?.w ?? 'fit', s); let cur = { w: w0, x: kfs[0]?.x ?? 0.5, y: kfs[0]?.y ?? Math.min(0.5, (ph / 2 - 24) / (w0 * (s?.a || 1))) };   // default: the shot's top 24 px under the panel top
      if (!kfs.length) cur = { w: wOf('fit', s), x: 0.5, y: 0.5 };
      let restFrom = 0, lastPy = kfs[0]?.py ?? 0.5;
      for (const k of kfs) {
        if (t < k.at) break;
        const en = k.ease || S.camEase || 'house';
        const d = k.move === 'cut' ? 0 : (k.dur ?? (en === 'house' || !EF[en] ? (S.camDur ?? 1.0) : EF[en] / 30 * 1.8));
        // follow a section: live (the camera tracks a move), or aim: "end" = where the section is when this move ends, held
        // (a section that grows or squashes under the camera then doesn't bend the camera off its curve; 2026-12-17)
        const fb = k.follow && s?.stack ? s.stack.box(k.follow, k.aim === 'end' ? k.at + d : t) : null;
        const to = { w: wOf(k.w ?? cur.w, s), x: k.x ?? cur.x, y: fb ? fb.y + fb.h * (k.fy ?? 0.5) + (k.dy || 0) : k.y ?? cur.y };
        const p = d ? curve(en, ease.softInOut || ease.inout)(prog(t, k.at, d)) : 1;
        cur = { w: Math.exp(mix(Math.log(cur.w), Math.log(to.w), p)), x: mix(cur.x, to.x, p), y: mix(cur.y, to.y, p) };
        const pyv = mix(lastPy, k.py ?? 0.5, p); if (k.lock) lastPy = p >= 1 ? (k.py ?? 0.5) : lastPy;
        if (fb && k.lock) cur.y = fb.y + fb.h * (k.fy ?? 0.5) - (pyv - 0.5) * ph / (cur.w * (s?.a || 1));   // lock: the section is pinned on screen (at panel height py) while everything else moves past it
        restFrom = k.at + d;
      }
      if (S.drift) cur = { ...cur, y: cur.y + (Math.max(0, t - restFrom) * S.drift) / Math.max(1, cur.w * (s?.a || 1)) };
      return cur;
    };
    // a point of shot s (shares) → panel canvas units, for the camera at t
    const geo = (t, s) => { const k = camAt(t, s), w = k.w, hh = w * (s.a || 1); return { w, h: hh, x0: pw / 2 - k.x * w, y0: ph / 2 - k.y * hh }; };
    const toP = (G, fx, fy) => ({ x: G.x0 + fx * G.w, y: G.y0 + fy * G.h });

    // ---------- elements ----------
    const specs = Array.isArray(S.elements) ? S.elements : [];
    const els = specs.map((E) => {
      const at = +E.at || (E.path ? +E.path[0]?.at || 0 : 0);
      const shot = E.on != null ? shots.find((s) => s.id === E.on) || shots[0] : shots[activeAt(at)];
      const o = { E, at, shot };
      if (E.kind === 'cursor') {
        o.w = h('div', 'td-cur', ov); o.w.style.zIndex = '30';
        o.w.innerHTML = CURSOR(TONES[E.tone] || 'tagStrategy');
        const svg = o.w.querySelector('svg'); svg.setAttribute('width', f2(30 * U)); svg.setAttribute('height', f2(34 * U));
        if (E.label) { const tg = h('div', 'td-tag', o.w); tg.textContent = E.label; tg.dataset.text = 'nocheck'; tg.style.backgroundColor = `var(--${TONES[E.tone] || 'tagStrategy'})`; Object.assign(tg.style, { fontSize: px(22), left: px(22), top: px(26), borderRadius: px(5), padding: `${px(3)} ${px(9)} ${px(4)}` }); }
        o.path = (E.path || []).map((p) => ({ at: +p.at || 0, x: +p.x, y: +p.y, move: p.move ?? E.fly, sec: p.sec })).sort((a, b) => a.at - b.at);
        // 2026-12-17 (Matthew: "keep the mouse so the viewer knows what to look at"): optional size (scale), clicks [at…] = press + a ring from the tip, fly = default move time
        o.sc = +E.scale || 1; o.clicks = (E.clicks || []).map(Number).sort((a, b) => a - b);
        if (o.clicks.length) { o.rip = h('div', '', ov); o.ripBase = `position:absolute;left:0;top:0;border-radius:50%;pointer-events:none;z-index:29;border-style:solid;border-color:var(--${TONES[E.tone] || 'tagStrategy'})`; o.rip.style.cssText = `${o.ripBase};display:none`; }
      } else if (E.kind === 'select') { o.w = h('div', 'td-sel', ov); o.w.style.zIndex = '20'; if (E.tone === 'red') o.w.style.borderColor = 'var(--accent)'; if (E.handles !== false && E.tone !== 'red') ['0,0', '1,0', '0,1', '1,1'].forEach((q) => { const i = h('i', '', o.w); const [a, b] = q.split(','); Object.assign(i.style, { left: a === '0' ? '-8px' : 'calc(100% - 6px)', top: b === '0' ? '-8px' : 'calc(100% - 6px)' }); }); }
      else if (E.kind === 'spotlight') { o.w = h('div', 'td-spot', ov); o.w.style.zIndex = '10'; o.w.style.borderRadius = px(E.radius ?? 12); }
      else if (E.kind === 'type') {
        o.w = h('div', 'td-type', ov); o.w.style.zIndex = '15';
        if (E.bg) o.w.style.backgroundColor = `var(--${E.bg})`;
        o.w.style.color = `var(--${E.color || 'ink'})`; o.w.style.textAlign = E.align || 'left';
        if (E.italic) o.w.style.fontStyle = 'italic';
        o.txt = E.upper ? String(E.text).toUpperCase() : String(E.text);
        o.span = h('span', '', o.w); o.span.dataset.text = 'nocheck'; o.caret = h('i', 'td-caret', o.w);
        o.dur = E.dur ?? Math.min(1.6, 0.045 * o.txt.length + 0.15);
      } else if (E.kind === 'paste') { o.w = h('div', 'td-paste', ov); o.w.style.zIndex = '12'; o.w.style.borderRadius = px(E.radius ?? 10); if (E.flat ?? (E.enter === 'fade')) o.w.style.boxShadow = 'none';   /* a piece faded into the design is part of it: no shadow */ o.load = loadImg(o.w, E.image); }
      o.base = o.w.style.cssText;
      return o;
    });
    const shotBase = shotEls.map((d) => d.style.cssText);

    // ---------- claim (over the head panel) ----------
    let claim = null;
    if (S.claim?.lines?.length) {
      const C0 = S.claim, box = h('div', 'td-claim', root); box.style.zIndex = '40';
      C0.lines.forEach((ln) => { const d = h('div', '', box), sp = h('span', '', d); sp.textContent = ln; sp.dataset.text = 'nocheck'; Object.assign(sp.style, { fontSize: px(C0.size || 44), padding: `${px(5)} ${px(16)} ${px(7)}`, borderRadius: px(10) }); d.style.marginTop = px(-1); });
      claim = { C0, box };
    }
    const lineH = (claim?.C0.size || 44) * 1.12 + 12;

    const ready = Promise.all([...loads, ...els.filter((o) => o.load).map((o) => o.load)]).then(() => {
      if (claim) { const n = claim.C0.lines.length, cy = (claim.C0.y ?? Math.min(0.9, top + 0.105)) * c.H; claim.box.style.top = `${f2(cy - (n * lineH * U) / 2)}px`; }
    });

    function place(t) {
      // shots: the active one (and the one under it during its entrance)
      const k = activeAt(t);
      shots.forEach((s, i) => {
        const d = shotEls[i], live = i === k || (i === k - 1 && shots[k].dur && t < shots[k].at + shots[k].dur);
        if (!(live && t >= s.at - 1e-6)) { d.style.cssText = `${shotBase[i]};display:none`; return; }
        d.style.display = 'block';
        const G = geo(t, s);
        d.style.maskImage = 'none'; d.style.webkitMaskImage = 'none';
        let tx = G.x0, ty = G.y0, sc = 1, op = 1, clip = 'none', blur = 0;
        if (i === k && s.dur && t < s.at + s.dur) {
          const p = prog(t, s.at, s.dur);
          if (s.enter === 'fade') op = ease.out3(p);
          else if (s.enter === 'circle') { const f = s.from || [0.5, 0.5], cxp = f[0] * G.w, cyp = f[1] * G.h, R = Math.hypot(Math.max(cxp, G.w - cxp), Math.max(cyp, G.h - cyp)) + 4; clip = `circle(${f2(curve('softInOut', ease.inout)(p) * R * U)}px at ${f2(cxp * U)}px ${f2(cyp * U)}px)`; }
          else if (s.enter === 'push') ty += (1 - curve('softLand', ease.out5)(p)) * ph;
          else if (s.enter === 'wipe') { const soft = ph * 0.08, e = curve('house', ease.inout)(p) * (ph + soft), y1 = (e - ty) * U, y0 = (e - soft - ty) * U, m = `linear-gradient(to bottom,var(--stroke) ${f2(y0)}px,transparent ${f2(y1)}px)`; d.style.maskImage = m; d.style.webkitMaskImage = m; }
          else if (s.enter === 'dip') op = ease.out3(clamp(p * 2 - 1));
          else if (s.enter === 'fly') { const q = curve('softLand', ease.out5)(p); sc = mix(0.42, 1, q); tx = mix(-G.w * 0.3, G.x0, q); ty = mix(-G.h * 0.1, G.y0, q); blur = (1 - q) * 16; op = clamp(p * 3); }
        }
        if (i === k - 1 && shots[k].enter === 'wipe') { const soft = ph * 0.08, e = curve('house', ease.inout)(prog(t, shots[k].at, shots[k].dur)) * (ph + soft), m = `linear-gradient(to bottom,transparent ${f2((e - soft - ty) * U)}px,var(--stroke) ${f2((e - ty) * U)}px)`; d.style.maskImage = m; d.style.webkitMaskImage = m; }   // the old shot goes under the same edge
        if (i === k - 1 && shots[k].enter === 'dip') op = 1 - ease.out3(clamp(prog(t, shots[k].at, shots[k].dur) * 2));
        Object.assign(d.style, { width: `${f2(G.w * U)}px`, height: `${f2(G.h * U)}px`, transform: `translate(${f2(tx * U)}px,${f2(ty * U)}px) scale(${f2(sc)})`, opacity: f2(op), clipPath: clip, filter: blur > 0.3 ? `blur(${f2(blur * U)}px)` : 'none' });
        if (s.stack) s.stack.paint(t, (G.w * U) / s.stack.natW);
      });
      // the dip card: white, from the old shot's frame to the new one's (house curve over the middle half)
      const sk = shots[k];
      if (k > 0 && sk.enter === 'dip' && t < sk.at + sk.dur) {
        const p = prog(t, sk.at, sk.dur), q = curve('house', ease.inout)(clamp((p - 0.25) / 0.5)), A = geo(t, shots[k - 1]), B = geo(t, sk);
        const bx = (G) => [Math.max(0, G.x0), Math.max(0, G.y0), Math.min(pw, G.x0 + G.w), Math.min(ph, G.y0 + G.h)], a = bx(A), b = bx(B), r = a.map((v, j) => mix(v, b[j], q));
        dipEl.style.cssText = `position:absolute;left:0;top:0;display:block;background:var(--ink);z-index:0;transform:translate(${f2(r[0] * U)}px,${f2(r[1] * U)}px);width:${f2((r[2] - r[0]) * U)}px;height:${f2((r[3] - r[1]) * U)}px`;
      } else dipEl.style.display = 'none';
      // elements
      for (const o of els) {
        const E = o.E, s = o.shot, G = geo(t, s), out = E.out != null ? +E.out : Infinity;
        const shown = t >= o.at - (E.kind === 'cursor' ? 0.25 : 0) && t < out + 0.2 && shots[activeAt(t)] === s;
        if (!shown) { o.w.style.cssText = `${o.base};display:none`; if (o.rip) o.rip.style.cssText = `${o.ripBase};display:none`; if (o.span) { o.span.textContent = ''; o.caret.style.cssText = ''; } continue; }
        o.w.style.display = 'block';
        const fo = 1 - prog(t, out, 0.2);
        const sb = E.sec && s.stack ? s.stack.box(E.sec, t) : null, rr = E.rect || (sb ? [0, 0, 1, 1] : null), pad = +E.pad || 0;   // sec: the rect is a share of that section's live box
        const R = !rr ? null : sb ? { x: G.x0 + (sb.x + rr[0] * sb.w) * G.w - pad, y: G.y0 + (sb.y + rr[1] * sb.h) * G.h - pad, w: rr[2] * sb.w * G.w + 2 * pad, h: rr[3] * sb.h * G.h + 2 * pad } : { ...toP(G, rr[0], rr[1]), w: rr[2] * G.w, h: rr[3] * G.h };
        if (E.kind === 'cursor') {
          // a point on a section follows it; once the section is gone it holds where the section went (2026-12-17: it fell back to a whole-shot share and jumped)
          o.last = o.last || {};
          const pt = (P) => { if (P.sec && s.stack) { const b = s.stack.box(P.sec, t); if (b && b.h > 1e-4) o.last[P.sec] = b; const k = o.last[P.sec]; if (k) return { x: k.x + P.x * k.w, y: k.y + P.y * k.h }; } return P; };
          const P0 = o.path; const q = pt(P0[0] || { x: 0.5, y: 0.5 });
          let pos = { x: q.x, y: q.y };
          for (let i = 1; i < P0.length; i++) {
            const A = P0[i - 1], B = P0[i], d = Math.min(B.move ?? 0.6, Math.max(0.1, B.at - A.at)), p = curve('softInOut', ease.inout)(prog(t, B.at - d, d));
            if (t >= B.at - d) { const a = pt(A), b = pt(B); pos = { x: mix(a.x, b.x, p), y: mix(a.y, b.y, p) }; }
          }
          const sway = 3 * Math.sin((t + o.at * 1.7) * 2.6), sway2 = 2 * Math.cos((t + o.at) * 1.9);
          const pp = toP(G, pos.x, pos.y);
          // click: the arrow dips to 82 % over 0.08 s and springs back over 0.16 s; a ring grows from the tip and fades over 0.45 s
          let press = 1, ring = null;
          for (const c of o.clicks) {
            if (t >= c - 0.08 && t < c + 0.16) press = Math.min(press, t < c ? mix(1, 0.82, ease.out3(prog(t, c - 0.08, 0.08))) : mix(0.82, 1, ease.out3(prog(t, c, 0.16))));
            if (t >= c && t < c + 0.45) ring = prog(t, c, 0.45);
          }
          const tx = (pp.x + sway) * U, ty = (pp.y + sway2) * U;
          o.w.style.transform = `translate(${f2(tx)}px,${f2(ty)}px) scale(${f2(o.sc * press)})`;
          o.w.style.opacity = f2(clamp(prog(t, o.at - 0.25, 0.25)) * fo);
          if (o.rip) {
            if (ring == null) o.rip.style.cssText = `${o.ripBase};display:none`;
            else { const r = mix(6, 46, ease.out3(ring)) * U * o.sc; o.rip.style.cssText = `${o.ripBase};display:block;width:${f2(2 * r)}px;height:${f2(2 * r)}px;border-width:${f2(4 * U * o.sc * (1 - ring) + U)}px;transform:translate(${f2(tx - r)}px,${f2(ty - r)}px);opacity:${f2((1 - ring) * fo)}`; }
          }
        } else if (E.kind === 'select') {
          const p = prog(t, o.at, 5 / 30);
          Object.assign(o.w.style, { left: `${f2(R.x * U)}px`, top: `${f2(R.y * U)}px`, width: `${f2(R.w * U)}px`, height: `${f2(R.h * U)}px`, opacity: f2(ease.out3(p) * fo), transform: `scale(${f2(mix(1.04, 1, ease.out3(p)))})` });
        } else if (E.kind === 'spotlight') {
          const p = prog(t, o.at, 10 / 30);
          Object.assign(o.w.style, { left: `${f2(R.x * U)}px`, top: `${f2(R.y * U)}px`, width: `${f2(R.w * U)}px`, height: `${f2(R.h * U)}px`, opacity: f2((E.dim ?? 0.62) * ease.out3(p) * fo) });
        } else if (E.kind === 'type') {
          const n = Math.round(clamp((t - o.at) / o.dur) * o.txt.length);
          o.span.textContent = o.txt.slice(0, n);
          const blink = t < o.at + o.dur + 0.6 && (t < o.at + o.dur || Math.floor((t - o.at - o.dur) * 3.4) % 2 === 0);
          o.caret.style.display = blink ? 'inline-block' : 'none';
          Object.assign(o.w.style, { left: `${f2(R.x * U)}px`, top: `${f2(R.y * U)}px`, width: `${f2(R.w * U)}px`, height: `${f2(R.h * U)}px`, fontSize: `${f2((E.size || 0.08) * G.w * U)}px`, opacity: f2(fo) });
        } else if (E.kind === 'paste') {
          const d = E.dur ?? 0.33, p = prog(t, o.at, d), q = curve('softLand', ease.out5)(p);
          let dx = 0, dy = 0, sc = 1, op = 1;
          if ((E.enter || 'slide') === 'slide') { const f = E.from || 'right'; const far = f === 'right' ? pw - R.x + 20 : f === 'left' ? -(R.x + R.w + 20) : 0, farY = f === 'bottom' ? ph - R.y + 20 : f === 'top' ? -(R.y + R.h + 20) : 0; dx = (1 - q) * far; dy = (1 - q) * farY; }
          else if (E.enter === 'pop') { sc = mix(0.7, 1, curve('snapSettle', ease.back)(p)); op = clamp(p * 3); }
          else op = ease.out3(p);
          Object.assign(o.w.style, { left: `${f2(R.x * U)}px`, top: `${f2(R.y * U)}px`, width: `${f2(R.w * U)}px`, height: `${f2(R.h * U)}px`, transform: `translate(${f2(dx * U)}px,${f2(dy * U)}px) scale(${f2(sc)})`, opacity: f2(op * fo) });
        }
      }
      if (claim) { const out = claim.C0.out != null ? +claim.C0.out : Infinity, at = +claim.C0.at || 0; claim.box.style.display = t >= at && t < out + 0.2 ? 'block' : 'none'; claim.box.style.opacity = f2(1 - prog(t, out, 5 / 30)); }
    }

    const ends = [...shots.map((s) => s.at + s.dur), ...kfs.map((k) => k.at + (k.dur ?? (S.camDur ?? 1.0))), ...els.map((o) => (o.E.path ? o.path.at(-1)?.at : o.at + (o.dur || 0.4)) || 0)];
    return { ready, seek: place, holdT: Math.min(g.dur - 0.05, Math.max(0.5, ...ends.filter(Number.isFinite)) + 0.1) };
  });

})();
