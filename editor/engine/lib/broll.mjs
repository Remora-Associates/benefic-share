// M25 personal B-roll library: index the user's own folders once, describe each clip once (batches of 10 for subagents),
// then find a clip for a script line by meaning, before looking anywhere else.
//   benefic broll index [--dir "D:\B-roll"]     new/changed clips → probe + a 2×2 sheet; undescribed ones → describe/batch-NN.md
//   benefic broll describe --apply              merge describe/batch-NN.json (written by Claude / subagents) into the index
//   benefic broll search "<line>" [--job j] [--n 5] [--kind video|image]
//   benefic broll <job> --beat B05 --use <id>   put a library clip on a B-roll beat (broll.asset = "lib:<id>") + log the use
// Files: assets/broll/index.json (the index), assets/broll/sheets/<id>.jpg, assets/broll/describe/. Source files are only read.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, runOk, readJSON, writeJSON, exists, ensureDir, pool, log, fmtTime } from './util.mjs';
import { probe } from './probe.mjs';
import { projectDir } from './project.mjs';
import { LIB_INDEX, LIB_DIR } from './assetref.mjs';
import { timestampFont } from './visuals.mjs';

const LIB = LIB_DIR;
const SHEETS = path.join(LIB, 'sheets');
const DESCRIBE = path.join(LIB, 'describe');
const VID = /\.(mp4|mov|m4v|mkv|mxf|avi|webm)$/i, IMG = /\.(jpe?g|png|webp)$/i;
export const BATCH = 10;

export async function libraryDirs() {
  const p = (await readJSON(path.join(ROOT, 'profile.json'))) || {};
  return (p.brand?.brollDirs || []).filter((d) => exists(d));
}
export async function readIndex() { return (await readJSON(LIB_INDEX)) || { benefic: 1, clips: [] }; }

async function walk(dir, out = []) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith('.') || e.name === 'Thumbs.db' || e.name === 'fetch-extras') continue;   // fetch-extras = a download's thumbnail + captions
    const f = path.join(dir, e.name);
    if (e.isDirectory()) await walk(f, out); else if (VID.test(e.name) || IMG.test(e.name)) out.push(f);
  }
  return out;
}
const idOf = (f) => crypto.createHash('sha1').update(path.resolve(f).toLowerCase()).digest('hex').slice(0, 8);

// ---------- words: tokens, light stemming, a few synonyms, so "laptop on a desk" finds "typing at the computer" ----------
const STOP = new Set('a an the and or but of to in on at for with from by is are was were be been it its this that these those i you we they he she my your our their me us them so as if then than just very really about into over up down out off can will would should could do does did have has had not no yes what which who whom how when where why all any some more most much many one two get got make made thing things way like'.split(' '));
const SYN = [['laptop', 'computer', 'macbook', 'pc', 'keyboard', 'typing'], ['phone', 'mobile', 'smartphone', 'iphone', 'scroll'], ['money', 'cash', 'dollar', 'pay', 'paid', 'income', 'revenue', 'profit'], ['office', 'desk', 'work', 'workspace', 'job'], ['city', 'street', 'urban', 'downtown', 'traffic'], ['coffee', 'cafe', 'espresso', 'latte'], ['car', 'drive', 'driving', 'vehicle', 'road'], ['gym', 'workout', 'fitness', 'exercise', 'train', 'lift'], ['food', 'eat', 'eating', 'meal', 'cook', 'kitchen'], ['team', 'meeting', 'people', 'colleague', 'group'], ['write', 'writing', 'notebook', 'pen', 'journal', 'note'], ['nature', 'outdoor', 'tree', 'forest', 'park'], ['sea', 'ocean', 'beach', 'water', 'wave'], ['sun', 'sunset', 'sunrise', 'golden'], ['night', 'dark', 'evening'], ['walk', 'walking', 'step', 'stroll'], ['home', 'house', 'room', 'living'], ['plane', 'fly', 'flying', 'flight', 'airport', 'travel', 'traveller', 'trip', 'suitcase'], ['chart', 'graph', 'growth', 'data', 'stat'], ['camera', 'film', 'filming', 'record', 'shoot'], ['book', 'read', 'reading', 'library'], ['shop', 'store', 'buy', 'shopping', 'retail'], ['sleep', 'bed', 'tired', 'rest'], ['happy', 'smile', 'laugh', 'joy']];
const stem = (w) => (w.length > 4 ? w.replace(/(ing|ers|ies|ed|es|s)$/, (m) => (m === 'ies' ? 'y' : '')) : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
export function tokens(s) { return String(s || '').toLowerCase().replace(/[_\-.]+/g, ' ').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem); }
const SYNMAP = new Map(); for (const g of SYN) { const st = g.map(stem); for (const w of st) SYNMAP.set(w, st); }
function expand(qt) { const out = new Map(); for (const t of qt) { out.set(t, 1); for (const s of SYNMAP.get(t) || []) if (!out.has(s)) out.set(s, 0.5); } return out; }

