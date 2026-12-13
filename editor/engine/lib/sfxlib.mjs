// M9 SFX library: every sound under assets/sfx/ gets a ROLE (what it is for) and measurements, cached in assets/sfx/index.json.
// Roles cover all 10 Digital Empire folders (the pack's own sfx_probe.py only knew whooshes, swishes, clicks, pops, risers, chimes).
// Measured per file: length, peak, the loudest 23 ms window (levels are set from it, relative to the voice's loudest 23 ms: Club
// place_sfx.py) and the HIT point (where that window sits): a sound is placed so its hit lands on the moment, so a whoosh or a
// riser swells INTO the graphic instead of starting on it. Your own sounds: drop them anywhere under assets/sfx/ (role from the
// file or folder name), or pin roles in assets/sfx/roles.json {"my/file.wav": "impact"}.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, readJSON, writeJSON, pool, log } from './util.mjs';
import { decodeMono, readWav } from './audio.mjs';

export const SFX_DIR = path.join(ROOT, 'assets', 'sfx');
const SR = 48000;

/** role → [regex on "folder/file", what it is for]. First match wins, so specific families come before generic words. */
export const ROLES = [
  ['swipe-in', /swipe[_ -]?in/i, 'UI swipe in: a panel or full-screen graphic arriving'],
  ['swipe-out', /swipe[_ -]?out/i, 'UI swipe out: a panel leaving'],
  ['swish', /swish|swoosh/i, 'short swish: quick cards, steps, small moves'],
  ['whoosh', /whoosh|woosh|transition/i, 'whoosh: a big graphic flying in, scene changes'],
  ['sub-drop', /sub[_ -]?drop/i, 'sub drop: the big reveal, hook landings'],
  ['boom', /boom|explosion/i, 'cinematic boom: rare, the biggest moment'],
  ['slam', /slam/i, 'metal slam: text slams'],
  ['bell-hit', /bell[_ -]?hit/i, 'bell hit: a bright reveal'],
  ['glass', /glass/i, 'glass break: a myth broken'],
  ['impact', /impact|punch|thud|hit/i, 'impact: a word that slams in'],
  ['riser', /riser|power[_ -]?up|rise/i, 'riser: the seconds before a reveal (ends on it)'],
  ['heartbeat', /heartbeat/i, 'heartbeat: suspense'],
  ['tension', /tension|drone/i, 'tension drone: a bed of suspense'],
  ['switch', /switch/i, 'switch click: toggles, checkboxes'],
  ['typing', /typing|keyboard/i, 'keyboard typing: text typing on, a search, a message being written'],
  ['click', /click|mouse|select|tap/i, 'click: list items, steps, screen recordings'],
  ['pluck', /pluck/i, 'pluck: soft musical item'],
  ['pop', /pop|bubble/i, 'pop: a tag, a card or text popping in'],
  ['money', /money|cha[_ -]?ching|coin|chips|cash/i, 'money: revenue, prices, sales'],
  ['ding', /ding|correct|success|chime/i, 'ding: a right answer, a win, the call to action'],
  ['notify', /notif|message|dm/i, 'notification: DMs, alerts'],
  ['question', /question/i, 'question: a question on screen'],
  ['error', /error|wrong|fail|buzz/i, 'error: a mistake, a myth'],
  ['glitch', /glitch/i, 'glitch: pattern break, tech'],
  ['zap', /zap|laser/i, 'zap: tech energy'],
  ['scroll', /scroll/i, 'scroll: a feed or page scrolling'],
  ['computer', /computer|machine|tech/i, 'computer noise: tech bed (long)'],
  ['shutter', /shutter|camera|snap/i, 'camera shutter: a screenshot, a freeze frame, a photo'],
  ['page', /page|book|flip/i, 'page flip: documents, notes, books'],
  ['paper', /paper|rustle/i, 'paper rustle: notes'],
  ['funny', /funny|boing|splash|weird|cartoon/i, 'funny: comedy only'],
  ['tick', /tick|clock/i, 'clock tick: urgency, counting'],
  ['bell', /bell|ring/i, 'bell ring: time is up'],
];

const WIN = Math.round(0.023 * SR);
/** Loudest 23 ms RMS window (dBFS), where it is (s), peak (dBFS), length (s). */
function measure(x) {
  let pk = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; }
  let s = 0, best = 0, at = 0;
  for (let i = 0; i < x.length; i++) {
    s += x[i] * x[i]; if (i >= WIN) s -= x[i - WIN] * x[i - WIN];
    if (i >= WIN - 1 && s > best) { best = s; at = i - WIN + 1; }
  }
  if (x.length < WIN) { best = s * (WIN / Math.max(1, x.length)); at = 0; }
  const db = (v) => +(10 * Math.log10(v + 1e-12)).toFixed(1);
  return { dur: +(x.length / SR).toFixed(3), peakDb: +(20 * Math.log10(pk + 1e-9)).toFixed(1), loudDb: db(best / WIN), hit: +((at + WIN / 2) / SR).toFixed(3) };
}

async function walk(dir, out = []) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) await walk(f, out);
    else if (/\.(wav|mp3|flac|ogg|m4a|aif|aiff)$/i.test(e.name)) out.push(f);
  }
  return out;
}

export function roleOf(rel) {
  const name = rel.split(/[\\/]/).slice(-2).join('/');
  for (const [role, re] of ROLES) if (re.test(path.basename(name))) return role;
  for (const [role, re] of ROLES) if (re.test(name)) return role;   // then the folder name
  return 'other';
}

/** The index: [{file (relative to assets/sfx, forward slashes), role, dur, peakDb, loudDb, hit}], cached per file size + mtime. */
export async function sfxIndex({ refresh = false } = {}) {
  const idxFile = path.join(SFX_DIR, 'index.json');
  const old = refresh ? null : await readJSON(idxFile);
  const pins = (await readJSON(path.join(SFX_DIR, 'roles.json'))) || {};
  const prev = new Map((old?.files || []).map((f) => [f.file, f]));
  const files = (await walk(SFX_DIR)).sort();
  let measured = 0;
  const out = await pool(files, 6, async (abs) => {
    const rel = path.relative(SFX_DIR, abs).split(path.sep).join('/');
    const st = fs.statSync(abs), key = `${st.size}-${Math.round(st.mtimeMs)}`;
    const role = pins[rel] || roleOf(rel);
    const p = prev.get(rel);
    if (p?.key === key) return { ...p, role };
    measured++;
    const w = readWav(abs);
    let mono;
    if (w && w.rate === SR) { mono = new Float32Array(w.chans[0].length); for (const c of w.chans) for (let i = 0; i < mono.length; i++) mono[i] += c[i] / w.chans.length; }
    else mono = await decodeMono(abs, SR);
    return { file: rel, key, role, ...measure(mono) };
  });
  const changed = measured || !old || out.length !== old.files.length || out.some((f) => prev.get(f.file)?.role !== f.role);
  if (changed) await writeJSON(idxFile, { _about: 'M9 SFX index (generated by benefic; pin roles in roles.json)', at: new Date().toISOString(), files: out });
  if (measured) log(`  SFX library: measured ${measured} new sound(s), ${out.length} in all`);
  return out;
}

/** Sounds per role, shortest-hit first is NOT wanted: keep a stable order (by name) so the same plan always picks the same files. */
export function byRole(index) {
  const m = new Map();
  for (const f of index) { if (!m.has(f.role)) m.set(f.role, []); m.get(f.role).push(f); }
  return m;
}
