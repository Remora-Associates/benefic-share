// K8 + K11 (kallaway round 2, 2026-12-17): scene recipes expanded at the graphics stage, and the scene QA rules.
// - expandRecipes(pDir, graphics): a kw-scene graphic whose gfx.json params carry "recipe" (a name or { name, ...args }) gets its
//   params.scene built by the style's presets/<style>/recipes/index.mjs from the beat's own words. A kw-scene PANEL with neither
//   "scene" nor "recipe" gets one picked from its words (never the previous panel's), when the style has recipes and its audit.json
//   "scenes" says autoRecipe (default on): the style never falls back to the K3 auto layout. params.recipeName / params.sceneFrom
//   ("scene" | "recipe" | "picked" | "auto") record what happened.
// - sceneRules(spec, R, motionRows): the K11 audit rules (audit.json "scenes"; benefic audit / benefic qa):
//     E kw-auto        a panel drawn by the auto layout (no scene, no recipe)
//     E kw-camera      a panel over cameraOver s (4) with fewer than cameraMin (1) camera moves in its scene
//     E kw-same        two panels in a row with the same recipe
//     E kw-elements    fewer than elementsFail (2) named things on a panel;  W outside elements [3, 10]
//     E kw-events      measured (M47 on the rendered layer) scene events / min under eventsFail (18);  W outside eventsTarget [22, 30]
//     W kw-overshoot   an entrance / ease that overshoots (pop = back ease, popOver, bounceHard, crashIn): K7 saw none
//   The events band is K7's (13 standard reels, median 24.4, p25-p75 18.3-27.3), which supersedes BUILD-PLAN's first guess of 25-35.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRESET_DIR, presetOf, presetChain, stageSettings } from './preset.mjs';

export const SCENE_RULES = { on: false, autoRecipe: true, eventsFail: 18, eventsTarget: [22, 30], cameraOver: 4, cameraMin: 1, elements: [3, 10], elementsFail: 2, sameRecipe: true, noAuto: true, noOvershoot: true };
const DECOR = new Set(['line', 'pulse', 'halo', 'arrow', 'particles', 'lens', 'scanner', 'site']);
const OVERSHOOT = new Set(['popOver', 'bounceHard', 'crashIn', 'back']);

async function recipeModule(pDir) {
  for (const p of presetChain(presetOf(pDir)).reverse()) {
    const f = path.join(PRESET_DIR, p, 'recipes', 'index.mjs');
    if (fs.existsSync(f)) return import(pathToFileURL(f).href + `?v=${fs.statSync(f).mtimeMs}`);
  }
  return null;
}

/** Expand recipes in place (graphics + their altSpecs), in time order so a picked recipe never repeats the previous panel's. */
export async function expandRecipes(pDir, graphics) {
  const M = await recipeModule(pDir), R = { ...SCENE_RULES, ...((await stageSettings('audit', { pDir, defaults: {} })).scenes || {}) };
  const out = [];
  let prev = null;
  for (const g of [...graphics].sort((a, b) => a.on - b.on)) {
    for (const x of [g, ...Object.values(g.altSpecs || {})]) {
      if (x.template !== 'kw-scene') continue;
      const P = x.params || (x.params = {});
      const beat = { items: x.items, dur: x.dur, said: x.said, title: x.title };
      if (P.scene && typeof P.scene === 'object') { P.sceneFrom = 'scene'; P.recipeName = P.scene._recipe || P.recipeName || null; }
      else if (P.recipe && M) { P.scene = M.expand(P.recipe, beat); P.recipeName = P.scene._recipe; P.sceneFrom = 'recipe'; }
      else if (M && R.autoRecipe !== false && (x.panel || x.layout === 'full')) { const name = M.pick(beat, prev ? [prev] : []); P.scene = M.expand({ name, ...(P.theme ? { theme: P.theme } : {}) }, beat); P.recipeName = name; P.sceneFrom = 'picked'; }
      else P.sceneFrom = 'auto';
      if (x === g) { out.push({ id: g.id, recipe: P.recipeName || null, from: P.sceneFrom }); if (g.panel || g.layout === 'full') prev = P.recipeName || prev; }
    }
  }
  return out;
}

/** Named things on a panel: elements minus decoration, plus the parts a compound element shows one by one (rows, stages, bars,
 *  tags, grid waves, calendar fills, a chart's label / value / badge, a pop-up's headline / field / button). */
