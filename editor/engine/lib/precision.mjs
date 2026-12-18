// M15 Cut & voice precision (ideas from ghost-editor, MIT, rewritten for Benefic):
//   - silero-vad speech islands + per-part transcription (hidden restarts a whole-file transcriber merges away)
//   - per-frame face scan: blink-safe cut edges, look-away windows (keep vs cover)
//   - script-aligned take finding (Smith-Waterman with fuzzy word equality)
//   - equal-power join crossfades (used by cut.mjs renderAudio)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, run, readJSON, writeJSON, exists, ensureDir, log, whisperLang } from './util.mjs';
import { norm, FILLERS } from './detect.mjs';
import { PY } from './stt.mjs';

const r3 = (x) => Math.round(x * 1000) / 1000;
const median = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

export async function py(args, what) {
  if (!exists(PY)) throw new BeneficError('Python environment not found', 'See engine/py/README.md.');
  // precision.py takes --ffmpeg; facescan.py takes the ffmpeg path as its last positional argument (passed by the caller)
  const full = [path.join(ROOT, 'engine', 'py', args[0]), ...args.slice(1), ...(args[0] === 'precision.py' ? ['--ffmpeg', FFMPEG] : [])];
  const r = await run(PY, full, { env: { PYTHONIOENCODING: 'utf-8' }, lock: 'gpu' });
  if (r.code !== 0) throw new BeneficError(`${what} failed: ${r.stderr.trim().split(/\r?\n/).slice(-4).join(' | ')}`, 'See the error above.');
  return r.stdout.trim().split(/\r?\n/).pop();
}

// ---------- speech islands (silero-vad) ----------

/** silero-vad islands of a WAV, cached next to `cacheFile`. Returns {islands:[{a,b}], raw:[{a,b}], probs, hop}. */
export async function vadIslands(wav, cacheFile, { minPause = 0.7 } = {}) {
  const c = await readJSON(cacheFile), st = fs.existsSync(wav) ? fs.statSync(wav) : null, sig = st ? `${st.size}:${Math.round(st.mtimeMs)}` : null;
  if (c && c.wav === path.basename(wav) && c.minPause === minPause && c.sig != null && c.sig === sig) return c;   // BE1 low: same name, new content = run again
  await ensureDir(path.dirname(cacheFile));
  await py(['precision.py', 'vad', wav, cacheFile, '--min-pause', String(minPause)], 'speech detection (silero-vad)');
  const v = await readJSON(cacheFile); v.wav = path.basename(wav); v.sig = sig; await writeJSON(cacheFile, v);
  return v;
}

/** Transcribe each [a, b] (seconds of `wav`) on its own. Returns [{a, b, text, words:[{w,a,b,p}]}]. */
export async function transcribeParts(wav, parts, outFile, { model = 'large-v3-turbo', language, device } = {}) {
  await ensureDir(path.dirname(outFile));
  const pf = outFile.replace(/\.json$/, '.in.json');
  await writeJSON(pf, parts.map((p) => [r3(p[0]), r3(p[1])]));
  const args = ['precision.py', 'parts', wav, pf, outFile, '--model', model];
  if (whisperLang(language)) args.push('--language', whisperLang(language));   // BE1 #21
  if (device) args.push('--device', device);
  const t0 = Date.now();
  try { await py(args, 'part-by-part transcription'); }
  catch (e) {
    // ctranslate2 sometimes crashes while CUDA shuts down (exit 127, nothing on stderr) AFTER writing a complete result
    // (measured in M18 on a 4-part verify): accept a fresh result that has every part, refuse anything else
    const r = exists(outFile) && (await import('node:fs')).statSync(outFile).mtimeMs >= t0 - 1000 ? await readJSON(outFile) : null;
    if (!r || r.parts?.length !== parts.length || !/failed: $/.test(e.message.trim() + ' ')) throw e;
    log('  (part transcription: the Python process crashed on exit after writing a complete result; used it)');
  }
  return (await readJSON(outFile)).parts;
}

// ---------- hidden restarts (ghost subcheck) ----------

