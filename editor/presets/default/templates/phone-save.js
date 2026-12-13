// M24 library template (real-interface kit): a phone playing a Reel (the beat's words as its on-screen text, a creator line,
// the right-hand rail of heart / comment / share / save icons drawn in SVG); a finger taps the save icon, it fills and pops,
// and a "Saved" toast slides up. Generic icons only, no logos.
// gfx.json: { "template": "phone-save", "params": { "user": "@yourhandle", "toast": "Saved", "tap": 3.2 } }
// Items: [reel text, (optional) the word that triggers the tap, e.g. "save this"]. The tap lands on item 2's word (else 1 s
// after item 1, or params.tap seconds); the toast says params.toast, else "Saved". Best on a fullscreen beat (9:16 "full" or a
// 16:9 split); in a 9:16 split the phone is small.
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  const ICON = {
    heart: 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z',
    comment: 'M20.5 11.6a8.4 8.4 0 0 1-12.3 7.4L3.5 20.5l1.5-4.6a8.4 8.4 0 1 1 15.5-4.3z',
    share: 'M21 3.5 10.2 13.8M21 3.5l-6.6 17-4.2-6.7-6.7-4.2z',
    save: 'M6 3.5h12v17l-6-5.2-6 5.2z',
  };
  MG.tpl('phone-save', (el, g, c) => {
    const P = g.params || {}, u = c.u;
    const B = M.box(el, g, c, { aspect: 0.62, cls: 'm24-phone', backed: false }), root = B.box;
    const ph = Math.min(B.h, B.w / 0.49), pw = ph * 0.49;
    const phone = h('div', 'm24-pbody', root); Object.assign(phone.style, { width: `${f2(pw)}px`, height: `${f2(ph)}px`, borderRadius: `${f2(pw * 0.14)}px`, padding: `${f2(pw * 0.035)}px` });
    const screen = h('div', 'm24-pscreen', phone); screen.style.borderRadius = `${f2(pw * 0.11)}px`;
    h('div', 'm24-pnotch', screen).style.width = `${f2(pw * 0.3)}px`;
    const sw = pw * 0.93, k = sw / 400;   // the screen is laid out on a 400-wide grid
    const cap = h('div', 'm24-pcap', screen, g.items[0].text);
    M.fit(cap, Math.max(32 * u, 46 * k), sw * 0.74, ph * 0.34, 30 * u);
    const user = h('div', 'm24-puser', screen); const av = h('i', 'm24-pav', user); av.style.width = av.style.height = `${f2(34 * k)}px`;
    h('span', 'm24-phandle', user, String(P.user || '@creator'), true).style.fontSize = `${f2(Math.max(22 * k, 13))}px`;
    const capline = h('div', 'm24-pcapline', screen); capline.style.background = MG.tok('ink', 0.55); capline.style.height = `${f2(12 * k)}px`;
    const rail = h('div', 'm24-prail', screen); rail.style.gap = `${f2(30 * k)}px`;
    const icons = {};
    for (const name of ['heart', 'comment', 'share', 'save']) {
      const b = h('div', `m24-pico ${name}`, rail); b.style.width = b.style.height = `${f2(44 * k)}px`;
      const svg = M.svg('svg', { viewBox: '0 0 24 24' }, b); icons[name] = { b, path: M.svg('path', { d: ICON[name], 'stroke-width': 2 }, svg) };
    }
    const ring = h('div', 'm24-pring', screen), finger = h('div', 'm24-pfinger', screen);
    ring.style.background = MG.tok('ink', 0.35); finger.style.background = MG.tok('ink', 0.5);
    const toast = h('div', 'm24-ptoast', screen); toast.style.background = MG.tok('ink', 0.96);
    const tsv = M.svg('svg', { viewBox: '0 0 24 24', class: 'm24-ptico' }, toast); M.svg('path', { d: ICON.save }, tsv);
    const tt = h('span', 'm24-pttext', toast, String(P.toast || 'Saved')); tt.style.fontSize = `${f2(Math.max(32 * u, 30 * k))}px`;
    const prog0 = h('div', 'm24-pprog', screen), pfill = h('i', '', prog0); prog0.style.background = MG.tok('ink', 0.3);
    const tapT = P.tap != null ? +P.tap : g.items[1] ? M.at(g.items[1]) : M.at(g.items[0]) + 1.0;
    // where the save icon is, in screen px (for the finger)
    const sb = icons.save.b, sr = screen.getBoundingClientRect(), ir = sb.getBoundingClientRect();   // nothing is transformed yet
    const ix = ir.left - sr.left + ir.width / 2, iy = ir.top - sr.top + ir.height / 2, rr = 46 * k;
    Object.assign(ring.style, { width: `${f2(rr * 2)}px`, height: `${f2(rr * 2)}px`, left: `${f2(ix - rr)}px`, top: `${f2(iy - rr)}px` });
    Object.assign(finger.style, { width: `${f2(rr * 1.1)}px`, height: `${f2(rr * 1.1)}px`, left: `${f2(ix - rr * 0.55)}px`, top: `${f2(iy - rr * 0.55)}px` });
    return {
      holdT: Math.min(g.dur - 0.3, tapT + 0.75),
      seek(t) {
        B.root.style.opacity = M.out(g, t);
        const e0 = ease.out5(prog(t, 0, 0.5));
        phone.style.transform = `translateY(${f2((1 - e0) * 80 * u)}px) rotate(${f2(mix(6, 0, e0) + 0.6 * Math.sin(t * 0.9))}deg)`;
        phone.style.opacity = f2(clamp(e0 * 1.5));
        const cp = prog(t, M.at(g.items[0]) - 0.1, 0.4);
        cap.style.opacity = f2(clamp(cp * 2)); cap.style.transform = `scale(${f2(mix(0.85, 1, ease.back(cp)))})`;
        pfill.style.transform = `scaleX(${f2(clamp(t / Math.max(1, g.dur)))})`;
        // the tap: finger comes in, presses, ring spreads, the icon fills and pops
        const fin = prog(t, tapT - 0.45, 0.4), press = prog(t, tapT - 0.05, 0.12), lift = prog(t, tapT + 0.2, 0.3);
        finger.style.opacity = f2(clamp(fin * 2) * (1 - lift));
        finger.style.transform = `translate(${f2((1 - ease.out3(fin)) * 60 * k)}px, ${f2((1 - ease.out3(fin)) * 90 * k)}px) scale(${f2(mix(1, 0.82, press) * mix(1, 1.15, lift))})`;
        const rg = prog(t, tapT, 0.5);
        ring.style.opacity = f2(rg > 0 && rg < 1 ? 1 - rg : 0);
        ring.style.transform = `scale(${f2(mix(0.3, 1.6, ease.out3(rg)))})`;
        const on = t >= tapT, pop = prog(t, tapT, 0.4);
        icons.save.b.classList.toggle('on', on);
        icons.save.b.style.transform = `scale(${f2(on ? 1 + 0.45 * Math.sin(Math.PI * pop) * (1 - pop * 0.3) : 1)})`;
        const tp = prog(t, tapT + 0.15, 0.4);
        toast.style.opacity = f2(clamp(tp * 2));
        toast.style.transform = `translate(-50%, ${f2((1 - ease.out5(tp)) * 60 * k)}px)`;
      },
    };
  });
})();
