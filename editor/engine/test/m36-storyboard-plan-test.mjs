// M36 storyboard plan before filming, on COPIES (a temp Storyboards folder, a copy of book-twelve-month-lease):
//   a 3-shot pitch board named by the script id: two shots say what they show on its words, one only has a position
//   1. mapShots/placeBoard: shots land on their sentences in order, the vague one by position; stills copied into the job
//   2. plan --suggest: plan/board.json, the Storyboard section in beatmap-words.md, draft beats carry boardHint
//   3. plan check: shots covered by a graphic beat pass; the uncovered one is a CHECK; "shots": [id] on a beat clears it
//   4. no board (or a board of another kind) changes nothing
//   5. the Studio bundle carries the board; a screenshot of the Plan tab strip (main Studio, if it runs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REAL = 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\robonuggets-rubric-scripts\\rubric-scripts\\app\\data';
const TMP = path.join(ROOT, '.cache', 'tmp', 'm36'), DATA = path.join(TMP, 'data'), SBD = path.join(TMP, 'storyboards');
const SRC = path.join(ROOT, 'projects', 'book-twelve-month-lease'), JOB = '_m36-board', PJ = path.join(ROOT, 'projects', JOB), SID = 'book-twelve-month-lease';
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };

fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
for (const f of ['scripts.json', 'state.json']) fs.copyFileSync(path.join(REAL, f), path.join(DATA, f));
Object.assign(process.env, { BENEFIC_RUBRIC_DATA: DATA, BENEFIC_RUBRIC_URL: 'http://127.0.0.1:1', BENEFIC_STORYBOARDS_DIR: SBD, BENEFIC_STORYBOARDS_URL: 'http://127.0.0.1:1' });
// the fixture board (what make-pitch.mjs writes): projects/<script id>/project.json + board/*.jpg + comments.json
const BDIR = path.join(SBD, 'projects', SID); fs.mkdirSync(path.join(BDIR, 'board'), { recursive: true });
const still = (f, c) => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=270x480`, '-frames:v', '1', path.join(BDIR, 'board', f)]);
still('01-lease.jpg', 'red'); still('02-commit.jpg', 'blue'); still('03-outro.jpg', 'green');
const board = { kind: 'board', title: 'Pitch - two words that cost 56%', aspect: '9:16', duration: 60, board: [
  { id: 'lease', file: 'board/01-lease.jpg', t: 14, start: 12, end: 16, title: 'Lease feels risky', caption: 'The word LEASE in red, a little warning shake.', bullets: [{ label: 'Say', text: 'the word lease feels risky' }] },
  { id: 'commit', file: 'board/02-commit.jpg', t: 30, start: 28, end: 32, title: 'Two phrasings', caption: 'Minimum commitment against your first three deliveries, side by side.', bullets: [{ label: 'See', text: 'two cards' }] },
  { id: 'outro', file: 'board/03-outro.jpg', t: 58, start: 56, end: 60, title: 'Outro', caption: 'A quiet end card.', bullets: [{ label: 'Timing', text: '56-60 s' }] }] };
fs.writeFileSync(path.join(BDIR, 'project.json'), JSON.stringify(board, null, 2));
fs.writeFileSync(path.join(BDIR, 'comments.json'), JSON.stringify([{ id: 'k1', target: 'board', panel: 'lease', x: 50, y: 40, text: 'make the shake smaller', status: 'open' }]));

// the job copy, linked to the script (so the board is found by the script id)
fs.rmSync(PJ, { recursive: true, force: true });
for (const d of ['conform', 'plan', 'analysis', 'assets']) fs.mkdirSync(path.join(PJ, d), { recursive: true });
for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json', 'plan/beatmap.json', 'plan/beatmap.words.json']) fs.copyFileSync(path.join(SRC, f), path.join(PJ, f));
for (const f of fs.readdirSync(path.join(SRC, 'assets'))) if (fs.statSync(path.join(SRC, 'assets', f)).isFile()) fs.copyFileSync(path.join(SRC, 'assets', f), path.join(PJ, 'assets', f));
const pj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); pj.job = JOB;
for (const k of ['beatmap', 'graphics', 'color', 'sound', 'review', 'export']) if (pj.stages[k]) pj.stages[k] = { status: 'todo' };
fs.writeFileSync(path.join(PJ, 'project.json'), JSON.stringify(pj, null, 2));
const words = JSON.parse(fs.readFileSync(path.join(PJ, 'conform', 'words.json'), 'utf8')).words;
const said = (a, b) => words.slice(a, b + 1).map((w) => w.text).join(' ');
try {
  const SB = await import('../lib/storyboards.mjs'), BM = await import('../lib/beatmap.mjs');
  const id = await SB.boardIdFor(JOB); ok('the board is found by the script id', id.id === SID && /script/.test(id.why), JSON.stringify(id));
  const B = await SB.placeBoard(JOB, words, 64);
  const s = Object.fromEntries(B.shots.map((x) => [x.id, x]));
  ok('shot "lease" on its words', s.lease.by === 'words' && /lease feels risky/i.test(s.lease.said), `#${s.lease.anchor} "${s.lease.said}"`);
  ok('shot "commit" on its words', s.commit.by === 'words' && /minimum commitment/i.test(s.commit.said), `#${s.commit.anchor} "${s.commit.said.slice(0, 50)}"`);
  ok('shot "outro" by position, near the end, after the others', s.outro.by === 'position' && s.outro.first >= s.commit.first && s.outro.at > 45, `${s.outro.at}s "${s.outro.said.slice(0, 40)}"`);
  ok('shots stay in order', s.lease.first <= s.commit.first && s.commit.first <= s.outro.first);
  ok('stills copied into the job', ['lease', 'commit', 'outro'].every((k) => s[k].still && fs.existsSync(path.join(PJ, s[k].still))), s.lease.still);
  ok('open board comments carried', B.comments.length === 1 && B.comments[0].panel === 'lease');

  const r = await BM.planSuggest(JOB);
  const md = fs.readFileSync(r.listing, 'utf8'), auto = JSON.parse(fs.readFileSync(r.plan, 'utf8'));
  ok('beatmap-words.md: Storyboard section with the shots + the open comment', /## Storyboard "Pitch - two words/.test(md) && /\*\*outro\*\*.*by position only/.test(md) && /make the shake smaller/.test(md));
  ok('draft beats carry boardHint', ['lease', 'commit', 'outro'].every((k) => auto.beats.some((b) => (b.boardHint || []).includes(k))));

  let c = await BM.planCheck(JOB, { noStills: true });
  const bc = c.cueChecks.filter((x) => /board shot/.test(x));
  ok('covered shots pass, the uncovered one is a CHECK', bc.length === 1 && /"Outro" \(outro/.test(bc[0]), bc.join(' | ') || 'none');
  const plan = JSON.parse(fs.readFileSync(path.join(PJ, 'plan', 'beatmap.json'), 'utf8'));
  plan.beats.find((b) => b.first <= s.outro.anchor && b.last >= s.outro.anchor).shots = ['outro'];
  fs.writeFileSync(path.join(PJ, 'plan', 'beatmap.json'), JSON.stringify(plan));
  c = await BM.planCheck(JOB, { noStills: true });
  ok('"shots": ["outro"] on the covering beat clears it', !c.cueChecks.some((x) => /board shot/.test(x)), c.cueChecks.join(' | ') || 'none');
  ok('the plan still validates (the new keys are ignored by the validator)', c.pass, c.errors.map((e) => e.msg).join(' | '));

  // 5. the Studio bundle + a screenshot with the main Studio, if it runs
  let port = null; try { port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port; } catch {}
  if (port) {
    try {
      const bj = await (await fetch(`http://127.0.0.1:${port}/api/job/${JOB}`)).json();
      ok('Studio bundle: board', bj.board?.shots?.length === 3 && bj.board.board === SID);
      const { launch } = await import('../lib/cdp.mjs');
      const br = await launch({ width: 1500, height: 950, profile: 'm36' }); const p = await br.newPage(); await p.size(1500, 950);
      await p.goto(`http://127.0.0.1:${port}/#/review/${JOB}`); await new Promise((r2) => setTimeout(r2, 3500));
      await p.eval(`document.querySelector('[data-tab="plan"]').click(), true`); await new Promise((r2) => setTimeout(r2, 800));
      const n = await p.eval(`document.querySelectorAll('.boardStrip .bsShot').length`);
      fs.mkdirSync(TMP, { recursive: true });
      fs.writeFileSync(path.join(TMP, 'm36-plan-tab.png'), Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      ok('Plan tab shows the board strip (3 shots)', n === 3 && !p.errors.length, `${n} shots, errors ${p.errors.length} → .cache/tmp/m36/m36-plan-tab.png`);
      br.close();
    } catch (e) { ok('Studio check', false, e.message); }
  } else console.log('skip Studio check (no Studio running)');

  // 4. no board / another kind
  board.kind = 'video'; fs.writeFileSync(path.join(BDIR, 'project.json'), JSON.stringify(board));
  ok('a Storyboards project that is not a pitch board is not used', (await SB.placeBoard(JOB, words, 64)) === null);
  fs.rmSync(path.join(SBD, 'projects', SID), { recursive: true, force: true }); fs.rmSync(path.join(PJ, 'plan', 'board.json'), { force: true });
  c = await BM.planCheck(JOB, { noStills: true });
  ok('no board: no board checks, no board.json', !c.cueChecks.some((x) => /board shot/.test(x)) && !fs.existsSync(path.join(PJ, 'plan', 'board.json')));
} finally { if (!process.env.KEEP) fs.rmSync(PJ, { recursive: true, force: true }); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
