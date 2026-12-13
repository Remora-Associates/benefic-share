// Music beat grid: tempo, first downbeat, bars, bar loudness, drops, confidence.
// Port of Motion-Graphic-AI-Employee scripts/beats.mjs (flux onsets on full + low band, comb-filter tempo search,
// downbeat = the beat position with the most kick energy, drops = bars 3 dB+ louder than the two before).
import { decodeMono } from './audio.mjs';

const SR = 22050, HOP = 256;

export async function beatGrid(file, { min = 70, max = 190 } = {}) {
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
  return { duration: +duration.toFixed(2), bpm: best.bpm, beat: +beatSec.toFixed(5), firstDownbeat: +firstDownbeat.toFixed(4), confidence, solid: confidence >= 1.5, beats, bars, barEnergy, drops };
}
