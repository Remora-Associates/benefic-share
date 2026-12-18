// M22 footage moves + B-roll + hook (ideas: Video-FX DigitalZoom, the Creator Skill Pack's educational decision engine, ghost-editor
// insert_prep / broll_qa, claude-shorts HookOverlay, pack cut_times/check_cuts; rewritten for Benefic). All of it lives in
// gfx/gfx.json and is drawn by the graphics composite (preview) and the export (delivery) from the same numbers:
//   "moves": [{ "kind": "punch" | "push" | "drift", "from": s, "to": s, "scale": 1.12, "why": "..." }]   (cut seconds)
//     punch = snaps in at "from" (best on a cut or an emphasis word), holds, snaps out at "to";  push = eases in over the window;
//     drift = a slow linear creep (1.00 → 1.03-1.06) over a long stretch. The zoom is anchored on the face (YuNet), clamped
//     to the frame, so the face stays where it was as far as the frame allows.
//   B-roll: beat-map beats with treatment "broll" (broll.asset = a B-roll id from intake) become inserts, conformed to the
//     cut: in point (gfx.json "broll": { "B05": { "in": s, "layout": "full" | "split", "match": true } }), retimed to fit
//     (slowed to 0.7× at most, else looped), cover-cropped, brightness/saturation pulled toward the speaker's picture.
//   "hook": { "lines": ["...", "..."], "until": 3 }   a 2-line hook block on screen from frame 1 (a child clip's clip.json
//     hooks are suggested automatically).
// Checks: speaker on screen ≥ 65 % of the runtime, B-roll 20-35 % (warn outside), ≤ 3 inserts a minute, ≤ 1.5 punch-ins a
// minute, scale ≤ 1.35, no move inside a matte window (the matte is computed on the un-zoomed cut), mode switches on real cuts
// (snapped within 0.3 s), something new on screen in the first 1.5 s.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FFMPEG, FFPROBE, BeneficError, run, runOk, readJSON, writeJSON, exists, ensureDir, log, renameRetry } from './util.mjs';
import { assetRefs } from './assetref.mjs';

/** M31: per-insert B-roll tints (cinematic-type): "tint" on a broll beat's "broll" ({ asset, tint }), its gfx.json "broll" entry, or a
 *  gfx.json insert. bw = grayscale + contrast 1.22 (the B&W window); teal / warm = a colour push. Applied after the match to the speaker
 *  in the conform, so the preview and the export (which conforms from spec.json broll, tint included) are the same. */
export const BROLL_TINTS = {
  bw: 'hue=s=0,eq=contrast=1.22:brightness=-0.02',
  teal: 'colorchannelmixer=rr=0.84:rg=0.04:gg=0.98:gb=0.04:bb=1.06:bg=0.08',
  warm: 'colorchannelmixer=rr=1.08:rg=0.04:gg=1.0:bb=0.86:br=0.02',
};
/** The ffmpeg filter for a tint ('' = none or unknown). */
export const tintFilter = (t) => (t && BROLL_TINTS[t] ? BROLL_TINTS[t] : '');
export const MOVE_LIMITS = { maxScale: 1.35, punchPerMin: 1.5, insertsPerMin: 3, speakerMin: 0.65, brollMin: 0.2, brollMax: 0.35, snap: 0.3, minPunch: 0.8, punchScale: 1.12, driftTo: 1.04, driftMin: 8 };
const r3 = (x) => Math.round(x * 1000) / 1000;
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/** The joins (cut seconds) of a timeline: where a mode switch hides best. */
export function joinsOf(tl, fps) { return (tl?.tracks?.V1 || []).slice(1).map((v) => r3(v.recIn / fps)); }
/** Snap t onto the nearest join within `within` seconds (to frame/fps - 0.002, the pack's switch rule): { t, snapped }. */
export function snapToCut(t, joins, fps, within = MOVE_LIMITS.snap) {
  let best = null; for (const j of joins) { const d = Math.abs(j - t); if (d <= within && (!best || d < best.d)) best = { j, d }; }
  return best ? { t: r3(Math.round(best.j * fps) / fps), snapped: best.d > 0.5 / fps } : { t, snapped: false };
}

/** Face centre (0-1) over [s, e] from analysis/faces.json (median of the samples). */
export function faceCentreOf(F, s, e) {
  const fr = (F?.frames || []).filter((x) => x.face && x.t >= s - 0.25 && x.t <= e + 0.25);
  if (!fr.length) return { x: 0.5, y: 0.4 };
  const med = (a) => { const v = [...a].sort((p, q) => p - q); return v[v.length >> 1]; };
  return { x: med(fr.map((f) => f.face.x + f.face.w / 2)), y: med(fr.map((f) => f.face.y + f.face.h / 2)) };
}

// M30 kinds (the camera rules engine; all carry a fixed point ox/oy = the spot of the picture that stays put while it grows):
//   opener = starts at `scale`, eases out to 1 over the window (the first ~0.6 s), blurred at first when "blur": true;
//   step   = a word step: +5 % from a stressed word for `hold` s, multiplied on top of whatever else is on (may overlap);
//   frame  = the headroom fix: one fixed zoom over the whole cut, pinned at the top (oy 0: the person moves down) or the
//            bottom (oy 1: the person moves up); everything else multiplies on top of it.
//   drift may carry "scale0" (the scale it starts from; default 1): 1.10 → 1.00 is a slow pull-out.
const BASE_KINDS = ['punch', 'push', 'drift', 'opener'], ALL_KINDS = [...BASE_KINDS, 'step', 'frame'];
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
/** True when the list uses the M30 fixed-point anchoring (any ox/oy, step, frame or opener); else the M22 face-centring maths. */
export const fixedMode = (moves) => (moves || []).some((m) => m.ox != null || ['step', 'frame', 'opener'].includes(m.kind));
function baseZ(m, t) {
  const d = m.to - m.from, p = (t - m.from) / d, s = m.scale;
  if (m.kind === 'punch') return s;
  if (m.kind === 'push') return 1 + (s - 1) * easeIO(Math.min(1, (t - m.from) / Math.min(0.6, d)));   // eases in over the first 0.6 s
  if (m.kind === 'opener') return s + (1 - s) * easeOut(p);
  const s0 = m.scale0 ?? 1; return s0 + (s - s0) * p;   // drift
}

/** The zoom at cut time t: { z, cx, cy } (cx, cy = the face anchor, 0-1). Same numbers as the ffmpeg expressions below.
 *  In fixed mode also { F, fox, foy, P, pox, poy }: z = F (frame) × P (moves), pox/poy = the moves' fixed point (0-1). */
export function zoomAt(moves, t) {
  if (!fixedMode(moves)) {
    for (const m of moves || []) {
      if (t < m.from || t >= m.to) continue;
      return { z: baseZ(m, t), cx: m.cx ?? 0.5, cy: m.cy ?? 0.4 };
    }
    return { z: 1, cx: 0.5, cy: 0.4 };
  }
  const act = (moves || []).filter((m) => t >= m.from && t < m.to);
  const fr = act.find((m) => m.kind === 'frame'), F = fr ? fr.scale : 1;
  let P = 1, ax = 0, ay = 0, n = 0;
  for (const m of act) {
    if (m.kind === 'frame') continue;
    P *= m.kind === 'step' ? m.scale : baseZ(m, t);
    ax += m.ox ?? m.cx ?? 0.5; ay += m.oy ?? m.cy ?? 0.4; n++;
  }
  const pox = n ? ax / n : 0.5, poy = n ? ay / n : 0.4;
  return { z: F * P, cx: pox, cy: poy, F, P, fox: fr?.ox ?? 0.5, foy: fr?.oy ?? 0, pox, poy };
}
/** Crop rectangle (output px of a W×H picture scaled by z, anchored on the face, clamped): { z, X, Y }. */
export function cropAt(moves, t, W, H) {
  const a = zoomAt(moves, t), z = a.z;
  if (a.F == null) {
    const X = Math.min(Math.max(0, a.cx * W * z - W / 2), W * z - W), Y = Math.min(Math.max(0, a.cy * H * z - H / 2), H * z - H);
    return { z, X, Y };
  }
  // fixed points: the frame keeps (fox, foy) still, the moves keep (pox, poy) of the framed picture still
  const X = W * (a.fox * (a.F - 1) * a.P + a.pox * (a.P - 1)), Y = H * (a.foy * (a.F - 1) * a.P + a.poy * (a.P - 1));
  return { z, X: Math.min(Math.max(0, X), W * z - W), Y: Math.min(Math.max(0, Y), H * z - H) };
}

