// M47 motion meter: `benefic motion <video|job|folder> [--range a-b] [--crop x,y,w,h]`. ffmpeg + Node only, no GPU.
// Low-res grey frames at the native rate → mean change per frame in an 8×8 grid of cells → cuts, pops (1-3 frame spikes),
// dead stops (moving, then still at once), hard starts (still, then full speed at once), stepping (move/still alternating),
// still runs, settle tails, moving events per minute and a camera-move guess (whole-frame shift / zoom).
// Writes motion.json + a 1600×500 strip PNG (thumbnails over the change curve and one lane per finding).
// The idea and the kinds of findings come from cinetic's `frames.mjs motion` (MIT, © Leonxlnx; docs/CREDITS.md);
// the code, thresholds and camera guess are our own. Pixel change is evidence to look at, not a verdict on the motion.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, runOk, BeneficError, writeJSON, readJSON, exists } from './util.mjs';
import { probe, VIDEO_EXT } from './probe.mjs';

const G = 8;                     // cells per side
const AW = 128;                  // analysis width (px)
const q = (a, p) => { if (!a.length) return null; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r2 = (x) => Math.round(x * 100) / 100;

/** "12.5-30" | "12.5" → [a, b|null]; "x,y,w,h" (px of the source, or 0-1 shares) → {x,y,w,h} in px. */
export function parseRange(s) { if (!s || s === true) return null; const m = String(s).match(/^([\d.]+)(?:\s*-\s*([\d.]+))?$/); if (!m) throw new BeneficError(`Bad --range "${s}"`, 'Use seconds: --range 12.5-30'); return [+m[1], m[2] != null ? +m[2] : null]; }
export function parseCrop(s, W, H) {
  if (!s || s === true) return null; if (typeof s === 'object') return s;
  const v = String(s).split(/[,x: ]+/).map(Number); if (v.length !== 4 || v.some((x) => !Number.isFinite(x))) throw new BeneficError(`Bad --crop "${s}"`, 'Use --crop x,y,w,h in px (or 0-1 shares of the frame)');
  const frac = v.every((x) => x <= 1);
  const [x, y, w, h] = frac ? [v[0] * W, v[1] * H, v[2] * W, v[3] * H] : v;
  return { x: Math.round(x / 2) * 2, y: Math.round(y / 2) * 2, w: Math.max(16, Math.round(w / 2) * 2), h: Math.max(16, Math.round(h / 2) * 2) };
}

/** Decode grey frames (premultiplied over black, so a transparent graphics layer reads as black) at the native rate. */
export async function greyFrames(file, { range = null, crop = null, width = AW } = {}) {
  const pr = await probe(file);
  if (!pr.ok || !pr.video) throw new BeneficError(`Not a video: ${file}`, pr.error || 'Give an mp4/mov file');
  const V = pr.video, fps = V.fps?.value || V.avgFps?.value || 30, cw = crop ? crop.w : V.width, ch = crop ? crop.h : V.height;
  const w = width, h = Math.max(G * 2, Math.round((width * ch) / cw / 2) * 2), n = w * h;
  const vf = [...(/a/.test(V.pixFmt || '') || /\.mov$/i.test(file) ? ['format=rgba', 'premultiply=inplace=1'] : []), ...(crop ? [`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`] : []), `scale=${w}:${h}:flags=area`, 'format=gray'].join(',');
  const args = ['-v', 'error', '-nostdin', ...(range ? ['-ss', String(range[0])] : []), '-i', file, ...(range && range[1] != null ? ['-t', String(Math.max(0.05, range[1] - range[0]))] : []), '-an', '-vf', vf, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'];
  const frames = []; let buf = Buffer.alloc(0);
  await runOk(FFMPEG, args, 'decode frames', { stdoutStream: (d) => { buf = buf.length ? Buffer.concat([buf, d]) : d; while (buf.length >= n) { frames.push(new Uint8Array(buf.subarray(0, n))); buf = buf.subarray(n); } } });
  return { frames, w, h, fps, t0: range ? range[0] : 0, duration: pr.duration, srcW: V.width, srcH: V.height };
}

// ---------- per-frame measures ----------
function cellChange(a, b, w, h) {
  const cells = new Float32Array(G * G), cnt = new Float32Array(G * G); let s = 0;
  for (let y = 0; y < h; y++) { const cy = Math.min(G - 1, Math.floor((y * G) / h)), row = y * w; for (let x = 0; x < w; x++) { const d = Math.abs(a[row + x] - b[row + x]), k = cy * G + Math.min(G - 1, Math.floor((x * G) / w)); cells[k] += d; cnt[k]++; s += d; } }
  for (let k = 0; k < cells.length; k++) cells[k] /= cnt[k] || 1;
  return { cells, mean: s / (w * h) };
}
/** Per cell: mean |horizontal| + |vertical| grey step (how much structure a cell has; flat colour ≈ 0). */
export function cellTexture(a, w, h) {
  const cells = new Float32Array(G * G), cnt = new Float32Array(G * G);
  for (let y = 0; y < h - 1; y++) { const cy = Math.min(G - 1, Math.floor((y * G) / h)), row = y * w; for (let x = 0; x < w - 1; x++) { const k = cy * G + Math.min(G - 1, Math.floor((x * G) / w)); cells[k] += Math.abs(a[row + x + 1] - a[row + x]) + Math.abs(a[row + w + x] - a[row + x]); cnt[k]++; } }
  for (let k = 0; k < cells.length; k++) cells[k] /= cnt[k] || 1;
  return cells;
}
function down(a, w, h, f) {   // box downsample by f
  const W = Math.floor(w / f), H = Math.floor(h / f), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += a[(y * f + j) * w + x * f + i]; o[y * W + x] = s / (f * f); }
  return { d: o, w: W, h: H };
}
function sad(A, B, w, h, dx, dy, m = 2) {   // mean |A(x) - B(x - d)| over the overlap (margin m)
  let s = 0, n = 0; const x0 = Math.max(m, dx + m), x1 = Math.min(w - m, w + dx - m), y0 = Math.max(m, dy + m), y1 = Math.min(h - m, h + dy - m);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += Math.abs(A[y * w + x] - B[(y - dy) * w + x - dx]); n++; }
  return n > (w * h) / 4 ? s / n : Infinity;
}
function sadZoom(A, B, w, h, z) {   // A ≈ B scaled by z about the centre
  let s = 0, n = 0; const cx = w / 2, cy = h / 2;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const sx = Math.round(cx + (x - cx) / z), sy = Math.round(cy + (y - cy) / z); if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue; s += Math.abs(A[y * w + x] - B[sy * w + sx]); n++; }
  return n ? s / n : Infinity;
}
/** Whole-frame motion between two frames: best shift (coarse 1/4 res ±5, then ±1 at 1/2 res) or a 3 % zoom. */
export function cameraStep(a, b, w, h) {
  const A4 = down(a, w, h, 4), B4 = down(b, w, h, 4); let best = { dx: 0, dy: 0, e: sad(A4.d, B4.d, A4.w, A4.h, 0, 0) }; const e0 = best.e;
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { if (!dx && !dy) continue; const e = sad(A4.d, B4.d, A4.w, A4.h, dx, dy); if (e < best.e) best = { dx, dy, e }; }
  const A2 = down(a, w, h, 2), B2 = down(b, w, h, 2), e2 = sad(A2.d, B2.d, A2.w, A2.h, 0, 0); let fine = { dx: 0, dy: 0, e: e2 };
  if (best.dx || best.dy) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const dx = best.dx * 2 + i, dy = best.dy * 2 + j, e = sad(A2.d, B2.d, A2.w, A2.h, dx, dy); if (e < fine.e) fine = { dx, dy, e }; }
  let zin = Infinity, zout = Infinity; for (const z of [1.015, 1.03, 1.06]) { zin = Math.min(zin, sadZoom(A2.d, B2.d, A2.w, A2.h, z)); zout = Math.min(zout, sadZoom(A2.d, B2.d, A2.w, A2.h, 1 / z)); }
  const zb = Math.min(zin, zout);
  const shiftGain = e2 > 0 ? 1 - fine.e / e2 : 0, zoomGain = e2 > 0 ? 1 - zb / e2 : 0;
  if (e0 === Infinity) return { dx: 0, dy: 0, zoom: 0, gain: 0 };
  return zoomGain > shiftGain + 0.05 ? { dx: 0, dy: 0, zoom: zin < zout ? 1 : -1, gain: zoomGain, e: e2 } : { dx: fine.dx / A2.w, dy: fine.dy / A2.h, zoom: 0, gain: shiftGain, e: e2 };
}

