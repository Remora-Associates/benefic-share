// M31 builder B (phrase-picture family, 9:16): below-head-explainer, overhead-explainer, tiktok-style.
//   node engine/test/m31-picture-styles-test.mjs [--only overhead-explainer,tiktok-style] [--no-styles]
// Each style edits a throwaway copy of _m15-gfx end to end through engine/test/m31-harness.mjs runStyle() (preset → the fixture
// beat map on the real words → plan → camera rules → gfx check-page + seek order → audit --style-gates), then the style's own
// checks on spec.json / audit.json. Plus pure checks for the engine pieces this group adds: slot w / h / minH / aspect "auto"
// (slots.mjs), captions position "hair", the camera's punchMax / punchLen, a word step hiding the picture, picture windows in the
// audit gates + joins "none", and the boxed hook's size / bracket / until "sentence" / top.
// Pictures: files already on disk only (assets/samples/: three openverse photos from the M25 run + a Big Buck Bunny still; two
// inbox B-roll clips), served as lib:<id> from a throwaway B-roll library (BENEFIC_BROLL_DIR = .cache/tmp/m31-b-lib). No downloads.
// Jobs: _test-m31-b-<style> (removed after unless M31_KEEP=1). Sheets: .cache/tmp/m31/b-<style>-sheet.jpg (look at them).
import fs from 'node:fs';
import path from 'node:path';
import { runStyle, sourceWords, ROOT, SOURCES } from './m31-harness.mjs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;
const results = [];
const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const W = sourceWords('9:16');
const N = W.length;
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

// ---------- the throwaway B-roll library (pictures already on disk) ----------
const LIB = path.join(ROOT, '.cache', 'tmp', 'm31-b-lib');
fs.mkdirSync(LIB, { recursive: true });
const PICS = [
  { id: 'b31bee', path: 'assets/samples/bee.jpg', kind: 'image', fy: 0.4 },
  { id: 'b31bun', path: 'assets/samples/bunny.png', kind: 'image' },
  { id: 'b31trf', path: 'assets/samples/traffic.jpg', kind: 'image', fy: 0.55 },
  { id: 'b31ins', path: 'assets/samples/insect.jpg', kind: 'image' },
  { id: 'b31bbc', path: 'inbox/_test-fetch/broll/big-buck-bunny-60fps-4k-official-blender-10s.mp4', kind: 'video', dur: 6 },
  { id: 'b31frc', path: 'inbox/_test-intake/broll/cutaway.mp4', kind: 'video', dur: 6 },
];
fs.writeFileSync(path.join(LIB, 'index.json'), JSON.stringify({ benefic: 'm31-b test library', at: new Date().toISOString(), dirs: [], clips: PICS.map((p) => ({ id: p.id, path: path.join(ROOT, p.path), name: path.basename(p.path), folder: 'samples', kind: p.kind, dur: p.dur ?? null, words: [], uses: [] })) }, null, 2));
process.env.BENEFIC_BROLL_DIR = LIB;   // the CLI children inherit it
const { captionOptions, buildPhrases, CAPTION_DEFAULTS, placePhrases } = await import('../lib/captions.mjs');
const { slotGeometry, checkPictureBeat, pictureAspect } = await import('../lib/slots.mjs');

// ---------- the cut: joins + caption phrases for a style ----------
const TL = J(`projects/${SOURCES['9:16']}/timeline.json`);
const FPS = (() => { const [n, d] = String(TL.fps).split('/').map(Number); return n / (d || 1); })();
const JOINS = TL.tracks.V1.slice(1).map((v) => v.recIn / FPS);
const capsOf = (style) => ({ ...CAPTION_DEFAULTS, ...(J(`presets/default/design.json`).captions || {}), ...(J(`presets/${style}/design.json`).captions || {}) });
const phrasesOf = (style) => buildPhrases(W, captionOptions(capsOf(style), '9:16'), '9:16').map((p) => ({ i0: +String(p.id).replace('cap-w', ''), s: +p.s, e: +p.e })).filter((p) => Number.isInteger(p.i0)).sort((a, b) => a.s - b.s);
const atJoin = (s) => JOINS.some((j) => s - j >= -0.02 && s - j <= 0.25);   // (slot onCut lands these on the cut)
const span = (a, b) => W.slice(a, b + 1).map((w) => w.text).join(' ');

