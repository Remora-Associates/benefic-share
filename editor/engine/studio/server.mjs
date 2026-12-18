#!/usr/bin/env node
// Benefic Studio: the local review server (M4).
//   node engine/studio/server.mjs [--port 50300] [--open job]
// 127.0.0.1 only; the Host header must be ours; every write needs the header "x-benefic: 1" (a page on another site
// can't send it without a CORS preflight, which we never answer). Exits after 6 idle hours.
//
// The browser: GET /, /ui/*, /media/<job>/<file under projects/<job>> (Range requests), /api/... , /api/events (SSE).
// Claude (through engine/studio/mcp.mjs): /api/wait (long-poll inbox), notes, ask, refresh.
import http from 'node:http';
import fs from 'node:fs';
import { pipeline } from 'node:stream';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, PATHS, FFMPEG, STORAGE_ENV, readJSON, writeJSON, writeFileAtomic, ensureDir, exists, runOk, renameRetry } from '../lib/util.mjs';
import { STAGES, projectDir, loadProject, saveProject } from '../lib/project.mjs';
import { timeMap } from '../lib/sync.mjs';
import { strongHits } from '../lib/musicbeats.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UI = path.join(HERE, 'ui');
const GFXDIR = path.join(HERE, '..', 'gfx'), FONTS = path.join(ROOT, 'assets', 'fonts');
const STATE_FILE = path.join(PATHS.cache, 'studio.json');
const LIBDIR = path.join(ROOT, 'assets', 'library'), BRAND = path.join(ROOT, 'assets', 'brand'), TUTS = path.join(ROOT, 'docs', 'tutorials');
/** docs/tutorials/*.md in file-name order: { slug, title, summary } (title = the first "# " heading, summary = the first paragraph). */
async function tutorials() {
  const files = (await fsp.readdir(TUTS).catch(() => [])).filter((f) => /\.md$/i.test(f)).sort();
  return Promise.all(files.map(async (f) => {
    const md = await fsp.readFile(path.join(TUTS, f), 'utf8');
    const title = (/^#\s+(.+)$/m.exec(md) || [])[1] || f.replace(/\.md$/i, '');
    const summary = (md.replace(/\r/g, '').split('\n\n').find((p) => p.trim() && !p.startsWith('#')) || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    return { slug: f.replace(/\.md$/i, ''), title: title.trim(), summary };
  }));
}
const IDLE_MS = 6 * 3600e3;
const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
let PORT = Number(argVal('--port')) || 50300;
let lastActivity = Date.now();

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ttc': 'font/collection', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const JOB_RE = /^[A-Za-z0-9_][A-Za-z0-9_., -]{0,80}$/;   // spaces and commas allowed (inbox folders named after the video title); never slashes or a leading dot
const pDir = (job) => { if (!JOB_RE.test(job)) throw httpErr(400, 'bad job name'); return projectDir(job); };
function httpErr(code, msg) { const e = new Error(msg); e.code = code; return e; }
const rel = (job, abs) => path.relative(projectDir(job), abs).split(path.sep).join('/');

// ---------- events (SSE) ----------
const clients = new Set();   // { res, job }
function emit(job, type, data = {}) {
  const line = `event: ${type}\ndata: ${JSON.stringify({ job, ...data })}\n\n`;
  for (const c of clients) if (!c.job || c.job === job) c.res.write(line);
}
function emitAll(type, data = {}) { const line = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.res.write(line); }   // M21: every page hears it (Films, Now, Renders, badges)
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 25e3).unref();

// ---------- per-job review state: notes, inbox (for Claude), ask ----------
const reviewDir = (job) => path.join(pDir(job), 'review');
async function loadNotes(job) { return (await readJSON(path.join(reviewDir(job), 'notes.json'))) || { next: 1, notes: [] }; }
async function saveNotes(job, n) { await writeJSON(path.join(reviewDir(job), 'notes.json'), n); emit(job, 'notes'); }
/** audit 2026-12-03: every read-change-write of notes.json runs one at a time per job (two quick notes used to get the same id and
 *  one was lost; two parallel "fixed" updates undid each other). Never call withNotes from inside withNotes (it would wait on itself). */
const notesQ = new Map();
function withNotes(job, fn) { const run = (notesQ.get(job) || Promise.resolve()).then(fn, fn); notesQ.set(job, run.catch(() => {})); return run; }
async function loadInbox(job) { return (await readJSON(path.join(reviewDir(job), 'inbox.json'))) || { seq: 0, cursor: 0, items: [] }; }
/** audit #4 (fixed 2026-12-11): every inbox.json read-change-write (push and take) runs one at a time per job, so a push can't
 *  be lost under a take and two takes can't both deliver the same items. */
const inboxQ = new Map();
function withInbox(job, fn) { const run = (inboxQ.get(job) || Promise.resolve()).then(fn, fn); inboxQ.set(job, run.catch(() => {})); return run; }
async function pushInbox(job, item) {
  await withInbox(job, async () => {
    const ib = await loadInbox(job);
    ib.seq++; ib.items.push({ seq: ib.seq, at: new Date().toISOString(), ...item });
    if (ib.items.length > 500) ib.items = ib.items.slice(-500);
    await writeJSON(path.join(reviewDir(job), 'inbox.json'), ib);
  });
  wakeWaiters(job);
}
/** Everything after the cursor, consumed once (raw items, or null). `claim()` runs synchronously right before the cursor moves;
 *  if it returns false nothing is consumed (the waiter already finished: closed, timed out, or another job won). */
function takeInbox(job, claim = () => true) {
  return withInbox(job, async () => {
    const ib = await loadInbox(job);
    const items = ib.items.filter((x) => x.seq > ib.cursor);
    if (!items.length || !claim()) return null;
    ib.cursor = ib.seq; await writeJSON(path.join(reviewDir(job), 'inbox.json'), ib);
    return items;
  });
}
const waiters = new Map();   // job -> Set of fn
function wakeWaiters(job) { for (const fn of waiters.get(job) || []) fn(); }
const listening = (job) => (waiters.get(job)?.size || 0) > 0;

/** Claude's long-poll: everything after the cursor, once. Resolves at once if something waits, else on the next push or after `seconds`.
 *  `peek` = only what is already there (no waiting). */
async function waitInbox(job, seconds, req, { peek = false } = {}) {
  const now = await takeInbox(job); if (now) return expand(job, now);
  if (peek) return null;
  return new Promise((resolve) => {
    let done = false;
    const claim = () => (done ? false : (done = true));
    const set = waiters.get(job) || waiters.set(job, new Set()).get(job);
    const finish = (val) => { set.delete(wake); clearTimeout(timer); emit(job, 'listening', { on: listening(job) }); resolve(val); };
    const wake = async () => { if (done) return; try { const r = await takeInbox(job, claim); if (r) finish(await expand(job, r)); } catch (e) { console.error(`inbox ${job}: ${e.message}`); } };
    const timer = setTimeout(() => { if (claim()) finish([]); }, Math.max(1, seconds) * 1000);
    req.on('close', () => { if (claim()) finish(null); });
    set.add(wake); emit(job, 'listening', { on: true });
  });
}
/** Inbox items with the notes filled in (so Claude gets text, times, words and picture paths in one go). */
async function expand(job, items) {
  const N = await loadNotes(job);
  const abs = (r) => (r ? path.join(pDir(job), r) : null);
  return items.map((it) => {
    if (it.type !== 'notes') return it;
    const notes = it.ids.map((id) => N.notes.find((n) => n.id === id)).filter(Boolean).map((n) => ({ ...n, frame: abs(n.frame), closeup: abs(n.closeup), ...(n.before ? { before: { ...n.before, frame: abs(n.before.frame) } } : {}), ...(n.fix ? { fix: { ...n.fix, frame: abs(n.fix.frame) } } : {}) }));   // BE1 #23: before/fix frames absolute too
    return { ...it, notes };
  });
}

// ---------- job bundle for the UI ----------
async function bundle(job) {
  const dir = pDir(job);
  if (!exists(path.join(dir, 'project.json'))) throw httpErr(404, `no project "${job}"`);
  const project = await loadProject(job);
  const media = await readJSON(path.join(dir, 'analysis', 'media.json'));
  const sync = (await readJSON(path.join(dir, 'analysis', 'sync.json'))) || { clips: {} };
  const timeline = await readJSON(path.join(dir, 'timeline.json'));
  const plan = await readJSON(path.join(dir, 'plan', 'cut-plan.json'));
  const byId = new Map((media?.assets || []).map((a) => [a.id, a]));
  const clips = {};
  for (const id of media?.rawOrder || []) {
    const c = byId.get(id); if (!c) continue;
    const s = sync.clips?.[id];
    const mic = s?.status === 'synced' ? byId.get(s.audio) : null;
    const words = await readJSON(path.join(dir, 'analysis', 'words', `${id}.json`));
    const v = c.probe.video || {};
    clips[id] = {
      id, name: c.name, duration: c.probe.duration, fps: v.fps?.str || '30/1', width: c.proxy?.width || v.width, height: c.proxy?.height || v.height,
      proxy: c.outputs?.proxy ? c.outputs.proxy.split('\\').join('/') : null,
      voice: await voiceProxy(job, c, mic, s).catch((e) => { console.error(`voice proxy ${id}: ${e.message}`); return null; }),
      filmstrip: c.filmstrip ? { file: rel(job, c.filmstrip.file), per: c.filmstrip.per, cols: c.filmstrip.cols, tileW: c.filmstrip.tileW, tileH: c.filmstrip.tileH, count: c.filmstrip.count } : null,
      peaks: (mic?.outputs?.peaks || c.outputs?.peaks || '').split('\\').join('/') || null,
      peaksMap: mic ? timeMap(s) : { a: 0, b: 1 }, audio: mic ? 'mic' : 'camera',
      rotate: Number(plan?.clips?.[id]?.rotate || 0),
      words: words ? words.words.map((w) => [w.i, w.text, w.start, w.end, w.p == null ? null : +w.p.toFixed(2)]) : [],
    };
  }
  const cutMp4 = path.join(dir, 'conform', 'cut.mp4');
  const review = exists(path.join(dir, 'cut-review.md')) ? await fsp.readFile(path.join(dir, 'cut-review.md'), 'utf8') : '';
  const verify = await readJSON(path.join(dir, 'conform', 'verify.json'));
  const versions = (await readJSON(path.join(dir, 'review', 'versions.json'))) || [];
  const N = await loadNotes(job);
  return {
    job, stages: STAGES.map(([k, label, m]) => ({ key: k, label, milestone: m, ...(project.stages[k] || { status: 'todo' }) })),
    edit: exists(path.join(dir, 'edit.json')) ? await import('../lib/edit.mjs').then((m) => m.editStatus(job)).then((s) => ({ next: s.next, done: s.done, of: s.of, preset: s.settings.preset, engines: s.settings.engines, steps: s.steps.map((x) => ({ id: x.id, kind: x.kind, done: x.done, stage: x.stage })) })).catch(() => null) : null,
    timeline, clips, version: versions.length || (exists(cutMp4) ? 1 : 0), versions: versions.map(({ segments, ...v }) => v),
    cut: renderedCut(dir),
    audio: await readJSON(path.join(dir, 'audio', 'audio.json')).then((a) => (a ? { pass: a.pass, lufs: a.after.lufs, truePeak: a.after.truePeak, at: a.at } : null)),
    joinsSheet: exists(path.join(dir, 'conform', 'joins.jpg')) ? 'conform/joins.jpg' : null,
    checks: review.split('\n').filter((l) => l.startsWith('CHECK ')).map((l) => l.slice(6)),
    verify: verify?.summary || null, notes: N.notes, listening: listening(job), ask: pendingAsk.get(job)?.public || null,
    render: renders.get(job)?.public || null,
    plan: await planBundle(dir),
    gfx: await gfxBundle(dir),
    grade: await gradeBundle(dir),
    clipsMined: await clipsBundle(dir),
    sort: await sortBundle(dir),
    rubric: await rubricBundle(dir, project),
    board: await readJSON(path.join(dir, 'plan', 'board.json')),   // M36: the RUBRIC Storyboards pitch board on this cut
    sound: await soundBundle(dir),
    qa: await readJSON(path.join(dir, 'qa', 'qa.json')),
    edits: (await readJSON(path.join(dir, 'review', 'edits.json'))) || [],   // M29 typed edits
  };
}

/** M6: the timed beat map (+ the music beat grid for the MUSIC lane). */
async function planBundle(dir) {
  const t = await readJSON(path.join(dir, 'plan', 'beatmap.timed.json'));
  if (!t) return null;
  const grid = t.music ? await readJSON(path.join(dir, 'analysis', 'music', `${t.music.asset}.beats.json`)) : null;
  return { ...t, limits: undefined, grid: grid ? { bpm: grid.bpm, beats: grid.beats, bars: grid.bars, drops: grid.drops, hits: strongHits(grid), offset: t.music.offset || 0 } : null,   // M52: strong hits for the MUSIC lane
    mtime: fs.statSync(path.join(dir, 'plan', 'beatmap.timed.json')).mtimeMs };
}

/** M9: the mix as the render made it (stems at master gain + every SFX cue with its gain), so the Studio plays the same mix live. */
async function soundBundle(dir) {
  const ap = await readJSON(path.join(dir, 'sound', 'sound.applied.json'));
  if (!ap) return null;
  const { sfxIndex, byRole } = await import('../lib/sfxlib.mjs');
  const roles = {}; for (const [r, fs0] of byRole(await sfxIndex())) roles[r] = fs0.filter((x) => x.dur <= 8).map(({ file, dur, hit, loudDb }) => ({ file, dur, hit, loudDb }));
  const st = path.join(dir, 'sound', 'stems');
  const stems = {}; for (const k of ['voice', 'music', 'sfx']) if (exists(path.join(st, `${k}.wav`))) stems[k] = `sound/stems/${k}.wav`;
  delete stems.sfx;   // the Studio plays SFX cue by cue (so a drag is heard at once), not the SFX stem
  const project = await loadProject(path.basename(dir));
  const S = ap.settings;
  return { at: ap.at, pass: ap.pass, checks: ap.checks, final: ap.final, masterGainDb: ap.masterGainDb, voiceLoud: ap.voiceLoud, stems, stale: project.stages.sound?.status === 'stale',
    cues: ap.cues.map(({ id, role, file, hit, start, dur, gainDb, why, anchor }) => ({ id, role, file, hit, start, dur, gainDb, why, anchored: !!anchor })),
    music: ap.music ? { bpm: ap.music.bpm, offset: ap.music.offset, entry: ap.music.entry, joins: ap.music.joins, drop: ap.music.drop, duckDb: ap.music.duckDb } : null,
    mix: { voice: 0, sfx: 0, music: 0, ...(S.mix || {}) }, levels: S.sfx.levels, sfxShift: S.sfx.shiftDb + S.sfx.levelDb + (S.mix?.sfx || 0), roles };
}

/** M8: the grade settings + per-clip balance + looks, so the Studio builds the same LUT live. */
/** M18: ranked clips of a long recording + what the user ticked + the child jobs made. */
async function clipsBundle(dir) {
  const R = await readJSON(path.join(dir, 'clips', 'ranked.json')); if (!R) return null;
  const P = (await readJSON(path.join(dir, 'clips', 'picks.json'))) || {};
  return { at: R.at, sourceSec: R.sourceSec, rules: R.rules, clips: R.clips.map(({ text: _t, ...c }) => c), dropped: (R.dropped || []).map((c) => ({ id: c.id, score: c.score })), picks: P.picks || [], made: P.made || [] };
}
/** M33: a sort session's matches (every span: which script, how complete, where) + what each row plays from. */
async function sortBundle(dir) {
  const O = await readJSON(path.join(dir, 'sort', 'sort.json')); if (!O) return null;
  const media = await readJSON(path.join(dir, 'analysis', 'media.json'));
  const play = {};
  for (const a of media?.assets || []) {
    if (a.role === 'audio' && a.outputs?.wav) play[a.id] = { file: a.outputs.wav.split('\\').join('/'), kind: 'audio' };
    if (a.role === 'raw' && a.outputs?.proxy) play[a.id] = { file: a.outputs.proxy.split('\\').join('/'), kind: 'video' };
  }
  return { at: O.at, applied: O.applied, rows: O.rows, found: O.found, missing: O.missing, scripts: O.scripts, play };
}
async function gradeBundle(dir) {
  const { gradeSettings, listLooks } = await import('../lib/grade.mjs');
  const s = await gradeSettings(dir);
  const applied = await readJSON(path.join(dir, 'grade', 'grade.applied.json'));
  return { settings: s, balance: (await readJSON(path.join(dir, 'grade', 'balance.json'))) || {}, looks: await listLooks(),
    applied: applied ? { at: applied.at, pass: applied.pass, look: applied.settings.look, warns: applied.warns } : null };
}

/** M7: the built graphics + caption phrases (GFX / CAPS lanes, live overlay, split re-framing). */
async function gfxBundle(dir) {
  const f = path.join(dir, 'gfx', 'spec.json');
  const s = await readJSON(f); if (!s) return null;
  return { mtime: fs.statSync(f).mtimeMs, format: s.format, W: s.W, H: s.H,
    graphics: s.graphics.map((g) => ({ id: g.id, template: g.template, treatment: g.treatment, layout: g.layout, on: g.on, off: g.off, reframe: g.reframe, text: g.items.map((i) => i.text).join(' · '), items: g.items.map((i) => i.text), ...(g.behind && exists(path.join(dir, 'gfx', `${g.id}.fg.webm`)) ? { behind: true, fg: `gfx/${g.id}.fg.webm` } : {}), ...(exists(path.join(dir, 'gfx', `${g.id}.presenter.webm`)) ? { pfg: `gfx/${g.id}.presenter.webm`, ...(g.presenter ? { fg: `gfx/${g.id}.presenter.webm` } : {}) } : {}) })),   // night-class: the cut-out presenter
    background: (s.background || []).map((b, i) => ({ from: b.from, to: b.to, effect: b.effect, ...(exists(path.join(dir, 'gfx', `BG${i + 1}.bg.webm`)) ? { file: `gfx/BG${i + 1}.bg.webm` } : {}) })),
    captions: s.captions?.on ? s.captions.phrases.map((p) => [p.s, p.e, p.words.map((w) => w.text).join(' '), p.y == null ? 0 : 1, p.id || null]) : [],
    moves: s.moves || [], broll: (s.broll || []).filter((b) => exists(path.join(dir, b.file))).map((b) => ({ id: b.id, on: b.on, off: b.off, layout: b.layout, file: b.file, y0: b.y0 ?? null })) };   // M22
}

/** The cut to play in "Rendered": the polished-sound version (M5) when it is newer than the cut itself. */
function renderedCut(dir) {
  const cut = path.join(dir, 'conform', 'cut.mp4'), pol = path.join(dir, 'conform', 'cut-polished.mp4');
  if (!exists(cut)) return null;
  const mix = path.join(dir, 'conform', 'cut-mix.mp4');   // M9: the finished mix, while it is newer than the picture it was made on
  if (exists(mix)) {
    const newest = Math.max(...['cut-gfx.mp4', 'cut-graded.mp4', 'cut-polished.mp4', 'cut.mp4'].map((n) => path.join(dir, 'conform', n)).filter(exists).map((p) => fs.statSync(p).mtimeMs));
    if (fs.statSync(mix).mtimeMs >= newest) return { file: 'conform/cut-mix.mp4', mtime: fs.statSync(mix).mtimeMs, polished: exists(pol), graphics: exists(path.join(dir, 'conform', 'cut-gfx.mp4')), graded: exists(path.join(dir, 'conform', 'cut-graded.mp4')), mixed: true };
  }
  const cm = fs.statSync(cut).mtimeMs;
  const gfx = path.join(dir, 'conform', 'cut-gfx.mp4');
  const best = Math.max(cm, exists(pol) ? fs.statSync(pol).mtimeMs : 0);
  const grd = path.join(dir, 'conform', 'cut-graded.mp4'), grdOk = exists(grd) && fs.statSync(grd).mtimeMs >= best;
  if (exists(gfx) && fs.statSync(gfx).mtimeMs >= best) return { file: 'conform/cut-gfx.mp4', mtime: fs.statSync(gfx).mtimeMs, polished: exists(pol), graphics: true, graded: grdOk && fs.statSync(gfx).mtimeMs >= fs.statSync(grd).mtimeMs };
  const gr = path.join(dir, 'conform', 'cut-graded.mp4');
  if (exists(gr) && fs.statSync(gr).mtimeMs >= best) return { file: 'conform/cut-graded.mp4', mtime: fs.statSync(gr).mtimeMs, polished: exists(pol), graded: true };
  if (exists(pol) && fs.statSync(pol).mtimeMs >= cm) return { file: 'conform/cut-polished.mp4', mtime: fs.statSync(pol).mtimeMs, polished: true };
  return { file: 'conform/cut.mp4', mtime: cm, polished: false };
}

/** Proxy picture + the PRIMARY audio (the Audacity mic, placed on the clip's clock) so the live preview sounds like the cut. */
const building = new Map();   // one ffmpeg per voice proxy, however many requests ask
function voiceProxy(job, c, mic, s) {
  const key = `${job}/${c.id}`;
  if (!building.has(key)) building.set(key, buildVoiceProxy(job, c, mic, s).finally(() => building.delete(key)));
  return building.get(key);
}
async function buildVoiceProxy(job, c, mic, s) {
  if (!c.outputs?.proxy) return null;
  if (!mic) return c.outputs.proxy.split('\\').join('/');
  const out = path.join(pDir(job), 'proxies', `${c.id}.voice.mp4`);
  const src = path.join(pDir(job), c.outputs.proxy), wav = path.join(pDir(job), mic.outputs.wav);
  if (exists(out) && fs.statSync(out).mtimeMs >= Math.max(fs.statSync(src).mtimeMs, fs.statSync(wav).mtimeMs)) return rel(job, out);
  const { a } = timeMap(s);
  const aIn = a >= 0 ? ['-ss', a.toFixed(4), '-i', wav] : ['-i', wav];
  // timestamps start at exactly 0 (Chromium refuses a first AAC packet with a negative timestamp)
  const af = ['-af', [a < 0 ? `adelay=${Math.round(-a * 1000)}:all=1` : '', 'aresample=async=1:first_pts=0'].filter(Boolean).join(',')];
  const tmp = out.replace(/\.mp4$/, `.part-${process.pid}-${Date.now()}.mp4`);
  // BE1 #27: the old proxy may be playing (Windows refuses the rename): retry (asking the player to let go); on failure keep
  // the old one and never leave the full-size temp file behind
  try {
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', src, ...aIn, '-map', '0:v:0', '-map', '1:a:0', ...af, '-t', String(c.probe.duration),
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp], `voice proxy ${c.id}`);
    await renameRetry(tmp, out);
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    if (exists(out)) { console.error(`voice proxy ${c.id}: ${e.message} (the older one is used)`); return rel(job, out); }
    throw e;
  }
  return rel(job, out);
}

