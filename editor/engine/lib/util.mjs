// Shared helpers: paths, process running, atomic writes, fingerprints, small utilities.
// Zero npm dependencies (Node >= 22).
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { withLock } from './lock.mjs';


export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FFMPEG = process.env.BENEFIC_FFMPEG || 'ffmpeg';
export const FFPROBE = process.env.BENEFIC_FFPROBE || 'ffprobe';

// ---- Storage: everything Benefic writes stays on the Benefic drive (Z:), never C:. ----
// BENEFIC_STORAGE can move caches/models/temp elsewhere; the library location is separate (profile.json).
export const STORAGE = process.env.BENEFIC_STORAGE || ROOT;
export const PATHS = {
  cache: path.join(STORAGE, '.cache'),
  tmp: path.join(STORAGE, '.cache', 'tmp'),
  models: path.join(STORAGE, 'engine', 'py', 'models'),
  pip: path.join(STORAGE, '.cache', 'pip'),
  npm: path.join(STORAGE, '.cache', 'npm'),
};
fs.mkdirSync(PATHS.tmp, { recursive: true });
/** Environment every child process gets: temp, caches and model downloads all under STORAGE. */
export const STORAGE_ENV = {
  TEMP: PATHS.tmp, TMP: PATHS.tmp, TMPDIR: PATHS.tmp,
  HF_HOME: PATHS.models, TORCH_HOME: path.join(PATHS.models, 'torch'), XDG_CACHE_HOME: PATHS.cache,
  PIP_CACHE_DIR: PATHS.pip, npm_config_cache: PATHS.npm, PUPPETEER_CACHE_DIR: path.join(PATHS.cache, 'puppeteer'),
  CUDA_CACHE_PATH: path.join(PATHS.cache, 'cuda'),
  HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
};
// Node's own os.tmpdir() follows TEMP, so set it for this process too.
Object.assign(process.env, { TEMP: PATHS.tmp, TMP: PATHS.tmp, TMPDIR: PATHS.tmp });

/** An error with a plain-language fix, printed as {error, fix}. */
export class BeneficError extends Error {
  constructor(message, fix) { super(message); this.fix = fix; }
}

let silent = false;
export function setSilent(v) { silent = v; }
/** Progress goes to stderr so --json output on stdout stays clean. */
export function log(...a) { if (!silent) process.stderr.write(a.join(' ') + '\n'); }

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run a command (no shell). stdoutStream receives raw chunks instead of buffering. */
/** Run a process. `lock`: 'gpu' | 'render' = hold that machine lock while it runs (M21, engine/lib/lock.mjs). */
export function run(cmd, args, opts = {}) {
  if (opts.lock) { const { lock, ...rest } = opts; return withLock(lock, { what: path.basename(String(args.find((a) => /\.py$/i.test(String(a))) || cmd)) }, () => run(cmd, args, rest), { onWait: (h) => log(`  waiting for the ${lock} (${h.map((x) => `${x.job || '?'}: ${x.what}`).join(', ') || 'busy'})…`) }); }
  const { stdoutStream, onStderr, env, cwd } = opts;
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(cmd, args, { windowsHide: true, cwd, env: { ...process.env, ...STORAGE_ENV, ...(env || {}) } }); } catch (e) { return reject(e); }
    const out = []; const err = []; let errLen = 0;
    child.stdout.on('data', (d) => (stdoutStream ? stdoutStream(d) : out.push(d)));
    child.stderr.on('data', (d) => { if (onStderr) onStderr(d.toString('utf8')); err.push(d); errLen += d.length; while (errLen > 200000 && err.length > 1) errLen -= err.shift().length; });
    child.on('error', reject);
    child.on('close', (code) => resolve({
      code,
      stdout: Buffer.concat(out).toString('utf8'),
      stderr: Buffer.concat(err).toString('utf8'),
    }));
  });
}

/** Run and throw a BeneficError (with the tail of stderr) on a non-zero exit. */
export async function runOk(cmd, args, what, opts) {
  let r;
  try { r = await run(cmd, args, opts); } catch (e) {
    if (e.code === 'ENOENT') throw new BeneficError(`${cmd} not found`, `Install ${cmd} and make sure it is on PATH, then run: benefic doctor`);
    throw e;
  }
  if (r.code !== 0) {
    const tail = r.stderr.trim().split(/\r?\n/).slice(-4).join(' | ');
    throw new BeneficError(`${what} failed: ${tail}`, 'Check the file plays in a media player; run with the file alone to isolate it.');
  }
  return r;
}

export async function ensureDir(d) { await fsp.mkdir(d, { recursive: true }); return d; }

