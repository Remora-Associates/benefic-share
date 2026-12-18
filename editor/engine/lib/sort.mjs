// M33 Sort: raw footage + mic recordings dropped in one place → transcribed → matched to the RUBRIC Scripts → split into
// one inbox job per script (named by the script id, script.txt written), and those scripts marked Recorded in RUBRIC Scripts.
//
//   benefic sort                       what is waiting in inbox/_drop and the sort sessions so far
//   benefic sort --new [--all]         a session from inbox/_drop (files already sorted are left out unless --all):
//                                      intake + transcript (fast) + match → projects/_sort-<stamp>/sort/sort.json, sort-report.md
//   benefic sort <session>             match again (after the scripts changed or picks were made)
//   benefic sort <session> --apply     split into jobs + script.txt + mark Recorded (only after the user's yes;
//                                      honours sort/picks.json from the Studio's Sort tab)
//
// Nothing in inbox/_drop is changed: the session's inbox holds hard links to the dropped files, and the new jobs hold new
// files cut from them (stream copy: no re-encode, so the export still works from camera-quality media).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FFMPEG, BeneficError, log, runOk, ensureDir, exists, readJSON, writeJSON, writeFileAtomic, fingerprint, fmtTime, checkJobName } from './util.mjs';
import { norm, FILLERS } from './detect.mjs';
import { timeMap } from './sync.mjs';
import { inboxDir, projectDir, loadProject, saveProject } from './project.mjs';

export const SORT_RULES = {
  win: 12,            // tokens either side when scoring a word
  minScore: 2.5,      // weighted trigram hits in the window to call a word for a script
  ratio: 1.6,         // the best script must beat the second by this
  minRun: 6,          // a shorter run between other scripts is noise
  fillGapSec: 90,     // unmatched talk between two runs of the same script joins them (retakes, "okay again")
  edgePauseSec: 1.2,  // a span grows over unmatched words at its edges until a pause this long…
  edgeGrowWords: 4,   // …and by at most this many words (a series intro, not the chatter before it)
  padSec: 1.5,        // picture kept either side of a span
  audioPadSec: 4,     // mic kept either side (more than the picture, so intake can sync the pieces)
  unmatchedMin: 15,   // unmatched words in a row worth listing
  okCoverage: 0.6,    // share of the script's lines found to count as complete
};

// tests point these elsewhere (never the real drop folder, ledger, job names or RUBRIC state)
const DROP = () => process.env.BENEFIC_SORT_DROP || path.join(ROOT, 'inbox', '_drop');
const LEDGER = () => process.env.BENEFIC_SORT_LEDGER || path.join(ROOT, 'projects', '_sort', 'ledger.json');
const JOB_PREFIX = () => process.env.BENEFIC_SORT_PREFIX || '';
const isSession = (job) => /^_sort-/.test(job);

// ---------- RUBRIC Scripts: engine/lib/rubric.mjs (M34) ----------
export { spoken, loadRubric, markRecorded } from './rubric.mjs';
import { loadRubric, markRecorded } from './rubric.mjs';