// ---------- the analysis ----------
const groups = (mask) => {   // 8-connected groups of true cells
  const seen = new Set(), out = [];
  for (let k = 0; k < mask.length; k++) if (mask[k] && !seen.has(k)) { const g = [], st = [k]; seen.add(k); while (st.length) { const c = st.pop(); g.push(c); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const x = (c % G) + i, y = Math.floor(c / G) + j, n = y * G + x; if (x >= 0 && y >= 0 && x < G && y < G && mask[n] && !seen.has(n)) { seen.add(n); st.push(n); } } } out.push(g); }
  return out;
};
const boxOf = (g) => { const xs = g.map((k) => k % G), ys = g.map((k) => Math.floor(k / G)); return [Math.min(...xs) / G, Math.min(...ys) / G, (Math.max(...xs) + 1) / G, (Math.max(...ys) + 1) / G]; };
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const where = (b) => { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; return `${cy < 0.34 ? 'top' : cy > 0.66 ? 'bottom' : 'middle'}${cx < 0.34 ? ' left' : cx > 0.66 ? ' right' : ''}`; };

/** Analyse decoded frames. Returns the report (times in seconds of the source; frames counted from the range start). */
export function analyse(D, { file = '', declaredCuts = [] } = {}) {
  const { frames: fr, w, h, fps, t0 } = D, n = fr.length;
  const f = [{ i: 0, t: t0, mean: 0, cells: new Float32Array(G * G), cam: null }];
  for (let i = 1; i < n; i++) { const c = cellChange(fr[i], fr[i - 1], w, h); f.push({ i, t: +(t0 + i / fps).toFixed(4), mean: c.mean, cells: c.cells, cam: null }); }
  const T = (i) => +(t0 + i / fps).toFixed(3);
  const noise = q(f.slice(1).flatMap((x) => Array.from(x.cells)), 0.2) || 0;
  const thr = Math.max(0.35, Math.min(3, noise * 4 + 0.2));
  const active = f.map((x, i) => i > 0 && x.cells.some((v) => v > thr));
  // cuts: a frame-wide change far above its neighbourhood (the same rule as the style sampler, M14), or a declared cut
  const cutIdx = [];
  for (let i = 1; i < n; i++) {
    const win = f.slice(Math.max(1, i - 8), i).concat(f.slice(i + 1, i + 9)).map((x) => x.mean), m = q(win, 0.5) || 0, d = f[i].mean;
    const decl = declaredCuts.some((c) => Math.abs((c - t0) * fps - i) < 1);
    if ((decl && d > thr * 2) || (d > 14 && d > 3 * m + 4 && d >= f[i - 1].mean && d >= (f[i + 1]?.mean ?? 0) && (!cutIdx.length || i - cutIdx.at(-1) > fps * 0.25))) cutIdx.push(i);
  }
  const cutSet = new Set(cutIdx), nearCut = (i, r = 2) => cutIdx.some((c) => Math.abs(c - i) <= r);
  const ev = (list, a, b, g, extra = {}) => {
    const box = boxOf(g), prior = list.find((e) => a <= e._b + 2 && overlap(e.box, box));
    if (prior) { prior._b = Math.max(prior._b, b); prior.to = T(prior._b); prior.toFrame = prior._b; prior.box = [Math.min(prior.box[0], box[0]), Math.min(prior.box[1], box[1]), Math.max(prior.box[2], box[2]), Math.max(prior.box[3], box[3])]; return; }
    list.push({ at: T(a), to: T(b), frame: a, toFrame: b, _b: b, box, where: where(box), ...extra });
  };
  const pops = [], deadStops = [], hardStarts = [], stepping = [];
  for (let i = 4; i < n - 3; i++) {
    if (nearCut(i)) continue;
    for (let len = 1; len <= 3; len++) {
      const end = i + len - 1; if (end + 3 >= n || nearCut(end)) continue;
      const mask = Array.from({ length: G * G }, (_, k) => {
        const pre = Math.max(...[1, 2, 3].map((j) => f[i - j].cells[k])), post = Math.max(...[1, 2, 3].map((j) => f[end + j].cells[k]));
        let peak = 0; for (let j = i; j <= end; j++) peak = Math.max(peak, f[j].cells[k]);
        return peak > Math.max(3, thr * 5, pre * 5, post * 5) && f[i].cells[k] > peak * 0.35 && f[end].cells[k] > peak * 0.35 && (len < 3 || f[i + 1].cells[k] < peak * 0.25);
      });
      for (const g of groups(mask)) if (g.length >= 1) ev(pops, i, end, g, { frames: len, peak: r2(Math.max(...g.map((k) => Math.max(...f.slice(i, end + 1).map((x) => x.cells[k]))))) });
    }
    if (i >= 5) { const mask = Array.from({ length: G * G }, (_, k) => { const p = [4, 3, 2, 1].map((j) => f[i - j].cells[k]); return p.every((v) => v > thr) && p[3] > Math.max(thr * 3, Math.max(...p) * 0.6) && [0, 1, 2].every((j) => f[i + j].cells[k] <= thr); });
      for (const g of groups(mask)) if (g.length >= 2) ev(deadStops, i, i, g, { speedBefore: r2(Math.max(...g.map((k) => f[i - 1].cells[k]))) }); }
    if (i >= 7 && i + 5 < n) { const mask = Array.from({ length: G * G }, (_, k) => [1, 2, 3, 4, 5, 6].every((j) => f[i - j].cells[k] <= thr) && f[i].cells[k] > Math.max(2, thr * 4) && f[i].cells[k] >= Math.max(...[1, 2, 3, 4, 5].map((j) => f[i + j].cells[k])) * 0.95);
      for (const g of groups(mask)) if (g.length >= 2) ev(hardStarts, i, i, g); }
  }
  // per region (four quadrants): stepping and settle tails
  const regions = [0, 1, 2, 3].map((r) => Array.from({ length: G * G }, (_, k) => k).filter((k) => ((k % G) >= G / 2 ? 1 : 0) + (Math.floor(k / G) >= G / 2 ? 2 : 0) === r));
  const tails = [], onsets = [];
  for (const [ri, cells] of regions.entries()) {
    const v = f.map((x, i) => (i && !cutSet.has(i) ? cells.reduce((s, k) => s + x.cells[k], 0) / cells.length : 0));
    for (let i = 1; i + 9 < n; i++) {
      const win = v.slice(i, i + 10), hi = q(win, 0.8), lo = q(win, 0.2);
      if (hi < 0.12 || lo > hi * 0.3 || win.some((_, j) => nearCut(i + j))) continue;
      const bits = win.map((x) => x > hi * 0.5), flips = bits.slice(1).filter((x, j) => x !== bits[j]).length;
      if (flips < 8) continue;
      let j = i + 9; while (j + 1 < n && !nearCut(j + 1) && (v[j + 1] > hi * 0.5) !== (v[j] > hi * 0.5)) j++;
      ev(stepping, i, j, cells, { pattern: lo <= thr ? 'move/still alternating' : 'high/low alternating' }); i = j;
    }
    const floor = Math.max(0.12, thr * 0.5);
    for (let i = 1; i < n; i++) {
      if (v[i] <= floor || (v[i - 1] > floor && !cutSet.has(i))) continue;
      const a = i; let j = i;
      while (j + 1 < n && !cutSet.has(j + 1) && !(v[j + 1] <= floor && (v[j + 2] ?? 0) <= floor && (v[j + 3] ?? 0) <= floor)) j++;
      const calmBefore = a >= 4 && [1, 2, 3].every((k) => v[a - k] <= floor);
      if (calmBefore && !nearCut(a)) onsets.push({ i: a, region: ri });
      if (j - a >= 3) {
        let pk = a; for (let k = a; k <= j; k++) if (v[k] >= v[pk]) pk = k;
        const complete = j + 3 < n && !cutSet.has(j + 1) && (calmBefore || cutSet.has(a - 1));
        tails.push({ at: T(a), to: T(j), region: ['top left', 'top right', 'bottom left', 'bottom right'][ri], peakAt: T(pk), tail: j + 1 - pk, complete });
      }
      i = j;
    }
  }
  // moving events: burst onsets in any region (onsets within 3 frames merged), cuts not counted
  onsets.sort((a, b) => a.i - b.i); const events = [];
  for (const o of onsets) if (!events.length || o.i - events.at(-1).frame > 3) events.push({ at: T(o.i), frame: o.i, regions: [o.region] }); else if (!events.at(-1).regions.includes(o.region)) events.at(-1).regions.push(o.region);
  // stillness (the last 1.5 s of the file excluded, as cinetic does)
  // a frame with nothing on it: transparent (black) or a plain / evenly patterned backdrop (no cell stands out in structure)
  const blank = (i) => { const t = Float64Array.from(cellTexture(fr[i], w, h)).sort(); return t[t.length - 1] <= t[t.length >> 1] * 1.5 + 0.5; };
  const lastT = D.duration ? D.duration - 1.5 : Infinity, stills = []; let stillN = 0, measured = 0;
  for (let i = 1; i < n; i++) { if (f[i].t >= lastT) continue; measured++; if (!active[i]) stillN++; }
  for (let i = 1; i < n; i++) if (!active[i]) { const a = i; while (i + 1 < n && !active[i + 1]) i++; if (i - a + 1 > 8) stills.push({ at: T(a), to: T(i), frames: i - a + 1, beforeEnd: f[a].t < lastT, ...(blank(a) && blank(i) ? { empty: true } : {}) }); }
  // camera guess: whole-frame shift / zoom that explains most of the change, on ≥ 3 frames in a row (1-frame gaps allowed)
  // A camera move shifts everything with structure, so most textured cells must change too: one long line moving over flat
  // colour (a shift lines it up, the flat areas give no evidence against it) is not a pan while the static edges stay put.
  const camOK = (i) => { const tx = cellTexture(fr[i - 1], w, h), tc = []; for (let k = 0; k < G * G; k++) if (tx[k] > 2) tc.push(k); return tc.length < 3 || tc.filter((k) => f[i].cells[k] > thr).length >= tc.length * 0.7; };
  for (let i = 1; i < n; i++) { if (cutSet.has(i) || f[i].cells.filter((x) => x > thr).length < G * G * 0.15 || !camOK(i)) continue; const c = cameraStep(fr[i], fr[i - 1], w, h); if (c.gain > 0.3 && (c.zoom || Math.abs(c.dx) + Math.abs(c.dy) > 0)) f[i].cam = c; }
  const camera = []; for (let i = 1; i < n; i++) if (f[i].cam) {
    const a = i; let j = i; while (j + 1 < n && !cutSet.has(j + 1) && (f[j + 1].cam || (f[j + 2]?.cam && !cutSet.has(j + 2)))) j++;
    if (j - a + 1 >= 3) { const cs = f.slice(a, j + 1).map((x) => x.cam).filter(Boolean), dx = cs.reduce((s, c) => s + c.dx, 0), dy = cs.reduce((s, c) => s + c.dy, 0), zs = cs.reduce((s, c) => s + c.zoom, 0);
      const kind = Math.abs(zs) > cs.length * 0.5 ? (zs > 0 ? 'push' : 'pull') : Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'pan right' : 'pan left') : dy < 0 ? 'pan down' : 'pan up';   // the picture moves left = the camera pans right
      camera.push({ at: T(a), to: T(j), frames: j - a + 1, kind, travel: kind.startsWith('pan') ? r2(Math.hypot(dx, dy)) : null, fast: kind.startsWith('pan') && Math.hypot(dx, dy) / (j - a + 1) > 0.05 }); }
    i = j;
  }
  const span = Math.max(1 / fps, (n - 1) / fps), mins = span / 60;
  const comp = tails.filter((x) => x.complete).map((x) => x.tail);
  const clean = (L) => L.map(({ _b, ...x }) => x);
  return {
    meter: 3, file, fps: r2(fps), range: [r2(t0), r2(t0 + span)], seconds: r2(span), frames: n, analysis: { w, h, cells: `${G}x${G}`, noise: r2(noise), movingCell: r2(thr), units: 'mean absolute grey change 0-255' },
    curve: f.map((x) => r2(x.mean)),
    cuts: cutIdx.map((i) => ({ at: T(i), frame: i })), pops: clean(pops), deadStops: clean(deadStops), hardStarts: clean(hardStarts), stepping: clean(stepping),
    stillness: { share: measured ? r2(stillN / measured) : 0, stillFrames: stillN, measured, runs: stills, longest: stills.reduce((m, x) => (x.beforeEnd && x.frames > (m?.frames || 0) ? x : m), null) },
    tails: { median: q(comp, 0.5), short: comp.filter((x) => x < 4).length, complete: comp.length, list: tails },
    events: { count: events.length, perMin: r2(events.length / mins), list: events },
    camera: { moves: camera.length, perMin: r2(camera.length / mins), list: camera },
    perMin: { cuts: r2(cutIdx.length / mins), pops: r2(pops.length / mins) },
    summary: `${cutIdx.length} cuts, ${pops.length} pops, ${deadStops.length} dead stops, ${hardStarts.length} hard starts, ${stepping.length} stepping, still ${Math.round((measured ? stillN / measured : 0) * 1000) / 10} % (longest ${stills.filter((x) => x.beforeEnd).reduce((m, x) => Math.max(m, x.frames), 0)} f), median tail ${q(comp, 0.5) ?? 'n/a'} f, ${r2(events.length / mins)} events/min, ${camera.length} camera moves`,
  };
}

