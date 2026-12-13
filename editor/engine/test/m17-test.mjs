// M17 3D graphics test, in the real graphics page (headless Edge, WebGL), 9:16 and 16:9.
//   node engine/test/m17-test.mjs
// Done-when: a 3D graphic renders deterministically (same frames in any seek order) with clean alpha.
// 1. three.js r185 is vendored as a classic script (works from file://) and loads only when a 3D graphic is on the page
// 2. each 3D template mounts, draws in its box, shows the beat's words (DOM mirror read by check-page) at a readable size
//    in token fonts, is invisible before its word and gone at the end
// 3. determinism: the same frames forward, backward and shuffled are pixel-identical; a fresh page gives the same pixels;
//    a planted template that keeps state between seeks is caught
// 4. clean alpha: no dark fringe on semi-transparent edges, nothing drawn outside the objects (alpha 0 corners)
// 5. one WebGL context for many 3D graphics; MG.release frees it
// Sheets: .cache/tmp/m17-test/*.png (look at them).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, PATHS, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { decodePng, seenDiff } from '../lib/png.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm17-test'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const design = await readJSON(path.join(ROOT, 'presets', 'default', 'design.json'));
const fams = new Set(Object.values(design.fonts).map((f) => f.family));
const PAGE = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href;
const base = pathToFileURL(ROOT).href + '/';

// 1. the vendored build
const three = fs.readFileSync(path.join(ROOT, 'engine', 'gfx', 'vendor', 'three.min.js'), 'utf8');
ok('three.js r185 vendored as a classic script (no import/export left, MIT header kept)', /const t = "185"/.test(three) && !/^\s*(import|export)\s*\{/m.test(three) && /SPDX-License-Identifier: MIT/.test(three) && fs.existsSync(path.join(ROOT, 'engine', 'gfx', 'vendor', 'three-LICENSE.txt')));
ok('page.html does not load three.js up front (only 3D graphics pay for it)', !/three/.test(fs.readFileSync(path.join(ROOT, 'engine', 'gfx', 'page.html'), 'utf8')));

const CASES = [
  { tpl: '3d-stat', items: ['73%'], sub: 'of buyers compare on price', layout: 'overlay' },
  { tpl: '3d-stat', items: ['12,500'], sub: 'emails a week', layout: 'overlay', tag: 'comma' },
  { tpl: '3d-orbit', items: ['Explain the product', 'Show the result', 'Prove it works'], layout: 'panel' },
  { tpl: '3d-bars', items: ['Instagram 40%', 'TikTok 25%', 'YouTube 35%'], layout: 'panel' },
];
const FORMATS = {
  '9:16': { W: 1080, H: 1920, overlay: { x: 76, y: 269, w: 853, h: 384 }, panel: { x: 0, y: 0, w: 1080, h: 960 }, safe: [0.06, 0.115, 0.80, 0.635] },
  '16:9': { W: 1920, H: 1080, overlay: { x: 1114, y: 130, w: 691, h: 540 }, panel: { x: 960, y: 0, w: 960, h: 1080 }, safe: [0.05, 0.07, 0.90, 0.86] },
};
const gOf = (cs, F, fmt, id = 'G0', on = 1) => ({
  id, template: cs.tpl, script: cs.script === undefined ? `presets/default/templates/${cs.tpl}.js` : cs.script, variant: null, treatment: cs.layout === 'panel' ? 'fullscreen' : 'overlay',
  layout: cs.layout === 'panel' ? 'split' : fmt === '9:16' ? 'top' : 'float', panel: cs.layout === 'panel', on, off: on + 4, dur: 4,
  items: cs.items.map((text, i) => ({ text, t: 0.3 + i * 0.7 })), count: null, title: null, eyebrow: null, sub: cs.sub || null, params: cs.params || {},
  region: F[cs.layout], safe: { x: F.safe[0] * F.W, y: F.safe[1] * F.H, w: F.safe[2] * F.W, h: F.safe[3] * F.H }, avoid: null, said: [...cs.items, cs.sub || ''].join(' '),
});
const bundleOf = (fmt, F, graphics) => ({ format: fmt, W: F.W, H: F.H, fps: 30, design, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base, graphics });

// pixels of a PNG inside a box: alpha coverage, dark fringe share, corner alpha
function alphaStats(buf, box) {
  const P = decodePng(buf), { w, data } = P, A = (x, y) => data[(y * w + x) * 4 + 3];
  const lum = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  let drawn = 0, semi = 0, fringe = 0, outside = 0;
  const x0 = Math.max(0, box.x), y0 = Math.max(0, box.y), x1 = Math.min(P.w, box.x + box.w), y1 = Math.min(P.h, box.y + box.h);
  for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) {
    const a = A(x, y), inBox = x >= x0 && x < x1 && y >= y0 && y < y1;
    if (!inBox) { if (a > 0) outside++; continue; }
    if (a > 8) drawn++;
    if (a > 24 && a < 232) {   // an edge pixel: its straight (unpremultiplied) colour vs the solid pixels around it
      semi++;
      // a halo is darker than EVERY solid pixel next to it (a dark side face next to a light front is not a halo)
      const i = (y * w + x) * 4; let mn = Infinity, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= P.w || yy >= P.h) continue; if (A(xx, yy) >= 250) { mn = Math.min(mn, lum((yy * w + xx) * 4)); n++; } }
      if (n && mn > 40 && lum(i) < 0.55 * mn) fringe++;
    }
  }
  return { drawn, semi, fringe, fringeShare: semi ? fringe / semi : 0, outside };
}
const same = (a, b) => Buffer.compare(a, b) === 0;
// the 3D render itself: a hash of every 3D canvas's pixels (bit-exact). The screenshot adds the compositor, whose rounding
// moves a pixel or two by a level, which un-premultiplying blows up on nearly transparent edge pixels (alpha 5: ±50 in RGB);
// so screenshots are compared premultiplied (as composited), level 8.
// In the page: keep the first pass's canvas pixels (premultiplied) per frame, then measure later passes against them.
const GL_KEEP = (i) => `(() => { window.__ref ||= {}; window.__ref[${i}] = [...document.querySelectorAll('canvas.g3d')].map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data); return 0; })()`;
const GL_DIFF = (i) => `(() => { const R = window.__ref[${i}]; let n = 0, max = 0; [...document.querySelectorAll('canvas.g3d')].forEach((c, k) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, r = R[k];
  for (let p = 0; p < d.length; p += 4) { let m = Math.abs(d[p + 3] - r[p + 3]); for (let q = 0; q < 3; q++) m = Math.max(m, Math.abs(d[p + q] * d[p + 3] - r[p + q] * r[p + 3]) / 255); if (m >= 1) { n++; max = Math.max(max, m); } } }); return { n, max: Math.round(max) }; })()`;
