// Media probing: what a file is, its timing, colour, rotation, audio, and VFR detection.
import path from 'node:path';
import { run, FFPROBE, parseRational } from './util.mjs';

export const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.avi', '.m4v', '.webm', '.mts', '.m2ts', '.mxf', '.wmv', '.flv', '.3gp']);
export const AUDIO_EXT = new Set(['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.aif', '.aiff', '.wma']);
export const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.heic']);
const IMAGE_CODECS = new Set(['mjpeg', 'png', 'webp', 'bmp', 'tiff', 'gif', 'hevc_image', 'jpegxl']);

export function extKind(file) {
  const e = path.extname(file).toLowerCase();
  if (VIDEO_EXT.has(e)) return 'video';
  if (AUDIO_EXT.has(e)) return 'audio';
  if (IMAGE_EXT.has(e)) return 'image';
  return null;
}

export async function probe(file) {
  const r = await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  if (r.code !== 0) return { ok: false, error: r.stderr.trim().split(/\r?\n/).slice(-3).join(' ') || 'ffprobe failed' };
  let j; try { j = JSON.parse(r.stdout); } catch { return { ok: false, error: 'unreadable ffprobe output' }; }
  const streams = j.streams || [];
  const fmt = j.format || {};
  const v = streams.find((s) => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
  const audios = streams.filter((s) => s.codec_type === 'audio');
  const duration = Number(fmt.duration) || Number(v?.duration) || Number(audios[0]?.duration) || 0;
  const tags = (o) => o?.tags || {};

  const out = {
    ok: true,
    container: fmt.format_name || null,
    duration,
    size: Number(fmt.size) || 0,
    bitRate: Number(fmt.bit_rate) || 0,
    startTime: Number(fmt.start_time) || 0,
    creationTime: tags(fmt).creation_time || tags(v).creation_time || tags(audios[0]).creation_time || null,
    kind: 'audio',
    video: null,
    hdr: false,
    alpha: false,
    audio: audios.map((a) => ({
      index: a.index, codec: a.codec_name, sampleRate: Number(a.sample_rate) || null,
      channels: a.channels || null, layout: a.channel_layout || null, startTime: Number(a.start_time) || 0,
    })),
  };

  if (v) {
    let rotation = 0;
    const dm = (v.side_data_list || []).find((s) => s.rotation !== undefined);
    if (dm) rotation = Number(dm.rotation); else if (tags(v).rotate) rotation = Number(tags(v).rotate);
    rotation = ((Math.round(rotation) % 360) + 360) % 360;
    const swap = rotation === 90 || rotation === 270;
    const frames = Number(v.nb_frames) || null;
    const isImage = IMAGE_CODECS.has(v.codec_name) && (!duration || frames === 1 || audios.length === 0 && duration < 0.05);
    out.kind = isImage ? 'image' : 'video';
    out.video = {
      codec: v.codec_name, profile: v.profile || null, pixFmt: v.pix_fmt || null,
      width: swap ? v.height : v.width, height: swap ? v.width : v.height,
      codedWidth: v.width, codedHeight: v.height, rotation,
      fps: parseRational(v.r_frame_rate), avgFps: parseRational(v.avg_frame_rate),
      frames,
      colorTransfer: v.color_transfer || null, colorPrimaries: v.color_primaries || null, colorSpace: v.color_space || null,
      bitDepth: Number(v.bits_per_raw_sample) || (/1[02]/.test(v.pix_fmt || '') ? 10 : 8),
      startTime: Number(v.start_time) || 0,
    };
    out.hdr = ['smpte2084', 'arib-std-b67'].includes(v.color_transfer) || v.color_primaries === 'bt2020';
    out.alpha = /^(yuva|rgba|bgra|argb|abgr|gbrap|ya)/.test(v.pix_fmt || '');
  }
  return out;
}

/**
 * Variable-frame-rate check: read packet timestamps from the first `seconds` and
 * look for frame intervals that stray more than 10% from the median.
 */
export async function checkVfr(file, seconds = 20) {
  const r = await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', `%+${seconds}`,
    '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file]);
  if (r.code !== 0) return null;
  const pts = r.stdout.split(/\r?\n/).map((l) => parseFloat(l.split(',')[0])).filter(Number.isFinite).sort((a, b) => a - b);
  if (pts.length < 10) return null;
  const d = [];
  for (let i = 1; i < pts.length; i++) { const x = pts[i] - pts[i - 1]; if (x > 0) d.push(x); }
  if (d.length < 5) return null;
  const sorted = [...d].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const off = d.filter((x) => Math.abs(x - median) > median * 0.1).length;
  const share = off / d.length;
  return { vfr: share > 0.02, offShare: +share.toFixed(4), medianInterval: +median.toFixed(6), measuredFps: +(1 / median).toFixed(3), samples: d.length };
}