/** ffmpeg filter that reproduces cropAt: zoompan crops the input at the face-anchored offset (same clamp) and scales it back
 *  to W×H, per frame, at a fixed size (scale+crop can't: crop reads the size once). '' when there are no moves. fps = the cut's.
 *  A blurred opener adds a blurred copy of its first frames that fades out on top (labels mvO*; the caller's label ends it). */
export function movesFilter(moves, W, H, fps) {
  if (!moves?.length) return '';
  if (fixedMode(moves)) return fixedFilter(moves, W, H, fps);
  const T = 'it';   // zoompan: the input frame's time in seconds
  const on = (m) => `between(${T},${m.from.toFixed(4)},${(m.to - 0.0005).toFixed(4)})`;
  const zExpr = moves.map((m) => {
    const a = m.from.toFixed(4), s = m.scale.toFixed(5), d = (m.to - m.from).toFixed(4);
    let inner;
    if (m.kind === 'punch') inner = `${s}`;
    else if (m.kind === 'push') { const q = `min(1,(${T}-${a})/${Math.min(0.6, m.to - m.from).toFixed(4)})`; inner = `1+(${s}-1)*if(lt(${q},0.5),4*pow(${q},3),1-pow(-2*${q}+2,3)/2)`; }
    else inner = `1+(${s}-1)*(${T}-${a})/${d}`;
    return `${on(m)}*(${inner}-1)`;
  }).join('+');
  const anchor = (k, def) => `(${moves.map((m) => `${on(m)}*${(m[k] ?? def).toFixed(4)}`).join('+')})`;   // moves never overlap: checked
  return `zoompan=z='1+${zExpr}':x='min(max(0,${anchor('cx', 0.5)}*iw-iw/zoom/2),iw-iw/zoom)':y='min(max(0,${anchor('cy', 0.4)}*ih-ih/zoom/2),ih-ih/zoom)':d=1:s=${W}x${H}:fps=${fps}`;
}
/** M30: the fixed-point zoom. zoom = F × Π(base, steps); x = iw·(fox(F−1)/F + pox(1/F − 1/zoom)) (= cropAt). */
function fixedFilter(moves, W, H, fps) {
  const T = 'it', n4 = (x) => (+x).toFixed(4);
  const on = (m) => `between(${T},${n4(m.from)},${n4(m.to - 0.0005)})`;
  const fr = moves.find((m) => m.kind === 'frame'), F = fr ? +fr.scale : 1;
  const parts = moves.filter((m) => m.kind !== 'frame');
  const inner = (m) => {
    const a = n4(m.from), s = (+m.scale).toFixed(5), d = n4(m.to - m.from);
    if (m.kind === 'punch' || m.kind === 'step') return s;
    if (m.kind === 'push') { const q = `min(1,(${T}-${a})/${n4(Math.min(0.6, m.to - m.from))})`; return `1+(${s}-1)*if(lt(${q},0.5),4*pow(${q},3),1-pow(-2*${q}+2,3)/2)`; }
    if (m.kind === 'opener') return `${s}+(1-${s})*(1-pow(1-(${T}-${a})/${d},3))`;
    const s0 = (+(m.scale0 ?? 1)).toFixed(5); return `${s0}+(${s}-${s0})*(${T}-${a})/${d}`;
  };
  // each part is 1 outside its window: 1 + on·(inner − 1)
  const P = parts.length ? parts.map((m) => `(1+${on(m)}*(${inner(m)}-1))`).join('*') : '1';
  const cnt = parts.length ? `max(1,${parts.map(on).join('+')})` : '1';
  const anc = (k, alt, def) => (parts.length ? `(${parts.map((m) => `${on(m)}*${n4(m[k] ?? m[alt] ?? def)}`).join('+')})/${cnt}` : n4(def));
  const fo = (k, def) => n4(fr?.[k] ?? def);
  const xy = (k, alt, def, fk, fdef, dim) => `min(max(0,${dim}*(${fo(fk, fdef)}*${n4((F - 1) / F)}+${anc(k, alt, def)}*(${n4(1 / F)}-1/zoom))),${dim}-${dim}/zoom)`;
  let f = `zoompan=z='${n4(F)}*${P}':x='${xy('ox', 'cx', 0.5, 'ox', 0.5, 'iw')}':y='${xy('oy', 'cy', 0.4, 'oy', 0, 'ih')}':d=1:s=${W}x${H}:fps=${fps}`;
  const op = moves.find((m) => m.kind === 'opener' && m.blur);
  if (op) {   // blurred at first: a blurred copy of the opener's frames fades out on top of the sharp picture
    const D = Math.max(0.2, op.to - op.from), sig = Math.max(2, Math.round(H * 0.014 * (op.blurAmount ?? 1)));
    f += `,split[mvOa][mvOb];[mvOb]trim=end=${n4(op.to)},gblur=sigma=${sig},format=yuva420p,fade=t=out:st=${n4(op.from + D * 0.2)}:d=${n4(D * 0.8)}:alpha=1[mvOc];[mvOa][mvOc]overlay=eof_action=pass:format=auto,format=yuv420p`;
  }
  return f;
}

// ---------- B-roll inserts ----------
async function probe(file) {
  const r = await run(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', file]);
  const j = JSON.parse(r.stdout || '{}'), v = (j.streams || []).find((s) => s.codec_type === 'video');
  return { w: v?.width || 0, h: v?.height || 0, dur: Number(j.format?.duration) || 0, image: /\.(jpe?g|png|webp|bmp|gif)$/i.test(file) };
}
async function lumaSat(file, from, dur, W, H) {
  const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', Math.max(0, from).toFixed(3), '-t', Math.max(0.2, dur).toFixed(3), '-i', file, '-vf', `fps=4,scale=${Math.min(320, W)}:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-,metadata=print:key=lavfi.signalstats.SATAVG:file=-`, '-f', 'null', '-']);
  const ys = [...r.stdout.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]), ss = [...r.stdout.matchAll(/SATAVG=([\d.]+)/g)].map((m) => +m[1]);
  const avg = (a) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : null);
  return { y: avg(ys), sat: avg(ss) };
}

/** Plan the inserts from the timed beat map + gfx.json "broll" settings + intake media. */
export function brollPlan(timed, media, cfgBroll = {}, fps, joins = [], direct = [], pDir = '') {
  const out = [];
  const own = new Set((direct || []).map((d) => d.beat).filter(Boolean));   // M29: the user's own file for a beat replaces the beat's planned B-roll
  for (const d of direct || []) {   // gfx.json "inserts": a clip placed by hand { id, on, off, file, layout (full | split = above | below), in }
    const file = path.isAbsolute(String(d.file)) ? d.file : path.join(pDir, String(d.file));
    const sh = +d.shift || 0, a = snapToCut(Math.round(Math.max(0, +d.on + sh) * fps) / fps, joins, fps), b = snapToCut(Math.round(Math.max(0, +d.off + sh) * fps) / fps, joins, fps);   // shift: slid on the Studio timeline
    out.push({ id: String(d.id || `I${out.length + 1}`), on: r3(a.t), off: r3(b.t), shift: sh, snapped: a.snapped || b.snapped, layout: d.layout === 'split' || d.layout === 'below' ? d.layout : 'full', asset: path.basename(file), file: exists(file) ? file : null, query: null, in: d.in ?? null, match: d.match !== false, said: '', ...(d.tint ? { tint: String(d.tint) } : {}) });
  }
  const refs = assetRefs(media, pDir);   // M25: a job B-roll id, lib:<id> (own library) or a job file (a found image)
  for (const b of (timed?.beats || []).filter((x) => x.treatment === 'broll' && !own.has(x.id))) {
    const o = cfgBroll[b.id] || {};
    const asset = refs.get(o.asset || b.broll?.asset);
    const sh = +o.shift || 0;   // gfx.json broll.<id>.shift (s): the clip slid along the timeline in the Studio, same length
    let on = Math.round(Math.max(0, b.on + sh) * fps) / fps, off = Math.round(Math.max(0, b.off + sh) * fps) / fps;
    const sOn = snapToCut(on, joins, fps), sOff = snapToCut(off, joins, fps);
    out.push({ id: b.id, on: r3(sOn.t), off: r3(sOff.t), shift: sh, snapped: sOn.snapped || sOff.snapped, layout: o.layout || (b.layout === 'split' ? 'split' : 'full'), asset: asset?.id || null, file: asset?.path || null, query: b.broll?.query || null, in: o.in ?? null, match: o.match !== false, said: b.said, ...((o.tint ?? b.broll?.tint) ? { tint: String(o.tint ?? b.broll?.tint) } : {}) });
  }
  return out;
}

