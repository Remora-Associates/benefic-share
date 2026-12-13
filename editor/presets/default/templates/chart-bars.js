// M24 library template: bars grow in order as each value is said, the values count up, the biggest bar is in the accent.
// gfx.json: { "template": "chart-bars", "title": "where buyers come from", "params": { "dir": "h" | "v", "max": 100 } }
// Items: one bar per item, "Instagram 40%" (label + the item's last number). dir defaults to horizontal rows when the area is
// tall or the labels are long (most 9:16 beats), vertical columns otherwise. Every number shown must be said in the beat.
(() => {
  const { h, ease, prog, mix } = MG, M = MG.m24, f2 = M.f2;
  MG.tpl('chart-bars', (el, g, c) => {
    const P = g.params || {}, u = c.u, pts = M.points(g, 0.3);
    const B = M.box(el, g, c, { aspect: 1.3, cls: 'm24-bars' }), root = B.box;
    let top = 0;
    if (g.title) { const ti = h('div', 'm24-title', root, g.title); M.fit(ti, 62 * u, B.w, 999, 34 * u); top = ti.offsetHeight + 18 * u; }
    const n = Math.max(1, pts.length), AH = B.h - top;
    const vmax = P.max != null ? +P.max : Math.max(...pts.map((p) => p.value), 1e-9);
    const best = pts.reduce((a, p, i) => (p.value > pts[a].value ? i : a), 0);
    const longest = Math.max(0, ...pts.map((p) => p.label.length));
    const dir = P.dir || (B.w / AH < 1.15 || longest > 9 || n > 6 ? 'h' : 'v');
    const wrap = h('div', `m24-bwrap m24-b${dir}`, root);
    Object.assign(wrap.style, { top: `${f2(top)}px`, height: `${f2(AH)}px` });
    let rows;
    if (dir === 'h') {
      const rh = Math.min(158 * u, AH / n), bh = Math.min(50 * u, rh * 0.36);
      rows = pts.map((p, i) => {
        const row = h('div', 'm24-brow', wrap); row.style.height = `${f2(rh)}px`;
        const lab = p.label ? h('div', 'm24-blab', row, p.label) : null;
        if (lab) M.fit(lab, Math.min(46 * u, rh * 0.36), B.w * 0.95, 999, 32 * u);
        const track = h('div', 'm24-btrack', row); track.style.height = `${f2(bh)}px`;
        const bar = h('div', `m24-bar${i === best ? ' best' : ''}`, track); bar.style.borderRadius = `${f2(bh / 2)}px`;
        const val = h('div', 'm24-bval', track, M.fmt(p.value, p.n)); val.style.fontSize = `${f2(Math.max(40 * u, Math.min(54 * u, bh * 1.1)))}px`;
        return { p, row, lab, bar, val, bh, vw: val.offsetWidth };
      });
      const room = B.w - Math.max(...rows.map((r) => r.vw)) - 22 * u;
      rows.forEach((r) => { r.full = Math.max(r.bh, (r.p.value / vmax) * room); });
    } else {
      const cw = B.w / n, bw = Math.min(cw * 0.62, 150 * u), labH = pts.some((p) => p.label) ? 64 * u : 0, valH = 78 * u, plotH = AH - labH - valH - 10 * u;
      h('div', 'm24-bbase', wrap).style.bottom = `${f2(labH)}px`;
      rows = pts.map((p, i) => {
        const row = h('div', 'm24-bcol', wrap); Object.assign(row.style, { left: `${f2(i * cw)}px`, width: `${f2(cw)}px` });
        const bar = h('div', `m24-bar${i === best ? ' best' : ''}`, row); Object.assign(bar.style, { width: `${f2(bw)}px`, bottom: `${f2(labH)}px`, left: `${f2((cw - bw) / 2)}px`, borderRadius: `${f2(Math.min(22 * u, bw / 3))}px ${f2(Math.min(22 * u, bw / 3))}px 0 0` });
        const val = h('div', 'm24-bval v', row, M.fmt(p.value, p.n)); M.fit(val, 54 * u, cw * 0.98, 999, 32 * u);
        const lab = p.label ? h('div', 'm24-blab v', row, p.label) : null;
        if (lab) { M.fit(lab, 42 * u, cw * 0.96, 999, 30 * u); lab.style.top = `${f2(AH - labH + 10 * u)}px`; }
        return { p, row, lab, bar, val, full: Math.max(6 * u, (p.value / vmax) * plotH), labH, vh: val.offsetHeight };
      });
    }
    const end = Math.max(...pts.map((p) => p.t), 0) + 0.75;
    return {
      holdT: Math.min(g.dur - 0.3, end),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        for (const r of rows) {
          const a = prog(t, r.p.t - 0.18, 0.22), q = prog(t, r.p.t, 0.65), e = ease.out3(q);
          r.row.style.opacity = f2(a);
          const v = M.fmt(r.p.value * e, r.p.n);
          if (r.val.textContent !== v) r.val.textContent = v;
          if (dir === 'h') {
            const w = mix(r.bh, r.full, e);
            r.bar.style.width = `${f2(w)}px`;
            r.val.style.transform = `translate(${f2(w + 18 * u)}px, -50%)`;
            if (r.lab) r.lab.style.transform = `translateX(${f2((1 - ease.out3(a)) * -24 * u)}px)`;
          } else {
            const hh = r.full * e;
            r.bar.style.height = `${f2(hh)}px`;
            r.val.style.transform = `translateY(${f2(AH - r.labH - hh - r.vh - 10 * u)}px)`;
          }
        }
      },
    };
  });
})();