// ---------- the strip PNG ----------
const LANES = [['CUT', 'cuts', [109, 164, 255]], ['POP', 'pops', [255, 105, 128]], ['DEAD STOP', 'deadStops', [255, 172, 86]], ['HARD START', 'hardStarts', [207, 136, 244]], ['STEPPING', 'stepping', [243, 215, 105]], ['STILL', 'still', [92, 198, 180]], ['CAMERA', 'camera', [120, 220, 120]], ['EVENT', 'events', [200, 200, 200]]];
export async function strip(file, R, out, { crop = null } = {}) {
  const SW = 1600, GH = 320, LX = 110, PW = SW - LX - 10, n = R.frames, px = (i) => LX + Math.round((i / Math.max(1, n - 1)) * (PW - 1));
  const img = Buffer.alloc(SW * GH * 3, 18), put = (x, y, c) => { if (x < 0 || y < 0 || x >= SW || y >= GH) return; const o = (y * SW + x) * 3; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; };
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(x, y, c); };
  const top = 26, gh = 130, max = Math.max(4, ...R.curve);
  rect(LX, top, LX + PW, top + gh, [28, 28, 30]);
  for (let i = 1; i < n; i++) { const v = Math.sqrt(R.curve[i] / max), x = px(i), y = top + gh - Math.round(v * gh); rect(x, y, Math.max(x + 1, px(i + 1)), top + gh, [150, 150, 160]); }
  const thrY = top + gh - Math.round(Math.sqrt(R.analysis.movingCell / max) * gh); for (let x = LX; x < LX + PW; x += 4) put(x, thrY, [90, 90, 90]);
  const lane0 = top + gh + 8, lh = 18;
  LANES.forEach(([, key, c], li) => {
    const y0 = lane0 + li * lh; rect(LX, y0, LX + PW, y0 + lh - 3, [26, 26, 28]);
    const fr = (t) => Math.round((t - R.range[0]) * R.fps);
    const list = key === 'still' ? R.stillness.runs : key === 'camera' ? R.camera.list : key === 'events' ? R.events.list : R[key];
    for (const e of list) { const a = fr(e.at), b = e.to != null ? fr(e.to) : a; rect(px(a), y0, Math.max(px(a) + 2, px(b) + 2), y0 + lh - 3, c); }
  });
  const tmp = out.replace(/\.png$/i, '') + '.graph.rgb'; fs.writeFileSync(tmp, img);
  const tickEvery = R.seconds > 60 ? 10 : R.seconds > 20 ? 5 : R.seconds > 6 ? 1 : 0.5;
  const esc = (s) => String(s).replace(/\\/g, '/').replace(/[:']/g, (m) => `\\${m}`).replace(/%/g, '\\%');
  const txt = [[`MOTION  ${esc(path.basename(file))}  ${R.range[0]}-${R.range[1]} s  ${esc(R.summary)}`, 8, 6, 15, 'white']];
  LANES.forEach(([lab], li) => txt.push([lab, 8, lane0 + li * lh + 1, 12, 'gray']));
  for (let s = Math.ceil(R.range[0] / tickEvery) * tickEvery; s <= R.range[1] + 1e-6; s += tickEvery) txt.push([`${+s.toFixed(1)}s`, px(Math.round((s - R.range[0]) * R.fps)) - 8, GH - 16, 12, 'gray']);
  const draw = txt.map(([s, x, y, sz, col]) => `drawtext=fontfile=Inter-Variable.ttf:text='${s}':x=${x}:y=${y}:fontsize=${sz}:fontcolor=${col}:expansion=none`).join(',');
  const ar = (crop ? crop.w / crop.h : R.srcW / R.srcH) || 9 / 16, th = 176, tw = Math.max(2, Math.round((th * ar) / 2) * 2), N = Math.max(2, Math.min(16, Math.floor(SW / (tw + 4))));
  const cropF = crop ? `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y},` : '';
  const alpha = /\.mov$/i.test(file) ? 'format=rgba,premultiply=inplace=1,' : '';
  await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', String(R.range[0]), '-t', String(Math.max(0.1, R.seconds)), '-i', path.resolve(file), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${SW}x${GH}`, '-i', path.resolve(tmp),
    '-filter_complex', `[0:v]${alpha}fps=${(N / Math.max(0.1, R.seconds)).toFixed(4)},${cropF}scale=${tw}:${th},pad=${tw + 4}:${th + 4}:2:2:color=0x303030,tile=${N}x1,pad=${SW}:${th + 4}:(ow-iw)/2:0:color=0x121212[th];[1:v]${draw}[g];[th][g]vstack,format=rgb24`, '-frames:v', '1', path.resolve(out)],
  'motion strip', { cwd: path.join(ROOT, 'assets', 'fonts') });
  fs.rmSync(tmp, { force: true });
  return out;
}

