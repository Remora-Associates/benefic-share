// M9 SFX & music. "Sound is felt, not heard."
//   benefic sound <job> --suggest   rule cues for every graphic (landing by kind, a sound per item, swipes on full-screen panels,
//                                   a riser into the biggest reveal) + the music plan → sound/cues.json, sound/sound.json
//   benefic sound <job>             SFX stem + music bed (cut on bars, drop on the reveal, ducked under the voice) → master
//                                   -14 LUFS / -1.5 dBTP measured from the written file → conform/cut-mix.mp4, sound/stems/*, sound-report.md
// Rules from Club place_sfx.py / mix_music.py (levels relative to the voice's loudest 23 ms, 0.15 s minimum gap, bed 19.5 LU
// under the voice, sidechain duck), the pack's mix.py (never on cuts, a density cap) and MGAE music.mjs (cut on bar lines).
// sound/cues.json (Claude edits; the Studio SFX lane / Sound tab too):
//   {"cues": [{"id":"S01", "anchor":{"g":"B07","ev":"land"|"item"|"exit","i":1}, "role":"swish", "file":null, "trimDb":0,
//              "nudge":0, "why":"…", "auto":true, "off":false}, {"id":"S20", "t":33.2, "role":"pop", "auto":false}]}
//   anchor = follows the graphic when it moves; t = a fixed second of the cut. file null = the next sound of that role.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, runOk, run, log, ensureDir, readJSON, writeJSON, writeFileAtomic, exists, renameRetry } from './util.mjs';
import { stageSettings } from './preset.mjs';
import { loadProject, saveProject, projectDir, staleAfter } from './project.mjs';
import { sfxIndex, byRole, SFX_DIR } from './sfxlib.mjs';
import { beatGrid, strongHits } from './musicbeats.mjs';
import { readWav } from './audio.mjs';

const SR = 48000;
export const SOUND_DEFAULTS = {
  sfx: {
    enabled: true,
    levelDb: 0,            // every SFX up/down together
    shiftDb: -8,           // Club: measured shipped-short levels are hot; felt, not heard
    minGap: 0.15, cutGuard: 0.06, maxPerMin: 22, landOffset: 0.04,
    onHits: 'auto',        // M52: a cue within this many s of a strong music hit moves onto it; 'auto' = 0.08 when the beat map snapped graphics to hits, else off; 0 = off
    landing: { hero_word: 'impact', tag: 'pop', count: 'swish', list: 'pop', logos: 'pop', stat: 'whoosh', diagram: 'swish', cta: 'ding', quote: 'pop', shot: 'shutter', screenshot: 'shutter', default: 'pop' },
    fullscreen: { in: 'swipe-in', out: 'swipe-out' },
    steps: { list: 'click', count: 'pop', diagram: 'click', logos: 'click', stat: 'tick', cta: 'pluck' },
    // M23: by meaning, every role the pack has; kinds ["*"] = any graphic kind
    keywords: [
      { match: '\\$|£|€|money|revenue|cash|profit|sales|paid|price|income|dollars?|pounds?|cost', role: 'money', kinds: ['stat','hero_word','count'] },
      { match: 'mistake|wrong|fail|myth|error|broken|never do', role: 'error', kinds: ['hero_word','tag'] },
      { match: '\\bAI\\b|software|code|tech|automat|algorithm|robot', role: 'glitch', kinds: ['hero_word','tag'] },
      { match: 'notification|message|\\bDMs?\\b|inbox|email|text(ed)? me|ping|alert', role: 'notify', kinds: ['*'] },
      { match: '\\?|\\bwhy\\b|\\bhow come\\b|question|wonder|what if', role: 'question', kinds: ['hero_word','tag','quote'] },
      { match: '\\bclock|tick|minutes?\\b|seconds?\\b|hours?\\b|deadline|time(r)?\\b|countdown|every day|daily', role: 'tick', kinds: ['*'] },
      { match: 'glass|crystal|\\bclear\\b|transparent|shatter', role: 'glass', kinds: ['*'] },
      { match: 'heart|nervous|scared|fear|anxious|pressure|tense', role: 'heartbeat', kinds: ['*'] },
      { match: '\\bpage|book|read(ing)?\\b|document|chapter|notes?\\b', role: 'page', kinds: ['*'] },
      { match: 'paper|contract|letter|receipt|invoice|\\bform\\b|sign(ed)?\\b', role: 'paper', kinds: ['*'] },
      { match: 'zap|electric|energy|power|instant(ly)?|lightning|boost|\\bfast\\b', role: 'zap', kinds: ['hero_word','tag','stat'] },
      { match: 'funny|joke|laugh|lol|ridiculous|crazy|weird|silly', role: 'funny', kinds: ['*'] },
      { match: '\\bbell|\\bring\\b|alarm|wake up|announce', role: 'bell', kinds: ['*'] },
      { match: 'computer|laptop|screen|website|app\\b|dashboard|click', role: 'computer', kinds: ['*'] },
      { match: 'scroll|feed|swipe|timeline|reels?\\b|tiktok|instagram', role: 'scroll', kinds: ['*'] },
      { match: 'photo|picture|camera|snap|shot\\b|screenshot', role: 'shutter', kinds: ['*'] },
      { match: 'switch|toggle|turn (it )?(on|off)|flip', role: 'switch', kinds: ['*'] },
      { match: 'huge|massive|biggest|insane|million|explode|game.?changer', role: 'boom', kinds: ['hero_word','stat','count'] },
      { match: 'correct|right answer|yes\\b|done|success|win(ner)?|approved', role: 'ding', kinds: ['*'] },
    ],
    riser: true, reveal: 'auto',
    maxDur: 3.0,           // longer files are skipped for a role (risers/tension may be up to 8 s)
    levels: { whoosh: -2.8, swish: -4, 'swipe-in': -5, 'swipe-out': -8, impact: -6, slam: -7, boom: -6, 'sub-drop': -6, 'bell-hit': -8, glass: -8, riser: -7,
      tension: -14, heartbeat: -10, click: -14, switch: -14, pluck: -12, pop: -9, ding: -10, notify: -10, question: -10, error: -10, money: -9, glitch: -10,
      zap: -10, computer: -14, scroll: -14, shutter: -12, page: -12, paper: -14, funny: -9, tick: -14, bell: -10, other: -10 },
  },
  music: { enabled: true, source: 'auto', underLu: 19.5, duck: 2.5, start: 0, fadeIn: 0.3, fadeOut: 2.5, alignDrop: true, minDropDb: 1.0, levelDb: 0 },
  mix: { voice: 0, sfx: 0, music: 0 },
  master: { lufs: -14, truePeak: -1.5 },
};
const KIND_RANK = { stat: 5, count: 4, hero_word: 3, diagram: 3, list: 2, cta: 1 };

