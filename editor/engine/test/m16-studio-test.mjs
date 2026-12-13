// M16 done-when: an imported block renders in the Studio = in the render. Needs the Studio running and _m15-gfx built
// (benefic gfx _m15-gfx with hf-* / hw-mark templates on B01, B03, B05, B13, B17).
//   node engine/test/m16-studio-test.mjs
// The Studio's live graphics page (http, all graphics, cut time) is screenshotted at times inside each beat and compared with
// the same frame pulled out of that graphic's rendered ProRes 4444 .mov (alpha kept).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { seenDiff } from '../lib/png.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const JOB = '_m15-gfx', P = path.join(ROOT, 'projects', JOB), OUT = path.join(PATHS.tmp, 'm16-studio'); fs.mkdirSync(OUT, { recursive: true });
const port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const spec = await readJSON(path.join(P, 'gfx', 'spec.json'));
const W = spec.W, H = spec.H, fps = spec.fps;
const browser = await launch({ width: W, height: H, profile: 'm16-studio' });
const pg = await browser.newPage(); await pg.size(W, H); await pg.transparent();
try {
  await pg.goto(`http://127.0.0.1:${port}/gfx/page.html?job=${JOB}`, '!!window.MG && MG.ready && MG.graphics.length > 0', 60000);
  for (const id of ['B01', 'B03', 'B05', 'B13', 'B17']) {
    const g = spec.graphics.find((x) => x.id === id);
    const frames = [Math.round(0.5 * fps), Math.round((g.dur * 0.55) * fps)];   // mid-intro and hold, whole frames
    for (const k of frames) {
      const t = g.on + k / fps;
      // Studio: only this graphic visible (captions hidden), so it compares with the graphic's own .mov
      await pg.eval(`MG.seek(${t}); MG.graphics.forEach((x) => { x.el.style.visibility = x.g.id === '${id}' ? '' : 'hidden'; }); document.querySelectorAll('.caps').forEach((e) => { e.style.visibility = 'hidden'; }); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      const studio = await pg.png();
      const movPng = path.join(OUT, `${id}-${k}.png`);
      await runOk(FFMPEG, ['-v', 'error', '-y', '-i', path.join(P, 'gfx', `${id}.mov`), '-vf', `select=eq(n\\,${k}),format=rgba`, '-frames:v', '1', movPng], 'frame from the render');
      fs.writeFileSync(path.join(OUT, `${id}-${k}-studio.png`), studio);
      // hold (2nd frame): identical; mid-motion (1st): identical within a 1-pixel neighbourhood (≤ 0.05 % of the frame), because Chrome
      // places moving text a sub-pixel differently when it paints every frame (the render) than when it jumps there (the Studio)
      const d = seenDiff(studio, fs.readFileSync(movPng)), hold = k === frames[1];
      ok(`${id} (${g.template}) frame ${k} ${hold ? '(hold)' : '(moving)'}: Studio = render`, hold ? d.near === 0 && d.changed < 200 : d.share <= 0.0005,
        `${d.changed} px differ by > 40, ${d.near} still after a 1-pixel neighbourhood (${(d.share * 100).toFixed(3)} %)`);
    }
  }
} finally { browser.close(); }
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