/** Conform one insert to the cut: its window's length, the box (full W×H or the top half), toward the speaker's picture. */
export async function conformInsert(ins, base, W, H, fps, outFile) {
  if (!ins.file || !exists(ins.file)) throw new BeneficError(`${ins.id}: B-roll ${ins.asset || ins.query || '?'} has no file`, ins.query ? `Find a clip for "${ins.query}" (benefic fetch <job> <url> --as broll, then benefic intake) and set broll.asset in plan/beatmap.json` : 'Set broll.asset to a B-roll id from analysis/media.json.');
  const need = ins.off - ins.on, bh = ins.layout === 'split' || ins.layout === 'below' ? H / 2 : H, P = await probe(ins.file);
  const key = crypto.createHash('sha1').update(JSON.stringify([ins.file, fs.statSync(ins.file).mtimeMs, need, W, bh, fps, ins.in, ins.match, ins.applied || null, 3, ...(ins.tint ? [ins.tint, tintFilter(ins.tint)] : [])])).digest('hex').slice(0, 12);
  const meta = await readJSON(outFile + '.json');
  if (meta?.key === key && exists(outFile)) return meta;
  let pre = '', speed = 1, inPt = 0, loop = false;
  if (P.image) pre = `loop=loop=-1:size=1,setpts=N/${fps}/TB,`;
  else {
    inPt = ins.in != null ? +ins.in : Math.max(0, (P.dur - need) / 2);
    const avail = P.dur - inPt;
    if (avail < need) { speed = Math.max(0.7, avail / need); if (avail / speed < need - 0.01) loop = true; }
  }
  let eq = '';
  const stats = { speaker: null, broll: null };
  if (ins.applied) { eq = `eq=brightness=${ins.applied.brightness}:saturation=${ins.applied.saturation},`; stats.applied = ins.applied; }   // the export reuses the preview's match
  else if (ins.match) {   // pull brightness / saturation part of the way toward the speaker's picture around the insert
    stats.speaker = await lumaSat(base, ins.on, need, W, H);
    stats.broll = await lumaSat(ins.file, P.image ? 0 : inPt, P.image ? 0.25 : Math.min(need, 4), W, H);
    if (stats.speaker.y != null && stats.broll.y != null) {
      const dB = Math.max(-0.12, Math.min(0.12, ((stats.speaker.y - stats.broll.y) / 255) * 0.6));
      const sR = stats.broll.sat > 1 && stats.speaker.sat != null ? Math.max(0.75, Math.min(1.25, 1 + ((stats.speaker.sat / stats.broll.sat) - 1) * 0.5)) : 1;
      eq = `eq=brightness=${dB.toFixed(4)}:saturation=${sR.toFixed(4)},`;
      stats.applied = { brightness: +dB.toFixed(4), saturation: +sR.toFixed(4) };
    }
  }
  // a still gets a slow push 100 â†’ 106 %. BE1 low: it was a growing scale that the cover scale right after undid (a no-op); now the
  // cover is made at 2x and zoompan pushes into its centre at the output size
  const BH = Math.round(bh), nF = Math.max(1, Math.round(need * fps));
  const fit = P.image
    ? `scale=${W * 2}:${BH * 2}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W * 2}:${BH * 2},zoompan=z='1+0.06*min(on/${nF},1)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${BH}:fps=${fps},`
    : `scale=${W}:${BH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${BH},`;
  const vf = `${pre}${speed !== 1 ? `setpts=PTS/${speed.toFixed(4)},` : ''}${fit}${eq}${tintFilter(ins.tint) ? `${tintFilter(ins.tint)},` : ''}setsar=1,fps=${fps},format=yuv420p`;   // M31: the tint after the match
  await ensureDir(path.dirname(outFile)); const tmp = outFile.replace(/\.mp4$/, '.part.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...(P.image ? [] : ['-ss', inPt.toFixed(3)]), ...(loop ? ['-stream_loop', '-1'] : []), '-i', ins.file, '-an', '-vf', vf, '-t', need.toFixed(3),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-g', String(Math.round(fps)), '-pix_fmt', 'yuv420p', tmp], `B-roll ${ins.id}`);
  await renameRetry(tmp, outFile);
  const m = { key, id: ins.id, need: r3(need), speed: r3(speed), in: r3(inPt), loop, image: P.image, ...stats, ...(ins.tint ? { tint: ins.tint } : {}) };
  await writeJSON(outFile + '.json', m);
  return m;
}

/** ffmpeg graph: B-roll over the picture in its windows (full frame, or top half with the face re-framed into the bottom half). */
export function brollGraph(S, inserts, files, W, H, F) {
  for (const ins of inserts) {
    const file = files[ins.id]; if (!file) continue;
    const en = `enable='between(t,${ins.on.toFixed(4)},${(ins.off - 0.001).toFixed(4)})'`;
    S.inputs.push('-itsoffset', ins.on.toFixed(4), '-i', file); const ii = S.idx++;
    if (ins.layout === 'split') {   // the speaker's face moves into the bottom half (as a split graphic does), the B-roll fills the top
      const fc = faceCentreOf(F, ins.on, ins.off), y0 = ins.y0 ?? Math.min(0.5, Math.max(0, fc.y - 0.22));
      S.f.push(`${S.cur}split=2[bs${ii}a][bs${ii}b]`, `[bs${ii}b]crop=iw:ih/2:0:ih*${y0.toFixed(4)}[bc${ii}]`, `[bs${ii}a][bc${ii}]overlay=0:main_h/2:${en}[bm${ii}]`);
      S.cur = `[bm${ii}]`;
    } else if (ins.layout === 'below') {   // M29: the speaker's face moves into the top half, the B-roll fills the bottom
      const fc = faceCentreOf(F, ins.on, ins.off), y0 = ins.y0 ?? Math.min(0.5, Math.max(0, fc.y - 0.25));
      S.f.push(`${S.cur}split=2[bs${ii}a][bs${ii}b]`, `[bs${ii}b]crop=iw:ih/2:0:ih*${y0.toFixed(4)}[bc${ii}]`, `[bs${ii}a][bc${ii}]overlay=0:0:${en}[bm${ii}]`);
      S.cur = `[bm${ii}]`;
    }
    const half = ins.layout === 'split' || ins.layout === 'below';
    S.f.push(`[${ii}:v]scale=${W}:${half ? Math.round(H / 2) : H}:flags=lanczos,setsar=1[br${ii}]`, `${S.cur}[br${ii}]overlay=0:${ins.layout === 'below' ? Math.round(H / 2) : 0}:eof_action=pass:${en}[bo${ii}]`);
    S.cur = `[bo${ii}]`;
  }
}

