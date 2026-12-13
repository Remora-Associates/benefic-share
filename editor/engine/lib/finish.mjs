// M23 Finishing looks: grain, halation, glow, chromatic aberration, scan lines, lens, light leak, in the grade pass.
// ONE filter graph, used by the grade render (conform/cut-graded.mp4, 540p preview) and the export (delivery size), so the
// finished look is the same in both: every amount scales with the frame (pixel shifts, blur radii, line period), and the grain's
// per-pixel strength scales with the width so it reads the same once both are shown at one size (noise averages down by 2 per
// halving). grade/grade.json "finish": a preset name, or { "preset": "tutorial", "grain": 0.5, ... } (0 = off, 1 = strong).
import fsp from 'node:fs/promises';
import path from 'node:path';

import { FINISH_KEYS, finishActive } from '../gfx/finish-core.js';
export { FINISH_KEYS, FINISH_PRESETS, finishSettings, finishActive, finishLabel } from '../gfx/finish-core.js';

const r4 = (x) => +x.toFixed(4);

/** Scan-line mask (PGM, white = untouched): dark rows every ~4 px at 1920 high. */
async function scanMask(file, W, H, amt) {
  const per = Math.max(2, Math.round((4 * H) / 1920)), dark = Math.round(255 * (1 - 0.38 * amt));
  const head = Buffer.from(`P5\n${W} ${H}\n255\n`), px = Buffer.alloc(W * H, 255);
  for (let y = 0; y < H; y++) if (y % per >= per / 2) px.fill(dark, y * W, (y + 1) * W);
  await fsp.writeFile(file, Buffer.concat([head, px]));
}
/** Light-leak plate (PPM, twice as wide as the frame): warm soft blobs on black, drifted across by the crop. */
async function leakPlate(file, W, H) {
  const w2 = W * 2, head = Buffer.from(`P6\n${w2} ${H}\n255\n`), px = Buffer.alloc(w2 * H * 3);
  const blobs = [[0.12, 0.2, 0.35, [255, 120, 40]], [0.45, 0.75, 0.3, [255, 60, 30]], [0.78, 0.3, 0.4, [255, 170, 80]], [1.05, 0.6, 0.28, [255, 90, 50]]];
  for (let y = 0; y < H; y++) for (let x = 0; x < w2; x++) {
    let r = 0, g = 0, b = 0;
    for (const [bx, by, rad, c] of blobs) {
      const dx = (x / H - bx * (w2 / H)) / rad, dy = (y / H - by) / rad, k = Math.exp(-(dx * dx + dy * dy) * 2.2);
      r += c[0] * k; g += c[1] * k; b += c[2] * k;
    }
    const i = (y * w2 + x) * 3; px[i] = Math.min(255, r); px[i + 1] = Math.min(255, g); px[i + 2] = Math.min(255, b);
  }
  await fsp.writeFile(file, Buffer.concat([head, px]));
}

/**
 * Append the RGB part of the finish to a filter graph that is in rgb24 at W×H.
 * S = { f, inputs, cur, idx } (mutated); dir = the ffmpeg cwd where the masks are written.
 */
export async function finishRgb(S, fin, W, H, fps, dir) {
  if (!finishActive(fin)) return S;
  const u = Math.min(W, H) / 1080, fpsStr = String(fps);
  let n = 0; const lab = () => `[fz${++n}]`;
  const push = (filter) => { const o = lab(); S.f.push(`${S.cur}${filter}${o}`); S.cur = o; };
  if (fin.lens) push(`lenscorrection=k1=${r4(-0.14 * fin.lens)}:k2=${r4(-0.05 * fin.lens)}:i=bilinear`);   // barrel-ish, never black corners
  if (fin.ca) { const px = Math.max(1, Math.round(fin.ca * 7 * u)); push(`rgbashift=rh=${-px}:bh=${px}:edge=smear`); }
  for (const [k, thr, tint, op] of [['glow', 0.55, null, 0.65], ['halation', 0.72, 'rr=1:rg=0:rb=0:gr=0:gg=0.32:gb=0:br=0:bg=0:bb=0.08', 0.85]]) {
    if (!fin[k]) continue;
    const a = lab(), b = lab(), g = lab(), o = lab();
    const sw = Math.max(16, Math.round(W / 4 / 2) * 2), sh = Math.max(16, Math.round(H / 4 / 2) * 2), sigma = r4(14 * (sw / 270));
    S.f.push(`${S.cur}split${a}${b}`,
      `${b}scale=${sw}:${sh}:flags=area,curves=all='0/0 ${thr}/0 1/1'${tint ? `,colorchannelmixer=${tint}` : ''},gblur=sigma=${sigma},scale=${W}:${H}:flags=bilinear${g}`,
      `${g}format=gbrp[fz${n}p]`, `${a}format=gbrp[fz${n}q]`, `[fz${n}q][fz${n}p]blend=all_mode=screen:all_opacity=${r4(fin[k] * op)}${o}`);
    S.cur = o;
  }
  if (fin.scanlines) {
    await scanMask(path.join(dir, 'scanlines.pgm'), W, H, fin.scanlines);
    S.inputs.push('-loop', '1', '-framerate', fpsStr, '-i', 'scanlines.pgm');
    const m = lab(), o = lab();
    S.f.push(`[${S.idx}:v]format=gray,format=gbrp${m}`, `${S.cur}format=gbrp[fz${n}q]`, `[fz${n}q]${m}blend=all_mode=multiply:shortest=1${o}`); S.cur = o; S.idx++;
  }
  if (fin.leak) {
    await leakPlate(path.join(dir, 'leak.ppm'), W, H);
    S.inputs.push('-loop', '1', '-framerate', fpsStr, '-i', 'leak.ppm');
    const m = lab(), o = lab();   // drifts across and back every 11 s
    S.f.push(`[${S.idx}:v]format=gbrp,crop=${W}:${H}:x='${W}*(0.5-0.5*cos(2*PI*t/11))':y=0${m}`, `${S.cur}format=gbrp[fz${n}q]`, `[fz${n}q]${m}blend=all_mode=screen:shortest=1:all_opacity=${r4(fin.leak * 0.55)}${o}`); S.cur = o; S.idx++;
  }
  return S;
}

