// M19 person matte for chosen windows of a video (engine/py/matte.py: BiRefNet-portrait on the GPU, temporal filter, guided
// upsample) and the ffmpeg graph pieces that use it, shared by the graphics composite (preview) and the export (delivery size):
//   words behind the speaker:  gfx.json graphics.<id>.behind = true  → the graphic, then the speaker cut out on top of it
//   background:                gfx.json "background": [{ "from": s, "to": s, "effect": "blur" | "dim" | "swap", "amount", "image" }]
// The matte is computed on the picture it is composited over (the preview cut, or the export's own parts at full size), so
// edges line up exactly; alpha only (gray FFV1), cached by video + window.
// M30 piece 4: the whole-reel matte (once per cut: analysis/matte/reel.mkv, keyed by the cut's size + mtime), the head top read
// from its alpha (analysis/matte/head-top.json → head.mjs), the behind layer (camera → behind pictures/type → the person cut out
// → front graphics → captions; the cut-out is moved with the picture's punch-ins) and the cut-out of still pictures (RGBA PNG).
//   benefic matte <job> [--force]          benefic matte <job> --still <file> [--name <name>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, run, readJSON, writeJSON, ensureDir, exists, log } from './util.mjs';
import { py } from './precision.mjs';
import { movesFilter } from './moves.mjs';

export const MATTE_MODEL = path.join(ROOT, 'engine', 'py', 'models', 'birefnet-portrait', 'model.safetensors');

/** Windows to matte for a set of graphics + background items (cut seconds → frames). */
export function matteWindows(graphics, background, fps) {
  const out = [];
  for (const g of graphics.filter((x) => x.behind || x.presenter)) out.push({ name: g.id, a: Math.round(g.on * fps), b: Math.round(g.off * fps) - 1, kind: 'behind' });
  (background || []).forEach((b, i) => out.push({ name: `BG${i + 1}`, a: Math.round(b.from * fps), b: Math.round(b.to * fps) - 1, kind: 'background' }));
  return out.filter((w) => w.b > w.a);
}

/**
 * Mattes for windows of `video` (frames a..b) → { name: file }. `input`: extra demuxer args (an ffconcat list). Cached in `dir`
 * by the video's size + mtime (or the list's text) and the window; only missing ones run.
 */
export async function computeMattes(video, fps, windows, dir, { input = [], shots = [] } = {}) {
  if (!windows.length) return {};
  if (!exists(MATTE_MODEL)) throw new BeneficError('The matte model is not installed', 'engine/py/models/birefnet-portrait/model.safetensors (BiRefNet-portrait, MIT): see engine/py/README.md');
  await ensureDir(dir);
  const st = fs.statSync(video), src = input.length ? fs.readFileSync(video, 'utf8') : `${st.size}:${st.mtimeMs}`;
  const keyOf = (w) => crypto.createHash('sha1').update(JSON.stringify([src, fps, w.a, w.b, 2])).digest('hex').slice(0, 12);
  const out = {}, todo = [];
  for (const w of windows) {
    const file = path.join(dir, `${w.name}.mkv`), meta = await readJSON(path.join(dir, `${w.name}.key.json`));
    out[w.name] = file;
    if (!(exists(file) && meta?.key === keyOf(w))) todo.push(w);
  }
  if (todo.length) {
    log(`  matte: ${todo.map((w) => `${w.name} (${w.b - w.a + 1} frames)`).join(', ')}…`);
    const spec = path.join(dir, 'matte-in.json');
    await writeJSON(spec, { fps, jobs: todo.map(({ name, a, b }) => ({ name, a, b })), shots, input });
    await py(['matte.py', video, spec, dir, FFMPEG], 'person matte');
    for (const w of todo) await writeJSON(path.join(dir, `${w.name}.key.json`), { key: keyOf(w), ...((await readJSON(path.join(dir, `${w.name}.json`))) || {}) });
  }
  return out;
}

