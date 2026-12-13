// M8 test: the Studio's live grade (WebGL, same LUT) matches the rendered grade on a frame comparison.
//   node engine/test/studio-grade-test.mjs [job]     (Studio server running; the job graded: benefic grade <job>)
// For a few frames: the live monitor (proxies + WebGL LUT + vignette) vs conform/cut-graded.mp4, compared as
// 9×16 block averages (motion-tolerant). Baseline = the same comparison ungraded (live vs the ungraded cut): the grade
// must add next to nothing on top of the baseline. And the grade's EFFECT on the frame colour (live: grade on − off;
// render: graded − ungraded file) must agree: the browser decodes video ~2 levels brighter than ffmpeg, so absolute colours
// can't be compared, but the shift the grade makes can.
// Then the Grade tab: pick a strong look, Save & render, and the comparison must hold for the new look too; restored after.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch } from '../lib/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const OUT = path.join(ROOT, '.cache', 'tmp', 'studio-test'); fs.mkdirSync(OUT, { recursive: true });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const gradeFile = path.join(P, 'grade', 'grade.json'), gradeBak = fs.readFileSync(gradeFile, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const BW = 9, BH = 16;

/** Block averages of a frame of a file at t (BT.709 decode, like the grade pipeline). */
function fileBlocks(file, t) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-ss', t.toFixed(4), '-i', file, '-frames:v', '1', '-vf', `scale=${BW}:${BH}:flags=area:in_color_matrix=bt709:in_range=tv,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 20 });
  return [...r.stdout];
}
const diff = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;
/** Whole-frame colour (mean R, G, B): motion and sub-pixel alignment cancel out, the grade's colour shift does not. */
const means = (a) => [0, 1, 2].map((c) => { let s = 0, n = 0; for (let i = c; i < a.length; i += 3) { s += a[i]; n++; } return s / n; });

const browser = await launch({ width: 1600, height: 1000, profile: 'studio-grade-test' });
const pg = await browser.newPage();
await pg.size(1600, 1000);
const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.eval(`!!(${expr})`).catch(() => false)) return true; await sleep(200); } return false; };
await pg.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/#${JOB}` });
check('Studio loads the job with a grade', await until('window.__benefic && __benefic.S.B && __benefic.S.B.grade && __benefic.grader.settings', 60000));
await pg.eval(`(() => { const M = __benefic; M.setMode('live'); M.S.gfxOn = false; M.pauseAll(); })()`);

/** The monitor's picture as block averages (whatever the monitor shows right now). */
const monitorBlocks = (T) => pg.eval(`(async () => {
  const M = __benefic; M.seek(${T});
  const vids = [...document.querySelectorAll('video')];
  for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 50)); const el = M.S.live.active; if (el && el.readyState >= 2 && !el.seeking) break; }
  await new Promise((r) => setTimeout(r, 300)); M.drawScreen();
  const v = M.view(), dpr = devicePixelRatio || 1, c = document.querySelector('#screen');
  const tmp = document.createElement('canvas'); tmp.width = ${BW}; tmp.height = ${BH};
  const g = tmp.getContext('2d'); g.imageSmoothingQuality = 'high';
  // two-step downscale so every source pixel counts (an area average, like ffmpeg's)
  const mid = document.createElement('canvas'); mid.width = ${BW * 8}; mid.height = ${BH * 8};
  mid.getContext('2d').drawImage(c, v.x * dpr, v.y * dpr, v.w * dpr, v.h * dpr, 0, 0, mid.width, mid.height);
  g.drawImage(mid, 0, 0, ${BW}, ${BH});
  const d = g.getImageData(0, 0, ${BW}, ${BH}).data, out = [];
  for (let i = 0; i < d.length; i += 4) out.push(d[i], d[i + 1], d[i + 2]);
  void vids; return out;
})()`);
const fps = 25;
const times = [12.3, 41.7, 66.1, 88.5].map((t) => (Math.round(t * fps) + 0.5) / fps);
const base = fs.existsSync(path.join(P, 'conform', 'cut-polished.mp4')) ? path.join(P, 'conform', 'cut-polished.mp4') : path.join(P, 'conform', 'cut.mp4');
const graded = path.join(P, 'conform', 'cut-graded.mp4');

async function compare(label) {
  let dBase = 0, dGrade = 0, effErr = 0, effLive = 0, effRender = 0;
  for (const t of times) {
    await pg.eval(`__benefic.S.gradeOn = false`); const live0 = await monitorBlocks(t);
    await pg.eval(`__benefic.S.gradeOn = true`); const live1 = await monitorBlocks(t);
    const f0 = fileBlocks(base, t), f1 = fileBlocks(graded, t);
    dBase += diff(live0, f0); dGrade += diff(live1, f1);
    const L0 = means(live0), L1 = means(live1), F0 = means(f0), F1 = means(f1);
    for (let c = 0; c < 3; c++) { const el = L1[c] - L0[c], er = F1[c] - F0[c]; effErr += Math.abs(el - er); effLive += Math.abs(el); effRender += Math.abs(er); }
  }
  const n = times.length; dBase /= n; dGrade /= n; effErr /= n; effLive /= n; effRender /= n;
  check(`${label}: live grade matches the render (blocks)`, dGrade <= dBase + 1.5, `graded live vs render ${dGrade.toFixed(2)}, ungraded live vs ungraded cut ${dBase.toFixed(2)} (mean abs per 9×16 block, 0-255)`);
  check(`${label}: the grade's colour shift matches the render`, effErr <= Math.max(3.6, 0.25 * effRender), `live shift ${effLive.toFixed(2)} vs render shift ${effRender.toFixed(2)}, difference ${effErr.toFixed(2)} (|ΔR|+|ΔG|+|ΔB|, 0-255)`);
  check(`${label}: the grade is really applied`, effRender > 6 && effLive > 6, `render shift ${effRender.toFixed(2)}, live shift ${effLive.toFixed(2)}`);
  return { dBase, dGrade, effErr };
}
await compare('clean');
await pg.eval(`__benefic.drawScreen()`); fs.writeFileSync(path.join(OUT, '09-grade-clean.png'), await pg.png());

// the Grade tab: pick Teal & orange, Save & render, wait for the new render
await pg.eval(`__benefic.tab('grade')`); await sleep(400);
check('Grade tab lists the looks', (await pg.eval(`document.querySelectorAll('#grade .look').length`)) >= 7);
await pg.eval(`document.querySelector('#grade .look[data-look="teal-orange"]').click()`); await sleep(400);
check('picking a look changes the live picture at once', (await pg.eval(`__benefic.grader.settings.look`)) === 'teal-orange');
await pg.eval(`document.querySelector('#gradeSave').click()`);
check('Save & render renders the new grade', await until(`__benefic.S.B.grade.applied && __benefic.S.B.grade.applied.look === 'teal-orange' && !(__benefic.S.B.render && __benefic.S.B.render.running)`, 300000));
await sleep(1500);
await pg.eval(`(() => { const M = __benefic; M.setMode('live'); M.S.gfxOn = false; })()`);
await compare('teal-orange');
fs.writeFileSync(path.join(OUT, '10-grade-teal.png'), await pg.png());
check('No errors in the browser console', !pg.errors.length, pg.errors.slice(0, 2).join(' | '));
pg.close(); browser.close();

// restore the job's grade and render it again
fs.writeFileSync(gradeFile, gradeBak);
spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'grade', JOB], { cwd: ROOT, stdio: 'ignore' });
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(fails ? 1 : 0);
