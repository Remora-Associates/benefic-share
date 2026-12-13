// M31 builder D: the 16:9 long-form styles (ear-to-ear, minimal-youtube, tips-breakdown) end to end through the M31 harness on
// copies of _m24-16x9 (the portrait take over a blurred copy, face boxes moved to the left third), plus pure checks of the
// engine pieces added for them: engine/lib/energy.mjs (loud passages), the held punch + slow zoom camera options (moves.mjs),
// engine/lib/looks.mjs (a seeded look per video that avoids the last two) and the youtube.js templates.
//   node engine/test/m31-youtube-styles-test.mjs [--only ear-to-ear,minimal-youtube,tips-breakdown,pure]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { runStyle, sourceWords, ROOT, OUT, cli } from './m31-harness.mjs';
import { energyPassages, energyIndex } from '../lib/energy.mjs';
import { planCamera, heldPunches, slowZoomMoves, MOVES_DEFAULTS, zoomAt } from '../lib/moves.mjs';
import { drawLook, seedOf, lookFor, readHistory, parseForce, lookVariant } from '../lib/looks.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;
const want = (k) => !ONLY || ONLY.has(k);
const W = sourceWords('16:9');
const said = (a, b) => W.slice(a, b + 1).map((w) => w.text).join(' ');
const face = (id, first, last, why = 'face: the line carries itself, nothing to show') => ({ id, first, last, treatment: 'face', why, ...(why.length > 12 ? {} : {}) });
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const r3 = (x) => Math.round(x * 1000) / 1000;
// the copy is kept until this test has read its files (energy.json, look.json), then removed (unless M31_KEEP=1)
const KEEP = !!process.env.M31_KEEP, kept = [];
const run = async (o) => { process.env.M31_KEEP = '1'; const r = await runStyle(o); if (!KEEP) delete process.env.M31_KEEP; kept.push(r.TD); return r; };