function merge(a, b) { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? merge(a[k], v) : v; return o; }
export async function soundSettings(pDir) {
  const job = pDir ? (await readJSON(path.join(pDir, 'sound', 'sound.json'))) || {} : {};
  return stageSettings('sound', { pDir, defaults: SOUND_DEFAULTS, job, about: 'Benefic sound defaults (M9). Roles: see assets/sfx/index.json (benefic sound --roles). profile.json "sound" and the job\'s style preset override; a job\'s sound/sound.json wins.' });
}

// ---------- the job ----------
const mt = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
/** The voice on the cut clock: polished (M5) when newer than the cut's own voice. */
const voiceFile = (pDir) => { const pol = path.join(pDir, 'audio', 'voice-polished.wav'), raw = path.join(pDir, 'conform', 'voice.wav'); return mt(pol) >= mt(raw) ? pol : raw; };
/** The finished picture: graphics (M7) > graded (M8) > polished > cut, each only while newer than what it was made from. */
export function finalPicture(pDir) {
  const c = (n) => path.join(pDir, 'conform', n);
  const cut = c('cut.mp4'), pol = c('cut-polished.mp4'), gr = c('cut-graded.mp4'), gfx = c('cut-gfx.mp4');
  const polOk = mt(pol) >= mt(cut), base = polOk ? pol : cut;
  const under = mt(gr) >= mt(base) ? gr : base;
  return mt(gfx) >= mt(under) ? gfx : under;
}

async function loadJob(job) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words;
  if (!tl || !words || !exists(path.join(pDir, 'conform', 'cut.mp4'))) throw new BeneficError(`"${job}" has no cut yet`, `Run: benefic cut ${job}`);
  const prev = ['color', 'graphics'].map((k) => project.stages[k]?.status);
  if (!prev.some((s) => ['done', 'approved', 'skipped', 'stale'].includes(s))) throw new BeneficError(`Graphics/colour for "${job}" aren't done yet`, `Run: benefic gfx ${job} (and benefic grade ${job}), or skip them`);
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  const timed = await readJSON(path.join(pDir, 'plan', 'beatmap.timed.json'));
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const cuts = [...new Set(tl.tracks.V1.map((v) => +(v.recIn / fps).toFixed(3)))].filter((t) => t > 0.01).sort((a, b) => a - b);
  return { job, pDir, project, tl, words, fps, duration: tl.frames / fps, spec, timed, media, cuts, voice: voiceFile(pDir) };
}

// ---------- cue planning ----------
function anchorTime(C, a, S) {
  const g = C.spec?.graphics?.find((x) => x.id === a.g);
  if (!g) return null;
  if (a.ev === 'land') return g.on + S.sfx.landOffset;
  if (a.ev === 'exit') return g.off - 0.13;
  if (a.ev === 'item') { const it = g.items[a.i]; return it ? g.on + Math.max(0, it.t - 0.12) : null; }
  return null;
}
const gfxKey = (spec) => crypto.createHash('sha1').update(JSON.stringify((spec?.graphics || []).map((g) => [g.id, g.kind, g.treatment, g.on, g.off, g.items.map((i) => i.t)]))).digest('hex').slice(0, 12);

function revealOf(C, S) {
  const gs = C.spec?.graphics || [];
  if (S.sfx.reveal && S.sfx.reveal !== 'auto') return gs.find((g) => g.id === S.sfx.reveal) || null;
  let best = null, bs = -1;
  for (const g of gs) {
    const pos = g.on / C.duration, s = (KIND_RANK[g.kind] || 0) + (pos > 0.15 && pos < 0.85 ? 2 : 0) + pos * 0.5;
    if (s > bs) { bs = s; best = g; }
  }
  return best;
}

/** Rule cues for every graphic (the plan Claude then edits). */
function ruleCues(C, S, gs) {
  const out = [];
  const kw = (S.sfx.keywords || []).map((k) => ({ ...k, re: new RegExp(k.match, 'i') }));
  for (const g of gs) {
    const text = `${g.said || ''} ${g.items.map((i) => i.text).join(' ')}`;
    const k = kw.find((x) => (!x.kinds || x.kinds.includes('*') || x.kinds.includes(g.kind)) && x.re.test(text));
    const full = g.treatment === 'fullscreen' || g.panel;
    const land = k ? k.role : full ? S.sfx.fullscreen.in : S.sfx.landing[g.kind] || S.sfx.landing.default;
    out.push({ anchor: { g: g.id, ev: 'land' }, role: land, pri: 3, why: `${g.id} ${g.kind} lands${k ? ` (says "${(text.match(k.re) || [''])[0]}")` : full ? ' (full screen)' : ''}` });
    if (full && S.sfx.fullscreen.in && !k && S.sfx.landing[g.kind] && S.sfx.landing[g.kind] !== land)   // the panel's content lands too, a beat later
      out.push({ anchor: { g: g.id, ev: 'item', i: 0 }, role: S.sfx.landing[g.kind], pri: 2, why: `${g.id} ${g.kind} first item` });
    const step = S.sfx.steps[g.kind];
    if (step) g.items.forEach((it, i) => { if (i > 0 || it.t > 0.4) out.push({ anchor: { g: g.id, ev: 'item', i }, role: step, pri: 1, why: `${g.id} item ${i + 1}: "${it.text}"` }); });
    if (full && S.sfx.fullscreen.out) out.push({ anchor: { g: g.id, ev: 'exit' }, role: S.sfx.fullscreen.out, pri: 1, why: `${g.id} leaves (full screen)` });
  }
  return out;
}

/** Keep cues off cuts, apart from each other and under the density cap. Returns kept + dropped (with reasons). */
function tidy(C, S, cues) {
  const dropped = [];
  const timeOf = (c) => (c.anchor ? anchorTime(C, c.anchor, S) : c.t) + (c.nudge || 0);
  for (const c of cues) {   // never on a cut: a landing moves just after it, a step is dropped
    const t = timeOf(c); const cut = C.cuts.find((x) => Math.abs(x - t) < S.sfx.cutGuard);
    if (cut == null || c.role === 'riser') continue;
    if (c.pri >= 2) c.nudge = +((c.nudge || 0) + (cut + S.sfx.cutGuard - t)).toFixed(3);
    else { c.drop = `on the cut at ${cut.toFixed(2)} s`; }
  }
  const live = cues.filter((c) => !c.drop);
  const keep = [];
  for (const c of [...live].sort((a, b) => b.pri - a.pri || timeOf(a) - timeOf(b))) {
    const t = timeOf(c);
    const clash = c.role !== 'riser' && keep.find((k) => k.role !== 'riser' && Math.abs(timeOf(k) - t) < S.sfx.minGap);
    if (clash) { c.drop = `${(Math.abs(timeOf(clash) - t) * 1000).toFixed(0)} ms from ${clash.why}`; continue; }
    keep.push(c);
  }
  const cap = Math.max(1, Math.round((S.sfx.maxPerMin * C.duration) / 60));
  keep.sort((a, b) => a.pri - b.pri || timeOf(b) - timeOf(a));
  while (keep.length > cap && keep[0].pri < 3) { const c = keep.shift(); c.drop = `density cap ${S.sfx.maxPerMin}/min`; }
  for (const c of cues) if (c.drop) dropped.push(c);
  return { keep: keep.sort((a, b) => timeOf(a) - timeOf(b)), dropped };
}

