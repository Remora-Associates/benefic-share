// M70 readable cue sheet (Joseph's cue_sheet.md: Time | What happens on screen | Sound; roadmap §2k).
//   benefic sound <job> --sheet          one row per graphic EVENT (from gfx/spec.json, never guessed) → sound/cue_sheet.md + .json
//   benefic sound <job> --sheet apply    the sheet (edited by hand: change a Sound name, write "none" to drop a row) → sound/cues.json
// Events → a sound NAME through the style's vocabulary (presets/<style>/sound.json "vocabulary": { event: name }), and each name → a
// library role (assets/sfx/index.json roles) through "names": { name: role }. Defaults = Joseph's small vocabulary.
import path from 'node:path';
import fsp from 'node:fs/promises';
import { ROOT, BeneficError, readJSON, writeJSON, writeFileAtomic, fmtTime, exists } from './util.mjs';

export const VOCAB_DEFAULTS = {
  vocabulary: { 'text-writes': 'UI tick', 'underline': 'thin swish', 'drops-in': 'dull click', 'success': 'UI confirm', 'big-entrance': 'sci-fi whoosh', 'money': 'cash register', 'line-links': 'line swish', 'pop': 'dull pop', 'email': 'notification', 'select': 'UI tick', 'swap': 'thin swish', 'section-move': 'line swish', 'scene-change': 'sci-fi whoosh' },
  names: { 'UI tick': 'click', 'thin swish': 'swish', 'dull click': 'click', 'UI confirm': 'ding', 'sci-fi whoosh': 'whoosh', 'cash register': 'money', 'line swish': 'swish', 'dull pop': 'pop', 'notification': 'notify', 'typing': 'typing', 'none': null },
  minGap: 0.12,   // two hits closer than this: keep the first
};
const pDir = (job) => path.join(ROOT, 'projects', job);
const r2 = (x) => +(+x).toFixed(2);

/** Pure: graphic events from the spec (absolute seconds). */
export function graphicEvents(spec) {
  const ev = [];
  const add = (t, event, what, g) => ev.push({ t: r2(t), event, what, g: g.id });
  for (const g of spec.graphics || []) {
    const S = g.params?.scene;
    if (g.template === 'teardown' && S) {
      for (const [i, s] of (S.shots || []).entries()) { if (i === 0 && (s.enter || 'cut') === 'cut') continue; add(g.on + (+s.at || 0), ['circle', 'push', 'fly'].includes(s.enter) ? 'big-entrance' : 'swap', ({ fly: 'first screen flies in', circle: 'circle flip to the next design', push: 'next screen pushes up', fade: 'crossfade to the next version' }[s.enter] || 'cut to the next screen'), g);
        for (const o of s.ops || []) add(g.on + (+o.at || 0), o.op === 'move' ? 'section-move' : o.op === 'remove' ? 'swap' : o.op === 'build' ? 'pop' : 'swap', `${o.op} ${o.id || (o.ids || o.keep || []).join(', ')}`, g); }
      for (const E of S.elements || []) {
        const at = g.on + (+E.at || (E.path ? +E.path[0]?.at || 0 : 0));
        if (E.kind === 'type') add(at, 'text-writes', `"${String(E.text).slice(0, 30)}" types in`, g);
        else if (E.kind === 'select') add(at, 'select', 'selection box lands', g);
        else if (E.kind === 'spotlight') add(at, 'underline', 'spotlight dims the rest', g);
        else if (E.kind === 'paste') add(at, E.enter === 'fade' ? 'pop' : 'drops-in', `${path.basename(String(E.image || 'piece'))} ${E.enter === 'fade' ? 'fades in' : 'slides in'}`, g);
      }
      continue;
    }
    if (g.template === 'teardown-end') { add(g.on, 'big-entrance', 'before / after slide in', g); add(g.on + 0.75, 'success', 'AFTER label pops', g); continue; }
    if (g.template === 'kw-scene' && S) {
      for (const T of S.titles || (S.title ? [S.title] : [])) add(g.on + (+T.at || 0), 'text-writes', 'title types on', g);
      for (const E of S.elements || []) {
        const at = g.on + (+E.at || 0), txt = String(E.text || E.label || E.kind);
        if (E.kind === 'line') add(at, 'line-links', `line ${E.from}→${E.to}`, g);
        else if (E.kind === 'counter') add(at, /[$£€]/.test(txt) ? 'money' : 'pop', `counter ${txt}`, g);
        else if (['box', 'doc', 'text'].includes(E.kind)) add(at, 'text-writes', `${E.kind} "${txt.slice(0, 26)}"`, g);
        else if (E.kind === 'pulse') add(at, 'success', 'pulse', g);
        else add(at, 'pop', `${E.kind} "${txt.slice(0, 26)}"`, g);
      }
      for (const k of S.camera || []) if (k.move === 'whip') add(g.on + (+k.at || 0), 'scene-change', 'camera whip', g);
      continue;
    }
    add(g.on, g.panel ? 'big-entrance' : 'pop', `${g.id} ${g.template} enters`, g);   // any other template: its entrance
    for (const it of (g.items || []).slice(1)) add(g.on + (+it.t || 0), 'pop', `"${String(it.text).slice(0, 26)}" lands`, g);
  }
  return ev.sort((a, b) => a.t - b.t);
}