/** Phrase-picture picks: every phrase start right after a join (it hides the jump), then any phrase start ≥ minGap from both
 *  neighbours (a new picture on the first word of a phrase, holds ~1.2-1.4 s). */
function picks(phr, { from = 0.2, to = 1e9, minGap = 1.1 } = {}) {
  const cand = phr.filter((p) => p.s >= from && p.s <= to);
  // every cut: the first word after it (slot onCut lands that picture on the cut, whatever phrase it falls in)
  const out = JOINS.map((j) => ({ j, w: W.find((w) => w.start >= j - 0.02) })).filter(({ j, w }) => w && w.start >= from && w.start <= to && w.start - j <= 0.25).map(({ w }) => ({ i0: w.i, s: w.start }));
  for (const p of cand) {
    if (out.some((x) => Math.abs(x.s - p.s) < 1e-6)) continue;
    const prev = Math.max(-1e9, ...out.filter((x) => x.s < p.s).map((x) => x.s)), next = Math.min(1e9, ...out.filter((x) => x.s > p.s).map((x) => x.s));
    if (p.s - prev >= minGap && next - p.s >= minGap) out.push(p);
  }
  return out.sort((a, b) => a.s - b.s);
}

/** Group picks into picture beats (≤ maxBeat s, a clean gap ≥ gap s before the next), face beats fill the words between. */
function pictureBeats(pk, slot, { maxBeat = 10.5, tail = 0.15, gap = 0.55, minLast = 0.9, why = 'explain', score = 3 } = {}) {
  const groups = [];
  // a slot ends just before a cut once it is 6 s long (the next slot's first picture lands on that cut), never over maxBeat
  for (const p of pk) { const g = groups.at(-1); if (g && p.s - g[0].s <= maxBeat && !(p.s - g[0].s >= 6 && atJoin(p.s))) g.push(p); else groups.push([p]); }
  // a last slot too short to hold (the reel ends) joins the slot before it (still ≤ 12 s)
  while (groups.length > 1 && W[N - 1].end - groups.at(-1)[0].s < 1.5 && W[N - 1].end - groups.at(-2)[0].s <= 11.5) groups.at(-2).push(...groups.pop());
  const beats = [];
  let rot = 0, prevAsset = null;
  groups.forEach((g, k) => {
    const nextOn = groups[k + 1]?.[0].s ?? 1e9, nextFirst = groups[k + 1]?.[0].i0 ?? N;
    let last = nextFirst - 1;
    while (last > g[0].i0 && W[last].end + tail > nextOn - gap) last--;
    while (g.length > 1 && W[last].end + tail - g.at(-1).s < minLast) g.pop();   // the last picture must hold
    const pics = g.filter((p) => p.i0 <= last).map((p) => {
      let a = PICS[rot++ % PICS.length]; if (a.id === prevAsset) a = PICS[rot++ % PICS.length]; prevAsset = a.id;
      return { asset: `lib:${a.id}`, from: p.i0, ...(a.fy != null ? { fy: a.fy } : {}), ...(a.kind === 'video' ? { in: 1 } : {}) };
    });
    beats.push({ id: `P${String(k + 1).padStart(2, '0')}`, first: g[0].i0, last, treatment: 'picture', why: `${why}: the real things he names, a new picture on the first word of each phrase ("${span(g[0].i0, Math.min(last, g[0].i0 + 4))}…")`, score, slot: { ...slot, pictures: pics } });
  });
  return beats;
}
/** Tile the words: face beats between the given graphic beats. */
function tile(gbeats, faceWhy = 'Face: the line is said to camera, nothing to show.') {
  const beats = [];
  let nxt = 0, f = 0;
  for (const b of [...gbeats].sort((p, q) => p.first - q.first)) {
    if (b.first > nxt) beats.push({ id: `F${++f}`, first: nxt, last: b.first - 1, treatment: 'face', why: faceWhy });
    beats.push(b); nxt = b.last + 1;
  }
  if (nxt < N) beats.push({ id: `F${++f}`, first: nxt, last: N - 1, treatment: 'face', why: faceWhy });
  return beats;
}

