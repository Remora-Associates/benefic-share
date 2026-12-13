// M31 (tips-breakdown): a seeded look per video that avoids the last two. A style declares its variants in preset.json:
//   "looks": { "chapter": ["rail", "deck", "pill", "drum", "grid"], "card": ["glass", "post", "notes", "bubble"],
//              "impact": ["stack", "outline", "box"], "punch": [1.08, 1.10, 1.12] }
// The draw is seeded by sha1(job name), saved in the job (plan/look.json) so the preview equals the final, and logged in the
// style's history (presets/<style>/look-history.json). It avoids the last two videos' "chapter" and "card" picks and the last
// video's pick for every other key (when that leaves nothing, the whole list). Test jobs (_test*) never write the history.
//   benefic look <job> [--repick] [--lock-last] [--look chapter=deck,card=notes] [--show-history]
// What uses it: the graphics build (a "chapmark" graphic's variant = chapter, "sidetext" = card, "impact" = impact, unless
// gfx.json names a variant) and the camera rules (moves.json cycle = [punch - 1]).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BeneficError, readJSON, writeJSON, exists } from './util.mjs';
import { PRESET_DIR, presetOf, presetChain } from './preset.mjs';

export const AVOID_TWO = ['chapter', 'card'];   // these avoid the last two videos; every other key the last one
/** template → the look key that picks its variant */
export const LOOK_TEMPLATE = { chapmark: 'chapter', sidetext: 'card', impact: 'impact' };

export const seedOf = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');
/** A small seeded generator (mulberry32 on the first 8 hex digits of the seed). */
export function rng(seedHex) {
  let a = parseInt(String(seedHex).slice(0, 8), 16) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Pure: draw a look. looks = the style's lists; history = [{ job, look }] oldest first (the current job left out);
 * lockLast = repeat the last video's look (a series); force = { key: value } (must be one of the key's options).
 * @returns {{ look, avoided: { key: [values] }, locked: boolean }}
 */
export function drawLook({ looks, seed, history = [], lockLast = false, force = {} }) {
  const R = rng(seed), look = {}, avoided = {};
  const last = history.length ? history[history.length - 1].look || {} : null;
  for (const [k, opts] of Object.entries(looks || {})) {
    if (!Array.isArray(opts) || !opts.length) continue;
    const r = R();   // one number per key, always, so a forced key doesn't shift the others
    if (force[k] != null) {
      const v = opts.find((o) => String(o) === String(force[k]));
      if (v == null) throw new BeneficError(`--look ${k}=${force[k]}: not one of ${opts.join(', ')}`, `Pick one of the style's ${k} variants`);
      look[k] = v; continue;
    }
    if (lockLast && last && last[k] != null && opts.some((o) => String(o) === String(last[k]))) { look[k] = last[k]; continue; }
    const n = AVOID_TWO.includes(k) ? 2 : 1;
    const avoid = history.slice(-n).map((h) => h.look?.[k]).filter((v) => v != null).map(String);
    let pool = opts.filter((o) => !avoid.includes(String(o)));
    if (!pool.length) pool = opts;
    avoided[k] = [...new Set(avoid)];
    look[k] = pool[Math.floor(r * pool.length)];
  }
  return { look, avoided, locked: !!(lockLast && last) };
}

/** The style's look lists (preset.json "looks", the nearest in the extends chain), or null. */
export function styleLooks(style) {
  if (!style || style === 'default') return null;
  let chain; try { chain = presetChain(style); } catch { return null; }
  for (const p of [...chain].reverse()) {
    try { const m = JSON.parse(fs.readFileSync(path.join(PRESET_DIR, p, 'preset.json'), 'utf8')); if (m.looks && typeof m.looks === 'object') return m.looks; } catch { /* none */ }
  }
  return null;
}
export const historyFile = (style) => path.join(PRESET_DIR, style, 'look-history.json');
export async function readHistory(file) { return (await readJSON(file))?.videos || []; }

/**
 * The job's look: plan/look.json when it is there (preview = final), else drawn and saved (and logged in the style's history).
 * opts: repick (a new draw, seeded by job + the draw number), lockLast, force ({ key: value }), historyFile + looks (tests), history: false.
 * @returns {Promise<null | { style, job, seed, look, avoided, locked, at, draws }>}
 */
