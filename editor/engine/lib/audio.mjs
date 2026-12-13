// Audio: analysis WAV extraction, PCM decoding, waveform peaks, sync envelopes, level stats.
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG, runOk, ensureDir } from './util.mjs';

/**
 * 48 kHz mono 16-bit analysis WAV on the file's own timeline.
 * aresample async + first_pts=0 means sample n is exactly time n/48000 (motus ingest rule).
 */
export async function extractWav(file, out, streamIndex) {
  await ensureDir(path.dirname(out));
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file,
    '-map', streamIndex != null ? `0:${streamIndex}` : '0:a:0', '-vn',
    '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', out], `audio extract (${file})`);
}

/** Decode any audio to mono float32 at `rate` Hz. */
export async function decodeMono(file, rate = 8000) {
  const chunks = []; let total = 0;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
    `audio decode (${file})`, { stdoutStream: (d) => { chunks.push(d); total += d.length; } });
  const buf = Buffer.concat(chunks, total);
  const n = Math.floor(buf.length / 4);
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + n * 4));
}

/** Waveform peaks for drawing: perSec values/second, 0..99, gamma 0.6 (rubric curve). */
export function peaks(samples, rate, perSec = 100) {
  const hop = rate / perSec;
  const n = Math.ceil(samples.length / hop);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0; const a = Math.floor(i * hop), b = Math.min(samples.length, Math.floor((i + 1) * hop));
    for (let k = a; k < b; k++) { const x = Math.abs(samples[k]); if (x > m) m = x; }
    out[i] = Math.round(Math.pow(Math.min(1, m), 0.6) * 99);
  }
  return out;
}

/** Simple level stats in dBFS: overall RMS, peak, and a noise-floor estimate (10th percentile of 50 ms RMS). */
export function levelStats(samples, rate) {
  let sum = 0, pk = 0;
  for (let i = 0; i < samples.length; i++) { const x = samples[i]; sum += x * x; const a = Math.abs(x); if (a > pk) pk = a; }
  const win = Math.max(1, Math.round(rate * 0.05)); const rms = [];
  for (let i = 0; i + win <= samples.length; i += win) {
    let s = 0; for (let k = i; k < i + win; k++) s += samples[k] * samples[k];
    rms.push(Math.sqrt(s / win));
  }
  rms.sort((a, b) => a - b);
  const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -120);
  return {
    rmsDb: db(Math.sqrt(sum / Math.max(1, samples.length))),
    peakDb: db(pk),
    floorDb: db(rms.length ? rms[Math.floor(rms.length * 0.1)] : 0),
    speechDb: db(rms.length ? rms[Math.floor(rms.length * 0.9)] : 0),
  };
}

/**
 * Sync envelope: log energy every `hop` samples, the noise floor flattened (so two mics with
 * different hiss look alike), slow level changes removed with a 1 s moving average, then
 * normalised to zero mean / unit variance.
 */
export function syncEnvelope(samples, rate, hop = 32) {
  const n = Math.floor(samples.length / hop);
  const e = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0; const a = i * hop;
    for (let k = a; k < a + hop; k++) s += samples[k] * samples[k];
    e[i] = 10 * Math.log10(s / hop + 1e-10);
  }
  if (!n) return { env: e, rate: rate / hop };
  const sorted = Float64Array.from(e).sort();
  const floor = sorted[Math.floor(n * 0.1)] + 6;
  for (let i = 0; i < n; i++) if (e[i] < floor) e[i] = floor;
  const w = Math.max(1, Math.round(rate / hop)); // ~1 s
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + e[i];
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - (w >> 1)), b = Math.min(n, i + (w >> 1) + 1);
    out[i] = e[i] - (pre[b] - pre[a]) / (b - a);
  }
  let mean = 0; for (let i = 0; i < n; i++) mean += out[i]; mean /= n;
  let v = 0; for (let i = 0; i < n; i++) { out[i] -= mean; v += out[i] * out[i]; }
  const sd = Math.sqrt(v / n) || 1;
  for (let i = 0; i < n; i++) out[i] /= sd;
  return { env: out, rate: rate / hop };
}

/**
 * Read a PCM WAV (16/24/32-bit int or 32-bit float) straight from disk: no ffmpeg start-up (about 1.3 s per process on Windows).
 * Returns { rate, chans: Float32Array[] } or null if the file isn't a plain WAV (then decode with ffmpeg).
 */
export function readWav(file) {
  let b;
  try { b = fs.readFileSync(file); } catch { return null; }
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') return null;
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), rate: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22), ext: size >= 26 ? b.readUInt16LE(p + 32) : null };
    else if (id === 'data') { data = [p + 8, Math.min(b.length, p + 8 + size)]; break; }
    p += 8 + size + (size & 1);
  }
  if (!fmt || !data) return null;
  const tag = fmt.tag === 0xfffe ? fmt.ext : fmt.tag, bps = fmt.bits / 8, ch = fmt.ch;
  if (!((tag === 1 && [16, 24, 32].includes(fmt.bits)) || (tag === 3 && fmt.bits === 32))) return null;
  const n = Math.floor((data[1] - data[0]) / (bps * ch));
  const chans = Array.from({ length: ch }, () => new Float32Array(n));
  for (let i = 0, o = data[0]; i < n; i++) for (let c = 0; c < ch; c++, o += bps) {
    chans[c][i] = tag === 3 ? b.readFloatLE(o) : fmt.bits === 16 ? b.readInt16LE(o) / 32768 : fmt.bits === 24 ? b.readIntLE(o, 3) / 8388608 : b.readInt32LE(o) / 2147483648;
  }
  return { rate: fmt.rate, chans };
}
