// M50 replica check: (1) a kw-scene beat checked against a render of itself PASSes with ~0 ms errors; (2) the same beat with
// one element delayed 150 ms on purpose FAILs (limit 80 ms) and names that move; (3) the K3 ref-1 replica (its three panel
// beats, the K3 test's scenes) gets a timing-error number per beat instead of an eyeball; (4) rounds stop at 5; the CLI.
// Looks: .cache/tmp/m4x/m50/*/round-*/sheet.jpg + curves.png
//   node engine/test/m50-replica-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, FFMPEG, runOk, readJSON } from '../lib/util.mjs';
import { gfxBuild } from '../lib/gfx.mjs';
import { replica, renderBeat, formatReplica } from '../lib/replica.mjs';
import { makeJob, writeBeats, tally, OUT } from './m4x-harness.mjs';

const { ok, done } = tally();
const D50 = path.join(OUT, 'm50'); fs.mkdirSync(D50, { recursive: true });
const REF1 = path.join(ROOT, 'presets', 'kallaway', 'reference', 'ref-1.mp4');
const words = (await readJSON(path.join(ROOT, 'presets', 'kallaway', 'reference', 'ref-1.transcript.json'))).words;
const wt = (w, from, on) => { const x = words.find((q) => q.start >= from - 0.01 && String(q.text).toLowerCase().replace(/[^a-z']/g, '') === w); return x ? +(x.start - on).toFixed(3) : null; };
// the K3 test's ref-1 replica scenes (engine/test/k3-kallaway-kit-test.mjs), unchanged
const R = [
  { id: 'R1', on: 0, off: 3.25, said: 'This is one of the easiest techniques for becoming a better storyteller.', scene: {
    title: { lines: ['The Easiest Technique', 'For Becoming A *Better Storyteller*'], markLine: 2, at: 0, enterDur: 0.6 },
    elements: [
      { id: 'anchor', kind: 'icon', icon: 'anchor', x: 540, y: 490, w: 104, at: 0, enter: 'fade' },
      { id: 'new', kind: 'node', x: 220, y: 946, w: 176, size: 28, text: 'New Concept', dot: 'top', at: 0, enter: 'fade' },
      { id: 'old', kind: 'node', x: 860, y: 946, w: 176, size: 28, text: 'Existing Concept', dot: 'top', at: 0, enter: 'fade' },
      { id: 'la', kind: 'line', from: 'anchor', to: 'new.top', style: 'solid', width: 2, at: 0, dur: 0.01 }, { id: 'lb', kind: 'line', from: 'anchor', to: 'old.top', style: 'solid', width: 2, at: 0, dur: 0.01 },
      { id: 'rel', kind: 'line', from: 'new', to: 'old', label: 'Relating To', labelType: false, labelSize: 30, at: 0, dur: 0.01 },
      { id: 'blur', kind: 'text', x: 540, y: 776, size: 50, text: 'Anchor Terms', blur: true, blurPx: 16, type: false, at: 0, enter: 'fade' },
      { id: 'p1', kind: 'pulse', x: 540, y: 776, w: 196, at: wt('techniques', 0, 0) - 0.05 },
      { id: 'ring', kind: 'ring', x: 1720, y: 740, r: 250, n: 8, iw: 112, ih: 196, angle: -60, spin: 10, at: 1.45, stagger: 0.03, center: '*Better Storyteller*', centerAt: 2.3 },
      { id: 'p2', kind: 'pulse', x: 1720, y: 740, w: 300, at: wt('storyteller', 2, 0) - 0.15 }],
    camera: [{ at: 1.5, x: 1720, y: 740, move: 'whip', dur: 0.35 }] } },
  { id: 'R2', on: 5.1, off: 9.7, said: "I've gotten billions of views on my own content, and this is one of the core principles I always use.", scene: {
    title: { lines: ["I've Gotten Billions Of Views", 'Using This Same Principle'], markLine: 2, at: 0.15 },
    elements: [
      { id: 'ph', kind: 'phone', x: 540, y: 800, w: 310, name: 'Kallaway', stats: [{ n: '544', l: 'posts' }, { n: '457k', l: 'followers' }, { n: '437', l: 'following' }], counter: { text: '611M', from: 31, dur: 2.6 }, at: 0.15 },
      { id: 'anchor', kind: 'icon', icon: 'anchor', x: 540, y: 258, w: 283, stroke: 1.6, at: 2.4, enter: 'fade' },
      { id: 'new', kind: 'node', x: -143, y: 1258, w: 333, size: 57, text: 'New Concept', dot: 'top', at: 2.4, enter: 'fade' },
      { id: 'old', kind: 'node', x: 1223, y: 1258, w: 333, size: 57, text: 'Existing Concept', dot: 'top', at: 2.4, enter: 'fade' },
      { id: 'la', kind: 'line', from: 'anchor', to: 'new.top', style: 'solid', width: 3.4, at: 2.4, dur: 0.01 }, { id: 'lb', kind: 'line', from: 'anchor', to: 'old.top', style: 'solid', width: 3.4, at: 2.4, dur: 0.01 },
      { id: 'rel', kind: 'line', from: 'new', to: 'old', label: 'Relating To', labelType: false, labelSize: 57, width: 3.4, at: 2.4, dur: 0.01 }],
    camera: [{ at: 0, x: 540, y: 1258, zoom: 2.4, move: 'cut' }, { at: 0.01, x: 540, y: 800, zoom: 1, move: 'cut' }, { at: 2.4, x: 540, y: 1258, zoom: 2.2, move: 'cut' }, { at: 2.45, x: 540, y: 820, zoom: 0.6, move: 'ease', ease: 'out', dur: 0.55 }] } },
  { id: 'R3', on: 9.75, off: 15.25, said: 'When you introduce a new concept, the easiest way to build understanding is by relating it to an existing thing the viewer already', scene: {
    title: { lines: ['Relate The New Concept', 'To An Existing Concept'], markLine: 2, at: 0 },
    elements: [
      { id: 'c1', kind: 'card', x: 540, y: 690, w: 270, h: 456, tag: 'New Concept', title: 'Using A Villain In Educational Content', at: 0.15, enter: 'fade' },
      { id: 'b', kind: 'box', x: 1110, y: 590, w: 350, size: 31, text: 'The Easiest Way To Build Understanding', at: 1.5, out: 4.3 },
      { id: 'lb', kind: 'line', from: [700, 700], to: 'b.left', route: 'elbow', style: 'solid', width: 2, dots: 'start', at: 1.45, dur: 0.3, out: 4.3 },
      { id: 'rel', kind: 'line', from: 'c1.right', to: 'c2.left', label: 'Relating It To', labelSize: 34, at: 3.6, dur: 0.5 },
      { id: 'c2', kind: 'card', x: 1350, y: 690, w: 270, h: 456, tag: 'Existing Concept', title: 'Disney-Style Entertainment Content', at: 4.0, enter: 'fade' }],
    camera: [{ at: 1.2, x: 790, y: 760, move: 'ease' }, { at: 3.5, x: 870, y: 760, move: 'ease' }, { at: 4.6, x: 1180, y: 760, move: 'whip' }] } },
];
// a plain three-step scene for the self check (no camera): elements land at 0.3, 1.2 and 2.1 s
const STEPS = (d = 0) => ({ title: 'Three *Steps*', elements: [
  { id: 'a', kind: 'box', x: 540, y: 520, text: 'Write The Hook', type: false, at: 0.3, enter: 'rise', ease: 'softLand' },
  { id: 'b', kind: 'box', x: 540, y: 760, text: 'Show The Proof', type: false, at: 1.2 + d, enter: 'rise', ease: 'softLand' },
  { id: 'c', kind: 'box', x: 540, y: 1000, text: 'Ask For One Comment', type: false, at: 2.1, enter: 'rise', ease: 'softLand' }] });

const JOB = '_test-m50', TD = makeJob(JOB);
writeBeats(TD, JOB, [
  ['S1', STEPS(0), 'three steps: write the hook, show the proof, ask for one comment', [['hook', 0.3], ['proof', 1.2], ['comment', 2.1]], 3.2],
  ['S2', STEPS(0.15), 'three steps: write the hook, show the proof, ask for one comment', [['hook', 0.3], ['proof', 1.35], ['comment', 2.1]], 3.2],
  ...R.map((b) => [b.id, b.scene, b.said, [['x', 0]], +(b.off - b.on).toFixed(2)]),
]);
await gfxBuild(JOB, { noRender: true });
ok('test beats built (gfx/spec.json)', !!(await readJSON(path.join(TD, 'gfx', 'spec.json')))?.graphics?.length);
const crop = '0,0,1080,1250';   // the graphics field (K2's speaker panel + captions sit below)

// 1-2: self check and the 150 ms delay (reference = a render of S1 at 25 fps)
const self = path.join(D50, 'S1-reference.mp4');
await renderBeat(JOB, 'S1', { fps: 25, out: self });
const A = await replica(self, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'self'), reset: true });
console.log(formatReplica(A).split('\n').map((l) => `      ${l}`).join('\n'));
ok('self check PASSes (errors ≤ 40 ms, nothing missing)', A.pass && (A.timing.maxErrMs ?? 0) <= 40 && A.timing.matched >= 3, `${A.timing.matched}/${A.timing.events} matched, max ${A.timing.maxErrMs} ms, offset ${A.offsetMs} ms`);
const B = await replica(self, { range: [0, 3.2], crop, job: JOB, beat: 'S2', outDir: path.join(D50, 'delayed'), reset: true });
console.log(formatReplica(B).split('\n').map((l) => `      ${l}`).join('\n'));
const hit = B.timing.pairs.find((p) => Math.abs(p.ref - 1.2) < 0.15);
ok('one element delayed 150 ms FAILs (limit 80 ms) at that move', !B.pass && !!hit && hit.errMs >= 100 && hit.errMs <= 200 && Math.abs(B.offsetMs) <= 40, hit ? `move at ${hit.ref} s: ${hit.errMs} ms late; offset ${B.offsetMs} ms; fails: ${B.fails.join('; ')}` : B.fails.join('; '));

// 2b (S7, review 2026-12-13): the whole-graphic offset is its own check. The reference starts 0.4 s later (its first frame held 0.4 s):
//     every move is equally late, so per-move errors stay ~0 and only the offset can catch it
{
  const late = path.join(D50, 'S1-reference-late400.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-i', self, '-vf', 'tpad=start_duration=0.4:start_mode=clone', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', late], 'late reference');
  const L = await replica(late, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'offset'), reset: true });
  console.log(formatReplica(L).split('\n').map((l) => `      ${l}`).join('\n'));
  // (ours' title entrance starts on its first frame, with no calm lead-in, so the meter can't time it: judge the box moves
  //  after 1 s, which both clips show whole)
  const body = L.timing.pairs.filter((p) => p.ref >= 1.0);
  ok('whole graphic 400 ms off: the box moves match after the offset (≤ 40 ms) but the offset check FAILs', !L.pass && L.offset.judged && L.offset.pass === false && Math.abs(Math.abs(L.offsetMs) - 400) <= 40 && body.length >= 2 && body.every((p) => Math.abs(p.errMs) <= 40) && /whole graphic is \d+ ms/.test(L.fails[0]), `offset ${L.offsetMs} ms; box moves ${body.map((p) => `${p.ref} s ${p.errMs} ms`).join(', ')}; ${L.fails.join('; ')}`);
  const L2 = await replica(late, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'offset-free'), reset: true, judgeOffset: false });
  ok('…and with the range chosen by hand (offset not judged) it says so and raises no offset FAIL', L2.offset.judged === false && L2.offset.pass === null && !L2.fails.some((f) => /whole graphic/.test(f)) && /not judged/.test(formatReplica(L2)), formatReplica(L2).split('\n')[2]);
}
// 2c (S7): video playing inside the reference (a 240×300 box, testsrc2 cut with another pattern every 0.35 s, like the
//     footage with cuts in ref-1's phone) where ours has
//     a still placeholder. Kept, it disturbs the timing; masked automatically (default) the self check passes again;
//     an explicit --mask over the box does the same
{
  const busy = path.join(D50, 'S1-reference-media.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-i', self, '-f', 'lavfi', '-i', 'testsrc2=s=240x300:r=25:d=3.2', '-f', 'lavfi', '-i', 'rgbtestsrc=s=240x300:r=25:d=3.2', '-filter_complex', "[1:v][2:v]overlay=0:0:enable='between(mod(t,0.7),0.35,0.7)'[m];[0:v][m]overlay=780:880:shortest=1,format=yuv420p", '-c:v', 'libx264', '-crf', '14', busy], 'reference with media');
  const K = await replica(busy, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'media-keep'), reset: true, media: 'keep' });
  const Au = await replica(busy, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'media-auto'), reset: true });
  const Mk = await replica(busy, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'media-mask'), reset: true, media: 'keep', mask: '770,870,260,320' });
  console.log(formatReplica(Au).split('\n').map((l) => `      ${l}`).join('\n'));
  const sum = (x) => `${x.pass ? 'PASS' : 'FAIL'} ${x.timing.matched}/${x.timing.events} matched, max ${x.timing.maxErrMs} ms, offset ${x.offsetMs} ms, ${x.fails.length} fails`;
  ok('media inside the reference disturbs the check when kept (media: keep)', !K.pass, sum(K));
  ok('media masked automatically: the self check passes again (moves matched ≤ 40 ms, offset ≤ 40 ms)', Au.pass && Au.media.maskedPct > 0 && (Au.timing.maxErrMs ?? 0) <= 40 && Math.abs(Au.offsetMs) <= 40 && Au.timing.matched >= 3, `${sum(Au)}, masked ${Au.media.maskedPct} % of the field`);
  ok('an explicit --mask over the box does the same', Mk.pass && Mk.masks.length === 1 && Math.abs(Mk.offsetMs) <= 40, sum(Mk));
}

