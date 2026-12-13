// Builds inbox/_test-intake with known answers, to check intake end to end.
//   raw/clipA.mp4      16:9 30 fps, audio = master[12.000 .. 37.000]   -> expect offset 12.000
//   raw/clipB.mov      9:16 29.97 fps, audio = master[41.250 .. 61.250] -> expect offset 41.250
//   raw/clipC_vfr.mp4  variable frame rate, no audio                  -> expect VFR + no-audio warnings
//   audio/recorder.wav master with different EQ + hiss (the "lav recorder")
//   broll/still.png, broll/cutaway.mp4, music/bed.mp3, notes.txt (should be skipped)
import path from 'node:path';
import fsp from 'node:fs/promises';
import os from 'node:os';
import { ROOT, FFMPEG, runOk, ensureDir } from '../lib/util.mjs';

const job = path.join(ROOT, 'inbox', '_test-intake');
const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'benefic-fx-'));
const ff = (args, what) => runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...args], what);
for (const d of ['raw', 'audio', 'broll', 'music']) await ensureDir(path.join(job, d));

// Master "speech-like" track: random syllables (voiced tone + breathy noise, random pitch,
// 80-320 ms long) separated by random gaps, from a seeded RNG so the fixture is repeatable.
const master = path.join(tmp, 'master.wav');
{
  const SR = 48000, DUR = 75, N = SR * DUR;
  const pcm = new Float32Array(N);
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  let t = 0.3;
  while (t < DUR - 0.5) {
    const len = 0.08 + rnd() * 0.24, f0 = 110 + rnd() * 120, amp = 0.25 + rnd() * 0.5;
    const a = Math.floor(t * SR), b = Math.min(N, Math.floor((t + len) * SR));
    for (let i = a; i < b; i++) {
      const u = (i - a) / (b - a), env = Math.sin(Math.PI * u) ** 0.7, ph = 2 * Math.PI * f0 * (i / SR);
      pcm[i] = amp * env * (0.6 * Math.sin(ph) + 0.25 * Math.sin(2 * ph) + 0.15 * Math.sin(3 * ph) + 0.2 * (rnd() * 2 - 1));
    }
    t += len + (rnd() < 0.15 ? 0.35 + rnd() * 0.6 : 0.04 + rnd() * 0.16); // word gaps + occasional pauses
  }
  const buf = Buffer.alloc(44 + N * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  await fsp.writeFile(master, buf);
}

await ff(['-i', master, '-f', 'lavfi', '-i', 'anoisesrc=c=white:r=48000:a=0.01:d=75:s=3',
  '-filter_complex', '[0]highpass=f=150,volume=0.9[a];[a][1]amix=inputs=2:normalize=0[o]', '-map', '[o]', '-ac', '2', path.join(job, 'audio', 'recorder.wav')], 'recorder');

async function clip(out, size, fps, from, dur) {
  await ff(['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${fps}:d=${dur}`, '-ss', String(from), '-t', String(dur), '-i', master,
    '-f', 'lavfi', '-i', `anoisesrc=c=brown:r=48000:a=0.02:d=${dur}:s=11`,
    '-filter_complex', '[1]lowpass=f=5000,volume=0.5[a];[a][2]amix=inputs=2:normalize=0[o]',
    '-map', '0:v', '-map', '[o]', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', out], `clip ${out}`);
}
await clip(path.join(job, 'raw', 'clipA.mp4'), '1920x1080', '30', 12.0, 25);
await clip(path.join(job, 'raw', 'clipB.mov'), '1080x1920', '30000/1001', 41.25, 20);

// VFR: jitter timestamps (still monotonic), no audio.
await ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=12', '-vf', "setpts='(N/30+0.009*sin(N*1.7))/TB'",
  '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(job, 'raw', 'clipC_vfr.mp4')], 'vfr clip');

await ff(['-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:d=1', '-frames:v', '1', path.join(job, 'broll', 'still.png')], 'still');
await ff(['-f', 'lavfi', '-i', 'mandelbrot=s=1280x720:r=25', '-t', '6', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(job, 'broll', 'cutaway.mp4')], 'cutaway');
await ff(['-f', 'lavfi', '-i', 'sine=f=220:d=30', '-f', 'lavfi', '-i', 'sine=f=277:d=30', '-filter_complex', 'amix=inputs=2', '-c:a', 'libmp3lame', '-b:a', '192k', path.join(job, 'music', 'bed.mp3')], 'music');
await fsp.writeFile(path.join(job, 'notes.txt'), 'not media, should be skipped\n');
await fsp.rm(tmp, { recursive: true, force: true });
console.log(`Fixture ready: ${job}\nExpected: clipA @ 12.000 s, clipB @ 41.250 s, clipC VFR + no audio.`);
