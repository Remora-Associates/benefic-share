// Audit #9 + #10 (2026-12-03) regression test: RUBRIC Scripts state and Storyboards comments are never wiped.
//   node engine/test/rubric-sb-wipe-test.mjs
// Synthetic data in .cache/tmp (never the real RUBRIC / Storyboards folders) and fake apps on spare ports.
//  #9: app answering 409 forever, app too slow, app sending junk → setStage throws and state.json is untouched;
//      app down + unreadable state.json → throws, file untouched; app down + good file → written (as before).
//  #10: unreadable comments.json → addComment / updateComment / syncComments throw, nothing written or unlinked;
//       the app answering 500 → no file fallback; app down + good file → written (as before).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, '.cache', 'tmp', 'rubric-sb-wipe-test'); fs.rmSync(TMP, { recursive: true, force: true });
const RD = path.join(TMP, 'rubric'), SD = path.join(TMP, 'sb'), PROJ = path.join(SD, 'projects', 'demo-edit');
fs.mkdirSync(RD, { recursive: true }); fs.mkdirSync(PROJ, { recursive: true });
const JOB = '_test-sbwipe', JDIR = path.join(ROOT, 'projects', JOB);
process.env.BENEFIC_RUBRIC_DATA = RD; process.env.BENEFIC_STORYBOARDS_DIR = SD;
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const throws = async (p) => { try { await p; return null; } catch (e) { return e.message; } };
const fake = (handler) => new Promise((r) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => r(s)); });
const urlOf = (s) => `http://127.0.0.1:${s.address().port}`;
const DOWN = 'http://127.0.0.1:1';