// ---------- the styles ----------
// below-head on this take: the chin line sits at 69 % (a big, low head), so the 630x485 box comes out 284x220 under the chin
// captions: the style's own rule (minH 300) refuses it and names overhead-explainer (checked purely below). The end-to-end run
// still drives the whole style through the pipeline with minH 200 written on the beats, so the fixture says so.
const BELOW_SLOT = { anchor: 'card-below', aspect: '630:485', w: 630, layout: 'single', style: 'plain', hide_media_on_zoom: true, onCut: true, instead: 'overhead-explainer' };
const STYLES = {
  'below-head-explainer': () => {
    const pk = picks(phrasesOf('below-head-explainer'), { from: 0.2, minGap: 1.1 });
    return { beats: tile(pictureBeats(pk, { ...BELOW_SLOT, minH: 200 })), gfx: { captions: {} } };
  },
  'overhead-explainer': () => {
    const pk = picks(phrasesOf('overhead-explainer'), { from: 0.2, minGap: 1.1 });
    return { beats: tile(pictureBeats(pk, { anchor: 'overhead', aspect: 'auto', w: 570, h: 340, layout: 'single', style: 'plain', hide_media_on_zoom: true, onCut: true })), gfx: { captions: {} } };
  },
  'tiktok-style': () => {
    // one picture every 4-6 s, each its own beat held 1.2-3 s, none in the first 0.8 s; above the head (580x340 from the top)
    const phr = phrasesOf('tiktok-style'), beats = [];
    // the first one after the hook (held to the end of the first sentence): an above picture never sits under the hook
    let t = W.find((w) => /[.?!]$/.test(w.text)).end + 0.2, k = 0, rot = 0;
    while (t < W.at(-1).end - 2) {
      const win = phr.filter((x) => x.s >= t && x.s <= t + 1.8 && x.s >= 0.8), p = win.sort((a, b) => Math.abs(a.s - t - 0.8) - Math.abs(b.s - t - 0.8))[0] || phr.find((x) => x.s >= t && x.s >= 0.8);
      if (!p) break;
      let last = p.i0; while (last + 1 < N && W[last + 1].end - p.s <= 2.2) last++;
      if (W[last].end + 0.6 - p.s < 1.2) { t = p.s + 0.5; continue; }
      const a = PICS[rot++ % PICS.length];
      beats.push({ id: `T${String(++k).padStart(2, '0')}`, first: p.i0, last, treatment: 'picture', why: `example: a plain picture of what he says ("${span(p.i0, Math.min(last, p.i0 + 4))}"), hard cut`, score: 3,
        slot: { anchor: 'overhead', aspect: '580:340', w: 580, h: 340, layout: 'single', style: 'plain', pictures: [{ asset: `lib:${a.id}`, from: p.i0, ...(a.fy != null ? { fy: a.fy } : {}), ...(a.kind === 'video' ? { in: 1 } : {}) }] } });
      t = Math.max(p.s + 4.2, W[last].end + 0.6 + 1.7);   // (and ≥ 1.5 s of clean face, the style's minCleanGap)   // the next picture 4-6 s after this one started
    }
    return { beats: tile(beats), gfx: { captions: {}, hook: { lines: ['Compared on price?', 'Explain your product'], until: 'sentence', top: 0.078, params: { size: 75, bracket: '(the one email that fixes it)' } } } };
  },
};