/** Split [a, b] (seconds of a mono signal) at internal silences ≥ minGap: 10 ms energy, quiet = floor + 14 dB. */
export function subParts(samples, rate, a, b, { minGap = 0.15, thrDb } = {}) {
  const hop = Math.round(rate / 100), n0 = Math.floor(a * 100), n1 = Math.ceil(b * 100);
  const db = [];
  for (let k = n0; k < n1; k++) { let e = 0, c = 0; for (let i = k * hop; i < (k + 1) * hop && i < samples.length; i++) { if (i >= 0) { e += samples[i] * samples[i]; c++; } } db.push(10 * Math.log10(e / Math.max(1, c) + 1e-12)); }
  const thr = thrDb ?? (median(db.filter((x) => x > -100)) - 18);
  const loud = db.map((x) => x > thr), parts = [];
  let s = -1, lastLoud = -1;
  for (let k = 0; k < loud.length; k++) {
    if (!loud[k]) continue;
    if (s < 0) s = k;
    else if (k - lastLoud > minGap * 100) { parts.push([s, lastLoud]); s = k; }
    lastLoud = k;
  }
  if (s >= 0) parts.push([s, lastLoud]);
  return parts.map(([x, y]) => [Math.max(a, a + x / 100 - 0.05), Math.min(b, a + (y + 1) / 100 + 0.08)]).filter(([x, y]) => y - x >= 0.12);
}

const STOP = new Set(['the', 'a', 'an', 'and', 'so', 'but', 'i', 'you', 'it', 'is', 'to', 'of', 'that', 'this', 'in', 'on', 'we', 'and', 'or', 'if', 'my']);
const toksOf = (text) => String(text).split(/\s+/).flatMap((w) => norm(w).split('-')).filter((t) => t && !FILLERS.has(t));
/** Two parts opening with the same words = a restart. 3 words, or 2 when the earlier part is a short fragment (< 1.2 s)
 *  and the two words are not both stop words. */
function sameOpening(p, q) {
  const A = toksOf(p.text), B = toksOf(q.text);
  if (A.length >= 3 && B.length >= 3 && A.slice(0, 3).join(' ') === B.slice(0, 3).join(' ')) return A.slice(0, 3).join(' ');
  if (A.length >= 2 && B.length >= 2 && A[0] === B[0] && A[1] === B[1] && p.b - p.a < 1.2 && !(STOP.has(A[0]) && STOP.has(A[1]))) return A.slice(0, 2).join(' ');
  return null;
}

/** pieces: [{k, parts:[{a,b,text}]}] in output order → restart flags (inside a piece, and across a join). */
export function restartFlags(pieces) {
  const out = [];
  pieces.forEach((pc, idx) => {
    for (let i = 0; i < pc.parts.length; i++) for (let j = i + 1; j < pc.parts.length; j++) {
      const w = sameOpening(pc.parts[i], pc.parts[j]);
      if (w) { out.push({ kind: 'RESTART', piece: pc.k, at: r3(pc.parts[j].a), first: r3(pc.parts[i].a), words: `"${pc.parts[i].text}" | "${pc.parts[j].text}"`, opening: w }); break; }
    }
    const prev = pieces[idx - 1];
    if (prev && prev.parts.length && pc.parts.length) {
      const w = sameOpening(prev.parts[prev.parts.length - 1], pc.parts[0]);
      if (w) out.push({ kind: 'RESTART-ACROSS-JOIN', piece: pc.k, at: r3(pc.parts[0].a), first: r3(prev.parts[prev.parts.length - 1].a), words: `"${prev.parts[prev.parts.length - 1].text}" | "${pc.parts[0].text}"`, opening: w });
    }
  });
  return out;
}

// ---------- face scan ----------

