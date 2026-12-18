// M18 auto-reframe: a 16:9 (or any wider) source cut into a 9:16 job gets a time-varying crop that follows the speaker.
// Ideas from claude-shorts (MIT: content classifier, cursor pan) and ghost-editor; the tracker is Benefic's own, because the
// reference keeps one static crop per clip:
//   faces: YuNet every few frames on the proxy (facescan.py, step) → the subject (the same person stays chosen; a much bigger
//          face takes over) → a lazy camera (it moves only when the face leaves the middle of the crop: dead zone) → zero-phase
//          smoothing (forward + backward, no lag) with a speed limit → a hard jump at every shot change in the source, never a
//          pan across a cut.
//   cursor (screen recordings): the small moving blob between frames (the pointer), same follower.
//   centre / fit: a fixed centre crop, or the whole frame fitted to the width over a blurred copy of itself.
// The result is key-framed (crop left edge, 0-1 of the source width, per output frame, simplified to 0.5 px) and stored in
// timeline.json (V1[].reframe), so the proxy cut, the final export, the Studio's live edit and the Resolve timeline all use the
// same numbers. Plan: "format": "9:16", "reframe": { "mode": "face" | "cursor" | "center" | "fit", "deadZone", "smooth",
// "maxSpeed", "clips": { <clipId>: { "mode": … } } }.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FFMPEG, run, readJSON, writeJSON, ensureDir, exists, log } from './util.mjs';
import { py } from './precision.mjs';

// noFace: what a shot with no face gets: 'fit' (the whole frame over a blurred copy: slides, screens, wide shots) or 'center'
export const REFRAME_DEFAULTS = { mode: 'face', deadZone: 0.2, smooth: 0.45, maxSpeed: 0.9, sampleFps: 6, noFace: 'fit' };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const median = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

/** Plan settings for one clip (job-wide "reframe" + the clip's own overrides). */
export function reframeOpts(plan, clipId) {
  const r = plan?.reframe || {};
  const { clips: _c, ...base } = r;
  return { ...REFRAME_DEFAULTS, ...base, ...(r.clips?.[clipId] || {}) };
}
/** Does this job crop its sources to a narrower format? srcW/srcH after rotation. */
export function wantsReframe(plan, srcW, srcH) {
  const f = plan?.format;
  if (f !== '9:16' && f !== '4:5' && f !== '1:1') return false;
  const [a, b] = f.split(':').map(Number);
  return srcW / srcH > a / b + 0.01;
}
export function targetAspect(plan) { const [a, b] = String(plan?.format || '9:16').split(':').map(Number); return a / b; }
/** Output size for a reframed render: previews are 960 tall like every other 9:16 job (the graphics, captions and Studio use
 *  the timeline size); the full-size render keeps the source height, at least 1920. */
export function reframeSize(srcH, aspect, full = false) { const H = full ? Math.max(1920, srcH & ~1) : 960; return { W: Math.round((H * aspect) / 2) * 2, H }; }

// ---------- analysis ----------

/** Faces every few frames over frame ranges (proxy grid), cached incrementally: analysis/reframe/<clip>.faces.json */
async function faceSamples(pDir, C, ranges, vf, step) {
  const proxy = path.join(pDir, C.asset.outputs?.proxy || '');
  if (!C.asset.outputs?.proxy || !exists(proxy)) return null;
  const dir = await ensureDir(path.join(pDir, 'analysis', 'reframe'));
  const file = path.join(dir, `${C.id}.faces.json`);
  const key = crypto.createHash('sha1').update(JSON.stringify([C.asset.fingerprint, C.asset.outputs.proxy, vf || '', step])).digest('hex').slice(0, 12);
  let cache = await readJSON(file);
  if (!cache || cache.key !== key) cache = { key, step, frames: {} };
  const want = [];
  for (const [a, b] of ranges) for (let n = Math.ceil(Math.max(0, a) / step) * step; n <= b; n += step) if (!cache.frames[n]) want.push(n);
  if (want.length) {
    const rs = []; for (const n of want) { const l = rs[rs.length - 1]; if (l && n <= l[1] + step) l[1] = n; else rs.push([n, n]); }
    const spec = path.join(dir, `${C.id}.faces-in.json`), out = path.join(dir, `${C.id}.faces-out.json`);
    await writeJSON(spec, { fps: C.fps.value, ranges: rs, vf: (vf || '').replace(/,$/, ''), step });
    log(`  reframe: faces in ${want.length} frames of ${C.id}…`);
    await py(['facescan.py', proxy, spec, out, FFMPEG], 'reframe face scan');
    const res = await readJSON(out);
    for (const f of res.frames) cache.frames[f.n] = { n: f.n, faces: (f.faces || []).filter((x) => x[4] >= 0.6) };
    for (const n of want) cache.frames[n] ||= { n, faces: [] };
    await writeJSON(file, cache);
  }
  return cache;
}

