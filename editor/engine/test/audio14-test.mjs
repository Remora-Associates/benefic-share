// M14 test: the new voice-polish options, measured on a copy of a real cut voice (never the job itself).
//   node engine/test/audio14-test.mjs [source-job]     (default _test-raw)
// 1. default chain: passes, and auto-declip stays off on a clean voice
// 2. --enhance (RNNoise): passes, room noise at least as low as the FFT denoise, speech/noise separation not worse
// 3. --level (speechnorm): passes, loudness range not wider than the default's
// 4. a planted clipped voice (peaks driven 1.6x over full scale, hard-clipped): auto-declip turns on and removes most flat-topped runs
// Throwaway projects projects/_audio14-test{,-clip} are removed at the end.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/util.mjs';
import { audioPolish } from '../lib/polish.mjs';
import { readWav16, writeWav16 } from '../lib/speech.mjs';

const SRC = path.join(ROOT, 'projects', process.argv[2] || '_test-raw', 'conform');
const JOBS = ['_audio14-test', '_audio14-test-clip'];
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const f1 = (v) => (v == null ? 'n/a' : v.toFixed(1));
const setup = async (job, voiceXform) => {
  const P = path.join(ROOT, 'projects', job); fs.rmSync(P, { recursive: true, force: true });
  fs.mkdirSync(path.join(P, 'conform'), { recursive: true });
  fs.copyFileSync(path.join(SRC, 'words.json'), path.join(P, 'conform', 'words.json'));
  if (voiceXform) { const { rate, data } = await readWav16(path.join(SRC, 'voice.wav')); const x = new Float32Array(data.length); for (let i = 0; i < x.length; i++) x[i] = voiceXform(data[i] / 32768); await writeWav16(path.join(P, 'conform', 'voice.wav'), x, rate); }
  else fs.copyFileSync(path.join(SRC, 'voice.wav'), path.join(P, 'conform', 'voice.wav'));
  fs.writeFileSync(path.join(P, 'project.json'), JSON.stringify({ benefic: 1, job, stages: { cut: { status: 'done' } } }, null, 2));
};
try {
  await setup(JOBS[0]);
  const base = await audioPolish(JOBS[0], {});
  ok('default chain passes', base.pass, `${f1(base.after.lufs)} LUFS, noise ${f1(base.before.floorDb)} → ${f1(base.after.floorDb)} dBFS, LRA ${f1(base.after.lra)} LU, denoise ${base.denoise ? 'on' : 'off'}`);
  ok('auto-declip stays off on a clean voice', !base.declip, `${base.before.clip.runs} flat runs, peak ${base.before.clip.peak}`);
  const sep = (r) => r.after.speechDb - r.after.floorDb;

  const enh = await audioPolish(JOBS[0], { enhance: 'rnnoise' });
  ok('--enhance (RNNoise) passes', enh.pass && enh.enhance, `${f1(enh.after.lufs)} LUFS`);
  ok('--enhance: room noise as low as the FFT denoise (±1 dB) or lower', enh.after.floorDb <= base.after.floorDb + 1, `${f1(base.after.floorDb)} → ${f1(enh.after.floorDb)} dBFS`);
  ok('--enhance: speech/noise separation not worse (−1 dB)', sep(enh) >= sep(base) - 1, `${f1(sep(base))} → ${f1(sep(enh))} dB`);

  const lev = await audioPolish(JOBS[0], { level: 'speechnorm' });
  ok('--level (speechnorm) passes', lev.pass, `${f1(lev.after.lufs)} LUFS`);
  ok('--level: loudness range not wider than default (+0.5 LU)', lev.after.lra <= base.after.lra + 0.5, `${f1(base.after.lra)} → ${f1(lev.after.lra)} LU`);

  // clip relative to the voice's own peak: its loudest moments go 1.6x over full scale (a hot mic, not a destroyed one)
  const { data: d0 } = await readWav16(path.join(SRC, 'voice.wav')); let pk = 0; for (const v of d0) pk = Math.max(pk, Math.abs(v) / 32768);
  const g = 1.6 / Math.max(0.01, pk);
  await setup(JOBS[1], (v) => Math.max(-1, Math.min(1, v * g)));
  const clip = await audioPolish(JOBS[1], {});
  ok('planted clipping is measured', clip.before.clip.runs > 50, `${clip.before.clip.runs} flat-topped runs`);
  ok('auto-declip turns on and removes most of them', clip.declip && clip.checks.clipping, `${clip.before.clip.runs} → ${clip.after.declip?.runs ?? clip.after.clip.runs} runs (measured after adeclip)`);
  ok('clipped voice still reaches the target', clip.checks.loudness && clip.checks.truePeak, `${f1(clip.after.lufs)} LUFS, ${f1(clip.after.truePeak)} dBTP`);
} finally {
  for (const j of JOBS) fs.rmSync(path.join(ROOT, 'projects', j), { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