/** Per-frame face rows for clip frames (proxy frame grid), cached + extended incrementally in analysis/face/<clip>.scan.json. */
export async function faceScan(pDir, C, frameRanges, vf) {
  const proxy = path.join(pDir, C.asset.outputs?.proxy || '');
  if (!C.asset.outputs?.proxy || !exists(proxy)) return null;
  const file = path.join(pDir, 'analysis', 'face', `${C.id}.scan.json`);
  const key = crypto.createHash('sha1').update(JSON.stringify([C.asset.fingerprint, C.asset.outputs.proxy, vf || ''])).digest('hex').slice(0, 12);
  let cache = await readJSON(file);
  if (!cache || cache.key !== key) cache = { key, fps: C.fps.value, frames: {} };
  const want = [];
  for (const [a, b] of frameRanges) for (let n = Math.max(0, a); n <= b; n++) if (!cache.frames[n]) want.push(n);
  if (want.length) {
    const ranges = []; for (const n of want) { const l = ranges[ranges.length - 1]; if (l && n <= l[1] + 1) l[1] = n; else ranges.push([n, n]); }
    // scan a few frames either side too: the blink score needs neighbours (k = 3) to be valid at the range edges
    const padded = []; for (const [a, b] of ranges) { const l = padded[padded.length - 1]; const x = Math.max(0, a - 4), y = b + 4; if (l && x <= l[1] + 1) l[1] = Math.max(l[1], y); else padded.push([x, y]); }
    await ensureDir(path.dirname(file));
    const spec = path.join(path.dirname(file), `${C.id}.scan-in.json`), out = path.join(path.dirname(file), `${C.id}.scan-out.json`);
    await writeJSON(spec, { fps: C.fps.value, ranges: padded, vf: (vf || '').replace(/,$/, '') });
    log(`  face scan ${C.id}: ${padded.reduce((s, [a, b]) => s + b - a + 1, 0)} frames…`);
    await py(['facescan.py', proxy, spec, out, FFMPEG], 'face scan');
    const res = await readJSON(out);
    for (const f of res.frames) { const keep = cache.frames[f.n]; if (!keep || (keep.blink == null && f.blink != null)) cache.frames[f.n] = f; }
    cache.w = res.w; cache.h = res.h;
    await writeJSON(file, cache);
  }
  return cache;
}

/** A sheet of the eyes at given proxy frames (tiles: [[label, frame]]) → out (jpg). For a person to look at. */
export async function eyeSheet(pDir, C, tiles, vf, out) {
  const scanFile = path.join(pDir, 'analysis', 'face', `${C.id}.scan.json`), spec = out.replace(/\.jpg$/, '.json');
  if (!exists(scanFile) || !tiles.length) return null;
  await writeJSON(spec, { vf: (vf || '').replace(/,$/, ''), tiles });
  await py(['precision.py', 'eyesheet', path.join(pDir, C.asset.outputs.proxy), scanFile, spec, out], 'edge eyes sheet');
  return out;
}

/** Medians over every scanned frame with a face: the speaker's own normal pose and eye contrast. */
function baseline(scan) {
  const F = Object.values(scan.frames).filter((f) => f.face);
  return { yaw: median(F.map((f) => f.yaw)), pitch: median(F.map((f) => f.pitch)), eyeL: median(F.map((f) => f.eyeL)), eyeR: median(F.map((f) => f.eyeR)), n: F.length };
}

/**
 * Closed-eye frames. Measured on _test-raw (M15): the temporal blink score finds the short blinks, the eye contrast finds
 * long closures; each alone was wrong too often (eye contrast alone: ~half its hits were open eyes).
 *   blink: a local peak of the blink score ≥ 0.12 with an eye-contrast dip (< 0.8 of normal) within ±1 frame → n-2..n+2
 *   closure: 3+ frames in a row with BOTH eyes under 0.72 of their normal contrast
 */
