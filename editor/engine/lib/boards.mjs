// M64-M67 style boards (from Joseph's "I Trained Claude on the Most Addictive Editing Style", studied 2026-12-16; roadmap §2k).
//   benefic boards <style> --stills    M64: one still per distinct scene of every reference reel → presets/<style>/reference/scenes/<ref>/
//   benefic boards <style> --library   M67: the scene library (rules + one folder per scene type) from the style's scene types
//   benefic boards <style> --figma     M65: the Figma board (plan + assets for the Figma writer; the board itself is drawn by Claude via use_figma)
//   benefic boards <style> --pull      M66: read the Figma table back into the preset (diff first)
// A "scene" = a look the graphics area holds for ≥ 0.4 s that differs from the last kept look; a look that never holds (a long camera move)
// still gets a still every 2.5 s while it keeps changing. Measured on the style's graphics area only (design.json "boards.crop", shares),
// so a talking head moving below does not count.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FFMPEG, BeneficError, log, runOk, exists, ensureDir, readJSON, writeJSON } from './util.mjs';
import { greyFrames } from './motion.mjs';

export const BOARDS_DEFAULTS = { crop: [0, 0, 1, 0.62], hold: 0.4, diff: 7, stable: 2.2, every: 2.5, minGap: 0.5 };
const presetDir = (style) => path.join(ROOT, 'presets', style);

/** The style's reference reels: presets/<style>/reference/ref-*.mp4 (top level; holdout/ never). */
export function referenceReels(style) {
  const dir = path.join(presetDir(style), 'reference');
  if (!exists(dir)) throw new BeneficError(`No reference folder for style "${style}"`, `Put the reels in presets/${style}/reference/ as ref-1.mp4, ref-2.mp4, …`);
  return fs.readdirSync(dir).filter((f) => /^ref-\d+\.(mp4|mov|webm)$/i.test(f)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]).map((f) => path.join(dir, f));
}

const meanAbs = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/** Pure: frame indices of the distinct scenes in a list of grey frames (the graphics area). */
export function pickScenes(frames, fps, o = {}) {
  const O = { ...BOARDS_DEFAULTS, ...o }, k = Math.max(1, Math.round(O.hold * fps)), n = frames.length, kept = [];
  const stableAt = (i) => i + k < n && meanAbs(frames[i], frames[i + k]) < O.stable && meanAbs(frames[i], frames[i + Math.floor(k / 2)]) < O.stable;
  let last = null, lastI = -1e9;
  for (let i = 0; i < n; i++) {
    const far = last == null ? Infinity : meanAbs(frames[i], last);
    const gapOk = (i - lastI) / fps >= O.minGap;
    if (gapOk && stableAt(i) && far > O.diff) { kept.push({ i, why: last == null ? 'first' : 'new look', diff: +(far === Infinity ? 0 : far).toFixed(1) }); last = frames[i + Math.floor(k / 2)]; lastI = i; i += k; continue; }
    if (last == null && i / fps >= O.hold) { kept.push({ i: 0, why: 'first', diff: 0 }); last = frames[0]; lastI = 0; continue; }   // a reel that never holds still: its opening look
    if (last != null && (i - lastI) / fps >= O.every && far > O.diff * 2) { kept.push({ i, why: 'moving', diff: +far.toFixed(1) }); last = frames[i]; lastI = i; }
  }
  return kept;
}

/** The spoken word at time t (the word being said, else the last one said). */
function wordAt(words, t) {
  if (!words?.length) return null;
  let w = null; for (const x of words) { if (x.start <= t + 0.05) w = x; else break; }
  return w ? String(w.text).trim() : null;
}