// ---------- index ----------
async function sheetFor(c, file) {
  await ensureDir(SHEETS);
  const out = path.join(SHEETS, `${c.id}.jpg`);
  if (c.kind === 'image') { await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file, '-vf', "scale='min(640,iw)':-2", '-frames:v', '1', '-q:v', '4', out], `sheet ${c.name}`); return out; }
  const font = timestampFont(), at = [0.12, 0.37, 0.62, 0.87].map((k) => +(c.dur * k).toFixed(2));
  const args = ['-v', 'error', '-nostdin', '-y'];
  for (const t of at) args.push('-ss', String(t), '-i', file);
  const cell = (i) => `[${i}:v]scale=320:240:force_original_aspect_ratio=decrease,pad=320:240:(ow-iw)/2:(oh-ih)/2:color=black${font ? `,drawtext=fontfile='${font}':text='${fmtTime(at[i]).replace(/:/g, '\\:')}':x=6:y=6:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.6` : ''},trim=end_frame=1[c${i}]`;
  args.push('-filter_complex', `${[0, 1, 2, 3].map(cell).join(';')};[c0][c1]hstack[a];[c2][c3]hstack[b];[a][b]vstack`, '-frames:v', '1', '-q:v', '4', out);
  await runOk(FFMPEG, args, `sheet ${c.name}`);
  return out;
}

/** Index the library folders: new or changed files get probed + a sheet; gone files are marked missing (their history stays). */
export async function indexLibrary({ dirs } = {}) {
  dirs = dirs?.length ? dirs : await libraryDirs();
  if (!dirs.length) throw new BeneficError('No B-roll folders set', 'Answer the brand question: benefic brand --answer brollDirs "D:\\My B-roll" (or the Studio Brand page), or pass --dir "<folder>".');
  const idx = await readIndex(), byId = new Map(idx.clips.map((c) => [c.id, c]));
  const files = []; for (const d of dirs) files.push(...await walk(d));
  const seen = new Set(), todo = [];
  for (const f of files) {
    const id = idOf(f), st = fs.statSync(f); seen.add(id);
    const c = byId.get(id);
    if (c && c.size === st.size && c.mtime === Math.round(st.mtimeMs) && exists(path.join(SHEETS, `${id}.jpg`))) { if (c.missing) delete c.missing; continue; }
    todo.push({ f, id, st, old: c });
  }
  let made = 0; const failed = [];
  await pool(todo, 3, async ({ f, id, st, old }) => {
    try {
      const P = await probe(f);
      const kind = IMG.test(f) ? 'image' : 'video';
      if (kind === 'video' && !(P.duration > 0.3)) throw new Error('no usable video');
      const c = { ...(old || {}), id, path: f, name: path.basename(f), folder: path.basename(path.dirname(f)), kind, dur: kind === 'video' ? +P.duration.toFixed(2) : null, w: P.video?.width || null, h: P.video?.height || null, size: st.size, mtime: Math.round(st.mtimeMs), words: tokens(`${path.basename(f, path.extname(f))} ${path.basename(path.dirname(f))}`), indexedAt: new Date().toISOString(), uses: old?.uses || [] };
      if (old && (old.size !== st.size || old.mtime !== Math.round(st.mtimeMs))) { delete c.desc; delete c.tags; }   // the file changed: describe it again
      // M38: a sidecar <file>.json that already describes the clip (retro archive clips) = no describe batch; its licence travels with it
      const side = await readJSON(f.replace(/\.[^.]+$/, '.json'));
      if (side?.desc && !c.desc) { c.desc = String(side.desc).slice(0, 300); c.tags = (side.tags || []).map(String).slice(0, 12); c.describedAt = new Date().toISOString(); }
      if (side?.licence) Object.assign(c, { licence: side.licence, source: side.source || null, page: side.page || null, credit: side.credit || null });
      c.sheet = path.relative(ROOT, await sheetFor(c, f)).replace(/\\/g, '/');
      byId.set(id, c); made++;
    } catch (e) { failed.push(`${path.basename(f)}: ${e.message.split('\n')[0]}`); }
  });
  let missing = 0; for (const c of byId.values()) if (!seen.has(c.id) && dirs.some((d) => path.resolve(c.path).toLowerCase().startsWith(path.resolve(d).toLowerCase()))) { if (!c.missing) missing++; c.missing = true; }
  idx.clips = [...byId.values()].sort((a, b) => a.path.localeCompare(b.path)); idx.dirs = dirs; idx.at = new Date().toISOString();
  await ensureDir(LIB); await writeJSON(LIB_INDEX, idx);
  const batches = await writeBatches(idx);
  return { clips: idx.clips.filter((c) => !c.missing).length, indexed: made, unchanged: files.length - todo.length, missing, failed, undescribed: idx.clips.filter((c) => !c.missing && !c.desc).length, batches };
}