const PARTS = {
  list: (e) => (e.items || []).length, funnel: (e) => (e.stages || []).length, bars: (e) => (e.bars || []).length,
  email: (e) => 1 + (e.tags || []).length + (e.highlight ? 1 : 0), phone: (e) => 1 + (e.screen?.rows || []).length + (e.counter ? 1 : 0),
  grid: (e) => 1 + (Array.isArray(e.counts) ? e.counts.length - 1 : 0) + (e.flood ? 1 : 0), calendar: (e) => 1 + (e.fills || []).length,
  chart: (e) => 2 + (e.label ? 1 : 0) + (e.badge ? 1 : 0), popup: () => 3, coupon: (e) => 2 + (e.stamp ? 1 : 0), abtest: () => 4,
  meter: (e) => 1 + (e.label ? 1 : 0), crowdfill: (e) => 2 + (e.label ? 1 : 0), ring: (e) => 1 + (e.center ? 1 : 0), inbox: (e) => 1 + (e.rows || []).length,
};
export function elementCount(scene) {
  let n = 0;
  for (const e of scene?.elements || []) if (!DECOR.has(e.kind)) n += PARTS[e.kind] ? PARTS[e.kind](e) : 1;
  return n;
}
/** Camera moves in a scene: keyframes that move (not cuts), plus a tilt-in settle. */
export function cameraMoves(scene) {
  const k = (scene?.camera || []).filter((c) => (c.move || 'ease') !== 'cut').length;
  return k + (scene?.tiltIn ? 1 : 0);
}

/** Planned scene events a minute: every timed landing in the scene (elements, parts, lines, camera moves, fills, stamps...),
 *  merged when closer than 0.3 s (the M47 meter's spacing). The meter reads continuous motion (a turning ring) as no event, so
 *  this is the second route when the measured count is low. */
export function plannedEvents(scene, dur) {
  const ts = [];
  const add = (x) => { if (Number.isFinite(+x)) ts.push(+x); };
  for (const e of scene?.elements || []) {
    add(e.at); for (const k of ['countAt', 'centerAt', 'fillAt', 'drawAt', 'winAt', 'redAt', 'flashAt', 'reveal', 'shine', 'strike', 'tapAt', 'openAt', 'loop']) add(e[k]);
    for (const x of [...(e.items || []), ...(e.stages || []), ...(e.bars || []), ...(e.tags || []), ...(e.fills || []), ...(e.screen?.rows || [])]) add(x?.at);
    for (const x of [].concat(e.countAt || [])) add(x); if (e.flood) add(e.flood.at); if (e.stamp) add(e.stamp.at); if (e.highlight) add(e.highlight.at); if (e.badge) add(e.badge.at); if (e.active) add(e.active.at);
    if (e.screen) { add(e.screen.tapAt); add(e.screen.openAt); add(e.screen.scrollAt); } if (e.a) add(e.a.at); if (e.b) add(e.b.at);
  }
  for (const c of scene?.camera || []) if ((c.move || 'ease') !== 'cut') add(c.at);
  const s = ts.filter((x) => x >= 0 && x <= dur).sort((a, b) => a - b); let n = 0, last = -9;
  for (const x of s) if (x - last >= 0.3) { n++; last = x; }
  return dur > 0 ? Math.round((n / dur) * 600) / 10 : 0;
}

