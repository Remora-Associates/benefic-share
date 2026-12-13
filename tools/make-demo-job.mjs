// Builds projects/_demo-headset: the Magnific headset clip as a 9:16 540x960 25 fps preview source for `benefic library`.
import path from 'node:path';
import fsp from 'node:fs/promises';
const ROOT = 'Z:/Remora Associates/CLAUDE CODE/OS SYSTEM/EDITOR/Benefic';
const lib = (m) => import('file:///' + path.join(ROOT, 'engine', 'lib', m).replace(/\\/g, '/'));
const { FFMPEG, runOk, writeJSON, ensureDir, readJSON } = await lib('util.mjs');
const { PY } = await lib('stt.mjs');
const { computeMattes } = await lib('matte.mjs');

const SRC = process.argv[2];
const job = path.join(ROOT, 'projects', '_demo-headset');
for (const d of ['conform', 'analysis', 'gfx/matte']) await ensureDir(path.join(job, d));
const cut = path.join(job, 'conform', 'cut.mp4');

// 1. 9:16 centre crop, 25 fps, forward + reverse (16 s), silent stereo track (the cut normally has the voice)
await runOk(FFMPEG, ['-y', '-v', 'error', '-i', SRC, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
  '-filter_complex', '[0:v]crop=ih*9/16:ih,scale=540:960:flags=lanczos,fps=25,setsar=1,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0,format=yuv420p[v]',
  '-map', '[v]', '-map', '1:a', '-t', '16', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-c:a', 'aac', '-b:a', '128k', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', cut], 'demo cut');

// 2. demo caption words (neutral text, even timing from 0.4 s)
const text = 'This is a Benefic preview. Every style, caption and graphic you see here is rendered by the real engine over this one clip, so you can compare them side by side before you pick one for your own footage.'.split(' ');
let t = 0.4; const words = text.map((w, i) => { const d = 0.16 + w.length * 0.035; const o = { i, text: w, start: +t.toFixed(3), end: +(t + d).toFixed(3), clip: 'demo', src: 0 }; t += d + (/[.,]$/.test(w) ? 0.28 : 0.06); return o; });
await writeJSON(path.join(job, 'conform', 'words.json'), { job: '_demo-headset', fps: '25/1', words });
console.log('words end at', t.toFixed(2), 's');

// 3. face boxes every 0.5 s (YuNet)
const faces = path.join(job, 'analysis', 'faces.json');
await runOk(PY, [path.join(ROOT, 'engine', 'py', 'faces.py'), cut, faces, '0.5', FFMPEG], 'face detection', { env: { PYTHONIOENCODING: 'utf-8' }, lock: 'gpu' });
const F = await readJSON(faces); console.log('faces:', F.frames.length, 'frames,', F.frames.filter((f) => f.face).length, 'with a face');

// 4. the two matte windows the library previews use (background: BG1, words-behind: B01)
await computeMattes(cut, 25, [{ name: 'BG1', a: 13, b: 51 }, { name: 'B01', a: 13, b: 85 }], path.join(job, 'gfx', 'matte'));
console.log('mattes done');
await fsp.writeFile(path.join(job, 'README.txt'), 'Preview source for benefic library (BENEFIC_LIBRARY_JOB=_demo-headset). Footage: 0_Man_Headset_1280x720.mp4 (Magnific stock), 9:16 crop, forward+reverse 16 s. Rebuilt by make-demo-job.mjs.\n');
