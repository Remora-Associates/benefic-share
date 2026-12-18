// Shared bits for the M45-M50 motion tests: a throwaway kallaway job (copied from _m15-gfx like the K3 test: its cut,
// words and face boxes are only READ), the graphics page in a headless browser, kw-scene graphics rendered at any times
// or as a video, and contact sheets.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, runOk } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';

export const W = 1080, H = 1920;
export const OUT = path.join(PATHS.tmp, 'm4x'); fs.mkdirSync(OUT, { recursive: true });
export const TPL = path.join(ROOT, 'presets', 'kallaway', 'templates', 'kw-scene.js');
const SRC = path.join(ROOT, 'projects', '_m15-gfx');
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
const pageUrl = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href;
const fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/';
process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) return; throw e; });

/** A throwaway kallaway job `projects/<job>` (never the source job). Returns its folder. */
export function makeJob(job) {
  const TD = path.join(ROOT, 'projects', job);
  for (const d of ['plan', 'conform', 'analysis', 'gfx']) fs.mkdirSync(path.join(TD, d), { recursive: true });
  const proj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); proj.job = job; proj.preset = 'kallaway'; delete proj.stages.graphics; delete proj.mix; delete proj.kit;
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(proj, null, 2));
  for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json', 'analysis/faces.json']) fs.copyFileSync(path.join(SRC, f), path.join(TD, f));
  const cut = path.join(TD, 'conform', 'cut.mp4');
  if (!fs.existsSync(cut)) { try { fs.linkSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } catch { fs.copyFileSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } }
  const st = fs.statSync(path.join(SRC, 'conform', 'cut.mp4')); fs.utimesSync(cut, st.atime, st.mtime);
  return TD;
}

/** Beats + gfx.json for a list of [id, scene, said, items[[text, dt]], dur] (fullscreen panel beats, 7 s apart from 2 s). */
export function writeBeats(TD, job, list) {
  const beats = list.map(([id, , said, items, dur = 5.6], j) => { const on = 2 + 7 * j; return { id, treatment: 'fullscreen', kind: 'diagram', layout: 'full', said, on, off: on + dur, anchor: { word: 0, t: on },
    items: (items || [['x', 0]]).map(([text, dt]) => ({ text, t: +(on + dt).toFixed(3) })), count: null, broll: null, first: 0, last: 0, start: on, end: on + dur }; });
  fs.writeFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), JSON.stringify({ job, format: '9:16', pass: true, errors: [], beats }, null, 1));
  const graphics = {}; list.forEach(([id, scene]) => { graphics[id] = { template: 'kw-scene', params: { scene } }; });
  fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify({ captions: { on: false }, graphics, skip: [] }, null, 2));
  return beats;
}

/** A graphic object for the page without a build (like the K3 replica): one panel beat of `dur` s. */
export const graphic = (TD, id, scene, dur, said = 'x') => ({ id, template: 'kw-scene', on: 0, off: dur, dur, panel: true, layout: 'full', items: [{ text: 'x', t: 0 }], params: { scene }, said,
  region: { x: 0, y: 0, w: W, h: H }, safe: { x: 60, y: 220, w: 870, h: 1220 }, avoid: null, script: path.relative(TD, TPL).split(path.sep).join('/') });

export async function page(profile = 'm4x-test') {
  const browser = await launch({ width: W, height: H, profile });
  const pg = await browser.newPage();
  await pg.size(W, H);
  let n = 0;
  return {
    pg, close: () => browser.close(),
    async load(g, design, base) {
      const tag = `c${++n}`;
      await pg.goto(`${pageUrl}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
      const bundle = { format: '9:16', W, H, fps: 30, design, fontBase, base: pathToFileURL(base).href + '/', graphics: [g] };
      await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'beat', beat: ${JSON.stringify(g.id)} })`);
    },
    async shot(t) { await pg.eval(`MG.seek(${(+t).toFixed(4)}); ${raf}`); return pg.png(); },
    eval: (s) => pg.eval(s),
  };
}

/** Frames of the loaded graphic at fps over [a, b) as an mp4 (black under it, like the panel). Returns the file. */
export async function renderVideo(P, out, { fps = 30, a = 0, b = 1, scale = 540 } = {}) {
  const dir = out + '_frames'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const n = Math.round((b - a) * fps);
  for (let i = 0; i < n; i++) fs.writeFileSync(path.join(dir, `f${String(i).padStart(4, '0')}.png`), await P.shot(a + i / fps));
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.png'), '-f', 'lavfi', '-i', `color=black:s=${W}x${H}:r=${fps}`,
    '-filter_complex', `[1:v][0:v]overlay=shortest=1,scale=${scale}:-2,format=yuv420p`, '-c:v', 'libx264', '-crf', '16', '-r', String(fps), out], 'render video');
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

/** A contact sheet from PNG buffers. */
export async function sheet(pngs, out, cols, w = 360) {
  const dir = out + '_sheet'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  pngs.forEach((b, i) => fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, '0')}.png`), b));
  const rows = Math.ceil(pngs.length / cols);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, 'f%03d.png'), '-vf', `scale=${w}:-2,pad=iw+6:ih+6:3:3:color=0x404040,tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '3', out], 'sheet');
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

export function tally() {
  const results = [];
  const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
  const done = () => { const failed = results.filter((x) => !x).length; console.log(`\n${results.length - failed}/${results.length} passed`); process.exitCode = failed ? 1 : 0; };
  return { ok, done };
}
