// M44 rea-video breakdowns (JuneYaooo/rea-video, Apache-2.0, pinned in engine/vendor/rea-video, own venv engine/py/.venv-rea).
// benefic breakdown <video|url|folder> runs rea-video OFFLINE (no vision model, no paid call) and turns its breakdown.json
// into Benefic's shot list:
//   .cache/breakdowns/<id>/            rea-video's package: VIDEO.md + video/*.md, report.html, breakdown.json, stems, sfx, packaging/*.srt|ass
//   .cache/breakdowns/<id>/SHOTLIST.md one line a shot: time, shot size, camera, light, text on screen, what is said (+ shotlist.json)
//   .cache/breakdowns/<id>/benefic-map.json  cuts, captions (SRT/ASS), BPM, SFX hits: what the beat map / style tools read
//   --job <job>       also links it into projects/<job>/breakdowns/<id>.md
//   --style <name>    (M44c) a folder of reels → one rea block in presets/<name>/STYLE.md (lighting, camera, shot sizes, SFX,
//                     music) + presets/<name>/reference/rea-study.json; with no such preset, .cache/breakdowns/_studies/<name>/
// The vision-model route (Gemini or REA_VLM_*) sends frames to a third party and costs money: only with --vlm --yes-spend,
// keys only from environment variables; without them every VLM variable is blanked for the child process.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, PATHS, BeneficError, log, run, exists, ensureDir, readJSON, writeJSON, writeFileAtomic, fingerprint, slug, checkJobName } from './util.mjs';

export const REA_DIR = path.join(ROOT, 'engine', 'vendor', 'rea-video');
export const REA_PIN = '79840bd201216ffa040a9ac93d4eaf1a0cda0266';
export const REA_PY = process.env.BENEFIC_REA_PYTHON || path.join(ROOT, 'engine', 'py', '.venv-rea', 'Scripts', 'python.exe');
export const BREAKDOWNS = path.join(PATHS.cache, 'breakdowns');
const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const VLM_VARS = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'REA_VLM_API_KEY', 'REA_VLM_BASE_URL', 'REA_VLM_MODEL', 'REA_VLM_READER', 'REA_VLM_WHOLE_READER', 'REA_VLM_VIDEO_READER'];
const r2 = (x, d = 2) => (x == null || !isFinite(x) ? null : +Number(x).toFixed(d));
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; };

/** Child environment: models, memory and temp on Z:; certifi for model downloads; VLM keys blanked unless spending. */
export function reaEnv({ vlm = false } = {}) {
  const env = {
    REA_VIDEO_HOME: path.join(PATHS.cache, 'rea-video', 'home'), REA_VIDEO_MODELS: path.join(PATHS.models, 'rea-video'),
    PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', REA_VIDEO_LANG: 'en',
  };
  const cert = path.join(path.dirname(path.dirname(REA_PY)), 'Lib', 'site-packages', 'certifi', 'cacert.pem');
  if (exists(cert)) env.SSL_CERT_FILE = cert;   // anaconda's Python can't verify the model hosts without it (ASR download failed)
  if (!vlm) for (const k of VLM_VARS) env[k] = '';
  return env;
}

export async function reaCheck() {
  if (!exists(REA_PY)) throw new BeneficError('rea-video is not installed (engine/py/.venv-rea)', 'See docs/COMMANDS.md "## breakdown" (install): a separate venv on Z: from engine/py/requirements-rea.txt');
  const r = await run(REA_PY, ['-c', 'import rea_video, onnxruntime, cv2; print(onnxruntime.__version__)'], { env: reaEnv() });
  if (r.code !== 0) throw new BeneficError(`rea-video does not start (exit ${r.code})`, 'onnxruntime 1.32 segfaults on import here: engine\\py\\.venv-rea\\Scripts\\python.exe -m pip install onnxruntime==1.20.1');
  return { python: REA_PY, onnxruntime: r.stdout.trim(), pin: REA_PIN };
}

/** Paid-route estimate: calls only (rea-video caps per-shot calls at --max-vlm-shots, + ~8 for survey/whole/moments).
 *  The price per call is the user's own number (profile.json breakdown.vlmUsdPerCall); never guessed here. */
