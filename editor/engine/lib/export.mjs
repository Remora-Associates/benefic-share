// M11 Export: the final MP4 from the ORIGINAL media in one pass, verified, and a DaVinci Resolve timeline (FCPXML 1.10 + OTIO).
//   benefic export <job> [--preset shorts|reels|tiktok|vertical-4k|youtube|youtube-4k] [--no-mp4] [--no-resolve] [--copy-originals]
// Why a final render: the pipeline's previews (cut / grade / graphics / mix) are built from the 540p proxies for speed. The export
// re-cuts every segment from the camera originals at the delivery size (near-lossless parts), then ONE encode applies the grade
// LUT + vignette, the graphics (alpha .movs, split-screen re-framing) and the captions exactly like the preview, with the master.
// Verified: ffprobe, a full decode, loudness of the written file, and a frame-by-frame comparison with the approved preview
// at every cut (the original-media cut must land on the same frame as the proxy cut).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, runOk, run, log, ensureDir, readJSON, writeJSON, writeFileAtomic, exists, renameRetry, pool, fmtTime } from './util.mjs';
import { loadProject, saveProject, projectDir } from './project.mjs';
import { stageSettings } from './preset.mjs';
import { pickEncoder, sdrVf } from './visuals.mjs';
import { reframeVf, keyAt } from './reframe.mjs';
import { matteWindows, computeMattes, backgroundGraph, behindGraph, presenterGraph, kallawayGraph, behindWindows, behindLayer } from './matte.mjs';
import { windowReframe, renderWindow, EASES } from './transitions.mjs';
import { vignetteAt } from '../gfx/lut-core.js';
import { finishSettings, finishRgb, finishYuv } from './finish.mjs';
import { lufs } from './sound.mjs';
import { movesFilter, conformInsert, brollGraph } from './moves.mjs';
import { slotGraph } from './slots.mjs';
import { splitGraph } from './split.mjs';   // M63
import { socialCopy } from './social.mjs';

export const PRESETS = {
  shorts: { format: '9:16', W: 1080, H: 1920, label: 'YouTube Shorts / Instagram Reels / TikTok (1080×1920)', maxSec: 180 },
  reels: { alias: 'shorts' }, tiktok: { alias: 'shorts' },
  'vertical-4k': { format: '9:16', W: 2160, H: 3840, label: 'vertical 4K (2160×3840)' },
  youtube: { format: '16:9', W: 1920, H: 1080, label: 'YouTube 1080p' },
  'youtube-4k': { format: '16:9', W: 3840, H: 2160, label: 'YouTube 4K' },
};
const CM = 'in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int';
const ROT_VF = { 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' };
const mt = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
const done = (s) => ['done', 'approved'].includes(s);

async function loadJob(job) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const plan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  if (!tl || !media) throw new BeneficError(`"${job}" has no cut yet`, `Run: benefic cut ${job}`);
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  const format = spec?.format || (await readJSON(path.join(pDir, 'plan', 'beatmap.timed.json')))?.format || (tl.height > tl.width ? '9:16' : '16:9');
  const byId = new Map(media.assets.map((a) => [a.id, a]));
  return { job, pDir, project, tl, media, plan, byId, fps, fpsStr: tl.fps, frames: tl.frames, duration: tl.frames / fps, spec, format };
}
const rotOf = (C, id) => ((Number(C.plan?.clips?.[id]?.rotate || 0) % 360) + 360) % 360;

/** What goes into the export, and whether each stage is current (the report says what was left out and why). */
function parts(C) {
  const s = C.project.stages, P = C.pDir;
  const grade = done(s.color?.status) && exists(path.join(P, 'grade', 'grade.applied.json')) ? 'grade' : null;
  const gfx = done(s.graphics?.status) && C.spec ? 'graphics' : null;
  const master = path.join(P, 'sound', 'master.wav'), voice = path.join(P, 'audio', 'voice-polished.wav');
  const sound = done(s.sound?.status) && exists(master) ? master : exists(voice) && mt(voice) >= mt(path.join(P, 'conform', 'voice.wav')) ? voice : path.join(P, 'conform', 'voice.wav');
  const warn = [], missing = [];
  for (const [k, label] of [['color', 'colour grade'], ['graphics', 'graphics'], ['sound', 'SFX & music']]) if (['stale', 'running', 'failed'].includes(s[k]?.status)) { missing.push(label); warn.push(`${label} is ${s[k].status}: ${k === 'sound' && sound !== master ? 'exported with the polished voice only' : 'left out'} (re-run it first)`); }
  if (!done(s.review?.status)) warn.push('the review stage is not approved yet');
  return { grade, gfx, sound, soundIsMaster: sound === master, warn, missing };   // audit 2026-12-03: a missing layer can't PASS
}

// ---------- 1. segments from the originals at the delivery size ----------
// K2: { sub } = the parts folder + list name (the wide plate renders beside the 9:16 parts: "wide-parts")
export async function renderParts(C, W, H, dir, { sub = 'parts' } = {}) {
  const enc = await pickEncoder();
  const venc = enc === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '12', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '10'];
  const pd = await ensureDir(path.join(dir, sub));
  const segs = C.tl.tracks.V1;
  let k = 0;
  const files = await pool(segs, 3, async (v) => {
    const a = C.byId.get(v.clip), fps = a.probe.video?.fps?.value || C.fps, n = v.srcOut - v.srcIn, rot = rotOf(C, v.clip);
    const voff = (a.probe.video?.startTime ?? 0) - (a.probe.audio?.[0]?.startTime ?? 0);   // the same clock as the cut (engine/lib/cut.mjs)
    const hold = v.hold || 0, sh = ((v.shift || 0) - hold) / fps;   // the cut's lip-sync shift + head hold, as recorded in timeline.json   // the cut's lip-sync shift (engine/lib/cut.mjs)
    const key = crypto.createHash('sha1').update(JSON.stringify([a.fingerprint || a.path, v.srcIn, n, W, H, C.fpsStr, enc, rot, 2, v.shift || 0, hold, ...(a.probe?.hdr ? ['sdr'] : []), ...(v.reframe ? [v.reframe] : [])])).digest('hex').slice(0, 16);
    // M18: the cut's reframe (timeline V1[].reframe, keys per output frame) on the original's full picture
    let sw = a.probe.video.width, shh = a.probe.video.height; if (rot % 180 === 90) [sw, shh] = [shh, sw];
    const f = path.join(pd, `${key}.mp4`);
    if (!exists(f)) {
      const tmp = f.replace(/\.mp4$/, '.part.mp4');
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', Math.max(0, voff + (v.srcIn - 0.25) / fps - sh).toFixed(6), '-i', a.path, '-map', '0:v:0', '-frames:v', String(n), '-an',
        '-vf', `${sdrVf(a.probe)}${ROT_VF[rot] || ''}${v.reframe ? `setpts=PTS-STARTPTS,${reframeVf(v.reframe, sw, shh, W, H, f.replace(/.mp4$/, '.rf.txt'), fps).replace(/flags=bicubic/g, 'flags=lanczos')}` : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,`}setsar=1,format=yuv420p,setpts=PTS-STARTPTS${hold ? `,tpad=start=${hold}:start_mode=clone` : ''}`,
        '-fps_mode', 'cfr', '-r', C.fpsStr, ...venc, '-g', String(Math.round(C.fps)), '-bf', '0', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', tmp], `export part ${v.id}`);
      await renameRetry(tmp, f);
    }
    log(`  part ${++k}/${segs.length}`);
    return f;
  });
  const keep = new Set(files.map((f) => path.basename(f)));
  for (const f of await fsp.readdir(pd)) if (!keep.has(f)) await fsp.rm(path.join(pd, f), { force: true });
  const list = path.join(dir, `${sub}.txt`);
  await writeFileAtomic(list, files.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  return { list, enc };
}

/** M19: the cut's transitions (timeline.transitions), rendered again from the originals at the delivery size. */
export async function renderTransitions(C, W, H, dir, enc, { sub = 'tx' } = {}) {
  const T = C.tl.transitions || []; if (!T.length) return [];
  const td = await ensureDir(path.join(dir, sub));
  const venc = enc === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '12', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '10'];
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
  const V1 = C.tl.tracks.V1, out = [];
  for (const t of T) {
    const side = (id, from, tag) => {
      const v = V1.find((x) => x.id === id), a = C.byId.get(v.clip), fps = a.probe.video?.fps?.value || C.fps, rot = rotOf(C, v.clip);
      const voff = (a.probe.video?.startTime ?? 0) - (a.probe.audio?.[0]?.startTime ?? 0), sh = ((v.shift || 0) - (v.hold || 0)) / fps;
      let sw = a.probe.video.width, shh = a.probe.video.height; if (rot % 180 === 90) [sw, shh] = [shh, sw];
      const rf = windowReframe(v.reframe, from - v.srcIn, t.frames);
      const vf = `${sdrVf(a.probe)}${ROT_VF[rot] || ''}${rf ? `setpts=PTS-STARTPTS,${reframeVf(rf, sw, shh, W, H, path.join(td, `${tag}.rf.txt`), fps, tag).replace(/flags=bicubic/g, 'flags=lanczos')}` : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,`}setsar=1,format=yuv420p,setpts=PTS-STARTPTS,`;
      return { inp: ['-ss', Math.max(0, voff + (from - 0.25) / fps - sh).toFixed(6), '-i', a.path], vf };
    };
    const A = V1.find((x) => x.id === t.from), B = V1.find((x) => x.id === t.to);
    const sa = side(t.from, A.srcOut - t.h1, `ta${t.join}`), sb = side(t.to, B.srcIn - t.h1, `tb${t.join}`);
    const file = await renderWindow({ inA: sa.inp, inB: sb.inp, vfA: sa.vf, vfB: sb.vf, tx: { ...t, d: t.frames, x: t.x, ease: EASES[t.ease] ? t.ease : 'inout' }, fps: C.fps, fpsStr: C.fpsStr, out: path.join(td, `join${t.join}.mp4`), venc, tags });
    out.push({ ...t, file });
  }
  return out;
}

