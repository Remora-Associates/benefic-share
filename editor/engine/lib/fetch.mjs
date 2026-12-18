// M14 fetch: media from a URL straight into a job (yt-dlp, from the venv on Z:).
//   benefic fetch <job> <url> [--as broll|raw|music|sfx] [--section 1:02-1:10] [--audio-only] [--subs] [--chapters]
//                 [--thumb] [--cookies firefox|edge|chrome] [--max-height 2160] [--name x] [--force]
// Where it lands: inbox/<job>/<broll|raw|music>/ (sfx → assets/sfx/fetched/, the shared library), each with a
// <name>.fetch.json sidecar (url, title, uploader, licence, section, duration, when). Extras (captions .srt, thumbnail)
// go in fetch-extras/ beside it, which intake skips. Downloads go to .cache/tmp first, so a failed or partial download
// never leaves anything in the inbox. Nothing already in the inbox is ever touched (a name clash gets a -2 suffix).
// The same downloader is used by `benefic style --from <url>` (download()).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, PATHS, BeneficError, log, run, ensureDir, readJSON, writeJSON, exists, slug, renameRetry } from './util.mjs';
import { inboxDir } from './project.mjs';
import { probe } from './probe.mjs';

const VENV_PY = path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'python.exe');
/** yt-dlp as [exe, ...leading args]: BENEFIC_YTDLP, else `python -m yt_dlp` in the venv (pip's yt-dlp.exe launcher embeds the venv's absolute path and breaks when the folder moves). */
export const YTDLP_CMD = process.env.BENEFIC_YTDLP ? [process.env.BENEFIC_YTDLP] : [VENV_PY, '-m', 'yt_dlp'];
export const YTDLP = YTDLP_CMD[0];
export const isUrl = (s) => /^https?:\/\//i.test(String(s));
const AS = { broll: 'broll', raw: 'raw', music: 'music', sfx: 'sfx', audio: 'audio' };
const AUDIO_AS = new Set(['music', 'sfx', 'audio']);

/** "1:02-1:10" | "62-70" | "62" (to the end) → yt-dlp's "*a-b" (and seconds for the sidecar). */
export function parseSection(s) {
  if (!s) return null;
  const toSec = (x) => String(x).trim().split(':').reduce((acc, p) => acc * 60 + Number(p), 0);
  const m = String(s).match(/^\s*([\d:.]+)\s*(?:-\s*([\d:.]+|inf)?)?\s*$/);
  if (!m) throw new BeneficError(`Bad --section "${s}"`, 'Use start-end in seconds or m:ss, e.g. --section 1:02-1:10 or --section 62-70');
  const a = toSec(m[1]), b = m[2] && m[2] !== 'inf' ? toSec(m[2]) : null;
  if (!isFinite(a) || (b != null && (!isFinite(b) || b <= a))) throw new BeneficError(`Bad --section "${s}"`, 'The end must come after the start, e.g. --section 1:02-1:10');
  return { from: a, to: b, arg: `*${a}-${b == null ? 'inf' : b}` };
}

/**
 * One yt-dlp run into a fresh temp folder. Returns {dir, file, info, extras[]} (the caller moves what it keeps).
 * opts: section (parsed), audioOnly, subs, chapters, thumb, cookies, maxHeight
 */