// ---------- entry points ----------
/** One video (or a range / crop of it): motion.json + strip PNG in outDir. */
export async function motionVideo(file, { range = null, crop = null, outDir = null, name = null, declaredCuts = [], stripPng = true } = {}) {
  if (!exists(file)) throw new BeneficError(`No such file: ${file}`, 'benefic motion <video|job|folder>');
  const pr = await probe(file); const C = parseCrop(crop, pr.video?.width, pr.video?.height);
  const D = await greyFrames(file, { range, crop: C });
  if (D.frames.length < 3) throw new BeneficError(`Too few frames in ${path.basename(file)}${range ? ` ${range.join('-')}` : ''}`, 'Check --range');
  const R = analyse(D, { file, declaredCuts }); R.crop = C; R.srcW = D.srcW; R.srcH = D.srcH;
  outDir = outDir || path.join(path.dirname(file), 'motion'); fs.mkdirSync(outDir, { recursive: true });
  const base = name || `${path.basename(file).replace(/\.[^.]+$/, '')}${range ? `_${range[0]}-${range[1] ?? 'end'}` : ''}`;
  R.json = path.join(outDir, `${base}.motion.json`); await writeJSON(R.json, R);
  if (stripPng) R.strip = await strip(file, R, path.join(outDir, `${base}.motion.png`), { crop: C });
  return R;
}

