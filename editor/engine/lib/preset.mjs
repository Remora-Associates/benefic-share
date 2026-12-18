// M12 presets: a style is a folder presets/<style>/ that changes only what it needs.
//   preset.json  { name, label, extends: "default", format, about, source, status, notReproduced: [] }
//   design.json (tokens + "captions"), beatmap.json, grade.json, sound.json, audio.json, export.json, templates/*.js, STYLE.md
// A job picks its style in project.json "preset" (benefic preset <job> <style>). Every stage reads its settings as:
//   engine defaults ← presets/default/<stage>.json ← profile.json "<stage>" ← the style chain (base first) ← the job's own file
// so the user's brand (profile) applies everywhere, a style chosen for a job beats it, and the job's own edits beat both.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, BeneficError, readJSON, writeJSON, exists } from './util.mjs';
import { projectDir, loadProject, saveProject } from './project.mjs';
import { MIX_PARTS } from '../gfx/styles-core.js';
import { kitLayer } from './brand.mjs';
import { CAPTION_LOOKS } from './captions.mjs';

export const PRESET_DIR = path.join(ROOT, 'presets');
export const STAGE_FILES = ['design', 'beatmap', 'grade', 'sound', 'audio', 'export', 'moves', 'audit'];   // moves: M30 camera rules
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** Deep merge: objects merge key by key, everything else (arrays included) is replaced. */
export function deepMerge(a, b) {
  if (!isObj(b)) return b === undefined ? a : b;
  const o = isObj(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b)) { if (k.startsWith('_')) continue; o[k] = isObj(v) && isObj(o[k]) ? deepMerge(o[k], v) : v; }
  return o;
}
const strip = (o) => { if (!isObj(o)) return {}; const { _about, _source, _measured, ...r } = o; void _about; void _source; void _measured; return r; };

/** The style a job uses ("default" when none). Accepts a project dir or nothing. */
export function presetOf(pDir) {
  if (!pDir) return 'default';
  try { return JSON.parse(fs.readFileSync(path.join(pDir, 'project.json'), 'utf8')).preset || 'default'; } catch { return 'default'; }
}
/** M28: the parts this job borrows from other styles (project.json "mix"). */
export function mixOf(pDir) {
  if (!pDir) return {};
  try { return JSON.parse(fs.readFileSync(path.join(pDir, 'project.json'), 'utf8')).mix || {}; } catch { return {}; }
}
/** The chain of style folders, base first, ending with the style itself (never includes "default"). */
export function presetChain(name) {
  const chain = []; let cur = name; const seen = new Set();
  while (cur && cur !== 'default') {
    if (seen.has(cur)) throw new BeneficError(`Preset "${name}" extends itself (loop at ${cur})`, `Fix "extends" in presets/${cur}/preset.json`);
    seen.add(cur);
    const dir = path.join(PRESET_DIR, cur);
    if (!exists(dir)) throw new BeneficError(`Preset "${cur}" not found`, `See: benefic preset  (list), or make one: benefic style ${cur} --from <url|file>`);
    chain.unshift(cur);
    let man = {}; try { man = JSON.parse(fs.readFileSync(path.join(dir, 'preset.json'), 'utf8')); } catch { /* no manifest = extends default */ }
    cur = man.extends || 'default';
  }
  return chain;
}

/**
 * Settings for one stage. `defaults` = the engine's built-in values; `job` = the job's own override object (or null).
 * Writes presets/default/<stage>.json from the defaults the first time (with `about`), as the stages always did.
 */
