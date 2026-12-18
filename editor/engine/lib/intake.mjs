// M1 Intake: inbox/<job>/ -> projects/<job>/ with probed, synced, proxied, sheeted media.
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, BeneficError, log, ensureDir, exists, writeJSON, readJSON, writeFileAtomic, fingerprint,
  slug, naturalCompare, pool, fmtTime, fmtBytes,
} from './util.mjs';
import { extKind, probe, checkVfr } from './probe.mjs';
import { extractWav, decodeMono, peaks, levelStats, syncEnvelope } from './audio.mjs';
import { syncEnvelopes, measureDrift } from './sync.mjs';
import { makeProxy, makeFilmstrip, makeSheets, pickEncoder } from './visuals.mjs';
import { inboxDir, projectDir, loadProject, saveProject } from './project.mjs';

export const ROLES = ['raw', 'audio', 'broll', 'music'];
const ROLE_ALIASES = {
  raw: 'raw', 'a-roll': 'raw', aroll: 'raw', footage: 'raw', video: 'raw', camera: 'raw', cam: 'raw',
  audio: 'audio', recorder: 'audio', voice: 'audio', mic: 'audio', sound: 'audio', vo: 'audio',
  broll: 'broll', 'b-roll': 'broll', 'b roll': 'broll', images: 'broll', stills: 'broll',
  music: 'music', songs: 'music', bed: 'music',
};
const ROLE_SHORT = { raw: 'raw', audio: 'aud', broll: 'brl', music: 'mus' };
const SYNC_RATE = 8000;  // decode rate for analysis
const ENV_HOP = 32;      // -> 250 Hz envelope (4 ms)

/** Create the inbox folder structure for a new job. */
export async function newJob(job) {
  const dir = inboxDir(job);
  for (const r of ROLES) await ensureDir(path.join(dir, r));
  return { job, inbox: dir, folders: ROLES.map((r) => path.join(dir, r)) };
}

// Camera-card housekeeping folders (Sony PRIVATE/M4ROOT etc.): thumbnails, low-res sub clips, databases.
const SKIP_DIRS = new Set(['thmbnl', 'sub', 'general', 'avf_info', 'database', 'misc', 'cache', '$recycle.bin', 'system volume information', 'fetch-extras']);
// Sidecars kept with their media but not decoded: Sony XML metadata, Audacity projects/autosaves.
const SIDECAR_RE = /(\.fetch\.json|\.xml|\.aup3|\.aup|\.aup3-wal|\.aup3-shm|\.xmp|\.thm|\.bim)$/i;

/** Walk the job folder and assign each media file a role. */
async function scanInbox(dir) {
  const found = []; const skipped = []; const sidecars = [];
  async function walk(d, role) {
    for (const ent of await fsp.readdir(d, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name.startsWith('~') || /\.(tmp|part)$/i.test(ent.name)) continue;
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name.toLowerCase())) { skipped.push(`${path.relative(dir, p)}\\ (camera housekeeping folder)`); continue; }
        const r = role || ROLE_ALIASES[ent.name.toLowerCase()] || null;
        await walk(p, r || (d === dir ? null : role));
        continue;
      }
      if (SIDECAR_RE.test(ent.name)) { sidecars.push(path.relative(dir, p)); continue; }
      const kind = extKind(p);
      if (!kind) { if (!/^readme/i.test(ent.name) && !/^vocab\.txt$/i.test(ent.name)) skipped.push(path.relative(dir, p)); continue; }
      const r = role || (kind === 'video' ? 'raw' : kind === 'audio' ? 'audio' : 'broll');
      found.push({ path: p, rel: path.relative(dir, p), name: ent.name, role: r, extKind: kind });
    }
  }
  await walk(dir, null);
  return { found, skipped, sidecars };
}

/** Ids are R01-name, A01-nameâ€¦ by sort order. BE1 #19: a file the last intake already had keeps its id (a plan refers to
 *  clips by id), and a file added later gets the next free number, so adding a file never renumbers the others. */
