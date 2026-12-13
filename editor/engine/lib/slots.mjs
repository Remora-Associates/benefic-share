// M30 piece 3: picture slots. One picture at a time in a box at a fixed line by the head, switched on phrases (the overhead /
// below-head explainer, tiktok pictures, yap-and-show cards, rapid-list cards, natural-story boxes all use it).
// Declared in the beat map as its own treatment (plan/beatmap.json; word numbers are the cut's, conform/words.json):
//   { "id": "B09", "first": 130, "last": 155, "treatment": "picture", "why": "...",
//     "slot": { "anchor": "overhead", "aspect": "16:9", "layout": "single", "style": "plain", "hide_media_on_zoom": true,
//               "pictures": [ { "asset": "assets/found/B09/1-openverse.jpg", "from": 131, "fx": 0.5, "fy": 0.4 },
//                             { "asset": "lib:abc123", "from": "cap-w140", "in": 2.0 },          (a clip plays muted from 2 s)
//                             { "query": "espresso machine", "from": 147 } ] } }                 (benefic assets hunts it)
//   anchor  9:16: overhead (bottom edge on head.json lines.overhead) · chin (top edge on lines.chin) · card-above / card-below
//           (above / below the caption card: captions.y, else the chin line) · 16:9: side (default) / overhead (top) / chin
//           (bottom): the box sits beside the head on the side away from the face (head.json xMin / xMax)
//   layout  single (one box, pictures hard-cut in turn) · screen (one big card, a screenshot: fy 0 by default) ·
//           trio (3 cards in a row) · grid (2×2): card k shows picture k from its phrase to the end of the beat
//   aspect  "w:h" of each box (defaults: overhead / card-* 16:9, chin 4:3, trio 9:16, grid 4:3, screen 16:10, 16:9 side 1:1)
//   fx, fy  where the crop aims inside the picture (0-1, default 0.5 / 0.5)
//   style   plain (square corners, no shadow; single default) · card (rounded corners + soft shadow; trio / grid / screen default)
//   from    a word number or a caption id "cap-w<N>"; the picture's start snaps to the start of the caption phrase it falls in
//   hide_media_on_zoom  (default true) no box while a punch-in or push from gfx.json "moves" is on
//   w, h    M31: the box's largest size, px at 1080 on the frame's short side (below-head: w 630 + aspect 630:485; overhead: w 570, h 340)
//   minH    M31: the smallest box height (px at 1080) the style accepts; under it the beat is refused, naming slot.instead
//           (below-head: minH 300, instead "overhead-explainer")
//   onCut   M31: true = a picture whose phrase starts just after a cut (≤ 0.25 s) switches ON the cut itself, so the new picture
//           lands with the jump and hides it (the phrase-picture styles)
//   aspect "auto"  M31: each picture gets a box of its own shape (inside w × h), bottom- or top-anchored like the slot (overhead)
//   z       "front" (default: the box never touches the face) · "behind" (M30 piece 4: the box sits behind the person, who is cut out
//           on top with the whole-reel matte; the box reaches `tuck` (default 0.06 of the frame) past its line into the head)
//   a picture with alpha (a cut-out PNG from benefic matte --still) keeps it: fitted whole inside the box, see-through around it
// Drawn by ffmpeg (never inside the HTML page, which is screenshotted per frame): each picture is conformed to its box once
// (gfx/slots/<id>-<w>x<h>.mp4), then overlaid above the B-roll and under the graphics and captions, in the graphics composite
// (preview) and the export (delivery) from the same gfx/spec.json "slots".
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, log, runOk, readJSON, writeJSON, exists, ensureDir, renameRetry, canvasSize } from './util.mjs';
import { PY } from './stt.mjs';
import { assetRefs } from './assetref.mjs';
import { headMetrics, headSync } from './head.mjs';
import { spawnSync } from 'node:child_process';
import { FFPROBE } from './util.mjs';
import { buildPhrases, MODES } from './captions.mjs';

