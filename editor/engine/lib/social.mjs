// Social copy (2026-12-02, the user's rule): every export also gets an Instagram / TikTok upload copy right beside it,
// with the HandBrake "best settings for Reels/TikTok" recipe done in ffmpeg (same x264 library, CRF = HandBrake RF):
//   1080×1920 for 9:16 (1920×1080 for 16:9, else the short side at 1080), H.264 High, RF/CRF 22, yuv420p bt709,
//   the master's frame rate exactly and CONSTANT (checked), AAC 160 kb/s stereo 48 kHz, web optimized (moov first).
//   exports/<job>-<preset>.mp4  →  exports/<job>-<preset>-social.mp4
// No auto-crop: our own exports have no black bars; a check measures the edges instead and says if any are there.
//   benefic social <job | file.mp4> [--crf 22]   makes it for an export that already exists
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG, FFPROBE, BeneficError, log, run, runOk } from './util.mjs';

export const SOCIAL_RULES = { crf: 22, audioK: 160, x264: 'slow', suffix: '-social', durTol: 0.05, barLuma: 0.03 };

async function probe(file) {
  const r = await run(FFPROBE, ['-v', 'error', '-count_packets', '-show_entries', 'format=duration,size,bit_rate:stream=codec_type,codec_name,profile,width,height,r_frame_rate,avg_frame_rate,nb_read_packets,pix_fmt,sample_rate,channels', '-of', 'json', file]);
  if (r.code) throw new BeneficError(`Can't read ${file}`, r.stderr.trim().split(/\r?\n/).pop());
  const j = JSON.parse(r.stdout);
  return { duration: Number(j.format.duration), size: Number(j.format.size), bitrate: Number(j.format.bit_rate || 0), v: j.streams.find((s) => s.codec_type === 'video'), a: j.streams.find((s) => s.codec_type === 'audio') };
}
const rate = (s) => { const [n, d] = String(s || '0/1').split('/').map(Number); return d ? n / d : n; };

/** Top-level MP4 atoms in order (to check web optimized = moov before mdat). */
function atoms(file) {
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, out = [], b = Buffer.alloc(16);
  try {
    for (let pos = 0; pos + 8 <= size && out.length < 32;) {
      fs.readSync(fd, b, 0, 16, pos);
      let len = b.readUInt32BE(0); const type = b.toString('latin1', 4, 8);
      if (len === 1) len = Number(b.readBigUInt64BE(8)); else if (len === 0) len = size - pos;
      out.push(type); if (len < 8) break; pos += len;
    }
  } finally { fs.closeSync(fd); }
  return out;
}

/** Output size: 9:16 → 1080×1920, 16:9 → 1920×1080, else short side 1080 (even). */
function target(w, h) {
  if (Math.abs(w / h - 9 / 16) < 0.01) return [1080, 1920];
  if (Math.abs(w / h - 16 / 9) < 0.01) return [1920, 1080];
  const k = 1080 / Math.min(w, h); return [2 * Math.round(w * k / 2), 2 * Math.round(h * k / 2)];
}

/** Mean luma of a 4 px strip on each edge of a middle frame (black bars ⇒ ~0). */
async function edgeLuma(file, dur, W, H) {
  const ch = [];
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', (dur / 2).toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'format=gray', '-f', 'rawvideo', '-'], { stdoutStream: (d) => ch.push(d) });
  const px = Buffer.concat(ch); if (px.length < W * H) return null;
  const mean = (x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += px[y * W + x]; n++; } return s / n / 255; };
  return { top: mean(0, 0, W, 4), bottom: mean(0, H - 4, W, H), left: mean(0, 0, 4, H), right: mean(W - 4, 0, W, H) };
}

export function socialPath(master) { return master.replace(/\.mp4$/i, `${SOCIAL_RULES.suffix}.mp4`); }

/** Make + check the social copy of one finished MP4. Returns { file, checks, pass, info }. */
export async function socialCopy(master, { out = socialPath(master), crf = SOCIAL_RULES.crf } = {}) {
  const R = SOCIAL_RULES, t0 = Date.now();
  const M = await probe(master);
  if (!M.v) throw new BeneficError(`No picture in ${master}`, 'Point it at a finished export MP4.');
  const fpsStr = M.v.r_frame_rate, fps = rate(fpsStr);
  const [W, H] = target(M.v.width, M.v.height);
  const vf = [M.v.width !== W || M.v.height !== H ? `scale=${W}:${H}:flags=lanczos` : null, 'format=yuv420p'].filter(Boolean).join(',');
  log(`  social copy: ${W}×${H} H.264 RF ${crf}, ${fpsStr} fps constant, AAC ${R.audioK}k stereo, web optimized…`);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', master, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vf,
    '-r', fpsStr, '-fps_mode', 'cfr', '-c:v', 'libx264', '-preset', R.x264, '-crf', String(crf), '-profile:v', 'high', '-level:v', fps > 31 ? '4.2' : '4.1',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-c:a', 'aac', '-b:a', `${R.audioK}k`, '-ac', '2', '-ar', '48000', '-movflags', '+faststart', out], 'social copy');
  const S = await probe(out), ck = [], c = (name, ok, got) => ck.push({ name, ok: !!ok, got });
  const sf = rate(S.v.r_frame_rate), sa = rate(S.v.avg_frame_rate), frames = Number(S.v.nb_read_packets), want = Math.round(S.duration * sf);
  c(`size ${W}×${H}`, S.v.width === W && S.v.height === H, `${S.v.width}×${S.v.height}`);
  c('frame rate matches the export', S.v.r_frame_rate === fpsStr || Math.abs(sf - fps) < 1e-3, `${S.v.r_frame_rate} vs ${fpsStr}`);
  c('constant frame rate', Math.abs(sa - sf) < 0.01 && Math.abs(frames - want) <= 2, `avg ${sa.toFixed(3)} / ${frames} frames (expected ${want})`);
  c('H.264 High, yuv420p', S.v.codec_name === 'h264' && /high/i.test(S.v.profile || '') && S.v.pix_fmt === 'yuv420p', `${S.v.codec_name} ${S.v.profile} ${S.v.pix_fmt}`);
  c(`AAC stereo ${R.audioK}k`, !M.a || (S.a?.codec_name === 'aac' && S.a.channels === 2), S.a ? `${S.a.codec_name} ${S.a.channels} ch ${S.a.sample_rate} Hz` : 'no audio');
  c('same length as the export', Math.abs(S.duration - M.duration) <= R.durTol, `${S.duration.toFixed(3)} s vs ${M.duration.toFixed(3)} s`);
  const at = atoms(out), mi = at.indexOf('moov'), di = at.indexOf('mdat');
  c('web optimized (moov before mdat)', mi >= 0 && di >= 0 && mi < di, at.join(' '));
  c('smaller than the export', S.size < M.size, `${(S.size / 1048576).toFixed(1)} MB vs ${(M.size / 1048576).toFixed(1)} MB`);
  const e = await edgeLuma(out, S.duration, W, H);
  if (e) { const bars = Object.entries(e).filter(([, v]) => v < R.barLuma).map(([k]) => k); c('no black bars on the edges', bars.length < 2, bars.length ? `dark: ${bars.join(', ')}` : 'none'); }
  const pass = ck.every((x) => x.ok);
  log(`  ${pass ? '✔' : '⚠'} social copy ${(S.size / 1048576).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s → ${path.basename(out)}`);
  return { file: out, pass, checks: ck, crf, info: { width: W, height: H, fps: fpsStr, mb: S.size / 1048576, masterMb: M.size / 1048576, kbps: Math.round(S.bitrate / 1000) } };
}