export function assignIds(files, prev = []) {
  const byRole = {};
  for (const f of files) (byRole[f.role] ||= []).push(f);
  const used = new Set();
  const had = new Map(prev.filter((a) => a?.rel && a?.id).map((a) => [a.rel.toLowerCase(), a]));
  for (const f of files) { const p = had.get(f.rel.toLowerCase()); if (p && p.role === f.role && !used.has(p.id)) { f.id = p.id; used.add(p.id); } }
  for (const [role, list] of Object.entries(byRole)) {
    list.sort((a, b) => naturalCompare(a.rel, b.rel));
    const pre = ROLE_SHORT[role], taken = new Set([...used].map((id) => (id.startsWith(pre) ? parseInt(id.slice(pre.length), 10) : NaN)).filter((n) => n > 0));
    let n = 0;
    for (const f of list) {
      if (f.id) continue;
      do n++; while (taken.has(n));
      let id = `${pre}${String(n).padStart(2, '0')}-${slug(path.parse(f.name).name)}`;
      while (used.has(id)) id += 'x';
      used.add(id); f.id = id;
    }
  }
  return files;
}

function warningsFor(a) {
  const w = [];
  const p = a.probe;
  if (!p.ok) { w.push({ level: 'error', code: 'unreadable', msg: `Can't read this file: ${p.error}` }); return w; }
  if (a.role === 'raw' && p.kind !== 'video') w.push({ level: 'warn', code: 'role', msg: `In raw/ but it's ${p.kind}. Move it to the right folder.` });
  if ((a.role === 'audio' || a.role === 'music') && p.kind === 'video') w.push({ level: 'info', code: 'role', msg: 'Video file in an audio folder; only its sound will be used.' });
  if (p.kind === 'video') {
    if (a.vfr?.vfr) {
      const target = Math.round(a.vfr.measuredFps) >= 50 ? 60 : Math.round(a.vfr.measuredFps) >= 28 ? 30 : 25;
      w.push({ level: 'warn', code: 'vfr', msg: `Variable frame rate (${(a.vfr.offShare * 100).toFixed(1)}% of frames off-beat). Cuts can drift against audio.`,
        fix: `ffmpeg -i "${a.rel}" -fps_mode cfr -r ${target} -c:v libx264 -crf 16 -c:a copy "${path.parse(a.name).name}-cfr.mp4"` });
    }
    if (p.hdr) w.push({ level: 'warn', code: 'hdr', msg: `HDR (${p.video.colorTransfer || p.video.colorPrimaries}). Tone-mapped to SDR bt709 (hable) in the proxies, the full cut and the export alike.` });
    if (p.video.rotation) w.push({ level: 'info', code: 'rotation', msg: `Rotated ${p.video.rotation}°. Shown upright (${p.video.width}×${p.video.height}).` });
    if (a.role === 'raw' && !p.audio.length) w.push({ level: 'warn', code: 'no-audio', msg: 'No audio track. Put the matching recorder file in audio/.' });
    if (p.alpha) w.push({ level: 'info', code: 'alpha', msg: 'Has an alpha channel.' });
    if (p.video.fps && (p.video.fps.value < 20 || p.video.fps.value > 120)) w.push({ level: 'warn', code: 'fps', msg: `Unusual frame rate ${p.video.fps.value.toFixed(3)}.` });
  }
  if (a.levels && a.levels.peakDb > -0.3) w.push({ level: 'warn', code: 'clipping', msg: `Audio peaks at ${a.levels.peakDb} dBFS, may be clipped.` });
  if (a.levels && a.role !== 'music' && a.levels.speechDb < -40) w.push({ level: 'warn', code: 'quiet', msg: `Very quiet audio (loud parts ≈ ${a.levels.speechDb} dBFS). Audio polish will need to lift it.` });
  return w;
}

