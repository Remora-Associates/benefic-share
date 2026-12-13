// M24 library template (real-interface kit): a Google-Doc-like window (doc icon, title, menu, toolbar, grey canvas, white page)
// that scrolls down its page and highlights a line with a marker sweep as it is said. Generic shapes only: no real logo.
// gfx.json: { "template": "doc-scroll", "title": "Launch plan", "params": { "lines": ["…", "…"], "at": 3 } }
// Items: the line(s) to highlight, each on its word (the page scrolls on to the next one). Around them the page shows grey
// placeholder text bars, or params.lines as real text (they are on screen: keep them to words from the beat), the highlights
// inserted after line params.at. g.title = the document's name (else a placeholder bar). Best on a fullscreen/split beat.
(() => {
  const { h, ease, prog, mix } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('doc-scroll', (el, g, c) => {
    const P = g.params || {}, u = c.u;
    const B = M.box(el, g, c, { aspect: 0.95, cls: 'm24-doc', backed: false }), root = B.box;
    const win = h('div', 'm24-dwin', root);
    // chrome: icon + title + menu skeleton, then a toolbar of grey keys
    const top = h('div', 'm24-dtop', win);
    const icon = h('div', 'm24-dicon', top); for (let k = 0; k < 3; k++) h('i', '', icon);
    const tcol = h('div', 'm24-dtcol', top);
    if (g.title) { const ti = h('div', 'm24-dtitle', tcol, g.title); M.fit(ti, 42 * u, B.w - 200 * u, 999, 32 * u); } else h('div', 'm24-dskel', tcol).style.background = MG.tok('muted', 0.55);
    const menu = h('div', 'm24-dmenu', tcol); for (const wd of [62, 50, 58, 70, 54]) { const i = h('i', '', menu); i.style.width = `${f2(wd * u)}px`; i.style.background = MG.tok('muted', 0.45); }
    const bar = h('div', 'm24-dtool', win); bar.style.background = MG.tok('muted', 0.2);
    for (let k = 0; k < 11; k++) { const i = h('i', k === 3 || k === 7 ? 'sep' : '', bar); i.style.background = MG.tok('muted', k === 3 || k === 7 ? 0.5 : 0.42); }
    const canvas = h('div', 'm24-dcanvas', win); canvas.style.background = MG.tok('muted', 0.28);
    const page = h('div', 'm24-dpage', canvas);
    const r = MG.rng(M.seed(`${g.id}|doc`)), lines = Array.isArray(P.lines) ? P.lines.map(String) : null;
    const fs = (g.panel ? 46 : 42) * u, texts = [];
    const skel = (k) => { const s = h('div', 'm24-dline skel', page); s.style.width = `${f2((k % 5 === 4 ? 0.45 + r() * 0.2 : 0.8 + r() * 0.18) * 100)}%`; s.style.height = `${f2(fs * 0.48)}px`; s.style.margin = `${f2(fs * 0.4)}px 0 ${f2(fs * (k % 5 === 4 ? 1.1 : 0.4))}px`; s.style.background = MG.tok('muted', 0.5); };
    // text sits in a fixed-height holder: lines scrolled fully out of the canvas are display:none (check-page measures every
    // visible text box, clipped or not), the holder keeps the layout
    const hold = (cls) => { const d = h('div', `m24-dhold ${cls}`, page); texts.push(d); return d; };
    const text = (s) => { const d = h('div', 'm24-dline txt', hold('txt'), s); d.style.fontSize = `${f2(fs)}px`; };
    const at0 = P.at != null ? +P.at : lines ? Math.min(lines.length, 3) : 9;
    let k = 0;
    if (lines) lines.slice(0, at0).forEach(text); else for (; k < at0; k++) skel(k);
    const marks = g.items.map((it, i) => {
      const hd = hold('mark'), m = h('div', 'm24-dmark', hd); m.style.fontSize = `${f2(fs * 1.06)}px`;
      const hl = h('div', 'm24-dhl', m); hl.style.background = MG.tok('accent2', 0.85);
      h('span', 'm24-dmtext', m, it.text);
      if (i < g.items.length - 1) for (let j = 0; j < 4; j++) skel(k++);
      return { it, hd, hl };
    });
    if (lines && lines.length > at0) lines.slice(at0).forEach(text); else for (let j = 0; j < 8; j++) skel(k++);
    for (const d of texts) { d.style.height = `${f2(d.offsetHeight)}px`; d.dataset.top = String(d.offsetTop); }
    // scroll: each highlighted line settles at 42 % of the canvas height before its word
    const ch = canvas.clientHeight || B.h * 0.7;
    const ys = marks.map((x) => Math.max(0, x.hd.offsetTop + x.hd.offsetHeight / 2 - ch * 0.42));
    const wins = []; marks.forEach((x, i) => { const e = Math.max(0.3, M.at(x.it) - 0.15), s0 = i ? wins[i - 1].e + 0.35 : 0.15, s = Math.min(Math.max(s0, e - 1.0), e - 0.25); wins.push({ s, e }); });
    const end = Math.max(...marks.map((x) => M.at(x.it))) + 0.6;
    return {
      holdT: Math.min(g.dur - 0.3, end),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        const e0 = ease.out3(prog(t, 0, 0.35));
        win.style.opacity = f2(e0);
        win.style.transform = `translateY(${f2((1 - e0) * 40 * u)}px)`;
        let y = 0;
        wins.forEach((w, i) => { y = mix(y, ys[i], ease.inout(prog(t, w.s, w.e - w.s))); });
        page.style.transform = `translateY(${f2(-y)}px)`;
        for (const d of texts) { const t0 = +d.dataset.top - y, hh = d.offsetHeight, inView = t0 + hh > 0 && t0 < ch; const v = inView ? '' : 'none'; if (d.firstChild.style.display !== v) d.firstChild.style.display = v; }
        for (const x of marks) x.hl.style.transform = `scaleX(${f2(ease.inout(prog(t, M.at(x.it), 0.45)))})`;
      },
    };
  });
})();