function styleChecks(style, r) {
  const spec = r.spec, au = r.audit;
  if (!spec) { ok(`${style}: spec.json written`, false); return; }
  const slots = spec.slots || [], cards = slots.flatMap((s) => s.cards), caps = spec.captions || {}, ph = caps.phrases || [];
  const H = spec.H, Wd = spec.W, face = J(`projects/${SOURCES['9:16']}/analysis/faces.json`).frames.filter((f) => f.face);
  const faceHit = (c) => face.some((f) => f.t >= c.on - 0.25 && f.t <= c.off + 0.25 && c.box.x < f.face.x + f.face.w && f.face.x < c.box.x + c.box.w && c.box.y < f.face.y + f.face.h && f.face.y < c.box.y + c.box.h);
  ok(`${style}: no picture box ever touches the face (YuNet boxes over each picture's time)`, cards.length && !cards.some(faceHit), `${cards.length} pictures`);
  ok(`${style}: the pictures are real files from disk (the throwaway library)`, cards.every((c) => c.src && fs.existsSync(c.src)), [...new Set(cards.map((c) => path.basename(c.src || '?')))].join(', '));
  const bottomOf = (c) => c.box.y + c.box.h;
  if (style === 'below-head-explainer') {
    const cap = ph.filter((p) => p.y != null);
    ok(`${style}: captions one line on the chin line`, caps.look === 'phrase-1-3' && cap.length && cap.every((p) => (p.lines ?? p.rows?.length ?? 1) === 1) && cap.filter((p) => p.where === 'chin').length / cap.length > 0.9, `${caps.look}, ${cap.filter((p) => p.where === 'chin').length}/${cap.length} on the chin line`);
    const boxes = [...new Set(cards.map((c) => JSON.stringify(c.box)))];
    ok(`${style}: every item cropped to the same box (aspect 1.3) right under the captions`, boxes.length === 1 && Math.abs((cards[0].box.w * Wd) / (cards[0].box.h * H) - 630 / 485) < 0.03 && cap.every((p) => p.box.y + p.box.h <= cards[0].box.y * H + 1), `${boxes.length} box(es) ${Math.round(cards[0].box.w * Wd)}x${Math.round(cards[0].box.h * H)} at y ${Math.round(cards[0].box.y * H)}`);
    ok(`${style}: the box keeps to the safe floor (bottom ≤ y 1690)`, cards.every((c) => bottomOf(c) * H <= 1690 + 1));
  }
  if (style === 'overhead-explainer') {
    const cap = ph.filter((p) => p.y != null);
    const bottoms = [...new Set(cards.map((c) => Math.round(bottomOf(c) * H)))], shapes = [...new Set(cards.map((c) => `${Math.round(c.box.w * Wd)}x${Math.round(c.box.h * H)}`))];
    ok(`${style}: one picture at a time above the head, bottom-anchored, each in its own shape`, bottoms.length === 1 && shapes.length >= 3 && cards.every((c) => c.box.y * H >= 128 && bottomOf(c) * H <= r.head.lines.overhead * H + 1), `bottom y ${bottoms.join('/')} · shapes ${shapes.join(', ')}`);
    ok(`${style}: 1-3 word captions sitting on the hair, under the picture`, caps.look === 'phrase-1-3' && cap.every((p) => p.words.length <= 3) && cap.filter((p) => p.where === 'chin' && Math.abs(p.top - (r.head.lines.overhead + 0.008)) < 0.002).length / cap.length > 0.9 && cap.every((p) => p.box.y >= bottoms[0] - 1), `${cap.filter((p) => p.top != null).length}/${cap.length} on the hair line at ${Math.round((r.head.lines.overhead + 0.008) * H)} px`);
    const holds = [];
    for (const s of slots) s.cards.forEach((c) => holds.push(c.off - c.on));
    const med = [...holds].sort((a, b) => a - b)[holds.length >> 1];
    ok(`${style}: a new picture on phrase starts, holds ~1.2-1.4 s (median 1.0-2.0 s, none over 3.5 s)`, med >= 1.0 && med <= 2.0 && Math.max(...holds) <= 3.5, `median ${med?.toFixed(2)} s, max ${Math.max(...holds).toFixed(2)} s, ${holds.length} pictures`);
    const mv = spec.moves || [], pun = mv.filter((m) => m.kind === 'punch'), st = mv.filter((m) => m.kind === 'step'), pu = mv.filter((m) => m.kind === 'push' || m.kind === 'drift');
    ok(`${style}: camera 1-2 punch-ins under 1 s, 2-3 word steps, at most one push`, pun.length >= 1 && pun.length <= 2 && pun.every((m) => m.to - m.from <= 0.95) && st.length >= 2 && st.length <= 3 && pu.length <= 1, `${pun.length} punch (${pun.map((m) => (m.to - m.from).toFixed(2)).join(', ')} s) · ${st.length} steps · ${pu.length} push`);
    const zooms = mv.filter((m) => ['punch', 'push', 'step'].includes(m.kind));
    const shown = (t) => cards.some((c) => c.windows.some(([a, b]) => t >= a && t < b));
    ok(`${style}: the picture is hidden during every zoom`, zooms.every((m) => ![0.25, 0.5, 0.75].some((q) => shown(m.from + q * (m.to - m.from)))), zooms.map((m) => `${m.kind}@${m.from}`).join(' '));
  }
  if (style === 'tiktok-style') {
    const cap = ph.filter((p) => p.y != null);
    ok(`${style}: TikTok outline captions, 2 lines × 2-5 words max`, caps.look === 'tiktok' && cap.every((p) => (p.rows?.length ?? p.lines ?? 1) <= 2 && p.words.length <= 10), `${cap.length} phrases`);
    ok(`${style}: no picture in the first 0.8 s nor under the hook; each held 1.2-3 s`, cards.every((c) => c.on >= 0.8 && c.on >= ((spec.graphics || []).find((g) => g.id === 'HOOK')?.off ?? 0)) && cards.every((c) => c.off - c.on >= 1.15 && c.off - c.on <= 3.05), cards.map((c) => (c.off - c.on).toFixed(1)).join(' '));
    const gaps = cards.slice(1).map((c, k) => c.on - cards[k].on);
    const avg = gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1);
    ok(`${style}: a picture every 4-6 s (average 4-6, each 3.5-7: a start snaps to its caption phrase)`, gaps.length >= 8 && avg >= 4 && avg <= 6 && gaps.every((g) => g >= 3.5 && g <= 7), `avg ${avg.toFixed(1)} s · ${gaps.map((g) => g.toFixed(1)).join(' ')}`);
    const hook = (spec.graphics || []).find((g) => g.id === 'HOOK'), firstStop = W.find((w) => /[.?!]$/.test(w.text)).end;
    ok(`${style}: the boxed hook: 75 px lines + the bracket line, top y 150, held to the end of the first sentence`, hook && hook.params?.size === 75 && hook.params?.bracket && Math.abs(hook.off - firstStop) < 0.02 && Math.abs(hook.region.y - 0.078 * H) <= 1, hook ? `until ${hook.off} s (first sentence ends ${firstStop.toFixed(2)} s), top ${hook.region.y} px` : 'no hook');
    ok(`${style}: no zooms at all (the tight cut shows its jumps)`, !(spec.moves || []).some((m) => ['punch', 'push', 'step', 'opener', 'frame', 'drift'].includes(m.kind)), (spec.moves || []).map((m) => m.kind).join(' '));
  }
  void au;
}