export async function vlmEstimate(shotsGuess, maxShots = 60) {
  const calls = Math.min(shotsGuess, maxShots) + 8;
  const per = (await readJSON(path.join(ROOT, 'profile.json')))?.breakdown?.vlmUsdPerCall ?? null;
  return { calls, usdPerCall: per, usd: per == null ? null : r2(calls * per, 2) };
}

/** A word list for the reel: its Benefic transcript beside it (<name>.transcript.json, WhisperX), else rea-video's own ASR. */
async function wordsFor(file) {
  const side = file.replace(/\.[^.]+$/, '.transcript.json');
  const tr = exists(side) ? await readJSON(side) : null;
  const w = (tr?.words || []).filter((x) => x.start != null && x.end != null);
  return w.length ? { words: w, from: path.basename(side) } : null;
}

async function resolveInput(input, opts) {
  if (/^https?:\/\//i.test(input)) {
    const { download } = await import('./fetch.mjs');
    const d = await download(input, { maxHeight: 1920, cookies: opts.cookies || null });
    const id = slug(`${d.info.id || 'url'}`).slice(0, 40) || 'url';
    const dir = await ensureDir(path.join(BREAKDOWNS, '_sources'));
    const file = path.join(dir, `${id}${path.extname(d.file)}`);
    await fsp.copyFile(d.file, file); await fsp.rm(d.dir, { recursive: true, force: true });
    return { file, url: input, title: d.info.title || null };
  }
  const file = path.resolve(input);
  if (!exists(file) || !fs.statSync(file).isFile()) throw new BeneficError(`No such video: ${input}`, 'Give a video file, a folder of reels, or a URL');
  return { file, url: null, title: null };
}

