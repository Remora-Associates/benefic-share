// M30 pieces 6 + 7: the full-screen card kit and the board engine, Node side.
//   - which beat kinds use them (TEMPLATE_BY_KIND in gfx.mjs takes KIT_KINDS), and the extra item fields the beat map carries
//     (kitItemExtras: verdict word time, word times, slot, picture, tone/size/key/style)
//   - the beat-map checks for them (checkKitBeat: items on words, ranks/tiers/columns valid and not given twice, pictures exist)
//   - resolve (kitResolve, called by gfx.mjs resolve for every graphic): cards fill the frame; a board is sized (board-core.js,
//     the same numbers the page draws with) and PLACED by the layout tester before rendering; pictures and logos are copied into
//     the job (gfx/assets/) so the graphics page reaches them in the render (file://) and in the Studio (/media/<job>/)
//   - the layout tester (testLayouts): A board in the safe zone (16:9: beside the speaker) → B the bottom zone, speaker above →
//     C90 / C80 (B scaled to 90 / 80 %), each tried against the WORST frame of the stretch (the head box that overlaps the board
//     most: YuNet face boxes + hair, analysis/faces.json; head.json extremes when no box falls in the stretch); the first that keeps
//     the head clear with the board's text at least the minimum size wins, and it says which and why. Never moves the footage.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT, FFMPEG, log } from './util.mjs';
import { assetRefs } from './assetref.mjs';
import { headSync } from './head.mjs';
import { kitLayer, PROFILE } from './brand.mjs';

const require = createRequire(import.meta.url);
export const BC = require('../gfx/board-core.js');

export const CARD_TEMPLATES = ['flip', 'statement', 'caps', 'payoff', 'typecard', 'paper', 'spotlight', 'uicard'];
export const KIT_TEMPLATES = [...CARD_TEMPLATES, 'board'];
export const SPOTLIGHT_VARIANTS = ['classic', 'ring', 'ripple', 'dark', 'orbit', 'card', 'iris', 'handoff'];
/** beat kind → board variant */
export const BOARD_KIND_VARIANT = { ranking: 'top5', top5: 'top5', tier: 'tier', tierlist: 'tier', tchart: 'tchart', this_vs_that: 'tchart', ifthen: 'ifthen', numbered: 'list', rapid_list: 'rapid', rapid: 'rapid', board: null };
export const BOARD_KINDS = new Set(Object.keys(BOARD_KIND_VARIANT));
/** beat kind → template (merged into gfx.mjs TEMPLATE_BY_KIND) */
export const KIT_KINDS = {
  flip: 'flip', flip_cards: 'flip', statement: 'statement', caps: 'caps', caps_stack: 'caps', payoff: 'payoff', typecard: 'typecard', type_card: 'typecard',
  paper: 'paper', paper_card: 'paper', spotlight: 'spotlight', logo_spotlight: 'spotlight', uicard: 'uicard', ui_card: 'uicard',
  ...Object.fromEntries([...BOARD_KINDS].map((k) => [k, 'board'])),
};
export const KIT_KIND_SET = new Set(Object.keys(KIT_KINDS));
const IMG = /\.(jpe?g|png|webp|gif|bmp|svg)$/i;
const ITEM_KEYS = ['slot', 'tone', 'size', 'key', 'style', 'image'];

// ---------- beat map ----------
/** Extra fields a timed beat-map item keeps for the kit (times are cut seconds; gfx.mjs makes them relative to the graphic). */
export function kitItemExtras(b, it, words) {
  if (!KIT_KIND_SET.has(b.kind)) return {};
  const x = {};
  for (const k of ITEM_KEYS) if (it[k] != null) x[k] = it[k];
  if (Number.isInteger(it.word)) {
    x.word = it.word;
    const n = String(it.text).split(/\s+/).filter(Boolean).length;
    x.wt = Array.from({ length: n }, (_, j) => +(words[Math.min(b.last, it.word + j)]?.start ?? words[it.word].start).toFixed(3));
  }
  if (Number.isInteger(it.verdict) && words[it.verdict]) x.vt = +words[it.verdict].start.toFixed(3);
  return x;
}

