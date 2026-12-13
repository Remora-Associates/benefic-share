// M27: a fixed frame budget for LOOKING at a video (a reference, a fetched clip, a finished export), so watching never
// costs more than a few contact sheets: at most 2 frames a second, at most 100 frames in all, 20 tiles per sheet with
// the source time burnt in. A named range (--section 1:02-1:10) gets the denser 2 fps inside it.
// `benefic frames <video|job> [--section a-b] [--max 100] [--tile 320]` → .cache/tmp/frames/<name>/sheet-NN.jpg
import path from 'node:path';
import fsp from 'node:fs/promises';
import { ROOT, FFMPEG, runOk, ensureDir, exists, slug, BeneficError, readJSON } from './util.mjs';
import { probe } from './probe.mjs';
import { timestampFont } from './visuals.mjs';

/** frames to take for `dur` seconds: { fps, count } (≤ 2 fps, ≤ max frames, ≥ 6 frames). */
export function frameBudget(dur, { max = 100, maxFps = 2 } = {}) {
  const fps = Math.min(maxFps, max / Math.max(dur, 0.1));
  const count = Math.max(Math.min(6, Math.ceil(dur * maxFps)), Math.min(max, Math.round(dur * fps)));
  return { fps: +fps.toFixed(4), count };
}

const toSec = (s) => String(s).split(':').reduce((t, x) => t * 60 + Number(x), 0);

export async function frames(target, { section, max = 100, tile = 320, cols = 5, rows = 4 } = {}) {
  let file = target;
  if (!exists(file)) {   // a job name: its newest preview
    const c = ['cut-mix.mp4', 'cut-gfx.mp4', 'cut-graded.mp4', 'cut.mp4'].map((f) => path.join(ROOT, 'projects', target, 'conform', f)).filter(exists);
    const st = await Promise.all(c.map(async (f) => [(await fsp.stat(f)).mtimeMs, f]));
    file = st.sort((a, b) => b[0] - a[0])[0]?.[1];
    if (!file) throw new BeneficError(`No video "${target}"`, 'Give a file path, or a job that has a preview in conform/.');
  }
  const pr = await probe(file); const total = pr.duration || 0;
  let t0 = 0, t1 = total;
  if (section) { const [a, b] = String(section).split('-'); t0 = toSec(a); t1 = Math.min(total, toSec(b)); }
  if (!(t1 > t0)) throw new BeneficError('Empty range', 'Use --section m:ss-m:ss inside the video.');
  const b = frameBudget(t1 - t0, { max });
  const outDir = await ensureDir(path.join(ROOT, '.cache', 'tmp', 'frames', slug(path.basename(file, path.extname(file))) + (section ? `-${slug(section)}` : '')));
  for (const f of await fsp.readdir(outDir)) if (/^sheet-\d+\.jpg$/.test(f)) await fsp.rm(path.join(outDir, f));
  const font = timestampFont();
  const per = cols * rows;
  const vf = [`fps=${b.fps}`, `scale=${tile}:-2`,
    ...(font ? [`drawtext=fontfile='${font}':text='%{pts\\:hms\\:${t0.toFixed(3)}}':x=5:y=5:fontsize=${Math.round(tile / 16)}:fontcolor=yellow:box=1:boxcolor=black@0.65:boxborderw=3`] : []),
    `pad=iw+6:ih+6:3:3:black`, `tile=${cols}x${rows}`].join(',');
  await runOk(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t0), '-t', String(t1 - t0), '-i', file, '-vf', vf, '-frames:v', String(Math.ceil(b.count / per)), '-q:v', '4', path.join(outDir, 'sheet-%02d.jpg')], 'contact sheets');
  const sheets = (await fsp.readdir(outDir)).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort().map((f) => path.join(outDir, f));
  return { file, from: t0, to: t1, fps: b.fps, frames: b.count, sheets };
}
