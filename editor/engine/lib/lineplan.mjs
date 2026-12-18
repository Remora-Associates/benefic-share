// M68 line-by-line plan (Joseph's planning page, roadmap §2k): one row per spoken line of the cut, with Matthew's note on what
// happens on screen, reference images (pasted screenshots or the style's scene library), "A-roll + text" and "reuse scene from Lxx".
// plan/lineplan.json is the source; the Studio page (#/plan/<job>) edits it; the beat-map step lists it in beatmap-words.md, puts
// each planned line on its draft beats, and the validator CHECKs that every planned line got what it asked for.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, BeneficError, exists, ensureDir, readJSON, writeJSON, writeFileAtomic, fmtTime } from './util.mjs';

const pDir = (job) => path.join(ROOT, 'projects', job);
const planFile = (job) => path.join(pDir(job), 'plan', 'lineplan.json');
const SENT_END = /[.!?]["')\]]?$/;

/** Pure: split cut words into spoken lines (sentence ends, pauses >= 0.45 s, at most 16 words / 6 s a line). */
export function buildLines(words) {
  const ws = (words || []).filter((w) => w.start != null && w.end != null), lines = [];
  let a = 0;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i], nx = ws[i + 1], n = i - a + 1, dur = w.end - ws[a].start;
    const brk = !nx || SENT_END.test(String(w.text).trim()) || nx.start - w.end >= 0.45 || n >= 16 || (dur >= 6 && /[,;:]$/.test(String(w.text).trim()));
    if (brk) { lines.push({ first: ws[a].i ?? a, last: w.i ?? i, t0: +ws[a].start.toFixed(2), t1: +w.end.toFixed(2), text: ws.slice(a, i + 1).map((x) => x.text).join(' ').replace(/\s+([,.!?])/g, '$1') }); a = i + 1; }
  }
  return lines.map((l, k) => ({ id: `L${String(k + 1).padStart(2, '0')}`, ...l }));
}

async function cutWords(job) {
  const W = await readJSON(path.join(pDir(job), 'conform', 'words.json'));
  if (!W?.words?.length) throw new BeneficError(`No cut words for ${job}`, `Run the cut first (benefic cut ${job})`);
  return W.words.map((w, i) => ({ ...w, i: w.i ?? i }));
}

/** The plan: saved notes merged onto the current cut's lines (a note follows its line by id, else by the most time overlap). */
export async function loadPlan(job, words = null) {
  const ws = words || await cutWords(job), lines = buildLines(ws), saved = (await readJSON(planFile(job))) || { lines: [] };
  const used = new Set();
  for (const l of lines) {
    let s = saved.lines.find((x) => x.id === l.id && x.text === l.text && !used.has(x.id));
    if (!s) { let best = null, ov = 0; for (const x of saved.lines) { if (used.has(x.id)) continue; const o = Math.min(l.t1, x.t1) - Math.max(l.t0, x.t0); if (o > ov) { ov = o; best = x; } } if (best && ov > 0.5 * Math.min(l.t1 - l.t0, best.t1 - best.t0)) s = best; }
    if (s) { used.add(s.id); Object.assign(l, { note: s.note || '', refs: s.refs || [], aroll: !!s.aroll, reuse: s.reuse || null, tag: s.tag || '' }); }
    else Object.assign(l, { note: '', refs: [], aroll: false, reuse: null, tag: '' });
  }
  const lost = saved.lines.filter((x) => !used.has(x.id) && (x.note || x.refs?.length || x.aroll));   // planned lines the recut removed
  const project = await readJSON(path.join(pDir(job), 'project.json'));
  return { job, style: project?.preset || 'default', duration: ws.at(-1)?.end ?? 0, lines, lost, updated: saved.updated || null };
}

async function save(job, P) {
  await ensureDir(path.join(pDir(job), 'plan'));
  const keep = P.lines.map(({ id, t0, t1, text, note, refs, aroll, reuse, tag }) => ({ id, t0, t1, text, note, refs, aroll, reuse, tag }));
  await writeJSON(planFile(job), { job, updated: new Date().toISOString(), lines: keep, lost: P.lost });
  return P;
}

/** Edit one line: { note?, aroll?, reuse?, tag? }. */
export async function setLine(job, id, patch) {
  const P = await loadPlan(job), l = P.lines.find((x) => x.id === id);
  if (!l) throw new BeneficError(`No line ${id} in ${job}`, 'Reload the plan page: the cut may have changed');
  for (const k of ['note', 'aroll', 'reuse', 'tag']) if (k in patch) l[k] = k === 'aroll' ? !!patch[k] : patch[k] == null ? (k === 'reuse' ? null : '') : String(patch[k]).slice(0, 2000);
  return save(job, P);
}

