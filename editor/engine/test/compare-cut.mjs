// Compare a Benefic cut with a reference cut made by a person (rubric plan.json, keep ranges in raw seconds).
//   node engine/test/compare-cut.mjs <job> <reference plan.json> [clip]
// Reports how much of the reference's kept time we keep (recall), how much of ours the person also kept
// (precision), and lists the bigger disagreements with the words spoken there.
import path from 'node:path';
import { readJSON } from '../lib/util.mjs';
import { projectDir } from '../lib/project.mjs';

const [job, refFile, clipArg] = process.argv.slice(2);
const p = projectDir(job);
const tl = await readJSON(path.join(p, 'timeline.json'));
const ref = await readJSON(refFile);
const clip = clipArg || tl.tracks.V1[0].clip;
const words = (await readJSON(path.join(p, 'analysis', 'words', `${clip}.json`))).words;
const [n, d] = tl.fps.split('/').map(Number); const fps = n / (d || 1);
const ours = tl.tracks.V1.filter((s) => s.clip === clip).map((s) => [s.srcIn / fps, s.srcOut / fps]);
const theirs = ref.sections.flatMap((s) => s.keep);
const STEP = 0.01, end = Math.max(...ours.flat(), ...theirs.flat()) + 1;
const mark = (ranges) => { const a = new Uint8Array(Math.ceil(end / STEP)); for (const [s, e] of ranges) a.fill(1, Math.floor(s / STEP), Math.ceil(e / STEP)); return a; };
const A = mark(ours), B = mark(theirs);
// only count speech: a frame counts if a word covers it (pauses/air don't matter)
const speech = new Uint8Array(A.length); for (const w of words) speech.fill(1, Math.floor(w.start / STEP), Math.ceil(w.end / STEP));
let both = 0, a = 0, b = 0;
for (let i = 0; i < A.length; i++) { if (!speech[i]) continue; if (A[i]) a++; if (B[i]) b++; if (A[i] && B[i]) both++; }
console.log(`speech kept: ours ${(a * STEP).toFixed(1)} s, reference ${(b * STEP).toFixed(1)} s, both ${(both * STEP).toFixed(1)} s`);
console.log(`recall (reference speech we keep): ${(100 * both / b).toFixed(1)}%   precision (our speech the reference keeps): ${(100 * both / a).toFixed(1)}%`);
const diffs = []; let cur = null;
for (let i = 0; i < A.length; i++) {
  if (!speech[i]) continue;                                   // pauses neither start nor end a difference
  const k = A[i] === B[i] ? null : A[i] ? 'only ours' : 'only reference', t = i * STEP;
  if (cur && (k !== cur.k || t - cur.e > 1.0)) { if (cur.e - cur.s >= 0.3) diffs.push(cur); cur = null; }
  if (k) { if (!cur) cur = { k, s: t, e: t + STEP }; else cur.e = t + STEP; }
}
if (cur && cur.e - cur.s >= 0.3) diffs.push(cur);
for (const x of diffs) console.log(`${x.k.padEnd(15)} ${x.s.toFixed(1).padStart(7)}-${x.e.toFixed(1).padEnd(7)} ${words.filter((w) => (w.start + w.end) / 2 >= x.s && (w.start + w.end) / 2 < x.e).map((w) => w.text).join(' ')}`);