/** Run rea-video decompose once per video (cached by content fingerprint) and write Benefic's shot list + map. */
export async function breakdownOne(input, { job = null, vlm = false, yesSpend = false, force = false, cookies = null } = {}) {
  if (job) checkJobName(job);
  if (vlm && !yesSpend) {
    const e = await vlmEstimate(40);
    throw new BeneficError(`--vlm sends the reel's frames (and a low-res copy with sound) to Gemini / your REA_VLM_* model: about ${e.calls} calls${e.usd != null ? `, about $${e.usd}` : '; price per call unknown (set profile.json breakdown.vlmUsdPerCall)'}`,
      "Ask the user. If they say yes: the same command with --vlm --yes-spend (the key must already be in GEMINI_API_KEY or REA_VLM_*; never paste it). Without --vlm it's free and offline.");
  }
  if (vlm && !VLM_VARS.slice(0, 3).some((k) => (process.env[k] || '').trim())) throw new BeneficError('--vlm needs GEMINI_API_KEY (or REA_VLM_BASE_URL + REA_VLM_API_KEY + REA_VLM_MODEL) in the environment', 'setx GEMINI_API_KEY <key> in your own terminal, restart Claude Code; never paste it in the chat. Or leave out --vlm (offline).');
  await reaCheck();
  const src = await resolveInput(input, { cookies });
  const fp = await fingerprint(src.file);
  const id = `${slug(path.basename(src.file).replace(/\.[^.]+$/, '')).slice(0, 40) || 'video'}-${fp.split('-')[1].slice(0, 6)}`;
  const dir = path.join(BREAKDOWNS, id);
  const tr = await wordsFor(src.file);
  const bj = path.join(dir, 'breakdown.json');
  const meta = (await readJSON(path.join(dir, 'benefic-breakdown.json'))) || {};
  const stale = force || !exists(bj) || meta.fingerprint !== fp || meta.pin !== REA_PIN || (vlm && !meta.vlm);
  if (stale) {
    await ensureDir(dir);
    const args = ['-m', 'rea_video', 'decompose', src.file, '-o', dir, '--lang', 'en', '--ocr-lang', 'en', vlm ? '--vlm' : '--no-vlm'];
    if (tr) args.push('--no-asr');   // the WhisperX transcript is better than SenseVoice for English: we merge ours below
    log(`▶ rea-video decompose ${path.basename(src.file)} (offline${vlm ? ' + VLM' : ''}; a 1-2 min reel takes ~5-7 min on CPU)…`);
    const t0 = Date.now();
    const res = await run(REA_PY, args, { env: reaEnv({ vlm }), onStderr: (s) => { for (const l of s.split(/\r?\n/)) if (/ (INFO|WARNING|ERROR) (detected|done|separating|packaging|transcrib|speech|rendered)/.test(l)) log('  ' + l.replace(/^\S+ /, '')); } });
    if (res.code !== 0 || !exists(bj)) throw new BeneficError(`rea-video failed (exit ${res.code}): ${res.stderr.trim().split(/\r?\n/).slice(-3).join(' | ')}`, 'Run it by hand to see the whole log: engine\\py\\.venv-rea\\Scripts\\python.exe -m rea_video decompose <video> -o <dir> --no-vlm');
    await writeJSON(path.join(dir, 'benefic-breakdown.json'), { fingerprint: fp, pin: REA_PIN, vlm, source: src.file, url: src.url, title: src.title, seconds: Math.round((Date.now() - t0) / 1000), at: new Date().toISOString() });
  } else log(`  breakdown cached: ${path.relative(ROOT, dir)}`);
  const B = JSON.parse(await fsp.readFile(bj, 'utf8'));
  const list = shotList(B, tr?.words || speechWords(B));
  list.transcript = tr ? tr.from : B.speech?.ok ? 'rea-video ASR (SenseVoice, unchecked)' : 'none';
  const map = beneficMap(B, dir);
  await writeJSON(path.join(dir, 'shotlist.json'), list);
  await writeJSON(path.join(dir, 'benefic-map.json'), map);
  const md = shotListMd(list, map, dir, src);
  await writeFileAtomic(path.join(dir, 'SHOTLIST.md'), md);
  let linked = null;
  if (job) {
    if (!exists(path.join(ROOT, 'projects', job))) throw new BeneficError(`No job "${job}"`, 'benefic jobs lists them; or leave out --job');
    linked = path.join(await ensureDir(path.join(ROOT, 'projects', job, 'breakdowns')), `${id}.md`);
    await writeFileAtomic(linked, `<!-- benefic breakdown: a copy; the package lives in ${path.relative(ROOT, dir)} -->\n${md}`);
  }
  return { id, dir, file: src.file, cached: !stale, shots: list.shots.length, list, map, videoMd: path.join(dir, 'VIDEO.md'), report: path.join(dir, 'report.html'), shotlist: path.join(dir, 'SHOTLIST.md'), linked };
}

const speechWords = (B) => (B.speech?.lines || []).flatMap((l) => (l.text ? [{ text: l.text, start: l.start, end: l.end }] : []));

const MADE = { live_action: 'filmed', ai_video: 'AI video?', avatar: 'avatar?', cg_3d: '3D?', code_render: 'graphic/card', screen_capture: 'screen rec', still_motion: 'still + move', static_hold: 'still', anim_2d: '2D anim', stop_motion: 'stop motion', film_footage: 'film clip' };

/** breakdown.json → one row a shot (the measured fields; rea-video's "made with" guess is kept but marked unconfirmed). */
export function shotList(B, words = []) {
  const shots = (B.shots || []).map((s, i) => {
    const A = s.aspects || {}, fr = A.framing?.result || {}, cam = A.camera?.result || {}, li = A.lighting?.result || {};
    const text = []; for (const t of s.text?.tracks || []) for (const x of t.texts || []) if (x && !text.includes(x)) text.push(x);
    const said = words.filter((w) => w.start >= s.start && w.start < s.end).map((w) => w.text).join(' ').replace(/\s+([,.!?])/g, '$1').trim();
    return {
      n: i + 1, start: r2(s.start, 3), end: r2(s.end, 3), dur: r2(s.duration, 2), transition: s.transition_in || 'cut',
      shotSize: fr.shot_size || null, subject: fr.subject || null, position: fr.position || null,
      camera: [cam.support, cam.move].filter(Boolean).join(', ') || null,
      light: li.key_direction ? `${li.quality?.split(' (')[0] || ''}${li.quality ? ', ' : ''}${li.key_direction.split(' (')[0]}${li.color_temp ? `, ${li.color_temp.split(' (')[0]}` : ''}` : null,
      textOnScreen: text.slice(0, 6), textKinds: [...new Set((s.text?.tracks || []).map((t) => `${t.kind}@${t.band}`))],
      said, made: s.base?.label ? { guess: s.base.label, as: MADE[s.base.label] || s.base.label, p: r2(s.base.confidence, 2), confirmed: !!(s.vlm && Object.keys(s.vlm).length) } : null,
      sheet: s.assets?.sheet || null,
    };
  });
  const dur = B.source?.duration || B.summary?.duration || (shots.at(-1)?.end ?? 0);
  return { duration: r2(dur, 2), cutsPerMin: dur ? r2((shots.length - 1) / (dur / 60), 1) : null, medianShot: median(shots.map((s) => s.dur)), shots };
}
const median = (a) => { const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };

