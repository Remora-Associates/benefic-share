// RUBRIC Scripts: a small app you run on your own computer to review short-video scripts.
// Node only, no npm install. Start it from this folder:  node server.mjs [port]
//
// Your agent writes the scripts to data/scripts.json. Everything you do in the app (hook picks, highlights and
// comments, edits, notes, the card order) saves to data/state.json, so your agent can read it straight from disk.
//
//   GET  /                 the homepage (every script)
//   GET  /s/<id>           one script
//   GET  /api/data         { scripts, state, problems }
//   POST /api/state        { rev, state }  -> { ok, rev }   (409 + the newer state when another tab saved first)
//   POST /api/state/patch  { ops: [{ path, value } | { path, delete: true }] } -> { ok, rev, state }
//                          applied onto the state on disk, so saves from two places on different things never clash (R1)
//   GET  /api/board/<id>   { ok, board, url }   is there a RUBRIC Storyboards board for this script?
//   GET  /api/ids          { ok, scripts: [{ id, title }] }   read-only, open to the Storyboards page (its "Script" button)
//   GET  /shared.js        public/shared.mjs for the browser (window.RSShared)
//   POST /api/delete       { id }  -> { ok }   (backs up scripts.json and state.json to data/archive first)
//   GET  /api/health       { ok, port, scripts }
//   GET  /api/tts/voices   { ok, voices }   the Piper voices in tts/voices (ok false when Piper isn't set up)
//   POST /api/tts          { text, voice } -> audio/wav, spoken by Piper on this computer (cached in tts/cache)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import RSShared from './public/shared.mjs';

// ---------- CONFIG: change these here, or with the environment variables named beside them ----------
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || process.env.RUBRIC_SCRIPTS_PORT) || 50011;           // RUBRIC_SCRIPTS_PORT
const DATA = path.resolve(process.env.RUBRIC_SCRIPTS_DATA || path.join(HERE, 'data'));       // RUBRIC_SCRIPTS_DATA
// the hand-off folder for your video editor, kept up to date by the app (set RUBRIC_SCRIPTS_EDITOR=off to stop it)
const EDITOR = process.env.RUBRIC_SCRIPTS_EDITOR || 'Z:\\Remora Associates\\CONTENT\\ROBONUGGET\\FOR EDITOR';  // RUBRIC_SCRIPTS_EDITOR
// RUBRIC Storyboards: where its projects live and its address, for the script page's "Board" button
const BOARDS = process.env.RUBRIC_STORYBOARDS_DIR || 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\rubric-storyboards-beta-v0.1\\rubric-storyboards\\projects';  // RUBRIC_STORYBOARDS_DIR
const BOARDS_URL = process.env.RUBRIC_STORYBOARDS_URL || 'http://127.0.0.1:5303';                                 // RUBRIC_STORYBOARDS_URL
// ---------- END CONFIG ----------

// the stages a script moves through: Scripts (active) > To record > Recording today > Recorded and edited (recorded + edited) > Posted, plus Archived (public/shared.mjs)
const { STATUSES, spoken, applyOps } = RSShared;

const PUBLIC = path.join(HERE, 'public');
const SCRIPTS = path.join(DATA, 'scripts.json');
const STATE = path.join(DATA, 'state.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.wav': 'audio/wav', '.webm': 'video/webm', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return fallback; } };
const emptyState = () => ({ rev: 0, order: [], note: '', tone: true, items: {} });

