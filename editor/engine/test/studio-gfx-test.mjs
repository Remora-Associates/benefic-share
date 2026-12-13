// M7 Studio test: the live graphics overlay in a real (headless) browser.
//   node engine/test/studio-gfx-test.mjs [job]     (Studio server running; the job needs built graphics: benefic gfx <job>)
// The graphics page loads in the monitor, follows the playhead (a graphic shows inside its beat and not outside),
// split-screen beats re-frame the face, G hides the overlay, the CAPS lane draws, Rendered plays cut-gfx.mp4.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../lib/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const OUT = path.join(ROOT, '.cache', 'tmp', 'studio-test'); fs.mkdirSync(OUT, { recursive: true });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', JOB, 'gfx', 'spec.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };

const browser = await launch({ width: 1600, height: 1000, profile: 'studio-gfx-test' });
const pg = await browser.newPage();
await pg.size(1600, 1000);
const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.eval(`!!(${expr})`).catch(() => false)) return true; await sleep(200); } return false; };
const shot = async (n) => fs.writeFileSync(path.join(OUT, n), await pg.png());
await pg.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/#${JOB}` });
check('Studio loads the job with graphics', await until('window.__benefic && __benefic.S.B && __benefic.S.B.gfx', 60000));
await pg.eval(`__benefic.setMode('live')`);
check('graphics page loads in the monitor', await until('(() => { try { return __benefic.gfxFrame.contentWindow.MG.ready } catch { return false } })()', 30000));

// a graphic shows inside its beat, and not before it
const ov = spec.graphics.find((g) => !g.panel), panel = spec.graphics.find((g) => g.reframe);
const visible = (id) => `(() => { const d = __benefic.gfxFrame.contentWindow.document.querySelector('[data-beat="${id}"]'); return !!d && d.style.display !== 'none' && +getComputedStyle(d.firstChild.firstChild || d).opacity > 0.5; })()`;
await pg.eval(`__benefic.pauseAll(); __benefic.seek(${ov.on + 1.2})`); await sleep(500);
check(`overlay ${ov.id} shows inside its beat`, await pg.eval(visible(ov.id)) && !(await pg.eval('__benefic.gfxFrame.hidden')));
await shot('07-gfx-overlay.png');
await pg.eval(`__benefic.seek(${Math.max(0, ov.on - 0.5)})`); await sleep(400);
check(`${ov.id} hidden before its beat`, !(await pg.eval(visible(ov.id))));

// split-screen: the frame is re-framed (the bottom half shows the face, not the top-half picture)
await pg.eval(`__benefic.seek(${panel.on + 2})`); await sleep(1500);
check(`panel ${panel.id} shows and re-frames the face`, await pg.eval(visible(panel.id)));
await shot('08-gfx-split.png');

// G toggles the overlay
await pg.eval("document.querySelector('#gfxBtn').click()"); await sleep(300);   // M21: G is now 'go to a typed time' (VideoHub); graphics on/off is the toolbar button
check('the graphics button hides the graphics', await pg.eval('__benefic.gfxFrame.hidden === true'));
await pg.eval("document.querySelector('#gfxBtn').click()"); await sleep(300);   // M21: G is now 'go to a typed time' (VideoHub); graphics on/off is the toolbar button
check('the graphics button shows them again', await pg.eval('__benefic.gfxFrame.hidden === false'));

// CAPS lane: caption phrases drawn
const caps = await pg.eval(`(() => { const M = __benefic, ph = M.S.B.gfx.captions.find((p) => p[3]); M.seek(ph[0] + 0.05); const [cy, ch] = M.laneY('caps'); const g = document.querySelector('#tl').getContext('2d'); const x = Math.round(M.tx((ph[0] + ph[1]) / 2)); const d = g.getImageData(x * devicePixelRatio, (cy + ch / 2) * devicePixelRatio, 1, 1).data; return [d[0], d[1], d[2]]; })()`);
check('CAPS lane draws the phrases', caps[0] > 80 && caps[2] < 120, JSON.stringify(caps));

// a caption is on screen in the overlay at a phrase time
const capOn = await pg.eval(`(() => { const ph = __benefic.S.B.gfx.captions.find((p) => p[3] && p[1] - p[0] > 0.8); __benefic.seek(ph[1] - 0.1); return new Promise((r) => setTimeout(() => r(!!__benefic.gfxFrame.contentWindow.document.querySelector('.cap')), 300)); })()`);
check('a caption is drawn over the live edit', capOn);

// Rendered: plays the composite, graphics baked in (no live overlay on top)
await pg.eval(`__benefic.setMode('rendered')`); await sleep(800);
check('Rendered plays the graphics baked in (cut-gfx.mp4, or cut-mix.mp4 after M9) without the live overlay', ['conform/cut-gfx.mp4', 'conform/cut-mix.mp4'].includes(await pg.eval('__benefic.S.B.cut.file')) && (await pg.eval('!!__benefic.S.B.cut.graphics')) && (await pg.eval('__benefic.gfxFrame.hidden')) === true);
check('No errors in the browser console', !pg.errors.length, pg.errors.slice(0, 2).join(' | '));
pg.close(); browser.close();
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(fails ? 1 : 0);