export const SLOT_ANCHORS = { '9:16': ['overhead', 'chin', 'card-above', 'card-below'], '16:9': ['side', 'overhead', 'chin'] };
export const SLOT_LAYOUTS = { single: { cols: 1, rows: 1 }, screen: { cols: 1, rows: 1 }, trio: { cols: 3, rows: 1 }, grid: { cols: 2, rows: 2 } };
// where a box may go (fractions): 9:16 keeps off the app's right-hand buttons and the bottom caption/handle area, may go higher
// than graphics (top ≥ y 130 at 1920, the pack's rule); 16:9 keeps a plain margin and leaves the bottom fifth to the captions
const SAFE = { '9:16': { x0: 0.056, x1: 0.861, y0: 0.068, y1: 0.88 }, '16:9': { x0: 0.05, x1: 0.95, y0: 0.07, y1: 0.80 } };
const MAXH = { '9:16': { single: 0.34, screen: 0.40, trio: 0.34, grid: 0.40 }, '16:9': { single: 0.62, screen: 0.72, trio: 0.5, grid: 0.72 } };
const MIN_SHORT = { one: 0.18, many: 0.12 };   // the smallest box that reads: its short side as a share of the frame's short side
export const SLOT_LIMITS = { minPictureHold: 0.5, maxPictureDur: 12 };
const r4 = (x) => +(+x).toFixed(4);
const even = (x) => Math.max(2, Math.round(x / 2) * 2);
const pct = (x) => `${Math.round(x * 100)} %`;

export function parseAspect(a) {
  if (typeof a === 'number' && a > 0) return a;
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)\s*$/.exec(String(a || ''));
  return m && +m[1] > 0 && +m[2] > 0 ? +m[1] / +m[2] : null;
}
const defaultAspect = (format, layout, anchor) => (layout === 'trio' ? '9:16' : layout === 'grid' ? '4:3' : layout === 'screen' ? '16:10' : format === '16:9' ? '1:1' : anchor === 'chin' ? '4:3' : '16:9');
export const slotStyle = (slot) => slot?.style || (['trio', 'grid', 'screen'].includes(slot?.layout) ? 'card' : 'plain');

/** A picture's word: an integer word number or "cap-w<N>" (the caption phrase that starts on word N). */
export function pictureWord(from) {
  if (Number.isInteger(from)) return from;
  const m = /^cap-w(\d+)$/.exec(String(from ?? ''));
  return m ? +m[1] : null;
}

/** Where the caption card sits by default (px): captions.y if set, else just under the chin line (9:16) / the bottom (16:9). */
export function capBand(format, W, H, head, capOpts = {}) {
  const M = MODES[capOpts.look], size = (capOpts.size?.[format] || M?.size?.[format === '9:16' ? 0 : 1] || (format === '9:16' ? 74 : 60)) * (Math.min(W, H) / 1080);
  const lines = Math.min(2, Math.max(1, M?.rows?.[1] ?? capOpts.maxLines ?? 2));   // M31: a one-line mode (phrase-1-3) leaves no empty second line
  const hgt = lines * size * (capOpts.lineHeight || 1.12) + size * 0.3;
  const cy = capOpts.y != null ? capOpts.y * H : format === '9:16' ? (head?.lines?.chin ?? 0.7) * H + hgt / 2 : 0.86 * H;
  return { top: cy - hgt / 2, bottom: cy + hgt / 2, h: hgt };
}

