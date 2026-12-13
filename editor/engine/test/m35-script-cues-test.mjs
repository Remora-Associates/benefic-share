// M35 script cues drive the edit, on COPIES:
//   1. parse + place: every cue of every RUBRIC script, read verbatim (synthetic word timings), lands within 2 words;
//      an ambiguous one is left unplaced (never guessed)
//   2. a paraphrase: the real edit of book-twelve-month-lease places its footnote on "Robert Bly's Copywriter's Handbook"
//   3. plan --suggest on a copy (_m35-cues): script-cues.json, the cues section in beatmap-words.md, the draft beat marked
//   4. plan check: the approved plan (book cutaway over the credit) has no cue CHECK; the same plan with that beat made a
//      face gets one; cueSkip with a reason clears it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REAL = 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\robonuggets-rubric-scripts\\rubric-scripts\\app\\data';
const TMP = path.join(ROOT, '.cache', 'tmp', 'm35'), DATA = path.join(TMP, 'data'), SRC = path.join(ROOT, 'projects', 'book-twelve-month-lease');
const JOB = '_m35-cues', PJ = path.join(ROOT, 'projects', JOB), SID = 'book-twelve-month-lease';
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };

fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
for (const f of ['scripts.json', 'state.json']) fs.copyFileSync(path.join(REAL, f), path.join(DATA, f));
process.env.BENEFIC_RUBRIC_DATA = DATA; process.env.BENEFIC_RUBRIC_URL = 'http://127.0.0.1:1';
const RB = await import('../lib/rubric.mjs'), CU = await import('../lib/cues.mjs'), { toks } = await import('../lib/sort.mjs');

// 1. every script, read verbatim
let n = 0, near = 0, unplaced = 0, wrong = [];
for (const s of await RB.loadRubric()) {
  const S = await RB.getScript(s.id), sp = RB.spoken(S.rawBody).split(/\s+/); let t = 0;
  const words = sp.map((x) => ({ text: x, start: t, end: (t += 0.3) }));
  for (const c of CU.alignCues(CU.parseCues(S.rawBody, RB.spoken), words, toks)) {
    n++;
    if (!c.placed) { unplaced++; continue; }
    if (c.kind === 'footnote') { const say = toks(c.say).filter((x) => x.length > 3); if (say.some((x) => toks(c.said).includes(x))) near++; else wrong.push(`${s.id} ${c.id}`); continue; }
    const want = RB.spoken(c.before).split(/\s+/).length - (c.tail ? 1 : 0);
    if (Math.abs(c.anchor - want) <= 2) near++; else wrong.push(`${s.id} ${c.id} off ${c.anchor - want}`);
  }
}
ok(`verbatim reads: cues placed within 2 words (${near}/${n})`, near / n >= 0.95 && !wrong.length, wrong.join(', ') || `${unplaced} left unplaced`);
ok('ambiguous cues are left unplaced, not guessed', unplaced <= 3, `${unplaced}`);

// 2. the real (paraphrased) edit
const words = JSON.parse(fs.readFileSync(path.join(SRC, 'conform', 'words.json'), 'utf8')).words;
const S = await RB.getScript(SID, { version: 'b' });
const P = CU.alignCues(CU.parseCues(S.rawBody, RB.spoken), words, toks);
ok('book-twelve: the footnote lands on the spoken credit', P.length === 1 && P[0].placed && /Copywriter/.test(P[0].said) && P[0].anchor >= 20 && P[0].anchor <= 26, P[0]?.said);