/** Beat-map checks for a card / board beat → [{ check, msg }]. refs: assetRefs (has()). */
export function checkKitBeat(b, words, refs) {
  const out = [], bad = (check, msg) => out.push({ check, msg });
  if (!KIT_KIND_SET.has(b.kind)) return out;
  const items = b.items || [];
  if (!items.length) bad('items', 'a card or board needs its words as items (each with the word it lands on)');
  for (const it of items) {
    if (it.image && !(refs?.has?.(it.image) || fs.existsSync(path.resolve(ROOT, String(it.image))))) bad('asset', `item "${it.text}": picture "${it.image}" is not a job B-roll id, lib:<id> or a file`);
    if (it.verdict != null && (!Number.isInteger(it.verdict) || it.verdict < b.first || it.verdict > b.last)) bad('items', `item "${it.text}": verdict word ${it.verdict} is outside ${b.first}-${b.last}`);
  }
  if (BOARD_KINDS.has(b.kind)) {
    if (items.length < 2) bad('items', 'a board needs at least 2 items');
    for (const it of items) if (!Number.isInteger(it.word)) bad('items', `board item "${it.text}" needs "word": the word its name is said on`);
    const V = BOARD_KIND_VARIANT[b.kind];
    const o = { ...(b.board || {}) };
    if (V === 'tchart' && !o.columns) { const names = [...new Set(items.map((x) => String(x.slot ?? '')).filter((s) => s && !/^(0|1|left|right)$/i.test(s)))]; if (names.length) o.columns = names.length === 1 ? [names[0], '(no second column)'] : names; }   // the column names live in gfx.json: here the items' own names must make two columns at most
    if (V) for (const e of BC.assign(V, items, o).errors) bad('slots', e);
  }
  return out;
}

// ---------- assets ----------
let mediaCache = { dir: null, m: null };
function mediaOf(pDir) {
  if (mediaCache.dir !== pDir) { let m = null; try { m = JSON.parse(fs.readFileSync(path.join(pDir, 'analysis', 'media.json'), 'utf8')); } catch {} mediaCache = { dir: pDir, m }; }
  return mediaCache.m;
}
/** A picture ref (lib:<id>, a job B-roll id, a job file, or a file under the Benefic folder) → "gfx/assets/<key>.<ext>" in the job
 *  (a still from a clip). null + a note when it can't be found. */
