// Visual derivatives: editing proxies, filmstrip sprites, timestamped contact sheets.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { FFMPEG, run, runOk, ensureDir } from './util.mjs';
import { probe } from './probe.mjs';

let encoderCache = null;
export let encoderReason = '';
/** Pick the proxy encoder: NVENC if a tiny test encode works, else libx264. */
export async function pickEncoder() {
  if (encoderCache) return encoderCache;
  if (process.env.BENEFIC_NO_NVENC) { encoderReason = 'disabled by BENEFIC_NO_NVENC'; return (encoderCache = 'x264'); }
  const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:d=0.2',
    '-c:v', 'h264_nvenc', '-f', 'null', '-']).catch(() => ({ code: 1, stderr: '' }));
  if (r.code !== 0) {
    const drv = (r.stderr || '').match(/minimum required Nvidia driver for nvenc is ([\d.]+)/i);
    encoderReason = drv ? `NVIDIA driver too old for this ffmpeg (needs ${drv[1]}+)` : ((r.stderr || '').trim().split(/\r?\n/)[0] || 'NVENC unavailable');
  }
  return (encoderCache = r.code === 0 ? 'nvenc' : 'x264');
}

/** A font for burnt-in timestamps (filter-escaped), or null to skip text. */
export function timestampFont() {
  for (const f of ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf', 'C:/Windows/Fonts/segoeui.ttf']) {
    if (fs.existsSync(f)) return f.replace(':', '\\:');
  }
  return null;
}

const HDR_TONEMAP = ['zscale=t=linear:npl=100', 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=hable:desat=0', 'zscale=t=bt709:m=bt709:r=tv'];
/** M14: the same HDR (PQ/HLG/bt2020) → SDR bt709 tone-map as the proxies, for every render from the originals (cut --full,
 *  export). Returns a filter prefix ending in ',' or '' for SDR sources. */
export const sdrVf = (probe) => (probe?.hdr ? `${HDR_TONEMAP.join(',')},` : '');

/**
 * Editing proxy: short side 540 px, CFR at the source's nominal rate, keyframe every 15
 * frames (fast scrubbing), no B-frames, faststart. HDR sources are tone-mapped to SDR.
 */
export async function makeProxy(asset, out) {
  const v = asset.probe.video;
  const fps = v.fps && v.fps.value > 0 && v.fps.value <= 120 ? v.fps.str : '30';
  const vf = [];
  if (asset.probe.hdr) vf.push(...HDR_TONEMAP);
  vf.push("scale='if(gt(iw,ih),-2,540)':'if(gt(iw,ih),540,-2)':flags=bicubic", 'format=yuv420p');
  const enc = await pickEncoder();
  const venc = enc === 'nvenc'
    ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '28', '-b:v', '0', '-g', '15', '-bf', '0']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '15', '-bf', '0'];
  const hasAudio = asset.probe.audio.length > 0;
  await ensureDir(path.dirname(out));
  const tmp = out.replace(/\.mp4$/, '.part.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', asset.path,
    '-map', '0:v:0', ...(hasAudio ? ['-map', '0:a:0'] : []),
    '-vf', vf.join(','), '-fps_mode', 'cfr', '-r', fps, ...venc,
    ...(hasAudio ? ['-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-af', 'aresample=async=1:first_pts=0'] : []),
    '-movflags', '+faststart', tmp], `proxy (${asset.name})`);
  await fsp.rename(tmp, out);
  const p = await probe(out);
  return { file: out, encoder: enc, width: p.video?.width, height: p.video?.height, fps, duration: p.duration };
}

/**
 * Filmstrip sprite: one tile every `per` seconds, 160 px wide, 20 columns, one JPEG.
 * `per` grows for long clips so the sprite stays under JPEG's size limits.
 */
export async function makeFilmstrip(proxy, out, duration) {
  const cols = 20, tileW = 160;
  const tileH = Math.round(tileW * (proxy.height / proxy.width) / 2) * 2;
  let per = 1;
  while (Math.ceil(duration / per / cols) * tileH > 60000 || duration / per > 2400) per *= 2;
  const count = Math.max(1, Math.ceil(duration / per));
  const rows = Math.max(1, Math.ceil(count / cols));
  await ensureDir(path.dirname(out));
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', proxy.file,
    '-vf', `fps=1/${per},scale=${tileW}:${tileH},tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '5', out], 'filmstrip');
  return { file: out, per, cols, rows, tileW, tileH, count };
}

/** Contact-sheet interval so a clip fits in ~10 sheets of 30 tiles. */
export function sheetInterval(duration) {
  for (const c of [0.5, 1, 2, 3, 5, 10, 15, 20, 30, 60, 120]) if (duration / c <= 300) return c;
  return 300;
}

/**
 * Contact sheets for Claude's vision: 6x5 tiles, the source time burnt into every tile,
 * white gaps between tiles (touching tiles read as glitches, per the Club PDF).
 */
export async function makeSheets(proxy, dir, duration) {
  await ensureDir(dir);
  for (const f of await fsp.readdir(dir)) if (/^sheet-\d+\.jpg$/.test(f)) await fsp.rm(path.join(dir, f), { force: true });
  const every = sheetInterval(duration);
  const font = timestampFont();
  const text = font
    ? `,drawtext=fontfile='${font}':text='%{pts\\:hms}':x=6:y=6:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.65:boxborderw=4`
    : '';
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', proxy.file,
    '-vf', `fps=1/${every},scale=320:-2${text},tile=6x5:padding=10:margin=10:color=white`,
    '-q:v', '4', path.join(dir, 'sheet-%02d.jpg')], 'contact sheets');
  const files = (await fsp.readdir(dir)).filter((f) => /^sheet-\d+\.jpg$/.test(f)).sort();
  return { dir, every, tilesPerSheet: 30, secondsPerSheet: every * 30, files };
}
