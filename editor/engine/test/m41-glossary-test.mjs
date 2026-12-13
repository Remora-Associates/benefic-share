// M41 names glossary:   node engine/test/m41-glossary-test.mjs
//   parsing ("Term = misheard, misheard"), merging with profile vocab, the transcriber's term list;
//   a planted misheard name fixed in the transcript words AND the cut's words (texts only: word count + times unchanged,
//   punctuation and possessives kept); a near miss listed, never changed; a different-length mishearing listed;
//   caption + graphic spelling: a misheard caption FAILS, a near miss in a title is a CHECK.
// Throwaway job projects/_test-m41 (word files + spec COPIED from _m15-gfx, which is compared after).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), J = '_test-m41', JD = path.join(ROOT, 'projects', J);
const guard = ['conform/words.json', 'analysis/words/raw01-c0001.json', 'gfx/spec.json'].map((f) => sha(path.join(SRC, f))).join();
fs.rmSync(JD, { recursive: true, force: true });
for (const f of ['project.json', 'conform/words.json', 'analysis/words/raw01-c0001.json', 'gfx/spec.json']) { fs.mkdirSync(path.dirname(path.join(JD, f)), { recursive: true }); fs.copyFileSync(path.join(SRC, f), path.join(JD, f)); }
const rd = (f) => JSON.parse(fs.readFileSync(path.join(JD, f), 'utf8')), wr = (f, j) => fs.writeFileSync(path.join(JD, f), JSON.stringify(j, null, 2));

try {
  const G = await import('../lib/glossary.mjs');
  const { loadVocab } = await import('../lib/stt.mjs');
  fs.writeFileSync(path.join(JD, 'glossary.txt'), '# test\nNovitckii = Novitski, Novitsky\nRemora Associates = Remoro Associates, Remora Associate\nHyperFrames = hyper frames\n');
  const gl = await G.loadGlossary(J);
  const nov = gl.find((g) => g.term === 'Novitckii');
  ok('parses "Term = misheard, misheard"', nov && nov.variants.length === 2 && nov.from.includes('job glossary.txt'), JSON.stringify(nov));
  const terms = await loadVocab(J);
  ok('the transcriber gets the terms (job + profile), not the mishearings', terms.includes('Novitckii') && terms.includes('Remora Associates') && !terms.includes('Novitski'), terms.slice(0, 6).join(', '));

  // plant: words 3-4 of the cut and the transcript → "Novitski's," and "Remoro Associates"; word 10 → a near miss; 12-13 → "hyper frames"
  const plant = (ws, o = 0) => { ws[o + 3].text = "Novitski's,"; ws[o + 5].text = 'Remoro'; ws[o + 6].text = 'Associates.'; ws[o + 10].text = 'Novitzkii'; ws[o + 12].text = 'hyper'; ws[o + 13].text = 'frames'; };
  const cw = rd('conform/words.json'); plant(cw.words); wr('conform/words.json', cw);
  const aw = rd('analysis/words/raw01-c0001.json'); plant(aw.words); wr('analysis/words/raw01-c0001.json', aw);
  const before = { n: cw.words.length, t: cw.words.map((w) => w.start).join() };

  const dry = await G.glossaryJob(J);
  const cutDry = dry.files.find((f) => f.file === 'conform/words.json');
  ok('a dry run lists the fixes and changes nothing', cutDry.fixed.length === 2 && rd('conform/words.json').words[3].text === "Novitski's,", cutDry.fixed.map((x) => `${x.from}→${x.to}`).join(' | '));
  const r = await G.glossaryJob(J, { fix: true });
  const after = rd('conform/words.json').words, tr = rd('analysis/words/raw01-c0001.json').words;
  ok('the misheard name is fixed in the cut\'s words, possessive and comma kept', after[3].text === "Novitckii's,", after[3].text);
  ok('a two-word name is fixed word for word, the full stop kept', after[5].text === 'Remora' && after[6].text === 'Associates.', `${after[5].text} ${after[6].text}`);
  ok('... and in the transcript words', tr[3].text === "Novitckii's," && tr[5].text === 'Remora');
  ok('word count and times never move', after.length === before.n && after.map((w) => w.start).join() === before.t);
  ok('a near miss is listed, not changed', after[10].text === 'Novitzkii' && r.files.find((f) => f.file === 'conform/words.json').checks.some((c) => c.i === 10 && c.term === 'Novitckii'));
  ok('a mishearing of another length is listed for a hand fix', after[12].text === 'hyper' && r.files.find((f) => f.file === 'conform/words.json').checks.some((c) => c.i === 12 && c.term === 'HyperFrames'));
  ok('the fix is recorded and the captions are flagged for a re-run', rd('conform/words.json').glossary?.fixed?.length === 2 && r.rerun.some((x) => /benefic gfx/.test(x)));
  ok('a second --fix finds nothing left to fix', (await G.glossaryJob(J, { fix: true })).fixed === 0);

  // captions + graphic text in the rendered spec
  const spec = rd('gfx/spec.json');
  spec.captions.phrases[2].words[0].text = 'Novitsky';
  const g = spec.graphics.find((x) => x.title !== undefined) || spec.graphics[0]; g.title = 'Meet Remora Asociates';
  wr('gfx/spec.json', spec);
  const caps = await G.captionIssues(J);
  ok('a misheard name in a caption FAILS', caps.some((c) => c.sev === 'fail' && /caption cap-w\d+: "Novitsky" should be spelled "Novitckii"/.test(c.msg)), caps.map((c) => c.msg).join(' | '));
  ok('a near miss in a graphic title is a CHECK', caps.some((c) => c.sev === 'check' && new RegExp(`${g.id} title: "Asociates" looks like "Remora Associates"`).test(c.msg)));
  ok('a correctly spelled caption passes', !caps.some((c) => /Novitckii's/.test(c.msg)));
  const add = await G.glossaryJob(J, { add: 'Benefic = Beneficc' });
  ok('--add writes the job glossary.txt', add.terms.some((t) => t.term === 'Benefic') && /Benefic = Beneficc/.test(fs.readFileSync(path.join(JD, 'glossary.txt'), 'utf8')));
  ok('fixWords alone (as the transcriber uses it)', (() => { const ws = [{ text: 'by', start: 0 }, { text: 'novitsky', start: 1 }]; const x = G.fixWords(ws, gl); return x.fixed.length === 1 && ws[1].text === 'Novitckii'; })());
} finally {
  if (!process.env.M41_KEEP) fs.rmSync(JD, { recursive: true, force: true });
}
ok('the fixture job is untouched', ['conform/words.json', 'analysis/words/raw01-c0001.json', 'gfx/spec.json'].map((f) => sha(path.join(SRC, f))).join() === guard);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
