// Headless Edge/Chrome over the DevTools protocol (no puppeteer). Used by the graphics renderer,
// check-page and face detection. Profile and temp stay under .cache on Z:.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { PATHS, STORAGE_ENV, BeneficError, sleep } from './util.mjs';

export const BROWSERS = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'];
export const findBrowser = () => process.env.BENEFIC_BROWSER || BROWSERS.find((f) => fs.existsSync(f));

function freePort() {
  return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });
}

/** Throwaway profiles Windows kept locked at close pile up (measured: 141 of them, ~12 GB): drop any untouched for an hour. */
let swept = false;
function sweepProfiles() {
  if (swept) return; swept = true;
  try {
    for (const n of fs.readdirSync(PATHS.cache)) {
      if (!/^browser-.+-\d+-\d+$/.test(n)) continue;
      const p = path.join(PATHS.cache, n);
      try { if (Date.now() - fs.statSync(p).mtimeMs > 3600e3) fs.rmSync(p, { recursive: true, force: true, maxRetries: 2 }); } catch {}
    }
  } catch {}
}

/** audit #7 (fixed 2026-12-11): every DevTools call has a deadline, and every pending call is rejected the moment its socket
 *  closes, its renderer crashes or the browser process exits, so a graphics build can no longer wait forever. A call's
 *  deadline: BENEFIC_CDP_TIMEOUT seconds (default 120), or { timeout: ms } as send()'s third argument. */
const CALL_MS = (Number(process.env.BENEFIC_CDP_TIMEOUT) || 120) * 1000, OPEN_MS = 15000;
/** One DevTools socket: send() with a deadline; fail(err) rejects everything pending and every later call. */
function rpc(ws, label, onEvent = () => {}) {
  let seq = 0, dead = null; const pend = new Map();
  const fail = (err) => { if (!dead) dead = err; for (const [, p] of pend) { clearTimeout(p.timer); p.rej(dead); } pend.clear(); };
  ws.addEventListener('message', (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); clearTimeout(p.timer); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method) onEvent(m, fail);
  });
  ws.addEventListener('close', () => fail(new Error(`${label}: the DevTools connection closed`)));
  ws.addEventListener('error', () => fail(new Error(`${label}: the DevTools connection failed`)));
  const send = (method, params = {}, { timeout = CALL_MS } = {}) => new Promise((res, rej) => {
    if (dead) return rej(dead);
    const id = ++seq;
    const timer = setTimeout(() => { pend.delete(id); rej(new Error(`${label}: ${method} got no answer in ${Math.round(timeout / 1000)} s (the browser hung or its renderer died)`)); }, timeout);
    pend.set(id, { res, rej, timer });
    try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pend.delete(id); clearTimeout(timer); rej(e); }
  });
  return { send, fail, get dead() { return dead; } };
}
const opened = (ws, label) => new Promise((r, j) => {
  const t = setTimeout(() => { try { ws.close(); } catch {} j(new Error(`${label}: the DevTools connection did not open in ${OPEN_MS / 1000} s`)); }, OPEN_MS);
  ws.addEventListener('open', () => { clearTimeout(t); r(); }, { once: true });
  ws.addEventListener('error', () => { clearTimeout(t); j(new Error(`${label}: the DevTools connection failed`)); }, { once: true });
});
/** Edge runs as a tree of processes: kill the whole tree (proc.kill() alone could leave renderers and the locked profile behind). */
function killTree(proc, sync = false) {
  if (!proc?.pid || proc.exitCode != null || proc.signalCode != null) return;
  if (process.platform === 'win32') {
    const a = ['/pid', String(proc.pid), '/T', '/F'];
    try { if (sync) spawnSync('taskkill', a, { stdio: 'ignore', windowsHide: true }); else spawn('taskkill', a, { stdio: 'ignore', windowsHide: true }).on('error', () => {}); } catch {}
  }
  try { proc.kill(); } catch {}
}
const live = new Set();   // browsers this process started: killed if it exits without closing them (a crash or an uncaught error mid-build)
let exitHooked = false;
function hookExit() {
  if (exitHooked) return; exitHooked = true;
  process.on('exit', () => { for (const p of live) killTree(p, true); });
}