/** M64: stills for every reference reel of a style. */
export async function sceneStills(style, { force = false, only = null } = {}) {
  const D = (await readJSON(path.join(presetDir(style), 'design.json'))) || {};
  const O = { ...BOARDS_DEFAULTS, ...(D.boards || {}) };
  const reels = referenceReels(style).filter((f) => !only || only.includes(path.basename(f, path.extname(f))));
  if (!reels.length) throw new BeneficError(`No reference reels in presets/${style}/reference/`, 'Name them ref-1.mp4, ref-2.mp4, …');
  const out = [];
  for (const file of reels) {
    const ref = path.basename(file, path.extname(file)), dir = path.join(presetDir(style), 'reference', 'scenes', ref), manifest = path.join(dir, 'scenes.json');
    const st = fs.statSync(file), key = `${st.size}-${Math.round(st.mtimeMs)}-${JSON.stringify(O)}`;
    const old = !force && (await readJSON(manifest));
    if (old && old.key === key) { out.push(old); continue; }
    const probe = await greyFrames(file, { width: 8 });   // size only
    const cw = probe.srcW, ch = probe.srcH, crop = { x: Math.round(O.crop[0] * cw), y: Math.round(O.crop[1] * ch), w: Math.round(O.crop[2] * cw), h: Math.round(O.crop[3] * ch) };
    const G = await greyFrames(file, { crop, width: 64 });
    const picks = pickScenes(G.frames, G.fps, O);
    const words = (await readJSON(file.replace(/\.[^.]+$/, '.transcript.json')))?.words || null;
    if (exists(dir)) for (const f of fs.readdirSync(dir)) if (/^\d+\.png$/.test(f)) await fsp.unlink(path.join(dir, f));
    await ensureDir(dir);
    const scenes = [];
    for (const [j, p] of picks.entries()) {
      const t = +Math.min(G.frames.length / G.fps - 0.1, (p.i + Math.round(O.hold * G.fps * 0.5)) / G.fps).toFixed(3), name = `${String(scenes.length + 1).padStart(2, '0')}.png`;   // never past the last frame
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', String(t), '-i', file, '-frames:v', '1', path.join(dir, name)], `still ${ref} ${name}`);
      if (!exists(path.join(dir, name))) continue;   // no frame there: skip
      scenes.push({ n: scenes.length + 1, file: name, t, word: wordAt(words, t), why: p.why, diff: p.diff });
    }
    const rec = { style, ref, src: path.relative(ROOT, file).replace(/\\/g, '/'), duration: +G.duration.toFixed(2), fps: G.fps, crop: O.crop, key, scenes };
    await contactSheet(dir, scenes, path.join(dir, 'sheet.jpg'));
    await writeJSON(manifest, rec);   // last: a failed run leaves no manifest, so the next run redoes the reel
    log(`  ${ref}: ${scenes.length} scene stills (${G.duration.toFixed(1)} s) → ${path.relative(ROOT, dir)}`);
    out.push(rec);
  }
  return out;
}

