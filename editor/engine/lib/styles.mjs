// M28: the styles gallery: every whole-edit style (Benefic presets + motus styles) as one catalog with its card
// (presets/<style>/preset.json "card"), its 8 s sample on your own footage (made by `benefic library`), and a
// recommendation per job (projects/<job>/suggest.json: the engine's draft from the first minute of the transcript,
// which Claude can replace with its own pick and reason). Mixing: a job takes one style and borrows parts of another
// (project.json "mix": { captions: "<style>", colour: "<style>" ... }) as far as that style's card "lends" them.
import path from 'node:path';
import fsp from 'node:fs/promises';
import { ROOT, readJSON, writeJSON, exists, BeneficError } from './util.mjs';
import { projectDir } from './project.mjs';
import { STYLE_TAGS, pickStyles, MIX_PARTS } from '../gfx/styles-core.js';

/** motus styles are vendored (not edited), so their cards live here. */
const MOTUS_CARDS = {
  'editorial-proof': { tags: ['proof', 'news', 'list', 'data', 'tool', 'short'] },
  'ember-brief': { tags: ['news', 'tool', 'energetic', 'short'] },
  'night-class': { tags: ['teaching', 'list', 'calm', 'short'] },
  'open-canvas': { tags: ['tool', 'tutorial', 'screen', 'short'] },
  'prop-room': { tags: ['tool', 'tutorial', 'energetic', 'short'] },
  'ribbon-depth': { tags: ['premium', 'personal', 'coaching', 'lifestyle', 'short'] },
  seamline: { tags: ['news', 'product', 'energetic', 'short'], needs: { inputs: "the product's own launch footage for the top half" } },
};

/** The whole catalog, in gallery order: your own styles first, then Benefic + the pack looks, then motus. */
export async function styleCatalog() {
  const { listPresets } = await import('./preset.mjs');
  const { motusStyles } = await import('./motus.mjs');
  const lib = (await readJSON(path.join(ROOT, 'assets', 'library', 'library.json'))) || { items: [] };
  const sample = (id) => { const it = lib.items.find((x) => x.id === id); return it ? { still: it.preview?.still ? `/library/${it.preview.still}` : null, loop: it.preview?.loop ? `/library/${it.preview.loop}` : null, sampleLoop: it.preview?.sample ? `/library/${it.preview.sample}` : null } : {}; };
  const out = [];
  for (const p of await listPresets()) {
    const man = (await readJSON(path.join(ROOT, 'presets', p.name, 'preset.json'))) || {};
    const c = man.card || {};
    const yours = p.source === 'reference' || p.source === 'manual' || p.source === 'job';
    const own = c.preview && typeof c.preview === 'object' ? { still: c.preview.still ? `/presets/${p.name}/preview/${c.preview.still}` : null, loop: c.preview.loop ? `/presets/${p.name}/preview/${c.preview.loop}` : null } : null;   // a style's own sample (a job-made style: a clip of the approved video)
    out.push({ id: p.name, engine: 'benefic', label: p.name === 'default' ? 'Benefic default' : String(p.label).replace(/\s*\(pack\)$/, ''), from: p.name === 'default' ? 'Benefic' : p.name.startsWith('pack-') ? 'Ajené Pinnock' : yours ? 'Your own' : 'Benefic',
      kind: c.kind || (p.format === '16:9' ? 'long' : 'reel'), aspect: c.aspect || p.format || 'any', blurb: c.blurb || p.about, say: c.say || `edit this in ${p.name}`, tags: c.tags || [], cues: c.cues || [],
      needs: c.needs || {}, lends: c.lends || [], mixConflicts: c.mixConflicts || [], settings: c.settings || [], pace: c.pace || 'normal', paceNote: c.paceNote || '', notYet: man.notReproduced || [], status: p.status, yours, generic: p.name === 'default',
      use: p.name === 'default' ? 'benefic edit <job>' : `benefic edit <job> --preset ${p.name}`, ...sample(`preset-${p.name}`), ...(own || {}) });
  }
  for (const s of await motusStyles()) {
    const c = MOTUS_CARDS[s.id] || {};
    out.push({ id: `motus:${s.id}`, engine: 'motus', label: s.name, from: 'motus', kind: 'reel', aspect: '9:16', blurb: s.summary, say: `edit this in the ${s.name} style (motus)`,
      tags: c.tags || [], cues: Array.isArray(s.bestFor) ? s.bestFor : [], needs: { matte: true, ...(c.needs || {}) }, lends: [], mixConflicts: ['a motus style draws the whole frame: it does not mix'],
      settings: [], pace: 'normal', paceNote: '', status: 'vendored', yours: false, use: `benefic edit <job> --motus ${s.id}`, ...sample(`motus-${s.id}`) });
  }
  out.sort((a, b) => (b.yours ? 1 : 0) - (a.yours ? 1 : 0));
  const favs = await favourites();
  for (const s of out) s.fav = favs.includes(s.id);
  return { styles: out, tags: Object.fromEntries(Object.entries(STYLE_TAGS).map(([k, [label]]) => [k, label])), parts: MIX_PARTS };
}

/** Favourite styles (presets/favourites.json { styles: [ids] }): the Styles page shows them in their own section first. */
const FAV_FILE = path.join(ROOT, 'presets', 'favourites.json');
export async function favourites() { const j = await readJSON(FAV_FILE); return Array.isArray(j?.styles) ? j.styles : []; }
export async function setFavourite(id, on = true) {
  if (!id) throw new BeneficError('No style id', 'Pass the style id, e.g. old-books-new-inbox');
  const ids = (await styleCatalog()).styles.map((s) => s.id);
  if (!ids.includes(id)) throw new BeneficError(`No style "${id}"`, 'See: benefic styles');
  const cur = (await favourites()).filter((x) => x !== id && ids.includes(x));
  if (on) cur.push(id);
  await writeJSON(FAV_FILE, { _about: 'Favourite styles (the star on the Studio Styles page).', styles: cur });
  return { id, fav: on, favourites: cur };
}