/** One frame (index k of the matte) as alpha bytes (W*H, 0-255). */
export async function matteFrame(file, k, W, H) {
  const ch = []; let tot = 0;
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-vf', `select=eq(n\\,${k})`, '-fps_mode', 'passthrough', '-frames:v', '1', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-f', 'rawvideo', '-'], { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
  const b = Buffer.concat(ch, tot);
  return b.length >= W * H ? b : null;
}

/** Share of a box (x, y, w, h in px) where the matte says "person" (alpha > 50 %). */
export function coverage(alpha, W, H, r) {
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y)), x1 = Math.min(W, Math.ceil(r.x + r.w)), y1 = Math.min(H, Math.ceil(r.y + r.h));
  let n = 0, c = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; if (alpha[y * W + x] > 127) c++; }
  return n ? c / n : 0;
}

// ---------- ffmpeg graph pieces (identical for preview and export) ----------
const en = (a, b) => `enable='between(t,${a.toFixed(4)},${(b - 0.001).toFixed(4)})'`;

/** Background items: blur / dim / swap behind the speaker in their windows. Returns the new current label. */
export function backgroundGraph(S, items, mattes, W, H, fps) {
  items.forEach((b, i) => {
    const name = `BG${i + 1}`, m = mattes[name]; if (!m) return;
    S.inputs.push('-itsoffset', (Math.round(b.from * fps) / fps).toFixed(4), '-i', m); const mi = S.idx++;
    const L = `bg${i}`;
    S.f.push(`${S.cur}split=3[${L}a][${L}b][${L}c]`);
    let back;
    if (b.effect === 'swap' && b.image) {
      S.inputs.push('-loop', '1', '-framerate', String(fps), '-t', (b.to - b.from + 1).toFixed(3), '-itsoffset', (Math.round(b.from * fps) / fps).toFixed(4), '-i', b.image); const ii = S.idx++;
      S.f.push(`[${L}b]nullsink`, `[${ii}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p[${L}i]`);
      back = `[${L}i]`;
    } else if (b.effect === 'dim') { S.f.push(`[${L}b]colorchannelmixer=rr=${1 - (b.amount ?? 0.5)}:gg=${1 - (b.amount ?? 0.5)}:bb=${1 - (b.amount ?? 0.5)}[${L}x]`); back = `[${L}x]`; }
    else { const r = Math.max(2, Math.round((b.amount ?? 18) * W / 1080)); S.f.push(`[${L}b]boxblur=${r}:2[${L}x]`); back = `[${L}x]`; }
    S.f.push(`[${L}c][${mi}:v]alphamerge=eof_action=pass[${L}f]`, `${back}[${L}f]overlay=eof_action=pass[${L}k]`, `[${L}a][${L}k]overlay=eof_action=pass:${en(b.from, b.to)}[${L}o]`);
    S.cur = `[${L}o]`;
  });
}

/** The speaker cut out of `base` (a label split off before the graphics) laid over the graphics for a "behind" graphic. */
export function behindGraph(S, g, baseLabel, matte, fps) {
  S.inputs.push('-itsoffset', (Math.round(g.on * fps) / fps).toFixed(4), '-i', matte); const mi = S.idx++;
  S.f.push(`${baseLabel}[${mi}:v]alphamerge=eof_action=pass[bh${mi}]`, `${S.cur}[bh${mi}]overlay=eof_action=pass:${en(g.on, g.off)}[bo${mi}]`);
  S.cur = `[bo${mi}]`;
}

/** Night-class presenter: the real footage (scaled by g.presenter.s) inside a rounded panel at the bottom (top corners rounded,
 *  runs off the frame), then the speaker cut out (picture + matte) over it at the same place, so only the head above the panel
 *  top is "rotoscoped" (inside the panel the cut-out lies on its own picture). k = this picture's size / the canvas the
 *  geometry was measured on. */
