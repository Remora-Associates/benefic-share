// M63 bhairoo test: the style's 56 % split (split.mjs strings, top 0.5 unchanged), the teardown + teardown-end templates built by the
// real `benefic gfx` in a throwaway 9:16 job (check-page, seek order), seeked forward / backward in the page (DOM + pixels identical),
// captions placed just under the seam during the split and at the finale's capY, and (unless --no-render) the rendered composite
// sampled at 8 times into a sheet to look at.
//   node engine/test/m63-bhairoo-test.mjs [--no-render]
// Test job: projects/_test-m63 (made from _m15-gfx: its cut, words and face boxes are only READ; style set to bhairoo on the copy).
// Mock before / after emails are drawn here (no client design): .cache/tmp/m63/mock/*.png. Out: .cache/tmp/m63/*.jpg
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { imageDiff } from '../lib/png.mjs';
import { gfxBuild } from '../lib/gfx.mjs';
import { splitOf, splitGraph } from '../lib/split.mjs';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) return; throw e; });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const RENDER = !process.argv.includes('--no-render');
const OUT = path.join(PATHS.tmp, 'm63'), MOCK = path.join(OUT, 'mock'); fs.mkdirSync(MOCK, { recursive: true });
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), JOB = '_test-m63', TD = path.join(ROOT, 'projects', JOB);
const W = 1080, H = 1920;

// ---- 1. split strings ----
{
  const a = splitGraph({ y0: 0.31 }, '[r0]', '[b0]', 's0', "enable='between(t,1,2)'");
  ok('split top 0.5 = the old filter strings', a[0] === '[r0]crop=iw:ih/2:0:ih*0.31[cs0]' && a[1] === "[b0][cs0]overlay=0:main_h/2:enable='between(t,1,2)'[s0]", a.join(' ; '));
  const b = splitGraph({ y0: 0.3, top: 0.56 }, '[r0]', '[b0]', 's0', '');
  ok('split top 0.56: crop 44 % (even), bottom-aligned', /crop=iw:trunc\(ih\*0\.44\/2\)\*2:0:trunc\(ih\*0\.3\/2\)\*2/.test(b[0]) && /overlay=0:main_h-overlay_h\[s0\]/.test(b[1]), b.join(' ; '));
  const s = splitOf({ split: { top: 0.56, face: 0.4, region: 'full' } }), d = splitOf({ split: { seam: 768 } });
  ok('splitOf reads the style; a style without top keeps 0.5 (tristanjones "split" has other keys)', s.top === 0.56 && s.face === 0.4 && s.region === 'full' && d.top === 0.5 && d.face === 0.44 && d.region === 'part');
}

// ---- mock emails (drawn here) ----
const EMAIL = (after) => `<!doctype html><html><head><style>
body{margin:0;width:600px;font-family:Arial,sans-serif;background:${after ? '#fff5f6' : '#ffffff'}}
.s{padding:${after ? 44 : 26}px 40px;text-align:center}.h{font-size:${after ? 46 : 26}px;font-weight:900;color:${after ? '#c81e46' : '#333'};letter-spacing:-1px;margin:0 0 12px}
.p{font-size:17px;color:#555;line-height:1.5;margin:0 0 14px}.b{display:inline-block;padding:${after ? '18px 46px' : '10px 22px'};border-radius:${after ? 40 : 3}px;background:${after ? '#c81e46' : '#8aa'};color:#fff;font-weight:700;font-size:${after ? 20 : 14}px}
.img{height:${after ? 300 : 220}px;margin:0 0 14px;border-radius:${after ? 18 : 0}px;background:linear-gradient(135deg,${after ? '#ff9aa9,#ffd1a6' : '#ccd,#eef'})}
.row{display:flex;gap:12px}.row div{flex:1;height:150px;border-radius:${after ? 14 : 0}px;background:${after ? '#ffe0e5' : '#eee'}}
.t{width:100%;border-collapse:collapse;font-size:16px}.t td{padding:12px;border-bottom:1px solid #f0c9d1}.t td:last-child{color:#c81e46;font-weight:700}
.f{background:${after ? '#c81e46' : '#ddd'};color:${after ? '#fff' : '#666'};padding:36px;text-align:center;font-size:15px}
</style></head><body>
<div class="s"><div style="font-weight:900;font-size:28px;color:${after ? '#c81e46' : '#666'}">MOCKBRAND</div></div>
<div class="s"><div class="img"></div><p class="h">${after ? 'Easy to keep up.' : 'Our new product is here'}</p><p class="p">Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.</p><span class="b">${after ? 'SWAP TO GUMMIES' : 'Shop now'}</span></div>
${after ? '<div class="s"><table class="t"><tr><td>Taste</td><td>Actually tasty</td></tr><tr><td>Prep</td><td>Open, eat, done</td></tr><tr><td>On the go</td><td>In your pocket</td></tr><tr><td>Mess</td><td>None</td></tr></table></div>' : ''}
<div class="s"><div class="row"><div></div><div></div><div></div></div><p class="p">Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque.</p></div>
<div class="s"><p class="h">${after ? 'Powder people are switching' : 'Reviews'}</p><div class="row"><div></div><div></div></div></div>
<div class="s"><div class="img"></div><span class="b">${after ? 'CLAIM MY BUNDLE' : 'Learn more'}</span></div>
<div class="f">MOCKBRAND · Unsubscribe · Preferences</div></body></html>`;

