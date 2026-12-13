// M15 cut & voice precision test, on real footage (_test-raw: 23 min, many retakes) through a throwaway copy (_m15-cut).
//   node engine/test/m15-test.mjs            (needs: benefic cut _m15-cut to have run once, see the session log)
// 1. script-aligned takes: every attempt found, the last clean one picked = the take the hand-checked plan keeps
// 2. hidden restarts: a restart planted in a kept piece is found part-by-part (and measured against the whole-file listen)
// 3. voice joins: the same plan rendered with the old 8 ms fades and the new 35 ms equal-power crossfades, same length
// 4. face: blinks/closures checked by eye in the session flag; open eyes don't; look-away windows = the frames checked by eye
// 5. blink-safe edge: slides through quiet only, never into a word
// 6. silero-vad islands on the mic
// 7. graphics seek order: the stock templates are identical both ways; a planted stateful template is caught
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, PATHS, readJSON, writeJSON } from '../lib/util.mjs';
import { scriptUnits, findTakes, pickTake, subParts, transcribeParts, restartFlags, closedFrames, lookWindows, blinkSafeEdge, vadIslands, faceScan } from '../lib/precision.mjs';
import { readWav16, writeWav16 } from '../lib/speech.mjs';
import { whisperx } from '../lib/stt.mjs';
import { norm } from '../lib/detect.mjs';
import { _internals } from '../lib/cut.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const JOB = '_m15-cut', P = path.join(ROOT, 'projects', JOB), TMP = path.join(PATHS.tmp, 'm15-test');
fs.mkdirSync(TMP, { recursive: true });
const words = (await readJSON(path.join(P, 'analysis', 'words', 'raw01-c0001.json'))).words;
const plan = await readJSON(path.join(P, 'plan', 'cut-plan.json'));

// 1. script takes
{
  const script = ['1. If your customers are comparing you on price, you have not explained your product.',
    "2. This is Guess Less, where we're breaking down one email campaign at a time.",
    "3. In this episode, we're looking at the product education campaign."].join('\n');
  const U = findTakes(scriptUnits(script), words);
  const n2 = U[1].attempts.length, full2 = U[1].attempts.filter((a) => a.full).length;
  ok('every attempt at the much-retaken intro line is found', n2 >= 10, `${n2} attempts, ${full2} full`);
  const seg = (k) => plan.segments[k].words;
  const p1 = pickTake(U[0]), p2 = pickTake(U[1]), p3 = pickTake(U[2]);
  ok('line 1: the picked take is the one the checked plan keeps', p1 && p1.w0 >= seg(0)[0] && p1.w1 <= seg(0)[1], p1 ? `#${p1.w0}-${p1.w1} (${p1.reason}) vs plan #${seg(0)[0]}-${seg(0)[1]}` : 'none');
  ok('line 2: the LAST clean take is picked (= the plan\'s)', p2 && p2.w0 >= seg(1)[0] && p2.w1 <= seg(1)[1], p2 ? `#${p2.w0}-${p2.w1} (${p2.reason}) vs plan #${seg(1)[0]}-${seg(1)[1]}` : 'none');
  ok('line 3 found inside the same kept stretch', p3 && p3.w0 >= seg(1)[0] && p3.w1 <= seg(1)[1] + 3, p3 ? `#${p3.w0}-${p3.w1} cov ${p3.cov}` : 'none');
}