// ---------- matching ----------
const pre = (t) => String(t).replace(/(\d)%/g, '$1 percent').replace(/%/g, ' percent').replace(/\$(\d[\d,.]*)/g, '$1 dollars').replace(/(\d),(\d{3})/g, '$1$2').replace(/[–—]/g, ' ');
// number words → digits, so "fifty-six percent" (script) meets "56%" (Whisper) and "twelve-month" meets "12 months"
const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function digits(a) {
  const out = [];
  for (let i = 0; i < a.length; i++) {
    const t = a[i];
    if (TENS[t] != null) { const u = UNITS[a[i + 1]]; if (u != null && u > 0 && u < 10) { out.push(String(TENS[t] + u)); i++; } else out.push(String(TENS[t])); }
    else if (UNITS[t] != null && !(t === 'one' && out.length)) out.push(String(UNITS[t]));   // "one" mid-sentence is usually the pronoun
    else out.push(t.replace(/^(\d+)(s|th|st|nd|rd)$/, '$1').replace(/^(month|subscription|order|delivery|flow|line|word)s$/, '$1'));
  }
  return out;
}
export const toks = (text) => digits(pre(text).split(/\s+/).flatMap((w) => norm(w).replace(/'/g, '').split('-')).filter((t) => t && !FILLERS.has(t)));
const tri = (a, i) => `${a[i]} ${a[i + 1]} ${a[i + 2]}`;
function trigrams(text) { const a = toks(text), s = new Set(); for (let i = 0; i + 2 < a.length; i++) s.add(tri(a, i)); return s; }

/** words [{text,start,end}] of one recording → {labels per word, runs:[{script,w0,w1}], unmatched:[{w0,w1}]} */
export function matchWords(words, scripts, R = SORT_RULES) {
  // tokens, each pointing back at its word
  const T = [], tw = [];
  words.forEach((w, i) => { for (const t of toks(w.text)) { T.push(t); tw.push(i); } });
  const sets = scripts.map((s) => { const u = new Set(); for (const x of s.texts) for (const g of trigrams(x)) u.add(g); return u; });
  const df = new Map(); for (const S of sets) for (const g of S) df.set(g, (df.get(g) || 0) + 1);
  // hits[k] = [[scriptIndex, weight], …] for the trigram starting at token k (it counts for its three tokens)
  const hit = Array.from({ length: T.length }, () => []);
  for (let k = 0; k + 2 < T.length; k++) {
    const g = tri(T, k), d = df.get(g); if (!d) continue;
    sets.forEach((S, si) => { if (S.has(g)) for (let j = k; j <= k + 2; j++) hit[j].push([si, 1 / d]); });
  }
  // window score per token
  const lab = new Array(T.length).fill(-1);
  for (let k = 0; k < T.length; k++) {
    const sc = new Map();
    for (let j = Math.max(0, k - R.win); j <= Math.min(T.length - 1, k + R.win); j++) for (const [si, w] of hit[j]) sc.set(si, (sc.get(si) || 0) + w / 3);
    let b = -1, bv = 0, sv = 0;
    for (const [si, v] of sc) { if (v > bv) { sv = bv; bv = v; b = si; } else if (v > sv) sv = v; }
    if (b >= 0 && bv >= R.minScore && bv >= R.ratio * sv) lab[k] = b;
  }
  // tokens → words (a word takes its tokens' label; mixed → the first labelled)
  const wl = new Array(words.length).fill(-1);
  for (let k = 0; k < T.length; k++) if (wl[tw[k]] < 0 && lab[k] >= 0) wl[tw[k]] = lab[k];
  // runs
  const runsOf = () => {
    const out = []; let cur = null;
    for (let i = 0; i < words.length; i++) {
      const l = wl[i];
      if (cur && l === cur.s) { cur.w1 = i; continue; }
      if (cur) { out.push(cur); cur = null; }
      if (l >= 0) cur = { s: l, w0: i, w1: i };
    }
    if (cur) out.push(cur);
    return out;
  };
  // the window bleeds into the talk either side: a run starts and ends on words its script really has (grown back below up to a pause)
  const direct = words.map(() => new Set());
  for (let k = 0; k < T.length; k++) for (const [si] of hit[k]) direct[tw[k]].add(si);
  for (const r of runsOf()) {
    let a = r.w0, b = r.w1;
    while (a <= b && !direct[a].has(r.s)) wl[a++] = -1;
    while (b >= a && !direct[b].has(r.s)) wl[b--] = -1;
  }
  let runs = runsOf();
  // short runs between other scripts are noise
  const tokCount = (r) => { let n = 0; for (let i = r.w0; i <= r.w1; i++) n += toks(words[i].text).length; return n; };
  for (const r of runs) if (tokCount(r) < R.minRun) for (let i = r.w0; i <= r.w1; i++) wl[i] = -1;
  runs = runsOf();
  // a stretch sandwiched between two runs of one script, holding almost none of its own script, is that script's talk
  // (two scripts from the same book share their intro: "today we're looking at the Copywriter's Handbook")
  for (let k = 1; k + 1 < runs.length; k++) {
    const p = runs[k - 1], r = runs[k], n = runs[k + 1];
    if (p.s !== n.s || r.s === p.s || words[n.w0].start - words[p.w1].end > 3 * R.fillGapSec) continue;
    if (runs.some((x) => x !== r && x.s === r.s)) continue;
    if (coverage(scripts[r.s], words.slice(r.w0, r.w1 + 1)).body >= 0.15) continue;
    for (let i = r.w0; i <= r.w1; i++) wl[i] = p.s;
  }
  runs = runsOf();
  // join two runs of the same script when only unmatched talk lies between (retakes, asides)
  for (let k = 0; k + 1 < runs.length; k++) {
    const a = runs[k], b = runs[k + 1];
    if (a.s === b.s && words[b.w0].start - words[a.w1].end <= R.fillGapSec) { for (let i = a.w1 + 1; i < b.w0; i++) wl[i] = a.s; }
  }
  runs = runsOf();
  // grow each run over unmatched words at its edges, until a pause (the series intro, a first word the window missed)
  // (a word stranded at a run's edge by a long pause is a mistimed word: Whisper sometimes parks "A" seconds early)
  for (const r of runs) {
    while (r.w0 < r.w1 && words[r.w0 + 1].start - words[r.w0].end >= R.edgePauseSec) wl[r.w0++] = -1;
    while (r.w1 > r.w0 && words[r.w1].start - words[r.w1 - 1].end >= R.edgePauseSec) wl[r.w1--] = -1;
    for (let n = 0; n < R.edgeGrowWords && r.w0 > 0 && wl[r.w0 - 1] < 0 && words[r.w0].start - words[r.w0 - 1].end < R.edgePauseSec; n++) { r.w0--; wl[r.w0] = r.s; }
    for (let n = 0; n < R.edgeGrowWords && r.w1 < words.length - 1 && wl[r.w1 + 1] < 0 && words[r.w1 + 1].start - words[r.w1].end < R.edgePauseSec; n++) { r.w1++; wl[r.w1] = r.s; }
  }
  runs = runsOf();
  // unmatched stretches worth a look
  const unmatched = []; let u0 = null;
  for (let i = 0; i <= words.length; i++) {
    if (i < words.length && wl[i] < 0) { if (u0 == null) u0 = i; continue; }
    if (u0 != null) { const r = { w0: u0, w1: i - 1 }; if (tokCount(r) >= R.unmatchedMin) unmatched.push(r); u0 = null; }
  }
  return { runs: runs.map((r) => ({ script: scripts[r.s].id, w0: r.w0, w1: r.w1 })), unmatched };
}

/** How much of a script a set of words covers: body lines (trigrams) and each hook. */
export function coverage(script, words) {
  const said = new Set(); const a = toks(words.map((w) => w.text).join(' ')); for (let i = 0; i + 2 < a.length; i++) said.add(tri(a, i));
  const share = (text) => { const g = trigrams(text); if (!g.size) return 0; let n = 0; for (const x of g) if (said.has(x)) n++; return n / g.size; };
  const hooks = script.hooks.map((h) => ({ id: h.id, cov: +share(h.text).toFixed(2) })).sort((x, y) => y.cov - x.cov);
  return { body: +share(script.body).toFixed(2), hooks, hookUsed: hooks[0] && hooks[0].cov >= 0.5 ? hooks[0].id : null };
}

const LINE_STOP = new Set('the a an and or but of to in on at for with is are was were be been it its this that these those you your yours i my me we our they their them he she his her so just not no do does did have has had can could will would should there here what which who how than then as by from up out about into over one'.split(' '));
/** M34: each sentence of a script text with how much of it is in words (the edit's words): {text, cov} — for the Studio Script panel. */
export function scriptLines(text, words) {
  // half exact runs (trigrams), half content words: the user paraphrases ("response rate dropped by 56%" for
  // "Response to their mailings dropped fifty-six percent"), so trigrams alone call said lines missing
  const said = new Set(); const a = toks(words.map((w) => w.text).join(' ')); for (let i = 0; i + 2 < a.length; i++) said.add(tri(a, i));
  const bag = new Set(a.filter((w) => !LINE_STOP.has(w)));
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean).map((t) => {
    const g = trigrams(t); let n = 0; for (const x of g) if (said.has(x)) n++;
    const cw = [...new Set(toks(t).filter((w) => !LINE_STOP.has(w)))], u = cw.length ? cw.filter((w) => bag.has(w)).length / cw.length : 0;
    const tr = g.size ? n / g.size : u;
    const cov = +((tr + u) / 2).toFixed(2);
    return { text: t, cov, said: cov >= 0.35 };   // 0.35: paraphrased lines score ~0.4, skipped ones 0-0.25 (book-twelve-month-lease)
  });
}

// ---------- sessions ----------
const LINKABLE = /\.(mp4|mov|mxf|mts|m2ts|m4v|mkv|avi|wav|mp3|m4a|aac|flac|aif|aiff|ogg|opus|xml)$/i;

async function walkFiles(dir) {
  const out = [];
  if (!exists(dir)) return out;
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name.startsWith('~')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walkFiles(p)); else if (LINKABLE.test(e.name)) out.push(p);
  }
  return out;
}

