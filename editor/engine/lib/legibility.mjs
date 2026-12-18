// M23 Legibility: caption (and graphic text) contrast measured on the real frame, and the scrim that fixes a low one.
// How it is measured: the caption state's PNG says which pixels are the letters' fill (opaque, the fill colour); the frame
// says what is around them. The "surround" is every pixel within ~0.14 em of the fill that is not fill (outline, shadow, box or
// picture, whatever really touches the letters), taken at its 85th percentile toward the fill's luminance (the worst common
// case, not one stray pixel). Ratio = WCAG contrast of fill vs that surround. Under 3:1 is unreadable on a phone.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { FFMPEG, runOk } from './util.mjs';
import { decodePng } from './png.mjs';

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const relLum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrast = (la, lb) => (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
export const hexRgb = (h) => { const m = String(h || '').trim().match(/^#?([0-9a-f]{6})$/i); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Frames (rgb24, W×H) of a video at the given frame numbers, in one decode. Returns Map(k → Buffer). */
export async function framesAt(file, ks, W, H, fps) {
  const want = [...new Set(ks)].sort((a, b) => a - b), out = new Map();
  if (!want.length) return out;
  for (let i = 0; i < want.length; i += 60) {   // the select expression stays short
    const part = want.slice(i, i + 60), ch = []; let tot = 0;
    // BE1 low: seek half a frame before a whole frame f0, so the first frame out is exactly f0 (a rounded t0 * fps was one off)
    const f0 = Math.max(0, part[0] - Math.round(fps)), t0 = f0 > 0 ? (f0 - 0.5) / fps : 0;
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-ss', t0.toFixed(4), '-i', file, '-an', '-vf', `select='${part.map((k) => `eq(n\\,${k - f0})`).join('+')}',scale=${W}:${H}:flags=area,format=rgb24`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'],
      'frames for legibility', { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
    const b = Buffer.concat(ch, tot), n = W * H * 3;
    part.forEach((k, j) => { if ((j + 1) * n <= b.length) out.set(k, b.subarray(j * n, (j + 1) * n)); });
  }
  return out;
}

/**
 * Contrast of the letters in `rect` (px) of an overlay PNG (decoded, RGBA) against what touches them on `frame` (rgb24, same size).
 * composite = true: the frame already has the overlay burnt in (the finished picture); false: blend the PNG over it here.
 * fill = [r,g,b] of the letters, or null = the commonest opaque colour in the rect.
 */
export function letterContrast(png, frame, rect, fill, em, { composite = false, skipOpaque = false } = {}) {
  const W = png.w, H = png.h, A = png.data, ch = png.ch;
  const x0 = Math.max(0, Math.floor(rect.x)), y0 = Math.max(0, Math.floor(rect.y)), x1 = Math.min(W, Math.ceil(rect.x + rect.w)), y1 = Math.min(H, Math.ceil(rect.y + rect.h));
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  if (!fill) {   // the commonest opaque colour (quantised) = the letters
    const hist = new Map();
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * W + x) * ch; if (ch === 4 && A[i + 3] < 250) continue; const key = ((A[i] >> 4) << 8) | ((A[i + 1] >> 4) << 4) | (A[i + 2] >> 4); hist.set(key, (hist.get(key) || 0) + 1); }
    let best = -1, bk = 0; for (const [k, v] of hist) if (v > best) { best = v; bk = k; }
    if (best < 0) return null;
    fill = [((bk >> 8) & 15) * 16 + 8, ((bk >> 4) & 15) * 16 + 8, (bk & 15) * 16 + 8];
  }
  const near = (i) => Math.abs(A[i] - fill[0]) + Math.abs(A[i + 1] - fill[1]) + Math.abs(A[i + 2] - fill[2]) < 70;
  const w = x1 - x0, h = y1 - y0, isFill = new Uint8Array(w * h);
  let nf = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * ch; if ((ch < 4 || A[i + 3] >= 250) && near(i)) { isFill[(y - y0) * w + (x - x0)] = 1; nf++; } }
  if (nf < 20) return null;
  // the surround: within d px of a fill pixel (a box dilation done as two 1-D passes)
  const d = Math.max(2, Math.round(em * 0.14)), rowD = new Uint8Array(w * h), ring = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (isFill[y * w + x]) last = x; if (x - last <= d) rowD[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (isFill[y * w + x]) last = x; if (last - x <= d) rowD[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (rowD[y * w + x]) last = y; if (y - last <= d) ring[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (rowD[y * w + x]) last = y; if (last - y <= d) ring[y * w + x] = 1; } }
  const Lf = relLum(...fill), light = Lf > 0.18, lum = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x; if (!ring[k] || isFill[k]) continue;
    if (skipOpaque && ch === 4 && A[((y + y0) * W + (x + x0)) * ch + 3] >= 250) continue;   // other caption letters (a white word beside an accent one) are not the background
    const gi = ((y + y0) * W + (x + x0)), i = gi * ch, fi = gi * 3;
    let r = frame[fi], g = frame[fi + 1], b = frame[fi + 2];
    if (!composite && ch === 4) { const a = A[i + 3] / 255; r = A[i] * a + r * (1 - a); g = A[i + 1] * a + g * (1 - a); b = A[i + 2] * a + b * (1 - a); }
    lum.push(relLum(r, g, b));
  }
  if (lum.length < 20) return null;
  lum.sort((a, b) => a - b);
  const Ls = light ? lum[Math.floor(lum.length * 0.85)] : lum[Math.floor(lum.length * 0.15)];
  return { ratio: +contrast(Lf, Ls).toFixed(2), fillLum: +Lf.toFixed(3), surroundLum: +Ls.toFixed(3), light, fill };
}

