// M36 + M37 RUBRIC Storyboards link. The app (OS SYSTEM\ROBONUGGET\rubric-storyboards-beta-v0.1\rubric-storyboards,
// :5303) is never changed: Benefic reads its projects folder (the server itself reads from disk on every request) and
// writes comments through its API when it runs (else straight into comments.json, the same file the app reads).
//   A job's board: project.json "storyboard" (a Storyboards project id), else the job's RUBRIC script id, else the job.
//   settings.json "rubricStoryboards": { "dir": "<…\\rubric-storyboards>", "url": "http://127.0.0.1:5303" }
//   Tests: BENEFIC_STORYBOARDS_DIR / BENEFIC_STORYBOARDS_URL (+ BENEFIC_STORYBOARDS_TOKEN if the app sets RUBRIC_TOKEN).
// M36 (plan before filming): every shot of a pitch board ("kind": "board") is mapped to the cut's words →
//   plan/board.json { board, shots: [{ id, title, caption, still, first, last, anchor, by: words|position, score }] },
//   the stills copied to assets/board/<shot>.jpg (usable as a picture / B-roll beat: "asset": "assets/board/x.jpg").
// M37 (review in both places): every review render is imported into Storyboards as its own project "<board id>-edit"
//   (kind "video", by the app's own import-video.mjs; the pitch board is never overwritten), and comments sync both
//   ways with the Studio notes (review/storyboards.json keeps the links and what each side said at the last sync).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, BeneficError, readJSON, writeJSON, ensureDir, exists } from './util.mjs';
import { projectDir, loadProject } from './project.mjs';

export async function sbConfig() {
  const s = (await readJSON(path.join(ROOT, 'settings.json'))) || {};
  const r = s.rubricStoryboards || {};
  const dir = process.env.BENEFIC_STORYBOARDS_DIR || r.dir || 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\rubric-storyboards-beta-v0.1\\rubric-storyboards';
  return { dir, projects: path.join(dir, 'projects'), url: process.env.BENEFIC_STORYBOARDS_URL || r.url || 'http://127.0.0.1:5303', token: process.env.BENEFIC_STORYBOARDS_TOKEN || null };
}
const SAFE_ID = /^[a-z0-9][a-z0-9._-]{0,80}$/i;

/** Which Storyboards project a job uses (may not exist yet): { id, why }. */
export async function boardIdFor(job) {
  const p = await loadProject(job).catch(() => null);
  if (p?.storyboard && SAFE_ID.test(p.storyboard)) return { id: p.storyboard, why: 'project.json "storyboard"' };
  if (p?.script?.id && SAFE_ID.test(p.script.id)) return { id: p.script.id, why: 'the RUBRIC script id' };
  return { id: job.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase(), why: 'the job name' };
}

/** A Storyboards project as stored ({ project, comments, dir }) or null. */
export async function readBoardProject(id) {
  if (!SAFE_ID.test(id)) return null;
  const C = await sbConfig(), dir = path.join(C.projects, id);
  const project = await readJSON(path.join(dir, 'project.json')); if (!project) return null;
  // audit #10 (fixed 2026-12-11): a missing comments.json is an empty list, but an unreadable one is NOT (it used to read
  // as [] → every link deleted, every comment imported again both ways, and the next file write wiped the rest).
  let comments = [], commentsError = null;
  try { comments = JSON.parse(await fsp.readFile(path.join(dir, 'comments.json'), 'utf8')); if (!Array.isArray(comments)) { commentsError = 'not a list'; comments = []; } }
  catch (e) { if (e.code !== 'ENOENT') { commentsError = e.message; comments = []; } }
  return { project, comments, commentsError, dir };
}
const commentsOk = (B, id) => { if (B?.commentsError) throw new BeneficError(`Storyboards comments for "${id}" can't be read (${B.commentsError}); nothing was changed`, `Open the project in RUBRIC Storyboards (it rewrites the file), then sync again. File: ${path.join(B.dir, 'comments.json')}`); return B; };

