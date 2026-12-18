// Music beat grid: tempo, first downbeat, bars, bar loudness, drops, confidence; M51 onsets + a librosa finder behind a setting.
// Port of Motion-Graphic-AI-Employee scripts/beats.mjs (flux onsets on full + low band, comb-filter tempo search,
// downbeat = the beat position with the most kick energy, drops = bars 3 dB+ louder than the two before).
import fs from 'node:fs';
import path from 'node:path';
import { decodeMono } from './audio.mjs';
import { ROOT, FFMPEG, BeneficError, run, exists, log } from './util.mjs';

const SR = 22050, HOP = 256;

/** The JS finder (constant tempo). Kept as the fallback when the librosa venv is missing, and for fields it wins (M51). */
export async function beatGridJs(file, { min = 70, max = 190 } = {}) {
  const t0 = Date.now();
  const x = await decodeMono(file, SR);
  const n = x.length, duration = n / SR;
  const frames = Math.floor(n / HOP);
  const eFull = new Float32Array(frames), eLow = new Float32Array(frames);
  const a = Math.exp((-2 * Math.PI * 150) / SR); let y = 0;
  for (let f = 0; f < frames; f++) {
    let s = 0, sl = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) { s += x[i] * x[i]; y = (1 - a) * x[i] + a * y; sl += y * y; }
    eFull[f] = Math.log(1e-9 + s); eLow[f] = Math.log(1e-9 + sl);
  }
  const flux = (e) => {
    const o = new Float32Array(e.length);
    for (let i = 1; i < e.length; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
    let mean = 0; for (const v of o) mean += v; mean /= o.length || 1;
    for (let i = 0; i < o.length; i++) o[i] = Math.max(0, o[i] - mean);
    return o;
  };
  const onset = flux(eFull), onsetLow = flux(eLow), fps = SR / HOP;
  const valAt = (arr, t) => { const i = Math.floor(t), fr = t - i; return i + 1 < arr.length ? arr[i] * (1 - fr) + arr[i + 1] * fr : 0; };
  const comb = (period, phase) => { let s = 0; for (let t = phase; t < onset.length; t += period) s += valAt(onset, t) + 0.5 * valAt(onsetLow, t); return s; };
  const bestPhase = (period) => { let b = { s: -1, p: 0 }; for (let p = 0; p < period; p += 0.5) { const s = comb(period, p); if (s > b.s) b = { s, p }; } return b; };
  let best = { bpm: 0, s: -1, phase: 0 };
  for (let bpm = min; bpm <= max; bpm += 0.5) {
    const period = (60 / bpm) * fps, { s, p } = bestPhase(period);
    const score = (s / (onset.length / period)) * (1 + 0.15 * (comb(period / 2, p) / (comb(period, p) || 1) - 1));
    if (score > best.s) best = { bpm, s: score, phase: p };
  }
  // refine to 0.05 BPM around the winner
  for (let bpm = best.bpm - 0.5; bpm <= best.bpm + 0.5; bpm += 0.05) {
    const period = (60 / bpm) * fps, { s, p } = bestPhase(period);
    const score = (s / (onset.length / period)) * (1 + 0.15 * (comb(period / 2, p) / (comb(period, p) || 1) - 1));
    if (score > best.s) best = { bpm: +bpm.toFixed(2), s: score, phase: p };
  }
  const period = (60 / best.bpm) * fps, beatSec = 60 / best.bpm;
  let phaseSec = best.phase / fps;
  while (phaseSec - beatSec >= -0.03) phaseSec -= beatSec;   // the onset detector can't see a hit on the very first frame
  phaseSec = Math.max(0, phaseSec);
  const kickAt = [0, 0, 0, 0];
  for (let k = 0, t = best.phase; t < onset.length; k++, t += period) kickAt[k % 4] += valAt(onsetLow, t);
  let firstDownbeat = best.phase / fps + kickAt.indexOf(Math.max(...kickAt)) * beatSec;
  while (firstDownbeat - 4 * beatSec >= -0.03) firstDownbeat -= 4 * beatSec;
  firstDownbeat = Math.max(0, firstDownbeat);
  const bars = [];
  for (let t = firstDownbeat; t + beatSec * 4 <= duration + 1e-6; t += beatSec * 4) bars.push(+t.toFixed(4));
  const barEnergy = bars.map((t) => {
    const i0 = Math.floor(t * SR), i1 = Math.min(n, Math.floor((t + beatSec * 4) * SR)); let s = 0;
    for (let i = i0; i < i1; i++) s += x[i] * x[i];
    return +(10 * Math.log10(1e-9 + s / Math.max(1, i1 - i0))).toFixed(1);
  });
  const drops = [];
  for (let i = 1; i < barEnergy.length; i++) { const prev = Math.max(...barEnergy.slice(Math.max(0, i - 2), i)); if (barEnergy[i] - prev >= 3) drops.push(i); }
  let on = 0, off = 0;
  for (let t = best.phase; t + period / 4 < onset.length; t += period) { on += valAt(onset, t) + valAt(onsetLow, t); off += valAt(onset, t + period / 4) + valAt(onsetLow, t + period / 4); }
  const confidence = +Math.min(99, on / Math.max(1e-9, off)).toFixed(2);   // >1.5 = a solid lock
  const beats = []; for (let t = phaseSec; t < duration; t += beatSec) beats.push(+t.toFixed(4));
  const { onsets, ref } = pickOnsets(onset, fps);
  const beatStrength = beats.map((t) => +Math.min(1, valAt(onset, t * fps) / ref).toFixed(3));
  return { duration: +duration.toFixed(2), bpm: best.bpm, beat: +beatSec.toFixed(5), firstDownbeat: +firstDownbeat.toFixed(4), confidence, solid: confidence >= 1.5, beats, bars, barEnergy, drops,
    onsets, beatStrength, finder: 'js', ms: Date.now() - t0 };
}

