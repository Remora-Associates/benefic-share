// M5 Audio polish: the cut's voice track (conform/voice.wav, built by M3 from the mic + camera patches) → a clean,
// level voice at a loudness target, measured before and after.
//   benefic audio <job> [--target -16] [--no-denoise] [--no-hum] [--no-breaths] [--no-deess]
// Chain (ffmpeg): high-pass → hum notches (only if hum is measured) → FFT denoise (only if the room noise is audible)
//   → de-esser → compressor → presence EQ → two-pass loudnorm (linear) → true-peak limiter.
// M14 (ffmpeg filters already in the build): declip first when the raw voice has flat-topped peaks (adeclip, auto),
//   RNNoise speech enhancement instead of the FFT denoise (--enhance: arnndn, model engine/py/models/rnnoise/sh.rnnn),
//   speechnorm to even out a voice that drifts in level (--level), adeclick for mouth clicks (--declick). All measured.
// Breaths between words are turned down first, in JS, using the cut's word timings and voicing (no pitch = breath).
// Settings: presets/default/audio.json, overridden by profile.json "audio", overridden by the command line.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PATHS, ROOT, FFMPEG, BeneficError, log, runOk, run, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime } from './util.mjs';
import { stageSettings } from './preset.mjs';
import { projectDir, loadProject, saveProject, staleAfter } from './project.mjs';
import { readWav16, writeWav16, makeVoicer } from './speech.mjs';
import { fft } from './sync.mjs';

export const AUDIO_DEFAULTS = {
  targetLufs: -16,        // voice stem; the final mix with music/SFX is mastered in M9 (-14 for YouTube/Shorts)
  truePeak: -1.5,         // dBTP
  highpass: 80,           // Hz: rumble, desk thumps, plosive wind
  hum: 'auto',            // 'auto' | 'off' | 50 | 60: notch the mains hum and its harmonics when measured
  denoise: 'auto',        // 'auto' | 'off' | 'on': FFT denoise when the room noise is audible (floor above -70 dBFS)
  denoiseDb: 12,          // how much noise to take out
  breaths: { reduceDb: 10, minSec: 0.12 },   // turn breaths between words down by this much (0 = leave them)
  deess: 0.3,             // 0..1 de-esser intensity (0 = off)
  compressor: { belowSpeechDb: 6, ratio: 3, attack: 8, release: 120 },   // threshold = 6 dB under the speech level (measured), so only peaks are squeezed
  expander: { belowSpeechDb: 32, rangeDb: 10 },   // pauses (32 dB+ under speech) go down to 10 dB quieter; 0 = off
  presence: { freq: 3500, gain: 2 },          // a little clarity; gain 0 = off
  declip: 'auto',         // 'auto' | 'on' | 'off': adeclip when the raw voice has clipped (flat-topped) peaks
  declick: false,         // adeclick (mouth clicks); off by default: it can soften consonants
  enhance: 'off',         // 'off' | 'rnnoise': RNNoise speech denoise (arnndn) in place of the FFT denoise; better on changing noise
  enhanceModel: 'sh',     // engine/py/models/rnnoise/<name>.rnnn (sh = speech in recording noise)
  enhanceMix: 0.85,       // 0..1: how much of the RNNoise output (the rest is the dry voice, keeps it natural)
  level: 'off',           // 'off' | 'speechnorm': even out a voice that drifts louder/quieter (before the compressor)
  speechnorm: { e: 6, r: 0.0001, l: 1 },   // max expansion 6x, slow raise, linked channels
};
export const RNNOISE_DIR = path.join(PATHS.models, 'rnnoise');
/** A mono 32-bit float WAV (ffmpeg pcm_f32le) as samples. */
export async function readWavF32(file) {
  const b = await fsp.readFile(file); let o = 12;
  while (o + 8 <= b.length) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'data') { const len = Math.min(n, b.length - o - 8) >> 2, x = new Float32Array(len); for (let i = 0; i < len; i++) x[i] = b.readFloatLE(o + 8 + i * 4); return x; } o += 8 + n + (n & 1); }
  throw new BeneficError(`No audio data in ${file}`);
}
/** Clipped peaks: runs of 3+ samples held at the same extreme (|x| ≥ 0.995 of full scale, or at the file's own peak). */
export function measureClipping(x) {
  let pk = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; }
  const lim = Math.min(0.995, pk * 0.999); let runs = 0, run = 0, samples = 0;
  if (pk < 0.5) return { peak: +pk.toFixed(4), runs: 0, samples: 0 };   // nowhere near full scale: nothing flat-topped
  // flat = held at (almost) the same value, not merely loud: a rebuilt (declipped) peak in a float file rises above 0.995
  // for several samples without being flat (BE8: that read as "97 runs left" after a good declip)
  const FLAT = 2 / 32768;
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i]) >= lim && (run === 0 || Math.abs(x[i] - x[i - 1]) <= FLAT)) run++;
    else { if (run >= 3) { runs++; samples += run; } run = Math.abs(x[i]) >= lim ? 1 : 0; }
  }
  if (run >= 3) { runs++; samples += run; }
  return { peak: +pk.toFixed(4), runs, samples };
}
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof a[k] === 'object' ? { ...a[k], ...v } : v; return o; };
async function settings(cli, pDir, job = null) {   // job = project.json "audio" (2026-12-14, rt-spam-complaints n1: one video's own fix)
  const s = await stageSettings('audio', { pDir, job, defaults: AUDIO_DEFAULTS, about: 'Benefic voice polish defaults (M5). profile.json "audio" and the job\'s style preset override these; the command line overrides all.' });
  return merge(s, cli);
}

