// Sync unit checks on synthetic envelopes-from-audio:
//  1. unrelated audio must NOT match (confidence 'none')
//  2. a long clip against a recorder whose clock runs 100 ppm slow must report ~drift
import { syncEnvelope } from '../lib/audio.mjs';
import { syncEnvelopes, measureDrift } from '../lib/sync.mjs';

const SR = 8000;
function speech(dur, seed, speed = 1) {
  // speed > 1 = this device's clock runs fast, so the same speech lands earlier in its samples
  const N = Math.floor(SR * dur); const pcm = new Float32Array(N);
  const mk = (seed0) => { let s = seed0; return () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296); };
  const rnd = mk(seed), noise = mk(seed ^ 0x5bd1e995); // separate streams: layout vs per-sample noise
  let t = 0.2;
  while (t < dur * speed - 0.5) {
    const len = 0.08 + rnd() * 0.24, f0 = 110 + rnd() * 120, amp = 0.2 + rnd() * 0.5;
    const a = Math.floor((t / speed) * SR), b = Math.min(N, Math.floor(((t + len) / speed) * SR));
    for (let i = a; i < b; i++) { const u = (i - a) / Math.max(1, b - a); pcm[i] = amp * Math.sin(Math.PI * u) * (Math.sin(2 * Math.PI * f0 * i / SR) + 0.3 * (noise() * 2 - 1)); }
    t += len + (rnd() < 0.15 ? 0.35 + rnd() * 0.6 : 0.04 + rnd() * 0.16);
  }
  for (let i = 0; i < N; i++) pcm[i] += (noise() * 2 - 1) * 0.005;
  return pcm;
}
let fails = 0;
const check = (name, ok, info) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${JSON.stringify(info)}`); if (!ok) fails++; };

// 1. Unrelated
{
  const rec = syncEnvelope(speech(120, 111), SR), clip = syncEnvelope(speech(30, 999), SR);
  const r = syncEnvelopes(rec.env, clip.env, rec.rate);
  check('unrelated audio rejected', r.confidence === 'none', r);
}
// 2. Drift: recorder 300 s, clip = recorder[60 .. 260] but recorder clock 100 ppm slow
{
  const master = speech(320, 4242);
  const recPcm = speech(320, 4242, 1 - 100e-6); // same speech, slower clock
  const clipPcm = master.subarray(60 * SR, 260 * SR);
  const rec = syncEnvelope(recPcm, SR), clip = syncEnvelope(clipPcm, SR);
  const r = syncEnvelopes(rec.env, clip.env, rec.rate);
  const d = measureDrift(rec.env, clip.env, rec.rate, r.offsetSec);
  // expected drift over the measured span: ~ -100 ppm (recorder slow => speech later in camera time)
  check('long clip synced', r.confidence !== 'none' && Math.abs(r.offsetSec - 60) < 0.05, r);
  check('drift detected (~100 ppm)', d && Math.abs(Math.abs(d.ppm) - 100) < 40, d);
}
process.exitCode = fails ? 1 : 0;
