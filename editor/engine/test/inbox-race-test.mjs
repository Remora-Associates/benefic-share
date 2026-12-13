// Audit #4 (2026-12-03) regression test: Studio inbox events must be delivered exactly once.
//   node engine/test/inbox-race-test.mjs
// Starts its own Studio on a spare port with two scratch jobs (_test-inbox-a/_b, removed after), then
//  1. fires 60 plan notes in parallel while 8 long-polls take from the same inbox: every note arrives once, none lost or twice;
//  2. wait-any over both jobs with an item waiting in each: the job not returned keeps its item for the next wait.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOBS = ['_test-inbox-a', '_test-inbox-b'];
const STATE = path.join(ROOT, '.cache', 'studio.json'), stateBak = fs.existsSync(STATE) ? fs.readFileSync(STATE, 'utf8') : null;
const PORT = 50391;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
for (const j of JOBS) { fs.rmSync(path.join(ROOT, 'projects', j), { recursive: true, force: true }); fs.mkdirSync(path.join(ROOT, 'projects', j, 'review'), { recursive: true }); }
const srv = spawn(process.execPath, [process.env.INBOX_TEST_SERVER || path.join(ROOT, 'engine', 'studio', 'server.mjs'), '--port', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'] });
const api = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
const note = (j, text) => api('POST', `/api/job/${j}/plan/note`, { beat: 'b1', text });
try {
  let up = false; for (let i = 0; i < 50 && !up; i++) { await sleep(200); up = await fetch(`http://127.0.0.1:${PORT}/api/jobs`).then((r) => r.ok, () => false); }
  check('test Studio started', up);
  const [A, B] = JOBS;
  // 1. pushes racing takes
  const N = 60, got = [];
  let stop = false;
  const poller = async () => { while (!stop) { const r = await api('GET', `/api/wait/${A}?seconds=1`); for (const it of r.items || []) got.push(it.text); } };
  const polls = Array.from({ length: 8 }, poller);
  await Promise.all(Array.from({ length: N }, (_, i) => note(A, `n${i}`)));
  for (let i = 0; i < 40 && got.length < N; i++) await sleep(100);
  await sleep(1500); stop = true; await Promise.all(polls);
  const uniq = new Set(got), dup = got.length - uniq.size, missing = Array.from({ length: N }, (_, i) => `n${i}`).filter((t) => !uniq.has(t));
  check(`all ${N} parallel notes delivered`, missing.length === 0, missing.length ? `missing ${missing.length}: ${missing.slice(0, 5).join(',')}` : '');
  check('none delivered twice', dup === 0, dup ? `${dup} duplicates` : '');
  const ib = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', A, 'review', 'inbox.json'), 'utf8'));
  check('inbox.json seq counts every push', ib.seq === N && ib.items.length === N, `seq ${ib.seq}, items ${ib.items.length}`);
  // 2. wait-any consumes only the job it returns
  await note(A, 'only-a'); await note(B, 'only-b');
  const w = await api('GET', `/api/wait-any?jobs=${A},${B}&seconds=2`);
  const other = w.job === A ? B : A;
  check('wait-any returns one job with its item', !!w.job && w.items?.length === 1, `job ${w.job}, ${w.items?.length} items`);
  const rest = await api('GET', `/api/wait/${other}?seconds=1`);
  check('the other job keeps its item for the next wait', rest.items?.length === 1 && rest.items[0].text === (other === A ? 'only-a' : 'only-b'), `${rest.items?.length} items`);
  // 3. an item pushed while a wait-any listens is taken once
  const pend = api('GET', `/api/wait-any?jobs=${A},${B}&seconds=5`); await sleep(300);
  await Promise.all([note(A, 'live-a'), note(B, 'live-b')]);
  const w2 = await pend; await sleep(300);
  const ra = await api('GET', `/api/wait/${A}?seconds=1`), rb = await api('GET', `/api/wait/${B}?seconds=1`);
  const all = [...(w2.items || []), ...(ra.items || []), ...(rb.items || [])].map((x) => x.text).sort();
  check('live wait-any: both items delivered exactly once overall', JSON.stringify(all) === JSON.stringify(['live-a', 'live-b']), all.join(','));
} finally {
  srv.kill();
  await sleep(300);
  for (const j of JOBS) fs.rmSync(path.join(ROOT, 'projects', j), { recursive: true, force: true });
  if (stateBak !== null) fs.writeFileSync(STATE, stateBak); else fs.rmSync(STATE, { force: true });
}
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} inbox-race ${results.filter(Boolean).length}/${results.length}`);
process.exit(ok ? 0 : 1);
