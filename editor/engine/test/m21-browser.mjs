// M21 headless browser helper for the Studio tests: open a page, run JS, screenshot, collect console errors.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((f) => fs.existsSync(f));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openBrowser({ width = 1600, height = 1000, port = 9334 } = {}) {
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(ROOT, '.cache', `edge-m21-${port}`)}`, `--window-size=${width},${height}`,
    '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let page;
  for (let i = 0; i < 60 && !page; i++) { await sleep(200); try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch {} }
  if (!page) throw new Error('no browser page');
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
  await cdp('Runtime.enable'); await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const js = async (expr) => { const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result.result.value; };
  const until = async (expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await js(`return !!(${expr})`)) return true; } catch {} await sleep(150); } return false; };
  const go = async (url) => { await cdp('Page.navigate', { url }); await sleep(400); };
  const shot = async (file) => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); return file; };
  const VK = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowRight: 39, ' ': 32 };
  const key = async (k, mods = {}) => {
    const m = (mods.shift ? 8 : 0) | (mods.ctrl ? 2 : 0), vk = VK[k] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0);
    const code = k === 'Enter' ? 'Enter' : k === 'Escape' ? 'Escape' : k.length === 1 && /[a-z]/i.test(k) ? `Key${k.toUpperCase()}` : undefined;
    await cdp('Input.dispatchKeyEvent', { type: k.length === 1 || k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: k === 'Enter' ? '\r' : k.length === 1 ? k : undefined, modifiers: m });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: m });
  };
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const close = () => { try { ws.close(); } catch {} edge.kill(); };
  return { cdp, js, until, go, shot, key, click, close, errors };
}