/**
 * Run intake for a job.
 * opts: { force, proxies=true, sync=true, sheets=true, jobs=2 }
 */
export async function intake(job, opts = {}) {
  const o = { force: false, proxies: true, sync: true, sheets: true, jobs: 2, ...opts };
  const inDir = inboxDir(job);
  if (!exists(inDir)) throw new BeneficError(`No inbox folder for "${job}"`, `Run: benefic new ${job}  then drop footage into inbox\\${job}\\raw (and audio/, broll/, music/).`);
  const pDir = projectDir(job);
  const t0 = Date.now();

  log(`▶ Intake "${job}"`);
  const scanned = await scanInbox(inDir);
  // files set aside (e.g. an older mic export replaced with `benefic add-mic --replace`): kept in the inbox, not used
  const excluded = new Set(((await loadProject(job)).excluded || []).map((r) => r.toLowerCase()));
  const found = scanned.found.filter((f) => !excluded.has(f.rel.toLowerCase()));
  const skipped = [...scanned.skipped, ...scanned.found.filter((f) => excluded.has(f.rel.toLowerCase())).map((f) => `${f.rel} (set aside: project.json "excluded")`)];
  const sidecars = scanned.sidecars;
  if (!found.length) throw new BeneficError('No media files found in the inbox', `Put video in inbox\\${job}\\raw (audio in audio/, b-roll in broll/, music in music/).`);
  assignIds(found, ((await readJSON(path.join(projectDir(job), 'analysis', 'media.json'))) || {}).assets || []);   // BE1 #19: ids stay put (even with --force)

  const project = await loadProject(job);
  project.stages.intake = { status: 'running', at: new Date().toISOString() };
  await ensureDir(pDir);
  await saveProject(project);

  const prevMedia = (!o.force && await readJSON(path.join(pDir, 'analysis', 'media.json'))) || { assets: [] };
  const prevSync = await readJSON(path.join(pDir, 'analysis', 'sync.json'));
  const prevByPath = new Map(prevMedia.assets.map((a) => [a.rel, a]));

  // 1. Fingerprint + probe (+ VFR check), reusing previous results when the file is unchanged.
  log(`  probing ${found.length} file(s)…`);
  const assets = await pool(found, 4, async (f) => {
    const fp = await fingerprint(f.path);
    const prev = prevByPath.get(f.rel);
    if (prev && prev.fingerprint === fp && prev.id === f.id) return { ...prev, path: f.path, reused: true };
    const pr = await probe(f.path);
    const a = { id: f.id, role: f.role, name: f.name, rel: f.rel, path: f.path, fingerprint: fp, probe: pr, outputs: {} };
    if (pr.ok && pr.kind === 'video') a.vfr = await checkVfr(f.path);
    return a;
  });

  // 2. Analysis audio (48 kHz mono WAV), peaks, levels, sync envelopes.
  const audioDir = path.join(pDir, 'analysis', 'audio');
  const peaksDir = path.join(pDir, 'analysis', 'peaks');
  await ensureDir(audioDir); await ensureDir(peaksDir);
  const envs = new Map();
  const withAudio = assets.filter((a) => a.probe.ok && a.probe.audio.length && a.role !== 'broll');
  log(`  analysing audio on ${withAudio.length} file(s)…`);
  await pool(withAudio, 3, async (a) => {
    const wav = path.join(audioDir, `${a.id}.wav`);
    const pk = path.join(peaksDir, `${a.id}.json`);
    const needWav = !a.reused || !exists(wav);
    if (needWav) await extractWav(a.path, wav, a.probe.audio[0].index);
    const needEnv = o.sync && (a.role === 'raw' || a.role === 'audio');
    if (needWav || !exists(pk) || !a.levels || needEnv) {
      const s = await decodeMono(wav, SYNC_RATE);
      if (needWav || !exists(pk)) await writeJSON(pk, { rate: 100, data: peaks(s, SYNC_RATE, 100) });
      a.levels = levelStats(s, SYNC_RATE);
      if (needEnv) envs.set(a.id, syncEnvelope(s, SYNC_RATE, ENV_HOP));
    }
    a.outputs.wav = path.relative(pDir, wav);
    a.outputs.peaks = path.relative(pDir, pk);
  });

  // 3. Sync: each raw clip with sound against each separate audio file.
  const raws = assets.filter((a) => a.role === 'raw' && a.probe.ok && a.probe.kind === 'video');
  const recorders = assets.filter((a) => a.role === 'audio' && envs.has(a.id));
  const sync = { method: 'envelope cross-correlation (250 Hz log-energy, floor-flattened, 1 s high-pass)', convention: 'recorderTime = clipTime + offsetSec', pairs: [], clips: {} };
  if (o.sync && recorders.length) {
    log(`  syncing ${raws.length} clip(s) to ${recorders.length} audio file(s)…`);
    for (const c of raws) {
      const ce = envs.get(c.id);
      if (!ce) { sync.clips[c.id] = { status: 'no-camera-audio', note: 'Clip has no sound to sync from. Line it up by hand or with a slate.' }; continue; }
      let best = null;
      for (const r of recorders) {
        const re = envs.get(r.id);
        const res = syncEnvelopes(re.env, ce.env, re.rate);
        const pair = { clip: c.id, audio: r.id, ...res };
        if (res.confidence !== 'none') pair.drift = measureDrift(re.env, ce.env, re.rate, res.offsetSec);
        sync.pairs.push(pair);
        if (!best || rank(pair) > rank(best)) best = pair;
      }
      sync.clips[c.id] = best && best.confidence !== 'none'
        ? { status: 'synced', audio: best.audio, offsetSec: +best.offsetSec.toFixed(4), confidence: best.confidence, pearson: best.pearson, drift: best.drift || null }
        : { status: 'not-found', note: 'No recorder matched this clip. Check the right audio file is in audio/.' };
    }
  }
  function rank(p) { return (p.confidence === 'strong' ? 2 : p.confidence === 'ok' ? 1 : 0) * 10 + p.pearson; }

  // 4. Order the raw clips: by recorder offset when all sync to one recorder, else by camera
  //    creation time when every clip has one, else by filename.
  let orderBasis = 'filename';
  const synced = raws.filter((c) => sync.clips[c.id]?.status === 'synced');
  const oneRecorder = synced.length >= 2 && new Set(synced.map((c) => sync.clips[c.id].audio)).size === 1;
  const byName = (a, b) => naturalCompare(a.rel, b.rel);
  if (oneRecorder) {
    const rest = raws.filter((c) => !synced.includes(c)).sort(byName);
    synced.sort((a, b) => sync.clips[a.id].offsetSec - sync.clips[b.id].offsetSec);
    raws.splice(0, raws.length, ...synced, ...rest);
    orderBasis = rest.length ? `recorder offset (${rest.length} unsynced clip(s) last, by filename)` : 'recorder offset';
  } else if (raws.length > 1 && raws.every((c) => c.probe.creationTime)) { raws.sort((a, b) => Date.parse(a.probe.creationTime) - Date.parse(b.probe.creationTime) || byName(a, b)); orderBasis = 'camera creation time'; }
  else raws.sort(byName);

  // 5. Proxies, filmstrips, contact sheets.
  const videos = assets.filter((a) => a.probe.ok && a.probe.kind === 'video' && (a.role === 'raw' || a.role === 'broll'));
  if (o.proxies && videos.length) {
    const enc = await pickEncoder();
    log(`  building ${videos.length} proxy set(s) (${enc === 'nvenc' ? 'NVIDIA GPU' : 'CPU x264'})…`);
    let done = 0;
    await pool(videos, o.jobs, async (a) => {
      const px = path.join(pDir, 'proxies', `${a.id}.mp4`);
      const fs_ = path.join(pDir, 'analysis', 'filmstrips', `${a.id}.jpg`);
      const shDir = path.join(pDir, 'analysis', 'sheets', a.id);
      const fresh = a.reused && a.outputs.proxy && exists(px);
      if (!fresh) a.proxy = await makeProxy(a, px);
      if (!fresh || !exists(fs_)) a.filmstrip = await makeFilmstrip(a.proxy, fs_, a.probe.duration);
      if (o.sheets && a.role === 'raw' && (!fresh || !a.sheets || !exists(shDir))) a.sheets = await makeSheets(a.proxy, shDir, a.probe.duration);
      a.outputs.proxy = path.relative(pDir, px);
      a.outputs.filmstrip = path.relative(pDir, fs_);
      if (a.sheets) a.outputs.sheets = path.relative(pDir, shDir);
      log(`    ${++done}/${videos.length} ${a.name}`);
    });
  }

  // 6. Warnings, persist.
  for (const a of assets) a.warnings = warningsFor(a);
  const orderIndex = new Map(raws.map((c, i) => [c.id, i]));
  const media = {
    job, generated: new Date().toISOString(), inbox: path.relative(ROOT, inDir),
    orderBasis, rawOrder: raws.map((c) => c.id),
    assets: assets
      .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0) || naturalCompare(a.rel, b.rel))
      .map(({ reused, ...a }) => a),
    skipped,
    sidecars,
  };
  await writeJSON(path.join(pDir, 'analysis', 'media.json'), media);
  await writeJSON(path.join(pDir, 'analysis', 'sync.json'), sync);

  const errors = media.assets.filter((a) => a.warnings.some((w) => w.level === 'error'));
  const report = buildReport(job, media, sync, (Date.now() - t0) / 1000);
  await writeFileAtomic(path.join(pDir, 'intake-report.md'), report);

  project.stages.intake = {
    status: errors.length ? 'failed' : 'done', at: new Date().toISOString(),
    note: `${media.assets.length} files, ${raws.length} clip(s)${recorders.length ? `, ${synced.length}/${raws.length} synced` : ''}${errors.length ? `, ${errors.length} unreadable` : ''}`,
  };
  // the transcript only goes stale when the voice could have changed: other camera clips or mic files, or a new sync
  const voiceSig = (m, sy) => JSON.stringify([(m?.assets || []).filter((x) => x.role === 'raw' || x.role === 'audio').map((x) => `${x.id}:${x.fingerprint}`).sort(),
    Object.entries(sy?.clips || {}).map(([k, v]) => `${k}:${v.audio || ''}:${v.offsetSec != null ? Number(v.offsetSec).toFixed(3) : ''}`).sort()]);
  if (['done', 'approved'].includes(project.stages.transcribe?.status) && voiceSig(prevMedia, prevSync) !== voiceSig(media, sync)) project.stages.transcribe.status = 'stale';
  await saveProject(project);

  log(`✔ Intake done in ${((Date.now() - t0) / 1000).toFixed(1)} s → ${path.relative(ROOT, pDir)}`);
  return {
    job, project: pDir, report: path.join(pDir, 'intake-report.md'), orderBasis,
    counts: Object.fromEntries(ROLES.map((r) => [r, media.assets.filter((a) => a.role === r).length])),
    sync: sync.clips,
    warnings: media.assets.flatMap((a) => a.warnings.map((w) => ({ id: a.id, ...w }))),
    skipped,
  };
}

