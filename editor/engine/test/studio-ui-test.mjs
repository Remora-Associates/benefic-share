// M4 end-to-end test: drives the real Studio UI in headless Edge (Chrome DevTools Protocol, no extra installs)
// and plays Claude through the real MCP server (engine/studio/mcp.mjs, JSON-RPC over stdio).
//   node engine/test/studio-ui-test.mjs [job]      (Studio server must be running; default job _test-raw)
// Done-when (roadmap M4): trim a cut and leave a drawn note in the browser, Claude receives it via studio_wait without
// copy/paste, applies it, and the Studio shows the new version. The job's plan is restored and re-rendered at the end.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const OUT = path.join(ROOT, '.cache', 'tmp', 'studio-test'); fs.mkdirSync(OUT, { recursive: true });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((f) => fs.existsSync(f));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  ${detail}` : ''}`); };

// ---------- browser ----------
const planFile = path.join(P, 'plan', 'cut-plan.json');
const planBackup = fs.readFileSync(planFile, 'utf8');
for (const f of ['notes.json', 'inbox.json']) fs.rmSync(path.join(P, 'review', f), { force: true });
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${path.join(ROOT, '.cache', 'edge-test-profile')}`, '--window-size=1600,1000',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 50 && !page; i++) { await sleep(200); try { page = (await (await fetch('http://127.0.0.1:9333/json/list')).json()).find((t) => t.type === 'page'); } catch {} }
console.log('browser page:', page?.id);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
});
const cdp = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
const shot = async (name) => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); };
const mouse = (type, x, y) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`return !!(${expr})`).catch(() => false)) return true; await sleep(250); } return false; };

console.log('devtools connected'); await cdp('Runtime.enable'); await cdp('Page.enable'); console.log('enabled');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/#${JOB}` });
check('Studio loads the job', await until('window.__benefic && __benefic.S.B && __benefic.S.segs.length > 0', 60000));
await sleep(1500);
await shot('01-open.png');
const v0 = await js('return __benefic.S.B.version');

