// M17 3D template: a rising 3D bar per item ("Instagram 40%", "TikTok 25%"), each bar growing on its spoken word with its value
// counting up on top and its name under it; the biggest bar is the accent. The camera swings gently (a function of t).
// gfx.json: { "template": "3d-bars", "params": { "top": "accent", "bar": "muted", "swing": 0.06 } }
// Items without a number get equal-step heights (the count is then decoration, not data).
(() => {
  const NUM = /(?:^|\s)([^\s\d]*)(\d[\d,]*(?:\.\d+)?)(\S*)/;   // a number with what is stuck to it ($, %, x)
  MG.tpl3d('3d-bars', {
    aspect: 1.5,
    defaults: { top: 'accent', bar: 'muted', swing: 0.06 },
    build(x) {
      const { T, g, P, ease, prog } = x;
      const items = g.items.map((it, i) => {
        const m = it.text.match(NUM);
        const val = m ? parseFloat(m[2].replace(/,/g, '')) : i + 1;
        const valText = m ? `${m[1].trim()}${m[2]}${m[3]}` : null;
        const name = m ? it.text.replace(m[0], ' ').replace(/\s+/g, ' ').trim() : it.text;
        const dec = m ? (m[2].split('.')[1] || '').length : 0;
        return { it, val, valText, name, dec, pre: m ? m[1].trim() : '', post: m ? m[3] : '' };
      });
      const N = items.length, vmax = Math.max(...items.map((b) => b.val), 1e-6);
      const scene = new T.Scene();
      const cam = new T.PerspectiveCamera(30, x.W / x.H, 0.1, 200);
      scene.add(new T.HemisphereLight(0xffffff, x.color('paper'), 1.4));
      const key = new T.DirectionalLight(0xffffff, 2.4); key.position.set(-4, 7, 6); scene.add(key);
      const bw = 0.8, gap = 0.55, Hmax = 2.4, span = N * bw + (N - 1) * gap;
      const geo = new T.BoxGeometry(bw, 1, bw); geo.translate(0, 0.5, 0);
      const base = new T.Mesh(new T.BoxGeometry(span + 0.6, 0.04, bw + 0.5), new T.MeshStandardMaterial({ color: x.color('muted', 'paper', 0.5), roughness: 0.8 }));
      base.position.y = -0.02; scene.add(base);
      const bars = items.map((b, i) => {
        const xpos = -span / 2 + bw / 2 + i * (bw + gap);
        const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color: b.val === vmax ? x.color(P.top) : x.color(P.bar, 'paper', 0.25), roughness: 0.45, metalness: 0.05 }));
        mesh.position.x = xpos; scene.add(mesh);
        const out = { b, mesh, h: Math.max(0.08, (Hmax * b.val) / vmax) };
        if (b.valText) {
          const lv = x.label(b.valText, { px: 72, weight: 900, lines: 1, dynamic: true });
          const hh = Math.min(0.36 / lv.fontFrac, (bw + gap * 0.9) / lv.aspect);
          out.v = new T.Mesh(new T.PlaneGeometry(hh * lv.aspect, hh), x.textMat(lv, 'ink'));
          out.v.position.x = xpos; out.vh = hh; out.lv = lv; scene.add(out.v); x.mirror(out.v, lv);
        }
        if (b.name) {
          const ln = x.label(b.name, { px: 110, weight: 700, role: 'text', lines: 2, maxW: 110 * 5 });
          const hh = Math.min(0.26 / ln.fontFrac, (bw + gap * 0.9) / ln.aspect);
          const nm = new T.Mesh(new T.PlaneGeometry(hh * ln.aspect, hh), x.textMat(ln, 'ink'));
          nm.position.set(xpos, -0.1 - hh / 2, bw / 2 + 0.3); scene.add(nm); x.mirror(nm, ln); out.n = nm;
        }
        return out;
      });
      const target = new T.Vector3(0, Hmax * 0.38, 0);
      const dist = x.fit(cam, span + 1.0, Hmax + 1.4, 0.88);
      return {
        scene, camera: cam,
        update(t) {
          const e = prog(t, g.dur - 0.4, 0.34);   // fully gone a frame before off
          const sw = -0.32 + P.swing * Math.sin(t * 0.5);
          cam.position.set(target.x + Math.sin(sw) * dist, target.y + dist * 0.28, target.z + Math.cos(sw) * dist); cam.lookAt(target);
          const bs = ease.out3(prog(t, items[0].it.t - 0.35, 0.4)) * (1 - ease.inout(e));   // the base slides out before the first bar, away with the exit
          base.visible = bs > 0.001; base.scale.x = Math.max(1e-4, bs);
          for (const o of bars) {
            const a = prog(t, o.b.it.t - 0.1, 0.5), p = ease.out3(a) * (1 - ease.inout(e));
            o.mesh.visible = p > 0.001; o.mesh.scale.y = Math.max(1e-4, o.h * p);
            if (o.v) { o.v.visible = p > 0.02; o.v.position.y = o.h * p + 0.08 + o.vh / 2; o.v.quaternion.copy(cam.quaternion); o.lv.set(`${o.b.pre}${(o.b.val * ease.out3(a)).toFixed(o.b.dec)}${o.b.post}`); if (a >= 1) o.lv.set(o.b.valText); }
            if (o.n) { o.n.material.opacity = Math.min(1, a * 3) * (1 - e); o.n.quaternion.copy(cam.quaternion); }
          }
        },
      };
    },
  });
})();
