// M13 Orchestrator: "drop and go". One loop over every stage, resumable from project.json, with three kinds of step:
//   run    the engine does it (benefic edit --go runs these back to back)
//   claude needs Claude's judgement (edit the cut plan, write the beat map, look at the looks/QA); Claude does it with the
//          stage's skill, then marks it: benefic edit <job> --done <step>
//   gate   the user approves the stage in the Studio (or it is auto-approved when not in the job's gates)
// Settings (asked once, then kept): projects/<job>/edit.json
//   { preset, layers: { audio, graphics, captions, color, sfx, music, review }, music: "auto"|"none"|"<file>",
//     gates: ["cut","beatmap","graphics","color","sound","review"], exports: ["shorts"], resolve: true, steps: { <id>: {at, note} } }
// Layer off = its stage is marked skipped (PLAN.md shows ⏭). Graphics off + captions on = an all-face beat map (captions only).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, BeneficError, log, readJSON, writeJSON, exists, ensureDir } from './util.mjs';
import { projectDir, inboxDir, loadProject, saveProject } from './project.mjs';

export const EDIT_DEFAULTS = {
  preset: null,
  engines: null,        // M20: whole-edit engines for this reel ("benefic", "motus:<style>"; several = one version each); null = taken from engines.json at setup
  layers: { audio: true, graphics: true, captions: true, color: true, sfx: true, music: true, review: true },
  music: 'auto',
  gates: ['cut', 'beatmap', 'graphics', 'color', 'sound', 'review'],
  exports: [],          // MP4 presets; empty = the format's default (shorts / youtube) or the style's export.json
  resolve: true,
};
const GATEABLE = ['cut', 'audio', 'beatmap', 'graphics', 'color', 'sound', 'review'];
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const mt = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);

export async function editSettings(job) {
  const s = (await readJSON(path.join(projectDir(job), 'edit.json'))) || {};
  return { ...EDIT_DEFAULTS, ...s, layers: { ...EDIT_DEFAULTS.layers, ...(s.layers || {}) }, steps: s.steps || {} };
}
async function saveSettings(job, s) { await ensureDir(projectDir(job)); await writeJSON(path.join(projectDir(job), 'edit.json'), { _about: 'benefic edit (M13): what this job gets and which stages you approve. Change with benefic edit <job> --preset/--no-<layer>/--gates; steps = Claude\'s judgement steps already done.', ...s }); }

/** Apply the one-time answers (CLI flags) to edit.json. */
export async function editSetup(job, f = {}) {
  if (!exists(inboxDir(job)) && !exists(projectDir(job))) throw new BeneficError(`No job "${job}" in inbox/`, `Drop the footage in inbox\\${job}\\ (benefic new ${job}), then: benefic edit ${job}`);
  const s = await editSettings(job);
  if (f.preset) s.preset = f.preset;
  const { parseEngines, takeEngines } = await import('./engines.mjs');
  if (f.engines) s.engines = await parseEngines(f.engines);
  else if (f.motus) s.engines = await parseEngines(`motus:${f.motus}`);
  else if (!s.engines) { const t = await takeEngines(job); s.engines = t.engines; s.enginesFrom = t.from; }
  for (const k of Object.keys(EDIT_DEFAULTS.layers)) { if (f[`no-${k}`]) s.layers[k] = false; if (f[k] === true && f[`no-${k}`] == null) s.layers[k] = true; }
  if (f['clean-cut']) Object.assign(s.layers, { graphics: false, captions: false, color: false, sfx: false, music: false });
  if (f.music) { s.music = String(f.music); if (s.music === 'none') s.layers.music = false; }
  if (f.gates) s.gates = f.gates === 'none' ? [] : String(f.gates).split(',').map((x) => x.trim()).filter((x) => GATEABLE.includes(x));
  if (f['auto-approve']) s.gates = [];
  if (f.exports) s.exports = String(f.exports).split(',').map((x) => x.trim()).filter(Boolean);
  if (f['no-resolve']) s.resolve = false;
  if (f['long-edit']) s.long = 'edit';
  if (f.mix != null) { const { parseMix } = await import('./styles.mjs'); s.mix = await parseMix(f.mix, s.preset); }   // M28: parts borrowed from another style   // M27: a long recording edited as one video (not mined for clips)
  if (s.preset) { const { presetCheck } = await import('./preset.mjs'); await presetCheck(s.preset, { throwOnError: true }); }
  await saveSettings(job, s);
  return s;
}