/** The boxes of a slot, px at W×H: { ok, why?, anchor, layout, aspect, cards: [{x,y,w,h}] (px), boxes: same in fractions }. */
export function slotGeometry(slot, format, W, H, head, capOpts = {}, picAspect = null) {
  const fail = (why) => ({ ok: false, why });
  const layout = slot?.layout || 'single', LY = SLOT_LAYOUTS[layout];
  if (!LY) return fail(`layout "${layout}" is not single, trio, grid or screen`);
  const anchor = slot.anchor || (format === '9:16' ? 'overhead' : 'side');
  if (!SLOT_ANCHORS[format]?.includes(anchor)) return fail(`anchor "${anchor}" does not exist in ${format} (use ${SLOT_ANCHORS[format].join(', ')})`);
  const auto = slot.aspect === 'auto', aspectStr = auto ? (picAspect ? `${+picAspect.toFixed(4)}:1` : '16:9') : slot.aspect || defaultAspect(format, layout, anchor), a = parseAspect(aspectStr);   // M31 auto: the picture's own shape
  if (!a || a < 0.3 || a > 4) return fail(`aspect "${slot.aspect}" is not a shape like 1:1, 4:5 or 16:9`);
  if (!head?.ok || !head.lines) return fail(`no head measurements for this cut (analysis/head.json${head?.why ? `: ${head.why}` : ''}): a slot is placed from the head`);
  const S = SAFE[format], gap = Math.round(0.012 * H), cg = Math.round(0.018 * Math.min(W, H));
  const behind = slot.z === 'behind', tuck = behind ? Math.max(0, Math.min(0.3, +(slot.tuck ?? 0.06))) : 0;   // M30 piece 4
  let rx0, rx1, ry0, ry1, va, where;
  if (format === '9:16') {
    const half = Math.min(W / 2 - S.x0 * W, S.x1 * W - W / 2); rx0 = W / 2 - half; rx1 = W / 2 + half;
    const band = capBand(format, W, H, head, capOpts);
    if (anchor === 'overhead') { ry0 = S.y0 * H; ry1 = (head.lines.overhead + tuck) * H; va = 'bottom'; where = behind ? 'above and behind the head' : 'above the head'; }
    else if (anchor === 'chin') { ry0 = (head.lines.chin - tuck) * H; ry1 = S.y1 * H; va = 'top'; where = behind ? 'below the chin, behind the shoulders' : 'below the chin'; }
    else if (anchor === 'card-below') { ry0 = band.bottom + gap; ry1 = S.y1 * H; va = 'top'; where = 'below the caption card'; }
    else { ry0 = S.y0 * H; ry1 = band.top - gap; va = 'bottom'; where = 'above the caption card'; }
  } else {
    const right = (head.cx ?? 0.5) < 0.5;   // the face on the left: the box goes on the right, and the other way round
    const sg = Math.round(0.03 * W);   // hair and shoulders reach past the face box: a wider gap at the side
    rx0 = right ? (head.xMax - tuck) * W + sg : S.x0 * W; rx1 = right ? S.x1 * W : (head.xMin + tuck) * W - sg;
    ry0 = S.y0 * H; ry1 = S.y1 * H; va = anchor === 'overhead' ? 'top' : anchor === 'chin' ? 'bottom' : 'middle';
    where = `beside the head (${right ? 'right' : 'left'} of the face)`;
  }
  const rw = rx1 - rx0, rh = ry1 - ry0;
  if (rw <= 0 || rh <= 0) return fail(`there is no room ${where} (the head fills that part of the frame)`);
  const u = Math.min(W, H) / 1080;
  const availW = Math.min(rw, slot.w > 0 ? slot.w * u : Infinity), availH = Math.min(rh, MAXH[format][layout] * H, slot.h > 0 ? slot.h * u : Infinity);   // M31: w / h caps
  let cw = (availW - (LY.cols - 1) * cg) / LY.cols, ch = cw / a;
  if (LY.rows * ch + (LY.rows - 1) * cg > availH) { ch = (availH - (LY.rows - 1) * cg) / LY.rows; cw = ch * a; }
  cw = even(cw); ch = even(ch);
  const minS = Math.round((LY.cols * LY.rows > 1 ? MIN_SHORT.many : MIN_SHORT.one) * Math.min(W, H));
  if (Math.min(cw, ch) < minS) {
    const what = LY.cols * LY.rows > 1 ? `each ${layout} card` : 'the box';
    return fail(`${what} would be ${cw}×${ch} px ${where} at ${W}×${H} (room ${Math.round(rw)}×${Math.round(rh)} px, ${pct(rh / H)} of the frame tall); the smallest that reads is ${minS} px on its short side: use another anchor${format === '9:16' ? ' (overhead ↔ chin)' : ''}, ${LY.cols * LY.rows > 1 ? 'the single layout' : 'a wider or taller aspect'}, or no slot here`);
  }
  if (slot.minH > 0 && ch < slot.minH * u) return fail(`the box would be ${cw}×${ch} px ${where} at ${W}×${H}, under this style's ${Math.round(slot.minH * u)} px minimum height${slot.instead ? `: use ${slot.instead} instead` : ': use another anchor or style'}`);   // M31
  const bw = LY.cols * cw + (LY.cols - 1) * cg, bh = LY.rows * ch + (LY.rows - 1) * cg;
  const bx = Math.round(behind && format === '16:9' ? ((head.cx ?? 0.5) < 0.5 ? rx0 : rx1 - bw) : rx0 + (rw - bw) / 2), by = Math.round(va === 'top' ? ry0 : va === 'bottom' ? ry1 - bh : ry0 + (rh - bh) / 2);   // a 16:9 behind box hugs the head
  const cards = [];
  for (let r = 0; r < LY.rows; r++) for (let c = 0; c < LY.cols; c++) cards.push({ x: bx + c * (cw + cg), y: by + r * (ch + cg), w: cw, h: ch });
  // the face rectangle over the whole cut (head extremes): no box may touch it
  const face = { x: head.xMin * W, y: head.headTop * H, w: (head.xMax - head.xMin) * W, h: (head.chinLow - head.headTop) * H };
  const ov = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
  if (!behind && cards.some((c) => ov(c, face))) return fail(`the box ${where} would cover the face (head from ${pct(head.headTop)} to ${pct(head.chinLow)} of the height): ${anchor.startsWith('card') ? 'move the caption card (captions.y) or ' : ''}use another anchor`);
  return { ok: true, anchor, layout, aspect: aspectStr, z: behind ? 'behind' : 'front', region: { x: Math.round(rx0), y: Math.round(ry0), w: Math.round(rw), h: Math.round(rh) }, cards, boxes: cards.map((c) => ({ x: r4(c.x / W), y: r4(c.y / H), w: r4(c.w / W), h: r4(c.h / H) })) };
}

