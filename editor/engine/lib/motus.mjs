// M20 Motus styles: the 7 motus style packs (engine/vendor/motus, MIT, v0.5.1) driven from a Benefic job.
// Benefic does what it does better on this machine (the cut, the polished voice, Windows matte + face framing from the
// camera originals); the vendored motus engine does the rest exactly as upstream (plan validation, stills, the Studio scene
// grid with A/B/C + lock, the frame-exact render with the style's own SFX and bed, -14 LUFS).
//   benefic motus <job> --style <id> [--no-matte] [--force]   prepare projects/<job>/motus/ (a motus project)
//   benefic motus <job> validate | stills [...] | studio [...] | wait | ack [...] | render [...]   (the motus engine, unchanged)
//   benefic capture <job> <url> --name x [--find "text"] ...     page capture into the job's motus assets/
//   benefic logo <job> <brand> [--domain d] ...                   a brand mark into motus assets/logos/
// What the bridge writes (the files motus's own conform/ingest would write; see vendor/motus/docs/ARCHITECTURE.md):
//   project.json (stages ingest + conform done, mode "locked": Benefic's cut is the picture lock)
//   conform/footage.mp4 1080x1920 from the originals (9:16 crop that follows the face for wider sources: M18 reframe)
//   conform/matte.mp4 (BiRefNet, M19)  conform/wide.mp4 + wide-matte.mp4 (whole frame, styles with footage.wide)
//   conform/packed.mp4 (preview proxy)  conform/voice.wav (the polished voice)  conform/words.json  conform/timeline.json
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, FFPROBE, STORAGE_ENV, BeneficError, run, runOk, readJSON, writeJSON, ensureDir, exists, log, checkJobName } from './util.mjs';
import { _internals as CUT } from './cut.mjs';
import { computeMattes } from './matte.mjs';
import { py } from './precision.mjs';

export const MOTUS = path.join(ROOT, 'engine', 'vendor', 'motus');
export const MOTUS_STYLES = path.join(MOTUS, 'styles');
const OUT_W = 1080, OUT_H = 1920, WIDE_H = OUT_H / 2, WIDE_MAX_W = 1706;
const even = (v) => Math.round(v / 2) * 2;
// BE1 #42: job and style names are checked before they become paths (a "..\" name could write or delete outside the job)
const projectDir = (job) => path.join(ROOT, 'projects', checkJobName(job));
const checkStyle = (s) => { if (!/^[a-z0-9][a-z0-9_-]{0,60}$/i.test(String(s))) throw new BeneficError(`Bad motus style "${s}"`, 'A style is a plain id, e.g. ribbon-depth (benefic motus --list)'); return String(s); };
export const motusDir = (job, style) => path.join(projectDir(job), `motus-${checkStyle(style)}`);
/** The style of a job's motus project: given, or the only motus-* folder, or the first motus engine in edit.json. */
export async function resolveStyle(job, style) {
  if (style && style !== true) return checkStyle(String(style).replace(/^motus:/, ''));
  let dirs = []; try { dirs = fs.readdirSync(projectDir(job)).filter((d) => d.startsWith('motus-') && exists(path.join(projectDir(job), d, 'project.json'))).map((d) => d.slice(6)); } catch { /* none */ }
  if (dirs.length === 1) return dirs[0];
  const eng = ((await readJSON(path.join(projectDir(job), 'edit.json'))) || {}).engines || [];
  const m = eng.filter((e) => e.startsWith('motus:')).map((e) => e.slice(6));
  if (m.length === 1) return m[0];
  throw new BeneficError(dirs.length ? `"${job}" has several motus styles (${dirs.join(', ')})` : `"${job}" has no motus project`, dirs.length ? '--style <id>' : `benefic motus ${job} --style <id>`);
}
const vendorLib = (f) => import(pathToFileURL(path.join(MOTUS, 'engine', 'lib', f)).href);