// ---------- notes ----------
/** A note's pictures: the full-quality source frame (rotation applied) with the drawing on top, and a close-up of the drawn area. */
/** M10: a frame of the video the user is watching (graphics, grade, captions in it) at cut time t → review/notes/<name>.jpg */
async function finishedFrame(job, t, name) {
  const dir = pDir(job), rc = renderedCut(dir);
  if (!rc) return null;
  const out = path.join(await ensureDir(path.join(reviewDir(job), 'notes')), `${name}.jpg`);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', Math.max(0, t).toFixed(3), '-i', path.join(dir, rc.file), '-frames:v', '1', '-vf', 'scale=-2:960', '-q:v', '3', out], 'finished frame');
  return { frame: rel(job, out), file: rc.file, mtime: Math.round(rc.mtime) };
}
/** Where a note's moment is in the current cut: through its source clip + second (a re-cut moves it), else its old time. */
async function mappedTime(job, note) {
  const tl = await readJSON(path.join(pDir(job), 'timeline.json'));
  if (!tl || !note.source) return note.t;
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1), f = note.source.srcSec * fps;
  const seg = tl.tracks.V1.find((x) => x.clip === note.source.clip && f >= x.srcIn && f < x.srcOut);
  if (seg) return +((seg.recIn + (f - seg.srcIn)) / fps).toFixed(3);
  let best = null; for (const x of tl.tracks.V1.filter((y) => y.clip === note.source.clip)) { const dd = f < x.srcIn ? x.srcIn - f : f - x.srcOut; if (!best || dd < best.d) best = { d: dd, t: (f < x.srcIn ? x.recIn : x.recOut - 1) / fps }; }
  return best ? +best.t.toFixed(3) : note.t;
}
async function notePictures(job, note, drawingPng) {
  const dir = pDir(job);
  const tl = await readJSON(path.join(dir, 'timeline.json'));
  const media = await readJSON(path.join(dir, 'analysis', 'media.json'));
  const plan = await readJSON(path.join(dir, 'plan', 'cut-plan.json'));
  const seg = sourceAt(tl, note.t);
  if (!seg) return;
  const asset = media.assets.find((a) => a.id === seg.clip);
  const src = exists(asset.path) ? asset.path : path.join(dir, asset.outputs.proxy);
  const rot = (((Number(plan?.clips?.[seg.clip]?.rotate || 0)) % 360) + 360) % 360;
  const rv = { 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' }[rot] || '';
  const nd = await ensureDir(path.join(reviewDir(job), 'notes'));
  const frame = path.join(nd, `${note.id}.jpg`), close = path.join(nd, `${note.id}-close.jpg`);
  const ins = ['-ss', seg.srcSec.toFixed(3), '-i', src];
  let fc = `[0:v]${rv}scale=-2:1080,format=rgb24[f]`;
  if (drawingPng) {
    const dp = path.join(nd, `${note.id}-drawing.png`);
    await fsp.writeFile(dp, Buffer.from(drawingPng.replace(/^data:image\/png;base64,/, ''), 'base64'));
    ins.push('-i', dp);
    fc = `[0:v]${rv}scale=-2:1080,format=rgba[b];[1:v][b]scale2ref[d][b2];[b2][d]overlay=0:0,format=rgb24[f]`;
  }
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...ins, '-filter_complex', fc, '-map', '[f]', '-frames:v', '1', '-q:v', '3', frame], 'note frame');
  note.frame = rel(job, frame);
  const b = note.bbox || (note.pin ? { x: note.pin.x - 0.15, y: note.pin.y - 0.15, w: 0.3, h: 0.3 } : null);
  if (b) {
    const m = 0.06, x = Math.max(0, b.x - m), y = Math.max(0, b.y - m), w = Math.min(1 - x, b.w + 2 * m), h = Math.min(1 - y, b.h + 2 * m);
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', frame, '-vf', `crop=iw*${w.toFixed(4)}:ih*${h.toFixed(4)}:iw*${x.toFixed(4)}:ih*${y.toFixed(4)},scale='min(900,iw*3)':-2`, '-q:v', '3', close], 'note close-up');
    note.closeup = rel(job, close);
  }
}
/** Cut time (seconds) -> the source clip and second under it, from timeline.json. */
function sourceAt(tl, t) {
  if (!tl) return null;
  const [n, d] = tl.fps.split('/').map(Number); const fps = n / (d || 1);
  const f = Math.round(t * fps);
  const s = tl.tracks.V1.find((x) => f >= x.recIn && f < x.recOut) || tl.tracks.V1[tl.tracks.V1.length - 1];
  if (!s) return null;
  return { clip: s.clip, srcSec: (s.srcIn + Math.min(Math.max(0, f - s.recIn), Math.max(0, s.recOut - s.recIn - 1))) / fps, segment: s.id };   // BE1 low: a note past the last frame stays inside its segment
}
async function wordsAround(job, t, t2) {
  const w = await readJSON(path.join(pDir(job), 'conform', 'words.json'));
  if (!w) return { said: '', at: null };
  const a = t2 != null ? t : t - 2.5, b = t2 != null ? t2 : t + 2.5;
  const inside = w.words.filter((x) => x.end >= a && x.start <= b);
  const under = w.words.find((x) => x.start <= t && x.end >= t) || w.words.reduce((m, x) => (Math.abs(x.start - t) < Math.abs((m?.start ?? 1e9) - t) ? x : m), null);
  return { said: inside.map((x) => (x === under && t2 == null ? `[${x.text}]` : x.text)).join(' '), at: under ? { text: under.text, clip: under.clip, word: under.src } : null };
}

const NOTE_TAGS = ['Wording', 'Timing', 'Colour', 'Remove', 'Add', 'Image', 'Design', 'Audio'];   // M29 note tags
/** A new draft note: the moment, the words around it, its pictures; M29: a tag and the item it is about (graphic / caption / cue id). */
function makeNote(job, b) { return withNotes(job, () => makeNote0(job, b)); }
async function makeNote0(job, b) {
  const N = await loadNotes(job);
  const tl = await readJSON(path.join(pDir(job), 'timeline.json'));
  const note = {
    id: `n${N.next++}`, at: new Date().toISOString(), status: 'draft', by: 'user', version: tl?.version || null,
    t: +Number(b.t || 0).toFixed(3), t2: b.t2 != null ? +Number(b.t2).toFixed(3) : null, text: String(b.text || '').slice(0, 4000),
    pin: b.pin || null, bbox: b.bbox || null, drawn: !!b.drawing, replies: [],
    ...(NOTE_TAGS.includes(b.tag) ? { tag: b.tag } : {}), ...(b.target ? { target: String(b.target).slice(0, 80), targetKind: String(b.targetKind || '').slice(0, 20) || null } : {}),
  };
  note.source = sourceAt(tl, note.t);
  Object.assign(note, await wordsAround(job, note.t, note.t2));
  try { await notePictures(job, note, b.drawing); } catch (e) { note.pictureError = e.message.slice(0, 200); }
  try { note.before = await finishedFrame(job, note.t, `${note.id}-before`); } catch (e) { note.pictureError = (note.pictureError || '') + e.message.slice(0, 200); }   // M10: what the user saw
  N.notes.push(note); await saveNotes(job, N);
  return note;
}

// ---------- ask (Claude asks, the user clicks an answer) ----------
const pendingAsk = new Map();   // job -> { id, public, resolve[] , answer }
// ---------- renders (one at a time per job; the CLI does the work, its progress lines become events) ----------
const renders = new Map();
const planRuns = new Map();
function startPlanCheck(job) {   // re-validate + re-time + stills after a pick (the CLI does it; the UI reloads on "version")
  if (planRuns.get(job)) { planRuns.set(job, 'again'); return; }
  planRuns.set(job, 'running');
  const child = spawn(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'plan', job, '--json'], { cwd: ROOT, windowsHide: true, env: { ...process.env, ...STORAGE_ENV } });
  child.on('close', () => { const again = planRuns.get(job) === 'again'; planRuns.delete(job); emit(job, 'version', { by: 'plan' }); if (again) startPlanCheck(job); });
}

