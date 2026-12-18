// M46 measured eases in the runtime: MG.ease has the 12 motionmaxxing eases (+ MG.easeFrames) next to the old six; each
// one's share of travel at 10 / 25 / 50 / 75 % of the time matches motionmaxxing's shape table (references/motion.md §2)
// within 3 points; old names give the same values as before; kw-scene elements and camera keyframes can name them.
// Looks: .cache/tmp/m4x/m46-curves.png (the 12 curves) and m46-strip.jpg (4 eases on kw-scene rise entrances, every frame).
//   node engine/test/m46-eases-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { design } from '../lib/gfx.mjs';
import { makeJob, graphic, page, sheet, tally, OUT } from './m4x-harness.mjs';

const { ok, done } = tally();
// motionmaxxing references/motion.md §2 table: % done at 10 / 25 / 50 / 75 % of the time
const SHAPE = { cruise: [10, 25, 50, 75], glide: [16, 39, 69, 91], softInOut: [4, 17, 50, 83], softLand: [30, 59, 85, 95], gentleIn: [1, 6, 24, 55], snapSettle: [54, 84, 96, 98],
  whip: [23, 52, 83, 97], accelExit: [0, 3, 16, 47], crashOut: [0, 0, 6, 32], popOver: [10, 46, 96, 108], crashIn: [91, 118, 110, 103], bounceHard: [13, 62, 138, 139] };
const FRAMES = { crashIn: 10, popOver: 15, bounceHard: 22, snapSettle: 11, softLand: 12, whip: 7, glide: 10, cruise: 9, softInOut: 9, gentleIn: 9, accelExit: 13, crashOut: 17 };
const OLD = { lin: (p) => p, out3: (p) => 1 - (1 - p) ** 3, out5: (p) => 1 - (1 - p) ** 5, inout: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2),
  back: (p) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2; }, expo: (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p)) };