/** Environment for every motus process: Benefic's ffmpeg on PATH, temp/caches on Z:, the vendored styles. */
export function motusEnv() {
  const env = { ...process.env, ...STORAGE_ENV, MOTUS_STYLES };
  const dirOf = (p) => (path.isAbsolute(p) ? path.dirname(p) : null);
  const extra = [dirOf(FFMPEG), dirOf(FFPROBE)].filter(Boolean);
  if (extra.length) env.PATH = [...new Set(extra)].join(path.delimiter) + path.delimiter + (process.env.PATH || process.env.Path || '');
  return env;
}

/** Run the vendored motus CLI (output streams through unless `capture`). */
export function motusCli(args, { capture = false } = {}) {
  const bin = path.join(MOTUS, 'engine', 'bin', 'motus.mjs');
  if (capture) return run(process.execPath, [bin, ...args], { env: motusEnv() });
  return new Promise(async (resolve) => {
    const { spawn } = await import('node:child_process');
    const p = spawn(process.execPath, [bin, ...args], { env: motusEnv(), stdio: 'inherit', windowsHide: true });
    p.on('exit', (code) => resolve({ code }));
  });
}

/** The installed style packs (id, name, version, best for, needs). */
export async function motusStyles() {
  const out = [];
  for (const d of await fsp.readdir(MOTUS_STYLES, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('_')) continue;
    const m = await readJSON(path.join(MOTUS_STYLES, d.name, 'style.json'));
    if (!m) continue;
    out.push({ id: m.id, name: m.name, version: m.version, summary: m.summary || m.description || '', bestFor: m.bestFor || '', wide: !!m.footage?.wide,
      layouts: Object.keys(m.layouts || {}).length, elements: Object.keys(m.elements || {}).length, guide: path.join(MOTUS_STYLES, d.name, 'STYLE.md') });
  }
  return out;
}

async function probeV(file) {
  const r = await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,nb_read_packets,r_frame_rate', '-of', 'json', file]);
  const s = JSON.parse(r.stdout).streams[0];
  return { w: s.width, h: s.height, frames: Number(s.nb_read_packets), rate: s.r_frame_rate };
}

/** Face framing of a video (YuNet every few frames) + head top from a matte: medians, in that video's pixels. */
async function framingOf(video, dir, name, fps, frames, { matte = null } = {}) {
  const spec = path.join(dir, `${name}.faces-in.json`), outF = path.join(dir, `${name}.faces.json`);
  if (!exists(outF)) {
    await writeJSON(spec, { fps, ranges: [[0, frames - 1]], step: Math.max(1, Math.round(fps / 2)) });
    await py(['facescan.py', video, spec, outF, FFMPEG], 'face scan');
  }
  const F = await readJSON(outF);
  const fr = (F.frames || []).filter((f) => f.face && f.box);
  if (fr.length < 3) return null;
  const med = (a) => { const s = a.filter((x) => Number.isFinite(x)).sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const W = F.w, H = F.h;
  const bx = (k) => med(fr.map((f) => f.box[k]));
  const x = bx(0), y = bx(1), w = bx(2), h = bx(3);
  const cx = (x + w / 2) * W, faceW = w * W, faceH = h * H;
  let headTopY = (y - 0.22 * h) * H;
  if (matte) {   // the first matte row over the face column (hair included), at a few frames where a face was found
    const { matteFrame } = await import('./matte.mjs');
    const tops = [];
    for (const f of fr.filter((_, i) => i % Math.max(1, Math.floor(fr.length / 7)) === 0).slice(0, 7)) {
      const a = await matteFrame(matte, f.n, W, H).catch(() => null); if (!a) continue;
      const c0 = Math.round((f.box[0] + f.box[2] * 0.3) * W), c1 = Math.round((f.box[0] + f.box[2] * 0.7) * W);
      for (let yy = 0; yy < H; yy++) { let on = 0; for (let xx = c0; xx < c1; xx++) if (a[yy * W + xx] > 127) on++; if (on > (c1 - c0) * 0.3) { tops.push(yy); break; } }
    }
    if (tops.length) headTopY = med(tops);
  }
  return { eyeX: Math.round(cx), eyeY: Math.round((y + 0.40 * h) * H), faceW: Math.round(faceW), faceH: Math.round(faceH), eyeDist: Math.round(faceW * 0.42),
    headTopY: Math.round(headTopY), chinY: Math.round((y + h) * H), headW: Math.round(faceW * 1.18), found: fr.length, of: (F.frames || []).length };
}

/** A gray FFV1 matte (full range) → the tv-range H.264 matte motus packs (it converts back to full range itself). */
async function matteMp4(mkv, out, rate, W, H) {
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', mkv, '-vf', `scale=${W}:${H}:flags=bicubic:in_range=pc:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-g', '12', '-r', rate, '-an', out], 'matte for motus');
}