// ---------- the steps ----------
function steps(job, s, project, pDir) {
  const st = (k) => project.stages?.[k]?.status || 'todo';
  const ok = (k) => ['done', 'approved'].includes(st(k));
  const okSk = (k) => ok(k) || st(k) === 'skipped';
  const marked = (id) => !!s.steps[id];
  const L = s.layers;
  const gfxMode = L.graphics ? 'full' : L.captions ? 'captions' : 'none';
  const soundOn = L.sfx || L.music;
  const f = (rel) => path.join(pDir, rel);
  const gate = (stage, why) => (s.gates.includes(stage)
    ? { id: `${stage}-gate`, stage, kind: 'gate', done: () => st(stage) === 'approved' || st(stage) === 'skipped', text: `You approve the ${stage} in the Studio (${why}). Claude: open it (benefic studio ${job} / studio_open), tell the user what to look at, wait (studio_wait).` }
    : { id: `${stage}-approve`, stage, kind: 'run', op: 'approve', done: () => st(stage) === 'approved' || st(stage) === 'skipped', text: `auto-approve the ${stage} (not one of your gates)` });
  const skip = (stage, why) => ({ id: `${stage}-skip`, stage, kind: 'run', op: 'skip', why, done: () => st(stage) === 'skipped', text: `skip ${stage} (${why})` });
  const L2 = [];
  const add = (x) => L2.push(x);
  // intake + style
  add({ id: 'intake', stage: 'intake', kind: 'run', cmd: ['intake', job], done: () => ok('intake'), text: 'probe, sync the mic, proxies, contact sheets' });
  const mixSpec = Object.entries(s.mix || {}).map(([p, f]) => `${p}=${f}`).join(',');
  if (s.preset || mixSpec) add({ id: 'style', stage: 'intake', kind: 'run', cmd: ['preset', job, s.preset || 'default', '--mix', mixSpec || 'none'], done: () => (project.preset || 'default') === (s.preset || 'default') && JSON.stringify(project.mix || {}) === JSON.stringify(s.mix || {}), text: `use the style "${s.preset || 'default'}"${mixSpec ? ` with ${mixSpec.replace(/=/g, ' from ').replace(/,/g, ', ')}` : ''}` });
  add({ id: 'transcribe', stage: 'transcribe', kind: 'run', cmd: ['transcribe', job], done: () => ok('transcribe'), text: 'word-timed transcript (WhisperX, or a cloud service you switched on)' });
  // M27: a recording of 20 min or more asks first: find clips in it, or edit it as one long video
  const rawSec = (() => { try { return JSON.parse(fs.readFileSync(f('analysis/media.json'), 'utf8')).assets.filter((a) => a.role === 'raw').reduce((t, a) => t + (a.probe?.duration || 0), 0); } catch { return 0; } })();
  if (rawSec >= 20 * 60) add({ id: 'long-recording', stage: 'cut', kind: 'claude', skill: 'clips', done: () => !!s.long || marked('long-recording') || exists(f('plan/cut-plan.json')) || ok('cut'),
    text: `This recording is ${Math.round(rawSec / 60)} min. Ask the user: find the best clips (benefic clips ${job} --suggest, then each clip becomes its own job) or edit it as one long video (benefic edit ${job} --long-edit)` });
  // cut
  add({ id: 'cut-suggest', stage: 'cut', kind: 'run', cmd: ['cut', job, '--suggest'], done: () => ok('cut') || (exists(f('plan/cut-candidates.md')) && mt(f('plan/cut-candidates.md')) >= (Date.parse(project.stages?.transcribe?.at || 0) || 0) - 1000), text: 'retakes, false starts, fillers → plan/cut-plan.json draft' });
  add({ id: 'cut-plan', stage: 'cut', kind: 'claude', skill: 'cut', done: () => marked('cut-plan') || ok('cut'), text: `Read plan/cut-candidates.md and the transcript; edit plan/cut-plan.json (last clean take wins, every keep has a why); check with benefic cut ${job} --dry; then: benefic edit ${job} --done cut-plan` });
  add({ id: 'cut', stage: 'cut', kind: 'run', cmd: ['cut', job], done: () => ok('cut'), text: 'snap the edges, render the cut, verify by re-transcribing' });
  add({ id: 'cut-check', stage: 'cut', kind: 'claude', skill: 'cut', done: () => marked('cut-check') || st('cut') === 'approved', text: `Read cut-review.md and conform/verify.md, look at conform/joins.jpg; fix the plan and re-cut if anything is clipped or a retake is left; then: benefic edit ${job} --done cut-check` });
  add(gate('cut', 'watch it once: every line once, nothing clipped'));
  // audio
  if (L.audio) { add({ id: 'audio', stage: 'audio', kind: 'run', cmd: ['audio', job], done: () => ok('audio'), text: 'polish the voice to -16 LUFS, measured' }); add(gate('audio', 'listen to the before/after')); }
  else add(skip('audio', 'layer off'));
  const ENG = s.engines || ['benefic'], native = ENG.includes('benefic'), mstyles = ENG.filter((e) => e.startsWith('motus:')).map((e) => e.slice(6));
  if (!native) { motusSteps(job, s, project, pDir, mstyles, false, { add, skip, ok, marked, f }); return L2; }
  // beat map + graphics/captions
  if (gfxMode === 'full') {
    add({ id: 'plan-suggest', stage: 'beatmap', kind: 'run', cmd: ['plan', job, '--suggest'], done: () => ok('beatmap') || (exists(f('plan/beatmap-words.md')) && mt(f('plan/beatmap-words.md')) >= mt(f('conform/words.json'))), text: 'numbered words, candidates, music beat grid' });
    add({ id: 'beatmap-write', stage: 'beatmap', kind: 'claude', skill: 'beatmap', done: () => marked('beatmap-write') || ok('beatmap'), text: `Write plan/beatmap.json from plan/beatmap-words.md within the style's ceilings (benefic preset --check); then: benefic edit ${job} --done beatmap-write` });
    add({ id: 'plan', stage: 'beatmap', kind: 'run', cmd: ['plan', job], done: () => ok('beatmap'), text: 'validate, time the beats, storyboard stills' });
    add(gate('beatmap', 'pick A/B/C on the storyboard stills in the Plan tab'));
    add({ id: 'gfx-suggest', stage: 'graphics', kind: 'run', cmd: ['gfx', job, '--suggest'], done: () => ok('graphics') || (exists(f('gfx/gfx.json')) && mt(f('gfx/gfx.json')) >= mt(f('plan/beatmap.timed.json'))), text: 'a template per graphic' });
    add({ id: 'gfx-tune', stage: 'graphics', kind: 'claude', skill: 'graphics', done: () => marked('gfx-tune') || ok('graphics'), text: `Read gfx/briefs.md; set titles/text in gfx/gfx.json; a beat that needs a bespoke graphic: brief a Sonnet subagent to write gfx/custom/<id>.js; then: benefic edit ${job} --done gfx-tune` });
  } else if (gfxMode === 'captions') {
    add({ id: 'face-plan', stage: 'beatmap', kind: 'run', op: 'faceplan', done: () => ok('beatmap'), text: 'captions only: an all-face beat map (no graphics), checked and approved' });
  } else { add(skip('beatmap', 'no graphics, no captions')); add(skip('graphics', 'no graphics, no captions')); }
  if (gfxMode !== 'none') {
    add({ id: 'gfx', stage: 'graphics', kind: 'run', cmd: ['gfx', job], done: () => ok('graphics'), text: gfxMode === 'full' ? 'place off the face, check-page, render, composite' : 'render the captions' });
    add(gate('graphics', 'every graphic and caption on its frame, nothing over the face'));
  }
  // colour
  if (L.color) {
    add({ id: 'grade-suggest', stage: 'color', kind: 'run', cmd: ['grade', job, '--suggest'], done: () => ok('color') || exists(f('grade/looks.jpg')), text: 'balance per clip + every look on real frames' });
    add({ id: 'grade-look', stage: 'color', kind: 'claude', skill: 'grade', done: () => marked('grade-look') || ok('color'), text: `Look at grade/looks.jpg; the style sets the look (grade/grade.json holds only this job's changes: leave it empty unless a frame says otherwise); then: benefic edit ${job} --done grade-look` });
    add({ id: 'grade', stage: 'color', kind: 'run', cmd: ['grade', job], done: () => ok('color'), text: 'grade, measured before/after' });
    add(gate('color', 'skin looks natural, nothing clipped'));
  } else add(skip('color', 'layer off'));
  // sound
  if (soundOn) {
    add({ id: 'sound-setup', stage: 'sound', kind: 'run', op: 'soundcfg', done: () => marked('sound-setup'), text: `music ${L.music ? s.music : 'off'}, SFX ${L.sfx ? 'on' : 'off'} → sound/sound.json` });
    add({ id: 'sound-suggest', stage: 'sound', kind: 'run', cmd: ['sound', job, '--suggest', '--replan'], done: () => ok('sound') || marked('sound-suggest'), text: 'SFX cues for every graphic + the music plan', mark: true });
    add({ id: 'sound', stage: 'sound', kind: 'run', cmd: ['sound', job], done: () => ok('sound'), text: 'SFX + music bed, ducked, mastered to -14 LUFS' });
    add({ id: 'sound-check', stage: 'sound', kind: 'claude', skill: 'sound', done: () => marked('sound-check') || st('sound') === 'approved', text: `Read sound-report.md (every check ✔? a cue the user will hate?); fix cues.json/sound.json and re-run benefic sound ${job} if needed; then: benefic edit ${job} --done sound-check` });
    add(gate('sound', 'listen once with headphones'));
  } else add(skip('sound', 'no SFX, no music'));
  // review
  if (L.review) {
    add({ id: 'qa', stage: 'review', kind: 'run', cmd: ['qa', job], done: () => ['done', 'approved'].includes(st('review')) || (marked('qa') && mt(f('qa-report.md')) >= mt(f('conform/cut-mix.mp4'))), text: 'QA of the finished video + 10 fps sheets', mark: true, okExit: [0, 1] });
    add({ id: 'qa-look', stage: 'review', kind: 'claude', skill: 'review', done: () => marked('qa-look') || ['done', 'approved'].includes(st('review')), text: `Read qa-report.md and look at the sheets around each issue; fix FAILs at their stage (then the stages after it re-run); when it is clean: benefic qa ${job} (review becomes done), then: benefic edit ${job} --done qa-look` });
    add(gate('review', 'watch the whole video; leave notes in the Studio, Claude fixes them; approve when happy'));
  } else add(skip('review', 'layer off'));
  // export
  const ex = [...new Set(s.exports || [])];
  const layersAt = () => Math.max(mt(f('conform/cut-mix.mp4')), mt(f('conform/cut-gfx.mp4')), mt(f('conform/cut-graded.mp4')), mt(f('conform/cut.mp4')));
  const expDone = () => ok('export') && mt(f('export-report.md')) >= layersAt();
  add({ id: 'export', stage: 'export', kind: 'run', cmd: ['export', job, ...(ex[0] ? ['--preset', ex[0]] : []), ...(s.resolve ? [] : ['--no-resolve'])], done: expDone, text: `final MP4 from the camera originals${s.resolve ? ' + DaVinci Resolve timeline' : ''}, verified` });
  for (const e of ex.slice(1)) add({ id: `export-${e}`, stage: 'export', kind: 'run', cmd: ['export', job, '--preset', e, '--no-resolve'], done: () => marked(`export-${e}`) && Date.parse(s.steps[`export-${e}`].at) >= layersAt() - 1 && expDone(), text: `also ${e}`, mark: true });
  if (mstyles.length) motusSteps(job, s, project, pDir, mstyles, true, { add, skip, ok, marked, f });
  return L2;
}

