// M63b replica: Richard Bhairoo reel R3 (Dgx4gPntubV, the Thurst us-vs-them email), 4.0-14.0 s of the top panel, rebuilt with the
// teardown stack engine on a mock email cut into the same kind of sections, timed to R3's frames. Output: a side-by-side video
// (left = R3's top panel, right = ours) + a frame sheet, to judge the motion by eye; the M47 meter on both crops for numbers.
//   node engine/test/m63-replica-r3.mjs
// Needs projects/_test-m63 (run m63-bhairoo-test.mjs once) for the design tokens. Out: .cache/tmp/m63/replica-r3.mp4, replica-r3.jpg
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) return; throw e; });
const OUT = path.join(PATHS.tmp, 'm63'), SEC = path.join(OUT, 'r3-sections'), FR = path.join(OUT, 'r3-frames');
for (const d of [SEC, FR]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
const REF = path.join(ROOT, '.cache', 'downloads', 'ig-style-2026-12-16', 'Dgx4gPntubV.mp4');
const TD = path.join(ROOT, 'projects', '_test-m63');
const A = 4.0, B = 14.0, FPS = 30, MB = 6, SHUTTER = 0.5;   // the reference window (s); motion blur: 6 sub-frames over half a frame
const W = 1080, H = 1920, PH = Math.round(H * 0.56);

// ---- a mock Thurst-like email, one element per section (drawn here; no client design) ----
const PINK = '#d8354f', SOFT = '#fdeef0';
const SECTIONS = {
  logo: `<div style="padding:18px;text-align:center;font:900 26px Arial;color:${PINK};background:${SOFT}">mockbrand.</div>`,
  hero: `<div style="padding:34px 40px 26px;text-align:center;background:${SOFT}"><div style="font:900 40px/1.05 Arial;color:#1d1d1d;letter-spacing:-1px">Powder works.<br>We just never<br><span style="color:${PINK};font-style:italic">stuck with it.</span></div><div style="margin:18px auto 0;width:300px;padding:13px;border-radius:30px;background:${PINK};color:#fff;font:700 15px Arial">SWAP TO GUMMIES →</div></div>`,
  gross: `<div style="display:flex;gap:14px;padding:22px 30px;background:#fff"><div style="flex:1;height:230px;border-radius:14px;background:linear-gradient(160deg,#ddd,#999);display:flex;align-items:flex-start;justify-content:center;padding-top:16px;font:900 34px Arial;color:#222">GROSS.</div><div style="flex:1;height:230px;border-radius:14px;background:linear-gradient(160deg,#ffc2c9,#e8495f);display:flex;align-items:flex-start;justify-content:center;padding-top:16px;font:900 34px Arial;color:#fff">BETTER.</div></div>`,
  problem: `<div style="padding:30px 46px;text-align:center;background:#fff"><div style="font:900 30px Arial;color:#1d1d1d">The problem was not<br><span style="color:${PINK};font-style:italic">the creatine.</span></div><div style="font:15px/1.5 Arial;color:#666;margin-top:12px">It was the scooping, the shaking, the chalky glass you stopped making.</div></div>`,
  product: `<div style="padding:20px 30px;background:#fff"><div style="height:300px;border-radius:16px;background:radial-gradient(circle at 30% 40%,#ff8c9c,#f7c7a0 55%,#ffe6ea)"></div></div>`,
  table: `<div style="padding:26px 30px;background:#fff"><div style="text-align:center;font:900 28px Arial;color:#1d1d1d;margin-bottom:14px">Which routine would<br><span style="color:${PINK};font-style:italic">you rather repeat?</span></div>${ROWS(true)}</div>`,
  cta: `<div style="padding:34px 40px;text-align:center;background:${SOFT}"><div style="font:900 32px Arial;color:#1d1d1d">Get the creatine<br><span style="color:${PINK};font-style:italic">you'll actually take.</span></div><div style="margin:18px auto 0;width:320px;padding:13px;border-radius:30px;background:${PINK};color:#fff;font:700 15px Arial">CLAIM MY BUNDLE →</div></div>`,
  footer: `<div style="padding:26px;text-align:center;background:${PINK};color:#fff;font:700 14px Arial">mockbrand. · Unsubscribe · Preferences</div>`,
};
function ROWS(all, only) {
  const R = [['Upfront price', 'Cheap if you finish the tub', 'Costs more per serve'], ['Daily serve', 'Scoop, mix, drink', 'Take three gummies'], ['Flavour', 'Chalky & gritty', 'Two fruity flavours'], ['Travel', 'Bulky tub, messy', 'Take the pouch'], ['Tasting', 'Often unmixed', 'Twice independently tested'], ['Best for', 'People who don\'t mind the routine', 'People wanting an easier daily option']];
  const row = (r, i) => `<div style="display:flex;font:14px Arial;border-bottom:1px solid #f2d4d9;background:#fff"><div style="flex:1.1;padding:13px 10px;color:#333;font-weight:700">${r[0]}</div><div style="flex:1.4;padding:13px 10px;color:#888">${r[1]}</div><div style="flex:1.4;padding:13px 10px;color:${PINK};font-weight:700;background:${SOFT}">${r[2]}</div></div>`;
  const head = `<div style="display:flex;font:700 13px Arial;color:#999;background:#fff"><div style="flex:1.1;padding:10px">Feature</div><div style="flex:1.4;padding:10px">Creatine Powder</div><div style="flex:1.4;padding:10px;color:${PINK};background:${SOFT}">Thurst Gummies</div></div>`;
  if (only === 'head') return head;
  if (typeof only === 'number') return row(R[only], only);
  return head + R.map(row).join('');
}
const doc = (body) => `<!doctype html><html><head><style>body{margin:0;width:600px;background:#fff}</style></head><body>${body}</body></html>`;

const browser = await launch({ width: 600, height: 1200, profile: 'm63-replica' });
const pg = await browser.newPage();
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
async function shot(name, html, width = 600) {
  const f = path.join(SEC, `${name}.html`); fs.writeFileSync(f, doc(html).replace('width:600px', `width:${width}px`));
  await pg.size(width, 1600); await pg.goto(pathToFileURL(f).href); await pg.eval(raf);
  const hh = await pg.eval('document.body.firstElementChild.getBoundingClientRect().height');
  fs.writeFileSync(path.join(SEC, `${name}.png`), await pg.png({ x: 0, y: 0, width, height: Math.ceil(hh) }));
}
try {
  for (const [k, v] of Object.entries(SECTIONS)) await shot(k, v);
  // the table again as rows (for the row deletes), at the table's own width / padding
  await shot('t-title', `<div style="padding:26px 30px 14px;background:#fff;text-align:center;font:900 28px Arial;color:#1d1d1d">Which routine would<br><span style="color:${PINK};font-style:italic">you rather repeat?</span></div>`);
  await shot('t-head', `<div style="padding:0 30px;background:#fff">${ROWS(true, 'head')}</div>`);
  for (let i = 0; i < 6; i++) await shot(`t-r${i}`, `<div style="padding:0 30px;background:#fff">${ROWS(true, i)}</div>`);
  await shot('t-pad', `<div style="height:26px;background:#fff"></div>`);
  // f346-414: the new us-vs-them card, built piece by piece (base + pieces pasted in)
  const pill = (t, on) => `<div style="display:flex;align-items:center;gap:10px;margin:7px 0"><div style="flex:1;font:700 13px Arial;color:#555;text-align:right">${t}</div><div style="width:120px;padding:7px 0;border-radius:20px;background:#6b1222;color:#fff;font:700 11px Arial;text-align:center">${on}</div><div style="flex:1;font:12px Arial;color:#bbb">old way</div></div>`;
  await shot('card', `<div style="display:flex;flex-direction:column;justify-content:flex-end;height:680px;width:560px;padding:20px;box-sizing:border-box;background:linear-gradient(90deg,${SOFT} 50%,#fff 50%)">${pill('Actually tasty', 'TASTE')}${pill('Open, eat, done', 'PREP')}${pill('In your pocket', 'ON THE GO')}${pill('None', 'MESS')}</div>`, 560);
  await shot('k-left', `<div style="padding:4px;text-align:center;font:900 34px/1 Arial;color:${PINK};letter-spacing:1px;background:${SOFT}">EASY TO<br>KEEP UP.</div>`, 250);
  await shot('k-right', `<div style="padding:4px;text-align:center;font:900 34px/1 Arial;color:#bbb;letter-spacing:1px;background:#fff">EASY TO<br>FORGET.</div>`, 250);
  await shot('k-logo', `<div style="text-align:center;font:900 26px Arial;color:#1d1d1d;background:${SOFT}">mockbrand.</div>`, 250);
  await shot('k-tub', `<div style="text-align:center;font:900 30px Arial;color:#1d1d1d;background:#fff">THE TUB</div>`, 250);
  await shot('k-prod', `<div style="height:170px;width:200px;border-radius:14px;background:radial-gradient(circle at 40% 40%,#ff8c9c,#f7c7a0 60%,${SOFT})"></div>`, 200);
  await shot('k-tubimg', `<div style="height:170px;width:200px;border-radius:14px;background:linear-gradient(160deg,#eee,#777)"></div>`, 200);
  await shot('k-sticker', `<div style="height:76px;width:76px;border-radius:50%;background:${PINK};color:#fff;font:900 13px Arial;display:flex;align-items:center;justify-content:center;text-align:center">Chalky<br>&amp; gritty</div>`, 76);

  // ---- the scene, timed to R3 (t = ref time - 4.0 s; frame numbers are R3's at 30 fps) ----
  const f = (n) => +(n / 30 - A).toFixed(3);
  const S = (id) => ({ id, image: `../../.cache/tmp/m63/r3-sections/${id}.png` });
  const emailIds = ['logo', 'hero', 'gross', 'problem', 'product', 'table', 'cta', 'footer'];
  const rowIds = ['t-title', 't-head', 't-r0', 't-r1', 't-r2', 't-r3', 't-r4', 't-r5', 't-pad'];
  const scene = {
    shots: [
      { id: 'mail', at: 0, enter: 'cut', sections: emailIds.map(S),
        ops: [
          { op: 'move', id: 'table', after: 'logo', at: f(160), dur: 0.66 },                         // f160-179: the table is dragged up under the top bar, above the hero
          { op: 'remove', keep: ['table'], at: f(250), spread: 0.22, dur: 0.3 },                    // f250-266: gaps open, the rest squashes to lines and goes
        ] },
      { id: 'card', at: f(346), enter: 'fade', dur: 0.25, image: '../../.cache/tmp/m63/r3-sections/card.png' },
      { id: 'rows', at: f(296), enter: 'cut', sections: rowIds.map(S),
        ops: [
          { op: 'remove', ids: ['t-r0'], at: f(305), style: 'fade', dur: 0.3 },                     // f305-314: the first row goes, the rest close up
          { op: 'remove', ids: ['t-r5'], at: f(318), style: 'fade', dur: 0.3 },                     // f318-327: "Best for" goes
        ] },
    ],
    camera: [
      { at: 0, w: 420, follow: 'table', fy: 0.5, py: 0.6, lock: true },                              // f120: zoomed out, the table low in the panel
      // 2026-12-17 re-timed to his measured moves (camstudy rep-his.json) on the house curve (the teardown default, 1.0 s unless dur)
      { at: f(165), w: 620, follow: 'table', fy: 0.5, py: 0.4, lock: true, dur: 1.6 },               // his f172-220: the table stays pinned (drifting up) while the email flows past and the zoom grows
      { at: f(238), w: 'fit', y: 0.5, dur: 1.0 },                                                      // his f243-277: back out to the whole email
      { at: f(268), w: 'width', follow: 'table', dur: 0.9 },                                          // his f286-337 (crosses the shot cut at f296; ours lands by the cut, the push below carries on)
      { at: f(296), w: 'width', y: 0.5, move: 'cut' },
      { at: f(300), w: 1040, y: 0.5, dur: 1.2 },                                                                                      // slow push while the rows go
      { at: f(346), w: 520, x: 0.5, y: 0.5, move: 'cut' },                                           // the new card, small and centred
    ],
    elements: [
      { kind: 'cursor', label: 'Text', tone: 'orange', on: 'mail', path: [{ at: 0, x: -0.55, y: 0.12 }, { at: f(230), x: -0.55, y: 0.05 }, { at: f(290), x: -0.4, y: 0.1 }] },
      { kind: 'cursor', label: 'Strategy', tone: 'blue', on: 'mail', path: [{ at: 0, sec: 'table', x: 0.7, y: 0.55 }, { at: f(240), sec: 'table', x: 0.75, y: 0.5 }] },
      { kind: 'cursor', label: 'Images', tone: 'green', on: 'mail', path: [{ at: f(240), x: 1.25, y: 0.02 }, { at: f(290), x: 1.1, y: 0.05 }] },
      { kind: 'select', on: 'mail', sec: 'table', at: f(150), out: f(249), pad: 2 },
      { kind: 'select', tone: 'red', on: 'rows', sec: 't-r0', at: f(299), out: f(305) },
      { kind: 'select', tone: 'red', on: 'rows', sec: 't-r5', at: f(312), out: f(318) },
      ...[['k-left', 0.03, 0.04, 0.44, 0.12, 361], ['k-right', 0.53, 0.04, 0.44, 0.12, 367], ['k-logo', 0.06, 0.2, 0.38, 0.05, 372], ['k-tub', 0.56, 0.2, 0.38, 0.06, 374], ['k-prod', 0.08, 0.29, 0.34, 0.24, 382], ['k-tubimg', 0.58, 0.29, 0.34, 0.24, 396], ['k-sticker', 0.82, 0.27, 0.13, 0.11, 408]]
        .map(([id, x, y, w, hh, fr]) => ({ kind: 'paste', on: 'card', image: `../../.cache/tmp/m63/r3-sections/${id}.png`, rect: [x, y, w, hh], at: f(fr), enter: 'fade', dur: 0.17, radius: 0 })),
      { kind: 'cursor', label: 'Images', tone: 'green', on: 'card', path: [{ at: f(350), x: 0.55, y: 0.12 }, { at: f(361), x: 0.3, y: 0.12 }, { at: f(367), x: 0.72, y: 0.13 }, { at: f(374), x: 0.7, y: 0.25 }, { at: f(382), x: 0.3, y: 0.4 }, { at: f(396), x: 0.75, y: 0.42 }, { at: f(408), x: 0.9, y: 0.33 }] },
      { kind: 'cursor', label: 'Text', tone: 'orange', on: 'card', path: [{ at: f(346), x: -0.15, y: 0.42 }, { at: f(414), x: -0.13, y: 0.43 }] },
      { kind: 'cursor', label: 'Strategy', tone: 'blue', on: 'card', path: [{ at: f(346), x: 1.15, y: 0.4 }, { at: f(414), x: 1.16, y: 0.41 }] },
      { kind: 'cursor', label: 'Text', tone: 'orange', on: 'rows', path: [{ at: f(296), sec: 't-r0', x: 0.12, y: 0.5 }, { at: f(312), sec: 't-r5', x: 0.12, y: 0.6 }, { at: f(330), sec: 't-r4', x: 0.1, y: 0.9 }] },
    ],
  };

  // ---- render our panel frame by frame ----
  const spec = await readJSON(path.join(TD, 'gfx', 'spec.json'));
  const g = { id: 'R3', treatment: 'fullscreen', kind: 'diagram', template: 'teardown', layout: 'split', panel: true, on: 0, off: B - A, dur: B - A, items: [{ text: 'x', t: 0 }], params: { scene },
    region: { x: 0, y: 0, w: W, h: H }, reframe: { y0: 0.33, top: 0.56 }, safe: { x: 60, y: 220, w: 870, h: 1220 }, script: '../../presets/bhairoo/templates/teardown.js', said: '', look: null };
  const pageUrl = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href, fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/';
  await pg.size(W, H); await pg.goto(`${pageUrl}?r3`, `location.search === '?r3' && document.readyState === 'complete' && !!window.MG`);
  await pg.eval(`MG.load(${JSON.stringify({ format: '9:16', W, H, fps: FPS, design: spec.design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [g] })}, { mode: 'beat', beat: 'R3' })`);
  const n = Math.round((B - A) * FPS);
  const clip = { x: 0, y: 0, width: W, height: PH };
  for (let i = 0; i < n; i++) {
    const at = (j) => Math.max(0, (i + (j - (MB - 1) / 2) * (SHUTTER / MB)) / FPS);
    await pg.eval(`MG.seek(${at(0).toFixed(5)}); ${raf}`); const a = await pg.png(clip); await pg.eval(`MG.seek(${at(MB - 1).toFixed(5)}); ${raf}`); const z = await pg.png(clip);
    const subs = [a]; if (!a.equals(z)) { for (let j = 1; j < MB - 1; j++) { await pg.eval(`MG.seek(${at(j).toFixed(5)}); ${raf}`); subs.push(await pg.png(clip)); } subs.push(z); } else while (subs.length < MB) subs.push(a);
    subs.forEach((b, j) => fs.writeFileSync(path.join(FR, `s${String(i * MB + j).padStart(5, '0')}.png`), b));
    await pg.eval(`MG.seek(${(i / FPS).toFixed(5)}); ${raf}`); fs.writeFileSync(path.join(FR, `f${String(i).padStart(4, '0')}.png`), await pg.png(clip));   // the sharp frame, for the seek check
  }
  // seek order: frames reached backwards and out of order must equal the forward frames (pure function of t)
  const { imageDiff } = await import('../lib/png.mjs');
  const bad = [];
  for (const i of [280, 170, 75, 200, 60, 158, 66]) { await pg.eval(`MG.seek(${(i / FPS).toFixed(4)}); ${raf}`); const b = await pg.png({ x: 0, y: 0, width: W, height: PH }); if (imageDiff(fs.readFileSync(path.join(FR, `f${String(i).padStart(4, '0')}.png`)), b).differ) bad.push(i); }
  console.log(`${bad.length ? 'FAIL' : 'PASS'} stack frames identical when seeked out of order${bad.length ? ` (differ at frames ${bad.join(', ')})` : ''}`);
  if (pg.errors.length) console.log('page errors:', pg.errors.slice(0, 3));
} finally { await browser.close(); }

// ---- side by side: R3's top panel | ours (same crop), R3's sound ----
const out = path.join(OUT, 'replica-r3.mp4');
await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', String(A), '-t', String(B - A), '-i', REF, '-framerate', String(FPS * MB), '-i', path.join(FR, 's%05d.png'),
  '-filter_complex', `[0:v]crop=1080:${PH}:0:0,scale=540:-2,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='R3 (his)':x=10:y=10:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.6[a];[1:v]tmix=frames=${MB},select='eq(mod(n\\,${MB})\\,${MB - 1})',setpts=N/${FPS}/TB,scale=540:-2,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='ours':x=10:y=10:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.6[b];[a][b]hstack=2,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='f %{eif\\:n+${A * FPS}\\:d}':x=w-150:y=10:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6[v]`,
  '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out], 'side by side');
await runOk(FFMPEG, ['-v', 'error', '-y', '-i', out, '-vf', 'select=not(mod(n\\,6)),scale=540:-2,tile=5x10', '-frames:v', '1', '-q:v', '3', path.join(OUT, 'replica-r3.jpg')], 'sheet');
console.log(`side by side: ${out}\nsheet (every 6th frame): ${path.join(OUT, 'replica-r3.jpg')}`);