export function closedFrames(scan, B = baseline(scan)) {
  const F = scan.frames, closed = new Set();
  const ratio = (f) => (f?.face ? Math.max(f.eyeL / B.eyeL, f.eyeR / B.eyeR) : NaN);
  const low = (f) => (f?.face ? Math.min(f.eyeL / B.eyeL, f.eyeR / B.eyeR) : NaN);
  for (const k of Object.keys(F)) {
    const n = Number(k), f = F[n];
    if (f.blink == null || f.blink < 0.12) continue;
    if (![1, 2, 3].every((d) => (F[n - d]?.blink ?? -9) <= f.blink && (F[n + d]?.blink ?? -9) < f.blink)) continue;
    if (![-1, 0, 1].some((d) => low(F[n + d]) < 0.8)) continue;
    for (let d = -2; d <= 2; d++) closed.add(n + d);
  }
  const ns = Object.keys(F).map(Number).sort((a, b) => a - b);
  for (let i = 0; i < ns.length;) {
    let j = i; while (j < ns.length && ns[j] === ns[i] + (j - i) && ratio(F[ns[j]]) < 0.72) j++;
    if (j - i >= 3) for (let q = i; q < j; q++) closed.add(ns[q]);
    i = Math.max(j, i + 1);
  }
  return closed;
}

const yawDeg = (f, B) => (Math.asin(Math.max(-1, Math.min(1, (f.yaw - B.yaw) / 0.6))) * 180) / Math.PI;
const pitchDeg = (f, B) => (Math.asin(Math.max(-1, Math.min(1, (f.pitch - B.pitch) / 0.9))) * 180) / Math.PI;   // rough; relative only

/**
 * Look-away windows over clip frames [n0, n1] (ghost cover rule): flagged frames = no face, head turned/bowed > 6°, or eyes
 * closed; gaps ≤ 3 frames joined. keep = a blink, glance or small nod (≤ 0.5 s, head within 12°, eyes back within 0.5 s:
 * it reads as a person talking). cover = a real look-away (B-roll / a punch-in / a held graphic hides it).
 */
export function lookWindows(scan, n0, n1, closed, B = baseline(scan)) {
  const fps = scan.fps, out = [];
  const bad = (n) => { const f = scan.frames[n]; if (!f) return false; if (!f.face) return true; return closed.has(n) || Math.abs(yawDeg(f, B)) > 6 || Math.abs(pitchDeg(f, B)) > 6; };
  for (let n = n0; n <= n1;) {
    if (!bad(n)) { n++; continue; }
    let m = n; while (m + 1 <= n1 && (bad(m + 1) || [2, 3, 4].some((d) => m + d <= n1 && bad(m + d)))) m++;
    let run = 0, eyes = 0, noFace = 0, nf = 0, ang = 0, over12 = 0;
    for (let q = n; q <= m; q++) {
      const f = scan.frames[q];
      run = f && (!f.face || closed.has(q)) ? run + 1 : 0; eyes = Math.max(eyes, run);
      nf = f && !f.face ? nf + 1 : 0; noFace = Math.max(noFace, nf);
      if (f?.face) { const a = Math.max(Math.abs(yawDeg(f, B)), Math.abs(pitchDeg(f, B))); ang = Math.max(ang, a); if (a > 12) over12++; }
    }
    const span = (m - n + 1) / fps;
    const why = [];
    if (eyes / fps > 0.5) why.push(`eyes off or closed ${(eyes / fps).toFixed(2)} s`);
    if (noFace / fps > 0.5) why.push(`face lost ${(noFace / fps).toFixed(2)} s`);
    if (over12 >= 3) why.push(`head ${ang.toFixed(0)}°`);   // 3+ frames: one or two odd frames are landmark noise (seen on _test-raw)
    if (span > 0.5 && ang > 8 && over12 < 3 && !why.length) why.push(`turned ${ang.toFixed(0)}° for ${span.toFixed(2)} s`);
    out.push({ n0: n, n1: m, span: r3(span), verdict: why.length ? 'cover' : 'keep', why: why.join(', ') || 'a blink / glance / small nod', eyesOff: r3(eyes / fps), angle: Math.round(ang) });
    n = m + 1;
  }
  return out;
}

/**
 * Slide a cut edge off a closed-eye frame (ghost: no cut opens or closes mid-blink). Start edge f = first frame shown,
 * end edge f = one past the last frame shown. Moves ≤ 6 frames, only through quiet audio (never into a word).
 * okMove(newF) says whether the audio allows that edge. Returns {f, moved, note}.
 */