// ---------- 2. one encode: grade → re-framing → graphics → captions, + the master ----------
async function renderFinal(C, P, preset, dir, list, enc, out) {
  const { W, H } = preset;
  const inputs = ['-f', 'concat', '-safe', '0', '-r', C.fpsStr, '-i', list];
  const f = []; let cur = '[0:v]', idx = 1;
  for (const w of await renderTransitions(C, W, H, dir, enc)) {   // M19: the cut's transitions first, so the grade covers them
    inputs.push('-itsoffset', (w.start / C.fps).toFixed(6), '-i', w.file);
    f.push(`${cur}[${idx}:v]overlay=0:0:eof_action=pass:enable='between(n,${w.start},${w.start + w.frames - 1})'[tx${idx}]`); cur = `[tx${idx}]`; idx++;
  }
  if (P.grade) {   // the same LUTs as the preview (per clip, switched at its segments) + the vignette at the delivery size
    const ap = await readJSON(path.join(C.pDir, 'grade', 'grade.applied.json'));
    const ld = await ensureDir(path.join(dir, 'luts'));
    const clips = [...new Set(C.tl.tracks.V1.map((v) => v.clip))];
    for (const c of clips) await fsp.copyFile(path.join(C.pDir, 'grade', 'luts', `${c}.cube`), path.join(ld, `${c}.cube`));
    f.push(`${cur}scale=${CM},format=rgb24${clips.length > 1 ? `,split=${clips.length}${clips.map((_, i) => `[s${i}]`).join('')}` : '[s0]'}`);
    clips.forEach((c, i) => f.push(`[s${i}]lut3d=file=luts/${c}.cube:interp=trilinear[l${i}]`));
    cur = '[l0]';
    for (let i = 1; i < clips.length; i++) {
      const segs = C.tl.tracks.V1.filter((v) => v.clip === clips[i]).map((v) => `between(t,${(v.recIn / C.fps).toFixed(4)},${(v.recOut / C.fps - 0.001).toFixed(4)})`).join('+');
      f.push(`${cur}[l${i}]overlay=0:0:enable='${segs}'[m${i}]`); cur = `[m${i}]`;
    }
    const vig = +(ap.settings.vignette || 0);
    if (vig > 0) {
      const head = Buffer.from(`P5\n${W} ${H}\n255\n`), px = Buffer.alloc(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = Math.round(255 * vignetteAt((x + 0.5) / W, (y + 0.5) / H, vig, W / H));
      await fsp.writeFile(path.join(dir, 'vignette.pgm'), Buffer.concat([head, px]));
      inputs.push('-loop', '1', '-framerate', C.fpsStr, '-i', 'vignette.pgm');
      f.push(`[${idx}:v]format=gray,format=rgb24[vm]`, `${cur}[vm]blend=all_mode=multiply:shortest=1[vg]`); cur = '[vg]'; idx++;
    }
    const fin = finishSettings(ap.settings);   // M23: the same finishing graph as the grade preview, at the delivery size
    { const S = { f, inputs, cur, idx }; await finishRgb(S, fin, W, H, C.fpsStr, dir); ({ cur, idx } = S); }
    f.push(`${cur}scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p${finishYuv(fin, W)}[gr]`); cur = '[gr]';
  }
  if (P.gfx) {   // exactly as engine/lib/gfx.mjs compositeCut, at the delivery size
    const gs = C.spec.graphics, gdir = path.join(C.pDir, 'gfx'), bgItems = C.spec.background || [];
    // M22: the same moves (face-anchored zoom) and B-roll as the preview, at the delivery size
    if (C.spec.moves?.length) { f.push(`${cur}${movesFilter(C.spec.moves, W, H, C.fps)}[mvx]`); cur = '[mvx]'; }
    const inserts = C.spec.broll || [], brollFiles = {};
    for (const ins of inserts) { const pm = await readJSON(path.join(C.pDir, ins.file + '.json')); const file = path.join(dir, 'broll', `${ins.id}.mp4`); await conformInsert({ ...ins, file: ins.src, applied: pm?.applied || null, match: !!pm?.applied }, null, W, H, C.fps, file); brollFiles[ins.id] = file; }
    // M19: mattes on this export's own picture (the parts at the delivery size), then the same graph as the preview
    // M30 piece 4: the preview used the whole-reel matte (spec.reel): here the behind windows get full-size mattes of their own
    // (an upscaled 540p matte is soft at 1080), laid on a black canvas and moved with the picture, then the same behind layer
    const rG = C.spec.reel ? gs.filter((g) => g.behind) : [], rS = C.spec.reel ? (C.spec.slots || []).filter((s) => s.z === 'behind') : [], rOn = rG.length + rS.length > 0;
    const rw = rOn ? behindWindows(rG, rS).map(([a, b], i) => ({ name: `R${i + 1}`, a: Math.round(a * C.fps), b: Math.round(b * C.fps) - 1, kind: 'behind' })).filter((w) => w.b > w.a) : [];
    const mw = [...matteWindows(gs.filter((g) => !rG.includes(g) && !g.presenter?.wide), bgItems, C.fps), ...rw];
    const mattes = mw.length ? await computeMattes(list, C.fps, mw, path.join(dir, 'matte'), { input: ['-f', 'concat', '-safe', '0'] }) : {};
    const behind = gs.filter((g) => (g.behind || (g.presenter && !g.presenter.wide)) && mattes[g.id] && !rG.includes(g));
    if (behind.length || rOn) { f.push(`${cur}split=${behind.length + 1 + (rOn ? 1 : 0)}[b00]${behind.map((g) => `[fg${g.id}]`).join('')}${rOn ? '[fgREEL]' : ''}`); cur = '[b00]'; }
    // K2 kallaway panel: the wide plate again from the camera originals, at the size the panel needs here; its mattes are the
    // preview's (made on the 960-wide proxy plate: at a 1080 delivery the panel is 940 wide, so they are not upscaled) unless the
    // panel is much wider than that (vertical 4K): then mattes of this plate (GPU)
    const kw = gs.filter((g) => g.presenter?.wide), kk = W / C.spec.W; let kwm = {}, kdims = null;
    if (kw.length) {
      const ev = (v) => Math.max(2, Math.round(v / 2) * 2), pw = Math.max(...kw.map((g) => ev(g.presenter.w * kk))), ph = ev(pw * kw[0].presenter.plate.h / kw[0].presenter.plate.w);
      const { exportPlate, wideMattes } = await import('./wide.mjs');
      log(`  wide plate for ${kw.length} panel beat(s) at ${pw}×${ph} from the originals…`);
      const plate = await exportPlate(C.pDir, pw, ph, dir);
      const prevW = C.spec.wide?.w || kw[0].presenter.plate.w, prev = Object.fromEntries(kw.map((g) => [g.id, path.join(C.pDir, 'analysis', 'matte', 'wide', `${g.id}.mkv`)]));
      if (pw <= prevW * 1.25 && kw.every((g) => exists(prev[g.id]))) { kwm = prev; kdims = { w: pw, h: ph }; }
      else kwm = await wideMattes(C.pDir, plate.file, kw, C.fps, C.tl, path.join(dir, 'matte-wide'));
      inputs.push('-i', plate.file); f.push(`[${idx}:v]split=${kw.length}${kw.map((g) => `[wp${g.id}]`).join('')}`); idx++;
    }
    if (bgItems.length) { const S = { f, inputs, cur, idx }; backgroundGraph(S, bgItems, mattes, W, H, C.fps); ({ cur, idx } = S); }
    if (inserts.length) { const S = { f, inputs, cur, idx }; brollGraph(S, inserts, brollFiles, W, H, await readJSON(path.join(C.pDir, 'analysis', 'faces.json'))); ({ cur, idx } = S); }
    if (rOn) { const S = { f, inputs, cur, idx }; await behindLayer(S, { graphics: rG, slots: rS, base: '[fgREEL]', parts: rw.map((w) => ({ file: mattes[w.name], on: w.a / C.fps })), moves: C.spec.moves || [], W, H, fps: C.fps, dur: C.duration, gfxDir: gdir, slotDir: path.join(dir, 'slots') }); ({ cur, idx } = S); }
    const fS = (C.spec.slots || []).filter((s) => !rS.includes(s));
    if (fS.length) { const S = { f, inputs, cur, idx }; await slotGraph(S, fS, W, H, C.fps, path.join(dir, 'slots')); ({ cur, idx } = S); }   // M30: picture slots, re-conformed at the delivery size
    const splits = gs.filter((g) => g.reframe);
    if (splits.length) { f.push(`${cur}split=${splits.length + 1}[b0]${splits.map((_, i) => `[r${i}]`).join('')}`); cur = '[b0]'; }
    splits.forEach((g, i) => {
      const en = `enable='between(t,${g.on},${g.off - 0.001})'`;
      if (C.format === '9:16') f.push(...splitGraph(g.reframe, `[r${i}]`, cur, `sp${i}`, en));
      else f.push(`[r${i}]crop=iw/2:ih:iw*${g.reframe.x0}:0[c${i}]`, `${cur}[c${i}]overlay=0:0:${en}[sp${i}]`);
      cur = `[sp${i}]`;
    });
    for (const g of gs.filter((x) => !rG.includes(x))) {
      inputs.push('-itsoffset', g.on.toFixed(4), '-i', path.join(gdir, `${g.id}.mov`));
      f.push(`[${idx}:v]scale=${W}:${H}:flags=lanczos[g${idx}]`, `${cur}[g${idx}]overlay=0:0:eof_action=pass:enable='between(t,${g.on},${g.off - 0.001})'[o${idx}]`);
      cur = `[o${idx}]`; idx++;
      if (g.behind && mattes[g.id]) { const S = { f, inputs, cur, idx }; behindGraph(S, g, `[fg${g.id}]`, mattes[g.id], C.fps); ({ cur, idx } = S); }
      if (g.presenter && !g.presenter.wide && mattes[g.id]) { const S = { f, inputs, cur, idx }; presenterGraph(S, g, `[fg${g.id}]`, mattes[g.id], C.fps, W / C.spec.W); ({ cur, idx } = S); }   // night-class presenter
      if (kw.includes(g) && kwm[g.id]) { const S = { f, inputs, cur, idx }; kallawayGraph(S, g, `[wp${g.id}]`, kwm[g.id], C.fps, kk, kdims); ({ cur, idx } = S); }   // K2 kallaway panel
    }
    if (C.spec.captions?.on) {
      inputs.push('-f', 'concat', '-safe', '0', '-i', path.join(gdir, 'captions', 'captions.ffconcat'));
      f.push(`[${idx}:v]scale=${W}:${H}:flags=lanczos,format=rgba[cap]`, `${cur}[cap]overlay=0:0:eof_action=pass[oc]`); cur = '[oc]'; idx++;
    }
  }
  f.push(`${cur}format=yuv420p[vout]`);
  inputs.push('-i', P.sound); const ai = idx;
  const venc = enc === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '19', '-b:v', '0', '-maxrate', '40M', '-bufsize', '80M', '-profile:v', 'high']
    : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-profile:v', 'high', '-maxrate', '40M', '-bufsize', '80M'];
  const tmp = out.replace(/\.mp4$/, '.part.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs, '-filter_complex', f.join(';'), '-map', '[vout]', '-map', `${ai}:a:0`, '-t', C.duration.toFixed(3),
    ...venc, '-pix_fmt', 'yuv420p', '-r', C.fpsStr, '-g', String(Math.round(C.fps * 2)), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', '-metadata', `title=${C.job}`, '-metadata', 'comment=Benefic', tmp], 'final render', { cwd: dir });
  await renameRetry(tmp, out);
}

// ---------- 3. verify ----------
async function grayFrames(file, w, h) {
  const ch = []; let tot = 0;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-an', '-vf', `scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], 'decode for compare', { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
  const b = Buffer.concat(ch, tot), n = Math.floor(b.length / (w * h));
  return Array.from({ length: n }, (_, i) => b.subarray(i * w * h, (i + 1) * w * h));
}
const mdiff = (a, b) => { if (!a || !b) return 255; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

async function verify(C, P, preset, out) {
  const checks = [];
  const pr = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels,pix_fmt:format=duration,bit_rate', '-of', 'json', out]);
  const j = JSON.parse(pr.stdout || '{}'), v = j.streams?.find((s) => s.codec_type === 'video'), a = j.streams?.find((s) => s.codec_type === 'audio');
  const dur = Number(j.format?.duration || 0);
  checks.push({ name: 'video stream', ok: v?.codec_name === 'h264' && v.width === preset.W && v.height === preset.H && v.r_frame_rate === C.fpsStr && v.pix_fmt === 'yuv420p', got: v ? `${v.codec_name} ${v.width}×${v.height} ${v.r_frame_rate} ${v.pix_fmt}` : 'none' });
  checks.push({ name: 'audio stream', ok: a?.codec_name === 'aac' && a.sample_rate === '48000' && a.channels === 2, got: a ? `${a.codec_name} ${a.sample_rate} Hz ${a.channels} ch` : 'none' });
  checks.push({ name: 'length', ok: Math.abs(dur - C.duration) <= 1.5 / C.fps + 0.03, got: `${dur.toFixed(3)} s (cut ${C.duration.toFixed(3)} s)` });
  const dec = await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', out, '-f', 'null', '-']);
  checks.push({ name: 'decodes cleanly', ok: dec.code === 0 && !dec.stderr.trim(), got: dec.stderr.trim() ? dec.stderr.trim().split('\n').slice(0, 2).join(' | ') : 'no errors' });
  const L = await lufs(out);
  const tgt = Number((await readJSON(path.join(C.pDir, 'sound', 'sound.applied.json')))?.settings?.master?.lufs) || -14;   // the job's own master target (a style may master to -13)
  if (P.soundIsMaster) checks.push({ name: 'loudness', ok: Math.abs(L.lufs - tgt) <= 0.5 && L.truePeak <= -1.0, got: `${L.lufs} LUFS / ${L.truePeak} dBTP (target ${tgt})` });
  if (preset.maxSec && dur > preset.maxSec) checks.push({ name: 'platform length', ok: false, got: `${dur.toFixed(0)} s is over ${preset.maxSec} s for ${preset.label}` });
  // frame by frame against the approved preview, at every cut (and overall)
  // the newest preview is the approved one (cut-mix made before the graphics would compare an old picture: measured 9.40 on M22)
  const prevF = ['cut-mix.mp4', 'cut-gfx.mp4', 'cut-graded.mp4', 'cut.mp4'].map((f) => path.join(C.pDir, 'conform', f)).filter(exists)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const [w, h] = preset.W > preset.H ? [64, 36] : [36, 64];
  const A = await grayFrames(out, w, h), B = await grayFrames(prevF, w, h);
  const offs = [];
  for (const s of C.tl.tracks.V1.slice(1)) {   // the start of each segment: which preview offset matches best?
    // M18: over the segment's first 6 frames, not one: on a speaker standing still one frame looks like the next and encoder noise
    // picked ±1 at random (measured on a lecture clip: 4 of 10 joins "off", all exact over 6 frames); an offset counts only when it
    // is clearly better than 0 (a real slip of one frame moves the whole window)
    const k = s.recIn, n = Math.max(1, Math.min(6, s.recOut - s.recIn - 2));
    const d = (o) => { let t = 0; for (let j = 0; j < n; j++) t += mdiff(A[k + j], B[k + j + o]); return t / n; };
    const d0 = d(0); let best = 0, bd = d0;
    for (const o of [-2, -1, 1, 2]) { const x = d(o); if (x < bd - Math.max(0.25, 0.15 * d0)) { bd = x; best = o; } }
    offs.push({ k, best, d0: +d0.toFixed(1) });
  }
  const off = offs.filter((o) => o.best !== 0);
  checks.push({ name: 'every cut on the same frame as the preview', ok: !off.length, got: off.length ? off.map((o) => `${fmtTime(o.k / C.fps)} off by ${o.best} frame(s)`).join(', ') : `${offs.length}/${offs.length} cuts frame-exact` });
  let tot = 0, nn = 0; for (let i = 0; i < Math.min(A.length, B.length); i += 5) { tot += mdiff(A[i], B[i]); nn++; }
  const meanD = tot / Math.max(1, nn);
  checks.push({ name: 'looks like the approved preview', ok: meanD < 8, got: `mean difference ${meanD.toFixed(2)} (0-255, ${w}×${h} grey)` });
  return { checks, dur, lufs: L, bitrate: Number(j.format?.bit_rate || 0), cuts: offs };
}

// ---------- 4. DaVinci Resolve: FCPXML 1.10 + OTIO + the media it needs ----------
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fileUrl = (p) => 'file:///' + path.resolve(p).split(path.sep).map((x, i) => (i === 0 ? x : encodeURIComponent(x))).join('/');
/** Rational seconds on a frame grid ("1234/25s"); audio-only can use the 48 kHz grid. */
function rt(sec, num, den) { const fr = Math.round(sec * num / den); return `${fr * den}/${num}s`; }
function tcFrames(tc, fps) { const m = /^(\d+):(\d+):(\d+)[:;](\d+)$/.exec(tc || ''); if (!m) return 0; return ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * Math.round(fps) + +m[4]; }

async function probeTc(file) {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream_tags=timecode:format_tags=timecode', '-of', 'json', file]);
  try { const j = JSON.parse(r.stdout); return j.format?.tags?.timecode || j.streams?.map((s) => s.tags?.timecode).find(Boolean) || null; } catch { return null; }
}
async function probeDur(file) { const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]); return Number(r.stdout.trim()) || 0; }

