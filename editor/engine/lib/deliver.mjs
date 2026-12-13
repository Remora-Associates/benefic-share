// M26 deliverables (Creator Skill Pack style-spec §12-13): from the finished export + the sound stage's stems
//   benefic deliver <job> [--video <export.mp4>] [--downloads | --to <dir>] [--phone-mb 30]
//   exports/deliver/<base>-music.mp4     the export as it is (with music): picture + master copied, no re-encode
//   exports/deliver/<base>-no-music.mp4  same picture (copied) + voice + SFX stems summed, mastered to the sound stage's
//                                         target (-14 LUFS / -1.5 dBTP), measured from the written file
//   exports/deliver/<base>-phone.mp4     H.264 + AAC under the size cap (default 30 MB; bitrate from the length, 720p
//                                         when the bitrate is low), re-encoded smaller until it fits
//   optional: the phone copy to your Downloads folder (or --to <dir>)
// Works only from finished files: it never renders the edit again (export.mjs makes the master).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG, FFPROBE, BeneficError, log, run, runOk, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime } from './util.mjs';
import { projectDir } from './project.mjs';
import { lufs, soundSettings } from './sound.mjs';

export const DELIVER_RULES = { phoneMb: 30, phoneAudioK: 128, phoneMaxShort: 1080, lowKbps: 2500, lufsTol: 1.0 };
const r3 = (x) => Math.round(x * 1000) / 1000;

async function probeJson(file) {
  const r = await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels', '-of', 'json', file]);
  if (r.code) throw new BeneficError(`Can't read ${file}`, r.stderr.trim().split(/\r?\n/).pop());
  const j = JSON.parse(r.stdout), v = j.streams.find((s) => s.codec_type === 'video'), a = j.streams.find((s) => s.codec_type === 'audio');
  return { duration: Number(j.format.duration), size: Number(j.format.size), v, a };
}

/** The Downloads folder (Windows known folder, which may be moved off C:), else ~/Downloads. */
export async function downloadsDir() {
  if (process.platform === 'win32') {
    const r = await run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}']).catch(() => null);
    const m = r && /REG_(?:EXPAND_)?SZ\s+(.+)$/m.exec(r.stdout || '');
    if (m) return m[1].trim().replace(/%([^%]+)%/g, (_, k) => process.env[k] || process.env[k.toUpperCase()] || `%${k}%`);
  }
  return path.join(os.homedir(), 'Downloads');
}

/** Correlation of two mono 8 kHz PCM signals (how much of b is in a), on their common length. */
export function correlation(a, b) {
  const n = Math.min(a.length, b.length); let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += a[i] * b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}
export async function pcm8k(file) {
  const ch = []; await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { stdoutStream: (d) => ch.push(d) });
  const b = Buffer.concat(ch); return new Int16Array(b.buffer, b.byteOffset, Math.floor(b.length / 2));
}

/** voice + sfx stems → a master at the target loudness (gain + limiter, measured, up to 4 passes). */
async function masterNoMusic(stems, dur, target, out) {
  const tmp = out.replace(/\.wav$/, '.sum.wav');
  const ins = stems.flatMap((s) => ['-i', s]);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...ins, '-filter_complex', `${stems.map((_, k) => `[${k}:a]aresample=48000,aformat=channel_layouts=stereo[s${k}]`).join(';')};${stems.map((_, k) => `[s${k}]`).join('')}amix=inputs=${stems.length}:normalize=0:duration=longest[m]`, '-map', '[m]', '-t', dur.toFixed(3), '-c:a', 'pcm_s24le', tmp], 'sum the stems');
  const m0 = await lufs(tmp);
  let G = target.lufs - (m0.lufs ?? target.lufs), lim = target.truePeak - 0.3, fin = null;
  for (let k = 0; k < 4; k++) {
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', tmp, '-af', `volume=${G.toFixed(2)}dB,alimiter=limit=${Math.pow(10, lim / 20).toFixed(4)}:attack=5:release=60:level=disabled,aresample=48000`, '-c:a', 'pcm_s24le', out], 'master (no music)');
    fin = await lufs(out);
    const eL = target.lufs - fin.lufs, eP = fin.truePeak - target.truePeak;
    if (Math.abs(eL) <= 0.3 && eP <= 0) break;
    if (eP > 0) lim -= eP + 0.1;
    G += eL;
  }
  await fsp.rm(tmp, { force: true });
  return { ...fin, gainDb: +G.toFixed(2) };
}