async function planCues(C, S, lib) {
  const gs = C.spec?.graphics || [];
  const cues = ruleCues(C, S, gs);
  const rev = revealOf(C, S);
  if (S.sfx.riser && rev) {   // a riser that ends on the reveal, if the run-up is free of other graphics
    const land = anchorTime(C, { g: rev.id, ev: 'land' }, S);
    const prevOff = Math.max(0, ...gs.filter((g) => g.off <= rev.on + 0.01 && g.id !== rev.id).map((g) => g.off));
    const room = land - Math.max(prevOff + 0.3, 0.5);
    const ok = (lib.get('riser') || []).filter((f) => f.hit / f.dur > 0.6 && f.hit <= room && f.dur <= 8).sort((a, b) => b.hit - a.hit);
    if (ok.length && room >= 1) cues.push({ anchor: { g: rev.id, ev: 'land' }, role: 'riser', file: ok[0].file, pri: 4, why: `riser into the reveal ${rev.id} ${rev.kind} (${ok[0].hit.toFixed(1)} s run-up)` });
  }
  const { keep, dropped } = tidy(C, S, cues);
  return { cues: keep.map((c, i) => ({ id: `S${String(i + 1).padStart(2, '0')}`, ...c, file: c.file || null, trimDb: 0, auto: true })), dropped, reveal: rev?.id || null };
}

/** Resolve every cue to a file, a time and a gain (dB, before the master). */
function resolveCues(C, S, list, lib, voiceLoud, hitsV = null) {
  const used = new Map(), out = [], problems = [];
  const byFile = new Map([...lib.values()].flat().map((f) => [f.file, f]));
  for (const c of list) {
    if (c.off) continue;
    const t0 = c.anchor ? anchorTime(C, c.anchor, S) : c.t;
    if (t0 == null) { problems.push(`${c.id}: its graphic ${c.anchor?.g} is gone, cue skipped`); continue; }
    let t = +(t0 + (c.nudge || 0)).toFixed(3), onHit = null;
    if (hitsV?.win > 0 && c.role !== 'riser' && !c.noHit) {   // M52: onto the strongest music hit within the window, never onto a cut
      const h = hitsV.list.filter((x) => Math.abs(x.t - t) <= hitsV.win && !C.cuts.some((k) => Math.abs(k - x.t) < S.sfx.cutGuard)).sort((a, b) => b.s - a.s)[0];
      if (h) { onHit = { from: t, s: h.s }; t = +h.t.toFixed(3); }
    }
    let f = c.file ? byFile.get(c.file) : null;
    if (c.file && !f) problems.push(`${c.id}: file ${c.file} not in assets/sfx, using the role's next sound`);
    if (!f) {
      const pool = (lib.get(c.role) || []).filter((x) => x.dur <= (['riser', 'tension', 'computer'].includes(c.role) ? 8 : S.sfx.maxDur));
      if (!pool.length) { problems.push(`${c.id}: no sound with role "${c.role}"`); continue; }
      const n = used.get(c.role) || 0; used.set(c.role, n + 1);
      f = pool[n % pool.length];   // rotate through the role's sounds in a stable order
    }
    const level = (S.sfx.levels[c.role] ?? S.sfx.levels.other) + S.sfx.shiftDb + S.sfx.levelDb + S.mix.sfx + (c.trimDb || 0);
    const gainDb = +(voiceLoud + level - f.loudDb).toFixed(2);
    out.push({ id: c.id, role: c.role, file: f.file, hit: t, start: +(t - f.hit).toFixed(3), dur: f.dur, fileHit: f.hit, gainDb, levelVsVoice: +level.toFixed(1), why: `${c.why || ''}${onHit ? ' · on a music hit' : ''}`, anchor: c.anchor || null, auto: !!c.auto, ...(onHit ? { onHit } : {}) });
  }
  return { cues: out.sort((a, b) => a.hit - b.hit), problems };
}

// ---------- PCM helpers ----------
async function decodeStereo(file, { ss = 0, t = null } = {}) {
  if (!ss && !t) { const w = readWav(file); if (w && w.rate === SR && w.chans.length <= 2) return [w.chans[0], w.chans[1] || w.chans[0]]; }
  const chunks = []; let total = 0;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', ...(ss ? ['-ss', ss.toFixed(4)] : []), '-i', file, ...(t ? ['-t', t.toFixed(4)] : []), '-map', '0:a:0', '-vn', '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'],
    `decode ${path.basename(file)}`, { stdoutStream: (d) => { chunks.push(d); total += d.length; } });
  const b = Buffer.concat(chunks, total), n = Math.floor(b.length / 8);
  const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 8));
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1]; }
  return [L, R];
}
/** 32-bit float WAV, stereo (or mono). */
async function writeWav(file, chans) {
  const n = chans[0].length, ch = chans.length, data = Buffer.alloc(n * ch * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) data.writeFloatLE(chans[c][i], (i * ch + c) * 4);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * ch * 4, 28); h.writeUInt16LE(ch * 4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  const tmp = `${file}.part`; await fsp.writeFile(tmp, Buffer.concat([h, data])); await renameRetry(tmp, file);
}
/** Integrated loudness + true peak (ebur128) of a file or a stretch of it. */
export async function lufs(file, { ss = 0, t = null } = {}) {
  const r = await run(FFMPEG, ['-hide_banner', '-nostdin', ...(ss ? ['-ss', ss.toFixed(3)] : []), '-i', file, ...(t ? ['-t', t.toFixed(3)] : []), '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const num = (re) => { const m = re.exec(s); return m ? Number(m[1]) : null; };
  return { lufs: num(/I:\s+(-?[\d.]+) LUFS/), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/) };
}
function loud23(x) {
  const W = Math.round(0.023 * SR); let s = 0, best = 0;
  for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= W) s -= x[i - W] * x[i - W]; if (s > best) best = s; }
  return 10 * Math.log10(best / W + 1e-12);
}
const dbRms = (x, a, b) => { let s = 0, n = 0; for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) { s += x[i] * x[i]; n++; } return n ? 10 * Math.log10(s / n + 1e-12) : -120; };