// ---------- M36: the pitch board → the cut's words ----------
const STOP = new Set('the a an and or but of to in on at for with is are was were be been it its this that these those you your i my me we our they their them he she his her so just not do does did have has had can will would there here what which who how than then as by from up out about into one we see shot frame card still screen shows show shown text line words says said'.split(' '));
const norm = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%$£€' -]/g, ' ');
const content = (t) => norm(t).split(/[\s-]+/).map((w) => w.replace(/^'+|'+$/g, '').replace(/'s$/, '').replace(/s$/, '')).filter((w) => w.length > 1 && !STOP.has(w));
const sentencesOf = (words) => { const out = []; let a = 0; words.forEach((w, i) => { if (/[.?!]["')]*$/.test(w.text) || i === words.length - 1) { out.push([a, i]); a = i + 1; } }); return out; };

/**
 * Map board shots onto sentences, in order (a shot never lands before the one before it). Score = content words the
 * shot's text shares with the sentence ("Say"/"Line"/"Words" bullets count double) + a small pull towards the shot's
 * planned position. A shot with no shared words is placed by its position and marked by:"position".
 */
export function mapShots(shots, words, duration) {
  const S = sentencesOf(words); if (!S.length || !shots.length) return [];
  const sw = S.map(([a, b]) => new Set(words.slice(a, b + 1).flatMap((w) => content(w.text))));
  const total = Math.max(...shots.map((s) => Number(s.end) || 0), 1);
  const st = shots.map((s) => {
    const say = (s.bullets || []).filter((b) => /^(say|line|words|vo|voice ?over|script)$/i.test(String(b.label || '').trim())).map((b) => b.text).join(' ');
    return { strong: new Set(content(say)), weak: new Set(content([s.title, s.caption, ...(s.bullets || []).filter((b) => !/^(timing)$/i.test(String(b.label || ''))).map((b) => b.text)].join(' '))) };
  });
  const sc = (i, k) => { let n = 0; for (const w of st[i].strong) if (sw[k].has(w)) n += 2; for (const w of st[i].weak) if (!st[i].strong.has(w) && sw[k].has(w)) n += 1; return n; };
  const mid = (k) => (words[S[k][0]].start + words[S[k][1]].end) / 2 / Math.max(duration, 1e-6);
  const pos = (i) => (Number(shots[i].t ?? ((Number(shots[i].start) + Number(shots[i].end)) / 2)) || 0) / total;
  // DP over shots × sentences, non-decreasing sentence index
  const N = shots.length, K = S.length, best = Array.from({ length: N }, () => new Array(K).fill(-Infinity)), from = Array.from({ length: N }, () => new Array(K).fill(-1));
  const gain = (i, k) => sc(i, k) - 2 * Math.abs(mid(k) - pos(i));
  for (let k = 0; k < K; k++) best[0][k] = gain(0, k);
  for (let i = 1; i < N; i++) { let run = -Infinity, arg = -1; for (let k = 0; k < K; k++) { if (best[i - 1][k] > run) { run = best[i - 1][k]; arg = k; } best[i][k] = run + gain(i, k); from[i][k] = arg; } }
  let k = best[N - 1].indexOf(Math.max(...best[N - 1])); const pick = new Array(N);
  for (let i = N - 1; i >= 0; i--) { pick[i] = k; k = from[i][k]; }
  return shots.map((s, i) => {
    const [a, b] = S[pick[i]], score = sc(i, pick[i]);
    // anchor: the first word of the sentence the shot shares, else the sentence start
    let anchor = a; if (score) for (let j = a; j <= b; j++) if (content(words[j].text).some((w) => st[i].strong.has(w) || st[i].weak.has(w))) { anchor = j; break; }
    return { id: s.id, title: s.title || s.id, caption: s.caption || '', file: s.file, first: a, last: b, anchor, at: +words[anchor].start.toFixed(2), score, by: score >= 2 ? 'words' : 'position', said: words.slice(a, b + 1).map((w) => w.text).join(' ') };
  });
}

/** M36: the job's pitch board on its cut → plan/board.json + assets/board/*.jpg (null when there is no board). */
export async function placeBoard(job, words, duration) {
  const { id, why } = await boardIdFor(job);
  const B = await readBoardProject(id);
  if (!B || B.project.kind !== 'board' || !(B.project.board || []).length) return null;
  const pDir = projectDir(job), aDir = await ensureDir(path.join(pDir, 'assets', 'board'));
  const shots = mapShots(B.project.board, words, duration);
  for (const s of shots) {
    const src = path.join(B.dir, s.file || ''), ext = path.extname(s.file || '.jpg') || '.jpg', dst = path.join(aDir, `${s.id}${ext}`);
    s.still = null;
    if (s.file && exists(src)) {
      const a = await fsp.stat(src), b = exists(dst) ? await fsp.stat(dst) : null;
      if (!b || b.size !== a.size || b.mtimeMs < a.mtimeMs) await fsp.copyFile(src, dst);
      s.still = path.relative(pDir, dst).split(path.sep).join('/');
    }
  }
  const out = { board: id, why, title: B.project.title || id, aspect: B.project.aspect || null, at: new Date().toISOString(), shots,
    comments: B.comments.filter((c) => c.target === 'board' && c.status !== 'applied').map((c) => ({ id: c.id, panel: c.panel, text: c.text })) };
  await writeJSON(path.join(pDir, 'plan', 'board.json'), out);
  return out;
}

/** M36 validator part: a shot the user planned should be on screen (a non-face beat over its anchor) or acknowledged ("shots": [id] on a beat). */
export function checkBoard(plan, B) {
  if (!B?.shots?.length) return [];
  const beats = plan.beats || [], out = [];
  for (const s of B.shots) {
    const ack = beats.find((b) => Array.isArray(b.shots) && b.shots.includes(s.id));
    // a shot is planned for a sentence: any graphic beat inside that sentence counts (a tag on "lease feels risky" covers
    // the shot anchored on "The word lease…")
    const over = beats.find((b) => b.treatment !== 'face' && b.first <= s.last && b.last >= s.first);
    if (!ack && !over) out.push(`board shot "${s.title}" (${s.id}, ${s.by === 'words' ? `on "${s.said.slice(0, 40)}…"` : `placed by its position at ${s.at}s: check it`}): nothing planned for it yet; use it (still: ${s.still || 'none'}) or add "shots": ["${s.id}"] to the beat that covers it`);
  }
  return out;
}

// ---------- M37: review in both places ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DONE = new Set(['fixed', 'approved', 'wontfix']);
const stateFile = (job) => path.join(projectDir(job), 'review', 'storyboards.json');

/** The Storyboards project a job's review renders go to. */
export async function reviewIdFor(job) {
  const p = await loadProject(job).catch(() => null);
  if (p?.storyboardReview && SAFE_ID.test(p.storyboardReview)) return p.storyboardReview;
  return `${(await boardIdFor(job)).id}-edit`;
}

/** Does this job take part? It has a script or a board, the Storyboards folder exists, and settings don't turn it off. */
export async function reviewEnabled(job) {
  const C = await sbConfig(), s = (await readJSON(path.join(ROOT, 'settings.json')))?.rubricStoryboards || {};
  if (s.review === false || !exists(C.projects)) return false;
  if (job.startsWith('_') && !process.env.BENEFIC_STORYBOARDS_DIR) return false;   // test jobs only on a test folder
  const p = await loadProject(job).catch(() => null);
  return !!(p?.script?.id || p?.storyboard || p?.storyboardReview || exists(stateFile(job)));
}

/** null = the app is not running (nothing listens on its port): only then may the caller write the file the app reads.
 *  audit #10: a slow app, or any answer from it (401, 404, 500 ...), means it IS running, so the file is never written
 *  under it; the caller gets the answer (or an error) instead. */
async function api(method, url, body) {
  const C = await sbConfig();
  try {
    const r = await fetch(`${C.url}${url}`, { method, headers: { 'content-type': 'application/json', ...(C.token ? { 'x-rubric-token': C.token } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(4000) });
    return { ok: r.ok, status: r.status, j: await r.json().catch(() => null) };
  } catch (e) {
    if ((e?.cause?.message === 'bad port' || [e?.cause?.code, e?.code].some((c) => ['ECONNREFUSED', 'ENOTFOUND', 'EADDRNOTAVAIL'].includes(c)))) return null;
    throw new BeneficError(`RUBRIC Storyboards is running but ${e?.name === 'TimeoutError' ? 'did not answer in 4 s' : `could not be reached (${e.message})`}; nothing was changed`, 'Try the sync again in a moment.');
  }
}
const refused = (r, what) => new BeneficError(`RUBRIC Storyboards refused ${what} (${r.status}${r.j?.error ? `: ${r.j.error}` : ''}); nothing was changed`, r.status === 401 || r.status === 403 ? 'Set BENEFIC_STORYBOARDS_TOKEN to the app\'s RUBRIC_TOKEN.' : 'Check the app, then sync again.');

/** Add a comment to a Storyboards project: through the app, else (app not running) into comments.json in the app's own shape. */
export async function addComment(id, c) {
  const r = await api('POST', `/api/projects/${encodeURIComponent(id)}/comments`, c);
  if (r?.ok) return { via: 'app', c: r.j };
  if (r) throw refused(r, 'the new comment');
  const B = commentsOk(await readBoardProject(id), id); if (!B) throw new BeneficError(`No Storyboards project "${id}"`, 'Import the review render first.');
  const dur = Number(B.project.duration || B.project.video?.duration) || 1e9, overall = c.t === null;
  const n = { id: crypto.randomBytes(4).toString('hex'), target: c.target || 'video', v: null,
    t: overall ? null : +clamp(Number(c.t) || 0, 0, dur).toFixed(3), x: overall || c.x == null ? null : +clamp(Number(c.x) || 0, 0, 100).toFixed(1),
    y: overall || c.y == null ? null : +clamp(Number(c.y) || 0, 0, 100).toFixed(1), text: String(c.text || '').slice(0, 4000),
    created: new Date().toISOString(), status: c.status === 'applied' ? 'applied' : 'open', appliedIn: typeof c.appliedIn === 'string' ? c.appliedIn.slice(0, 160) : null };
  await writeJSON(path.join(B.dir, 'comments.json'), [...B.comments, n]);
  return { via: 'file', c: n };
}
/** Change a comment's text / status: through the app, else in comments.json. */
export async function updateComment(id, cid, patch) {
  const r = await api('PUT', `/api/projects/${encodeURIComponent(id)}/comments/${encodeURIComponent(cid)}`, patch);
  if (r?.ok) return { via: 'app', c: r.j };
  if (r?.status === 404) return null;   // that comment (or project) is gone in the app
  if (r) throw refused(r, `the change to comment ${cid}`);
  const B = commentsOk(await readBoardProject(id), id); const c = B?.comments.find((x) => x.id === cid); if (!c) return null;
  if (typeof patch.text === 'string') c.text = patch.text.slice(0, 4000);
  if (patch.status === 'open' || patch.status === 'applied') c.status = patch.status;
  if (typeof patch.appliedIn === 'string') c.appliedIn = patch.appliedIn.slice(0, 160) || null;
  await writeJSON(path.join(B.dir, 'comments.json'), B.comments);
  return { via: 'file', c };
}

/**
 * Import a review render into Storyboards (the app's import-video.mjs: video copied in, one still per shot, comments kept
 * because the shot ids stay the same). Shots = the beat map's beats (id = beat id), else one every 8 s. Skipped when
 * this exact render was sent already.
 */
export async function pushReview(job, { file, version = null, force = false } = {}) {
  const pDir = projectDir(job), id = await reviewIdFor(job), C = await sbConfig();
  if (!file || !exists(file)) throw new BeneficError(`No review render for ${job}`, 'Render the cut first.');
  const st = (await readJSON(stateFile(job))) || { links: {} };
  const mtime = Math.round(fs.statSync(file).mtimeMs);
  if (!force && st.id === id && st.pushed?.mtime === mtime) return { id, skipped: 'this render was sent already' };
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const [n, d] = String(tl?.fps || '25/1').split('/').map(Number), dur = tl ? tl.frames / (n / (d || 1)) : 60;
  const T = await readJSON(path.join(pDir, 'plan', 'beatmap.timed.json'));
  let shots = (T?.beats || []).filter((b) => b.start != null).map((b) => ({ id: b.id.toLowerCase(), t: +clamp(b.on != null ? b.on + 0.4 : (b.start + b.end) / 2, 0, Math.max(0, dur - 0.05)).toFixed(2),
    title: `${b.id}${b.treatment !== 'face' ? ` · ${b.treatment}` : ''}`, caption: String(b.said || '').slice(0, 200) }));
  if (shots.length > 24) shots = shots.filter((s, i) => !/face/.test(s.title) || i % 2 === 0).slice(0, 24);
  if (!shots.length) for (let t = 0.5, k = 1; t < dur; t += 8, k++) shots.push({ id: `s${String(k).padStart(2, '0')}`, t: +t.toFixed(2), title: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, caption: '' });
  const p = await loadProject(job).catch(() => null);
  const spec = { id, title: `${p?.script?.title || job} (edit)`, request: `Benefic review render of ${job}${version ? ` (v${version})` : ''}: comment on the video; notes sync with the Benefic Studio.`, video: file, shots };
  const specFile = path.join(pDir, 'review', 'storyboards-import.json'); await writeJSON(specFile, spec);
  const env = { ...process.env, ...(process.env.BENEFIC_STORYBOARDS_DIR ? { PROJECTS_DIR: C.projects } : {}) };
  const res = await new Promise((resolve) => {
    let err = ''; const ch = spawn(process.execPath, [path.join(C.dir, 'import-video.mjs'), specFile], { cwd: C.dir, env, windowsHide: true });
    ch.stderr.on('data', (x) => (err += x)); ch.stdout.on('data', () => {}); ch.on('close', (code) => resolve({ code, err }));
  });
  if (res.code) throw new BeneficError(`Storyboards import failed (exit ${res.code})`, res.err.trim().split(/\r?\n/).pop() || 'see import-video.mjs');
  Object.assign(st, { id, pushed: { mtime, version, at: new Date().toISOString(), shots: shots.length } }); st.links = st.links || {};
  await writeJSON(stateFile(job), st);
  return { id, shots: shots.length, url: `${C.url}/#${id}` };
}

/**
 * Two-way sync of a job's Studio notes and its Storyboards review comments. io = the Studio's own note functions
 * { loadNotes, saveNotes, makeNote, pushInbox } so new notes get their pictures and words like any other.
 *   new Storyboards comment (video, open, not simulated) → a Studio note, sent to Claude
 *   Studio note sent (or later) → a Storyboards comment
 *   text: the side that changed since the last sync wins (both changed: the Studio's)
 *   status: Studio fixed/approved/wontfix → "applied" there (appliedIn says which); applied there first → approved here;
 *           reopened on either side → reopened on the other (and Claude hears it). A deletion only unlinks.
 */
export async function syncComments(job, io) {
  const st = await readJSON(stateFile(job)); if (!st?.id) return { skipped: 'not sent to Storyboards yet' };
  let B = await readBoardProject(st.id); if (!B) return { skipped: `no Storyboards project ${st.id}` };
  commentsOk(B, st.id);   // audit #10: an unreadable comments.json stops the sync before anything is linked, unlinked or written
  const links = (st.links = st.links || {}), out = { pulled: [], pushed: [], edited: [], closedThere: [], closedHere: [], reopened: [] };
  const linked = new Set(Object.values(links).map((l) => l.cid));
  // 1. new comments there → notes here
  for (const c of B.comments) {
    if (c.target !== 'video' || linked.has(c.id) || c.status === 'applied' || c.simulated) continue;
    const note = await io.makeNote(job, { t: c.t ?? 0, text: c.text, pin: c.x != null && c.y != null ? { x: c.x / 100, y: c.y / 100 } : null });
    links[note.id] = { cid: c.id, text: c.text, status: 'sent', sbText: c.text, sbStatus: c.status, pulled: true, overall: c.t === null };
    out.pulled.push(note.id);
  }
  const N = await io.loadNotes(job); let dirty = false;
  for (const id of out.pulled) { const n = N.notes.find((x) => x.id === id); if (n) { n.status = 'sent'; n.from = 'storyboards'; n.sb = links[id].cid; if (links[id].overall) n.overall = true; dirty = true; } }
  // 2. notes here → comments there
  for (const n of N.notes) {
    if (n.status === 'draft' || links[n.id]) continue;
    const r = await addComment(st.id, { target: 'video', t: n.t, x: n.pin ? n.pin.x * 100 : null, y: n.pin ? n.pin.y * 100 : null, text: n.text,
      ...(DONE.has(n.status) ? { status: 'applied', appliedIn: `Benefic: ${n.status}` } : {}) });
    links[n.id] = { cid: r.c.id, text: n.text, status: n.status, sbText: r.c.text, sbStatus: r.c.status };
    n.sb = r.c.id; dirty = true; out.pushed.push(n.id);
  }
  // 3. linked pairs: text, then status
  B = commentsOk(await readBoardProject(st.id), st.id);
  if (!B) { await writeJSON(stateFile(job), st); if (dirty) await io.saveNotes(job, N); return { id: st.id, ...out, warning: 'the Storyboards project went away mid-sync; links kept' }; }
  const byCid = new Map(B.comments.map((c) => [c.id, c])), version = st.pushed?.version;
  for (const [nid, L] of Object.entries(links)) {
    const n = N.notes.find((x) => x.id === nid), c = byCid.get(L.cid);
    if (!n || !c) { delete links[nid]; continue; }   // deleted on one side: unlink, never delete the other
    const nT = n.text !== L.text, cT = c.text !== L.sbText;
    if (nT) { await updateComment(st.id, c.id, { text: n.text }); c.text = n.text; out.edited.push(nid); }
    else if (cT) { n.text = c.text; dirty = true; out.edited.push(nid); }
    const nS = n.status !== L.status, cS = c.status !== L.sbStatus, nDone = DONE.has(n.status), cDone = c.status === 'applied';
    if (nS && nDone && !cDone) { await updateComment(st.id, c.id, { status: 'applied', appliedIn: `Benefic ${n.status}${version ? ` (render v${version})` : ''}` }); c.status = 'applied'; out.closedThere.push(nid); }
    else if (nS && !nDone && n.status !== 'draft' && cDone) { await updateComment(st.id, c.id, { status: 'open' }); c.status = 'open'; out.reopened.push(nid); }
    else if (cS && cDone && !nDone && n.status !== 'draft') { n.status = 'approved'; (n.replies = n.replies || []).push({ by: 'user', at: new Date().toISOString(), text: 'Closed in RUBRIC Storyboards.' }); dirty = true; out.closedHere.push(nid); }
    else if (cS && !cDone && nDone) { n.status = 'sent'; (n.replies = n.replies || []).push({ by: 'user', at: new Date().toISOString(), text: 'Reopened in RUBRIC Storyboards.' }); dirty = true; out.reopened.push(nid); if (io.pushInbox) await io.pushInbox(job, { type: 'notes', ids: [nid], reopened: true, from: 'storyboards' }); }
    Object.assign(L, { text: n.text, status: n.status, sbText: c.text, sbStatus: c.status });
  }
  if (dirty) await io.saveNotes(job, N);
  if (out.pulled.length && io.pushInbox) await io.pushInbox(job, { type: 'notes', ids: out.pulled, from: 'storyboards' });
  for (const id of out.closedHere) if (io.pushInbox) await io.pushInbox(job, { type: 'note-approved', id, from: 'storyboards', text: N.notes.find((x) => x.id === id)?.text || '' });
  st.syncedAt = new Date().toISOString(); await writeJSON(stateFile(job), st);
  return { id: st.id, ...out };
}