function buildReport(job, media, sync, secs) {
  const L = [];
  L.push(`# Intake report: ${job}`, '', `Generated ${media.generated.slice(0, 19).replace('T', ' ')} in ${secs.toFixed(1)} s. Inbox: \`${media.inbox}\``, '');
  for (const role of ROLES) {
    const list = media.assets.filter((a) => a.role === role);
    if (!list.length) continue;
    L.push(`## ${{ raw: 'Raw footage (A-roll)', audio: 'Separate audio', broll: 'B-roll', music: 'Music' }[role]}`, '');
    if (role === 'raw') L.push(`Order: **${media.orderBasis}**`, '');
    L.push('| id | file | length | picture | sound | notes |', '|---|---|---|---|---|---|');
    for (const a of list) {
      const p = a.probe;
      const pic = p.ok && p.kind === 'image' ? `image ${p.video.width}×${p.video.height}` : p.ok && p.video ? `${p.video.width}×${p.video.height} ${p.video.fps ? p.video.fps.value.toFixed(3).replace(/\.?0+$/, '') : '?'}fps ${p.video.codec}${p.hdr ? ' HDR' : ''}${a.vfr?.vfr ? ' VFR' : ''}` : (p.kind === 'image' ? 'image' : '-');
      const snd = p.ok && p.audio.length ? `${p.audio[0].channels}ch ${Math.round((p.audio[0].sampleRate || 0) / 1000)}k${a.levels ? `, loud ${a.levels.speechDb} dB, peak ${a.levels.peakDb} dB` : ''}` : '-';
      const s = sync.clips[a.id];
      const syncNote = s ? (s.status === 'synced' ? `synced to ${s.audio} at ${fmtTime(s.offsetSec)} (${s.confidence}, r=${s.pearson}${s.drift ? `, drift ${s.drift.driftMs} ms` : ''})` : s.note || s.status) : '';
      const notes = [syncNote, ...a.warnings.map((w) => `${w.level === 'error' ? '❌' : w.level === 'warn' ? '⚠️' : 'ℹ️'} ${w.msg}`)].filter(Boolean).join('<br>');
      L.push(`| ${a.id} | ${a.rel.replace(/\|/g, '\\|')} | ${p.ok ? (p.kind === 'image' ? '-' : fmtTime(p.duration)) : '?'} | ${pic} | ${snd} | ${notes} |`);
    }
    L.push('');
  }
  const fixes = media.assets.flatMap((a) => a.warnings.filter((w) => w.fix).map((w) => `- **${a.id}**: \`${w.fix}\``));
  if (fixes.length) L.push('## Suggested fixes', '', 'Run inside the inbox folder, then put the fixed file in place of the original and re-run intake.', '', ...fixes, '');
  if (media.sidecars?.length) L.push('## Sidecars (kept with the originals, not decoded)', '', ...media.sidecars.map((s) => `- ${s}`), '');
  if (media.skipped.length) L.push('## Skipped (not media)', '', ...media.skipped.map((s) => `- ${s}`), '');
  L.push('## Outputs', '', '- `analysis/media.json`: everything above, machine-readable',
    '- `analysis/sync.json`: every clip↔recorder match tried', '- `analysis/audio/*.wav`: 48 kHz mono analysis audio',
    '- `analysis/peaks/*.json`: waveform peaks (100/s)', '- `proxies/*.mp4`: 540p editing proxies (keyframe every 15 frames)',
    '- `analysis/filmstrips/*.jpg`: filmstrip sprites', '- `analysis/sheets/<id>/sheet-NN.jpg`: timestamped contact sheets for review', '',
    '## Next', '', 'M2 Transcription (not built yet).');
  return L.join('\n') + '\n';
}

/** List inbox jobs and project status. */
export async function listJobs() {
  const out = [];
  const inbox = path.join(ROOT, 'inbox');
  if (!exists(inbox)) return out;
  for (const ent of await fsp.readdir(inbox, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name.startsWith('_')) continue;
    const p = await readJSON(path.join(ROOT, 'projects', ent.name, 'project.json'));
    out.push({ job: ent.name, intake: p?.stages?.intake?.status || 'not started', note: p?.stages?.intake?.note || '' });
  }
  return out;
}

export { fmtBytes };
