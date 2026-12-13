// M17 in a real edit: 3D templates on the test job's beats go through the real `benefic gfx` (check-page, seek order, ProRes 4444
// render, composite), and the Studio page (http, live) shows the same frames as the rendered .mov (alpha kept).
// Needs the Studio running and the _m15-gfx copy.   node engine/test/m17-job-test.mjs
// The job's own gfx.json is put back and rebuilt at the end (M15/M16 tests use the job too).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { seenDiff, decodePng } from '../lib/png.mjs';
import { gfxBuild } from '../lib/gfx.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const JOB = '_m15-gfx', P = path.join(ROOT, 'projects', JOB), OUT = path.join(PATHS.tmp, 'm17-job'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const gj = path.join(P, 'gfx', 'gfx.json'), saved = fs.readFileSync(gj, 'utf8');
const THREE_D = { B07: { template: '3d-orbit' }, B13: { template: '3d-stat', text: ['100%'], sub: 'cotton blends' }, B15: { template: '3d-orbit' } };
const cfg = JSON.parse(saved); for (const [id, e] of Object.entries(THREE_D)) cfg.graphics[id] = e;
fs.writeFileSync(gj, JSON.stringify(cfg, null, 2));
try {
  const r = await gfxBuild(JOB, {});
  const errs3 = r.errors.filter((e) => Object.keys(THREE_D).some((id) => e.msg.includes(id)));
  ok('benefic gfx passes with 3D graphics on B07, B13, B15 (check-page: words, sizes, fonts, face, safe area)', r.pass && !errs3.length, r.errors.map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 400));
  ok('graphics seek-order check: the 3D graphics are seek-safe', r.seekOrder && !r.seekOrder.differ.some((id) => THREE_D[id]), `checked ${r.seekOrder?.checked}, differ: ${r.seekOrder?.differ.join(', ') || 'none'}`);
  ok('the 3D graphics rendered, composited', Object.keys(THREE_D).every((id) => r.rendered.includes(id)) && !!r.composite, `rendered ${r.rendered.join(', ')}`);
  const spec = await readJSON(path.join(P, 'gfx', 'spec.json')), W = spec.W, H = spec.H, fps = spec.fps;
  // alpha kept in the ProRes 4444 files
  const probe = (await runOk(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,nb_frames', '-of', 'csv=p=0', path.join(P, 'gfx', 'B13.mov')], 'probe')).stdout.trim();
  ok('B13.mov is ProRes 4444 with alpha', /yuva444p/.test(probe), probe);
  // Studio (http, live) = render
  const browser = await launch({ width: W, height: H, profile: 'm17-job' });
  const pg = await browser.newPage(); await pg.size(W, H); await pg.transparent();
  try {
    await pg.goto(`http://127.0.0.1:${port}/gfx/page.html?job=${JOB}&m17=${Date.now()}`, '!!window.MG && MG.ready && MG.graphics.length > 0', 90000);
    for (const id of Object.keys(THREE_D)) {
      const g = spec.graphics.find((x) => x.id === id);
      const frames = [Math.round((g.items[0].t + 0.15) * fps), Math.round(Math.min(g.dur - 0.5, g.holdT + 0.1) * fps)];
      for (const k of frames) {
        const t = g.on + k / fps;
        await pg.eval(`MG.seek(${t}); MG.graphics.forEach((x) => { x.el.style.visibility = x.g.id === '${id}' ? '' : 'hidden'; }); document.querySelectorAll('.caps').forEach((e) => { e.style.visibility = 'hidden'; }); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
        const studio = await pg.png();
        const movPng = path.join(OUT, `${id}-${k}.png`);
        await runOk(FFMPEG, ['-v', 'error', '-y', '-i', path.join(P, 'gfx', `${id}.mov`), '-vf', `select=eq(n\\,${k}),format=rgba`, '-frames:v', '1', movPng], 'frame from the render');
        fs.writeFileSync(path.join(OUT, `${id}-${k}-studio.png`), studio);
        // ProRes 4444 is 10-bit and lossy: compare as composited (premultiplied) at level 40 within a 1-pixel neighbourhood
        const d = seenDiff(studio, fs.readFileSync(movPng)), A = decodePng(fs.readFileSync(movPng));
        let drawn = 0; for (let i = 3; i < A.data.length; i += 4) if (A.data[i] > 8) drawn++;
        ok(`${id} (${g.template}) frame ${k}: Studio = render`, drawn > 2000 && d.share <= 0.0005, `${drawn} px drawn in the .mov, ${d.changed} px differ by > 40, ${d.near} after a 1-pixel neighbourhood`);
      }
    }
  } finally { browser.close(); }
} finally {
  fs.writeFileSync(gj, saved);
  const back = await gfxBuild(JOB, {}).catch((e) => ({ pass: false, errors: [{ msg: e.message }] }));
  ok("the job's own graphics put back and rebuilt", back.pass, back.pass ? `rendered ${back.rendered.join(', ')}` : back.errors.map((e) => e.msg).join('; ').slice(0, 300));
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed  (frames in ${OUT})`);
process.exitCode = failed ? 1 : 0;
