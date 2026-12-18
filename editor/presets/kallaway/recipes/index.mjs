// K8 scene recipes (kallaway, 2026-12-17): named, parameterised kw-scene generators built from the K7 catalogue
// (analysts/motion-v2.md R01-R43). Each recipe = build(args, X) -> a kw-scene `scene` object (elements + camera), timed on
// the beat's own words (X.items: [{ text, t }] seconds from the beat's on). The graphics stage expands them (engine/lib/
// kwscenes.mjs): gfx.json  graphics.<id> = { "template": "kw-scene", "params": { "recipe": "flow-tree" } }  or with args:
// { "recipe": { "name": "meters", "look": "gauge" } }. A kw-scene panel with neither "scene" nor "recipe" gets one picked
// from its words (pick() below): auto layout is never used in this style.
// Motion rules from K7 (measured on 15 reels): entrances 2-4 frames, ease-out, no overshoot (scene enter "snap"); something
// lands every 0.5-2 s; at least one camera move per panel over 4 s (push-in on the word, two-stage push "push2", whip
// between ideas, pull-back to show the whole); secondary motion under it all (drift, marching dashes, turning rings).
// Canvas: 1080 wide, focus (540, 760); keep content between y ~300 and ~1250 (the speaker panel starts at 1408).

const NUM_RE = /(\$|£)?(\d+(?:[.,]\d+)?)\s*(%|k|K|m|M)?/;
const numOf = (s) => { const m = String(s || '').match(NUM_RE); return m ? { pre: m[1] || '', n: +m[2].replace(',', '.'), suf: m[3] || '', raw: m[0].trim() } : null; };
const strip = (s) => String(s || '').replace(NUM_RE, '').replace(/\s+/g, ' ').trim();
const tc = (s) => String(s || '').replace(/\b([a-z])/g, (m) => m.toUpperCase());
const clip = (s, n = 28) => { const w = String(s || '').trim(); return w.length <= n ? w : `${w.slice(0, n).replace(/\s+\S*$/, '')}`; };
const r2 = (x) => Math.round(x * 100) / 100;

/** Helpers over the beat: word times and spoken numbers. */
export function ctxOf(beat = {}) {
  const items = (beat.items || []).filter((x) => String(x.text || '').trim()).map((x) => ({ text: String(x.text).trim(), t: Math.max(0, +x.t || 0) }));
  const dur = +beat.dur || 5;
  const X = {
    items, dur, said: String(beat.said || items.map((i) => i.text).join(' ')), title: beat.title ?? null,
    /** n times on the words (item times when there are enough), else spread over 0.3 .. dur-1.2; 0-2 frames before the word */
    slots(n, from = 0.25, to = null) {
      const end = Math.max(from + 0.2, to ?? dur - 1.2);
      if (items.length >= n) return items.slice(0, n).map((i) => r2(Math.max(0, i.t - 0.04)));
      const out = items.map((i) => r2(Math.max(0, i.t - 0.04)));
      const last = out.length ? out.at(-1) : from - (end - from) / Math.max(1, n);
      const step = (end - Math.max(from, last)) / Math.max(1, n - out.length);
      for (let k = out.length; k < n; k++) out.push(r2(Math.max(from, last) + step * (k - out.length + 1)));
      return out;
    },
    texts(n, dflt = []) { const t = items.map((i) => i.text); for (let k = t.length; k < n; k++) t.push(dflt[k] ?? `Step ${k + 1}`); return t.slice(0, n); },
    nums() { return items.map((i) => numOf(i.text)).filter(Boolean); },
  };
  return X;
}

const TITLE = (X, a) => { const t = a.title ?? X.title; if (!t) return undefined; const lines = Array.isArray(t) ? t : String(t).split(/\s*\|\s*/); return { lines, at: 0, ghost: true }; };
const base = (X, a, extra = {}) => ({ title: TITLE(X, a), titleMask: true, enter: 'snap', drift: a.drift ?? 0.012, parallax: 0.5, elements: [], camera: [], ...extra });
const fmtNum = (o) => `${o.pre}${o.raw.replace(/^[$£]/, '')}`;