/** Write via temp file + rename, retrying Windows lock errors. */
export async function writeFileAtomic(file, data) {
  await ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await fsp.writeFile(tmp, data);
  for (let i = 0; ; i++) {
    try { await fsp.rename(tmp, file); return; } catch (e) {
      if (i >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { await fsp.rm(tmp, { force: true }); throw e; }
      await sleep(60 * (i + 1));
    }
  }
}
/** Rename, retrying Windows lock errors (a player may still have the old file open for a moment). */
export async function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try { await fsp.rename(from, to); return; } catch (e) {
      if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      if (i === 0 || i === 5) await releaseInStudio(to);   // the Studio may be streaming it to a paused <video>
      await sleep(100 * (i + 1));
    }
  }
}
/** Ask a running Studio server to close its open streams on a file (Windows won't replace a file someone is reading). */
async function releaseInStudio(file) {
  try {
    const st = JSON.parse(fs.readFileSync(path.join(PATHS.cache, 'studio.json'), 'utf8'));
    await fetch(`http://127.0.0.1:${st.port}/api/release`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: JSON.stringify({ file }), signal: AbortSignal.timeout(1500) });
  } catch {}
}
export const writeJSON = (file, obj) => writeFileAtomic(file, JSON.stringify(obj, null, 2) + '\n');
export async function readJSON(file, fallback = null) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
}
/** BE1 #39: for a file that gets read, changed and written back (profile.json, engines.json): missing = fallback, but a file
 *  that is there and isn't valid JSON is an error, so it is never replaced by an almost empty one. */
export async function readJSONStrict(file, fallback = null) {
  let txt; try { txt = await fsp.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  if (!txt.trim()) return fallback;
  try { return JSON.parse(txt); } catch (e) { throw new BeneficError(`${path.basename(file)} is not valid JSON (${e.message}), so it was left as it is`, `Fix it by hand: ${file}`); }
}
export const exists = (p) => fs.existsSync(p);

/** Content fingerprint: size + sha1 of the first and last MiB (fast on huge files). */
export async function fingerprint(file) {
  const st = await fsp.stat(file);
  const fh = await fsp.open(file, 'r');
  try {
    const n = Math.min(1 << 20, st.size);
    const h = crypto.createHash('sha1');
    const b = Buffer.alloc(n);
    await fh.read(b, 0, n, 0); h.update(b);
    if (st.size > n) { await fh.read(b, 0, n, st.size - n); h.update(b); }
    return `${st.size}-${h.digest('hex').slice(0, 16)}`;
  } finally { await fh.close(); }
}

export function slug(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
}

export const naturalCompare = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Run fn over items with at most n in flight. */
export async function pool(items, n, fn) {
  const res = new Array(items.length); let i = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
    while (i < items.length) { const k = i++; res[k] = await fn(items[k], k); }
  });
  await Promise.all(workers);
  return res;
}

/** audit #6 (fixed 2026-12-11): a canvas with the cut's real shape, `short` px on the short side of its layout family
 *  ('9:16' = width is the short side, '16:9' = height). 9:16 / 16:9 cuts keep the standard size; 4:5, 1:1, 4:3 ... get
 *  their own (1080x1350, 1080x1080, 1440x1080) so graphics are never scaled non-uniformly onto the picture. Even sizes. */
export function canvasSize(format, w, h, short = 1080) {
  const even = (x) => 2 * Math.round(x / 2), tall = format === '9:16';
  const std = tall ? [short, even((short * 16) / 9)] : [even((short * 16) / 9), short];
  if (!(w > 0 && h > 0)) return std;
  const r = tall ? h / w : w / h;
  if (Math.abs(r - 16 / 9) < 0.02) return std;
  return tall ? [short, even(short * r)] : [even(short * r), short];
}

/** "30000/1001" -> { num, den, value, str } */
export function parseRational(s) {
  if (!s || typeof s !== 'string') return null;
  const [n, d] = s.split('/').map(Number);
  const den = d || 1;
  if (!Number.isFinite(n) || !n || !den) return null;
  return { num: n, den, value: n / den, str: `${n}/${den}` };
}

export function fmtTime(sec) {
  if (!Number.isFinite(sec)) return '?';
  const neg = sec < 0; sec = Math.abs(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = s.toFixed(3).padStart(6, '0');
  return (neg ? '-' : '') + (h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`);
}

export function fmtBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

/** Validate a job name: one folder name, no path tricks. */
export function checkJobName(job) {
  if (!job || /[\\/:*?"<>|]/.test(job) || job === '.' || job === '..') {
    throw new BeneficError(`Bad job name "${job}"`, 'Use a plain folder name, e.g. benefic intake my-first-video');
  }
  return job;
}

/** BE1 #21: a language code as WhisperX takes it (ISO 639-1, "en"). Cloud engines return "eng" / "en-US"; an unknown code
 *  becomes null (WhisperX then detects the language) instead of crashing the run. */
const ISO3 = { eng: 'en', spa: 'es', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', ita: 'it', por: 'pt', nld: 'nl', dut: 'nl', pol: 'pl', rus: 'ru', ukr: 'uk', tur: 'tr', ara: 'ar', hin: 'hi', jpn: 'ja', kor: 'ko', zho: 'zh', chi: 'zh', cmn: 'zh', swe: 'sv', nor: 'no', nob: 'no', dan: 'da', fin: 'fi', ell: 'el', gre: 'el', ces: 'cs', cze: 'cs', ron: 'ro', rum: 'ro', hun: 'hu', heb: 'he', ind: 'id', vie: 'vi', tha: 'th', cym: 'cy', wel: 'cy', gle: 'ga' };
export function whisperLang(code) {
  if (!code) return null;
  const c = String(code).trim().toLowerCase().split(/[-_]/)[0];
  if (/^[a-z]{2}$/.test(c)) return c;
  return ISO3[c] || null;
}
