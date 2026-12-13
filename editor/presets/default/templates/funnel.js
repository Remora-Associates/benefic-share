// M24 library template: a funnel. Stages narrow from top to bottom, each lands on its word with its number counting up; the
// last stage (the result) is in accent2.
// gfx.json: { "template": "funnel", "title": "from view to buyer", "params": { "scale": "rank" | "value" } }
// Items: one stage per item, "Visitors 10,000" (label + the item's last number; a stage without a number shows its words only).
// scale "rank" (default): even steps, always readable; "value": widths follow the numbers (square root, never under 34 %).
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('funnel', (el, g, c) => {
    const P = g.params || {}, u = c.u, n = g.items.length;
    const B = M.box(el, g, c, { aspect: 1.1, cls: 'm24-funnel' }), root = B.box;
    const col = h('div', 'm24-fcol', root);
    const title = g.title ? h('div', 'm24-title', col, g.title) : null;
    if (title) M.fit(title, 62 * u, B.w, 999, 34 * u);
    const st = g.items.map((it) => { const ns = M.nums(it.text), nn = ns[ns.length - 1]; return { it, n: nn || null, label: nn ? M.label(it.text, ns) : it.text }; });
    const avail = B.h - (title ? title.offsetHeight + 20 * u : 0), gap = 12 * u, bh = Math.min(140 * u, (avail - gap * (n - 1)) / Math.max(1, n));
    const v0 = st[0]?.n?.value || 1;
    const widths = st.map((s, i) => (P.scale === 'value' && s.n ? Math.max(0.34, Math.sqrt(s.n.value / v0)) : 1 - (i * Math.min(0.13, 0.62 / Math.max(1, n - 1)))));
    const bands = st.map((s, i) => {
      const w = widths[i] * B.w, wn = (i < n - 1 ? widths[i + 1] : widths[i] * 0.86) * B.w, d = Math.max(0, (w - wn) / 2);
      const band = h('div', `m24-fband${i === n - 1 && n > 1 ? ' last' : ''}`, col); Object.assign(band.style, { width: `${f2(w)}px`, height: `${f2(bh)}px`, marginTop: i ? `${f2(gap)}px` : '0' });
      const bg = h('div', 'm24-fbg', band); bg.style.clipPath = `polygon(0 0, 100% 0, calc(100% - ${f2(d)}px) 100%, ${f2(d)}px 100%)`;
      bg.style.opacity = i === n - 1 && n > 1 ? '1' : f2(1 - i * Math.min(0.16, 0.5 / Math.max(1, n - 1)));
      const inner = h('div', 'm24-fin', band); inner.style.padding = `0 ${f2(d + 22 * u)}px`;
      const lab = h('div', 'm24-flab', inner, s.label); const fs = Math.min(50 * u, bh * 0.4);
      const val = s.n ? h('div', 'm24-fval', inner, M.fmt(s.n.value, s.n)) : null;
      if (val) val.style.fontSize = `${f2(Math.max(40 * u, Math.min(64 * u, bh * 0.5)))}px`;
      M.fit(lab, Math.max(32 * u, fs), w - 2 * d - 44 * u - (val ? val.offsetWidth + 24 * u : 0), bh * 0.9, 30 * u);
      return { s, band, val };
    });
    return {
      holdT: Math.min(g.dur - 0.3, Math.max(0, ...g.items.map((it) => M.at(it))) + 0.7),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        if (title) title.style.opacity = f2(ease.out3(prog(t, 0, 0.3)));
        for (const b of bands) {
          const a = M.at(b.s.it), p = prog(t, a - 0.1, 0.4), q = ease.out3(prog(t, a, 0.6));
          b.band.style.opacity = f2(clamp(p * 2.4));
          b.band.style.transform = `translateY(${f2((1 - ease.out3(p)) * -26 * u)}px) scaleX(${f2(mix(0.7, 1, ease.back(p)))})`;
          if (b.val) { const s = M.fmt(b.s.n.value * q, b.s.n); if (b.val.textContent !== s) b.val.textContent = s; }
        }
      },
    };
  });
})();
