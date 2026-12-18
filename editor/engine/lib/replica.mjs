// M50 replica check: `benefic replica <ref> --range a-b [--crop x,y,w,h] --job <job> --beat <id> [--limit 80] [--reset]`.
// Our graphic for one beat is rendered at the reference's fps, then both are measured with the M47 meter (same crop):
// activity curves auto-aligned (one whole-graphic offset), every moving event of the reference matched to ours with a
// timing error in ms (limit 80 ms, as reanimate's verify), blurred pixel mismatch, and a side-by-side + difference sheet.
// Each run is a numbered round in projects/<job>/replica/<beat>/ (max 5; then it reports what still fails and why).
// The verify-loop idea comes from reanimate (MIT, © Niaz Morshed; docs/CREDITS.md); no Playwright / pixelmatch: our own
// renderer (engine/gfx/page.html) and our own diff.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, runOk, BeneficError, writeJSON, readJSON, exists, writeFileAtomic } from './util.mjs';
import { probe } from './probe.mjs';
import { launch } from './cdp.mjs';
import { greyFrames, analyse, parseCrop } from './motion.mjs';

const r1 = (x) => Math.round(x * 10) / 10;
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

/** Render one built graphic (gfx/spec.json) of a job to an mp4 over black at `fps` for `dur` s (default the graphic's). */
export async function renderBeat(job, beat, { fps = 30, dur = null, out, W = null, H = null } = {}) {
  const JD = path.join(ROOT, 'projects', job), spec = await readJSON(path.join(JD, 'gfx', 'spec.json'));
  const g = spec?.graphics?.find((x) => x.id === beat);
  if (!g) throw new BeneficError(`No built graphic ${beat} in ${job}`, `benefic gfx ${job} --no-render (builds gfx/spec.json)`);
  const n = Math.max(2, Math.round((dur ?? g.dur) * fps)), dir = out + '_frames';
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const browser = await launch({ width: spec.W, height: spec.H, profile: 'replica' });
  try {
    const pg = await browser.newPage(); await pg.size(spec.W, spec.H);
    const url = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href, tag = `rep${Date.now()}`;
    await pg.goto(`${url}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
    const bundle = { format: spec.format, W: spec.W, H: spec.H, fps, design: spec.design, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base: pathToFileURL(JD).href + '/', graphics: [g] };
    await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'beat', beat: ${JSON.stringify(beat)} })`);
    for (let i = 0; i < n; i++) { await pg.eval(`MG.seek(${(i / fps).toFixed(5)}); ${raf}`); fs.writeFileSync(path.join(dir, `f${String(i).padStart(5, '0')}.png`), await pg.png()); }
    if (pg.errors?.length) throw new BeneficError(`${beat}: page error ${pg.errors.at(-1).slice(0, 200)}`, 'Fix the graphic, then run again');
  } finally { browser.close(); }
  const sc = W && H ? `,scale=${W}:${H}` : '';
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f%05d.png'), '-f', 'lavfi', '-i', `color=black:s=${spec.W}x${spec.H}:r=${fps}`,
    '-filter_complex', `[1:v][0:v]overlay=shortest=1${sc},format=yuv420p`, '-c:v', 'libx264', '-crf', '14', '-r', String(fps), out], 'render beat');
  fs.rmSync(dir, { recursive: true, force: true });
  return { file: out, frames: n, g };
}

/** Best whole-curve offset (frames, ours later = +) by normalised cross-correlation within ±maxLag. */
function align(a, b, maxLag) {
  const z = (v) => { const m = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) || 1; return v.map((x) => (x - m) / sd); };
  const A = z(a), B = z(b); let best = { lag: 0, r: -Infinity };
  for (let L = -maxLag; L <= maxLag; L++) { let s = 0, n = 0; for (let i = 0; i < A.length; i++) { const j = i + L; if (j < 0 || j >= B.length) continue; s += A[i] * B[j]; n++; } if (n > A.length / 2 && s / n > best.r) best = { lag: L, r: s / n }; }
  return best;
}