// ---------- pure checks for the engine pieces ----------
function pureChecks() {
  const head = { ok: true, headTop: 0.2505, chinLow: 0.6696, xMin: 0.16, xMax: 0.77, cx: 0.47, lines: { chin: 0.6946, overhead: 0.2255 } };
  const roomy = { ...head, chinLow: 0.52, lines: { chin: 0.545, overhead: 0.2255 } };   // a smaller, higher head: room under the chin
  const capB = capsOf('below-head-explainer');
  const g1 = slotGeometry({ ...BELOW_SLOT, minH: 300 }, '9:16', 1080, 1920, head, capB);
  ok('slots: below-head on this take (chin line 69 %): under 300 px tall → refused, naming overhead-explainer', !g1.ok && /300 px minimum height: use overhead-explainer instead/.test(g1.why), g1.why);
  const g2 = slotGeometry({ ...BELOW_SLOT, minH: 300 }, '9:16', 1080, 1920, roomy, capB);
  ok('slots: with room under the chin the box is exactly 630x485 (w cap + aspect 1.3)', g2.ok && g2.cards[0].w === 630 && Math.abs(g2.cards[0].h - 485) <= 2, g2.ok ? `${g2.cards[0].w}x${g2.cards[0].h} at y ${g2.cards[0].y}` : g2.why);
  const capO = capsOf('overhead-explainer');
  const sh = [16 / 9, 1, 0.68].map((a) => slotGeometry({ anchor: 'overhead', aspect: 'auto', w: 570, h: 340 }, '9:16', 1080, 1920, { ...head, headTop: 0.3, lines: { ...head.lines, overhead: 0.28 } }, capO, a));
  ok('slots: aspect auto = each picture its own shape inside 570x340, all bottom-anchored on one line', sh.every((g) => g.ok) && sh[0].cards[0].w === 570 && sh[1].cards[0].w === sh[1].cards[0].h && sh[2].cards[0].h === 340 && new Set(sh.map((g) => g.cards[0].y + g.cards[0].h)).size === 1, sh.map((g) => (g.ok ? `${g.cards[0].w}x${g.cards[0].h}` : g.why)).join(' · '));
  ok('slots: a one-line caption mode leaves no empty second line in the caption band', (() => { const a = slotGeometry({ anchor: 'card-below', aspect: '630:485', w: 630 }, '9:16', 1080, 1920, roomy, capB), b = slotGeometry({ anchor: 'card-below', aspect: '630:485', w: 630 }, '9:16', 1080, 1920, roomy, { look: 'pop' }); return a.ok && b.ok && b.cards[0].y - a.cards[0].y > 50; })());
  const refs = { has: () => true, get: (r) => ({ path: path.join(ROOT, r === 'p' ? 'assets/samples/bee.jpg' : 'assets/samples/bunny.png') }) };
  const chk = checkPictureBeat({ id: 'X', first: 30, last: 45, slot: { anchor: 'overhead', aspect: 'auto', w: 570, h: 340, layout: 'trio', pictures: [{ asset: 'p', from: 30 }] } }, W, 106, {}, '9:16', { head, capOpts: capO }, refs);
  ok('slots: aspect auto is refused on a trio / grid', chk.errors.some((e) => /single layout/.test(e.msg)), chk.errors.map((e) => e.msg).join(' | '));
  ok('slots: pictureAspect reads the file (portrait bee 695x1024, bunny 16:9)', Math.abs(pictureAspect(path.join(ROOT, 'assets/samples/bee.jpg')) - 695 / 1024) < 0.01 && Math.abs(pictureAspect(path.join(ROOT, 'assets/samples/bunny.png')) - 16 / 9) < 0.01);
  // captions on the hair line
  const o = captionOptions(capO, '9:16'), ph = buildPhrases(W.slice(0, 30), o, '9:16');
  const pl = placePhrases(ph, o, '9:16', 1080, 1920, () => null, [], { head });
  ok('captions: position "hair" puts every phrase top just under the above-head line', pl.phrases.every((p) => p.top === +(head.lines.overhead + 0.008).toFixed(4)), `${pl.phrases.length} phrases at ${pl.phrases[0]?.top}`);
  const pl2 = placePhrases(buildPhrases(W.slice(0, 30), o, '9:16'), o, '9:16', 1080, 1920, () => null, [], { head: null });
  ok('captions: "hair" without head metrics falls back to the usual spot with a note', pl2.phrases.every((p) => p.top == null && p.y != null) && pl2.stats.notes.some((n) => /hair line/.test(n)));
}

