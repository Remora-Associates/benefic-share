// M26 face-scored take choice (idea: ghost-editor takes.py; rewritten on Benefic's YuNet face scan, no new model).
// When the cut chooses between retakes of the same line, each candidate take's face is scored over the frames of its
// spoken words only (fast: nothing else is decoded):
//   - blink inside the words: the M15 closed-eye detector (temporal blink score + eye contrast) OR an eye-openness dip
//     measured from the eye patch (vertical edge energy + dark pupil share, engine/py/facescan.py), normalised per take
//   - face found share, and looking at the lens (head yaw / pitch against the speaker's own median pose)
// A take with a blink in its words loses to a clean one even when it is not the last; among clean takes the last one
// still wins (Benefic's "last clean take wins"); when none is clean the best score wins (ties: the later take).
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { FFMPEG, readJSON, writeJSON, exists, ensureDir, log } from './util.mjs';
import { py, closedFrames } from './precision.mjs';
import { norm, FILLERS, lcs } from './detect.mjs';

export const TAKE_RULES = { maxAlts: 3, minFaceShare: 0.85, maxAngle: 10, openDip: 0.55, darkDip: 0.45, dipMin: 2, dipMax: 12, pad: 4 };
const r3 = (x) => Math.round(x * 1000) / 1000;
const median = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

/** Face rows for frame ranges of a video (every frame, so a 3-frame blink is seen), cached by frame in cacheFile. */
export async function scanFrames(video, { fps, ranges, vf = '', cacheFile }) {
  const st = fs.statSync(video);
  const key = crypto.createHash('sha1').update(JSON.stringify([path.basename(video), st.size, Math.round(st.mtimeMs), vf, 'm26-1'])).digest('hex').slice(0, 12);
  let cache = cacheFile ? await readJSON(cacheFile) : null;
  if (!cache || cache.key !== key) cache = { key, fps, frames: {} };
  const wantS = new Set();
  for (const [a, b] of ranges) for (let n = Math.max(0, a); n <= b; n++) if (!cache.frames[n]) wantS.add(n);
  const want = [...wantS].sort((a, b) => a - b);
  if (want.length) {
    const rr = []; for (const n of want) { const l = rr[rr.length - 1]; if (l && n <= l[1] + 1) l[1] = n; else rr.push([n, n]); }
    const padded = []; for (const [a, b] of rr) { const l = padded[padded.length - 1]; const x = Math.max(0, a - TAKE_RULES.pad), y = b + TAKE_RULES.pad; if (l && x <= l[1] + 1) l[1] = Math.max(l[1], y); else padded.push([x, y]); }
    const dir = await ensureDir(path.dirname(cacheFile));
    const tag = path.basename(cacheFile, '.json'), spec = path.join(dir, `${tag}.in.json`), out = path.join(dir, `${tag}.out.json`);
    await writeJSON(spec, { fps, ranges: padded, vf: String(vf || '').replace(/,$/, '') });
    log(`  take faces: ${padded.reduce((s, [a, b]) => s + b - a + 1, 0)} frames of ${path.basename(video)}…`);
    await py(['facescan.py', video, spec, out, FFMPEG], 'take face scan');   // GPU slot (run(..., {lock:'gpu'}) inside py)
    const res = await readJSON(out);
    for (const f of res.frames) { const keep = cache.frames[f.n]; if (!keep || (keep.blink == null && f.blink != null)) cache.frames[f.n] = f; }
    cache.w = res.w; cache.h = res.h;
    await writeJSON(cacheFile, cache);
  }
  return cache;
}

const angleOf = (f, B) => Math.max(Math.abs(Math.asin(Math.max(-1, Math.min(1, (f.yaw - B.yaw) / 0.6))) * 180 / Math.PI), Math.abs(Math.asin(Math.max(-1, Math.min(1, (f.pitch - B.pitch) / 0.9))) * 180 / Math.PI));
const openOf = (f) => (f?.face && f.vedgeL != null ? (f.vedgeL + f.vedgeR) / 2 : NaN);
const darkOf = (f) => (f?.face && f.darkL != null ? (f.darkL + f.darkR) / 2 : NaN);

/**
 * Score one take: frames [n0, n1] (the spoken words) of a scan. B = the speaker's baseline over every candidate.
 * Returns {frames, faceShare, blinks:[{n0,n1,how}], closedInWords, angle, open, score 0-100, clean, reason}.
 */
