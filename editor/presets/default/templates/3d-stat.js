// M17 3D template: the beat's number slams in from the camera as thick 3D type, counts up to the spoken value, lands with a
// shock ring and settles into a slow sway; the second item (or "sub") sits under it as a label. three.js via MG.tpl3d.
// gfx.json: { "template": "3d-stat", "sub": "of buyers", "params": { "front": "ink", "side": "accent", "count": true, "layers": 22, "depth": 0.32 } }
// Colours are token names. The extrusion is the same type plane stacked in depth (sides fade from "side" towards paper), so
// the front face stays exactly on token. Every pose comes from t alone.
(() => {
  const parseNum = (s) => {
    const m = String(s).match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/); if (!m) return null;
    return { pre: m[1], val: parseFloat(m[2].replace(/,/g, '')), dec: (m[2].split('.')[1] || '').length, comma: m[2].includes(','), post: m[3] };
  };
  const fmt = (n, v) => n.pre + (n.comma ? v.toLocaleString('en-US', { minimumFractionDigits: n.dec, maximumFractionDigits: n.dec }) : v.toFixed(n.dec)) + n.post;
  MG.tpl3d('3d-stat', {
    aspect: 2,
    defaults: { front: 'ink', side: 'accent', ring: 'accent2', count: true, layers: 22, depth: 0.32 },
    build(x) {
      const { T, g, P, ease, prog, mix, clamp } = x;
      const main = String(g.items[0]?.text ?? g.title ?? '');
      const sub = g.sub ?? g.items[1]?.text ?? null;
      const t0 = g.items[0]?.t ?? 0.1, t1 = t0 + 0.32;
      let n = P.count !== false ? parseNum(main) : null;
      if (n && fmt(n, n.val) !== main) n = null;   // a format the count can't reproduce exactly: no count
      const scene = new T.Scene();
      const cam = new T.PerspectiveCamera(28, x.W / x.H, 0.1, 200);
      const grp = new T.Group(); scene.add(grp);
      const num = new T.Group(); grp.add(num);
      // the number: front face + stacked sides, drawn back to front
      const lab = x.label(main, { px: 240, weight: 900, lines: 1, dynamic: !!n });
      const hN = 1, wN = hN * lab.aspect;
      const geo = new T.PlaneGeometry(wN, hN);
      const L = Math.max(4, Math.round(P.layers)), depth = +P.depth;
      for (let i = L; i >= 1; i--) {
        const m = new T.Mesh(geo, x.textMat(lab, P.side, { color: x.color(P.side, 'paper', 0.15 + 0.55 * (i / L)) }));
        m.position.z = -(i / L) * depth; m.renderOrder = -i; num.add(m);
      }
      const front = new T.Mesh(geo, x.textMat(lab, P.front));
      front.renderOrder = 1; num.add(front);
      x.mirror(front, lab);
      // shock ring behind the number on landing
      const ring = new T.Mesh(new T.RingGeometry(0.96, 1, 96), new T.MeshBasicMaterial({ color: x.color(P.ring), transparent: true, depthWrite: false, side: T.DoubleSide }));
      ring.position.z = -depth - 0.05; ring.renderOrder = -L - 1; num.add(ring);
      const rBase = Math.max(wN, hN) * 0.55;
      // the label under it
      let subM = null, hS = 0;
      if (sub) {
        const ls = x.label(sub, { px: 110, weight: 700, role: 'text', lines: 2, maxW: 110 * 11 });
        hS = Math.min(0.3 / ls.fontFrac, (wN * 1.25) / ls.aspect);
        subM = new T.Mesh(new T.PlaneGeometry(hS * ls.aspect, hS), x.textMat(ls, 'ink'));
        subM.position.y = -hN / 2 - 0.12 - hS / 2; subM.renderOrder = 2; grp.add(subM);
        x.mirror(subM, ls);
      }
      const totH = hN + (sub ? 0.12 + hS : 0), totW = Math.max(wN, sub ? subM.geometry.parameters.width : 0);
      const yc = hN / 2 - totH / 2;
      grp.position.y = -yc;
      cam.position.set(0, 0, x.fit(cam, totW * 1.08, totH, 0.84)); cam.lookAt(0, 0, 0);
      return {
        scene, camera: cam, holdT: Math.min(g.dur - 0.1, t0 + 0.85),
        update(t) {
          const a = prog(t, t0 - 0.12, 0.44), e = prog(t, g.dur - 0.4, 0.34);   // fully gone a frame before off
          grp.visible = a > 0 && e < 1;
          if (!grp.visible) return;
          const land = clamp((t - t1) / 0.6);
          const bump = t > t1 ? Math.exp(-(t - t1) * 9) * Math.sin((t - t1) * 30) * 0.05 : 0;
          const s = mix(3.2, 1, ease.out5(a)) * (1 - ease.inout(e));
          num.scale.setScalar(Math.max(1e-4, s * (1 + bump)));
          num.rotation.y = mix(-1.1, -0.2, ease.out3(a)) + 0.05 * Math.sin((t - t1) * 1.1) * land + e * 1.2;
          num.rotation.x = mix(0.5, 0.08, ease.out3(a)) + 0.02 * Math.sin((t - t1) * 0.8) * land;
          const ra = prog(t, t1 - 0.04, 0.55);
          ring.visible = ra > 0 && ra < 1;
          ring.scale.setScalar(rBase * mix(0.9, 2.4, ease.out3(ra)));
          ring.material.opacity = 0.85 * (1 - ra);
          if (n) lab.set(fmt(n, n.val * ease.out3(prog(t, t0 - 0.12, 0.8))));
          if (subM) { const b = prog(t, t1, 0.35); subM.material.opacity = b * (1 - e); subM.position.y = -hN / 2 - 0.12 - hS / 2 - (1 - ease.out3(b)) * 0.25; }
        },
      };
    },
  });
})();