/** A job: each panel / full-screen graphic beat of the composited cut (conform/cut-gfx.mp4), cropped to the graphics field. */
export async function motionJob(job, { outDir = null, crop = null, beats = null } = {}) {
  const JD = path.join(ROOT, 'projects', job);
  if (!exists(JD)) throw new BeneficError(`No job ${job}`, 'benefic jobs');
  const video = ['conform/cut-gfx.mp4', 'conform/cut.mp4'].map((x) => path.join(JD, x)).find(exists);
  if (!video) throw new BeneficError(`${job} has no cut yet`, 'benefic cut <job> first');
  const plan = await readJSON(path.join(JD, 'plan', 'beatmap.timed.json'), { beats: [] });
  const pick = (plan.beats || []).filter((b) => (beats ? beats.includes(b.id) : b.treatment === 'fullscreen' || b.layout === 'full' || b.panel)).filter((b) => b.off - b.on >= 0.5);
  outDir = outDir || path.join(JD, 'analysis', 'motion');
  const pr = await probe(video), Wv = pr.video.width, Hv = pr.video.height;
  // the graphics field of a panel: the top 65 % of a 9:16 frame (K2 puts the speaker panel under ~y 1250 of 1920)
  const field = crop || (Hv > Wv ? `0,0,${Wv},${Math.round((Hv * 0.65) / 2) * 2}` : null);
  const out = [];
  for (const b of pick) out.push({ beat: b.id, on: b.on, off: b.off, ...(await motionVideo(video, { range: [b.on, b.off], crop: field, outDir, name: `${b.id}` })) });
  return { job, video, beats: out };
}

/** Every video in a folder (K7): one motion.json + strip each, and a summary table. */
export async function motionFolder(dir, { outDir = null, range = null, crop = null } = {}) {
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => VIDEO_EXT.has(path.extname(f).toLowerCase()) && !/[\\/]motion[\\/]/.test(f) && fs.statSync(f).isFile());
  outDir = outDir || path.join(dir, 'motion'); const rows = [];
  for (const f of files) { const R = await motionVideo(f, { range, crop, outDir, name: path.relative(dir, f).replace(/[\\/]/g, '_').replace(/\.[^.]+$/, '') }); rows.push(R); }
  const md = ['| Video | s | cuts/min | events/min | camera moves/min | still % | longest still f | median tail f | pops/min | dead stops | hard starts | stepping |', '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((R) => `| ${path.relative(dir, R.file)} | ${R.seconds} | ${R.perMin.cuts} | ${R.events.perMin} | ${R.camera.perMin} | ${Math.round(R.stillness.share * 1000) / 10} | ${R.stillness.longest?.frames ?? 0} | ${R.tails.median ?? '-'} | ${R.perMin.pops} | ${R.deadStops.length} | ${R.hardStarts.length} | ${R.stepping.length} |`)].join('\n');
  fs.writeFileSync(path.join(outDir, 'SUMMARY.md'), `# Motion meter (M47) over ${dir}\n\n${md}\n`);
  return { dir, outDir, rows, md };
}

/** Readout lines for the CLI. */
export function formatMotion(R) {
  const L = [`${path.basename(R.file)} ${R.range[0]}-${R.range[1]} s @ ${R.fps} fps: ${R.summary}`];
  const list = (lab, xs, f) => { if (xs.length) L.push(`  ${lab}: ${xs.slice(0, 8).map(f).join(', ')}${xs.length > 8 ? ` … (${xs.length})` : ''}`); };
  list('cuts', R.cuts, (e) => `${e.at}`); list('pops', R.pops, (e) => `${e.at} ${e.where}`); list('dead stops', R.deadStops, (e) => `${e.at} ${e.where}`);
  list('hard starts', R.hardStarts, (e) => `${e.at} ${e.where}`); list('still runs > 8 f', R.stillness.runs, (e) => `${e.at}-${e.to} (${e.frames} f)`);
  list('camera', R.camera.list, (e) => `${e.at} ${e.kind} ${e.frames} f`);
  if (R.strip) L.push(`  strip: ${R.strip}`);
  return L.join('\n');
}

// ---------- M48 motion gates: M47 on each rendered graphic layer (gfx/<id>.mov) ----------
// A style turns them on in presets/<style>/audit.json ("motionGates": true; bands under "motion"); `benefic audit --style-gates`
// forces them. With them on: a dead hold inside a graphic and a pop on data are errors; the bands (still share, events a
// minute, camera moves per panel) are warnings unless the style says "level": "fail". Off: a readout only.
// Defaults are cinetic's typicals (M45 §8): no still stretch over 15 f (0.5 s) before the last 1.5 s, ≤ 15 % still frames.
export const MOTION_DEFAULTS = { holdMax: 0.5, holdTail: 1.5, stillShareMax: 0.15, popsOnData: true, cameraOver: 4, cameraMin: 1, eventsPerMin: null, level: 'warn' };
const DATA_TEMPLATES = new Set(['stat', '3d-stat', '3d-bars', 'hf-mk-progress-stat', 'chart-line', 'chart-area', 'chart-bars', 'chart-race', 'funnel']);