// ---------- music ----------
async function musicSource(C, S) {
  const src = S.music.source;
  if (!S.music.enabled || src === 'none') return null;
  const assets = (C.media?.assets || []).filter((a) => a.role === 'music');
  let file = null, asset = null;
  if (src && src !== 'auto') {
    asset = assets.find((a) => a.id === src) || null;
    file = asset ? asset.path : path.isAbsolute(src) ? src : path.join(ROOT, src);
  } else {
    asset = assets.find((a) => a.id === C.timed?.music?.asset) || assets[0] || null;
    file = asset?.path || null;
  }
  if (!file) return null;
  if (!exists(file)) throw new BeneficError(`Music file not found: ${file}`, 'Fix "music.source" in sound/sound.json (an inbox music asset id, a path, or "none")');
  const cache = asset ? path.join(C.pDir, 'analysis', 'music', `${asset.id}.beats.json`) : path.join(C.pDir, 'sound', `music-${path.basename(file).replace(/\W+/g, '_')}.beats.json`);
  let grid = await readJSON(cache);
  const st = fs.statSync(file), key = `${st.size}-${Math.round(st.mtimeMs)}`;
  const snapMode = asset && C.timed?.music?.asset === asset.id && C.timed.music.snap ? (C.timed.music.snap === 'onset' ? 'onset' : 'beat') : null;
  const needHits = snapMode === 'onset' || (typeof S.sfx.onHits === 'number' && S.sfx.onHits > 0);
  if (!grid || (!asset && grid.key !== key) || (needHits && !Array.isArray(grid.onsets))) { log(`  music beat grid: ${path.basename(file)}…`); grid = { ...(await beatGrid(file)), key }; await ensureDir(path.dirname(cache)); await writeJSON(cache, grid); }
  return { file, asset: asset?.id || null, grid, snapMode, snapped: !!(asset && C.timed?.music?.asset === asset.id && C.timed.music.snap), baseOffset: asset && C.timed?.music?.asset === asset.id ? -(C.timed.music.offset || 0) : 0 };   // the beat map's offset is where the track starts on the video (video = track + offset); here off = track time at video 0
}

/** Where to start in the track so its drop lands on the reveal, kept on the beat grid the graphics were snapped to. */
function musicPlan(C, S, M, revealT) {
  const g = M.grid, beat = g.beat, bars = g.bars;
  let off = M.baseOffset, drop = null;
  if (S.music.alignDrop && revealT != null && bars.length > 2 && M.snapMode !== 'onset') {   // M52: graphics on music hits keep the music where the beat map put it
    const cands = [];
    for (let i = 1; i < bars.length; i++) { const jump = g.barEnergy[i] - Math.max(...g.barEnergy.slice(Math.max(0, i - 2), i)); if (jump >= S.music.minDropDb) cands.push({ i, t: bars[i], jump }); }
    if (cands.length) {
      const top = Math.max(...cands.map((c) => c.jump));
      const pick = cands.filter((c) => c.jump >= top - 0.5).map((c) => {
        const o = M.snapped ? M.baseOffset + Math.round((c.t - revealT - M.baseOffset) / beat) * beat : c.t - revealT;   // whole beats only when the graphics were snapped to this track
        return { ...c, off: o, cost: (c.t - (bars[0] || 0) >= 2 * beat * 4 ? 0 : Math.max(0, -o) / 4) + Math.abs(o - M.baseOffset) / 60 + Math.max(0, C.duration + o - g.duration) / 30 };
      }).sort((a, b) => a.cost - b.cost)[0];
      off = pick.off; drop = { bar: pick.i, trackT: pick.t, jumpDb: pick.jump, videoT: +(pick.t - off).toFixed(3), revealT: +revealT.toFixed(3), residual: +((pick.t - off) - revealT).toFixed(3) };
    }
  }
  // loop on bars when the track runs out: the loop is [loopStart, lastBarEnd), both bar lines
  const barLen = beat * 4, lastEnd = bars.length ? bars[bars.length - 1] + barLen : g.duration;
  const loopEnd = Math.min(lastEnd, g.duration);
  let loopStart = drop ? drop.trackT : bars[0] || 0;
  if (loopEnd - loopStart < 4 * barLen) loopStart = Math.max(bars[0] || 0, loopEnd - 8 * barLen);
  // the drop is later in the video than in the track: loop the bars BEFORE the drop to fill the start, so the music still comes in at once
  const intro = drop && off < (bars[0] || 0) && drop.trackT - (bars[0] || 0) >= 2 * barLen ? [bars[0] || 0, drop.trackT] : null;
  return { off: +off.toFixed(4), drop, loopStart, loopEnd, intro, beat, bpm: g.bpm, onGrid: Math.abs(((off - M.baseOffset) / beat) - Math.round((off - M.baseOffset) / beat)) < 1e-6 };
}

async function buildBed(C, S, M, P, out) {
  const [L, R] = await decodeStereo(M.file);
  const n = Math.round(C.duration * SR), bl = new Float32Array(n), br = new Float32Array(n);
  const entry = P.intro ? S.music.start : Math.max(S.music.start, -P.off), xf = Math.round(0.03 * SR), joins = [];
  const loopLen = P.loopEnd - P.loopStart, introLen = P.intro ? P.intro[1] - P.intro[0] : 0, dip = 0.006;
  let lastWrap = null;
  for (let i = Math.round(entry * SR); i < n; i++) {
    let p = i / SR + P.off, wraps = 0, back = 0;
    while (p >= P.loopEnd - 1e-9 && loopLen > 0) { p -= loopLen; wraps++; }
    if (P.intro) while (p < P.intro[0]) { p += introLen; back++; }
    if (p < 0) continue;
    const k = Math.floor(p * SR);
    if (k >= L.length) continue;
    let l = L[k], r = R[k];
    const key = wraps * 1000 - back;
    if (lastWrap != null && key !== lastWrap) joins.push(+(i / SR).toFixed(3));
    lastWrap = key;
    if (P.intro && p < P.intro[1]) {   // intro passes: a 6 ms dip at each seam (a crossfade would leak the drop in early)
      let gd = 1;
      if (back > 0) gd = Math.min(gd, (P.intro[1] - p) / dip);
      if (joins.length && p - P.intro[0] < dip && i / SR > entry + dip) gd = Math.min(gd, (p - P.intro[0]) / dip);
      l *= Math.max(0, gd); r *= Math.max(0, gd);
    }
    if (wraps > 0) {   // 30 ms crossfade from the end of the loop into its start, on the bar line
      const since = Math.round((p - P.loopStart) * SR);
      if (since < xf) { const a = since / xf, q = k + Math.round(loopLen * SR); if (q < L.length) { l = l * a + L[q] * (1 - a); r = r * a + R[q] * (1 - a); } }
    }
    bl[i] = l; br[i] = r;
  }
  let pk = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, env = Math.min(1, Math.max(0, (t - entry) / S.music.fadeIn)) * Math.min(1, Math.max(0, (C.duration - t) / S.music.fadeOut)) ** 2;
    bl[i] *= env; br[i] *= env; pk = Math.max(pk, Math.abs(bl[i]), Math.abs(br[i]));
  }
  const g = 0.5 / Math.max(1e-6, pk);
  for (let i = 0; i < n; i++) { bl[i] *= g; br[i] *= g; }
  await writeWav(out, [bl, br]);
  return { entry, joins };
}

