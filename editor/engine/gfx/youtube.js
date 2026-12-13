// M31 long-form YouTube templates (minimal-youtube, tips-breakdown; rebuilt from the study notes on the Edit Studio pack, no
// pack code). Only design tokens; seek(t) depends on t alone. Registered like the M30 card kit (page.html, gfx.mjs, library.mjs).
//   blackout   text on black: a hard cut to black with a few words while the voice carries on (2-5 s), the words as said
//              (a quote word for word, item per line on its word), g.sub = the attribution ("Eugene Schwartz"). Full-screen beat.
//   chapmark   the chapter marker for a list video, on "number one is…" (1.8-3 s): params.n (this point), params.of (how many),
//              item = the point's title as said. variants (the seeded look's "chapter"): rail · deck · pill · drum · grid
//   sidetext   side text beside the speaker: a head line + up to 3 lines landing on their words (≤ 30 letters a line).
//              variants (the look's "card"): glass · post · notes · bubble; params.style "strike" strikes the first line
//   impact     one impact word (or two) big beside the speaker, at most one per point. variants (the look's "impact"): stack ·
//              outline · box
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const px = (v) => `${Math.round(v)}px`;
  const f3 = (v) => (+v).toFixed(3);
  const at = (it) => Math.max(0, (it ? it.t : 0) - 0.08);
  const outE = (g, t, d = 0.22) => 1 - ease.inout(prog(t, g.dur - d, d));
  const S = (e, o) => Object.assign(e.style, o);

  // ======== text on black ========
  MG.tpl('blackout', (el, g, c) => {
    const W = g.region.w, H = g.region.h, u = c.u, sf = g.safe, R = g.region;
    S(el, { position: 'absolute', left: '0', top: '0', width: px(W), height: px(H), overflow: 'hidden' });
    const bg = h('div', 'yt-black', el);
    S(bg, { position: 'absolute', inset: '0', background: 'var(--stroke)' });
    const box = h('div', 'yt-black-box', el);
    const bw = Math.min(sf.w, W * 0.78);
    S(box, { position: 'absolute', left: px((W - bw) / 2), top: px(sf.y - R.y), width: px(bw), height: px(sf.h), display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: px(10 * u), textAlign: 'center' });
    const lines = g.items.map((it) => {
      const e = h('div', 'yt-black-line', box, it.text);
      S(e, { fontFamily: 'var(--font-display)', fontWeight: '700', color: 'var(--ink)', lineHeight: '1.08', letterSpacing: '-0.01em' });
      MG.fit(e, (W > H ? 92 : 84) * u, bw, Infinity, 44 * u);
      return { e, it };
    });
    const tot = box.scrollHeight;
    if (tot > sf.h * 0.8) { const k = (sf.h * 0.8) / tot; for (const L of lines) L.e.style.fontSize = px(Math.max(44 * u, parseFloat(L.e.style.fontSize) * k)); }
    const by = g.sub ? h('div', 'yt-black-by', box, `${g.sub}`) : null;
    if (by) S(by, { fontFamily: 'var(--font-serif)', fontStyle: 'italic', color: 'var(--muted)', fontSize: px(52 * u), marginTop: px(22 * u) });
    const tBy = Math.max(0, ...g.items.map(at)) + 0.3;
    return {
      holdT: Math.min(g.dur - 0.05, Math.max(0.3, tBy + 0.3)),
      seek(t) {   // a hard cut in and out: the black is there from the first frame; each line appears on its word
        for (const L of lines) L.e.style.opacity = f3(clamp((t - at(L.it)) / 0.1));
        if (by) by.style.opacity = f3(clamp((t - tBy) / 0.2));
      },
    };
  });

  // ======== chapter marker ========
  MG.tpl('chapmark', (el, g, c) => {
    const u = c.u, P = g.params || {}, v = g.variant || 'pill';
    const n = Math.max(1, +P.n || 1), of = Math.max(n, +P.of || n), it = g.items[0];
    const wrap = h('div', `yt-ch yt-ch-${v}`, el);
    S(wrap, { display: 'inline-flex', flexDirection: 'column', gap: px(14 * u), fontFamily: 'var(--font-display)', color: 'var(--ink)', maxWidth: px(g.region.w) });
    const title = (parent) => { const e = h('div', 'yt-ch-title', parent, it.text); S(e, { fontWeight: '800', lineHeight: '1.05', whiteSpace: 'nowrap', textShadow: '0 2px 18px var(--shadow)' }); MG.fit(e, 72 * u, g.region.w - 40 * u, Infinity, 40 * u); return e; };
    const num = (parent, k, big) => { const e = h('div', 'yt-ch-num', parent, String(k), true); S(e, { fontWeight: '900', lineHeight: '1', fontSize: px((big ? 64 : 34) * u), fontVariantNumeric: 'tabular-nums' }); return e; };
    let parts = {};
    if (v === 'rail') {   // a rail of every point, this one lit, the title under it
      const rail = h('div', 'yt-ch-rail', wrap); S(rail, { display: 'flex', alignItems: 'center', gap: px(16 * u) });
      parts.dots = Array.from({ length: of }, (_, k) => { const d = h('div', '', rail); S(d, { width: px(64 * u), height: px(64 * u), borderRadius: px(32 * u), display: 'flex', alignItems: 'center', justifyContent: 'center', background: k + 1 === n ? 'var(--accent)' : 'var(--card)', border: `${px(3 * u)} solid var(--line)` }); num(d, k + 1, false); return d; });
      parts.bar = h('div', 'yt-ch-bar', wrap); S(parts.bar, { height: px(6 * u), background: 'var(--accent)', borderRadius: px(3 * u), transformOrigin: '0 50%' });
      parts.t = title(wrap);
    } else if (v === 'deck') {   // stacked cards: the point's card slides to the front of the deck
      const deck = h('div', 'yt-ch-deck', wrap); S(deck, { position: 'relative', paddingTop: px(28 * u), paddingLeft: px(28 * u) });
      parts.back = [2, 1].map((k) => { const b = h('div', '', deck); S(b, { position: 'absolute', left: px((2 - k) * 14 * u), top: px((2 - k) * 14 * u), right: px(k * 14 * u), bottom: px(k * 14 * u), background: 'var(--card)', border: `${px(2 * u)} solid var(--line)`, borderRadius: px(26 * u) }); return b; });
      const card = h('div', 'yt-ch-card', deck); S(card, { position: 'relative', display: 'flex', alignItems: 'center', gap: px(26 * u), background: 'var(--paper)', border: `${px(3 * u)} solid var(--accent)`, borderRadius: px(26 * u), padding: `${px(24 * u)} ${px(36 * u)}` });
      num(card, n, true).style.color = 'var(--accent)'; parts.t = title(card); parts.card = card;
    } else if (v === 'drum') {   // the number rolls up like a drum counter from the last point to this one
      const row = h('div', '', wrap); S(row, { display: 'flex', alignItems: 'center', gap: px(28 * u), background: 'var(--card)', borderRadius: px(24 * u), padding: `${px(18 * u)} ${px(34 * u)}` });
      const win = h('div', 'yt-ch-win', row); S(win, { height: px(80 * u), overflow: 'hidden', borderRight: `${px(4 * u)} solid var(--accent)`, paddingRight: px(26 * u) });
      parts.roll = h('div', '', win); S(parts.roll, { display: 'flex', flexDirection: 'column' });
      for (const k of [Math.max(0, n - 1), n]) { const e = num(parts.roll, k, true); S(e, { height: px(80 * u), fontSize: px(70 * u), color: 'var(--accent)' }); }
      parts.t = title(row);
    } else if (v === 'grid') {   // a small grid of every point, this one fills
      const row = h('div', '', wrap); S(row, { display: 'flex', alignItems: 'center', gap: px(28 * u) });
      const grid = h('div', '', row); const cols = Math.ceil(Math.sqrt(of));
      S(grid, { display: 'grid', gridTemplateColumns: `repeat(${cols}, ${px(46 * u)})`, gap: px(8 * u) });
      parts.cells = Array.from({ length: of }, (_, k) => { const d = h('div', '', grid); S(d, { width: px(46 * u), height: px(46 * u), borderRadius: px(10 * u), background: 'var(--card)', border: `${px(2 * u)} solid var(--line)` }); return d; });
      const col = h('div', '', row); const eb = h('div', 'yt-ch-eb', col, `${n} / ${of}`, true); S(eb, { fontSize: px(34 * u), fontWeight: '800', color: 'var(--accent)', letterSpacing: '0.12em' });
      parts.t = title(col);
    } else {   // pill: a number pill, the title wipes in beside it
      const row = h('div', '', wrap); S(row, { display: 'flex', alignItems: 'center', gap: px(22 * u), background: 'var(--card)', borderRadius: px(60 * u), padding: `${px(14 * u)} ${px(40 * u)} ${px(14 * u)} ${px(14 * u)}` });
      const pill = h('div', '', row); S(pill, { width: px(92 * u), height: px(92 * u), borderRadius: px(46 * u), background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' });
      num(pill, n, true); parts.t = title(row); parts.row = row;
    }
    return {
      holdT: Math.min(g.dur - 0.05, at(it) + 0.6),
      seek(t) {
        const p = ease.out5(prog(t, at(it) - 0.1, 0.45)), e = outE(g, t);
        wrap.style.opacity = f3(clamp(p * 2) * e);
        wrap.style.transform = `translateY(${f3((1 - p) * -30 * u)}px)`;
        const q = ease.out3(prog(t, at(it) + 0.1, 0.4));
        if (parts.t) parts.t.style.clipPath = `inset(0 ${f3((1 - q) * 100)}% 0 0)`;
        if (parts.bar) parts.bar.style.transform = `scaleX(${f3(mix((n - 1) / of, n / of, q))})`;
        if (parts.dots) parts.dots.forEach((d, k) => { d.style.transform = `scale(${f3(k + 1 === n ? mix(0.8, 1.12, ease.back(prog(t, at(it), 0.4))) : 1)})`; });
        if (parts.card) { parts.card.style.transform = `translateX(${f3((1 - p) * 60 * u)}px) rotate(${f3((1 - p) * -4)}deg)`; parts.back.forEach((b, k) => { b.style.opacity = f3(clamp(p * 1.5 - k * 0.2)); }); }
        if (parts.roll) parts.roll.style.transform = `translateY(${f3(-80 * u * ease.out5(prog(t, at(it), 0.5)))}px)`;
        if (parts.cells) parts.cells.forEach((d, k) => { const on = k + 1 < n || (k + 1 === n && t >= at(it) + 0.15); d.style.background = on ? 'var(--accent)' : 'var(--card)'; });
      },
    };
  });

  // ======== side text ========
  MG.tpl('sidetext', (el, g, c) => {
    const u = c.u, v = g.variant || 'glass', P = g.params || {};
    const maxW = Math.min(g.region.w, 620 * u);
    const look = {
      glass: { background: 'var(--card)', border: `${px(2 * u)} solid var(--line)`, color: 'var(--ink)', radius: 28 },
      post: { background: 'var(--ink)', border: `${px(2 * u)} solid var(--line)`, color: 'var(--paper)', radius: 22 },
      notes: { background: 'var(--accent2)', border: `${px(0)} solid var(--accent2)`, color: 'var(--paper)', radius: 8 },
      bubble: { background: 'var(--accent)', border: `${px(0)} solid var(--accent)`, color: 'var(--ink)', radius: 44 },
    }[v] || {};
    const card = h('div', `yt-side yt-side-${v}`, el);
    S(card, { display: 'inline-flex', flexDirection: 'column', gap: px(12 * u), maxWidth: px(maxW), padding: `${px(30 * u)} ${px(38 * u)}`, background: look.background, border: look.border, borderRadius: px(look.radius * u), color: look.color, fontFamily: 'var(--font-text)', boxShadow: 'var(--lift)', position: 'relative' });
    if (v === 'post') { const hd = h('div', '', card); S(hd, { display: 'flex', alignItems: 'center', gap: px(14 * u), marginBottom: px(6 * u) }); const av = h('div', '', hd); S(av, { width: px(40 * u), height: px(40 * u), borderRadius: px(20 * u), background: 'var(--accent)' }); const ln = h('div', '', hd); S(ln, { width: px(160 * u), height: px(14 * u), borderRadius: px(7 * u), background: 'var(--muted)' }); }
    if (v === 'notes') { const pin = h('div', '', card); S(pin, { position: 'absolute', top: px(-12 * u), left: '50%', width: px(26 * u), height: px(26 * u), marginLeft: px(-13 * u), borderRadius: px(13 * u), background: 'var(--accent)' }); }
    if (v === 'bubble') { const tail = h('div', '', card); S(tail, { position: 'absolute', left: px(-18 * u), bottom: px(26 * u), width: px(40 * u), height: px(40 * u), background: 'var(--accent)', transform: 'rotate(45deg)', borderRadius: px(6 * u) }); }
    const lines = g.items.map((it, k) => {
      const e = h('div', `yt-side-line${k ? '' : ' head'}`, card, it.text);
      S(e, { fontWeight: k ? '600' : '800', lineHeight: '1.12', position: 'relative' });
      if (k === 0 && P.style === 'strike') e.style.textDecoration = 'line-through';
      MG.fit(e, (k ? 44 : 54) * u, maxW - 80 * u, Infinity, 40 * u);
      return { e, it };
    });
    return {
      holdT: Math.min(g.dur - 0.05, Math.max(...g.items.map(at)) + 0.5),
      seek(t) {
        const p = ease.out5(prog(t, at(g.items[0]) - 0.05, 0.4)), e = outE(g, t);
        card.style.opacity = f3(clamp(p * 2) * e);
        card.style.transform = `translateX(${f3((1 - p) * 50 * u)}px) scale(${f3(mix(0.96, 1, p))})${v === 'notes' ? ' rotate(-2deg)' : ''}`;
        for (const L of lines) { const q = ease.out3(prog(t, at(L.it), 0.3)); L.e.style.opacity = f3(clamp(q * 1.6)); L.e.style.transform = `translateY(${f3((1 - q) * 16 * u)}px)`; }
      },
    };
  });

  // ======== impact word ========
  MG.tpl('impact', (el, g, c) => {
    const u = c.u, v = g.variant || 'stack';
    const wrap = h('div', `yt-imp yt-imp-${v}`, el);
    S(wrap, { display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: px(4 * u), fontFamily: 'var(--font-display)', maxWidth: px(g.region.w) });
    const words = g.items.map((it, k) => {
      const e = h('div', 'yt-imp-w', wrap, it.text);
      S(e, { fontWeight: '900', lineHeight: '0.92', letterSpacing: '-0.02em', whiteSpace: 'nowrap', textTransform: 'uppercase' });
      if (v === 'outline') S(e, { color: 'transparent', webkitTextStroke: `${px(4 * u)} var(--ink)` });
      else if (v === 'box') S(e, { color: 'var(--paper)', background: 'var(--accent)', padding: `${px(6 * u)} ${px(24 * u)}`, borderRadius: px(10 * u) });
      else S(e, { color: k % 2 ? 'var(--accent)' : 'var(--ink)', textShadow: '0 8px 30px var(--shadow)' });
      MG.fit(e, (k ? 150 : 190) * u, g.region.w - 20 * u, Infinity, 90 * u);
      return { e, it };
    });
    return {
      holdT: Math.min(g.dur - 0.05, Math.max(...g.items.map(at)) + 0.4),
      seek(t) {
        const e = outE(g, t);
        for (const W of words) {
          const p = prog(t, at(W.it), 0.24), s = v === 'box' ? mix(0.7, 1, ease.back(p)) : mix(1.4, 1, ease.out5(p));
          W.e.style.opacity = f3(clamp(p * 3) * e);
          W.e.style.transform = `scale(${f3(s)})`;
          W.e.style.transformOrigin = '0 60%';
        }
      },
    };
  });
})();

