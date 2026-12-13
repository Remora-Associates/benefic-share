// M10 test: one full revision round, end to end, through the real Studio and the real engine.
//   node engine/test/studio-review-test.mjs [job]      (Studio server running; the job mixed: benefic sound <job>)
// user: a note on a graphic's sound in the Studio → Send.   "Claude" (this script, through the same HTTP API the MCP tools use):
// receives it with the finished frame, marks it "claude", fixes it (sound/cues.json + benefic sound), runs benefic qa, marks it
// "fixed".   user: "Check fixes" tour (before/after, plays only that moment) → Approve + "make it a rule".   "Claude": rewrites the
// rule in presets/default/sound.json and runs benefic bake → NOTES_LOG.md shows the diff. Everything it touched is restored after.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch } from '../lib/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const OUT = path.join(ROOT, '.cache', 'tmp', 'studio-test'); fs.mkdirSync(OUT, { recursive: true });
const backup = {}; for (const f of ['sound/cues.json', 'review/notes.json', 'review/inbox.json']) backup[f] = fs.existsSync(path.join(P, f)) ? fs.readFileSync(path.join(P, f), 'utf8') : null;
const presetF = path.join(ROOT, 'presets', 'default', 'sound.json'), presetBak = fs.readFileSync(presetF, 'utf8');
const logF = path.join(ROOT, 'NOTES_LOG.md'), logBak = fs.existsSync(logF) ? fs.readFileSync(logF, 'utf8') : null;
const snapF = path.join(ROOT, '.cache', 'rules', 'presets', 'default', 'sound.json'), snapBak = fs.existsSync(snapF) ? fs.readFileSync(snapF, 'utf8') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const api = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
const benefic = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), ...a, '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
const ap0 = JSON.parse(fs.readFileSync(path.join(P, 'sound', 'sound.applied.json'), 'utf8'));
const cue = ap0.cues.find((c) => c.role === 'money') || ap0.cues[0];

