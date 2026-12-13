// M3 audio analysis for cutting: 10 ms energy on each clip's own timeline, lazy voicing,
// uncovered speech bursts, mic health (L3: dropouts / clipping / no mic) and the A/V sync check.
//
// "Primary" audio = the synced external mic (Audacity) when there is one, else the camera mic.
// Every array here is indexed in CLIP time (10 ms frames), mapped through sync.timeMap.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { decodeMono, syncEnvelope } from './audio.mjs';
import { timeMap, localLag, pearsonAt } from './sync.mjs';
import { BeneficError } from './util.mjs';

export const AR = 16000;          // analysis rate
const HOP = AR / 100;             // 10 ms

/** Read a 16-bit PCM WAV (our analysis WAVs: 48 kHz mono s16) straight from disk. */
export async function readWav16(file) {
  const buf = await fsp.readFile(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new BeneficError(`Not a WAV file: ${file}`, 'Re-run intake to rebuild the analysis audio.');
  let p = 12, fmt = null;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4); let size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { channels: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
    if (id === 'data') {
      if (!fmt || fmt.bits !== 16 || fmt.channels !== 1) throw new BeneficError(`Unexpected WAV format in ${file}`, 'Expected the 48 kHz mono 16-bit analysis WAV from intake.');
      if (size === 0xffffffff || p + 8 + size > buf.length) size = buf.length - p - 8;   // streamed WAVs
      const n = size >> 1;
      const data = new Int16Array(n);
      for (let i = 0; i < n; i++) data[i] = buf.readInt16LE(p + 8 + i * 2);
      return { rate: fmt.rate, data };
    }
    p += 8 + size + (size & 1);
  }
  throw new BeneficError(`No audio data in ${file}`, 'Re-run intake to rebuild the analysis audio.');
}

/** Write mono float samples as 16-bit WAV. */
export async function writeWav16(file, samples, rate) {
  const n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  await fsp.writeFile(file, buf);
}

function energyDb(s) {
  const n = Math.floor(s.length / HOP), db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let e = 0; for (let k = i * HOP; k < (i + 1) * HOP; k++) e += s[k] * s[k]; db[i] = 10 * Math.log10(e / HOP + 1e-12); }
  return db;
}
const pct = (arr, q) => { const s = Float32Array.from(arr).sort(); return s.length ? s[Math.floor(s.length * q)] : -120; };

/** Voicing (is there a pitch?): normalised autocorrelation peak over 80-400 Hz on a 30 ms window at 8 kHz. Lazy + cached. */
export function makeVoicer(src, centerOf, n) {
  const vcache = new Int8Array(n).fill(-1);
  return (k) => {
    if (k < 0 || k >= n) return false;
    if (vcache[k] >= 0) return vcache[k] === 1;
    const c = centerOf(k), W = 240, L0 = 20, L1 = 100;   // 8 kHz units (stride 2 at 16 kHz)
    const x = new Float32Array(W + L1);
    for (let i = 0; i < W + L1; i++) { const j = c + (i - W / 2) * 2; x[i] = j >= 0 && j < src.length ? src[j] : 0; }
    let e0 = 0; for (let i = 0; i < W; i++) e0 += x[i] * x[i];
    let best = 0;
    for (let L = L0; L <= L1; L++) {
      let r = 0, e1 = 0; for (let i = 0; i < W; i++) { r += x[i] * x[i + L]; e1 += x[i + L] * x[i + L]; }
      const v = r / Math.sqrt(e0 * e1 + 1e-12); if (v > best) best = v;
    }
    vcache[k] = best > 0.55 ? 1 : 0;
    return vcache[k] === 1;
  };
}

const decodeCache = new Map();
async function decoded(file) {
  if (!decodeCache.has(file)) decodeCache.set(file, decodeMono(file, AR));
  return decodeCache.get(file);
}

/**
 * Everything the cutter needs to know about one clip's sound.
 * Fields: kind ('mic'|'camera'), map {a,b} (sourceTime = a + b*clipTime), n (10 ms frames),
 * db (primary, clip time), thr (quiet threshold), floor, voiced(k), cam (camera db or null).
 */