export async function sortStatus() {
  const drop = DROP(); await ensureDir(drop);
  const ledger = (await readJSON(LEDGER())) || { files: {} };
  const files = [];
  for (const f of await walkFiles(drop)) {
    if (/\.xml$/i.test(f)) continue;
    const fp = await fingerprint(f);
    files.push({ file: path.relative(drop, f), size: (await fsp.stat(f)).size, sorted: ledger.files[fp] || null });
  }
  const sessions = [];
  for (const d of exists(path.join(ROOT, 'projects')) ? await fsp.readdir(path.join(ROOT, 'projects')) : []) {
    if (!isSession(d)) continue;
    const S = await readJSON(path.join(ROOT, 'projects', d, 'sort', 'sort.json'));
    sessions.push({ session: d, at: S?.at || null, applied: S?.applied?.at || null, found: S?.rows?.filter((r) => r.script).length || 0 });
  }
  return { drop, files, sessions };
}

/** A new session from inbox/_drop: link the new files in, intake, transcribe (fast), match. */
export async function sortNew({ all = false, name = null, model = 'large-v3-turbo' } = {}) {
  const drop = DROP(); await ensureDir(drop);
  const ledger = (await readJSON(LEDGER())) || { files: {} };
  const files = await walkFiles(drop);
  const media = [], skipped = [];
  for (const f of files) {
    if (/\.xml$/i.test(f)) continue;
    const fp = await fingerprint(f);
    if (ledger.files[fp] && !all) { skipped.push(`${path.relative(drop, f)} (sorted in ${ledger.files[fp].session})`); continue; }
    media.push({ f, fp });
  }
  if (!media.length) throw new BeneficError(`Nothing new in ${drop}`, skipped.length ? `${skipped.length} file(s) were sorted before (--all sorts them again).` : 'Drop the camera files and the Audacity WAVs there, then run benefic sort --new.');
  const d = new Date(), pad = (n) => String(n).padStart(2, '0');
  const session = checkJobName(name ? `_sort-${JOB_PREFIX()}${name}` : `_sort-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`);
  const sIn = inboxDir(session);
  if (exists(sIn)) throw new BeneficError(`${session} already exists`, 'Use benefic sort ' + session + ' to match it again, or give --name.');
  // camera files → raw/, sound files → audio/, keeping sub-folders; Sony XML sidecars go with their clip
  const kindOf = (f) => (/\.(wav|mp3|m4a|aac|flac|aif|aiff|ogg|opus)$/i.test(f) ? 'audio' : 'raw');
  for (const { f } of media) {
    const rel = path.relative(drop, f), dst = path.join(sIn, kindOf(f), rel.replace(/^(raw|audio|video|camera|mic|sound)[\\/]/i, ''));
    await ensureDir(path.dirname(dst));
    try { fs.linkSync(f, dst); } catch { await fsp.copyFile(f, dst); }
    const xml = f.replace(/\.[^.]+$/, 'M01.XML'), xdst = dst.replace(/\.[^.]+$/, 'M01.XML');
    if (exists(xml) && !exists(xdst)) { try { fs.linkSync(xml, xdst); } catch {} }
  }
  log(`▶ Sort session ${session}: ${media.length} file(s)${skipped.length ? `, ${skipped.length} sorted before (left out)` : ''}`);
  const p = await loadProject(session); p.sort = { created: new Date().toISOString(), files: media.map((m) => ({ file: path.relative(drop, m.f), fingerprint: m.fp })) }; await saveProject(p);
  const { intake } = await import('./intake.mjs');
  await intake(session, { sheets: false });
  const { transcribeJob } = await import('./stt.mjs');
  await transcribeJob(session, { model, language: 'en' });
  const r = await sortMatch(session, { model });
  return { ...r, skipped };
}