export function blinkSafeEdge(f, side, closed, okMove, maxMove = 6) {
  const shown = (g) => (side === 'start' ? [g, g + 1] : [g - 1, g - 2]);
  const clean = (g) => shown(g).every((n) => !closed.has(n));
  if (clean(f)) return { f, moved: 0 };
  for (let d = 1; d <= maxMove; d++) for (const g of side === 'start' ? [f - d, f + d] : [f + d, f - d]) if (clean(g) && okMove(g)) return { f: g, moved: g - f };
  return { f, moved: 0, note: 'mid-blink and no quiet room within 6 frames' };
}

// ---------- script-aligned takes (Smith-Waterman) ----------

export const wtoks = (s) => String(s).split(/\s+/).flatMap((w) => norm(w).split('-')).filter(Boolean);
function wsim(a, b) {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4)) return 0.8;
  // normalised edit similarity (inflections: "explain" / "explained")
  const n = a.length, m = b.length; if (!n || !m) return 0;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) { const cur = [i]; for (let j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  const r = 1 - prev[m] / Math.max(n, m);
  return r >= 0.72 ? r : 0;
}

/** Script text → units: numbered lines or plain lines, split into sentences, sentences under 4 words merged forward. */
export function scriptUnits(text) {
  const U = []; let n = 0;
  for (let line of String(text).split(/\r?\n/)) {
    line = line.trim(); if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(\d+)[.)]\s*(.*)$/); let body;
    if (m) { n = Number(m[1]); body = m[2]; } else { n += 1; body = line; }
    const parts = body.split(/(?<=[.!?…])\s+(?=[A-Z"“])/), merged = [];
    for (const p of parts) { if (merged.length && wtoks(merged[merged.length - 1]).length < 4) merged[merged.length - 1] += ' ' + p; else merged.push(p); }
    if (merged.length > 1 && wtoks(merged[merged.length - 1]).length < 4) merged[merged.length - 2] += ' ' + merged.pop();
    merged.forEach((p, k) => U.push({ id: `${n}${merged.length > 1 ? 'abcdefgh'[k] : ''}`, line: n, text: p, toks: wtoks(p) }));
  }
  return U.filter((u) => u.toks.length);
}

/** Best local alignment of unit tokens u against word tokens w (masked words can't match). Returns {score, path}. */
export function smithWaterman(u, w, mask) {
  const n = u.length, m = w.length, W = m + 1;
  const H = new Float32Array((n + 1) * W), T = new Uint8Array((n + 1) * W);
  const S = (i, j) => (mask[j] ? 0 : wsim(u[i], w[j]));
  const sc = new Float32Array(n * m); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) sc[i * m + j] = S(i, j);
  let best = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = sc[(i - 1) * m + j - 1];
    const d = H[(i - 1) * W + j - 1] + (s > 0 ? 2 * s : -1), up = H[(i - 1) * W + j] - 0.8, lf = H[i * W + j - 1] - 0.6;   // missing script word / extra spoken word
    const h = Math.max(0, d, up, lf); H[i * W + j] = h;
    T[i * W + j] = h === 0 ? 0 : h === d ? 1 : h === up ? 2 : 3;
    if (h > best) { best = h; bi = i; bj = j; }
  }
  const pathA = []; let i = bi, j = bj;
  while (i > 0 && j > 0 && T[i * W + j] !== 0) {
    const t = T[i * W + j];
    if (t === 1) { pathA.push([i - 1, j - 1, sc[(i - 1) * m + j - 1] > 0]); i--; j--; } else if (t === 2) { pathA.push([i - 1, null, false]); i--; } else { pathA.push([null, j - 1, false]); j--; }
  }
  return { score: best, path: pathA.reverse() };
}

/**
 * Every attempt at every script unit in a clip's words (repeated best alignment with masking finds partial attempts too).
 * words: [{i, text, start, end}] (one clip). Returns units with attempts [{w0, w1, cov, first, last, full, said, start, end}].
 */