// Night-class panel (after the motus night-class style's dark layout, in the job's own kit colours; no motus code): a 9:16
// split graphic (layout "split": the speaker sits in the bottom half as the presenter panel). A dark field with a faint dot
// grid, a centred title (the first item, or g.title) with an accent bar under it, then each later item in an outlined card in
// the middle, on its word. Cut in hard (no fade, as the style), the title builds in about 4 frames. The bottom strip is left
// free for the captions (they sit just above the seam, between the graphic and the presenter, as in the style).
(() => {
  const { h, ease, prog, clamp } = MG;
  const px = (v) => `${Math.round(v)}px`;
  const f3 = (v) => (+v).toFixed(3);
  const at = (it) => Math.max(0, (it ? it.t : 0) - 0.06);
  const S = (e, o) => Object.assign(e.style, o);
  MG.tpl('nightclass', (el, g, c) => {
    const W = g.region.w, H = g.region.h, u = c.u, R = g.region, sf = g.safe;
    S(el, { position: 'absolute', left: '0', top: '0', width: px(W), height: px(H), overflow: 'hidden' });
    const bg = h('div', 'nc-field', el);
    S(bg, { position: 'absolute', inset: '0', backgroundColor: 'var(--paper)', backgroundImage: 'radial-gradient(circle, var(--line) 0, var(--line) 2.2px, transparent 2.8px)', backgroundSize: `${px(34 * u)} ${px(34 * u)}`, backgroundPosition: 'center center' });
    const split = g.layout === 'split' && c.format === '9:16', P = g.presenter;
    if (P) {   // the presenter panel: rounded top corners, runs off the bottom, filled with the kit's field (the speaker is cut out over it in the render)
      const pn = h('div', 'nc-panel', el);
      S(pn, { position: 'absolute', left: px(P.panel.x - R.x), top: px(P.panel.y - R.y), width: px(P.panel.w), height: px(H - (P.panel.y - R.y) + 4), borderRadius: `${px(P.panel.r)} ${px(P.panel.r)} 0 0`, background: 'var(--field)', overflow: 'hidden' });
    }
    // the words sit between the top of the safe area and the caption (above the head / the seam), centred on the frame
    const capH = 0.1 * c.H;
    const top = Math.max(40 * u, sf.y - R.y + 10 * u), bottom = P ? P.capBottom - R.y - capH - 20 * u : H - (split ? 0.11 * c.H + 24 * u : Math.max(40 * u, R.y + R.h - (sf.y + sf.h)));
    const x0 = Math.max(60 * u, sf.x - R.x, R.x + R.w - (sf.x + sf.w)), bw = W - 2 * x0;   // the same margin both sides: centred on the frame
    const box = h('div', 'nc-box', el);
    S(box, { position: 'absolute', left: px(x0), top: px(top), width: px(bw), height: px(bottom - top), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: px(34 * u) });
    const NP = g.params || {};
    if (NP.inner && MG.templates[NP.inner]) {   // a library graphic in the middle (doc-scroll…), the night-class title (params.heading) above it
      let ttl = null, bar = null, tH = 0;
      if (NP.heading) {
        ttl = h('div', 'nc-title', box, String(NP.heading));
        S(ttl, { fontFamily: 'var(--font-display)', fontWeight: '800', color: 'var(--ink)', lineHeight: '1.06', letterSpacing: '-0.015em', width: px(bw), whiteSpace: 'normal' });
        MG.fit(ttl, 84 * u, bw, (bottom - top) * 0.22, 44 * u);
        bar = h('div', 'nc-bar', box); S(bar, { width: px(150 * u), height: px(11 * u), borderRadius: px(6 * u), background: 'var(--accent)', flex: 'none' });
        tH = ttl.offsetHeight + 11 * u + 2 * 34 * u;
      }
      const iw = bw, ih = Math.max(200 * u, bottom - top - tH);
      const host = h('div', 'nc-inner', box);
      S(host, { position: 'relative', width: px(iw), height: px(ih), flex: 'none' });
      for (const k of ['--pt', '--pr', '--pb', '--pl']) host.style.setProperty(k, '0px');
      const sub = { ...g, template: NP.inner, panel: true, region: { x: 0, y: 0, w: iw, h: ih }, title: NP.docTitle ?? null, params: NP.innerParams || {},
        items: NP.join ? [{ text: g.items.map((i) => i.text).join(' '), t: g.items[0]?.t || 0 }] : g.items };
      const inst = MG.templates[NP.inner](host, sub, c);
      const tT = 0.02;
      return {
        ready: inst.ready,
        holdT: inst.holdT ?? Math.min(g.dur - 0.05, 1),
        seek(t) {
          if (ttl) { const p = ease.out3(prog(t, tT, 0.13)); ttl.style.opacity = f3(clamp(p * 1.5)); ttl.style.transform = `translateY(${f3((1 - p) * 14 * u)}px)`; bar.style.transform = `scaleX(${f3(ease.out3(prog(t, tT + 0.06, 0.2)))})`; }
          inst.seek(t);
        },
        dispose() { inst.dispose?.(); },
      };
    }
    const tIt = g.title ? { text: g.title, t: 0 } : g.items[0], rest = g.title ? g.items : g.items.slice(1);
    const title = h('div', 'nc-title', box, tIt.text);
    S(title, { fontFamily: 'var(--font-display)', fontWeight: '800', color: 'var(--ink)', lineHeight: '1.06', letterSpacing: '-0.015em', width: px(bw), whiteSpace: 'normal' });
    const room = bottom - top;
    MG.fit(title, 104 * u, bw, room * (rest.length ? 0.5 : 0.8), 48 * u);
    const bar = h('div', 'nc-bar', box);
    S(bar, { width: px(150 * u), height: px(11 * u), borderRadius: px(6 * u), background: 'var(--accent)', flex: 'none', transformOrigin: '50% 50%' });
    const cards = rest.map((it) => {
      const cd = h('div', 'nc-card', box, it.text);
      S(cd, { fontFamily: 'var(--font-display)', fontWeight: '700', color: 'var(--ink)', lineHeight: '1.08', border: `${px(4 * u)} solid var(--accent)`, borderRadius: px(30 * u), padding: `${px(22 * u)} ${px(40 * u)}`, background: 'color-mix(in srgb, var(--accent) 12%, transparent)', maxWidth: px(bw), whiteSpace: 'normal', marginTop: px(16 * u) });
      MG.fit(cd, 84 * u, bw, (room * 0.4) / Math.max(1, rest.length), 40 * u);
      return { cd, it };
    });
    // all of it must fit: shrink together
    const tot = box.scrollHeight;
    if (tot > room) { const k = room / tot; for (const e of [title, ...cards.map((x) => x.cd)]) e.style.fontSize = px(Math.max(36 * u, parseFloat(e.style.fontSize) * k)); }
    const tT = at(tIt);
    return {
      holdT: Math.min(g.dur - 0.05, Math.max(0.4, ...rest.map((it) => at(it) + 0.35), tT + 0.3)),
      seek(t) {
        const p = ease.out3(prog(t, tT, 0.13));
        title.style.opacity = f3(clamp(p * 1.5)); title.style.transform = `translateY(${f3((1 - p) * 14 * u)}px)`;
        bar.style.transform = `scaleX(${f3(ease.out3(prog(t, tT + 0.06, 0.2)))})`;
        for (const x of cards) { const q = ease.out3(prog(t, at(x.it), 0.2)); x.cd.style.opacity = f3(clamp(q * 1.8)); x.cd.style.transform = `translateY(${f3((1 - q) * 22 * u)}px)`; }
      },
    };
  });
})();