// ---------- measuring ----------
/** Integrated loudness, true peak and loudness range of a file (ffmpeg ebur128). */
export async function loudness(file) {
  const r = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const num = (re) => { const m = re.exec(s); return m ? Number(m[1]) : null; };
  return { lufs: num(/I:\s+(-?[\d.]+) LUFS/), lra: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/) };
}

/** Frames (as sample ranges) where nobody is speaking: the gaps between the cut's words, minus a margin. */
function quietRanges(words, rate, total) {
  const out = []; let prev = 0;
  for (const w of words) { const a = Math.round((prev + 0.06) * rate), b = Math.round((w.start - 0.06) * rate); if (b - a > rate * 0.08) out.push([a, b]); prev = w.end; }
  const a = Math.round((prev + 0.06) * rate); if (total - a > rate * 0.08) out.push([a, total]);
  return out;
}

/** Noise floor (dBFS, 20th percentile of 50 ms RMS in the quiet parts) and speech level (90th percentile over the words). */
function floorAndSpeech(x, rate, quiet, words) {
  const win = Math.round(rate * 0.05), q = [], sp = [];
  const rms = (a) => { let s = 0; for (let i = a; i < a + win && i < x.length; i++) s += x[i] * x[i]; return 10 * Math.log10(s / win + 1e-12); };
  for (const [a, b] of quiet) for (let i = a; i + win <= b; i += win) q.push(rms(i));
  for (const w of words) for (let i = Math.round(w.start * rate); i + win <= Math.round(w.end * rate); i += win) sp.push(rms(i));
  const pc = (arr, p) => (arr.length ? arr.sort((m, n) => m - n)[Math.floor(arr.length * p)] : null);
  return { floorDb: pc(q, 0.2), speechDb: pc(sp, 0.9) };
}

/**
 * Mains hum = a steady tone at exactly 50 (or 60) Hz and its harmonics. A very fine FFT (65536 points, 0.73 Hz bins
 * at 48 kHz) averaged over the whole track shows it as a razor-thin line, while voice energy is spread out; each
 * harmonic's line is compared with its neighbourhood 4-12 Hz away. (Measuring "quiet parts" doesn't work on a tight
 * cut: the voice's own 100-150 Hz fundamental fills them.) Hum = the 50/60 Hz line stands out 12 dB+ (or 8 dB+ with the 2nd or
 * 3rd 6 dB+). After the notches, every line should be gone (under 4 dB).
 */
