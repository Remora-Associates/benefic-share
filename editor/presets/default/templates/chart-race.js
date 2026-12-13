// M24 library template: a bar race. The bars grow, overtake each other and re-sort as the values climb; the leader takes the
// accent. Every frame is computed from t alone (values interpolated, rank = a smooth count of who is ahead): seek-safe.
// gfx.json: { "template": "chart-race", "title": "followers", "params": { "steps": ["2022", "2023", "2024"], "until": 3.2 } }
// Items: one contender per item. "Instagram 10 25 40" = its value at each step (the race walks through the steps); with one
// number per item ("Instagram 40") the bars count up together at different paces, so the order still changes. The race runs
// from the first item's word to `until` seconds (default: 0.8 s before the end), then holds the final order. params.steps =
// a label per step shown big in the corner (say them: numbers are checked). Up to 8 contenders.
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
  MG.tpl('chart-race', (el, g, c) => {
    const P = g.params || {}, u = c.u;
    const items = g.items.slice(0, 8).map((it) => { const ns = M.nums(it.text); return { label: M.label(it.text, ns), ns, it }; }).filter((x) => x.ns.length);
    const S = Math.max(1, ...items.map((x) => x.ns.length));
    const B = M.box(el, g, c, { aspect: 1.25, cls: 'm24-race' }), root = B.box;
    let top = 0;
    if (g.title) { const ti = h('div', 'm24-title', root, g.title); M.fit(ti, 62 * u, B.w * 0.7, 999, 34 * u); top = ti.offsetHeight + 18 * u; }
    const t0 = items.length ? M.at(items[0].it) : 0;
    const t1 = Math.max(t0 + 1.2, Math.min(g.dur - 0.8, P.until != null ? +P.until : Math.max(t0 + 2.2, g.dur - 0.8)));
    const fin = items.map((x) => x.ns[x.ns.length - 1]);
    const vmaxAll = Math.max(...fin.map((n) => n.value), ...items.flatMap((x) => x.ns.map((n) => n.value)), 1e-9);
    const r = MG.rng(M.seed(`${g.id}|race`)), pace = items.map(() => 0.45 + r() * 1.6);
    // value of contender i at t
    const val = (i, t) => {
      const x = items[i], p = prog(t, t0, t1 - t0);
      if (S === 1) return x.ns[0].value * ease.out3(p ** pace[i]);
      const vs = Array.from({ length: S }, (_, k) => x.ns[Math.min(x.ns.length - 1, k)].value);
      const f = p * (S - 1), k = Math.min(S - 2, Math.floor(f));
      return mix(vs[k], vs[k + 1], ease.inout(f - k));
    };
    // the step label (a year) sits top right, beside the title, never over a bar
    const stepLab = Array.isArray(P.steps) && P.steps.length ? h('div', 'm24-rstep', root, String(P.steps.reduce((x, y) => (String(y).length > String(x).length ? y : x)))) : null;
    if (stepLab) { M.fit(stepLab, 84 * u, B.w * 0.28, 999, 40 * u); top = Math.max(top, stepLab.offsetHeight + 18 * u); stepLab.textContent = String(P.steps[0]); }
    const n = items.length, AH = B.h - top;
    const lane = h('div', 'm24-rlane', root); Object.assign(lane.style, { top: `${f2(top)}px`, height: `${f2(AH)}px` });
    const rh = Math.min(132 * u, AH / Math.max(1, n)), bh = Math.min(78 * u, rh * 0.74);
    const labW = Math.min(B.w * 0.34, Math.max(...items.map((x) => x.label.length), 4) * 27 * u + 10 * u);
    const bars = items.map((x, i) => {
      const row = h('div', 'm24-rrow', lane); row.style.height = `${f2(rh)}px`;
      const lab = h('div', 'm24-rlab', row, x.label || ' '); lab.style.width = `${f2(labW)}px`; M.fit(lab, Math.min(46 * u, bh * 0.62), labW, 999, 30 * u);
      const bar = h('div', 'm24-rbar', row); Object.assign(bar.style, { left: `${f2(labW + 16 * u)}px`, height: `${f2(bh)}px`, borderRadius: `${f2(14 * u)}px` });
      const v = h('div', 'm24-rval', row, M.fmt(fin[i].value, fin[i])); v.style.fontSize = `${f2(Math.max(40 * u, Math.min(52 * u, bh * 0.7)))}px`;
      return { row, lab, bar, v, vw: v.offsetWidth };
    });
    const track = B.w - labW - 16 * u - Math.max(0, ...bars.map((b) => b.vw)) - 22 * u;
    return {
      holdT: Math.min(g.dur - 0.3, t1 + 0.12),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        const vs = items.map((_, i) => val(i, t)), maxNow = Math.max(vmaxAll * 0.18, ...vs) * 1.04, w = vmaxAll * 0.035;
        let lead = 0; vs.forEach((v, i) => { if (v > vs[lead] + 1e-9) lead = i; });
        bars.forEach((b, i) => {
          let rank = 0;
          for (let j = 0; j < n; j++) if (j !== i) rank += smooth(0.5 + ((vs[j] - vs[i]) / w + (j < i ? 1 : -1)) / 2);
          const a = ease.out3(prog(t, t0 - 0.25 + i * 0.05, 0.3));
          b.row.style.opacity = f2(a);
          b.row.style.transform = `translateY(${f2(rank * rh)}px)`;
          const bw = Math.max(bh * 0.5, (vs[i] / maxNow) * track);
          b.bar.style.width = `${f2(bw)}px`;
          b.bar.classList.toggle('lead', i === lead && t >= t0);
          b.v.style.transform = `translate(${f2(labW + 16 * u + bw + 16 * u)}px, -50%)`;
          const s = M.fmt(vs[i], fin[i]); if (b.v.textContent !== s) b.v.textContent = s;
        });
        if (stepLab) { const k = Math.min(P.steps.length - 1, Math.round(prog(t, t0, t1 - t0) * (P.steps.length - 1))), s = String(P.steps[k]); if (stepLab.textContent !== s) stepLab.textContent = s; stepLab.style.opacity = f2(ease.out3(prog(t, t0 - 0.2, 0.3))); }
      },
    };
  });
})();