export async function exportResolve(job, { copyOriginals = false, captionsMov = true, social = true } = {}) {
  const C = await loadJob(job), P = parts(C);
  const out = await ensureDir(path.join(C.pDir, 'exports', `${job}-resolve`));
  const md = await ensureDir(path.join(out, 'media'));
  const [fn, fd] = C.fpsStr.split('/').map(Number);
  const T = (sec) => rt(sec, fn, fd || 1);
  const W = C.format === '9:16' ? 1080 : 1920, H = C.format === '9:16' ? 1920 : 1080;
  const copy = async (src, name) => { const d = path.join(md, name); if (!exists(d) || fs.statSync(d).size !== fs.statSync(src).size) await fsp.copyFile(src, d); return d; };
  const res = [], assets = new Map(); let rid = 1;
  const fmt = (w, h, fps) => { const k = `${w}x${h}@${fps}`; let r = res.find((x) => x.k === k); if (!r) { const [a, b] = fps.split('/').map(Number); r = { k, id: `r${rid++}`, xml: `<format id="__ID__" name="FFVideoFormat${w}x${h}p${Math.round(a / (b || 1))}" frameDuration="${(b || 1)}/${a}s" width="${w}" height="${h}" colorSpace="1-1-1 (Rec. 709)"/>` }; r.xml = r.xml.replace('__ID__', r.id); res.push(r); } return r.id; };
  const seqFmt = fmt(W, H, C.fpsStr);
  const tcf = (f) => (/^(30000|60000)\/1001$/.test(String(f?.str ?? f)) ? 'DF' : 'NDF');   // BE1 low: 29.97 / 59.94 use drop-frame timecode (Resolve, the camera)
  const asset = async (file, { video = false, audio = true, w, h, fps = C.fpsStr, tc = null, name = null, channels = 2 } = {}) => {
    if (assets.has(file)) return assets.get(file);
    const dur = await probeDur(file), id = `r${rid++}`;
    const startFr = tc ? tcFrames(tc, fn / (fd || 1)) : 0, [a, b] = fps.split('/').map(Number);
    const a0 = { id, file, name: name || path.basename(file).replace(/\.[^.]+$/, ''), dur, video, startSec: startFr * (b || 1) / a, fps, tc };
    a0.xml = `<asset id="${id}" name="${xmlEsc(a0.name)}" start="${startFr * (b || 1)}/${a}s" duration="${rt(dur, a, b || 1)}" hasVideo="${video ? 1 : 0}"${video ? ` format="${fmt(w, h, fps)}" videoSources="1"` : ''} hasAudio="${audio ? 1 : 0}"${audio ? ` audioSources="1" audioChannels="${channels}" audioRate="48000"` : ''}><media-rep kind="original-media" src="${xmlEsc(fileUrl(file))}"/></asset>`;
    assets.set(file, a0); return a0;
  };
  const notes = [];
  // V1: the A-roll from the originals (frame-exact, the camera's own timecode), camera sound kept but muted
  const spine = [];
  const reframeDev = [];
  for (const v of C.tl.tracks.V1) {
    const a = C.byId.get(v.clip);
    let src = a.path;
    if (copyOriginals) src = await copy(a.path, path.basename(a.path));
    const tc = await probeTc(a.path);
    const A = await asset(src, { video: true, audio: !!a.probe.audio?.length, w: a.probe.video.width, h: a.probe.video.height, fps: a.probe.video.fps.str, tc, name: a.name || path.basename(a.path) });
    const rot = rotOf(C, v.clip), [vw, vh] = rot % 180 ? [a.probe.video.height, a.probe.video.width] : [a.probe.video.width, a.probe.video.height];
    let scale = Math.min(W / vw, H / vh), pos = '0 0';
    if (v.reframe) {   // M18: fill the height; the crop's mean centre on this segment goes to the middle (Resolve gets a still position:
      // the moving crop is in the MP4; the report says how far it strays from this)
      scale = H / vh;
      const n = v.srcOut - v.srcIn, xs = Array.from({ length: n }, (_, k) => keyAt(v.reframe.keys, k) + v.reframe.cw / 2), mean = xs.reduce((p, x) => p + x, 0) / n;
      pos = `${(((0.5 - mean) * vw * scale) / H * 100).toFixed(4)} 0`;
      reframeDev.push({ id: v.id, px: Math.round(Math.max(...xs.map((x) => Math.abs(x - mean))) * vw * scale) });
    }
    const vf = a.probe.video.fps.value, hold = v.hold || 0, first = Math.max(0, v.srcIn - (v.shift || 0) + hold);   // first frame shown (after a held head)
    if (hold) spine.push({ v, A, offset: v.recIn / C.fps, start: A.startSec + first / vf, dur: hold / C.fps, rot, scale, pos, kids: [], markers: [], hold: true });   // the MP4 holds this frame; Resolve plays these frames (1-3 frame repeat)
    spine.push({ v, A, offset: (v.recIn + hold) / C.fps, start: A.startSec + first / vf, dur: (v.recOut - v.recIn - hold) / C.fps, rot, scale, pos, kids: [], markers: [] });
  }
  const solid = spine.filter((s) => !s.hold);   // connected clips hang off whole clips, never the short held heads
  const parentAt = (t) => solid.find((s) => t >= s.offset - 1e-6 && t < s.offset + s.dur - 1e-6) || [...solid].reverse().find((s) => s.offset <= t) || solid[0];
  const attach = (t, xml) => { const p = parentAt(t); p.kids.push({ t, xml: xml(T(p.start + (t - p.offset))) }); };
  const marker = (t, text) => { const p = parentAt(t); p.markers.push(`<marker start="${T(p.start + (t - p.offset))}" duration="${T(1 / C.fps)}" value="${xmlEsc(text)}"/>`); };
  // graphics (alpha ProRes) on V2.., one lane per overlap level; captions on the top lane
  const lanesV = [];
  const laneFor = (on, off) => { let l = lanesV.findIndex((end) => end <= on + 1e-6); if (l < 0) { lanesV.push(0); l = lanesV.length - 1; } lanesV[l] = off; return l + 1; };
  if (P.gfx) for (const g of C.spec.graphics) {
    const f = await copy(path.join(C.pDir, 'gfx', `${g.id}.mov`), `${g.id}.mov`);
    const A = await asset(f, { video: true, audio: false, w: C.spec.W, h: C.spec.H, name: `${g.id} ${g.kind || g.template}` });
    const lane = laneFor(g.on, g.off);
    attach(g.on, (off) => `<asset-clip ref="${A.id}" lane="${lane}" offset="${off}" name="${xmlEsc(A.name)}" start="0s" duration="${T(g.off - g.on)}" format="${fmt(C.spec.W, C.spec.H, C.fpsStr)}"><adjust-conform type="fit"/></asset-clip>`);
    marker(g.on, `${g.id} ${g.kind || ''} (${g.treatment})`);
    if (g.reframe) notes.push(`${g.id} (${fmtTime(g.on)}-${fmtTime(g.off)}) is a split screen: the preview moves the face into the ${C.format === '9:16' ? 'bottom' : 'left'} half (crop at ${C.format === '9:16' ? `y ${(g.reframe.y0 * 100).toFixed(0)}%` : `x ${(g.reframe.x0 * 100).toFixed(0)}%`}). In Resolve, re-frame V1 there by hand, or use the finished MP4.`);
  }
  let capFile = null;
  if (P.gfx && C.spec.captions?.on) {
    await fsp.copyFile(path.join(C.pDir, 'gfx', 'captions.srt'), path.join(out, `${job}-captions.srt`));
    if (captionsMov) {   // the styled captions as one alpha clip (the SRT is there for Resolve's subtitle track too)
      capFile = path.join(md, 'captions.mov');
      const key = mt(path.join(C.pDir, 'gfx', 'captions', 'captions.ffconcat'));
      if (!exists(capFile) || mt(capFile) < key) {
        log('  captions → one alpha clip (ProRes 4444)…');
        await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(C.pDir, 'gfx', 'captions', 'captions.ffconcat'), '-t', C.duration.toFixed(3), '-vf', `fps=${C.fpsStr},format=yuva444p10le`, '-c:v', 'prores_ks', '-profile:v', '4', '-qscale:v', '11', '-vendor', 'apl0', capFile.replace(/\.mov$/, '.part.mov')], 'captions clip');
        await renameRetry(capFile.replace(/\.mov$/, '.part.mov'), capFile);
      }
      const A = await asset(capFile, { video: true, audio: false, w: C.spec.W, h: C.spec.H, name: 'Captions' });
      const lane = lanesV.length + 1;
      attach(0, (off) => `<asset-clip ref="${A.id}" lane="${lane}" offset="${off}" name="Captions" start="0s" duration="${T(C.duration)}" format="${fmt(C.spec.W, C.spec.H, C.fpsStr)}"><adjust-conform type="fit"/></asset-clip>`);
    }
  }
  // audio: A1 = camera (muted, from V1), then the voice stem, the raw mic ranges (muted, to re-pick in Resolve), each SFX, the music stem
  const ap = await readJSON(path.join(C.pDir, 'sound', 'sound.applied.json'));
  const stems = path.join(C.pDir, 'sound', 'stems');
  let lane = -1;
  const voiceSrc = P.soundIsMaster ? path.join(stems, 'voice.wav') : P.sound;
  const VA = await asset(await copy(voiceSrc, P.soundIsMaster ? 'voice.wav' : 'voice-polished.wav'), { name: 'Voice (final)' });
  attach(0, (off) => `<asset-clip ref="${VA.id}" lane="${lane}" offset="${off}" name="Voice (final)" start="0s" duration="${T(C.duration)}" audioRole="dialogue"/>`); lane--;
  const mic = C.tl.tracks.A1 || [];
  if (mic.length && mic.some((m) => m.asset)) {
    const ml = lane;
    for (const m of mic) {
      const MA = await asset(m.media, { name: `Mic ${path.basename(m.media)}` });
      attach(m.recIn / C.fps, (off) => `<asset-clip ref="${MA.id}" lane="${ml}" offset="${off}" name="${xmlEsc(MA.name)}" start="${rt(m.srcInSec, 48000, 1)}" duration="${T((m.recOut - m.recIn) / C.fps)}" audioRole="dialogue"><adjust-volume amount="-96dB"/></asset-clip>`);
    }
    lane--;
  }
  if (P.soundIsMaster && ap) {
    const sl = lane, sfxDir = await ensureDir(path.join(md, 'sfx'));
    for (const c of ap.cues) {
      const src = path.join(ROOT, 'assets', 'sfx', c.file), dst = path.join(sfxDir, path.basename(c.file));
      if (!exists(dst)) await fsp.copyFile(src, dst);
      const SA = await asset(dst, { name: path.basename(c.file).replace(/\.[^.]+$/, '') });
      const at = Math.ceil(Math.max(0, c.start) * C.fps - 1e-6) / C.fps, skip = at - c.start;   // on a frame, the file trimmed so its hit stays on time
      attach(at, (off) => `<asset-clip ref="${SA.id}" lane="${sl}" offset="${off}" name="${xmlEsc(`${c.id} ${c.role}`)}" start="${rt(Math.max(0, skip), 48000, 1)}" duration="${rt(Math.max(1 / C.fps, c.dur - skip), 48000, 1)}" audioRole="effects"><adjust-volume amount="${(c.gainDb + ap.masterGainDb).toFixed(2)}dB"/></asset-clip>`);
    }
    lane--;
    if (exists(path.join(stems, 'music.wav'))) {
      const MU = await asset(await copy(path.join(stems, 'music.wav'), 'music.wav'), { name: 'Music (ducked)' });
      attach(0, (off) => `<asset-clip ref="${MU.id}" lane="${lane}" offset="${off}" name="Music (ducked)" start="0s" duration="${T(C.duration)}" audioRole="music"/>`); lane--;
      if (ap.music?.drop) marker(ap.music.drop.videoT, 'music drop');
    }
    await copy(path.join(stems, 'sfx.wav'), 'sfx-stem.wav');
  }
  for (const n of ((await readJSON(path.join(C.pDir, 'review', 'notes.json')))?.notes || []).filter((x) => x.status !== 'draft')) marker(Math.min(n.fix?.t ?? n.t, C.duration - 1 / C.fps), `Note ${n.id} (${n.status}): ${n.text || 'drawing'}`);
  let lut = null;
  if (P.grade) { lut = path.join(out, `${job}.cube`); await fsp.copyFile(path.join(C.pDir, 'grade', `${job}.cube`), lut); }

  // the FCPXML
  const spineXml = spine.map((s) => {
    const conform = '<adjust-conform type="none"/>';
    const tr = `<adjust-transform position="${s.pos || '0 0'}" scale="${s.scale.toFixed(6)} ${s.scale.toFixed(6)}"${s.rot ? ` rotation="${(360 - s.rot) % 360}"` : ''}/>`;
    const kids = s.kids.sort((a, b) => a.t - b.t).map((k) => `\n          ${k.xml}`).join('');
    return `        <asset-clip ref="${s.A.id}" offset="${T(s.offset)}" name="${xmlEsc(s.A.name)}" start="${T(s.start)}" duration="${T(s.dur)}" format="${fmt(s.A.video ? C.byId.get(s.v.clip).probe.video.width : W, s.A.video ? C.byId.get(s.v.clip).probe.video.height : H, s.A.fps)}" tcFormat="${tcf(s.A.fps)}">\n          ${conform}${tr}<adjust-volume amount="-96dB"/>${kids}${s.markers.map((m) => `\n          ${m}`).join('')}\n        </asset-clip>`;
  }).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<!-- Benefic ${job}: V1 camera originals (camera sound muted on A1), graphics on V2+, captions on top; voice, mic (muted), SFX, music below. -->