async function vocab(job) {
  const project = await readJSON(path.join(pDir(job), 'project.json')), st = (await readJSON(path.join(ROOT, 'presets', project?.preset || 'default', 'sound.json'))) || {};
  return { vocabulary: { ...VOCAB_DEFAULTS.vocabulary, ...(st.vocabulary || {}) }, names: { ...VOCAB_DEFAULTS.names, ...(st.names || {}) }, minGap: st.vocabularyMinGap ?? VOCAB_DEFAULTS.minGap, style: project?.preset || 'default' };
}

export async function writeSheet(job) {
  const spec = await readJSON(path.join(pDir(job), 'gfx', 'spec.json'));
  if (!spec?.graphics) throw new BeneficError(`No graphics spec for ${job}`, `Run benefic gfx ${job} first`);
  const V = await vocab(job), rows = [];
  let last = -1;
  for (const e of graphicEvents(spec)) {
    if (e.t - last < V.minGap) continue;
    const name = V.vocabulary[e.event] || 'dull pop'; last = e.t;
    rows.push({ id: `Q${String(rows.length + 1).padStart(2, '0')}`, t: e.t, what: e.what, event: e.event, sound: name, role: V.names[name] ?? null, g: e.g });
  }
  const dir = path.join(pDir(job), 'sound'); await fsp.mkdir(dir, { recursive: true });
  await writeJSON(path.join(dir, 'cue_sheet.json'), { job, style: V.style, made: new Date().toISOString(), rows });
  const md = [`# Cue sheet: ${job}`, '', `One row per thing that happens on screen (from gfx/spec.json). Edit the **Sound** column (a name from the vocabulary below, or \`none\`), then \`benefic sound ${job} --sheet apply\`.`, '',
    '| # | Time | What happens on screen | Sound |', '|---|---|---|---|', ...rows.map((r) => `| ${r.id} | ${fmtTime(r.t)} | ${r.what.replace(/\|/g, '/')} | ${r.sound} |`), '',
    `Vocabulary (style ${V.style}): ${Object.entries(V.names).filter(([, v]) => v).map(([k, v]) => `${k} = ${v}`).join(' · ')}`, ''];
  await writeFileAtomic(path.join(dir, 'cue_sheet.md'), md.join('\n'));
  return { job, rows: rows.length, file: path.join(dir, 'cue_sheet.md') };
}

/** The sheet (md, as edited) → sound/cues.json: one cue per row with a sound; hand-made cues already there are kept. */
export async function applySheet(job) {
  const dir = path.join(pDir(job), 'sound'), J = await readJSON(path.join(dir, 'cue_sheet.json'));
  if (!J) throw new BeneficError(`No cue sheet for ${job}`, `benefic sound ${job} --sheet`);
  const V = await vocab(job), mdTxt = exists(path.join(dir, 'cue_sheet.md')) ? await fsp.readFile(path.join(dir, 'cue_sheet.md'), 'utf8') : '';
  const edited = Object.fromEntries([...mdTxt.matchAll(/^\|\s*(Q\d+)\s*\|[^|]*\|[^|]*\|\s*([^|]+?)\s*\|\s*$/gm)].map((m) => [m[1], m[2]]));
  const unknown = [];
  const cues = [];
  for (const r of J.rows) {
    const name = edited[r.id] ?? r.sound;
    if (/^none$/i.test(name)) continue;
    if (!(name in V.names)) { unknown.push(`${r.id} "${name}"`); continue; }
    const role = V.names[name]; if (!role) continue;
    cues.push({ id: `Q${String(cues.length + 1).padStart(2, '0')}`, t: r.t, role, why: `cue sheet ${r.id}: ${r.what} (${name})`, file: null, trimDb: 0, sheet: true });
  }
  const old = (await readJSON(path.join(dir, 'cues.json'))) || {}, mine = (old.cues || []).filter((c) => !c.auto && !c.sheet);
  const spec = await readJSON(path.join(pDir(job), 'gfx', 'spec.json')), { gfxKey } = await import('./sound.mjs');
  await writeJSON(path.join(dir, 'cues.json'), { ...old, _about: 'M70: cues from the cue sheet (sound/cue_sheet.md) + your own hand-made cues', fromSheet: true, sheetKey: spec ? gfxKey(spec) : null, cues: [...cues, ...mine.map((c, i) => ({ ...c, id: `H${String(i + 1).padStart(2, '0')}` }))] });
  return { job, cues: cues.length, kept: mine.length, unknown };
}