// The scripts file is written by an agent, so the app tidies a slightly odd file instead of breaking, and lists what it fixed.
function loadScripts() {
  const problems = [];
  if (!fs.existsSync(SCRIPTS)) return { scripts: [], problems: ['No data/scripts.json yet. Ask your agent to run /rubricscripts.'] };
  const raw = readJson(SCRIPTS, null);
  if (!raw || !Array.isArray(raw.scripts)) return { scripts: [], problems: ['data/scripts.json is not valid JSON with a "scripts" list. Run: node check.mjs'] };
  const seen = new Set();
  const scripts = raw.scripts.filter(s => s && typeof s === 'object').map((s, i) => {
    let id = String(s.id || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'script-' + (i + 1);
    if (seen.has(id)) { problems.push('Two scripts share the id "' + id + '"; the second one shows as ' + id + '-' + (i + 1)); id = id + '-' + (i + 1); }
    seen.add(id);
    const hooks = (Array.isArray(s.hooks) ? s.hooks : []).filter(h => h && h.text).slice(0, 5)
      .map((h, j) => ({ id: String(h.id || 'h' + (j + 1)).toLowerCase(), note: String(h.note || ''), text: String(h.text) }));
    if (!hooks.length) problems.push('"' + id + '" has no hooks');
    return {
      id, keyword: String(s.keyword || '').toUpperCase(), title: String(s.title || id), tags: Array.isArray(s.tags) ? s.tags.map(String) : [],
      icon: String(s.icon || ''), created: s.created || null, updated: s.updated || s.created || null,
      hooks, hook: hooks.some(h => h.id === s.hook) ? s.hook : (hooks[0] || {}).id || null,
      body: String(s.body || ''), caption: String(s.caption || '').replace(/^\s*comment\s+["'“][^\n]*\n+/i, ''),
      references: (Array.isArray(s.references) ? s.references : []).filter(r => r && (r.url || r.note || r.label))
        .map(r => Object.assign({ label: String(r.label || ''), url: String(r.url || ''), note: String(r.note || '') }, r.onscreen ? { onscreen: String(r.onscreen) } : {})),
      video: s.video || null,
      // Version B (optional), passed through so the app can switch between A and B
      ...(s.versions && s.versions.b && s.versions.b.body ? { versions: { b: {
        label: String(s.versions.b.label || 'Version B'), aLabel: String(s.versions.b.aLabel || 'Version A'), aSub: String(s.versions.b.aSub || 'original'), sub: String(s.versions.b.sub || 'rewrite'), note: String(s.versions.b.note || ''), body: String(s.versions.b.body),
        // R1: B can carry its own caption (else it shares A's) and says where it came from
        ...(s.versions.b.caption ? { caption: String(s.versions.b.caption).replace(/^\s*comment\s+["'“][^\n]*\n+/i, '') } : {}),
        ...(s.versions.b.source ? { source: String(s.versions.b.source) } : {}),
        hook: hooks.some(h => h.id === s.versions.b.hook) ? s.versions.b.hook : null,
        hooks: Object.fromEntries(Object.entries(s.versions.b.hooks || {}).filter(([k, v]) => hooks.some(h => h.id === k) && v).map(([k, v]) => [k, String(v)]))
      } } } : {}),
      status: STATUSES.includes(s.status) ? s.status : 'active',
      channels: Array.isArray(s.channels) && s.channels.length ? s.channels.map(String) : ['tiktok', 'instagram', 'threads', 'youtube-shorts']
    };
  });
  return { scripts, problems };
}

function loadState() {
  const st = readJson(STATE, null);
  return st && typeof st === 'object' ? Object.assign(emptyState(), st) : emptyState();
}
function saveState(st) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(STATE + '.tmp', JSON.stringify(st, null, 1));
  fs.renameSync(STATE + '.tmp', STATE);
}

// ---------- the editor folder: one file per video your editor needs, sorted into a folder per stage ----------
// Rebuilt after every save and whenever scripts.json changes. Only rewrites files whose words changed, and only removes
// a file when that script has moved to another stage. EDITING NOTES.md is yours: written once, never overwritten.
const ED_STAGES = [
  { key: 'recorded', dir: '1 - READY TO EDIT', label: 'Ready to edit (filmed, not edited yet)' },
  { key: 'torecord', keys: ['torecord', 'recording'], dir: '0 - COMING UP (not filmed yet)', label: 'Coming up (scripted, not filmed yet)' },   // + Recording today (2026-12-13)
  { key: 'edited', dir: '2 - EDITED', label: 'Edited' },
  { key: 'posted', dir: '3 - POSTED', label: 'Posted' }
];
const fmtDay = t => { if (!t) return ''; const d = new Date(t); return d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getFullYear(); };
const writeIfChanged = (f, text) => { let old = null; try { old = fs.readFileSync(f, 'utf8'); } catch (e) { /* new file */ } if (old !== text) fs.writeFileSync(f, text); };
function videoDoc(s, it, n) {
  // a script with a Version B: the version picked in the app (items.<id>.version) is the one the editor gets
  const V = it.version === 'b' && s.versions && s.versions.b ? s.versions.b : null, vb = (V && it.vedits && it.vedits.b) || {};
  const e = it.edits || {}, has = h => s.hooks.some(x => x.id === h);
  const hid = V ? (has(it.vhook && it.vhook.b) ? it.vhook.b : has(V.hook) ? V.hook : s.hook) : has(it.hook) ? it.hook : s.hook;
  const hookText = h => V ? (vb.hooks && vb.hooks[h.id] != null ? vb.hooks[h.id] : V.hooks && V.hooks[h.id] != null ? V.hooks[h.id] : h.text)
    : (e.hooks && e.hooks[h.id] != null ? e.hooks[h.id] : h.text);
  const chosen = s.hooks.find(h => h.id === hid) || s.hooks[0] || { id: '', text: '' };
  const body = V ? (vb.body != null ? vb.body : V.body) : e.body != null ? e.body : s.body;
  const caption = V ? (vb.caption != null ? vb.caption : V.caption != null ? V.caption : e.caption != null ? e.caption : s.caption) : e.caption != null ? e.caption : s.caption;
  const shows = [...body.matchAll(/\[SHOW:\s*([^\]]+)\]/gi)].map(m => m[1].trim());
  const fns = s.references.filter(r => r.onscreen);
  const point = caption.split(/\n\s*\n/)[0].trim();
  const stamps = Object.assign({ recorded: it.recordedAt }, it.stamps), L = [];
  L.push('# ' + s.title, '');
  L.push('- **Video id:** `' + s.id + '` (use this in the project and export file names)');
  L.push('- **Stage:** ' + (ED_STAGES.find(x => (x.keys || [x.key]).includes(it.status || s.status)) || {}).label + (stamps.recorded ? ', filmed ' + fmtDay(stamps.recorded) : ''));
  if (s.versions && s.versions.b) L.push('- **Version:** ' + (V ? 'B (the rewrite)' : 'A (the original)') + ', the one Matthew picked in the app');
  L.push('- **Length:** about ' + Math.round(spoken(hookText(chosen) + ' ' + body).split(/\s+/).length / 3.8) + ' seconds');
  if (s.tags.length) L.push('- **Topic:** ' + s.tags.join(', '));
  L.push('- **Comment keyword:** ' + s.keyword + ' (the call to action at the end; show it on screen)', '');
  L.push('## What this video is trying to say', '', point, '');
  L.push('## The hook (the first words on camera)', '', '> ' + hookText(chosen).replace(/\n/g, '\n> '), '');
  const others = s.hooks.filter(h => h.id !== chosen.id);
  if (others.length) L.push('Other hooks Matthew wrote, in case the footage has a take of one of these instead:', '', ...others.map(h => '- ' + hookText(h)), '');
  L.push('## The script, word for word', '', 'Cues in square brackets are not spoken, except the quoted credit inside a footnote cue. `[SHOW: ...]` means put that on screen at that moment. `[FOOTNOTE n: say "..."]` means show footnote n (below) as a small on-screen citation at that moment. The words in quotes are the spoken credit, which Matthew says aloud.', '', body.trim(), '');
  if (shows.length) L.push('## What to show on screen, in order', '', ...shows.map((x, i) => (i + 1) + '. ' + x), '');
  if (fns.length) L.push('## On-screen footnotes (show the text exactly as written)', '', ...fns.map((r, i) => (i + 1) + '. ' + r.onscreen), '');
  L.push('## Caption (for posting)', '', caption.trim(), '');
  return L.join('\n');
}
let lastScriptsStamp = '';
function exportEditor() {
  if (!EDITOR || EDITOR === 'off') return;
  try {
    const { scripts } = loadScripts(), st = loadState(), order = st.order || [];
    const sorted = scripts.slice().sort((a, b) => (order.indexOf(a.id) + 1 || 1e9) - (order.indexOf(b.id) + 1 || 1e9));
    const stageOf = s => { const it = st.items[s.id] || {}; return STATUSES.includes(it.status) ? it.status : s.status; };
    fs.mkdirSync(EDITOR, { recursive: true });
    const index = [], lists = {};
    ED_STAGES.forEach(g => {
      const dir = path.join(EDITOR, g.dir), mine = sorted.filter(s => (g.keys || [g.key]).includes(stageOf(s)));
      fs.mkdirSync(dir, { recursive: true });
      mine.forEach((s, i) => { writeIfChanged(path.join(dir, s.id + '.md'), videoDoc(s, st.items[s.id] || {}, i + 1)); index.push({ id: s.id, title: s.title, stage: g.key, file: g.dir + '/' + s.id + '.md' }); });
      lists[g.key] = mine;
      // a script that moved to another stage leaves this folder (files the editor added themselves are never touched)
      fs.readdirSync(dir).forEach(f => { const id = f.replace(/\.md$/, ''); if (f.endsWith('.md') && scripts.some(s => s.id === id) && !mine.some(s => s.id === id)) fs.unlinkSync(path.join(dir, f)); });
    });
    const R = [];
    R.push('# For the editor: Matthew\'s RoboNuggets videos', '');
    R.push('This folder holds the script for every video Matthew has filmed or is about to film. It updates itself: when Matthew marks a video as recorded, its script appears in **1 - READY TO EDIT**. You don\'t need to ask him for scripts.', '');
    R.push('## Who the videos are for', '');
    R.push('Matthew runs email and SMS retention for direct-to-consumer brands. The videos are for DTC founders who run paid ads and suspect their email is underperforming, and for other agency owners. Each video teaches one useful, practical thing. They should feel clear and expert, never like an agency brochure.', '');
    R.push('Most videos are in the **Guess Less** series: short reels of about 60 seconds, each one a deep dive into a single email campaign type. Every Guess Less reel ends with "comment SWIPE" for the Guess Less Swipe File, so make the keyword visible on screen at the end.', '');
    R.push('## How to use this folder', '');
    R.push('1. Work from **1 - READY TO EDIT**. One file per video, named by its video id. Name your project and exports with the same id, so footage and script stay matched.');
    R.push('2. Each file says, in this order: what the video is trying to say, the hook (the opening line), the full script word for word, what to show on screen and when, the on-screen footnotes, and the caption.');
    R.push('3. Matthew wrote three hooks for each video and may have filmed more than one. The file names the one he chose first, and lists the others in case a take uses one of those.');
    R.push('4. `[SHOW: ...]` cues are things to put on screen (usually a screen recording or an example email). `[FOOTNOTE n: say "..."]` cues mean show that footnote\'s text as a small citation on screen at that moment. The quoted words (author and book) are the spoken credit Matthew says aloud; the full citation with chapter and page only appears on screen.');
    R.push('5. If the footage says something different from the script, the footage wins. The script is a guide to what he meant.');
    R.push('6. Read **EDITING NOTES.md** for Matthew\'s style preferences.', '');
    R.push('**0 - COMING UP** is scripts he hasn\'t filmed yet, so you can see what\'s next. **2 - EDITED** and **3 - POSTED** are finished, kept for reference.', '');
    R.push('## What\'s in each folder now', '');
    ED_STAGES.forEach(g => { R.push('### ' + g.dir + ' (' + lists[g.key].length + ')', ''); R.push(...(lists[g.key].length ? lists[g.key].map(s => '- `' + s.id + '`: ' + s.title) : ['- (none)']), ''); });
    R.push('---', '', '_This file is rewritten automatically. Put notes for the editor in EDITING NOTES.md, which is never overwritten._', '');
    writeIfChanged(path.join(EDITOR, 'README.md'), R.join('\n'));
    writeIfChanged(path.join(EDITOR, 'videos.json'), JSON.stringify({ note: 'Machine-readable index of this folder. Open the file named in "file" for the full script.', videos: index }, null, 2));
    const notes = path.join(EDITOR, 'EDITING NOTES.md');
    if (!fs.existsSync(notes)) fs.writeFileSync(notes, '# Editing notes from Matthew\n\nStyle preferences for every video. This file is never overwritten, so add to it freely.\n\n- Format: 9:16 vertical, about 60 seconds.\n- Captions: \n- Pace and cuts: \n- B-roll and screen recordings: \n- Music and sound: \n- Things to avoid: no client brand names on screen unless Matthew says so.\n');
  } catch (e) { console.error(new Date().toISOString(), 'editor folder not updated:', e.message); }
}
function scriptsStamp() { try { const t = fs.statSync(SCRIPTS); return t.mtimeMs + ':' + t.size; } catch (e) { return ''; } }
function exportIfScriptsChanged() { const s = scriptsStamp(); if (s !== lastScriptsStamp) { lastScriptsStamp = s; exportEditor(); } }

// ---------- read aloud: Piper (open source, runs offline) in its own Python env at tts/.venv, voices in tts/voices ----------
const TTS = path.join(HERE, 'tts');
const TTS_PY = path.join(TTS, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const VOICES = path.join(TTS, 'voices'), TTS_CACHE = path.join(TTS, 'cache');
const ttsVoices = () => { try { return fs.readdirSync(VOICES).filter(f => f.endsWith('.onnx')).map(f => f.slice(0, -5)).sort(); } catch (e) { return []; } };
const ttsReady = () => fs.existsSync(TTS_PY) && ttsVoices().length > 0;
// what gets read: the words you say, without the on-screen cues (spoken() is in public/shared.mjs)
function speak(text, voice) {
  const key = crypto.createHash('sha1').update(voice + '\n' + text).digest('hex').slice(0, 16);
  const out = path.join(TTS_CACHE, key + '.wav');
  if (fs.existsSync(out)) return Promise.resolve(out);
  fs.mkdirSync(TTS_CACHE, { recursive: true });
  return new Promise((ok, bad) => {
    const p = spawn(TTS_PY, ['-m', 'piper', '-m', path.join(VOICES, voice + '.onnx'), '-f', out + '.tmp', '--sentence-silence', '0.25'], { windowsHide: true });
    let err = ''; p.stderr.on('data', d => { err += d; });
    p.on('error', bad);
    p.on('close', code => {
      if (code === 0 && fs.existsSync(out + '.tmp')) { fs.renameSync(out + '.tmp', out); ok(out); }
      else bad(new Error('Piper failed (' + code + '): ' + err.slice(-300)));
    });
    // one paragraph per line, so each gets its own breath
    p.stdin.end(text.split(/\n\s*\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') + '\n');
  });
}

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
const json = (res, obj, code = 200) => send(res, code, 'application/json', JSON.stringify(obj));
function readBody(req) {
  return new Promise((ok, bad) => { let s = ''; req.on('data', c => { s += c; if (s.length > 1e6) req.destroy(); }); req.on('end', () => ok(s)); req.on('error', bad); });
}
function sendFile(res, f) {
  let st; try { st = fs.statSync(f); } catch (e) { return send(res, 404, 'text/plain', 'not found'); }
  if (!st.isFile()) return send(res, 404, 'text/plain', 'not found');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Length': st.size });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
  // only this app's own pages may write (a page on another website cannot post to your localhost)
  const origin = req.headers.origin;
  if (req.method === 'POST' && origin && origin !== 'http://' + req.headers.host) return json(res, { ok: false, message: 'origin not allowed' }, 403);
  try {
    if (p === '/api/health') return json(res, { ok: true, port: PORT, data: DATA, scripts: loadScripts().scripts.length });
    if (p === '/api/data' && req.method === 'GET') { exportIfScriptsChanged(); const d = loadScripts(); return json(res, { scripts: d.scripts, problems: d.problems, state: loadState() }); }
    if (p === '/api/state' && req.method === 'POST') {
      const inp = JSON.parse(await readBody(req) || '{}'), cur = loadState();
      if (!inp.state || typeof inp.state !== 'object') return json(res, { ok: false, message: 'no state sent' }, 400);
      if (Number(inp.rev) !== Number(cur.rev)) return json(res, { ok: false, stale: true, rev: cur.rev, state: cur }, 409);
      const next = Object.assign(emptyState(), inp.state, { rev: cur.rev + 1, updated: new Date().toISOString() });
      saveState(next); exportEditor();
      return json(res, { ok: true, rev: next.rev });
    }
    if (p === '/api/state/patch' && req.method === 'POST') {
      // R1: apply only what changed onto what is on disk now, so a stage move from Benefic and a comment typed
      // here a second later both survive (the old whole-state save made the second one lose with a 409)
      const inp = JSON.parse(await readBody(req) || '{}');
      if (!Array.isArray(inp.ops)) return json(res, { ok: false, message: 'no ops sent' }, 400);
      const cur = loadState();
      if (inp.ops.length) {
        applyOps(cur, inp.ops.filter(o => Array.isArray(o.path) && !['rev', 'updated'].includes(String(o.path[0]))));
        cur.rev = (Number(cur.rev) || 0) + 1; cur.updated = new Date().toISOString();
        saveState(cur); exportEditor();
      }
      return json(res, { ok: true, rev: cur.rev, state: cur });
    }
    if (p === '/api/ids') {
      // read-only list for the Storyboards page's "Script" button (another port, so it may read this one route)
      res.setHeader('Access-Control-Allow-Origin', '*');
      return json(res, { ok: true, scripts: loadScripts().scripts.map(s => ({ id: s.id, title: s.title })) });
    }
    if (p.startsWith('/api/board/')) {
      const id = p.slice('/api/board/'.length).replace(/[^\w-]/g, '');
      const board = !!id && fs.existsSync(path.join(BOARDS, id, 'project.json'));
      return json(res, { ok: true, board, url: BOARDS_URL + '/#' + id });
    }
    if (p === '/shared.js') {
      const src = fs.readFileSync(path.join(PUBLIC, 'shared.mjs'), 'utf8').replace(/^export default RSShared;\s*$/m, 'window.RSShared = RSShared;');
      return send(res, 200, 'text/javascript; charset=utf-8', src);
    }
    if (p === '/api/tts/voices') return json(res, { ok: ttsReady(), voices: ttsVoices() });
    if (p === '/api/tts' && req.method === 'POST') {
      const inp = JSON.parse(await readBody(req) || '{}'), voices = ttsVoices();
      if (!ttsReady()) return json(res, { ok: false, message: 'Piper is not set up (see tts/README.md)' }, 501);
      const voice = voices.includes(inp.voice) ? inp.voice : voices[0], text = spoken(inp.text);
      if (!text) return json(res, { ok: false, message: 'nothing to read' }, 400);
      return sendFile(res, await speak(text, voice));
    }
    if (p === '/api/delete' && req.method === 'POST') {
      const id = String(JSON.parse(await readBody(req) || '{}').id || '');
      const raw = readJson(SCRIPTS, null);
      if (!raw || !Array.isArray(raw.scripts) || !raw.scripts.some(s => s && s.id === id)) return json(res, { ok: false, message: 'no script with that id' }, 404);
      const d = new Date(), pad = n => String(n).padStart(2, '0');
      const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
      const arch = path.join(DATA, 'archive'); fs.mkdirSync(arch, { recursive: true });
      fs.copyFileSync(SCRIPTS, path.join(arch, 'scripts-' + stamp + '-before-delete-' + id + '.json'));
      if (fs.existsSync(STATE)) fs.copyFileSync(STATE, path.join(arch, 'state-' + stamp + '-before-delete-' + id + '.json'));
      raw.scripts = raw.scripts.filter(s => !(s && s.id === id));
      fs.writeFileSync(SCRIPTS + '.tmp', JSON.stringify(raw, null, 2)); fs.renameSync(SCRIPTS + '.tmp', SCRIPTS);
      const cur = loadState(); delete cur.items[id]; cur.order = (cur.order || []).filter(x => x !== id); cur.rev += 1;
      saveState(cur);
      // put the idea back on the shortlist as an open line, so it is not lost
      const SL = path.join(DATA, 'shortlist.md');
      if (fs.existsSync(SL)) fs.writeFileSync(SL, fs.readFileSync(SL, 'utf8').split('\n').map(l => { const m = /^- \[x\] (.*?) \(written: ([\w-]+)\)\s*$/.exec(l); return m && m[2] === id ? '- [ ] ' + m[1] : l; }).join('\n'));
      return json(res, { ok: true, rev: cur.rev });
    }
    if (p === '/' || p === '/index.html') return sendFile(res, path.join(PUBLIC, 'index.html'));
    if (/^\/s\/[\w-]+\/?$/.test(p)) return sendFile(res, path.join(PUBLIC, 'script.html'));
    const f = path.normalize(path.join(PUBLIC, p));
    if (!f.startsWith(PUBLIC + path.sep)) return send(res, 404, 'text/plain', 'not found');
    return sendFile(res, f);
  } catch (e) {
    console.error(new Date().toISOString(), p, e);
    return json(res, { ok: false, message: String(e && e.message || e) }, 500);
  }
});
server.listen(PORT, '127.0.0.1', () => { console.log('RUBRIC Scripts on http://localhost:' + PORT + '  (data: ' + DATA + ')'); exportIfScriptsChanged(); });