// ---------- suggestions + checks ----------
/** Suggested moves for a cut: a punch-in at alternate visible jump cuts (hides them), a slow drift over long unbroken stretches. */
export function suggestMoves({ tl, fps, duration, F, busy = [], limits = MOVE_LIMITS }) {
  const V = tl?.tracks?.V1 || [], joins = (tl?.joins || []), out = [];
  const free = (a, b) => !busy.some((w) => a < w.off && w.on < b);
  const cap = Math.max(1, Math.floor((duration / 60) * limits.punchPerMin));
  let punches = 0, alt = 0;
  for (let k = 1; k < V.length && punches < cap; k++) {
    const size = joins[k - 1]?.size; if (!['visible', 'big', 'small'].includes(size)) continue;
    if (alt++ % 2) continue;   // every other jump cut: in, then out at the next one (the scale change hides both)
    const a = V[k].recIn / fps, b = Math.min(duration, (V[k + 1]?.recIn ?? V[k].recOut) / fps, a + 4.5);
    if (b - a < limits.minPunch || !free(a, b)) continue;
    const fc = faceCentreOf(F, a, b);
    out.push({ kind: 'punch', from: r3(a), to: r3(b), scale: limits.punchScale, cx: r3(fc.x), cy: r3(fc.y), why: `hides the ${size} jump cut at ${a.toFixed(2)} s` }); punches++;
  }
  for (const v of V) {   // drift on a long segment with nothing else on it
    const a = v.recIn / fps, b = v.recOut / fps;
    if (b - a < limits.driftMin || !free(a, b) || out.some((m) => m.from < b && a < m.to)) continue;
    const fc = faceCentreOf(F, a, b);
    out.push({ kind: 'drift', from: r3(a), to: r3(Math.min(b, a + 45)), scale: limits.driftTo, cx: r3(fc.x), cy: r3(fc.y), why: `${(b - a).toFixed(1)} s without a cut: a slow creep keeps it alive` });
  }
  return out.sort((p, q) => p.from - q.from);
}

/** Check the moves / inserts / hook: { errors, warnings, stats }. busy = matte windows (behind graphics, background items). */
export function checkMoves({ moves = [], inserts = [], hook = null, graphics = [], duration, joins = [], mattes = [], limits = MOVE_LIMITS }) {
  const errors = [], warnings = [];
  const sorted = [...moves].sort((a, b) => a.from - b.from);
  for (const ins of inserts) if (ins.tint && !BROLL_TINTS[ins.tint]) errors.push({ check: 'broll', msg: `${ins.id}: tint "${ins.tint}" is not one of ${Object.keys(BROLL_TINTS).join(', ')}` });   // M31
  const base = sorted.filter((m) => BASE_KINDS.includes(m.kind) || !ALL_KINDS.includes(m.kind));
  const frameS = sorted.find((m) => m.kind === 'frame')?.scale || 1;
  sorted.forEach((m, i) => {
    if (!ALL_KINDS.includes(m.kind)) errors.push({ check: 'moves', msg: `move ${i + 1}: kind "${m.kind}" is not punch, push, drift, opener, step or frame` });
    if (!(m.to > m.from)) errors.push({ check: 'moves', msg: `move ${i + 1}: "to" must be after "from"` });
    const maxS = m.kind === 'frame' ? limits.maxFrame ?? 1.5 : m.kind === 'step' ? 1.15 : limits.maxScale;
    if (!(m.scale >= 1 && m.scale <= maxS)) errors.push({ check: 'moves', msg: `move ${i + 1} (${m.from}s): scale ${m.scale} is outside 1-${maxS}` });
    if (m.scale0 != null && !(m.scale0 >= 1 && m.scale0 <= limits.maxScale)) errors.push({ check: 'moves', msg: `move ${i + 1} (${m.from}s): scale0 ${m.scale0} is outside 1-${limits.maxScale}` });
    if (m.kind === 'frame' && frameS * Math.max(1, ...base.map((b) => Math.max(b.scale, b.scale0 || 1))) > (limits.maxTotal ?? 1.5) + 1e-6) errors.push({ check: 'moves', msg: `the headroom zoom ×${m.scale} times the biggest move goes over ×${limits.maxTotal ?? 1.5}: the picture gets soft` });
    if (m.kind === 'punch' && m.to - m.from < limits.minPunch) errors.push({ check: 'moves', msg: `punch at ${m.from}s lasts ${(m.to - m.from).toFixed(2)} s: under ${limits.minPunch} s it reads as a glitch` });
    const bi = base.indexOf(m);
    if (bi > 0 && base[bi - 1].to > m.from + 1e-3) errors.push({ check: 'moves', msg: `moves at ${base[bi - 1].from}s and ${m.from}s overlap` });
    for (const w of mattes) if (m.from < w.off && w.on < m.to) errors.push({ check: 'moves', msg: `move at ${m.from}s overlaps the matte window ${w.name} (${w.on}-${w.off}s): the cut-out is computed on the un-zoomed picture` });
    if (m.kind !== 'frame') for (const ins of inserts) if (ins.layout === 'full' && m.from < ins.off && ins.on < m.to) warnings.push({ check: 'moves', msg: `move at ${m.from}s is hidden under the full-frame B-roll ${ins.id}` });
    if (m.kind === 'punch' && joins.length) { const near = (t) => joins.some((j) => Math.abs(j - t) < 0.05); if (!near(m.from)) warnings.push({ check: 'cuts', msg: `punch at ${m.from}s does not start on a cut (an emphasis word is fine; a cut hides it best)` }); }
  });
  const punches = sorted.filter((m) => m.kind === 'punch').length, perMin = duration ? punches / (duration / 60) : 0;
  if (perMin > limits.punchPerMin + 1e-6) warnings.push({ check: 'moves', msg: `${punches} punch-ins in ${(duration / 60).toFixed(1)} min = ${perMin.toFixed(1)}/min (this style's rule: ≤ ${limits.punchPerMin}/min, or it reads as nervous; presets/<style>/moves.json "punchPerMin")` });
  // B-roll share, speaker on screen, insert rate
  const fullHide = [...inserts.filter((x) => x.layout === 'full'), ...graphics.filter((g) => g.panel && g.layout === 'full')].map((x) => [x.on, x.off]).sort((a, b) => a[0] - b[0]);
  let hidden = 0, end = 0; for (const [a, b] of fullHide) { const s = Math.max(a, end); if (b > s) { hidden += b - s; end = b; } }
  const brollT = inserts.reduce((s, x) => s + (x.off - x.on), 0), speaker = duration ? 1 - hidden / duration : 1, share = duration ? brollT / duration : 0;
  if (speaker < limits.speakerMin) errors.push({ check: 'broll', msg: `speaker on screen ${(speaker * 100).toFixed(0)} % of the runtime: under ${limits.speakerMin * 100} % (fewer or shorter full-frame inserts, or split layout)` });
  if (inserts.length && (share < limits.brollMin || share > limits.brollMax)) warnings.push({ check: 'broll', msg: `B-roll ${(share * 100).toFixed(0)} % of the runtime (the usual range: ${limits.brollMin * 100}-${limits.brollMax * 100} %)` });
  const ipm = duration ? inserts.length / (duration / 60) : 0;
  if (ipm > limits.insertsPerMin) warnings.push({ check: 'broll', msg: `${inserts.length} inserts = ${ipm.toFixed(1)}/min (≤ ${limits.insertsPerMin}/min)` });
  for (const ins of inserts) if (joins.length && !joins.some((j) => Math.abs(j - ins.on) < 0.05) && !joins.some((j) => Math.abs(j - ins.off) < 0.05)) warnings.push({ check: 'cuts', msg: `B-roll ${ins.id} (${ins.on}-${ins.off}s) neither starts nor ends on a cut: it hides a jump cut best when it covers one` });
  for (const g of graphics.filter((x) => x.panel)) if (joins.length && !joins.some((j) => Math.abs(j - g.on) < 0.05)) warnings.push({ check: 'cuts', msg: `full-screen ${g.id} switches in at ${g.on}s, not on a cut` });
  // the opening: something new on screen within 1.5 s
  const opening = (hook && hook.lines?.length) || graphics.some((g) => g.on <= 1.5) || inserts.some((x) => x.on <= 1.5) || sorted.some((m) => m.from <= 1.5);
  if (!opening) warnings.push({ check: 'opening', msg: 'nothing new on screen in the first 1.5 s (a hook block, a graphic, a punch-in): the opening is where viewers leave' });
  if (hook?.lines?.length > 2) errors.push({ check: 'hook', msg: `hook has ${hook.lines.length} lines: 2 at most` });
  if (hook?.lines?.some((l) => String(l).length > 34)) warnings.push({ check: 'hook', msg: 'a hook line is over 34 characters: it wraps on a phone' });
  return { errors, warnings, stats: { punches, punchPerMin: +perMin.toFixed(2), moves: sorted.length, inserts: inserts.length, brollShare: +share.toFixed(3), speakerShare: +speaker.toFixed(3), insertsPerMin: +ipm.toFixed(2) } };
}