/** Windows (seconds from the graphic's on) where numbers move: kw-scene counters (also inside a phone), or a whole data template. */
function dataWindows(g) {
  if (DATA_TEMPLATES.has(g.template)) return [[0, g.dur]];
  const els = g.params?.scene?.elements || [];
  return els.filter((e) => e.kind === 'counter' || (e.kind === 'phone' && e.counter)).map((e) => { const a = +(e.countAt ?? e.counter?.countAt ?? e.at) || 0, d = +(e.dur ?? e.counter?.dur ?? 1.0); return [a, a + d + 0.4]; });
}
const EFR = { crashIn: 10, popOver: 15, bounceHard: 22, snapSettle: 11, softLand: 12, whip: 7, glide: 10, cruise: 9, softInOut: 9, gentleIn: 9, accelExit: 13, crashOut: 17, house: 30 };
/** kw-scene camera moves as windows (s from the graphic's on): a pop while the whole canvas moves is the camera, not data. */
const cameraWindows = (g) => (g.params?.scene?.camera || []).filter((k) => (k.move || 'ease') !== 'cut' && (+k.at || 0) > 0)
  .map((k) => { const d = k.dur ?? (EFR[k.ease] ? EFR[k.ease] / 30 : k.move === 'whip' ? 0.3 : 0.6); return [+k.at - 0.07, +k.at + d + 0.07]; });
const cameraPlanned = (g) => { const k = g.params?.scene?.camera; return Array.isArray(k) ? k.filter((c) => (c.move || 'ease') !== 'cut' && (+c.at || 0) > 0).length : null; };

export async function motionGates(job, { force = false, outDir = null, only = null } = {}) {
  const { stageSettings } = await import('./preset.mjs');
  const JD = path.join(ROOT, 'projects', job);
  const S = await stageSettings('audit', { pDir: JD, defaults: { motionGates: false, motion: MOTION_DEFAULTS } });
  const on = !!(S.motionGates || force), B = { ...MOTION_DEFAULTS, ...(S.motion || {}) };
  const spec = await readJSON(path.join(JD, 'gfx', 'spec.json'));
  const rows = [], errors = [], warnings = [], missing = [];
  if (!spec) return { on, rows, errors, warnings, bands: B, note: 'no gfx/spec.json yet (build the graphics first)' };
  outDir = outDir || path.join(JD, 'analysis', 'motion', 'gfx'); fs.mkdirSync(outDir, { recursive: true });
  const band = (check, msg, at) => (B.level === 'fail' ? errors : warnings).push({ check, msg, at });
  for (const g of spec.graphics || []) {
    if (only && !only.includes(g.id)) continue;
    const mov = path.join(JD, 'gfx', `${g.id}.mov`);
    if (!exists(mov)) { missing.push(g.id); continue; }
    const jf = path.join(outDir, `${g.id}.motion.json`);
    let R = exists(jf) && fs.statSync(jf).mtimeMs > fs.statSync(mov).mtimeMs ? await readJSON(jf) : null;
    if (!R || R.file !== mov || R.meter !== 3) R = await motionVideo(mov, { outDir, name: g.id });   // meter 3: still runs carry `empty`
    const fps = R.fps || 30, dur = +g.dur || R.seconds, at = (x) => +(+g.on + x).toFixed(2);
    // S1 (review 2026-12-13): only the part of a still run BEFORE the tail window counts (a graphic that settles and holds
    // for reading into its last 1.5 s is fine), and a leading empty run (a blank or plain backdrop before the first element) is
    // not a dead hold. Runs start at frame 1 (frame 0 has no change to measure), so "leading" = starts within 2 frames.
    const holds = R.stillness.runs.filter((x) => !(x.empty && x.at <= 2 / fps + 1e-6))
      .map((x) => ({ ...x, counted: Math.min(x.to + 1 / fps, dur - B.holdTail) - x.at })).filter((x) => x.counted > B.holdMax + 1e-6);
    const win = dataWindows(g), camW = [...cameraWindows(g), ...R.camera.list.map((c) => [c.at - 0.07, c.to + 0.07])], dataPops = R.pops.filter((p) => win.some(([a, b]) => p.at >= a && p.at <= b) && !camW.some(([a, b]) => p.at >= a && p.at <= b));
    const planned = cameraPlanned(g), cams = planned ?? R.camera.moves, panel = !!(g.panel || g.layout === 'full');
    const row = { id: g.id, template: g.template, on: +g.on, off: +g.off, dur, still: R.stillness.share, longestStill: R.stillness.longest?.frames ?? 0, eventsPerMin: R.events.perMin, cameraMoves: cams, cameraFrom: planned != null ? 'scene' : 'measured', pops: R.pops.length, dataPops: dataPops.length, holds: holds.length, json: jf, strip: R.strip || jf.replace(/\.json$/, '.png') };
    rows.push(row);
    if (!on) continue;
    for (const hd of holds) errors.push({ check: 'motion-hold', at: at(hd.at), msg: `${g.id}: nothing moves for ${hd.counted.toFixed(2)} s before its last ${B.holdTail} s (still ${at(hd.at)}-${at(hd.to)} s of the cut, ${hd.frames} f in all), inside the graphic (limit ${B.holdMax} s before its last ${B.holdTail} s): keep one thing alive (drift, creep, a counter tick) or land the next element sooner [M45 §8]` });
    if (B.popsOnData) for (const p of dataPops) errors.push({ check: 'motion-pop', at: at(p.at), msg: `${g.id}: a pop on data at ${at(p.at)} s (${p.where}, a ${p.frames}-frame spike): the number jumps or overshoots; step the value with shrinking steps, no bump [M45 §4]` });
    if (R.stillness.share > B.stillShareMax) band('motion-still', `${g.id}: ${Math.round(R.stillness.share * 100)} % of its frames are still (band ≤ ${Math.round(B.stillShareMax * 100)} %; well-made films ~7 %)`, at(0));
    if (Array.isArray(B.eventsPerMin) && (R.events.perMin < B.eventsPerMin[0] || R.events.perMin > B.eventsPerMin[1])) band('motion-events', `${g.id}: ${R.events.perMin} moving events a minute (band ${B.eventsPerMin[0]}-${B.eventsPerMin[1]})`, at(0));
    if (panel && dur > B.cameraOver && cams < B.cameraMin) band('motion-camera', `${g.id}: ${dur.toFixed(1)} s panel with ${cams} camera move${cams === 1 ? '' : 's'} (${planned != null ? 'scene keyframes' : 'measured'}; at least ${B.cameraMin} per panel over ${B.cameraOver} s)`, at(0));
  }
  // S6 (review 2026-12-13): a gate that measured nothing must not pass. Graphics without a rendered layer (built with
  // --no-render, or a failed render): gates on and nothing measured at all = an error; gates on, some measured = a warning;
  // gates off = a note on the readout only.
  let note;
  if (missing.length) {
    const msg = `motion gates: ${missing.length} graphic(s) not rendered (${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}), ${rows.length ? 'not measured' : 'nothing measured'}: render them (benefic gfx <job>) and run the gates again`;
    if (on) (rows.length ? warnings : errors).push({ check: 'motion-unmeasured', at: 0, msg }); else note = msg;
  }
  return { on, rows, errors, warnings, missing, bands: B, ...(note ? { note } : {}) };
}

