// M51 measuring run: the JS beat finder (musicbeats.mjs beatGridJs) vs librosa (engine/py/beats.py) on
//   (a) 5 synthetic tracks with exact truth (beats, downbeats, every hit), incl. one drifting 96→104 BPM, and
//   (b) 10 real tracks from assets/music (several genres/tempos), judged listen-free against a reference made by
//       neither finder: a spectral-flux onset curve (own FFT) → a constant-tempo grid fitted to its peaks (produced
//       music sits on a fixed grid), a click-track alignment (cross-correlate each finder's beat clicks with that curve:
//       the lag of the peak = phase error), the share of beats that sit on a hit, and section entries landing on bar 1.
//   node engine/test/m51-compare.mjs [--quick]  → .cache/tmp/m51/compare.json + compare.md + sheet.png (look at it)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.TEMP = process.env.TMP = path.join(ROOT, '.cache', 'tmp');
const OUT = path.join(ROOT, '.cache', 'tmp', 'm51'); fs.mkdirSync(OUT, { recursive: true });
const MB = await import('../lib/musicbeats.mjs');
const { decodeMono } = await import('../lib/audio.mjs');
const { FFMPEG, run } = await import('../lib/util.mjs');
const SR = 22050;

// ---------- synthetic tracks (engine/test/m51-synth.mjs) ----------
const { synth: synthAt } = await import('./m51-synth.mjs');
const synth = (name, o) => synthAt(OUT, name, o);
const SYN = [
  synth('house-128', { bpm0: 128, seed: 2, pattern: (bar, b) => [{ inst: 'kick', at: 0 }, ...(b % 2 ? [{ inst: 'snare', at: 0 }] : []), { inst: 'hat', at: 0.5 }, ...(b === 0 ? [{ inst: 'chord', at: 0 }, { inst: 'bass', at: 0 }] : [])] }),
  synth('hiphop-86', { bpm0: 86, seed: 3, pattern: (bar, b) => [...(b === 0 ? [{ inst: 'kick', at: 0 }, { inst: 'chord', at: 0 }, { inst: 'bass', at: 0 }] : []), ...(b === 1 || b === 3 ? [{ inst: 'snare', at: 0 }] : []), ...(b === 2 ? [{ inst: 'kick', at: 0.5 }] : []), ...(b === 1 ? [{ inst: 'kick', at: 0.75 }] : []), { inst: 'hat', at: 0, g: 0.6 }, { inst: 'hat', at: 0.5, g: 0.4 }] }),
  synth('trap-140', { bpm0: 140, seed: 4, pattern: (bar, b) => [...(b === 0 ? [{ inst: 'kick', at: 0 }, { inst: 'bass', at: 0 }, { inst: 'chord', at: 0 }] : []), ...(b === 2 ? [{ inst: 'snare', at: 0 }] : []), ...(b === 3 ? [{ inst: 'kick', at: 0.5 }] : []), { inst: 'hat', at: 0, g: 0.7 }, { inst: 'hat', at: 0.5, g: 0.5 }] }),
  synth('drift-96-104', { bpm0: 96, bpm1: 104, seed: 5, pattern: (bar, b) => [...(b === 0 || b === 2 ? [{ inst: 'kick', at: 0 }] : [{ inst: 'snare', at: 0 }]), ...(b === 0 ? [{ inst: 'chord', at: 0 }] : []), { inst: 'hat', at: 0.5, g: 0.6 }] }),
  synth('piano-72', { bpm0: 72, seed: 6, pattern: (bar, b) => [{ inst: 'chord', at: 0, g: b === 0 ? 1.4 : 0.6 }, ...(b === 0 ? [{ inst: 'bass', at: 0 }] : [])] }),
];
const REAL = ['M.I.A. - Paper Planes Instrumental.mp3', 'Drake - First Person Shooter (Instrumental) feat. J. Cole.mp3', 'Steve Lacy - Dark Red (Instrumental).mp3',
  'Metro Boomin - Space Cadet (Instrumental).mp3', 'Empire of the Sun - Walking on a Dream (Instrumental).mp3', 'synthwave goose - blade runner 2049 (1).mp3',
  'Call Me (Slowed).mp3', 'Hand Covers Bruise (HD) - From the Soundtrack to The Social Network.mp3', 'Billy Idol - Eyes Without A Face - (Instrumental) - (1983).mp3']
  .map((f) => path.join(ROOT, 'assets', 'music', 'kallaway', f)).concat([path.join(ROOT, 'assets', 'music', 'kenyset', 'nightfall-future-bass-music-228100.mp3')]);
const QUICK = process.argv.includes('--quick');

