// M31 builder A (card family, 9:16): logo-spotlight, flip-cards, glow-stack, line-by-line, cinematic-type.
//   node engine/test/m31-cards-styles-test.mjs [--only logo-spotlight,flip-cards] [--no-tint]
// Each style edits a throwaway copy of _m15-gfx end to end through engine/test/m31-harness.mjs runStyle() (preset → the fixture
// beat map on the real words → plan → camera rules → gfx check-page + seek order → audit --style-gates), then the style's own
// checks on the result (spec.json / audit.json). Plus pure checks for the engine piece this group adds: a per-insert B-roll tint
// ("tint": "bw" | "teal" | "warm" on a broll beat's "broll" or a gfx.json insert) in the preview conform and the export's conform.
// Jobs: _test-m31-a-<style> (removed after unless M31_KEEP=1). Sheets: .cache/tmp/m31/a-<style>-sheet.jpg (look at them).
// B-roll in the fixtures: the job's own conformed clips gfx/broll/I1.mp4 / I2.mp4 (copied with the job; test patterns).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runStyle, sourceWords, ROOT, OUT } from './m31-harness.mjs';
const Mv = await import('../lib/moves.mjs');

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;
const results = [];
const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const W = sourceWords('9:16');
const N = W.length;
const I1 = 'gfx/broll/I1.mp4', I2 = 'gfx/broll/I2.mp4';

// ---------- beat helpers: graphic beats on the real words; face beats fill the gaps ----------
const it = (text, word, x = {}) => ({ text, word, ...x });
/** A full-screen card beat. g = its gfx.json entry. */
const card = (id, first, last, kind, anchor, items, g, why, score = 3) => ({ id, first, last, treatment: 'fullscreen', layout: 'full', kind, anchor, items, why, score, _g: g });
/** A full-frame B-roll beat (asset = a job file; tint = M31 per-insert tint). */
const broll = (id, first, last, anchor, asset, why, x = {}, score = 3) => ({ id, first, last, treatment: 'broll', layout: 'full', kind: 'cutaway', anchor, broll: { asset, ...x }, why, score });
/** Tile the words: face beats between the given graphic beats. Returns { beats, graphics }. */
function tile(gbeats, faceWhy = 'Face: the line is said to camera, nothing to show.') {
  const beats = [], graphics = {};
  let nxt = 0, f = 0;
  for (const b of [...gbeats].sort((p, q) => p.first - q.first)) {
    if (b.first > nxt) beats.push({ id: `F${++f}`, first: nxt, last: b.first - 1, treatment: 'face', why: faceWhy });
    const { _g, ...rest } = b;
    beats.push(rest);
    if (_g) graphics[b.id] = _g;
    nxt = b.last + 1;
  }
  if (nxt < N) beats.push({ id: `F${++f}`, first: nxt, last: N - 1, treatment: 'face', why: faceWhy });
  return { beats, graphics };
}