<fcpxml version="1.10">
  <resources>
    ${res.map((r) => r.xml).join('\n    ')}
    ${[...assets.values()].map((a) => a.xml).join('\n    ')}
  </resources>
  <library>
    <event name="Benefic ${xmlEsc(job)}">
      <project name="${xmlEsc(job)}">
        <sequence format="${seqFmt}" duration="${T(C.duration)}" tcStart="0s" tcFormat="${tcf(C.fpsStr)}" audioLayout="stereo" audioRate="48k">
          <spine>
${spineXml}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
  const fcpxml = path.join(out, `${job}.fcpxml`);
  await writeFileAtomic(fcpxml, xml);
  // OTIO (Resolve 18.5+ imports it too): the same tracks, absolute times
  const rtO = (sec, rate) => ({ OTIO_SCHEMA: 'RationalTime.1', rate, value: Math.round(sec * rate) });
  const range = (s, d, rate) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: rtO(s, rate), duration: rtO(d, rate) });
  const clip = (name, file, s, d, rate) => ({ OTIO_SCHEMA: 'Clip.2', name, source_range: range(s, d, rate), media_references: { DEFAULT_MEDIA: { OTIO_SCHEMA: 'ExternalReference.1', target_url: fileUrl(file) } }, active_media_reference_key: 'DEFAULT_MEDIA' });
  const gap = (d, rate) => ({ OTIO_SCHEMA: 'Gap.1', source_range: range(0, d, rate) });
  const track = (name, kind, items) => { const ch = []; let t = 0; for (const it of items.sort((a, b) => a.at - b.at)) { if (it.at > t + 1e-6) ch.push(gap(it.at - t, C.fps)); ch.push(it.c); t = Math.max(t, it.at + it.d); } return { OTIO_SCHEMA: 'Track.1', name, kind, children: ch }; };
  const vtracks = [track('V1 camera', 'Video', spine.map((s) => ({ at: s.offset, d: s.dur, c: clip(s.A.name, s.A.file, s.start, s.dur, C.fps) })))];
  if (P.gfx) vtracks.push(track('V2 graphics', 'Video', C.spec.graphics.map((g) => ({ at: g.on, d: g.off - g.on, c: clip(g.id, path.join(md, `${g.id}.mov`), 0, g.off - g.on, C.fps) }))));
  if (capFile) vtracks.push(track('V3 captions', 'Video', [{ at: 0, d: C.duration, c: clip('Captions', capFile, 0, C.duration, C.fps) }]));
  const atracks = [track('A voice', 'Audio', [{ at: 0, d: C.duration, c: clip('Voice', VA.file, 0, C.duration, C.fps) }])];
  if (P.soundIsMaster && ap) {
    atracks.push(track('A sfx', 'Audio', [{ at: 0, d: C.duration, c: clip('SFX stem', path.join(md, 'sfx-stem.wav'), 0, C.duration, C.fps) }]));
    if (exists(path.join(md, 'music.wav'))) atracks.push(track('A music', 'Audio', [{ at: 0, d: C.duration, c: clip('Music', path.join(md, 'music.wav'), 0, C.duration, C.fps) }]));
  }
  const otio = { OTIO_SCHEMA: 'Timeline.1', name: job, global_start_time: rtO(0, C.fps), tracks: { OTIO_SCHEMA: 'Stack.1', name: 'tracks', children: [...vtracks, ...atracks] } };
  await writeJSON(path.join(out, `${job}.otio`), otio);
  const readme = [`Benefic → DaVinci Resolve: ${job}`, '', `1. File > Import > Timeline… > ${job}.fcpxml  (if Resolve asks, let it create the clips in the media pool; media is referenced in place${copyOriginals ? ' and copied into media/' : ': the camera originals stay in the inbox'}).`,
    `   (${job}.otio is the same timeline in OpenTimelineIO, simpler: one SFX stem instead of single SFX clips.)`,
    `2. Tracks: V1 camera originals · V2+ graphics (alpha) · top: captions (alpha) · A1 camera sound (muted) · A2 final voice · ${mic.length ? 'A3 raw mic (muted, to re-pick takes) · ' : ''}SFX (one clip per sound, levels set) · music (ducked).`,
    lut ? `3. Grade: Color page, timeline node (or each V1 clip): right-click > LUTs > add ${job}.cube (copy it into Resolve's LUT folder first). The vignette is not in the LUT.` : '3. No grade was approved: grade in Resolve.',
    capFile ? `4. Captions: the styled captions are the top video track. ${job}-captions.srt is there for Resolve's subtitle track (File > Import > Subtitle).` : '4. Captions: none.',
    `5. Markers: each graphic, ${ap?.music?.drop ? 'the music drop, ' : ''}and your review notes.`,
    ...(spine.some((x) => x.hold) ? [`6. Lip sync: the V1 picture is shifted per clip (cut plan avShiftMs). At ${spine.filter((x) => x.hold).length} cut(s) the MP4 holds the first frame for 1-3 frames (the source has a cut baked in there); in Resolve those few frames play instead of holding.`] : []),
    ...notes.map((n) => `NOTE ${n}`)].join('\r\n');
  await fsp.writeFile(path.join(out, 'README.txt'), readme + '\r\n');
  if (reframeDev.length) { const w = reframeDev.reduce((m, r) => (r.px > m.px ? r : m)); notes.push(`Reframed 9:16 (M18): each V1 clip sits at its crop's mean position; the MP4 follows the speaker within the clip (moves up to ${w.px} px from the still position, on ${w.id}). Keyframe Position in Resolve if you need the movement there.`); }
  return { dir: out, fcpxml, otio: path.join(out, `${job}.otio`), lut, captions: capFile, notes, clips: { v1: spine.length, gfx: P.gfx ? C.spec.graphics.length : 0, sfx: ap && P.soundIsMaster ? ap.cues.length : 0, mic: mic.length } };
}

