// M24 library template: a checklist whose items tick in at their spoken times (row slides in, the box fills, the tick draws).
// gfx.json: { "template": "checklist", "title": "before you post", "params": { "reveal": "appear" | "all" } }
// Items: one row each, landing on its word. reveal "appear" (default): a row arrives ticked when said; "all": every row waits
// dimmed and unticked from the start and ticks when said (only when the list itself was said up front). Works as an overlay
// (backed card) or on a fullscreen/split beat.
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('checklist', (el, g, c) => {
    const P = g.params || {}, u = c.u, all = P.reveal === 'all', n = g.items.length;
    // an overlay is as tall as its rows (it has to fit beside the face); a panel spreads the rows over its area
    const B = M.box(el, g, c, { aspect: 1.25, cls: 'm24-check', h: g.panel ? null : (g.title ? 92 * u : 0) + n * 104 * u }), root = B.box;
    const col = h('div', 'm24-ccol', root);
    const title = g.title ? h('div', 'm24-title', col, g.title) : null;
    if (title) M.fit(title, 64 * u, B.w, 999, 34 * u);
    const avail = B.h - (title ? title.offsetHeight + 22 * u : 0), rowH = Math.min(150 * u, avail / Math.max(1, n));
    const fs = Math.min(g.panel ? 58 * u : 52 * u, rowH * 0.42), bs = Math.max(48 * u, Math.min(76 * u, rowH * 0.56));
    const rows = g.items.map((it) => {
      const row = h('div', 'm24-crow', col); row.style.minHeight = `${f2(rowH - 14 * u)}px`;
      const box = h('div', 'm24-cbox', row); Object.assign(box.style, { width: `${f2(bs)}px`, height: `${f2(bs)}px`, borderRadius: `${f2(bs * 0.24)}px`, borderWidth: `${f2(5 * u)}px` });
      const fill = h('div', 'm24-cfill', box);
      const svg = M.svg('svg', { viewBox: '0 0 24 24', class: 'm24-ctick' }, box);
      const tick = M.svg('path', { d: 'M5 12.5 L10 17.5 L19 7', 'stroke-width': 3.2, 'stroke-dasharray': 22 }, svg);
      const tx = h('div', 'm24-ctext', row, it.text); M.fit(tx, fs, B.w - bs - 40 * u, fs * 2.4, 32 * u);
      return { it, row, box, fill, tick, tx };
    });
    return {
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        if (title) title.style.opacity = f2(ease.out3(prog(t, 0, 0.3)));
        for (const r of rows) {
          const a = M.at(r.it), inP = all ? ease.out3(prog(t, 0.05, 0.3)) : prog(t, a - 0.12, 0.32), k = prog(t, a + (all ? 0 : 0.14), 0.34);
          r.row.style.opacity = f2(all ? mix(0, 0.55, inP) + 0.45 * clamp(k * 2) : clamp(inP * 2.2));
          r.row.style.transform = `translateX(${f2((1 - ease.out3(all ? inP : inP)) * -36 * u)}px)`;
          r.fill.style.transform = `scale(${f2(ease.back(k))})`;
          r.box.style.borderColor = k > 0 ? 'var(--accent)' : 'var(--line)';
          r.tick.style.strokeDashoffset = f2(22 * (1 - ease.out3(prog(t, a + (all ? 0.08 : 0.22), 0.3))));
          r.box.style.transform = `scale(${f2(1 + 0.12 * Math.sin(Math.PI * k))})`;
          r.tx.style.color = k > 0.5 ? 'var(--ink)' : 'var(--muted)';
        }
      },
    };
  });
})();