export async function loadClipAudio(pDir, clip, byId, syncClips) {
  const s = syncClips?.[clip.id];
  const mic = s?.status === 'synced' ? byId.get(s.audio) : null;
  const primary = mic?.outputs?.wav ? mic : clip.outputs?.wav ? clip : null;
  if (!primary) return null;
  const map = primary === mic ? timeMap(s) : { a: 0, b: 1 };
  const src = await decoded(path.join(pDir, primary.outputs.wav));
  const srcDb = energyDb(src);
  const duration = clip.probe.duration;
  const n = Math.ceil(duration * 100);
  const db = new Float32Array(n).fill(-130);   // -130 = outside the mic recording (digital silence inside it reads -120)
  const srcFrame = (k) => Math.round((map.a + map.b * k / 100) * 100);
  let covered = 0;
  for (let k = 0; k < n; k++) { const j = srcFrame(k); if (j >= 0 && j < srcDb.length) { db[k] = srcDb[j]; covered++; } }
  const floor = pct(srcDb, 0.1), speech = pct(srcDb, 0.9);
  // quiet = room noise + 14 dB, but never more than 40 dB under the speech level: a noise-gated / noise-reduced mic
  // (floor near -100) has no room noise, and its soft consonants ("s", "f") sit far below -60 dBFS.
  const thr = Math.min(-30, Math.max(floor + 14, speech - 40));

  const voiced = makeVoicer(src, (k) => srcFrame(k) * HOP + HOP / 2, n);

  let cam = null, camFloor = null, camSpeech = null, camVoiced = null;
  if (primary === mic && clip.outputs?.wav) {
    const cs = await decoded(path.join(pDir, clip.outputs.wav));
    const cdb = energyDb(cs); cam = new Float32Array(n).fill(-120);
    for (let k = 0; k < n && k < cdb.length; k++) cam[k] = cdb[k];
    camFloor = pct(cdb, 0.1); camSpeech = pct(cdb, 0.9);
    camVoiced = makeVoicer(cs, (k) => k * HOP + HOP / 2, n);
  }
  return {
    clip: clip.id, kind: primary === mic ? 'mic' : 'camera', primary: primary.id, primaryWav: path.join(pDir, primary.outputs.wav),
    cameraWav: clip.outputs?.wav ? path.join(pDir, clip.outputs.wav) : null,
    map, n, duration, db, thr, floor, speech, voiced, cam, camFloor, camSpeech, camVoiced, coverage: covered / Math.max(1, n),
    loud: (k) => k >= 0 && k < n && db[k] > thr,
  };
}

/**
 * Speech the transcript doesn't cover: loud, mostly voiced runs of 120 ms+ inside a gap between words.
 * These are usually an "um" or a cut-off false start the ASR skipped (Snipp fillers idea, pack 03_verify).
 */
export function uncoveredBursts(ca, words) {
  const out = [];
  for (let i = 0; i + 1 < words.length; i++) {
    const a = Math.ceil((words[i].end + 0.06) * 100), b = Math.floor((words[i + 1].start - 0.06) * 100);
    if (b - a < 12) continue;
    let k = a;
    while (k < b) {
      if (!ca.loud(k)) { k++; continue; }
      let j = k; while (j < b && ca.loud(j)) j++;
      if (j - k >= 12) {
        let v = 0; for (let q = k; q < j; q++) if (ca.voiced(q)) v++;
        if (v / (j - k) >= 0.5) out.push({ after: i, start: k / 100, end: j / 100, voiced: +(v / (j - k)).toFixed(2) });
      }
      k = j;
    }
  }
  return out;
}

/**
 * L3 mic health on the clip's timeline: stretches where the camera should stand in.
 *  - no-mic: the mic recording doesn't cover this part of the clip
 *  - dropout: the mic goes digitally silent while the camera hears speech
 *  - mic-silent: the mic is at its noise floor/gate while the camera hears voice (report only, unless a kept word is inside)
 *  - clipped: the mic sample values hit full scale (read from the 48 kHz analysis WAV)
 */
