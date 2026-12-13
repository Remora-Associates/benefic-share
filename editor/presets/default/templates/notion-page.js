// M24 library template (real-interface kit): a Notion-like page (light window, slim sidebar, page icon, big title, grey text
// lines) where a new block appears as it is said: typed in with a caret, a drag handle beside it. Generic shapes, no logo.
// gfx.json: { "template": "notion-page", "title": "Content plan", "params": { "block": "callout" | "todo" | "bullet" | "quote" | "heading",
//             "blocks": ["callout", "todo"], "icon": "📝", "emoji": "💡" } }
// Items: one block per item, appearing on its word (typed over 0.5 s). Block type: params.blocks[i], else params.block, else a
// callout for a single item and to-dos for several (each to-do ticks after it is typed). g.title = the page title (else a
// placeholder bar). The page icon / callout emoji are system emoji text (decoration, not checked). Best on a fullscreen/split beat.
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('notion-page', (el, g, c) => {
    const P = g.params || {}, u = c.u, n = g.items.length;
    const B = M.box(el, g, c, { aspect: 1.0, cls: 'm24-notion', backed: false }), root = B.box;
    const win = h('div', 'm24-nwin', root);
    const side = h('div', 'm24-nside', win); side.style.background = MG.tok('muted', 0.16);
    for (let k = 0; k < 7; k++) { const i = h('i', '', side); i.style.background = MG.tok('muted', k ? 0.45 : 0.7); i.style.width = `${f2([70, 82, 64, 76, 58, 80, 66][k])}%`; }
    const main = h('div', 'm24-nmain', win);
    const ic = h('div', 'm24-nicon', main, String(P.icon || '📝'), true);
    void ic;
    if (g.title) { const ti = h('div', 'm24-ntitle', main, g.title); M.fit(ti, (g.panel ? 76 : 66) * u, B.w * 0.78, 999, 36 * u); } else h('div', 'm24-nskel t', main).style.background = MG.tok('muted', 0.55);
    for (const wd of [92, 78]) { const s = h('div', 'm24-nskel', main); s.style.width = `${wd}%`; s.style.background = MG.tok('muted', 0.42); }
    const fs = (g.panel ? 48 : 44) * u, mw = B.w * 0.8;
    const blocks = g.items.map((it, i) => {
      const type = (Array.isArray(P.blocks) && P.blocks[i]) || P.block || (n === 1 ? 'callout' : 'todo');
      const b = h('div', `m24-nblock ${type}`, main);
      const handle = h('div', 'm24-nhandle', b); for (let k = 0; k < 6; k++) h('i', '', handle).style.background = MG.tok('muted', 0.9);
      let box = null, tick = null;
      if (type === 'callout') { b.style.background = MG.tok('accent2', 0.24); h('div', 'm24-nemoji', b, String(P.emoji || '💡'), true); }
      if (type === 'todo') { box = h('div', 'm24-nbox', b); const svg = M.svg('svg', { viewBox: '0 0 24 24' }, box); tick = M.svg('path', { d: 'M5 12.5 L10 17.5 L19 7', 'stroke-width': 3.4, 'stroke-dasharray': 22, 'stroke-dashoffset': 22 }, svg); }
      if (type === 'bullet') h('div', 'm24-ndot', b);
      const tx = h('div', 'm24-ntext', b, it.text);
      M.fit(tx, type === 'heading' ? fs * 1.3 : fs, mw - 120 * u, fs * 3.6, 32 * u);
      const caret = h('div', 'm24-ncaret', b);
      return { it, b, type, box, tick, tx, caret, full: it.text };
    });
    // a short window: drop the placeholder lines, then shrink the icon, the title and the blocks until every block fits
    const over = () => main.scrollHeight > main.clientHeight + 1;
    for (const sk of [...main.querySelectorAll(':scope > .m24-nskel:not(.t)')]) if (over()) sk.remove();
    for (let k = 0; k < 12 && over(); k++) {
      const icn = main.querySelector('.m24-nicon'); if (icn) icn.style.fontSize = `${f2(Math.max(48 * u, parseFloat(getComputedStyle(icn).fontSize) * 0.85))}px`;
      const ti = main.querySelector('.m24-ntitle'); if (ti) ti.style.fontSize = `${f2(Math.max(40 * u, parseFloat(ti.style.fontSize) * 0.92))}px`;
      for (const x of blocks) x.tx.style.fontSize = `${f2(Math.max(34 * u, parseFloat(x.tx.style.fontSize) * 0.93))}px`;
      main.style.gap = `${f2(Math.max(6, 18 - k * 2) * u)}px`;
    }
    const end = Math.max(...g.items.map((it) => M.at(it))) + 0.95;
    return {
      holdT: Math.min(g.dur - 0.3, end),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        const e0 = ease.out3(prog(t, 0, 0.35));
        win.style.opacity = f2(e0); win.style.transform = `translateY(${f2((1 - e0) * 40 * u)}px)`;
        blocks.forEach((x, i) => {
          const a = M.at(x.it), p = prog(t, a - 0.15, 0.3), ty = prog(t, a - 0.05, 0.5);
          x.b.style.opacity = f2(clamp(p * 2.5));
          x.b.style.transform = `translateY(${f2((1 - ease.out3(p)) * 18 * u)}px)`;
          const nch = Math.round(x.full.length * ty), s = ty >= 1 ? x.full : x.full.slice(0, nch);
          if (x.tx.textContent !== s) x.tx.textContent = s;
          const last = i === blocks.length - 1, blink = Math.floor((t - a) * 2.4) % 2 === 0;
          x.caret.style.opacity = p > 0 && (ty < 1 || (last && blink)) ? '1' : '0';
          x.b.querySelector('.m24-nhandle').style.opacity = f2(p > 0 && t < a + 1.0 ? clamp(1 - prog(t, a + 0.7, 0.3)) : 0);
          if (x.tick) { const k = prog(t, a + 0.5, 0.3); x.tick.style.strokeDashoffset = f2(22 * (1 - ease.out3(k))); x.box.classList.toggle('on', k > 0); }
        });
      },
    };
  });
})();
