// M17 3D template: one card per item on a tilted ring (idea: HyperFrames orbit-card / Video-FX orbit, rewritten for three.js
// via MG.tpl3d). Each card pops onto the ring on its spoken word and the ring turns it to the front; far cards sink into the
// fog. Best as a fullscreen/panel beat or the 9:16 "center" layout with 2-6 items.
// gfx.json: { "template": "3d-orbit", "title": "optional", "params": { "card": "paper", "text": "ink", "bar": "accent", "tilt": 0.2, "drift": 0.04 } }
(() => {
  MG.tpl3d('3d-orbit', {
    aspect: 1.5,
    defaults: { card: 'paper', text: 'ink', bar: 'accent', tilt: 0.2, drift: 0.04 },
    build(x) {
      const { T, g, P, ease, prog, mix } = x;
      const items = g.items.length ? g.items : [{ text: g.title || '', t: 0.1 }];
      const N = items.length, step = (Math.PI * 2) / Math.max(N, 3);
      const scene = new T.Scene();
      const cam = new T.PerspectiveCamera(32, x.W / x.H, 0.1, 200);
      scene.add(new T.HemisphereLight(0xffffff, x.color('paper'), 1.5));
      const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 7); scene.add(key);
      const cw = 2.4, ch = 1.5, R = Math.max(1.9, (Math.max(N, 3) * cw * 1.18) / (Math.PI * 2));
      // rounded card body (extruded), its words on the front, an accent bar
      const shape = new T.Shape(), rr = 0.14, X0 = -cw / 2, Y0 = -ch / 2;
      shape.moveTo(X0 + rr, Y0); shape.lineTo(X0 + cw - rr, Y0); shape.quadraticCurveTo(X0 + cw, Y0, X0 + cw, Y0 + rr); shape.lineTo(X0 + cw, Y0 + ch - rr);
      shape.quadraticCurveTo(X0 + cw, Y0 + ch, X0 + cw - rr, Y0 + ch); shape.lineTo(X0 + rr, Y0 + ch); shape.quadraticCurveTo(X0, Y0 + ch, X0, Y0 + ch - rr); shape.lineTo(X0, Y0 + rr); shape.quadraticCurveTo(X0, Y0, X0 + rr, Y0);
      const body = new T.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 12 });
      body.translate(0, 0, -0.08);
      const bodyMat = new T.MeshStandardMaterial({ color: x.color(P.card, 'ink', 0.07), roughness: 0.55, metalness: 0.1 });
      const barGeo = new T.PlaneGeometry(0.5, 0.06);
      const barMat = new T.MeshBasicMaterial({ color: x.color(P.bar) });
      const ring = new T.Group(); ring.rotation.x = P.tilt; scene.add(ring);
      const spin = new T.Group(); ring.add(spin);
      const cards = items.map((it, i) => {
        const pivot = new T.Group(); pivot.rotation.y = i * step; spin.add(pivot);
        const card = new T.Group(); card.position.z = R; pivot.add(card);
        card.add(new T.Mesh(body, bodyMat));
        const lab = x.label(it.text, { px: 120, weight: 800, lines: 3, maxW: 120 * 6.5, align: 'left' });
        const pw = Math.min(cw * 0.84, ch * 0.66 * lab.aspect), ph = pw / lab.aspect;
        const face = new T.Mesh(new T.PlaneGeometry(pw, ph), x.textMat(lab, P.text));
        face.position.set(-cw * 0.42 + pw / 2, -0.08, 0.002); card.add(face);
        const bar = new T.Mesh(barGeo, barMat); bar.position.set(-cw / 2 + 0.2 + 0.25, ch / 2 - 0.2, 0.002); card.add(bar);
        x.mirror(face, lab, { facing: 0.8 });
        return { card, it };
      });
      const dist = x.fit(cam, 2 * R * 0.62 + cw, ch * 1.9, 0.9);
      cam.position.set(0, ch * 0.55, R + dist * 0.72); cam.lookAt(0, -ch * 0.1, R * 0.35);
      scene.fog = new T.Fog(x.color('paper'), cam.position.z - R * 0.2, cam.position.z + R * 1.6);
      return {
        scene, camera: cam,
        update(t) {
          const e = prog(t, g.dur - 0.45, 0.4);   // fully gone a frame before off
          ring.visible = e < 1 && t >= items[0].t - 0.3;
          if (!ring.visible) return;
          let ang = 0; for (let i = 1; i < N; i++) ang += ease.inout(prog(t, items[i].t - 0.2, 0.7));
          spin.rotation.y = -ang * step - P.drift * t - e * 1.4;
          ring.scale.setScalar(Math.max(1e-4, 1 - ease.inout(e)));
          cards.forEach(({ card, it }) => { const a = prog(t, it.t - 0.3, 0.42); card.visible = a > 0; card.scale.setScalar(Math.max(1e-4, mix(0.2, 1, ease.back(a)))); });
        },
      };
    },
  });
})();