// ---------- Claude starts waiting (MCP) ----------
const mcp = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'mcp.mjs')], { cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit'] });
let mbuf = ''; const mres = new Map(); let mid = 0;
mcp.stdout.on('data', (d) => { mbuf += d; let k; while ((k = mbuf.indexOf('\n')) >= 0) { const m = JSON.parse(mbuf.slice(0, k)); mbuf = mbuf.slice(k + 1); if (mres.has(m.id)) { mres.get(m.id)(m); mres.delete(m.id); } } });
const rpc = (method, params) => new Promise((r) => { const id = ++mid; mres.set(id, r); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const tool = async (name, args) => { const r = await rpc('tools/call', { name, arguments: args }); return r.result?.content?.[0]?.text ?? JSON.stringify(r); };
await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code-test', version: '0' } });
mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
const tools = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
check('MCP lists the Studio tools', ['studio_wait', 'studio_note_update', 'studio_ask', 'studio_open', 'studio_notes', 'studio_refresh'].every((t) => tools.includes(t)), tools.join(', '));
const waiting = tool('studio_wait', { job: JOB, seconds: 180 });
check('Studio shows "Claude listening"', await until(`document.querySelector('#agentPill').classList.contains('on')`, 10000));

// ---------- live playback across a join (no render) ----------
const st1 = await js('return __benefic.starts()[1]');
await js(`__benefic.setMode('live'); __benefic.seek(${st1 - 0.6}); await new Promise(r => setTimeout(r, 1200)); __benefic.play();`);
await sleep(1600);
const pb = await js('const S = __benefic.S; const r = { T: S.T, k: S.live.k, playing: S.playing, rs: [S.live.active?.readyState, S.live.active?.paused, S.live.active?.currentTime, S.live.active?.error?.message] }; __benefic.pauseAll(); return r;'); console.log(JSON.stringify(pb));
check('Live edit plays across a join without rendering', pb.k >= 1 && pb.T > st1 + 0.3, `T ${pb.T.toFixed(2)} (join at ${st1.toFixed(2)}), segment ${pb.k}`);

// ---------- trim: drag the end of segment 3 left by 0.5 s with real mouse events ----------
const g = await js(`const M = __benefic; M.S.zoom = 60; M.S.scroll = M.starts()[3] - 8; M.seek(M.starts()[3] - 3);
  const r = document.querySelector('#tl').getBoundingClientRect(); const [vy, vh] = M.laneY('video');
  return { x: r.left + M.tx(M.starts()[3]), y: r.top + vy + vh / 2, out: M.S.segs[2].out, zoom: M.S.zoom };`);
await mouse('mouseMoved', g.x, g.y); await mouse('mousePressed', g.x, g.y);
for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', g.x - (i / 6) * 0.5 * g.zoom, g.y); await sleep(30); }
await mouse('mouseReleased', g.x - 0.5 * g.zoom, g.y);
const trimmed = await js('return { out: __benefic.S.segs[2].out, dirty: __benefic.dirty() }');
check('Dragging a segment edge trims it', trimmed.dirty && Math.abs((g.out - trimmed.out) - 0.5) < 0.05, `out ${g.out.toFixed(2)} → ${trimmed.out.toFixed(2)}`);
await shot('02-trimmed.png');

// ---------- drawn note ----------
await js(`__benefic.seek(__benefic.starts()[5] + 1); __benefic.startNote();`);
await sleep(800);
const o = await js(`const r = document.querySelector('#overlay').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.35 };`);
await mouse('mouseMoved', o.x - 60, o.y); await mouse('mousePressed', o.x - 60, o.y);
for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2; await mouse('mouseMoved', o.x + Math.cos(a) * 60, o.y + Math.sin(a) * 45); }
await mouse('mouseReleased', o.x + 60, o.y);
await js(`document.querySelector('#noteText').value = 'Cut this sentence, it repeats the point (test note)';`);
await shot('03-drawing.png');
await js('await __benefic.saveNote();');
const note = await js('return __benefic.S.B.notes[__benefic.S.B.notes.length - 1]');
check('Note saved with a frame and close-up', !!(note && note.frame && note.closeup && fs.existsSync(path.join(P, note.frame)) && fs.existsSync(path.join(P, note.closeup))), note ? `${note.id}: "${note.said?.slice(0, 60)}…"` : 'no note');
await js('await __benefic.sendNotes();');

// ---------- Claude receives it ----------
const got = await waiting;
fs.writeFileSync(path.join(OUT, 'wait-result.txt'), got);
check('studio_wait returns the note (text, words, picture paths)', got.includes('test note') && /Frame with the drawing: .*\.jpg/.test(got) && got.includes('Being said'), got.split('\n')[1]);

// ---------- the user's trim is applied (Apply & render in the UI) ----------
await js(`window.prompt = () => 'test: trimmed the end of segment 3'; document.querySelector('#applyBtn').click();`);
check('Trim renders as a new version', await until(`__benefic.S.B.version > ${v0}`, 180000), `v${v0} → v${await js('return __benefic.S.B.version')}`);

// ---------- Claude applies the note: removes the segment under it, re-renders, answers ----------
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
const tl = JSON.parse(fs.readFileSync(path.join(P, 'timeline.json'), 'utf8'));
const [fn, fd] = tl.fps.split('/').map(Number); const f = Math.round(note.t * fn / (fd || 1));
const segIdx = tl.tracks.V1.findIndex((s) => f >= s.recIn && f < s.recOut);
plan.segments.splice(segIdx, 1);
fs.writeFileSync(planFile, JSON.stringify(plan, null, 2));
const vBefore = await js('return __benefic.S.B.version');
await tool('studio_note_update', { job: JOB, id: note.id, status: 'claude', reply: 'On it.' });
const r = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'cut', JOB, '--no-verify', '--note', `note ${note.id}: removed the repeated sentence`], { cwd: ROOT, encoding: 'utf8' });
check('Claude re-renders after applying the note', r.status === 0, r.status ? r.stdout.slice(-300) : '');
await tool('studio_note_update', { job: JOB, id: note.id, status: 'fixed', reply: `Removed segment ${segIdx + 1} (the repeated sentence).` });
check('Studio reloads the new version by itself', await until(`__benefic.S.B.version > ${vBefore}`, 30000));
check('Studio shows the note as fixed with Claude\'s reply', await until(`__benefic.S.B.notes.find(n => n.id === '${note.id}' && n.status === 'fixed' && n.replies.some(r => r.by === 'claude'))`, 10000));
await js(`document.querySelector('[data-tab=notes]').click()`); await sleep(500);
await shot('04-new-version.png');

check('No errors in the browser console', !errors.length, errors.slice(0, 3).join(' | '));

// ---------- restore the job ----------
mcp.stdin.end(); ws.close(); edge.kill();
fs.writeFileSync(planFile, planBackup);
spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'cut', JOB, '--no-verify', '--note', 'restored after the Studio test'], { cwd: ROOT });
const fails = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - fails}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(fails ? 1 : 0);
