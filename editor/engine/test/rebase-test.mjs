// M6 re-base test: the beat map must follow its words when the cut changes, and come back identical when it is undone.
//   node engine/test/rebase-test.mjs [job] [firstCutWord] [lastCutWord]     (default _test-raw 119 129: one face sentence)
// Removes those cut words from the cut plan, re-renders, re-bases; checks every graphic still lands on the same word text;
// puts them back, re-renders, re-bases; checks the plan is identical to the start. Restores the files at the end.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [job = '_test-raw', fa = '119', fb = '129'] = process.argv.slice(2);
const P = path.join(ROOT, 'projects', job), cutPlan = path.join(P, 'plan', 'cut-plan.json'), beatmap = path.join(P, 'plan', 'beatmap.json');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const benefic = (...a) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), ...a], { cwd: ROOT, encoding: 'utf8' }); return r; };
const cutBak = fs.readFileSync(cutPlan, 'utf8'), bmBak = fs.readFileSync(beatmap, 'utf8');
const words = () => read(path.join(P, 'conform', 'words.json')).words;
const sig = () => { const w = words(); return read(beatmap).beats.filter((b) => b.treatment !== 'face').map((b) => [b.id, w[b.anchor].text, ...(b.items || []).map((i) => (i.word != null ? w[i.word].text : '-'))].join('|')); };
const shape = () => JSON.stringify(read(beatmap).beats.map((b) => [b.id, b.first, b.last, b.anchor ?? null, (b.items || []).map((i) => i.word)]));
let ok = true; const check = (name, cond, d = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${d ? `  ${d}` : ''}`); ok = ok && cond; };
try {
  if (benefic('plan', job, '--no-stills').status !== 0) throw new Error('the plan must PASS before the test');
  const before = sig(), shape0 = shape();
  const w = words(), a = w[+fa].src, b = w[+fb].src;
  const p = read(cutPlan);
  p.segments = p.segments.flatMap((s) => {
    if (!s.words || s.words[0] > a || s.words[1] < b) return [s];
    const out = []; if (a - 1 >= s.words[0]) out.push({ ...s, words: [s.words[0], a - 1] }); if (b + 1 <= s.words[1]) out.push({ ...s, words: [b + 1, s.words[1]] }); return out;
  });
  fs.writeFileSync(cutPlan, JSON.stringify(p, null, 2));
  benefic('cut', job, '--no-verify', '--note', 'rebase test: words removed');
  const r1 = benefic('plan', job, '--no-stills');
  check('plan still validates after words were cut', r1.status === 0, r1.stdout.split('\n')[0]);
  check('every graphic lands on the same words', JSON.stringify(sig()) === JSON.stringify(before), sig().join('  '));
  fs.writeFileSync(cutPlan, cutBak);
  benefic('cut', job, '--no-verify', '--note', 'rebase test: words put back');
  const r2 = benefic('plan', job, '--no-stills');
  check('plan validates after the words came back', r2.status === 0, r2.stdout.split('\n')[0]);
  check('the plan is identical to the start (round trip)', shape() === shape0);
} finally {
  fs.writeFileSync(cutPlan, cutBak); fs.writeFileSync(beatmap, bmBak);
  benefic('cut', job, '--no-verify', '--note', 'restored after the rebase test');
  benefic('plan', job);
}
process.exit(ok ? 0 : 1);