/** Grey thumbnails of every frame in [a, b] (proxy) → per-frame mean difference to the previous frame (and the frames). */
async function frameDiffs(file, fps, a, b, vf, w = 64, h = 36, keep = false) {
  const ch = []; let tot = 0;
  const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', Math.max(0, (a - 0.25) / fps).toFixed(6), '-i', file, '-frames:v', String(b - a + 1), '-an',
    '-vf', `${vf || ''}scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
  const buf = Buffer.concat(ch, tot), n = Math.floor(buf.length / (w * h));
  const d = [0];
  for (let k = 1; k < n; k++) { let x = 0; for (let i = 0; i < w * h; i++) x += Math.abs(buf[k * w * h + i] - buf[(k - 1) * w * h + i]); d.push(x / (w * h)); }
  return { d, ok: r.code === 0, frames: keep ? buf : null, n, w, h };
}
/** Hard picture changes (baked-in camera cuts) inside [a, b]: frame numbers where a new shot starts. */
export function shotStarts(d, a) {
  const out = [];
  for (let k = 1; k < d.length; k++) {
    const around = d.slice(Math.max(1, k - 12), k).concat(d.slice(k + 1, k + 13));
    const base = Math.max(1.5, median(around));
    if (d[k] > 14 && d[k] > 4 * base) out.push(a + k);
  }
  return out;
}

/** The pointer in a screen recording: per sampled frame, the centre of the small blob that moved (or null). */
async function cursorSamples(file, fps, a, b, vf, step) {
  const w = 480, h = 270;
  const { frames, n } = await frameDiffs(file, fps, a, b, vf, w, h, true);
  const out = [];
  for (let k = step; k < n; k += step) {
    let sx = 0, sy = 0, c = 0;
    for (let i = 0; i < w * h; i++) if (Math.abs(frames[k * w * h + i] - frames[(k - step) * w * h + i]) > 25) { sx += i % w; sy += (i / w) | 0; c++; }
    // a pointer is small: 6..1500 changed pixels at 480x270 (claude-shorts: 50-5000 px² at full size); more = scrolling or a slide change
    out.push({ n: a + k, x: c >= 6 && c <= 1500 ? sx / c / w : null });
  }
  return out;
}

// ---------- the follower ----------

/** Choose the subject per sample: keep the person chosen before (nearest), unless a face 1.8x bigger appears; new shot: biggest. */
function subjectTrack(samples, shotOf) {
  let prev = null, prevShot = -1;
  return samples.map((s) => {
    const sh = shotOf(s.n);
    if (!s.faces.length) return { n: s.n, x: null, shot: sh };
    const big = s.faces.reduce((m, f) => (f[2] * f[3] > m[2] * m[3] ? f : m));
    let pick = big;
    if (prev && sh === prevShot) {
      const near = s.faces.reduce((m, f) => (Math.abs(f[0] + f[2] / 2 - prev) < Math.abs(m[0] + m[2] / 2 - prev) ? f : m));
      if (near[2] * near[3] * 1.8 >= big[2] * big[3]) pick = near;
    }
    prev = pick[0] + pick[2] / 2; prevShot = sh;
    return { n: s.n, x: prev, w: pick[2], shot: sh };
  });
}

/**
 * Per output frame of [fa, fb): the crop's left edge (0-1). targets: [{n, x (centre 0-1) | null}] (sorted), shots: frame numbers
 * where a new shot starts, cw: crop width (0-1 of the source width).
 */
export function followPath(fa, fb, fps, targets, shots, cw, o = REFRAME_DEFAULTS) {
  const N = fb - fa, xs = new Float64Array(N);
  const bounds = [fa, ...shots.filter((s) => s > fa && s < fb), fb];
  const lo = cw / 2, hi = 1 - cw / 2, dz = (o.deadZone ?? 0.2) * cw, vmax = ((o.maxSpeed ?? 0.9) * cw) / fps;
  const alpha = 1 - Math.exp(-1 / (Math.max(0.05, o.smooth ?? 0.45) * fps));
  const stats = { shots: bounds.length - 1, noFaceShots: 0, faceFrames: 0 }, fit = [];
  for (let s = 0; s + 1 < bounds.length; s++) {
    const a = bounds[s], b = bounds[s + 1], len = b - a;
    const T = targets.filter((p) => p.n >= a && p.n < b && p.x != null);
    const raw = new Float64Array(len);
    if (!T.length) { raw.fill(0.5); stats.noFaceShots++; if (o.noFace === 'fit') fit.push([a - fa, b - fa]); }
    else {
      // median of 3 (one bad detection can't yank the camera), then linear between samples, held at the ends
      const m = T.map((p, i) => ({ n: p.n, x: median([T[Math.max(0, i - 1)].x, p.x, T[Math.min(T.length - 1, i + 1)].x]) }));
      let j = 0;
      for (let k = 0; k < len; k++) {
        const n = a + k;
        while (j + 1 < m.length && m[j + 1].n <= n) j++;
        if (n <= m[0].n) raw[k] = m[0].x; else if (j + 1 >= m.length) raw[k] = m[m.length - 1].x;
        else { const u = (n - m[j].n) / (m[j + 1].n - m[j].n); raw[k] = m[j].x + (m[j + 1].x - m[j].x) * u; }
      }
      stats.faceFrames += len;
    }
    // lazy camera: starts on the shot's median, moves only when the subject leaves the dead zone
    let p = clamp(median([...raw.slice(0, Math.max(1, Math.round(fps)))]), lo, hi);
    const lazy = new Float64Array(len);
    for (let k = 0; k < len; k++) { const c = raw[k]; if (c > p + dz) p = c - dz; else if (c < p - dz) p = c + dz; lazy[k] = clamp(p, lo, hi); }
    // zero-phase smoothing: EMA forward, then backward over the result (no lag), then a speed limit both ways. Each end is padded
    // with its held value for ~3 time constants first: without it the backward pass started from the forward pass's lagging last
    // value, so a short segment whose speaker walked off ended a third of a crop width behind (measured on the lecture, C07)
    const PAD = Math.round(3 * Math.max(0.05, o.smooth ?? 0.45) * fps), L2 = len + 2 * PAD;
    const f = new Float64Array(L2);
    const src = (k) => lazy[Math.min(len - 1, Math.max(0, k - PAD))];
    f[0] = src(0);
    for (let k = 1; k < L2; k++) f[k] = f[k - 1] + alpha * (src(k) - f[k - 1]);
    for (let k = L2 - 2; k >= 0; k--) f[k] = f[k + 1] + alpha * (f[k] - f[k + 1]);
    for (let k = 1; k < L2; k++) f[k] = clamp(f[k], f[k - 1] - vmax, f[k - 1] + vmax);
    for (let k = L2 - 2; k >= 0; k--) f[k] = clamp(f[k], f[k + 1] - vmax, f[k + 1] + vmax);
    for (let k = 0; k < len; k++) xs[a - fa + k] = clamp(f[k + PAD], lo, hi) - cw / 2;
  }
  return { xs, stats, shots: bounds.slice(1, -1), fit };
}

/** Ramer-Douglas-Peucker on [k, x]: keys whose straight lines stay within tol of every frame. */
export function simplify(xs, tol) {
  const N = xs.length; if (N <= 2) return [...xs].map((x, k) => [k, +x.toFixed(5)]);
  const keep = new Uint8Array(N); keep[0] = keep[N - 1] = 1;
  const stack = [[0, N - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let worst = -1, wk = -1;
    for (let k = a + 1; k < b; k++) { const e = Math.abs(xs[k] - (xs[a] + ((xs[b] - xs[a]) * (k - a)) / (b - a))); if (e > worst) { worst = e; wk = k; } }
    if (worst > tol) { keep[wk] = 1; stack.push([a, wk], [wk, b]); }
  }
  const out = []; for (let k = 0; k < N; k++) if (keep[k]) out.push([k, +xs[k].toFixed(5)]);
  return out;
}
/** The crop left edge (0-1) at output frame k of a segment, from its keys (linear between, jumps where two keys share k±1). */
export function keyAt(keys, k) {
  if (k <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [k0, x0] = keys[i - 1], [k1, x1] = keys[i]; return x0 + ((x1 - x0) * (k - k0)) / (k1 - k0 || 1); }
  return keys[keys.length - 1][1];
}

/**
 * Reframe every segment of a cut: R.segments ([{clip, fa, fb}]) → seg.reframe = { mode, cw, keys, stats } (in place).
 * J.clips: Map of clip id → { asset, fps, ... }; rotVf(clipId) → the ffmpeg rotation prefix ("transpose=1," or "").
 */
export async function reframeCut(J, R, plan, rotVf, srcSize) {
  const aspect = targetAspect(plan);
  const byClip = new Map();
  for (const o of R.segments) { if (!byClip.has(o.clip)) byClip.set(o.clip, []); byClip.get(o.clip).push(o); }
  const report = [];
  for (const [clip, segs] of byClip) {
    const C = J.clips.get(clip), fps = C.fps.value, opt = reframeOpts(plan, clip), vf = rotVf(clip);
    const { w: sw, h: shh } = srcSize(clip);
    // 2026-12-13 zoom-out: "show" (0-1 of the source width) wider than the target's own crop = a band: the wider crop fitted
    // to the width, centred on "fill" (the style's paper colour), so a head-and-shoulders landscape shot isn't face-only.
    const natural = Math.min(1, (shh * aspect) / sw), show = +opt.show || 0;
    const cw = show > natural ? Math.min(1, show) : natural;
    const band = cw > natural ? { fill: /^#[0-9a-f]{6}$/i.test(opt.fill || '') ? opt.fill : '#000000' } : null;
    const proxy = path.join(J.pDir, C.asset.outputs?.proxy || '');
    const pad = Math.round(fps);   // context either side of each segment
    const ranges = segs.map((o) => [Math.max(0, o.fa - pad), o.fb - 1 + pad]);
    let samples = [];
    if (opt.mode === 'face') {
      const step = Math.max(1, Math.round(fps / opt.sampleFps));
      const cache = await faceSamples(J.pDir, C, ranges, vf, step);
      samples = cache ? Object.values(cache.frames).sort((a, b) => a.n - b.n) : [];
    }
    for (const o of segs) {
      if (opt.mode === 'center' || opt.mode === 'fit' || !exists(proxy)) { o.reframe = { mode: exists(proxy) ? opt.mode : 'center', cw: +cw.toFixed(5), keys: [[0, +((1 - cw) / 2).toFixed(5)]], ...(band && opt.mode !== 'fit' ? { band } : {}) }; report.push({ clip, fa: o.fa, mode: o.reframe.mode }); continue; }
      const { d } = await frameDiffs(proxy, fps, o.fa, o.fb - 1, vf);
      const shots = shotStarts(d, o.fa);
      let targets;
      if (opt.mode === 'cursor') targets = await cursorSamples(proxy, fps, o.fa, o.fb - 1, vf, Math.max(1, Math.round(fps / 4)));
      else {
        const shotOf = (n) => shots.filter((s) => s <= n).length;
        targets = subjectTrack(samples.filter((s) => s.n >= o.fa - pad && s.n < o.fb + pad), shotOf);
      }
      const { xs, stats, fit } = followPath(o.fa, o.fb, fps, targets, shots, cw, opt);
      const keys = simplify(xs, 0.5 / sw);
      o.reframe = { mode: opt.mode, cw: +cw.toFixed(5), keys, shots: shots.map((s) => s - o.fa), ...(fit.length ? { fit } : {}), ...(band ? { band } : {}), stats };
      report.push({ clip, fa: o.fa, mode: opt.mode, keys: keys.length, ...stats });
    }
  }
  return report;
}

// ---------- rendering ----------

/** ffmpeg filter (after rotation, before scaling) that applies a segment's reframe; writes the sendcmd file when the crop moves.
 *  srcW/srcH: the frame size at that point (after rotation); outW/outH: the final size. `tag` names the command file. */
export function reframeVf(rf, srcW, srcH, outW, outH, cmdFile, fps, tag = 'rf') {
  return reframeVfRaw(rf, srcW, srcH, outW, outH, cmdFile, fps, tag).split('crop@rf').join('crop@' + tag).split('[rf').join('[' + tag);
}
/** (M19: tag renames the crop instance and labels, so two segments can share one graph: a transition window) */
function reframeVfRaw(rf, srcW, srcH, outW, outH, cmdFile, fps, tag) {
  const cwPx = Math.min(srcW, Math.round((rf.cw * srcW) / 2) * 2);
  const px = (x) => Math.round(clamp(x * srcW, 0, srcW - cwPx));
  if (rf.mode === 'fit') {   // the whole frame, fitted to the width, over a blurred copy filling the height
    return `split=2[rfa][rfb];[rfa]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},boxblur=20:2[rfbg];[rfb]scale=${outW}:-2[rffg];[rfbg][rffg]overlay=(W-w)/2:(H-h)/2,`;
  }
  const keys = rf.keys;
  // a band (zoom-out): the crop fitted to the width, centred on the fill colour; otherwise the crop fills the frame
  const fitOut = rf.band ? `scale=${outW}:-2:flags=bicubic,pad=${outW}:${outH}:0:(oh-ih)/2:color=0x${rf.band.fill.slice(1)}` : `scale=${outW}:${outH}:flags=bicubic`;
  let crop;
  if (keys.length === 1 || keys.every((k) => px(k[1]) === px(keys[0][1]))) crop = `crop=${cwPx}:${srcH}:${px(keys[0][1])}:0,${fitOut}`;
  else {
    const last = keys[keys.length - 1][0], lines = []; let prev = null;
    for (let k = 0; k <= last; k++) { const v = px(keyAt(keys, k)); if (v !== prev) { lines.push(`${Math.max(0, (k - 0.5) / fps).toFixed(4)} crop@${tag} x ${v};`); prev = v; } }
    fs.writeFileSync(cmdFile, lines.join('\n') + '\n');
    const f = cmdFile.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
    crop = `sendcmd=f='${f}',crop@rf=${cwPx}:${srcH}:${px(keys[0][1])}:0,${fitOut}`;
  }
  if (!rf.fit?.length) return `${crop},`;
  // shots with no face (slides, screens): the fitted frame over a blur, switched on for those frames only (≤ 40 windows)
  const win = rf.fit.slice(0, 40).map(([a, b]) => `between(t\\,${((a - 0.5) / fps).toFixed(4)}\\,${((b - 0.5) / fps).toFixed(4)})`).join('+');
  return `split=3[rfs0][rfs1][rfs2];[rfs0]${crop}[rfc];[rfs1]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},boxblur=20:2[rfbg];[rfs2]scale=${outW}:-2[rffg];[rfbg][rffg]overlay=(W-w)/2:(H-h)/2[rff];[rfc][rff]overlay=0:0:enable='${win}',`;
}

/** Measures of a path for reports/tests: per-frame speed (crop widths/s), direction changes while moving, the biggest jump. */
export function pathStats(rf, n, fps) {
  const xs = Array.from({ length: n }, (_, k) => keyAt(rf.keys, k));
  const cuts = new Set(rf.shots || []);
  let maxV = 0, reversals = 0, lastSign = 0;
  for (let k = 1; k < n; k++) {
    if (cuts.has(k)) { lastSign = 0; continue; }
    const v = ((xs[k] - xs[k - 1]) * fps) / rf.cw; maxV = Math.max(maxV, Math.abs(v));
    const sg = Math.abs(v) > 0.02 ? Math.sign(v) : 0;
    if (sg && lastSign && sg !== lastSign) reversals++;
    if (sg) lastSign = sg;
  }
  return { maxSpeed: +maxV.toFixed(3), reversals, xs };
}