export async function stageSettings(stage, { pDir = null, defaults = {}, about = '', job = null, preset = null } = {}) {
  const base = path.join(PRESET_DIR, 'default', `${stage}.json`);
  if (!exists(base) && Object.keys(defaults).length) await writeJSON(base, { _about: about, ...defaults });
  let s = deepMerge(defaults, strip(await readJSON(base)));
  s = deepMerge(s, strip((await readJSON(path.join(ROOT, 'profile.json')))?.[stage]));
  for (const p of presetChain(preset || presetOf(pDir))) s = deepMerge(s, strip(await readJSON(path.join(PRESET_DIR, p, `${stage}.json`))));
  // M28 mixing: parts borrowed from another style (project.json "mix": { captions: "<style>", ... }) go on top of the style
  for (const [part, from] of Object.entries(preset ? {} : mixOf(pDir))) {
    const P = MIX_PARTS[part]; if (!P || P.stage !== stage) continue;
    let lent = {};
    for (const p of presetChain(from)) lent = deepMerge(lent, strip(await readJSON(path.join(PRESET_DIR, p, `${stage}.json`))));
    if (P.keys) lent = Object.fromEntries(P.keys.filter((k) => k in lent).map((k) => [k, lent[k]]));
    for (const k of Object.keys(lent)) s[k] = isObj(lent[k]) && isObj(s[k]) && !P.keys ? deepMerge(s[k], lent[k]) : lent[k];
  }
  // M25: a client brand kit on this job (project.json "kit") goes over the style: the client's colours and fonts win here only
  const kit = preset ? null : kitLayer(pDir);
  if (kit?.[stage]) s = deepMerge(s, strip(kit[stage]));
  if (job) s = deepMerge(s, strip(job));
  if (stage === 'design') {   // M25: font files add up across layers (a brand font must not knock out a style's own font files)
    const seen = new Set(), all = [];
    const layers = [defaults, strip(await readJSON(base)), strip((await readJSON(path.join(ROOT, 'profile.json')))?.design), kit?.design, s];
    for (const L of layers) for (const f of L?.fontFiles || []) if (f?.file && !seen.has(f.file)) { seen.add(f.file); all.push(f); }
    for (const p of presetChain(preset || presetOf(pDir))) for (const f of strip(await readJSON(path.join(PRESET_DIR, p, 'design.json'))).fontFiles || []) if (f?.file && !seen.has(f.file)) { seen.add(f.file); all.push(f); }
    if (all.length) s.fontFiles = all;
  }
  return s;
}

/** Where a preset's custom graphic templates live (first match up the chain wins). */
export function presetTemplate(pDir, file) {
  for (const p of [...presetChain(presetOf(pDir)).reverse(), 'default']) { const f = path.join(PRESET_DIR, p, 'templates', file); if (exists(f)) return f; }   // M16: the base layer too (imported hf-* blocks live there)
  return null;
}

export async function listPresets() {
  const out = [];
  for (const d of (await fsp.readdir(PRESET_DIR, { withFileTypes: true })).filter((x) => x.isDirectory())) {
    const man = (await readJSON(path.join(PRESET_DIR, d.name, 'preset.json'))) || {};
    const files = STAGE_FILES.filter((f) => exists(path.join(PRESET_DIR, d.name, `${f}.json`)));
    out.push({ name: d.name, label: man.label || d.name, extends: d.name === 'default' ? null : man.extends || 'default', format: man.format || 'any', status: d.name === 'default' ? 'base' : man.status || 'draft', source: man.source?.kind || (d.name === 'default' ? 'built-in' : 'manual'), about: man.about || '', files, style: exists(path.join(PRESET_DIR, d.name, 'STYLE.md')) });
  }
  return out.sort((a, b) => (a.name === 'default' ? -1 : b.name === 'default' ? 1 : a.name.localeCompare(b.name)));
}

/** Stages whose output depends on the preset, in pipeline order (what a preset switch makes stale). */
const PRESET_STAGES = ['audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export'];
/** Pick a job's style. Marks the done stages after the cut stale (their settings changed). */
export async function setPreset(job, name, { mix } = {}) {
  presetChain(name);   // throws when missing
  await presetCheck(name, { throwOnError: true });
  const project = await loadProject(job);
  const was = project.preset || 'default';
  if (name === 'default') delete project.preset; else project.preset = name;
  // M28: parts borrowed from other styles (undefined = keep what the job had; {} = none)
  const mixWas = JSON.stringify(project.mix || {});
  if (mix !== undefined) { if (Object.keys(mix).length) project.mix = mix; else delete project.mix; }
  const changed = was !== name || JSON.stringify(project.mix || {}) !== mixWas;
  const stale = [];
  if (changed) for (const k of PRESET_STAGES) if (['done', 'approved'].includes(project.stages[k]?.status)) { project.stages[k].status = 'stale'; project.stages[k].note = `style changed ${was} → ${name}${project.mix ? ` + ${Object.entries(project.mix).map(([p, f]) => `${p} from ${f}`).join(', ')}` : ''}`; stale.push(k); }
  // job files that only held a copy of the old style's numbers would hide the new style: set them aside
  const parked = [];
  if (was !== name) for (const rel of ['grade/grade.json', 'sound/sound.json']) {
    const f = path.join(projectDir(job), rel);
    if (!exists(f)) continue;
    const { _about, ...own } = (await readJSON(f)) || {}; void _about;
    if (!Object.keys(own).length) continue;
    let to = f.replace(/\.json$/, `.before-${name}.json`);   // BE1 low: Aâ†’Bâ†’Aâ†’B overwrote the first parked file: never replace one
    for (let k = 2; exists(to); k++) to = f.replace(/\.json$/, `.before-${name}-${k}.json`);
    await fsp.rename(f, to); parked.push(path.relative(projectDir(job), to).split(path.sep).join('/'));
  }
  await saveProject(project);
  return { job, preset: name, was, mix: project.mix || {}, stale, parked };
}

