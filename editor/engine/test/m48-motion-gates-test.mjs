// M48 motion gates: the M47 meter on each rendered graphic layer (gfx/<id>.mov). A planted bad kw-scene graphic (a counter
// that jumps and bumps, then nothing moves for ~1.4 s) FAILs with times under `benefic audit --style-gates`; the clean K3
// sample scene passes; the coupons edit gets a readout per panel (read only, written to .cache/tmp/m4x/m48).
// Run m30-gates-test + b10-b13-test after it (they must still pass).
//   node engine/test/m48-motion-gates-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../lib/util.mjs';
import { gfxBuild } from '../lib/gfx.mjs';
import { motionGates, formatGates } from '../lib/motion.mjs';
import { makeJob, writeBeats, tally, OUT } from './m4x-harness.mjs';

const { ok, done } = tally();
const JOB = '_test-m48', TD = makeJob(JOB), D48 = path.join(OUT, 'm48'); fs.mkdirSync(D48, { recursive: true });
const BAD = { title: 'Followers | *This Year*', elements: [
  { id: 'n', kind: 'counter', look: 'plain', size: 150, x: 540, y: 640, text: '457K', from: 12, at: 0.2, enter: 'fade', countAt: 1.5, dur: 0 },
  { id: 'b', kind: 'box', x: 540, y: 980, text: 'Followers', at: 3.2 }] };
const SAMPLE = { title: { lines: ['Relate The New Concept', 'To An *Existing Concept*'], mark: 'bar', markLine: 2 }, elements: [
  { id: 'anchor', kind: 'icon', icon: 'anchor', x: 540, y: 470, at: 0.1 },
  { id: 'new', kind: 'node', x: 220, y: 930, w: 290, size: 50, text: 'New Concept', dot: 'top', at: 0.3 },
  { id: 'old', kind: 'node', x: 860, y: 930, w: 290, size: 50, text: 'Existing Concept', dot: 'top', at: 0.5 },
  { id: 'la', kind: 'line', from: 'anchor', to: 'new.top', style: 'solid', at: 0.5 }, { id: 'lb', kind: 'line', from: 'anchor', to: 'old.top', style: 'solid', at: 0.7 },
  { id: 'rel', kind: 'line', from: 'new', to: 'old', label: 'Relating To', labelSize: 50, at: 1.0 }, { id: 'pulse', kind: 'pulse', x: 540, y: 470, at: 1.5 },
  { id: 'phone', kind: 'phone', x: 1640, y: 760, counter: { text: '457K', from: 12, size: 52 }, at: 2.1 }, { id: 'pill', kind: 'pill', tone: 'green', x: 1640, y: 1180, size: 52, text: 'Proof', at: 2.9 }],
  camera: [{ at: 2.0, x: 1640, y: 760, move: 'whip' }, { at: 3.1, zoom: 1.35, move: 'ease' }, { at: 4.0, x: 1090, y: 760, zoom: 0.62, move: 'ease', ease: 'out' }] };
// S1 (review 2026-12-13): a graphic that starts empty (nothing until 0.8 s), lands its last box at 2.8 s and holds still
// for reading to its end at 5.0 s: the hold starts ~0.2 s before the last-1.5 s tail window, so only ~0.2 s counts (pass)
const SETTLE = { elements: [0.8, 1.2, 1.6, 2.0, 2.4, 2.8].map((t, j) => ({ id: `s${j}`, kind: 'box', x: 540, y: 420 + j * 170, text: ['Hook', 'Value', 'Proof', 'Offer', 'Ask', 'Close'][j], at: t })) };
writeBeats(TD, JOB, [
  ['M01', BAD, 'from 12 to 457K followers this year', [['457K', 0.2], ['followers', 3.2]], 5.0],
  ['M02', SAMPLE, 'relate the new concept to an existing concept, relating to, 457K followers, proof', [['relating', 1.0], ['457K', 2.1]], 5.6],
  ['M03', SETTLE, 'hook value proof offer ask close', [['hook', 0.8]], 5.0],
]);
fs.copyFileSync(path.join(ROOT, 'projects', '_m15-gfx', 'plan', 'beatmap.json'), path.join(TD, 'plan', 'beatmap.json'));   // audit reads the plan; the gates read gfx/spec.json
for (const f of fs.readdirSync(path.join(TD, 'gfx')).filter((f) => /\.(mov|webm)$/.test(f))) fs.rmSync(path.join(TD, 'gfx', f), { force: true });
const r = await gfxBuild(JOB, { noComposite: true });
ok('test graphics built and rendered (check-page clean)', fs.existsSync(path.join(TD, 'gfx', 'M01.mov')) && fs.existsSync(path.join(TD, 'gfx', 'M02.mov')), r.errors.map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 400));

