// K2 (kallaway): the WIDE plate = the same timeline as the 9:16 cut, rendered landscape with no reframe crop, so a panel beat can
// show the speaker's wide shot (and cut the speaker out of it so head and hands break out above the panel edge).
//   preview: conform/wide.mp4 from the wide proxies (960×540), cached by the timeline's picture segments (conform/wide.json)
//   matte:   per panel beat on the plate (BiRefNet, analysis/matte/wide/<id>.mkv, cached by plate + window: computeMattes)
//   export:  the same parts renderer as the 9:16 export (export.mjs renderParts) on a copy of the timeline without reframe,
//            from the camera originals, at the size the panel needs at the delivery size
// Opt-in only: gfx.json graphics.<id>.presenter = { "variant": "kallaway" } (a style defaults it through design.json "graphics").
// Geometry from the style's design.json "panel" block ({ x, w, top, radius } at 1080×1920; scaled for other sizes).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FFMPEG, BeneficError, runOk, readJSON, writeJSON, ensureDir, exists, log, renameRetry } from './util.mjs';

export const PANEL_DEFAULTS = { x: 70, w: 940, top: 1408, radius: 36, eyes: 125, maxZoom: 1.3 };   // eyes: px under the panel top (ref-6: 112; the brief: 110-150)

/** The job's timeline with every picture segment un-reframed (the wide plate's segment list; the clock is unchanged). */
export function wideTimeline(tl) {
  return { ...tl, tracks: { ...tl.tracks, V1: (tl.tracks?.V1 || []).map(({ reframe: _r, ...v }) => v) } };
}

/** Is this cut made from a source wider than its frame? → { wide, w, h } (the first clip's proxy after rotation), sync. */
export function wideInfo(pDir, tl) {
  let media = null; try { media = JSON.parse(fs.readFileSync(path.join(pDir, 'analysis', 'media.json'), 'utf8')); } catch { return { wide: false }; }
  const v = tl?.tracks?.V1?.[0]; if (!v) return { wide: false };
  const a = media.assets.find((x) => x.id === v.clip), pv = a?.proxy || a?.probe?.video; if (!pv) return { wide: false };
  let w = pv.width & ~1, h = pv.height & ~1; if (((v.rotate || 0) % 180) === 90) [w, h] = [h, w];
  return { wide: w / h > (tl.width / tl.height) + 0.05 && w > h, w, h, src: { w: a.probe.video.width, h: a.probe.video.height } };
}

/**
 * Kallaway panel geometry in canvas px (W×H, 1080×1920 for 9:16). The wide picture is scaled so its width = the panel's (× zoom),
 * the eyes `eyes` px (at 1080) under the panel top, the picture reaching the bottom of the frame and the panel top. A 16:9 plate at
 * 940 wide is 529 tall for a 512-tall panel, so the head could rise only 17 px: the plate zooms in (centred, up to maxZoom) until
 * the eyes can sit at `eyes` with the bottom covered. That is what lifts the cap above the edge (ref-6: plate ~1.15×, cap 64 px
 * above the panel), and the cut-out then also shows hands past the panel's sides.
 * Face height/position: faces.json of the 9:16 cut (the reframe crop is full-height, so the eyes' height fraction is the same).
 */
export function kallawayFrame(F, on, off, W, H, plate, panel = {}, o = {}) {
  const P = { ...PANEL_DEFAULTS, ...panel, ...o }, u = W / 1080, v = H / 1920;
  const fr = (F?.frames || []).filter((x) => x.face && x.t >= on - 0.25 && x.t <= off + 0.25);
  const fy = fr.length ? fr.reduce((a, b) => a + b.face.y, 0) / fr.length : 0.25, fh = fr.length ? fr.reduce((a, b) => a + b.face.h, 0) / fr.length : 0.2;
  const fyMin = fr.length ? Math.min(...fr.map((x) => x.face.y)) : fy;
  const px = Math.round(P.x * u), pw = Math.round(P.w * u), py = Math.round(P.top * v), r = Math.round(P.radius * u);
  const E = (+P.eyes || 125) * u, asp = plate.h / plate.w, eyes = Math.min(0.9, Math.max(0.05, fy + 0.42 * fh));
  const h0 = pw * asp, need = Math.max(h0, (H - py - E) / (1 - eyes), E / eyes);   // the bottom covered and the top above the panel, with the eyes at E
  const zoom = +Math.min(Math.max(1, +P.maxZoom || 1), Math.max(1, +P.zoom || need / h0)).toFixed(4);
  const w = Math.round(pw * zoom), h = Math.round(w * asp), x = Math.round(px + (pw - w) * (o.cx != null ? +o.cx : 0.5));
  let y = Math.round(py + E - eyes * h);
  y = Math.max(y, H - h);   // the picture reaches the bottom of the frame
  y = Math.min(y, py);      // and the top of the panel
  const headTop = Math.round(y + Math.max(0, fyMin - 0.25 * fh) * h);
  return { variant: 'kallaway', wide: true, s: +(w / plate.w).toFixed(5), zoom, x, y, w, h, plate: { w: plate.w, h: plate.h }, eyesY: Math.round(y + eyes * h),
    panel: { x: px, y: py, w: pw, r }, frameH: H, headTop, capBottom: Math.max(Math.round(0.42 * H), headTop - Math.round(18 * u)) };
}