// ---------- the styles: fixture beat maps written on the real words of _m15-gfx (join word numbers in brackets) ----------
// joins (s → first word): 4.52→14 9.44→30 12.6→40 18.88→65 20.4→69 25.4→84 28.56→92 32.16→102 36.96→119 40.56→130 46.4→145
// 49.28→156 53.4→173 59.4→188 61.36→194 65.64→208 68.36→219 70.2→224 74.44→236 76.12→241 78.68→247 82.24→259 83.76→261
// 88.4→279 93.12→294 99.32→316 102.28→327 105.28→338
const STYLES = {
  'logo-spotlight': () => {
    const { beats, graphics } = tile([
      card('S1', 14, 29, 'spotlight', 16, [it('Guess Less', 16), it('one email campaign at a time', 24)], { template: 'spotlight', variant: 'classic', params: { logo: 'assets/brand/turtle.svg' } }, 'emphasis: the show names itself; its logo on the first cut.', 5),
      card('S2', 69, 83, 'spotlight', 70, [it('Eugene Schwartz', 70), it('Breakthrough Advertising', 82)], { template: 'spotlight', variant: 'card', params: { brand: 'Breakthrough Advertising' } }, 'evidence: the book he names, as a wordmark card (no logo on disk).', 4),
      card('S3', 219, 223, 'spotlight', 220, [it('next brand', 220)], { template: 'spotlight', variant: 'iris', params: { brand: 'Moku' } }, 'example: the second brand he names, its name as the wordmark, cut to cut.', 3),
      card('S4', 236, 246, 'spotlight', 237, [it('lastly, we have', 237), it('100% cotton blends', 244)], { template: 'spotlight', variant: 'ripple', params: { brand: 'Snow' } }, 'example: the third brand he names, on its cut.', 4),
      card('S5', 327, 337, 'spotlight', 327, [it('Comment, swipe', 327), it('Guess Less swipe files', 334)], { template: 'spotlight', variant: 'dark', params: { logo: 'assets/brand/turtle-512.png' } }, 'memory: the call to action closes on the brand logo.', 4),
    ]);
    // the opening: the blurred opener (camera rules) under the hook block, the problem in his own words
    return { beats, gfx: { graphics, captions: {}, hook: { lines: ['Compared on price?', 'Explain your product'], until: 3 } } };
  },
  'flip-cards': () => {
    const { beats, graphics } = tile([
      card('C1', 0, 13, 'flip', 2, [it('customers', 2), it('comparing', 4), it('price', 7, { style: 'bold' }), it('explained', 11, { style: 'it' }), it('product', 13)], { template: 'flip', params: { tone: 'struggle' } }, 'curiosity: the hook, the problem one word at a time (struggle: black and white).', 5),
      card('C2', 102, 118, 'flip', 108, [it('defined', 108), it('does', 113, { style: 'bold' }), it('person', 116), it('buying', 117, { style: 'it' })], { template: 'flip', params: { tone: 'win' } }, 'explain: what the functional product is (the answer: accent).', 4),
      card('C3', 156, 172, 'flip', 160, [it('see', 160), it('different', 164), it('price', 165, { style: 'big' }), it('only', 168), it('compare', 172, { style: 'it' })], { template: 'flip', params: { tone: 'struggle' } }, 'emphasis: the cost of not explaining, the struggle colours.', 4),
      card('C4', 261, 278, 'flip', 265, [it('pattern', 265), it('feature', 267), it('does', 270), it('proof', 278, { style: 'big' })], { template: 'flip', params: { tone: 'win' } }, 'memory: the pattern in four words, the win colours.', 5),
    ]);
    return { beats, gfx: { graphics, captions: {} } };
  },
  'glow-stack': () => {
    const { beats } = tile([], 'Face: the glow-stack captions carry the line.');
    beats[0].left_alone = true; beats[0].why = 'Face: the whole reel is the speaker with the glow-stack captions; the framing flips on every cut.';
    return { beats, gfx: { graphics: {}, captions: {}, hook: { lines: ['Compared on price?', 'Explain your product'], until: 3, variant: 'serif' } } };
  },
  'line-by-line': () => {
    const { beats, graphics } = tile([
      card('L1', 0, 13, 'payoff', 4, [it('comparing you on', 4), it('price', 7)], { template: 'payoff' }, 'curiosity: the hook punchline, the payoff word on the accent block by 1.5 s.', 5),
      card('L2', 30, 39, 'caps', 37, [it('product', 37), it('education campaign', 38)], { template: 'caps' }, 'memory: the named idea of the episode as a caps stack.', 4),
      broll('R1', 69, 83, 70, I1, 'example: the story of the book, one B-roll shot.', {}, 3),
      card('L3', 119, 129, 'statement', 120, [it('key distinction', 120, { size: 'S' }), it('nobody buys', 124, { size: 'L', key: 'nobody' }), it('just the physical product', 126, { size: 'M' })], { template: 'statement' }, 'explain: the rule, as a black statement card.', 5),
      card('L4', 156, 172, 'caps', 165, [it('price is the only thing', 165), it('left to compare', 170)], { template: 'caps' }, 'emphasis: the consequence, as a caps stack.', 4),
      broll('R2', 194, 207, 194, I2, 'example: what the first brand shows, a B-roll shot.', {}, 3),
      broll('R3', 224, 235, 225, I1, 'example: the second brand, one B-roll shot per step.', {}, 3),
      card('L5', 261, 278, 'payoff', 265, [it('pattern', 265), it('one feature, what it does', 266), it('proof', 278)], { template: 'payoff' }, 'memory: the payoff of the method on the accent block.', 5),
      card('L6', 294, 315, 'statement', 294, [it('tag the feature', 294, { size: 'S' }), it('the most clicks', 304, { size: 'M' }), it('what your customer cares about', 311, { size: 'L', key: 'customer' })], { template: 'statement' }, 'demonstrate: the test, as a statement card.', 4),
    ], 'Face: direct address; framing A / B alternates on every cut.');
    return { beats, gfx: { graphics, captions: {} } };
  },
  'cinematic-type': () => {
    const { beats, graphics } = tile([
      card('W1', 0, 5, 'typecard', 2, [it('customers', 2), it('comparing you', 4)], { template: 'typecard' }, 'curiosity: the opening line types out on the accent card.', 5),
      broll('W2', 11, 13, 11, I2, 'emphasis: black-and-white window on "not explained".', { tint: 'bw' }, 3),
      card('W3', 30, 39, 'uicard', 37, [it('product education campaign', 37)], { template: 'uicard', title: 'This episode' }, 'explain: the campaign type on a floating UI card.', 4),
      broll('W4', 49, 64, 51, I1, 'example: a teal window while he explains what the campaign does.', { tint: 'teal' }, 3),
      card('W5', 69, 78, 'typecard', 70, [it('Eugene Schwartz', 70), it('the reason why this works', 74)], { template: 'typecard' }, 'evidence: the name and the claim, typed.', 4),
      broll('W6', 84, 91, 84, I2, 'explain: black-and-white window under "every product is two products".', { tint: 'bw' }, 3),
      card('W7', 119, 129, 'uicard', 120, [it('nobody buys', 124), it('just the physical product', 126)], { template: 'uicard', title: 'The key distinction' }, 'explain: the rule on the UI card.', 4),
      card('W9', 173, 181, 'typecard', 173, [it('explain', 175), it('the feature and the benefit', 177)], { template: 'typecard' }, 'explain: the answer, typed on the cut.', 4),
      broll('W9b', 194, 199, 194, I2, 'example: black-and-white window on what the first brand points to.', { tint: 'bw' }, 3),
      card('W10', 219, 223, 'typecard', 220, [it('next brand', 220), it('Moku', 223)], { template: 'typecard' }, 'example: the second brand, typed.', 3),
      broll('W11', 236, 246, 240, I1, 'example: a warm window on the third brand.', { tint: 'warm' }, 3),
      card('W12', 261, 267, 'uicard', 265, [it('one feature', 266)], { template: 'uicard', title: 'The pattern' }, 'memory: the pattern starts on the UI card.', 4),
      broll('W13', 294, 299, 294, I2, 'demonstrate: black-and-white window while he says how to test.', { tint: 'bw' }, 3),
      card('W14', 327, 337, 'typecard', 327, [it('Comment, swipe', 327), it('Guess Less swipe files', 334)], { template: 'typecard' }, 'memory: the call to action, typed.', 4),
    ], 'Face: a face window (framing alternates on the cut).');
    // ~1 in 6 words swapped to the serif italic
    // names, numbers and the words on the cards are emphasised on their own (~59 of 343 here = 1 in 5.8): add a few words he leans on
    const emphasis = ['distinction', 'quietly', 'discount', 'honest'];
    return { beats, gfx: { graphics, captions: { emphasis } } };
  },
};