// M20: motus engines. After the cut and the voice, per style: prepare its motus project (projects/<job>/motus-<style>/), Claude
// writes the scene plan from the style guide, validates, reviews its own stills, the user picks/notes/locks in the motus Studio
// scene grid and renders there (or it renders directly when "review" is not a gate), then the render goes to exports/.
// Without the "benefic" engine the native beat map / graphics / grade / sound stages are skipped (the style does them).
function motusSteps(job, s, project, pDir, styles, native, { add, skip, ok, marked, f }) {
  if (!native) for (const k of ['beatmap', 'graphics', 'color', 'sound']) add(skip(k, `the motus engine ${styles.join(', ')} does this`));
  for (const style of styles) {
    const sx = styles.length > 1 || native ? `@${style}` : '';
    const m = (rel) => path.join(pDir, `motus-${style}`, rel);
    const after = (id, file) => marked(id) && Date.parse(s.steps[id].at) >= mt(file) - 1;
    const mp = (() => { try { return JSON.parse(fs.readFileSync(m('project.json'), 'utf8')); } catch { return null; } })();
    const deliverFile = path.join(pDir, 'exports', `${job}-${style}.mp4`);
    const S = ['--style', style];
    add({ id: `motus-prep${sx}`, stage: 'export', kind: 'run', cmd: ['motus', job, ...S], done: () => mp?.style === style && mt(m('conform/packed.mp4')) >= mt(f('conform/cut.mp4')) && mt(m('conform/packed.mp4')) >= mt(f('audio/voice-polished.wav')), text: `motus ${style}: footage from the originals, matte, wide view, voice, words` });
    add({ id: `motus-plan${sx}`, stage: 'export', kind: 'claude', skill: 'motus', done: () => marked(`motus-plan${sx}`) && exists(m('plan/edit.json')), text: `Read engine/vendor/motus/styles/${style}/STYLE.md + style.json (and .claude/skills/motus); write motus-${style}/plan/edit.json from motus-${style}/plan/words.md (2-4 different options per scene); then: benefic edit ${job} --done motus-plan${sx}` });
    add({ id: `motus-validate${sx}`, stage: 'export', kind: 'run', cmd: ['motus', job, 'validate', ...S], done: () => after(`motus-validate${sx}`, m('plan/edit.json')), text: `validate the ${style} plan`, mark: true });
    add({ id: `motus-stills${sx}`, stage: 'export', kind: 'run', cmd: ['motus', job, 'stills', '--posters', '--sheet', ...S], done: () => after(`motus-stills${sx}`, m('plan/edit.json')), text: `posters of every option + contact sheets (${style})`, mark: true });
    add({ id: `motus-look${sx}`, stage: 'export', kind: 'claude', skill: 'motus', done: () => after(`motus-look${sx}`, m('plan/edit.json')), text: `Look at every motus-${style}/review/sheets/cut-*.jpg against the style checklist; fix the plan (validate + stills re-run); then: benefic edit ${job} --done motus-look${sx}` });
    const renderDone = () => mt(m('renders/final.mp4')) >= Math.max(mt(m('plan/edit.json')), mt(m('conform/packed.mp4')));
    if (s.gates.includes('review')) add({ id: `motus-studio${sx}`, stage: 'review', kind: 'gate', done: renderDone, text: `You pick, note and lock every scene in the motus Studio (${style}) and press Render final video. Claude: benefic motus ${job} studio --open --style ${style}, then benefic motus ${job} wait --style ${style} (notes: revise, validate, stills, benefic motus ${job} ack <scenes> --reply "..." --style ${style}; wait again)` });
    else add({ id: `motus-render${sx}`, stage: 'review', kind: 'run', cmd: ['motus', job, 'render', ...S], done: renderDone, text: `render ${style} with the plan's picks` });
    add({ id: `motus-deliver${sx}`, stage: 'export', kind: 'run', cmd: ['motus', job, 'deliver', ...S], done: () => mt(m('renders/final.mp4')) > 0 && mt(deliverFile) >= mt(m('renders/final.mp4')), text: `copy the ${style} render to exports/ and measure it` });
  }
}