/** Moves: the meter's calm-to-moving onsets, plus the start of every hill in the whole-crop activity curve (a real reel's
 *  field rarely goes calm between moves): from a valley, a rise of >= 30 % of the curve's p90 within 0.5 s; the onset is
 *  where it first climbs 20 % of the way up. Merged when closer than 0.15 s; >= 0.3 s between hills. */
function moves(A, fps, t0) {
  const raw = A.curve, c = raw.map((_, i) => (raw[Math.max(0, i - 1)] + raw[i] + raw[Math.min(raw.length - 1, i + 1)]) / 3);
  const p90 = [...c].sort((x, y) => x - y)[Math.floor(c.length * 0.9)] || 0, need = Math.max(0.6, p90 * 0.3), win = Math.round(fps * 0.5), out = [];
  for (let i = 1; i < c.length - 1; i++) {
    if (!(c[i] <= c[i - 1] && c[i] <= c[i + 1]) && i !== 1) continue;
    let j = i, M = c[i]; for (let k = i + 1; k <= Math.min(c.length - 1, i + win); k++) if (c[k] > M) { M = c[k]; j = k; }
    if (M - c[i] < need || M < 1.5 * c[i]) continue;
    let k = i; while (k < j && c[k] < c[i] + 0.2 * (M - c[i])) k++;
    if (!out.length || k - out.at(-1).k >= 0.3 * fps) out.push({ k, at: +(t0 + k / fps).toFixed(3), regions: [0] });
  }
  for (const e of A.events.list) if (!out.some((o) => Math.abs(o.at - e.at) < 0.15)) out.push({ k: Math.round((e.at - t0) * fps), at: e.at, regions: e.regions });
  return out.sort((x, y) => x.at - y.at);
}

// ---------- S7 (review 2026-12-13): leave embedded video out of the comparison ----------
/** --mask "x,y,w,h[;x,y,w,h…]" (px of the source frame, or 0-1 shares) → rects in analysis px of the cropped grey frames. */
export function parseMasks(s, W, H, C, w, h) {
  if (!s || s === true) return [];
  return String(s).split(/\s*;\s*/).filter(Boolean).map((one) => {
    const v = one.split(/[,x: ]+/).map(Number); if (v.length !== 4 || v.some((x) => !Number.isFinite(x))) throw new BeneficError(`Bad --mask "${one}"`, 'Use --mask x,y,w,h (px of the reference, or 0-1 shares); several: separate with ;');
    const [x, y, ww, hh] = v.every((x) => x <= 1) ? [v[0] * W, v[1] * H, v[2] * W, v[3] * H] : v, ox = C ? C.x : 0, oy = C ? C.y : 0, cw = C ? C.w : W, ch = C ? C.h : H;
    return { x0: Math.max(0, Math.floor(((x - ox) * w) / cw)), y0: Math.max(0, Math.floor(((y - oy) * h) / ch)), x1: Math.min(w, Math.ceil(((x + ww - ox) * w) / cw)), y1: Math.min(h, Math.ceil(((y + hh - oy) * h) / ch)), src: [x, y, ww, hh].map(Math.round) };
  });
}
/** Paint the rects black in every frame (in place): nothing inside them can move or differ. */
function applyMasks(D, rects) { for (const f of D.frames) for (const r of rects) for (let y = r.y0; y < r.y1; y++) f.fill(0, y * D.w + r.x0, y * D.w + r.x1); }
/** Moving media in the reference (a talking head playing inside a phone, a clip in a card) that ours shows as a still
 *  placeholder: 16x16 blocks where the reference keeps changing while ours (aligned) stays still, for a run of >= 1 s
 *  (2-frame gaps bridged), or on >= 25 % of the frames in >= 3 separate runs (footage that cuts between stills). Those blocks are painted black in BOTH clips for the whole range (a fixed mask, so no jump
 *  where it starts or ends), and only the graphic's own moves are timed. A one-off entrance or camera move (<= 0.6 s)
 *  is one short run, so a move missing from ours is still reported. Returns the shares of the field masked / left in. */
