// M34 script link, end to end on COPIES (never the real RUBRIC data):
//   1. setStage on disk (app down): forward-only, stamps, force back, archived untouched
//   2. setStage through a fake RUBRIC app: a stale rev (409) is read again and retried; open tabs would see it
//   3. linkScript / scriptFor / captionText on a throwaway job _m34-link
//   4. the Studio (its own, port 50394, env → the copy): overview script chip + post tag, Mark posted → script posted,
//      Back to working → edited (force), a script posted in Scripts shows the card posted, review bundle Script panel
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REAL = 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\robonuggets-rubric-scripts\\rubric-scripts\\app\\data';
const TMP = path.join(ROOT, '.cache', 'tmp', 'm34'), DATA = path.join(TMP, 'data'), JOB = '_m34-link', PJ = path.join(ROOT, 'projects', JOB);
const SID = 'book-twelve-month-lease';
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };

const realBefore = fs.readFileSync(path.join(REAL, 'state.json'), 'utf8');
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
for (const f of ['scripts.json', 'state.json']) fs.copyFileSync(path.join(REAL, f), path.join(DATA, f));
// a known starting point in the copy
const st0 = JSON.parse(fs.readFileSync(path.join(DATA, 'state.json'), 'utf8'));
st0.items[SID] = { ...(st0.items[SID] || {}), status: 'recorded', stamps: { recorded: 1 }, version: 'b' };
fs.writeFileSync(path.join(DATA, 'state.json'), JSON.stringify(st0));
process.env.BENEFIC_RUBRIC_DATA = DATA; process.env.BENEFIC_RUBRIC_URL = 'http://127.0.0.1:1';   // app "down"
const RB = await import('../lib/rubric.mjs');
const stateNow = () => JSON.parse(fs.readFileSync(path.join(DATA, 'state.json'), 'utf8'));

// 1. on disk
let r = await RB.setStage([SID], 'edited');
ok('app down → state.json: recorded → edited', r.via === 'file' && r.ids[0] === SID && stateNow().items[SID].status === 'edited', `${r.via} ${stateNow().items[SID].status}`);
ok('stamp written', stateNow().items[SID].stamps.edited > 1e12 && stateNow().items[SID].stamps.recorded === 1);
r = await RB.setStage([SID], 'recorded');
ok('forward-only: edited is not moved back to recorded', !r.ids.length && r.skipped[0]?.was === 'edited' && stateNow().items[SID].status === 'edited');
r = await RB.setStage([SID], 'posted'); ok('edited → posted', stateNow().items[SID].status === 'posted' && !!stateNow().items[SID].stamps.posted);
r = await RB.setStage([SID], 'edited', { force: true }); ok('force: posted → edited (Back to working)', stateNow().items[SID].status === 'edited');
const arch = Object.keys(stateNow().items).find((k) => stateNow().items[k].status === 'archived');
if (arch) { r = await RB.setStage([arch], 'posted', { force: true }); ok('archived scripts are never moved', !r.ids.length && stateNow().items[arch].status === 'archived'); }
let threw = false; try { await RB.setStage([SID], 'nonsense'); } catch { threw = true; } ok('unknown stage refused', threw);

// 2. through a fake app (rev check + one 409)
let rev = 7, conflicts = 1, posts = 0, appState = { ...stateNow(), rev: 7 };
const scripts = JSON.parse(fs.readFileSync(path.join(DATA, 'scripts.json'), 'utf8')).scripts;
const fake = http.createServer((q, s) => {
  if (q.url === '/api/data') { s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ scripts, state: appState })); }
  if (q.url === '/api/state' && q.method === 'POST') { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => { posts++; const j = JSON.parse(b);
    if (conflicts-- > 0 || j.rev !== rev) { appState = { ...appState, rev: ++rev }; s.statusCode = 409; return s.end(JSON.stringify({ stale: true, rev })); }
    appState = { ...j.state, rev: ++rev }; s.end(JSON.stringify({ ok: true, rev })); }); return; }
  s.statusCode = 404; s.end();
}).listen(50395, '127.0.0.1');
process.env.BENEFIC_RUBRIC_URL = 'http://127.0.0.1:50395';
r = await RB.setStage([SID], 'posted');
ok('through the app: a stale rev is read again and retried', r.via === 'app' && posts === 2 && appState.items[SID].status === 'posted', `${r.via}, ${posts} posts, ${appState.items[SID]?.status}`);
ok('through the app: state.json on disk is left to the app', stateNow().items[SID].status === 'edited');
fake.close(); process.env.BENEFIC_RUBRIC_URL = 'http://127.0.0.1:1';