export function presenterGraph(S, g, baseLabel, matte, fps, k = 1) {
  const P = g.presenter, ev = (v) => Math.max(2, Math.round(v * k / 2) * 2);
  const sw = ev(P.w), sh = ev(P.h), cy = ev(P.panel.y - P.y), ph = Math.min(sh - cy, ev(P.y + P.h - P.panel.y)), r = Math.round(P.panel.r * k);
  const mask = panelMask(sw, ph, r);
  S.inputs.push('-loop', '1', '-framerate', String(fps), '-i', mask); const ki = S.idx++;
  S.inputs.push('-itsoffset', (Math.round(g.on * fps) / fps).toFixed(4), '-i', matte); const mi = S.idx++;
  S.f.push(`${baseLabel}split[pa${mi}][pb${mi}]`,
    `[pa${mi}]scale=${sw}:${sh}:flags=lanczos,crop=${sw}:${ph}:0:${cy},format=yuva420p[pp${mi}]`, `[${ki}:v]format=gray[pk${mi}]`,
    `[pp${mi}][pk${mi}]alphamerge=shortest=1[pm${mi}]`,
    `${S.cur}[pm${mi}]overlay=${Math.round(P.panel.x * k)}:${Math.round(P.panel.y * k)}:eof_action=pass:${en(g.on, g.off)}[pq${mi}]`,
    `[pb${mi}][${mi}:v]alphamerge=eof_action=pass,scale=${sw}:${sh}:flags=lanczos[ps${mi}]`,
    `[pq${mi}][ps${mi}]overlay=${Math.round(P.x * k)}:${Math.round(P.y * k)}:eof_action=pass:${en(g.on, g.off)}[po${mi}]`);
  S.cur = `[po${mi}]`;
}
/** K2 kallaway panel: the speaker's WIDE plate (`plateLabel`, a stream of the whole plate on the cut's clock, `dims` its size)
 *  scaled to g.presenter (w×h at x,y), shown inside the rounded panel (top corners only, runs off the bottom), then the speaker cut
 *  out of the same plate (window matte, starts at g.on) drawn over the graphics at the same place, so the cap / head and raised
 *  hands above the panel top (or past its sides when zoomed) show over the graphics field. k = output px / canvas px. */