/** Undescribed clips → describe/batch-NN.md (10 each): what to look at and the exact JSON to write. */
async function writeBatches(idx) {
  await ensureDir(DESCRIBE);
  for (const f of await fsp.readdir(DESCRIBE)) if (/^batch-\d+\.md$/.test(f)) await fsp.rm(path.join(DESCRIBE, f), { force: true });
  const todo = idx.clips.filter((c) => !c.missing && !c.desc), out = [];
  for (let i = 0; i < todo.length; i += BATCH) {
    const n = String(out.length + 1).padStart(2, '0'), part = todo.slice(i, i + BATCH);
    const md = [`# B-roll describe batch ${n} (${part.length} clips)`, '', 'Look at each sheet (4 frames of the clip, or the image). Write ONE file next to this one:', `\`${path.relative(ROOT, path.join(DESCRIBE, `batch-${n}.json`)).replace(/\\/g, '/')}\` = an array, one object per clip:`, '`{ "id": "<id>", "desc": "<one plain sentence: what is seen, the action, the setting>", "tags": ["<5-10 single words: subjects, actions, place, mood>"], "shot": "close | medium | wide | aerial | screen | text", "people": 0 | 1 | 2 }`', 'Describe only what is visible. No guesses about brands or names unless the text is on screen. Done = the JSON file exists and has every id below.', ''];
    for (const c of part) md.push(`- ${c.id} · ${c.kind}${c.dur ? ` ${c.dur}s` : ''} · ${c.w}×${c.h} · "${c.name}" (folder "${c.folder}") · sheet: ${c.sheet}`);
    const f = path.join(DESCRIBE, `batch-${n}.md`); await fsp.writeFile(f, md.join('\n') + '\n'); out.push(path.relative(ROOT, f).replace(/\\/g, '/'));
  }
  return out;
}

/** Merge describe/batch-NN.json into the index; report ids still missing. */
export async function applyDescriptions() {
  const idx = await readIndex(), byId = new Map(idx.clips.map((c) => [c.id, c]));
  let n = 0; const bad = [];
  for (const f of (await fsp.readdir(DESCRIBE).catch(() => [])).filter((x) => /^batch-\d+\.json$/.test(x))) {
    let arr; try { arr = JSON.parse(await fsp.readFile(path.join(DESCRIBE, f), 'utf8')); } catch (e) { bad.push(`${f}: not valid JSON (${e.message})`); continue; }
    for (const d of Array.isArray(arr) ? arr : []) {
      const c = byId.get(d.id); if (!c) { bad.push(`${f}: unknown id ${d.id}`); continue; }
      if (!d.desc) { bad.push(`${f}: ${d.id} has no desc`); continue; }
      c.desc = String(d.desc).slice(0, 300); c.tags = (d.tags || []).map(String).slice(0, 12); if (d.shot) c.shot = d.shot; if (d.people != null) c.people = +d.people || 0; c.describedAt = new Date().toISOString(); n++;
    }
    await fsp.rename(path.join(DESCRIBE, f), path.join(DESCRIBE, f.replace(/\.json$/, '.done.json')));
  }
  await writeJSON(LIB_INDEX, idx);
  const batches = await writeBatches(idx);
  return { described: n, problems: bad, undescribed: idx.clips.filter((c) => !c.missing && !c.desc).length, batches };
}

