// M6 Studio test: the Plan tab in a real (headless) browser + Claude through the real MCP server.
//   node engine/test/studio-plan-test.mjs [job]     (Studio server running; the job needs a PASSing beat map with options)
// Picks an option, sends a note on a beat, approves the plan; studio_wait must return each; the storyboard is redrawn.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const OUT = path.join(ROOT, '.cache', 'tmp', 'studio-test'); fs.mkdirSync(OUT, { recursive: true });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((f) => fs.existsSync(f));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const planFile = path.join(P, 'plan', 'beatmap.json'), planBak = fs.readFileSync(planFile, 'utf8');
const projFile = path.join(P, 'project.json'), projBak = fs.readFileSync(projFile, 'utf8');
// everything the test changes, put back on any exit (a crash used to leave the pick / approval / redrawn plan behind)
const keep = ['plan/beatmap.timed.json', 'plan/storyboard.jpg', 'beatmap-review.md', 'PLAN.md'].map((r) => path.join(P, r)).filter((f) => fs.existsSync(f)).map((f) => [f, fs.readFileSync(f)]);
let restored = false;
const restore = () => { if (restored) return; restored = true; fs.writeFileSync(planFile, planBak); fs.writeFileSync(projFile, projBak); for (const [f, b] of keep) fs.writeFileSync(f, b); };
process.on('exit', restore); process.on('uncaughtException', (e) => { console.log('FAIL crashed: ' + e.message); restore(); process.exit(1); }); process.on('unhandledRejection', (e) => { console.log('FAIL crashed: ' + (e?.message || e)); restore(); process.exit(1); });
// The Studio offers "Approve <stage>" only for the latest done stage (the gate the user is at). Put the job at the plan
// gate for the test: later stages read 'todo' while it runs (restored after).
{ const pj = JSON.parse(projBak); const ks = Object.keys(pj.stages); for (const k of ks.slice(ks.indexOf('beatmap') + 1)) pj.stages[k] = { ...pj.stages[k], status: 'todo' }; pj.stages.beatmap.status = 'done'; fs.writeFileSync(projFile, JSON.stringify(pj, null, 2)); }
for (const f of ['inbox.json']) fs.rmSync(path.join(P, 'review', f), { force: true });

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${path.join(ROOT, '.cache', 'edge-test-profile2')}`, '--window-size=1600,1000', '--mute-audio', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page; for (let i = 0; i < 50 && !page; i++) { await sleep(200); try { page = (await (await fetch('http://127.0.0.1:9334/json/list')).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pend = new Map(), errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
const cdp = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(`return !!(${expr})`).catch(() => false)) return true; await sleep(250); } return false; };
const shot = async (n) => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n), Buffer.from(r.result.data, 'base64')); };
await cdp('Runtime.enable'); await cdp('Page.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/#${JOB}` });
check('Studio loads the plan', await until('window.__benefic && __benefic.S.B && __benefic.S.B.plan && __benefic.S.B.plan.pass', 60000));

// MCP: Claude waits
const mcp = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'mcp.mjs')], { cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit'] });
let buf = ''; const res = new Map(); let mid = 0;
mcp.stdout.on('data', (d) => { buf += d; let k; while ((k = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, k)); buf = buf.slice(k + 1); if (res.has(m.id)) { res.get(m.id)(m); res.delete(m.id); } } });
const rpc = (method, params) => new Promise((r) => { const id = ++mid; res.set(id, r); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const wait = async (secs = 60) => (await rpc('tools/call', { name: 'studio_wait', arguments: { job: JOB, seconds: secs } })).result.content[0].text;
await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code-test', version: '0' } });

await js(`__benefic.tab('plan')`); await sleep(1200);
await shot('05-plan-tab.png');
const cards = await js(`return document.querySelectorAll('#plan .beat').length`);
const graphic = await js(`return __benefic.S.B.plan.beats.filter(b => b.treatment !== 'face').length`);
check('Plan tab shows a card per graphic beat', cards === graphic && cards > 0, `${cards} cards`);
const lanes = await js(`const M = __benefic; const [gy, gh] = M.laneY('gfx'); const c = document.querySelector('#tl'); const g = c.getContext('2d'); const b = M.S.B.plan.beats.find(x => x.treatment !== 'face'); const x = Math.round(M.tx((b.on + b.off) / 2)); const d = g.getImageData(x * devicePixelRatio, (gy + gh / 2) * devicePixelRatio, 1, 1).data; return [d[0], d[1], d[2]];`);
check('GFX lane draws the beats', lanes[2] > 150 && lanes[0] < 120, JSON.stringify(lanes));

// 1. pick option B for B01 (the centre option sat over the face)
const firstWait = wait(90);
await js(`const card = [...document.querySelectorAll('#plan .beat')].find(c => c.querySelector('b').textContent === 'B01'); [...card.querySelectorAll('.opt')].find(o => o.textContent.startsWith('B:')).click();`);
const w1 = await firstWait;
check('Claude receives the pick', /picked option B for beat B01/.test(w1), w1.split('\n')[0]);
check('pick saved in plan/beatmap.json', JSON.parse(fs.readFileSync(planFile, 'utf8')).beats.find((b) => b.id === 'B01').pick === 'B');
check('Studio redraws the plan with the new pick', await until(`__benefic.S.B.plan.beats.find(b => b.id === 'B01').layout === 'top'`, 90000));

// 2. a note on a beat
const secondWait = wait(60);
await js(`const card = [...document.querySelectorAll('#plan .beat')].find(c => c.querySelector('b').textContent === 'B07'); const i = card.querySelector('input'); i.value = 'Use icons for the two products, not just words (test note)'; card.querySelector('.row button').click();`);
const w2 = await secondWait;
check('Claude receives the beat note', /Note on beat B07.*icons/.test(w2), w2.split('\n')[0].slice(0, 90));

// 3. approve the plan from the top bar
const thirdWait = wait(60);
// the top bar's "Approve beatmap" button (the old per-stage pills were folded into one Stages drop-down)
const hasBtn = await until(`[...document.querySelectorAll('#stages button')].some(b => b.textContent.trim() === 'Approve beatmap')`, 20000);
check('Top bar offers "Approve beatmap"', hasBtn);
if (hasBtn) await js(`[...document.querySelectorAll('#stages button')].find(b => b.textContent.trim() === 'Approve beatmap').click();`);
const w3 = hasBtn ? await thirdWait : '';
check('Claude receives the approval', /APPROVED the beatmap stage/.test(w3));
check('project.json: beatmap approved', JSON.parse(fs.readFileSync(projFile, 'utf8')).stages.beatmap.status === 'approved');
await sleep(1500); await js(`__benefic.tab('plan')`); await sleep(500);
await shot('06-plan-approved.png');
check('No errors in the browser console', !errors.length, errors.slice(0, 2).join(' | '));

mcp.stdin.end(); ws.close(); edge.kill();
// restore the plan (picks, stage statuses, redrawn sheet) so the test can run again
restore();
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(fails ? 1 : 0);