// ---------- M30: the camera rules engine (rebuilt from the study notes on the reel packs' camera grammar) ----------
/** Per-style camera settings: presets/<style>/moves.json through the settings layer. "rules": false (the default style) keeps
 *  the M22 suggestion (a punch at every other visible jump cut, ≤ punchPerMin). */
export const MOVES_DEFAULTS = {
  punchPerMin: MOVE_LIMITS.punchPerMin,   // CHECK above this many punch-ins a minute (a rules style raises it)
  rules: false,                           // true = the camera rules below plan the moves
  shortClip: 2, longClip: 6,              // a clip (join to join) under shortClip s: no move; up to longClip: a punch; longer: a slow push
  cycle: [0.10, 0.10, 0.15],              // the punch sizes, in turn
  push: 0.10,                             // a long clip's slow push 100 → 110 % (or a pull-out 110 → 100 % after a wide clip)
  alternate: true,                        // wide, tight, wide…: every join changes the framing
  anchor: 'eyes',                         // eyes | chin | top (M31: the head top, so the head never rises into a chart above it): the spot that stays put while the picture grows
  wordSteps: { on: true, add: 0.05, hold: 0.6, perClip: 1, perMin: 2, gap: 3 },   // +5 % on a stressed word, then back
  opener: { on: true, dur: 0.6, scale: 1.12, blur: true },   // the first 0.6 s: tight and blurred, settling to the normal frame
  headroom: { on: false, headTop: 0.2, max: 1.3, maxTotal: 1.4 },   // move the person so the head top sits at headTop (pinned zoom)
  jumps: { must: 0.5, small: 0.25 },      // jump-visibility score bands: ≥ must = MUST hide, ≥ small = small, else invisible
  punchMax: null,                         // M31: at most this many punch-ins in the whole reel (the ones on the most visible joins, spread out); null = no cap
  punchLen: null,                         // M31: a punch-in snaps back after this many s (the phrase-picture styles: under 1 s); null = to the clip's end
};
const MOVES_ABOUT = 'M30 camera settings per style (benefic help moves). "rules": false = the M22 suggestion (default); a style turns the camera rules on in presets/<style>/moves.json.';
export async function moveSettings(pDir, { preset = null } = {}) {
  const { stageSettings } = await import('./preset.mjs');
  return stageSettings('moves', { pDir, preset, defaults: MOVES_DEFAULTS, about: MOVES_ABOUT });
}
/** The limits checkMoves uses for a job: the style's punch rate (and the headroom caps). */
export async function moveLimits(pDir) {
  const S = await moveSettings(pDir).catch(() => MOVES_DEFAULTS);
  return { ...MOVE_LIMITS, punchPerMin: +S.punchPerMin || MOVE_LIMITS.punchPerMin, maxFrame: Math.max(1, S.headroom?.max || 1.3) + 0.2, maxTotal: S.headroom?.maxTotal || 1.4 };
}

const med = (a) => { if (!a.length) return null; const v = [...a].sort((p, q) => p - q); return v[v.length >> 1]; };
/** The head over [s, e] from the face boxes: { cx, eye, chin, top, w } (fractions), or null. Same constants as head.mjs. */
function headOver(F, s, e) {
  const fr = (F?.frames || []).filter((x) => x.face && x.t >= s - 0.25 && x.t <= e + 0.25);
  if (!fr.length) return null;
  const b = { x: med(fr.map((f) => f.face.x)), y: med(fr.map((f) => f.face.y)), w: med(fr.map((f) => f.face.w)), h: med(fr.map((f) => f.face.h)) };
  return { cx: b.x + b.w / 2, eye: b.y + 0.38 * b.h, chin: b.y + 1.04 * b.h, top: b.y - 0.42 * b.h, w: b.w, h: b.h };
}
function faceNear(F, t, side) {   // the face sample nearest to t on one side of a join (within 1 s)
  const fr = (F?.frames || []).filter((x) => x.face && (side < 0 ? x.t <= t - 0.02 && x.t >= t - 1 : x.t >= t + 0.02 && x.t <= t + 1));
  if (!fr.length) return null;
  const f = fr.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).face;
  return { cx: f.x + f.w / 2, cy: f.y + f.h / 2, w: f.w };
}

/** How visible each jump cut is: the face moving / changing size across the join, the picture change, the pause taken out.
 *  [{ k, t, score, level: 'invisible' | 'small' | 'must', face, pause, change }]  (k = the clip after the join). */
export function jumpScores({ tl, fps, F, bands = MOVES_DEFAULTS.jumps }) {
  const V = tl?.tracks?.V1 || [], out = [];
  for (let k = 1; k < V.length; k++) {
    const t = V[k].recIn / fps, a = faceNear(F, t, -1), b = faceNear(F, t, 1);
    const face = a && b ? Math.max(Math.abs(a.cx - b.cx) / 0.05, Math.abs(a.cy - b.cy) / 0.05, Math.abs(a.w - b.w) / ((a.w + b.w) / 2) / 0.1) : 1;
    const same = V[k].clip === V[k - 1].clip, pause = same ? Math.max(0, (V[k].srcIn - V[k - 1].srcOut) / fps) : 3;
    const change = tl.joins?.[k - 1]?.change ?? 6;
    const score = 0.5 * Math.min(1.5, face) + 0.3 * Math.min(1.5, change / 12) + 0.2 * Math.min(1, pause / 2);
    out.push({ k, t: r3(t), score: +score.toFixed(2), level: score >= bands.must ? 'must' : score >= bands.small ? 'small' : 'invisible', face: +face.toFixed(2), pause: +pause.toFixed(2), change: +(+change).toFixed(1) });
  }
  return out;
}

const NUM_WORDS = new Set(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'twenty', 'thirty', 'fifty', 'hundred', 'thousand', 'million', 'billion', 'first', 'second', 'third', 'half', 'double', 'twice']);
/** Stressed words (cut seconds): the emphasis the captions picked (spec.json), else numbers in the words. [{ s, e, text }] */
export function stressedWords(spec, words) {
  const em = (spec?.captions?.phrases || []).flatMap((p) => p.words || []).filter((w) => w.emph).map((w) => ({ s: +w.s, e: +w.e, text: w.text }));
  if (em.length) return em;
  return (words || []).filter((w) => /\d/.test(w.text) || NUM_WORDS.has(String(w.text).toLowerCase().replace(/[^a-z]/g, ''))).map((w) => ({ s: +w.start, e: +w.end, text: w.text }));
}

/** Plan the camera from the rules: { moves, jumps, frame, notes }. head = analysis/head.json (or null); level = gfx.json
 *  movesLevel (gentle / normal / lots scale the amounts and the word-step rate). busy = windows the camera keeps out of. */