/** Beat-map check of one picture beat (called from validatePlan). Sets b.anchor (the first picture's word) on the work copy.
 *  Returns { errors: [{check, msg}], window: [on, off] | null }. ctx = { head, capOpts }; refs = assetRefs (or a Set). */
export function checkPictureBeat(b, words, duration, L, format, ctx = {}, refs = new Set()) {
  const errs = [], bad = (msg) => errs.push({ check: 'slot', msg: `${b.id}: ${msg}` });
  const s = b.slot, LIM = { ...SLOT_LIMITS, ...L };
  if (!s || typeof s !== 'object') { bad('a picture beat needs "slot": { anchor, aspect, layout, pictures: [...] }'); return { errors: errs, window: null }; }
  const pics = Array.isArray(s.pictures) ? s.pictures : [];
  if (!pics.length) bad('slot.pictures is empty: name at least one picture (asset or query, from)');
  const LY = SLOT_LAYOUTS[s.layout || 'single'];
  if (s.z != null && !['front', 'behind'].includes(s.z)) bad(`z "${s.z}" is not front or behind`);
  if (s.tuck != null && !(s.tuck >= 0 && s.tuck <= 0.3)) bad('tuck must be between 0 and 0.3 (a share of the frame)');
  if (LY && LY.cols * LY.rows > 1 && pics.length > LY.cols * LY.rows) bad(`the ${s.layout} layout has ${LY.cols * LY.rows} cards but ${pics.length} pictures are listed`);
  const ws = pics.map((p) => pictureWord(p.from));
  pics.forEach((p, k) => {
    const n = `picture ${k + 1}`;
    if (!p.asset && !p.query) bad(`${n} needs "asset" (a B-roll id, lib:<id> or a job file) or "query" (what to find: benefic assets hunts it)`);
    else if (p.asset && !refs.has(p.asset)) bad(`${n}: "${p.asset}" is not in this job, the library (lib:<id>) or a job file`);
    const w = ws[k];
    if (w == null) bad(`${n}: "from" must be a word number or a caption id like cap-w${b.first}`);
    else if (w < b.first || w > b.last) bad(`${n}: word ${w} is outside the beat (${b.first}-${b.last})`);
    else if (k && ws[k - 1] != null && w <= ws[k - 1]) bad(`${n}: word ${w} does not come after picture ${k}'s word ${ws[k - 1]}`);
    for (const f of ['fx', 'fy']) if (p[f] != null && !(p[f] >= 0 && p[f] <= 1)) bad(`${n}: ${f} must be between 0 and 1`);
  });
  for (const f of ['w', 'h', 'minH']) if (s[f] != null && !(s[f] > 0 && s[f] <= 1920)) bad(`slot.${f} must be a size in px at 1080 (1-1920)`);
  if (s.aspect === 'auto' && LY && LY.cols * LY.rows > 1) bad('aspect "auto" is for the single layout (one picture at a time)');
  if (errs.length) return { errors: errs, window: null };
  b.anchor = ws[0];
  const on = words[ws[0]].start, off = Math.min(duration, words[b.last].end + (L.tail ?? 0.6));
  const single = !LY || LY.cols * LY.rows === 1;
  ws.forEach((w, k) => {   // each picture must stay long enough to be seen (single / screen: until the next one; cards: to the end)
    const t = words[w].start, end = single && k + 1 < ws.length ? words[ws[k + 1]].start : off;
    if (end - t < LIM.minPictureHold) bad(`picture ${k + 1} is on screen ${(end - t).toFixed(2)} s, under ${LIM.minPictureHold} s: give it a later phrase or drop one`);
  });
  if (off - on > LIM.maxPictureDur) bad(`the slot is on screen ${(off - on).toFixed(1)} s, over ${LIM.maxPictureDur} s: split it into two beats with a clean face between`);
  const [GW, GH] = canvasSize(format, ctx.size?.[0], ctx.size?.[1]);   // BE8 (audit #6 follow-up): the cut's own canvas (4:5 = 1080x1350), as the graphics stage draws it
  if (s.aspect === 'auto') {   // M31: every picture's own shape must fit (one without a file yet: checked as 16:9)
    const seen = new Set();
    for (const p of pics) { const f = refs.get?.(p.asset)?.path, pa = f ? pictureAspect(f) : null, geo = slotGeometry(s, format, GW, GH, ctx.head, ctx.capOpts || {}, pa); if (!geo.ok && !seen.has(geo.why)) { seen.add(geo.why); bad(`${p.asset || p.query}: ${geo.why}`); } }
  } else {
    const geo = slotGeometry(s, format, GW, GH, ctx.head, ctx.capOpts || {});
    if (!geo.ok) bad(geo.why);
  }
  return { errors: errs, window: [on, off] };
}