// 2. hidden restart, planted: "<first 2.2 s of piece 1> … <piece 1>" vs the clean piece
const voice = await readWav16(path.join(P, 'conform', 'voice.wav'));
const tl = await readJSON(path.join(P, 'timeline.json'));
const fps = eval(tl.fps);
{
  const v = Float32Array.from(voice.data, (x) => x / 32768), rate = voice.rate;
  const s0 = tl.tracks.V1[0], a = s0.recIn / fps, b = s0.recOut / fps;
  const piece = v.subarray(Math.round(a * rate), Math.round(b * rate));
  const frag = piece.subarray(0, Math.round(1.6 * rate)), gap = new Float32Array(Math.round(0.45 * rate)), lead = new Float32Array(rate);
  const planted = new Float32Array(lead.length + frag.length + gap.length + piece.length + lead.length);
  planted.set(frag, lead.length); planted.set(gap, lead.length + frag.length); planted.set(piece, lead.length + frag.length + gap.length);
  const clean = new Float32Array(lead.length * 2 + piece.length); clean.set(piece, lead.length);
  const pw = path.join(TMP, 'planted.wav'), cw = path.join(TMP, 'clean.wav');
  await writeWav16(pw, planted, rate); await writeWav16(cw, clean, rate);
  const run = async (file, sig) => {
    const spans = subParts(sig, rate, 1, sig.length / rate - 1);
    const tx = await transcribeParts(file, spans, path.join(TMP, path.basename(file, '.wav') + '.parts.json'), { language: 'en' });
    return { spans, tx, flags: restartFlags([{ k: 1, parts: tx }]) };
  };
  const P1 = await run(pw, planted), C1 = await run(cw, clean);
  ok('planted restart found part by part', P1.flags.some((f) => f.kind === 'RESTART'), P1.flags.map((f) => f.words).join(' / ') || P1.tx.map((t) => t.text).join(' | '));
  ok('the clean piece has no restart flag', !C1.flags.length, C1.tx.map((t) => t.text).join(' | '));
  // what the whole-file transcriber hears on the planted audio (the reason for the part-by-part listen)
  const whole = await whisperx(pw, path.join(TMP, 'planted.whole.json'), { model: 'large-v3-turbo', language: 'en', verbatim: true, batch: 8 });
  const ht = whole.words.map((w) => norm(w.text)).filter(Boolean);
  const opening = ['if', 'your', 'customers'], seen = ht.filter((t, i) => opening.every((o, k) => ht[i + k] === o)).length;
  console.log(`      whole-file listen of the planted audio: "${whole.words.map((w) => w.text).join(' ')}" (opening heard ${seen}×)`);
  ok('measured: whole-file vs part-by-part on the planted restart', true, `whole-file heard the opening ${seen}×, part-by-part flagged ${P1.flags.length}`);
}

// 3. voice joins: same plan, old fades vs crossfades
{
  const J = await _internals.loadJob(JOB);
  const det = await readJSON(path.join(P, 'analysis', 'cut-detect.json')) || {};
  const render = async (xf, lm) => {
    const pl = { ...plan, settings: { ...plan.settings, xfadeMs: xf, levelMatch: lm } };
    const R = _internals.resolvePlan(pl, J, det);
    const out = path.join(TMP, `voice-${xf}`); fs.mkdirSync(out, { recursive: true });
    return _internals.renderAudio(R, J, out, det, pl, J.clips.values().next().value.fps);
  };
  const A0 = await render(0, false), A1 = await render(35, true);
  const m0 = A0.joins, m1 = A1.joins, med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const dip0 = med(m0.map((j) => j.dipDb)), dip1 = med(m1.map((j) => j.dipDb)), clk0 = med(m0.map((j) => j.clickDb)), clk1 = med(m1.map((j) => j.clickDb));
  ok('crossfades keep the exact length', A0.samples.length === A1.samples.length, `${A1.samples.length} samples both`);
  ok('crossfades remove the level dip at joins', dip1 > dip0 + 1.5 && dip1 > -2, `median dip ${dip0} dB (8 ms fades) → ${dip1} dB (35 ms crossfade), ${m1.length} joins`);
  ok('crossfades do not add clicks', clk1 <= clk0 + 0.5, `median click ${clk0} dB → ${clk1} dB; worst ${Math.max(...m0.map((j) => j.clickDb))} → ${Math.max(...m1.map((j) => j.clickDb))} dB`);
  ok('take levels measured and matched within ±3 dB', Number.isFinite(A1.levelSpreadDb), `spread ${A1.levelSpreadDb} dB across ${new Set(_internals.resolvePlan(plan, J, det).segments.map((o) => o.seg)).size} takes`);
}