export async function lookFor(pDir, o = {}) {
  const style = o.style || presetOf(pDir), looks = o.looks || styleLooks(style);   // o.looks: tests
  if (!looks) return null;
  const job = o.job || path.basename(pDir), f = path.join(pDir, 'plan', 'look.json');
  const old = await readJSON(f);
  const fresh = old && old.style === style && JSON.stringify(old.keys) === JSON.stringify(Object.keys(looks));
  if (fresh && !o.repick && !o.lockLast && !(o.force && Object.keys(o.force).length)) return old;
  const hf = o.historyFile || historyFile(style), writeHist = o.history !== false && (o.historyFile || !/^_test/.test(job));
  const all = await readHistory(hf), hist = all.filter((h) => h.job !== job);
  const draws = (old?.draws || 0) + (o.repick ? 1 : 0);
  const seed = seedOf(draws ? `${job}#${draws}` : job);
  const own = o.force && Object.keys(o.force).length ? o.force : {};
  const force = !o.lockLast && !o.repick && fresh && Object.keys(own).length ? { ...old.look, ...own } : own;   // --look k=v keeps the other keys
  const d = drawLook({ looks, seed, history: hist, lockLast: !!o.lockLast, force });
  const res = { style, job, seed, draws, keys: Object.keys(looks), look: d.look, avoided: d.avoided, locked: d.locked, at: new Date().toISOString() };
  if (exists(path.join(pDir, 'project.json'))) { fs.mkdirSync(path.dirname(f), { recursive: true }); await writeJSON(f, res); }
  if (writeHist) await writeJSON(hf, { _about: `Looks drawn for ${style} videos, oldest first (engine/lib/looks.mjs). The next video avoids the last two chapter + card picks and the last pick of the rest.`, style, videos: [...hist, { job, at: res.at, look: d.look }] });
  return res;
}

/** Synchronous read of plan/look.json (null when the job has none). */
export function lookSync(pDir) { try { return JSON.parse(fs.readFileSync(path.join(pDir, 'plan', 'look.json'), 'utf8')); } catch { return null; } }
/** The variant a template takes from the look (null = the template's own default). */
export function lookVariant(look, template) { const k = LOOK_TEMPLATE[template]; return k && look?.look?.[k] != null ? String(look.look[k]) : null; }
/** Camera rules: the look's punch level becomes the style's punch cycle (draws the look if the style has looks). */
export async function lookIntoMoves(pDir, S) {
  if (!styleLooks(presetOf(pDir))) return null;
  const L = await lookFor(pDir);
  const p = +L?.look?.punch;
  if (p > 1 && p < 1.35) S.cycle = [+(p - 1).toFixed(3)];
  return L;
}

/** "chapter=deck,card=notes" → { chapter: 'deck', card: 'notes' } */
export function parseForce(s) {
  const o = {};
  for (const kv of String(s || '').split(',').map((x) => x.trim()).filter(Boolean)) { const [k, v] = kv.split('='); if (!k || v == null) throw new BeneficError(`--look "${kv}" is not key=value`, 'e.g. --look chapter=deck,card=notes'); o[k.trim()] = v.trim(); }
  return o;
}
export function formatLook(r, hist = null) {
  if (!r) return 'This style has no seeded look (preset.json "looks").';
  const L = [`Look for ${r.job} (${r.style}${r.locked ? ', the last video\'s look' : ''}${r.draws ? `, draw ${r.draws + 1}` : ''}): ${Object.entries(r.look).map(([k, v]) => `${k} ${v}`).join(' · ')}`];
  const av = Object.entries(r.avoided || {}).filter(([, v]) => v.length);
  if (av.length) L.push(`  avoided (recent videos): ${av.map(([k, v]) => `${k} ${v.join('/')}`).join(' · ')}`);
  L.push('  saved: plan/look.json (the preview and the final use it)');
  if (hist) { L.push(`History (${hist.length} video(s), newest last):`); for (const h of hist.slice(-8)) L.push(`  ${h.job.padEnd(28)} ${Object.entries(h.look).map(([k, v]) => `${k} ${v}`).join(' · ')}`); }
  return L.join('\n');
}