// M21: renders go through one queue for every job (several videos at once). "parallel" renders run side by side (settings.json
// studio.parallel, default 1; inside each, the CLI's own render/GPU locks still apply); one queued-or-running render per job (409);
// persisted in .cache/studio-queue.json, so a Studio restart re-queues what was running; cancel kills the process tree.
const QUEUE_FILE = path.join(PATHS.cache, 'studio-queue.json');
let queue = [];
try { queue = (JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8')).items || []).map((x) => (x.state === 'running' ? { ...x, state: 'queued', line: 're-queued after a Studio restart' } : x)); } catch {}
const procs = new Map();   // queue id -> child
let qSeq = queue.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0);
const pubOf = (x) => ({ id: x.id, job: x.job, cmd: x.cmd, state: x.state, running: x.state === 'running', queued: x.state === 'queued', line: x.line, pct: x.pct ?? null, note: x.note || '', verify: !!x.verify, added: x.added, started: x.started || null, ended: x.ended || null, ok: x.ok ?? null, result: x.result || null, position: x.state === 'queued' ? queue.filter((y) => y.state === 'queued').indexOf(x) + 1 : 0 });
function saveQueue() {
  const live = queue.filter((x) => x.state === 'queued' || x.state === 'running'), old = queue.filter((x) => !(x.state === 'queued' || x.state === 'running')).slice(-200);
  queue = [...old, ...live].sort((a, b) => a.added - b.added);
  writeFileAtomic(QUEUE_FILE, JSON.stringify({ items: queue }, null, 1)).catch(() => {});
}
function settingsAll() { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'settings.json'), 'utf8')) || {}; } catch { return {}; } }
const parallel = () => Math.max(1, Math.min(4, Number(settingsAll().studio?.parallel) || 1));
function queueChanged(x) {
  if (x) { renders.set(x.job, { running: x.state === 'running' || x.state === 'queued', public: pubOf(x) }); emit(x.job, 'render', pubOf(x)); }
  saveQueue(); emitAll('queue', { items: queue.slice(-60).map(pubOf), parallel: parallel() });
}
function startRender(job, { verify = false, note = '', cmd = 'cut' } = {}) {
  if (queue.some((x) => x.job === job && (x.state === 'queued' || x.state === 'running'))) throw httpErr(409, 'a render is already queued or running for this job');
  const x = { id: 'r' + (++qSeq), job, cmd, verify, note, state: 'queued', line: 'queued', added: Date.now() };
  if (['sound', 'gfx', 'grade', 'cut'].includes(cmd)) x.thenExport = markExportStale(job, cmd);   // the finished MP4 no longer matches: re-made after this render
  queue.push(x); queueChanged(x); pump();
  return pubOf(x);
}
/** The job's export was done/approved and a render is about to change what it was made from: mark it stale now (so the old MP4
 *  can't be approved in the gap) and return true = export again when the renders finish. */
function markExportStale(job, cmd) {
  const f = path.join(projectDir(job), 'project.json');
  let p; try { p = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return false; }
  const s = p.stages?.export;
  if (s?.status === 'stale' && s.reexport) return true;
  if (!s || !['done', 'approved'].includes(s.status)) return false;
  p.stages.export = { ...s, status: 'stale', note: `changed in the Studio after the export (${cmd}): exporting again`, wasStatus: s.status, reexport: true };
  p.updated = new Date().toISOString();
  const tmp = `${f}.tmp-${process.pid}-${Date.now()}`; fs.writeFileSync(tmp, JSON.stringify(p, null, 2) + '\n');   // BE1 #26: atomic (tmp + rename)
  for (let i = 0; ; i++) { try { fs.renameSync(tmp, f); break; } catch (e) { if (i >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { fs.rmSync(tmp, { force: true }); throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1)); } }
  return true;
}
function pump() {
  while (queue.filter((x) => x.state === 'running').length < parallel()) {
    const x = queue.find((y) => y.state === 'queued'); if (!x) return;
    runQueued(x);
  }
}
function runQueued(x) {
  const a = [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), x.cmd, x.job, '--json'];
  if (x.cmd === 'cut' && !x.verify) a.push('--no-verify');
  if (x.cmd === 'cut' && x.note) a.push('--note', x.note);
  if (x.cmd === 'export') { try { if (JSON.parse(fs.readFileSync(path.join(projectDir(x.job), 'edit.json'), 'utf8')).resolve === false) a.push('--no-resolve'); } catch { /* no edit.json */ } }
  const child = spawn(process.execPath, a, { cwd: ROOT, windowsHide: true, env: { ...process.env, ...STORAGE_ENV, BENEFIC_RENDER_HELD: '' } });
  procs.set(x.id, child);
  Object.assign(x, { state: 'running', started: Date.now(), line: 'starting…', pid: child.pid }); queueChanged(x);
  let out = '', buf = '', last = 0;
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => {
    buf += d; let k;
    while ((k = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); if (!line) continue;
      x.line = line; const m = /(\d{1,3}(?:\.\d)?)\s?%/.exec(line); if (m) x.pct = Math.min(100, Number(m[1]));
      if (Date.now() - last > 250) { last = Date.now(); queueChanged(x); }
    }
  });
  child.on('close', (code) => {
    procs.delete(x.id); x.ended = Date.now();
    if (x.cancelling) { x.state = 'cancelled'; x.line = 'cancelled'; x.ok = false; }
    if (x.state !== 'cancelled') {
      try { x.result = JSON.parse(out); } catch { x.result = { error: out.trim().slice(-400) || 'exit ' + code }; }
      x.ok = code === 0 && !x.result.error; x.state = x.ok ? 'done' : 'failed';
      if (JSON.stringify(x.result).length > 6000) x.result = { error: x.result.error || null, verify: x.result.verify ? { pass: x.result.verify.pass } : undefined, trimmed: true };
    }
    queueChanged(x); emit(x.job, 'version', { by: 'render' }); pump();
    if (x.ok) sbSoon(x.job);   // M37: a new review render goes to Storyboards
    afterRender(x).catch((e) => console.error(`edits check ${x.job}: ${e.message}`));
  });
}
/** M29: a render finished: check the typed edits applied before it started (same command), push edit-done / edit-failed, then
 *  start the render the remaining applied edits need (a caption edit + an SFX mute = gfx, then sound). */
async function afterRender(x) {
  if (!exists(path.join(projectDir(x.job), 'review', 'edits.json'))) return;
  const E = await import('../lib/edits.mjs');
  const r = await E.checkEdits(x.job, { cmd: x.cmd, before: x.started || Date.now(), renderError: x.ok ? null : (x.result?.error || x.state) });
  for (const e of r.done) await pushInbox(x.job, { type: 'edit-done', id: e.id, editType: e.type, target: e.target, to: e.to, result: e.result || null });
  for (const e of r.failed) await pushInbox(x.job, { type: 'edit-failed', id: e.id, editType: e.type, target: e.target, to: e.to, why: e.why });
  if (r.checked) emit(x.job, 'version', { by: 'edits', message: r.failed.length ? `edit ${r.failed.map((e) => e.id).join(', ')} failed its check` : `edit ${r.done.map((e) => e.id).join(', ')} done` });
  if (x.state === 'cancelled') return;
  const waiting = (await E.loadEdits(x.job)).filter((e) => e.status === 'applied');
  if (waiting.length && !queue.some((y) => y.job === x.job && (y.state === 'queued' || y.state === 'running'))) startRender(x.job, { cmd: waiting[0].cmd, note: `typed edit(s) ${waiting.filter((e) => e.cmd === waiting[0].cmd).map((e) => e.id).join(', ')}` });
  const next = queue.find((y) => y.job === x.job && (y.state === 'queued' || y.state === 'running'));
  if (x.thenExport && x.ok) {   // re-export once the last render of this change is done
    if (next) next.thenExport = true;
    else { startRender(x.job, { cmd: 'export' }); await pushInbox(x.job, { type: 'reexport', after: x.cmd, why: 'changed after the export; the MP4 is being made again' }); }
  }
}
function cancelQueued(id) {
  const x = queue.find((y) => y.id === id); if (!x) throw httpErr(404, 'no such render');
  if (x.state === 'queued') { x.state = 'cancelled'; x.ended = Date.now(); x.line = 'cancelled before it started'; queueChanged(x); return pubOf(x); }
  if (x.state !== 'running') throw httpErr(409, 'render ' + id + ' is ' + x.state);
  // BE1 low: the render counts as running until its process tree has really gone (it used to read "cancelled" at once, so a
  // new render of the same job could start next to the dying one); close() then marks it cancelled
  x.cancelling = true; x.line = 'cancellingâ€¦';
  const c = procs.get(id); if (c?.pid) spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  queueChanged(x); return pubOf(x);
}
setTimeout(pump, 500);

// ---------- M21: overview of every job (Films / Now pages), posters, Claude's wait across jobs ----------
const posterBusy = new Map();
async function poster(job) {
  const dir = pDir(job), out = path.join(dir, 'review', 'poster.jpg');
  const src = ['conform/cut-mix.mp4', 'conform/cut-gfx.mp4', 'conform/cut-graded.mp4', 'conform/cut.mp4'].map((f) => path.join(dir, f)).find(exists)
    || (await readJSON(path.join(dir, 'analysis', 'media.json')))?.assets?.map((a) => a.outputs?.proxy && path.join(dir, a.outputs.proxy)).find((f) => f && exists(f));   // BE1 #22: a.proxy is the probe object
  if (!src) return null;
  if (exists(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) return out;
  if (!posterBusy.has(job)) posterBusy.set(job, (async () => {
    await ensureDir(path.dirname(out));
    const pr = await runOk(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], 'probe').catch(() => null);
    const d = Number(pr?.stdout?.trim()) || 4;
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', (d * 0.3).toFixed(2), '-i', src, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', out], 'poster');
  })().finally(() => posterBusy.delete(job)));
  await posterBusy.get(job);
  return exists(out) ? out : null;
}
// ---------- the turtle menu: the two RUBRIC apps inside the Studio (their own servers, never changed; started on demand) ----------
const APPS = {
  scripts: { name: 'Benefic Scripts', health: '/api/health', conf: async () => { const c = await (await import('../lib/rubric.mjs')).rubricConfig(); return { url: c.url, dir: path.dirname(c.data) }; } },
  storyboard: { name: 'Benefic Storyboard', health: '/api/meta', conf: async () => { const c = await (await import('../lib/storyboards.mjs')).sbConfig(); return { url: c.url, dir: c.dir }; } },
};
async function appStatus(id) {
  const A = APPS[id], c = await A.conf();
  let up = false; try { up = (await fetch(`${c.url}${A.health}`, { signal: AbortSignal.timeout(1500) })).ok; } catch {}
  return { id, name: A.name, url: c.url, up, installed: exists(path.join(c.dir, 'server.mjs')) };
}
const appStarting = new Map();
async function appStart(id) {
  const A = APPS[id]; if (!A) throw httpErr(404, 'no such app');
  let s = await appStatus(id); if (s.up) return s;
  if (!s.installed) throw httpErr(409, `${A.name} is not installed where settings.json says`);
  if (!appStarting.has(id)) {
    const c = await A.conf(), port = new URL(c.url).port;
    // its own process, detached: it keeps running after the Studio closes (like starting it in its own terminal)
    const ch = spawn(process.execPath, [path.join(c.dir, 'server.mjs'), ...(port ? [port] : [])], { cwd: c.dir, detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ...STORAGE_ENV } });
    ch.unref(); appStarting.set(id, Date.now()); setTimeout(() => appStarting.delete(id), 15e3);
  }
  for (let i = 0; i < 40 && !s.up; i++) { await new Promise((r) => setTimeout(r, 250)); s = await appStatus(id); }
  return s;
}

// ---------- M37: RUBRIC Storyboards review sync (engine/lib/storyboards.mjs does the work; the Studio owns the notes) ----------
const sbRuns = new Map();   // job -> promise (one sync at a time per job)
async function sbTick(job, { push = true, force = false } = {}) {
  if (sbRuns.has(job)) return sbRuns.get(job);
  const run = (async () => {
    const SB = await import('../lib/storyboards.mjs');
    if (!(await SB.reviewEnabled(job))) return { skipped: 'this job does not use RUBRIC Storyboards' };
    const dir = pDir(job), cut = renderedCut(dir), p = await loadProject(job).catch(() => null), out = {};
    const atReview = cut && (cut.mixed || ['done', 'running', 'approved'].includes(p?.stages?.review?.status));
    if (push && atReview) {
      try { out.push = await SB.pushReview(job, { file: path.join(dir, cut.file), version: (await readJSON(path.join(dir, 'timeline.json')))?.version || null, force }); }
      catch (e) { out.push = { error: e.message }; console.log(`  Storyboards: could not send ${job}: ${e.message}`); }
    }
    out.sync = await SB.syncComments(job, { loadNotes, saveNotes, makeNote, pushInbox }).catch((e) => ({ error: e.message }));
    const s = out.sync || {}, n = ['pulled', 'pushed', 'edited', 'closedThere', 'closedHere', 'reopened'].reduce((a, k) => a + (s[k]?.length || 0), 0);
    if (n || (out.push && !out.push.skipped && !out.push.error)) emit(job, 'version', { by: 'storyboards', message: `Storyboards: ${[out.push?.shots ? 'render sent' : '', ...['pulled', 'pushed', 'closedThere', 'closedHere', 'reopened'].filter((k) => s[k]?.length).map((k) => `${s[k].length} ${{ pulled: 'new note(s) from there', pushed: 'note(s) sent there', closedThere: 'closed there', closedHere: 'closed here', reopened: 'reopened' }[k]}`)].filter(Boolean).join(', ')}` });
    return out;
  })().finally(() => sbRuns.delete(job));
  sbRuns.set(job, run);
  return run;
}
const sbSoon = (job) => { setTimeout(() => sbTick(job).catch((e) => console.log(`  Storyboards ${job}: ${e.message}`)), 50); };
// every 20 s: the jobs waiting at the review gate (Storyboards has no push events)
setInterval(async () => {
  try {
    for (const d of await fsp.readdir(path.join(ROOT, 'projects'), { withFileTypes: true })) {
      if (!d.isDirectory() || !JOB_RE.test(d.name)) continue;
      const p = await readJSON(path.join(ROOT, 'projects', d.name, 'project.json'));
      if (p && (p.script?.id || p.storyboard || p.storyboardReview) && ['done', 'running'].includes(p.stages?.review?.status)) await sbTick(d.name).catch(() => {});
    }
  } catch {}
}, Number(process.env.BENEFIC_SB_POLL_MS) || 20e3).unref();