/** H.264 phone copy under capMb: bitrate from the length, 720p short side when the bitrate is low; smaller until it fits. */
async function phoneCopy(src, info, capMb, out, R = DELIVER_RULES) {
  const capBits = capMb * 1024 * 1024 * 8 * 0.94;   // 6 % for the container
  let vk = Math.floor(capBits / info.duration / 1000 - R.phoneAudioK);
  if (vk < 300) throw new BeneficError(`${fmtTime(info.duration)} can't fit ${capMb} MB at a watchable bitrate`, 'Use --phone-mb with a larger cap.');
  const W = info.v.width, H = info.v.height, short = Math.min(W, H);
  const tries = [];
  for (let k = 0; k < 4; k++) {
    const target = Math.min(short, vk < R.lowKbps ? 720 : R.phoneMaxShort);
    const scale = W <= H ? `scale=${target}:-2` : `scale=-2:${target}`;
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', src, '-vf', `${scale}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-b:v', `${vk}k`, '-maxrate', `${Math.round(vk * 1.25)}k`, '-bufsize', `${vk * 2}k`,
      '-c:a', 'aac', '-b:a', `${R.phoneAudioK}k`, '-ar', '48000', '-movflags', '+faststart', out], 'phone copy');
    const sz = fs.statSync(out).size; tries.push({ kbps: vk, short: target, mb: +(sz / 1048576).toFixed(2) });
    if (sz < capMb * 1024 * 1024) break;
    vk = Math.floor(vk * (capMb * 1024 * 1024 / sz) * 0.92);
  }
  return tries;
}