// ---------- suggest ----------
export async function soundSuggest(job, { replan = false } = {}) {
  const C = await loadJob(job);
  const dir = await ensureDir(path.join(C.pDir, 'sound'));
  const S = await soundSettings(C.pDir);
  if (!exists(path.join(dir, 'sound.json'))) await writeJSON(path.join(dir, 'sound.json'), { music: { source: S.music.source }, mix: S.mix, sfx: { levelDb: S.sfx.levelDb, reveal: S.sfx.reveal } });
  const lib = byRole(await sfxIndex());
  const f = path.join(dir, 'cues.json');
  const old = await readJSON(f);
  const plan = await planCues(C, S, lib);
  let cues = plan.cues;
  if (old && !replan) return { job, cues: old.cues.length, file: f, kept: true, dropped: [], reveal: old.reveal };
  if (old && replan) {   // keep your own and edited cues, renumber after
    const mine = old.cues.filter((c) => !c.auto || c.edited);
    cues = [...cues.filter((c) => !mine.some((m) => m.anchor && c.anchor && m.anchor.g === c.anchor.g && m.anchor.ev === c.anchor.ev && m.anchor.i === c.anchor.i)), ...mine]
      .map((c, i) => ({ ...c, id: `S${String(i + 1).padStart(2, '0')}` }));
  }
  await writeJSON(f, { _about: 'M9 SFX cues (benefic sound --suggest). Edit role/file/trimDb/nudge, set "off": true to mute one, add {"t": sec, "role": …} cues. Roles: assets/sfx/index.json', reveal: plan.reveal, gfxKey: gfxKey(C.spec), cues: cues.map(({ pri, drop, ...c }) => c) });
  const M = await musicSource(C, S);
  return { job, cues: cues.length, dropped: plan.dropped.map((c) => `${c.why}: ${c.drop}`), reveal: plan.reveal, music: M ? { file: M.file, bpm: M.grid.bpm, confidence: M.grid.confidence, drops: M.grid.drops.length } : null, file: f, settings: path.join(dir, 'sound.json') };
}

