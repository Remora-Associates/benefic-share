// Audit #6 (2026-12-03) regression test: the graphics canvas has the cut's shape, so an overlay is never stretched.
//   node engine/test/canvas-shape-test.mjs
// canvasSize() for 9:16, 16:9, 4:5, 1:1, 4:3 and 540p proxies: aspect within 0.5 % of the timeline, short side = 1080 (or the
// asked size), even sizes; and gfx.mjs / beatmap.mjs take their canvas from it (no fixed 1080x1920 / 1920x1080 left).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvasSize } from '../lib/util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const fam = (w, h) => (h > w ? '9:16' : '16:9');   // how gfx/beatmap pick the layout family
for (const [name, w, h, want] of [['9:16', 1080, 1920, [1080, 1920]], ['9:16 proxy', 540, 960, [1080, 1920]], ['16:9', 1920, 1080, [1920, 1080]], ['16:9 proxy', 960, 540, [1920, 1080]],
  ['4:5', 1080, 1350, [1080, 1350]], ['4:5 proxy', 432, 540, [1080, 1350]], ['1:1', 1080, 1080, [1080, 1080]], ['1:1 proxy', 540, 540, [1080, 1080]], ['4:3', 1440, 1080, [1440, 1080]]]) {
  const [W, H] = canvasSize(fam(w, h), w, h), err = Math.abs(W / H - w / h) / (w / h);
  check(`${name} ${w}x${h} -> ${W}x${H}`, W === want[0] && H === want[1] && err < 0.005 && W % 2 === 0 && H % 2 === 0, `aspect error ${(err * 100).toFixed(2)} %`);
}
const [pw, ph] = canvasSize('9:16', 1080, 1350, 540); check('4:5 plan still at 540 short side', pw === 540 && ph === 676, `${pw}x${ph}`);
const src = (f) => fs.readFileSync(path.join(HERE, '..', 'lib', f), 'utf8');
check('gfx.mjs canvas comes from canvasSize', /canvasSize\(format, tl\.width, tl\.height\)/.test(src('gfx.mjs')) && !/\[1080, 1920\] : \[1920, 1080\]/.test(src('gfx.mjs')));
check('beatmap.mjs stills come from canvasSize', /canvasSize\(format, tl\.width, tl\.height/.test(src('beatmap.mjs')) && !/\[540, 960\] : \[1280, 720\]/.test(src('beatmap.mjs')));
// BE8: the plan-time slot check (checkPictureBeat) measures on the cut's canvas too, so a box that fits 9:16 but not 4:5 FAILs
{
  const { checkPictureBeat } = await import('../lib/slots.mjs');
  const words = Array.from({ length: 40 }, (_, i) => ({ text: `w${i}`, start: i * 0.4, end: i * 0.4 + 0.35 }));
  const head = { ok: true, lines: { overhead: 0.2, chin: 0.62 }, cx: 0.5, xMin: 0.3, xMax: 0.7 };
  const beat = () => ({ id: 'B01', first: 2, last: 12, treatment: 'picture', why: 'show: test', slot: { anchor: 'overhead', aspect: '1:1', layout: 'single', pictures: [{ query: 'cup', from: 2 }] } });
  const L = { tail: 0.6 }, refs = new Set();
  const tall = checkPictureBeat(beat(), words, 16, L, '9:16', { head, size: [1080, 1920] }, refs);
  const fourFive = checkPictureBeat(beat(), words, 16, L, '9:16', { head, size: [1080, 1350] }, refs);
  check('slot check: a 1:1 box above a low head line fits 9:16 (1080x1920)', !tall.errors.length, tall.errors.map((e) => e.msg || e).join(' | '));
  check('slot check: the same box on the 4:5 canvas (1080x1350, 570 px less height) FAILs: no room above the head', fourFive.errors.length > 0, fourFive.errors.map((e) => e.msg || e).join(' | ').slice(0, 140));
  check('slots.mjs plan check uses canvasSize (no fixed 1080x1920 / 1920x1080)', /canvasSize\(format, ctx\.size/.test(src('slots.mjs')) && !/GW = format === '9:16' \? 1080 : 1920/.test(src('slots.mjs')));
}
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} canvas-shape ${results.filter(Boolean).length}/${results.length}`);
process.exit(ok ? 0 : 1);
