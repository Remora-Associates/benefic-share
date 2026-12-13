// M37 review in both places, on COPIES: a temp copy of the RUBRIC Storyboards app (its code only, never env.local or
// its projects) running on :50397, a copy of book-twelve-month-lease (_m37-review) and our own Studio on :50396.
//   1. push: the review render is imported as "<script id>-edit" (kind video, shots = beats); the same render again is skipped
//   2. a pinned comment in Storyboards → a Studio note (sent, pin, from storyboards) + Claude's inbox hears it
//   3. a Studio note (sent) → a Storyboards comment at its time and spot
//   4. text edited in Storyboards → the note follows; Claude fixes a note → "applied" there with appliedIn
//   5. applied in Storyboards first → approved in the Studio; reopened there → reopened here (inbox)
//   6. a forced re-import keeps every comment; with the app down the sync writes comments.json itself
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REAL_SB = 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\rubric-storyboards-beta-v0.1\\rubric-storyboards';
const REAL_RS = 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\robonuggets-rubric-scripts\\rubric-scripts\\app\\data';
const TMP = path.join(ROOT, '.cache', 'tmp', 'm37'), SBD = path.join(TMP, 'storyboards'), DATA = path.join(TMP, 'data');
const SRC = path.join(ROOT, 'projects', 'book-twelve-month-lease'), JOB = '_m37-review', PJ = path.join(ROOT, 'projects', JOB), SID = 'book-twelve-month-lease', RID = `${SID}-edit`;
const SBPORT = 50397, PORT = 50396, BASE = `http://127.0.0.1:${PORT}`, SBURL = `http://127.0.0.1:${SBPORT}`;
const H = { 'content-type': 'application/json', 'x-benefic': '1' };
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };

// the Storyboards app copy: its files, no env.local, no projects
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(path.join(SBD, 'projects'), { recursive: true }); fs.mkdirSync(DATA, { recursive: true });
const copyDir = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a, { withFileTypes: true })) { if (['projects', 'env.local', 'node_modules', '.git', 'logs'].includes(e.name)) continue; const s = path.join(a, e.name), d = path.join(b, e.name); if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d); } };
copyDir(REAL_SB, SBD);
for (const f of ['scripts.json', 'state.json']) fs.copyFileSync(path.join(REAL_RS, f), path.join(DATA, f));
const realSbProjects = fs.readdirSync(path.join(REAL_SB, 'projects')).sort().join(',');

// the job copy (copies, never hard links: renders write in place)
fs.rmSync(PJ, { recursive: true, force: true });
for (const d of ['conform', 'plan', 'review', 'analysis']) fs.mkdirSync(path.join(PJ, d), { recursive: true });
for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json', 'plan/beatmap.json', 'plan/beatmap.timed.json', 'conform/cut.mp4']) fs.copyFileSync(path.join(SRC, f), path.join(PJ, f));
await sleep(50); fs.copyFileSync(path.join(SRC, 'conform', 'cut-mix.mp4'), path.join(PJ, 'conform', 'cut-mix.mp4'));
const pj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); pj.job = JOB; pj.stages.review = { status: 'done', at: new Date().toISOString() }; delete pj.posted;
fs.writeFileSync(path.join(PJ, 'project.json'), JSON.stringify(pj, null, 2));