/** Where the job is: every step with its state, and the next one. */
export async function editStatus(job) {
  const pDir = projectDir(job);
  const s = await editSettings(job);
  const project = await loadProject(job);
  const list = steps(job, s, project, pDir);
  let next = null;
  const out = list.map((x) => { const d = !!x.done(); if (!d && !next) next = x; return { id: x.id, stage: x.stage, kind: x.kind, done: d, text: x.text, skill: x.skill || null, cmd: x.cmd ? `benefic ${x.cmd.join(' ')}` : null }; });
  return { job, settings: { engines: s.engines || ['benefic'], enginesFrom: s.enginesFrom || null, preset: s.preset, layers: s.layers, music: s.music, gates: s.gates, exports: s.exports, resolve: s.resolve }, steps: out, done: out.filter((x) => x.done).length, of: out.length,
    next: next ? { id: next.id, stage: next.stage, kind: next.kind, text: next.text, skill: next.skill || null, cmd: next.cmd ? `benefic ${next.cmd.join(' ')}` : null } : { id: 'finished', kind: 'done', text: 'Finished: the MP4 and the Resolve timeline are in exports/.' } };
}

export async function editDone(job, id, note = '') {
  const s = await editSettings(job);
  const project = await loadProject(job);
  const step = steps(job, s, project, projectDir(job)).find((x) => x.id === id);
  if (!step) throw new BeneficError(`No step "${id}" for this job`, `See: benefic edit ${job} --status`);
  if (step.kind !== 'claude') throw new BeneficError(`"${id}" is a ${step.kind} step`, step.kind === 'gate' ? 'Gates are approved by the user in the Studio.' : `Run it: benefic edit ${job} --go`);
  s.steps[id] = { at: new Date().toISOString(), note }; await saveSettings(job, s);
  return { job, id, marked: true };
}