/** What the beat map and style tools read: cuts, captions files, music + BPM, SFX hits (all rea-video's measurements). */
export function beneficMap(B, dir) {
  const A = B.audio || {}, P = B.packaging || {};
  const sfx = (B.audio_plan?.sfx_merged || A.sfx?.events || []).map((e) => ({ t: r2(e.t, 3), type: e.type || null, confidence: e.confidence || null, on: e.on?.what || e.anchor || null, clip: e.clip || null }));
  const bpm = A.tempo_bpm && typeof A.tempo_bpm === 'object' ? (A.tempo_bpm.bpm ?? A.tempo_bpm.value ?? null) : A.tempo_bpm ?? null;
  const rel = (f) => (f && exists(path.join(dir, f)) ? f : null);
  return {
    about: 'M44 rea-video measurements for Benefic (offline). SFX are signal candidates (confidence low = unconfirmed); made-with guesses are not used.',
    cuts: (B.shots || []).slice(1).map((s) => r2(s.start, 3)),
    transitions: (B.shots || []).slice(1).map((s) => ({ t: r2(s.start, 3), kind: s.transition_in || 'cut' })).filter((x) => x.kind !== 'cut'),
    captions: { srt: rel(P.files?.srt), ass: rel(P.files?.ass), lines: (P.text_cues || []).filter((c) => /subtitle/.test(c.kind || '')).length || null },
    music: { present: !!A.music?.present, share: r2(A.music?.ratio, 2), bpm: r2(bpm, 1), beatSyncedEdit: A.beat_synced_edit ?? null, cutsOnOnset: r2(A.cuts_on_onset_ratio, 2) },
    voice: { present: !!A.voice?.present, share: r2(A.voice?.ratio, 2), genderHint: A.voice?.gender_hint || null },
    sfx, sfxPerMin: A.duration ? r2(sfx.length / (A.duration / 60), 1) : null,
    look: Object.fromEntries(['framing', 'camera', 'lighting', 'grade', 'editing'].map((k) => [k, (B.aspects?.[k]?.lines || [])[0] || null])),
  };
}