function maskMedia(DR, DO, lag, fps, thr) {
  const B = 16, { w, h } = DR, n = DR.frames.length, bw = w / B, bh = h / B;
  const ch = (D) => {
    const out = [new Float32Array(B * B)];
    for (let i = 1; i < D.frames.length; i++) {
      const a = D.frames[i], b = D.frames[i - 1], c = new Float32Array(B * B), k = new Float32Array(B * B);
      for (let y = 0; y < h; y++) { const by = Math.min(B - 1, Math.floor(y / bh)); for (let x = 0; x < w; x++) { const j = by * B + Math.min(B - 1, Math.floor(x / bw)); c[j] += Math.abs(a[y * w + x] - b[y * w + x]); k[j]++; } }
      for (let j = 0; j < c.length; j++) c[j] /= k[j] || 1;
      out.push(c);
    }
    return out;
  };
  const cr = ch(DR), co = ch(DO), need = Math.round(fps * 1.0), rects = [], core = new Set(), share = new Float32Array(B * B), nruns = new Int16Array(B * B);
  for (let j = 0; j < B * B; j++) {
    let run = 0, best = 0, gap = 0, cnt = 0, runs = 0;
    for (let i = 1; i < n; i++) {
      const o = co[i + lag], m = !!o && cr[i][j] > thr && o[j] <= thr;
      if (m) { if (!run) runs++; run += 1 + gap; gap = 0; cnt++; } else if (run && gap < 2) gap++; else { run = 0; gap = 0; }
      best = Math.max(best, run);
    }
    share[j] = cnt / Math.max(1, n - 1); nruns[j] = runs;
    if (best >= need || (share[j] >= 0.25 && runs >= 3)) core.add(j);   // footage that keeps moving, or keeps cutting (runs between stills)
  }
  // the media's edge blocks are only partly covered (their change dips under the threshold, often only its cuts show): a
  // neighbour of a masked block joins when it shows the same reference-only change on >= 20 % of the frames or in >= 2 runs
  const all = new Set(core);
  for (const j of core) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = (j % B) + dx, y = Math.floor(j / B) + dy, k = y * B + x; if (x >= 0 && y >= 0 && x < B && y < B && (share[k] >= 0.2 || nruns[k] >= 2)) all.add(k); }
  // embedded media is a compact box (a phone screen, a card): a region of reference-only motion bigger than a quarter of the
  // field, or ragged (< 50 % of its bounding box), is the reference's camera / drift or a different layout, not media: it
  // stays in, and is reported
  const seen = new Set(); let skipped = 0;
  for (const j0 of all) {
    if (seen.has(j0)) continue;
    const comp = [], st = [j0]; seen.add(j0);
    while (st.length) { const j = st.pop(); comp.push(j); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = (j % B) + dx, y = Math.floor(j / B) + dy, k = y * B + x; if (x >= 0 && y >= 0 && x < B && y < B && all.has(k) && !seen.has(k)) { seen.add(k); st.push(k); } } }
    const xs = comp.map((j) => j % B), ys = comp.map((j) => Math.floor(j / B)), box = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1);
    if (box > B * B * 0.25 || comp.length < box * 0.5) { skipped += comp.length; continue; }
    for (const j of comp) rects.push({ x0: Math.floor((j % B) * bw), x1: Math.floor(((j % B) + 1) * bw), y0: Math.floor(Math.floor(j / B) * bh), y1: Math.floor((Math.floor(j / B) + 1) * bh) });
  }
  if (rects.length) { applyMasks(DR, rects); applyMasks(DO, rects); }
  return { masked: rects.length / (B * B), skipped: skipped / (B * B) };
}

/** Match reference events to ours (after the offset): nearest in time, within ±win s. */
function matchEvents(ref, ours, lagS, win = 0.5) {
  const used = new Set(), pairs = [], missing = [];
  for (const e of ref) {
    const cand = ours.map((o, i) => ({ o, i, dt: o.at - lagS - e.at })).filter((c) => !used.has(c.i) && Math.abs(c.dt) <= win)
      .sort((x, y) => Math.abs(x.dt) - Math.abs(y.dt));
    if (!cand.length) { missing.push(e); continue; }
    used.add(cand[0].i); pairs.push({ ref: e.at, ours: cand[0].o.at, errMs: Math.round(cand[0].dt * 1000) });
  }
  return { pairs, missing, extra: ours.filter((_, i) => !used.has(i)) };
}