/** Every recording of the session as one timeline of words: each mic file, and each camera clip no mic covers. */
async function timelines(session, { model }) {
  const pDir = projectDir(session);
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const sync = (await readJSON(path.join(pDir, 'analysis', 'sync.json'))) || { clips: {} };
  if (!media) throw new BeneficError(`${session} has no intake`, `benefic intake ${session}`);
  const byId = new Map(media.assets.map((a) => [a.id, a]));
  const out = [];
  const micIds = new Set(Object.values(sync.clips).filter((s) => s.status === 'synced').map((s) => s.audio));
  for (const a of media.assets.filter((x) => x.role === 'audio' && x.probe.ok)) {
    let tr = await readJSON(path.join(pDir, 'analysis', 'transcripts', `${a.id}.json`));
    if (!tr) {   // a mic file no camera clip synced to (sound only): transcribe it here
      const { whisperx } = await import('./stt.mjs');
      log(`  ${a.id}: transcribing ${fmtTime(a.probe.duration)} (no camera clip matched it)…`);
      tr = await whisperx(path.join(pDir, a.outputs.wav), path.join(pDir, 'analysis', 'transcripts', `${a.id}.json`), { model, language: 'en', batch: 8, verbatim: true });
    }
    const clips = Object.entries(sync.clips).filter(([, s]) => s.status === 'synced' && s.audio === a.id).map(([id, s]) => ({ id, map: timeMap(s), dur: byId.get(id).probe.duration }));
    out.push({ id: a.id, kind: 'mic', asset: a, words: tr.words, clips, synced: micIds.has(a.id) });
  }
  for (const id of media.rawOrder) {
    const s = sync.clips[id]; if (s?.status === 'synced') continue;
    const a = byId.get(id), tr = await readJSON(path.join(pDir, 'analysis', 'transcripts', `${id}.json`));
    if (!tr) continue;
    out.push({ id, kind: 'camera', asset: a, words: tr.words, clips: [{ id, map: { a: 0, b: 1 }, dur: a.probe.duration }] });
  }
  return { pDir, media, byId, list: out };
}