// ---------- build ----------
export async function soundBuild(job, { noMux = false } = {}) {
  const t0 = Date.now();
  const C = await loadJob(job);
  // audit 2026-12-03: never mix over the raw cut voice by accident. After a re-cut the polished voice is older than conform/voice.wav,
  // and the mix used to fall back to the raw mic silently (a -40 LUFS voice, +32 dB of master gain, a squashed limiter, SFX
  // standing out of an uneven voice). Only a job whose audio stage was skipped on purpose mixes the raw voice.
  const aSt = C.project.stages?.audio?.status;
  if (aSt !== 'skipped' && !C.voice.endsWith(path.join('audio', 'voice-polished.wav'))) {
    throw new BeneficError(`The voice is not polished for the current cut (audio stage: ${aSt || 'not run'}), so the mix would use the raw mic`, `Run: benefic audio ${job}   (then benefic sound ${job})`);
  }
  const dir = await ensureDir(path.join(C.pDir, 'sound'));
  const stemDir = await ensureDir(path.join(dir, 'stems'));
  const S = await soundSettings(C.pDir);
  log(`▶ Sound "${job}": SFX + music → ${S.master.lufs} LUFS / ${S.master.truePeak} dBTP`);
  const lib = byRole(await sfxIndex());
  if (!exists(path.join(dir, 'cues.json'))) await soundSuggest(job);
  const cj = await readJSON(path.join(dir, 'cues.json'));
  // graphics that appeared since the plan get their rule cues; cues of removed graphics are reported
  const notes = [];
  if (C.spec && cj.fromSheet && cj.sheetKey && cj.sheetKey !== gfxKey(C.spec)) notes.push(`the graphics changed since the cue sheet was applied: run benefic sound ${job} --sheet, check it, then --sheet apply`);   // M70
  if (C.spec && cj.gfxKey !== gfxKey(C.spec) && !cj.fromSheet) {
    const have = new Set(cj.cues.filter((c) => c.anchor).map((c) => c.anchor.g));
    const fresh = C.spec.graphics.filter((g) => !have.has(g.id));
    if (fresh.length) {
      const add = tidy(C, S, ruleCues(C, S, fresh)).keep;
      let k = Math.max(0, ...cj.cues.map((c) => Number(String(c.id).slice(1)) || 0));
      for (const c of add) { const { pri, drop, ...rest } = c; void pri; void drop; cj.cues.push({ id: `S${String(++k).padStart(2, '0')}`, ...rest, file: null, trimDb: 0, auto: true }); }
      notes.push(`new graphic(s) ${fresh.map((g) => g.id).join(', ')}: ${add.length} rule cue(s) added`);
    }
    cj.gfxKey = gfxKey(C.spec);
    await writeJSON(path.join(dir, 'cues.json'), cj);
  }

  // voice
  const [vx] = await decodeStereo(C.voice);
  const voiceLoud = loud23(vx);
  const voiceL = await lufs(C.voice);
  if ((readWav(C.voice)?.chans.length || 1) === 1) voiceL.lufs = +(voiceL.lufs + 3.01).toFixed(2);   // the mono voice plays on both channels of the stereo mix: +3 dB, as ebur128 measures the mix
  const n = Math.round(C.duration * SR);
  if (Math.abs(vx.length - n) > SR * 0.2) notes.push(`voice is ${(vx.length / SR).toFixed(2)} s, cut ${C.duration.toFixed(2)} s`);

  // SFX stem
  const M = await musicSource(C, S);
  let P = null, bed = null, musicGain = null, musicPre = null;
  if (M) { const rev = cj.reveal || revealOf(C, S)?.id; P = musicPlan(C, S, M, rev ? anchorTime(C, { g: rev, ev: 'land' }, S) : null); }
  const hitWin = typeof S.sfx.onHits === 'number' ? S.sfx.onHits : S.sfx.onHits === 'auto' && M?.snapMode === 'onset' ? 0.08 : 0;
  const hitsV = M && hitWin > 0 ? { win: hitWin, list: strongHits(M.grid).map((h) => ({ t: h.t - P.off, s: h.s })).filter((h) => h.t >= Math.max(0, S.music.start) && h.t <= C.duration && h.t + P.off < P.loopEnd) } : null;   // video = track - off (first pass of the track only)
  const R = S.sfx.enabled ? resolveCues(C, S, cj.cues, lib, voiceLoud, hitsV) : { cues: [], problems: [] };
  let sl = new Float32Array(n), sr = new Float32Array(n);
  const cache = new Map();
  const mixSfx = async () => {
    sl = new Float32Array(n); sr = new Float32Array(n);
    for (const c of R.cues) {
      if (!cache.has(c.file)) cache.set(c.file, await decodeStereo(path.join(SFX_DIR, c.file)));
      const [a, b] = cache.get(c.file), g = 10 ** (c.gainDb / 20), i0 = Math.round(c.start * SR);
      for (let k = Math.max(0, -i0); k < a.length && i0 + k < n; k++) { sl[i0 + k] += a[k] * g; sr[i0 + k] += b[k] * g; }
    }
  };
  await mixSfx();
  // M52: a cue moved onto a music hit must not end up over the voice there (same measure as the 'SFX under the voice' check):
  // such a cue keeps its hit but is turned down 1 dB under the voice's loudest 23 ms there (re-measured after each pass)
  const overVoice = (c) => { const i = Math.round(c.hit * SR), W2 = Math.round(0.2 * SR); const cueDb = Math.max(dbRms(sl, i - 552, i + 552), dbRms(sr, i - 552, i + 552)); let vDb = -120; for (let k = i - W2; k < i + W2; k += 240) vDb = Math.max(vDb, dbRms(vx, k, k + 1104)); return vDb > -45 && c.role !== 'boom' && c.role !== 'sub-drop' ? cueDb - vDb : -99; };
  for (let pass = 0; pass < 4; pass++) {
    const loud = R.cues.filter((c) => c.onHit && !c.onHit.back && overVoice(c) > -0.05);
    if (!loud.length) break;
    // turned down 12 dB and still over: other cues make that spot loud, so the move is undone (old time, old gain): no worse than without M52
    const undo = loud.filter((c) => (c.onHit.turnedDownDb || 0) >= 12);
    for (const c of undo) { const d = c.onHit.from - c.hit; c.hit = +(c.hit + d).toFixed(3); c.start = +(c.start + d).toFixed(3); c.gainDb = +(c.gainDb + c.onHit.turnedDownDb).toFixed(2); c.levelVsVoice = +(c.levelVsVoice + c.onHit.turnedDownDb).toFixed(1); c.why = c.why.replace(' · on a music hit', ' · left off the music hit (too loud against the voice there)'); c.onHit = { from: c.onHit.from, s: c.onHit.s, back: true }; }
    if (undo.length) { R.cues.sort((a, b) => a.hit - b.hit); await mixSfx(); continue; }
    for (const c of loud) { const cut = +(overVoice(c) + 1).toFixed(2); c.gainDb = +(c.gainDb - cut).toFixed(2); c.levelVsVoice = +(c.levelVsVoice - cut).toFixed(1); c.onHit = { ...c.onHit, turnedDownDb: +((c.onHit.turnedDownDb || 0) + cut).toFixed(2) }; }
    await mixSfx();
  }
  for (const c of R.cues) if (c.onHit?.turnedDownDb && !c.onHit.back) c.why += ` (−${c.onHit.turnedDownDb} dB: the voice is quieter on the hit)`;
  const sfxPre = path.join(dir, 'sfx.pre.wav'); await writeWav(sfxPre, [sl, sr]);
  log(`  SFX: ${R.cues.length} cue(s) from ${new Set(R.cues.map((c) => c.file)).size} sound(s)${R.problems.length ? `, ${R.problems.length} problem(s)` : ''}`);

  // music (planned above, before the SFX)
  if (M) {
    const raw = path.join(dir, 'bed.wav');
    bed = await buildBed(C, S, M, P, raw);
    const ducked = path.join(dir, 'bed.ducked.wav');
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', raw, '-i', C.voice, '-filter_complex',
      S.music.duck > 0 ? `[1:a]aresample=${SR},pan=stereo|c0=c0|c1=c0[k];[0:a][k]sidechaincompress=threshold=0.1:ratio=${S.music.duck}:attack=20:release=250:knee=4[m]` : '[0:a]anull[m]',
      '-map', '[m]', '-c:a', 'pcm_f32le', ducked], 'music duck');
    const a = bed.entry + 1, b = C.duration - S.music.fadeOut;
    const bedL = await lufs(ducked, { ss: a, t: Math.max(2, b - a) });
    musicGain = +(voiceL.lufs - S.music.underLu - bedL.lufs + S.music.levelDb + S.mix.music).toFixed(2);
    musicPre = path.join(dir, 'music.pre.wav');
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', ducked, '-af', `volume=${musicGain}dB,apad`, '-t', C.duration.toFixed(3), '-c:a', 'pcm_f32le', musicPre], 'music level');
    log(`  music: ${path.basename(M.file)} ${M.grid.bpm} BPM, starts ${P.off.toFixed(2)} s into the track${P.drop ? `, drop (bar ${P.drop.bar}) on the reveal at ${P.drop.revealT.toFixed(2)} s (${(P.drop.residual * 1000).toFixed(0)} ms)` : ', no drop to align'}${bed.joins.length ? `, looped on bars at ${bed.joins.map((j) => j.toFixed(1)).join(', ')} s` : ''}; bed ${S.music.underLu} LU under the voice`);
  }

  // pre-master mix → master (one gain + true-peak limiter), corrected until the WRITTEN file is on target
  const voiceTrim = S.mix.voice || 0;
  const ins = ['-i', C.voice, '-i', sfxPre, ...(musicPre ? ['-i', musicPre] : [])];
  const pre = `[0:a]aresample=${SR},pan=stereo|c0=c0|c1=c0,volume=${voiceTrim}dB[v];[v][1:a]${musicPre ? '[2:a]' : ''}amix=inputs=${musicPre ? 3 : 2}:normalize=0:duration=first`;
  const preFile = path.join(dir, 'premaster.wav');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...ins, '-filter_complex', `${pre}[m]`, '-map', '[m]', '-t', C.duration.toFixed(3), '-c:a', 'pcm_f32le', preFile], 'pre-master mix');
  const preL = await lufs(preFile);
  let G = S.master.lufs - preL.lufs, limitDb = S.master.truePeak - 1.0, fin = null;
  const master = path.join(dir, 'master.wav'), tries = [];
  for (let k = 0; k < 7; k++) {   // audit 2026-12-03: heavy limiting converges slowly (4 passes stopped 0.6 LU short)
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', preFile, '-af', `volume=${G.toFixed(2)}dB,alimiter=limit=${(10 ** (limitDb / 20)).toFixed(4)}:attack=3:release=60:level=false:latency=1`, '-c:a', 'pcm_f32le', master], 'master');
    fin = await lufs(master); tries.push(fin.lufs);
    const errL = S.master.lufs - fin.lufs, errP = fin.truePeak - (S.master.truePeak - 0.5);
    if (Math.abs(errL) <= 0.3 && errP <= 0) break;
    if (errP > 0) limitDb -= errP + 0.1;
    G += errL;
  }
  // stems at master gain (their sum = the master before the limiter) for the Resolve export
  const stem = (src, name, extra = '') => runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', src, '-af', `${extra}volume=${G.toFixed(2)}dB`, '-c:a', 'pcm_s24le', path.join(stemDir, name)], `stem ${name}`);
  await stem(C.voice, 'voice.wav', `aresample=${SR},volume=${voiceTrim}dB,`); await stem(sfxPre, 'sfx.wav'); if (musicPre) await stem(musicPre, 'music.wav');
  else await fsp.rm(path.join(stemDir, 'music.wav'), { force: true });

  // the finished video: the final picture + the master (video copied, never re-encoded)
  let mix = null, written = null;
  const picture = finalPicture(C.pDir);
  if (!noMux) {
    mix = path.join(C.pDir, 'conform', 'cut-mix.mp4'); const tmp = mix.replace(/\.mp4$/, '.part.mp4');
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', picture, '-i', master, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', String(SR), '-t', C.duration.toFixed(3), '-movflags', '+faststart', tmp], 'mux');
    await renameRetry(tmp, mix);
    written = await lufs(mix);
  }

  // ---- measure (never trust the plan's own numbers) ----
  const checks = [], warns = [...R.problems];
  const final = written || fin;
  checks.push({ name: 'master loudness', ok: Math.abs(final.lufs - S.master.lufs) <= 0.5, got: `${final.lufs} LUFS (target ${S.master.lufs})` });
  checks.push({ name: 'true peak', ok: final.truePeak <= S.master.truePeak + 0.05, got: `${final.truePeak} dBTP (max ${S.master.truePeak})` });
  const gs = C.spec?.graphics || [];
  const bare = gs.filter((g) => !R.cues.some((c) => c.hit >= g.on - 0.25 && c.hit <= g.off));
  checks.push({ name: 'every graphic has a sound', ok: !bare.length || !S.sfx.enabled, got: bare.length ? `silent: ${bare.map((g) => g.id).join(', ')}` : `${gs.length}/${gs.length}` });
  const close = []; for (let i = 1; i < R.cues.length; i++) if (R.cues[i].role !== 'riser' && R.cues[i - 1].role !== 'riser' && R.cues[i].hit - R.cues[i - 1].hit < S.sfx.minGap - 1e-3) close.push(`${R.cues[i - 1].id}/${R.cues[i].id}`);
  checks.push({ name: `cues ≥ ${S.sfx.minGap} s apart`, ok: !close.length, got: close.length ? close.join(', ') : 'yes' });
  const onCut = R.cues.filter((c) => c.role !== 'riser' && C.cuts.some((x) => Math.abs(x - c.hit) < S.sfx.cutGuard - 1e-3));
  checks.push({ name: 'no cue on a cut', ok: !onCut.length, got: onCut.length ? onCut.map((c) => c.id).join(', ') : `${C.cuts.length} cuts clear` });
  const perMin = (R.cues.length / C.duration) * 60;
  checks.push({ name: 'density', ok: perMin <= S.sfx.maxPerMin + 0.01, got: `${perMin.toFixed(1)}/min (cap ${S.sfx.maxPerMin})` });
  // each cue's level against the voice around it (from the written SFX stem, not the plan)
  const W = Math.round(0.4 * SR), loudCue = [];
  for (const c of R.cues) {
    const i = Math.round(c.hit * SR), a = i - W / 2, b = i + W / 2;
    const cueDb = Math.max(dbRms(sl, i - 552, i + 552), dbRms(sr, i - 552, i + 552));   // the cue's 23 ms window at its hit
    let vDb = -120; for (let k = a; k < b; k += 240) vDb = Math.max(vDb, dbRms(vx, k, k + 1104));   // the voice's loudest 23 ms nearby
    c.measured = { cueDb: +cueDb.toFixed(1), voiceDb: +vDb.toFixed(1) };
    if (vDb > -45 && cueDb - vDb > 0 && c.role !== 'boom' && c.role !== 'sub-drop') loudCue.push(`${c.id} ${c.role} ${(cueDb - vDb).toFixed(1)} dB over the voice`);
  }
  checks.push({ name: 'SFX under the voice', ok: !loudCue.length, got: loudCue.length ? loudCue.join('; ') : `loudest cue ${Math.max(-99, ...R.cues.map((c) => c.measured.cueDb - c.measured.voiceDb)).toFixed(1)} dB vs the voice around it` });
  let duck = null, under = null;
  if (musicPre) {
    const [ml] = await decodeStereo(musicPre);
    const a = bed.entry + 1.5, b = C.duration - S.music.fadeOut - 0.5;
    // duck depth = the bed before vs after the sidechain, under each word (pauses in a tight cut are too short to measure)
    const [rawL] = await decodeStereo(path.join(dir, 'bed.wav')), [dkL] = await decodeStereo(path.join(dir, 'bed.ducked.wav'));
    const depth = C.words.filter((w) => w.start > a && w.end < b && w.end - w.start > 0.12).map((w) => { const i0 = Math.round((w.start + 0.05) * SR), i1 = Math.round(w.end * SR); return dbRms(rawL, i0, i1) - dbRms(dkL, i0, i1); });
    const med = (v) => { const q = [...v].sort((x, y) => x - y); return q.length ? q[Math.floor(q.length / 2)] : null; };
    duck = depth.length ? +med(depth).toFixed(1) : null;
    void ml;
    const mL = await lufs(musicPre, { ss: bed.entry + 1, t: Math.max(2, C.duration - S.music.fadeOut - bed.entry - 1) });
    under = +(voiceL.lufs - mL.lufs).toFixed(1);
    if (S.music.duck > 0) checks.push({ name: 'music ducks under speech', ok: duck != null && duck >= 1.5, got: duck == null ? 'no words to measure' : `dips ${duck} dB under words (median)` });
    checks.push({ name: 'music bed level', ok: Math.abs(under - S.music.underLu) <= 1.5, got: `${under} LU under the voice (target ${S.music.underLu})` });
    if (P.drop) checks.push({ name: 'drop on the reveal', ok: Math.abs(P.drop.residual) <= P.beat / 2 + 1e-3, got: `${(P.drop.residual * 1000).toFixed(0)} ms off (bar ${P.drop.bar}, ${P.drop.jumpDb.toFixed(1)} dB jump)` });
    if (hitsV) checks.push({ name: 'SFX on music hits', ok: true, got: `${R.cues.filter((c) => c.onHit && !c.onHit.back).length} of ${R.cues.length} cue(s) on a hit (${R.cues.filter((c) => c.onHit?.turnedDownDb).length} turned down to stay under the voice there, ${R.cues.filter((c) => c.onHit?.back).length} left off a hit) (window ${hitsV.win} s, ${hitsV.list.length} hits in the video)` });
    if (M.snapMode === 'onset') {   // M52: every graphic the beat map put on a hit still has that hit within 1 frame in the mixed music
      const on = (C.timed?.beats || []).filter((b) => b.snappedTo === 'onset'), hs = M.grid.onsets || [];
      const errs = on.map((b) => { const tt = b.on + P.off; let d = Infinity; for (const o of hs) d = Math.min(d, Math.abs(o.t - tt)); return { id: b.id, ms: d * 1000 }; });
      const bad = errs.filter((e) => e.ms > 1000 / C.fps + 0.5);
      checks.push({ name: 'graphics still on their music hits', ok: !bad.length, got: bad.length ? bad.map((e) => `${e.id} ${e.ms.toFixed(0)} ms off`).join(', ') : `${on.length} graphic(s) on a hit (worst ${Math.max(0, ...errs.map((e) => e.ms)).toFixed(1)} ms, 1 frame = ${(1000 / C.fps).toFixed(1)} ms)` });
    }
    if (M.snapped) checks.push({ name: 'graphics still on the beat', ok: P.onGrid, got: P.onGrid ? `music moved ${(P.off - M.baseOffset).toFixed(3)} s = whole beats` : 'offset is off the beat grid' });
  }
  const pass = checks.every((c) => c.ok);

  // ---- report ----
  const f1 = (v) => (v == null ? '-' : Number(v).toFixed(1));
  const md = [`# Sound: ${job}`, '', `**${pass ? 'PASS' : 'NEEDS A LOOK'}** · ${R.cues.length} SFX · ${M ? `music ${path.basename(M.file)}` : 'no music'} · master ${f1(final.lufs)} LUFS / ${f1(final.truePeak)} dBTP`, '',
    '| Check | Result |', '|---|---|', ...checks.map((c) => `| ${c.ok ? '✔' : '✖'} ${c.name} | ${c.got} |`), '',
    ...warns.map((w) => `CHECK ${w}`), ...notes.map((w) => `NOTE ${w}`), warns.length || notes.length ? '' : null,
    `Voice ${f1(voiceL.lufs)} LUFS (loudest 23 ms ${voiceLoud.toFixed(1)} dBFS) · pre-master ${f1(preL.lufs)} LUFS · master gain ${G >= 0 ? '+' : ''}${G.toFixed(2)} dB, limiter ${limitDb.toFixed(1)} dBFS · passes ${tries.map(f1).join(' → ')} LUFS${written ? ` · written MP4 ${f1(written.lufs)} LUFS / ${f1(written.truePeak)} dBTP` : ''}`, '',
    M ? `Music: starts ${P.off.toFixed(2)} s into the track${bed.entry > 0 ? `, comes in at ${bed.entry.toFixed(2)} s` : ''}${P.intro ? ` · intro bars ${P.intro[0].toFixed(2)}–${P.intro[1].toFixed(2)} s of the track looped to reach the drop` : ''} · ${M.grid.bpm} BPM (confidence ${M.grid.confidence}) · ${P.drop ? `drop bar ${P.drop.bar} at ${P.drop.videoT.toFixed(2)} s on the reveal (${P.drop.revealT.toFixed(2)} s)` : 'no drop aligned'} · ${bed.joins.length ? `looped on bar lines at ${bed.joins.map((j) => j.toFixed(2)).join(', ')} s` : 'no loop needed'} · duck ratio ${S.music.duck} · gain ${musicGain} dB` : null, M ? '' : null,
    '| Cue | At | Role | Sound | Level vs voice peak | Measured vs voice | Why |', '|---|---|---|---|---|---|---|',
    ...R.cues.map((c) => `| ${c.id} | ${c.hit.toFixed(2)} | ${c.role} | ${c.file.split('/').pop()} | ${c.levelVsVoice} dB | ${(c.measured.cueDb - c.measured.voiceDb).toFixed(1)} dB | ${c.why} |`), '',
    `Stems (at master gain, for Resolve): \`sound/stems/voice.wav\`, \`sfx.wav\`${musicPre ? ', `music.wav`' : ''}.`, mix ? 'Watch: `conform/cut-mix.mp4`.' : null].filter((x) => x != null);
  await writeFileAtomic(path.join(C.pDir, 'sound-report.md'), md.join('\n') + '\n');
  const applied = { at: new Date().toISOString(), pass, checks, warns, notes, gfxKey: gfxKey(C.spec), voice: path.relative(C.pDir, C.voice).split(path.sep).join('/'), voiceLufs: voiceL.lufs, voiceLoud: +voiceLoud.toFixed(2), masterGainDb: +G.toFixed(2), limiterDb: +limitDb.toFixed(2),
    final, preMaster: preL, picture: path.relative(C.pDir, picture).split(path.sep).join('/'),
    cues: R.cues, music: M ? { file: M.file, asset: M.asset, bpm: M.grid.bpm, offset: P.off, entry: bed.entry, joins: bed.joins, loop: [P.loopStart, P.loopEnd], drop: P.drop, gainDb: musicGain, duckDb: duck, underLu: under } : null, settings: S };
  await writeJSON(path.join(dir, 'sound.applied.json'), applied);
  const project = await loadProject(job);
  project.stages.sound = { status: 'done', at: new Date().toISOString(), note: `${R.cues.length} SFX${M ? ' + music' : ''}, ${f1(final.lufs)} LUFS; ${pass ? 'measured OK' : `${checks.filter((c) => !c.ok).length} check(s)`}; awaiting approval` };
  staleAfter(project, ['export'], 'the sound changed after the export (an SFX, the music or the mix): export again');
  await saveProject(project);
  log(`${pass ? '✔' : '⚠'} Sound ${pass ? 'PASS' : 'NEEDS A LOOK'} in ${((Date.now() - t0) / 1000).toFixed(1)} s → sound-report.md`);
  return { job, pass, checks, warnings: warns, notes, cues: R.cues.length, music: applied.music ? { bpm: applied.music.bpm, offset: P.off, drop: P.drop, duckDb: duck, underLu: under } : null, lufs: final.lufs, truePeak: final.truePeak, mix, stems: stemDir, report: path.join(C.pDir, 'sound-report.md') };
}