export function formatGates(r) {
  const L = [`Motion (M48): ${r.rows.length} graphic layer(s) measured${r.on ? `, gates on: ${r.errors.length} error(s), ${r.warnings.length} warning(s)` : ' (readout only; gates off for this style)'}`];
  for (const x of r.rows) L.push(`  ${x.id} ${x.template} ${x.on.toFixed(2)}-${x.off.toFixed(2)} s: still ${Math.round(x.still * 100)} % (longest ${x.longestStill} f), ${x.eventsPerMin} events/min, camera ${x.cameraMoves} (${x.cameraFrom}), pops ${x.pops}${x.dataPops ? ` (${x.dataPops} on data)` : ''}`);
  for (const e of r.errors) L.push(`  ERROR [${e.check}] ${e.msg}`);
  for (const w of r.warnings) L.push(`  WARN  [${w.check}] ${w.msg}`);
  if (r.note) L.push(`  note: ${r.note}`);
  return L.join('\n');
}

// ---------- M49 ease fit from footage: follow one moving element, fit it to the measured eases ----------
// After reanimate's easing.ts idea (MIT, © Niaz Morshed): delay, duration, overshoot and the best named eases by error, but
// measured on video (the changing area inside --crop against the range's first frame), not on the DOM. Our own code.
const P2 = (k) => (p) => 1 - (1 - p) ** k, Pi = (k) => (p) => p ** k;
const EX = (k) => { const n = 1 - Math.exp(-k); return (p) => (1 - Math.exp(-k * p)) / n; };
const SR = (w, tau) => { const n = w * (1 - Math.exp(-1 / tau)) + 1 - w; return (p) => (w * (1 - Math.exp(-p / tau)) + (1 - w) * p) / n; };
const SO = (a, r, d) => { const f = (p) => (1 + a * Math.exp(-p / d)) * (1 - Math.exp(-p / r)); const n = f(1); return (p) => f(p) / n; };
const SP = (c, w) => { const f = (p) => 1 - Math.exp(-c * p) * (Math.cos(w * p) + (c / w) * Math.sin(w * p)); const n = f(1); return (p) => f(p) / n; };
const BZ = (x1, y1, x2, y2) => { const B = (a, b, t) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t; return (p) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (B(x1, x2, m) < p) lo = m; else hi = m; } return B(y1, y2, (lo + hi) / 2); }; };
const SC = (k) => (p) => { const a = p ** k, b = (1 - p) ** k; return a / (a + b); };
// the same 12 curves as MG.ease (engine/gfx/runtime.js, M46): curve formulas and constants ported from motionmaxxing runtime/motion.js
// (Apache-2.0, © Tejas Makwana; licence text LICENSES/Apache-2.0.txt, NOTICE in docs/CREDITS.md) and CHANGED: own helper names,
// plain functions, no GSAP. m49's test keeps them in step
export const EASES = { cruise: (p) => p, glide: P2(1.7), softInOut: SC(1.42), softLand: EX(3.41), gentleIn: Pi(2.07), snapSettle: SR(0.942, 0.118), whip: P2(2.52), accelExit: Pi(2.6), crashOut: Pi(3.97), popOver: SP(2.67, 4.36), crashIn: SO(2.0, 0.19, 0.218), bounceHard: SP(1.34, 5.07), house: BZ(0.4, 0, 0.2, 1) };
const clampE = (f) => (p) => (p <= 0 ? 0 : p >= 1 ? 1 : f(p));

/** The element's track: per frame the change against the reference frame, weighted by how much each pixel changed (so an
 *  opacity ramp does not move it): centre (cx, cy), spread (sx, sy: the size of the element) and mass, as shares of the crop. */
function track(D, { ref = 'first', T = 10 } = {}) {
  const { frames: fr, w, h } = D, R0 = ref === 'last' ? fr[fr.length - 1] : fr[0], minA = Math.max(6, w * h * 0.002);
  return fr.map((f) => {
    let m = 0, mx = 0, my = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.abs(f[y * w + x] - R0[y * w + x]); if (d > T) { m += d; mx += d * x; my += d * y; n++; } }
    if (n < minA) return null;
    const cx = mx / m, cy = my / m; let vx = 0, vy = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.abs(f[y * w + x] - R0[y * w + x]); if (d > T) { vx += d * (x - cx) ** 2; vy += d * (y - cy) ** 2; } }
    return { cx: cx / w, cy: cy / h, sx: Math.sqrt(vx / m) / w, sy: Math.sqrt(vy / m) / h, mass: m / (w * h * 255) };
  });
}

/** Fit v(k) = A + B·ease((k - d) / D) over the visible frames: least squares for A, B; a grid over d, D (frames). */
export function fitEases(ks, vs, { names = Object.keys(EASES), dMin, dMax, Dmin = 2, Dmax = 60 } = {}) {
  const out = [], n = ks.length, xs = new Float64Array(n), span = Math.max(1e-9, Math.max(...vs) - Math.min(...vs));
  for (const name of names) {
    const E = clampE(EASES[name]); let best = null;
    for (let d = dMin; d <= dMax + 1e-9; d += 0.25) for (let Dd = Dmin; Dd <= Dmax + 1e-9; Dd += 0.5) {
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < n; i++) { const x = E((ks[i] - d) / Dd); xs[i] = x; sx += x; sy += vs[i]; sxx += x * x; sxy += x * vs[i]; }
      const den = n * sxx - sx * sx; if (Math.abs(den) < 1e-9) continue;
      const B = (n * sxy - sx * sy) / den, A = (sy - B * sx) / n; if (Math.abs(B) < span * 0.5 || Math.abs(B) > span * 3) continue;   // the move must be about the travel seen, not a tiny tail blown up
      let e = 0; for (let i = 0; i < n; i++) { const r = A + B * xs[i] - vs[i]; e += r * r; }
      const err = Math.sqrt(e / n) / span;
      if (!best || err < best.err - 1e-12) best = { ease: name, d, D: Dd, A, B, err };
    }
    if (best) { const p = ks.map((k, i) => (vs[i] - best.A) / best.B).filter((_, i) => ks[i] >= best.d); best.overshoot = Math.max(0, Math.max(...p) - 1); out.push(best); }
  }
  return out.sort((a, b) => a.err - b.err);
}