export function kallawayGraph(S, g, plateLabel, matte, fps, k = 1, dims = null) {
  const P = g.presenter, ev = (v) => Math.max(2, Math.round(v * k / 2) * 2);
  const sw = ev(P.w), sh = ev(P.h), X = Math.round(P.x * k), Y = Math.round(P.y * k), px = Math.round(P.panel.x * k), py = Math.round(P.panel.y * k);
  const pw = ev(P.panel.w), cx = Math.max(0, px - X), cy = Math.max(0, py - Y), cw = Math.min(pw, sw - cx) & ~1;
  const ch = Math.max(2, Math.min(sh - cy, (P.frameH ? Math.round(P.frameH * k) : Y + sh) - py) & ~1);   // the panel runs to the frame's bottom
  const mask = panelMask(cw, ch, Math.round(P.panel.r * k));
  S.inputs.push('-loop', '1', '-framerate', String(fps), '-i', mask); const ki = S.idx++;
  S.inputs.push('-itsoffset', (Math.round(g.on * fps) / fps).toFixed(4), '-i', matte); const mi = S.idx++;
  const L = `kw${mi}`, msc = dims ? `,scale=${dims.w}:${dims.h}:flags=bicubic` : '';
  S.f.push(`${plateLabel}split[${L}a][${L}b]`,
    `[${L}a]scale=${sw}:${sh}:flags=lanczos,crop=${cw}:${ch}:${cx}:${cy},format=yuva420p[${L}p]`, `[${ki}:v]format=gray[${L}k]`,
    `[${L}p][${L}k]alphamerge=shortest=1[${L}m]`,
    `${S.cur}[${L}m]overlay=${Math.max(px, X)}:${Math.max(py, Y)}:eof_action=pass:${en(g.on, g.off)}[${L}q]`,
    `[${mi}:v]format=gray${msc}[${L}g]`, `[${L}b][${L}g]alphamerge=eof_action=pass,scale=${sw}:${sh}:flags=lanczos[${L}s]`,
    `[${L}q][${L}s]overlay=${X}:${Y}:eof_action=pass:${en(g.on, g.off)}[${L}o]`);
  S.cur = `[${L}o]`;
}
/** A grey mask (PGM) w×h, white with the two top corners rounded by r (anti-aliased). Cached in .cache/tmp/masks. */
function panelMask(w, h, r) {
  const dir = path.join(ROOT, '.cache', 'tmp', 'masks'), file = path.join(dir, `panel-${w}x${h}-r${r}.pgm`);
  if (exists(file)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const px = Buffer.alloc(w * h, 255);
  for (let y = 0; y < r; y++) for (let x = 0; x < w; x++) {
    const cx = x < r ? r : x >= w - r ? w - r : null; if (cx == null) continue;
    const dx = x + 0.5 - cx, dy = y + 0.5 - r, d = Math.sqrt(dx * dx + dy * dy);
    px[y * w + x] = Math.round(255 * Math.min(1, Math.max(0, r - d + 0.5)));
  }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P5\n${w} ${h}\n255\n`), px]));
  return file;
}

// ---------- M30 piece 4: the whole-reel matte ----------
/** The cut's key: size + mtime of conform/cut.mp4 (the same key the face boxes use). */
export function cutKey(video) { const st = fs.statSync(video); return `${st.size}-${Math.round(st.mtimeMs)}`; }
const reelDir = (pDir) => path.join(pDir, 'analysis', 'matte');

/** The whole-reel matte when it is current for this cut: { file, key, meta } or null. */
export function reelMatteSync(pDir) {
  const video = path.join(pDir, 'conform', 'cut.mp4'), d = reelDir(pDir), file = path.join(d, 'reel.mkv');
  if (!exists(video) || !exists(file)) return null;
  let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(d, 'reel.json'), 'utf8')); } catch { return null; }
  return meta?.key === cutKey(video) ? { file, key: meta.key, meta } : null;
}

/** Highest person pixel near the face column, every face sample (0.5 s): [{ t, top }] (fractions of the height). Reads the matte at
 *  2 fps, half size. A sample with no face uses the median face column; a row counts as person when ≥ 4 % of the column is alpha > 50 %. */
export async function headTopTrack(file, F, W, H) {
  const w = Math.max(2, Math.round(W / 4) * 2), h = Math.max(2, Math.round(H / 4) * 2), ch = []; let tot = 0;
  const step = F?.step || 0.5;
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-vf', `fps=${1 / step},scale=${w}:${h}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
  const buf = Buffer.concat(ch, tot), n = Math.floor(buf.length / (w * h));
  const faces = (F?.frames || []).filter((x) => x.face);
  const med = (k) => { const v = faces.map((x) => x.face[k]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
  const mface = faces.length ? { x: med('x'), y: med('y'), w: med('w'), h: med('h') } : { x: 0.35, y: 0.3, w: 0.3, h: 0.25 };
  const track = [];
  for (let i = 0; i < n; i++) {
    const t = +(i * step).toFixed(3), fr = faces.find((x) => Math.abs(x.t - t) < step / 2), fc = fr?.face || mface;
    const x0 = Math.max(0, Math.floor((fc.x + 0.2 * fc.w) * w)), x1 = Math.min(w, Math.ceil((fc.x + 0.8 * fc.w) * w)), need = Math.max(2, Math.round(0.04 * (x1 - x0)));
    const yMax = Math.min(h, Math.round((fc.y + fc.h * 0.5) * h)), base = i * w * h;
    let top = null;
    for (let y = 0; y < yMax && top == null; y++) { let c = 0; for (let x = x0; x < x1; x++) if (buf[base + y * w + x] > 127) c++; if (c >= need) top = y; }
    if (top != null) track.push({ t, top: +(top / h).toFixed(4), ...(fr ? {} : { face: false }) });
  }
  return track;
}

/**
 * The whole-reel matte of a job's cut: BiRefNet over every frame once (GPU lock), FFV1 gray at the cut's size, the temporal filter
 * restarting at every join. Cached by the cut's key; then the head top from its alpha (head-top.json) and head.json again.
 * → { file, key, cached, frames, seconds, msPerFrame, perMinute, flickerMean, headTop… }
 */
export async function reelMatte(job, { force = false } = {}) {
  const { projectDir } = await import('./project.mjs');
  const pDir = projectDir(job), video = path.join(pDir, 'conform', 'cut.mp4');
  if (!exists(video)) throw new BeneficError(`"${job}" has no cut yet`, `Run: benefic cut ${job}`);
  const { needTool } = await import('./engines.mjs'); await needTool('matte', 'the whole-reel matte');
  if (!exists(MATTE_MODEL)) throw new BeneficError('The matte model is not installed', 'engine/py/models/birefnet-portrait/model.safetensors (BiRefNet-portrait, MIT): see engine/py/README.md');
  const d = await ensureDir(reelDir(pDir)), file = path.join(d, 'reel.mkv'), key = cutKey(video);
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const [fn, fdn] = String(tl?.fps || '25/1').split('/').map(Number), fps = fn / (fdn || 1), frames = tl?.frames;
  if (!frames) throw new BeneficError(`"${job}" has no timeline`, `Run: benefic cut ${job}`);
  const t0 = Date.now();
  let cur = force ? null : reelMatteSync(pDir);
  const cached = !!cur;
  if (!cur) {
    log(`  whole-reel matte: ${frames} frames (${(frames / fps).toFixed(1)} s of cut) on the GPU…`);
    const spec = path.join(d, 'reel-in.json');
    await writeJSON(spec, { fps, jobs: [{ name: 'reel.new', a: 0, b: frames - 1 }], shots: (tl.tracks?.V1 || []).slice(1).map((v) => v.recIn) });
    await py(['matte.py', video, spec, d, FFMPEG], 'whole-reel matte');
    const st = (await readJSON(path.join(d, 'reel.new.json'))) || {};
    fs.rmSync(file, { force: true }); fs.renameSync(path.join(d, 'reel.new.mkv'), file); fs.rmSync(path.join(d, 'reel.new.json'), { force: true });
    if (st.frames < frames) log(`  WARN the matte has ${st.frames} of ${frames} frames (the cut ended early?)`);
    await writeJSON(path.join(d, 'reel.json'), { key, v: 1, at: new Date().toISOString(), fps, frames: st.frames, w: st.w, h: st.h, seconds: st.seconds, msPerFrame: st.msPerFrame, loadSeconds: st.loadSeconds,
      perMinute: +(st.msPerFrame * fps * 60 / 1000 / 60).toFixed(2), coverMean: st.coverMean, flickerMean: st.flickerMean, device: st.device, bytes: fs.statSync(file).size });
    cur = reelMatteSync(pDir);
    if (!cur) throw new BeneficError('The whole-reel matte was made but its key does not match the cut', 'The cut changed while the matte ran: run benefic matte again.');
  }
  // the head top from the alpha (needs the face boxes: made here if the graphics stage hasn't run)
  const htF = path.join(d, 'head-top.json');
  let ht = await readJSON(htF), head = null;
  if (ht?.key !== key || !cached) {
    const { ensureHead } = await import('./slots.mjs');
    await ensureHead(job, pDir).catch(() => null);
    const F = await readJSON(path.join(pDir, 'analysis', 'faces.json'));
    ht = { key, at: new Date().toISOString(), step: F?.step || 0.5, track: await headTopTrack(file, F, cur.meta.w, cur.meta.h) };
    await writeJSON(htF, ht);
  }
  try { head = await (await import('./head.mjs')).headMetrics(job); } catch { head = null; }
  return { job, file, key, cached, frames: cur.meta.frames, fps, seconds: cur.meta.seconds, msPerFrame: cur.meta.msPerFrame, perMinute: cur.meta.perMinute, flickerMean: cur.meta.flickerMean,
    bytes: cur.meta.bytes, wall: +((Date.now() - t0) / 1000).toFixed(1), headTopSamples: ht.track.length, head: head?.ok ? { source: head.source, headTop: head.headTop } : null };
}

export function formatReelMatte(r) {
  const mb = (r.bytes / 1048576).toFixed(1);
  return [`Whole-reel matte ${r.cached ? 'already current (cache hit)' : 'made'}: ${r.frames} frames, ${mb} MB → ${path.relative(ROOT, r.file)}`,
    r.cached ? `  (it took ${r.seconds} s on the GPU when made: ${r.msPerFrame} ms a frame, about ${r.perMinute} min per minute of cut; this call ${r.wall} s)` : `  GPU ${r.seconds} s: ${r.msPerFrame} ms a frame = about ${r.perMinute} min per minute of cut · edge flicker ${r.flickerMean}`,
    `Head top from the alpha: ${r.headTopSamples} samples → ${r.head ? `head.json source "${r.head.source}", top ${Math.round(r.head.headTop * 100)} %` : 'head.json not made (no face boxes)'}`].join('\n');
}

/** The movement of the picture applied to a matte stream (the blurred opener's overlay left out: alpha only). */
export function matteMoves(moves, W, H, fps) {
  return moves?.length ? movesFilter(moves.map((m) => (m.kind === 'opener' ? { ...m, blur: false } : m)), W, H, fps) : '';
}
const enUnion = (wins) => `enable='${wins.map(([a, b]) => `between(t,${(+a).toFixed(4)},${(b - 0.001).toFixed(4)})`).join('+')}'`;

/** Windows when the person must sit over the behind layer: behind graphics + behind slot cards (merged, cut seconds). */
export function behindWindows(graphics = [], slots = []) {
  const w = [...graphics.filter((g) => g.behind).map((g) => [g.on, g.off]), ...slots.filter((s) => s.z === 'behind').flatMap((s) => s.cards.flatMap((c) => c.windows || []))].sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of w) { const l = out.at(-1); if (l && a <= l[1] + 1e-3) l[1] = Math.max(l[1], b); else out.push([a, b]); }
  return out;
}

/**
 * The person cut out over everything drawn so far (the behind layer), in `windows`. `base` = a label of the picture split off
 * after the moves (the camera's own pixels). The matte: `matte` = a full-length file on the cut's clock (the whole-reel matte), or
 * `parts` = [{ file, on }] window mattes (the export's full-size ones) laid on a black canvas of `dur` seconds. Moves are applied
 * to the matte exactly as to the picture, so the cut-out follows a punch-in.
 */
export function cutoutGraph(S, { base, matte = null, parts = [], moves = [], W, H, fps, windows, dur }) {
  if (!windows?.length) { S.f.push(`${base}nullsink`); return; }
  let m;
  if (matte) { S.inputs.push('-i', matte); m = `[${S.idx++}:v]format=gray,scale=${W}:${H}:flags=bicubic`; }
  else {
    const c0 = `mc${S.idx}_0`;
    S.f.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${(dur + 1).toFixed(3)},format=gray[${c0}]`); let c = `[${c0}]`;
    parts.forEach((p, i) => { S.inputs.push('-itsoffset', (Math.round(p.on * fps) / fps).toFixed(4), '-i', p.file); const k = S.idx++; S.f.push(`[${k}:v]format=gray,scale=${W}:${H}:flags=bicubic[mp${k}]`, `${c}[mp${k}]overlay=eof_action=pass,format=gray[mc${k}]`); c = `[mc${k}]`; });
    m = `${c}null`;
  }
  const mv = matteMoves(moves, W, H, fps), L = `ct${S.idx}`;
  S.f.push(`${m}${mv ? `,${mv}` : ''},format=gray[${L}m]`, `${base}[${L}m]alphamerge[${L}a]`, `${S.cur}[${L}a]overlay=eof_action=pass:${enUnion(windows)}[${L}o]`);
  S.cur = `[${L}o]`;
}

// ---------- M30 piece 4: cut-out of still pictures ----------
/** Background removed from a still picture (product shot, logo photo) → projects/<job>/assets/cutout/<name>.png (RGBA).
 *  → { file, ref, w, h, cover, transparent } (cover = share of the picture kept, transparent = share with alpha < 10 %) */
export async function cutoutStill(job, src, { name = null } = {}) {
  const { projectDir } = await import('./project.mjs');
  const pDir = projectDir(job);
  const cand = [src, path.join(pDir, src), path.join(ROOT, src)].map((p) => path.resolve(p)).find((p) => exists(p) && fs.statSync(p).isFile());
  if (!cand) throw new BeneficError(`Picture not found: ${src}`, 'Give a path to a still (absolute, or inside the job).');
  const { needTool } = await import('./engines.mjs'); await needTool('matte', 'a still cut-out');
  if (!exists(MATTE_MODEL)) throw new BeneficError('The matte model is not installed', 'engine/py/models/birefnet-portrait/model.safetensors (BiRefNet-portrait, MIT): see engine/py/README.md');
  const d = await ensureDir(path.join(pDir, 'assets', 'cutout'));
  const base = String(name || path.basename(cand).replace(/\.[^.]+$/, '')).replace(/[^\w.-]+/g, '-');
  const out = path.join(d, `${base}.png`), spec = path.join(d, `${base}.in.json`);
  await writeJSON(spec, { stills: [{ in: cand, out }] });
  const line = await py(['matte.py', '-', spec, d, FFMPEG], 'still cut-out');
  fs.rmSync(spec, { force: true });
  const r = JSON.parse(line).stills[0];
  // measured on the file written: its alpha plane
  const ch = []; let tot = 0;
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', out, '-vf', 'format=rgba,alphaextract,scale=256:-2:flags=area,format=gray', '-f', 'rawvideo', '-'], { stdoutStream: (b) => { ch.push(b); tot += b.length; } });
  const a = Buffer.concat(ch, tot); let lo = 0; for (const v of a) if (v < 26) lo++;
  return { file: out, ref: path.relative(pDir, out).replace(/\\/g, '/'), w: r.w, h: r.h, cover: r.cover, transparent: a.length ? +(lo / a.length).toFixed(4) : 0, seconds: r.seconds };
}
export function formatCutout(r) {
  const warn = r.transparent < 0.02 ? '\nWARN almost nothing was removed: the model found no clear subject (try a picture with the object on a plain background)' : r.cover < 0.02 ? '\nWARN almost everything was removed: no subject found' : '';
  return `Cut-out: ${r.ref} (${r.w}×${r.h}, RGBA): ${Math.round(r.cover * 100)} % of the picture kept, ${Math.round(r.transparent * 100)} % see-through · use it as a picture ("asset": "${r.ref}") in a slot or a graphic${warn}`;
}

/**
 * M30 piece 4, the behind layer (preview and export alike): the pictures of behind slots, then behind graphics (their .mov), then the
 * person cut out on top in their windows. `base` = the picture split off after the moves; `matte` (whole-reel file) or `parts`
 * (window mattes) as for cutoutGraph. Front slots and front graphics are drawn after this by the caller.
 */
export async function behindLayer(S, { graphics = [], slots = [], base, matte = null, parts = [], moves = [], W, H, fps, dur, gfxDir, slotDir }) {
  const { slotGraph } = await import('./slots.mjs');
  if (slots.length) await slotGraph(S, slots, W, H, fps, slotDir);
  for (const g of graphics) {
    S.inputs.push('-itsoffset', g.on.toFixed(4), '-i', path.join(gfxDir, `${g.id}.mov`)); const k = S.idx++;
    S.f.push(`[${k}:v]scale=${W}:${H}:flags=lanczos[g${k}]`, `${S.cur}[g${k}]overlay=0:0:eof_action=pass:enable='between(t,${g.on},${g.off - 0.001})'[o${k}]`);
    S.cur = `[o${k}]`;
  }
  cutoutGraph(S, { base, matte, parts, moves, W, H, fps, windows: behindWindows(graphics, slots), dur });
}
