// M49 ease fit from footage: our own rendered kw-scene graphic with 10 moves of known ease + length (each a box rising in on
// its own row at its own time) → `benefic motion --track` per move: the right ease in the top 2 and the length within ±1 f
// for ≥ 8 of 10. Also: motion.mjs's EASES match MG.ease (the M46 runtime) exactly.
// Looks: .cache/tmp/m4x/m49/*.track.png
//   node engine/test/m49-ease-fit-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { design } from '../lib/gfx.mjs';
import { trackFit, EASES } from '../lib/motion.mjs';
import { makeJob, graphic, page, renderVideo, tally, OUT } from './m4x-harness.mjs';

const { ok, done } = tally();
const D49 = path.join(OUT, 'm49'); fs.mkdirSync(D49, { recursive: true });
const MOVES = [['softLand', 12], ['snapSettle', 14], ['whip', 9], ['glide', 10], ['cruise', 9], ['softInOut', 12], ['popOver', 15], ['crashIn', 10], ['gentleIn', 9], ['bounceHard', 22]];
const ROW = 170, Y0 = 150, GAP = 1.0;
const scene = { elements: MOVES.map(([e, f], i) => ({ id: `m${i}`, kind: 'box', x: 540, y: Y0 + i * ROW, w: 560, text: `${e} ${f}f`, type: false, enter: 'rise', ease: e, enterDur: f / 30, at: 0.3 + i * GAP })) };
const JOB = '_test-m49', TD = makeJob(JOB), DS = await design(TD), P = await page('m49-test');
let video;
try {
  await P.load(graphic(TD, 'T1', scene, 0.3 + MOVES.length * GAP + 0.5), DS, TD);
  const same = await P.eval(`(${JSON.stringify(Object.keys(EASES))}).map((k) => [k, [0.05, 0.2, 0.4, 0.6, 0.8, 0.95].map((p) => MG.ease[k](p))])`);
  const off = same.filter(([k, v]) => v.some((x, i) => Math.abs(x - EASES[k]([0.05, 0.2, 0.4, 0.6, 0.8, 0.95][i])) > 1e-12)).map(([k]) => k);
  ok('motion.mjs EASES = MG.ease (runtime) for all 12', !off.length, off.join(', '));
  video = await renderVideo(P, path.join(D49, 'ten-moves.mp4'), { fps: 30, a: 0, b: 0.3 + MOVES.length * GAP + 0.3, scale: 540 });
} finally { P.close(); }

let good = 0; const lines = [];
for (const [i, [ease, f]] of MOVES.entries()) {
  const at = 0.3 + i * GAP, y = Y0 + i * ROW;
  const crop = `0,${((y - 70) / 1920).toFixed(4)},1,${(190 / 1920).toFixed(4)}`;
  const R = await trackFit(video, { range: [+(at - 0.1).toFixed(2), +(at + f / 30 + 0.35).toFixed(2)], crop, outDir: D49, name: `move${i + 1}-${ease}` });
  const k = R.fits.slice(0, 2).findIndex((x) => x.ease === ease), hit = k >= 0 && Math.abs(R.fits[k].frames - f) <= 1;
  if (hit) good++;
  lines.push(`${hit ? 'ok  ' : 'MISS'} ${ease} ${f} f → ${R.fits.map((x) => `${x.ease} ${x.frames} f (${x.err})`).join(', ')} [${R.channel}, start ${R.fits[0].start} vs ${at}]`);
}
console.log(lines.map((l) => `      ${l}`).join('\n'));
ok(`right ease in the top 2 and length ±1 f for ≥ 8 of 10 moves`, good >= 8, `${good}/10`);
console.log(`      look: ${D49}\\move*.track.png`);
done();