/** Start a headless browser. Returns { newPage(), close() }. */
export async function launch({ width = 1080, height = 1920, profile = 'render' } = {}) {
  const exe = findBrowser();
  if (!exe) throw new BeneficError('No Edge or Chrome found', 'Install Microsoft Edge (it ships with Windows) or set BENEFIC_BROWSER to a Chromium browser.');
  const port = await freePort();
  sweepProfiles();
  const dir = path.join(PATHS.cache, `browser-${profile}-${process.pid}-${port}`);
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
    `--window-size=${width},${height}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--force-device-scale-factor=1', '--font-render-hinting=none', '--enable-experimental-web-platform-features',
    '--allow-file-access-from-files', ...(process.env.BENEFIC_BROWSER_FLAGS ? process.env.BENEFIC_BROWSER_FLAGS.split(' ') : []), 'about:blank'], { stdio: 'ignore', windowsHide: true, env: { ...process.env, ...STORAGE_ENV } });
  hookExit(); live.add(proc);
  const pages = new Set();
  let closed = false, bws = null, B = null;
  const close = () => {
    if (closed) return; closed = true; live.delete(proc);
    for (const pg of [...pages]) pg.close();
    try { bws?.close(); } catch {}
    killTree(proc);
    setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {} }, 1500).unref?.();
  };
  proc.on('exit', (code) => { const err = new Error(`The headless browser exited (code ${code}) during the build`); B?.fail(err); for (const pg of pages) pg.fail(err); close(); });
  proc.on('error', () => close());
  let version;
  for (let i = 0; i < 100 && !version && !closed; i++) { await sleep(100); try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).json(); } catch {} }
  if (!version) { close(); throw new BeneficError('The headless browser did not start', `Check that ${exe} runs.`); }

  try {
    bws = new WebSocket(version.webSocketDebuggerUrl);
    B = rpc(bws, 'browser');
    await opened(bws, 'browser');
  } catch (e) { close(); throw e; }
  const bsend = B.send;
  async function newPage() {
    if (closed) throw new Error('The headless browser was closed');
    // its own window, so no tab is a throttled background tab while several render at once
    const { targetId } = await bsend('Target.createTarget', { url: 'about:blank', newWindow: true, background: false });
    const ws = new WebSocket(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
    const errors = []; const logs = [];
    const P = rpc(ws, 'page', (m, fail) => {
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
      else if (m.method === 'Inspector.targetCrashed') fail(new Error("page: the browser's renderer crashed"));
      else if (m.method === 'Inspector.detached') fail(new Error(`page: DevTools detached (${m.params?.reason || 'unknown'})`));
    });
    try { await opened(ws, 'page'); } catch (e) { bsend('Target.closeTarget', { targetId }, { timeout: 5000 }).catch(() => {}); throw e; }
    const send = P.send;
    const page = {
      send, errors, logs,
      async size(w, h) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); },
      async transparent() { await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); },
      async goto(url, readyExpr = 'document.readyState === "complete"', ms = 30000) {
        await send('Page.navigate', { url });
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
          if (P.dead) throw P.dead;   // a crashed renderer fails now, not after `ms`
          if (await page.eval(`!!(${readyExpr})`).catch(() => false)) return;
          await sleep(50);
        }
        throw new BeneficError(`Page did not get ready: ${url}`, errors[0] || logs[0] || 'Open the page in a browser and check the console.');
      },
      async eval(expr) {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      async png(clip) { return Buffer.from((await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data, 'base64'); },
      async jpg(q = 85) { return Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: q })).data, 'base64'); },
      fail: (err) => P.fail(err),
      close() {   // the tab is closed too (it used to stay open until the browser went)
        if (!pages.delete(page)) return;
        P.fail(new Error('page: closed'));
        if (!closed && !B.dead) bsend('Target.closeTarget', { targetId }, { timeout: 5000 }).catch(() => {});
        try { ws.close(); } catch {}
      },
    };
    pages.add(page);
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
    await send('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
    return page;
  }
  return { newPage, close, pid: proc.pid, dir };
}