/**
 * Prepare (or refresh) projects/<job>/motus/ for a motus style. Cached: re-running only redoes what the cut or the style changed.
 */
export async function motusPrep(job, { style, matte = true, force = false } = {}) {
  checkJobName(job);
  const styles = await motusStyles();
  style = await resolveStyle(job, style).catch(() => null);
  const S = styles.find((s) => s.id === style);
  if (!S) throw new BeneficError(style ? `No motus style "${style}"` : 'Which motus style?', `--style ${styles.map((s) => s.id).join(' | ')}`);
  const manifest = await readJSON(path.join(MOTUS_STYLES, S.id, 'style.json'));
  const pDir = projectDir(job), mDir = motusDir(job, S.id);
  const prev = await readJSON(path.join(mDir, 'project.json'));

  const J = await CUT.loadJob(job);
  const plan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const words = await readJSON(path.join(pDir, 'conform', 'words.json'));
  if (!plan || !tl || !words) throw new BeneficError(`"${job}" has no rendered cut yet`, `Run: benefic cut ${job}`);
  const det = (await readJSON(path.join(pDir, 'analysis', 'cut-detect.json'))) || {};
  for (const d of ['analysis', 'plan', 'conform', 'assets', 'review', 'renders', 'work']) await ensureDir(path.join(mDir, d));
  const C = path.join(mDir, 'conform'), work = path.join(mDir, 'work');
  const fpsR = String(tl.fps).split('/').map(Number), rate = `${fpsR[0]}/${fpsR[1] || 1}`, fps = fpsR[0] / (fpsR[1] || 1);
  const cutKey = crypto.createHash('sha1').update(JSON.stringify([tl.tracks?.V1?.map((v) => [v.clip, v.srcIn, v.srcOut, v.shift || 0]), plan.clips, plan.reframe, plan.transitions, 2])).digest('hex').slice(0, 12);
  const first = J.clips.get(tl.tracks.V1[0].clip);
  let sw = first.asset.probe.video.width, sh = first.asset.probe.video.height;
  if (CUT.rotOf(plan, first.id) % 180 === 90) [sw, sh] = [sh, sw];
  const landscape = sw / sh >= 1;
  const steps = [];

  // ---- footage: 1080x1920 from the camera originals, in cut time (the M18 face-following crop for a wider source)
  const footage = path.join(C, 'footage.mp4');
  const meta = (await readJSON(path.join(C, 'bridge.json'))) || {};
  // M20: another style of the same job with the same cut already made the footage / matte / wide view: hard-link them (no second
  // 25-minute matte, no extra disk) instead of rendering again. Only files whose keys match are taken.
  if (!force && meta.cutKey !== cutKey) {
    const sibs = (await fsp.readdir(pDir, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && d.name.startsWith('motus-') && d.name !== path.basename(mDir));
    for (const d of sibs) {
      const SC = path.join(pDir, d.name, 'conform'), sm = await readJSON(path.join(SC, 'bridge.json'));
      if (sm?.cutKey !== cutKey || !exists(path.join(SC, 'footage.mp4'))) continue;
      const link = async (f) => { const a = path.join(SC, f), b = path.join(C, f); if (!exists(a)) return false; await fsp.rm(b, { force: true }); try { await fsp.link(a, b); } catch { await fsp.copyFile(a, b); } return true; };
      await link('footage.mp4'); Object.assign(meta, { cutKey, crop: sm.crop, matteKey: null, wideKey: null });
      if (sm.wideKey === cutKey && (await link('wide.mp4'))) meta.wideKey = cutKey;
      if (sm.matteKey && (await link('matte.mp4'))) { meta.matteKey = sm.matteKey; if (exists(path.join(SC, 'wide-matte.mp4'))) await link('wide-matte.mp4'); }
      log(`  motus: footage${meta.matteKey ? ' + matte' : ''}${meta.wideKey ? ' + wide view' : ''} shared from ${d.name} (same cut)`); steps.push(`shared:${d.name}`);
      break;
    }
  }
  if (force || meta.cutKey !== cutKey || !exists(footage)) {
    log(`  motus footage 1080x1920 from the originals${landscape ? ' (9:16 crop following the face)' : ''}…`);
    const p9 = landscape ? { ...plan, format: '9:16', reframe: plan.reframe || { mode: 'face' } } : { ...plan };
    const R = CUT.resolvePlan(p9, J, det);
    const V = await CUT.renderVideo(R, J, await ensureDir(path.join(work, 'full')), { full: true, plan: p9 });
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', V.video, '-an', '-vf', `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${OUT_W}:${OUT_H},setsar=1,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
      '-fps_mode', 'cfr', '-r', rate, '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-g', '12', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', footage], 'motus footage');
    // the crop's mean position in the source (for the wide view's window)
    meta.crop = R.reframed?.length ? (() => { const xs = []; for (const s of R.reframed) for (const k of s.keys || []) xs.push(k[1]); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0.5; })() : 0.5;
    meta.cutKey = cutKey; meta.matteKey = null; meta.wideKey = null; steps.push('footage');
  }
  const pf = await probeV(footage);
  const frames = pf.frames;

  // ---- wide view: the whole source frame at half the output height (styles that frame a panel from a horizontal shot)
  const wantWide = !!manifest.footage?.wide && landscape;
  const wideFile = path.join(C, 'wide.mp4'), wideMatte = path.join(C, 'wide-matte.mp4');
  let band = null;
  if (wantWide) {
    const s = WIDE_H / sh, scaledW = even(sw * s), width = Math.min(scaledW, WIDE_MAX_W), offX = even((scaledW - width) / 2);
    band = { width, height: WIDE_H, scaledW, offX };
    if (force || meta.wideKey !== cutKey || !exists(wideFile)) {
      log('  motus wide view…');
      const pW = { ...plan }; delete pW.format; delete pW.reframe;
      const R = CUT.resolvePlan(pW, J, det);
      const V = await CUT.renderVideo(R, J, await ensureDir(path.join(work, 'wide')), { full: true, plan: pW });
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', V.video, '-an', '-vf', `scale=${scaledW}:${WIDE_H}:flags=lanczos,crop=${width}:${WIDE_H}:${offX}:0,setsar=1,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
        '-fps_mode', 'cfr', '-r', rate, '-frames:v', String(frames), '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-g', '12', '-pix_fmt', 'yuv420p', wideFile], 'motus wide view');
      meta.wideKey = cutKey; meta.matteKey = null; steps.push('wide');
    }
  } else for (const f of [wideFile, wideMatte]) await fsp.rm(f, { force: true });

  // ---- person matte (BiRefNet on the GPU, temporal filter reset at every cut): footage + wide view
  const matteFile = path.join(C, 'matte.mp4');
  const shots = (tl.tracks.V1 || []).map((v) => v.recIn).filter((n) => n > 0);
  let hasMatte = false;
  if (matte) {
    const mk = JSON.stringify([cutKey, wantWide]);
    if (force || meta.matteKey !== mk || !exists(matteFile) || (wantWide && !exists(wideMatte))) {
      const md = await ensureDir(path.join(work, 'matte'));
      const m = await computeMattes(footage, fps, [{ name: 'footage', a: 0, b: frames - 1 }], md, { shots });
      await matteMp4(m.footage, matteFile, rate, OUT_W, OUT_H);
      if (wantWide) { const w = await computeMattes(wideFile, fps, [{ name: 'wide', a: 0, b: frames - 1 }], md, { shots }); await matteMp4(w.wide, wideMatte, rate, band.width, band.height); }
      meta.matteKey = mk; steps.push('matte');
    }
    hasMatte = exists(matteFile) && (await probeV(matteFile)).frames === frames && (!wantWide || exists(wideMatte));
  } else for (const f of [matteFile, wideMatte]) await fsp.rm(f, { force: true });

  // ---- framing (where the speaker sits) in the output frame and in the wide view
  const fdir = await ensureDir(path.join(work, 'framing'));
  if (steps.length) for (const f of await fsp.readdir(fdir)) await fsp.rm(path.join(fdir, f), { force: true });
  const framing = await framingOf(footage, fdir, 'footage', fps, frames, { matte: hasMatte ? matteFile : null });
  let wide = null;
  if (band) {
    const wf = await framingOf(wideFile, fdir, 'wide', fps, frames, { matte: hasMatte ? wideMatte : null });
    // the 9:16 window inside the wide view: the reframe crop's mean position
    const cropW = sh * (9 / 16), sx = band.scaledW / sw, cx = (meta.crop ?? 0.5) * sw;
    const r1 = (v) => Math.round(v * 10) / 10;
    wide = { width: band.width, height: band.height, window: { x: r1((cx - cropW / 2) * sx - band.offX), y: 0, w: r1(cropW * sx), h: band.height }, framing: wf };
  }

  // ---- voice (the polished one when M5 ran), words, timeline, packed proxy
  const voiceSrc = [tl.audio?.polished && path.join(pDir, tl.audio.polished), path.join(pDir, 'conform', 'voice.wav')].find((f) => f && exists(f));
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', voiceSrc, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', path.join(C, 'voice.wav')], 'motus voice');
  const mw = { words: words.words.map((w, i) => ({ i, w: w.text, start: +w.start.toFixed(3), end: +w.end.toFixed(3), p: w.p ?? w.prob ?? 0.9 })) };
  await writeJSON(path.join(C, 'words.json'), mw);
  const map = (tl.tracks.V1 || []).map((v) => ({ out: +(v.recIn / fps).toFixed(4), in: +(v.srcIn / fps).toFixed(4), len: +((v.recOut - v.recIn) / fps).toFixed(4), outFrame: v.recIn, inFrame: v.srcIn, frames: v.recOut - v.recIn, clip: v.clip }));
  const timeline = { fps: [fpsR[0], fpsR[1] || 1], frames, duration: frames / fps, width: OUT_W, height: OUT_H, hasMatte, map, framing, wide, cutsHash: cutKey, benefic: { job, cut: tl.version } };
  await writeJSON(path.join(C, 'timeline.json'), timeline);
  const { packGraph } = await vendorLib('conform.mjs');
  const inputs = [footage, ...(hasMatte ? [matteFile] : []), ...(wide ? [wideFile, ...(hasMatte ? [wideMatte] : [])] : [])];
  const pack = packGraph({ hasMatte, wide: !!wide, height: OUT_H }, { out: 'format=yuv420p' });
  const packKey = JSON.stringify([cutKey, meta.matteKey, hasMatte, !!wide, voiceSrc, fs.statSync(voiceSrc).mtimeMs]);
  if (force || meta.packKey !== packKey || !exists(path.join(C, 'packed.mp4'))) {
    log('  motus preview proxy (packed)…');
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs.flatMap((f) => ['-i', f]), '-i', path.join(C, 'voice.wav'), ...(pack ? ['-filter_complex', pack, '-map', '[v]'] : ['-map', '0:v']), '-map', `${inputs.length}:a`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '6', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-r', rate, '-frames:v', String(frames), path.join(C, 'packed.mp4')], 'motus packed proxy');
    meta.packKey = packKey; await fsp.rm(path.join(C, 'frames'), { recursive: true, force: true }); steps.push('packed');
  }
  await writeJSON(path.join(C, 'bridge.json'), meta);

  // ---- the motus project file
  const now = new Date().toISOString();
  const pj = {
    motus: 1, name: job, created: prev?.created || now,
    source: { path: footage, width: OUT_W, height: OUT_H, rotation: 0, fps: timeline.fps, duration: timeline.duration, frames, hasAudio: true, aspect: OUT_W / OUT_H, benefic: { job, originals: [...J.clips.values()].map((c) => c.asset.path), sourceAspect: +(sw / sh).toFixed(4) } },
    style: S.id, mode: 'locked', output: { width: OUT_W, height: OUT_H, fps: timeline.fps },
    stages: { ...(prev?.style === S.id ? prev.stages : {}), ingest: { at: now, by: 'benefic' }, conform: { at: now, frames, duration: timeline.duration, hasMatte, wide: !!wide, by: 'benefic' } },
    notes: [
      ...(manifest.footage?.wide && !landscape ? [`This style frames its presenter panel from a shot wider than 9:16; this take is ${sw}x${sh}, so the panel shows the 9:16 picture (motus's own fallback).`] : []),
      ...(!hasMatte ? [`No person matte${matte ? ' (failed)' : ' (--no-matte)'}: the style uses its no-matte framing.`] : []),
    ],
  };
  await writeJSON(path.join(mDir, 'project.json'), pj);
  if (!exists(path.join(mDir, 'review', 'state.json'))) await writeJSON(path.join(mDir, 'review', 'state.json'), { scenes: {}, look: {}, note: '' });
  // project-level marker for Benefic (edit loop / Studio link)
  return { job, dir: mDir, style: S.id, name: S.name, frames, duration: +timeline.duration.toFixed(3), fps, hasMatte, wide: wide ? `${wide.width}x${wide.height}` : null, framing, steps,
    guide: S.guide, plan: path.join(mDir, 'plan', 'edit.json'), words: mw.words.length, notes: pj.notes };
}