/** Scrim opacity that brings a surround of luminance Ls to `target`:1 against the fill (dark scrim under light text, light under dark). */
export function scrimFor(m, scrimRgb, target = 4.5) {
  const Lk = relLum(...scrimRgb), Lf = m.fillLum, Ls = m.surroundLum;
  const goal = m.light ? (Lf + 0.05) / target - 0.05 : target * (Lf + 0.05) - 0.05;   // the surround luminance needed
  if (m.light ? Ls <= goal : Ls >= goal) return 0;
  if (m.light ? Lk >= goal : Lk <= goal) return 0.88;   // the scrim colour itself can't reach it: as strong as allowed
  const a = (Ls - goal) / (Ls - Lk);
  return +Math.min(0.88, Math.max(0.35, a + 0.08)).toFixed(2);   // a little extra: the picture moves during the phrase
}

/** Parse a captions.ffconcat into [{ k, file }] (frame where each state starts). */
export async function captionStates(list, fps) {
  const L = (await fsp.readFile(list, 'utf8')).split(/\r?\n/), out = []; let k = 0;
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^file '(.+)'$/); if (!m) continue;
    const d = L[i + 1]?.match(/^duration ([\d.]+)/);
    out.push({ k, file: m[1] }); if (d) k += Math.round(+d[1] * fps);
  }
  return out;
}
const stateAt = (states, k) => { let lo = 0, hi = states.length - 1, r = states[0]; while (lo <= hi) { const m = (lo + hi) >> 1; if (states[m].k <= k) { r = states[m]; lo = m + 1; } else hi = m - 1; } return r; };

/** The frame of a phrase where every word shows and none is lit as "now" (or its last frame). */
export function phraseFrame(p, fps) {
  const last = p.words[p.words.length - 1], t = Math.min(p.e - 0.5 / fps, Math.max(p.s, last.e + 0.08));
  return Math.round(t * fps);
}

/**
 * Measure every shown caption phrase against a video (the picture under the captions, or the finished composite).
 * caps = spec.captions; capDir has the PNG states + captions.ffconcat; W/H = caption PNG size.
 */
export async function measureCaptions({ caps, capDir, video, W, H, fps, fillRgb, emphRgb = null, composite = false }) {
  const states = await captionStates(path.join(capDir, 'captions.ffconcat'), fps);
  const shown = caps.phrases.map((p, i) => ({ p, i })).filter((x) => x.p.y != null);
  const ks = shown.map((x) => phraseFrame(x.p, fps));
  const frames = await framesAt(video, ks, W, H, fps);
  const res = [], cache = new Map();
  for (let j = 0; j < shown.length; j++) {
    const { p, i } = shown[j], k = ks[j], st = stateAt(states, k), fr = frames.get(k);
    if (!st || st.file === 'blank.png' || !fr) continue;
    let png = cache.get(st.file); if (!png) { png = decodePng(await fsp.readFile(path.join(capDir, st.file))); cache.set(st.file, png); if (cache.size > 8) cache.delete(cache.keys().next().value); }
    const big = caps.look === 'stacked' ? 2.4 : 1;
    const hgt = (p.lines || 1) * caps.size * 1.12 * big + caps.size * 0.6, rect = p.box ? { x: p.box.x - caps.size * 0.4, y: p.box.y - caps.size * 0.25, w: p.box.w + caps.size * 0.8, h: p.box.h + caps.size * 0.5 } : { x: (W - caps.maxW) / 2 - caps.size * 0.4, y: p.y * H - hgt / 2, w: caps.maxW + caps.size * 0.8, h: hgt };   // M30: the placed box when there is one
    let m = letterContrast(png, fr, rect, fillRgb, caps.size, { composite });
    // 2026-12-14 (rt-spam-complaints n4/n5/n8, take-open-rate n2): accent (purple) words were measured as if white, and a phrase of
    // only accent words matched no white pixel at all, so it was never measured and never got a box: measure them in their own colour
    if (emphRgb && p.words.some((w) => w.emph)) { const e = letterContrast(png, fr, rect, emphRgb, caps.size, { composite, skipOpaque: true }); if (e && (!m || e.ratio < m.ratio)) m = { ...e, emph: true }; }
    if (m) res.push({ i, t: +(k / fps).toFixed(2), text: p.words.map((w) => w.text).join(' '), ...m });
  }
  return res;
}
