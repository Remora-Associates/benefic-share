// M16 hand-ported GSAP template: the beat's words with a hand-drawn mark drawing on (from HyperFrames hw-underline /
// hw-callout-circle, Apache-2.0, HeyGen: squiggle path maths + "boil" wobble, rewritten for Benefic's tokens and seek(t)).
// gfx.json: { "template": "hw-mark", "variant": "underline" | "circle" | "strike", "params": { "boil": true } }
// The mark lands on the first item's word time; the boil is a pure function of t (stepped every 3 frames, like hand animation).
(() => {
  const hash = (n, seed) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  function markPath(w, h, style, seed) {
    const wob = (n, r = 5) => hash(n, seed) * r, mid = h / 2;
    if (style === 'strike') return `M ${2 + wob(1, 3)} ${mid + wob(2)} L ${w - 4 + wob(3, 3)} ${mid - 3 + wob(4)}`;
    if (style === 'circle') {   // a loose ellipse that overshoots its start, like a pen circle
      const cx = w / 2, cy = h / 2, rx = w / 2, ry = h / 2, pts = [];
      for (let k = 0; k <= 26; k++) { const a = -Math.PI * 0.62 + (k / 24) * Math.PI * 2; pts.push([cx + Math.cos(a) * (rx + wob(k, 6)), cy + Math.sin(a) * (ry + wob(k + 40, 5))]); }
      return 'M ' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L ');
    }
    const segs = Math.max(5, Math.round(w / 95));
    let d = `M 2 ${mid + wob(0, 4)}`;
    for (let i = 1; i <= segs; i++) { const x = (w / segs) * i; d += ` Q ${x - w / segs / 2 + wob(i * 4 + 1, 9)} ${mid + (i % 2 ? -1 : 1) * (9 + wob(i * 4 + 2, 4))} ${x.toFixed(1)} ${mid + wob(i * 4 + 3, 4)}`; }
    return d;
  }
  MG.tplGsap('hw-mark', {
    width: 1080, height: 600,
    css: `
      .hw { position: absolute; left: 60px; top: 160px; white-space: nowrap; }
      .hw-text { font-family: var(--font-display); font-weight: 800; font-size: 96px; color: var(--ink); line-height: 1.05; letter-spacing: -0.01em;
                 text-shadow: 0 4px 18px var(--shadow); }
      .hw-mark { position: absolute; pointer-events: none; }
      .hw-mark svg { width: 100%; height: 100%; overflow: visible; display: block; }
      .hw-mark path { fill: none; stroke: var(--accent); stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; }`,
    html: `<div class="hw"><div class="hw-text" id="hw-text"></div><div class="hw-mark" id="hw-m"><svg><path></path></svg></div></div>`,
    build(frame, g, c, gsap, P) {
      const sh = frame.getRootNode(), text = sh.getElementById('hw-text'), mark = sh.getElementById('hw-m'), path = mark.querySelector('path'), svg = mark.querySelector('svg');
      text.textContent = g.items.map((i) => i.text).join(' ') || g.title || '';
      text.dataset.text = '1';
      c.fit(text, 96, 960);
      const style = g.variant === 'circle' || g.variant === 'strike' ? g.variant : 'underline';
      const tw = text.offsetWidth, th = text.offsetHeight;
      const box = style === 'circle' ? { l: -34, t: -22, w: tw + 68, h: th + 44 } : style === 'strike' ? { l: -8, t: th * 0.42, w: tw + 16, h: 34 } : { l: -10, t: th - 6, w: tw + 20, h: 38 };
      Object.assign(mark.style, { left: `${box.l}px`, top: `${box.t}px`, width: `${box.w}px`, height: `${box.h}px` });
      svg.setAttribute('viewBox', `0 0 ${box.w} ${box.h}`);
      path.setAttribute('d', markPath(box.w, box.h, style, 4 + g.id.length));
      const len = path.getTotalLength();
      const tl = gsap.timeline({ paused: true });
      const land = Math.max(0.15, (g.items[0]?.t ?? 0.2));
      gsap.set(text, { opacity: 0, y: 26 });
      gsap.set(path, { strokeDasharray: len, strokeDashoffset: len });
      tl.to(text, { opacity: 1, y: 0, duration: 0.36, ease: 'power3.out' }, 0.05);
      tl.to(path, { strokeDashoffset: 0, duration: style === 'circle' ? 0.6 : 0.5, ease: 'power2.inOut' }, land + 0.1);
      tl.to([text, mark], { opacity: 0, y: -14, duration: 0.3, ease: 'power2.in' }, Math.max(land + 1.4, g.dur - 0.3));
      if (P.boil !== false) tl.eventCallback('onUpdate', () => {   // wobble stepped every 3 frames: pure in t
        const step = Math.floor((tl.time() * 30) / 3);
        gsap.set(mark, { x: hash(step * 3, 5) * 1.5, rotation: hash(step * 3 + 2, 5) * 0.4 });
      });
      return tl;
    },
  });
})();