export function planCamera({ tl, fps, duration, F, head = null, stressed = [], busy = [], covers = [], S = MOVES_DEFAULTS, level = 'normal', noFrame = false, passages = [], words = [] }) {
  const V = tl?.tracks?.V1 || [];
  const amt = { gentle: 0.6, normal: 1, lots: 1.3 }[level] ?? 1, rate = { gentle: 0.5, normal: 1, lots: 1.5 }[level] ?? 1;
  const free = (a, b) => !busy.some((w) => a < w.off && w.on < b);
  const moves = [], notes = [];
  // 1. the headroom fix: one pinned zoom for the whole cut
  let frame = null, Fs = 1, fox = 0.5, foy = 0;
  const hr = S.headroom || {};
  if (hr.on && head?.ok && !noFrame) {
    const top = head.headTop, chin = head.chinLow, tgt = hr.headTop ?? 0.2, max = hr.max ?? 1.3;
    fox = head.cx ?? 0.5;
    const sideFit = (s) => fox + ((head.xMin ?? fox) - fox) * s >= 0 && fox + ((head.xMax ?? fox) - fox) * s <= 1;
    let s = 1, why = '';
    if (top < tgt - 0.02) { s = Math.min(max, tgt / Math.max(0.01, top), 0.98 / Math.max(0.01, chin)); foy = 0; why = `the head top sits at ${Math.round(top * 100)} % (wanted ${Math.round(tgt * 100)} %): zoomed with the top pinned, the person moves down`; }
    else if (top > tgt + 0.04) { s = Math.min(max, (1 - tgt) / Math.max(0.01, 1 - top)); foy = 1; why = `${Math.round(top * 100)} % empty room over the head (wanted ${Math.round(tgt * 100)} %): zoomed with the bottom pinned, the person moves up`; }
    while (s > 1.02 && !sideFit(s)) s -= 0.01;
    if (s > 1.02) { Fs = +s.toFixed(3); frame = { kind: 'frame', from: 0, to: r3(duration), scale: Fs, ox: r3(fox), oy: foy, why }; moves.push(frame); }
  } else if (hr.on && noFrame) notes.push('headroom fix skipped: this cut has cut-out (matte) graphics, which need the un-zoomed picture');
  const capP = (hr.maxTotal ?? 1.4) / Fs;
  const fit = (s) => Math.min(s, capP, MOVE_LIMITS.maxScale);
  // the fixed point of a window, in the framed picture (the frame zoom moves the face first)
  const anchor = (a, b) => {
    const h = headOver(F, a, b) || { cx: head?.cx ?? 0.5, eye: head?.eyeY ?? 0.4, chin: head?.chinLow ?? 0.55 };
    const u = { x: h.cx, y: S.anchor === 'chin' ? h.chin : S.anchor === 'top' ? (h.top ?? head?.headTop ?? h.eye) : h.eye };
    return { ox: r3(Math.min(1, Math.max(0, fox + (u.x - fox) * Fs))), oy: r3(Math.min(1, Math.max(0, foy + (u.y - foy) * Fs))) };
  };
  const jumps = jumpScores({ tl, fps, F, bands: S.jumps || MOVES_DEFAULTS.jumps });
  // 2. the opener
  let t0 = 0;
  const op = S.opener || {};
  if (op.on && duration > 2) {
    const d = Math.min(op.dur ?? 0.6, (V[0] ? (V[0].recOut - V[0].recIn) / fps : 1) - 0.1);
    if (d >= 0.3 && free(0, d)) { moves.push({ kind: 'opener', from: 0, to: r3(d), scale: +fit(1 + ((op.scale ?? 1.12) - 1) * amt).toFixed(3), ...anchor(0, 1.5), blur: op.blur !== false, why: 'opener: starts tight and soft, settles to the normal frame' }); t0 = r3(d); }
  }
  // 3. the clips: punch cycle by length, A/B alternation, slow push on long ones, MUST-hide toggles
  const cyc = S.cycle?.length ? S.cycle : MOVES_DEFAULTS.cycle;
  let ci = 0, prevEnd = 1;
  const clipMoves = [];
  for (let k = 0; k < V.length; k++) {
    const a0 = V[k].recIn / fps, b0 = V[k].recOut / fps, len = b0 - a0, a = k === 0 ? Math.max(a0, t0) : a0;
    const J = k ? jumps[k - 1] : null;
    // under a full-screen graphic / B-roll / cut-out the camera stays out; a cover (full-screen graphic, B-roll) starting
    // later in the clip ends the move there (the snap back hides under it)
    let b = b0;
    if (!free(a, b0)) {
      const block = busy.filter((w) => a < w.off && w.on < b0), cov = (w) => covers.some((c) => Math.abs(c.on - w.on) < 0.05 && Math.abs(c.off - w.off) < 0.05);
      const first = Math.min(...block.map((w) => w.on));
      if (first > a + MOVE_LIMITS.minPunch && block.filter((w) => w.on <= first + 1e-3).every(cov)) b = first;
      else { prevEnd = 1; clipMoves.push(null); continue; }
    }
    let m = null;
    if (len >= S.longClip) {
      const s = +fit(1 + S.push * amt).toFixed(3);
      if (k === 0 || prevEnd > 1.001 || !S.alternate) m = { kind: 'drift', from: r3(a), to: r3(b), scale: s, why: `${len.toFixed(1)} s clip: a slow push in` };
      else m = { kind: 'drift', from: r3(a), to: r3(b), scale0: s, scale: 1, why: `${len.toFixed(1)} s clip after a wide one: a slow pull-out (the join still changes the framing)` };
    } else if (len >= S.shortClip && k > 0) {
      if (!(S.alternate && prevEnd > 1.001)) { const s = +fit(1 + cyc[ci % cyc.length] * amt).toFixed(3); ci++; m = { kind: 'punch', from: r3(a), to: r3(b), scale: s, why: `${len.toFixed(1)} s clip: punch ${Math.round((s - 1) * 100)} % (A/B: the join changes the framing)` }; }
    }
    if (!m && J?.level === 'must' && prevEnd <= 1.001 && len >= MOVE_LIMITS.minPunch && k > 0) {   // a jump that must hide, on a clip the rules leave wide
      const s = +fit(1 + cyc[0] * amt).toFixed(3); m = { kind: 'punch', from: r3(a), to: r3(b), scale: s, why: `hides a MUST-hide jump (score ${J.score}) at ${J.t} s` };
    }
    if (m) { Object.assign(m, anchor(m.from, m.to)); moves.push(m); prevEnd = b < b0 ? 1 : m.scale; }
    else prevEnd = 1;
    clipMoves.push(m);
  }
  if (Number.isInteger(S.punchMax) && S.punchMax >= 0) {   // M31: a few punch-ins only (the phrase-picture styles: 1-2 a reel), on the most visible joins
    const cand = clipMoves.map((m, k) => (m?.kind === 'punch' ? { m, k, s: jumps[k - 1]?.score ?? 0 } : null)).filter(Boolean).sort((p, q) => q.s - p.s);
    const keep = [];
    for (const c of cand) if (keep.length < S.punchMax && keep.every((x) => Math.abs(x.m.from - c.m.from) >= Math.max(8, duration / (S.punchMax + 1) / 2))) keep.push(c);
    for (const c of cand) if (!keep.includes(c)) { moves.splice(moves.indexOf(c.m), 1); clipMoves[c.k] = null; }
    if (cand.length > keep.length) notes.push(`punch-ins capped at ${S.punchMax} for this style (kept the most visible joins)`);
  }
  if (+S.punchLen > 0) for (const m of moves) if (m.kind === 'punch' && m.to - m.from > +S.punchLen) { m.to = r3(m.from + Math.max(MOVE_LIMITS.minPunch, +S.punchLen)); m.why += `, snaps back after ${S.punchLen} s`; }   // M31
  // 4. word steps: +5 % on a stressed word, then back (inside a clip, away from the joins)
  const ws = S.wordSteps || {};
  if (ws.on && stressed.length) {
    const cap = Math.max(0, Math.floor((duration / 60) * (ws.perMin ?? 2) * rate)), per = new Map(); let n = 0, last = -1e9;
    for (const w of [...stressed].sort((p, q) => p.s - q.s)) {
      if (n >= cap) break;
      const from = r3(Math.max(0, w.s - 0.04)), to = r3(from + (ws.hold ?? 0.6));
      const k = V.findIndex((v) => from >= v.recIn / fps && from < v.recOut / fps); if (k < 0) continue;
      const a = V[k].recIn / fps, b = V[k].recOut / fps;
      if (b - a < S.shortClip || from < a + 0.4 || to > b - 0.25 || from < t0 + 0.3 || from - last < (ws.gap ?? 3) || !free(from, to) || (per.get(k) || 0) >= (ws.perClip ?? 1)) continue;
      const host = clipMoves[k], base = host ? Math.max(host.scale, host.scale0 || 1) : 1;
      const add = 1 + (ws.add ?? 0.05) * amt; if (base * add * Fs > (hr.maxTotal ?? 1.4) + 1e-6 || base * add > MOVE_LIMITS.maxScale) continue;
      moves.push({ kind: 'step', from, to, scale: +add.toFixed(3), ...(host ? { ox: host.ox, oy: host.oy } : anchor(from, to)), why: `word step on "${String(w.text).replace(/[^\p{L}\p{N}%'-]/gu, '')}"` });
      per.set(k, (per.get(k) || 0) + 1); n++; last = from;
    }
  }
  moves.sort((p, q) => p.from - q.from || (p.kind === 'frame' ? -1 : 1));
  if (S.held?.on || S.slowZoom?.on) { longformCamera({ moves, jumps, V, fps, duration, passages, words, busy, covers, S, anchor, cyc, notes }); moves.sort((p, q) => p.from - q.from || (p.kind === 'frame' ? -1 : 1)); }   // M31 (minimal-youtube)
  // 5. every join: does the framing change, is it covered, or does it need B-roll / a graphic?
  const zb = (t) => { const x = zoomAt(moves.filter((m) => m.kind !== 'step'), t); return x.P ?? x.z; };
  for (const J of jumps) {
    const ch = Math.abs(zb(J.t - 0.001) - zb(J.t + 0.001));
    J.framing = +ch.toFixed(3);
    J.hidden = ch >= 0.04 ? 'framing change' : covers.some((w) => w.on <= J.t + 0.05 && w.off >= J.t - 0.05) ? 'covered' : null;
    if (J.level === 'must' && !J.hidden) J.suggest = `B-roll or a full-screen graphic over ${J.t} s (the clip there is too short to punch, ${((V[J.k].recOut - V[J.k].recIn) / fps).toFixed(1)} s)`;
  }
  return { moves, jumps, frame, notes };
}