export async function deliverJob(job, { video = null, downloads = false, to = null, phoneMb = DELIVER_RULES.phoneMb, outDir = null } = {}) {
  const pDir = projectDir(job);
  const t0 = Date.now();
  let src = video ? path.resolve(video) : null;
  if (!src) {
    const ex = path.join(pDir, 'exports');
    const c = exists(ex) ? (await fsp.readdir(ex)).filter((f) => f.startsWith(`${job}-`) && f.endsWith('.mp4') && !/-social\.mp4$|\.part\.mp4$/i.test(f) /* audit 2026-12-03: the master, never the social re-encode or a half-written file */).map((f) => path.join(ex, f)) : [];
    src = c.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
  }
  if (!src || !exists(src)) throw new BeneficError(`No finished export for "${job}"`, `Run: benefic export ${job}   (or pass --video <file.mp4>)`);
  const stemDir = path.join(pDir, 'sound', 'stems'), voice = path.join(stemDir, 'voice.wav'), sfx = path.join(stemDir, 'sfx.wav'), music = path.join(stemDir, 'music.wav');
  if (!exists(voice)) throw new BeneficError(`No sound stems for "${job}"`, `Run: benefic sound ${job}   (it writes sound/stems/voice.wav, sfx.wav, music.wav)`);
  const S = await soundSettings(pDir).catch(() => null);
  const target = { lufs: S?.master?.lufs ?? -14, truePeak: S?.master?.truePeak ?? -1.5 };
  const info = await probeJson(src);
  if (!info.v || !info.a) throw new BeneficError(`${path.basename(src)} has no ${info.v ? 'audio' : 'video'} stream`, 'Pass the finished export (benefic export).');
  const dir = await ensureDir(outDir || path.join(pDir, 'exports', 'deliver'));
  const base = path.basename(src, '.mp4');
  const files = [], checks = [], warnings = [];
  const ck = (name, ok, got) => checks.push({ name, ok: !!ok, got });

  // 1. with music: the export itself (picture + master copied)
  const withF = path.join(dir, `${base}-music.mp4`);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-movflags', '+faststart', withF], 'with-music master');
  const wL = await lufs(withF);
  files.push({ name: path.basename(withF), kind: 'with-music', bytes: fs.statSync(withF).size, lufs: wL.lufs, truePeak: wL.truePeak });

  // 2. without music: voice + SFX stems, mastered, on the same picture (copied)
  const hasMusic = exists(music);
  if (!hasMusic) warnings.push('this job has no music stem: the "no music" master is the same mix as the export');
  const stemDur = Number((await probeJson(voice).catch(() => ({ duration: info.duration }))).duration) || info.duration;
  if (Math.abs(stemDur - info.duration) > 0.1) warnings.push(`stems are ${stemDur.toFixed(2)} s, the export ${info.duration.toFixed(2)} s: the sound stage is older than the picture? (re-run benefic sound ${job})`);
  const noWav = path.join(dir, `${base}-no-music.wav`);
  const nm = await masterNoMusic([voice, ...(exists(sfx) ? [sfx] : [])], info.duration, target, noWav);
  const noF = path.join(dir, `${base}-no-music.mp4`);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', src, '-i', noWav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', info.duration.toFixed(3), '-movflags', '+faststart', noF], 'no-music master');
  await fsp.rm(noWav, { force: true });
  const nL = await lufs(noF);
  files.push({ name: path.basename(noF), kind: 'no-music', bytes: fs.statSync(noF).size, lufs: nL.lufs, truePeak: nL.truePeak });

  // 3. phone copy from the with-music master
  const phF = path.join(dir, `${base}-phone.mp4`);
  const tries = await phoneCopy(withF, info, phoneMb, phF);
  const pInfo = await probeJson(phF), pL = await lufs(phF);
  files.push({ name: path.basename(phF), kind: 'phone', bytes: pInfo.size, lufs: pL.lufs, truePeak: pL.truePeak, note: `${pInfo.v.width}×${pInfo.v.height}, ${tries[tries.length - 1].kbps} kb/s video${tries.length > 1 ? `, ${tries.length} passes` : ''}` });

  // measured checks
  const near = (x) => x != null && Math.abs(x - target.lufs) <= DELIVER_RULES.lufsTol;
  ck('with-music loudness', near(wL.lufs) && wL.truePeak <= target.truePeak + 0.5, `${wL.lufs} LUFS / ${wL.truePeak} dBTP`);
  ck('no-music loudness', near(nL.lufs) && nL.truePeak <= target.truePeak + 0.5, `${nL.lufs} LUFS / ${nL.truePeak} dBTP (target ${target.lufs} / ${target.truePeak})`);
  const lens = await Promise.all([withF, noF, phF].map(async (f) => (await probeJson(f)).duration));
  ck('same length (all three)', lens.every((d) => Math.abs(d - info.duration) < 0.1), lens.map((d) => d.toFixed(2)).join(' / ') + ` s (export ${info.duration.toFixed(2)})`);
  ck(`phone copy under ${phoneMb} MB`, pInfo.size < phoneMb * 1024 * 1024, `${(pInfo.size / 1048576).toFixed(1)} MB`);
  let corr = null;
  if (hasMusic) {   // the music is in the with-music master and (almost) not in the no-music one
    const [mw, mn, mm] = await Promise.all([pcm8k(withF), pcm8k(noF), pcm8k(music)]);
    corr = { withMusic: +correlation(mw, mm).toFixed(3), noMusic: +correlation(mn, mm).toFixed(3) };
    ck('music only in the with-music master', corr.withMusic > corr.noMusic + 0.05 && corr.noMusic < 0.2, `correlation with the music stem ${corr.withMusic} vs ${corr.noMusic}`);
  }
  // 4. optional copy of the phone copy to Downloads (or a folder)
  const copied = [];
  if (downloads || to) {
    const dest = to ? path.resolve(to) : await downloadsDir();
    await ensureDir(dest);
    if (/^c:/i.test(dest)) warnings.push(`the Downloads folder is on C: (${dest}): only the phone copy (${(pInfo.size / 1048576).toFixed(1)} MB) was copied there`);
    const d = path.join(dest, path.basename(phF)); await fsp.copyFile(phF, d); copied.push(d);
  }
  const pass = checks.every((c) => c.ok);
  const R = { job, at: new Date().toISOString(), pass, source: src, dir, target, files, checks, warnings, correlation: corr, phoneTries: tries, copied, seconds: r3((Date.now() - t0) / 1000) };
  await writeJSON(path.join(dir, 'deliver.json'), R);
  const md = [`# Deliverables: ${job}`, '', `**${pass ? 'PASS' : 'NEEDS A LOOK'}** · from \`${path.relative(pDir, src)}\` (${fmtTime(info.duration)}) + \`sound/stems\` · in \`${path.relative(pDir, dir) || dir}\``, '',
    '| File | What | Size | Loudness |', '|---|---|---|---|',
    ...files.map((f) => `| ${f.name} | ${f.kind}${f.note ? ` (${f.note})` : ''} | ${(f.bytes / 1048576).toFixed(1)} MB | ${f.lufs} LUFS / ${f.truePeak} dBTP |`), '',
    '| Check | Result |', '|---|---|', ...checks.map((c) => `| ${c.ok ? '✔' : '✖'} ${c.name} | ${c.got} |`), '',
    ...warnings.map((w) => `CHECK ${w}`), ...copied.map((c) => `Copied: ${c}`)];
  await writeFileAtomic(path.join(pDir, 'deliver-report.md'), md.join('\n') + '\n');
  log(`${pass ? '✔' : '✖'} Deliverables in ${R.seconds} s → deliver-report.md`);
  return { ...R, report: path.join(pDir, 'deliver-report.md') };
}