/** Validate a preset against what the engine can do: tokens parse, fonts exist, looks/roles are real. */
export async function presetCheck(name, { throwOnError = false } = {}) {
  const errors = [], warnings = [];
  const chain = name === 'default' ? [] : presetChain(name);
  const D = await stageSettings('design', { preset: name });
  const hex = /^#[0-9a-f]{6}$/i;
  for (const [k, v] of Object.entries(D.colors || {})) if (!hex.test(v)) errors.push(`design.colors.${k} = "${v}" is not #RRGGBB`);
  const fontDir = path.join(ROOT, 'assets', 'fonts');
  const families = new Set((D.fontFiles || []).map((f) => f.family));
  for (const f of D.fontFiles || []) if (!exists(path.join(fontDir, f.file))) errors.push(`font file assets/fonts/${f.file} is missing (${f.family})`);
  for (const [k, f] of Object.entries(D.fonts || {})) if (!families.has(f.family)) warnings.push(`design.fonts.${k} "${f.family}" has no font file: the browser falls back to ${f.fallback || 'sans-serif'}`);
  const cap = D.captions || {};
  if (cap.look && !CAPTION_LOOKS.includes(cap.look)) errors.push(`captions.look "${cap.look}" is not one of ${CAPTION_LOOKS.join(' | ')}`);
  if (cap.position && !['auto', 'lower', 'center', 'upper', 'chin', 'hair'].includes(cap.position)) errors.push(`captions.position "${cap.position}" is not auto | lower | center | upper | chin | hair`);   // M31: chin (M30) is a real position
  if (cap.emphStyle && !['color', 'serif', 'big', 'serif-big'].includes(cap.emphStyle)) errors.push(`captions.emphStyle "${cap.emphStyle}" is not color | serif | big | serif-big`);
  for (const k of ['ink', 'accent', 'accent2', 'stroke']) if (D.colors && !D.colors[k]) errors.push(`design.colors.${k} is missing (the templates use it)`);
  const G = await stageSettings('grade', { preset: name });
  const { LOOKS } = await import('../gfx/lut-core.js').catch(() => ({ LOOKS: null }));
  if (LOOKS && G.look && G.look !== 'none' && !String(G.look).startsWith('file:') && !LOOKS[G.look]) errors.push(`grade.look "${G.look}" is not a built-in look`);
  if (String(G.look || '').startsWith('file:') && !exists(path.join(ROOT, 'assets', 'luts', G.look.slice(5)))) errors.push(`grade LUT assets/luts/${G.look.slice(5)} is missing`);
  const S = await stageSettings('sound', { preset: name });
  try {
    const { sfxIndex } = await import('./sfxlib.mjs');
    const roles = new Set((await sfxIndex()).map((f) => f.role));
    const used = [...Object.values(S.sfx?.landing || {}), ...Object.values(S.sfx?.steps || {}), ...Object.values(S.sfx?.fullscreen || {}), ...(S.sfx?.keywords || []).map((k) => k.role)];
    for (const r of new Set(used)) if (r && !roles.has(r)) errors.push(`sound role "${r}" has no sound in the library (benefic sound --roles)`);
  } catch { warnings.push('SFX library not indexed; roles not checked'); }
  for (const p of chain) { const man = await readJSON(path.join(PRESET_DIR, p, 'preset.json')); if (!man) warnings.push(`presets/${p}/preset.json missing (assumed: extends default)`); }
  if (name !== 'default' && !exists(path.join(PRESET_DIR, name, 'STYLE.md'))) warnings.push(`presets/${name}/STYLE.md missing (what the style is, in words)`);
  if (throwOnError && errors.length) throw new BeneficError(`Preset "${name}" has ${errors.length} problem(s): ${errors.join('; ')}`, `Fix presets/${name}/*.json, then: benefic preset --check ${name}`);
  return { name, chain: ['default', ...chain], pass: !errors.length, errors, warnings, design: { colors: D.colors, fonts: D.fonts, captions: D.captions }, grade: G };
}

export { projectDir };