const G = await motionGates(JOB, { force: true, outDir: D48 });
console.log(formatGates(G).split('\n').map((l) => `      ${l}`).join('\n'));
const bad = G.errors.filter((e) => /^M01/.test(e.msg)), good = G.errors.filter((e) => /^M02/.test(e.msg));
const on = 2;   // M01 is on at 2.0 s of the cut
const hold = bad.find((e) => e.check === 'motion-hold' && e.at >= on + 1.6 && e.at <= on + 2.0), pop = bad.find((e) => e.check === 'motion-pop');
ok('planted bad graphic: the frozen stretch FAILs with its time (~1.8-3.2 s into it)', !!hold && hold.at >= on + 1.6 && hold.at <= on + 2.0, hold ? hold.msg : bad.map((e) => e.msg).join(' | '));
ok('planted bad graphic: the popping counter FAILs with its time (~1.5 s into it)', !!pop && Math.abs(pop.at - (on + 1.5)) <= 0.1, pop ? pop.msg : bad.map((e) => e.msg).join(' | '));
ok('the clean K3 sample scene passes the motion gates', !good.length, good.map((e) => e.msg).join(' | '));
{ // S1: settle-then-hold passes; the old rule (whole run counted when it only starts before the tail) would have failed it
  const g3 = G.errors.filter((e) => /^M03/.test(e.msg)), R3 = JSON.parse(fs.readFileSync(path.join(D48, 'M03.motion.json'), 'utf8'));
  const runs = R3.stillness.runs, endHold = runs.find((x) => x.to >= 4.8), lead = runs.find((x) => x.at <= 0.07);
  const oldRule = runs.filter((x) => x.frames / 30 > 0.5 && x.at < 5.0 - 1.5);
  ok('settle-then-hold graphic: the end hold starts before the tail window (so the old rule flagged it)', !!endHold && endHold.at < 3.5 && endHold.frames / 30 > 0.5 && oldRule.includes(endHold), JSON.stringify(runs));
  ok('settle-then-hold graphic: the leading empty run is marked empty', !!lead && lead.empty === true, JSON.stringify(lead));
  ok('settle-then-hold graphic passes the motion gates (no hold error)', !g3.some((e) => e.check === 'motion-hold'), g3.map((e) => e.msg).join(' | '));
}
ok('K3 sample: camera moves read from the scene (3)', G.rows.find((x) => x.id === 'M02')?.cameraMoves === 3);

const c = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'audit', JOB, '--style-gates'], { encoding: 'utf8', cwd: ROOT });
ok('benefic audit --style-gates FAILs and names the motion errors with times', c.status === 1 && /\[motion-hold\]/.test(c.stdout) && /\[motion-pop\]/.test(c.stdout), (c.stdout.split('\n').find((l) => /motion-hold/.test(l)) || c.stdout.slice(0, 300) || c.stderr.slice(-300)).trim());
const rep = fs.existsSync(path.join(TD, 'audit-report.md')) ? fs.readFileSync(path.join(TD, 'audit-report.md'), 'utf8') : '';
ok('audit-report.md has the per-graphic motion readout', /Motion \(M48\)/.test(rep) && /M02 kw-scene/.test(rep));
const n = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'audit', JOB], { encoding: 'utf8', cwd: ROOT });
ok('without gates (kallaway audit.json has no motionGates yet) the motion errors are not raised', !/motion-hold|motion-pop/.test(n.stdout), n.stdout.split('\n')[0]);

// coupons: a readout per panel (gates forced to show what they would say), nothing written into the job
{
  const job = 'book-zero-saving-coupons', JD = path.join(ROOT, 'projects', job), before = fs.readdirSync(JD, { recursive: true }).length;
  const C = await motionGates(job, { force: true, outDir: path.join(D48, 'coupons') });
  fs.writeFileSync(path.join(D48, 'coupons-readout.txt'), formatGates(C));
  console.log(formatGates(C).split('\n').map((l) => `      ${l}`).join('\n'));
  ok(`coupons: a readout per panel (${C.rows.length})`, C.rows.length >= 6 && C.rows.every((x) => Number.isFinite(x.still)));
  ok('coupons job untouched', fs.readdirSync(JD, { recursive: true }).length === before);
}
// S6 (review 2026-12-13): with the gates on, a job whose layers are not rendered must FAIL (nothing measured), not pass on zero
{
  const aside = path.join(D48, 'aside'); fs.rmSync(aside, { recursive: true, force: true }); fs.mkdirSync(aside, { recursive: true });
  const movs = ['M01', 'M02', 'M03'].map((id) => [path.join(TD, 'gfx', `${id}.mov`), path.join(aside, `${id}.mov`)]);
  fs.renameSync(...movs[2]);
  const P = await motionGates(JOB, { force: true, outDir: D48 });
  ok('one layer not rendered: a warning names it, the rest are measured', P.rows.length === 2 && P.warnings.some((w) => w.check === 'motion-unmeasured' && /M03/.test(w.msg)) && !P.errors.some((e) => e.check === 'motion-unmeasured'), formatGates(P).split(String.fromCharCode(10)).filter((l) => /unmeasured|not rendered/.test(l)).join(' | '));
  for (const m of movs.slice(0, 2)) fs.renameSync(...m);
  const Z = await motionGates(JOB, { force: true, outDir: D48 });
  ok('nothing rendered + gates on: FAIL "nothing measured"', !Z.rows.length && Z.errors.some((e) => e.check === 'motion-unmeasured' && /nothing measured/.test(e.msg)), formatGates(Z).split(String.fromCharCode(10)).slice(0, 2).join(' | '));
  const Off = await motionGates(JOB, { outDir: D48 });
  ok('nothing rendered + gates off: a note only (no error)', !Off.errors.length && /nothing measured/.test(Off.note || ''), Off.note);
  for (const [a, b] of movs) fs.renameSync(b, a);
}
done();