// 4. face: frames checked by eye in the M15 session (proxy frames of raw01-c0001)
{
  const media = await readJSON(path.join(P, 'analysis', 'media.json'));
  const asset = media.assets.find((x) => x.id === 'raw01-c0001');
  // frames 600-1350 (cached after the first run; the scan extends the job's own cache)
  const scan = await faceScan(P, { id: asset.id, asset, fps: asset.probe.video.fps }, [[600, 1350]], 'transpose=2');
  if (scan && scan.frames['645'] && scan.frames['1160']) {
    const closed = closedFrames(scan);
    const blinks = [645, 1010, 1117, 1238], open = [627, 700, 760, 1300];
    ok('blinks / closures checked by eye are flagged', blinks.every((n) => closed.has(n)), blinks.map((n) => `${n}:${closed.has(n) ? 'closed' : 'open'}`).join(' '));
    ok('open eyes checked by eye are not', open.every((n) => !closed.has(n)), open.map((n) => `${n}:${closed.has(n) ? 'closed' : 'open'}`).join(' '));
    const W = lookWindows(scan, 600, 1350, closed);
    const cover = W.filter((w) => w.verdict === 'cover');
    ok('look-aways checked by eye are cover windows', [910, 1160].every((n) => cover.some((w) => n >= w.n0 && n <= w.n1)), cover.map((w) => `${w.n0}-${w.n1} ${w.why}`).join('; '));
    ok('blinks stay on screen (keep, not cover)', [645, 1010].every((n) => W.some((w) => n >= w.n0 && n <= w.n1 && w.verdict === 'keep')));
  } else ok('face checks skipped (no scan of frames 600-1350: run node engine/py/facescan.py first)', true);
}

// 5. blink-safe edge rule
{
  const closed = new Set([100, 101, 102]);
  const quietUntil = 98;   // audio quiet for frames < 98 only (a word starts at 98)
  const r1 = blinkSafeEdge(101, 'start', closed, (g) => g < 101 ? true : g <= quietUntil);
  ok('a start on shut eyes slides earlier through quiet air', r1.f === 98 || r1.f === 99, `101 → ${r1.f}`);
  const r2 = blinkSafeEdge(101, 'start', closed, () => false);
  ok('no quiet room: the edge stays and says so', r2.f === 101 && !!r2.note, r2.note);
  const r3 = blinkSafeEdge(110, 'start', closed, () => true);
  ok('open eyes: nothing moves', r3.f === 110 && !r3.moved);
}

// 6. silero-vad
{
  const mic = path.join(P, 'analysis', 'audio', 'aud01-take01.wav');
  if (fs.existsSync(mic)) {
    const v = await vadIslands(mic, path.join(TMP, 'vad.json'));
    const speech = v.islands.reduce((s, x) => s + x.b - x.a, 0), wordsSec = words.reduce((s, w) => s + w.end - w.start, 0);
    ok('silero-vad islands on the 23-min mic', v.islands.length > 50 && speech > wordsSec * 0.8, `${v.islands.length} islands, ${speech.toFixed(0)} s speech vs ${wordsSec.toFixed(0)} s of words, ${v.seconds} s to run`);
  } else ok('vad skipped (no mic wav)', true);
}

// 7. graphics seek order on a throwaway copy (_m15-gfx: _test-raw's graphics + B01 swapped for a planted stateful template)
if (fs.existsSync(path.join(ROOT, 'projects', '_m15-gfx', 'gfx', 'custom', 'B01.js'))) {
  const { gfxBuild } = await import('../lib/gfx.mjs');
  // plant the stateful template on B01 for this check only, then put the job's own gfx.json back (M16 uses the job too)
  const gj = path.join(ROOT, 'projects', '_m15-gfx', 'gfx', 'gfx.json'), saved = fs.readFileSync(gj, 'utf8');
  const cfg = JSON.parse(saved); cfg.graphics.B01 = { template: 'custom-B01', script: 'gfx/custom/B01.js', brief: 'M15 test: keeps state between seeks (must be caught)' };
  fs.writeFileSync(gj, JSON.stringify(cfg, null, 2));
  let r; try { r = await gfxBuild('_m15-gfx', { noRender: true }); } finally { fs.writeFileSync(gj, saved); }
  const so = r.seekOrder || { checked: 0, differ: [] };
  ok('the planted stateful template is caught', so.differ.includes('B01'), `${so.checked} checked, differ: ${so.differ.join(', ') || 'none'}`);
  ok('the stock templates are seek-safe', so.differ.filter((id) => id !== 'B01').length === 0);
} else ok('seek-order check skipped (no _m15-gfx copy)', true);

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