async function camChecks() {
  const { planCamera, MOVES_DEFAULTS } = await import('../lib/moves.mjs');
  const F = J(`projects/${SOURCES['9:16']}/analysis/faces.json`), dur = TL.frames / FPS;
  const S = { ...MOVES_DEFAULTS, ...J('presets/overhead-explainer/moves.json') };
  const r = planCamera({ tl: TL, fps: FPS, duration: dur, F, S, stressed: W.filter((w) => /^(two|one|three|100%|price|money)/i.test(w.text)).map((w) => ({ s: w.start, e: w.end, text: w.text })) });
  const pun = r.moves.filter((m) => m.kind === 'punch');
  ok('camera: punchMax 2 keeps two punch-ins (the most visible joins), punchLen snaps them back under 1 s', pun.length === 2 && pun.every((m) => m.to - m.from <= 0.9 + 1e-6 && m.scale === 1.15), pun.map((m) => `${m.from}-${m.to} ×${m.scale}`).join(', '));
  const r0 = planCamera({ tl: TL, fps: FPS, duration: dur, F, S: { ...MOVES_DEFAULTS, rules: true } });
  ok('camera: without punchMax / punchLen the rules are unchanged (many punches, to the clip end)', r0.moves.filter((m) => m.kind === 'punch').length > 5 && r0.moves.filter((m) => m.kind === 'punch').some((m) => m.to - m.from > 1.5));
  const { styleGates } = await import('../lib/editorial.mjs');
  const joins = [{ t: 10, level: 'must', score: 1 }, { t: 20, level: 'must', score: 1 }];
  const spec = { slots: [{ cards: [{ id: 'P1-P1', windows: [[10.03, 11.4]] }, { id: 'P1-P2', windows: [[11.4, 11.7]] }] }] };
  const g = styleGates({ joins, spec, G: { gates: true, firstSwitch: 99, minHold: 0.5, sameKindMax: 9, joins: 'must', textOffFace: false, coverage: false } });
  ok('gates: a picture cutting in on a join hides it; a picture cut short by a zoom fails the hold', g.stats.joinsHidden === 1 && g.errors.some((e) => e.check === 'joins' && /20\.00/.test(e.msg)) && g.errors.some((e) => e.check === 'hold' && /P1-P2/.test(e.msg)), g.errors.map((e) => e.msg).join(' | '));
  const g2 = styleGates({ joins, G: { gates: true, firstSwitch: 99, minHold: 0.5, sameKindMax: 9, joins: 'none', textOffFace: false, coverage: false } });
  ok('gates: joins "none" asks for no hidden joins (the other gates still run)', g2.stats.joinsToHide === 0 && !g2.errors.some((e) => e.check === 'joins'));
}