/** Match the session's recordings to the scripts → sort/sort.json + sort-report.md. */
export async function sortMatch(session, { model = 'large-v3-turbo' } = {}) {
  checkJobName(session);
  if (!isSession(session)) throw new BeneficError(`${session} is not a sort session`, 'Sessions are named _sort-…; see benefic sort.');
  const scripts = await loadRubric();
  const T = await timelines(session, { model });
  const picks = (await readJSON(path.join(T.pDir, 'sort', 'picks.json'))) || { rows: {} };
  const rows = []; let n = 0;
  for (const tl of T.list) {
    const m = matchWords(tl.words, scripts);
    const span = (w0, w1) => ({ t0: +tl.words[w0].start.toFixed(2), t1: +tl.words[w1].end.toFixed(2) });
    const excerpt = (w0, w1) => { const ws = tl.words.slice(w0, w1 + 1).map((w) => w.text); return ws.length > 34 ? `${ws.slice(0, 24).join(' ')} … ${ws.slice(-8).join(' ')}` : ws.join(' '); };
    const items = [...m.runs.map((r) => ({ ...r, kind: 'script' })), ...m.unmatched.map((u) => ({ ...u, kind: 'unmatched', script: null }))].sort((a, b) => a.w0 - b.w0);
    for (const r of items) {
      const id = `R${String(++n).padStart(2, '0')}`;
      const S = r.script ? scripts.find((s) => s.id === r.script) : null;
      const cov = S ? coverage(S, tl.words.slice(r.w0, r.w1 + 1)) : null;
      const where = tl.clips.filter((c) => { const { t0, t1 } = span(r.w0, r.w1); const c0 = (t0 - c.map.a) / c.map.b, c1 = (t1 - c.map.a) / c.map.b; return c1 > 0 && c0 < c.dur; }).map((c) => c.id);
      rows.push({ id, timeline: tl.id, kind: tl.kind, ...span(r.w0, r.w1), words: [r.w0, r.w1], script: r.script, auto: r.script, title: S?.title || null, status: S?.status || null,
        coverage: cov?.body ?? null, hooks: cov?.hooks || [], hookUsed: cov?.hookUsed || null, clips: where, text: excerpt(r.w0, r.w1) });
    }
  }
  // the user's picks from the Studio (reassign / leave out) win over the automatic match
  for (const r of rows) { const p = picks.rows?.[`${r.timeline}@${r.t0}`]; if (!p) continue; if (p.script !== undefined) { r.script = p.script || null; const S = scripts.find((s) => s.id === r.script); r.title = S?.title || null; r.status = S?.status || null; if (S) Object.assign(r, (({ body, hooks, hookUsed }) => ({ coverage: body, hooks, hookUsed }))(coverage(S, T.list.find((t) => t.id === r.timeline).words.slice(r.words[0], r.words[1] + 1)))); } r.include = p.include !== false; }
  for (const r of rows) if (r.include == null) r.include = !!r.script;
  // per script: every place it was found, how complete, flags
  const byScript = new Map();
  for (const r of rows.filter((x) => x.script && x.include)) (byScript.get(r.script) || byScript.set(r.script, []).get(r.script)).push(r);
  const found = [...byScript].map(([id, rs]) => {
    const S = scripts.find((s) => s.id === id);
    const all = rs.flatMap((r) => T.list.find((t) => t.id === r.timeline).words.slice(r.words[0], r.words[1] + 1));
    const cov = coverage(S, all), flags = [];
    if (cov.body < SORT_RULES.okCoverage) flags.push(`partial: only ${Math.round(cov.body * 100)} % of the script's lines found`);
    if (S.status !== 'torecord') flags.push(`this script is "${S.status}" in RUBRIC Scripts, not To record`);
    if (rs.length > 1) flags.push(`found in ${rs.length} places (${rs.map((r) => r.id).join(', ')}): all go into one job, the cut keeps the last clean take`);
    if (!cov.hookUsed) flags.push('none of its hooks was found: check the opening');
    return { script: id, title: S.title, status: S.status, rows: rs.map((r) => r.id), coverage: cov.body, hookUsed: cov.hookUsed, pickedHook: S.hook, flags };
  });
  const toRecord = scripts.filter((s) => s.status === 'torecord');
  const missing = toRecord.filter((s) => !byScript.has(s.id)).map((s) => ({ script: s.id, title: s.title }));
  const S0 = (await readJSON(path.join(T.pDir, 'sort', 'sort.json'))) || {};
  const out = { session, at: new Date().toISOString(), rules: SORT_RULES, rows, found, missing, applied: S0.applied || null,
    scripts: scripts.map((s) => ({ id: s.id, title: s.title, status: s.status })) };
  await writeJSON(path.join(T.pDir, 'sort', 'sort.json'), out);
  await writeFileAtomic(path.join(T.pDir, 'sort-report.md'), sortReport(out));
  log(`✔ Sort ${session}: ${found.length} script(s) found, ${rows.filter((r) => !r.script).length} unmatched stretch(es), ${missing.length} To-record script(s) not found → sort-report.md`);
  return { session, found, missing, unmatched: rows.filter((r) => !r.script).length, report: path.join(T.pDir, 'sort-report.md') };
}