// ---------- running ----------
function runCli(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; process.stderr.write(String(d).split('\n').filter(Boolean).map((l) => `    ${l}`).join('\n') + '\n'); });
    p.on('close', (code) => resolve({ code, out, err }));
  });
}

async function internal(job, x, s) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  if (x.op === 'skip') { project.stages[x.stage] = { status: 'skipped', at: new Date().toISOString(), note: `benefic edit: ${x.why}` }; await saveProject(project); return { ok: true }; }
  if (x.op === 'approve') {
    const stt = project.stages[x.stage]?.status;
    if (stt !== 'done') return { ok: false, why: `${x.stage} is ${stt}, not done (read its report)` };
    project.stages[x.stage] = { ...project.stages[x.stage], status: 'approved', at: new Date().toISOString(), note: `${project.stages[x.stage].note || ''} (auto-approved by benefic edit: not one of your gates)`.trim() };
    await saveProject(project); return { ok: true };
  }
  if (x.op === 'faceplan') {   // captions only: one face beat per sentence, then the normal check + approve
    const { sentencesOf } = await import('./beatmap.mjs');
    const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words;
    if (!words?.length) return { ok: false, why: 'no words in conform/words.json' };
    const beats = sentencesOf(words).map(([a, z], i) => ({ id: `B${String(i + 1).padStart(2, '0')}`, first: a, last: z, treatment: 'face', why: 'captions only (graphics layer off)' }));
    const fmt = (await readJSON(path.join(pDir, 'timeline.json')));
    await ensureDir(path.join(pDir, 'plan'));
    await writeJSON(path.join(pDir, 'plan', 'beatmap.json'), { format: fmt && fmt.height > fmt.width ? '9:16' : '16:9', created: new Date().toISOString(), beats, by: 'benefic edit (captions only)' });
    const r = await runCli(['plan', job, '--json']); if (r.code !== 0) return { ok: false, why: `plan check failed: ${r.out.slice(-300)}` };
    const r2 = await runCli(['approve', job, 'beatmap']); return { ok: r2.code === 0, why: r2.out.slice(-200) };
  }
  if (x.op === 'soundcfg') {
    const f = path.join(pDir, 'sound', 'sound.json'); await ensureDir(path.dirname(f));
    const cur = (await readJSON(f)) || {};
    const music = { ...(cur.music || {}), enabled: !!s.layers.music };
    if (s.layers.music && s.music && !['auto', 'none'].includes(s.music)) music.source = s.music;
    await writeJSON(f, { ...cur, music, sfx: { ...(cur.sfx || {}), enabled: !!s.layers.sfx } });
    s.steps['sound-setup'] = { at: new Date().toISOString(), note: 'written by benefic edit' }; await saveSettings(job, s);
    return { ok: true };
  }
  return { ok: false, why: `unknown op ${x.op}` };
}