// GPU noise floor (measured on this PC): now and then, in any template, 1-2 pixels differ between identical draws, usually by
// 1 level, once in a while an edge pixel by ~50 (an antialiasing sample flipping). A frame counts as the same when at most 4 of
// its pixels differ; a template that keeps state between seeks moves thousands (the planted one below: 7,000+).
const glSame = (d) => d.n <= 4;
const seen = (a, b) => seenDiff(a, b, 8).changed <= 4;   // the same noise floor, premultiplied (as composited)

const browser = await launch({ width: 1920, height: 1920, profile: 'm17-test' });
const pg = await browser.newPage();
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
const open = async (tag) => pg.goto(`${PAGE}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
try {
  for (const [fmt, F] of Object.entries(FORMATS)) {
    await pg.size(F.W, F.H); await pg.transparent();
    for (const [k, cs] of CASES.entries()) {
      const label = `${fmt} ${cs.tpl}${cs.tag ? ` (${cs.tag})` : ''}`, tag = `${fmt.replace(':', 'x')}-${k}`;
      const g = gOf(cs, F, fmt);
      await open(tag);
      const before3 = await pg.eval('!!window.THREE');
      let placed;
      try { placed = await pg.eval(`MG.load(${JSON.stringify(bundleOf(fmt, F, [g]))}, { mode: 'all' })`); } catch (e) { ok(`${label} mounts`, false, e.message.slice(0, 300)); continue; }
      const hold = 1 + placed[0].holdT, box = (() => { const p = placed[0].placed; return { x: p.x, y: p.y, w: Math.round(p.w * (p.scale || 1)), h: Math.round(p.h * (p.scale || 1)) }; })();
      await pg.eval(`MG.seek(${hold}); ${raf}`);
      const ins = (await pg.eval('MG.inspect()'))[0];
      fs.writeFileSync(path.join(OUT, `${tag}-hold.png`), await pg.png());
      // from here a panel's field is hidden: the alpha, timing and determinism checks look at the 3D canvas alone
      // (BE8: incl. the .gbleed copy of the field the runtime added after M17, which kept the whole panel opaque)
      if (g.panel) await pg.eval(`document.head.insertAdjacentHTML('beforeend', '<style>.g.panel .gi{background:none!important}.g.panel .gi::after{display:none!important}.g.panel .gbleed{display:none!important}</style>'); MG.seek(${hold}); ${raf}`);
      const png = await pg.png();
      const st = alphaStats(png, { x: 0, y: 0, w: F.W, h: F.H });
      const texts = (ins?.texts || []).filter((t) => t.text.trim());
      const words = texts.map((t) => t.text).join(' | ');
      const need = cs.tpl === '3d-orbit' ? [cs.items.at(-1)] : cs.tpl === '3d-bars' ? cs.items.flatMap((s) => s.split(' ')) : [...cs.items, cs.sub];
      ok(`${label} mounts, three.js loaded on demand, draws in its box`, !before3 && pg.errors.length === 0 && st.drawn > 2000 && box.w > 0, `${st.drawn} px drawn, box ${box.w}×${box.h} at ${box.x},${box.y}${pg.errors.length ? `, ${pg.errors[0].slice(0, 160)}` : ''}`);
      ok(`${label} shows the beat's words (check-page can read them)`, need.every((w) => words.includes(w)), words);
      const small = texts.filter((t) => t.check && t.size < 30 * Math.min(F.W, F.H) / 1080);
      ok(`${label} text readable (≥ 30 px at 1080) in token fonts`, !small.length && (ins?.fonts || []).every((f) => fams.has(f)), `sizes ${texts.map((t) => Math.round(t.size)).join(', ')}; fonts ${(ins?.fonts || []).join(', ')}`);
      ok(`${label} clean alpha (no dark fringe on edges)`, st.semi > 50 && st.fringeShare < 0.03, `${st.semi} edge px, ${st.fringe} dark (${(st.fringeShare * 100).toFixed(2)} %)`);
      // timing: nothing before the word, nothing after off
      await pg.eval(`MG.seek(${1 + g.items[0].t - 0.35}); ${raf}`); const pre = alphaStats(await pg.png(), { x: 0, y: 0, w: 0, h: 0 });
      await pg.eval(`MG.seek(${g.off - 0.01}); ${raf}`); const end = alphaStats(await pg.png(), { x: 0, y: 0, w: 0, h: 0 });
      ok(`${label} invisible before its word, gone at the end`, pre.outside === 0 && end.outside === 0, `before ${pre.outside} px, end ${end.outside} px`);
      // determinism: frames in three orders, then a fresh page
      const times = Array.from({ length: 8 }, (_, i) => +(1 + 0.15 + (i * (g.dur - 0.3)) / 7).toFixed(3));
      const grab = async (order, keep) => { const m = {}; for (const i of order) { await pg.eval(`MG.seek(${times[i]})`); m[i] = { gl: await pg.eval(keep ? GL_KEEP(i) : GL_DIFF(i)), png: await pg.png() }; } return m; };
      const fwd = await grab([0, 1, 2, 3, 4, 5, 6, 7], true);
      await pg.eval(`MG.seek(${g.off + 2})`);
      const back = await grab([7, 6, 5, 4, 3, 2, 1, 0]);
      const shuf = await grab([4, 0, 6, 2, 7, 1, 5, 3]);
      const glB = times.filter((_, i) => !glSame(back[i].gl)).length, glS = times.filter((_, i) => !glSame(shuf[i].gl)).length;
      const exact = times.filter((_, i) => back[i].gl.n === 0 && shuf[i].gl.n === 0).length, worst = [...Object.values(back), ...Object.values(shuf)].reduce((a, x) => (x.gl.n > a.n ? x.gl : a), { n: 0, max: 0 });
      const pxB = times.filter((_, i) => !seen(fwd[i].png, back[i].png)).length, pxS = times.filter((_, i) => !seen(fwd[i].png, shuf[i].png)).length;
      ok(`${label} the 3D render is the same in any seek order (8 frames forward / backward / shuffled)`, !glB && !glS, `${exact}/8 bit-exact, worst ${worst.n} px by ${worst.max} levels; ${glB + glS} over the noise floor`);
      ok(`${label} the screenshots match too (premultiplied, as composited)`, !pxB && !pxS, `${pxB} differ backward, ${pxS} shuffled; byte-identical ${times.filter((_, i) => same(fwd[i].png, back[i].png)).length}/8`);
      await open(`${tag}-again`); await pg.eval(`MG.load(${JSON.stringify(bundleOf(fmt, F, [g]))}, { mode: 'all' })`);
      if (g.panel) await pg.eval(`document.head.insertAdjacentHTML('beforeend', '<style>.g.panel .gi{background:none!important}.g.panel .gi::after{display:none!important}.g.panel .gbleed{display:none!important}</style>'); 1`);
      const fresh = {}; for (const i of [7, 3, 0]) { await pg.eval(`MG.seek(${times[i]})`); fresh[i] = await pg.png(); }
      ok(`${label} a fresh page gives the same frames (premultiplied, level 8)`, [7, 3, 0].every((i) => seen(fresh[i], fwd[i].png)), [7, 3, 0].map((i) => (same(fresh[i], fwd[i].png) ? '=' : seen(fresh[i], fwd[i].png) ? '≈' : '≠')).join(''));
      fs.writeFileSync(path.join(OUT, `${tag}-mid.png`), fwd[2].png);
    }
  }

  // 3b. planted: a 3D template that turns a little more on every seek (state between seeks) must be caught
  {
    const F = FORMATS['16:9']; await pg.size(F.W, F.H); await open('planted');
    await pg.eval(`MG.three().then(() => MG.tpl3d('m17-planted', { build(x) { const { T } = x; const s = new T.Scene(); const cam = new T.PerspectiveCamera(30, x.W / x.H, 0.1, 50); cam.position.z = 6;
      const m = new T.Mesh(new T.BoxGeometry(1.4, 1.4, 1.4), new T.MeshBasicMaterial({ color: x.color('accent') })); s.add(m);
      return { scene: s, camera: cam, update(t) { m.rotation.y += 0.13; m.rotation.x = t * 0.2; } }; } }))`);
    const g = gOf({ tpl: 'm17-planted', items: ['x'], layout: 'overlay', script: null }, F, '16:9');
    await pg.eval(`MG.load(${JSON.stringify(bundleOf('16:9', F, [g]))}, { mode: 'all' })`);
    const a = []; for (const [i, t] of [1.5, 2.0, 2.5].entries()) { await pg.eval(`MG.seek(${t})`); await pg.eval(GL_KEEP(i)); a.push(await pg.png()); }
    const b = []; for (const [i, t] of [[2, 2.5], [1, 2.0], [0, 1.5]]) { await pg.eval(`MG.seek(${t})`); b[i] = { gl: await pg.eval(GL_DIFF(i)), png: await pg.png() }; }
    const worst = b.reduce((m, x) => (x.gl.n > m.n ? x.gl : m), { n: 0 });
    ok('a planted stateful 3D template is caught (far over the noise floor, screenshots differ)', b.some((x) => !glSame(x.gl)) && a.some((x, i) => !seen(x, b[i].png)), `worst ${worst.n} px by ${worst.max} levels`);
  }

  // 5. one WebGL context for many 3D graphics; release frees it
  {
    const F = FORMATS['16:9']; await pg.size(F.W, F.H); await open('contexts');
    await pg.eval(`window.__ctx = 0; const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, a) { if (/webgl/.test(k)) window.__ctx++; return o.call(this, k, a); }; 1`);
    const many = Array.from({ length: 20 }, (_, i) => gOf(CASES[i % CASES.length], F, '16:9', `M${i}`, 1 + i * 0.5));
    await pg.eval(`MG.load(${JSON.stringify(bundleOf('16:9', F, many))}, { mode: 'all' })`);
    for (const t of [2, 4, 6, 8, 10]) await pg.eval(`MG.seek(${t})`);
    const n = await pg.eval('window.__ctx'), lost0 = await pg.eval('MG._gl.getContext().isContextLost()');
    await pg.eval(`MG.seek(6); ${raf}`); const shot = await pg.png(); fs.writeFileSync(path.join(OUT, 'many-16x9.png'), shot);
    const drawn = alphaStats(shot, { x: 0, y: 0, w: F.W, h: F.H }).drawn;
    ok('20 3D graphics on one page share one WebGL context and all draw', n === 1 && !lost0 && drawn > 5000 && pg.errors.length === 0, `${n} context(s), ${drawn} px at t=6${pg.errors.length ? `, ${pg.errors[0].slice(0, 120)}` : ''}`);
    const gl = await pg.eval(`(() => { const g = MG._gl.getContext(); MG.release(); return g.isContextLost() && MG._gl === null; })()`);
    ok('MG.release frees the 3D scenes and loses the context', gl);
  }
} finally { browser.close(); }
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed  (sheets in ${OUT})`);
process.exitCode = failed ? 1 : 0;