export function scoreTake(scan, n0, n1, B, R = TAKE_RULES, closedAll = null) {
  const F = scan.frames, closed = closedAll || closedFrames(scan);
  const rows = []; for (let n = n0; n <= n1; n++) if (F[n]) rows.push(F[n]);
  const faces = rows.filter((f) => f.face);
  const faceShare = rows.length ? faces.length / rows.length : 0;
  // per-take openness: the take's own median (an eye open most of the time), dips under openDip of it
  const om = median(faces.map(openOf)), dm = median(faces.map(darkOf));
  const dip = (f) => f?.face && Number.isFinite(om) && om > 0 && openOf(f) / om < R.openDip && (!(dm > 0.02) || darkOf(f) / dm < R.darkDip + 0.35);
  const bad = new Set();
  for (let n = n0; n <= n1; n++) if (closed.has(n)) bad.add(n);
  for (let n = n0; n <= n1;) {   // openness dips of blink length (2-12 frames); longer = a look down, counted by the angle
    if (!dip(F[n])) { n++; continue; }
    let m = n; while (m + 1 <= n1 && dip(F[m + 1])) m++;
    if (m - n + 1 >= R.dipMin && m - n + 1 <= R.dipMax) for (let q = n; q <= m; q++) bad.add(q);
    n = m + 1;
  }
  const blinks = []; for (const n of [...bad].sort((a, b) => a - b)) { const l = blinks[blinks.length - 1]; if (l && n <= l.n1 + 2) l.n1 = n; else blinks.push({ n0: n, n1: n }); }
  for (const b of blinks) { const c = [...Array(b.n1 - b.n0 + 1).keys()].some((k) => closed.has(b.n0 + k)), d = [...Array(b.n1 - b.n0 + 1).keys()].some((k) => dip(F[b.n0 + k])); b.how = c && d ? 'blink score + openness dip' : c ? 'blink score' : 'openness dip'; }
  const angle = faces.length ? median(faces.map((f) => angleOf(f, B))) : 90;
  let score = 100 - Math.min(60, 35 * blinks.length) - Math.round((1 - faceShare) * 60) - Math.min(30, Math.max(0, angle - 4) * 2.5);
  score = Math.max(0, Math.round(score));
  const clean = !blinks.length && faceShare >= R.minFaceShare && angle <= R.maxAngle;
  const why = [];
  if (blinks.length) why.push(`${blinks.length} blink(s) in the words (${blinks.map((b) => `frames ${b.n0}-${b.n1}, ${b.how}`).join('; ')})`);
  if (faceShare < R.minFaceShare) why.push(`face found ${Math.round(faceShare * 100)} % of the frames`);
  if (angle > R.maxAngle) why.push(`off the lens (head ${angle.toFixed(0)}°)`);
  return { frames: rows.length, faceShare: +faceShare.toFixed(3), blinks, angle: +angle.toFixed(1), open: Number.isFinite(om) ? +om.toFixed(3) : null, score, clean, reason: why.join(', ') || `eyes open through the words, on the lens (head ${angle.toFixed(0)}°)` };
}

/** Pick among scored candidates in time order: last clean, else best score (ties → later). */
export function chooseTake(cands) {
  const clean = cands.filter((c) => c.face?.clean);
  if (clean.length) return clean[clean.length - 1];
  return cands.reduce((best, c) => (!best || (c.face?.score ?? -1) >= (best.face?.score ?? -1) ? c : best), null);
}

/**
 * Score every group of candidate takes and choose. groups: [{key, cands:[{clip, w0, w1, start, end, label}]}] in time order.
 * clips: Map id → {id, asset, fps, voff}; vfOf(id) = rotation vf. Returns groups with .scored, .chosen, .changed.
 */
export async function faceTakes(pDir, clips, groups, vfOf = () => '', R = TAKE_RULES) {
  const byClip = new Map();
  for (const g of groups) for (const c of g.cands) (byClip.get(c.clip) || byClip.set(c.clip, []).get(c.clip)).push(c);
  const scans = new Map();
  for (const [id, cs] of byClip) {
    const C = clips.get(id); if (!C?.asset?.outputs?.proxy) continue;
    const proxy = path.join(pDir, C.asset.outputs.proxy); if (!exists(proxy)) continue;
    const fps = C.fps.value, off = Math.round(C.voff * fps), fr = (t) => Math.round((t - C.voff) * fps) + off;
    for (const c of cs) { c.n0 = fr(c.start); c.n1 = fr(c.end); }
    try {
      const scan = await scanFrames(proxy, { fps, ranges: cs.map((c) => [c.n0, c.n1]), vf: vfOf(id), cacheFile: path.join(pDir, 'analysis', 'face', `${id}.takes.json`) });
      scans.set(id, scan);
    } catch (e) { log(`  (take faces skipped for ${id}: ${e.message})`); }
  }
  for (const [id, scan] of scans) {
    const F = Object.values(scan.frames).filter((f) => f.face);
    const B = { yaw: median(F.map((f) => f.yaw)), pitch: median(F.map((f) => f.pitch)) };
    const closed = closedFrames(scan);
    for (const c of byClip.get(id)) c.face = scoreTake(scan, c.n0, c.n1, B, R, closed);
  }
  for (const g of groups) {
    g.scored = g.cands.every((c) => c.face);
    g.chosen = g.scored ? chooseTake(g.cands) : g.cands[g.cands.length - 1];
    g.changed = g.chosen !== g.cands[g.cands.length - 1];
  }
  return groups;
}