/** Blurred pixel mismatch over aligned frame pairs: share of pixels that differ by > 40 grey levels after a 5 px box blur. */
function mismatch(A, B, lag, w, h) {
  const blur = (f) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h) { s += f[Y * w + X]; n++; } } o[y * w + x] = s / n; } return o; };
  const shares = [];
  for (let i = 0; i < A.length; i += 2) { const j = i + lag; if (j < 0 || j >= B.length) continue; const a = blur(A[i]), b = blur(B[j]); let c = 0; for (let k = 0; k < a.length; k++) if (Math.abs(a[k] - b[k]) > 40) c++; shares.push(c / a.length); }
  shares.sort((x, y) => x - y);
  return { median: shares.length ? r1(shares[Math.floor(shares.length / 2)] * 100) : null, max: shares.length ? r1(shares.at(-1) * 100) : null };
}

export async function replica(ref, { range = null, crop = null, job, beat, limitMs = 80, maxRounds = 5, reset = false, outDir = null, mask = null, media = 'auto', offsetLimitMs = 80, judgeOffset = true } = {}) {
  if (!exists(ref)) throw new BeneficError(`No such reference: ${ref}`, 'benefic replica <ref.mp4> --range a-b --job <job> --beat <id>');
  if (!job || !beat) throw new BeneficError('Missing --job or --beat', 'benefic replica <ref> --range a-b --job <job> --beat <id>');
  const pr = await probe(ref), fps = pr.video.fps?.value || 30, RW = pr.video.width, RH = pr.video.height;
  const rg = range || [0, null], C = parseCrop(crop, RW, RH);
  const dir = outDir || path.join(ROOT, 'projects', job, 'replica', beat);
  if (reset) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const done = fs.readdirSync(dir).filter((f) => /^round-\d+$/.test(f)).sort();
  if (done.length >= maxRounds) {
    const last = await readJSON(path.join(dir, done.at(-1), 'replica.json'));
    return { ...last, stopped: true, why: `${maxRounds} rounds done (the limit): ${last?.pass ? 'the last round passed' : `still failing: ${(last?.fails || []).join('; ')}`}. Run with --reset to start a new series.` };
  }
  const RD = path.join(dir, `round-${done.length + 1}`); fs.mkdirSync(RD, { recursive: true });
  const spec = await readJSON(path.join(ROOT, 'projects', job, 'gfx', 'spec.json'));
  const g = spec?.graphics?.find((x) => x.id === beat);
  if (!g) throw new BeneficError(`No built graphic ${beat} in ${job}`, `benefic gfx ${job} --no-render`);
  const dur = rg[1] != null ? rg[1] - rg[0] : g.dur;
  const ours = await renderBeat(job, beat, { fps, dur, out: path.join(RD, 'ours.mp4'), W: RW, H: RH });
  const DR = await greyFrames(ref, { range: [rg[0], rg[0] + dur], crop: C }), DO = await greyFrames(ours.file, { crop: C });
  const masks = parseMasks(mask, RW, RH, C, DR.w, DR.h); if (masks.length) { applyMasks(DR, masks); applyMasks(DO, masks); }
  let AR = analyse(DR, { file: ref }), AO = analyse(DO, { file: ours.file });
  let n = Math.min(AR.curve.length, AO.curve.length), al = align(AR.curve.slice(0, n), AO.curve.slice(0, n), Math.round(fps * 0.5)), mediaShare = null, mediaSkipped = null;
  if (media !== 'keep') {   // S7: mask moving media found in the reference (both clips), then measure and align again
    const mm0 = maskMedia(DR, DO, al.lag, fps, Math.max(AR.analysis.movingCell, AO.analysis.movingCell)); mediaShare = mm0.masked; mediaSkipped = mm0.skipped;
    if (mediaShare > 0) { AR = analyse(DR, { file: ref }); AO = analyse(DO, { file: ours.file }); n = Math.min(AR.curve.length, AO.curve.length); al = align(AR.curve.slice(0, n), AO.curve.slice(0, n), Math.round(fps * 0.5)); }
  }
  const lagS = al.lag / fps, rel = (list, t0) => list.map((e) => ({ ...e, at: +(e.at - t0).toFixed(3) }));
  const M = matchEvents(rel(moves(AR, fps, rg[0]), rg[0]), rel(moves(AO, fps, 0), 0), lagS);
  const late = M.pairs.filter((p) => Math.abs(p.errMs) > limitMs);
  const mm = mismatch(DR.frames.slice(0, n), DO.frames.slice(0, n), al.lag, DR.w, DR.h);
  const offMs = Math.round(lagS * 1000), offset = { ms: offMs, limitMs: offsetLimitMs, judged: !!judgeOffset, pass: judgeOffset ? Math.abs(offMs) <= offsetLimitMs : null };
  const fails = [...(offset.pass === false ? [`the whole graphic is ${Math.abs(offMs)} ms ${offMs > 0 ? 'late' : 'early'} (offset limit ${offsetLimitMs} ms)`] : []), ...late.map((p) => `the move at ${p.ref.toFixed(2)} s is ${Math.abs(p.errMs)} ms ${p.errMs > 0 ? 'late' : 'early'}`),
    ...M.missing.map((e) => `a move at ${e.at.toFixed(2)} s in the reference has none in ours`), ...M.extra.map((e) => `an extra move in ours at ${e.at.toFixed(2)} s`)];
  const errs = M.pairs.map((p) => Math.abs(p.errMs)).sort((a, b) => a - b);
  const R = { ref, range: [rg[0], +(rg[0] + dur).toFixed(3)], crop: C, job, beat, round: done.length + 1, fps, limitMs, pass: !fails.length,
    offsetMs: offMs, offset, correlation: Math.round(al.r * 100) / 100, masks: masks.map((m) => m.src), media: { mode: media === 'keep' ? 'keep' : 'auto', maskedPct: mediaShare == null ? null : r1(mediaShare * 100), notMaskedPct: mediaSkipped == null ? null : r1(mediaSkipped * 100) },
    timing: { events: M.pairs.length + M.missing.length, matched: M.pairs.length, medianErrMs: errs.length ? errs[Math.floor(errs.length / 2)] : null, maxErrMs: errs.length ? errs.at(-1) : null, pairs: M.pairs },
    missing: M.missing.map((e) => e.at), extra: M.extra.map((e) => e.at), mismatch: mm, fails, dir: RD };
  R.sheet = await sheet(ref, ours.file, R, path.join(RD, 'sheet.jpg'));
  R.curves = await curvesPng(AR, AO, R, path.join(RD, 'curves.png'));
  await writeJSON(path.join(RD, 'replica.json'), R);
  await writeFileAtomic(path.join(RD, 'replica.md'), formatReplica(R) + '\n');
  if (!R.pass && R.round >= maxRounds) R.why = `round ${R.round} of ${maxRounds}: still failing (${fails.length}): ${fails.join('; ')}`;
  return R;
}