// 3. link a throwaway job
fs.rmSync(PJ, { recursive: true, force: true }); fs.mkdirSync(PJ, { recursive: true });
const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', SID, 'project.json'), 'utf8')); p.job = JOB; delete p.script; delete p.posted;
fs.writeFileSync(path.join(PJ, 'project.json'), JSON.stringify(p, null, 2));
fs.mkdirSync(path.join(PJ, 'conform'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'projects', SID, 'conform', 'words.json'), path.join(PJ, 'conform', 'words.json'));
ok('no script yet', (await RB.scriptFor(JOB)) === null);
const L = await RB.linkScript(JOB, { id: SID, version: 'b' });
ok('--link writes project.json "script"', L.script?.id === SID && L.script.version === 'b' && L.now?.post === '1 Dec', `${L.script?.id} ${L.script?.version} post ${L.now?.post}`);
threw = false; try { await RB.linkScript(JOB, { id: 'no-such-script' }); } catch { threw = true; } ok('--link to an unknown id refused', threw);
const cap = await RB.captionText(JOB);
ok('caption text: the script caption + the hook said', /Can changing a few words/.test(cap) && /# hook said:/.test(cap), cap.split('\n')[0].slice(0, 60));

// 4. the Studio on the copy
const STATE_FILE = path.join(ROOT, '.cache', 'studio.json'), keep = fs.existsSync(STATE_FILE) ? fs.readFileSync(STATE_FILE) : null;
const PORT = 50394, BASE = `http://127.0.0.1:${PORT}`, H = { 'content-type': 'application/json', 'x-benefic': '1' };
const srv = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'server.mjs'), '--port', String(PORT)], { cwd: ROOT, env: { ...process.env }, stdio: 'ignore' });
try {
  let up = false; for (let i = 0; i < 60 && !up; i++) { await sleep(250); try { up = (await (await fetch(`${BASE}/api/ping`)).json()).port === PORT; } catch {} }
  ok('test Studio up', up);
  const ov = async () => (await (await fetch(`${BASE}/api/overview`)).json()).jobs.find((j) => j.job === JOB);
  let J = await ov();
  ok('overview: script chip (title, version, post tag, stage)', J?.script?.id === SID && J.script.version === 'b' && J.script.post === '1 Dec' && J.script.status === 'edited', JSON.stringify(J?.script));
  let pr = await (await fetch(`${BASE}/api/job/${JOB}/posted`, { method: 'POST', headers: H, body: JSON.stringify({ posted: true }) })).json();
  ok('Mark posted → the script is Posted in RUBRIC', pr.script?.changed?.[0] === SID && stateNow().items[SID].status === 'posted', `${pr.script?.via} ${stateNow().items[SID].status}`);
  pr = await (await fetch(`${BASE}/api/job/${JOB}/posted`, { method: 'POST', headers: H, body: JSON.stringify({ posted: false }) })).json();
  ok('Back to working → the script is Edited again', stateNow().items[SID].status === 'edited' && !(await ov()).posted);
  await RB.setStage([SID], 'posted');   // the user moves it to Posted inside RUBRIC Scripts
  J = await ov(); ok('posted in RUBRIC → the card shows posted', J.posted?.from === 'rubric', JSON.stringify(J.posted));
  const B = await (await fetch(`${BASE}/api/job/${JOB}`)).json();
  const R = B.rubric;
  ok('review bundle: Script panel (hook, lines with coverage, caption)', R?.id === SID && R.hook?.id && R.lines.length > 5 && R.lines.filter((l) => l.said).length >= 14 && !R.lines.at(-1).said && /Can changing/.test(R.caption), `${R?.lines?.filter((l) => l.said).length}/${R?.lines?.length} lines said, hook ${R?.hook?.id} ${R?.hookCov}`);
  ok('review bundle: the script cues listed', Array.isArray(R?.cues) && R.cues.some((c) => /FOOTNOTE/.test(c)), R?.cues?.join(' | '));
} finally {
  srv.kill(); await sleep(400);
  if (keep) fs.writeFileSync(STATE_FILE, keep);
  fs.rmSync(PJ, { recursive: true, force: true });
}
ok('the real RUBRIC state.json is untouched', fs.readFileSync(path.join(REAL, 'state.json'), 'utf8') === realBefore);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