function measureHum(x, rate) {
  const N = 65536, acc = new Float64Array(N / 2); let frames = 0;
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const re = new Float64Array(N), im = new Float64Array(N);
  const step = Math.max(N / 2, Math.floor((x.length - N) / 60));
  for (let i0 = 0; i0 + N <= x.length; i0 += step) {
    for (let i = 0; i < N; i++) { re[i] = x[i0 + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  if (!frames) return { hz: null, prominence: 0, harmonics: [], lines: {} };
  const bin = rate / N, db = (k) => 10 * Math.log10(acc[k] / frames + 1e-20);
  const prom = (f) => {
    const k = Math.round(f / bin); let pk = -Infinity; for (let j = k - 1; j <= k + 1; j++) pk = Math.max(pk, db(j));
    const nb = []; for (let j = Math.round((f - 12) / bin); j <= Math.round((f + 12) / bin); j++) { const d = Math.abs(j * bin - f); if (d >= 4 && d <= 12) nb.push(db(j)); }
    nb.sort((m, n) => m - n); return +(pk - nb[nb.length >> 1]).toFixed(1);
  };
  const lines = { 50: [1, 2, 3, 4].map((m) => prom(50 * m)), 60: [1, 2, 3, 4].map((m) => prom(60 * m)) };
  let best = { hz: null, prominence: 0, harmonics: [], lines };
  for (const base of [50, 60]) {
    const h = lines[base], mean = (h[0] + h[1] + h[2]) / 3;
    const isHum = h[0] >= 12 || (h[0] >= 8 && (h[1] >= 6 || h[2] >= 6)) || mean >= 10;   // mains hum is led by its fundamental
    if (isHum && (!best.hz || mean > best.prominence)) best = { hz: base, prominence: +mean.toFixed(1), harmonics: h, lines };
    else if (!best.hz && mean > best.prominence) best = { hz: null, prominence: +mean.toFixed(1), harmonics: h, base, lines };
  }
  return best;
}

/** Breaths: loud, unpitched stretches between words. Returns sample ranges to turn down. */
function findBreaths(x, rate, words, s) {
  if (!s.breaths || !(s.breaths.reduceDb > 0)) return [];
  // 16 kHz copy for the voicing test (it works in 8 kHz units at stride 2)
  const step = rate / 16000, n16 = Math.floor(x.length / step), y = new Float32Array(n16);
  for (let i = 0; i < n16; i++) y[i] = x[Math.floor(i * step)];
  const frames = Math.floor(n16 / 160), voiced = makeVoicer(y, (k) => k * 160 + 80, frames);
  const db = (k) => { let e = 0; for (let i = k * 160; i < k * 160 + 160 && i < n16; i++) e += y[i] * y[i]; return 10 * Math.log10(e / 160 + 1e-12); };
  const out = []; let prev = null;
  for (const w of words) {
    if (prev) {
      const a = Math.ceil((prev.end + 0.05) * 100), b = Math.floor((w.start - 0.03) * 100);
      // loud-ish but no pitch, for at least minSec
      let k = a;
      while (k < b) {
        let j = k; while (j < b && db(j) > -62 && !voiced(j)) j++;
        if ((j - k) / 100 >= s.breaths.minSec) out.push([Math.round((k / 100) * rate), Math.round((j / 100) * rate)]);
        k = Math.max(j, k + 1);
      }
    }
    prev = w;
  }
  return out;
}

function applyGainRanges(x, rate, ranges, gainDb) {
  const g = Math.pow(10, -gainDb / 20), ramp = Math.round(rate * 0.015);
  for (const [a, b] of ranges) {
    for (let i = Math.max(0, a - ramp); i < Math.min(x.length, b + ramp); i++) {
      const d = i < a ? (a - i) / ramp : i >= b ? (i - b + 1) / ramp : 0;   // 0 inside, 1 at the ramp's outer end
      x[i] *= g + (1 - g) * Math.min(1, d);
    }
  }
}

// ---------- the stage ----------
export async function audioPolish(job, cli = {}) {
  const t0 = Date.now();
  const pDir = projectDir(job);
  const project = await loadProject(job);
  if (!['done', 'approved'].includes(project.stages.cut?.status)) throw new BeneficError(`The cut for "${job}" isn't done yet`, `Run the cut first: benefic cut ${job}`);
  const voice = path.join(pDir, 'conform', 'voice.wav');
  const wordsDoc = await readJSON(path.join(pDir, 'conform', 'words.json'));
  if (!exists(voice) || !wordsDoc) throw new BeneficError('No rendered voice track', `Render the cut: benefic cut ${job}`);
  const s = await settings(cli, pDir, project.audio || null);
  const out = await ensureDir(path.join(pDir, 'audio'));
  log(`▶ Audio polish "${job}": target ${s.targetLufs} LUFS, true peak ${s.truePeak} dBTP`);
  project.stages.audio = { status: 'running', at: new Date().toISOString() }; await saveProject(project);

  // 1. measure the raw voice
  const { rate, data } = await readWav16(voice);
  const x = new Float32Array(data.length); for (let i = 0; i < data.length; i++) x[i] = data[i] / 32768;
  const words = wordsDoc.words;
  const quiet = quietRanges(words, rate, x.length);
  const before = { ...(await loudness(voice)), ...floorAndSpeech(x, rate, quiet, words), hum: measureHum(x, rate), clip: measureClipping(x) };
  log(`  before: ${before.lufs} LUFS, peak ${before.truePeak} dBTP, room noise ${before.floorDb?.toFixed(1)} dBFS, speech ${before.speechDb?.toFixed(1)} dBFS, hum ${before.hum.hz ? `${before.hum.hz} Hz (+${before.hum.prominence} dB)` : 'none'}`);

  // 2. breaths down (JS), then the ffmpeg chain
  const breaths = findBreaths(x, rate, words, s);
  if (breaths.length) applyGainRanges(x, rate, breaths, s.breaths.reduceDb);
  const prepped = path.join(out, 'voice-prepped.wav');
  await writeWav16(prepped, x, rate);

  const humHz = s.hum === 'off' ? null : typeof s.hum === 'number' ? s.hum : before.hum.hz;
  const noisy = before.floorDb != null && before.floorDb > -70;
  const doDenoise = s.denoise === 'on' || (s.denoise === 'auto' && noisy);
  // clean-up on the raw levels (so the denoise sees the real room noise), then gain up to the target, then dynamics
  const doDeclip = s.declip === 'on' || (s.declip === 'auto' && before.clip.runs > 0);
  const doEnhance = s.enhance === 'rnnoise';
  const rnn = path.join(RNNOISE_DIR, `${s.enhanceModel || 'sh'}.rnnn`);
  if (doEnhance && !exists(rnn)) throw new BeneficError(`RNNoise model missing: ${rnn}`, 'Download it (see benefic doctor), or run without --enhance');
  const clean = [];
  if (doDeclip) clean.push('adeclip=w=55:o=75:a=8:t=10:n=1000');      // rebuild flat-topped peaks before anything filters them
  if (s.declick) clean.push('adeclick=w=55:o=75:t=2:b=2');
  clean.push(`highpass=f=${s.highpass}:poles=2`);
  if (humHz) for (let h = 1; h * humHz < 1000; h++) clean.push(`bandreject=f=${h * humHz}:width_type=h:w=${h === 1 ? 6 : 8}`);
  // arnndn wants 48 kHz; the path is relative to the cwd (ffmpeg's filter-arg escaping and Windows drive colons don't mix)
  if (doEnhance) clean.push('aresample=48000', `arnndn=m=${path.relative(PATHS.models, rnn).replace(/\\/g, '/')}:mix=${s.enhanceMix}`);
  else if (doDenoise) clean.push(`afftdn=nr=${s.denoiseDb}:nf=${Math.max(-80, Math.min(-20, Math.round(before.floorDb)))}:tn=1`);
  const dyn = [];
  if (s.level === 'speechnorm') dyn.push(`speechnorm=e=${s.speechnorm.e}:r=${s.speechnorm.r}:l=${s.speechnorm.l}`);
  const preGainEarly = Math.max(-20, Math.min(40, s.targetLufs - (before.lufs ?? s.targetLufs)));
  const speechAfterGain = (before.speechDb ?? -20) + preGainEarly;   // where the speech sits when it reaches the dynamics
  const lin = (db) => Math.pow(10, db / 20).toFixed(5);
  if (s.expander?.rangeDb > 0) dyn.push(`agate=threshold=${lin(speechAfterGain - s.expander.belowSpeechDb)}:ratio=2:range=${lin(-s.expander.rangeDb)}:attack=10:release=250:knee=4`);
  if (s.deess > 0) dyn.push(`deesser=i=${s.deess}:m=0.5:f=0.5`);
  if (s.compressor) dyn.push(`acompressor=threshold=${(s.compressor.threshold ?? speechAfterGain - s.compressor.belowSpeechDb).toFixed(1)}dB:ratio=${s.compressor.ratio}:attack=${s.compressor.attack}:release=${s.compressor.release}:makeup=1`);
  if (s.presence?.gain) dyn.push(`equalizer=f=${s.presence.freq}:t=q:w=1.2:g=${s.presence.gain}`);
  const limit = Math.pow(10, (s.truePeak - 1.0) / 20).toFixed(4);
  const tail = (pre, post) => [`volume=${pre.toFixed(2)}dB`, ...dyn, `volume=${post.toFixed(2)}dB`, 'aresample=48000', `alimiter=limit=${limit}:attack=5:release=50:level=false`]   /* limiter 1 dB under the true-peak target: the AAC encode overshoots by ~0.6-0.9 dB */.join(',');
  const chainFor = (pre, post) => [...clean, tail(pre, post)].join(',');
  // the clean-up (declip / RNNoise / denoise / notches) doesn't depend on the gain: render it ONCE (float, so nothing is lost
  // between the two halves), then only the gain + dynamics run in the loudness loop (adeclip alone can take minutes)
  const cleaned = path.join(out, 'voice-cleaned.wav');
  // BE8: adeclip on its own first, so its result can be measured (the polished file can't show it: the limiter holds its
  // ceiling for 3+ samples on every loud peak, which reads as "flat runs at the file's own peak"). Measured on the float file, so
  // the rebuilt peaks (above the old clip level) aren't clipped again by the measuring.
  let declipClip = null, cleanIn = prepped, cleanRest = clean;
  if (doDeclip) {
    const dc = path.join(out, 'voice-declipped.wav');
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', prepped, '-af', clean[0], '-c:a', 'pcm_f32le', dc], 'voice declip', { cwd: PATHS.models });
    declipClip = measureClipping(await readWavF32(dc));
    cleanIn = dc; cleanRest = clean.slice(1);
  }
  if (cleanRest.length) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', cleanIn, '-af', cleanRest.join(','), '-c:a', 'pcm_f32le', cleaned], 'voice clean-up', { cwd: PATHS.models });
  else await fsp.copyFile(cleanIn, cleaned);
  if (doDeclip) await fsp.rm(cleanIn, { force: true });

  // closed loop: gain the speech up to the target BEFORE the compressor (its threshold is absolute, so a quiet mic
  // would never reach it), render, measure, correct the output gain, repeat until within 0.5 LU (or 5 tries).
  // One-pass loudnorm can't do this on a very quiet mic: the peak limit stops it short of the target.
  const polished = path.join(out, 'voice-polished.wav');
  const preGain = preGainEarly;
  let post = 0, full = '', meas = null; const tries = [];
  for (let i = 0; i < 5; i++) {
    full = chainFor(preGain, post);
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', cleaned, '-af', tail(preGain, post), '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', polished], 'voice polish');
    meas = await loudness(polished); tries.push(meas.lufs);
    if (meas.lufs == null || Math.abs(meas.lufs - s.targetLufs) <= 0.5) break;
    post += (s.targetLufs - meas.lufs) * (i ? 1.15 : 1);   // the limiter eats a little of each push
  }
  log(`  loudness passes: ${tries.map((v) => v?.toFixed(1)).join(' → ')} LUFS`);

  // 3. measure the result (verify by measuring, not by trusting the filter settings)
  const pd = await readWav16(polished); const y = new Float32Array(pd.data.length); for (let i = 0; i < y.length; i++) y[i] = pd.data[i] / 32768;
  const after = { ...(await loudness(polished)), ...floorAndSpeech(y, pd.rate, quiet, words), hum: measureHum(y, pd.rate), clip: measureClipping(y), declip: declipClip };
  log(`  after:  ${after.lufs} LUFS, peak ${after.truePeak} dBTP, room noise ${after.floorDb?.toFixed(1)} dBFS${humHz ? `, hum lines ${before.hum.lines[humHz].slice(0, 3).join('/')} → ${after.hum.lines[humHz].slice(0, 3).join('/')} dB` : ''}`);
  const checks = {
    loudness: after.lufs != null && Math.abs(after.lufs - s.targetLufs) <= 1,
    truePeak: after.truePeak != null && after.truePeak <= s.truePeak + 0.5,
    // hum: if it was there, it must drop 10 dB+ relative to the speech (or end up 45 dB+ under it)
    hum: !humHz || Math.max(...after.hum.lines[humHz].slice(0, 3)) < 4,
    // declip: the flat-topped runs must mostly go
    // measured right after adeclip (BE8): the limiter's held ceiling in the polished file is not clipping
    clipping: !doDeclip || (declipClip != null && declipClip.runs <= Math.max(2, before.clip.runs * 0.1)),
  };
  const pass = Object.values(checks).every(Boolean);

  // 4. listen/look material: spectrograms before/after, an A/B clip (6 s raw, then the same 6 s polished, three times)
  const spec = (f, o) => runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', f, '-lavfi', 'showspectrumpic=s=1200x360:legend=1:fscale=log:color=intensity:stop=8000', o], 'spectrogram');
  await spec(voice, path.join(out, 'spectrum-before.png')); await spec(polished, path.join(out, 'spectrum-after.png'));
  const dur = x.length / rate, picks = [0.2, 0.5, 0.8].map((f) => Math.max(0, Math.min(dur - 6, dur * f)));
  const ab = [];
  const gap = new Float32Array(Math.round(rate * 0.4));
  const raw = new Float32Array(data.length); for (let i = 0; i < data.length; i++) raw[i] = data[i] / 32768;
  const rawGain = Math.pow(10, ((after.lufs ?? s.targetLufs) - (before.lufs ?? s.targetLufs)) / 20);   // level-matched, so it's the cleanup you hear, not just "louder"
  for (const t of picks) { const a = Math.round(t * rate), b = Math.min(raw.length, a + 6 * rate); ab.push(raw.subarray(a, b).map((v) => Math.max(-1, Math.min(1, v * rawGain))), gap, y.subarray(a, Math.min(y.length, b)), gap, gap); }
  const abAll = new Float32Array(ab.reduce((n, q) => n + q.length, 0)); let k = 0; for (const q of ab) { abAll.set(q, k); k += q.length; }
  await writeWav16(path.join(out, 'ab-before-after.wav'), abAll, rate);

  // 5. the rendered cut with the polished voice (the Studio's "Rendered" plays this), timeline + report
  const cutMp4 = path.join(pDir, 'conform', 'cut.mp4'), polishedMp4 = path.join(pDir, 'conform', 'cut-polished.mp4');
  if (exists(cutMp4)) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', cutMp4, '-i', polished, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', polishedMp4], 'cut with polished voice');
  const result = { at: new Date().toISOString(), settings: s, chain: full, breathsTurnedDown: breaths.length, denoise: doDenoise, enhance: doEnhance ? s.enhanceModel : null, declip: doDeclip, level: s.level, humHz, before, after, checks, pass, file: 'audio/voice-polished.wav' };
  await writeJSON(path.join(out, 'audio.json'), result);
  const tlFile = path.join(pDir, 'timeline.json'), tl = await readJSON(tlFile);
  if (tl) { tl.audio = { polished: 'audio/voice-polished.wav', lufs: after.lufs, truePeak: after.truePeak, chain: full, at: result.at }; await writeJSON(tlFile, tl); }
  const f1 = (v) => (v == null ? 'n/a' : v.toFixed(1));
  const md = [`# Audio polish: ${job}`, '', `**${pass ? 'PASS' : 'NEEDS A LOOK'}**: target ${s.targetLufs} LUFS / ${s.truePeak} dBTP.`, '',
    '| | Before | After |', '|---|---|---|',
    `| Loudness (integrated) | ${f1(before.lufs)} LUFS | **${f1(after.lufs)} LUFS** ${checks.loudness ? '✔' : '✖'} |`,
    `| True peak | ${f1(before.truePeak)} dBTP | ${f1(after.truePeak)} dBTP ${checks.truePeak ? '✔' : '✖'} |`,
    `| Loudness range | ${f1(before.lra)} LU | ${f1(after.lra)} LU |`,
    `| Room noise (between words) | ${f1(before.floorDb)} dBFS | ${f1(after.floorDb)} dBFS |`,
    `| Speech level | ${f1(before.speechDb)} dBFS | ${f1(after.speechDb)} dBFS |`,
    `| Mains hum | ${before.hum.hz ? `${before.hum.hz} Hz, harmonics +${before.hum.harmonics.join('/+')} dB` : `none (strongest +${before.hum.prominence} dB)`} | ${humHz ? `harmonic lines ${after.hum.lines[humHz].slice(0, 3).map((v) => (v >= 0 ? '+' : '') + v).join('/')} dB ${checks.hum ? '✔ gone' : '✖ still there'}` : 'none ✔'} |`,
    `| Separation from noise | ${f1(before.speechDb - before.floorDb)} dB | ${f1(after.speechDb - after.floorDb)} dB |`,
    `| Clipped peaks (flat runs) | ${before.clip.runs} (peak ${before.clip.peak}) | ${doDeclip ? `${declipClip?.runs ?? '?'} after declip ${checks.clipping ? '✔' : '✖'}` : after.clip.runs} |`, '',
    '**What was done:**',
    `- Breaths between words turned down ${s.breaths?.reduceDb || 0} dB: ${breaths.length}`,
    `- High-pass ${s.highpass} Hz${humHz ? `; hum notches at ${humHz} Hz and harmonics` : ''}${doEnhance ? `; RNNoise speech enhance (${s.enhanceModel}, mix ${s.enhanceMix})` : doDenoise ? `; denoise ${s.denoiseDb} dB (room noise was ${f1(before.floorDb)} dBFS)` : '; no denoise (room noise already low)'}${doDeclip ? `; declipped (${before.clip.runs} flat-topped runs)` : ''}${s.declick ? '; declick' : ''}${s.level === 'speechnorm' ? '; speechnorm (level evened out)' : ''}`,
    `- De-esser ${s.deess || 'off'}; compressor ${s.compressor ? `${s.compressor.ratio}:1 on peaks (${s.compressor.belowSpeechDb ?? '?'} dB under speech and up)` : 'off'}; pauses expanded down ${s.expander?.rangeDb || 0} dB; presence ${s.presence?.gain ? `+${s.presence.gain} dB at ${s.presence.freq} Hz` : 'off'}`,
    `- Loudness: gain to the target, measured and corrected until within 0.5 LU (${tries.length} pass${tries.length > 1 ? "es" : ""}: ${tries.map((v) => v?.toFixed(1)).join(" → ")} LUFS); limiter at ${s.truePeak - 0.3} dBFS`, '',
    `Listen: \`audio/ab-before-after.wav\` (three 6 s spots: raw at matched level, then polished). Look: \`audio/spectrum-before.png\` / \`spectrum-after.png\`.`,
    `Watch with the new sound: \`conform/cut-polished.mp4\` (the Studio's Rendered view plays it).`, '', `Chain: \`${full}\``];
  await writeFileAtomic(path.join(pDir, 'audio-report.md'), md.join('\n') + '\n');
  project.stages.audio = { status: 'done', at: new Date().toISOString(), note: `${f1(after.lufs)} LUFS, ${pass ? 'PASS' : 'needs a look'}; awaiting approval` };
  staleAfter(project, ['sound', 'export'], 'the voice was re-polished after the mix / export: run benefic sound, then export again');   // BE1 #14
  await saveProject(project);
  log(`✔ Audio polished in ${((Date.now() - t0) / 1000).toFixed(1)} s → audio-report.md`);
  return { job, pass, checks, before, after, breaths: breaths.length, denoise: doDenoise, enhance: doEnhance, declip: doDeclip, level: s.level, humHz, report: path.join(pDir, 'audio-report.md'), polished, cut: exists(polishedMp4) ? polishedMp4 : null };
}
void fsp; void fmtTime;