// ---------- M51: onsets for the JS finder (own code) ----------
/** Peaks of an onset curve: local max over ±50 ms, above the local mean + 1.5 × local spread (1 s window), 50 ms apart.
 *  s = strength 0..1 against the track's 99th-percentile onset (same scale as the librosa finder). */
export function pickOnsets(curve, fps) {
  const n = curve.length, sorted = Float32Array.from(curve).sort();
  const ref = sorted[Math.min(n - 1, Math.floor(n * 0.99))] || 1e-9;
  const w = Math.max(1, Math.round(fps * 0.5)), near = Math.max(1, Math.round(fps * 0.05)), out = [];
  let last = -1e9;
  for (let i = 1; i < n - 1; i++) {
    const v = curve[i]; if (v <= 0) continue;
    let isMax = true; for (let k = Math.max(0, i - near); k <= Math.min(n - 1, i + near); k++) if (curve[k] > v) { isMax = false; break; }
    if (!isMax) continue;
    let m = 0, m2 = 0, c = 0; for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) { m += curve[k]; m2 += curve[k] * curve[k]; c++; }
    m /= c; const sd = Math.sqrt(Math.max(0, m2 / c - m * m));
    if (v < m + 1.5 * sd || v < 0.05 * ref) continue;
    if ((i - last) / fps < 0.05) continue;
    out.push({ t: +(i / fps).toFixed(4), s: +Math.min(1, v / ref).toFixed(3) }); last = i;
  }
  return { onsets: out, ref };
}

// ---------- M51: the librosa finder (engine/py/beats.py in its own venv) and the setting ----------
export const AUDIO_PY = process.env.BENEFIC_AUDIO_PYTHON || path.join(ROOT, 'engine', 'py', '.venv-audio', 'Scripts', 'python.exe');
const BEATS_PY = path.join(ROOT, 'engine', 'py', 'beats.py');