/** The timed form (beatmap.timed.json): pictures with their word, time and crop. */
export function timeSlot(b, words) {
  const s = b.slot || {};
  return { anchor: s.anchor || null, aspect: s.aspect || null, layout: s.layout || 'single', style: slotStyle(s), hide_media_on_zoom: s.hide_media_on_zoom !== false, ...(s.z === 'behind' ? { z: 'behind', tuck: s.tuck ?? null } : {}), ...Object.fromEntries(['w', 'h', 'minH', 'instead', 'onCut'].filter((k) => s[k] != null).map((k) => [k, s[k]])),
    pictures: (s.pictures || []).map((p) => { const w = pictureWord(p.from); return { asset: p.asset || null, query: p.query || null, word: w, cap: typeof p.from === 'string' ? p.from : null, t: +words[w].start.toFixed(3), fx: p.fx ?? 0.5, fy: p.fy ?? (s.layout === 'screen' ? 0 : 0.5), in: p.in ?? null }; }) };
}

/** Face boxes + head metrics for a cut, for the beat map (before the graphics stage has run). Same cache as the graphics stage. */
export async function ensureHead(job, pDir) {
  const video = path.join(pDir, 'conform', 'cut.mp4'), f = path.join(pDir, 'analysis', 'faces.json');
  if (!exists(video)) return null;
  const st = fs.statSync(video), key = `${st.size}-${Math.round(st.mtimeMs)}`;
  const old = await readJSON(f);
  if (old?.key !== key) {
    log('  face boxes for the picture slots (YuNet, every 0.5 s)…');
    await runOk(PY, [path.join(ROOT, 'engine', 'py', 'faces.py'), video, f, '0.5', FFMPEG], 'face detection', { env: { PYTHONIOENCODING: 'utf-8' }, lock: 'gpu' });
    const j = await readJSON(f); j.key = key; await writeJSON(f, j);
  }
  return headMetrics(job);
}

/** Moves that hide the slot (punch-ins and pushes). */
const zoomWindows = (moves) => (moves || []).filter((m) => m.kind === 'punch' || m.kind === 'push' || m.kind === 'step').map((m) => [+m.from, +m.to]);   // M31: a word step hides it too (the pack: "hidden during every zoom")

/** M31: a picture's shape (w / h) from its file, or null. Cached per file + mtime. */
const ASPECTS = new Map();
export function pictureAspect(file) {
  try {
    const k = `${file}|${fs.statSync(file).mtimeMs}`;
    if (!ASPECTS.has(k)) { const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' }); const [w, h] = String(r.stdout || '').trim().split(/[,s]/).map(Number); ASPECTS.set(k, w > 0 && h > 0 ? w / h : null); }
    return ASPECTS.get(k);
  } catch { return null; }
}
function subtract(win, cuts) {
  let out = [win];
  for (const [a, b] of cuts) out = out.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e]] : [...(a > s ? [[s, a]] : []), ...(b < e ? [[b, e]] : [])]));
  return out.filter(([s, e]) => e - s > 0.02);
}