// ---------- search ----------
/** BM25 over desc (×2) + tags (×2) + file/folder words, synonyms at half weight; freshness lowers clips used lately. */
export async function searchLibrary(query, { n = 5, job = null, kind = null, minScore = 0.6 } = {}) {
  const idx = await readIndex();
  const docs = idx.clips.filter((c) => !c.missing && (!kind || c.kind === kind)).map((c) => {
    const t = [...tokens(c.desc), ...tokens(c.desc), ...(c.tags || []).flatMap((x) => tokens(x)), ...(c.tags || []).flatMap((x) => tokens(x)), ...(c.words || [])];
    const tf = new Map(); for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    return { c, tf, len: t.length };
  });
  if (!docs.length) return { query, results: [], total: 0, note: idx.clips.length ? 'No clips of that kind in the library.' : 'The library is empty: benefic broll index' };
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length, N = docs.length, q = expand(tokens(query));
  const df = new Map(); for (const [w] of q) df.set(w, docs.filter((d) => d.tf.has(w)).length);
  const now = Date.now();
  const scored = docs.map((d) => {
    let s = 0; const hit = [];
    for (const [w, wq] of q) { const f = d.tf.get(w); if (!f) continue; const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += wq * idf * (f * 2.2) / (f + 1.2 * (1 - 0.75 + 0.75 * d.len / avg)); if (wq === 1) hit.push(w); }
    const recent = (d.c.uses || []).filter((u) => now - Date.parse(u.at) < 30 * 864e5 && u.job !== job).length;
    const inJob = job ? (d.c.uses || []).some((u) => u.job === job) : false;
    const fresh = Math.max(0.5, 1 - 0.15 * recent);
    return { id: d.c.id, ref: `lib:${d.c.id}`, score: +(s * fresh).toFixed(2), raw: +s.toFixed(2), fresh, inJob, hit, name: d.c.name, path: d.c.path, kind: d.c.kind, dur: d.c.dur, w: d.c.w, h: d.c.h, desc: d.c.desc || null, sheet: d.c.sheet, ...(d.c.licence ? { licence: d.c.licence, origin: d.c.source || null, page: d.c.page || null, credit: d.c.credit || null } : {}), uses: (d.c.uses || []).length, lastUsed: (d.c.uses || []).at(-1)?.at || null };
  }).filter((r) => r.raw >= minScore).sort((a, b) => b.score - a.score);
  return { query, results: scored.slice(0, n), total: scored.length, undescribed: idx.clips.filter((c) => !c.missing && !c.desc).length };
}

export function formatSearch(r) {
  if (!r.results.length) return [`No clip in your library for "${r.query}".${r.note ? ' ' + r.note : ''}`, 'Next on the ladder: benefic assets <job> --beat <id> (Openverse → Wikimedia → Pexels if on).'].join('\n');
  return [`"${r.query}": ${r.total} match(es)${r.undescribed ? ` · ${r.undescribed} clip(s) not described yet (matched by file name only)` : ''}`,
    ...r.results.map((x) => `  lib:${x.id}  ${String(x.score).padStart(5)}  ${x.kind === 'video' ? `${x.dur}s` : 'image'} ${x.w}×${x.h}  ${x.name}${x.desc ? ` · ${x.desc}` : ''}${x.uses ? ` · used ${x.uses}×` : ''}${x.inJob ? ' · ALREADY IN THIS JOB' : ''}${x.fresh < 1 ? ' · used lately' : ''}`),
    'Put one on a beat: benefic broll use <job> <beat> <lib id>   (sheets: assets/broll/sheets/<id>.jpg)'].join('\n');
}

/** Put a library clip on a B-roll beat (plan/beatmap.json broll.asset = "lib:<id>"), and log the use for freshness. */
export async function useClip(job, beatId, libId) {
  libId = String(libId).replace(/^lib:/, '');
  const idx = await readIndex(), c = idx.clips.find((x) => x.id === libId);
  if (!c || c.missing) throw new BeneficError(`No library clip ${libId}`, 'benefic broll search "<line>" lists them.');
  const f = path.join(projectDir(job), 'plan', 'beatmap.json');
  const plan = await readJSON(f); if (!plan) throw new BeneficError('No beat map', 'Run the plan stage first.');
  const b = plan.beats.find((x) => x.id === beatId); if (!b) throw new BeneficError(`No beat ${beatId}`, 'See plan/beatmap-review.md for the ids.');
  if (b.treatment !== 'broll') { b.treatment = 'broll'; for (const k of ['items', 'count', 'options', 'pick']) delete b[k]; b.kind = 'cutaway'; b.layout = b.layout === 'split' ? 'split' : 'full'; }
  b.broll = { ...(b.broll || {}), asset: `lib:${libId}` };
  await writeJSON(f, plan);
  c.uses = [...(c.uses || []).filter((u) => !(u.job === job && u.beat === beatId)), { job, beat: beatId, at: new Date().toISOString() }];
  await writeJSON(LIB_INDEX, idx);
  log(`  ${beatId} ← lib:${libId} (${c.name})`);
  return { job, beat: beatId, asset: `lib:${libId}`, name: c.name };
}