export async function beatGridLibrosa(file) {
  if (!exists(AUDIO_PY)) throw new BeneficError('librosa is not installed (engine/py/.venv-audio)', 'See docs/COMMANDS.md "## beats" (install), or set profile.json "beats": {"finder": "js"}');
  const t0 = Date.now();
  const r = await run(AUDIO_PY, [BEATS_PY, file, '--ffmpeg', FFMPEG]);
  if (r.code !== 0) throw new BeneficError(`librosa beat finder failed (exit ${r.code}): ${String(r.stderr).trim().split(/\r?\n/).slice(-2).join(' | ')}`, 'Run it by hand: engine\\py\\.venv-audio\\Scripts\\python.exe engine\\py\\beats.py <track>');
  const g = JSON.parse(r.stdout);
  return { ...g, ms: Date.now() - t0 };
}

/** Which finder gives each field. M51 measured both (docs/03-ROADMAP.md "M51 result"); profile.json "beats" overrides. */
export const BEAT_FIELDS = { tempo: 'librosa', beats: 'librosa', downbeats: 'js', onsets: 'librosa' };   // downbeats 'js' = the JS kick-energy method on the chosen beats
export const FINDER_VERSION = 'm51-4';   // m51-4 (2026-12-13): librosa grid extended to both ends (S3), octave guard asks the mid-beats (S4)
export const MAX_BPM = 150;   // M51: librosa doubled slow tracks (Paper Planes 172, a 72 BPM piano 144); above this, every other beat

/** Downbeats by kick energy (low band under ~150 Hz, rising) at each of the 4 beat phases, on any beat list; own code (M51). */
export async function downbeatsOn(file, beats) {
  const x = await decodeMono(file, SR), n = x.length, a = Math.exp((-2 * Math.PI * 150) / SR), H = 128, fps = SR / H, e = new Float32Array(Math.floor(n / H));
  let y = 0; for (let f = 0; f < e.length; f++) { let s = 0; for (let i = f * H; i < (f + 1) * H; i++) { y = (1 - a) * x[i] + a * y; s += y * y; } e[f] = Math.log(1e-9 + s); }
  const rise = (t) => { const i = Math.round(t * fps); let m = 0; for (let k = Math.max(1, i - 4); k <= Math.min(e.length - 1, i + 4); k++) m = Math.max(m, e[k] - e[k - 1]); return m; };
  const score = [0, 0, 0, 0]; beats.forEach((t, k) => { score[k % 4] += rise(t); });
  const ph = beats.length >= 4 ? score.indexOf(Math.max(...score)) : 0;
  const bars = beats.filter((_, k) => k % 4 === ph).map((t) => +t.toFixed(4));
  const barLen = beats.length > 1 ? (4 * (beats[beats.length - 1] - beats[0])) / (beats.length - 1) : 2;
  const barEnergy = bars.map((t, i) => { const i0 = Math.floor(t * SR), i1 = Math.min(n, Math.floor((bars[i + 1] ?? t + barLen) * SR)); let s = 0; for (let k = i0; k < i1; k++) s += x[k] * x[k]; return +(10 * Math.log10(1e-9 + s / Math.max(1, i1 - i0))).toFixed(1); });
  const drops = []; for (let i = 1; i < barEnergy.length; i++) if (barEnergy[i] - Math.max(...barEnergy.slice(Math.max(0, i - 2), i)) >= 3) drops.push(i);
  return { firstDownbeat: bars[0] ?? 0, bars, barEnergy, drops };
}

/** The setting: env BENEFIC_BEATS (js | librosa | auto) > profile.json "beats" {finder, fields} > auto (= BEAT_FIELDS, JS if the venv is missing). */
export function beatSetting() {
  let prof = {}; try { prof = JSON.parse(fs.readFileSync(path.join(ROOT, 'profile.json'), 'utf8')).beats || {}; } catch {}
  const finder = (process.env.BENEFIC_BEATS || prof.finder || 'auto').toLowerCase();
  const fields = finder === 'js' ? { tempo: 'js', beats: 'js', downbeats: 'js', onsets: 'js' } : finder === 'librosa' ? { tempo: 'librosa', beats: 'librosa', downbeats: 'librosa', onsets: 'librosa' } : { ...BEAT_FIELDS, ...(prof.fields || {}) };
  return { finder, fields, key: `${FINDER_VERSION}:${Object.values(fields).join(',')}:${exists(AUDIO_PY) ? 'venv' : 'novenv'}` };
}