function shotListMd(L, M, dir, src) {
  const esc = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ');
  const rows = L.shots.map((s) => `| ${s.n} | ${fmt(s.start)}-${fmt(s.end)} | ${s.dur} | ${esc(s.transition)} | ${esc(s.shotSize || '-')} | ${esc(s.camera || '-')} | ${esc(s.light || '-')} | ${esc(s.textOnScreen.slice(0, 3).join(' / ')).slice(0, 60) || '-'} | ${esc(s.said).slice(0, 90) || '-'} | ${s.made ? `${s.made.as.replace(/\?$/, '')} ${Math.round(s.made.p * 100)}%${s.made.confirmed ? '' : '?'}` : '-'} |`);
  return [`# Shot list: ${path.basename(src.file)}`, '',
    `${L.shots.length} shots in ${L.duration} s (${L.cutsPerMin} cuts/min, median shot ${L.medianShot} s). Transcript: ${L.transcript}. Measured by rea-video ${REA_PIN.slice(0, 7)} offline (no vision model).`, '',
    ...(() => { const S = reaStudy([{ name: 'x', list: L, map: M }]), p = (a) => a.slice(0, 3).map((x) => `${x.k} ${Math.round(x.share * 100)} %`).join(', ') || '-';
      return [`- Look (per shot, by shot time): light ${p(S.light)}; shot ${p(S.shotSizes)}; camera ${p(S.camera)}; transitions ${p(S.transitions)}`,
        "- rea-video's whole-video look lines (VIDEO.md / video/look.md) only cover the shots it calls filmed; on phone talking heads that can be one insert, so read the per-shot columns instead."]; })(),
    `- Sound: voice ${M.voice.present ? `${Math.round(M.voice.share * 100)} %` : 'no'}; music ${M.music.present ? `yes${M.music.bpm ? `, ${M.music.bpm} BPM` : ''}` : 'not detected'}; ${M.sfx.length} SFX candidates (${M.sfxPerMin}/min, unconfirmed)`,
    `- Captions: ${M.captions.srt ? `${M.captions.srt}${M.captions.ass ? ` + ${M.captions.ass}` : ''} (OCR: spelling is rough)` : 'none found'}`, '',
    '| # | time | s | in | shot | camera | light | text on screen (OCR) | said | made? |', '|---|---|---|---|---|---|---|---|---|---|', ...rows, '',
    '"made?" is rea-video\'s offline guess from pixel statistics. It is often wrong on phone footage (talking heads read as "AI video"): never use it without looking.',
    `Package: ${path.relative(ROOT, dir)} (VIDEO.md for agents, report.html for people, storyboard.jpg, shots/*.jpg, sfx/*.wav, packaging/).`, ''].join('\n');
}

// ---------- M44c: many reels → a style's lighting / camera / SFX rules ----------
export async function expandReels(input) {
  const p = path.resolve(input);
  if (exists(p) && fs.statSync(p).isDirectory()) return (await fsp.readdir(p)).filter((x) => VIDEO.test(x)).sort().map((x) => path.join(p, x));
  return [input];
}

const share = (list, f, wf = () => 1) => { const c = {}; let n = 0; for (const x of list) { const k = f(x); if (k == null) continue; const w = wf(x); c[k] = (c[k] || 0) + w; n += w; } return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, share: r2(v / n, 2) })); };

/** Many breakdowns → majority lighting, camera, shot sizes, transitions, SFX, music; every number from rea-video's own measures. */
export function reaStudy(items) {
  const shots = items.flatMap((it) => it.list.shots.map((s) => ({ ...s, reel: it.name })));
  const maps = items.map((it) => it.map);
  const top = (a) => a.slice(0, 3).map((x) => `${x.k} ${Math.round(x.share * 100)} %`).join(', ');
  const sfxTypes = share(maps.flatMap((m) => m.sfx), (e) => e.type);
  const S = {
    reels: items.length, shots: shots.length,
    shotSizes: share(shots, (s) => s.shotSize, (s) => s.dur), camera: share(shots, (s) => s.camera || 'fixed', (s) => s.dur),
    light: share(shots, (s) => s.light, (s) => s.dur), transitions: share(shots.filter((s) => s.n > 1), (s) => s.transition),
    cutsPerMin: median(items.map((it) => it.list.cutsPerMin)), medianShot: median(items.map((it) => it.list.medianShot)),
    sfxPerMin: median(maps.map((m) => m.sfxPerMin)), sfxTypes, music: maps.filter((m) => m.music.present).length, bpm: median(maps.map((m) => m.music.bpm)),
    lookLines: items.map((it) => ({ reel: it.name, ...it.map.look })),
  };
  const rules = [];
  if (S.light[0]) rules.push(`Light: ${S.light[0].k} (${Math.round(S.light[0].share * 100)} % of shot time across ${S.reels} reels).`);
  if (S.shotSizes[0]) rules.push(`Framing: mostly ${S.shotSizes[0].k} (${top(S.shotSizes)}).`);
  if (S.camera[0]) rules.push(`Camera: ${top(S.camera)}.`);
  const nonCut = S.transitions.filter((t) => t.k !== 'cut');
  rules.push(nonCut.length ? `Transitions: ${top(S.transitions)}.` : 'Transitions: hard cuts only.');
  if (S.sfxPerMin != null) rules.push(`SFX: about ${S.sfxPerMin} candidate hits a minute${sfxTypes.length ? ` (${top(sfxTypes)})` : ''}; confirm by ear before copying the density.`);
  rules.push(S.music * 2 >= S.reels ? `Music bed in ${S.music} of ${S.reels} reels${S.bpm ? `, ~${S.bpm} BPM` : ''}.` : `No music bed in ${S.reels - S.music} of ${S.reels} reels.`);
  S.rules = rules;
  return S;
}