/** K11 rules over gfx/spec.json. motionRows: motionGates().rows (measured events/min per rendered layer), or null. */
export function sceneRules(spec, R0 = {}, motionRows = null) {
  const R = { ...SCENE_RULES, ...R0 }, errors = [], warnings = [], rows = [];
  const E = (check, msg, at) => errors.push({ check, msg, at }), W = (check, msg, at) => warnings.push({ check, msg, at });
  const panels = (spec?.graphics || []).filter((g) => g.template === 'kw-scene' && (g.panel || g.layout === 'full')).sort((a, b) => a.on - b.on);
  const mrow = new Map((motionRows || []).map((r) => [r.id, r]));
  let prev = null;
  for (const g of panels) {
    const P = g.params || {}, S = P.scene && typeof P.scene === 'object' ? P.scene : null, at = +(+g.on).toFixed(2), dur = +g.dur || 0;
    const from = P.sceneFrom || (S ? 'scene' : P.recipe ? 'recipe' : 'auto'), recipe = P.recipeName || S?._recipe || null;
    const cams = S ? cameraMoves(S) : 0, els = S ? elementCount(S) : 0, m = mrow.get(g.id), ev = m ? m.eventsPerMin : null, pe = S ? plannedEvents(S, dur) : 0;
    rows.push({ id: g.id, on: at, dur, from, recipe, cameraMoves: cams, elements: els, eventsPerMin: ev, plannedPerMin: pe });
    if (R.noAuto && from === 'auto') E('kw-auto', `${g.id}: drawn by the auto layout (no scene, no recipe): give it a recipe in gfx.json (params.recipe), the style never uses auto layout`, at);
    if (S && dur > R.cameraOver && cams < R.cameraMin) E('kw-camera', `${g.id}: ${dur.toFixed(1)} s panel with ${cams} camera move${cams === 1 ? '' : 's'} (at least ${R.cameraMin} per panel over ${R.cameraOver} s: a push-in on the word, a whip or a pull-back)`, at);
    if (R.sameRecipe && recipe && prev && prev.recipe === recipe) E('kw-same', `${g.id}: the same recipe as the panel before it (${prev.id}, "${recipe}"): pick another for one of them`, at);
    if (S) {
      if (els < R.elementsFail) E('kw-elements', `${g.id}: ${els} named thing${els === 1 ? '' : 's'} on the panel (a slide, not a scene): K7 panels carry a title + 3-6 elements`, at);
      else if (els < R.elements[0] || els > R.elements[1]) W('kw-elements', `${g.id}: ${els} named things on the panel (band ${R.elements[0]}-${R.elements[1]}; K7: title + 3-6 elements, grids count once)`, at);
      if (R.noOvershoot) {
        const enter = S.enter, bad = (S.elements || []).filter((e) => !DECOR.has(e.kind) && (OVERSHOOT.has(e.ease) || ((e.enter || enter || 'pop') === 'pop' && !['phone'].includes(e.kind) && e.kind !== 'pulse')));
        if (bad.length) W('kw-overshoot', `${g.id}: ${bad.length} element(s) enter with an overshoot (${[...new Set(bad.map((e) => e.ease && OVERSHOOT.has(e.ease) ? e.ease : 'pop'))].join(', ')}): K7 saw no overshoot in any burst; use "enter": "snap" (or the scene's "enter")`, at);
      }
    }
    if (ev != null) {
      if (ev < R.eventsFail && pe >= R.eventsFail) W('kw-events', `${g.id}: the meter reads ${ev} scene events a minute but the scene plans ${pe} (its motion is continuous, which the meter counts as one event): look at it`, at);
      else if (ev < R.eventsFail) E('kw-events', `${g.id}: ${ev} scene events a minute measured on the rendered panel (FAIL under ${R.eventsFail}; K7 median 24.4, target ${R.eventsTarget.join('-')}): land something every 1-2.5 s`, at);
      else if (ev < R.eventsTarget[0] || ev > R.eventsTarget[1]) W('kw-events', `${g.id}: ${ev} scene events a minute (target ${R.eventsTarget.join('-')}, K7 median 24.4)`, at);
    }
    prev = { id: g.id, recipe };
  }
  const unmeasured = rows.filter((r) => r.eventsPerMin == null).map((r) => r.id);
  return { on: true, rows, errors, warnings, unmeasured };
}

export function formatScenes(r) {
  const L = [`Scenes (K11): ${r.rows.length} kw-scene panel(s), ${r.errors.length} error(s), ${r.warnings.length} warning(s)${r.unmeasured.length ? `; events not measured for ${r.unmeasured.length} (render the graphics)` : ''}`];
  for (const x of r.rows) L.push(`  ${x.id} ${x.on.toFixed(2)} s ${x.dur.toFixed(1)} s: ${x.recipe || '-'} (${x.from}), ${x.elements} things, camera ${x.cameraMoves}${x.eventsPerMin != null ? `, ${x.eventsPerMin} events/min measured` : ''}, ${x.plannedPerMin} planned`);
  return L.join('\n');
}

/** For benefic audit / qa: the rules on a job (motion rows come from the M48 readout when the layers are rendered). */
export async function sceneRulesJob(job, pDir, { motion = null } = {}) {
  const S = await stageSettings('audit', { pDir, defaults: {} });
  const R = { ...SCENE_RULES, ...(S.scenes || {}) };
  if (!R.on) return null;
  const f = path.join(pDir, 'gfx', 'spec.json');
  if (!fs.existsSync(f)) return { on: true, rows: [], errors: [], warnings: [{ check: 'kw-scenes', msg: 'no gfx/spec.json yet: build the graphics, then audit again' }], unmeasured: [] };
  const spec = JSON.parse(fs.readFileSync(f, 'utf8'));
  let rows = motion?.rows || null;
  if (!rows) { try { rows = (await (await import('./motion.mjs')).motionGates(job)).rows; } catch { rows = null; } }
  return sceneRules(spec, R, rows);
}