// ---------- the command ----------
export async function exportJob(job, { preset = null, mp4 = true, resolve = true, copyOriginals = false, captionsMov = true, social = true } = {}) {
  const t0 = Date.now();
  const C = await loadJob(job), P = parts(C);
  const E = await stageSettings('export', { pDir: C.pDir, defaults: { mp4: { '9:16': 'shorts', '16:9': 'youtube' } }, about: 'Benefic export defaults (M11): which MP4 preset each format gets. A style preset can change it; --preset wins.' });
  if (E.resolve === false) resolve = false;   // a style (or profile.json "export") that wants the MP4 only: no DaVinci timeline
  let name = preset || E.mp4?.[C.format] || (C.format === '9:16' ? 'shorts' : 'youtube');
  let pr = PRESETS[name]; if (pr?.alias) { name = pr.alias; pr = PRESETS[name]; }
  if (!pr) throw new BeneficError(`Unknown preset "${preset}"`, `Use one of: ${Object.keys(PRESETS).join(', ')}`);
  if (pr.format !== C.format) throw new BeneficError(`"${name}" is ${pr.format} but the edit is ${C.format}`, C.format === '9:16' ? 'Use --preset shorts (or vertical-4k)' : 'Use --preset youtube (or youtube-4k)');
  const dir = await ensureDir(path.join(C.pDir, 'exports'));
  const work = await ensureDir(path.join(dir, 'work'));
  log(`▶ Export "${job}": ${pr.label}${resolve ? ' + DaVinci Resolve timeline' : ''}`);
  for (const w of P.warn) log(`  ⚠ ${w}`);
  let file = null, V = null, enc = null, SC = null, ZN = null;
  if (mp4) {
    log('  1/3 cutting the originals at the delivery size…');
    const r = await renderParts(C, pr.W, pr.H, work); enc = r.enc;
    file = path.join(dir, `${job}-${name}.mp4`);
    log(`  2/3 final encode (grade${P.grade ? '' : ' off'}, graphics${P.gfx ? '' : ' off'}, ${P.soundIsMaster ? 'master' : 'voice only'})…`);
    await renderFinal(C, P, pr, work, r.list, enc, file);
    log('  3/3 verifying…');
    V = await verify(C, P, pr, file);
    if (social && E.social !== false) { log('  social copy (Instagram / TikTok upload)…'); SC = await socialCopy(file);
      try { SC.post = await (await import('./postkit.mjs')).postKit(SC.file, { job }); log(`  post kit → ${path.basename(SC.post.file)}`); } catch (e) { P.warn.push(`post kit: ${e.message}`); } }   // B13
    if (pr.H > pr.W) {   // M42: Instagram's zones on what gets uploaded (the social copy, else the MP4)
      try { const SZ = await import('./safezone.mjs'), up = SC?.file || file; ZN = await SZ.zoneSheet(job, { file: up, out: up.replace(/\.mp4$/i, '-safezone.jpg') }); log(`  Instagram safe zones: ${ZN.issues.length ? `${ZN.issues.length} in a zone` : 'clear'}`); }
      catch (e) { P.warn.push(`safe-zone sheet: ${e.message}`); }
    }
  }
  let R = null;
  if (resolve) { log('  Resolve timeline…'); R = await exportResolve(job, { copyOriginals, captionsMov }); }
  const pass = (!V || V.checks.every((c) => c.ok)) && (!SC || SC.pass) && !(ZN?.issues?.length) && !P.missing.length;   // audit: stale/failed layers left out = not a PASS
  const mb = file ? fs.statSync(file).size / 1048576 : 0;
  // M34: the RUBRIC script: its caption beside the files, and the script moves to Edited on a PASS
  let capFile = null, scr = null;
  try {
    const RB = await import('./rubric.mjs'), cap = file ? await RB.captionText(job) : null;
    if (cap) { capFile = path.join(dir, `${job}-caption.txt`); await writeFileAtomic(capFile, cap); }
    const ln = await RB.scriptFor(job);
    if (ln && pass && file) scr = { id: ln.id, ...(await RB.setStage([ln.id], 'edited')) };
  } catch (e) { P.warn.push(`RUBRIC Scripts: ${e.message}`); }
  const md = [`# Export: ${job}`, '',
    capFile ? `Caption: \`exports/${path.basename(capFile)}\` (from the RUBRIC script)${scr ? ` · script ${scr.id} ${scr.ids.length ? `→ Edited (${scr.via})` : `left at ${scr.skipped[0]?.was || 'its stage'}`}` : ''}` : null, file ? `**${pass ? 'PASS' : 'NEEDS A LOOK'}** · ${pr.label} · \`exports/${path.basename(file)}\` · ${mb.toFixed(1)} MB · ${(V.bitrate / 1e6).toFixed(1)} Mb/s · encoder ${enc}` : '_(no MP4 this time)_', '',
    SC ? `Social copy: **${SC.pass ? 'PASS' : 'NEEDS A LOOK'}** · \`exports/${path.basename(SC.file)}\` · ${SC.info.mb.toFixed(1)} MB · ${SC.info.width}×${SC.info.height} · ${SC.info.fps} fps constant · H.264 RF ${SC.crf} · AAC 160k stereo · web optimized` : null,
    ...(SC ? SC.checks.filter((c) => !c.ok).map((c) => `CHECK social copy: ${c.name} (${c.got})`) : []), SC ? '' : null,
    SC?.post ? `Post kit (B13): \`exports/${path.basename(SC.post.file)}\` (caption draft from the ${SC.post.caption}, cover at ${SC.post.coverAt} s${SC.post.cover ? ` → \`exports/${path.basename(SC.post.cover)}\`` : ''}, posting checklist)` : null,
    ZN?.sheet ? `Instagram safe zones: **${ZN.issues.length ? `FAIL (${ZN.issues.length})` : 'PASS'}** · sheet \`exports/${path.basename(ZN.sheet)}\` (the app's top bar, bottom caption + buttons and right-hand buttons in red)` : null, ...(ZN?.issues || []).map((x) => `FAIL safe zone ${x.t.toFixed(1)} s: ${x.msg}`), ZN?.sheet ? '' : null,
    ...P.warn.map((w) => `CHECK ${w}`), P.warn.length ? '' : null,
    V ? '| Check | Result |' : null, V ? '|---|---|' : null, ...(V ? V.checks.map((c) => `| ${c.ok ? '✔' : '✖'} ${c.name} | ${c.got} |`) : []), '',
    `In it: camera originals cut at ${pr.W}×${pr.H} (near-lossless parts) → ${P.grade ? 'grade LUT + vignette → ' : ''}${P.gfx ? 'graphics + captions → ' : ''}one H.264 encode, ${P.soundIsMaster ? 'the -14 LUFS master' : 'the polished voice (no SFX/music yet)'}.`,
    R ? `\nResolve: \`exports/${job}-resolve/\`: \`${job}.fcpxml\` (FCPXML 1.10) + \`${job}.otio\`, media/, ${R.lut ? `${job}.cube, ` : ''}README.txt. V1 ${R.clips.v1} camera clips, ${R.clips.gfx} graphics, ${R.captions ? 'captions clip, ' : ''}${R.clips.sfx} SFX clips${R.clips.mic ? `, ${R.clips.mic} mic clips (muted)` : ''}.` : null,
    ...(R?.notes || []).map((n) => `NOTE ${n}`)].filter((x) => x != null);
  await writeFileAtomic(path.join(C.pDir, 'export-report.md'), md.join('\n') + '\n');
  const project = await loadProject(job);
  const prevEx = project.stages.export;
  if (!file && prevEx?.status === 'stale') {   // BE1 #15: a Resolve-only run doesn't refresh the old MP4, so the stage stays stale
    project.stages.export = { ...prevEx, at: new Date().toISOString(), note: `${R ? 'Resolve timeline redone; ' : ''}the MP4 is still out of date (${prevEx.note || 'stale'}): export again without --no-mp4` };
    await saveProject(project);
    log('⚠ Export: Resolve timeline only; the MP4 is still stale → export-report.md');
    return { job, pass: false, stale: true, preset: name, file, social: SC, safezone: null, caption: capFile, script: scr, checks: [], warnings: P.warn, resolve: R, report: path.join(C.pDir, 'export-report.md') };
  }
  project.stages.export = { status: pass ? 'done' : 'running', at: new Date().toISOString(), note: `${file ? `${name} ${pass ? 'verified' : 'needs a look'}` : 'no mp4'}${R ? ' + Resolve timeline' : ''}` };
  await saveProject(project);
  log(`${pass ? '✔' : '⚠'} Export ${pass ? 'PASS' : 'NEEDS A LOOK'} in ${((Date.now() - t0) / 1000).toFixed(0)} s → export-report.md`);
  return { job, pass, preset: name, file, social: SC, safezone: ZN ? { sheet: ZN.sheet, issues: ZN.issues } : null, caption: capFile, script: scr, checks: V?.checks || [], warnings: P.warn, resolve: R, report: path.join(C.pDir, 'export-report.md') };
}