// ---------- the neutral reference: spectral flux (engine/test/m51-synth.mjs refCurve) ----------
const { refCurve, RFPS } = await import('./m51-synth.mjs');
const maxFilt = (c, r) => { const o = new Float32Array(c.length); for (let i = 0; i < c.length; i++) { let m = 0; for (let k = Math.max(0, i - r); k <= Math.min(c.length - 1, i + r); k++) if (c[k] > m) m = c[k]; o[i] = m; } return o; };
/** Best constant grid near `bpm` (±3 %): mean of the (±20 ms max-filtered) reference curve at the grid points. */
function fitGrid(cm, bpm, dur) {
  let best = { s: -1 };
  for (let b = bpm * 0.97; b <= bpm * 1.03; b += 0.02) {
    const per = 60 / b;
    for (let ph = 0; ph < per; ph += 0.005) { let s = 0, c = 0; for (let t = ph; t < dur; t += per) { s += cm[Math.round(t * RFPS)] || 0; c++; } s /= c; if (s > best.s) best = { s, bpm: b, ph }; }
  }
  const beats = []; for (let t = best.ph; t < dur; t += 60 / best.bpm) beats.push(t);
  return { bpm: +best.bpm.toFixed(2), score: +best.s.toFixed(3), beats };
}
function fMeasure(est, ref, tol) {
  const used = new Uint8Array(ref.length); let hit = 0; const errs = [];
  for (const e of est) { let bi = -1, bd = tol; for (let i = 0; i < ref.length; i++) { const d = Math.abs(ref[i] - e); if (!used[i] && d <= bd) { bd = d; bi = i; } } if (bi >= 0) { used[bi] = 1; hit++; errs.push(e - ref[bi]); } }
  const p = est.length ? hit / est.length : 0, r = ref.length ? hit / ref.length : 0;
  errs.sort((a, b) => a - b);
  return { f: p + r ? +((2 * p * r) / (p + r)).toFixed(3) : 0, med: errs.length ? +(errs[Math.floor(errs.length / 2)] * 1000).toFixed(1) : null };
}
const fold = (a, b) => { const r = a / b; for (const k of [1, 2, 0.5, 1.5, 2 / 3, 3, 1 / 3]) if (Math.abs(r / k - 1) < 0.03) return k; return null; };
/** Click-track alignment: cross-correlate a click at every beat with the reference curve; lag of the peak in ms. */
function clickLag(curve, beats) {
  let best = { v: -1, lag: 0 };
  for (let l = -26; l <= 26; l++) { let s = 0; for (const t of beats) s += curve[Math.round(t * RFPS) + l] || 0; if (s > best.v) best = { v: s, lag: l }; }
  return +((best.lag / RFPS) * 1000).toFixed(1);   // + = the music's hits come after the finder's beats
}
function refPeaks(curve) { const { onsets } = MB.pickOnsets(curve, RFPS); return onsets.filter((o) => o.s >= 0.25).map((o) => o.t); }
/** Section entries (a beat ≥ 4 dB louder than the 2 beats before) that land on the finder's bar lines. */
function entriesOnBar(x, g) {
  const b = g.beats, db = []; for (let i = 0; i + 1 < b.length; i++) { let s = 0, c = 0; for (let k = Math.round(b[i] * SR); k < Math.round(b[i + 1] * SR); k++) { s += x[k] * x[k]; c++; } db.push(10 * Math.log10(1e-9 + s / Math.max(1, c))); }
  const ent = []; for (let i = 2; i < db.length; i++) if (db[i] > -45 && db[i] - Math.max(db[i - 1], db[i - 2]) >= 4) ent.push(b[i]);
  const on = ent.filter((t) => g.bars.some((y) => Math.abs(y - t) <= 0.07)).length;
  return { n: ent.length, onBar: on };
}

// ---------- run ----------
const rows = [];
const list = [...SYN.map((s) => ({ ...s, synthetic: true })), ...(QUICK ? REAL.slice(0, 2) : REAL).map((f) => ({ name: path.basename(f).replace(/\.(mp3|wav)$/, '').slice(0, 38), file: f }))];
for (const it of list) {
  const J = await MB.beatGridJs(it.file), L = await MB.beatGridLibrosa(it.file), E = await MB.beatGrid(it.file);   // E = what the engine uses (per-field winners)
  const x = await decodeMono(it.file, SR), dur = x.length / SR, curve = refCurve(x), cm = maxFilt(curve, Math.round(0.02 * RFPS));
  const row = { name: it.name, synthetic: !!it.synthetic, dur: +dur.toFixed(1) };
  if (it.synthetic) { const m = fMeasure(refPeaks(curve), it.truth.onsets, 0.07); row.refCheck = { f: m.f, offsetMs: m.med }; }   // the reference itself, against exact truth
  for (const [k, g] of [['js', J], ['librosa', L], ['engine', E]]) {
    const r = { bpm: g.bpm, ms: g.ms, beats: g.beats.length, onsets: g.onsets.length, firstDownbeat: g.firstDownbeat };
    if (it.synthetic) {
      const T = it.truth, o = fold(g.bpm, T.bpm);
      r.tempoOk = o === 1 && Math.abs(g.bpm - T.bpm) / T.bpm < (T.drift ? 0.05 : 0.01); r.octave = o;
      r.beatF = fMeasure(g.beats, T.beats, 0.07).f; r.phaseMs = fMeasure(g.beats, T.beats, 0.07).med;
      r.downF = fMeasure(g.bars, T.downbeats, 0.07).f;
      { const m = fMeasure(g.onsets.map((q) => q.t), T.onsets, 0.05); r.onsetF = m.f; r.onsetMs = m.med; }
      r.strongOnsetF = fMeasure(g.onsets.filter((q) => q.s >= 0.5).map((q) => q.t), T.onsets, 0.05).f;
    } else {
      const ref = fitGrid(cm, g.bpm, dur), peaks = refPeaks(curve);
      r.refBpm = ref.bpm; r.refFit = ref.score; r.bpmErrPct = +((100 * Math.abs(g.bpm - ref.bpm)) / ref.bpm).toFixed(2);
      const fm = fMeasure(g.beats, ref.beats, 0.07); r.beatF = fm.f; r.phaseMs = fm.med;
      r.clickLagMs = clickLag(curve, g.beats);
      r.onHit = +(g.beats.filter((t) => peaks.some((p) => Math.abs(p - t) <= 0.05)).length / Math.max(1, g.beats.length)).toFixed(3);
      r.entries = entriesOnBar(x, g);
      r.onsetVsRef = fMeasure(g.onsets.map((q) => q.t), peaks, 0.05).f;
    }
    row[k] = r;
  }
  if (!it.synthetic) row.octave = fold(J.bpm, L.bpm);
  rows.push(row);
  console.log(JSON.stringify({ name: row.name, js: row.js, librosa: row.librosa, octave: row.octave }));
  row._grid = { js: J, librosa: L, curve: Array.from(curve.subarray(Math.round(20 * RFPS), Math.round(28 * RFPS))), from: 20 };
}

