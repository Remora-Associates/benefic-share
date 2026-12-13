// M12 preset layer test: layering order, inheritance, validation, the job switch (stale + parked files), caption knobs.
// Uses throwaway presets (presets/_t-*) and a throwaway job (projects/_preset-test); removes them at the end.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/util.mjs';
import { stageSettings, presetChain, presetCheck, setPreset, listPresets, deepMerge } from '../lib/preset.mjs';
import { buildPhrases, placePhrases, CAPTION_DEFAULTS } from '../lib/captions.mjs';

const P = (n) => path.join(ROOT, 'presets', n), J = path.join(ROOT, 'projects', '_preset-test');
const w = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2)); };
const results = []; const ok = (name, pass, got) => { results.push({ name, pass: !!pass, got }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${got !== undefined ? `: ${typeof got === 'string' ? got : JSON.stringify(got)}` : ''}`); };
const clean = () => { for (const d of ['_t-base', '_t-child', '_t-bad']) fs.rmSync(P(d), { recursive: true, force: true }); fs.rmSync(J, { recursive: true, force: true }); };
clean();
try {
  w(path.join(P('_t-base'), 'preset.json'), { name: '_t-base', extends: 'default' });
  w(path.join(P('_t-base'), 'grade.json'), { look: 'warm-film', saturation: 1.3 });
  w(path.join(P('_t-base'), 'design.json'), { colors: { accent: '#00AA88' }, captions: { look: 'karaoke', size: { '9:16': 50 } } });
  w(path.join(P('_t-child'), 'preset.json'), { name: '_t-child', extends: '_t-base' });
  w(path.join(P('_t-child'), 'grade.json'), { saturation: 0.9 });
  w(path.join(P('_t-child'), 'design.json'), { captions: { maxWords: 1 } });
  w(path.join(P('_t-bad'), 'design.json'), { colors: { accent: 'orange' }, captions: { look: 'sparkle' }, fontFiles: [{ family: 'Nope', file: 'Nope.ttf' }] });
  w(path.join(P('_t-bad'), 'grade.json'), { look: 'cinema-xyz' });
  w(path.join(P('_t-bad'), 'sound.json'), { sfx: { landing: { stat: 'kazoo' } } });

  // 1. chain + order: default ← base ← child ← job
  ok('chain', JSON.stringify(presetChain('_t-child')) === '["_t-base","_t-child"]', presetChain('_t-child'));
  const g = await stageSettings('grade', { preset: '_t-child', job: { vignette: 0.3 }, defaults: { look: 'clean', saturation: 1, vignette: 0, contrast: 1 } });
  ok('grade layered (look from base, saturation from child, vignette from job, contrast from default)', g.look === 'warm-film' && g.saturation === 0.9 && g.vignette === 0.3 && g.contrast === 1, g);
  const d = await stageSettings('design', { preset: '_t-child' });
  ok('design deep-merged (base accent + caption look/size, child maxWords, default tokens kept)', d.colors.accent === '#00AA88' && d.colors.ink && d.captions.look === 'karaoke' && d.captions.size['9:16'] === 50 && d.captions.maxWords === 1, { accent: d.colors.accent, captions: d.captions });
  ok('deepMerge replaces arrays and skips _keys', JSON.stringify(deepMerge({ a: [1, 2], b: 1 }, { a: [3], _x: 9 })) === '{"a":[3],"b":1}');

  // 2. validation
  const bad = await presetCheck('_t-bad');
  const want = ['not #RRGGBB', 'captions.look', 'Nope.ttf', 'grade.look', 'kazoo'];
  ok('presetCheck catches colour, caption look, font file, grade look, SFX role', !bad.pass && want.every((x) => bad.errors.some((e) => e.includes(x))), bad.errors);
  ok('presetCheck passes the real presets', (await Promise.all((await listPresets()).filter((p) => !p.name.startsWith('_t-')).map((p) => presetCheck(p.name)))).every((c) => c.pass));

  // 3. switching a job: done stages after the cut go stale; job files holding the old numbers are set aside
  const stages = Object.fromEntries(['intake', 'transcribe', 'cut', 'audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export'].map((k) => [k, { status: k === 'review' ? 'todo' : 'done' }]));
  w(path.join(J, 'project.json'), { benefic: 1, job: '_preset-test', inbox: 'inbox/_preset-test', stages });
  w(path.join(J, 'grade', 'grade.json'), { look: 'moody', saturation: 1.2 });
  w(path.join(J, 'sound', 'sound.json'), { _about: 'only a note' });
  const r = await setPreset('_preset-test', '_t-child');
  const pj = JSON.parse(fs.readFileSync(path.join(J, 'project.json'), 'utf8'));
  ok('switch marks audio..export stale, keeps intake/cut', pj.preset === '_t-child' && ['audio', 'beatmap', 'graphics', 'color', 'sound', 'export'].every((k) => pj.stages[k].status === 'stale') && pj.stages.cut.status === 'done', r.stale);
  ok('switch parks a grade.json with numbers, leaves a note-only sound.json', r.parked.includes('grade/grade.before-_t-child.json') && !fs.existsSync(path.join(J, 'grade', 'grade.json')) && fs.existsSync(path.join(J, 'sound', 'sound.json')), r.parked);
  const g2 = await stageSettings('grade', { pDir: J, defaults: { look: 'clean' } });
  ok('the job now reads the style', g2.look === 'warm-film' && g2.saturation === 0.9, g2);
  let threw = false; try { await setPreset('_preset-test', '_t-bad'); } catch { threw = true; }
  ok('a broken preset cannot be picked', threw);

  // 4. caption knobs
  const words = 'So I bought the spa to me and it completely changed my mornings'.split(' ').map((t, i) => ({ text: t, start: i * 0.3, end: i * 0.3 + 0.25 }));
  const one = buildPhrases(words, { ...CAPTION_DEFAULTS, maxWords: 1 }, '9:16');
  ok('maxWords 1 = one word per phrase', one.length === words.length && one.every((p) => p.words.length === 1), one.length);
  const seven = buildPhrases(words, { ...CAPTION_DEFAULTS, maxWords: 7, maxChars: { '9:16': 16 }, maxLines: 3 }, '9:16');
  ok('maxWords 7 caps phrases at 7 words', seven.every((p) => p.words.length <= 7) && seven.length >= 2, seven.map((p) => p.words.length));
  const placed = placePhrases(buildPhrases(words, CAPTION_DEFAULTS, '9:16'), { ...CAPTION_DEFAULTS, y: 0.4 }, '9:16', 1080, 1920, () => null, []);
  ok('y puts captions at their usual spot (no face, no graphics)', placed.phrases.every((p) => Math.abs(p.y - 0.4) < 0.001), placed.phrases.map((p) => p.y));
} finally { clean(); }
const failed = results.filter((x) => !x.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