function sortReport(o) {
  const L = [`# Sort: ${o.session}`, '', `Matched ${o.at.slice(0, 16).replace('T', ' ')}. ${o.applied ? `**Applied ${o.applied.at.slice(0, 16).replace('T', ' ')}**: ${o.applied.jobs.map((j) => j.job).join(', ')}` : 'Not applied yet: review, then `benefic sort ' + o.session + ' --apply` (or the Studio Sort tab).'}`, ''];
  L.push('## Scripts found', '');
  if (!o.found.length) L.push('_None._', '');
  for (const f of o.found) {
    L.push(`### ${f.title} (\`${f.script}\`)`, '', `- Complete: **${Math.round(f.coverage * 100)} %** of the script's lines · hook said: ${f.hookUsed || 'none found'}${f.hookUsed && f.hookUsed !== f.pickedHook ? ` (RUBRIC's pick is ${f.pickedHook})` : ''}`);
    for (const id of f.rows) { const r = o.rows.find((x) => x.id === id); L.push(`- ${r.id}: ${r.timeline} ${fmtTime(r.t0)}–${fmtTime(r.t1)} (${Math.round(r.t1 - r.t0)} s)${r.clips.length ? `, camera ${r.clips.join(', ')}` : ', sound only'}: “${r.text}”`); }
    for (const x of f.flags) L.push(`- CHECK ${x}`);
    L.push('');
  }
  const un = o.rows.filter((r) => !r.script);
  if (un.length) { L.push('## Talk that matched no script', '', 'Chatter, or a script that is not in RUBRIC Scripts. Assign it in the Studio Sort tab if it belongs to one.', ''); for (const r of un) L.push(`- ${r.id}: ${r.timeline} ${fmtTime(r.t0)}–${fmtTime(r.t1)}: “${r.text}”`); L.push(''); }
  const off = o.rows.filter((r) => r.script && !r.include);
  if (off.length) { L.push('## Left out by you', '', ...off.map((r) => `- ${r.id}: ${r.title}`), ''); }
  if (o.missing.length) L.push('## To record, but not found in this recording', '', ...o.missing.map((m) => `- ${m.title} (\`${m.script}\`)`), '');
  return L.join('\n') + '\n';
}

// ---------- apply ----------
async function cutPiece(src, dst, t0, t1, isVideo) {
  await ensureDir(path.dirname(dst));
  const d = Math.max(0.5, t1 - t0);
  const args = ['-v', 'error', '-nostdin', '-y', '-ss', t0.toFixed(3), '-i', src, '-t', d.toFixed(3)];
  if (isVideo) args.push('-map', '0:v:0', '-map', '0:a?', '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-map_metadata', '0');
  else args.push('-map', '0:a:0', ...(/\.wav$/i.test(src) ? ['-c', 'copy'] : ['-c:a', 'pcm_s24le']));
  args.push(dst);
  await runOk(FFMPEG, args, `cut ${path.basename(dst)}`);
}

function scriptTxt(S, hookId, session) {
  const hook = S.hooks.find((h) => h.id === hookId) || S.hooks.find((h) => h.id === S.hook) || S.hooks[0];
  const lines = [`# ${S.title} (${S.id}), from RUBRIC Scripts, version ${S.version.toUpperCase()}. Sorted by benefic sort (${session}).`,
    '# Lines starting with # are not part of the script (the cut ignores them).',
    ...S.hooks.filter((h) => h !== hook).map((h) => `# other hook (${h.id}): ${h.text}`), ''];
  if (hook) lines.push(hook.text);
  for (const para of S.body.split(/\n\s*\n|\n/)) if (para.trim()) lines.push(para.trim());
  return lines.join('\n') + '\n';
}

export async function sortApply(session, { only = null, prep = false, noMark = false, keepDrop = false } = {}) {
  checkJobName(session);
  const pDir = projectDir(session);
  const O = await readJSON(path.join(pDir, 'sort', 'sort.json'));
  if (!O) throw new BeneficError(`${session} has not been matched`, `benefic sort ${session}`);
  if (O.applied) throw new BeneficError(`${session} was applied already (${O.applied.jobs.map((j) => j.job).join(', ')})`, 'Each job exists; nothing to do. A new recording needs a new session.');
  const scripts = await loadRubric();
  const T = await timelines(session, { model: 'large-v3-turbo' });
  const want = only ? new Set(String(only).split(',').map((s) => s.trim())) : null;
  const groups = O.found.filter((f) => !want || want.has(f.script));
  if (!groups.length) throw new BeneficError('No scripts to apply', 'See sort-report.md (or the Studio Sort tab).');
  const jobs = [];
  for (const f of groups) {
    const S = scripts.find((s) => s.id === f.script);
    const base = JOB_PREFIX() + S.id; let job = base, k = 1;
    while (exists(inboxDir(job)) || exists(projectDir(job))) job = `${base}-take${++k}`;   // never add to an existing job: inbox is read-only
    const jIn = inboxDir(job), made = [];
    // neighbouring stretches of this script on one recording become ONE piece (no overlapping copies of the same takes),
    // unless another script's stretch lies between them
    const pieces = [];
    for (const r of f.rows.map((rid) => O.rows.find((x) => x.id === rid)).sort((a, b) => (a.timeline === b.timeline ? a.t0 - b.t0 : a.timeline < b.timeline ? -1 : 1))) {
      const last = pieces[pieces.length - 1];
      const between = last && O.rows.some((x) => x.timeline === r.timeline && x.script && x.include && x.script !== S.id && x.t0 >= last.t1 && x.t1 <= r.t0);
      if (last && last.timeline === r.timeline && !between && r.t0 - last.t1 <= 3 * SORT_RULES.fillGapSec) last.t1 = Math.max(last.t1, r.t1);
      else pieces.push({ ...r });
    }
    let part = 0;
    for (const r of pieces) {
      const tl = T.list.find((t) => t.id === r.timeline); part++;
      const sfx = `${S.id}${pieces.length > 1 ? `-p${part}` : ''}`;
      if (tl.kind === 'mic') {
        const a = tl.asset, t0 = Math.max(0, r.t0 - SORT_RULES.audioPadSec), t1 = Math.min(a.probe.duration, r.t1 + SORT_RULES.audioPadSec);
        const dst = path.join(jIn, 'audio', `${path.parse(a.name).name}-${sfx}.wav`);
        await cutPiece(a.path, dst, t0, t1, false); made.push(path.relative(jIn, dst));
      }
      for (const c of tl.clips) {
        const cA = T.byId.get(c.id), c0 = Math.max(0, (r.t0 - SORT_RULES.padSec - c.map.a) / c.map.b), c1 = Math.min(c.dur, (r.t1 + SORT_RULES.padSec - c.map.a) / c.map.b);
        if (c1 - c0 < 2) continue;
        const dst = path.join(jIn, 'raw', `${path.parse(cA.name).name}-${sfx}${path.extname(cA.name)}`);
        await cutPiece(cA.path, dst, c0, c1, true); made.push(path.relative(jIn, dst));
      }
    }
    await writeFileAtomic(path.join(jIn, 'script.txt'), scriptTxt(S, f.hookUsed, session));
    for (const d of ['broll', 'music']) await ensureDir(path.join(jIn, d));
    const p = await loadProject(job);
    p.script = { id: S.id, title: S.title, keyword: S.keyword, version: S.version, hook: f.hookUsed || S.hook, from: 'rubric-scripts', session, coverage: f.coverage };
    await saveProject(p);
    jobs.push({ job, script: S.id, title: S.title, files: made, coverage: f.coverage });
    log(`  ${S.id} → inbox\\${job}: ${made.length} file(s) + script.txt`);
  }
  const mark = noMark ? { via: 'skipped', ids: [] } : await markRecorded(jobs.map((j) => j.script));
  // the ledger: these dropped files are sorted (a later --new leaves them out)
  const sp = await loadProject(session), ledger = (await readJSON(LEDGER())) || { files: {} };
  for (const x of sp.sort?.files || []) ledger.files[x.fingerprint] = { file: x.file, session, at: new Date().toISOString() };
  await writeJSON(LEDGER(), ledger);
  O.applied = { at: new Date().toISOString(), jobs: jobs.map(({ job, script }) => ({ job, script })), marked: mark };
  await writeJSON(path.join(pDir, 'sort', 'sort.json'), O);
  await writeFileAtomic(path.join(pDir, 'sort-report.md'), sortReport(O));
  if (prep) { const { spawn } = await import('node:child_process'); for (const j of jobs) spawn(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'prep', j.job], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); }
  const tidy = keepDrop ? null : await sortTidy({ only: session });
  return { session, jobs, marked: mark, tidy };
}

// ---------- tidy (2026-12-14, the user's rule) ----------
// inbox/_drop holds only raw files nobody has started on. Once a session is applied, each dropped file (with its sidecars:
// Sony M01.XML / .modd, the Audacity .aup3 project) MOVES out of _drop to where its work lives:
//   inbox/_sorted/<job>/            when it fed one job
//   inbox/_sorted/<session>/        when it fed several (one long take), with WHERE.txt naming the jobs
// Not into inbox/<job>/ itself: intake scans every sub-folder there and would take the original for a new clip.
// Moving is a rename on the same drive: the session's hard links and the jobs' pieces are untouched, nothing is copied.
const SORTED = () => process.env.BENEFIC_SORT_SORTED || path.join(ROOT, 'inbox', '_sorted');
const SIDE = (f) => { const dir = path.dirname(f), stem = path.parse(f).name, base = path.basename(f);
  return [`${stem}M01.XML`, `${stem}M01.xml`, `${base}.modd`, `${stem}.aup3`, `${stem}.aup3-wal`, `${stem}.aup3-shm`, `${stem}.aup`].map((n) => path.join(dir, n)); };

export async function sortTidy({ only = null, dryRun = false } = {}) {
  const drop = DROP(), ledger = (await readJSON(LEDGER())) || { files: {} };
  const moves = [], left = [], claimed = new Set();
  const sessCache = new Map();
  const sessInfo = async (s) => {
    if (sessCache.has(s)) return sessCache.get(s);
    const pDir = projectDir(s), O = await readJSON(path.join(pDir, 'sort', 'sort.json')), media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
    const v = O?.applied && media ? { O, media } : null; sessCache.set(s, v); return v;
  };
  for (const f of await walkFiles(drop)) {
    if (/\.xml$/i.test(f)) continue;
    const L = ledger.files[await fingerprint(f)]; if (!L) continue;          // not sorted yet: stays
    if (only && L.session !== only) continue;
    const I = await sessInfo(L.session); if (!I) { left.push(`${path.relative(drop, f)} (session ${L.session} not applied)`); continue; }
    const rel = path.relative(drop, f).toLowerCase();
    const asset = I.media.assets.find((a) => String(a.rel || '').toLowerCase().replace(/^(raw|audio)[\\/]/, '') === rel) || I.media.assets.find((a) => a.name.toLowerCase() === path.basename(rel));
    const jobOf = new Map(I.O.applied.jobs.map((j) => [j.script, j.job]));
    const jobs = asset ? [...new Set(I.O.rows.filter((r) => r.script && r.include !== false && (r.timeline === asset.id || (r.clips || []).includes(asset.id))).map((r) => jobOf.get(r.script)).filter(Boolean))] : [];
    const dest = path.join(SORTED(), jobs.length === 1 ? jobs[0] : L.session);
    for (const src of [f, ...SIDE(f)]) {
      if (src !== f && !exists(src)) continue;
      if (claimed.has(src.toLowerCase())) continue; claimed.add(src.toLowerCase());   // a .aup3 shared by the MP4 and WAV of one name
      const to = path.join(dest, path.basename(src));
      if (exists(to)) { left.push(`${path.relative(drop, src)} (${path.relative(ROOT, to)} exists)`); continue; }
      moves.push({ from: path.relative(drop, src), to: path.relative(ROOT, to), jobs, session: L.session });
      if (!dryRun) { await ensureDir(dest); await fsp.rename(src, to); }
    }
    if (!dryRun && jobs.length !== 1) await fsp.appendFile(path.join(dest, 'WHERE.txt'), `${path.basename(f)} (sorted ${L.session}) fed: ${jobs.join(', ') || 'no job'}\n`);
    L.movedTo = path.relative(ROOT, path.join(dest, path.basename(f)));
  }
  if (!dryRun && moves.length) {
    await writeJSON(LEDGER(), ledger);
    // empty card-date folders left behind go too (only if truly empty)
    for (const e of await fsp.readdir(drop, { withFileTypes: true })) if (e.isDirectory()) { const p = path.join(drop, e.name); if (!(await fsp.readdir(p)).length) await fsp.rmdir(p); }
  }
  return { moves, left, dryRun };
}