/** Run every engine step in a row until Claude or the user is needed (or something fails). */
export async function editGo(job, { max = 40 } = {}) {
  const ran = [];
  for (let i = 0; i < max; i++) {
    const pDir = projectDir(job);
    const s = await editSettings(job);
    const project = await loadProject(job);
    const list = steps(job, s, project, pDir);
    const x = list.find((y) => !y.done());
    if (!x) return { job, ran, stop: 'finished', status: await editStatus(job) };
    if (x.kind !== 'run') return { job, ran, stop: x.kind, status: await editStatus(job) };
    log(`▶ [${list.indexOf(x) + 1}/${list.length}] ${x.id}: ${x.text}`);
    const t0 = Date.now();
    let res;
    if (x.op) res = await internal(job, x, s);
    else { const r = await runCli([...x.cmd]); res = { ok: (x.okExit || [0]).includes(r.code), why: r.out.trim().split('\n').slice(-6).join(' | ') }; }
    if (res.ok && x.mark) { const s2 = await editSettings(job); s2.steps[x.id] = { at: new Date().toISOString(), note: 'ran' }; await saveSettings(job, s2); }
    ran.push({ id: x.id, ok: res.ok, seconds: +((Date.now() - t0) / 1000).toFixed(1) });
    // a step that "succeeded" but is still not done (a check failed, a report says NEEDS A LOOK) needs Claude
    const after = steps(job, await editSettings(job), await loadProject(job), pDir).find((y) => y.id === x.id);
    if (!res.ok || !after.done()) {
      return { job, ran, stop: 'failed', failed: { id: x.id, stage: x.stage, why: res.why || `${x.stage} did not finish (see its report)` }, status: await editStatus(job) };
    }
  }
  return { job, ran, stop: 'limit', status: await editStatus(job) };
}
