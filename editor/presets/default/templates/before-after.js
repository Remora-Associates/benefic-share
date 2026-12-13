// M24 library template: before / after. Variant "split" (default): two cards, the after card lands on its word and the before
// card dims with a strike through it. Variant "wipe": one card, a divider wipes across on the after word, revealing the after.
// gfx.json: { "template": "before-after", "variant": "split" | "wipe", "params": { "labels": ["Before", "After"] } }
// Items: [before, after] (the first two items). Side by side in a wide area, stacked in a tall one.
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('before-after', (el, g, c) => {
    const P = g.params || {}, u = c.u, wipe = g.variant === 'wipe';
    const [A, Bt] = [g.items[0], g.items[1] || g.items[0]];
    const labels = Array.isArray(P.labels) ? P.labels : ['Before', 'After'];
    const B = M.box(el, g, c, { aspect: wipe ? 1.7 : 1.5, cls: `m24-ba${wipe ? ' wipe' : ''}`, backed: false }), root = B.box;
    const wide = B.w / B.h >= 1.05;
    if (wipe) {
      const card = h('div', 'm24-bacard m24-bawipe', root);
      const mk = (cls, it, lab) => { const s = h('div', `m24-baside ${cls}`, card); const l = h('div', 'm24-balab', s, lab); const tx = h('div', 'm24-batext', s, it.text); M.fit(tx, (g.panel ? 76 : 64) * u, B.w - 120 * u, B.h - 160 * u, 34 * u); return { s, l, tx }; };
      const b = mk('before', A, labels[0]), a = mk('after', Bt, labels[1]);
      const bar = h('div', 'm24-badiv', card), knob = h('div', 'm24-baknob', bar);
      void knob;
      return {
        holdT: Math.min(g.dur - 0.3, M.at(Bt) + 0.85),
        seek(t) {
          B.root.style.opacity = M.out(g, t);
          card.style.opacity = f2(ease.out3(prog(t, M.at(A) - 0.15, 0.3)));
          card.style.transform = `scale(${f2(mix(0.94, 1, ease.out3(prog(t, M.at(A) - 0.15, 0.35))))})`;
          const p = ease.inout(prog(t, M.at(Bt) - 0.1, 0.75));
          a.s.style.clipPath = `inset(0 ${f2((1 - p) * 100)}% 0 0)`;
          bar.style.left = `${f2(p * 100)}%`;
          bar.style.opacity = f2(p > 0 && p < 1 ? 1 : 0);
          b.s.style.opacity = f2(1 - 0.0 * p);
        },
      };
    }
    const row = h('div', `m24-barow${wide ? '' : ' tall'}`, root);
    const cw = wide ? (B.w - 110 * u) / 2 : B.w, ch = wide ? B.h : (B.h - 90 * u) / 2;
    const side = (cls, it, lab) => {
      const s = h('div', `m24-bacard ${cls}`, row); Object.assign(s.style, { width: `${f2(cw)}px`, height: `${f2(ch)}px` });
      const l = h('div', 'm24-balab', s, lab);
      const tx = h('div', 'm24-batext', s, it.text); M.fit(tx, (g.panel ? 70 : 60) * u, cw - 70 * u, ch - 130 * u, 32 * u);
      const strike = h('div', 'm24-bastrike', s);
      return { s, l, tx, strike, it };
    };
    const b = side('before', A, labels[0]);
    const arrow = h('div', `m24-baarrow${wide ? '' : ' down'}`, row);
    const a = side('after', Bt, labels[1]);
    return {
      holdT: Math.min(g.dur - 0.3, M.at(Bt) + 0.7),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        const pb = prog(t, M.at(A) - 0.12, 0.4), pa = prog(t, M.at(Bt) - 0.12, 0.42), dim = ease.out3(prog(t, M.at(Bt), 0.4));
        b.s.style.opacity = f2(clamp(pb * 2) * mix(1, 0.62, dim));
        b.s.style.transform = `translate${wide ? 'X' : 'Y'}(${f2((1 - ease.out3(pb)) * -40 * u)}px) scale(${f2(mix(1, 0.96, dim))})`;
        b.strike.style.transform = `translateY(-50%) scaleX(${f2(ease.out3(prog(t, M.at(Bt) + 0.1, 0.4)))})`;
        a.s.style.opacity = f2(clamp(pa * 2));
        a.s.style.transform = `translate${wide ? 'X' : 'Y'}(${f2((1 - ease.out5(pa)) * 60 * u)}px) scale(${f2(mix(0.9, 1, ease.back(pa)))})`;
        arrow.style.opacity = f2(ease.out3(prog(t, M.at(Bt) - 0.3, 0.3)));
        arrow.style.transform = `${wide ? 'rotate(-45deg)' : 'rotate(45deg)'} scale(${f2(mix(0.4, 1, ease.back(prog(t, M.at(Bt) - 0.3, 0.35))))})`;
      },
    };
  });
})();