/** Graphics stage: the timed picture beats → slots with their boxes, files and windows. { slots, errors, warnings, head }. */
export async function slotsFor(job, C, { cfg = {}, moves = [], capOpts = {} } = {}) {
  const beats = (C.timed?.beats || []).filter((b) => b.treatment === 'picture' && !(cfg.skip || []).includes(b.id));
  const out = { slots: [], errors: [], warnings: [], head: null };
  if (!beats.length) return out;
  const head = await headMetrics(job).catch(() => headSync(C.pDir));
  out.head = head;
  const media = await readJSON(path.join(C.pDir, 'analysis', 'media.json')), refs = assetRefs(media, C.pDir);
  let phrases = [];
  try { phrases = buildPhrases(C.words, capOpts, C.format); } catch { phrases = []; }
  const starts = phrases.map((p) => ({ i0: pictureWord(p.id), s: p.s, id: p.id })).filter((p) => p.i0 != null).sort((a, b) => a.i0 - b.i0);
  const fr = (t) => Math.round(t * C.fps) / C.fps;
  const zooms = zoomWindows(moves);
  const cutsAt = (C.tl?.tracks?.V1 || []).slice(1).map((v) => v.recIn / C.fps);   // M31 onCut
  for (const b of beats) {
    const s = b.slot || {}, geo = slotGeometry(s, C.format, C.W, C.H, head, capOpts);
    if (!geo.ok) { out.errors.push({ check: 'slot', msg: `${b.id}: ${geo.why}` }); continue; }
    const off = fr(b.off), single = SLOT_LAYOUTS[geo.layout].cols * SLOT_LAYOUTS[geo.layout].rows === 1;
    // each picture starts on the start of the caption phrase it falls in (never before the beat or the picture before it)
    let prev = -1;
    const ts = s.pictures.map((p) => {
      let t = p.t;
      const ph = p.cap ? starts.find((x) => x.id === p.cap) : [...starts].reverse().find((x) => x.i0 <= p.word);
      if (ph && ph.i0 >= b.first && ph.s >= prev + SLOT_LIMITS.minPictureHold) t = ph.s;   // (a phrase that began too close to the picture before: the picture's own word)
      t = Math.max(t, prev + SLOT_LIMITS.minPictureHold);
      if (s.onCut) {   // M31: land with the jump (the picture's own word, or its phrase, starts ≤ 0.25 s after a cut)
        const near = (x0) => cutsAt.filter((x) => x <= x0 + 0.02 && x0 - x <= 0.25 && x >= prev + SLOT_LIMITS.minPictureHold).pop();
        const j = near(p.t) ?? near(t); if (j != null) t = j;
      }
      prev = t; return fr(t);
    });
    const cards = s.pictures.map((p, k) => {
      const a = refs.get(p.asset);
      if (!a) out.errors.push({ check: 'slot', msg: `${b.id}-P${k + 1}: picture ${p.asset ? `"${p.asset}" not found` : `"${p.query}" has no file yet`} (find one: benefic assets ${job} --beat ${b.id}, then --pick ${b.id}-P${k + 1}-1)` });
      const on = ts[k], cOff = single && k + 1 < ts.length ? ts[k + 1] : off;
      let box = single ? geo.boxes[0] : geo.boxes[k];
      if (s.aspect === 'auto' && a?.path) { const g2 = slotGeometry(s, C.format, C.W, C.H, head, capOpts, pictureAspect(a.path)); if (g2.ok) box = g2.boxes[0]; else out.errors.push({ check: 'slot', msg: `${b.id}-P${k + 1}: ${g2.why}` }); }   // M31: its own shape
      const windows = s.hide_media_on_zoom === false ? [[on, cOff]] : subtract([on, cOff], zooms).filter(([x, y], i, all) => all.length === 1 || y - x >= SLOT_LIMITS.minPictureHold);   // M31: a scrap left by a zoom (under 0.5 s) never flashes
      if (!windows.length) out.warnings.push({ check: 'slot', msg: `${b.id}-P${k + 1}: a zoom covers the whole time of this picture, so it never shows` });
      return { id: `${b.id}-P${k + 1}`, asset: p.asset || null, query: p.query || null, src: a?.path || null, kind: a?.probe?.kind === 'video' ? 'video' : 'image', ...(a?.path && hasAlpha(a.path) ? { alpha: true } : {}), on: +on.toFixed(3), off: +cOff.toFixed(3), windows: windows.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]), box, fx: p.fx ?? 0.5, fy: p.fy ?? 0.5, in: p.in ?? 0 };
    });
    out.slots.push({ id: b.id, anchor: geo.anchor, layout: geo.layout, aspect: geo.aspect, style: slotStyle(s), ...(geo.z === 'behind' ? { z: 'behind' } : {}), on: cards[0]?.on ?? fr(b.on), off, boxes: geo.boxes, cards, said: b.said });
  }
  return out;
}

/** For the caption placer: every card as a box captions keep out of (px at W×H). */
export const slotRects = (slots, W, H) => (slots || []).flatMap((s) => s.cards.map((c) => ({ on: c.on, off: s.off, treatment: 'overlay', layout: 'slot', rect: { x: c.box.x * W, y: c.box.y * H, w: c.box.w * W, h: c.box.h * H } })));