/** `benefic moves <job> --suggest`: suggested moves (+ the hook from a child clip's clip.json) written into gfx/gfx.json.
 *  Keeps what is there unless replace. Busy windows (no moves): matte windows, full-screen graphics, B-roll beats. */
export async function movesSuggestJob(job, { replace = false } = {}) {
  const { projectDir } = await import('./project.mjs');
  const pDir = projectDir(job), tl = await readJSON(path.join(pDir, 'timeline.json'));
  if (!tl) throw new BeneficError(`"${job}" has no cut yet`, `Run: benefic cut ${job}`);
  const [n, d] = String(tl.fps).split('/').map(Number), fps = n / (d || 1);
  const duration = tl.tracks.V1.reduce((s, v) => s + (v.recOut - v.recIn), 0) / fps;
  const F = await readJSON(path.join(pDir, 'analysis', 'faces.json'));
  if (!F) throw new BeneficError('No face boxes yet (analysis/faces.json)', `Run the graphics stage once: benefic gfx ${job} (it makes them), then suggest again.`);
  const gf = path.join(pDir, 'gfx', 'gfx.json'), cfg = (await readJSON(gf)) || {};
  const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json')), timed = await readJSON(path.join(pDir, 'plan', 'beatmap.timed.json'));
  const busy = [
    ...(spec?.graphics || []).filter((g) => g.behind || g.panel).map((g) => ({ on: g.on, off: g.off })),
    ...(cfg.background || []).map((b) => ({ on: +b.from, off: +b.to })),
    ...(timed?.beats || []).filter((b) => b.treatment === 'broll').map((b) => ({ on: b.on, off: b.off })),
  ];
  const S = await moveSettings(pDir), limits = await moveLimits(pDir);
  await (await import('./looks.mjs')).lookIntoMoves(pDir, S);   // M31: a style's seeded look (plan/look.json) sets the punch level
  const LV = { off: 0, gentle: 0.5, normal: 1, lots: 2 };   // M29: the look panel's zoom level (× the style's punch rate)
  const lvl = cfg.movesLevel && LV[cfg.movesLevel] != null ? cfg.movesLevel : 'normal';
  let sug = [], cam = null;
  if (lvl !== 'off' && S.rules) {   // M30: the camera rules
    const { headMetrics } = await import('./head.mjs');
    const head = await headMetrics(job).catch(() => null);
    const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
    const covers = [
      ...(spec?.graphics || []).filter((g) => g.panel && g.layout !== 'split').map((g) => ({ on: g.on, off: g.off })),
      ...(timed?.beats || []).filter((b) => b.treatment === 'broll').map((b) => ({ on: b.on, off: b.off })),
      ...(cfg.inserts || []).map((x) => ({ on: +x.on, off: +x.off })),
    ];
    const noFrame = (spec?.graphics || []).some((g) => g.behind) || !!cfg.background?.length;
    let passages = [], relaxed = false;   // M31: loud passages for the held punch-in (analysis/energy.json); gfx.json "held": { "drop": [k] } drops one
    if (S.held?.on) { const en = await (await import('./energy.mjs')).energyJob(pDir, { minDb: S.held.minDb ?? 2.5, relaxTo: S.held.relaxTo ?? null }); passages = en.passages.filter((p) => !(cfg.held?.drop || []).includes(p.k)); relaxed = !!en.relaxed; }
    cam = planCamera({ tl, fps, duration, F, head, stressed: stressedWords(spec, words), busy, covers, S, level: lvl, noFrame, passages, words });
    if (relaxed) cam.notes.push(`no sentence is ${S.held.minDb ?? 2.5} dB over its minute (a levelled voice): passages measured at ${S.held.relaxTo} dB instead`);
    sug = cam.moves.map((m) => ({ ...m, by: 'rules' }));
    await writeJSON(path.join(pDir, 'plan', 'camera.json'), { at: new Date().toISOString(), style: (await import('./preset.mjs')).presetOf(pDir), level: lvl, frame: cam.frame, notes: cam.notes, jumps: cam.jumps });
  } else if (lvl !== 'off') sug = suggestMoves({ tl, fps, duration, F, busy, limits: { ...MOVE_LIMITS, punchPerMin: (+S.punchPerMin || MOVE_LIMITS.punchPerMin) * LV[lvl] } });
  if (lvl !== 'off' && S.facePush?.on) {   // K2: a slow push over every full-face stretch (between panel / full-screen graphics and B-roll)
    const covers = [...(spec?.graphics || []).filter((g) => g.panel).map((g) => ({ on: g.on, off: g.off })), ...(timed?.beats || []).filter((b) => b.treatment === 'broll').map((b) => ({ on: b.on, off: b.off }))];
    sug = facePushMoves({ moves: sug, covers, duration, S, F });
  }
  const out = { suggested: sug.length, kept: (cfg.moves || []).length, hook: null };
  if (replace || !cfg.moves?.length) cfg.moves = sug;
  const clip = await readJSON(path.join(pDir, 'clip.json'));
  if (!cfg.hook && clip?.hooks?.length) { cfg.hook = { lines: clip.hooks.slice(0, 2), until: 3 }; out.hook = cfg.hook; }
  await writeJSON(gf, cfg);
  const camera = cam ? { rules: true, frame: cam.frame, notes: cam.notes, jumps: cam.jumps, must: cam.jumps.filter((j) => j.level === 'must').length, unhidden: cam.jumps.filter((j) => j.suggest) } : { rules: false };
  return { job, ...out, moves: cfg.moves, file: gf, camera, check: checkMoves({ moves: cfg.moves, inserts: [], hook: cfg.hook, graphics: spec?.graphics || [], duration, joins: joinsOf(tl, fps), limits }) };
}

/** K2 (kallaway): presets/<style>/moves.json "facePush": { "on": true, "scale": 1.15, "min": 1.2 } = every full-face stretch (the time
 *  not covered by a panel / full-screen graphic or B-roll, at least "min" s) gets one slow push 1.0 → scale over its whole length
 *  (a drift, anchored on the face); other suggested moves inside it go. Pure: returns the new list. */
export function facePushMoves({ moves = [], covers = [], duration, S, F = null }) {
  const P = S.facePush || {}; if (!P.on) return moves;
  const scale = +Math.min(MOVE_LIMITS.maxScale, Math.max(1.01, +P.scale || 1.15)).toFixed(3), min = +P.min || 1.2;
  const cv = [...covers].sort((a, b) => a.on - b.on), wins = []; let t = 0;
  for (const c of cv) { if (c.on - t >= min) wins.push([t, c.on]); t = Math.max(t, c.off); }
  if (duration - t >= min) wins.push([t, duration]);
  const fixed = fixedMode(moves), keep = moves.filter((m) => m.kind === 'frame' || !wins.some(([a, b]) => m.from < b - 1e-3 && a < m.to - 1e-3));
  for (const [a, b] of wins) {
    const fc = faceCentreOf(F, a, b);
    keep.push({ kind: 'drift', from: r3(a), to: r3(b), scale0: 1, scale, cx: r3(fc.x), cy: r3(fc.y), ...(fixed ? { ox: r3(fc.x), oy: r3(fc.y) } : {}), why: `full face: slow push 100 → ${Math.round(scale * 100)} % over ${(b - a).toFixed(1)} s` });
  }
  return keep.sort((p, q) => p.from - q.from);
}