// 3. plan --suggest on a copy
fs.rmSync(PJ, { recursive: true, force: true });
for (const d of ['conform', 'plan', 'analysis', 'assets']) fs.mkdirSync(path.join(PJ, d), { recursive: true });
for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json', 'plan/beatmap.json', 'plan/beatmap.words.json']) fs.copyFileSync(path.join(SRC, f), path.join(PJ, f));
for (const f of fs.readdirSync(path.join(SRC, 'assets'))) fs.copyFileSync(path.join(SRC, 'assets', f), path.join(PJ, 'assets', f));
const pj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); pj.job = JOB;
for (const k of ['beatmap', 'graphics', 'color', 'sound', 'review', 'export']) if (pj.stages[k]) pj.stages[k] = { status: 'todo' };
fs.writeFileSync(path.join(PJ, 'project.json'), JSON.stringify(pj, null, 2));
try {
  const BM = await import('../lib/beatmap.mjs');
  const r = await BM.planSuggest(JOB);
  const sc = JSON.parse(fs.readFileSync(path.join(PJ, 'plan', 'script-cues.json'), 'utf8'));
  ok('plan --suggest writes plan/script-cues.json', sc.script === SID && sc.cues.length === 1 && sc.cues[0].placed, JSON.stringify(sc.cues.map((c) => [c.id, c.onscreen])));
  ok('the footnote carries the reference\'s on-screen credit', /Copywriter's Handbook \(3rd ed\., 2005\), ch\. 14/.test(sc.cues[0].onscreen), sc.cues[0].onscreen);
  const md = fs.readFileSync(r.listing, 'utf8');
  ok('beatmap-words.md lists the script cues', /## Script cues/.test(md) && /\*\*C1\*\* source tag/.test(md));
  const auto = JSON.parse(fs.readFileSync(r.plan, 'utf8'));
  const marked = auto.beats.find((b) => b.cues?.includes('C1'));
  ok('the draft beat over the cue says so', marked && marked.first <= sc.cues[0].anchor && marked.last >= sc.cues[0].anchor && /Script cue C1/.test(marked.why), marked?.why);

  // 4. checks
  let c = await BM.planCheck(JOB, { noStills: true });
  ok('the approved plan (book cutaway over the credit): no cue CHECK', c.cueChecks.length === 0, c.cueChecks.join(' | ') || `pass ${c.pass}`);
  const plan = JSON.parse(fs.readFileSync(path.join(PJ, 'plan', 'beatmap.json'), 'utf8'));
  const b = plan.beats.find((x) => x.first <= sc.cues[0].anchor && x.last >= sc.cues[0].anchor);
  const keep = JSON.stringify(plan);
  Object.keys(b).forEach((k) => { if (!['id', 'first', 'last'].includes(k)) delete b[k]; }); b.treatment = 'face'; b.why = 'test: the cutaway taken away';
  fs.writeFileSync(path.join(PJ, 'plan', 'beatmap.json'), JSON.stringify(plan));
  c = await BM.planCheck(JOB, { noStills: true });
  ok('the credit with no visual: CHECK', c.cueChecks.length === 1 && /C1 footnote/.test(c.cueChecks[0]), c.cueChecks[0]);
  ok('…and it is in beatmap-review.md', /CHECK script cue C1/.test(fs.readFileSync(path.join(PJ, 'beatmap-review.md'), 'utf8')));
  b.cues = ['C1']; b.cueSkip = 'test: the credit is said, no tag wanted';
  fs.writeFileSync(path.join(PJ, 'plan', 'beatmap.json'), JSON.stringify(plan));
  c = await BM.planCheck(JOB, { noStills: true });
  ok('cueSkip with a reason clears it', c.cueChecks.length === 0, c.cueChecks.join(' | '));
  void keep;
  // a job with no script: nothing changes
  const pj2 = JSON.parse(fs.readFileSync(path.join(PJ, 'project.json'), 'utf8')); delete pj2.script; fs.writeFileSync(path.join(PJ, 'project.json'), JSON.stringify(pj2, null, 2));
  fs.rmSync(path.join(PJ, 'plan', 'script-cues.json'));
  c = await BM.planCheck(JOB, { noStills: true });
  ok('no script: no cue checks, no cues file', c.cueChecks.length === 0 && !fs.existsSync(path.join(PJ, 'plan', 'script-cues.json')));
} finally { fs.rmSync(PJ, { recursive: true, force: true }); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