/** M51 follow-up: librosa read a soft 72 BPM piano as 144. When librosa's tempo is ~2x or ~0.5x the JS tempo, both readings
 *  are scored by how well their beats match the strong onsets (F-measure, ±50 ms: double counts its empty beats, half its
 *  missed hits) and the better one is kept. Changes L in place. */
export function octaveGuard(L, J) {
  const r = L.bpm / J.bpm, on = strongHits(L).map((o) => o.t);   // strong hits only: weak ringing onsets made double tempo look better
  if (on.length < 8 || !L.beats.length) return null;
  const kind = Math.abs(r / 2 - 1) < 0.04 ? 'half' : Math.abs(r * 2 - 1) < 0.04 ? 'double' : null;
  if (!kind) return null;
  const F = (beats) => { let h = 0, j = 0; for (const t of beats) { while (j < on.length && on[j] < t - 0.05) j++; if (j < on.length && Math.abs(on[j] - t) <= 0.05) h++; } let k = 0, rec = 0; for (const o of on) { while (k < beats.length && beats[k] < o - 0.05) k++; if (k < beats.length && Math.abs(beats[k] - o) <= 0.05) rec++; } const p = h / beats.length, q = rec / on.length; return p + q ? (2 * p * q) / (p + q) : 0; };
  let alt;
  if (kind === 'half') { const st = [0, 1].map((p) => L.beatStrength.reduce((a, v, i) => a + (i % 2 === p ? v : 0), 0)), p = st[1] > st[0] ? 1 : 0; alt = { bpm: +(L.bpm / 2).toFixed(2), beat: +(L.beat * 2).toFixed(5), beats: L.beats.filter((_, i) => i % 2 === p), beatStrength: L.beatStrength.filter((_, i) => i % 2 === p) }; }
  else { const b = []; L.beats.forEach((t, i) => { b.push(t); if (i + 1 < L.beats.length) b.push(+((t + L.beats[i + 1]) / 2).toFixed(4)); }); alt = { bpm: +(L.bpm * 2).toFixed(2), beat: +(L.beat / 2).toFixed(5), beats: b, beatStrength: b.map((t) => { let s = 0; for (const o of L.onsets) if (Math.abs(o.t - t) <= 0.05) s = Math.max(s, o.s); return +s.toFixed(3); }) }; }
  const keep = F(L.beats), other = F(alt.beats);
  // S4 (review 2026-12-13): the F-scores alone sat within 0.03 on both test tracks and picked wrong on a trap (140 → 70).
  // First ask the beats the slower reading drops: if ≥ 70 % of them carry an onset (any strength) within ±25 ms, something
  // really plays there (hats on a trap) and the faster reading wins. Otherwise (a 72 BPM piano: ~half, at random offsets)
  // the F-score decides as before.
  const fast = kind === 'half' ? L.beats : alt.beats, slow = kind === 'half' ? alt.beats : L.beats, sl = new Set(slow.map((t) => t.toFixed(4)));
  const dropped = fast.filter((t) => !sl.has(t.toFixed(4))), allOn = (L.onsets || []).map((o) => o.t);
  const mid = dropped.length ? dropped.filter((t) => allOn.some((o) => Math.abs(o - t) <= 0.025)).length / dropped.length : 0;
  const wantFast = mid >= 0.7, sw = wantFast ? fast !== L.beats : other > keep;
  L.octave = { js: J.bpm, librosa: L.bpm, tried: alt.bpm, fKept: +keep.toFixed(3), fTried: +other.toFixed(3), midShare: +mid.toFixed(2), by: wantFast ? 'mid-beats played' : 'F-score', switched: sw };
  if (sw) Object.assign(L, alt);
  return L.octave;
}