const RB = await import('../lib/rubric.mjs'), SB = await import('../lib/storyboards.mjs');
try {
  // ---------- #9 RUBRIC Scripts ----------
  const scripts = { scripts: [{ id: 's1', title: 'One', status: 'active' }, { id: 's2', title: 'Two', status: 'active' }] };
  const state = { rev: 7, items: { s1: { status: 'torecord' }, s2: { status: 'edited', stamps: { edited: 1 } } } };
  fs.writeFileSync(path.join(RD, 'scripts.json'), JSON.stringify(scripts));
  const SF = path.join(RD, 'state.json'), good = JSON.stringify(state); fs.writeFileSync(SF, good);
  const data = (res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ scripts: scripts.scripts, state })); };
  let s = await fake((req, res) => { if (req.url === '/api/data') return data(res); if (req.url === '/api/state/patch') { res.statusCode = 404; return res.end('{}'); } res.statusCode = 409; res.end('{}'); });
  process.env.BENEFIC_RUBRIC_URL = urlOf(s);
  let e = await throws(RB.setStage(['s1'], 'recorded'));
  check('#9 app answers 409 three times → error, not a file write', !!e && fs.readFileSync(SF, 'utf8') === good, e || 'no error');
  s.close();
  s = await fake((req, res) => { setTimeout(() => { try { data(res); } catch {} }, 7000); });
  process.env.BENEFIC_RUBRIC_URL = urlOf(s);
  e = await throws(RB.setStage(['s1'], 'recorded'));
  check('#9 app too slow → error, state.json untouched', !!e && fs.readFileSync(SF, 'utf8') === good, e || 'no error');
  s.close(); s.closeAllConnections?.();
  s = await fake((req, res) => { res.end('<html>not json'); });
  process.env.BENEFIC_RUBRIC_URL = urlOf(s);
  e = await throws(RB.setStage(['s1'], 'recorded'));
  check('#9 app sends junk → error, state.json untouched', !!e && fs.readFileSync(SF, 'utf8') === good, e || 'no error');
  s.close();
  process.env.BENEFIC_RUBRIC_URL = DOWN;
  fs.writeFileSync(SF, good.slice(0, 20));
  e = await throws(RB.setStage(['s1'], 'recorded'));
  check('#9 app down + unreadable state.json → error, file not replaced', !!e && fs.readFileSync(SF, 'utf8') === good.slice(0, 20), e || 'no error');
  fs.writeFileSync(SF, good);
  const r = await RB.setStage(['s1'], 'recorded'), after = JSON.parse(fs.readFileSync(SF, 'utf8'));
  check('#9 app down + good state.json → written, other scripts kept', r.via === 'file' && after.items.s1.status === 'recorded' && after.items.s2.status === 'edited' && after.rev === 8, JSON.stringify(r));

  // ---------- #10 Storyboards ----------
  fs.writeFileSync(path.join(PROJ, 'project.json'), JSON.stringify({ id: 'demo-edit', kind: 'video', duration: 30 }));
  const CF = path.join(PROJ, 'comments.json'), comments = [{ id: 'c1', target: 'video', t: 2, text: 'first', status: 'open' }, { id: 'c2', target: 'video', t: 5, text: 'second', status: 'open' }];
  const cGood = JSON.stringify(comments), cBad = cGood.slice(0, 30);
  process.env.BENEFIC_STORYBOARDS_URL = DOWN;
  fs.writeFileSync(CF, cBad);
  e = await throws(SB.addComment('demo-edit', { t: 1, text: 'new' }));
  check('#10 unreadable comments.json → addComment refuses, file untouched', !!e && fs.readFileSync(CF, 'utf8') === cBad, e || 'no error');
  e = await throws(SB.updateComment('demo-edit', 'c1', { status: 'applied' }));
  check('#10 unreadable comments.json → updateComment refuses, file untouched', !!e && fs.readFileSync(CF, 'utf8') === cBad, e || 'no error');
  fs.mkdirSync(path.join(JDIR, 'review'), { recursive: true });
  const notes = { next: 3, notes: [{ id: 'n1', t: 2, text: 'first', status: 'sent', sb: 'c1' }, { id: 'n2', t: 5, text: 'second', status: 'sent', sb: 'c2' }] };
  const links = { n1: { cid: 'c1', text: 'first', status: 'sent', sbText: 'first', sbStatus: 'open' }, n2: { cid: 'c2', text: 'second', status: 'sent', sbText: 'second', sbStatus: 'open' } };
  const stF = path.join(JDIR, 'review', 'storyboards.json'), stGood = JSON.stringify({ id: 'demo-edit', links }); fs.writeFileSync(stF, stGood);
  let made = 0, saved = 0;
  const io = { loadNotes: async () => JSON.parse(JSON.stringify(notes)), saveNotes: async () => { saved++; }, makeNote: async () => { made++; return { id: `n${9 + made}` }; }, pushInbox: async () => {} };
  e = await throws(SB.syncComments(JOB, io));
  check('#10 unreadable comments.json → sync stops: links kept, nothing imported or written', !!e && fs.readFileSync(stF, 'utf8') === stGood && made === 0 && saved === 0 && fs.readFileSync(CF, 'utf8') === cBad, e || 'no error');
  fs.writeFileSync(CF, cGood);
  s = await fake((req, res) => { res.statusCode = 500; res.setHeader('content-type', 'application/json'); res.end('{"error":"boom"}'); });
  process.env.BENEFIC_STORYBOARDS_URL = urlOf(s);
  e = await throws(SB.addComment('demo-edit', { t: 1, text: 'new' }));
  check('#10 app answers 500 → error, no file fallback', !!e && fs.readFileSync(CF, 'utf8') === cGood, e || 'no error');
  s.close();
  process.env.BENEFIC_STORYBOARDS_URL = DOWN;
  const a = await SB.addComment('demo-edit', { t: 1, text: 'new' }), cs = JSON.parse(fs.readFileSync(CF, 'utf8'));
  check('#10 app down + good file → comment added, others kept', a.via === 'file' && cs.length === 3 && cs[0].id === 'c1' && cs[1].id === 'c2', `${cs.length} comments`);
  const y = await SB.syncComments(JOB, io), st2 = JSON.parse(fs.readFileSync(stF, 'utf8'));
  check('#10 sync on a good file keeps both links', !!st2.links.n1 && !!st2.links.n2 && made === 1, `pulled ${y.pulled?.length}, links ${Object.keys(st2.links).join(',')}`);
} finally {
  fs.rmSync(JDIR, { recursive: true, force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
}
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} rubric-sb-wipe ${results.filter(Boolean).length}/${results.length}`);
process.exit(ok ? 0 : 1);