export async function download(url, opts = {}) {
  if (!exists(YTDLP) || (YTDLP === VENV_PY && !exists(path.join(ROOT, 'engine', 'py', '.venv', 'Lib', 'site-packages', 'yt_dlp')))) throw new BeneficError('yt-dlp is not installed', 'engine\\py\\.venv\\Scripts\\python.exe -m pip install -U "yt-dlp[default]"  (stays on Z:)');
  const dir = await ensureDir(path.join(PATHS.tmp, `fetch-${crypto.randomBytes(4).toString('hex')}`));
  const H = Number(opts.maxHeight) || 2160;
  const args = ['--no-playlist', '--no-progress', '--no-mtime', '--write-info-json', '--restrict-filenames', '-o', path.join(dir, 'dl.%(ext)s'),
    '--js-runtimes', `node:${process.execPath}`];            // YouTube needs a JS runtime now; Node is always here
  if (FFMPEG !== 'ffmpeg') args.push('--ffmpeg-location', FFMPEG);
  if (opts.audioOnly) args.push('-f', 'ba/b', '-x', '--audio-format', 'wav');
  // edit-friendly: H.264 + AAC in MP4 when the site has it (AV1/VP9 decode slowly in Resolve), up to the height asked for
  else args.push('-S', `vcodec:h264,res:${H},fps,acodec:aac`, '--merge-output-format', 'mp4');
  if (opts.section) args.push('--download-sections', opts.section.arg, '--force-keyframes-at-cuts');
  if (opts.subs) args.push('--write-subs', '--write-auto-subs', '--sub-langs', 'en.*,en', '--convert-subs', 'srt');
  if (opts.thumb) args.push('--write-thumbnail', '--convert-thumbnails', 'png');
  if (opts.chapters) args.push('--split-chapters', '-o', `chapter:${path.join(dir, 'ch-%(section_number)03d-%(section_title)s.%(ext)s')}`);
  if (opts.cookies) args.push('--cookies-from-browser', String(opts.cookies));
  log(`  downloading ${url}${opts.section ? ` (${opts.section.arg.slice(1)})` : ''}…`);
  const res = await run(YTDLP_CMD[0], [...YTDLP_CMD.slice(1), ...args, url]);
  const files = (await fsp.readdir(dir)).map((f) => path.join(dir, f));
  const main = files.find((f) => /^dl\.(mp4|mkv|webm|mov|wav|m4a|mp3|opus|flac)$/i.test(path.basename(f)));
  if (res.code !== 0 || !main) {
    await fsp.rm(dir, { recursive: true, force: true });
    const why = (res.stderr || '').trim().split(/\r?\n/).filter((l) => /ERROR|WARNING/.test(l)).slice(-2).join(' ') || (res.stderr || '').trim().split(/\r?\n/).slice(-1)[0];
    const fix = /Sign in|age|private|members/i.test(why) ? 'The video needs a login: add --cookies firefox (or edge; Chrome locks its cookies while open)'
      : 'Check the link is public, update yt-dlp (engine\\py\\.venv\\Scripts\\python.exe -m pip install -U "yt-dlp[default]"), or download it yourself and drop it in the inbox';
    throw new BeneficError(`yt-dlp could not download ${url}: ${why}`, fix);
  }
  const info = (await readJSON(path.join(dir, 'dl.info.json'))) || {};
  const extras = files.filter((f) => f !== main && !/\.info\.json$/i.test(f) && !/\.part$|\.ytdl$/i.test(f));
  return { dir, file: main, info, extras };
}

const sidecarOf = (info, url, section, as) => ({
  url, title: info.title || null, uploader: info.uploader || info.channel || null, licence: info.license || null,
  id: info.id || null, site: info.extractor_key || info.extractor || null, duration: info.duration ?? null,
  section: section ? { from: section.from, to: section.to } : null, as, fetched: new Date().toISOString(),
});

async function freeName(dir, base, ext) {
  for (let k = 1; ; k++) { const f = path.join(dir, `${base}${k > 1 ? `-${k}` : ''}${ext}`); if (!exists(f)) return f; }
}

