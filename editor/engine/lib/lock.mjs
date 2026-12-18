// M21 machine locks: several videos can be edited at once (two `benefic edit --go` loops, the Studio's render queue, Claude
// in another terminal) without two processes fighting over the GPU or choking the machine with encodes.
//   gpu     every Python model run (WhisperX, silero-vad, BiRefNet matte, YuNet faces): 1 slot (an 8 GB card holds one model)
//   render  heavy commands (cut render, audio, gfx, grade, sound, export, motus render/stills): 2 slots by default
// A lock is a file .cache/locks/<name>-<slot>.lock = { pid, job, what, since }, made with an exclusive create, so it works
// across processes. A holder that died (pid gone) is taken over. Locks are re-entrant inside one process, and always taken in
// the order render → gpu (render only at command entry), so two jobs cannot deadlock.
// Slots: settings.json at the Benefic root { "slots": { "gpu": 1, "render": 2 } } (the Studio's Renders page writes it).
// BENEFIC_LOCKS=off turns locking off (tests that must not wait).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LOCK_DIR = path.join(process.env.BENEFIC_STORAGE || ROOT, '.cache', 'locks');
export const SETTINGS_FILE = path.join(ROOT, 'settings.json');
const DEFAULT_SLOTS = { gpu: 1, render: 2 };
const held = new Map();   // file -> name (what this process holds; released on exit)
// BE1 low: re-entrant only for a call made INSIDE the holder (its async context), not for a parallel call in the same process
// (two Promise.all model runs both walked in on one GPU slot); a parallel call now waits for a slot like any other process
const inside = new AsyncLocalStorage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function lockSlots(name) {
  try { const s = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); const n = Number(s?.slots?.[name]); if (n >= 1 && n <= 8) return Math.floor(n); } catch {}
  return DEFAULT_SLOTS[name] || 1;
}
function alive(pid) { if (!pid) return false; if (pid === process.pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
function readLock(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

/** Who holds what right now: [{ name, slot, pid, job, what, since, stale }]. */
export function lockStatus() {
  let files = []; try { files = fs.readdirSync(LOCK_DIR).filter((f) => f.endsWith('.lock')); } catch {}
  return files.map((f) => { const m = /^(.+)-(\d+)\.lock$/.exec(f), L = readLock(path.join(LOCK_DIR, f)) || {}; return { name: m?.[1] || f, slot: Number(m?.[2] || 0), ...L, stale: !alive(L.pid) }; });
}

/** Remove a dead holder's lock. BE1 #25: two waiters could both see it dead; the slower one then deleted the faster one's
 *  fresh lock and both ran. Now only the holder of `<lock>.takeover` (exclusive create) removes it, after reading it again. */
function takeOver(file) {
  const g = `${file}.takeover`;
  let fd;
  try { fd = fs.openSync(g, 'wx'); } catch (e) {
    if (e.code !== 'EEXIST') return;
    try { if (Date.now() - fs.statSync(g).mtimeMs > 5000) fs.rmSync(g, { force: true }); } catch {}   // a guard left by a crash
    return;
  }
  try {
    fs.closeSync(fd);
    const L = readLock(file);
    if (L ? !alive(L.pid) : (() => { try { return Date.now() - fs.statSync(file).mtimeMs >= 3000; } catch { return false; } })()) fs.rmSync(file, { force: true });
  } catch {} finally { try { fs.rmSync(g, { force: true }); } catch {} }
}

function tryTake(name, info) {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  const n = lockSlots(name);
  for (let slot = 0; slot < n; slot++) {
    const file = path.join(LOCK_DIR, `${name}-${slot}.lock`);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = fs.openSync(file, 'wx');
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, job: info.job || process.env.BENEFIC_JOB || null, what: info.what || '', since: new Date().toISOString() }));
        fs.closeSync(fd);
        return file;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const L = readLock(file);
        if (L && alive(L.pid)) break;   // taken: next slot
        if (!L) { try { if (Date.now() - fs.statSync(file).mtimeMs < 3000) break; } catch { continue; } }   // being written right now
        takeOver(file);   // the holder died: take it over (BE1 #25: one process at a time, re-checked under a guard)
      }
    }
  }
  return null;
}

/** Run fn holding one slot of `name`. info = { job, what }. onWait(holders) is called once if it has to wait. */
export async function withLock(name, info, fn, { onWait } = {}) {
  if (process.env.BENEFIC_LOCKS === 'off') return fn();
  const mine = inside.getStore();
  if (mine?.has(name)) return fn();
  let file = tryTake(name, info), told = false, delay = 400;
  while (!file) {
    if (!told && onWait) { told = true; onWait(lockStatus().filter((x) => x.name === name && !x.stale)); }
    await sleep(delay); delay = Math.min(2000, delay * 1.5);
    file = tryTake(name, info);
  }
  held.set(file, name);
  try { return await inside.run(new Set([...(mine || []), name]), fn); }
  finally { held.delete(file); try { fs.rmSync(file, { force: true }); } catch {} }
}

// a process that exits (Ctrl+C, an error) gives its locks back
const releaseAll = () => { for (const file of held.keys()) { try { fs.rmSync(file, { force: true }); } catch {} } held.clear(); };
process.once('exit', releaseAll);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) { try { process.once(sig, () => { releaseAll(); process.exit(130); }); } catch {} }