export function stageAsset(ref, pDir, notes = [], what = 'picture') {
  if (!ref) return null;
  const a = assetRefs(mediaOf(pDir), pDir).get(String(ref));
  let src = a?.path || null, kind = a?.probe?.kind || null;
  if (!src) { const f = path.isAbsolute(String(ref)) ? String(ref) : path.join(ROOT, String(ref)); if (fs.existsSync(f) && fs.statSync(f).isFile()) { src = f; kind = IMG.test(f) ? 'image' : 'video'; } }
  if (!src) { notes.push({ level: 'error', check: 'asset', msg: `${what}: "${ref}" not found (a lib:<id>, a job B-roll id, a job file, or a file under the Benefic folder)` }); return null; }
  const st = fs.statSync(src), key = crypto.createHash('sha1').update(`${src}|${st.size}|${Math.round(st.mtimeMs)}`).digest('hex').slice(0, 12);
  const dir = path.join(pDir, 'gfx', 'assets'); fs.mkdirSync(dir, { recursive: true });
  const isImg = kind === 'image' || IMG.test(src);
  const name = `${key}${isImg ? path.extname(src).toLowerCase() : '.jpg'}`, dest = path.join(dir, name);
  if (!fs.existsSync(dest)) {
    if (isImg) fs.copyFileSync(src, dest);
    else {
      const ss = Math.min(1, (a?.probe?.duration || 2) / 2);
      spawnSync(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', String(ss), '-i', src, '-frames:v', '1', '-vf', 'scale=960:-2', '-q:v', '3', dest], { windowsHide: true });
      if (!fs.existsSync(dest)) { notes.push({ level: 'error', check: 'asset', msg: `${what}: could not take a still from "${ref}"` }); return null; }
    }
  }
  return `gfx/assets/${name}`;
}
/** The logo for a spotlight: params.logo (any picture ref) > the job's client kit logo > profile.json brand.logo (M25).
 *  On a light card the logo made for light backgrounds comes first; on the dark variant the one for dark backgrounds. */
export function findLogo(pDir, ref, dark = false) {
  if (ref) return { ref, from: 'params.logo' };
  const pick = (L, from) => { if (!L) return null; const f = typeof L === 'string' ? L : dark ? L.dark || L.light : L.light || L.dark; return f ? { ref: f, from } : null; };
  const kit = kitLayer(pDir);
  const k = pick(kit?.brand?.logo, `the client kit "${kit?.id || kit?.name || '?'}"`); if (k) return k;
  let prof = null; try { prof = JSON.parse(fs.readFileSync(PROFILE, 'utf8')); } catch {}
  return pick(prof?.brand?.logo, 'profile.json brand.logo');
}

// ---------- the layout tester ----------
const ov = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** Head boxes (px) over [on, off]: each YuNet face box + the hair above it (head.mjs: 0.42 of the box) and a little chin. */
export function headBoxes(F, on, off, W, H, pDir = null) {
  const fr = (F?.frames || []).filter((x) => x.face && x.score !== 0 && x.t >= on - 0.25 && x.t <= off + 0.25);
  if (fr.length) return fr.map((x) => ({ t: x.t, x: (x.face.x - 0.12 * x.face.w) * W, y: (x.face.y - 0.42 * x.face.h) * H, w: 1.24 * x.face.w * W, h: 1.48 * x.face.h * H }));
  const hd = pDir ? headSync(pDir) : null;   // no box in the stretch: the head's extremes over the whole cut
  if (hd?.ok) return [{ t: null, x: hd.xMin * W, y: hd.headTop * H, w: (hd.xMax - hd.xMin) * W, h: (hd.chinLow - hd.headTop) * H, extremes: true }];
  return [];
}
/** The four placements, in order. bw/bh = the board's size in px at scale 1. */
export function layoutOptions({ format, W, H, bw, bh, safe, faceCx = 0.5 }) {
  const bottom = Math.round(H * 0.96), out = [], midX = (w) => (format === '9:16' ? safe.x + (safe.w - w) / 2 : (W - w) / 2);   // 9:16: centred in the safe width (clear of the side buttons)
  const fitY = (y, h) => Math.max(safe.y, Math.min(y, H - h - 4));
  if (format === '9:16') out.push({ id: 'A', what: 'in the safe zone', x: midX(bw), y: fitY(safe.y + safe.h - bh, bh), s: 1 });
  else { const right = faceCx < 0.5; out.push({ id: 'A', what: `beside the speaker (${right ? 'right' : 'left'})`, x: right ? safe.x + safe.w - bw : safe.x, y: safe.y + (safe.h - bh) / 2, s: 1 }); }
  out.push({ id: 'B', what: 'in the bottom zone, the speaker above', x: midX(bw), y: fitY(bottom - bh, bh), s: 1 });
  for (const s of [0.9, 0.8]) out.push({ id: `C${Math.round(s * 100)}`, what: `the bottom zone at ${Math.round(s * 100)} %`, x: midX(bw * s), y: fitY(bottom - bh * s, bh * s), s });
  return out.map((o) => ({ ...o, x: Math.round(o.x), y: Math.round(o.y), w: Math.round(bw * o.s), h: Math.round(bh * o.s) }));
}
/** Try the placements against the worst frame → { pick, why, tried, worst, conflict }. heads: headBoxes(); labelPx/minPx: px. */
export function testLayouts({ format, W, H, bw, bh, safe, heads, labelPx, minPx, margin = 12 }) {
  const cx = heads.length ? heads.reduce((a, b) => a + b.x + b.w / 2, 0) / heads.length / W : 0.5;
  const opts = layoutOptions({ format, W, H, bw, bh, safe, faceCx: cx });
  const tried = [];
  let pick = null;
  for (const o of opts) {
    const r = { x: o.x - margin, y: o.y - margin, w: o.w + 2 * margin, h: o.h + 2 * margin };
    let worst = null, wa = 0;
    for (const hb of heads) { const a = ov(r, hb); if (a > wa || (!worst && a === wa && (!worst || hb.w * hb.h > worst.w * worst.h))) { wa = a; worst = hb; } }
    if (!wa && heads.length) worst = heads.reduce((p, q) => (q.w * q.h > p.w * p.h ? q : p));   // nothing overlaps: report the biggest head
    const text = labelPx * o.s, offFrame = o.x < 0 || o.y < 0 || o.x + o.w > W || o.y + o.h > H;
    const faceOk = wa === 0, textOk = text >= minPx - 0.01;
    const at = worst ? (worst.extremes ? 'the head\'s extremes over the cut' : `the worst frame (${worst.t.toFixed(1)} s, head y ${Math.round(worst.y)}-${Math.round(worst.y + worst.h)})`) : 'no face in this stretch';
    const res = { ...o, faceOk, textOk, offFrame, overlap: +(wa / Math.max(1, o.w * o.h)).toFixed(3), text: Math.round(text), worstT: worst?.t ?? null, at };
    const bad = [offFrame && 'runs off the frame', !faceOk && `covers the head on ${at} (${Math.round(res.overlap * 100)} % of the board)`, !textOk && `text ${text.toFixed(1)} px, under the ${Math.round(minPx)} px minimum`].filter(Boolean);
    res.area = wa;
    res.why = `${o.id} (${o.what}, y ${o.y}-${o.y + o.h}${o.s !== 1 ? `, ${Math.round(o.s * 100)} %` : ''}): ${bad.length ? bad.join('; ') : `head clear on ${at}, text ${res.text} px`}`;
    tried.push(res);
    if (!pick && faceOk && textOk && !offFrame) pick = res;
  }
  const conflict = !pick;
  if (!pick) pick = tried.filter((x) => !x.offFrame && x.textOk).sort((a, b) => a.area - b.area)[0] || tried[tried.length - 1];
  const why = `${(conflict ? tried : tried.slice(0, tried.indexOf(pick) + 1)).map((x) => x.why).join(' → ')}${conflict ? ` → NEEDS A LOOK: no layout keeps the head clear; using ${pick.id} (least covered)` : ` → picked ${pick.id}`}`;
  return { pick, why, tried, conflict };
}

// ---------- resolve (gfx.mjs) ----------
/** Card templates fill the frame; a board gets its geometry, its place (the layout tester) and its pictures. Mutates and returns g.
 *  e = the gfx.json entry (e.items: per-item overrides, e.g. [{ "image": "lib:…" }]). */
export function kitResolve(g, b, e, C, F) {
  if (!KIT_TEMPLATES.includes(g.template)) return g;
  const notes = [], { W, H, format, pDir } = C, u = Math.min(W, H) / 1080;
  g.items.forEach((it, i) => {
    const s = b.items?.[i] || {}, o = (Array.isArray(e.items) && e.items[i]) || {};
    for (const k of ['slot', 'tone', 'size', 'key', 'style']) { const v = o[k] ?? s[k]; if (v != null) it[k] = v; }
    const vt = o.vt ?? s.vt; if (vt != null) it.vt = +Math.max(0, vt - g.on).toFixed(3);
    if (s.wt) it.wt = s.wt.map((x) => +Math.max(0, x - g.on).toFixed(3));
    const img = o.image ?? s.image; if (img) { const p = stageAsset(img, pDir, notes, `${g.id} item "${it.text}"`); if (p) it.image = p; }
  });
  if (CARD_TEMPLATES.includes(g.template)) {
    g.panel = true; g.layout = 'full'; g.region = { x: 0, y: 0, w: W, h: H }; g.avoid = null; g.reframe = null;
    if (g.template === 'flip' && g.dur > 6.05) notes.push({ level: 'warn', check: 'card', msg: `${g.id}: a flip-card run of ${g.dur.toFixed(1)} s; keep a run under 6 s, then back to the face` });
    if (g.template === 'paper' && g.params?.image) { const p = stageAsset(g.params.image, pDir, notes, `${g.id} params.image`); g.params = { ...g.params, image: p || undefined }; }
    if (g.template === 'spotlight') {
      if (g.variant && !SPOTLIGHT_VARIANTS.includes(g.variant)) notes.push({ level: 'error', check: 'card', msg: `${g.id}: spotlight variant "${g.variant}" is not one of ${SPOTLIGHT_VARIANTS.join(', ')}` });
      const L = findLogo(pDir, g.params?.logo, g.variant === 'dark');
      if (L) { g.logo = stageAsset(L.ref, pDir, notes, `${g.id} logo (${L.from})`); g.logoFrom = L.from; }
      else notes.push({ level: 'warn', check: 'logo', msg: `${g.id}: no logo (params.logo, a client kit logo or profile.json brand.logo): the brand name is drawn instead` });
      if (g.variant === 'handoff') { if (g.params?.logo2) g.logo2 = stageAsset(g.params.logo2, pDir, notes, `${g.id} params.logo2`); else notes.push({ level: 'warn', check: 'logo', msg: `${g.id}: handoff with one logo (give params.logo2 for the second brand)` }); }
    }
  } else {   // the board
    const V = g.variant || BOARD_KIND_VARIANT[b.kind] || 'top5';
    if (!BC.VARIANTS.includes(V)) notes.push({ level: 'error', check: 'board', msg: `${g.id}: board "${V}" is not one of ${BC.VARIANTS.join(', ')}` });
    g.variant = V;
    const P = g.params || {}, opt = { title: !!g.title, order: P.order, rows: P.rows, tiers: P.tiers, columns: P.columns, cols: P.cols };
    g.items.forEach((it, k) => { if (it.slot == null && Array.isArray(P.slots) && P.slots[k] != null) it.slot = P.slots[k]; });   // gfx.json params.slots
    const Gm = BC.geometry(V, g.items, opt);
    for (const m of Gm.assign.errors) notes.push({ level: 'error', check: 'board', msg: `${g.id}: ${m}` });
    for (const [k, x] of BC.times(V, g.items, g.dur).entries()) if (x.show < 0.5) notes.push({ level: 'warn', check: 'board', msg: `${g.id}: "${g.items[k].text}" shows large only ${x.show.toFixed(2)} s before it shrinks into its slot (the next item comes too soon)` });
    const lastLand = Math.max(0, ...BC.times(V, g.items, g.dur).map((x) => x.land));
    if (lastLand > g.dur - 0.7) notes.push({ level: 'warn', check: 'board', msg: `${g.id}: the last item lands ${(g.dur - lastLand).toFixed(2)} s before the board goes: end the beat a few words later so the full board holds` });
    const bw = Math.round(Gm.w * u), bh = Math.round(Gm.h * u);
    const heads = headBoxes(F, g.on, g.off, W, H, pDir);
    const L = testLayouts({ format, W, H, bw, bh, safe: g.safe, heads, labelPx: Gm.labelPx * u, minPx: (+P.minText || 32) * u });
    const p = L.pick;
    g.board = { variant: V, option: p.id, scale: p.s, why: L.why, conflict: L.conflict, tried: L.tried.map(({ id, x, y, w, h, s, faceOk, textOk, overlap, text, worstT }) => ({ id, x, y, w, h, s, faceOk, textOk, overlap, text, worstT })) };
    g.region = { x: p.x, y: p.y, w: bw, h: bh };
    g.placed = { x: p.x, y: p.y, w: bw, h: bh, scale: p.s, conflict: false, moved: null };
    g.panel = false; g.avoid = null; g.reframe = null;
    if (p.y + p.h > g.safe.y + g.safe.h) g.safe = { ...g.safe, h: p.y + p.h - g.safe.y + 2 };   // B / C sit in the bottom zone on purpose (the tester chose it)
    if (L.conflict) notes.push({ level: 'warn', check: 'board', msg: `${g.id}: NEEDS A LOOK: no board layout keeps the head clear (${L.why})` });
    log(`  board ${g.id} (${V}): layout ${p.id}: ${L.why}`);
  }
  if (notes.length) g.notes = notes;
  return g;
}
