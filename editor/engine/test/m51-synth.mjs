// M51/M52 test helpers: synthetic music with exact truth (beats, downbeats, every hit: a kick, snare, hat, chord and bass on a
// known grid), and a neutral onset reference made by neither finder (spectral flux, own FFT; measured -8..-14 ms early vs truth).
import fs from 'node:fs';
import path from 'node:path';
export const SR = 22050;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export function writeWav(file, x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b);
}
export const INST = {
  kick: (x, t, g = 1) => { const i0 = Math.round(t * SR); let ph = 0; for (let i = 0; i < 0.25 * SR && i0 + i < x.length; i++) { const u = i / SR; ph += 2 * Math.PI * (50 + 90 * Math.exp(-u * 30)) / SR; x[i0 + i] += g * 0.8 * Math.sin(ph) * Math.exp(-u * 14); } },
  snare: (x, t, g = 1, r) => { const i0 = Math.round(t * SR); let p = 0; for (let i = 0; i < 0.18 * SR && i0 + i < x.length; i++) { const u = i / SR, n = r() * 2 - 1, hp = n - p; p = n; x[i0 + i] += g * (0.35 * hp + 0.2 * Math.sin(2 * Math.PI * 190 * u)) * Math.exp(-u * 22); } },
  hat: (x, t, g = 1, r) => { const i0 = Math.round(t * SR); let p = 0; for (let i = 0; i < 0.05 * SR && i0 + i < x.length; i++) { const n = r() * 2 - 1, hp = n - p; p = n; x[i0 + i] += g * 0.12 * hp * Math.exp(-(i / SR) * 90); } },
  chord: (x, t, root, g = 1, dur = 1.2) => { const i0 = Math.round(t * SR); const fs_ = [1, 1.26, 1.5, 2].map((k) => root * k); for (let i = 0; i < dur * SR && i0 + i < x.length; i++) { const u = i / SR, env = Math.min(1, u / 0.012) * Math.exp(-u * 2.2); let v = 0; for (const f of fs_) v += Math.sin(2 * Math.PI * f * u); x[i0 + i] += g * 0.07 * v * env; } },
  bass: (x, t, f, g = 1) => { const i0 = Math.round(t * SR); for (let i = 0; i < 0.45 * SR && i0 + i < x.length; i++) { const u = i / SR; x[i0 + i] += g * 0.35 * Math.sin(2 * Math.PI * f * u) * Math.min(1, u / 0.005) * Math.exp(-u * 4); } },
};
/** Build one track from a pattern; returns {file, truth:{bpm, beats, downbeats, onsets}}. pattern(bar, beatInBar, t, beatLen) → hits [{inst, at (beats), g}] */
export function synth(OUT, name, { bpm0, bpm1 = bpm0, secs = 42, seed = 1, pattern, lead = 0.37 }) {
  const r = rng(seed), x = new Float32Array(Math.round(secs * SR)), beats = [], downs = [], onsets = [];
  const roots = [220, 196, 174.6, 246.9];
  let t = lead, k = 0;
  while (t < secs - 1) {
    const frac = t / secs, bpm = bpm0 + (bpm1 - bpm0) * frac, bl = 60 / bpm;
    beats.push(t); if (k % 4 === 0) downs.push(t);
    for (const h of pattern(Math.floor(k / 4), k % 4)) {
      const at = t + h.at * bl; if (at >= secs - 0.3) continue;
      if (h.inst === 'chord') INST.chord(x, at, roots[Math.floor(k / 4) % 4], h.g ?? 1);
      else if (h.inst === 'bass') INST.bass(x, at, roots[Math.floor(k / 4) % 4] / 4, h.g ?? 1);
      else INST[h.inst](x, at, h.g ?? 1, r);
      onsets.push(at);
    }
    t += bl; k++;
  }
  for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.8 + (r() * 2 - 1) * 0.003;
  const file = path.join(OUT, `synth-${name}.wav`); writeWav(file, x);
  onsets.sort((a, b) => a - b); const merged = []; for (const o of onsets) if (!merged.length || o - merged[merged.length - 1] > 0.03) merged.push(o);
  return { name: `synth ${name}`, file, truth: { bpm: (bpm0 + bpm1) / 2, beats, downbeats: downs, onsets: merged, drift: bpm0 !== bpm1 } };
}

// ---------- the neutral reference: spectral flux (own radix-2 FFT, 1024 / hop 128 = 5.8 ms) ----------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
export const RH = 128, RFPS = SR / RH;
export function refCurve(x0) {
  const N = 1024, x = new Float32Array(x0.length + N / 2); x.set(x0, N / 2);   // centred frames: frame f = time f·hop
  const frames = Math.floor((x.length - N) / RH), win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const out = new Float32Array(frames); let prev = new Float32Array(N / 2);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * RH + i] * win[i]; im[i] = 0; }
    fft(re, im); let s = 0; const cur = new Float32Array(N / 2);
    for (let k = 1; k < N / 2; k++) { cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k])); const d = cur[k] - prev[k]; if (d > 0) s += d; }
    out[f] = s; prev = cur;
  }
  const sorted = Float32Array.from(out).sort(), ref = sorted[Math.floor(sorted.length * 0.99)] || 1;
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1.5, out[i] / ref);
  return out;
}

/** Reference onset times (s): peaks of the spectral-flux curve, strength ≥ min. */
export async function refOnsets(x, min = 0.25) { const { pickOnsets } = await import('../lib/musicbeats.mjs'); return pickOnsets(refCurve(x), RFPS).onsets.filter((o) => o.s >= min).map((o) => o.t); }