/** The first `secs` of what was said (cut clock if cut, else the raw transcript). */
async function heardText(job, secs = 60) {
  const d = projectDir(job);
  let words = (await readJSON(path.join(d, 'conform', 'words.json')))?.words;
  if (!words?.length) {
    const wd = path.join(d, 'analysis', 'words');
    const files = exists(wd) ? (await fsp.readdir(wd)).filter((f) => f.endsWith('.json')).sort() : [];
    words = files.length ? (await readJSON(path.join(wd, files[0])))?.words : null;
  }
  if (!words?.length) return null;
  const t0 = words[0].start;
  return words.filter((w) => w.start - t0 <= secs).map((w) => w.text).join(' ');
}

/** The job's shape: the rendered timeline if any, else the raw clip turned by the cut plan's rotate (the user's Sony is often mounted sideways). */
export const formatOf = async (job) => {
  const d = projectDir(job);
  const tl = await readJSON(path.join(d, 'timeline.json'));
  if (tl?.width && tl?.height) return tl.width > tl.height ? '16:9' : '9:16';
  const plan = await readJSON(path.join(d, 'plan', 'cut-plan.json'));
  if (plan?.format) return plan.format;
  const m = await readJSON(path.join(d, 'analysis', 'media.json'));
  const r = m?.assets?.find((a) => a.role === 'raw');
  let w = r?.probe?.video?.width, h = r?.probe?.video?.height;
  const turn = Math.abs(Number(plan?.clips?.[r?.id]?.rotate || 0) + Number(r?.probe?.video?.rotation || 0)) % 180 === 90;
  if (turn) [w, h] = [h, w];
  return w && h ? (w > h ? '16:9' : '9:16') : null;
};

/** The engine's recommendation for a job → projects/<job>/suggest.json (Claude may replace it with recommend()). */
export async function suggestStyles(job) {
  const heard = await heardText(job);
  if (!heard) throw new BeneficError(`"${job}" has no transcript yet`, `Run: benefic transcribe ${job}  (or benefic prep ${job})`);
  const { styles } = await styleCatalog();
  const aspect = await formatOf(job);
  // a style whose footage needs this job can't meet is shown, never auto-recommended (special inputs; B-roll when the job has none)
  const brollDir = path.join(ROOT, 'inbox', job, 'broll');
  const hasBroll = exists(brollDir) && (await fsp.readdir(brollDir)).some((f) => !f.startsWith('.'));
  const fits = styles.map((s) => ({ ...s, pickable: !s.needs?.inputs && (!s.needs?.broll || hasBroll) }));
  const picks = pickStyles(fits, { text: heard, aspect }, 3);
  const doc = { _about: 'M28: style recommendation for this job (the Studio Styles / New edit page shows it). by "engine" = keyword match on the first minute; by "claude" = Claude\'s pick.', by: 'engine', at: new Date().toISOString(), aspect,
    heard: heard.length > 420 ? heard.slice(0, 419) + '…' : heard, picks: picks.slice(0, 2).map((p) => ({ style: p.id, why: p.why.join('; ') || 'closest match' })), runnerUp: picks[2]?.id || null };
  await writeJSON(path.join(projectDir(job), 'suggest.json'), doc);
  return doc;
}

/** Claude's own recommendation (after reading the brief / transcript): two styles and one reason each. */
export async function recommendStyles(job, ids, why = '') {
  const { styles } = await styleCatalog();
  const list = String(ids).split(',').map((s) => s.trim()).filter(Boolean);
  for (const id of list) if (!styles.some((s) => s.id === id)) throw new BeneficError(`No style "${id}"`, 'benefic styles lists them (motus styles are motus:<id>)');
  const old = (await readJSON(path.join(projectDir(job), 'suggest.json'))) || {};
  const whys = String(why).split('|').map((s) => s.trim());
  const doc = { ...old, by: 'claude', at: new Date().toISOString(), picks: list.slice(0, 2).map((style, i) => ({ style, why: whys[i] || whys[0] || '' })) };
  await writeJSON(path.join(projectDir(job), 'suggest.json'), doc);
  return doc;
}

/** Parse "captions=pack-fitted-stacked,colour=soft-ugc" and check every part is lent by that style. */
export async function parseMix(spec, mainStyle) {
  if (!spec || spec === 'none') return {};
  const { styles } = await styleCatalog();
  const mix = {};
  for (const pair of String(spec).split(',').map((s) => s.trim()).filter(Boolean)) {
    const [part, from] = pair.split('=').map((s) => s.trim());
    if (!MIX_PARTS[part]) throw new BeneficError(`"${part}" is not a part a style can lend`, `One of: ${Object.keys(MIX_PARTS).join(', ')} (e.g. --mix captions=pack-fitted-stacked)`);
    const st = styles.find((s) => s.id === from);
    if (!st) throw new BeneficError(`No style "${from}"`, 'benefic styles lists them');
    if (st.engine !== 'benefic') throw new BeneficError(`${from} is a motus style: it draws the whole frame and does not mix`, 'Mix parts of Benefic styles (presets).');
    if (!st.lends.includes(part)) throw new BeneficError(`${from} does not lend its ${MIX_PARTS[part].label}${st.mixConflicts.length ? ` (${st.mixConflicts[0]})` : ''}`, `It lends: ${st.lends.join(', ') || 'nothing'}`);
    if (from === (mainStyle || 'default')) continue;
    mix[part] = from;
  }
  return mix;
}