/** Add a reference to a line: a pasted / dropped image (data URL) saved into plan/refs/, or a scene from the style's library. */
export async function addRef(job, id, { dataUrl = null, scene = null, name = '' } = {}) {
  const P = await loadPlan(job), l = P.lines.find((x) => x.id === id);
  if (!l) throw new BeneficError(`No line ${id} in ${job}`, 'Reload the plan page');
  if (scene) {
    const f = path.join(ROOT, 'presets', P.style, 'scenes', String(scene), 'design.png');
    if (!exists(f) || !path.resolve(f).startsWith(path.join(ROOT, 'presets'))) throw new BeneficError(`No scene "${scene}" in the ${P.style} library`, `benefic boards ${P.style} --library`);
    l.refs.push({ scene: String(scene), file: path.relative(pDir(job), f).split(path.sep).join('/') });
  } else {
    const m = String(dataUrl || '').match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
    if (!m) throw new BeneficError('Not an image', 'Paste a screenshot or drop a PNG / JPG / WebP');
    const buf = Buffer.from(m[2], 'base64'); if (buf.length > 12e6) throw new BeneficError('Image over 12 MB', 'Use a smaller screenshot');
    const dir = await ensureDir(path.join(pDir(job), 'plan', 'refs')), file = `${id}-${Date.now().toString(36)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    await fsp.writeFile(path.join(dir, file), buf);
    l.refs.push({ file: `plan/refs/${file}`, name: String(name || '').slice(0, 80) });
  }
  return save(job, P);
}
export async function removeRef(job, id, k) {
  const P = await loadPlan(job), l = P.lines.find((x) => x.id === id);
  if (!l || !l.refs[k]) throw new BeneficError('No such reference', 'Reload the plan page');
  l.refs.splice(k, 1);
  return save(job, P);
}

/** The style's scene library for the "+ library" picker. */
export async function library(style) {
  const dir = path.join(ROOT, 'presets', style, 'scenes');
  if (!exists(dir)) return [];
  const types = (await readJSON(path.join(ROOT, 'presets', style, 'scene-types.json')))?.types || [];
  return fs.readdirSync(dir).filter((d) => exists(path.join(dir, d, 'design.png'))).map((d) => { const t = types.find((x) => d.startsWith(`${x.id}-`)); return { scene: d, name: t?.name || d, gap: /^GAP/.test(t?.kit || ''), where: t?.where || '' }; });
}

/** The plan as markdown (Export .md / Send to Claude). */
export async function planMarkdown(job) {
  const P = await loadPlan(job), planned = P.lines.filter((l) => l.note || l.refs.length || l.aroll || l.reuse);
  const md = [`# Line plan: ${job}`, '', `${P.lines.length} lines, ${planned.length} planned · style ${P.style} · ${fmtTime(P.duration)}`, ''];
  for (const l of P.lines) {
    const what = l.aroll ? 'A-roll + text' : l.reuse ? `reuse the scene from ${l.reuse}${l.note ? `: ${l.note}` : ''}` : l.note || (l.refs.length ? 'build it like the reference(s)' : '(not planned: the auto plan decides)');
    md.push(`- **${l.id}** \`${fmtTime(l.t0)}-${fmtTime(l.t1)}\`${l.tag ? ` [${l.tag}]` : ''} "${l.text}"`, `  - ${what}${l.refs.length ? `\n  - refs: ${l.refs.map((r) => r.scene ? `scene ${r.scene}` : r.file).join(', ')}` : ''}`);
  }
  if (P.lost.length) md.push('', `Planned lines the recut removed (${P.lost.length}): ${P.lost.map((x) => `${x.id} "${x.text.slice(0, 40)}"`).join('; ')}`);
  const out = path.join(pDir(job), 'plan', 'lineplan.md'); await writeFileAtomic(out, md.join('\n') + '\n');
  return { file: out, md: md.join('\n'), planned: planned.length, lines: P.lines.length };
}

/** For the beat map: the planned lines on the cut's word indices. */
export async function placePlan(job, words) {
  if (!exists(planFile(job))) return null;
  const P = await loadPlan(job, words);
  const planned = P.lines.filter((l) => l.note || l.refs.length || l.aroll || l.reuse);
  return planned.length ? { ...P, planned } : null;
}
/** Validator CHECKs (Claude judges): each planned line has a beat that carries it, a graphic for a visual note, the face for A-roll. */
export function checkPlan(beats, LP) {
  if (!LP) return [];
  const out = [];
  beats = Array.isArray(beats) ? beats : beats?.beats || [];   // the validator passes the whole plan
  for (const l of LP.planned) {
    const on = (beats || []).filter((b) => b.first <= l.last && b.last >= l.first);
    const carried = on.some((b) => (b.lineplan || []).includes(l.id));
    if (l.aroll) { if (on.some((b) => b.treatment !== 'face' && !(b.lineplan || []).includes(l.id))) out.push(`line plan ${l.id} asks for A-roll + text, but a graphic covers it`); continue; }
    if (!carried) out.push(`line plan ${l.id} ("${l.text.slice(0, 40)}") is not on any beat (add "lineplan": ["${l.id}"] to the beat that builds it, or say why in its why)`);
    else if (on.every((b) => b.treatment === 'face')) out.push(`line plan ${l.id} asks for a visual ("${(l.note || (l.reuse ? 'reuse ' + l.reuse : 'like its reference')).slice(0, 60)}") but its beat is face only`);
  }
  return out;
}