// ---------- 5. the real round trip: Resolve imports the FCPXML (one click on its Scripts menu), we compare ----------
// Free Resolve can't be driven from outside (external scripting is Studio-only), but it runs scripts from Workspace > Scripts.
const RESOLVE_SCRIPTS = path.join(process.env.APPDATA || '', 'Blackmagic Design', 'DaVinci Resolve', 'Support', 'Fusion', 'Scripts', 'Utility');
export async function installResolveCheck(job) {
  const C = await loadJob(job);
  const out = path.join(C.pDir, 'exports', `${job}-resolve`);
  if (!exists(path.join(out, `${job}.fcpxml`))) throw new BeneficError('No Resolve timeline exported yet', `Run: benefic export ${job}`);
  const cfg = path.join(ROOT, '.cache', 'resolve-check.json');
  await writeJSON(cfg, { job, fcpxml: path.join(out, `${job}.fcpxml`), out, at: new Date().toISOString() });
  for (const f of ['resolve-report.json', 'resolve-render.mp4']) await fsp.rm(path.join(out, f), { force: true });
  await ensureDir(RESOLVE_SCRIPTS);   // (a 5 KB script has to live where Resolve looks for it)
  const lua = (await fsp.readFile(path.join(ROOT, 'engine', 'resolve', 'Benefic Check Import.lua'), 'utf8')).replace('__CONFIG__', cfg);
  const dst = path.join(RESOLVE_SCRIPTS, 'Benefic Check Import.lua');
  await fsp.writeFile(dst, lua);
  return { script: dst, config: cfg, report: path.join(out, 'resolve-report.json') };
}