const JOB = '_test-m46', TD = makeJob(JOB), D = await design(TD);
const P = await page('m46-test');
try {
  await P.load(graphic(TD, 'E1', { elements: [] }, 2), D, TD);
  const got = await P.eval(`(() => { const o = {}; for (const k of Object.keys(MG.ease)) o[k] = [0, 0.1, 0.25, 0.5, 0.75, 1, -0.2, 1.3].map((p) => MG.ease[k](p)); return { o, fr: MG.easeFrames }; })()`);
  const bad = [];
  for (const [k, want] of Object.entries(SHAPE)) {
    const v = got.o[k]; if (!v) { bad.push(`${k} missing`); continue; }
    const pts = v.slice(1, 5).map((x) => x * 100), off = pts.map((x, i) => Math.abs(x - want[i]));
    console.log(`      ${k.padEnd(11)} ${pts.map((x) => x.toFixed(1).padStart(5)).join(' ')}   table ${want.join('/')}   max off ${Math.max(...off).toFixed(1)}`);
    if (Math.max(...off) > 3) bad.push(`${k} off by ${Math.max(...off).toFixed(1)}`);
    if (Math.abs(v[0]) > 1e-9 || Math.abs(v[5] - 1) > 1e-9 || v[6] !== 0 || v[7] !== 1) bad.push(`${k} ends ${v[0]}, ${v[5]}, clamp ${v[6]}, ${v[7]}`);
  }
  ok('12 measured eases: % of travel at 10/25/50/75 % of time within 3 points of motionmaxxing\'s table; f(0)=0, f(1)=1, clamped', !bad.length, bad.join('; '));
  ok('MG.easeFrames = motionmaxxing default frames', JSON.stringify(got.fr) === JSON.stringify(FRAMES) || Object.entries(FRAMES).every(([k, f]) => got.fr?.[k] === f));
  const oldBad = Object.entries(OLD).filter(([k, f]) => [0, 0.1, 0.25, 0.5, 0.75, 1].some((p, i) => Math.abs(got.o[k][i] - f(p)) > 1e-12)).map(([k]) => k);
  ok('old ease names unchanged (lin out3 out5 inout back expo)', !oldBad.length, oldBad.join(', '));

  // the 12 curves, drawn in the page (for looking)
  await P.eval(`(() => { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'); s.setAttribute('width', 1080); s.setAttribute('height', 1920);
    Object.assign(s.style, { position: 'fixed', left: 0, top: 0, background: '#111', zIndex: 99 }); const names = Object.keys(MG.easeFrames);
    names.forEach((k, i) => { const cx = 40 + (i % 3) * 345, cy = 60 + Math.floor(i / 3) * 460, w = 300, h = 300;
      const r = document.createElementNS(NS, 'rect'); Object.entries({ x: cx, y: cy + 60, width: w, height: h, fill: 'none', stroke: '#444' }).forEach(([a, v]) => r.setAttribute(a, v)); s.appendChild(r);
      let d = ''; for (let j = 0; j <= 60; j++) { const p = j / 60, y = MG.ease[k](p); d += (j ? 'L' : 'M') + (cx + p * w).toFixed(1) + ' ' + (cy + 60 + h - y * h).toFixed(1); }
      const pa = document.createElementNS(NS, 'path'); pa.setAttribute('d', d); pa.setAttribute('fill', 'none'); pa.setAttribute('stroke', '#fff'); pa.setAttribute('stroke-width', 4); s.appendChild(pa);
      const tx = document.createElementNS(NS, 'text'); tx.setAttribute('x', cx); tx.setAttribute('y', cy + 40); tx.setAttribute('fill', '#ddd'); tx.setAttribute('font-size', 34); tx.setAttribute('font-family', 'sans-serif'); tx.textContent = k + ' ' + MG.easeFrames[k] + 'f'; s.appendChild(tx); });
    document.body.appendChild(s); })()`);
  fs.writeFileSync(path.join(OUT, 'm46-curves.png'), await P.pg.png());

  // kw-scene: 4 boxes rise together, each on its own measured ease, plus a camera keyframe naming one; every frame for 0.6 s
  const NAMES = ['softLand', 'snapSettle', 'popOver', 'crashIn'];
  const scene = { title: 'Four *Eases*', elements: NAMES.map((n, i) => ({ id: n, kind: 'box', x: 540, y: 430 + i * 190, w: 520, text: n, enter: 'rise', ease: n, enterDur: 0.5, at: 0.1 })),
    camera: [{ at: 1.0, zoom: 1.2, move: 'ease', ease: 'whip' }] };
  await P.load(graphic(TD, 'S1', scene, 2.5), D, TD);
  const pngs = []; for (let f = 2; f < 20; f++) pngs.push(await P.shot(f / 30));
  await sheet(pngs, path.join(OUT, 'm46-strip.jpg'), 9, 240);
  const pos = await P.eval(`(async () => { const out = {}; for (const t of [0.15, 0.2, 0.3, 0.45, 0.7]) { MG.seek(t); out[t] = [...document.querySelectorAll('.kw-box')].map((e) => +e.getBoundingClientRect().height.toFixed(1)); } return out; })()`);
  // rise scales 0.62 → 1: the box height at a time follows each ease (snapSettle ahead of softLand early; popOver behind early, crashIn past 1)
  const h = (t, i) => pos[t][i], full = h(0.7, 0);
  ok('kw-scene: an element names a measured ease (different curves visible at the same time)', h(0.2, 1) > h(0.2, 0) && h(0.2, 0) > h(0.2, 2) && h(0.2, 3) > full * 1.0, `heights at 0.2 s: ${NAMES.map((n, i) => `${n} ${h(0.2, i)}`).join(', ')}; rest ${full}`);
  ok('kw-scene: all land at rest after enterDur', NAMES.every((_, i) => Math.abs(h(0.7, i) - full) < 0.6), NAMES.map((_, i) => h(0.7, i)).join(', '));
  const cam = await P.eval(`(() => { const c = document.querySelector('[class*=kw-cam]') || document.querySelector('.kw-canvas'); const z = (t) => { MG.seek(t); const m = (c && getComputedStyle(c).transform) || ''; const v = m.match(/matrix\\(([^,]+)/); return v ? +(+v[1]).toFixed(3) : null; }; return [1.0, 1.0 + 7 / 30 * 0.5, 1.0 + 7 / 30, 1.5].map(z); })()`);
  ok('kw-scene: camera keyframe ease "whip" runs 7 f (no dur given) and ends at its zoom', cam[3] === 1.2 && cam[2] != null && Math.abs(cam[2] - 1.2) < 0.005 && cam[1] > 1.1, `zoom at 1.0 / +3.5 f / +7 f / 1.5 s: ${cam.join(', ')}`);
  ok('no page errors', P.pg.errors.length === 0, P.pg.errors.slice(-1).join(''));
} finally { P.close(); }
console.log(`      look: ${path.join(OUT, 'm46-curves.png')}  ${path.join(OUT, 'm46-strip.jpg')}`);
done();