const HEAD = (await import('../lib/head.mjs')).computeHead(J(`projects/${SOURCES['9:16']}/analysis/faces.json`));
console.log(`M31 phrase-picture family: ${N} words, ${JOINS.length} joins in the source cut`);
pureChecks();
await camChecks();
if (!process.argv.includes('--no-styles')) {
  for (const [style, make] of Object.entries(STYLES)) {
    if (ONLY && !ONLY.has(style)) continue;
    const { beats, gfx } = make();
    console.log(`  ${style}: ${beats.filter((b) => b.treatment === 'picture').length} picture beats, ${beats.filter((b) => b.treatment === 'picture').reduce((n, b) => n + b.slot.pictures.length, 0)} pictures`);
    const r = await runStyle({ style, name: `b-${style}`, beats, gfx, ok, moves: true });
    r.head = HEAD;   // the same faces as the copy's (computeHead is pure)
    if (r.audit?.gates) console.log(`      audit gates: joins ${r.audit.gates.joinsHidden}/${r.audit.gates.joinsToHide} · ${r.audit.gates.faceChecked} boxes · ${r.audit.gates.coverage || 'no captions'} · ${r.audit.stats?.moments} moments · speaker ${Math.round((r.audit.stats?.speakerVisible || 0) * 100)} %`);
    styleChecks(style, r);
  }
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
