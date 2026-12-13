// M13 orchestrator test (no media): the step list follows the answers (layers, gates, style), skips are run steps that mark
// stages skipped, gates wait for the user, Claude's steps need --done, and the status resumes from project.json.
// Uses a throwaway job projects/_edit-test (removed at the end).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/util.mjs';
import { editSetup, editStatus, editDone, editGo } from '../lib/edit.mjs';

const JOB = '_edit-test', P = path.join(ROOT, 'projects', JOB);   // never touches inbox/
const results = []; const ok = (name, pass, got) => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got !== undefined ? `: ${typeof got === 'string' ? got : JSON.stringify(got)}` : ''}`); };
const clean = () => { fs.rmSync(P, { recursive: true, force: true }); };
const proj = (stages) => fs.writeFileSync(path.join(P, 'project.json'), JSON.stringify({ benefic: 1, job: JOB, inbox: `inbox/${JOB}`, stages }, null, 2));
const ST = (o) => Object.fromEntries(['intake', 'transcribe', 'cut', 'audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export'].map((k) => [k, { status: o[k] || 'todo' }]));
clean();
try {
  fs.mkdirSync(P, { recursive: true });
  proj(ST({}));
  // 1. defaults: every layer, six gates
  await editSetup(JOB, {});
  let s = await editStatus(JOB);
  ok('fresh job: next is intake (run)', s.next.id === 'intake' && s.next.kind === 'run', s.next);
  ok('all layers on: graphics, colour, sound, review steps present', ['beatmap-write', 'gfx-tune', 'grade-look', 'sound-check', 'qa-look', 'review-gate', 'export'].every((id) => s.steps.some((x) => x.id === id)), s.steps.length);
  ok('default gates: cut/beatmap/graphics/color/sound/review wait for the user, audio is auto', ['cut-gate', 'beatmap-gate', 'graphics-gate', 'color-gate', 'sound-gate', 'review-gate'].every((id) => s.steps.some((x) => x.id === id)) && s.steps.some((x) => x.id === 'audio-approve'));

  // 2. resumable: the state comes from project.json; a claude step blocks until --done
  proj(ST({ intake: 'done', transcribe: 'done' }));
  fs.mkdirSync(path.join(P, 'plan'), { recursive: true }); fs.writeFileSync(path.join(P, 'plan', 'cut-candidates.md'), '# x');
  s = await editStatus(JOB);
  ok('resumes at the cut plan (claude)', s.next.id === 'cut-plan' && s.next.kind === 'claude' && s.next.skill === 'cut', s.next.id);
  const go = await editGo(JOB);
  ok('--go stops at a claude step without running anything', go.stop === 'claude' && go.ran.length === 0, go.stop);
  await editDone(JOB, 'cut-plan', 'test');
  s = await editStatus(JOB);
  ok('--done moves on to the cut render', s.next.id === 'cut', s.next.id);
  let threw = false; try { await editDone(JOB, 'cut-gate'); } catch { threw = true; }
  ok('a gate cannot be marked done by Claude', threw);

  // 3. layers off: clean cut = graphics/colour/sound skipped, no beat map; gates trimmed
  await editSetup(JOB, { 'clean-cut': true, gates: 'review' });
  s = await editStatus(JOB);
  const ids = s.steps.map((x) => x.id);
  ok('clean cut: beatmap/graphics/color/sound become skip steps', ['beatmap-skip', 'graphics-skip', 'color-skip', 'sound-skip'].every((id) => ids.includes(id)) && !ids.includes('gfx-tune') && !ids.includes('grade-look'), ids.filter((x) => x.endsWith('-skip')));
  ok('gates review only: the cut is auto-approved, the review waits', ids.includes('cut-approve') && ids.includes('review-gate') && !ids.includes('cut-gate'));

  // 4. a skip step runs: the stage is marked skipped in project.json
  proj(ST({ intake: 'done', transcribe: 'done', cut: 'approved', audio: 'approved' }));
  const g2 = await editGo(JOB);
  const pj = JSON.parse(fs.readFileSync(path.join(P, 'project.json'), 'utf8'));
  ok('--go runs the skips back to back, then stops at QA (needs media)', ['beatmap', 'graphics', 'color', 'sound'].every((k) => pj.stages[k].status === 'skipped') && g2.ran.some((x) => x.id === 'sound-skip'), g2.ran.map((x) => x.id));

  // 5. captions only: an all-face plan step instead of the beat map writing
  await editSetup(JOB, { graphics: false, 'no-graphics': true, 'clean-cut': false });
  const s5 = JSON.parse(fs.readFileSync(path.join(P, 'edit.json'), 'utf8'));
  s5.layers = { ...s5.layers, graphics: false, captions: true, color: true, sfx: true, music: true }; fs.writeFileSync(path.join(P, 'edit.json'), JSON.stringify(s5));
  s = await editStatus(JOB);
  ok('captions only: face-plan step, no beatmap-write / gfx-tune', s.steps.some((x) => x.id === 'face-plan') && !s.steps.some((x) => x.id === 'beatmap-write' || x.id === 'gfx-tune'));

  // 6. a style: the step that applies it comes right after intake
  await editSetup(JOB, { preset: 'soft-ugc' });
  s = await editStatus(JOB);
  ok('a style adds the "style" step after intake', s.steps[1].id === 'style' && /soft-ugc/.test(s.steps[1].text), s.steps[1]);
  threw = false; try { await editSetup(JOB, { preset: 'no-such-style' }); } catch { threw = true; }
  ok('an unknown style is refused at setup', threw);
} finally {
  clean();
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