/** Reference | ours | difference, 8 moments (4 × 2), crop applied, 240 px wide each. */
async function sheet(ref, ours, R, out) {
  const C = R.crop, cf = C ? `crop=${C.w}:${C.h}:${C.x}:${C.y},` : '', dur = R.range[1] - R.range[0], f8 = (8 / dur).toFixed(4);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', String(R.range[0]), '-t', String(dur), '-i', path.resolve(ref), '-i', path.resolve(ours),
    '-filter_complex', `[0:v]setpts=PTS-STARTPTS,${cf}scale=240:-2,format=rgb24,fps=${f8}[r];[1:v]setpts=PTS-STARTPTS,${cf}scale=240:-2,format=rgb24,fps=${f8}[o];[r]split[r1][r2];[o]split[o1][o2];[r2][o2]blend=all_mode=difference,eq=contrast=1.6:brightness=0.06[d];[r1][o1][d]hstack=inputs=3,pad=iw+8:ih+8:4:4:color=0x606060,tile=2x4`,
    '-frames:v', '1', '-q:v', '3', path.resolve(out)], 'replica sheet');
  return out;
}

/** The two activity curves (reference pink, ours green, offset applied) with the matched events, 1400×300. */
async function curvesPng(AR, AO, R, out) {
  const SW = 1400, GH = 300, img = Buffer.alloc(SW * GH * 3, 18), put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= SW || y >= GH) return; const o = (y * SW + x) * 3; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; };
  const n = Math.max(AR.curve.length, AO.curve.length), X = (i) => 20 + (i / Math.max(1, n - 1)) * (SW - 40), mx = Math.max(4, ...AR.curve, ...AO.curve), Y = (v, top) => top + 120 - Math.sqrt(v / mx) * 110;
  const lag = Math.round((R.offsetMs / 1000) * R.fps);
  AR.curve.forEach((v, i) => { for (let y = Y(v, 20); y <= 140; y++) put(X(i), y, [255, 105, 128]); });
  AO.curve.forEach((v, i) => { for (let y = Y(v, 160); y <= 280; y++) put(X(i - lag), y, [120, 220, 120]); });
  for (const p of R.timing.pairs) { const xa = X(p.ref * R.fps), xb = X(p.ours * R.fps - lag), bad = Math.abs(p.errMs) > R.limitMs; for (let s = 0; s <= 20; s++) put(xa + (xb - xa) * (s / 20), 140 + s, bad ? [255, 60, 60] : [200, 200, 200]); }
  const tmp = out.replace(/\.png$/, '.rgb'); fs.writeFileSync(tmp, img);
  const lab = `reference (top) vs ours (bottom, offset ${R.offsetMs} ms): ${R.timing.matched}/${R.timing.events} events matched, median ${R.timing.medianErrMs ?? '-'} ms, max ${R.timing.maxErrMs ?? '-'} ms (limit ${R.limitMs})`.replace(/[:']/g, (m) => `\\${m}`);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${SW}x${GH}`, '-i', path.resolve(tmp), '-vf', `drawtext=fontfile=Inter-Variable.ttf:text='${lab}':x=10:y=4:fontsize=15:fontcolor=white:expansion=none`, '-frames:v', '1', path.resolve(out)], 'replica curves', { cwd: path.join(ROOT, 'assets', 'fonts') });
  fs.rmSync(tmp, { force: true });
  return out;
}

export function formatReplica(R) {
  if (R.stopped) return `STOPPED: ${R.why}`;
  const T = R.timing, O = R.offset || { ms: R.offsetMs, judged: false };
  return [`${R.pass ? 'PASS' : 'FAIL'} replica round ${R.round}: ${R.beat} of ${R.job} vs ${path.basename(R.ref)} ${R.range.join('-')} s @ ${R.fps} fps`,
    `  timing: ${T.matched}/${T.events} reference moves matched, error median ${T.medianErrMs ?? '-'} ms, max ${T.maxErrMs ?? '-'} ms (limit ${R.limitMs} ms, after the offset)`,
    `  offset: whole graphic ${O.ms} ms, ${O.judged ? `${O.pass ? 'PASS' : 'FAIL'} (limit ${O.limitMs} ms)` : 'not judged (range chosen by hand)'}; curve correlation ${R.correlation}`,
    ...(R.masks?.length || R.media?.maskedPct ? [`  left out: ${R.masks?.length ? `mask ${R.masks.map((m) => m.join(',')).join('; ')}` : 'no --mask'}; moving media found in the reference: ${R.media?.maskedPct ?? 0} % of the field masked in both`] : []),
    ...(R.media?.notMaskedPct ? [`  NEEDS A LOOK: reference-only motion over ${R.media.notMaskedPct} % of the field was too big or ragged to be embedded media (camera / drift, a different layout, or footage under a camera move): not masked, so the timing above includes it; --mask the footage by hand if that is what it is`] : []),
    `  pixels: ${R.mismatch.median ?? '-'} % differ after blur (median frame; worst ${R.mismatch.max ?? '-'} %)`,
    ...R.fails.slice(0, 12).map((f) => `  ✖ ${f}`), ...(R.fails.length > 12 ? [`  … ${R.fails.length - 12} more`] : []),
    ...(R.why ? [`  ${R.why}`] : []), `  sheet: ${R.sheet}`, `  curves: ${R.curves}`].join('\n');
}