/** M34: move the job's linked RUBRIC script to a stage (never fails the request: a note in the log instead). */
async function scriptStage(job, stage, opts = {}) {
  try { const R = await import('../lib/rubric.mjs'), ln = await R.scriptFor(job); if (!ln) return null; const r = await R.setStage([ln.id], stage, opts); if (r.ids.length) console.log(`  RUBRIC: ${ln.id} → ${stage} (${r.via})`); return r; }
  catch (e) { console.log(`  RUBRIC: could not move ${job}'s script to ${stage}: ${e.message}`); return null; }
}
/** M34 Studio Script tab: the job's RUBRIC script (hook said, every line with whether the edit says it, caption). */
async function rubricBundle(dir, project) {
  if (!project?.script?.id) return null;
  try {
    const RB = await import('../lib/rubric.mjs'), { scriptLines } = await import('../lib/sort.mjs');
    const S = await RB.getScript(project.script.id, { version: project.script.version }); if (!S) return { id: project.script.id, missing: true };
    const words = (await readJSON(path.join(dir, 'conform', 'words.json')))?.words || [];
    const hook = S.hooks.find((h) => h.id === (project.script.hook || S.hook)) || S.hooks[0];
    return { id: S.id, title: S.title, version: S.version, status: S.status, post: RB.postTag(S.tags), tags: S.tags, hook: hook ? { id: hook.id, text: RB.spoken(hook.text) } : null,
      lines: words.length ? scriptLines(RB.spoken(S.rawBody), words) : RB.spoken(S.rawBody).split(/(?<=[.!?])\s+|\n+/).filter(Boolean).map((text) => ({ text, cov: null })),
      hookCov: hook && words.length ? scriptLines(RB.spoken(hook.text), words).reduce((a, l) => a + (l.cov || 0), 0) / Math.max(1, scriptLines(RB.spoken(hook.text), words).length) : null,
      caption: S.caption, cues: (S.rawBody.match(/\[(SHOW|FOOTNOTE)[^\]]*\]/gi) || []) };
  } catch (e) { return { id: project.script.id, error: e.message }; }
}
async function overview() {
  const dirs = (await fsp.readdir(path.join(ROOT, 'projects'), { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && JOB_RE.test(d.name));
  const { editStatus } = await import('../lib/edit.mjs');
  const SI = await (await import('../lib/rubric.mjs')).scriptIndex();   // M34: every script's stage + post tag
  const one = async (job) => {
    const dir = path.join(ROOT, 'projects', job), p = await readJSON(path.join(dir, 'project.json')); if (!p) return null;
    const tl = await readJSON(path.join(dir, 'timeline.json')), N = await readJSON(path.join(dir, 'review', 'notes.json')), ej = exists(path.join(dir, 'edit.json'));
    let edit = null; if (ej) { try { const st = await editStatus(job); edit = { done: st.done, of: st.of, next: st.next, engines: st.settings.engines, preset: st.settings.preset }; } catch {} }
    const notes = N?.notes || [], fpsv = tl ? (() => { const [n, d] = String(tl.fps).split('/').map(Number); return n / (d || 1); })() : 0;
    const exp = exists(path.join(dir, 'exports')) ? (await fsp.readdir(path.join(dir, 'exports')).catch(() => [])).filter((f) => /\.mp4$/i.test(f) && !/-social\.mp4$/i.test(f)) : [];
    const stages = Object.entries(p.stages || {}).map(([key, v]) => ({ key, status: v.status }));
    const r = renders.get(job), trial = await (await import('../lib/trial.mjs')).trialInfo(job, p).catch(() => null);   // M40
    return { job, test: job.startsWith('_'), trial, updated: p.updated, preset: p.preset || null, stages, edit,
      posted: p.posted || (p.script?.id && SI[p.script.id]?.status === 'posted' ? { at: new Date(SI[p.script.id].stamps.posted || Date.now()).toISOString(), from: 'rubric' } : null),
      script: p.script?.id ? { id: p.script.id, title: SI[p.script.id]?.title || p.script.title, version: p.script.version || 'a', hook: p.script.hook || null, status: SI[p.script.id]?.status || null, post: SI[p.script.id]?.post || null } : null,
      duration: tl && fpsv ? +(tl.tracks.V1.reduce((a, v) => a + (v.srcOut - v.srcIn), 0) / fpsv).toFixed(2) : null, width: tl?.width || null, height: tl?.height || null,
      notes: { open: notes.filter((n) => !['approved', 'wontfix'].includes(n.status)).length, draft: notes.filter((n) => n.status === 'draft').length, fixed: notes.filter((n) => n.status === 'fixed').length, all: notes.length },
      exports: exp, listening: listening(job), render: r?.public || null, poster: exists(path.join(dir, 'conform', 'cut.mp4')) || exists(path.join(dir, 'proxies')) };
  };
  return (await Promise.all(dirs.map((d) => one(d.name).catch(() => null)))).filter(Boolean).sort((x, y) => String(y.updated).localeCompare(String(x.updated)));
}
/** Claude's long-poll over several jobs: the first job with something from the user. */
async function waitAny(jobs, seconds, req) {
  // audit #4: only the job that is returned has its items consumed (a shared claim, taken synchronously inside that job's
  // inbox queue); the others stay unread for the next wait.
  let done = false;
  const claim = () => (done ? false : (done = true));
  for (const j of jobs) { const r = await takeInbox(j, claim); if (r) return { job: j, items: await expand(j, r) }; }
  return new Promise((resolve) => {
    const sets = [];
    const finish = (val) => { for (const [set, fn, j] of sets) { set.delete(fn); emit(j, 'listening', { on: listening(j) }); } clearTimeout(timer); resolve(val); };
    for (const j of jobs) {
      const set = waiters.get(j) || waiters.set(j, new Set()).get(j);
      const fn = async () => { if (done) return; try { const r = await takeInbox(j, claim); if (r) finish({ job: j, items: await expand(j, r) }); } catch (e) { console.error(`inbox ${j}: ${e.message}`); } };
      set.add(fn); sets.push([set, fn, j]); emit(j, 'listening', { on: true });
    }
    const timer = setTimeout(() => { if (claim()) finish({ job: null, items: [] }); }, Math.max(1, seconds) * 1000);
    req.on('close', () => { if (claim()) finish(null); });
  });
}

// ---------- plan edits from the Studio (drag / split / delete) ----------
async function applyEdit(job, body) {
  const dir = pDir(job);
  const planFile = path.join(dir, 'plan', 'cut-plan.json');
  const plan = await readJSON(planFile);
  if (!plan) throw httpErr(400, 'no cut plan yet: run the cut stage first');
  const segs = (body.segments || []).map((s) => ({ clip: String(s.clip), in: +Number(s.in).toFixed(3), out: +Number(s.out).toFixed(3), why: String(s.why || '').slice(0, 300) }));
  if (!segs.length || segs.some((s) => !(s.out > s.in))) throw httpErr(400, 'segments need in < out');
  await ensureDir(path.join(dir, 'plan', 'history'));
  await fsp.copyFile(planFile, path.join(dir, 'plan', 'history', `cut-plan-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
  plan.segments = segs;
  plan.lastEdit = String(body.note || 'edited in the Studio').slice(0, 200);
  plan.editedInStudio = new Date().toISOString();
  await writeJSON(planFile, plan);
  await pushInbox(job, { type: 'edit', note: plan.lastEdit, segments: segs.length, keptSec: +segs.reduce((a, s) => a + s.out - s.in, 0).toFixed(2) });
  return startRender(job, { verify: !!body.verify, note: plan.lastEdit });
}

// ---------- M25: the Brand page (profile interview, client kits, fonts on this PC, the B-roll library) ----------
/** Engine errors (BeneficError: message + fix) become a 400 the page can show; anything else stays a 500. */
async function bx(fn) {
  try { return await fn(); } catch (e) { if (e.code >= 400 && e.code < 600) throw e; if (e.fix !== undefined || e.name === 'BeneficError') throw httpErr(400, e.fix ? `${e.message}. ${e.fix}` : e.message); throw e; }
}
const kitParam = (v) => { const k = String(v || '').trim(); if (!k) return null; if (!/^[a-z0-9-]{1,40}$/.test(k)) throw httpErr(400, 'bad kit id'); return k; };
const UPLOAD_IMG = /\.(png|svg|jpe?g|webp)$/i;
const brollRun = { running: false, started: null, done: null, result: null, error: null };
/** Folders the page may show files from: the brand folder, client kits, the B-roll sheets (wherever the library lives). */
async function brandFileRoots() {
  const { LIB_DIR } = await import('../lib/assetref.mjs');
  return [BRAND, path.join(ROOT, 'assets', 'kits'), path.join(ROOT, 'assets', 'broll', 'sheets'), path.join(LIB_DIR, 'sheets')];
}
async function brandState(kit) {
  const Br = await import('../lib/brand.mjs');
  const rep = await bx(() => Br.brandReport({ kit }));
  const obj = kit ? await bx(() => Br.readKit(kit)) : await Br.readProfile();
  return { kit, name: kit ? obj.name || kit : null, text: rep.text, design: rep.design, checks: rep.checks, interview: rep.interview,
    site: obj.brand?.site || null, logo: obj.brand?.logo || null, kits: await Br.listKits() };
}
async function brollSummary() {
  const { readIndex, libraryDirs, BATCH } = await import('../lib/broll.mjs');
  const { LIB_DIR } = await import('../lib/assetref.mjs');
  const idx = await readIndex(), live = (idx.clips || []).filter((c) => !c.missing);
  const batches = (await fsp.readdir(path.join(LIB_DIR, 'describe')).catch(() => [])).filter((f) => /^batch-\d+\.md$/.test(f)).length;
  return { clips: live.length, videos: live.filter((c) => c.kind === 'video').length, images: live.filter((c) => c.kind === 'image').length, undescribed: live.filter((c) => !c.desc).length,
    missing: (idx.clips || []).length - live.length, dirs: await libraryDirs(), indexedDirs: idx.dirs || [], at: idx.at || null, batches, batchSize: BATCH,
    indexing: { running: brollRun.running, started: brollRun.started, done: brollRun.done, result: brollRun.result, error: brollRun.error } };
}
async function brandRoutes(req, res, url, a1, sub) {
  const Br = await import('../lib/brand.mjs');
  const q = (k) => url.searchParams.get(k);
  if (a1 === 'kits') {
    if (req.method === 'POST') { const b = await readBody(req); const k = await bx(() => Br.newKit(String(b.id || ''), { name: b.name ? String(b.name) : undefined, site: b.site ? String(b.site) : undefined })); emitAll('brand', { kit: k.id }); return send(res, 200, { kit: { id: k.id, name: k.name }, kits: await Br.listKits() }); }
    return send(res, 200, { kits: await Br.listKits() });
  }
  if (a1 === 'broll') {
    const B = await import('../lib/broll.mjs');
    if (sub === 'search' && req.method === 'GET') {
      const job = q('job') && JOB_RE.test(q('job')) ? q('job') : null;
      const r = await bx(() => B.searchLibrary(String(q('q') || ''), { n: Math.max(1, Math.min(24, Number(q('n')) || 6)), job, kind: ['video', 'image'].includes(q('kind')) ? q('kind') : null }));
      return send(res, 200, { ...r, results: r.results.map(({ path: _p, ...x }) => ({ ...x, sheetUrl: x.sheet ? `/api/brand/file?path=${encodeURIComponent(x.sheet)}` : null })) });
    }
    if (sub === 'index' && req.method === 'POST') {   // can take minutes: runs in the background, the page hears "broll" when done
      const b = await readBody(req).catch(() => ({}));
      if (brollRun.running) return send(res, 200, { started: false, running: true });
      const dirs = Array.isArray(b.dirs) ? b.dirs.map(String).filter((d) => d && exists(d)) : null;
      Object.assign(brollRun, { running: true, started: new Date().toISOString(), done: null, result: null, error: null });
      B.indexLibrary({ dirs }).then((r) => { brollRun.result = r; }).catch((e) => { brollRun.error = e.fix ? `${e.message}. ${e.fix}` : e.message; })
        .finally(() => { brollRun.running = false; brollRun.done = new Date().toISOString(); emitAll('broll', { done: true, error: brollRun.error }); });
      return send(res, 200, { started: true, running: true });
    }
    if (!sub && req.method === 'GET') return send(res, 200, await brollSummary());
    throw httpErr(404, 'not found');
  }
  // a1 === 'brand'
  if (!sub && req.method === 'GET') return send(res, 200, await brandState(kitParam(q('kit'))));
  if (sub === 'answer' && req.method === 'POST') {
    const b = await readBody(req), kit = kitParam(b.kit);
    const r = await bx(() => Br.answer(String(b.id || ''), b.value ?? null, { kit }));
    emitAll('brand', { kit });
    return send(res, 200, { id: r.id, value: r.value, state: await brandState(kit) });
  }
  if (sub === 'site' && req.method === 'POST') {   // re-read a website (network: a few seconds)
    const b = await readBody(req), kit = kitParam(b.kit);
    await bx(() => Br.answer('website', String(b.url || ''), { kit }));
    emitAll('brand', { kit });
    return send(res, 200, await brandState(kit));
  }
  if (sub === 'fonts' && req.method === 'GET') {
    const all = await Br.diskFonts(), s = String(q('q') || '').toLowerCase().trim();
    const fam = all.filter((f) => !s || f.family.toLowerCase().includes(s));
    return send(res, 200, { total: all.length, families: fam.map((f) => ({ family: f.family, faces: f.faces.map((x) => ({ style: x.style, weight: x.weight, italic: x.italic, variable: x.variable })) })) });
  }
  if (sub === 'font' && req.method === 'GET') {   // only a face diskFonts() lists: never an arbitrary path
    const fam = String(q('family') || '').toLowerCase(), st = q('style') ? String(q('style')).toLowerCase() : null;
    const F = (await Br.diskFonts()).find((f) => f.family.toLowerCase() === fam);
    if (!F) throw httpErr(404, 'that font is not on this PC');
    const plain = (x) => !/\.ttc$/i.test(x.file);   // a browser may not load a font collection: prefer a single face
    const face = st ? F.faces.find((x) => x.style.toLowerCase() === st) : (F.faces.filter(plain).find((x) => !x.italic && ['400', '100 900'].includes(x.weight)) || F.faces.filter(plain).find((x) => !x.italic) || F.faces.find((x) => !x.italic) || F.faces[0]);
    if (!face) throw httpErr(404, 'no such style');
    return serveFile(req, res, face.file, { cache: true });
  }
  if (sub === 'file' && req.method === 'GET') {
    const p = String(q('path') || '');
    if (!p || p.includes('..') || path.isAbsolute(p) || /^[a-z]:/i.test(p)) throw httpErr(403, 'no');
    const f = path.resolve(ROOT, p);
    if (!(await brandFileRoots()).some((d) => inside(d, f))) throw httpErr(403, 'no');
    return serveFile(req, res, f);
  }
  if (sub === 'logo' && req.method === 'POST') {   // raw file body → .cache/tmp → answer('logo', { dark, light }) keeping the other side
    const kit = kitParam(q('kit')), which = q('which') === 'light' ? 'light' : 'dark';
    const name = path.basename(String(q('name') || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    if (!UPLOAD_IMG.test(name)) throw httpErr(400, 'A logo must be a PNG, SVG, JPG or WebP file');
    const tmp = path.join(await ensureDir(PATHS.tmp), `logo-${process.pid}-${Date.now()}${path.extname(name).toLowerCase()}`);
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 8 << 20) throw httpErr(413, 'That logo is over 8 MB: use a smaller file'); chunks.push(c); }
    if (n < 50) throw httpErr(400, 'That file is empty');
    await fsp.writeFile(tmp, Buffer.concat(chunks));
    try {
      const obj = kit ? await bx(() => Br.readKit(kit)) : await Br.readProfile();
      const cur = obj.brand?.logo || {};
      const keep = (v) => (v && exists(path.join(ROOT, v)) ? v : null);
      const value = which === 'dark' ? { dark: tmp, light: keep(cur.light) } : { dark: keep(cur.dark), light: tmp };
      await bx(() => Br.answer('logo', value, { kit }));
    } finally { await fsp.rm(tmp, { force: true }); }
    emitAll('brand', { kit });
    return send(res, 200, await brandState(kit));
  }
  if (sub === 'logo-pick' && req.method === 'POST') {   // a logo the website scan found → that side of the logo
    const b = await readBody(req), kit = kitParam(b.kit), which = b.which === 'light' ? 'light' : 'dark';
    const obj = kit ? await bx(() => Br.readKit(kit)) : await Br.readProfile();
    const pick = (obj.brand?.site?.logos || []).find((l) => l.file === b.file);
    if (!pick) throw httpErr(400, 'That logo is not one the website scan found');
    const cur = obj.brand?.logo || {}, keep = (v) => (v && exists(path.join(ROOT, v)) ? v : null);
    await bx(() => Br.answer('logo', which === 'dark' ? { dark: pick.file, light: keep(cur.light) } : { dark: keep(cur.dark), light: pick.file }, { kit }));
    emitAll('brand', { kit });
    return send(res, 200, await brandState(kit));
  }
  throw httpErr(404, 'not found');
}

/** M25: the job's B-roll moments with their current asset, query and the hunt's options (with URLs the page can show). */
async function foundFor(job, beatId) {
  const { readLedger } = await import('../lib/assets.mjs');
  const s = (await readLedger(job)).slots?.[beatId];
  if (!s) return null;
  const e = encodeURIComponent;
  return { query: s.query, pick: s.pick || null, at: s.at || null, tried: s.tried || [], options: (s.options || []).map((o) => ({ id: o.id, ref: o.ref, tier: o.tier, source: o.source, title: o.title, creator: o.creator, licence: o.licence, landing: o.landing, w: o.w, h: o.h, kind: o.kind,
    url: o.file ? `/media/${e(job)}/${o.file.split('/').map(e).join('/')}` : o.sheet ? `/api/brand/file?path=${e(o.sheet)}` : null })) };
}

// ---------- HTTP ----------
/** M28: every inbox job and how far it got (for the New edit page). */
async function inboxJobs() {
  const dirs = (await fsp.readdir(path.join(ROOT, 'inbox'), { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && JOB_RE.test(d.name));
  const out = [];
  for (const d of dirs) {
    // any layout (raw/ audio/, or camera/ mic/, or a Sony card's PRIVATE/M4ROOT/CLIP): broll/ and music/ by folder, the rest by file type
    const files = { raw: 0, audio: 0, broll: 0, music: 0 };
    const { VIDEO_EXT, AUDIO_EXT } = await import('../lib/probe.mjs');
    const walk = async (dir, top, depth) => {
      for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (e.name.startsWith('.') || e.name.endsWith('.part')) continue;
        const f = path.join(dir, e.name);
        if (e.isDirectory()) { if (depth < 6 && !['fetch-extras', 'thmbnl', 'sub'].includes(e.name.toLowerCase())) await walk(f, top ?? e.name.toLowerCase(), depth + 1); continue; }
        const x = path.extname(e.name).toLowerCase();
        if (!VIDEO_EXT.has(x) && !AUDIO_EXT.has(x)) continue;
        if (top === 'broll' || top === 'music') files[top]++; else files[VIDEO_EXT.has(x) ? 'raw' : 'audio']++;
      }
    };
    await walk(path.join(ROOT, 'inbox', d.name), null, 0);
    const P = await readJSON(path.join(ROOT, 'projects', d.name, 'project.json'));
    const ed = await readJSON(path.join(ROOT, 'projects', d.name, 'edit.json'));
    const st = P?.stages || {};
    const started = Object.entries(st).some(([k, v]) => !['intake', 'transcribe'].includes(k) && v?.status && v.status !== 'todo');
    out.push({ job: d.name, test: d.name.startsWith('_'), files, intake: st.intake?.status || 'todo', transcript: st.transcribe?.status || 'todo', picked: !!ed?.picked, preset: P?.preset || ed?.preset || null, started, render: renders.get(d.name)?.public || null,
      updated: P?.updated || fs.statSync(path.join(ROOT, 'inbox', d.name)).mtime.toISOString() });
  }
  return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
}
async function readBody(req, limit = 25 << 20) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw httpErr(413, 'too large'); chunks.push(c); }
  const s = Buffer.concat(chunks).toString('utf8');
  return s ? JSON.parse(s) : {};
}
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };

const openFiles = new Map();   // path (lower case) → Set of read streams: a paused <video> keeps its request open, and Windows then refuses to replace the file
function track(file, rs) { const k = path.resolve(file).toLowerCase(); if (!openFiles.has(k)) openFiles.set(k, new Set()); openFiles.get(k).add(rs); rs.on('close', () => openFiles.get(k)?.delete(rs)); return rs; }
async function serveFile(req, res, file, { cache = false } = {}) {
  let st; try { st = await fsp.stat(file); } catch { throw httpErr(404, 'not found'); }
  if (!st.isFile()) throw httpErr(404, 'not found');
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': cache ? 'max-age=3600' : 'no-cache', 'last-modified': st.mtime.toUTCString() };
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range) {
    let a = range[1] === '' ? st.size - Number(range[2]) : Number(range[1]);
    let b = range[1] !== '' && range[2] !== '' ? Number(range[2]) : st.size - 1;
    if (a >= st.size || a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    b = Math.min(b, st.size - 1);
    res.writeHead(206, { ...headers, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
    pipeline(track(file, fs.createReadStream(file, { start: a, end: b })), res, () => {});   // closes the file when the browser aborts (Windows would keep it locked)
  } else {
    res.writeHead(200, { ...headers, 'content-length': st.size });
    pipeline(track(file, fs.createReadStream(file)), res, () => {});
  }
}
const inside = (base, p) => { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); };

async function handle(req, res) {
  lastActivity = Date.now();
  const host = req.headers.host || '';
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) { res.writeHead(403); return res.end('bad host'); }
  const url = new URL(req.url, `http://${host}`);
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const write = req.method !== 'GET' && req.method !== 'HEAD';
  if (write && req.headers['x-benefic'] !== '1') { res.writeHead(403); return res.end('missing x-benefic header'); }

  // static UI
  if (!parts.length) return serveFile(req, res, path.join(UI, 'index.html'));
  if (parts[0] === 'ui') { const f = path.join(UI, ...parts.slice(1)); if (!inside(UI, f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  if (parts[0] === 'gfx') { const f = path.join(GFXDIR, ...parts.slice(1)); if (!inside(GFXDIR, f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  if (parts[0] === 'sfx') { const L = path.join(ROOT, 'assets', 'sfx'), f = path.join(L, ...parts.slice(1)); if (!inside(L, f)) throw httpErr(403, 'no'); return serveFile(req, res, f, { cache: true }); }
  if (parts[0] === 'luts') { const L = path.join(ROOT, 'assets', 'luts'), f = path.join(L, ...parts.slice(1)); if (!inside(L, f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  // M16: graphic templates from presets/<style>/templates (imported hf-* blocks, ported GSAP templates): the graphics page asks
  // for /media/<job>/../../presets/<style>/templates/<file>, which the browser resolves to /presets/... Only templates/ is served.
  if (parts[0] === 'presets' && parts[2] === 'templates') { const L = path.join(ROOT, 'presets'), f = path.join(L, ...parts.slice(1)); if (!inside(L, f) || !f.includes(`${path.sep}templates${path.sep}`)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  if (parts[0] === 'presets' && parts[2] === 'preview') { const L = path.join(ROOT, 'presets'), f = path.join(L, ...parts.slice(1)); if (!inside(L, f) || !f.includes(`${path.sep}preview${path.sep}`)) throw httpErr(403, 'no'); return serveFile(req, res, f); }   // a style's own sample (preset.json card.preview)
  if (parts[0] === 'fonts') { const f = path.join(FONTS, ...parts.slice(1)); if (!inside(FONTS, f)) throw httpErr(403, 'no'); return serveFile(req, res, f, { cache: true }); }
  // the Effects page (assets/library: catalog + previews), the brand mark, the Tutorials page's pictures (docs/tutorials)
  for (const [route, dir, cache] of [['library', LIBDIR, false], ['brand', BRAND, true], ['tutorials', TUTS, false]]) {
    if (parts[0] === route) { const f = path.join(dir, ...parts.slice(1)); if (!inside(dir, f)) throw httpErr(403, 'no'); return serveFile(req, res, f, { cache }); }
  }
  // the Blender page: render files from BLENDER\renders, and the board stills of the Storyboards shots that need one (read-only)
  if (parts[0] === 'blender') { const B = await import('../lib/blender.mjs'), R = (await B.blenderConfig()).renders, f = path.join(R, ...parts.slice(1)); if (!inside(R, f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  if (parts[0] === 'blender-board') { const P = (await (await import('../lib/storyboards.mjs')).sbConfig()).projects, f = path.join(P, ...parts.slice(1)); if (!inside(P, f) || !/\.(jpe?g|png|webp)$/i.test(f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  // M55 the Blog page: blog/<slug>/preview.html + images/ (read-only)
  if (parts[0] === 'blogfiles') { const B = path.join(ROOT, 'blog'), f = path.join(B, ...parts.slice(1)); if (!inside(B, f) || !/\.(html|jpe?g|png)$/i.test(f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  if (parts[0] === 'media') { const dir = pDir(parts[1]); const f = path.join(dir, ...parts.slice(2)); if (!inside(dir, f)) throw httpErr(403, 'no'); return serveFile(req, res, f); }
  if (parts[0] !== 'api') throw httpErr(404, 'not found');

  const [, a1, job, a3, a4, a5] = parts;
  if (a1 === 'ping') return send(res, 200, { ok: true, app: 'benefic-studio', pid: process.pid, port: PORT });
  // the turtle menu: Benefic Scripts (RUBRIC Scripts) and Benefic Storyboard (RUBRIC Storyboards) shown inside the Studio
  if (a1 === 'apps' && req.method === 'GET') return send(res, 200, { apps: await Promise.all(Object.keys(APPS).map(appStatus)) });
  if (a1 === 'apps' && job && a3 === 'start' && req.method === 'POST') return send(res, 200, await appStart(job));
  if (a1 === 'library') {   // the Effects page: the catalog benefic library wrote (previews under /library/previews/)
    const lib = await readJSON(path.join(LIBDIR, 'library.json'));
    return send(res, 200, lib || { missing: true, items: [], sources: [], types: [], fix: 'Run: benefic library  (renders every preview; a few minutes)' });
  }
  if (a1 === 'batches' && job) {   // M69: GET /api/batches/<job> · POST /api/batches/<job> {id, status: ok|note|pending, note}
    const BT = await import('../lib/batches.mjs');
    if (req.method === 'POST') { const b = await readBody(req); return send(res, 200, await BT.setBatch(job, String(b.id || ''), String(b.status || ''), b.note || '')); }
    const g = await BT.gateState(job); return send(res, 200, { gate: g.on, open: g.open, batches: g.batches.map((x) => ({ ...x, url: `/media/${encodeURIComponent(job)}/${x.strip}` })) });
  }
  if (a1 === 'lineplan') {   // M68: GET /api/lineplan/<job> · POST …/line {id, note?, aroll?, reuse?, tag?} · POST …/ref {id, dataUrl | scene} · POST …/unref {id, k} · GET …/md · GET /api/lineplan/lib?f=<presets path>
    const LP = await import('../lib/lineplan.mjs');
    if (job === 'lib') { const f = path.resolve(ROOT, String(url.searchParams.get('f') || '')); if (!inside(path.join(ROOT, 'presets'), f) || !/[\\/]scenes[\\/][^\\/]+[\\/](design|keyframes)\.png$/i.test(f) || !exists(f)) throw httpErr(404, 'no picture'); return serveFile(req, res, f, { cache: true }); }
    if (!job) throw httpErr(400, 'job?');
    if (!a3 && req.method === 'GET') { const P = await LP.loadPlan(job); return send(res, 200, { ...P, library: await LP.library(P.style), video: exists(path.join(pDir(job), 'conform', 'cut.mp4')) ? `/media/${encodeURIComponent(job)}/conform/cut.mp4` : null }); }
    if (a3 === 'line' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await LP.setLine(job, b.id, b)); }
    if (a3 === 'ref' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await LP.addRef(job, b.id, b)); }
    if (a3 === 'unref' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await LP.removeRef(job, b.id, +b.k)); }
    if (a3 === 'md') return send(res, 200, await LP.planMarkdown(job));
    throw httpErr(404, 'not found');
  }
  if (a1 === 'blog') {   // M55: GET = every post · GET /api/blog/<slug>/notes · POST /api/blog/<slug>/note {text, block, quote} · POST /api/blog/<slug>/state {state}
    const BL = await import('../lib/blog.mjs');
    if (!job) return send(res, 200, { posts: await BL.list() });
    const slug = await BL.resolveSlug(job); if (!slug) throw httpErr(404, 'no such post');
    if (a3 === 'notes') return send(res, 200, await BL.loadNotes(slug));
    if (a3 === 'note' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, { note: await BL.addNote(slug, { text: b.text, block: b.block ?? null, quote: b.quote || '' }) }); }
    if (a3 === 'state' && req.method === 'POST') { const b = await readBody(req); if (!['drafted', 'approved', 'live'].includes(b.state)) throw httpErr(400, 'state must be drafted, approved or live'); return send(res, 200, { meta: await BL.setState(slug, b.state) }); }
    throw httpErr(404, 'not found');
  }
  if (a1 === 'blender') {   // the Blender page: GET = latest renders + the boards' Blender shots · /api/blender/poster?f=<rel> · POST /api/blender/reveal {rel}
    const B = await import('../lib/blender.mjs');
    if (job === 'poster') { const f = await B.blenderPoster(String(url.searchParams.get('f') || '')); if (!f) throw httpErr(404, 'no picture'); return serveFile(req, res, f, { cache: true }); }
    if (job === 'reveal' && req.method === 'POST') {   // show the file in Explorer (only inside BLENDER\renders)
      const R = (await B.blenderConfig()).renders, f = path.resolve(R, String((await readBody(req)).rel || ''));
      if (!inside(R, f) || !exists(f)) throw httpErr(404, 'no such file');
      spawn('explorer.exe', [`/select,${f}`], { detached: true, stdio: 'ignore' }).unref();
      return send(res, 200, { ok: true, path: f });
    }
    return send(res, 200, await B.blenderOverview());
  }
  if (a1 === 'services') {   // M27: the Settings page. GET = the switches + whether each key's env var is set (never the key); POST {id, on}
    const { serviceStatus, setService } = await import('../lib/services.mjs');
    if (req.method === 'POST') { const b = await readBody(req); return send(res, 200, { service: await setService(String(b.id || ''), !!b.on) }); }
    return send(res, 200, { services: await serviceStatus() });
  }
  if (a1 === 'tutorials') {   // the Tutorials page: GET /api/tutorials (the list) · /api/tutorials/<slug> (the Markdown)
    const list = await tutorials();
    if (!job) return send(res, 200, { tutorials: list });
    const t = list.find((x) => x.slug === job); if (!t) throw httpErr(404, 'no such tutorial');
    return send(res, 200, { ...t, md: await fsp.readFile(path.join(TUTS, `${t.slug}.md`), 'utf8') });
  }
  if (a1 === 'release' && req.method === 'POST') {   // a render is about to replace a file: close our open streams on it (the browser re-requests what it needs)
    const b = await readBody(req); const k = path.resolve(String(b.file || '')).toLowerCase();
    if (!k.startsWith(path.resolve(ROOT, 'projects').toLowerCase())) throw httpErr(403, 'no');
    const set = openFiles.get(k); let n = 0; for (const rs of set || []) { rs.destroy(); n++; }
    return send(res, 200, { released: n });
  }
  if (a1 === 'events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    const c = { res, job: url.searchParams.get('job') || null, focus: url.searchParams.get('focus') || null }; clients.add(c);   // 2026-12-13: focus = the job a page shows (one stream per page; Chrome allows 6 connections per host)
    req.on('close', () => clients.delete(c));
    return;
  }
  if (a1 === 'jobs') {
    const dirs = (await fsp.readdir(path.join(ROOT, 'projects'), { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && JOB_RE.test(d.name));
    const out = [];
    for (const d of dirs) { const p = await readJSON(path.join(ROOT, 'projects', d.name, 'project.json')); if (p) out.push({ job: d.name, cut: p.stages.cut?.status || 'todo', updated: p.updated, test: d.name.startsWith('_') }); }
    return send(res, 200, out.sort((x, y) => String(y.updated).localeCompare(String(x.updated))));
  }
  if (a1 === 'overview') return send(res, 200, { jobs: await overview(), queue: queue.slice(-60).map(pubOf), parallel: parallel(), locks: (await import('../lib/lock.mjs')).lockStatus().filter((x) => !x.stale) });
  if (a1 === 'poster') { const f = await poster(job); if (!f) throw httpErr(404, 'no picture yet'); return serveFile(req, res, f); }
  if (a1 === 'queue' && req.method === 'GET') { const L = await import('../lib/lock.mjs'); return send(res, 200, { items: queue.slice(-200).map(pubOf), parallel: parallel(), locks: L.lockStatus(), slotsCfg: { gpu: L.lockSlots('gpu'), render: L.lockSlots('render') } }); }
  if (a1 === 'queue' && job && a3 === 'cancel' && req.method === 'POST') return send(res, 200, cancelQueued(job));
  if (a1 === 'queue' && job && a3 === 'retry' && req.method === 'POST') { const x = queue.find((y) => y.id === job); if (!x) throw httpErr(404, 'no such render'); return send(res, 200, startRender(x.job, { cmd: x.cmd, verify: x.verify, note: x.note })); }
  if (a1 === 'settings' && req.method === 'POST') {   // Renders page: renders side by side (studio.parallel) and the CLI lock slots
    const b = await readBody(req), cur = settingsAll();
    if (b.parallel != null) cur.studio = { ...(cur.studio || {}), parallel: Math.max(1, Math.min(4, Math.floor(Number(b.parallel)) || 1)) };
    if (b.slots) cur.slots = { ...(cur.slots || {}), ...Object.fromEntries(Object.entries(b.slots).filter(([k, v]) => ['gpu', 'render'].includes(k) && v >= 1 && v <= 8).map(([k, v]) => [k, Math.floor(v)])) };
    await writeJSON(path.join(ROOT, 'settings.json'), cur); pump(); queueChanged(null);
    return send(res, 200, { parallel: parallel(), slots: cur.slots || {} });
  }
  if (a1 === 'wait-any') {   // Claude: GET /api/wait-any?jobs=a,b&seconds=N (M21: reviewing several videos at once)
    const raw = String(url.searchParams.get('jobs') || '');   // BE1 #24: a JSON list (job names may contain commas); "a,b" still works
    let list; try { list = raw.startsWith('[') ? JSON.parse(raw).map(String) : raw.split(','); } catch { throw httpErr(400, 'jobs: bad JSON list'); }
    const jobs = list.map((x) => x.trim()).filter((x) => JOB_RE.test(x));
    if (!jobs.length) throw httpErr(400, 'jobs=a,b needed');
    const secs = Math.max(1, Math.min(560, Number(url.searchParams.get('seconds')) || 540));
    const r = await waitAny(jobs, secs, req); if (r === null) return;
    return send(res, 200, { ...r, listening: true });
  }
  if (a1 === 'wait') {   // Claude: GET /api/wait/<job>?seconds=N
    const secs = Math.max(1, Math.min(560, Number(url.searchParams.get('seconds')) || 540));
    const items = await waitInbox(job, secs, req);
    if (items === null) return;   // client went away
    return send(res, 200, { items, listening: true });
  }
  // ---------- M28: the styles gallery + New edit ----------
  if (a1 === 'looks') {   // M29: saved looks + "save as my rule"
    const G = await import('../lib/guide.mjs');
    if (req.method === 'GET') return send(res, 200, { looks: await G.savedLooks() });
    const b = await readBody(req);
    if (job === 'rule') return send(res, 200, await G.lookRule(String(b.field || ''), b.value));
    return send(res, 200, { looks: await G.saveLook(b.name, b.look || {}) });
  }
  if (a1 === 'styles' && req.method === 'GET') return send(res, 200, await (await import('../lib/styles.mjs')).styleCatalog());
  if (a1 === 'styles' && job === 'fav' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await (await import('../lib/styles.mjs')).setFavourite(String(b.id || ''), b.on !== false)); }   // star a style
  if (a1 === 'inbox' && req.method === 'GET') return send(res, 200, { jobs: await inboxJobs() });
  if (a1 === 'new' && req.method === 'POST') {   // make inbox/<job>/{raw,audio,broll,music} (adding a new job folder; never touches an existing one's files)
    const b = await readBody(req); const name = String(b.job || '').trim();
    if (!JOB_RE.test(name)) throw httpErr(400, 'Use letters, numbers, dashes, dots or _ (no spaces)');
    const { newJob } = await import('../lib/intake.mjs');
    const existed = exists(path.join(ROOT, 'inbox', name));
    const r = await newJob(name); emitAll('inbox', { job: name });
    return send(res, 200, { ...r, existed });
  }
  if (a1 === 'upload' && req.method === 'POST' && job) {   // stream one dropped file into inbox/<job>/<role>/<name>; never overwrites
    if (!JOB_RE.test(job)) throw httpErr(400, 'bad job name');
    const { VIDEO_EXT, AUDIO_EXT, IMAGE_EXT } = await import('../lib/probe.mjs');
    const name = path.basename(String(url.searchParams.get('name') || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    const ext = path.extname(name).toLowerCase();
    if (!name || !(VIDEO_EXT.has(ext) || AUDIO_EXT.has(ext) || IMAGE_EXT.has(ext) || ['.xml', '.aup3'].includes(ext))) throw httpErr(400, `not a video, audio or picture file: ${name}`);
    const role = ['raw', 'audio', 'broll', 'music'].includes(url.searchParams.get('role')) ? url.searchParams.get('role') : AUDIO_EXT.has(ext) ? 'audio' : 'raw';
    const dir = path.join(ROOT, 'inbox', job, role);
    if (!exists(path.join(ROOT, 'inbox', job))) throw httpErr(404, 'make the video first (New edit)');
    await ensureDir(dir);
    const dest = path.join(dir, name);
    if (exists(dest)) throw httpErr(409, `${role}/${name} is already there (files in the inbox are never replaced)`);
    const part = `${dest}.${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.part`;   // BE1 low: two uploads of one name no longer share (and delete) one .part
    await new Promise((resolve, reject) => pipeline(req, fs.createWriteStream(part, { flags: 'wx' }), (e) => (e ? reject(e) : resolve())))
      .catch(async (e) => { await fsp.rm(part, { force: true }); throw httpErr(500, `upload failed: ${e.message}`); });
    if (exists(dest)) { await fsp.rm(part, { force: true }); throw httpErr(409, `${role}/${name} arrived meanwhile (files in the inbox are never replaced)`); }
    await fsp.rename(part, dest);
    emitAll('inbox', { job });
    return send(res, 200, { job, role, file: `${role}/${name}`, bytes: fs.statSync(dest).size });
  }
  if (['brand', 'kits', 'broll'].includes(a1)) return brandRoutes(req, res, url, a1, job);   // M25: the Brand page
  if (a1 !== 'job' || !job) throw httpErr(404, 'not found');
  pDir(job);
  if (a3 === 'suggest' && req.method === 'GET') {   // M28: the style recommendation + whether the transcript is ready
    const P = await readJSON(path.join(pDir(job), 'project.json'));
    const st = P?.stages || {}, ok = (k) => ['done', 'approved'].includes(st[k]?.status);
    const ed = await readJSON(path.join(pDir(job), 'edit.json'));
    const { formatOf } = await import('../lib/styles.mjs');
    return send(res, 200, { suggest: await readJSON(path.join(pDir(job), 'suggest.json')), intake: ok('intake'), transcript: ok('transcribe'), format: P ? await formatOf(job) : null,
      preset: P?.preset || (ed?.preset ?? null), mix: P?.mix || ed?.mix || {}, picked: !!ed?.picked, render: renders.get(job)?.public || null });
  }
  if (a3 === 'prep' && req.method === 'POST') return send(res, 200, startRender(job, { cmd: 'prep' }));   // M28: intake + transcript + recommendation, while the user browses styles
  if (a3 === 'style' && req.method === 'POST') {   // M28: the user picked a style (and maybe parts of another): set up the edit, tell Claude
    const b = await readBody(req);
    const preset = String(b.preset || 'default');
    const spec = Object.entries(b.mix || {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(',');
    const { editSetup, editSettings } = await import('../lib/edit.mjs');
    const motus = preset.startsWith('motus:') ? preset.slice(6) : null;
    await editSetup(job, motus ? { motus } : { preset, mix: spec || 'none' });
    const s = await editSettings(job); s.picked = { at: new Date().toISOString(), style: preset, mix: s.mix || {} };
    await writeJSON(path.join(pDir(job), 'edit.json'), s);
    await pushInbox(job, { type: 'style', preset, mix: s.mix || {}, motus: !!motus });
    emit(job, 'version', { by: 'style' });
    return send(res, 200, { job, preset, mix: s.mix || {}, next: `benefic edit ${job} --go` });
  }
  // ---------- M29: the guided Studio (Guide tab). Next with no change writes only choices.json ----------
  if (a3 === 'guide' && req.method === 'GET' && !a4) {
    const G = await import('../lib/guide.mjs');
    const has = (rel) => exists(path.join(pDir(job), rel));
    const P = await readJSON(path.join(pDir(job), 'project.json'));
    const ch = await G.readChoices(job);
    const look = await G.lookFor(job).catch(() => null);
    const timed = await readJSON(path.join(pDir(job), 'plan', 'beatmap.timed.json'));
    return send(res, 200, {
      cut: has('timeline.json') ? await G.cutVariants(job).catch((e) => ({ error: e.message })) : null,
      hooks: has('timeline.json') ? await G.hookOptions(job).catch(() => null) : null,
      currentHook: (await readJSON(path.join(pDir(job), 'gfx', 'gfx.json')))?.hook || null,
      look: { claude: ch.claude.look || look, user: ch.user.look || null, now: look },
      choices: ch, looks: await G.savedLooks(), hookVariants: G.HOOK_VARIANTS, zoomLevels: Object.keys(G.ZOOM_LEVELS),
      stages: Object.fromEntries(Object.entries(P?.stages || {}).map(([k, v]) => [k, v.status])),
      beats: timed?.beats ? { total: timed.beats.length, withOptions: timed.beats.filter((b) => b.options?.length > 1).length, graphics: timed.beats.filter((b) => b.treatment && b.treatment !== 'face').length } : null,
      exports: has('exports') ? (await fsp.readdir(path.join(pDir(job), 'exports')).catch(() => [])).filter((f) => f.endsWith('.mp4')) : [],
      edit: await readJSON(path.join(pDir(job), 'edit.json')),
    });
  }
  if (a3 === 'guide' && a4 === 'cut' && req.method === 'POST') {   // Rough cut: the speed / fillers / word clicks the user settled on
    const G = await import('../lib/guide.mjs');
    const b = await readBody(req);
    const pick = { speed: String(b.speed || 'claude'), fillers: b.fillers === 'drop' ? 'drop' : 'keep', words: { removed: (b.removed || []).slice(0, 2000), restored: (b.restored || []).slice(0, 2000) } };
    const claude = { speed: 'claude', fillers: 'keep', words: { removed: [], restored: [] } };
    const changed = JSON.stringify(pick) !== JSON.stringify(claude) && b.segments?.length;
    await G.saveChoice(job, 'cut', pick, claude);
    if (!changed) return send(res, 200, { changed: false });
    const r = await applyEdit(job, { segments: b.segments, note: `guided rough cut: ${pick.speed === 'claude' ? "Claude's cut" : `${pick.speed} pauses`}${pick.fillers === 'drop' ? ', no fillers' : ''}${pick.words.removed.length ? `, ${pick.words.removed.length} word(s) taken out` : ''}${pick.words.restored.length ? `, ${pick.words.restored.length} put back` : ''}` });
    return send(res, 200, { changed: true, render: r });
  }
  if (a3 === 'guide' && a4 === 'hook' && req.method === 'POST') {   // Hook: an option (maybe edited), or none; a lifted line moves to the front
    const G = await import('../lib/guide.mjs');
    const b = await readBody(req);
    const gf = path.join(pDir(job), 'gfx', 'gfx.json'), cfg = (await readJSON(gf)) || {};
    const claude = { id: cfg.hook?.lines?.length ? 'current' : 'none', text: cfg.hook?.lines?.join(' ') || '', variant: cfg.hook?.variant || cfg.hookVariant || 'block', front: false };
    const pick = { id: String(b.id || 'none'), text: String(b.text || '').trim(), variant: G.HOOK_VARIANTS.includes(b.variant) ? b.variant : 'block', front: !!b.front };
    await G.saveChoice(job, 'hook', pick, claude);
    if (pick.id === claude.id && pick.text === claude.text && pick.variant === claude.variant && !pick.front) return send(res, 200, { changed: false });
    await ensureDir(path.dirname(gf));
    if (pick.id === 'none') { delete cfg.hook; cfg.hookVariant = pick.variant; } else cfg.hook = { ...(cfg.hook || {}), lines: G.hookLines(pick.text), until: +(cfg.hook?.until || 3), variant: pick.variant };
    await writeJSON(gf, cfg);
    let render = null;
    if (pick.front && b.open?.clip) {   // the stronger later line plays first, then the cut as it was
      const tl = await readJSON(path.join(pDir(job), 'timeline.json'));
      const [n, d] = String(tl.fps).split('/').map(Number), fps = n / (d || 1);
      const segs = tl.tracks.V1.map((v) => ({ clip: v.clip, in: +(v.srcInSec ?? v.srcIn / fps).toFixed(3), out: +(v.srcOutSec ?? v.srcOut / fps).toFixed(3), why: v.why || '' }));
      render = await applyEdit(job, { segments: [{ clip: b.open.clip, in: +b.open.in, out: +b.open.out, why: 'hook moved to the front (guided)' }, ...segs], note: 'guided: hook line moved to the front' });
    }
    await pushInbox(job, { type: 'guided', part: 'hook', summary: `hook: ${pick.id === 'none' ? 'none' : `"${pick.text}"`} (${pick.variant})${pick.front ? ', its line moved to the front of the cut' : ''}` });
    return send(res, 200, { changed: true, hook: cfg.hook || null, render });
  }
  if (a3 === 'guide' && a4 === 'look' && req.method === 'POST') {   // Look: write only what differs from Claude's picks; offer a rule for repeats
    const G = await import('../lib/guide.mjs');
    const b = await readBody(req);
    const ch = await G.readChoices(job);
    const claude = ch.claude.look || await G.lookFor(job);
    const r = await G.applyLook(job, b.look || {});
    await G.saveChoice(job, 'look', b.look || {}, claude);
    const offers = r.changed.length ? await G.noteLookChanges(job, r.changed) : [];
    if (b.note?.trim()) await pushInbox(job, { type: 'guided', part: 'note', summary: `anything else: "${String(b.note).trim().slice(0, 600)}"` });
    if (r.changed.length) await pushInbox(job, { type: 'guided', part: 'look', summary: `look: ${r.changed.map(([k, v]) => `${k} → ${JSON.stringify(v)}`).join(', ')} (written to ${r.touched.join(', ')})` });
    return send(res, 200, { changed: r.changed, touched: r.touched, offers });
  }
  if (a3 === 'guide' && a4 === 'build' && req.method === 'POST') {   // "Build my preview": the user steered before render, so only the final review stays a gate
    const { editSetup } = await import('../lib/edit.mjs');
    const b = await readBody(req);
    await editSetup(job, { gates: 'review' });
    await pushInbox(job, { type: 'guided', part: 'build', summary: b.rest === 'claude' ? 'the user took Claude\'s picks for the rest and asked for the preview' : 'the user finished the guided steps and asked for the preview' });
    return send(res, 200, { ok: true, next: `benefic edit ${job} --go` });
  }
  if (a3 === 'reveal' && req.method === 'POST') {   // open the job's inbox folder in Explorer
    const d = path.join(ROOT, 'inbox', job); if (!exists(d)) throw httpErr(404, 'no inbox folder');
    spawn('explorer', [d], { windowsHide: false, detached: true, stdio: 'ignore' }).unref();
    return send(res, 200, { opened: d });
  }

  if (req.method === 'GET' && !a3) { sbSoon(job); return send(res, 200, await bundle(job)); }   // M37: opening a job syncs it with Storyboards
  if (a3 === 'storyboards' && req.method === 'POST') {   // M37: send the review render + sync comments now (benefic storyboards <job>)
    const b = await readBody(req);
    return send(res, 200, await sbTick(job, { push: b.push !== false, force: !!b.force, wait: true }));
  }
  if (req.method === 'GET' && a3 === 'gfx') {   // M7: the graphics page (/gfx/page.html?job=) loads this
    const f = path.join(pDir(job), 'gfx', 'spec.json');
    const spec = await readJSON(f); if (!spec) throw httpErr(404, 'no graphics yet');
    return send(res, 200, { ...spec, fontBase: '/fonts/', base: `/media/${encodeURIComponent(job)}/`, bust: Math.round(fs.statSync(f).mtimeMs) });
  }
  if (a3 === 'notes' && req.method === 'GET') return send(res, 200, (await loadNotes(job)).notes);
  if (a3 === 'notes' && req.method === 'POST' && !a4) return send(res, 200, await makeNote(job, await readBody(req)));   // the user adds a note (a draft until "Send to Claude")
  if (a3 === 'approve-final' && req.method === 'POST') {   // M29 "Approve + these notes": the notes go to Claude as final, the review is approved, export follows
    const b = await readBody(req);
    const p = await loadProject(job), st = p.stages.review;
    if (!st || ['todo', 'skipped'].includes(st.status) || !renderedCut(pDir(job))) throw httpErr(409, 'there is no preview to approve yet');
    if (String(b.text || '').trim()) await makeNote(job, { t: b.t || 0, text: b.text, tag: b.tag, target: b.target });
    const ids = await withNotes(job, async () => {
      const N = await loadNotes(job);
      const ids = N.notes.filter((n) => n.status === 'draft').map((n) => { n.status = 'sent'; n.final = true; return n.id; });
      await saveNotes(job, N); return ids;
    });
    if (ids.length) await pushInbox(job, { type: 'notes', ids, finalNotes: true });
    p.stages.review = { ...st, status: 'approved', at: new Date().toISOString(), finalNotes: ids.length, note: ids.length ? `approved with ${ids.length} last note(s)` : 'approved' };
    await saveProject(p);
    await pushInbox(job, { type: 'approved', stage: 'review', finalNotes: ids.length });
    await scriptStage(job, 'edited');
    emit(job, 'version', { by: 'approve' });
    return send(res, 200, { approved: 'review', finalNotes: ids, listening: listening(job) });
  }
  if (a3 === 'edits' && req.method === 'GET') return send(res, 200, { edits: await (await import('../lib/edits.mjs')).loadEdits(job) });
  if (a3 === 'edits' && req.method === 'POST') {   // M29 typed edit(s) from the review page: add → apply → queue the render; the check runs when it ends
    const b = await readBody(req), E = await import('../lib/edits.mjs');
    let made; try { made = await E.addEdits(job, Array.isArray(b.edits) ? b.edits : [b]); } catch (e) { throw httpErr(400, e.fix ? `${e.message}. ${e.fix}` : e.message); }
    const ap = await E.applyEdits(job, { ids: made.map((e) => e.id) });
    if (!ap.applied.length) throw httpErr(409, ap.errors[0]?.why || 'nothing applied');
    let render = null;
    const busy = queue.some((y) => y.job === job && (y.state === 'queued' || y.state === 'running'));
    if (ap.cmds.length && !busy) render = startRender(job, { cmd: ap.cmds[0], note: `typed edit(s) ${ap.applied.filter((e) => e.cmd === ap.cmds[0]).map((e) => e.id).join(', ')}` });
    emit(job, 'version', { by: 'edits' });
    return send(res, 200, { edits: [...ap.applied, ...ap.errors], render, waiting: busy, cmds: ap.cmds });
  }
  if (a3 === 'visuals' && req.method === 'GET') {   // M29 Visuals step: every graphic / B-roll moment with its options on the real frame
    const dir = pDir(job), timed = await readJSON(path.join(dir, 'plan', 'beatmap.timed.json'));
    if (!timed?.beats) return send(res, 200, { moments: null });
    const cfg = (await readJSON(path.join(dir, 'gfx', 'gfx.json'))) || {}, stills = timed.stills || [];
    const still = (beat, opt) => { const s = stills.find((x) => x.beat === beat && (x.option || null) === (opt || null)); return s && exists(path.join(dir, s.file)) ? s.file : null; };
    const moments = timed.beats.filter((b) => b.treatment && b.treatment !== 'face').map((b) => ({ id: b.id, treatment: b.treatment, layout: b.layout || null, kind: b.kind || null, on: b.on, off: b.off, said: b.said || '', pick: b.pick || null,
      options: (b.options || []).map((o) => ({ ...o, still: still(b.id, o.id) })), still: still(b.id, null), own: (cfg.inserts || []).find((i) => i.beat === b.id) || null, skipped: (cfg.skip || []).includes(b.id) }));
    const plan = await readJSON(path.join(dir, 'plan', 'beatmap.json'));   // M25: the B-roll asset lives in the beat map (the timed copy may lag a step)
    for (const m of moments) {
      const pb = plan?.beats?.find((x) => x.id === m.id), br = pb?.broll || timed.beats.find((x) => x.id === m.id)?.broll || null;
      if (pb?.treatment === 'broll') m.treatment = 'broll';
      if (m.treatment !== 'broll' && !br) continue;
      m.asset = br?.asset || null; m.query = br?.query || null; m.found = await foundFor(job, m.id);
    }
    return send(res, 200, { moments, video: renderedCut(dir)?.file || null, beatmap: (await loadProject(job)).stages.beatmap?.status || 'todo' });
  }
  if (a3 === 'visuals' && a4 === 'hunt' && req.method === 'POST') {   // M25: find picture options for one B-roll moment (own library, then open sources; network, a few seconds)
    const b = await readBody(req), beat = String(b.beat || '');
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(beat)) throw httpErr(400, 'which moment?');
    const { huntAssets } = await import('../lib/assets.mjs');
    const r = await bx(() => huntAssets(job, { beat, query: b.query ? String(b.query).slice(0, 200) : null, n: 3, archive: !!b.archive }));
    const s0 = r.slots[0];
    await pushInbox(job, { type: 'guided', part: 'visuals', summary: `visuals: the user asked for ${b.archive ? 'old-film (archive.org) ' : 'picture '}options for ${beat} ("${s0?.query || ''}"): ${s0?.options.length || 0} found (${(s0?.tried || []).join(', ')}); look at ${r.sheets.join(', ') || 'the found folder'} and drop any with a watermark, burnt-in text or the wrong subject (benefic assets ${job} --drop <id>)${s0?.survey ? `; better film frames from ${s0.survey}: benefic assets ${job} --archive-frames "${beat}=a@<s>,…"` : ''}` });
    emit(job, 'visuals', { beat });
    return send(res, 200, { beat, found: await foundFor(job, beat), sheets: r.sheets, notes: r.notes });
  }
  if (a3 === 'visuals' && a4 === 'asset' && req.method === 'POST') {   // M25: a found option or a library clip goes on the moment (plan/beatmap.json broll.asset)
    const b = await readBody(req);
    let r, what;
    if (b.option) { const { pickOption } = await import('../lib/assets.mjs'); r = await bx(() => pickOption(job, String(b.option))); what = `option ${r.pick} (${r.source}, ${r.asset})`; }
    else if (b.beat && b.lib) { const { useClip } = await import('../lib/broll.mjs'); r = await bx(() => useClip(job, String(b.beat), String(b.lib))); what = `library clip ${r.asset} (${r.name})`; }
    else throw httpErr(400, 'send { option } or { beat, lib }');
    await pushInbox(job, { type: 'guided', part: 'visuals', summary: `visuals: the user put ${what} on ${r.beat}; plan/beatmap.json broll.asset = ${r.asset}. Re-run the plan stage (benefic plan ${job}) so the stills pick it up.` });
    emit(job, 'visuals', { beat: r.beat });
    return send(res, 200, { beat: r.beat, asset: r.asset });
  }
  if (a3 === 'kit') {   // M25: a client brand kit on this job only (null = the user's own brand)
    const { setJobKit, listKits } = await import('../lib/brand.mjs');
    if (req.method === 'GET') return send(res, 200, { kit: (await loadProject(job)).kit || null, kits: await listKits() });
    const b = await readBody(req), id = b.kit ? kitParam(b.kit) : null;
    const r = await bx(() => setJobKit(job, id));
    if ((r.was || null) !== (r.kit || null)) {
      const who = (k) => (k ? `client kit "${k}"` : 'their own brand');
      await pushInbox(job, { type: 'guided', part: 'look', summary: `brand: the user put ${who(r.kit)} on this job (was ${who(r.was)}); stale: ${r.stale.join(', ') || 'nothing'}${r.restored?.length ? `; back as before: ${r.restored.join(', ')}` : ''}. Redo the stale stages so the new colours and fonts show.` });
      emit(job, 'version', { by: 'kit' });
    }
    return send(res, 200, r);
  }
  if (a3 === 'visuals' && a4 === 'own' && req.method === 'POST') {   // M29: the user's own file for a moment → projects/<job>/assets/own/ (never the inbox) + a gfx.json insert
    const dir = pDir(job), timed = await readJSON(path.join(dir, 'plan', 'beatmap.timed.json'));
    const beat = timed?.beats?.find((x) => x.id === String(url.searchParams.get('beat') || ''));
    if (!beat) throw httpErr(400, 'no such moment in the beat map');
    const layout = ['full', 'split', 'below'].includes(url.searchParams.get('layout')) ? url.searchParams.get('layout') : 'full';
    const gf = path.join(dir, 'gfx', 'gfx.json'), cfg = (await readJSON(gf)) || { captions: {}, graphics: {}, skip: [] };
    cfg.inserts = (cfg.inserts || []).filter((i) => i.beat !== beat.id); cfg.skip = cfg.skip || [];
    const prev = (await readJSON(gf))?.inserts?.find((i) => i.beat === beat.id);
    if (prev?.skipped) cfg.skip = cfg.skip.filter((x) => x !== beat.id);
    let file = prev?.file || null, name = prev ? path.basename(prev.file) : null;
    if (url.searchParams.get('remove') === '1') { await writeJSON(gf, cfg); return send(res, 200, { beat: beat.id, removed: true }); }
    if (url.searchParams.get('name')) {
      const { VIDEO_EXT, IMAGE_EXT } = await import('../lib/probe.mjs');
      name = path.basename(String(url.searchParams.get('name'))).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
      const ext = path.extname(name).toLowerCase();
      if (!name || !(VIDEO_EXT.has(ext) || IMAGE_EXT.has(ext))) throw httpErr(400, `not a video or picture: ${name}`);
      const od = await ensureDir(path.join(dir, 'assets', 'own'));
      let dest = path.join(od, name); for (let k = 2; exists(dest); k++) dest = path.join(od, `${path.basename(name, ext)}-${k}${ext}`);
      const part = `${dest}.${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.part`;   // BE1 low: own .part per upload
      await new Promise((resolve, reject) => pipeline(req, fs.createWriteStream(part, { flags: 'wx' }), (e) => (e ? reject(e) : resolve())))
        .catch(async (e) => { await fsp.rm(part, { force: true }); throw httpErr(500, `upload failed: ${e.message}`); });
      await fsp.rename(part, dest);
      file = rel(job, dest); name = path.basename(dest);
    }
    if (!file) throw httpErr(400, 'drop a file first');
    const replace = url.searchParams.get('replace') === '1' && beat.treatment !== 'broll' && !cfg.skip.includes(beat.id);
    if (replace) cfg.skip.push(beat.id);
    const ins = { id: `own-${beat.id}`, beat: beat.id, on: beat.on, off: beat.off, file, layout, own: true, ...(replace ? { skipped: true } : {}) };
    cfg.inserts.push(ins);
    await ensureDir(path.dirname(gf)); await writeJSON(gf, cfg);
    await pushInbox(job, { type: 'guided', part: 'visuals', summary: `visuals: the user's own file ${file} for ${beat.id} (${layout === 'full' ? 'covering' : layout === 'split' ? 'above' : 'below'}${replace ? ', instead of the graphic' : ''}), saved as gfx.json insert ${ins.id}; it shows from the next benefic gfx ${job}` });
    return send(res, 200, { beat: beat.id, insert: ins, file });
  }
  if (a3 === 'notes' && a4 && (req.method === 'PATCH' || req.method === 'POST')) {
    const b = await readBody(req);
    const out = await withNotes(job, async () => {
    const N = await loadNotes(job);
    const n = N.notes.find((x) => x.id === a4); if (!n) throw httpErr(404, 'no such note');
    if (a5 === 'agent') {   // Claude answers a note
      if (b.status) n.status = String(b.status);
      if (b.stage) n.stage = String(b.stage).slice(0, 40);
      if (b.target) n.target = String(b.target).slice(0, 80);
      if (n.status === 'fixed') {   // M10: the after picture at the note's moment in the NEW cut (for the "Check fixes" tour)
        const t = await mappedTime(job, n);
        const t2 = n.t2 != null ? +(t + (n.t2 - n.t)).toFixed(3) : null;
        n.fix = { at: new Date().toISOString(), t, t2, ...((await finishedFrame(job, t, `${n.id}-after`).catch(() => null)) || {}) };
      }
      if (b.reply) n.replies.push({ by: 'claude', at: new Date().toISOString(), text: String(b.reply).slice(0, 4000) });
    } else {
      if (b.delete) { N.notes = N.notes.filter((x) => x !== n); await saveNotes(job, N); return { deleted: a4 }; }
      if (b.text != null) n.text = String(b.text).slice(0, 4000);
      if (b.status) {
        if (b.reply) n.replies.push({ by: 'user', at: new Date().toISOString(), text: String(b.reply).slice(0, 4000) });
        if (b.status === 'reopened') { n.status = 'sent'; await pushInbox(job, { type: 'notes', ids: [n.id], reopened: true }); }
        else { n.status = String(b.status); if (n.status === 'approved') { n.makeRule = !!b.rule; await pushInbox(job, { type: 'note-approved', id: n.id, rule: !!b.rule, text: n.text, reply: n.replies.filter((r) => r.by === 'claude').at(-1)?.text || '', stage: n.stage || null }); } }
      }
    }
    await saveNotes(job, N);
    return n;
    });
    return send(res, 200, out);
  }
  if (a3 === 'send' && req.method === 'POST') {   // "Send to Claude"
    const ids = await withNotes(job, async () => {
      const N = await loadNotes(job);
      const ids = N.notes.filter((n) => n.status === 'draft').map((n) => { n.status = 'sent'; return n.id; });
      await saveNotes(job, N); return ids;
    });
    if (ids.length) await pushInbox(job, { type: 'notes', ids });
    if (ids.length) { const { snapshotRules } = await import('../lib/bake.mjs'); await snapshotRules().catch(() => {}); }   // M10: so a rule changed for these notes shows its diff
    return send(res, 200, { sent: ids, listening: listening(job) });
  }
  if (a3 === 'approve' && req.method === 'POST') {
    const b = await readBody(req);
    const p = await loadProject(job);
    const st = p.stages[b.stage];
    if (!st) throw httpErr(400, 'unknown stage');
    if (st.status !== 'done') throw httpErr(409, `stage ${b.stage} is ${st.status}, not done`);
    p.stages[b.stage] = { ...st, status: 'approved', at: new Date().toISOString() };
    await saveProject(p);
    await pushInbox(job, { type: 'approved', stage: b.stage });
    if (b.stage === 'review') await scriptStage(job, 'edited');
    emit(job, 'version', { by: 'approve' });
    return send(res, 200, { approved: b.stage });
  }
  if (a3 === 'edit' && req.method === 'POST') return send(res, 200, await applyEdit(job, await readBody(req)));
  if (a3 === 'plan' && a4 === 'pick' && req.method === 'POST') {   // the user picks an option (A/B/C) for a beat
    const b = await readBody(req);
    const { pickOption } = await import('../lib/beatmap.mjs');
    const r = await pickOption(job, String(b.beat), String(b.option));
    await pushInbox(job, { type: 'plan-pick', beat: r.beat, option: r.pick });
    startPlanCheck(job);
    return send(res, 200, r);
  }
  if (a3 === 'plan' && a4 === 'note' && req.method === 'POST') {   // a note on one beat of the plan
    const b = await readBody(req);
    await pushInbox(job, { type: 'plan-note', beat: String(b.beat), text: String(b.text || '').slice(0, 4000) });
    return send(res, 200, { sent: true, listening: listening(job) });
  }
  if (a3 === 'sound' && req.method === 'POST') {   // M9: the user saved the mix in the Studio (moved / muted / re-roled / added cues, stem levels): write it, tell Claude, render
    const b = await readBody(req);
    const dir = await ensureDir(path.join(pDir(job), 'sound'));
    const cf = path.join(dir, 'cues.json'), cj = await readJSON(cf);
    if (!cj) throw httpErr(409, 'no cues yet: run benefic sound first');
    const changed = [];
    for (const e of Array.isArray(b.cues) ? b.cues : []) {
      const c = cj.cues.find((x) => x.id === String(e.id)); if (!c) continue;
      if (e.t != null && isFinite(e.t)) { c.t = +Number(e.t).toFixed(3); delete c.anchor; c.nudge = 0; }
      if (e.off != null) c.off = !!e.off;
      if (e.role) { c.role = String(e.role); c.file = null; }
      c.edited = true; changed.push(c.id);
    }
    let k = Math.max(0, ...cj.cues.map((c) => Number(String(c.id).slice(1)) || 0));
    for (const a of Array.isArray(b.add) ? b.add : []) { const id = `S${String(++k).padStart(2, '0')}`; cj.cues.push({ id, t: +Number(a.t).toFixed(3), role: String(a.role), file: null, trimDb: 0, why: 'added in the Studio', auto: false }); changed.push(id); }
    await writeJSON(cf, cj);
    if (b.mix) { const sf = path.join(dir, 'sound.json'), sj = (await readJSON(sf)) || {}; sj.mix = { ...(sj.mix || {}), ...Object.fromEntries(['voice', 'sfx', 'music'].filter((x) => b.mix[x] != null).map((x) => [x, Number(b.mix[x])])) }; await writeJSON(sf, sj); }
    await pushInbox(job, { type: 'sound', cues: changed, mix: b.mix || null });
    return send(res, 200, startRender(job, { cmd: 'sound' }));
  }
  if (a3 === 'clips' && req.method === 'POST') {   // M18: the user ticked clips to make: record them, tell Claude
    const b = await readBody(req), ids = (Array.isArray(b.picks) ? b.picks : []).map((x) => String(x).toUpperCase()).filter((x) => /^C\d{2,3}$/.test(x));
    if (!ids.length) throw httpErr(400, 'no clips ticked');
    const pf = path.join(pDir(job), 'clips', 'picks.json'), P = (await readJSON(pf)) || { picks: [], made: [] };
    P.picks = [...new Set([...(P.picks || []), ...ids])]; P.pickedAt = new Date().toISOString();
    await writeJSON(pf, P);
    await pushInbox(job, { type: 'clips', picks: ids, note: `make these clips: benefic clips ${job} --make ${ids.join(',')}` });
    emit(job, 'version', { by: 'user', message: `${ids.length} clip(s) sent to Claude` });
    return send(res, 200, { ok: true, picks: P.picks });
  }
  if (a3 === 'posted' && req.method === 'POST') {   // 2026-12-02: Films "Mark posted": project.json "posted" {at, where}; hides the card from the working list (no files touched)
    const b = await readBody(req), p = await loadProject(job);
    if (b.posted === false) delete p.posted; else p.posted = { at: new Date().toISOString(), ...(b.where ? { where: String(b.where).slice(0, 80) } : {}) };
    await saveProject(p);
    const sr = await scriptStage(job, b.posted === false ? 'edited' : 'posted', { force: b.posted === false });   // M34: the script follows (Back to working = edited again)
    emit(job, 'version', { by: 'user', message: b.posted === false ? 'back in the working list' : 'marked posted' });
    return send(res, 200, { ok: true, posted: p.posted || null, script: sr ? { via: sr.via, changed: sr.ids } : null });
  }
  if (a3 === 'sort' && req.method === 'POST') {   // M33: the user's sort picks (reassign / leave out); match again; "make" tells Claude to apply
    const b = await readBody(req), S = await import('../lib/sort.mjs');
    const O = await readJSON(path.join(pDir(job), 'sort', 'sort.json'));
    if (!O) throw httpErr(409, 'not a matched sort session');
    if (O.applied) throw httpErr(409, 'this session was applied already');
    const known = new Set(O.scripts.map((s) => s.id)), pf = path.join(pDir(job), 'sort', 'picks.json'), P = (await readJSON(pf)) || { rows: {} };
    for (const [k, v] of Object.entries(b.rows || {})) {
      const r = O.rows.find((x) => `${x.timeline}@${x.t0}` === k); if (!r) continue;
      const script = v.script === undefined ? undefined : v.script && known.has(String(v.script)) ? String(v.script) : null;
      P.rows[k] = { ...(script !== undefined ? { script } : {}), include: v.include !== false };
    }
    await writeJSON(pf, P);
    await S.sortMatch(job);
    if (b.make) {
      const N = (await readJSON(path.join(pDir(job), 'sort', 'sort.json'))).found;
      await pushInbox(job, { type: 'sort', scripts: N.map((f) => f.script), note: `the user approved the sort: benefic sort ${job} --apply (makes ${N.map((f) => f.script).join(', ')})` });
      emit(job, 'version', { by: 'user', message: `sort sent to Claude: ${N.length} job(s)` });
    } else emit(job, 'version', { by: 'user', message: 'sort picks saved' });
    return send(res, 200, { ok: true });
  }
  if (a3 === 'grade' && req.method === 'POST') {   // M8: the user saved a grade in the Studio: write it, tell Claude, render it
    const b = await readBody(req);
    const keys = ['look', 'intensity', 'saturation', 'contrast', 'exposure', 'temperature', 'tint', 'balance', 'vignette'];
    const g = {}; for (const k of keys) if (b[k] != null) g[k] = k === 'look' || k === 'balance' ? String(b[k]) : Number(b[k]);
    if (b.finish != null) {   // M23: a preset name or { preset, grain, glow, ... } (numbers 0-1)
      const { finishSettings, FINISH_KEYS } = await import('../gfx/finish-core.js');
      const fz = typeof b.finish === 'string' ? String(b.finish) : Object.fromEntries(Object.entries(b.finish).filter(([k]) => k === 'preset' || FINISH_KEYS.includes(k)).map(([k, v]) => [k, k === 'preset' ? String(v) : Number(v)]));
      try { finishSettings({ finish: fz }); } catch (e) { throw httpErr(400, e.message); }
      g.finish = fz;
    }
    await ensureDir(path.join(pDir(job), 'grade'));
    const f = path.join(pDir(job), 'grade', 'grade.json');
    await writeJSON(f, { ...((await readJSON(f)) || {}), ...g });
    await pushInbox(job, { type: 'grade', settings: g });
    return send(res, 200, startRender(job, { cmd: 'grade' }));
  }
  if (a3 === 'render' && req.method === 'POST') { const b = await readBody(req), cmd = ['cut', 'qa', 'sound', 'grade', 'gfx', 'export'].includes(b.cmd) ? b.cmd : 'cut'; return send(res, 200, startRender(job, { verify: !!b.verify, note: b.note || '', cmd })); }
  if (a3 === 'refresh' && req.method === 'POST') { const b = await readBody(req); emit(job, 'version', { by: 'claude', message: String(b.message || '') }); return send(res, 200, { ok: true }); }
  if (a3 === 'ask' && req.method === 'POST' && !a4) {   // Claude asks; waits up to `seconds` for the click
    const b = await readBody(req);
    const id = `q${Date.now()}`;
    const pub = { id, question: String(b.question || '').slice(0, 2000), options: (b.options || []).slice(0, 8).map((o) => (typeof o === 'string' ? { label: o } : { label: String(o.label), detail: o.detail ? String(o.detail) : '', image: o.image ? String(o.image) : '' })) };
    const q = { id, public: pub, resolvers: [] }; pendingAsk.set(job, q);
    emit(job, 'ask', pub);
    const secs = Math.max(5, Math.min(560, Number(b.seconds) || 540));
    const answer = await new Promise((resolve) => { q.resolvers.push(resolve); setTimeout(() => resolve(null), secs * 1000); req.on('close', () => resolve(undefined)); });
    if (answer === undefined) return;
    return send(res, 200, answer ? { id, answer } : { id, answer: null, waiting: true });
  }
  if (a3 === 'ask' && a4 === 'answer' && req.method === 'POST') {
    const b = await readBody(req);
    const q = pendingAsk.get(job); if (!q || q.id !== b.id) throw httpErr(404, 'no such question');
    pendingAsk.delete(job); emit(job, 'ask', null);
    const ans = { label: String(b.label || ''), text: String(b.text || '') };
    for (const r of q.resolvers) r(ans);
    await pushInbox(job, { type: 'answer', question: q.public.question, ...ans });
    return send(res, 200, { ok: true });
  }
  throw httpErr(404, 'not found');
}

// watch the timeline / notes files of jobs someone is looking at: an outside change (Claude ran `benefic cut`) reloads the UI
const watched = new Map();
setInterval(() => {
  const jobs = new Set([...clients].map((c) => c.job || c.focus).filter(Boolean));
  for (const job of jobs) {
    try {
      const f = path.join(pDir(job), 'timeline.json'), f2 = path.join(pDir(job), 'plan', 'beatmap.timed.json'), f3 = path.join(pDir(job), 'gfx', 'spec.json'), f4 = path.join(pDir(job), 'sound', 'sound.applied.json'), f5 = path.join(pDir(job), 'qa', 'qa.json'), f6 = path.join(pDir(job), 'edit.json');
      const m = [f, f2, f3, f4, f5, f6].reduce((a, x) => a + (exists(x) ? fs.statSync(x).mtimeMs : 0), 0);
      if (watched.has(job) && watched.get(job) !== m && !renders.get(job)?.running && !planRuns.get(job)) emit(job, 'version', { by: 'file' });
      watched.set(job, m);
    } catch {}
  }
}, 1000).unref();

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message });
    if (!(e.code >= 400 && e.code < 500)) console.error(e);
  });
});
server.requestTimeout = 0; server.headersTimeout = 60e3;

function listen(port, tries = 10) {
  server.once('error', (e) => { if (e.code === 'EADDRINUSE' && tries > 0) listen(port + 1, tries - 1); else { console.error(e.message); process.exit(1); } });
  server.listen(port, '127.0.0.1', async () => {
    PORT = port;
    await writeFileAtomic(STATE_FILE, JSON.stringify({ port, pid: process.pid, started: new Date().toISOString() }));
    try { fs.rmSync(STARTING, { force: true }); } catch {}
    const url = `http://127.0.0.1:${port}/${argVal('--open') ? `#${argVal('--open')}` : ''}`;
    console.error(`Benefic Studio: ${url}`);
    if (args.includes('--open') || argVal('--open')) spawn('cmd', ['/c', 'start', '', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
  });
}
setInterval(() => {
  const busy = clients.size || [...waiters.values()].some((s) => s.size) || queue.some((x) => x.state === 'running' || x.state === 'queued');
  if (!busy && Date.now() - lastActivity > IDLE_MS) process.exit(0);
}, 60e3).unref();
// BE1 #28: studio.json is removed only by the server it names (an old server exiting no longer deletes the live one's), and on
// every exit (lock.mjs's Ctrl+C handler exits first, so a SIGINT handler here never ran)
const STARTING = `${STATE_FILE}.starting`;
function dropState() { try { if (JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).pid === process.pid) fs.rmSync(STATE_FILE, { force: true }); } catch {} }
process.on('exit', dropState);
process.on('SIGINT', () => process.exit(0));
/** BE1 #28: one Studio at a time. A live one (studio.json + ping) â†’ open it and exit; a second start in the same moment waits
 *  for the first (exclusive `studio.json.starting`, taken over after 20 s). */
async function liveStudio() {
  try {
    const st = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (st.pid === process.pid) return null;
    const j = await (await fetch(`http://127.0.0.1:${st.port}/api/ping`, { signal: AbortSignal.timeout(1500) })).json();
    return j.app === 'benefic-studio' ? st : null;
  } catch { return null; }
}
async function singleFlight() {
  if (argVal('--port')) return;   // an explicit port = a deliberate extra server (the tests start their own)
  for (let i = 0; ; i++) {
    const live = await liveStudio();
    if (live) {
      const url = `http://127.0.0.1:${live.port}/${argVal('--open') ? `#${argVal('--open')}` : ''}`;
      console.error(`Benefic Studio already running: ${url}`);
      if (args.includes('--open') || argVal('--open')) spawn('cmd', ['/c', 'start', '', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
      process.exit(0);
    }
    try { await ensureDir(path.dirname(STARTING)); fs.closeSync(fs.openSync(STARTING, 'wx')); return; } catch (e) {
      if (e.code !== 'EEXIST') return;
      let age = 0; try { age = Date.now() - fs.statSync(STARTING).mtimeMs; } catch { continue; }
      if (age > 20e3 || i > 60) { try { fs.rmSync(STARTING, { force: true }); } catch {} continue; }
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}
await singleFlight();
listen(PORT);
