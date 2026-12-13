// M24 library template: A vs B. Each side's card lands on its word from its own side, a VS badge slams in between them.
// gfx.json: { "template": "versus", "params": { "details": ["cheap, slow", "fast, pricey"], "winner": 0 | 1 } }
// Items: [A, B]. An item "Email: owned audience" is split into the name and a detail line (":", " - " or " — "); params.details
// sets the detail lines instead. params.winner = the side that gets the accent (default: none, A in accent, B in ink).
// Side by side in a wide area, stacked in a tall one.
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('versus', (el, g, c) => {
    const P = g.params || {}, u = c.u;
    const its = [g.items[0], g.items[1] || g.items[0]];
    const B = M.box(el, g, c, { aspect: 1.6, cls: 'm24-vs', backed: false }), root = B.box;
    const wide = B.w / B.h >= 1.05;
    const row = h('div', `m24-vsrow${wide ? '' : ' tall'}`, root);
    const gap = 120 * u, cw = wide ? (B.w - gap) / 2 : B.w, ch = wide ? Math.min(B.h, cw * 1.05) : (B.h - gap) / 2;
    const sides = its.map((it, i) => {
      const parts = String(it.text).split(/\s*(?::|\s[-–—]\s)\s*/), name = P.details ? it.text : parts[0], detail = P.details ? P.details[i] : parts.slice(1).join(' · ');
      const card = h('div', `m24-vscard s${i}${P.winner === i ? ' win' : ''}`, row); Object.assign(card.style, { width: `${f2(cw)}px`, height: `${f2(ch)}px` });
      if (wide) card.style.order = String(i * 2); else card.style.order = String(i * 2);
      const nm = h('div', 'm24-vsname', card, name); M.fit(nm, (g.panel ? 84 : 72) * u, cw - 60 * u, ch * (detail ? 0.5 : 0.8), 34 * u);
      const dt = detail ? h('div', 'm24-vsdetail', card, detail) : null;
      if (dt) M.fit(dt, 46 * u, cw - 60 * u, ch * 0.36, 32 * u);
      return { it, card, nm, dt, i };
    });
    const badge = h('div', 'm24-vsbadge', row, 'VS', true); badge.style.order = '1';
    const bs = Math.min(150 * u, gap * 1.3);
    Object.assign(badge.style, { width: `${f2(bs)}px`, height: `${f2(bs)}px`, fontSize: `${f2(bs * 0.38)}px`, margin: wide ? `0 ${f2(-(bs - gap) / 2)}px` : `${f2(-(bs - gap) / 2)}px 0` });
    const tv = Math.max(M.at(its[1]) - 0.2, M.at(its[0]) + 0.2);
    return {
      holdT: Math.min(g.dur - 0.3, Math.max(M.at(its[1]), tv) + 0.6),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        for (const s of sides) {
          const p = prog(t, M.at(s.it) - 0.1, 0.42), dir = s.i ? 1 : -1;
          s.card.style.opacity = f2(clamp(p * 2.2));
          s.card.style.transform = wide ? `translateX(${f2((1 - ease.out5(p)) * dir * 90 * u)}px) rotate(${f2((1 - ease.out3(p)) * dir * 4)}deg)` : `translateY(${f2((1 - ease.out5(p)) * dir * 70 * u)}px)`;
          if (s.dt) s.dt.style.opacity = f2(ease.out3(prog(t, M.at(s.it) + 0.2, 0.3)));
        }
        const q = prog(t, tv, 0.34);
        badge.style.opacity = f2(clamp(q * 3));
        badge.style.transform = `scale(${f2(mix(2.2, 1, ease.out5(q)) * (1 + 0.06 * Math.sin(Math.max(0, t - tv - 0.34) * 6) * (q >= 1 ? 1 : 0)))}) rotate(${f2(mix(-30, -8, ease.out3(q)))}deg)`;
      },
    };
  });
})();