/** STYLE.md: a rea block (rewritten on every run) beside M43's study block; standing rules are left alone (Claude/user add them). */
export async function writeReaBlock(file, S, names, date = new Date().toISOString().slice(0, 10)) {
  let md = exists(file) ? await fsp.readFile(file, 'utf8') : '';
  const pct = (a) => a.slice(0, 4).map((x) => `${x.k} ${Math.round(x.share * 100)} %`).join(', ') || '-';
  const block = ['<!-- rea:start (benefic breakdown --style: rewritten on every run) -->', `## rea-video breakdown of ${S.reels} reels (${date})`, '',
    `Reels: ${names.join(', ')}. ${S.shots} shots, ${S.cutsPerMin} cuts/min (median), median shot ${S.medianShot} s. Measured offline by rea-video ${REA_PIN.slice(0, 7)}; nothing here was looked at yet.`, '',
    '| | Share of shot time (all reels) |', '|---|---|', `| Lighting | ${pct(S.light)} |`, `| Shot size | ${pct(S.shotSizes)} |`, `| Camera | ${pct(S.camera)} |`, `| Transitions (share of cuts) | ${pct(S.transitions)} |`,
    `| SFX | ${S.sfxPerMin ?? '-'} candidates/min (median); types ${pct(S.sfxTypes)} |`, `| Music | ${S.music} of ${S.reels} reels${S.bpm ? `, ${S.bpm} BPM median` : ''} |`, '',
    '### Suggested rules (draft: Claude checks them against the sheets, the user confirms before they become standing rules)', ...S.rules.map((x) => `- ${x}`), '',
    '_Per-reel packages: .cache/breakdowns/<id>/ (VIDEO.md, SHOTLIST.md, storyboard.jpg). rea-video\'s "AI video" guesses on phone footage are not used._', '<!-- rea:end -->'].join('\n');
  md = /<!-- rea:start[\s\S]*?<!-- rea:end -->/.test(md) ? md.replace(/<!-- rea:start[\s\S]*?<!-- rea:end -->/, block) : `${md.trimEnd()}\n\n${block}\n`;
  await fsp.writeFile(file, md.replace(/^\n+/, ''));
  return file;
}

/** benefic breakdown <folder> --style <name>: every reel (cached), then the rea block. */
export async function breakdownStudy(input, style, { max = 12, presetDir = path.join(ROOT, 'presets'), ...opts } = {}) {
  const files = (await expandReels(input)).slice(0, max);
  if (!files.length) throw new BeneficError('No videos in that folder', 'Point --style at a folder of reels (mp4/mov/webm)');
  const items = [];
  for (const f of files) { const r = await breakdownOne(f, opts); items.push({ name: path.basename(f).replace(/\.[^.]+$/, ''), id: r.id, list: r.list, map: r.map }); }
  const S = reaStudy(items);
  const name = slug(style);
  const pdir = path.join(presetDir, name);
  const into = exists(path.join(pdir, 'preset.json')) ? pdir : await ensureDir(path.join(BREAKDOWNS, '_studies', name));
  const refDir = into === pdir ? await ensureDir(path.join(pdir, 'reference')) : into;
  await writeJSON(path.join(refDir, 'rea-study.json'), { at: new Date().toISOString(), pin: REA_PIN, reels: items.map((i) => ({ name: i.name, id: i.id })), ...S });
  const md = await writeReaBlock(path.join(into, into === pdir ? 'STYLE.md' : 'STUDY.md'), S, items.map((i) => i.name));
  return { style: name, inPreset: into === pdir, md, study: S, reels: items.map((i) => ({ name: i.name, id: i.id, shots: i.list.shots.length })) };
}
