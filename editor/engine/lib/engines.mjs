// M20 engines: choose which brought-in engines and tools Benefic uses.
//   whole-edit engines (one or several per reel; several = one version per engine to compare):
//     benefic          Benefic's own beat map, graphics, grade and sound
//     motus:<style>    a motus style pack (engine/vendor/motus/styles/<style>) does plan, graphics, captions, sound, render
//   tools (on/off): gsap, hyperframes, three, matte, transitions, reframe, clips
// State: engines.json at the Benefic root { default: [...], tools: {name: bool}, queue: [{ engines: [...], left: n }], log: [...] }.
// A new reel (the first `benefic edit <job>`) takes its engines from: --engines flag > the queue (one use) > default.
import path from 'node:path';
import fsp from 'node:fs/promises';
import { ROOT, BeneficError, readJSON, readJSONStrict, writeJSON, exists } from './util.mjs';

export const ENGINES_FILE = path.join(ROOT, 'engines.json');
export const TOOLS = {
  gsap: 'GSAP graphics blocks (M16: hf-* blocks, hw-mark, MG.tplGsap templates)',
  hyperframes: 'importing HyperFrames registry blocks (M16: benefic gfx --import-hf)',
  three: '3D graphics (M17: 3d-stat, 3d-orbit, 3d-bars, MG.tpl3d)',
  matte: 'person cut-out (M19: words behind the speaker, background blur/dim/swap; the motus cut-out looks)',
  transitions: 'eased transitions at joins (M19)',
  reframe: 'auto-reframe: the 9:16 crop that follows the face (M18; off = a centre crop)',
  clips: 'clip mining from long recordings (M18: benefic clips)',
};
const DEFAULTS = { default: ['benefic'], tools: Object.fromEntries(Object.keys(TOOLS).map((k) => [k, true])), queue: [], log: [] };

async function motusIds() {
  try { return (await fsp.readdir(path.join(ROOT, 'engine', 'vendor', 'motus', 'styles'), { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name); } catch { return []; }
}
/** Every whole-edit engine id. */
export async function engineIds() { return ['benefic', ...(await motusIds()).map((s) => `motus:${s}`)]; }

export async function loadEngines() {
  const s = (await readJSONStrict(ENGINES_FILE)) || {};   // BE1 #39
  return { ...DEFAULTS, ...s, tools: { ...DEFAULTS.tools, ...(s.tools || {}) }, queue: s.queue || [], log: s.log || [] };
}
async function save(s) { await writeJSON(ENGINES_FILE, { _about: 'Which engines/tools Benefic uses: benefic engines (see .claude/skills/edit). default = engines for a new reel; queue = the next reels; tools = on/off.', ...s, log: s.log.slice(-50) }); }

/** "benefic,motus:ribbon-depth" or ["motus:prop-room"] → checked list. "ribbon-depth" alone means motus:ribbon-depth. */
export async function parseEngines(v) {
  const ids = await engineIds();
  const list = [...new Set((Array.isArray(v) ? v : String(v).split(',')).map((x) => x.trim()).filter(Boolean).map((x) => (ids.includes(x) ? x : ids.includes(`motus:${x}`) ? `motus:${x}` : x)))];
  const bad = list.filter((x) => !ids.includes(x));
  if (bad.length || !list.length) throw new BeneficError(`Unknown engine${bad.length > 1 ? 's' : ''}: ${bad.join(', ') || '(none)'}`, `Engines: ${ids.join(', ')}`);
  return list;
}

/** Is a tool switched on? */
export async function toolOn(name) { return (await loadEngines()).tools[name] !== false; }
/** Throw if a tool is off (what = what asked for it). */
export async function needTool(name, what) {
  if (!(await toolOn(name))) throw new BeneficError(`${what} needs the "${name}" tool, which is switched off`, `Switch it on: benefic engines --enable ${name}   (or change ${what})`);
}

/** Change settings: { use, next, default, enable, disable, clear }. */
export async function setEngines(o = {}) {
  const s = await loadEngines();
  const now = new Date().toISOString();
  for (const k of [o.enable, o.disable]) for (const t of (k ? String(k).split(',') : [])) if (!TOOLS[t.trim()]) throw new BeneficError(`Unknown tool "${t}"`, `Tools: ${Object.keys(TOOLS).join(', ')}`);
  if (o.enable) for (const t of String(o.enable).split(',')) s.tools[t.trim()] = true;
  if (o.disable) for (const t of String(o.disable).split(',')) s.tools[t.trim()] = false;
  if (o.default) s.default = await parseEngines(o.default);
  if (o.clear) s.queue = [];
  if (o.use) {
    const engines = await parseEngines(o.use);
    const left = o.next == null || o.next === true ? 1 : Math.max(1, Math.floor(Number(o.next)));
    if (!Number.isFinite(left)) throw new BeneficError('--next needs a number of reels', 'benefic engines --use motus:ribbon-depth --next 5');
    s.queue.push({ engines, left, added: now });
  }
  if (o.enable || o.disable || o.default || o.use || o.clear) s.log.push({ at: now, change: Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== false)) });
  await save(s);
  return s;
}

/** Engines for a NEW reel: flag > queue (uses one) > default. Returns { engines, from }. */
export async function takeEngines(job, flag) {
  if (flag) return { engines: await parseEngines(flag), from: 'flag' };
  const s = await loadEngines();
  const q = s.queue.find((x) => x.left > 0);
  if (q) {
    q.left -= 1; (q.used ||= []).push(job);
    s.queue = s.queue.filter((x) => x.left > 0);
    s.log.push({ at: new Date().toISOString(), job, took: q.engines, left: q.left });
    await save(s);
    return { engines: q.engines, from: `queue (${q.left} more after this)` };
  }
  return { engines: s.default, from: 'default' };
}

/** What `benefic engines` prints. */
export async function enginesStatus() {
  const s = await loadEngines();
  return { default: s.default, queue: s.queue.map((q) => ({ engines: q.engines, left: q.left, used: q.used || [] })), tools: Object.entries(TOOLS).map(([k, what]) => ({ tool: k, on: s.tools[k] !== false, what })), engines: await engineIds(), file: ENGINES_FILE };
}