// 3: the K3 ref-1 replica, beat by beat (ranges chosen by hand from the transcript: the offset is reported, not judged;
//    the phone/card footage in the reference is masked by the media rule, S7)
const nums = [];
for (const b of R) {
  const X = await replica(REF1, { range: [b.on, b.off], crop, job: JOB, beat: b.id, outDir: path.join(D50, `ref1-${b.id}`), reset: true, judgeOffset: false });
  console.log(formatReplica(X).split('\n').map((l) => `      ${l}`).join('\n'));
  nums.push(X);
}
ok('ref-1 replica: every beat gets a timing-error number', nums.every((x) => x.timing.matched > 0 && Number.isFinite(x.timing.medianErrMs)), nums.map((x) => `${x.beat}: ${x.timing.matched}/${x.timing.events} matched, median ${x.timing.medianErrMs} ms, max ${x.timing.maxErrMs} ms, ${x.pass ? 'PASS' : 'FAIL'}`).join(' | '));
// S7: ref-1's footage plays inside a phone / card that the reference's camera keeps moving, so its reference-only motion is
// one big region (38-60 % of the field), not a compact screen: it is NOT masked (that would hide the camera too) and each
// beat says so (NEEDS A LOOK) instead of passing a contaminated number off as clean. The ref-1 numbers stay indicative.
ok('ref-1: reference-only motion too big to be embedded media is reported (NEEDS A LOOK), not masked away', nums.every((x) => x.media?.notMaskedPct > 0 && /NEEDS A LOOK/.test(formatReplica(x))), nums.map((x) => `${x.beat}: masked ${x.media?.maskedPct} %, left in ${x.media?.notMaskedPct} %`).join(' | '));
fs.writeFileSync(path.join(D50, 'ref1-summary.txt'), nums.map((x) => formatReplica(x)).join('\n\n'));

// 4: rounds stop at 5 (four more runs into the self folder, then a sixth is refused with the reason) + the CLI
for (let i = 0; i < 4; i++) await replica(self, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'self') });
const six = await replica(self, { range: [0, 3.2], crop, job: JOB, beat: 'S1', outDir: path.join(D50, 'self') });
ok('a sixth round is refused with what the last round said', six.stopped === true && /5 rounds/.test(six.why), six.why);
const c = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'replica', self, '--range', '0-3.2', '--crop', crop, '--job', JOB, '--beat', 'S2', '--reset'], { encoding: 'utf8', cwd: ROOT });
ok('CLI: benefic replica … exits 1 on the delayed beat', c.status === 1 && /FAIL replica round 1/.test(c.stdout), c.stdout.split('\n')[0] || c.stderr.slice(-200));
console.log(`      look: ${D50}\\*\\round-1\\sheet.jpg and curves.png`);
done();