/** One line for the plan / review: why this take. */
export function takeWhy(g) {
  const c = g.chosen, last = g.cands[g.cands.length - 1];
  if (!c?.face) return null;
  if (!g.changed) return `face: ${c.label} kept (score ${c.face.score}: ${c.face.reason})`;
  return `face: ${c.label} (score ${c.face.score}, ${c.face.reason}) instead of the later ${last.label} (score ${last.face?.score}: ${last.face?.reason})`;
}

// ---------- groups from the detector (no script): the kept line + earlier complete takes of the same line ----------
const restartIn = (toks) => { for (let p = 0; p < toks.length; p++) for (let n = 1; n <= 4 && p + 2 * n <= toks.length; n++) { let s = true; for (let q = 0; q < n; q++) if (toks[p + q] !== toks[p + n + q]) { s = false; break; } if (s) return true; } return false; };
export function detectGroups(clipId, words, det, R = TAKE_RULES) {
  const groups = [];
  for (const K of det.lines) {
    if (K.flag || K.toks.length < 3) continue;
    const alts = det.lines.filter((L) => L.flag?.drop === 'retake' && L.flag.kept === K.n && !L.cutOff && L.toks.length >= 3
      && lcs(L.toks, K.toks) >= 0.85 * K.toks.length && L.toks.length <= 1.25 * K.toks.length + 1 && !restartIn(L.toks)).slice(-R.maxAlts);
    if (!alts.length) continue;
    const mk = (L) => ({ clip: clipId, w0: L.a, w1: L.b, start: words[L.a].start, end: words[L.b].end, label: `L${String(L.n + 1).padStart(3, '0')}`, line: L.n });
    groups.push({ key: `L${String(K.n + 1).padStart(3, '0')}`, kept: K.n, cands: [...alts.map(mk), mk(K)] });
  }
  return groups;
}

/** Swap a kept line for the chosen take in an autoPlan draft (same place in the play order; the old take goes to cuts). */
export function swapInPlan(plan, g, words) {
  const K = g.cands[g.cands.length - 1], A = g.chosen;
  const si = plan.segments.findIndex((s) => s.clip === K.clip && s.words[0] <= K.w0 && K.w1 <= s.words[1]);
  if (si < 0) return false;
  const s = plan.segments[si], drop = s.drop || [];
  const inR = (d, a, b) => (Array.isArray(d) ? d[0] >= a && d[1] <= b : d >= a && d <= b);
  const part = (a, b, why) => (b >= a ? { ...s, words: [a, b], why, ...(drop.some((d) => inR(d, a, b)) ? { drop: drop.filter((d) => inR(d, a, b)) } : {}) } : null);
  const fill = []; for (let i = A.w0; i <= A.w1; i++) if (FILLERS.has(norm(words[i].text))) fill.push(i);
  const mid = { clip: A.clip, words: [A.w0, A.w1], ...(fill.length ? { drop: fill } : {}), why: `${A.label} instead of ${K.label}: ${takeWhy(g)}` };
  const before = part(s.words[0], K.w0 - 1, s.why), after = part(K.w1 + 1, s.words[1], s.why);
  for (const x of [before, after]) if (x && !x.drop) delete x.drop;
  plan.segments.splice(si, 1, ...[before, mid, after].filter(Boolean));
  plan.cuts = (plan.cuts || []).filter((c) => !(c.clip === A.clip && c.words[0] === A.w0 && c.words[1] === A.w1));
  plan.cuts.push({ clip: K.clip, words: [K.w0, K.w1], why: `face-scored take: ${K.label} lost to ${A.label} (${K.face?.reason})` });
  return true;
}

/** Markdown lines for cut-candidates.md / cut-review.md. */
export function takesMd(groups) {
  const md = [];
  for (const g of groups.filter((x) => x.scored)) {
    md.push(`[${g.key}] ${g.changed ? `→ ${g.chosen.label} (face)` : `→ ${g.chosen.label}`}`);
    for (const c of g.cands) md.push(`   ${c === g.chosen ? '→' : ' '} ${c.label} ${c.clip} #${c.w0}-${c.w1} ${mmss(c.start)}  score ${String(c.face.score).padStart(3)}  ${c.face.clean ? 'clean' : 'NOT clean'}  face ${Math.round(c.face.faceShare * 100)} %  head ${c.face.angle}°  ${c.face.reason}`);
  }
  return md;
}
export { r3 as _r3 };