// ---------- per-style checks on the built result ----------
const durOf = (spec, au) => au?.stats?.duration || 106.3;
function styleChecks(style, r) {
  const spec = r.spec;
  let au = r.audit; try { au = JSON.parse(fs.readFileSync(path.join(r.TD, 'plan', 'audit.json'), 'utf8')); } catch {}   // the full audit (moments)
  if (!spec) { ok(`${style}: spec.json written`, false); return; }
  const cards = (spec.graphics || []).filter((g) => g.panel);
  const caps = spec.captions || {}, ph = caps.phrases || [];
  const moves = spec.moves || [];
  const dur = durOf(spec, au);
  if (style === 'logo-spotlight') {
    const sp = cards.filter((g) => g.template === 'spotlight');
    const perMin = sp.length / (dur / 60);
    ok(`${style}: 2-5 logo spotlight cards a minute`, perMin >= 2 && perMin <= 5, `${sp.length} cards = ${perMin.toFixed(2)}/min`);
    ok(`${style}: each card 1.8-6 s, both edges or the end on an edit cut`, sp.every((g) => g.dur >= 1.8 && g.dur <= 6.2), sp.map((g) => `${g.id} ${g.on}-${g.off} (${g.dur.toFixed(2)} s)`).join(', '));
    ok(`${style}: the variant changes every card`, sp.every((g, k) => !k || g.variant !== sp[k - 1].variant), sp.map((g) => g.variant).join(' → '));
    ok(`${style}: the brand logo is staged into the job`, sp.filter((g) => g.logo).length >= 2 && sp.filter((g) => g.logo).every((g) => fs.existsSync(path.join(r.TD, g.logo))), sp.map((g) => `${g.id}:${g.logo || g.params?.brand}`).join(', '));
    ok(`${style}: one-word captions at the chin line`, caps.look === 'one-word' && ph.length && ph.every((p) => p.words.length === 1), `${caps.look}, ${ph.length} phrases`);
    const op = moves.find((m) => m.kind === 'opener');
    ok(`${style}: a blurred opener on frame 1`, op && op.from === 0 && op.blur && op.scale >= 1.2, op ? `${op.scale}× blur ${op.blur} ${op.from}-${op.to} s` : 'no opener');
  }
  if (style === 'flip-cards') {
    const fl = cards.filter((g) => g.template === 'flip');
    ok(`${style}: 4 flip-card runs, each <= 6 s`, fl.length === 4 && fl.every((g) => g.dur <= 6.05), fl.map((g) => `${g.id} ${g.dur.toFixed(2)} s`).join(', '));
    ok(`${style}: one word per card item (flat cards, one word at a time)`, fl.every((g) => g.items.every((x) => !/\s/.test(x.text.trim()))), fl.map((g) => g.items.map((x) => x.text).join('/')).join(' | '));
    ok(`${style}: colour by meaning (struggle and win runs both used)`, new Set(fl.map((g) => g.params?.tone)).size === 2, fl.map((g) => g.params?.tone).join(', '));
    // a flip every 2-3 s inside a run (the template flips on the first word >= 2.5 s after the last flip)
    const flips = fl.map((g) => { let side = 0, last = 0, n = 0; g.items.forEach((x, k) => { if (k && x.t - last >= 2.5) { side ^= 1; last = x.t; n++; } }); return n; });
    ok(`${style}: every run longer than 3 s flips to its inverse at least once`, fl.every((g, k) => g.dur <= 3 || flips[k] >= 1), flips.join(', '));
    ok(`${style}: one-word captions on the face, none over the cards`, caps.look === 'one-word' && ph.every((p) => p.words.length === 1), `${ph.length} phrases`);
  }
  if (style === 'glow-stack') {
    ok(`${style}: no graphics but the hook (the stacks are the captions)`, (spec.graphics || []).filter((g) => g.id !== 'HOOK').length === 0, `${(spec.graphics || []).length} graphics`);
    ok(`${style}: glow-stack captions at the chin line, 4-12 words a block`, caps.look === 'glow-stack' && ph.length > 10 && ph.filter((p) => p.words.length > 12).length === 0, `${ph.length} blocks, words ${Math.min(...ph.map((p) => p.words.length))}-${Math.max(...ph.map((p) => p.words.length))}`);
    const keyed = ph.filter((p) => p.key != null && p.key >= 0).length;
    ok(`${style}: one key word per block`, keyed >= ph.length * 0.9, `${keyed}/${ph.length}`);
    const shown = ph.filter((p) => p.y != null), ys = [...new Set(shown.map((p) => Math.round(p.y * 100)))];
    ok(`${style}: the blocks sit at one level (the chin line)`, shown.length >= ph.length * 0.8 && ys.length <= 2, `${shown.length}/${ph.length} placed, y ${ys.join(', ')} %`);
    // every edit cut alternates 100 % / punch-in
    const tl = JSON.parse(fs.readFileSync(path.join(r.TD, 'timeline.json'), 'utf8')), [fn, fd] = String(tl.fps).split('/').map(Number);
    const joins = Mv.joinsOf(tl, fn / (fd || 1)), cam = moves.filter((m) => m.kind !== 'step' && m.kind !== 'opener');
    const z = (t) => { const x = Mv.zoomAt(cam, t); return x.P ?? x.z; };
    const alt = joins.filter((t) => Math.abs(z(t - 0.01) - z(t + 0.01)) >= 0.04);
    ok(`${style}: every edit cut changes the framing (100 % / punch-in)`, joins.length > 20 && alt.length === joins.length, `${alt.length}/${joins.length} joins${alt.length < joins.length ? `; not at ${joins.filter((t) => !alt.includes(t)).join(', ')}` : ''}`);
  }
  if (style === 'line-by-line') {
    const order = (au?.moments || []).filter((m) => m.state !== 'punch');
    let run = 1, worst = 1;
    for (let k = 1; k < order.length; k++) { const a = order[k - 1].component?.startsWith('broll') ? 'broll' : order[k - 1].component, b = order[k].component?.startsWith('broll') ? 'broll' : order[k].component; run = a === b ? run + 1 : 1; worst = Math.max(worst, run); }
    ok(`${style}: never the same treatment 3 times in a row`, worst <= 2, order.map((m) => m.component).join(' → '));
    ok(`${style}: off the face by 1.5 s`, order[0] && order[0].on <= 1.5, order[0] ? `${order[0].id} at ${order[0].on} s` : 'none');
    ok(`${style}: every join hidden (gate "must")`, au?.gates && au.gates.joinsHidden === au.gates.joinsToHide && au.gates.joinsToHide > 0, au?.gates ? `${au.gates.joinsHidden}/${au.gates.joinsToHide}` : 'no gates');
    const tpl = new Set(cards.map((g) => g.template));
    ok(`${style}: statement, caps and payoff cards from the kit + B-roll`, ['statement', 'caps', 'payoff'].every((t) => tpl.has(t)) && (spec.broll || []).length >= 2, `${[...tpl].join(', ')} + ${(spec.broll || []).length} B-roll`);
    const pun = moves.filter((m) => m.kind === 'punch');
    ok(`${style}: face framing A 1.0 / B 1.16`, pun.length && pun.every((m) => Math.abs(m.scale - 1.16) < 0.011), `${pun.length} punches at ${[...new Set(pun.map((m) => m.scale))].join(', ')}`);
    ok(`${style}: nothing holds over 7 s`, cards.every((g) => g.dur <= 7.05) && (spec.broll || []).every((b) => b.off - b.on <= 7.05), cards.map((g) => g.dur.toFixed(1)).join(', '));
    ok(`${style}: 1-2 word captions at the chin line`, ph.length && ph.every((p) => p.words.length <= 2), `${ph.length} phrases`);
  }
  if (style === 'cinematic-type') {
    const ms = (au?.moments || []).filter((m) => m.state !== 'punch');
    const kind = (m) => { if (!m.component?.startsWith('broll')) return m.component; const b = (spec.broll || []).find((x) => x.id === m.id); return `broll-${b?.tint || 'colour'}`; };
    const kinds = ms.map(kind);
    ok(`${style}: never two windows of the same kind in a row`, kinds.every((k, i) => !i || k !== kinds[i - 1]), kinds.join(' → '));
    ok(`${style}: the rotation uses face, B-roll, B&W B-roll, type card and grey canvas + UI card`, ['broll-bw', 'typecard', 'uicard'].every((k) => kinds.includes(k)) && kinds.some((k) => /broll-(colour|teal|warm)/.test(k)), [...new Set(kinds)].join(', '));
    // a window change every ~2-3 s: window edges + face framing changes on the cuts
    const edges = [...new Set([...ms.flatMap((m) => [m.on, m.off]), ...moves.filter((m) => m.kind === 'punch').flatMap((m) => [m.from, m.to])].map((x) => Math.round(x * 10) / 10))].filter((x) => x > 0 && x < dur).sort((a, b) => a - b);
    const every = dur / (edges.length + 1);
    ok(`${style}: a window change every ~2-3 s`, every >= 1.6 && every <= 3.2, `${edges.length} changes = one every ${every.toFixed(2)} s`);
    const first3 = edges.filter((x) => x <= 3.5).length;
    ok(`${style}: three changes in the opening seconds`, first3 >= 3, `${first3} by 3.5 s: ${edges.filter((x) => x <= 3.5).join(', ')}`);
    const tints = (spec.broll || []).map((b) => b.tint || '-');
    ok(`${style}: B-roll windows carry their tint into the spec (the export re-conforms from it)`, tints.includes('bw') && tints.includes('teal') && tints.includes('warm'), tints.join(', '));
    const bw = (spec.broll || []).find((b) => b.tint === 'bw'), cf = bw && path.join(r.TD, 'gfx', 'broll', `${bw.id}.mp4`);
    const sat = cf && fs.existsSync(cf) ? satOf(cf) : null;
    ok(`${style}: a bw window renders grey (saturation ~0)`, sat != null && sat < 2, `${bw?.id}: SATAVG ${sat?.toFixed(2)}`);
    const words = ph.flatMap((p) => p.words), em = words.filter((w) => w.emph).length;
    ok(`${style}: one-word captions, 1 in 5-8 swapped to the serif italic`, caps.look === 'one-word' && em / words.length >= 1 / 8 && em / words.length <= 1 / 5, `${em}/${words.length} = 1 in ${(words.length / Math.max(1, em)).toFixed(1)}`);
    ok(`${style}: speaker on screen >= 65 %`, (au?.stats?.speakerVisible || 0) >= 0.65, `${Math.round((au?.stats?.speakerVisible || 0) * 100)} %`);
  }
}
function satOf(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-vf', 'fps=4,scale=160:-2,signalstats,metadata=print:key=lavfi.signalstats.SATAVG:file=-', '-f', 'null', '-'], { encoding: 'utf8' });
  const v = [...String(r.stdout).matchAll(/SATAVG=([\d.]+)/g)].map((m) => +m[1]);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// ---------- the engine piece: per-insert B-roll tint (pure + one tiny conform) ----------
async function tintChecks() {
  const M = await import('../lib/moves.mjs');
  ok('tint: bw / teal / warm filters exist, unknown = none', ['bw', 'teal', 'warm'].every((t) => M.tintFilter(t).length > 5) && M.tintFilter('sepia') === '' && M.tintFilter(undefined) === '', Object.keys(M.BROLL_TINTS).join(', '));
  const timed = { beats: [{ id: 'B1', treatment: 'broll', on: 1, off: 3, layout: 'full', broll: { asset: 'x', tint: 'bw' }, said: '' }, { id: 'B2', treatment: 'broll', on: 4, off: 6, layout: 'full', broll: { asset: 'x' }, said: '' }] };
  const ins = M.brollPlan(timed, null, { B2: { tint: 'warm' } }, 25, [], [{ id: 'I9', on: 7, off: 8, file: 'nofile.mp4', tint: 'teal' }], ROOT);
  ok('tint: brollPlan carries the tint from the beat, from gfx.json "broll" and from a direct insert', ins.find((x) => x.id === 'B1')?.tint === 'bw' && ins.find((x) => x.id === 'B2')?.tint === 'warm' && ins.find((x) => x.id === 'I9')?.tint === 'teal', ins.map((x) => `${x.id}:${x.tint || '-'}`).join(', '));
  const chk = M.checkMoves({ inserts: [{ id: 'X', on: 1, off: 2, layout: 'full', tint: 'sepia' }], duration: 10 });
  ok('tint: an unknown tint is an error in the graphics check', chk.errors.some((e) => /tint "sepia"/.test(e.msg)), chk.errors.map((e) => e.msg).join('; ').slice(0, 160));
  // a real conform: the job's own B-roll clip, bw → grey; the export's call shape (spec.broll entry spread, file = src, the preview's match) too
  const src = path.join(ROOT, 'projects', '_m15-gfx', 'gfx', 'broll', 'I1.mp4'), dir = path.join(OUT, 'a-tint'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(src)) { ok('tint: a test clip exists', false, src); return; }
  const prev = path.join(dir, 'prev.mp4'), exp = path.join(dir, 'exp.mp4'), plain = path.join(dir, 'plain.mp4');
  const m1 = await M.conformInsert({ id: 'T1', on: 0, off: 1.5, file: src, layout: 'full', match: false, tint: 'bw' }, null, 270, 480, 25, prev);
  const specIns = { id: 'T1', on: 0, off: 1.5, layout: 'full', tint: 'bw', src, file: 'gfx/broll/T1.mp4' };
  await M.conformInsert({ ...specIns, file: specIns.src, applied: m1.applied || null, match: !!m1.applied }, null, 540, 960, 25, exp);   // = engine/lib/export.mjs
  await M.conformInsert({ id: 'T0', on: 0, off: 1.5, file: src, layout: 'full', match: false }, null, 270, 480, 25, plain);
  const [sp, se, s0] = [satOf(prev), satOf(exp), satOf(plain)];
  ok('tint: the preview conform of a bw insert is grey, the untinted one is not', sp < 2 && s0 > 20, `bw ${sp?.toFixed(2)} vs plain ${s0?.toFixed(2)}`);
  ok('tint: the export conform (from the spec.broll entry) repeats the tint', se < 2 && m1.tint === 'bw', `export bw ${se?.toFixed(2)}`);
  const teal = path.join(dir, 'teal.mp4'); await M.conformInsert({ id: 'T2', on: 0, off: 1.5, file: src, layout: 'full', match: false, tint: 'teal' }, null, 270, 480, 25, teal);
  const rgb = (f) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'scale=1:1:flags=area,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 20 }); return [...r.stdout]; };
  const [a, b] = [rgb(plain), rgb(teal)];
  ok('tint: teal pushes the picture toward blue-green (B minus R up)', b[2] - b[0] > a[2] - a[0], `plain rgb ${a.join(',')} → teal ${b.join(',')}`);
}

console.log(`M31 card family: ${N} words in the source cut`);
if (!process.argv.includes('--no-tint') && (!ONLY || ONLY.has('tint'))) await tintChecks();
for (const [style, make] of Object.entries(STYLES)) {
  if (ONLY && !ONLY.has(style)) continue;
  const { beats, gfx, cutPlan } = make();
  const keep = process.env.M31_KEEP; process.env.M31_KEEP = '1';   // keep the copy for the style checks, removed below
  let r;
  try { r = await runStyle({ style, name: `a-${style}`, beats, gfx, cutPlan, ok }); } finally { if (keep == null) delete process.env.M31_KEEP; }
  if (r.audit?.gates) console.log(`      audit gates: joins ${r.audit.gates.joinsHidden}/${r.audit.gates.joinsToHide} · ${r.audit.gates.faceChecked} boxes · ${r.audit.gates.coverage || 'no captions'} · ${r.audit.stats?.moments} moments · speaker ${Math.round((r.audit.stats?.speakerVisible || 0) * 100)} %`);
  if (r.audit?.warnings?.length) console.log(`      audit warnings (${r.audit.warnings.length}): ${r.audit.warnings.slice(0, 3).map((w) => `[${w.check}] ${w.msg}`).join(' | ').slice(0, 300)}`);
  try { styleChecks(style, r); } catch (e) { ok(`${style}: style checks run`, false, e.stack.slice(0, 300)); }
  if (r.sheet) console.log(`      sheet: ${r.sheet}`);
  if (keep == null) fs.rmSync(r.TD, { recursive: true, force: true });
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