/** Measured: no shown caption phrase on a slot box (errors in the graphics report's shape). */
export function captionHits(phrases, size, maxW, slots, W, H) {
  const out = [], ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const p of phrases.filter((x) => x.y != null)) {
    const hgt = p.lines * size * 1.12 + size * 0.3, r = { x: (W - maxW) / 2, y: p.y * H - hgt / 2, w: maxW, h: hgt };
    for (const s of slots) for (const c of s.cards) if (c.on < p.e && s.off > p.s && ov(r, { x: c.box.x * W, y: c.box.y * H, w: c.box.w * W, h: c.box.h * H })) out.push({ check: 'captions', msg: `caption "${p.words.map((w) => w.text).join(' ')}" covers the picture box ${c.id}` });
  }
  return out;
}

// ---------- drawing (ffmpeg) ----------
/** A rounded-corner mask (PGM) and a soft shadow (PAM, black + alpha) for a card w×h. */
async function cardArt(w, h, dir) {
  const r = Math.round(0.06 * Math.min(w, h)), m = Math.round(0.09 * Math.min(w, h));
  const maskF = path.join(dir, `mask-${w}x${h}.pgm`), shF = path.join(dir, `shadow-${w}x${h}.pam`);
  const sd = (x, y, W0, H0, rr) => { const qx = Math.abs(x - W0 / 2) - (W0 / 2 - rr), qy = Math.abs(y - H0 / 2) - (H0 / 2 - rr); return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr; };
  if (!exists(maskF)) {
    const px = Buffer.alloc(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - sd(x + 0.5, y + 0.5, w, h, r))));
    await fsp.writeFile(maskF, Buffer.concat([Buffer.from(`P5\n${w} ${h}\n255\n`), px]));
  }
  const SW = w + 2 * m, SH = h + 2 * m;
  if (!exists(shF)) {
    const px = Buffer.alloc(SW * SH * 4);
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      const d = sd(x + 0.5 - m, y + 0.5 - m, w, h, r), k = d <= 0 ? 1 : Math.max(0, 1 - d / m);
      px[(y * SW + x) * 4 + 3] = Math.round(255 * 0.42 * k * k);
    }
    await fsp.writeFile(shF, Buffer.concat([Buffer.from(`P7\nWIDTH ${SW}\nHEIGHT ${SH}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), px]));
  }
  return { maskF, shF, m, dx: Math.round(m * 0.3), dy: Math.round(m * 0.45) };
}

/** A PNG whose colour type carries alpha (RGBA or grey + alpha), read from its header (M30 piece 4: cut-outs). */
export function hasAlpha(file) {
  if (!/\.png$/i.test(file)) return false;
  try { const fd = fs.openSync(file, 'r'), b = Buffer.alloc(26); fs.readSync(fd, b, 0, 26, 0); fs.closeSync(fd); return b.toString('latin1', 12, 16) === 'IHDR' && (b[25] === 6 || b[25] === 4); } catch { return false; }
}

/** One picture conformed to its box at W×H: exactly its time on screen, cropped on fx/fy, a clip muted (looped if short). */
export async function conformCard(card, W, H, fps, dir) {
  if (!card.src || !exists(card.src)) throw new BeneficError(`${card.id}: picture ${card.asset || card.query || '?'} has no file`, 'Find one with benefic assets <job> --beat <beat>, pick it, and run the plan stage again.');
  const w = even(card.box.w * W), h = even(card.box.h * H), need = Math.max(1 / fps, card.off - card.on);
  if (card.alpha) {   // M30 piece 4: a cut-out keeps its alpha: fitted whole (centred, fx/fy shift it), one RGBA PNG looped by the composite
    const outP = path.join(dir, `${card.id}-${w}x${h}.png`);
    const keyP = crypto.createHash('sha1').update(JSON.stringify([card.src, fs.statSync(card.src).mtimeMs, w, h, card.fx, card.fy, 'alpha', 1])).digest('hex').slice(0, 12);
    if ((await readJSON(outP + '.json'))?.key === keyP && exists(outP)) return { file: outP, w, h, alpha: true };
    await ensureDir(dir);
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', card.src, '-frames:v', '1', '-vf', `scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad=${w}:${h}:(ow-iw)*${card.fx}:(oh-ih)*${card.fy}:color=black@0`, outP + '.part.png'], `picture ${card.id}`);
    await renameRetry(outP + '.part.png', outP);
    await writeJSON(outP + '.json', { key: keyP, id: card.id, w, h, alpha: true });
    return { file: outP, w, h, alpha: true };
  }
  const out = path.join(dir, `${card.id}-${w}x${h}.mp4`);
  const key = crypto.createHash('sha1').update(JSON.stringify([card.src, fs.statSync(card.src).mtimeMs, w, h, fps, need.toFixed(3), card.fx, card.fy, card.in, card.kind, 1])).digest('hex').slice(0, 12);
  if ((await readJSON(out + '.json'))?.key === key && exists(out)) return { file: out, w, h };
  await ensureDir(dir);
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:(iw-${w})*${card.fx}:(ih-${h})*${card.fy},setsar=1,fps=${fps},format=yuv420p`;
  const input = card.kind === 'video' ? ['-ss', String(+card.in || 0), '-stream_loop', '-1', '-i', card.src] : ['-loop', '1', '-framerate', String(fps), '-i', card.src];
  const tmp = out.replace(/\.mp4$/, '.part.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...input, '-an', '-vf', vf, '-t', need.toFixed(3), '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-g', String(Math.round(fps)), '-pix_fmt', 'yuv420p', tmp], `picture ${card.id}`);
  await renameRetry(tmp, out);
  await writeJSON(out + '.json', { key, id: card.id, w, h, need: +need.toFixed(3) });
  return { file: out, w, h };
}

/** ffmpeg graph: every slot card over the picture in its windows. S = { f, inputs, cur, idx } (the composite's state). */
export async function slotGraph(S, slots, W, H, fps, dir) {
  for (const s of slots || []) for (const c of s.cards) {
    if (!c.windows?.length) continue;
    const { file, w, h, alpha } = await conformCard(c, W, H, fps, dir);
    const X = Math.round(c.box.x * W), Y = Math.round(c.box.y * H);
    const en = `enable='${c.windows.map(([a, b]) => `between(t,${a.toFixed(4)},${(b - 0.001).toFixed(4)})`).join('+')}'`;
    const off = c.on.toFixed(4);
    if (s.style === 'card') {
      const art = await cardArt(w, h, dir);
      S.inputs.push('-itsoffset', off, '-loop', '1', '-framerate', String(fps), '-i', art.shF); const si = S.idx++;
      S.f.push(`[${si}:v]format=rgba[sh${si}]`, `${S.cur}[sh${si}]overlay=${X - art.m + art.dx}:${Y - art.m + art.dy}:${en}[so${si}]`); S.cur = `[so${si}]`;
      S.inputs.push('-itsoffset', off, ...(alpha ? ['-loop', '1', '-framerate', String(fps), '-t', (c.off - c.on + 1).toFixed(3)] : []), '-i', file); const ii = S.idx++;
      S.inputs.push('-itsoffset', off, '-loop', '1', '-framerate', String(fps), '-i', art.maskF); const mi = S.idx++;
      S.f.push(`[${mi}:v]format=gray[mk${mi}]`, ...(alpha ? [`[${ii}:v]format=yuva420p,split[cw${ii}][cx${ii}]`, `[cx${ii}]alphaextract[al${ii}]`, `[al${ii}][mk${mi}]blend=all_mode=multiply[mx${ii}]`, `[cw${ii}][mx${ii}]alphamerge[ca${ii}]`] : [`[${ii}:v]format=yuva420p[cv${ii}]`, `[cv${ii}][mk${mi}]alphamerge[ca${ii}]`]), `${S.cur}[ca${ii}]overlay=${X}:${Y}:eof_action=pass:${en}[sc${ii}]`);
      S.cur = `[sc${ii}]`;
    } else {
      S.inputs.push('-itsoffset', off, ...(alpha ? ['-loop', '1', '-framerate', String(fps), '-t', (c.off - c.on + 1).toFixed(3)] : []), '-i', file); const ii = S.idx++;
      S.f.push(`${S.cur}[${ii}:v]overlay=${X}:${Y}:eof_action=pass:${en}[sc${ii}]`);
      S.cur = `[sc${ii}]`;
    }
  }
}

export function formatSlots(slots) {
  return slots.map((s) => `- ${s.id} ${s.layout} @ ${s.anchor} (${s.aspect}, ${s.style}) ${s.on}-${s.off}s: ${s.cards.map((c) => `${c.id} ${c.kind}${c.windows.length > 1 ? ` (hidden ${c.windows.length - 1}× for a zoom)` : ''}`).join(', ')}`);
}
