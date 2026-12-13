// M24 library template (real-interface kit): Instagram-style notification banners that slide in from the top (light banner,
// rounded app icon, app name + "now", bold line). The icon is a generic gradient tile with a heart drawn in SVG: no real logo.
// gfx.json: { "template": "ig-notifications", "params": { "stack": "pile" | "list", "app": "Instagram", "lines": ["…"], "max": 4 } }
// Items: one notification per item (its bold line), each arriving on its word. g.title = a sub line under every card (or
// params.lines per card). stack "pile" (default on an overlay): the newest lands in front and the earlier ones tuck behind it,
// peeking out below like a phone's notification stack (compact: fits beside the face). "list" (default on a panel): the newest
// on top pushing the others down, all readable. Best as an overlay at the top (9:16) or float (16:9).
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  const HEART = 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z';
  MG.tpl('ig-notifications', (el, g, c) => {
    const P = g.params || {}, u = c.u, max = Math.max(1, +P.max || 4), n = g.items.length, pile = (P.stack || (g.panel ? 'list' : 'pile')) === 'pile';
    const w = g.panel ? Math.min(el.clientWidth - 80 * u, 900 * u) : g.region.w;
    const root = h('div', `m24 m24-ig${g.panel ? ' m24-in-panel' : ''}`, el);
    const stack = h('div', 'm24-igstack', root); stack.style.width = `${f2(w)}px`;
    const gap = 18 * u, peek = 26 * u;
    const cards = g.items.map((it, i) => {
      const card = h('div', 'm24-igcard', stack);
      card.style.background = MG.tok('ink', 0.96);
      const icon = h('div', 'm24-igicon', card);
      const svg = M.svg('svg', { viewBox: '0 0 24 24' }, icon); M.svg('path', { d: HEART, class: 'm24-igheart' }, svg);
      const body = h('div', 'm24-igbody', card);
      const head = h('div', 'm24-ighead', body);
      h('span', 'm24-igapp', head, String(P.app || 'Instagram'), true);
      h('span', 'm24-ignow', head, 'now', true);
      const main = h('div', 'm24-igmain', body, it.text); M.fit(main, 48 * u, w - 190 * u, 48 * u * 2.5, 36 * u);
      const subT = Array.isArray(P.lines) ? P.lines[i] : g.title;
      if (subT) { const s = h('div', 'm24-igsub', body, subT); M.fit(s, 40 * u, w - 190 * u, 40 * u * 1.3, 32 * u); }
      return { it, card, body, icon };
    });
    const hs = cards.map((x) => x.card.offsetHeight), H = Math.max(...hs, 1), vis = Math.min(n, max);
    stack.style.height = `${f2(pile ? H + (vis - 1) * peek : vis * (H + gap))}px`;
    if (g.panel) { root.style.display = 'flex'; root.style.alignItems = 'center'; root.style.justifyContent = 'center'; }
    return {
      seek(t) {
        root.style.opacity = M.out(g, t);
        cards.forEach((x, i) => {
          const p = prog(t, M.at(x.it) - 0.1, 0.45);
          // how far later cards have pushed this one (list: a card height each; pile: one peek each, and it shrinks behind)
          let y = 0, depth = 0;
          for (let k = i + 1; k < n; k++) { const q = ease.out3(prog(t, M.at(cards[k].it) - 0.1, 0.45)); y += q * (pile ? peek : hs[k] + gap); depth += q; }
          const enter = ease.out5(p), gone = clamp(depth - (max - 1));
          const sc = mix(0.94, 1, enter) * (pile ? 1 - 0.05 * Math.min(depth, max) : mix(1, 0.94, gone));
          x.card.style.opacity = f2(clamp(p * 2.5) * (1 - gone) * (pile ? 1 - 0.18 * Math.min(depth, max - 1) : 1));
          x.card.style.transform = `translateY(${f2(y + (1 - enter) * -(H + 40 * u))}px) scale(${f2(sc)})`;
          x.card.style.zIndex = String(10 + i);
          if (pile) { const o = f2(1 - clamp(depth * 1.6)); x.body.style.opacity = o; x.icon.style.opacity = o; }   // a card tucked behind shows only its edge, like the phone's stack
        });
      },
    };
  });
})();