/** The plate's key: the picture segments (no reframe), transitions, the proxies, the size. */
function plateKey(pDir, tl, media, size) {
  const V = wideTimeline(tl).tracks.V1.map((v) => [v.clip, v.srcIn, v.srcOut, v.recIn, v.shift || 0, v.hold || 0, v.rotate || 0]);
  const fp = [...new Set(V.map((v) => v[0]))].map((id) => { const a = media.assets.find((x) => x.id === id); return [id, a?.fingerprint || a?.path, a?.outputs?.proxy]; });
  return crypto.createHash('sha1').update(JSON.stringify([V, tl.transitions || [], fp, size, tl.fps, 1])).digest('hex').slice(0, 16);
}

/** A loadJob-like context for export.mjs's parts renderer: the timeline without reframe; proxy = the wide proxies as sources. */
async function partsContext(pDir, { proxy }) {
  const tl = await readJSON(path.join(pDir, 'timeline.json')), media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  if (!tl || !media) throw new BeneficError('No cut yet', 'Run: benefic cut <job>');
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  const plan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  const byId = new Map(media.assets.map((a) => [a.id, proxy && a.outputs?.proxy ? { ...a, path: path.join(pDir, a.outputs.proxy), probe: { ...a.probe, hdr: false } } : a]));
  return { pDir, tl: wideTimeline(tl), rawTl: tl, media, plan, byId, fps, fpsStr: tl.fps, frames: tl.frames, duration: tl.frames / fps };
}

/** Join parts (+ the cut's transitions laid over their frames) into one file. */
async function joinPlate(C, list, tx, out, enc) {
  const tmp = out.replace(/\.mp4$/, '.part.mp4');
  if (!tx.length) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-r', C.fpsStr, tmp], 'wide plate join');
  else {
    const inputs = ['-f', 'concat', '-safe', '0', '-r', C.fpsStr, '-i', list], f = []; let cur = '[0:v]';
    tx.forEach((w, i) => { inputs.push('-itsoffset', (w.start / C.fps).toFixed(6), '-i', w.file); f.push(`${cur}[${i + 1}:v]overlay=0:0:eof_action=pass:enable='between(n,${w.start},${w.start + w.frames - 1})'[t${i}]`); cur = `[t${i}]`; });
    const venc = enc === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '16', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '14'];
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs, '-filter_complex', `${f.join(';')};${cur}format=yuv420p[v]`, '-map', '[v]', '-frames:v', String(C.frames), ...venc, '-r', C.fpsStr, '-g', String(Math.round(C.fps)), '-bf', '0', tmp], 'wide plate transitions');
  }
  await renameRetry(tmp, out);
}

/** Preview wide plate: conform/wide.mp4 (proxy size, no reframe), cached by plateKey → { file, w, h, frames, key, cached } */
export async function widePlate(job, { force = false } = {}) {
  const { projectDir } = await import('./project.mjs');
  const pDir = projectDir(job), C = await partsContext(pDir, { proxy: true });
  const info = wideInfo(pDir, C.rawTl); if (!info.wide) throw new BeneficError(`"${job}" was not cut from a wide source`, 'The kallaway panel falls back to the 9:16 cut (night-class) for a vertical source.');
  const out = path.join(pDir, 'conform', 'wide.mp4'), meta = path.join(pDir, 'conform', 'wide.json'), key = plateKey(pDir, C.rawTl, C.media, [info.w, info.h]);
  const old = await readJSON(meta);
  if (!force && old?.key === key && exists(out)) return { file: out, ...old, cached: true };
  const t0 = Date.now();
  log(`  wide plate: ${C.tl.tracks.V1.length} segment(s) at ${info.w}×${info.h} from the proxies…`);
  const { renderParts, renderTransitions } = await import('./export.mjs');
  const work = await ensureDir(path.join(pDir, 'conform', 'wide'));
  const r = await renderParts(C, info.w, info.h, work, { sub: 'parts' });
  const tx = await renderTransitions(C, info.w, info.h, work, r.enc, { sub: 'tx' });
  await joinPlate(C, r.list, tx, out, r.enc);
  const m = { key, w: info.w, h: info.h, frames: C.frames, fps: C.fpsStr, at: new Date().toISOString(), seconds: +((Date.now() - t0) / 1000).toFixed(1) };
  await writeJSON(meta, m);
  return { file: out, ...m, cached: false };
}

/** Export wide plate from the camera originals at w×h (the panel's size at the delivery size): an ffconcat list (+ transitions). */
export async function exportPlate(pDir, w, h, work) {
  const C = await partsContext(pDir, { proxy: false });
  const { renderParts, renderTransitions } = await import('./export.mjs');
  const r = await renderParts(C, w, h, work, { sub: 'wide-parts' });
  const tx = await renderTransitions(C, w, h, work, r.enc, { sub: 'wide-tx' });
  const out = path.join(work, 'wide.mp4');
  await joinPlate(C, r.list, tx, out, r.enc);
  return { file: out, w, h, enc: r.enc };
}

/** Panel windows → mattes on a plate (BiRefNet, cached by plate + window; the temporal filter restarts at every join). */
export async function wideMattes(pDir, plateFile, graphics, fps, tl, dir = path.join(pDir, 'analysis', 'matte', 'wide')) {
  const wins = graphics.filter((g) => g.presenter?.wide).map((g) => ({ name: g.id, a: Math.round(g.on * fps), b: Math.round(g.off * fps) - 1, kind: 'behind' })).filter((w) => w.b > w.a);
  if (!wins.length) return {};
  const { computeMattes } = await import('./matte.mjs');
  return computeMattes(plateFile, fps, wins, dir, { shots: (tl?.tracks?.V1 || []).slice(1).map((v) => v.recIn) });
}