try {
  const browser = await launch({ width: 1600, height: 1000, profile: 'studio-review-test' });
  const pg = await browser.newPage(); await pg.size(1600, 1000);
  const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.eval(`!!(${expr})`).catch(() => false)) return true; await sleep(200); } return false; };
  await pg.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/#${JOB}` });
  check('Studio loads', await until('window.__benefic && __benefic.S.B && __benefic.S.B.sound', 60000));
  // drain anything old in Claude's inbox
  await api('GET', `/api/wait/${encodeURIComponent(JOB)}?seconds=1`);

  // 1. the user: a note at the cue's moment
  const t = +(cue.hit + 0.1).toFixed(2);
  await pg.eval(`(() => { const M = __benefic; M.setMode('rendered'); M.seek(${t}); M.startNote(); document.querySelector('#noteText').value = 'The cha-ching on "price" feels cheesy, use a soft pop (test note)'; })()`);
  await pg.eval('__benefic.saveNote()'); await sleep(500);
  await pg.eval('__benefic.sendNotes()');
  const got = await api('GET', `/api/wait/${encodeURIComponent(JOB)}?seconds=20`);
  const it = got.items?.find((x) => x.type === 'notes'); const n = it?.notes?.[0];
  check('Claude receives the note with the finished frame', !!n && !!n.before?.frame && fs.existsSync(path.join(P, n.before.frame)), n ? `${n.id} at ${n.t}s, saw ${n.before?.frame} (from ${n.before?.file})` : JSON.stringify(got).slice(0, 200));
  check('rule files were snapshotted when the note was sent', fs.existsSync(snapF));

  // 2. "Claude": on it → fix at the right stage → render → QA → fixed
  await api('POST', `/api/job/${encodeURIComponent(JOB)}/notes/${n.id}/agent`, { status: 'claude', reply: 'On it.' });
  const cf = path.join(P, 'sound', 'cues.json'), cj = JSON.parse(fs.readFileSync(cf, 'utf8'));
  const c = cj.cues.find((x) => x.id === cue.id); c.role = 'pop'; c.file = null; c.edited = true; fs.writeFileSync(cf, JSON.stringify(cj, null, 2));
  const so = benefic('sound', JOB); let sr = {}; try { sr = JSON.parse(so.stdout); } catch { sr = { error: so.stdout.slice(-300) + so.stderr.slice(-300) }; }
  check('the fix renders (benefic sound)', sr.pass, sr.error ? `${sr.error} ${sr.fix || ''}` : `${sr.cues} cues, ${sr.lufs} LUFS`);
  const qr = JSON.parse(benefic('qa', JOB).stdout);
  check('QA after the fix: nothing fails', qr.pass, `${qr.checks} to look at`);
  const fx = await api('POST', `/api/job/${encodeURIComponent(JOB)}/notes/${n.id}/agent`, { status: 'fixed', stage: 'sound', target: cue.id, reply: `${cue.id}: cha-ching → soft pop.` });
  check('marking it fixed grabs the after picture at the same moment', !!fx.fix?.frame && fs.existsSync(path.join(P, fx.fix.frame)) && Math.abs(fx.fix.t - n.t) < 0.05, fx.fix ? `${fx.fix.frame} at ${fx.fix.t}s (note at ${n.t}s)` : 'no fix record');

  // 3. the user: Check fixes tour
  await until(`__benefic.S.B.notes.some((x) => x.id === '${n.id}' && x.status === 'fixed')`, 20000) || await pg.eval(`location.reload()`);
  await until(`__benefic.S.B && __benefic.S.B.notes.some((x) => x.id === '${n.id}' && x.status === 'fixed')`, 30000);
  // let the Studio pick up the new mix + QA (its file watch reloads the job) before the tour starts
  const qaAt = JSON.parse(fs.readFileSync(path.join(P, 'qa', 'qa.json'), 'utf8')).at, sAt = JSON.parse(fs.readFileSync(path.join(P, 'sound', 'sound.applied.json'), 'utf8')).at;
  await until(`__benefic.S.B.qa && __benefic.S.B.qa.at === '${qaAt}' && __benefic.S.B.sound.at === '${sAt}'`, 30000); await sleep(1500);
  await pg.eval(`__benefic.tab('notes')`); await sleep(300);
  check('Notes tab offers "Check fixes"', await until(`document.querySelector('#tourBtn')`, 5000));
  // a real mouse click (a user gesture: the browser only plays sound after one)
  const r = await pg.eval(`(() => { const b = document.querySelector('#tourBtn'); b.scrollIntoView(); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await pg.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await sleep(800);
  const tour = await pg.eval(`(() => { const b = document.querySelector('#tour'), im = b.querySelectorAll('img'); return { shown: !b.hidden, title: b.querySelector('.ttl').textContent, imgs: [...im].map((i) => i.complete && i.naturalWidth > 0), playing: __benefic.S.playing, T: __benefic.S.T, end: __benefic.S.tourEnd, mode: __benefic.S.mode }; })()`);
  check('the tour shows the fix with before and after', tour.shown && tour.title.includes(n.id) && tour.imgs.every(Boolean), `${tour.title} · images ${tour.imgs.join('/')}`);
  check('the tour plays only that moment', tour.playing && Math.abs(tour.T - (fx.fix.t - 2)) < 0.8 && tour.end > fx.fix.t, `from ${tour.T.toFixed(2)} s to ${tour.end?.toFixed(2)} s in ${tour.mode}`);
  fs.writeFileSync(path.join(OUT, '12-check-fixes.png'), await pg.png());
  const stopped = await until('!__benefic.S.playing', 9000);
  const T2 = await pg.eval('__benefic.S.T');
  check('…and stops after it', stopped && T2 >= fx.fix.t + 1.5 && T2 < fx.fix.t + 2.8, `stopped at ${T2.toFixed(2)} s`);
  await pg.eval(`(() => { document.querySelector('#tourRule').checked = true; document.querySelector('#tourOk').click(); })()`);
  await sleep(800);
  const notes = JSON.parse(fs.readFileSync(path.join(P, 'review', 'notes.json'), 'utf8')).notes, nn = notes.find((x) => x.id === n.id);
  check('Approve + "make it a rule" approves the note', nn.status === 'approved' && nn.makeRule === true);
  const got2 = await api('GET', `/api/wait/${encodeURIComponent(JOB)}?seconds=10`);
  const ap = got2.items?.find((x) => x.type === 'note-approved');
  check('Claude is asked to make it a rule', ap?.rule === true && ap.id === n.id, ap ? `${ap.id} rule=${ap.rule}` : JSON.stringify(got2).slice(0, 160));

  // 4. "Claude": bake it in (rewrite the rule, log it with its diff)
  const pj = JSON.parse(presetBak); const kw = (pj.sfx.keywords || []).find((k) => k.role === 'money');
  kw.match = kw.match.replace('|price', ''); fs.writeFileSync(presetF, JSON.stringify(pj, null, 2) + '\n');
  const br = JSON.parse(benefic('bake', JOB, '--note', n.id, '--file', 'presets/default/sound.json', '--rule', 'money sound only for revenue words, not "price"').stdout);
  const log = fs.readFileSync(logF, 'utf8');
  check('the rule change is logged with its diff', /- .*price/.test(br.diff) && /\+ /.test(br.diff) && log.includes(`note ${n.id}`) && log.includes('```diff'), br.diff.split('\n').filter((l) => /^[-+] /.test(l)).join(' / ').slice(0, 200));
  const nn2 = JSON.parse(fs.readFileSync(path.join(P, 'review', 'notes.json'), 'utf8')).notes.find((x) => x.id === n.id);
  check('the note links to its rule', nn2.rule?.file === 'presets/default/sound.json', nn2.rule?.rule);
  check('No errors in the browser console', !pg.errors.length, pg.errors.slice(0, 2).join(' | '));
  pg.close(); browser.close();
} catch (e) { check('test ran', false, e.stack); }
finally {
  for (const [f, v] of Object.entries(backup)) { const p = path.join(P, f); if (v == null) fs.rmSync(p, { force: true }); else fs.writeFileSync(p, v); }
  fs.writeFileSync(presetF, presetBak);
  if (logBak == null) fs.rmSync(logF, { force: true }); else fs.writeFileSync(logF, logBak);
  if (snapBak == null) fs.rmSync(snapF, { force: true }); else fs.writeFileSync(snapF, snapBak);
  benefic('sound', JOB); benefic('qa', JOB);
}
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(fails ? 1 : 0);