/** Numbered words of the cut for writing plan/edit.json (scenes tile word indexes). */
export async function motusWords(job, style) {
  style = await resolveStyle(job, style);
  const w = await readJSON(path.join(motusDir(job, style), 'conform', 'words.json'));
  if (!w) throw new BeneficError('No motus project yet', `Run: benefic motus ${job} --style <id>`);
  const lines = []; let line = [];
  for (const x of w.words) { line.push(`${x.i}:${x.w}`); if (/[.?!]$/.test(x.w) || line.length >= 14) { lines.push(`[${w.words[x.i - line.length + 1].start.toFixed(2)}] ${line.join(' ')}`); line = []; } }
  if (line.length) lines.push(`[${w.words[w.words.length - line.length].start.toFixed(2)}] ${line.join(' ')}`);
  const file = path.join(motusDir(job, style), 'plan', 'words.md');
  await fsp.writeFile(file, `# Numbered words (${w.words.length})\n\n${lines.join('\n')}\n`);
  return file;
}

/** Copy the finished motus render into exports/ and measure it. */
export async function motusDeliver(job, style) {
  style = await resolveStyle(job, style);
  const mDir = motusDir(job, style), pj = await readJSON(path.join(mDir, 'project.json'));
  const src = path.join(mDir, 'renders', 'final.mp4');
  if (!exists(src)) throw new BeneficError('No motus render yet', `Run: benefic motus ${job} render`);
  const ex = await ensureDir(path.join(projectDir(job), 'exports'));
  const out = path.join(ex, `${job}-${pj.style}.mp4`);
  await fsp.copyFile(src, out);
  const p = await probeV(out);
  const r = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const I = Number((r.stderr.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0]);
  const TP = Number((r.stderr.match(/Peak:\s+(-?[\d.]+) dBFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0]);
  const res = { file: out, width: p.w, height: p.h, frames: p.frames, lufs: I, truePeak: TP, style: pj.style };
  const ok = p.w === OUT_W && p.h === OUT_H && Math.abs(I + 14) <= 1 && TP <= -1;
  const { loadProject, saveProject } = await import('./project.mjs');
  const P = await loadProject(job);
  P.stages.export = { status: ok ? 'done' : 'needs-look', at: new Date().toISOString(), note: `motus ${pj.style}: ${path.basename(out)} ${p.w}x${p.h}, ${I} LUFS, ${TP} dBTP${ok ? '' : ' (check the size/loudness)'}`, file: path.relative(projectDir(job), out) };
  await saveProject(P);
  return { ...res, ok };
}