/** A contact sheet of the stills (time + word burnt in), to check against the frame sheets by eye. */
async function contactSheet(dir, scenes, out) {
  if (!scenes.length) return;
  const cols = Math.min(7, scenes.length), rows = Math.ceil(scenes.length / cols);
  const inputs = scenes.flatMap((s) => ['-i', path.join(dir, s.file)]);
  const lab = (s) => `${s.n}  ${s.t.toFixed(1)}s${s.word ? `  ${s.word.replace(/[':\\%]/g, '')}` : ''}`;
  const chains = scenes.map((s, i) => `[${i}:v]scale=240:-2,pad=iw:ih+28:0:0:color=black,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='${lab(s)}':x=6:y=h-22:fontsize=16:fontcolor=white[v${i}]`);
  const blank = rows * cols - scenes.length, pads = Array.from({ length: blank }, (_, i) => `[v0]drawbox=c=black:t=fill[b${i}]`);
  const all = [...scenes.map((_, i) => `[v${i}]`), ...Array.from({ length: blank }, (_, i) => `[b${i}]`)];
  const fc = [...chains, ...(blank ? [`[v0]split=${blank + 1}[v0]${Array.from({ length: blank }, (_, i) => `[z${i}]`).join('')}`, ...Array.from({ length: blank }, (_, i) => `[z${i}]drawbox=c=black:t=fill[b${i}]`)] : []),
    `${all.join('')}xstack=inputs=${all.length}:layout=${all.map((_, i) => `${(i % cols) ? Array.from({ length: i % cols }, () => 'w0').join('+') : '0'}_${Math.floor(i / cols) ? Array.from({ length: Math.floor(i / cols) }, () => 'h0').join('+') : '0'}`).join('|')}[out]`].join(';');
  void pads;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs, '-filter_complex', fc, '-map', '[out]', '-frames:v', '1', '-q:v', '3', out], 'scene sheet');
}

export function formatStills(rs) {
  return rs.map((r) => `${r.ref}: ${r.scenes.length} scenes in ${r.duration} s  (${r.scenes.map((s) => `${s.t.toFixed(1)}${s.why === 'moving' ? '~' : ''}`).join(' ')})`).join('\n');
}

// ---------- M66: read the Figma breakdown table back (Figma = the source of truth; a diff first, --apply writes) ----------
// presets/<style>/boards.json = { fileKey, pageId, tableId } (written when the board is built). The table is read by REST with the token
// in the FIGMA_TOKEN environment variable (never a file), or from a JSON export (--from file: Claude reads it through the Figma MCP).
// A row = frame "row NN Name": texts named id / title / design / animations / timing / where / why / kit; stills = rectangles named
// "ref-N/NN" in its "examples" pile, "hero ref-N/NN". Examples beyond the 5 shown in the pile are kept as they were.
const strip = (s, pre) => String(s || '').replace(new RegExp(`^\s*${pre}\s*`, 'i'), '').trim();
const bullets = (s) => String(s || '').split(/\r?\n/).map((x) => x.replace(/^\s*[•\-*]\s*/, '').trim()).filter(Boolean);
const refOf = (name) => { const m = String(name).match(/(ref-\d+)\/(\d+)/); return m ? { ref: m[1], n: +m[2] } : null; };
/** Pure: rows from a node tree (REST "document" node or the same shape exported by the MCP: { name, type, characters?, children? }). */
export function parseTable(node) {
  const rows = [];
  const walk = (n, fn) => { fn(n); for (const c of n.children || []) walk(c, fn); };
  for (const r of node.children || []) {
    const m = String(r.name).match(/^row\s+(\S+)\s+(.*)$/); if (!m) continue;
    const texts = {}, pile = [], other = {};
    walk(r, (n) => {
      if (n.type === 'TEXT' && n.name && texts[n.name] == null) texts[n.name] = n.characters ?? '';
      if (n.type === 'RECTANGLE') { const ro = refOf(n.name); if (!ro) return; if (/^hero /.test(n.name)) other.hero = ro; else if (/^example /.test(n.name)) other.example = ro; else pile.push(ro); }
    });
    rows.push({ id: (texts.id || m[1]).trim(), name: (texts.title || m[2]).trim(), examples: pile, hero: other.hero || null,
      design: bullets(texts.design), animations: bullets(texts.animations), timing: strip(texts.timing, 'Timing:'),
      where: strip(texts.where, 'Where:'), why: strip(texts.why, 'Why:'), kit: strip(texts.kit, 'Benefic:') });
  }
  return rows;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Pure: merge Figma rows into scene-types.json; returns { next, changes: [{ id, field, from, to }] }. */
export function mergeRows(cur, rows) {
  const next = JSON.parse(JSON.stringify(cur)), byId = Object.fromEntries(next.types.map((t) => [t.id, t])), changes = [];
  for (const r of rows) {
    let t = byId[r.id];
    if (!t) { t = { id: r.id, name: r.name, examples: [], hero: null, design: [], animations: [], where: '', why: '', timing: '', kit: 'GAP: new type from the Figma board' }; next.types.push(t); byId[r.id] = t; changes.push({ id: r.id, field: 'row', from: null, to: r.name }); }
    const shown = (t.examples || []).slice(0, 5), tail = (t.examples || []).slice(5);
    const ex = [...r.examples, ...tail.filter((e) => !r.examples.some((x) => x.ref === e.ref && x.n === e.n))];
    const want = { name: r.name, examples: same(r.examples, shown) ? t.examples : ex, hero: r.hero || t.hero, design: r.design, animations: r.animations, timing: r.timing, where: r.where, why: r.why, kit: r.kit };
    for (const [k, v] of Object.entries(want)) if (!same(t[k] ?? null, v ?? null) && !(Array.isArray(v) && !v.length && !t[k])) { changes.push({ id: t.id, field: k, from: t[k] ?? null, to: v }); t[k] = v; }
  }
  for (const t of next.types) if (!rows.some((r) => r.id === t.id)) changes.push({ id: t.id, field: 'row', from: t.name, to: '(not on the board: kept)' });
  return { next, changes };
}
export async function pullBoard(style, { from = null, apply = false } = {}) {
  const P = presetDir(style), cfg = await readJSON(path.join(P, 'boards.json')), curFile = path.join(P, 'scene-types.json');
  const cur = await readJSON(curFile); if (!cur) throw new BeneficError(`No scene-types.json for ${style}`, `benefic boards ${style} --library`);
  let table;
  if (from) table = await readJSON(path.resolve(from));
  else {
    const tok = process.env.FIGMA_TOKEN || process.env.BENEFIC_FIGMA_TOKEN;
    if (!cfg?.fileKey || !cfg?.tableId) throw new BeneficError(`presets/${style}/boards.json has no fileKey / tableId`, 'Build the board first (benefic boards <style> --figma)');
    if (!tok) throw new BeneficError('No Figma token in the environment (FIGMA_TOKEN)', 'Set a user environment variable FIGMA_TOKEN once (a Figma personal access token, read scope), or ask Claude to export the table and run with --from <file>');
    const res = await fetch(`https://api.figma.com/v1/files/${cfg.fileKey}/nodes?ids=${encodeURIComponent(cfg.tableId)}`, { headers: { 'X-Figma-Token': tok }, signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new BeneficError(`Figma REST ${res.status}`, 'Check FIGMA_TOKEN has access to the file');
    table = (await res.json()).nodes?.[cfg.tableId]?.document;
  }
  if (!table) throw new BeneficError('The breakdown table was not found', 'Check presets/<style>/boards.json tableId');
  const rows = parseTable(table), { next, changes } = mergeRows(cur, rows);
  if (apply && changes.some((c) => c.to !== '(not on the board: kept)')) {
    const bdir = await ensureDir(path.join(ROOT, '.cache', 'backups', 'boards')); await fsp.copyFile(curFile, path.join(bdir, `${style}-scene-types-${Date.now()}.json`));
    next.pulled = new Date().toISOString(); await writeJSON(curFile, next);
  }
  return { style, rows: rows.length, changes, applied: apply };
}
export function formatPull(r) {
  const real = r.changes.filter((c) => c.to !== '(not on the board: kept)');
  const short = (v) => (Array.isArray(v) ? (v.length && typeof v[0] === 'object' ? v.map((e) => `${e.ref}/${e.n}`).join(' ') : v.join(' | ')) : v && typeof v === 'object' ? `${v.ref}/${v.n}` : String(v ?? '—')).slice(0, 140);
  return [`${r.style}: ${r.rows} rows on the board, ${real.length} change(s)${r.applied ? ' APPLIED (backup in .cache/backups/boards)' : ' (dry run: add --apply to write)'}`,
    ...real.map((c) => `  ${c.id} ${c.field}: ${short(c.from)}  →  ${short(c.to)}`), ...r.changes.filter((c) => c.to === '(not on the board: kept)').map((c) => `  ${c.id} not on the board (kept)`)].join('\n');
}

// ---------- M67: the scene library (his skill shape, inside our presets) ----------
// presets/<style>/scenes/NN-<slug>/design.png (the hero still), keyframes.png (3x2: the scene building, 6 frames from the hero's
// reel across that scene: from the hero still's time to the next still's time), breakdown.md ("How it's made"), plus scenes/INDEX.md.
// rules/design-rules.md + rules/animation-rules.md are written by hand (<= 10 numbered lines each) and are never overwritten here.
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export async function sceneLibrary(style, { force = false } = {}) {
  const P = presetDir(style), types = (await readJSON(path.join(P, 'scene-types.json')))?.types;
  if (!types) throw new BeneficError(`No scene-types.json for ${style}`, 'Classify the stills first (M64 + the type table)');
  const sceneDir = await ensureDir(path.join(P, 'scenes')), made = [];
  const manifests = {};
  const man = async (ref) => (manifests[ref] ??= await readJSON(path.join(P, 'reference', 'scenes', ref, 'scenes.json')));
  for (const t of types) {
    const dir = await ensureDir(path.join(sceneDir, `${t.id}-${slugOf(t.name)}`));
    const h = t.hero || t.examples?.[0] || null;
    let span = null;
    if (h) {
      const m = await man(h.ref), i = m?.scenes.findIndex((s) => s.n === h.n) ?? -1;
      if (i >= 0) {
        const s = m.scenes[i], nx = m.scenes[i + 1], src = path.join(ROOT, m.src);
        const a = Math.max(0, s.t - 0.6), b = Math.min(m.duration - 0.05, nx ? nx.t : s.t + 2.5);
        span = { a: +a.toFixed(2), b: +b.toFixed(2), ref: h.ref, n: h.n };
        const design = path.join(dir, 'design.png'), keys = path.join(dir, 'keyframes.png');
        if (force || !exists(design)) await fsp.copyFile(path.join(P, 'reference', 'scenes', h.ref, s.file), design);
        if (force || !exists(keys)) {
          const step = (b - a) / 5, sel = Array.from({ length: 6 }, (_, k) => +(a + k * step).toFixed(3));
          const tmp = await ensureDir(path.join(ROOT, '.cache', 'tmp', 'boards', 'kf', `${style}-${t.id}`));
          for (const [k, tt] of sel.entries()) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', String(tt), '-i', src, '-frames:v', '1', '-vf', 'scale=360:-2', path.join(tmp, `k${k}.png`)], `keyframe ${t.id}`);
          await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-framerate', '1', '-i', path.join(tmp, 'k%d.png'), '-vf', 'tile=3x2:padding=6:margin=6:color=white', '-frames:v', '1', keys], `keyframes ${t.id}`);
        }
      }
    }
    const ex = (t.examples || []).map((e) => `${e.ref}/${String(e.n).padStart(2, '0')}`);
    const md = [`# ${t.id} ${t.name}`, '', '## How it\'s made',
      `- **Scene:** ${t.name}${h ? ` (hero: ${h.ref} still ${h.n}${span ? `, ${span.a}-${span.b} s` : ''})` : ' (no example in the references)'}`,
      `- **Design:** ${(t.design || []).join('; ') || 'unknown'}`,
      `- **Keyframes:** ${(t.animations || []).join(' → ') || 'unknown'}`,
      `- **Timing:** ${t.timing || 'unknown'}`,
      `- **Built from (Benefic):** ${t.kit || 'unknown'}`,
      `- **Used when:** ${t.where || 'unknown'}`, `- **Why:** ${t.why || 'unknown'}`, '',
      `${h ? '![design](design.png)\n\n![keyframes](keyframes.png)\n' : ''}`,
      `Examples (${ex.length}): ${ex.join(', ') || 'none'}`, '', `_Generated by \`benefic boards ${style} --library\` from scene-types.json (edit the Figma board, then --pull); do not edit by hand._`, ''].join('\n');
    await fsp.writeFile(path.join(dir, 'breakdown.md'), md, 'utf8');
    made.push({ id: t.id, name: t.name, dir: path.relative(ROOT, dir).split(path.sep).join('/'), hero: !!h, gap: /^GAP/.test(t.kit || ''), examples: ex.length });
  }
  const idx = [`# ${style}: scene library`, '', `One folder per scene type (design.png, keyframes.png, breakdown.md). Rules: \`../rules/design-rules.md\`, \`../rules/animation-rules.md\`. Source of truth: the Figma board (\`../boards.json\`) → \`../scene-types.json\`.`, '',
    '| # | Scene type | Examples | Benefic builds it? |', '|---|---|---|---|', ...made.map((m) => `| ${m.id} | [${m.name}](${path.basename(m.dir)}/breakdown.md) | ${m.examples} | ${m.gap ? '❌ GAP' : '✅ / partial (see breakdown)'} |`), ''];
  await fsp.writeFile(path.join(sceneDir, 'INDEX.md'), idx.join('\n'), 'utf8');
  return { style, made, gaps: made.filter((m) => m.gap).map((m) => `${m.id} ${m.name}`) };
}

// ---------- M71: pace bands measured from the references (scene stills + their types) → presets/<style>/audit.json "pace" ----------
// arollShare = share of the reel shown as the speaker alone (stills typed as A-roll, each until the next still);
// cadence = the M47 motion meter's moving events a minute on the graphics area, written to audit.json motion.eventsPerMin (the M48 gate checks it per graphic). Band = min..max over the reels, widened 10 %. (Still-to-still gaps were tried and dropped: the picker's 2.5-s 'moving' stills made them meaningless.)
const ROLL_TYPES = { kallaway: ['00'], bhairoo: ['04', '05'] };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
export async function paceFromReferences(style, { write = true } = {}) {
  const P = presetDir(style), types = (await readJSON(path.join(P, 'scene-types.json')))?.types || [];
  const typeOf = {}; for (const t of types) for (const e of t.examples || []) typeOf[`${e.ref}/${e.n}`] ??= t.id;
  const rollIds = new Set(ROLL_TYPES[style] || types.filter((t) => /a-roll|talking-head|full-frame/i.test(t.name)).map((t) => t.id));
  const reels = [];
  for (const file of referenceReels(style)) {
    const ref = path.basename(file, path.extname(file)), m = await readJSON(path.join(P, 'reference', 'scenes', ref, 'scenes.json')); if (!m?.scenes?.length) continue;
    let roll = 0; const gaps = [];
    const held = m.scenes.filter((s) => s.why !== 'moving');   // the picker's every-2.5-s stills inside a long move are not scene changes
    held.forEach((s, i) => { if (i) gaps.push(s.t - held[i - 1].t); });
    m.scenes.forEach((s, i) => { const end = m.scenes[i + 1]?.t ?? m.duration; if (rollIds.has(typeOf[`${ref}/${s.n}`])) roll += end - s.t; });
    // cadence: the M47 motion meter's moving events a minute on the graphics area (the same crop as the stills)
    const D = (await readJSON(path.join(P, 'design.json'))) || {}, cr = (D.boards?.crop || BOARDS_DEFAULTS.crop).join(',');
    const R = await (await import('./motion.mjs')).motionVideo(file, { crop: cr, outDir: path.join(P, 'reference', 'scenes', ref), name: 'motion', stripPng: false });
    reels.push({ ref, duration: m.duration, arollShare: +(roll / m.duration).toFixed(3), heldSceneGap: +median(gaps).toFixed(2), eventsPerMin: R.events.perMin });
  }
  if (!reels.length) throw new BeneficError(`No scene stills for ${style}`, `benefic boards ${style} --stills`);
  const q = (v, f) => { const s = [...v].sort((x, y) => x - y), i = (s.length - 1) * f, a = Math.floor(i); return s[a] + (s[Math.min(s.length - 1, a + 1)] - s[a]) * (i - a); };
  // 8+ reels: p10-p90 (one outlier reel must not set the band)
  const band = (k) => { const v = reels.map((r) => r[k]), lo = v.length >= 8 ? q(v, 0.1) : Math.min(...v), hi = v.length >= 8 ? q(v, 0.9) : Math.max(...v), pad = (hi - lo) * 0.1 + (k === 'arollShare' ? 0.02 : 2); return [+Math.max(0, lo - pad).toFixed(2), +(hi + pad).toFixed(k === 'arollShare' ? 2 : 0)]; };
  const pace = { _about: `M71 (${new Date().toISOString().slice(0, 10)}): measured from ${reels.length} reference reels (benefic boards ${style} --pace). arollShare = share shown as the speaker alone (benefic audit WARNs outside the band); eventsPerMin = M47 moving events a minute on the graphics area (also written to motion.eventsPerMin for the M48 gate).`, arollShare: band('arollShare'), eventsPerMin: band('eventsPerMin'), medians: { arollShare: +median(reels.map((r) => r.arollShare)).toFixed(3), eventsPerMin: +median(reels.map((r) => r.eventsPerMin)).toFixed(1) }, reels };
  if (write) { const f = path.join(P, 'audit.json'), a = (await readJSON(f)) || {}; a.pace = pace; a.motion = { ...(a.motion || {}), eventsPerMin: pace.eventsPerMin, _eventsPerMin: 'M71: measured on the references (benefic boards <style> --pace); checked per graphic by the M48 motion gates (benefic audit --style-gates)' }; await writeJSON(f, a); }
  return { style, pace };
}
/** Pure: the job's pace against the style's band (spec = gfx/spec.json). */
export function paceChecks(spec, duration, pace) {
  if (!pace || !spec?.graphics || !duration) return [];
  const panels = spec.graphics.filter((g) => g.panel || g.layout === 'split' || g.layout === 'full').map((g) => [g.on, g.off]).sort((a, b) => a[0] - b[0]);
  let covered = 0, end = 0; for (const [a, b] of panels) { const s = Math.max(a, end); if (b > s) covered += b - s; end = Math.max(end, b); }
  const share = +(1 - covered / duration).toFixed(3), out = [];
  const [s0, s1] = pace.arollShare || [0, 1];
  if (share < s0 || share > s1) out.push({ check: 'pace-share', msg: `speaker-alone share ${Math.round(share * 100)} % is outside the style's measured band ${Math.round(s0 * 100)}-${Math.round(s1 * 100)} % (references: median ${Math.round((pace.medians?.arollShare ?? 0) * 100)} %)` });
  return out;
}