export const RECIPES = {
  // ---------- K8: from the K7 ranking ----------
  'phone-inbox': { ref: 'R14', about: 'a phone inbox: emails drop in, the list scrolls, one is tapped and opens; an opens counter rides the phone',
    build(a, X) {
      const S = base(X, a), n = Math.min(5, Math.max(3, X.items.length)), ts = X.slots(n, 0.35);
      const rows = (a.rows || X.texts(n, ['Your order shipped', 'Last chance: 10% off', 'We miss you', 'New arrivals', 'Welcome to the list'])).map((s, i) => ({ from: (a.from || ['Remora', 'Shop', 'Brand', 'Store', 'News'])[i % 5], subject: clip(typeof s === 'object' ? s.subject : s, 30), at: ts[i] }));
      const open = a.open ?? rows.length - 1, tOpen = r2(Math.min(X.dur - 1.0, ts[open] + 0.55));
      const num = X.nums()[0];
      S.elements.push({ id: 'ph', kind: 'phone', x: 540, y: 840, w: 430, h: 800, at: 0, enter: 'depth', screen: { kind: 'inbox', rows, ...(rows.length >= 5 ? { scrollAt: r2((ts[3] ?? 2) + 0.1), scrollBy: 90 } : {}), tap: open, tapAt: r2(tOpen - 0.3), openAt: tOpen, subject: rows[open].subject },
        ...(num ? { counter: { text: fmtNum(num), from: 0, at: r2(tOpen - 0.1), countAt: tOpen, dur: 1.2 } } : {}) });
      S.elements.push({ id: 'halo', kind: 'halo', x: 540, y: 840, r: 330, at: tOpen, spin: 30 });
      S.camera.push({ at: 0, x: 540, y: 860, zoom: 0.9, move: 'cut' }, { at: ts[0], x: 540, y: 660, zoom: 1.3, move: 'push2' }, { at: r2(tOpen - 0.35), x: 540, y: 960, zoom: 0.92, move: 'ease', ease: 'glide', dur: 0.5 });
      if (X.dur > tOpen + 1.6) S.camera.push({ at: r2(tOpen + 1.3), x: 540, y: 900, zoom: 0.84, move: 'ease', ease: 'glide', dur: 0.55 });
      return S;
    } },
  'doc-build': { ref: 'R08', about: 'an email draft that builds section by section; tags attach with dashed leaders, one line gets a highlight sweep',
    build(a, X) {
      const S = base(X, a, { tiltIn: { at: 0, dur: 0.75 } }), tags = X.texts(Math.min(4, Math.max(2, X.items.length)), ['Subject', 'Hook', 'Offer', 'CTA']), ts = X.slots(tags.length, 0.4);
      const secs = ['header', 'hero', 'body', 'cta'];
      S.elements.push({ id: 'em', kind: 'email', x: 540, y: 820, w: 460, at: 0, build: true, times: [0.05, r2(ts[0] * 0.6 + 0.1), r2((ts[1] ?? 1.2) - 0.2), r2((ts[2] ?? 1.8) - 0.2)], headline: a.headline, cta: a.cta || 'Shop Now',
        tags: tags.map((t, i) => ({ text: clip(t, 22), section: secs[i % 4], side: i % 2 ? 'right' : 'left', at: ts[i] })), highlight: { section: 'body', at: r2(Math.min(X.dur - 0.8, (ts.at(-1) ?? 2) + 0.5)) }, shine: r2(Math.min(X.dur - 0.6, (ts.at(-1) ?? 2) + 0.9)) });
      S.camera.push({ at: 0, x: 540, y: 800, zoom: 0.9, move: 'cut' });
      ts.forEach((t, i) => S.camera.push({ at: r2(t - 0.05), x: i % 2 ? 560 : 520, y: [700, 780, 900, 1000][i % 4], zoom: 1.08, move: 'push2', dur: 0.42, slow: Math.max(0.4, (ts[i + 1] ?? X.dur) - t - 0.5) }));
      S.camera.push({ at: r2(Math.min(X.dur - 0.7, (ts.at(-1) ?? 2) + 1.0)), x: 540, y: 800, zoom: 0.92, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  'flow-tree': { ref: 'R06', about: 'a Klaviyo-style flow (trigger, waits, emails, a split) that builds top-down while the camera follows the newest step',
    build(a, X) {
      const S = base(X, a), steps = (a.steps || X.texts(Math.min(6, Math.max(3, X.items.length)), ['Signed up', 'Wait 1 day', 'Welcome email', 'Opened?', 'Offer email', 'Reminder'])).map((s) => (typeof s === 'object' ? s : { text: s }));
      const ts = X.slots(steps.length, 0.3), type = (s, i) => s.type || (i === 0 ? 'trigger' : /\b(wait|delay|day|days|hour|hours|later|week)\b/i.test(s.text) ? 'delay' : /\?|\b(split|if|branch|whether|yes|no)\b/i.test(s.text) ? 'split' : /\b(sms|text)\b/i.test(s.text) ? 'sms' : 'email');
      // layout: one column; a split sends the next two steps left ("yes") and right ("no") on one row; later steps go on under the right one
      const gapY = 250, nodes = []; let y = 420, splitAt = -1;
      steps.forEach((s, i) => {
        let tp = type(s, i); if (tp === 'split' && splitAt >= 0) tp = 'email';
        const id = `n${i}`, k = splitAt >= 0 ? i - splitAt : 0;
        const x = k === 1 ? 330 : k >= 2 ? 750 : 540;   // (fix 2026-12-17) was 300 / 780: following the right branch pushed the left one off the frame
        if (k !== 2) y = i ? y + gapY : y;
        const from = k === 1 || k === 2 ? `n${splitAt}` : i ? `n${i - 1}` : null;
        nodes.push({ id, kind: 'fnode', type: tp, x, y, w: k ? 340 : 400, text: clip(s.text, 24), at: ts[i], enter: 'depth', ...(k === 1 ? { tag: 'Yes' } : k === 2 ? { tag: 'No' } : {}) });
        if (from) S.elements.push({ id: `l${i}`, kind: 'line', from: `${from}.bottom`, to: `${id}.top`, route: k === 1 || k === 2 ? 'hv' : 'straight', at: r2(Math.max(0, ts[i] - 0.3)), dur: 0.3, march: 18, dots: 'end' });
        if (tp === 'split' && splitAt < 0) splitAt = i;
      });
      S.elements.unshift(...nodes);
      S.camera.push({ at: 0, x: 540, y: 560, zoom: 1.1, move: 'cut' });
      nodes.forEach((n, i) => { if (i) S.camera.push({ at: r2(n.at - 0.12), x: 540 + (n.x - 540) * 0.25, y: Math.max(560, n.y - 80), zoom: 1.1, move: 'ease', ease: 'glide', dur: 0.5 }); });
      const ys = nodes.map((n) => n.y), span = Math.max(...ys) - Math.min(...ys) + 260;
      S.camera.push({ at: r2(Math.min(X.dur - 0.7, nodes.at(-1).at + 0.9)), x: 540, y: (Math.max(...ys) + Math.min(...ys)) / 2, zoom: Math.min(1, 900 / span), move: 'ease', ease: 'glide', dur: 0.55 });
      S.elements.push({ id: 'p', kind: 'pulse', x: nodes.at(-1).x, y: nodes.at(-1).y, w: 160, at: r2(nodes.at(-1).at + 0.3), tone: 'green' });
      return S;
    } },
  'live-counter': { ref: 'R09', about: 'a counter pill riding a moving object (a rising arc), rolling while it moves; a dot orbit turns around it',
    build(a, X) {
      const S = base(X, a), num = X.nums()[0] || { pre: '', n: 100, suf: 'K', raw: '100K' }, t0 = X.slots(1, 0.3)[0], d = Math.min(2.2, Math.max(1.2, X.dur - t0 - 1.2));
      const pts = [[260, 1080], [540, 820], [820, 470]];
      S.elements.push({ id: 'trail', kind: 'arrow', from: pts[0], to: pts[2], bend: -0.25, at: t0, dur: d, tone: 'green', hand: false, dashed: true });
      S.elements.push({ id: 'obj', kind: 'icon', icon: a.icon || 'mail', x: pts[0][0], y: pts[0][1], w: 150, tone: 'green', at: r2(Math.max(0, t0 - 0.3)), enter: 'depth', move: [{ at: t0, x: pts[1][0], y: pts[1][1], dur: d / 2, ease: 'lin' }, { at: r2(t0 + d / 2), x: pts[2][0], y: pts[2][1], dur: d / 2, ease: 'out' }] });
      S.elements.push({ id: 'orb', kind: 'particles', mode: 'orbit', n: 18, r: 130, attach: { to: 'obj' }, x: pts[0][0], y: pts[0][1], at: t0, spin: 60 });
      S.elements.push({ id: 'cnt', kind: 'counter', look: 'pill', text: fmtNum(num), from: 0, countAt: t0, dur: d, tone: 'good', attach: { to: 'obj', dy: -130 }, x: pts[0][0], y: pts[0][1] - 130, at: t0 });
      if (X.items[1]) S.elements.push({ id: 'lab', kind: 'text', x: 540, y: 1200, text: clip(strip(X.items[1].text) || X.items[1].text, 26), at: r2(X.items[1].t - 0.04), size: 50 });
      S.camera.push({ at: 0, x: 380, y: 980, zoom: 1.15, move: 'cut' }, { at: t0, x: 540, y: 820, zoom: 1.0, move: 'ease', ease: 'lin', dur: d / 2 }, { at: r2(t0 + d / 2), x: 640, y: 700, zoom: 0.92, move: 'ease', ease: 'glide', dur: d / 2 + 0.3 });
      return S;
    } },
  'ring-3d': { ref: 'R16', about: 'a tilted ring of email cards turning in 3D around a centre label; tags fly in from depth',
    build(a, X) {
      const S = base(X, a), ts = X.slots(Math.max(1, Math.min(3, X.items.length)), 0.5);
      S.elements.push({ id: 'ring', kind: 'ring', x: 540, y: 740, r: 360, n: a.n || 10, iw: 140, ih: 200, tilt: 64, spin: 16, at: 0, stagger: 0.03, item: 'email', center: a.center || `*${clip(X.items[0]?.text || 'Every Email', 20)}*`, centerAt: ts[0] });
      ts.slice(1).forEach((t, i) => S.elements.push({ id: `tag${i}`, kind: 'pill', x: i % 2 ? 780 : 300, y: i % 2 ? 1060 : 450, text: clip(X.items[i + 1].text, 20), at: t, enter: 'depth', tone: i % 2 ? 'green' : undefined }));
      S.camera.push({ at: 0, x: 540, y: 740, zoom: 1.35, move: 'cut' }, { at: 0.05, x: 540, y: 760, zoom: 0.95, move: 'push2', dur: 0.42, slow: 2 });
      if (X.dur > 4) S.camera.push({ at: r2(X.dur - 1.6), x: 540, y: 740, zoom: 1.0, move: 'ease', ease: 'glide', dur: 0.6 });   // (fix 2026-12-17) was 1.12x: the turning cards touched both frame edges
      return S;
    } },
  'grid-flood': { ref: 'R17', about: 'one email becomes 2, 6, 12 while the camera pulls back; then the whole grid floods red (problem) or green (result)',
    build(a, X) {
      const S = base(X, a), ts = X.slots(4, 0.3), counts = a.counts || [1, 2, 6, 12];
      const bad = a.tone ? a.tone === 'red' : /\b(spam|unsent|ignored|lost|dead|bounce|unsubscribe|wasted|nobody|never)\b/i.test(X.said);
      S.elements.push({ id: 'g', kind: 'grid', x: 540, y: 760, n: 12, cols: 4, cw: 190, ch: 260, gap: 22, item: 'email', at: 0, counts, countAt: ts, flood: { at: r2(Math.min(X.dur - 0.6, ts[3] + 0.6)), tone: bad ? 'red' : 'green' } });
      // card 0 centre (canvas): grid left 540 - (4*190 + 3*22)/2 = 127 (+95 = 222); top 760 - (3*260 + 2*22)/2 = 348 (+130 = 478)
      S.camera.push({ at: 0, x: 222, y: 478, zoom: 2.3, move: 'cut' });
      S.camera.push({ at: r2(ts[1] - 0.05), x: 326, y: 478, zoom: 1.7, move: 'ease', ease: 'glide', dur: 0.45 }, { at: r2(ts[2] - 0.05), x: 540, y: 620, zoom: 1.05, move: 'ease', ease: 'glide', dur: 0.5 }, { at: r2(ts[3] - 0.05), x: 540, y: 760, zoom: 0.92, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  funnel: { ref: 'R22', about: 'a funnel whose stages land on their words, drops falling in, a counter on top and a loop arrow back to the top',
    build(a, X) {
      const S = base(X, a), stages = X.texts(Math.min(4, Math.max(3, X.items.length)), ['Pop-Up', 'List', 'Flows', 'Revenue']).map((s) => clip(strip(s) || s, 18)), ts = X.slots(stages.length, 0.3);
      const num = X.nums()[0], loop = a.loop ?? /\b(back|again|loop|repeat|cycle)\b/i.test(X.said);
      S.elements.push({ id: 'f', kind: 'funnel', x: 530, y: 800, w: 640, stages: stages.map((t, i) => ({ text: t, at: ts[i] })), at: 0, drops: 0.2, ...(loop ? { loop: r2(Math.min(X.dur - 0.8, ts.at(-1) + 0.6)) } : {}) });
      if (num) S.elements.push({ id: 'c', kind: 'counter', look: 'pill', x: 540, y: 395, text: fmtNum(num), from: 0, at: r2(Math.max(0, X.items.find((i) => numOf(i.text))?.t - 0.04)), dur: 1.0, tone: 'good' });
      // (fix 2026-12-17) zoom <= 1.2 on the 640-wide top stage = 768 px, inside the M16 safe band (x 60-930) at every key
      S.camera.push({ at: 0, x: 540, y: 520, zoom: 1.2, move: 'cut' });
      ts.forEach((t, i) => { if (i) S.camera.push({ at: r2(t - 0.06), x: 540, y: 520 + i * 120, zoom: 1.2 - i * 0.05, move: 'ease', ease: 'glide', dur: 0.45 }); });
      S.camera.push({ at: r2(Math.min(X.dur - 0.7, ts.at(-1) + 0.5)), x: 560, y: 780, zoom: 0.92, move: 'ease', ease: 'glide', dur: 0.55 });
      return S;
    } },
  meters: { ref: 'R11', about: 'a gauge (one number) or trading progress bars (two or three numbers) that fill on their words',
    build(a, X) {
      const S = base(X, a), ns = X.items.map((i) => ({ it: i, n: numOf(i.text) })).filter((x) => x.n).slice(0, 3);
      const look = a.look || (ns.length <= 1 ? 'gauge' : 'bar');
      if (look === 'gauge' || look === 'donut') {
        const x = ns[0] || { it: X.items[0] || { text: 'Open rate', t: 0.5 }, n: { pre: '', n: 40, suf: '%', raw: '40%' } };
        S.elements.push({ id: 'm', kind: 'meter', look, x: 540, y: 760, w: 640, value: Math.min(100, x.n.n), text: fmtNum(x.n), label: clip(strip(x.it.text) || 'Open Rate', 22), at: 0, fillAt: r2(Math.max(0.2, x.it.t - 0.04)), dur: 0.8, low: a.low || 'Low', high: a.high || 'High', enter: 'tilt' });
        S.elements.push({ id: 'p', kind: 'pulse', x: 540, y: 820, w: 200, at: r2(x.it.t + 0.85), tone: 'green' });
        S.camera.push({ at: 0, x: 540, y: 760, zoom: 0.9, move: 'cut' }, { at: r2(Math.max(0.1, x.it.t - 0.1)), x: 540, y: 740, zoom: 1.2, move: 'push2', dur: 0.42, slow: 1.6 });
      } else {
        const L = ns.length ? ns : [{ it: { text: 'Before 15%', t: 0.6 }, n: numOf('15%') }, { it: { text: 'After 90%', t: 1.6 }, n: numOf('90%') }];
        L.forEach((x, i) => S.elements.push({ id: `m${i}`, kind: 'meter', look: 'bar', x: 540, y: 620 + i * 230, w: 760, value: Math.min(100, x.n.n), text: fmtNum(x.n), label: clip(strip(x.it.text) || `Item ${i + 1}`, 22), at: r2(Math.max(0, x.it.t - 0.3)), fillAt: r2(x.it.t - 0.04), dur: 0.65, tone: i === L.length - 1 ? 'good' : 'muted', enter: 'streak' }));
        S.camera.push({ at: 0, x: 540, y: 640, zoom: 1.15, move: 'cut' });
        L.forEach((x, i) => { if (i) S.camera.push({ at: r2(x.it.t - 0.1), x: 540, y: 620 + i * 160, zoom: 1.08, move: 'ease', ease: 'glide', dur: 0.5 }); });
        S.camera.push({ at: r2(Math.min(X.dur - 0.7, L.at(-1).it.t + 1.0)), x: 540, y: 740, zoom: 0.95, move: 'ease', ease: 'glide', dur: 0.5 });
      }
      return S;
    } },
  'bar-compare': { ref: 'R12', about: 'bars grow from zero on their words; the winner turns green with a glow, the rest dim',
    build(a, X) {
      const S = base(X, a), ns = X.items.map((i) => ({ it: i, n: numOf(i.text) })).filter((x) => x.n).slice(0, 4);
      const L = ns.length >= 2 ? ns : [{ it: { text: 'Batch 2%', t: 0.5 }, n: numOf('2%') }, { it: { text: 'Flows 8%', t: 1.4 }, n: numOf('8%') }];
      const win = a.win ?? L.reduce((b, x, i) => (x.n.n > L[b].n.n ? i : b), 0), tW = r2(Math.min(X.dur - 0.8, L.at(-1).it.t + 0.6));
      S.elements.push({ id: 'b', kind: 'bars', x: 540, y: 800, h: 480, bars: L.map((x) => ({ label: clip(strip(x.it.text) || '', 14), value: x.n.n, text: fmtNum(x.n), at: r2(x.it.t - 0.04) })), win, winAt: tW, at: 0, enter: 'tilt' });
      const bx = (i) => 540 + (i - (L.length - 1) / 2) * 230;
      S.camera.push({ at: 0, x: 540, y: 820, zoom: 1.0, move: 'cut' }, { at: r2(L[0].it.t - 0.08), x: 540, y: 780, zoom: 1.08, move: 'push2', dur: 0.42, slow: 1.2 }, { at: r2(tW - 0.05), x: r2(540 + (bx(win) - 540) * 0.4), y: 760, zoom: 1.12, move: 'ease', ease: 'glide', dur: 0.45 });   // (fix 2026-12-17) was x = the winner at 1.25x: the first bar ran off the left edge
      return S;
    } },
  'node-network': { ref: 'R05', about: 'icon nodes that enter rotated in 3D and settle; marching dashes flow into the hub; a two-stage push on the hub with a turning ring',
    build(a, X) {
      const S = base(X, a, { tiltIn: { at: 0, dur: 0.75 } }), names = X.texts(Math.min(4, Math.max(3, X.items.length)), ['Social', 'Ads', 'SEO', 'Email']), ts = X.slots(names.length, 0.2);
      const hub = names.length - 1, icons = a.icons || ['phone', 'play', 'eye', 'mail'];
      const pos = names.length === 3 ? [[260, 520], [820, 520], [540, 1000]] : [[230, 560], [540, 400], [850, 560], [540, 1010]];
      names.forEach((nm, i) => S.elements.push({ id: `n${i}`, kind: 'node', x: pos[i][0], y: pos[i][1], w: i === hub ? 300 : 250, icon: icons[i % icons.length], text: clip(nm, 16), tone: i === hub ? 'green' : 'white', at: i === hub ? ts[i] : r2(Math.max(0, ts[i] - 0.1)) }));
      names.forEach((_, i) => { if (i !== hub) S.elements.push({ id: `e${i}`, kind: 'line', from: `n${i}`, to: `n${hub}`, at: r2(Math.max(0.2, ts[i] + 0.15)), dur: 0.4, march: 26, tone: 'green' }); });
      if (names.length > 3) S.elements.push({ id: 'e-top', kind: 'line', from: 'n0', to: 'n2', at: r2(ts[2] + 0.2), dur: 0.4, style: 'dotted' });
      const th = ts[hub];
      S.elements.push({ id: 'halo', kind: 'halo', x: pos[hub][0], y: pos[hub][1], r: 220, at: r2(th + 0.1), spin: 40 });
      S.camera.push({ at: 0, x: 540, y: 720, zoom: 0.95, move: 'cut' }, { at: r2(th - 0.04), x: pos[hub][0], y: pos[hub][1] - 200, zoom: names.length > 3 ? 1.0 : 1.15, move: 'push2', dur: 0.42, slow: Math.max(1.2, X.dur - th - 0.6) });   // (fix 2026-12-17, K12 look) was the hub at 1.45x: the other nodes left the frame / ran under the title
      return S;
    } },
  versus: { ref: 'R24', about: 'myth vs truth: the old belief (muted) struck through on the turn, the new reveal (accent) lands beside it; the camera pans across',
    build(a, X) {
      const S = base(X, a), [oldT, newT] = X.texts(2, ['The Old Way', 'The New Way']), ts = X.slots(2, 0.3);
      S.elements.push({ id: 'oL', kind: 'pill', x: 290, y: 470, text: a.oldLabel || 'Myth', at: r2(Math.max(0, ts[0] - 0.2)) });
      S.elements.push({ id: 'old', kind: 'box', x: 290, y: 760, w: 420, size: 46, text: clip(oldT, 40), at: ts[0], strike: r2(ts[1] - 0.15), dim: r2(ts[1] - 0.15) });
      S.elements.push({ id: 'nL', kind: 'pill', x: 790, y: 470, text: a.newLabel || 'Truth', tone: 'green', at: ts[1] });
      S.elements.push({ id: 'new', kind: 'box', tone: 'green', x: 790, y: 760, w: 420, size: 46, text: clip(newT, 40), at: r2(ts[1] + 0.05), shine: r2(ts[1] + 0.6) });
      S.elements.push({ id: 'arr', kind: 'arrow', from: [430, 960], to: [650, 960], bend: 0.35, at: r2(ts[1] - 0.1), dur: 0.4 });
      S.camera.push({ at: 0, x: 330, y: 700, zoom: 1.25, move: 'cut' }, { at: r2(ts[1] - 0.2), x: 740, y: 700, zoom: 1.25, move: 'whip', dur: 0.25 }, { at: r2(Math.min(X.dur - 0.7, ts[1] + 1.0)), x: 540, y: 720, zoom: 0.95, move: 'ease', ease: 'glide', dur: 0.55 });
      return S;
    } },
  'story-chain': { ref: 'R18/R19', about: 'a chain of beats one screen apart: the camera whips to each (motion blur), each lands from depth, dotted links draw between',
    build(a, X) {
      // (fix 2026-12-17) was one screen apart in x (760 px): every frame but the last beat sat off the left edge and the pull-back
      // shrank the chain to ~0.4x. Now a zigzag down the canvas (x 400 / 640, inside the safe band): the camera whips DOWN to each
      // beat at 1.12x (vertical blur), then pulls back to 1.0x where the whole chain reads at full size.
      const S = base(X, a), names = X.texts(Math.min(4, Math.max(2, X.items.length)), ['First', 'Then', 'Finally']), ts = X.slots(names.length, 0.2);
      const n = names.length, gapY = n >= 4 ? 230 : 290, y0 = 760 - ((n - 1) * gapY) / 2, xs = [400, 640], z = 1.12;
      names.forEach((nm, i) => {
        const y = r2(y0 + i * gapY);
        S.elements.push({ id: `b${i}`, kind: 'box', x: xs[i % 2], y, w: 420, size: 44, text: clip(nm, 30), at: ts[i], enter: i ? 'depth' : 'snap', tag: a.tags?.[i] });
        if (i) S.elements.push({ id: `l${i}`, kind: 'line', from: `b${i - 1}`, to: `b${i}`, at: r2(ts[i] - 0.3), dur: 0.3, march: 18, dots: 'end' });
        S.camera.push(i ? { at: r2(ts[i] - 0.28), x: 520, y, move: 'whip', dur: 0.25 } : { at: 0, x: 520, y, zoom: z, move: 'cut' });
      });
      S.camera.push({ at: r2(Math.min(X.dur - 0.6, ts.at(-1) + 0.9)), x: 520, y: 760, zoom: 1.0, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  'chapter-list': { ref: 'R02/R03', about: 'numbered chapter rows, blurred until said; the active row flies up to become the header',
    build(a, X) {
      const S = base(X, a), names = X.texts(Math.min(5, Math.max(3, X.items.length)), []), ts = X.slots(names.length, 0.4);
      const act = a.active ?? null;
      S.elements.push({ id: 'L', kind: 'list', x: 520, y: 760, w: 720, at: 0, items: names.map((t, i) => ({ text: clip(t, 26), at: ts[i] })), ...(act != null ? { active: { index: act, at: r2(Math.min(X.dur - 0.7, ts.at(-1) + 0.6)) } } : {}) });
      S.camera.push({ at: 0, x: 540, y: 700, zoom: 1.12, move: 'cut' }, { at: ts[0], x: 540, y: 760, zoom: 1.0, move: 'push2', dur: 0.42, slow: Math.max(1.2, ts.at(-1) - ts[0]) });
      if (act != null) { const tp = r2(Math.min(X.dur - 0.7, ts.at(-1) + 0.6)); S.elements.push({ id: 'next', kind: 'email', x: 540, y: 820, w: 420, at: r2(tp + 0.35), enter: 'depth', cta: a.cta || 'Shop Now', shine: r2(tp + 1.0) }); S.camera.push({ at: r2(tp + 0.3), x: 540, y: 800, zoom: 1.08, move: 'push2', dur: 0.42, slow: 1.4 }); }
      return S;
    } },
  'before-after': { ref: 'R24/R15', about: 'the same email before (muted, crossed) and after (lit, shine); a hand-drawn arrow between; the camera pans from one to the other',
    build(a, X) {
      const S = base(X, a), ts = X.slots(2, 0.3);
      S.elements.push({ id: 'bL', kind: 'pill', x: 300, y: 380, text: a.before || 'Before', at: r2(Math.max(0, ts[0] - 0.2)) });
      S.elements.push({ id: 'b', kind: 'email', x: 300, y: 790, w: 400, at: ts[0], dim: true, cross: r2(ts[1] - 0.2) });
      S.elements.push({ id: 'aL', kind: 'pill', x: 790, y: 380, text: a.after || 'After', tone: 'green', at: ts[1] });
      S.elements.push({ id: 'a', kind: 'email', x: 790, y: 790, w: 400, at: r2(ts[1] + 0.05), glow: true, cta: a.cta || 'Shop Now', shine: r2(ts[1] + 0.6), enter: 'depth' });
      S.elements.push({ id: 'arr', kind: 'arrow', from: [470, 1120], to: [640, 1100], bend: -0.4, at: r2(ts[1] - 0.15), dur: 0.4, tone: 'green' });
      S.camera.push({ at: 0, x: 330, y: 760, zoom: 1.2, move: 'cut' }, { at: r2(ts[1] - 0.25), x: 760, y: 760, zoom: 1.2, move: 'whip', dur: 0.25 }, { at: r2(Math.min(X.dur - 0.7, ts[1] + 1.1)), x: 545, y: 760, zoom: 0.9, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  'zero-stamp': { ref: 'R31/R33', about: 'a big number rolls down to 0, then a "Zero" stamp slams on (no bounce)',
    build(a, X) {
      const S = base(X, a), n = X.nums().find((x) => x.n > 0), it = X.items.find((i) => /\b(zero|0|nothing|none)\b/i.test(i.text)) || X.items.at(-1) || { t: 1.6 };
      const tz = r2(Math.max(0.6, it.t - 0.04));
      S.elements.push({ id: 'c', kind: 'counter', look: 'plain', x: 540, y: 720, size: 220, text: '0', from: n ? n.n : 100, countAt: r2(Math.max(0.1, tz - 1.0)), dur: 1.0, at: 0 });
      S.elements.push({ id: 'st', kind: 'stamp', x: 560, y: 760, text: a.stamp || 'Zero', at: r2(tz + 0.05), rot: -12 });
      S.elements.push({ id: 'p', kind: 'pulse', x: 540, y: 740, w: 260, at: r2(tz + 0.1) });
      S.camera.push({ at: 0, x: 540, y: 740, zoom: 0.9, move: 'cut' }, { at: r2(tz - 1.0), x: 540, y: 730, zoom: 1.05, move: 'push2', dur: 0.42, slow: 0.6 }, { at: r2(tz + 0.05), x: 545, y: 745, zoom: 1.22, move: 'ease', ease: 'glide', dur: 0.18 });
      return S;
    } },
  'crowd-percent': { ref: 'R10', about: 'a crowd of people that fills in a sweep while a % counter counts (two stages: first number, hold, second)',
    build(a, X) {
      const S = base(X, a), ns = X.items.map((i) => ({ it: i, n: numOf(i.text) })).filter((x) => x.n && x.n.suf === '%').slice(0, 2);
      const L = ns.length ? ns : [{ it: { text: '20%', t: 0.6 }, n: numOf('20%') }];
      S.elements.push({ id: 'cf', kind: 'crowdfill', x: 540, y: 800, cols: 10, rows: 6, size: 64, at: 0, label: clip(a.label || strip(X.items.find((i) => !numOf(i.text))?.text || '') || '', 26) || undefined,
        stages: L.map((x, i) => ({ to: x.n.n, at: r2(x.it.t - 0.04), dur: i ? 0.65 : 0.35 })), tone: a.tone || 'red' });
      S.camera.push({ at: 0, x: 540, y: 760, zoom: 0.95, move: 'cut' }, { at: r2(L[0].it.t - 0.08), x: 540, y: 700, zoom: 1.08, move: 'push2', dur: 0.42, slow: 1.5 });
      if (L[1]) S.camera.push({ at: r2(L[1].it.t - 0.08), x: 540, y: 780, zoom: 0.98, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  'calendar-fill': { ref: 'R23', about: 'a month grid whose days fill in a sweep on the word, then recolour by type',
    build(a, X) {
      const S = base(X, a), ts = X.slots(2, 0.4), num = X.nums()[0];
      const cnt = Math.min(35, num ? Math.round(num.n) : 12), every = Math.max(1, Math.floor(35 / cnt));
      const cells = Array.from({ length: cnt }, (_, i) => Math.min(34, i * every));
      S.elements.push({ id: 'cal', kind: 'calendar', x: 540, y: 780, cols: 7, rows: 5, cell: 104, at: 0, enter: 'tilt', label: clip(a.label || X.items[0]?.text || '', 26) || undefined,
        fills: [{ at: ts[0], cells, tone: 'red' }, { at: ts[1], cells: cells.filter((_, i) => i % 3 === 0), tone: 'green' }] });
      S.camera.push({ at: 0, x: 540, y: 760, zoom: 0.92, move: 'cut' }, { at: r2(ts[0] - 0.06), x: 540, y: 760, zoom: 1.1, move: 'push2', dur: 0.42, slow: 1.4 }, { at: r2(Math.min(X.dur - 0.7, ts[1] + 0.8)), x: 540, y: 780, zoom: 0.94, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  // ---------- K10: the Remora email kit ----------
  'popup-discount': { ref: 'K10', about: 'a site behind, a pop-up flying in from depth with the discount counting up and a ticking timer; the code pill lands',
    build(a, X) {
      const S = base(X, a), num = X.nums().find((x) => x.suf === '%') || X.nums()[0], t0 = X.slots(1, 0.3)[0];
      // (fix 2026-12-17) the site was 860 wide and the push went to 1.25x = 1075 px, full bleed. Reference UI cards (K7 R27) keep a
      // margin inside the speaker panel's columns, so: a 700 px site, push to 1.1x (770 px), framed inside the safe band
      S.elements.push({ id: 'site', kind: 'site', x: 530, y: 780, w: 700, h: 820, at: 0, enter: 'fade' });
      S.elements.push({ id: 'pop', kind: 'popup', x: 530, y: 760, w: 540, at: r2(Math.max(0.2, t0 - 0.35)), enter: 'depth', value: num ? num.n : 10, text: num ? fmtNum(num) : null, countAt: t0, timer: a.timer ?? 600, cta: a.cta || 'Unlock Code', head: a.head });
      S.camera.push({ at: 0, x: 540, y: 780, zoom: 0.92, move: 'cut' }, { at: r2(t0 - 0.05), x: 545, y: 730, zoom: 1.1, move: 'push2', dur: 0.42, slow: Math.max(1.2, X.dur - t0 - 0.6) });
      return S;
    } },
  'coupon-stamp': { ref: 'K10', about: 'coupons fan in; the one named gets a stamp slammed on it (USED / EXPIRED) and the camera pushes in',
    build(a, X) {
      const S = base(X, a), ts = X.slots(2, 0.3), codes = a.codes || [a.code || (X.items.find((i) => /[A-Z]{3,}\d*/.test(i.text))?.text.match(/[A-Z]{3,}\d*/)?.[0]) || 'WELCOME'];
      const num = X.nums()[0];
      const list = codes.length >= 3 ? codes.slice(0, 3) : [codes[0], codes[0], codes[0]];
      list.forEach((c, i) => S.elements.push({ id: `c${i}`, kind: 'coupon', x: 540, y: 560 + i * 230, w: 640, code: c, value: i === 1 && num ? fmtNum(num) + (num.suf === '%' ? ' Off' : '') : (i === 1 ? 'Off' : null), at: r2(Math.max(0, ts[0] - 0.15 + i * 0.12)), enter: 'streak', from: i % 2 ? 'right' : 'left', ...(i === 1 ? { stamp: { text: a.stamp || 'Used', at: ts[1] } } : {}), dim: i !== 1 ? r2(ts[1]) : undefined }));
      S.camera.push({ at: 0, x: 540, y: 790, zoom: 0.95, move: 'cut' }, { at: r2(ts[1] - 0.1), x: 540, y: 790, zoom: 1.3, move: 'push2', dur: 0.42, slow: Math.max(1, X.dur - ts[1] - 0.5) });
      return S;
    } },
  'ab-split': { ref: 'K10', about: 'A/B split cards: two email versions with live % bars; the winner lights up and gets the Winner pill',
    build(a, X) {
      const S = base(X, a), ns = X.nums().filter((x) => x.suf === '%');
      const va = ns[0] || numOf('18%'), vb = ns[1] || numOf('31%'), ts = X.slots(2, 0.4), tW = r2(Math.min(X.dur - 0.8, ts[1] + 0.7));
      S.elements.push({ id: 'ab', kind: 'abtest', x: 540, y: 780, w: 900, at: 0, a: { value: va.n, text: fmtNum(va), at: ts[0] }, b: { value: vb.n, text: fmtNum(vb), at: ts[1] }, winAt: tW, enter: 'tilt', label: a.label });
      S.camera.push({ at: 0, x: 320, y: 760, zoom: 1.2, move: 'cut' }, { at: r2(ts[1] - 0.2), x: 760, y: 760, zoom: 1.2, move: 'ease', ease: 'glide', dur: 0.45 }, { at: r2(tW - 0.1), x: 540, y: 770, zoom: 0.92, move: 'ease', ease: 'glide', dur: 0.5 });
      return S;
    } },
  'revenue-chart': { ref: 'R13/K10', about: 'a revenue card: the number counts while the line chart draws left to right; a growth pill lands at the tip',
    build(a, X) {
      const S = base(X, a), ns = X.nums(), num = ns.find((x) => x.pre) || ns[0] || numOf('$12K'), t0 = r2(Math.max(0.2, (X.items.find((i) => numOf(i.text))?.t ?? 0.5) - 0.04));
      const up = ns.find((x) => x !== num && x.suf === '%');
      S.elements.push({ id: 'ch', kind: 'chart', x: 530, y: 770, w: 740, h: 520, at: 0, enter: 'tilt', text: fmtNum(num), label: a.label || 'Email Revenue', drawAt: t0, dur: 1.6, shape: a.shape || 'up', ...(up ? { badge: { text: `+${fmtNum(up)}`, at: r2(t0 + 1.5) } } : {}) });
      S.camera.push({ at: 0, x: 540, y: 760, zoom: 0.92, move: 'cut' }, { at: r2(t0 - 0.05), x: 440, y: 640, zoom: 1.22, move: 'push2', dur: 0.42, slow: 0.9 }, { at: r2(t0 + 1.0), x: 545, y: 760, zoom: 1.0, move: 'ease', ease: 'glide', dur: 0.6 });   // (fix 2026-12-17) settle was x 640 / 1.08x: left edge cut
      return S;
    } },
};

/** Expand gfx.json params.recipe (a name or { name, ...args }) on a beat. Returns a kw-scene scene, tagged with _recipe. */
export function expand(spec, beat) {
  const a = typeof spec === 'string' ? { name: spec } : { ...(spec || {}) };
  const R = RECIPES[a.name];
  if (!R) throw new Error(`unknown recipe "${a.name}" (have: ${Object.keys(RECIPES).join(', ')})`);
  const S = R.build(a, ctxOf(beat));
  S._recipe = a.name;
  if (a.theme) S.theme = a.theme;
  return S;
}

// ---------- the planner's pick: keywords on the beat's words -> a recipe; never the same one twice in a row ----------
const RULES = [
  ['coupon-stamp', /\b(coupon|promo code|discount code|code)\b/i],
  ['popup-discount', /\b(pop-?ups?|signup form|sign-up form)\b/i],
  ['ab-split', /\b(a\/b|ab test|split test|variant|version a|version b)\b/i],
  ['flow-tree', /\b(flows?|automation|sequence|trigger|welcome series|abandon(ed|ment)?)\b|\bwait\b[^.]{0,12}\b(days?|hours?)\b/i],
  ['phone-inbox', /\b(inbox|subject lines?|opens?|opened)\b/i],
  ['revenue-chart', /(\$|£)\d|\b(revenue|sales|earned|made)\b/i, (X) => X.nums().length > 0],
  ['crowd-percent', /\b(of (your|the|my) (list|subscribers|customers|people|audience)|people|subscribers|customers)\b/i, (X) => X.nums().some((n) => n.suf === '%')],
  ['meters', /%|\b(rate|percent|score)\b/i, (X) => X.nums().length > 0],
  ['bar-compare', /\b(more than|less than|compared|versus|vs\.?|times)\b/i, (X) => X.nums().length >= 2],
  ['funnel', /\b(funnel|pipeline|traffic|leads)\b/i],
  ['calendar-fill', /\b(calendar|every (day|week)|days?|weeks?|months?|schedule)\b/i],
  ['zero-stamp', /\b(zero|nothing|none)\b|\b0\b/i],
  ['versus', /\b(instead|old way|myth|truth|wrong|actually|but)\b/i, (X) => X.items.length >= 2],
  ['before-after', /\b(before|after|redesign|rewrite|fixed)\b/i],
  ['node-network', /\b(channels?|stack|platforms?|connect(s|ed)?|social|owned)\b/i],
  ['doc-build', /\b(template|design|draft|copy|write|script|email)\b/i],
  ['grid-flood', /\b(every|all|hundreds|thousands|campaigns|scale)\b/i],
  ['chapter-list', null, (X) => X.items.length >= 3 && X.items.every((i) => i.text.split(/\s+/).length <= 5)],
  ['live-counter', null, (X) => X.nums().length === 1],
  ['story-chain', null, (X) => X.items.length >= 2],
  ['ring-3d', null, () => true],
];
/** Pick a recipe for a beat ({ items, dur, said, title }); `avoid` = recipe names not to use (the previous panel's). */
export function pick(beat, avoid = []) {
  const X = ctxOf(beat), skip = new Set([].concat(avoid).filter(Boolean)), text = `${X.said} ${X.items.map((i) => i.text).join(' ')}`;
  for (const [name, re, ok] of RULES) if (!skip.has(name) && (!re || re.test(text)) && (!ok || ok(X))) return name;
  return skip.has('story-chain') ? 'ring-3d' : 'story-chain';
}

export const NAMES = Object.keys(RECIPES);