// ---------- M31: the long-form camera (minimal-youtube): held punch-ins over loud passages + the automatic slow zoom ----------
// presets/<style>/moves.json (neither key is in MOVES_DEFAULTS, so a style without them is unchanged):
//   "held":     { "on": true, "scale": 1.10, "min": 4, "max": 20, "perMin": 1, "gap": 8, "minDb": 2.5, "relaxTo": 1 }
//               a punch-in held over a loud passage (engine/lib/energy.mjs): hard in on its first word, hard out after its last,
//               4-20 s, about one a minute at most, at least 8 s apart; a MUST-hide join inside it toggles +5 % (still held)
//   "slowZoom": { "on": true, "after": 60, "from": 0.07, "to": 0.10, "full": 150 }
//               any stretch longer than "after" s with no camera event (no move, no full-screen cover) gets one slow zoom:
//               7 % over 1 min up to 10 % over 2.5 min; it ends (resets) only where the next event or cover hides it
/** Held punch-ins from passages ([{ k, first, last, s, e, delta, text }]): punch moves, strongest first within the limits. */
export function heldPunches({ passages = [], words = [], duration, busy = [], S, joins = [] }) {
  const H = S.held || {}; if (!H.on) return [];
  const min = H.min ?? 4, max = H.max ?? 20, gap = H.gap ?? 8, cap = Math.max(1, Math.round((duration / 60) * (H.perMin ?? 1)));
  const free = (a, b) => !busy.some((w) => a < w.off && w.on < b);
  // in on the first word (on the cut just before it when there is one within 0.4 s), out after the last (on the next cut within 0.8 s)
  const cand = passages.map((p) => { const nx = words[p.last + 1], jin = joins.filter((j) => j <= p.s && p.s - j <= 0.4).pop(), jout = joins.find((j) => j >= p.e && j - p.e <= 0.8 && (!nx || j <= nx.start + 0.05)); return { ...p, from: r3(jin ?? Math.max(0, p.s - 0.04)), to: r3(jout ?? Math.min(nx ? nx.start - 0.02 : duration, p.e + 0.15)) }; })
    .filter((p) => p.to - p.from >= min && p.to - p.from <= max && free(p.from, p.to)).sort((a, b) => b.delta - a.delta);
  const out = [];
  for (const p of cand) {
    if (out.length >= cap) break;
    if (out.some((q) => p.from < q.to + gap && q.from < p.to + gap)) continue;
    out.push({ kind: 'punch', from: p.from, to: p.to, scale: +(H.scale ?? 1.1).toFixed(3), held: p.k, why: `held punch-in over a loud passage (+${p.delta} dB vs its minute): "${String(p.text).slice(0, 48)}"` });
  }
  return out.sort((a, b) => a.from - b.from);
}
/** Slow zooms over camera-quiet stretches (pure): moves = the planned moves, covers = full-screen windows. */
export function slowZoomMoves({ moves = [], covers = [], duration, S, anchor = () => ({}) }) {
  const Z = S.slowZoom || {}; if (!Z.on) return [];
  const after = Z.after ?? 60, full = Math.max(after + 1, Z.full ?? 150), A = Z.from ?? 0.07, B = Z.to ?? 0.1;
  const ev = [...moves.filter((m) => m.kind !== 'frame' && m.kind !== 'step').map((m) => [m.from, m.to]), ...covers.map((c) => [c.on, c.off])].sort((p, q) => p[0] - q[0]);
  const out = []; let t = 0;
  const gapTo = (b) => { if (b - t >= after) { const amt = A + (B - A) * Math.min(1, Math.max(0, (b - t - after) / (full - after))); out.push({ kind: 'drift', from: r3(t), to: r3(b), scale0: 1, scale: +(1 + amt).toFixed(3), slow: true, ...anchor(t, b), why: `slow zoom: ${(b - t).toFixed(0)} s with no camera event (+${Math.round(amt * 1000) / 10} %)` }); } };
  for (const [a, b] of ev) { if (a > t) gapTo(a); t = Math.max(t, b); }
  if (duration > t) gapTo(duration);
  return out;
}
/** The long-form pass inside planCamera (mutates moves, adds notes). */
function longformCamera({ moves, jumps, V, fps, duration, passages, words, busy, covers, S, anchor, cyc, notes }) {
  const isBase = (m) => BASE_KINDS.includes(m.kind);
  const minP = MOVE_LIMITS.minPunch, tog = 0.05;
  // 1. held punch-ins win their window: the rules' moves inside it go
  const held = heldPunches({ passages, words, duration, busy, S, joins: V.slice(1).map((v) => r3(v.recIn / fps)) });
  for (const h of held) {
    for (let i = moves.length - 1; i >= 0; i--) if (isBase(moves[i]) && moves[i].kind !== 'opener' && moves[i].from < h.to && h.from < moves[i].to) moves.splice(i, 1);
    const an = anchor(h.from, h.to), inside = jumps.filter((j) => j.level === 'must' && j.t > h.from + minP && j.t < h.to - minP).map((j) => j.t);
    let a = h.from, up = false;   // MUST joins inside: the held punch toggles 10 % / 15 % (still one held push to the viewer)
    for (const t of [...inside, h.to]) {
      if (t < h.to && t - a < minP) continue;
      moves.push({ ...h, ...an, from: r3(a), to: r3(t), scale: +(h.scale + (up ? tog : 0)).toFixed(3), ...(a > h.from ? { why: `held punch-in continues (+5 % hides the join at ${a} s)` } : {}) });
      a = t; up = !up;
    }
  }
  if (S.held?.on && !held.length) notes.push(passages.length ? 'no loud passage fits a held punch-in (4-20 s, ≥ 8 s apart, not under a full-screen graphic)' : 'no loud passage in this cut: no held punch-in');
  // 2. the slow zoom over camera-quiet stretches
  const base = () => moves.filter(isBase);
  for (const z of slowZoomMoves({ moves: base(), covers, duration, S, anchor })) {
    moves.push(z);
    const nx = base().filter((m) => m !== z && m.from >= z.to - 1e-3).sort((p, q) => p.from - q.from)[0];   // the reset must show as a framing change or sit under a cover
    if (nx && !covers.some((c) => c.on <= z.to + 0.05 && c.off >= z.to - 0.05) && Math.abs(baseZ(nx, nx.from) - z.scale) < 0.04 && nx.kind === 'punch') nx.scale = +Math.min(MOVE_LIMITS.maxScale, z.scale + tog).toFixed(3);
  }
  // 3. MUST-hide joins the held windows left bare get a toggle on the clip after (or before) them
  const zb = (t) => { const x = zoomAt(moves.filter((m) => m.kind !== 'step'), t); return x.P ?? x.z; };
  for (const J of jumps.filter((j) => j.level === 'must')) {
    if (Math.abs(zb(J.t - 0.001) - zb(J.t + 0.001)) >= 0.04 || covers.some((w) => w.on <= J.t + 0.05 && w.off >= J.t - 0.05)) continue;
    for (const k of [J.k, J.k - 1]) {
      const a = V[k].recIn / fps, b = V[k].recOut / fps;
      if (b - a < minP || base().some((m) => m.from < b - 1e-3 && a < m.to - 1e-3) || busy.some((w) => a < w.off && w.on < b)) continue;
      moves.push({ kind: 'punch', from: r3(a), to: r3(b), scale: +(1 + cyc[0]).toFixed(3), ...anchor(a, b), why: `hides a MUST-hide jump (score ${J.score}) at ${J.t} s` });
      break;
    }
  }
}

/** Plain-words lines for the CLI: the jump scores and what hides each one. */
export function formatCamera(c) {
  if (!c?.rules) return [];
  const j = c.jumps || [], L = [`Camera rules: ${j.length} join(s): ${j.filter((x) => x.level === 'must').length} MUST hide, ${j.filter((x) => x.level === 'small').length} small, ${j.filter((x) => x.level === 'invisible').length} invisible; ${j.filter((x) => x.hidden === 'framing change').length} change the framing`];
  if (c.frame) L.push(`  headroom: ×${c.frame.scale} pinned at the ${c.frame.oy ? 'bottom' : 'top'} (${c.frame.why})`);
  for (const n of c.notes || []) L.push(`  note: ${n}`);
  for (const x of c.unhidden || []) L.push(`NEEDS A LOOK jump at ${x.t} s (score ${x.score}) is not hidden: ${x.suggest}`);
  return L;
}
