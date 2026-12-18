// M63 bhairoo finale: teardown-end (its own beat, layout full). See teardown.js for the spec. Pure function of t.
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
  MG.tpl('teardown-end', (el, g, c) => {
    css(); el.classList.add('td-host');
    const U = c.u, W = g.region.w, H = g.region.h, P = g.params || {};
    const px = (v) => `${f2(v * U)}px`;
    const root = h('div', 'td-end', el); Object.assign(root.style, { width: `${W}px`, height: `${H}px` });
    const bg = h('div', 'td-endbg', root);
    const labels = P.labels || ['BEFORE', 'AFTER'];
    const mk = (img, side) => { const d = h('div', 'td-strip', root); d.style.borderRadius = px(6); return { d, side, load: loadImg(d, img) }; };
    const A = mk(P.before, 'l'), B = mk(P.after, 'r');
    const lab = (txt, cls) => { const d = h('div', `td-lab ${cls}`, root); d.textContent = txt; d.dataset.text = '1'; d.style.fontSize = px(52); return d; };
    const LA = lab(labels[0], 'b'), LB = lab(labels[1], 'a');
    if (P.afterTone === 'yellow') { LB.style.color = 'var(--winAlt)'; LB.style.textShadow = '0 0 18px var(--winAlt)'; LB.style.fontStyle = 'italic'; LA.style.fontStyle = 'italic'; }
    const topY = (P.top ?? 0.16) * H, maxH = (P.height ?? 0.57) * H, colW = W * 0.3, gap = W * 0.06;
    const ready = Promise.all([A.load, B.load]).then((rs) => {
      [A, B].forEach((S, i) => {
        const r = rs[i], a = r.h / r.w; let w = colW, hh = w * a;
        if (hh > maxH) { hh = maxH; w = hh / a; }
        S.w = w; S.h = hh; S.x = i ? W / 2 + gap / 2 : W / 2 - gap / 2 - w; S.y = topY;
        Object.assign(S.d.style, { width: `${f2(w)}px`, height: `${f2(hh)}px`, top: `${f2(topY)}px`, left: `${f2(S.x)}px` });
      });
      [[LA, A], [LB, B]].forEach(([L, S]) => Object.assign(L.style, { left: `${f2(S.x + S.w / 2)}px`, top: `${f2(topY - 80 * U)}px` }));
    });
    return {
      ready, holdT: Math.min(g.dur - 0.05, 1.2),
      seek(t) {
        bg.style.opacity = f2(ease.out3(prog(t, 0, 5 / 30)));
        [A, B].forEach((S, i) => { const q = (ease.softLand || ease.out5)(prog(t, 0.1 + i * 0.05, 14 / 30)); const off = (1 - q) * (i ? W - S.x : -(S.x + S.w)); S.d.style.transform = `translateX(${f2(off)}px)`; S.d.style.opacity = f2(clamp(q * 1.5)); });
        const pa = prog(t, 0.6, 5 / 30), pb = prog(t, 0.75, 0.4);
        LA.style.opacity = f2(ease.out3(pa)); LA.style.transform = 'translateX(-50%)';
        LB.style.opacity = f2(clamp(pb * 4)); LB.style.transform = `translateX(-50%) scale(${f2(mix(0.6, 1, (ease.popOver || ease.back)(pb)))})`;
      },
    };
  });
})();