// ---------- sheet: 8 s of each track (20–28 s): reference curve, JS beats (red, top), librosa beats (blue, bottom), bar lines thick, onsets s≥0.5 dots ----------
const W = 1600, RHt = 70, H = rows.length * RHt, img = Buffer.alloc(W * H * 3, 255);
const px = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; };
rows.forEach((row, ri) => {
  const y0 = ri * RHt, G = row._grid, xs = (t) => Math.round(((t - G.from) / 8) * W);
  for (let x = 0; x < W; x++) px(x, y0 + RHt - 1, [200, 200, 200]);
  G.curve.forEach((v, i) => { const x = Math.round((i / G.curve.length) * W), h = Math.round(Math.min(1, v) * 40); for (let y = 0; y < h; y++) px(x, y0 + 55 - y, [150, 150, 150]); });
  for (const [g, c, top] of [[G.js, [220, 30, 30], true], [G.librosa, [30, 60, 220], false]]) {
    for (const t of g.beats) if (t >= G.from && t < G.from + 8) { const x = xs(t), bar = g.bars.some((b) => Math.abs(b - t) < 0.01); for (let y = top ? 0 : 56; y < (top ? 14 : 69); y++) for (let d = 0; d < (bar ? 4 : 1); d++) px(x + d, y0 + y, c); }
    for (const o of g.onsets) if (o.s >= 0.5 && o.t >= G.from && o.t < G.from + 8) { const x = xs(o.t); for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) px(x + d, y0 + (top ? 18 : 51) + e, c); }
  }
});
const raw = path.join(OUT, 'sheet.rgb'); fs.writeFileSync(raw, img);
await run(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', raw, path.join(OUT, 'sheet.png')]); fs.rmSync(raw);

// ---------- table ----------
for (const r of rows) delete r._grid;
fs.writeFileSync(path.join(OUT, 'compare.json'), JSON.stringify(rows, null, 1));
const md = ['Each cell: JS / librosa / engine (per-field winners).', '', '| Track | BPM (ref) | beat F ±70 ms | phase ms | click lag ms | beats on a hit | downbeats | onsets F | time s |', '|---|---|---|---|---|---|---|---|---|'];
const three = (r, f) => [r.js, r.librosa, r.engine].map(f).join(' / ');
for (const r of rows) {
  if (r.synthetic) md.push(`| ${r.name} | ${three(r, (x) => `${x.bpm}${x.tempoOk ? ' ✓' : ' ✗'}`)} (truth ${SYN.find((q) => q.name === r.name).truth.bpm}) | ${three(r, (x) => x.beatF)} | ${three(r, (x) => x.phaseMs)} | – | – | F ${three(r, (x) => x.downF)} | ${three(r, (x) => x.onsetF)} | ${three(r, (x) => (x.ms / 1000).toFixed(1))} |`);
  else md.push(`| ${r.name} | ${three(r, (x) => `${x.bpm} (${x.refBpm})`)} | ${three(r, (x) => x.beatF)} | ${three(r, (x) => x.phaseMs)} | ${three(r, (x) => x.clickLagMs)} | ${three(r, (x) => x.onHit)} | entries on bar 1: ${three(r, (x) => `${x.entries.onBar}/${x.entries.n}`)} | ${three(r, (x) => x.onsetVsRef)} | ${three(r, (x) => (x.ms / 1000).toFixed(1))} |`);
}
fs.writeFileSync(path.join(OUT, 'compare.md'), md.join('\n') + '\n');
console.log(md.join('\n'));