const env = { ...process.env, BENEFIC_STORYBOARDS_DIR: SBD, BENEFIC_STORYBOARDS_URL: SBURL, BENEFIC_RUBRIC_DATA: DATA, BENEFIC_RUBRIC_URL: 'http://127.0.0.1:1', BENEFIC_SB_POLL_MS: '600000' };
const STATE_FILE = path.join(ROOT, '.cache', 'studio.json'), keep = fs.existsSync(STATE_FILE) ? fs.readFileSync(STATE_FILE) : null;
const startApp = () => spawn(process.execPath, [path.join(SBD, 'server.mjs'), String(SBPORT)], { cwd: SBD, env: { ...process.env, PROJECTS_DIR: path.join(SBD, 'projects'), AGENT_CMD: '' }, stdio: 'ignore' });
let app = startApp();
const studio = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'server.mjs'), '--port', String(PORT)], { cwd: ROOT, env, stdio: 'ignore' });
const j = async (m, u, b) => (await fetch(u, { method: m, headers: H, body: b ? JSON.stringify(b) : undefined })).json();
const sync = (b = {}) => j('POST', `${BASE}/api/job/${JOB}/storyboards`, b);
const comments = () => JSON.parse(fs.readFileSync(path.join(SBD, 'projects', RID, 'comments.json'), 'utf8'));
const notes = async () => (await (await fetch(`${BASE}/api/job/${JOB}/notes`)).json());
const inbox = () => JSON.parse(fs.readFileSync(path.join(PJ, 'review', 'inbox.json'), 'utf8')).items;
try {
  let up = 0; for (let i = 0; i < 80 && up < 2; i++) { await sleep(250); up = 0; try { if ((await (await fetch(`${BASE}/api/ping`)).json()).port === PORT) up++; } catch {} try { if ((await fetch(`${SBURL}/api/projects`)).ok) up++; } catch {} }
  ok('the Studio and the Storyboards copy are up', up === 2);

  // 1. push
  let r = await sync();
  const P = JSON.parse(fs.readFileSync(path.join(SBD, 'projects', RID, 'project.json'), 'utf8'));
  const beats = JSON.parse(fs.readFileSync(path.join(PJ, 'plan', 'beatmap.timed.json'), 'utf8')).beats.length;
  ok('the review render is imported as <script id>-edit (kind video, a shot per beat)', r.push?.id === RID && P.kind === 'video' && P.board.length === beats && fs.existsSync(path.join(SBD, 'projects', RID, 'video.mp4')), `${r.push?.id} ${P.kind} ${P.board?.length}/${beats} shots`);
  ok('the pitch-board id (the script id) is left alone', !fs.existsSync(path.join(SBD, 'projects', SID)));
  r = await sync(); ok('the same render again is skipped', /sent already/.test(r.push?.skipped || ''), r.push?.skipped);

  // 2. a comment there → a note here
  const c1 = await j('POST', `${SBURL}/api/projects/${RID}/comments`, { target: 'video', t: 12.3, x: 40, y: 30, text: 'make the tag bigger' });
  r = await sync({ push: false });
  let N = await notes(); let n1 = N.find((n) => n.sb === c1.id);
  ok('a Storyboards comment becomes a Studio note (sent, from storyboards, pin, time)', n1 && n1.status === 'sent' && n1.from === 'storyboards' && Math.abs(n1.pin.x - 0.4) < 1e-6 && Math.abs(n1.t - 12.3) < 0.01 && n1.text === 'make the tag bigger', JSON.stringify(n1 && { id: n1.id, status: n1.status, pin: n1.pin, t: n1.t }));
  ok('…and Claude\'s inbox hears it', inbox().some((x) => x.type === 'notes' && x.from === 'storyboards' && x.ids.includes(n1?.id)));
  ok('the note got its words like any Studio note', typeof n1?.said === 'string' || Array.isArray(n1?.words) || n1?.source != null, Object.keys(n1 || {}).join(','));

  // 3. a note here → a comment there
  const n2 = await j('POST', `${BASE}/api/job/${JOB}/notes`, { t: 30.5, text: 'cut the pause before this', pin: { x: 0.5, y: 0.6 } });
  r = await sync({ push: false }); ok('a draft note is not sent there', !comments().some((c) => c.text === 'cut the pause before this'));
  await j('POST', `${BASE}/api/job/${JOB}/send`, {});
  r = await sync({ push: false });
  let c2 = comments().find((c) => c.text === 'cut the pause before this');
  ok('a sent Studio note becomes a Storyboards comment (time, spot)', c2 && c2.target === 'video' && Math.abs(c2.t - 30.5) < 0.01 && c2.x === 50 && c2.y === 60 && c2.status === 'open', JSON.stringify(c2));

  // 4. text there → here; fixed here → applied there
  await j('PUT', `${SBURL}/api/projects/${RID}/comments/${c2.id}`, { text: 'cut the pause before this line' });
  r = await sync({ push: false }); N = await notes();
  ok('text edited in Storyboards → the note follows', N.find((n) => n.id === n2.id)?.text === 'cut the pause before this line');
  await j('POST', `${BASE}/api/job/${JOB}/notes/${n1.id}/agent`, { status: 'fixed', reply: 'Tag is 20% bigger.' });
  r = await sync({ push: false });
  let cc1 = comments().find((c) => c.id === c1.id);
  ok('Claude fixes the note → "applied" in Storyboards with appliedIn', cc1.status === 'applied' && /Benefic fixed/.test(cc1.appliedIn || ''), `${cc1.status} · ${cc1.appliedIn}`);

  // 5. applied there first → approved here; reopened there → reopened here
  await j('PUT', `${SBURL}/api/projects/${RID}/comments/${c2.id}`, { status: 'applied' });
  r = await sync({ push: false }); N = await notes();
  ok('applied in Storyboards first → approved in the Studio', N.find((n) => n.id === n2.id)?.status === 'approved', N.find((n) => n.id === n2.id)?.status);
  await j('PUT', `${SBURL}/api/projects/${RID}/comments/${c1.id}`, { status: 'open' });
  r = await sync({ push: false }); N = await notes();
  ok('reopened in Storyboards → reopened in the Studio + inbox', N.find((n) => n.id === n1.id)?.status === 'sent' && inbox().some((x) => x.reopened && x.ids?.includes(n1.id)));
  await j('PATCH', `${BASE}/api/job/${JOB}/notes/${n2.id}`, { status: 'reopened' });
  r = await sync({ push: false });
  ok('reopened in the Studio → open again in Storyboards', comments().find((c) => c.id === c2.id)?.status === 'open');

  // 6. re-import keeps comments; app down → file fallback
  const before = comments().length;
  r = await sync({ force: true });
  ok('a forced re-import keeps every comment', !r.push?.error && comments().length === before, `${r.push?.error || ''} ${comments().length}/${before}`);
  app.kill(); await sleep(600);
  const n3 = await j('POST', `${BASE}/api/job/${JOB}/notes`, { t: 50, text: 'louder swoosh here' });
  await j('POST', `${BASE}/api/job/${JOB}/send`, {});
  r = await sync({ push: false });
  ok('app down: the note is written into comments.json in the app\'s own shape', comments().some((c) => c.text === 'louder swoosh here' && /^[0-9a-f]{8}$/.test(c.id) && c.target === 'video' && c.status === 'open'), JSON.stringify(r.sync?.pushed));
  app = startApp(); let back = false; for (let i = 0; i < 40 && !back; i++) { await sleep(250); try { back = (await fetch(`${SBURL}/api/projects/${RID}`)).ok; } catch {} }
  const viaApp = back ? (await (await fetch(`${SBURL}/api/projects/${RID}`)).json()).comments : [];
  ok('…and the app shows it when it is back', viaApp.some((c) => c.text === 'louder swoosh here'));
  void n3;
} finally {
  studio.kill(); app.kill(); await sleep(500);
  if (keep) fs.writeFileSync(STATE_FILE, keep);
  fs.rmSync(PJ, { recursive: true, force: true });
}
ok('the real Storyboards projects folder is untouched', fs.readdirSync(path.join(REAL_SB, 'projects')).sort().join(',') === realSbProjects);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