export async function trackFit(file, { range = null, crop = null, axis = null, ref = 'first', outDir = null, name = null } = {}) {
  if (!exists(file)) throw new BeneficError(`No such file: ${file}`, 'benefic motion <video> --track x,y,w,h --range a-b');
  if (!range || range[1] == null) throw new BeneficError('--track needs --range a-b around one move', 'e.g. benefic motion ref.mp4 --track 0,200,1080,600 --range 20.1-20.7');
  const pr = await probe(file), C = parseCrop(crop, pr.video.width, pr.video.height);
  const D = await greyFrames(file, { range, crop: C, width: Math.min(720, C ? C.w : pr.video.width) });
  const tr = track(D, { ref }), vis = tr.map((x, k) => (x ? k : -1)).filter((k) => k >= 0);
  if (vis.length < 4) throw new BeneficError(`Nothing moves enough inside the crop over ${range.join('-')} s (${vis.length} frames with a change)`, 'Widen --crop or --range; the range should start just before the move');
  const travel = (c) => { const v = vis.map((k) => tr[k][c]); return Math.abs(q(v.slice(-3), 0.5) - v[0]); };
  const chans = ['sx', 'sy', 'cx', 'cy'], ch = axis && chans.includes(axis) ? axis : chans.map((c) => [c, travel(c)]).sort((a, b) => b[1] - a[1])[0][0];
  const vs = vis.map((k) => tr[k][ch]);
  // an entrance (the element appears inside the range) starts within a frame before it is first seen; an element already
  // on screen at the range start can start moving anywhere in it
  const entr = vis[0] > 0, fits = fitEases(vis, vs, { dMin: entr ? vis[0] - 1.5 : 0, dMax: entr ? vis[0] + 0.5 : Math.max(0, D.frames.length - 4), Dmax: Math.min(90, D.frames.length + 10) });
  const fps = D.fps, top = fits.slice(0, 3).map((f) => ({ ease: f.ease, delay: r2(f.d / fps), start: r2(range[0] + f.d / fps), frames: f.D, seconds: r2(f.D / fps), frames30: r2((f.D * 30) / fps), overshoot: r2(f.overshoot), err: Math.round(f.err * 1000) / 1000 }));
  const R = { file, range, crop: C, fps: r2(fps), channel: ch, visibleFrames: vis.length, series: vis.map((k) => ({ k, t: r2(range[0] + k / fps), v: Math.round(tr[k][ch] * 10000) / 10000 })), fits: top };
  outDir = outDir || path.join(path.dirname(file), 'motion'); fs.mkdirSync(outDir, { recursive: true });
  const base = name || `${path.basename(file).replace(/\.[^.]+$/, '')}_track_${range[0]}-${range[1]}`;
  R.json = path.join(outDir, `${base}.track.json`); await writeJSON(R.json, R);
  R.png = await trackPlot(file, R, fits[0], path.join(outDir, `${base}.track.png`));
  return R;
}

/** 1000 px wide: frames of the crop over the measured values (pink dots) and the best fit (green line). */
async function trackPlot(file, R, best, out) {
  const SW = 1000, GH = 300, img = Buffer.alloc(SW * GH * 3, 20), put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= SW || y >= GH) return; const o = (y * SW + x) * 3; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; };
  const n = Math.round((R.range[1] - R.range[0]) * R.fps), X = (k) => 40 + (k / Math.max(1, n)) * (SW - 80), vs = R.series.map((s) => s.v);
  const E = clampE(EASES[best.ease]), fit = (k) => best.A + best.B * E((k - best.d) / best.D);
  const all = [...vs, best.A, best.A + best.B], lo = Math.min(...all), hi = Math.max(...all), Y = (v) => GH - 30 - ((v - lo) / Math.max(1e-6, hi - lo)) * (GH - 70);
  for (let x = 40; x < SW - 40; x++) { const k = ((x - 40) / (SW - 80)) * n; put(x, Y(fit(k)), [120, 220, 120]); put(x, Y(fit(k)) + 1, [120, 220, 120]); }
  for (const s of R.series) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 9) put(X(s.k) + i, Y(s.v) + j, [255, 105, 128]);
  for (let k = 0; k <= n; k++) for (let y = GH - 24; y < GH - 18; y++) put(X(k), y, [90, 90, 90]);
  const tmp = out.replace(/\.png$/, '.rgb'); fs.writeFileSync(tmp, img);
  const C = R.crop, ar = C ? C.w / C.h : 9 / 16, N0 = Math.max(2, Math.min(n + 1, ar > 1.5 ? 4 : 10)), th = Math.max(16, Math.min(200, Math.floor((SW / N0 - 4) / ar / 2) * 2)), tw = Math.max(2, Math.round((th * ar) / 2) * 2), N = Math.max(2, Math.min(N0, Math.floor(SW / (tw + 4))));
  const label = `${R.channel} per frame (dots) and the best fit (line): ${R.fits.map((f) => `${f.ease} ${f.frames} f err ${f.err}`).join(' / ')}`.replace(/[:']/g, (m) => `\\${m}`);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', String(R.range[0]), '-t', String(R.range[1] - R.range[0]), '-i', path.resolve(file), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${SW}x${GH}`, '-i', path.resolve(tmp),
    '-filter_complex', `[0:v]fps=${(N / (R.range[1] - R.range[0])).toFixed(4)},${C ? `crop=${C.w}:${C.h}:${C.x}:${C.y},` : ''}scale=${tw}:${th},pad=${tw + 4}:${th + 4}:2:2:color=0x303030,tile=${N}x1,pad=${SW}:${th + 4}:(ow-iw)/2:0:color=0x141414[a];[1:v]drawtext=fontfile=Inter-Variable.ttf:text='${label}':x=10:y=8:fontsize=15:fontcolor=white:expansion=none[b];[a][b]vstack,format=rgb24`, '-frames:v', '1', path.resolve(out)],
  'track plot', { cwd: path.join(ROOT, 'assets', 'fonts') });
  fs.rmSync(tmp, { force: true });
  return out;
}

export function formatTrack(R) {
  return [`${path.basename(R.file)} ${R.range.join('-')} s, ${R.visibleFrames} frames with the element, channel ${R.channel}:`,
    ...R.fits.map((f, i) => `  ${i + 1}. ${f.ease}: starts ${f.start} s, ${f.frames} f @${R.fps} (${f.seconds} s = ${f.frames30} f @30), overshoot ${Math.round(f.overshoot * 100)} %, error ${f.err}`),
    `  ${R.png}`].join('\n');
}