const browser = await launch({ width: 600, height: 2600, profile: 'm63-test' });
const pg = await browser.newPage();
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
try {
  for (const [name, after] of [['before', false], ['after', true]]) {
    const f = path.join(MOCK, `${name}.html`); fs.writeFileSync(f, EMAIL(after));
    await pg.size(600, 2600); await pg.goto(pathToFileURL(f).href);
    const hh = await pg.eval('document.body.scrollHeight'); await pg.size(600, hh); await pg.eval(raf);
    fs.writeFileSync(path.join(MOCK, `${name}.png`), await pg.png());
  }
  ok('mock before / after emails drawn', fs.existsSync(path.join(MOCK, 'after.png')));

  // ---- 2. the test job ----
  for (const d of ['plan', 'conform', 'analysis', 'gfx/assets']) fs.mkdirSync(path.join(TD, d), { recursive: true });
  const proj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); proj.job = JOB; proj.preset = 'bhairoo'; delete proj.stages.graphics; delete proj.mix; delete proj.kit;
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(proj, null, 2));
  for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json', 'analysis/faces.json']) fs.copyFileSync(path.join(SRC, f), path.join(TD, f));
  const cut = path.join(TD, 'conform', 'cut.mp4');
  if (!fs.existsSync(cut)) { try { fs.linkSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } catch { fs.copyFileSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } }
  for (const n of ['before', 'after']) fs.copyFileSync(path.join(MOCK, `${n}.png`), path.join(TD, 'gfx', 'assets', `${n}.png`));
  const words = (await readJSON(path.join(TD, 'conform', 'words.json'))).words || [];
  const saidIn = (a, b) => words.filter((w) => w.start >= a && w.end <= b).map((w) => w.text).join(' ');
  const T0 = 2, T1 = 24, T2 = 27.5;
  const beats = [
    { id: 'B01', treatment: 'fullscreen', kind: 'diagram', layout: 'split', said: saidIn(T0, T1), on: T0, off: T1, anchor: { word: 0, t: T0 }, items: [{ text: 'teardown', t: T0 }], count: null, broll: null, first: 0, last: 0, start: T0, end: T1 },
    { id: 'B02', treatment: 'fullscreen', kind: 'diagram', layout: 'full', said: saidIn(T1, T2), on: T1, off: T2, anchor: { word: 0, t: T1 }, items: [{ text: 'before after', t: T1 }], count: null, broll: null, first: 0, last: 0, start: T1, end: T2 },
  ];
  fs.writeFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), JSON.stringify({ job: JOB, format: '9:16', pass: true, errors: [], beats }, null, 1));
  const scene = {
    claim: { lines: ['Agencies charge thousands for this.', "I'll do it in 20 seconds."], out: 20 },
    drift: 10,
    shots: [{ id: 'b', image: 'gfx/assets/before.png', at: 0, enter: 'fly' }, { id: 'a', image: 'gfx/assets/after.png', at: 9, enter: 'circle', from: [0.5, 0.12] }],
    camera: [{ at: 0, w: 'fit' }, { at: 2.2, w: 'width', y: 0.18, dur: 0.7 }, { at: 4.4, y: 0.42, dur: 0.6 }, { at: 7, w: 'fit', dur: 0.6 }, { at: 9.8, w: 'width', y: 0.14, dur: 0.6 }, { at: 12.5, y: 0.36, dur: 0.6 }, { at: 16, w: 900, y: 0.62, dur: 0.6 }, { at: 19.5, w: 'fit', dur: 0.6 }],
    elements: [
      { kind: 'cursor', label: 'Text', tone: 'orange', path: [{ at: 0.6, x: -0.2, y: 0.05 }, { at: 1.4, x: 0.35, y: 0.16 }, { at: 5, x: 0.55, y: 0.42 }, { at: 8.5, x: 0.2, y: 0.3 }] },
      { kind: 'cursor', label: 'Strategy', tone: 'blue', path: [{ at: 1.2, x: 1.15, y: 0.5 }, { at: 2.4, x: 0.8, y: 0.2 }, { at: 6, x: 0.75, y: 0.5 }] },
      { kind: 'select', rect: [0.06, 0.12, 0.88, 0.17], at: 3, out: 6.2 },
      { kind: 'spotlight', rect: [0.25, 0.3, 0.5, 0.05], at: 5.2, out: 6.8 },
      { kind: 'cursor', label: 'Images', tone: 'green', on: 'a', path: [{ at: 10.4, x: 1.1, y: 0.1 }, { at: 11.2, x: 0.7, y: 0.12 }, { at: 14, x: 0.6, y: 0.4 }] },
      { kind: 'type', on: 'a', text: 'Easy to keep up.', rect: [0.08, 0.205, 0.84, 0.045], at: 10.6, size: 0.075, color: 'accent', bg: 'ink', align: 'center' },
      { kind: 'select', on: 'a', rect: [0.06, 0.31, 0.88, 0.16], at: 12.8, out: 15 },
      { kind: 'spotlight', on: 'a', rect: [0.24, 0.6, 0.52, 0.06], at: 16.6, out: 18.6 },
    ],
  };
  fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify({ captions: { on: true }, graphics: {
    B01: { template: 'teardown', layout: 'split', params: { scene } },
    B02: { template: 'teardown-end', layout: 'full', params: { before: 'gfx/assets/before.png', after: 'gfx/assets/after.png', capY: 0.83 } },
  }, skip: [] }, null, 2));

  // ---- 3. build (check-page + seek order) ----
  let r;
  try { r = await gfxBuild(JOB, { noRender: true }); } catch (e) { ok('builds', false, e.message.slice(0, 600)); throw e; }
  const spec = await readJSON(path.join(TD, 'gfx', 'spec.json'));
  const g1 = spec.graphics.find((x) => x.id === 'B01'), g2 = spec.graphics.find((x) => x.id === 'B02');
  ok('B01 is a 56 % split drawn over the full frame', g1?.reframe?.top === 0.56 && g1.region.h === H && g1.region.w === W, JSON.stringify({ reframe: g1?.reframe, region: g1?.region }));
  ok('B01 face crop: y0 inside 0..0.56', g1?.reframe?.y0 >= 0 && g1.reframe.y0 <= 0.56, `y0 ${g1?.reframe?.y0}`);
  for (const id of ['B01', 'B02']) {
    const errs = r.errors.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg)), warns = r.warnings.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg));
    ok(`${id}: check-page clean`, !errs.length, errs.map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 600) + (warns.length ? `  (CHECK: ${warns.map((w) => `${w.check}: ${w.msg}`).join(' | ').slice(0, 300)})` : ''));
    ok(`${id}: build seek-order identical`, r.seekOrder && !r.seekOrder.differ.includes(id), r.seekOrder ? `differ: ${r.seekOrder.differ.join(', ') || 'none'}` : 'no seek check');
  }
  // captions: under the seam in the split, at capY in the finale
  const ph = spec.captions?.phrases || [];
  const inS = ph.filter((p) => p.s >= T0 + 0.2 && p.e <= T1 - 0.2 && p.y != null), inE = ph.filter((p) => p.s >= T1 + 0.1 && p.e <= T2 && p.y != null);
  ok('split captions sit just under the seam (0.56-0.64 H)', inS.length > 3 && inS.every((p) => p.y > 0.56 && p.y < 0.64), `${inS.length} phrases, y ${[...new Set(inS.map((p) => p.y))].join(', ')}`);
  ok('finale captions sit at capY 0.83', inE.length > 0 && inE.every((p) => Math.abs(p.y - 0.83) < 0.001), `${inE.length} phrases, y ${[...new Set(inE.map((p) => p.y))].join(', ')}`);

  // ---- 4. forward / backward seeks in the page ----
  const pageUrl = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href, fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/';
  await pg.size(W, H); await pg.transparent();
  const frames = [];
  for (const [g, ts] of [[g1, [0.05, 0.4, 2.6, 5.6, 9.3, 11.4, 16.9, 21.5]], [g2, [0.05, 0.3, 0.7, 1.4, 3.2]]]) {
    await pg.goto(`${pageUrl}?case=${g.id}`, `location.search === '?case=${g.id}' && document.readyState === 'complete' && !!window.MG`);
    await pg.eval(`MG.load(${JSON.stringify({ format: '9:16', W, H, fps: 25, design: spec.design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [g] })}, { mode: 'beat', beat: ${JSON.stringify(g.id)} })`);
    const e0 = pg.errors.length, A = [], B = [];
    for (const t of ts) { await pg.eval(`MG.seek(${t}); ${raf}`); A.push({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
    await pg.eval(`MG.seek(${g.dur + 3}); ${raf}`);
    for (const t of [...ts].reverse()) { await pg.eval(`MG.seek(${t}); ${raf}`); B.unshift({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
    const bad = ts.filter((t, i) => A[i].dom !== B[i].dom || imageDiff(A[i].png, B[i].png).differ);
    if (bad.length) { const i = ts.indexOf(bad[0]), a = A[i].dom.split(String.fromCharCode(10)), b = B[i].dom.split(String.fromCharCode(10)), k = a.findIndex((l, x) => l !== b[x]); console.log(k >= 0 ? `      DOM differs at ${bad[0]} s: ${(a[k] || '').slice(0, 300)}  <>  ${(b[k] || '').slice(0, 300)}` : `      pixels differ at ${bad[0]} s (DOM same)`); }
    ok(`${g.id}: same frame forward and backward at ${ts.length} times`, !bad.length && pg.errors.length === e0, `${bad.length ? `differs at ${bad.join(', ')} s` : 'identical'}${pg.errors.length > e0 ? `; page error ${pg.errors.at(-1).slice(0, 200)}` : ''}`);
    frames.push(...A.map((x) => x.png));
  }
  // ---- 4b. section swap (op "replace") runs his house curve over 1.0 s; a camera following the old section holds where it went ----
  {
    const bz = (p) => { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const u = (lo + hi) / 2, x = 3 * (1 - u) ** 2 * u * 0.4 + 3 * (1 - u) * u * u * 0.2 + u ** 3; if (x < p) lo = u; else hi = u; } const u = (lo + hi) / 2; return 3 * (1 - u) * u * u + u ** 3; };
    const g3 = { ...g1, id: 'SWAP', on: 0, off: 4, dur: 4, params: { scene: {
      shots: [{ id: 'm', at: 0, enter: 'cut', image: 'gfx/assets/after.png', cuts: [0, 0.3, 0.6, 1], ids: ['a', 'b', 'n'], hidden: { n: 'gone' }, ops: [{ op: 'replace', ids: ['b'], id: 'n', at: 1 }] }],
      camera: [{ at: 0, w: 600, y: 0.5 }, { at: 0.2, w: 600, follow: 'b', dur: 0.5 }],
    } } };
    await pg.goto(`${pageUrl}?case=SWAP`, `location.search === '?case=SWAP' && document.readyState === 'complete' && !!window.MG`);
    await pg.eval(`MG.load(${JSON.stringify({ format: '9:16', W, H, fps: 30, design: spec.design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [g3] })}, { mode: 'beat', beat: 'SWAP' })`);
    const hs = async (t) => { await pg.eval(`MG.seek(${t}); ${raf}`); return JSON.parse(await pg.eval(`JSON.stringify({ h: [...document.querySelectorAll('.td-sec')].map((e) => e.style.display === 'none' ? 0 : parseFloat(e.style.height) || 0), shot: document.querySelector('.td-shot').style.transform })`)); };
    const full = await hs(2.5), oldH = (await hs(0.9)).h[1], newH = full.h[2], errs = [];
    for (const p of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) { const s = await hs(1 + p); errs.push(Math.abs(s.h[2] / newH - bz(p)), Math.abs(1 - s.h[1] / oldH - bz(p))); }
    const worst = Math.max(...errs), end = await hs(2.0);
    ok('section swap (replace) follows the house curve over 1.0 s (new grows, old squashes)', worst < 0.012 && end.h[1] === 0 && Math.abs(end.h[2] - newH) < 0.5, `worst |progress - house| ${worst.toFixed(4)}; at 2.0 s old ${end.h[1]} px, new ${end.h[2]}/${newH} px`);
    const a = await hs(2.1), b = await hs(3.5);
    ok('a camera following the swapped-out section holds where it went (no snap after the swap)', a.shot === b.shot && !!a.shot, `${a.shot} | ${b.shot}`);
    // the camera following the new section with aim: "end" runs the house curve itself (the section easing under it doesn't bend it)
    g3.params.scene.camera = [{ at: 0, w: 600, follow: 'b', aim: 'end', dur: 0.5 }, { at: 1, w: 600, follow: 'n', aim: 'end', dur: 1.0 }];
    await pg.goto(`${pageUrl}?case=SWAP2`, `location.search === '?case=SWAP2' && document.readyState === 'complete' && !!window.MG`);
    await pg.eval(`MG.load(${JSON.stringify({ format: '9:16', W, H, fps: 30, design: spec.design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [g3] })}, { mode: 'beat', beat: 'SWAP' })`);
    const ty = async (t) => +(await hs(t)).shot.match(/translate\([^,]+,\s*(-?[\d.]+)px/)[1];
    const y0 = await ty(1), y1 = await ty(2.2), cerr = [];
    for (const p of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) cerr.push(Math.abs((await ty(1 + p) - y0) / (y1 - y0) - bz(p)));
    ok('camera with aim "end" across a swap runs the house curve', Math.abs(y1 - y0) > 50 && Math.max(...cerr) < 0.01, `travel ${(y1 - y0).toFixed(1)} px, worst |progress - house| ${Math.max(...cerr).toFixed(4)}`);
    // section drag (op "move") runs the house curve over its 1.0 s default (2026-12-17, Matthew: drag on house too)
    const g4 = { ...g1, id: 'DRAG', on: 0, off: 3, dur: 3, params: { scene: {
      shots: [{ id: 'm', at: 0, enter: 'cut', image: 'gfx/assets/after.png', cuts: [0, 0.3, 0.6, 1], ids: ['a', 'b', 'c'], ops: [{ op: 'move', id: 'c', after: 'a', at: 1 }] }],
      camera: [{ at: 0, w: 600, y: 0.5 }],
    } } };
    await pg.goto(`${pageUrl}?case=DRAG`, `location.search === '?case=DRAG' && document.readyState === 'complete' && !!window.MG`);
    await pg.eval(`MG.load(${JSON.stringify({ format: '9:16', W, H, fps: 30, design: spec.design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [g4] })}, { mode: 'beat', beat: 'DRAG' })`);
    const top = async (t) => { await pg.eval(`MG.seek(${t}); ${raf}`); return +(await pg.eval(`parseFloat(document.querySelectorAll('.td-sec')[2].style.top)`)); };
    const c0 = await top(0.9), c1 = await top(2.0), c2 = await top(2.6), derr = [];
    for (const p of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) derr.push(Math.abs((await top(1 + p) - c0) / (c1 - c0) - bz(p)));
    ok('section drag (move) runs the house curve over 1.0 s', Math.abs(c1 - c0) > 100 && c2 === c1 && Math.max(...derr) < 0.01, `travel ${(c1 - c0).toFixed(1)} px, worst |progress - house| ${Math.max(...derr).toFixed(4)}, settled by 2.0 s ${c2 === c1}`);
  }
  const dir = path.join(OUT, '_frames'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  frames.forEach((b, i) => fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, '0')}.png`), b));
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, 'f%03d.png'), '-vf', 'scale=270:-2,pad=iw+6:ih+6:3:3:color=0xff00ff,tile=7x2', '-frames:v', '1', '-q:v', '3', path.join(OUT, 'layers.jpg')], 'sheet');
  console.log(`      sheet (graphic layer only, magenta = transparent): ${path.join(OUT, 'layers.jpg')}`);
} finally { await browser.close(); }

// ---- 5. the real render + composite, sampled ----
if (RENDER) {
  const r2 = await gfxBuild(JOB, {});
  ok('render + composite', !!r2 && fs.existsSync(path.join(TD, 'conform', 'cut-gfx.mp4')), r2?.errors?.length ? r2.errors.map((e) => e.msg).join('; ').slice(0, 300) : '');
  const comp = path.join(TD, 'conform', 'cut-gfx.mp4'), sd = path.join(OUT, '_comp'); fs.rmSync(sd, { recursive: true, force: true }); fs.mkdirSync(sd, { recursive: true });
  const ts = [2.1, 3.0, 5.2, 7.8, 11.4, 13.1, 18.4, 22.2, 24.4, 25.6];
  for (const [i, t] of ts.entries()) await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', String(t), '-i', comp, '-frames:v', '1', path.join(sd, `c${String(i).padStart(2, '0')}.png`)], 'frame');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(sd, 'c%02d.png'), '-vf', 'scale=300:-2,pad=iw+6:ih+6:3:3:color=0x404040,tile=5x2', '-frames:v', '1', '-q:v', '3', path.join(OUT, 'composite.jpg')], 'sheet');
  console.log(`      composite sheet: ${path.join(OUT, 'composite.jpg')} (times ${ts.join(', ')})`);
}
const pass = results.filter(Boolean).length;
console.log(`\nm63: ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