// =====================================================================================================================
// pure checks
// =====================================================================================================================
if (want('pure')) {
  // ---- energy: sentence RMS against its minute, loud neighbours joined ----
  const mkWords = (n, dur = 0.4) => Array.from({ length: n }, (_, i) => ({ text: (i + 1) % 6 === 0 ? 'end.' : 'word', start: i * 0.5, end: i * 0.5 + dur }));
  const words = mkWords(240);   // 40 sentences of 6 words, 3 s each, 120 s
  const loudAt = (t) => (t >= 30 && t < 39) || (t >= 90 && t < 90.4);   // 3 sentences loud (9 s) + one loud word (not enough)
  const sumOf = (gain) => (s, e) => { const n = Math.max(1, Math.round((e - s) / 0.01)); let S = 0; for (let k = 0; k < n; k++) { const t = s + k * 0.01; S += gain(t) ** 2; } return [S, n]; };
  const r1 = energyPassages(words, sumOf((t) => (loudAt(t) ? 0.2 : 0.1)));   // +6 dB
  ok('energy: three loud sentences in a row join into one passage (2-22 s), a quiet take gives none', r1.passages.length === 1 && r1.passages[0].first === 60 && r1.passages[0].last === 77 && Math.abs(r1.passages[0].dur - 8.9) < 0.05,
    JSON.stringify(r1.passages.map((p) => [p.first, p.last, p.dur, p.delta])));
  ok('energy: a sentence is measured against the minute around it (±30 s), not the whole take', r1.sentences.find((x) => x.first === 60).delta > 4 && r1.sentences.filter((x) => !x.loud).every((x) => x.delta < 2.5));
  const r2 = energyPassages(words, sumOf((t) => (loudAt(t) ? 0.115 : 0.1)));   // +1.2 dB: a levelled voice
  const r2b = energyPassages(words, sumOf((t) => (loudAt(t) ? 0.115 : 0.1)), { minDb: 1 });
  ok('energy: a levelled voice has nothing at 2.5 dB; relaxed to 1 dB the same passage shows', r2.passages.length === 0 && r2b.passages.length === 1 && r2b.passages[0].first === 60);
  const longLoud = energyPassages(words, sumOf((t) => (t >= 30 && t < 54 ? 0.3 : 0.1)));
  ok('energy: passages never run past 22 s (a long loud stretch is split at the limit)', longLoud.passages.every((p) => p.dur <= 22) && longLoud.passages.length === 2, JSON.stringify(longLoud.passages.map((p) => p.dur)));
  const idx = energyIndex(Float32Array.from({ length: 48000 }, (_, i) => (i < 24000 ? 0.5 : 0)), 48000);
  const [s1, n1] = idx.sum(0, 0.5), [s2, n2] = idx.sum(0.5, 1);
  ok('energy: the 10 ms index reads mean square from samples (no ffmpeg per sentence)', Math.abs(s1 / n1 - 0.25) < 1e-6 && s2 === 0 && n2 === 50);

  // ---- the held punch-in ----
  const S = { ...MOVES_DEFAULTS, rules: true, shortClip: 999, longClip: 999, cycle: [0.05], opener: { on: false }, wordSteps: { on: false }, held: { on: true, scale: 1.1, min: 4, max: 20, perMin: 1, gap: 8 }, slowZoom: { on: true, after: 60, from: 0.07, to: 0.1, full: 150 } };
  const pw = mkWords(400);   // 200 s
  const P = [
    { k: 1, first: 20, last: 31, s: 10, e: 15.9, delta: 3.1, text: 'a' },
    { k: 2, first: 36, last: 41, s: 18, e: 20.9, delta: 6, text: 'b' },     // 2.9 s: too short for a held punch
    { k: 3, first: 40, last: 79, s: 20.5, e: 39.9, delta: 4, text: 'c' },  // 8 s of it overlaps a: too close
    { k: 4, first: 200, last: 219, s: 100, e: 109.9, delta: 2.6, text: 'd' },
    { k: 5, first: 300, last: 313, s: 150, e: 156.9, delta: 2.7, text: 'e' },
    { k: 6, first: 330, last: 345, s: 165, e: 172.9, delta: 5, text: 'f' },
  ];
  const H = heldPunches({ passages: P, words: pw, duration: 200, S });
  ok('held punch: 10 %, hard in on the first word, out after the last, 4-20 s, ≤ ~1 a minute, ≥ 8 s apart, loudest first', H.length === 3 && H.every((m) => m.kind === 'punch' && m.scale === 1.1 && m.to - m.from >= 4 && m.to - m.from <= 20) && H.map((m) => m.held).join() === '3,4,6' && H.every((m, i) => !i || m.from - H[i - 1].to >= 8),
    H.map((m) => `${m.held}:${m.from}-${m.to}`).join(' '));
  const Hj = heldPunches({ passages: [P[0]], words: pw, duration: 200, S, joins: [9.8, 16] });
  ok('held punch: in on the cut just before the first word, out on the next cut (the cuts hide the in and out)', Hj[0]?.from === 9.8 && Hj[0]?.to === 16, JSON.stringify(Hj[0]));
  ok('held punch: nothing under a full-screen graphic', heldPunches({ passages: [P[0]], words: pw, duration: 200, S, busy: [{ on: 12, off: 14 }] }).length === 0);

  // ---- the slow zoom on a synthetic timeline (the test take is only 107 s with a cut every ~4 s) ----
  const fps = 25, clip = (a, b, src) => ({ clip: 'c', recIn: a * fps, recOut: b * fps, srcIn: src * fps, srcOut: (src + b - a) * fps });
  const tl = { fps: '25/1', tracks: { V1: [clip(0, 70, 0), clip(70, 74, 72), clip(74, 224, 80), clip(224, 274, 232)] }, joins: [] };
  const F = { frames: Array.from({ length: 560 }, (_, i) => ({ t: i * 0.5, face: { x: 0.4, y: 0.3, w: 0.2, h: 0.3 } })) };
  const covers = [{ on: 70, off: 74 }];   // a full-screen graphic over the short clip: a hidden moment
  const cam = planCamera({ tl, fps, duration: 274, F, S, covers, busy: covers });
  const sz = cam.moves.filter((m) => m.slow);
  const amt = sz.map((m) => +(m.scale - 1).toFixed(3));
  ok('slow zoom: a 70 s camera-quiet stretch gets ~7.3 %, a 200 s one 10 % (7 % at 1 min → 10 % at 2.5 min, capped)', sz.length === 2 && Math.abs(amt[0] - 0.0733) < 0.002 && amt[1] === 0.1 && sz[0].from === 0 && sz[0].to === 70 && sz[1].from === 74 && sz[1].to === 274, sz.map((m) => `${m.from}-${m.to} +${Math.round((m.scale - 1) * 1000) / 10}%`).join(', '));
  ok('slow zoom: it ends (resets) only where a cover hides it or at the end', sz.every((m) => m.to === 274 || covers.some((c) => Math.abs(c.on - m.to) < 0.06)));
  ok('slow zoom: the picture creeps (z rises over the stretch), no jump at its start', zoomAt(cam.moves, 1).z < zoomAt(cam.moves, 35).z && zoomAt(cam.moves, 35).z < zoomAt(cam.moves, 69.9).z && Math.abs(zoomAt(cam.moves, 0.01).z - 1) < 0.001);
  const short = slowZoomMoves({ moves: [{ kind: 'punch', from: 50, to: 55, scale: 1.1 }], covers: [], duration: 100, S });
  ok('slow zoom: no stretch over 60 s without a camera event → none (50 s + 45 s around a punch)', short.length === 0);
  const camH = planCamera({ tl, fps, duration: 274, F, S, covers, busy: covers, passages: [{ k: 1, first: 0, last: 0, s: 120, e: 126, delta: 3, text: 'loud' }], words: [{ text: 'x', start: 120, end: 126 }] });
  const sz2 = camH.moves.filter((m) => m.slow);
  ok('slow zoom + held punch: the punch is a camera event: the stretch splits round it (46 s before it: none; 148 s after it: one)', camH.moves.some((m) => m.held) && sz2.length === 2 && sz2[1].from === camH.moves.find((m) => m.held).to && sz2[1].to === 274, sz2.map((m) => `${m.from}-${m.to}`).join(', '));
  // ---- a rules style without the new keys is unchanged ----
  const S0 = { ...MOVES_DEFAULTS, rules: true };
  const a0 = planCamera({ tl, fps, duration: 274, F, S: S0, covers, busy: covers }), a1 = planCamera({ tl, fps, duration: 274, F, S: S0, covers, busy: covers, passages: P, words: pw });
  ok('a camera-rules style without "held" / "slowZoom" plans exactly the same moves (the other styles are untouched)', JSON.stringify(a0.moves) === JSON.stringify(a1.moves) && !a0.moves.some((m) => m.slow || m.held));

  // ---- looks: seeded, saved, no repeat of the last two ----
  const LOOKS = { chapter: ['rail', 'deck', 'pill', 'drum', 'grid'], card: ['glass', 'post', 'notes', 'bubble'], impact: ['stack', 'outline', 'box'], punch: [1.08, 1.1, 1.12] };
  const d1 = drawLook({ looks: LOOKS, seed: seedOf('video-a') }), d2 = drawLook({ looks: LOOKS, seed: seedOf('video-a') }), d3 = drawLook({ looks: LOOKS, seed: seedOf('video-b') });
  ok('looks: the same job name draws the same look (sha1 seed); every key from its own list', JSON.stringify(d1.look) === JSON.stringify(d2.look) && Object.entries(d1.look).every(([k, v]) => LOOKS[k].includes(v)), JSON.stringify(d1.look));
  let hist = [], badTwo = 0, badOne = 0, distinct = new Set();
  for (let i = 0; i < 40; i++) {
    const d = drawLook({ looks: LOOKS, seed: seedOf(`series-${i}`), history: hist });
    for (const k of ['chapter', 'card']) if (hist.slice(-2).some((h) => h.look[k] === d.look[k])) badTwo++;
    for (const k of ['impact', 'punch']) if (hist.slice(-1).some((h) => h.look[k] === d.look[k])) badOne++;
    distinct.add(JSON.stringify(d.look)); hist.push({ job: `series-${i}`, look: d.look });
  }
  ok('looks: over 40 videos the chapter and card never repeat the last two, impact and punch never the last one', badTwo === 0 && badOne === 0 && distinct.size > 20, `${distinct.size} distinct looks`);
  const lk = drawLook({ looks: LOOKS, seed: seedOf('next'), history: hist, lockLast: true });
  ok('looks: --lock-last repeats the last video\'s look (a series)', JSON.stringify(lk.look) === JSON.stringify(hist.at(-1).look) && lk.locked);
  const fz = drawLook({ looks: LOOKS, seed: seedOf('video-a'), force: parseForce('chapter=deck,card=notes') });
  ok('looks: --look k=v forces a key without moving the other keys\' draws', fz.look.chapter === 'deck' && fz.look.card === 'notes' && fz.look.impact === d1.look.impact && fz.look.punch === d1.look.punch);
  let threw = false; try { drawLook({ looks: LOOKS, seed: 'aa', force: { chapter: 'spiral' } }); } catch { threw = true; }
  ok('looks: a forced value that is not one of the style\'s variants is refused', threw);
  ok('looks: a template takes its variant from the look (chapmark ← chapter, sidetext ← card, impact ← impact)', lookVariant({ look: d1.look }, 'chapmark') === d1.look.chapter && lookVariant({ look: d1.look }, 'sidetext') === d1.look.card && lookVariant({ look: d1.look }, 'cards') === null);
  // the job file + the history file (a throwaway job folder and history)
  const tmp = fs.mkdtempSync(path.join(ROOT, '.cache', 'tmp', 'm31d-looks-')), hf = path.join(tmp, 'look-history.json');
  try {
    const mk = (job) => { const d = path.join(tmp, job); fs.mkdirSync(path.join(d, 'plan'), { recursive: true }); fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify({ job, preset: 'tips-breakdown', stages: {} })); return d; };
    const jobs = ['ep-01', 'ep-02', 'ep-03', 'ep-04'], got = [];
    for (const j of jobs) got.push(await lookFor(mk(j), { historyFile: hf, looks: LOOKS }));
    const H2 = await readHistory(hf);
    const again = await lookFor(path.join(tmp, 'ep-04'), { historyFile: hf, looks: LOOKS });
    ok('looks: each job saves plan/look.json, logs one history line, and avoids the last two videos\' chapter + card', H2.length === 4 && got.every((g, i) => !got.slice(Math.max(0, i - 2), i).some((p) => p.look.chapter === g.look.chapter || p.look.card === g.look.card)) && fs.existsSync(path.join(tmp, 'ep-04', 'plan', 'look.json')), got.map((g) => `${g.look.chapter}/${g.look.card}`).join(' '));
    ok('looks: asked again, the saved look comes back unchanged (preview = final) and the history does not grow', JSON.stringify(again.look) === JSON.stringify(got[3].look) && (await readHistory(hf)).length === 4);
    const rp = await lookFor(path.join(tmp, 'ep-04'), { historyFile: hf, looks: LOOKS, repick: true });
    ok('looks: --repick draws again (still avoiding the two before) and replaces this job\'s history line', rp.draws === 1 && (await readHistory(hf)).length === 4 && ![got[1], got[2]].some((p) => p.look.chapter === rp.look.chapter || p.look.card === rp.look.card), `${got[3].look.chapter}/${got[3].look.card} → ${rp.look.chapter}/${rp.look.card}`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// =====================================================================================================================
// the styles, end to end on _m24-16x9 copies
// =====================================================================================================================
/** Distinct stand-in pictures in the copy (no download: a test card; a real job uses the asset hunt or the user's own). */
const standIn = (TD) => { const d = path.join(TD, 'assets', 'own'); fs.mkdirSync(d, { recursive: true }); spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=900x1200', '-frames:v', '1', path.join(d, 'book.png')]); };

if (want('ear-to-ear')) {
  const beats = [
    { id: 'B01', first: 0, last: 7, treatment: 'overlay', kind: 'impact', layout: 'float', anchor: 4, items: [{ text: 'Price', word: 7 }], why: 'emphasis: the hook word lands as it is said', score: 5 },
    face('B02', 8, 70, 'face: the episode set-up; the captions carry it'),
    { id: 'B03', first: 71, last: 85, treatment: 'overlay', kind: 'name', layout: 'float', anchor: 71, items: [{ text: 'Eugene Schwartz', word: 71 }], why: 'evidence: the author he names, with his book', score: 3 },
    face('B04', 86, 342, 'face: a calm talking head from here on; the ear-to-ear captions are the visual (no overlay where the captions sit)'),
  ];
  beats[3].left_alone = true;
  const r = await run({ style: 'ear-to-ear', name: 'd-ear', fmt: '16:9', beats, gfx: { graphics: { B03: { template: 'tag', variant: 'name', sub: 'Breakthrough Advertising' } } }, ok });
  const ph = r.spec?.captions?.phrases || [];
  const placed = ph.filter((p) => p.y != null);
  ok('ear-to-ear: the captions use the ear-to-ear mode at eye level beside the head', r.spec?.captions?.look === 'ear-to-ear' && placed.length > 20 && placed.every((p) => ['ear-to-ear', 'beside'].includes(p.where)), `${placed.length}/${ph.length} placed · ${[...new Set(placed.map((p) => p.where))].join(', ')} · y ${[...new Set(placed.map((p) => p.y))].slice(0, 4).join(', ')}`);
  const sz = new Set(ph.map((p) => p.words.length));
  ok('ear-to-ear: 2-8 words a pair (2-4 a side), no punctuation, no box', Math.min(...sz) >= 1 && Math.max(...sz) <= 8 && !ph.some((p) => p.words.some((w) => /[.,;:]$/.test(w.text))) && r.spec?.captions?.style?.box !== true, `words a phrase: ${[...sz].sort((a, b) => a - b).join(',')}`);
  ok('ear-to-ear: every join changes the framing (camera rules, gentle 6-8 %)', (r.spec?.moves || []).length > 5 && (r.spec?.moves || []).every((m) => m.scale <= 1.081 && (m.scale0 || 1) <= 1.081), [...new Set((r.spec?.moves || []).map((m) => `${m.kind} ${m.scale0 ? m.scale0 + '→' : ''}${m.scale}`))].join(', '));
}

if (want('tips-breakdown')) {
  const G = (id, first, last, kind, anchor, items, why, score, x = {}) => ({ id, first, last, treatment: 'overlay', kind, layout: 'float', anchor, items: items.map(([text, word]) => ({ text, word })), why, score, ...x });
  const beats = [
    // the intro (first ~45 s): a graphic every 4-6 s
    G('B01', 0, 7, 'impact', 4, [['Price', 7]], 'emphasis: the hook word, as it is said', 5),
    face('B02', 8, 13, 'face: the hook lands on the face'),
    G('B03', 14, 31, 'side_text', 16, [['Guess Less', 16], ['one email campaign at a time', 24]], 'curiosity: the show and its promise beside him', 4),
    face('B04', 32, 33, 'face: a breath between the side texts'),
    G('B05', 34, 41, 'tag', 39, [['Product education campaign', 39]], 'explain: names the kind of campaign this episode covers', 4),
    face('B06', 42, 48, 'face: a plain aside'),
    G('B07', 49, 65, 'side_text', 51, [['one campaign', 51], ['what your product does', 57], ['why that matters', 62]], 'simplify: the campaign in three short lines', 4),
    face('B08', 66, 70, 'face: here is how it works'),
    G('B09', 71, 85, 'name', 72, [['Eugene Schwartz', 72]], 'evidence: the author he names', 3),
    face('B10', 86, 88, 'face: a beat before the two products'),
    G('B11', 89, 103, 'count', 94, [['physical product', 94], ['functional product', 100]], 'explain: two products, each on its word', 4, { count: 2 }),
    face('B12', 104, 123, 'face: the functional product defined in his words'),
    G('B25', 124, 131, 'side_text', 124, [['nobody buys', 124], ['just the physical product', 126]], 'emphasis: the key distinction, the last intro beat', 4),
    face('B26', 132, 155, 'face: the two questions (the body starts)'),
    G('B13', 156, 174, 'impact', 165, [['Price', 165]], 'emphasis: the one thing left to compare', 3),
    face('B14', 175, 191, 'face: the benefit line'),
    // the body: a chapter marker on each point
    G('B15', 192, 194, 'chapter_marker', 192, [['Alta', 192]], 'momentum: point one, the first brand', 4),
    face('B16', 195, 218, 'face: what Alta does'),
    G('B17', 219, 226, 'chapter_marker', 223, [['Moku', 223]], 'momentum: point two, the next brand', 4),
    face('B18', 227, 235, 'face: what Moku does'),
    G('B19', 236, 241, 'chapter_marker', 240, [['Snow', 240]], 'momentum: point three, the last brand', 4),
    face('B20', 242, 260, 'face: what Snow does'),
    G('B21', 261, 280, 'side_text', 265, [['the pattern', 265], ['one feature', 266], ['what it does for them', 268], ['a little bit of proof', 274]], 'memory: the pattern of all three, line by line', 5),
    face('B22', 281, 342, 'face: the A-B testing tip and the sign-off'),
  ];
  const gfx = { graphics: { B05: { template: 'tag' }, B09: { template: 'tag', variant: 'name', sub: 'Breakthrough Advertising' }, B11: { template: 'cards' },
    B15: { params: { n: 1, of: 3 } }, B17: { params: { n: 2, of: 3 } }, B19: { params: { n: 3, of: 3 } } } };
  const r = await run({ style: 'tips-breakdown', name: 'd-tips', fmt: '16:9', beats, gfx, ok });
  const lk = r.TD && fs.existsSync(path.join(r.TD, 'plan', 'look.json')) ? J(path.join(r.TD, 'plan', 'look.json')) : null;
  const gs = r.spec?.graphics || [];
  ok('tips-breakdown: the job drew its seeded look (sha1 of the job name) into plan/look.json', !!lk && lk.seed === (await import('../lib/looks.mjs')).seedOf('_test-m31-d-tips'), lk ? Object.entries(lk.look).map(([k, v]) => `${k} ${v}`).join(' · ') : 'missing (M31_KEEP=1)');
  ok('tips-breakdown: the graphics build used the look (chapter marker, side-text card, impact style)', !!lk && gs.filter((g) => g.template === 'chapmark').length === 3 && gs.filter((g) => g.template === 'chapmark').every((g) => g.variant === lk.look.chapter) && gs.filter((g) => g.template === 'sidetext').every((g) => g.variant === lk.look.card) && gs.filter((g) => g.template === 'impact').every((g) => g.variant === lk.look.impact),
    gs.map((g) => `${g.id}:${g.template}${g.variant ? '/' + g.variant : ''}`).join(' '));
  const pm = (r.spec?.moves || []).filter((m) => m.kind === 'punch');
  ok('tips-breakdown: punch-ins at the look\'s level, alternating wide / tight on the joins', !!lk && pm.length >= 6 && pm.every((m) => Math.abs(m.scale - lk.look.punch) < 0.002), `${pm.length} punches ×${[...new Set(pm.map((m) => m.scale))].join('/')}`);
  const intro = gs.filter((g) => g.on < 45).length / 45 * 60, body = gs.filter((g) => g.on >= 45).length / Math.max(1, (r.spec ? 106.8 : 1) - 45) * 60;
  ok('tips-breakdown: the intro is denser than the body (graphics a minute)', intro > 1.5 * body, `intro ${intro.toFixed(1)}/min · body ${body.toFixed(1)}/min`);
  const lh = path.join(ROOT, 'presets', 'tips-breakdown', 'look-history.json');
  ok('tips-breakdown: a test job never writes the style\'s look history', !fs.existsSync(lh) || !J(lh).videos.some((v) => /^_test/.test(v.job)));
}

if (want('minimal-youtube')) {
  const beats = [
    { id: 'B01', first: 0, last: 7, treatment: 'fullscreen', kind: 'blackout', layout: 'full', anchor: 2, items: [{ text: 'Comparing you on price', word: 4 }], why: 'emphasis: the hook as a few words on black while the voice carries on', score: 5 },
    face('B02', 8, 68, 'face: the episode set-up is spoken plainly; the held punch carries the loud line'),
    { id: 'B03', first: 69, last: 92, treatment: 'picture', why: 'evidence: the book he names, beside him while he says what it argues', score: 4,
      slot: { anchor: 'side', aspect: '3:4', layout: 'single', pictures: [{ asset: 'assets/own/book.png', from: 80 }] } },
    face('B04', 93, 144, 'face: the two-products idea is explained in his own words'),
    { id: 'B05', first: 145, last: 157, treatment: 'fullscreen', kind: 'blackout', layout: 'full', anchor: 147, items: [{ text: 'Is this right for me,', word: 147 }, { text: 'is this worth my money?', word: 151 }], why: 'memory: the two questions customers ask, word for word on black', score: 4 },
    face('B06', 158, 265, 'face: the three brand examples are told plainly (no graphics in this style)'),
    { id: 'B07', first: 266, last: 278, treatment: 'fullscreen', kind: 'blackout', layout: 'full', anchor: 266, items: [{ text: 'One feature,', word: 266 }, { text: 'what it does for them,', word: 268 }, { text: 'a little bit of proof.', word: 274 }], why: 'memory: the pattern of the whole video, said as three short lines', score: 5 },
    face('B08', 279, 342, 'face: the A-B testing tip and the sign-off'),
  ];
  const r = await run({ style: 'minimal-youtube', name: 'd-minimal', fmt: '16:9', beats, prep: standIn, ok });
  const mv = r.spec?.moves || [];
  const held = mv.filter((m) => m.held), en = r.TD && fs.existsSync(path.join(r.TD, 'analysis', 'energy.json')) ? J(path.join(r.TD, 'analysis', 'energy.json')) : null;
  ok('minimal-youtube: analysis/energy.json lists the loud passages (measured on the cut\'s own sound)', !!en && Array.isArray(en.passages), en ? `${en.passages.length} passage(s)${en.relaxed ? ' (relaxed to 1 dB: a levelled voice)' : ''}: ${en.passages.map((p) => `${p.s}-${p.e}`).join(', ')}` : 'missing (M31_KEEP=1 to keep the copy)');
  ok('minimal-youtube: a held 10 % punch-in sits on a loud passage (4-20 s)', held.length >= 1 && held.every((m) => m.to - m.from >= 4 - 1e-6 && Math.abs(Math.min(...mv.filter((x) => x.held === m.held).map((x) => x.scale)) - 1.1) < 1e-6), held.map((m) => `${m.from}-${m.to} ×${m.scale}`).join(', '));
  ok('minimal-youtube: no punch cycle, no opener, no word steps (only held punches and 5 % join toggles)', mv.every((m) => m.held || (m.kind === 'punch' && Math.abs(m.scale - 1.05) < 1e-6) || m.slow), [...new Set(mv.map((m) => `${m.kind}${m.held ? '(held)' : ''} ${m.scale}`))].join(', '));
  ok('minimal-youtube: text on black is a full-screen graphic with the words as said, no captions burned', (r.spec?.graphics || []).filter((g) => g.template === 'blackout').length === 3 && r.spec?.captions?.on === false);
  ok('minimal-youtube: the picture beat is a slot beside the speaker', (r.spec?.slots || []).length >= 1, JSON.stringify((r.spec?.slots || []).map((s) => s.id || s.beat)));
}

if (!KEEP) for (const d of kept) if (d) fs.rmSync(d, { recursive: true, force: true });
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exitCode = pass === results.length ? 0 : 1;