/** After the picture changes (graphics rebuilt / regraded): same graphic timings → just re-mux the master; otherwise the sound is stale. */
export async function soundAfterPicture(job) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  const st = project.stages.sound?.status;
  const ap = await readJSON(path.join(pDir, 'sound', 'sound.applied.json'));
  if (!ap || !['done', 'approved'].includes(st)) return null;
  const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  const master = path.join(pDir, 'sound', 'master.wav');
  if (ap.gfxKey !== gfxKey(spec) || mt(voiceFile(pDir)) > mt(master)) {
    project.stages.sound = { status: 'stale', at: new Date().toISOString(), note: `graphics or voice changed after the mix: run benefic sound ${job}` };
    await saveProject(project); return { stale: true };
  }
  const mix = path.join(pDir, 'conform', 'cut-mix.mp4'), tmp = mix.replace(/\.mp4$/, '.part.mp4');
  const dur = (await readJSON(path.join(pDir, 'timeline.json')));
  const [n, d] = dur.fps.split('/').map(Number);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', finalPicture(pDir), '-i', master, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', String(SR), '-t', (dur.frames / (n / (d || 1))).toFixed(3), '-movflags', '+faststart', tmp], 'mux');
  await renameRetry(tmp, mix);
  return { remuxed: mix };
}

export { gfxKey };   // M70: the cue sheet records which graphics it was made for
export async function soundRoles() {
  const idx = await sfxIndex();
  const m = byRole(idx);
  const { ROLES } = await import('./sfxlib.mjs');
  return [...ROLES.map(([r, , about]) => ({ role: r, about, count: m.get(r)?.length || 0 })), { role: 'other', about: 'not matched: pin it in assets/sfx/roles.json', count: m.get('other')?.length || 0 }];
}