/** benefic fetch: download into the job (or the SFX library) with a sidecar. */
export async function fetchMedia(job, url, opts = {}) {
  if (!isUrl(url)) throw new BeneficError(`Not a URL: ${url}`, 'benefic fetch <job> <https://…>  (for a file you already have, just copy it into the inbox folder)');
  const as = AS[String(opts.as || 'broll').toLowerCase()];
  if (!as) throw new BeneficError(`Unknown --as "${opts.as}"`, 'Use --as broll (default), raw, music, sfx or audio');
  const inDir = inboxDir(job);
  if (as !== 'sfx' && !exists(inDir)) throw new BeneficError(`No inbox folder for "${job}"`, `Run: benefic new ${job}`);
  const destDir = await ensureDir(as === 'sfx' ? path.join(ROOT, 'assets', 'sfx', 'fetched') : path.join(inDir, as));
  const section = parseSection(opts.section);
  const audioOnly = !!opts.audioOnly || AUDIO_AS.has(as);
  if (opts.chapters && section) throw new BeneficError('--chapters and --section together', 'Use one: --chapters splits the whole video at its chapters; --section takes one range');

  // already fetched (same URL + range + kind)? keep it unless --force
  if (!opts.force) {
    for (const f of await fsp.readdir(destDir).catch(() => [])) {
      if (!f.endsWith('.fetch.json')) continue;
      const s = await readJSON(path.join(destDir, f));
      const same = s && s.url === url && JSON.stringify(s.section || null) === JSON.stringify(section ? { from: section.from, to: section.to } : null) && !!s.audioOnly === audioOnly;
      const media = same && (s.files || []).map((x) => path.join(destDir, x)).filter(exists);
      if (media && media.length) return { job, url, as, cached: true, ...s, files: media, sidecar: path.join(destDir, f) };
    }
  }

  const d = await download(url, { section, audioOnly, subs: !!opts.subs, chapters: !!opts.chapters, thumb: !!opts.thumb, cookies: opts.cookies, maxHeight: opts.maxHeight });
  try {
    const base = slug(opts.name || d.info.title || d.info.id || 'clip') + (section ? `-${Math.round(section.from)}s` : '');
    const kept = [];
    // chapters: keep the chapter files (not the full one) as separate clips
    const chapterFiles = d.extras.filter((f) => /^ch-\d{3}/.test(path.basename(f)) && /\.(mp4|mkv|webm|wav|m4a|mp3)$/i.test(f));
    const mains = opts.chapters && chapterFiles.length ? chapterFiles : [d.file];
    for (const f of mains) {
      const ext = path.extname(f).toLowerCase();
      const name = mains.length > 1 ? `${base}-${path.basename(f).match(/^ch-(\d{3})/)[1]}` : base;
      const to = await freeName(destDir, name, ext);
      await renameRetry(f, to); kept.push(to);
    }
    const extras = [];
    const rest = d.extras.filter((f) => !mains.includes(f) && !chapterFiles.includes(f));
    if (rest.length) {
      const exDir = await ensureDir(path.join(destDir, 'fetch-extras'));   // intake skips this folder (not footage)
      for (const f of rest) {
        const tail = path.basename(f).replace(/^dl/, '');                    // ".en.srt", ".png"
        const to = await freeName(exDir, path.basename(kept[0], path.extname(kept[0])), tail);
        await renameRetry(f, to); extras.push(to);
      }
    }
    const P = await probe(kept[0]);
    const side = { ...sidecarOf(d.info, url, section, as), audioOnly, files: kept.map((f) => path.basename(f)), extras: extras.map((f) => path.relative(destDir, f)),
      media: P.ok ? { duration: P.duration ?? null, video: P.video ? { width: P.video.width, height: P.video.height, codec: P.video.codec, fps: P.video.fps?.value ?? null, hdr: !!P.hdr } : null, audio: P.audio?.[0] ? { codec: P.audio[0].codec, rate: P.audio[0].sampleRate ?? null } : null } : null };
    // BE1 #41: never over an existing sidecar (an --audio-only fetch of a video already there has the same base name): hard rule 1
    const sidecar = await freeName(destDir, path.basename(kept[0], path.extname(kept[0])), '.fetch.json');
    await writeJSON(sidecar, side);
    return { job, url, as, cached: false, ...side, files: kept, extras, sidecar };
  } finally {
    await fsp.rm(d.dir, { recursive: true, force: true });
  }
}