/** The YUV part (after the BT.709 conversion back): film grain on the luma, the same random sequence every render. */
export function finishYuv(fin, W) {
  if (!fin?.grain) return '';
  return `,noise=c0s=${Math.max(1, Math.round(fin.grain * 26 * (W / 1080)))}:c0f=t+u:all_seed=20231`;
}

// ---------- measure (grade report + tests): each effect as a number, before vs after, at one size (540 wide) ----------
import { FFMPEG, runOk } from './util.mjs';
const CMM = 'in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int';
/** RGB frames at times t (s), scaled to w wide. */
export async function rgbFrames(file, times, w = 540) {
  const out = [];
  for (const t of times) {
    const ch = [];
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-vf', `scale=${w}:-2:${CMM}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], 'frame for finish measure', { stdoutStream: (d) => ch.push(d) });
    const b = Buffer.concat(ch); out.push({ w, h: b.length / 3 / w, px: b });
  }
  return out;
}
const lumaOf = (F) => { const n = F.w * F.h, L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = 0.2126 * F.px[i * 3] + 0.7152 * F.px[i * 3 + 1] + 0.0722 * F.px[i * 3 + 2]; return L; };
/** Numbers per frame: fine detail (grain), scan-line rhythm, R/B horizontal offset (CA), mean luma, dark-area lift near highlights (glow). */
export function finishNumbers(F) {
  const { w, h, px } = F, L = lumaOf(F);
  let hf = 0, nh = 0;
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) { const i = y * w + x; hf += Math.abs(4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]); nh++; }
  const rows = new Float64Array(h); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) s += L[y * w + x]; rows[y] = s / w; }
  let rd = 0; for (let y = 2; y < h - 2; y++) rd += Math.abs(rows[y] - (rows[y - 1] + rows[y + 1]) / 2); rd /= h - 4;
  // CA: the horizontal shift that best lines up the red channel's edges with the blue channel's, centre half of the frame
  const ex = (c, x, y) => px[(y * w + x) * 3 + c] - px[(y * w + x - 1) * 3 + c];
  let best = 0, bs = Infinity;
  for (let s = -6; s <= 6; s++) { let e = 0; for (let y = Math.floor(h / 4); y < (3 * h) / 4; y += 3) for (let x = 8 + Math.floor(w / 4); x < (3 * w) / 4 - 8; x++) e += Math.abs(ex(0, x + s, y) - ex(2, x, y)); if (e < bs) { bs = e; best = s; } }
  let mean = 0; for (let i = 0; i < L.length; i++) mean += L[i]; mean /= L.length;
  return { detail: +(hf / nh).toFixed(2), rowRipple: +rd.toFixed(3), caShift: best, luma: +mean.toFixed(1) };
}
/** Border-vs-centre change between two frames of the same moment (lens distortion moves the edges, not the middle). */
export function edgeShift(A, B) {
  const { w, h } = A, LA = lumaOf(A), LB = lumaOf(B); let e = 0, ne = 0, c = 0, nc = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.abs(LA[y * w + x] - LB[y * w + x]), bx = Math.min(x, w - 1 - x) / w, by = Math.min(y, h - 1 - y) / h; if (bx < 0.08 || by < 0.06) { e += d; ne++; } else if (bx > 0.3 && by > 0.3) { c += d; nc++; } }
  return +((e / ne) / Math.max(0.5, c / nc)).toFixed(2);
}
/** Before/after report of the finish on the same moments. */
export async function measureFinish(before, after, times, w = 540) {
  const A = await rgbFrames(before, times, w), B = await rgbFrames(after, times, w);
  const avg = (arr, k) => +(arr.reduce((s, x) => s + x[k], 0) / arr.length).toFixed(3);
  const na = A.map(finishNumbers), nb = B.map(finishNumbers);
  return {
    before: { detail: avg(na, 'detail'), rowRipple: avg(na, 'rowRipple'), caShift: avg(na, 'caShift'), luma: avg(na, 'luma') },
    after: { detail: avg(nb, 'detail'), rowRipple: avg(nb, 'rowRipple'), caShift: avg(nb, 'caShift'), luma: avg(nb, 'luma') },
    edgeVsCentre: +(A.reduce((s, a, i) => s + edgeShift(a, B[i]), 0) / A.length).toFixed(2),
  };
}
