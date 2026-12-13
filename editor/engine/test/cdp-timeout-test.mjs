// Audit #7 (2026-12-03) regression test: the headless browser can't hang a build, and it is cleaned up.
//   node engine/test/cdp-timeout-test.mjs
// 1. a call that never answers is rejected at its deadline; 2. a crashed renderer rejects the pending call at once;
// 3. a browser killed from outside rejects pending calls at once; 4. close() ends Edge's process tree and removes its profile.
process.env.BENEFIC_CDP_TIMEOUT = '3';
const { launch } = await import('../lib/cdp.mjs');
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const timed = async (p) => { const t = Date.now(); try { await p; return { ok: true, s: (Date.now() - t) / 1000 }; } catch (e) { return { ok: false, s: (Date.now() - t) / 1000, msg: e.message }; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// 1. deadline
let b = await launch({ width: 400, height: 300, profile: 'cdp-test' });
let pg = await b.newPage();
check('a normal call answers', (await pg.eval('1 + 1')) === 2);
let r = await timed(pg.eval('new Promise(() => {})'));
check('a call that never answers is rejected at its deadline', !r.ok && r.s >= 2.5 && r.s < 8, `${r.s.toFixed(1)} s: ${r.msg}`);
// 2. renderer crash
const pending = timed(pg.eval('new Promise(() => {})'));
await sleep(200);
pg.send('Page.navigate', { url: 'chrome://crash' }).catch(() => {});
r = await pending;
check('a crashed renderer rejects the pending call before its deadline', !r.ok && r.s < 2.5, `${r.s.toFixed(1)} s: ${r.msg}`);
// 4. close() cleans up
const { pid, dir } = b;
b.close(); await sleep(3500);
check('close() ends the browser process', !alive(pid), `pid ${pid}`);
check('close() removes the throwaway profile', !fs.existsSync(dir), dir);
// 3. browser killed from outside
b = await launch({ width: 400, height: 300, profile: 'cdp-test' });
pg = await b.newPage();
const p3 = timed(pg.eval('new Promise(() => {})'));
await sleep(200);
try { execSync(`taskkill /pid ${b.pid} /T /F`, { stdio: 'ignore' }); } catch {}
r = await p3;
check('a browser killed mid-call rejects it at once', !r.ok && r.s < 2.5, `${r.s.toFixed(1)} s: ${r.msg}`);
r = await timed(b.newPage());
check('a dead browser refuses new pages instead of hanging', !r.ok && r.s < 2.5, `${r.s.toFixed(1)} s: ${r.msg}`);
b.close();
const ok = results.every(Boolean);
console.log(`${ok ? 'PASS' : 'FAIL'} cdp-timeout ${results.filter(Boolean).length}/${results.length}`);
process.exit(ok ? 0 : 1);