export async function resolveCheck(job) {
  const C = await loadJob(job);
  const out = path.join(C.pDir, 'exports', `${job}-resolve`);
  const R = await readJSON(path.join(out, 'resolve-report.json'));
  if (!R) throw new BeneficError('No Resolve report yet', 'In Resolve: Workspace > Scripts > Benefic Check Import (after benefic export <job> --resolve-check)');
  const checks = [];
  checks.push({ name: 'Resolve imported the FCPXML', ok: !!R.ok, got: R.ok ? `project "${R.project}", timeline "${R.timeline}"` : R.error });
  if (!R.ok) return { job, pass: false, checks };
  const len = R.endFrame - R.startFrame;
  checks.push({ name: 'timeline length and format', ok: len === C.frames && Number(R.width) === (C.format === '9:16' ? 1080 : 1920) && Math.abs(Number(R.fps) - C.fps) < 0.01, got: `${len} frames (cut ${C.frames}), ${R.width}×${R.height} @ ${R.fps}` });
  const vt = R.tracks.filter((t) => t.kind === 'video'), at = R.tracks.filter((t) => t.kind === 'audio');
  const v1 = vt[0]?.items || [], V1 = C.tl.tracks.V1;
  const offs = V1.map((v, i) => { const it = v1[i]; return it ? { s: it.start - R.startFrame - v.recIn, e: it.end - R.startFrame - v.recOut, file: it.file } : null; });
  const badV = offs.filter((o) => !o || o.s !== 0 || o.e !== 0);
  checks.push({ name: 'V1: every camera clip at its frame', ok: v1.length === V1.length && !badV.length, got: `${v1.length}/${V1.length} clips${badV.length ? `, ${badV.length} off (first: ${JSON.stringify(badV[0])})` : ', all frame-exact'}` });
  checks.push({ name: 'V1 links to the camera originals', ok: v1.length > 0 && v1.every((it) => /\.(mp4|mov|mxf)$/i.test(it.file) && !/proxies/i.test(it.file)), got: v1[0]?.file || '-' });
  const spec = C.spec, gItems = vt.slice(1).flatMap((t) => t.items).filter((it) => /^B\d+/.test(it.name));
  const badG = (spec?.graphics || []).filter((g) => { const it = gItems.find((x) => x.name.startsWith(g.id)); return !it || it.start - R.startFrame !== Math.round(g.on * C.fps) || it.end - R.startFrame !== Math.round(g.off * C.fps); });
  checks.push({ name: 'graphics on their frames (V2+)', ok: !badG.length, got: badG.length ? `off: ${badG.map((g) => g.id).join(', ')}` : `${gItems.length} graphics` });
  const capT = vt.findIndex((t) => t.items.some((it) => /caption/i.test(it.name)));
  if (spec?.captions?.on) checks.push({ name: 'captions clip on top', ok: capT >= 0, got: capT >= 0 ? `track V${capT + 1}` : 'missing' });
  const ap = await readJSON(path.join(C.pDir, 'sound', 'sound.applied.json'));
  const sfxN = at.reduce((a, t) => a + t.items.filter((it) => /^S\d+ /.test(it.name)).length, 0);
  checks.push({ name: 'audio tracks: camera, voice, mic, SFX, music', ok: at.length >= 4 && (!ap || sfxN === ap.cues.length), got: `${at.length} audio tracks with ${at.map((t) => t.items.length).join(' / ')} clips; ${sfxN} SFX` });
  // the picture: Resolve's own render vs the MP4 at every cut (the same shot on each side of the cut)
  const rr = path.join(out, 'resolve-render.mp4');
  if (R.rendered && exists(rr)) {
    const [w, h] = C.format === '9:16' ? [36, 64] : [64, 36];
    const A = await grayFrames(rr, w, h), B = await grayFrames(path.join(C.pDir, 'exports', `${job}-${C.format === '9:16' ? 'shorts' : 'youtube'}.mp4`), w, h);
    const under = (t) => (spec?.graphics || []).some((g) => t >= g.on - 0.3 && t <= g.off + 0.3);
    let n = 0, ok = 0; const bad = [];
    for (const v of V1.slice(1)) {
      const k = v.recIn; if (under(k / C.fps) || !A[k] || !B[k - 1]) continue;
      if (mdiff(B[k], B[k - 1]) < 4) continue;
      n++;
      const same = mdiff(A[k], B[k]) < mdiff(A[k], B[k - 1]) && mdiff(A[k - 1], B[k - 1]) < mdiff(A[k - 1], B[k]);
      if (same) ok++; else bad.push(fmtTime(k / C.fps));
    }
    checks.push({ name: "Resolve's render matches the MP4 at every cut", ok: n >= 3 && ok === n, got: `${ok}/${n} cuts${bad.length ? `; off at ${bad.join(', ')}` : ''} (${A.length} frames rendered)` });
  } else checks.push({ name: "Resolve's render", ok: false, got: 'not rendered' });
  const pass = checks.every((c) => c.ok);
  await writeJSON(path.join(out, 'resolve-check.json'), { at: new Date().toISOString(), pass, checks });
  return { job, pass, checks };
}