export async function micHealth(ca) {
  if (ca.kind !== 'mic' || !ca.cam) return [];
  const ev = [];
  // A stretch where the mic itself is gone (outside the recording, or far below its own room noise / at its noise gate),
  // kept only if the camera hears SPEECH for 0.15 s+ inside it: voiced (pitched) and within 6 dB of the camera's
  // speech level. Room noise and fans aren't pitched, and a gated mic is silent in every pause, so both are needed.
  const camSpeech = (k) => ca.cam[k] > Math.max(ca.camFloor + 12, ca.camSpeech - 6) && ca.camVoiced(k);
  const runs = (pred, minFrames, kind) => {
    for (let k = 0; k < ca.n;) {
      if (!pred(k)) { k++; continue; }
      let j = k; while (j < ca.n && pred(j)) j++;
      let sp = 0; for (let q = k; q < j; q++) if (camSpeech(q)) sp++;
      if (j - k >= minFrames && sp >= 15) ev.push({ kind, start: +Math.max(0, k / 100 - 0.05).toFixed(2), end: +Math.min(ca.duration, j / 100 + 0.05).toFixed(2), cameraSpeechSec: sp / 100 });
      k = j;
    }
  };
  runs((k) => ca.db[k] <= -129, 30, 'no-mic');
  // dropout: true digital silence (all-zero samples) inside the recording: a recorder/cable failure. Always patched.
  runs((k) => ca.db[k] > -129 && ca.db[k] <= -119, 15, 'dropout');
  // mic-silent: the mic is far below its room noise (or at its noise gate) while the camera hears voice. Often off-mic
  // muttering a gate removed, so it is only reported, and patched only where a kept word falls inside it.
  const quietDb = ca.floor < -90 ? ca.floor + 6 : Math.max(-85, ca.floor - 12);
  runs((k) => ca.db[k] > -119 && ca.db[k] < quietDb, 15, 'mic-silent');
  // clipping: >= 3 consecutive samples at |x| >= 0.985 full scale, grouped within 0.25 s
  const { rate, data } = await readWav16(ca.primaryWav);
  const lim = Math.round(0.985 * 32767), hits = [];
  for (let i = 0, run = 0; i < data.length; i++) {
    if (data[i] >= lim || data[i] <= -lim) { run++; if (run === 3) hits.push(i / rate); } else run = 0;
  }
  const toClip = (t) => (t - ca.map.a) / ca.map.b;
  let g = null;
  for (const t of hits.map(toClip).filter((t) => t >= 0 && t <= ca.duration)) {
    if (g && t - g.end <= 0.25) { g.end = t; g.hits++; } else { if (g) ev.push(g); g = { kind: 'clipped', start: t, end: t, hits: 1 }; }
  }
  if (g) ev.push(g);
  for (const e of ev) if (e.kind === 'clipped') { e.start = +Math.max(0, e.start - 0.05).toFixed(3); e.end = +Math.min(ca.duration, e.end + 0.05).toFixed(3); }
  return ev.filter((e) => e.kind !== 'clipped' || e.hits >= 2).sort((x, y) => x.start - y.start);
}

/**
 * A/V sync check (the lip-sync measurement for this setup): the camera mic is locked to the picture,
 * so the mic-vs-camera-audio lag in 20 s windows is the mic-vs-picture error. Reports ms per window.
 * Positive = the mic would play late against the picture.
 */
export async function avSyncCheck(ca) {
  if (ca.kind !== 'mic' || !ca.cameraWav) return null;
  const R = 250, hop = AR / R;
  const rec = syncEnvelope(await decoded(ca.primaryWav), AR, hop).env;
  const clip = syncEnvelope(await decoded(ca.cameraWav), AR, hop).env;
  const W = 20 * R, out = [];
  for (let s0 = 0; s0 + W <= clip.length; s0 += W) {
    const tc = (s0 + W / 2) / R;
    const exp = Math.round((ca.map.a + (ca.map.b - 1) * tc) * R);
    const L = localLag(rec, clip, s0, s0 + W, exp, Math.round(0.25 * R));
    const { r } = pearsonAt(rec.subarray(0), clip.subarray(s0, s0 + W), L + s0);
    if (r < 0.4) continue;
    out.push({ at: +tc.toFixed(1), ms: +(((L - exp) / R) * 1000).toFixed(0), r: +r.toFixed(2) });
  }
  if (!out.length) return { windows: 0, maxMs: null };
  const maxMs = out.reduce((m, w) => (Math.abs(w.ms) > Math.abs(m) ? w.ms : m), 0);
  return { windows: out.length, maxMs, medianMs: out.map((w) => w.ms).sort((a, b) => a - b)[out.length >> 1], detail: out };
}