export function findTakes(units, words) {
  const W = words.map((x) => ({ ...x, n: norm(x.text) })).filter((x) => x.n && !FILLERS.has(x.n));
  const wt = W.map((x) => x.n);
  return units.map((u) => {
    const mask = new Uint8Array(W.length), found = [], n = u.toks.length;
    for (let guard = 0; guard < 40; guard++) {
      const { score, path: P } = smithWaterman(u.toks, wt, mask);
      const matched = P.filter((p) => p[2]);
      if (score < Math.max(3, 0.9 * n) || matched.length < Math.max(2, 0.3 * n)) break;
      const js = P.filter((p) => p[1] != null).map((p) => p[1]); const j0 = Math.min(...js), j1 = Math.max(...js);
      for (let j = j0; j <= j1; j++) mask[j] = 1;
      const ui = matched.map((p) => p[0]);
      const cov = matched.length / n, first = Math.min(...ui) === 0, last = Math.max(...ui) === n - 1;
      found.push({ w0: W[j0].i, w1: W[j1].i, start: W[j0].start, end: W[j1].end, cov: +cov.toFixed(2), first, last, full: cov >= 0.9 && first && last,
        extra: P.filter((p) => p[0] == null).map((p) => W[p[1]].text), missing: P.filter((p) => p[1] == null && p[0] != null).map((p) => u.toks[p[0]]),
        said: W.slice(j0, j1 + 1).map((x) => x.text).join(' ') });
    }
    found.sort((a, b) => a.start - b.start);
    return { ...u, attempts: found };
  });
}

/** The take to keep per unit: the last FULL attempt (last clean take wins), else the best-covered one. A take stays clean
 *  with up to 2 extra words (or 15 % of the line): a paraphrase ("we'll be breaking" for "we're breaking") is not a stumble. */
export function pickTake(unit) {
  const full = unit.attempts.filter((a) => a.full && a.extra.length <= Math.max(2, Math.round(0.15 * unit.toks.length)));
  if (full.length) return { ...full[full.length - 1], reason: `last clean full take of ${unit.attempts.length}` };
  const fullAny = unit.attempts.filter((a) => a.full);
  if (fullAny.length) return { ...fullAny[fullAny.length - 1], reason: `last full take (has ${fullAny[fullAny.length - 1].extra.length} extra word(s): check)` };
  const best = unit.attempts.slice().sort((a, b) => b.cov - a.cov || b.start - a.start)[0];
  return best ? { ...best, reason: `no full take: best coverage ${Math.round(best.cov * 100)} %` } : null;
}

// ---------- voice joins ----------

/** Equal-power ramp value for sample k of a 2h-sample crossfade (in: sin, out: cos). */
export const eqPowerIn = (k, len) => Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, (k + 0.5) / len)));

/** Join smoothness measure: for each join (sample index), the level dip (RMS ±10 ms vs ±60 ms, dB) and the click score:
 *  how much sharper the signal is at the join than around it, RELATIVE TO ITS LEVEL (rms(dx)/rms(x) ±3 ms vs ±60 ms, dB),
 *  so a quiet join (a fade dip) doesn't read as smooth. A discontinuity shows as a positive click score. */
export function joinMeasure(samples, rate, joins) {
  const rms = (a, b, f) => { let e = 0, c = 0; for (let i = Math.max(1, a); i < Math.min(samples.length, b); i++) { const v = f(i); e += v * v; c++; } return Math.sqrt(e / Math.max(1, c)) + 1e-9; };
  const x = (i) => samples[i], dx = (i) => samples[i] - samples[i - 1];
  return joins.map((j) => {
    const s10 = Math.round(0.01 * rate), s60 = Math.round(0.06 * rate), s3 = Math.round(0.003 * rate);
    const dip = 20 * Math.log10(rms(j - s10, j + s10, x) / rms(j - s60, j + s60, x));
    const click = 20 * Math.log10((rms(j - s3, j + s3, dx) / rms(j - s3, j + s3, x)) / (rms(j - s60, j + s60, dx) / rms(j - s60, j + s60, x)));
    return { at: r3(j / rate), dipDb: +dip.toFixed(1), clickDb: +click.toFixed(1) };
  });
}