/** The music beat grid the engine uses (beat map, sound, studio). Never throws for a missing venv: falls back to the JS finder and says why. */
export async function beatGrid(file, opts = {}) {
  const S = beatSetting(), F = { ...S.fields, ...(opts.fields || {}) };
  const needL = Object.values(F).includes('librosa');
  let L = null, J = null, fallback = null;
  if (needL) { try { L = await beatGridLibrosa(file); } catch (e) { fallback = e.message; log(`  beat grid: ${e.message}; using the JS finder`); } }
  J = await beatGridJs(file, opts);   // always (0.1-5 s): its tempo is the second opinion for the octave guard below
  if (L && J) octaveGuard(L, J);
  if (L && L.bpm > MAX_BPM && L.beats.length > 8) {   // keep the stronger half of the beats
    const st = [0, 1].map((p) => L.beatStrength.reduce((a, v, i) => a + (i % 2 === p ? v : 0), 0)), p = st[1] > st[0] ? 1 : 0;
    Object.assign(L, { bpm: +(L.bpm / 2).toFixed(2), beat: +(L.beat * 2).toFixed(5), beats: L.beats.filter((_, i) => i % 2 === p), beatStrength: L.beatStrength.filter((_, i) => i % 2 === p), halved: true });
  }
  const src = (f) => (F[f] === 'librosa' && L ? L : J);
  const T = src('tempo'), B = src('beats'), D = src('downbeats'), O = src('onsets');
  const out = { ...B, bpm: T.bpm, beat: T.beat };
  // downbeats from the other finder: keep its bar lines, moved onto the nearest beat of the chosen beat list
  if (F.downbeats === 'js' && B === L) Object.assign(out, await downbeatsOn(file, B.beats));   // the JS kick method on librosa's beats
  else if (D !== B) {
    const near = (t) => { let b = t; let d = Infinity; for (const x of B.beats) { const e = Math.abs(x - t); if (e < d) { d = e; b = x; } } return b; };
    const bars = []; for (const t of D.bars) { const b = near(t); if (!bars.length || b > bars[bars.length - 1]) bars.push(+b.toFixed(4)); }
    Object.assign(out, { firstDownbeat: bars[0] ?? D.firstDownbeat, bars, barEnergy: D.barEnergy.slice(0, bars.length), drops: D.drops.filter((i) => i < bars.length) });
  }
  out.onsets = O.onsets;
  out.beatStrength = O === B ? B.beatStrength : B.beats.map((t) => { let s = 0; for (const o of O.onsets) if (Math.abs(o.t - t) <= 0.05) s = Math.max(s, o.s); return s; });
  if (O.plp || L?.plp) out.plp = (O.plp || L.plp);
  out.finder = Object.fromEntries(Object.entries(F).map(([k, v]) => [k, v === 'librosa' && L ? 'librosa' : k === 'downbeats' && B === L ? 'js-on-librosa' : 'js']));
  if (L?.halved) out.halved = true;
  if (L?.octave) out.octave = L.octave;
  out.finderKey = S.key; if (fallback) out.fallback = fallback;
  out.ms = (L?.ms || 0) + (J?.ms || 0);
  return out;
}

/** A cached grid is stale when the finder setting changed or it predates onsets (M52). */
export const gridStale = (g) => !g || !Array.isArray(g.onsets) || g.finderKey !== beatSetting().key;

// ---------- M52: strong hits (what a graphic or an SFX can land on) ----------
export const HIT_DEFAULTS = { min: 0.5, gap: 0.25 };
/** Onsets with strength ≥ min that are also the strongest within ±gap s (one hit per kick/snare, not its ringing). Track time. */
export function strongHits(grid, { min = HIT_DEFAULTS.min, gap = HIT_DEFAULTS.gap } = {}) {
  const on = (grid?.onsets || []).filter((o) => o.s >= min);
  return on.filter((o) => !on.some((p) => p !== o && Math.abs(p.t - o.t) <= gap && (p.s > o.s || (p.s === o.s && p.t < o.t))));
}
