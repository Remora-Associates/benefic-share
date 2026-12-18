import { createGrader, renderGradeTab } from './grade.js';
import { createSound, renderSoundTab } from './sound.js';
import { renderClipsTab } from './clips.js';
import { renderSortTab } from './sort.js';
import { initGuide, renderGuide } from './guide.js';
import { toast as uiToast, icon, setIcon, popover, decorate, esc } from './ui.js';
// Benefic Studio UI: the review page (M21: VideoHub's editor layout; the shell in shell.js routes here). No framework, no build step.
// The edit is a list of segments in play order: { clip, in, out, why } in SOURCE seconds. Cut time comes from adding them up.
// "Live edit" plays those segments straight from the proxies (two video elements taking turns) with the mic sound;
// "Rendered" plays conform/cut.mp4. Edits (drag an edge, split, remove) stay local until "Apply & render".
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const S = {
  job: null, B: null, segs: [], base: '[]', undo: [], sel: -1, T: 0, playing: false, mode: 'live', rate: 1,
  gfxOn: true, gfxKey: '', gradeOn: true, gradeKey: '', soundOn: true, resyncAt: 0,
  fps: 25, zoom: 40, scroll: 0, peaks: {}, film: {}, marks: { in: null, out: null }, safe: false,
  note: null, drag: null, live: { active: null, other: null, k: -1 }, toastTimer: null,
  // M21
  tool: 'note', color: '#ff4d4d', width: 2, cmp: 'off', wipeX: 0.5, follow: true, loop: false, muted: false, shuttle: 0, hoverX: null,
  collapsed: {}, active: false, laneTops: null,
};
try { S.collapsed = JSON.parse(localStorage.getItem('ms-tl-rows') || '{}'); S.follow = localStorage.getItem('ms-tl-follow') !== '0'; const st = JSON.parse(localStorage.getItem('ms-draw') || '{}'); if (st.color) S.color = st.color; if (st.width) S.width = st.width; } catch {}
let H = { claudeState: () => {}, onBundle: () => {}, fits: () => {} };   // the shell's hooks (init)
const vA = $('#vA'), vB = $('#vB'), vR = $('#vR');
const screen = $('#screen'), overlay = $('#overlay'), tl = $('#tl');
const api = async (method, p, body) => {
  const r = await fetch(p, { method, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
const media = (rel) => `/media/${encodeURIComponent(S.job)}/${rel.split('/').map(encodeURIComponent).join('/')}`;

// ---------- time helpers ----------
const starts = () => { const a = []; let t = 0; for (const s of S.segs) { a.push(t); t += s.out - s.in; } a.push(t); return a; };
const total = () => S.segs.reduce((a, s) => a + s.out - s.in, 0);
function segAt(T) { const st = starts(); for (let k = 0; k < S.segs.length; k++) if (T < st[k + 1] - 1e-6) return k; return S.segs.length - 1; }
const snap = (t) => Math.round(t * S.fps) / S.fps;
function tc(T) {
  const f = Math.max(0, Math.round(T * S.fps)), fps = Math.round(S.fps);
  const fr = f % fps, s = Math.floor(f / fps);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, fr].map((x) => String(x).padStart(2, '0')).join(':');
}
/** VideoHub's timecode: m:ss.cc · frame N */
function tcv(T) { const t = Math.max(0, T); return `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')} · frame ${Math.round(t * S.fps)}`; }
/** Typed times (VideoHub transport.js forms): 1:23.45 · 1:02:03.5 · 83.4 · f1234 / #1234 · +2 · -0.5 · +10f / -3f. null = not a time. */
function parseTime(str, now) {
  const s = String(str).trim().replace(',', '.'); let m;
  if ((m = /^([+-])\s*(\d+(?:\.\d+)?)\s*(f?)$/i.exec(s))) { const v = Number(m[2]) / (m[3] ? S.fps : 1); return now + (m[1] === '-' ? -v : v); }
  if ((m = /^[f#](\d+)$/i.exec(s))) return Number(m[1]) / S.fps;
  if ((m = /^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(s))) return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]);
  if ((m = /^\d+(?:\.\d+)?$/.exec(s))) return Number(s);
  return null;
}
function showTime() { $('#tc').textContent = tcv(S.T); }
const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const dirty = () => JSON.stringify(S.segs.map(({ clip, in: i, out }) => [clip, +i.toFixed(3), +out.toFixed(3)])) !== S.base;

const toast = (msg, action) => uiToast(msg, action, { err: /^(could not|error|failed)/i.test(String(msg)) });

// ---------- loading (the shell calls enterReview when the route is #/review/<job>) ----------
async function loadJobs() {
  const jobs = await api('GET', '/api/jobs');
  const sel = $('#jobSel'); sel.innerHTML = '';
  for (const j of jobs) { const o = document.createElement('option'); o.value = j.job; o.textContent = `${j.job}${j.cut !== 'todo' ? `  ·  cut ${j.cut}` : ''}`; sel.append(o); }
  sel.onchange = () => { location.hash = `#/review/${encodeURIComponent(sel.value)}`; };
  return jobs;
}
export function init(hooks) { H = { ...H, ...hooks }; requestAnimationFrame(tick); }
export async function enterReview(job) {
  S.active = true;
  if (!$('#jobSel').options.length) await loadJobs().catch(() => []);
  if (![...$('#jobSel').options].some((o) => o.value === job)) await loadJobs().catch(() => []);
  $('#jobSel').value = job;
  if (S.job !== job || !S.B) { try { await openJob(job); } catch (e) { $('#empty').hidden = false; $('#empty').textContent = `Could not load "${job}": ${e.message}`; } }
  else layout();
}
export function leaveReview() { S.active = false; pauseAll(); }
export const bundle = () => S.B;
export const answerAsk = (id, label, text) => answer(id, label, text);
let es = null, openSeq = 0;
/** 2026-12-13: the page's one event stream (shell.js), filtered to this job; a plain EventSource only if the shell isn't there. */
function jobStream(job) {
  if (!window.__studioEvents) return new EventSource(`/api/events?job=${encodeURIComponent(job)}`);
  const L = {}; const sub = window.__studioEvents.open(job, (t, e) => (L[t] || []).forEach((f) => f(e)));
  return { addEventListener: (t, f) => (L[t] ||= []).push(f), close: () => sub.close() };
}
async function openJob(job, keepT = false) {
  const first = S.openedJob !== job;   // BE1 #34: "first" = this job's first finished open (an open cut short by a newer one doesn't count)
  S.job = job;
  const seq = ++openSeq, stale = () => seq !== openSeq;   // BE1 #34: a later openJob (another video picked) wins; this one stops
  const asked = Date.now();
  const B = await api('GET', `/api/job/${encodeURIComponent(job)}`);
  if (stale()) return;
  if (S.notesAt > asked && S.B?.notes) B.notes = S.B.notes; else S.notesAt = asked;   // a newer notes refresh wins over this bundle
  S.B = B; S.brollDrag = null;   // a slid B-roll now shows from the new spec
  const tlj = B.timeline;
  if (tlj) {
    const [n, d] = tlj.fps.split('/').map(Number); S.fps = n / (d || 1);
    S.segs = tlj.tracks.V1.map((v) => ({ clip: v.clip, in: v.srcInSec ?? v.srcIn / S.fps, out: v.srcOutSec ?? v.srcOut / S.fps, why: v.why || '', words: v.words, ...(v.reframe ? { rf: v.reframe, rfIn: v.srcInSec ?? v.srcIn / S.fps } : {}) }));
  } else S.segs = [];
  S.base = JSON.stringify(S.segs.map(({ clip, in: i, out }) => [clip, +i.toFixed(3), +out.toFixed(3)]));
  S.undo = []; S.sel = -1;
  if (!keepT) S.T = 0; S.T = Math.min(S.T, Math.max(0, total() - 1 / S.fps));
  // assets: peaks + filmstrips (once per clip)
  await Promise.all(Object.values(B.clips).map(async (c) => {
    if (c.peaks && !S.peaks[job + c.id]) {
      try {
        const p = await (await fetch(media(c.peaks))).json(); const data = Uint8Array.from(p.data);
        const sorted = Uint8Array.from(data).sort(); const top = sorted[Math.floor(sorted.length * 0.995)] || 99;   // scale to the clip's own loud parts
        S.peaks[job + c.id] = { rate: p.rate, data, gain: Math.min(4, 90 / Math.max(10, top)) };
      } catch {}
    }
    if (c.filmstrip && !S.film[job + c.id]) { const img = new Image(); img.src = media(c.filmstrip.file); S.film[job + c.id] = img; img.onload = drawTL; }
  }));
  if (stale()) return;
  S.openedJob = job;
  if (first) {
    if (es) es.close();
    es = jobStream(job);
    es.addEventListener('version', (e) => { const d = JSON.parse(e.data); onVersion(d); });
    es.addEventListener('notes', () => refreshNotes());
    es.addEventListener('listening', (e) => setClaude(JSON.parse(e.data).on));
    es.addEventListener('render', (e) => onRender(JSON.parse(e.data)));
    es.addEventListener('ask', (e) => {   // BE1 #30: "answered" arrives as {job} (no question): hide it, and the pill/drawer forget it too
      const d = JSON.parse(e.data), q = d?.question && Array.isArray(d.options) ? d : null;
      if (S.B) S.B.ask = q;
      showAsk(q); setClaude(S.listening);
    });
    S.zoom = 0; S.scroll = 0;
  }
  vR.src = B.cut ? `${media(B.cut.file)}?v=${Math.round(B.cut.mtime)}` : '';
  S.live = { active: null, other: null, k: -1 }; vA.dataset.clip = ''; vB.dataset.clip = '';
  if (!B.cut && S.mode === 'rendered') S.mode = 'live';
  const resumeTour = !!(S.tour && S.tourEnd != null && S.playing);   // M10: a reload mid-tour (a render finished) keeps playing the fix
  setClaude(B.listening);
  if (B.ask) showAsk(B.ask);
  if (B.render?.running || B.render?.queued) onRender(B.render);
  loadGfx(); await loadGrade(); await loadSound(); if (stale()) return; loadClips(); loadSort(first);
  renderTop(); renderScript(); renderNotes(); renderPlan(); renderChecks(); updateEditBar(); setMode(S.mode);
  renderGuide(job, { keepStep: !first });   // M29
  if (!S.zoom) fitZoom();
  layout(); seek(S.T);
  if (resumeTour) { S.tourEnd = S.tourEnd ?? null; play(); }
  H.onBundle(S.B); H.fits();
}
async function onVersion(d) {
  if (d.by === 'approve') { await openJob(S.job, true); return; }
  if (dirty()) { toast('A new version of the cut is ready.', { label: 'Load it (drops your unsaved edits)', run: () => openJob(S.job, true) }); return; }
  await openJob(S.job, true);
  toast(d.message ? `Claude: ${d.message}` : `Version ${S.B.version} loaded.`);
}
function onRender(r) {
  const el = $('#renderLine'), btn = $('#applyBtn');
  if (r.running || r.queued) {   // M21: the queue: "Render queued #2" → "Rendering 41 % · 1:12" (VideoHub render button)
    el.textContent = r.queued ? `⏳ queued #${r.position || 1} (another video is rendering)` : `⏳ ${r.line}`;
    btn.disabled = true; btn.lastChild.textContent = r.queued ? ' Render queued' : ` Rendering${r.pct != null ? ` ${Math.round(r.pct)} %` : '…'}`;
    return;
  }
  btn.lastChild.textContent = ' Apply & render';
  if (S.baseBefore != null) { if (!r.ok) S.base = S.baseBefore; S.baseBefore = null; }   // BE1 #33
  el.textContent = r.state === 'cancelled' ? '✖ render stopped' : r.ok ? `✔ rendered${r.result?.verify ? ` · verify ${r.result.verify.pass ? 'PASS' : 'needs a look'}` : ''}` : `✖ ${r.result?.error || 'render failed'}`;
  if (r.ok) uiToast(`${S.job}: render finished.`, null, { ms: 15000 });
  updateEditBar();
}
const setClaude = (on) => { S.listening = !!on; H.claudeState(on, S.B?.ask); };
async function refreshNotes() { const asked = Date.now(); const n = await api('GET', `/api/job/${encodeURIComponent(S.job)}/notes`); if (asked >= (S.notesAt || 0)) { S.notesAt = asked; S.B.notes = n; } renderNotes(); drawTL(); }

// ---------- top bar, side panels ----------
function renderTop() {
  const st = $('#stages'); st.innerHTML = '';
  const latestDone = [...S.B.stages].reverse().find((s) => s.status === 'done')?.key;
  const ico = { todo: 'dot', running: 'spin', done: 'dot', approved: 'check', stale: 'warn', failed: 'x', skipped: 'chevr' };
  // one "Stages" button with a drop-down of every stage (the row of pills used to run off the right edge)
  const all = S.B.stages, finished = all.filter((s) => ['approved', 'skipped'].includes(s.status)).length;
  const worst = all.find((s) => s.status === 'failed') || all.find((s) => s.status === 'stale') || all.find((s) => s.status === 'running');
  const sb = document.createElement('button'); sb.id = 'stagesBtn'; sb.className = `pill ${worst ? worst.status : finished === all.length ? 'approved' : 'todo'}`;
  sb.title = 'Every stage and its progress (click)';
  sb.append(icon(worst ? ico[worst.status] : 'check'), `Stages ${finished}/${all.length}`, icon('chev'));
  const list = (p) => {
    p.classList.add('stage-pop');
    const h = document.createElement('div'); h.className = 'sp-head'; h.textContent = `Stages · ${finished} of ${all.length} approved`; p.append(h);
    for (const s of all) {
      const r = document.createElement('div'); r.className = `sp-row ${s.status}`;
      const pill = document.createElement('span'); pill.className = `pill ${s.status}`; pill.append(icon(ico[s.status] || 'dot'), s.status);
      const name = document.createElement('span'); name.className = 'sp-name'; name.textContent = s.label || s.key;
      if (s.note) { const n = document.createElement('small'); n.textContent = s.note; name.append(n); }
      r.append(name, pill);
      if (s.status === 'done' && s.key === latestDone) { const b = document.createElement('button'); b.textContent = 'Approve'; b.className = 'primary sm'; b.onclick = () => { approve(s.key); document.querySelectorAll('.pop').forEach((x) => x.remove()); }; r.append(b); }
      p.append(r);
    }
    if (S.B.edit) { const f = document.createElement('div'); f.className = 'sp-foot'; f.textContent = `Edit loop ${S.B.edit.done}/${S.B.edit.of} · ${S.B.edit.next.text.split(' Claude:')[0]}`; p.append(f); }
  };
  sb.onclick = () => popover(sb, list);
  st.append(sb);
  const pending = all.find((s) => s.status === 'done' && s.key === latestDone);
  if (pending) { const b = document.createElement('button'); b.className = 'primary sm'; b.textContent = `Approve ${pending.key}`; b.onclick = () => approve(pending.key); st.append(b); }
  if (S.B.edit) {   // M13: where benefic edit is, and what it waits for
    const n = S.B.edit.next, c = document.createElement('span');
    c.className = `pill ${n.kind === 'gate' ? 'gate' : n.kind === 'claude' ? 'claude' : n.kind === 'done' ? 'finished' : 'work'}`; c.id = 'editNext';
    c.append(icon(n.kind === 'gate' ? 'hand' : n.kind === 'claude' ? 'claude' : n.kind === 'done' ? 'check' : 'bolt'), n.kind === 'done' ? 'edit finished' : `${n.kind === 'gate' ? 'you: approve ' + n.stage : n.kind === 'claude' ? 'Claude: ' + n.id : 'next: ' + n.id} · ${S.B.edit.done}/${S.B.edit.of}`);
    c.title = `${S.B.edit.preset ? `style ${S.B.edit.preset} · ` : ''}${n.text}`;
    st.append(c);
  }
  $('#version').textContent = S.B.version ? `v${S.B.version}${S.B.cut?.polished ? ` · ${S.B.audio?.lufs ?? ''} LUFS` : ''}` : 'no render yet';
  $('#version').title = S.B.cut?.polished ? 'Rendered plays the cut with the polished voice (M5)' : 'Rendered plays the rough cut (voice not polished yet)';
  $('#dur').textContent = S.segs.length ? `/ ${mmss(total())}` : '';
}
async function approve(stage) {
  if (dirty()) return toast('Apply or revert your edits first.');
  try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/approve`, { stage }); toast(`${stage} approved.`); } catch (e) { toast(e.message); }
}
function liveWords() {   // words of the current edit, on the cut's clock
  const out = [], st = starts();
  S.segs.forEach((s, k) => {
    const c = S.B.clips[s.clip]; if (!c) return;
    for (const [i, text, a, b, p] of c.words) { const m = (a + b) / 2; if (m >= s.in && m < s.out) out.push({ k, i, text, p, t: st[k] + Math.max(0, a - s.in), t2: st[k] + Math.min(s.out, b) - s.in }); }
  });
  return out;
}
function renderScript() {
  const box = $('#script'); box.innerHTML = '';
  rubricPanel(box);
  if (!S.segs.length) { box.innerHTML = '<p class="muted">No cut yet. Run the cut stage (tell Claude "cut ' + S.job + '").</p>'; return; }
  let lastK = -1;
  for (const w of liveWords()) {
    if (w.k !== lastK && lastK >= 0) box.append(Object.assign(document.createElement('span'), { className: 'segbreak' }));
    lastK = w.k;
    const sp = document.createElement('span'); sp.textContent = w.text; sp.dataset.t = w.t; sp.dataset.t2 = w.t2;
    if (w.p != null && w.p < 0.6) sp.className = 'unsure';
    sp.onclick = () => { seek(w.t); };
    box.append(sp, ' ');
  }
}
/** M34: the job's RUBRIC script above the transcript: hook said, each line (dim = not in the edit), caption. */
function rubricPanel(box) {
  const R = S.B?.rubric; if (!R) return;
  const d = document.createElement('details'); d.className = 'rubricPanel'; d.open = true;
  const pct = (c) => (c == null ? '' : `${Math.round(c * 100)}%`);
  if (R.missing || R.error) { d.innerHTML = `<summary>RUBRIC script <b>${esc(R.id)}</b></summary><p class="muted small">${R.missing ? 'Not found in RUBRIC Scripts any more.' : esc(R.error)}</p>`; box.append(d); return; }
  const said = R.lines.filter((l) => l.said).length, known = R.lines.some((l) => l.cov != null);
  d.innerHTML = `<summary>RUBRIC script · <a href="#/scripts/${encodeURIComponent(R.id)}" title="Open in Benefic Scripts"><b>${esc(R.title)}</b></a> <span class="pill">${esc(R.version.toUpperCase())}</span> <span class="muted small">${esc(R.status)}${R.post ? ` · post ${esc(R.post)}` : ''}${known ? ` · ${said}/${R.lines.length} lines in the edit` : ''}</span></summary>
    ${R.hook ? `<div class="rbHook"><span class="k">hook ${esc(R.hook.id)}${R.hookCov != null ? ` · ${pct(R.hookCov)}` : ''}</span>${esc(R.hook.text)}</div>` : ''}
    <div class="rbLines">${R.lines.map((l) => `<p class="${l.cov != null && !l.said ? 'miss' : ''}" title="${l.cov == null ? '' : `${pct(l.cov)} of this line is in the edit`}">${esc(l.text)}</p>`).join('')}</div>
    ${R.cues.length ? `<div class="rbCues">${R.cues.map((c) => `<span class="pill">${esc(c)}</span>`).join(' ')}</div>` : ''}
    ${R.caption ? `<div class="rbCap"><span class="k">caption</span>${esc(R.caption).replace(/\n/g, '<br>')}</div>` : ''}`;
  box.append(d);
}
function highlightWord() {
  const cur = $('#script span.cur'); const T = S.T;
  if (cur && +cur.dataset.t <= T && +cur.dataset.t2 >= T) return;
  if (cur) cur.classList.remove('cur');
  for (const sp of $$('#script span[data-t]')) if (+sp.dataset.t <= T && +sp.dataset.t2 >= T) { sp.classList.add('cur'); if (S.playing) sp.scrollIntoView({ block: 'nearest' }); break; }
}
const NOTE_WORD = { draft: 'draft', sent: 'sent', claude: 'with Claude', fixed: 'fixed', approved: 'approved', wontfix: "won't fix", reopened: 'reopened' };
function renderNotes() {
  const box = $('#notes'); box.innerHTML = '';
  const notes = [...(S.B.notes || [])].reverse();
  const drafts = notes.filter((n) => n.status === 'draft').length;
  const open = notes.filter((n) => !['approved', 'wontfix'].includes(n.status)).length; $('#noteCount').textContent = open || '';
  $('#sendBtn').disabled = !drafts; $('#sendBtn').lastChild.textContent = drafts ? ` Send to Claude (${drafts})` : ' Send to Claude';
  $('#sendInfo').textContent = S.listening ? 'Claude is listening: it gets them at once' : drafts ? 'Claude gets them the next time it checks' : notes.length ? 'all notes sent' : 'no notes yet: click the picture or press N';
  renderFinalBtn(drafts);
  const eds = [...(S.B.edits || [])].reverse().slice(0, 8);
  if (eds.length) {
    const eb = document.createElement('div'); eb.className = 'edits'; eb.id = 'editsList';
    const word = { open: 'saved', applied: 'rendering, then checked', done: 'done ✓ (checked in the preview)', failed: 'failed' };
    for (const e of eds) {
      const d = document.createElement('div'); d.className = `ed ${e.status}`; d.dataset.id = e.id;
      const tgt = e.target && typeof e.target === 'object' ? `${mmss(e.target.from)}–${mmss(e.target.to)}` : e.target || '';
      d.innerHTML = '<b></b> <span class="dim"></span><div class="to"></div>';
      d.querySelector('b').textContent = `${e.id} ${e.type}`; d.querySelector('span').textContent = `${tgt} · ${word[e.status] || e.status}`;
      d.querySelector('.to').textContent = Array.isArray(e.to) ? e.to.join(' / ') : typeof e.to === 'object' && e.to ? JSON.stringify(e.to) : String(e.to ?? '');
      if (e.why) { const w = document.createElement('div'); w.className = 'why'; w.textContent = e.why; d.append(w); }
      eb.append(d);
    }
    box.append(eb);
  }
  const fixed = notes.filter((n) => n.status === 'fixed' || n.status === 'wontfix');
  if (fixed.length) { const tb = document.createElement('button'); tb.id = 'tourBtn'; tb.className = 'primary wide'; tb.append(icon('eye'), ` Check ${fixed.length} fix${fixed.length > 1 ? 'es' : ''} (watch only the changes)`); tb.onclick = () => startTour(); box.append(tb); }
  if (!notes.length) box.insertAdjacentHTML('beforeend', '<div class="empty" style="margin-top:4px">No notes yet.<br><span class="small">Click the picture where something should change, type, Enter. Or draw with the tools on the left; I / O on the timeline makes a range note.</span></div>');
  for (const n of notes) {
    const d = document.createElement('div'); d.className = 'note';
    d.className = `note${S.selNote === n.id ? ' sel' : ''}`; d.dataset.id = n.id;
    d.innerHTML = `<div class="hd"><span class="id">#${n.id.slice(1)}</span><span class="t">${mmss(n.t)}${n.t2 != null ? `–${mmss(n.t2)}` : ''}</span><span class="dim small">v${n.version ?? '?'}</span><span class="spacer"></span><span class="pill ${esc(n.status)}">${esc(NOTE_WORD[n.status] || n.status)}</span></div>`;
    if (n.tag || n.target || n.final) { const m = document.createElement('div'); m.className = 'dim small meta'; m.textContent = [n.final ? 'last note' : '', n.tag || '', n.target ? `about ${n.target}` : ''].filter(Boolean).join(' · '); d.append(m); }
    d.querySelector('.t').onclick = () => selectNote(n);
    if (n.frame) { const img = document.createElement('img'); img.src = media(n.closeup || n.frame) + `?${n.id}`; img.title = 'open the full frame'; img.onclick = () => window.open(media(n.frame)); d.append(img); }
    const tx = document.createElement('div'); tx.textContent = n.text || '(drawing only)'; d.append(tx);
    if (n.said) { const s = document.createElement('div'); s.className = 'said'; s.textContent = `“${n.said}”`; d.append(s); }
    if (n.fix?.frame && n.before?.frame) {   // M10: before / after at the note's moment
      const ba = document.createElement('div'); ba.className = 'ba';
      for (const [lab, p] of [['before', n.before.frame], ['after', n.fix.frame]]) { const fig = document.createElement('figure'); const im = document.createElement('img'); im.src = media(p) + `?${n.fix.at}`; im.onclick = () => window.open(media(p)); const cap = document.createElement('figcaption'); cap.textContent = lab; fig.append(im, cap); ba.append(fig); }
      d.append(ba);
    }
    if (n.rule) { const rr = document.createElement('div'); rr.className = 'reply rule'; rr.textContent = `Rule: ${n.rule.rule} (${n.rule.file})`; d.append(rr); }
    for (const r of n.replies || []) { const rr = document.createElement('div'); rr.className = `reply ${r.by}`; rr.textContent = `${r.by === 'claude' ? 'Claude' : 'You'}: ${r.text}`; d.append(rr); }
    const row = document.createElement('div'); row.className = 'row';
    const btn = (label, fn, cls) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = fn; row.append(b); };
    const upd = async (body) => { try { await api('PATCH', `/api/job/${encodeURIComponent(S.job)}/notes/${n.id}`, body); } catch (e) { toast(e.message); } };
    if (n.status === 'draft') btn('Delete', () => upd({ delete: true }));
    if (n.status === 'fixed' || n.status === 'wontfix') { btn('Approve', () => upd({ status: 'approved' }), 'accent'); btn('Reopen', () => { const r = prompt('What is still wrong?') || ''; upd({ status: 'reopened', reply: r }); }); }
    if (row.children.length) d.append(row);
    box.append(d);
  }
}
// ---------- M6: the beat map (Plan tab) ----------
/** M36: the RUBRIC Storyboards pitch board, each planned shot at its place in the cut (click = go there). */
function boardStrip(box) {
  const B = S.B?.board; if (!B?.shots?.length) return;
  const w = document.createElement('div'); w.className = 'boardStrip';
  w.innerHTML = `<div class="small muted">Storyboard · <b>${esc(B.title)}</b> · ${B.shots.length} shots planned${B.comments?.length ? ` · ${B.comments.length} open board comment(s)` : ''}</div>
    <div class="bsRow">${B.shots.map((s) => `<button class="bsShot${s.by === 'position' ? ' guess' : ''}" data-t="${s.at}" title="${esc(`${s.title}: ${s.caption}\n\nOn: “${s.said}”${s.by === 'position' ? '\n(placed by its position only: no shared words)' : ''}`)}">
      ${s.still ? `<img src="${media(s.still)}" alt="" loading="lazy">` : '<span class="noimg">no still</span>'}<span class="bsT">${mmss(s.at)}</span><span class="bsN">${esc(s.title)}</span></button>`).join('')}</div>`;
  w.querySelectorAll('.bsShot').forEach((b) => (b.onclick = () => seek(+b.dataset.t)));
  box.append(w);
}
function renderPlan() {
  const box = $('#plan'); const P = S.B.plan; box.innerHTML = '';
  boardStrip(box);
  if (!P) { box.insertAdjacentHTML('beforeend', `<p class="muted">No beat map yet. Ask Claude: "plan ${S.job}" (after the cut is approved).</p>`); return; }
  const st = P.stats || {};
  const hd = document.createElement('div');
  hd.innerHTML = `<h4 class="planhd ${P.pass ? 'pass' : 'fail'}">${P.pass ? 'PASS' : `FAIL · ${P.errors.length} problem(s)`}</h4>
    <p class="small muted">${st.beats || 0} beats · ${st.graphicBeats || 0} graphics (ceiling ${st.cap ?? '?'}) · on screen ${Math.round((st.graphicShare || 0) * 100)}% · ${P.format}${P.music ? ` · music ${P.music.bpm} BPM${P.music.snap ? ', snapped to beats' : ''}` : ''}</p>`;
  if (P.errors.length) { const ul = document.createElement('ul'); ul.className = 'fails'; for (const e of P.errors.slice(0, 12)) { const li = document.createElement('li'); li.textContent = `[${e.check}] ${e.msg}`; ul.append(li); } hd.append(ul); }
  if (P.storyboard) { const a = document.createElement('a'); a.href = media(P.storyboard) + `?${Math.round(P.mtime)}`; a.target = '_blank'; a.textContent = 'Open the storyboard sheet'; a.className = 'small'; hd.append(a); }
  box.append(hd);
  const stage = S.B.stages.find((x) => x.key === 'beatmap');
  if (stage?.status === 'approved') { const p = document.createElement('p'); p.className = 'small'; p.style.color = 'var(--ok)'; p.textContent = '✔ Plan approved: graphics (M7) can be built.'; box.append(p); }
  for (const b of (P.beats || []).filter((x) => x.treatment !== 'face')) {
    const d = document.createElement('div'); d.className = 'beat';
    d.innerHTML = `<div class="hd"><b>${b.id}</b><span class="t">${mmss(b.on)}–${mmss(b.off)}</span><span class="tr ${b.treatment}">${b.treatment}</span><span class="small muted">${b.kind || ''} · ${b.layout}</span></div>`;
    d.querySelector('.t').onclick = () => seek(b.on + 0.3);
    const items = document.createElement('div'); items.className = 'small'; items.textContent = b.items?.length ? b.items.map((x) => x.text).join(' · ') : (b.broll ? `B-roll: ${b.broll.asset || b.broll.query}` : ''); d.append(items);
    const stills = (P.stills || []).filter((x) => x.beat === b.id);
    if (stills.length) {
      const g = document.createElement('div'); g.className = 'opts';
      for (const sl of stills) {
        const o = document.createElement('div'); o.className = `opt${!sl.option || sl.option === b.pick ? ' on' : ''}`;
        const opt = b.options?.find((x) => x.id === sl.option);
        o.innerHTML = `<img src="${media(sl.file)}?${Math.round(P.mtime)}"><div></div>`;
        o.querySelector('div').textContent = sl.option ? `${sl.option}: ${opt?.look || opt?.layout || ''}` : b.layout;
        if (sl.option && b.options?.length > 1) o.onclick = async () => { try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/plan/pick`, { beat: b.id, option: sl.option }); g.querySelectorAll('.opt').forEach((x) => x.classList.remove('on')); o.classList.add('on'); toast(`${b.id}: option ${sl.option} picked. Redrawing the plan…`); } catch (e) { toast(e.message); } };
        else o.onclick = () => window.open(media(sl.file));
        g.append(o);
      }
      d.append(g);
    }
    const said = document.createElement('div'); said.className = 'said'; said.textContent = `“${b.said}”`; d.append(said);
    const row = document.createElement('div'); row.className = 'row';
    const inp = document.createElement('input'); inp.placeholder = 'Note on this beat for Claude…';
    const btn = document.createElement('button'); btn.textContent = 'Send';
    btn.onclick = async () => { if (!inp.value.trim()) return; try { const r = await api('POST', `/api/job/${encodeURIComponent(S.job)}/plan/note`, { beat: b.id, text: inp.value.trim() }); inp.value = ''; toast(r.listening ? `Note on ${b.id} sent: Claude is on it.` : `Note on ${b.id} sent; Claude gets it the next time it checks.`); } catch (e) { toast(e.message); } };
    inp.onkeydown = (e) => { if (e.key === 'Enter') btn.click(); };
    row.append(inp, btn); d.append(row);
    box.append(d);
  }
}

// ---------- M10: "Check fixes": step through each fixed note, play only its moment, before / after, approve (or make it a rule) / reopen ----------
function startTour() {
  const list = [...(S.B.notes || [])].filter((n) => (n.status === 'fixed' || n.status === 'wontfix')).sort((a, b) => (a.fix?.t ?? a.t) - (b.fix?.t ?? b.t));
  if (!list.length) return toast('No fixes to check.');
  S.tour = { list, i: 0 }; tourStep(0);
}
function tourStep(i) {
  const T = S.tour; if (!T) return;
  if (i >= T.list.length) { endTour(); toast('All fixes checked.'); return; }
  T.i = Math.max(0, i); const n = T.list[T.i], at = n.fix?.t ?? n.t, to = (n.fix?.t2 ?? n.t2 ?? at);
  const box = $('#tour'); box.hidden = false;
  box.querySelector('.ttl').textContent = `Fix ${T.i + 1} of ${T.list.length} · ${n.id}${n.stage ? ` · ${n.stage}` : ''}${n.target ? ` ${n.target}` : ''} · ${mmss(at)}`;
  box.querySelector('.txt').textContent = n.text || '(drawing only)';
  box.querySelector('.rep').textContent = `Claude: ${n.replies?.filter((r) => r.by === 'claude').at(-1)?.text || '(no reply)'}`;
  const imgs = box.querySelectorAll('img');
  imgs[0].src = n.before?.frame ? media(n.before.frame) : n.frame ? media(n.frame) : ''; imgs[1].src = n.fix?.frame ? media(n.fix.frame) + `?${n.fix.at}` : '';
  box.querySelector('#tourRule').checked = false; box.querySelector('#tourWhy').value = '';
  if (S.B.cut && !dirty()) setMode('rendered');
  pauseAll(); seek(Math.max(0, at - 2)); S.tourEnd = to + 2; play();
}
function endTour() { S.tour = null; S.tourEnd = null; $('#tour').hidden = true; }
async function tourAnswer(approve) {
  const n = S.tour?.list[S.tour.i]; if (!n) return;
  const body = approve ? { status: 'approved', rule: $('#tourRule').checked } : { status: 'reopened', reply: $('#tourWhy').value || '' };
  try { await api('PATCH', `/api/job/${encodeURIComponent(S.job)}/notes/${n.id}`, body); n.status = approve ? 'approved' : 'sent'; } catch (e) { return toast(e.message); }
  toast(approve ? (body.rule ? `${n.id} approved: Claude will make it a rule` : `${n.id} approved`) : `${n.id} reopened`);
  tourStep(S.tour.i + 1);
}
function renderChecks() {
  setTimeout(() => document.querySelectorAll('#qaList .qa').forEach((el) => (el.onclick = () => { pauseAll(); seek(Math.max(0, Number(el.dataset.t) - 0.5)); })), 0);
  const box = $('#checks'); const v = S.B.verify;
  const ul = (items, cls) => `<ul>${items.map((x) => `<li class="${cls || ''}">${x.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`).join('')}</ul>`;
  const Q = S.B.qa, esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  box.innerHTML = `${Q ? `<h4>QA (finished video)</h4><p class="${Q.pass ? 'ok' : 'warn'}">${Q.pass ? 'PASS' : 'FAIL'} · ${Q.issues.filter((x) => x.sev === 'fail').length} fail · ${Q.issues.filter((x) => x.sev === 'check').length} to look at${Q.sync ? ` · lip sync ${Q.sync.lagMs >= 0 ? '+' : ''}${Q.sync.lagMs} ms` : ''} · ${Q.at.slice(11, 16)}</p><div id="qaList">${Q.issues.map((x) => `<div class="qa ${x.sev}" data-t="${x.t}"><span class="t">${mmss(x.t)}</span> <b>${esc(x.kind)}</b> ${esc(x.msg)}</div>`).join('')}</div>` : '<h4>QA</h4><p class="muted">not run (ask Claude: "check the video" → benefic qa)</p>'}<h4>Verify</h4>${v ? `<p class="${v.pass ? 'ok' : 'warn'}">${v.pass ? 'PASS' : 'NEEDS A LOOK'}: ${v.clippedAtJoins} clipped at joins, ${v.repeats} retakes left in, ${v.extraAtJoins} extra at joins · ${(v.agreement * 100).toFixed(1)}% word agreement</p>` : '<p class="muted">not run for this version (tick "verify after render")</p>'}
    <h4>Review checks (${S.B.checks.length})</h4>${S.B.checks.length ? ul(S.B.checks) : '<p class="muted">none</p>'}
    ${S.B.joinsSheet ? `<h4>Join sheet</h4><img src="${media(S.B.joinsSheet)}?v=${S.B.version}" style="width:100%;border-radius:4px;cursor:zoom-in" onclick="window.open(this.src)">` : ''}
    <h4>Versions</h4>${ul([...S.B.versions].reverse().map((x) => `v${x.v} · ${x.at.slice(5, 16).replace('T', ' ')} · ${mmss(x.keptSec)}${x.verify === true ? ' · verify PASS' : x.verify === false ? ' · verify ✖' : ''}${x.note ? ` · ${x.note}` : ''}`))}`;
}

// ---------- playback ----------
function setMode(m) {
  if (m === 'rendered' && (!S.B?.cut || dirty())) m = 'live';
  pauseAll(); S.mode = m;
  $$('#modeSeg button').forEach((b) => { b.classList.toggle('on', b.dataset.mode === m); if (b.dataset.mode === 'rendered') b.disabled = !S.B?.cut || dirty(); });
  layout(); seek(S.T);
}
function pauseAll() { S.playing = false; for (const v of [vA, vB, vR]) v.pause(); snd.stop(); setIcon($('#playBtn'), 'play'); S.shuttle = 0; $('#shuttle').hidden = true; }
function prep(el, clip, t) {
  const c = S.B.clips[clip]; const src = c?.voice || c?.proxy;   // BE1 low: a segment whose clip left the bundle no longer throws
  if (!src) return;
  if (el.dataset.clip !== clip) { el.dataset.clip = clip; el.src = media(src); el.load(); }
  const set = () => { el.currentTime = Math.max(0, t); };
  if (el.readyState >= 1) set(); else el.addEventListener('loadedmetadata', set, { once: true });
}
function seek(T) {
  S.T = Math.max(0, Math.min(T, Math.max(0, total() - 0.5 / S.fps)));
  if (S.mode === 'rendered') { if (vR.readyState >= 1) vR.currentTime = S.T; else vR.addEventListener('loadedmetadata', () => { vR.currentTime = S.T; }, { once: true }); }
  else if (S.segs.length) {
    const k = segAt(S.T), st = starts(), s = S.segs[k];
    const L = S.live; L.active = L.active || vA; L.other = L.active === vA ? vB : vA; L.k = k;
    prep(L.active, s.clip, s.in + (S.T - st[k]));
    const n = S.segs[k + 1]; if (n) prep(L.other, n.clip, n.in);
  }
  if (S.playing && soundLive()) snd.play(S.T, S.rate);
  showTime(); highlightWord(); drawTL(); drawOverview();
}
async function play() {
  if (!S.segs.length) return;
  if (S.T >= total() - 1 / S.fps) seek(0);
  S.playing = true; setIcon($('#playBtn'), 'pause');
  const live = soundLive();
  if (live) snd.play(S.T, S.rate);   // M9: the mix plays from Web Audio, the video elements stay muted
  const refused = (e) => { if (e?.name === 'NotAllowedError') { pauseAll(); toast('The browser blocked playback: press play (or Space) once.'); } };
  if (S.mode === 'rendered') { vR.playbackRate = S.rate; vR.muted = live; await vR.play().catch(refused); return; }
  const L = S.live; L.active.muted = live; L.other.muted = true; L.active.playbackRate = S.rate;
  await L.active.play().catch(refused);
}
function tick() {
  if (!S.active) { requestAnimationFrame(tick); return; }
  if (S.playing) {
    if (S.mode === 'rendered') { S.T = vR.currentTime; if (vR.ended) pauseAll(); }
    else {
      const L = S.live, st = starts(), s = S.segs[L.k];
      if (s) {
        S.T = st[L.k] + (L.active.currentTime - s.in);
        if (L.active.currentTime >= s.out - 0.5 / S.fps || L.active.ended) {   // next segment: the other element is waiting on its first frame
          if (L.k + 1 >= S.segs.length) { pauseAll(); S.T = total(); }
          else {
            const prev = L.active; L.active = L.other; L.other = prev; L.k++;
            const ns = S.segs[L.k];
            if (L.active.dataset.clip !== ns.clip || Math.abs(L.active.currentTime - ns.in) > 0.06) prep(L.active, ns.clip, ns.in);
            L.active.muted = soundLive(); L.active.playbackRate = S.rate; L.active.play().catch(() => {});
            prev.pause(); prev.muted = true;
            const n2 = S.segs[L.k + 1]; if (n2) prep(prev, n2.clip, n2.in);
          }
        }
      }
    }
    if (S.tourEnd != null && S.T >= S.tourEnd) { pauseAll(); S.tourEnd = null; }
    if (soundLive() && S.playing) {   // keep the mix with the picture (a segment switch can stall the video a moment)
      const p = snd.pos(), now = performance.now();
      if (now - S.resyncAt > 400 && (p == null || Math.abs(p - S.T) > 0.08)) { S.resyncAt = now; snd.play(S.T, S.rate); }
    }
    if (S.loop && S.marks.in != null && S.marks.out != null && S.T >= S.marks.out) { seek(S.marks.in); if (!S.playing) play(); }
    showTime(); highlightWord();
    const x = tx(S.T); if (S.follow && (x > tl.clientWidth - 40 || x < GUT)) { S.scroll = S.T - (tl.clientWidth - GUT) / S.zoom * 0.1; }
    drawTL(); drawOverview();
  }
  drawScreen();
  requestAnimationFrame(tick);
}

// ---------- M7: live graphics + captions (the same page the renderer screenshots) ----------
const gfxFrame = $('#gfxFrame');
const GPAD = 4;   // the graphics page is drawn 4 stage-px past the picture on every side: full-screen cards cover the edge, no 1-px sliver
function loadGfx() {
  const G = S.B?.gfx; $('#gfxBtn').hidden = !G;
  const key = G ? `${S.job}:${Math.round(G.mtime)}` : '';
  if (key === S.gfxKey) return; S.gfxKey = key;
  if (!G) { gfxFrame.hidden = true; gfxFrame.removeAttribute('src'); return; }
  gfxFrame.width = G.W + 2 * GPAD; gfxFrame.height = G.H + 2 * GPAD;
  gfxFrame.src = `/gfx/page.html?job=${encodeURIComponent(S.job)}&v=${Math.round(G.mtime)}&pad=${GPAD}`;
  layout();
}
/** Graphics show over the live edit; the rendered composite already has them baked in. */
const gfxLive = () => !!(S.B?.gfx && S.gfxOn && !dirty() && !(S.mode === 'rendered' && S.B.cut?.graphics) && !(cmpActive() && S.B.cut?.graphics));
function drawGfx() {
  const on = gfxLive(); if (gfxFrame.hidden === on) gfxFrame.hidden = !on;
  drawMatteLayers(on);
  if (!on) return;
  try { const MG = gfxFrame.contentWindow?.MG; if (MG?.ready) MG.seek(S.T); } catch {}
  if (S.look) drawSel();
}
// ---------- M19: matte layers in the live edit (the render bakes them into cut-gfx.mp4) ----------
const mvids = new Map();   // job|version|file -> <video>, kept in step with the playhead
function mvid(file) {
  // audit 2026-12-03: keyed by job and cut version (was by file alone: job B played job A's conform/cut.mp4, and a re-render kept old frames)
  const ver = S.B?.version ?? '', key = `${S.job}|${ver}|${file}`;
  if (!mvids.has(key)) {
    for (const [k, v] of mvids) if (!k.startsWith(`${S.job}|${ver}|`)) { v.removeAttribute('src'); v.load(); mvids.delete(k); }   // free the old job's / version's players
    const v = document.createElement('video'); Object.assign(v, { muted: true, playsInline: true, preload: 'auto', src: `/media/${encodeURIComponent(S.job)}/${file}?v=${encodeURIComponent(ver)}` }); mvids.set(key, v);
  }
  return mvids.get(key);
}
function syncVid(v, t) {
  if (v.readyState < 1) return false;
  if (Math.abs(v.currentTime - t) > (S.playing ? 0.12 : 0.02)) v.currentTime = t;
  if (S.playing && v.paused) v.play().catch(() => {}); else if (!S.playing && !v.paused) v.pause();
  return v.readyState >= 2;
}
function liveMatte() { return S.mode !== 'rendered' && S.B?.gfx; }
/** Transition windows (timeline.transitions): drawn from conform/cut.mp4, which has them baked in, graded live like the rest. */
function drawTransitionLayer(g) {
  const T = S.B?.timeline?.transitions; if (S.mode === 'rendered' || !T?.length || !S.B.cut) return false;
  const fr = S.T * S.fps, t = T.find((x) => fr >= x.start && fr < x.start + x.frames); if (!t) return false;
  const v = mvid('conform/cut.mp4'); if (!syncVid(v, S.T)) return false;
  let el = v; if (gradeLive()) { try { el = grader.apply(v, S.segs[segAt(S.T)]?.clip); } catch {} }
  g.drawImage(el, view.x, view.y, view.w, view.h); return true;
}
/** Background windows: the finished picture replaces the proxy frame (called from drawScreen). */
function drawBackgroundLayer(g) {
  if (!liveMatte()) return false;
  const b = (S.B.gfx.background || []).find((x) => x.file && S.T >= x.from && S.T < x.to); if (!b) return false;
  const v = mvid(b.file); if (!syncVid(v, S.T - b.from)) return false;
  g.drawImage(v, view.x, view.y, view.w, view.h); return true;
}
/** Behind graphics: the cut-out speaker over the graphics page. */
function drawMatteLayers(on) {
  const c = $('#fgLayer'), dpr = devicePixelRatio || 1, r = $('#monitor').getBoundingClientRect();
  if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
  if (!on || !liveMatte()) return;
  const b = S.B.gfx.graphics.find((x) => x.fg && S.T >= x.on && S.T < x.off); if (!b) return;
  const v = mvid(b.fg); if (!syncVid(v, S.T - b.on)) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.drawImage(v, view.x, view.y, view.w, view.h);
}
/** A split-screen graphic moves the face into the other half (same crop as the render). */
function reframeAt(T) {
  if (!gfxLive() || (S.mode === 'rendered' && S.B.cut?.graphics)) return null;
  return S.B.gfx.graphics.find((g) => g.reframe && T >= g.on && T < g.off)?.reframe || null;
}

// ---------- M8: live grade (the same LUT the render bakes) ----------
const grader = createGrader();
async function loadGrade() {
  const B = S.B?.grade; $('#gradeBtn').hidden = !B || !grader.ok;
  const key = B ? JSON.stringify([S.job, B.settings, B.balance, B.applied?.at]) : '';
  if (key !== S.gradeKey) { S.gradeKey = key; if (B && grader.ok) await grader.setBundle(B); }
  renderGradeTab($('#grade'), grader, { onChange: () => drawScreen(), onSave: saveGrade });
}
// ---------- M18: clips mined from a long recording ----------
function loadClips() {
  renderClipsTab($('#clips'), S.job, S.B, { toast, onSend: async (ids) => {
    try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/clips`, { picks: ids }); toast(`${ids.length} clip(s) sent to Claude`); }
    catch (e) { toast(`Could not send the clips: ${e.message}`); }
  } });
}
// ---------- M33: a sort session (recording → RUBRIC scripts) ----------
function loadSort(first) {
  const has = !!S.B?.sort; $('#sortTabBtn').hidden = !has;
  if (has && first) tab('sort');
  renderSortTab($('#sort'), S.job, S.B, { toast, onSave: async (rows, make) => {
    try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/sort`, { rows, make }); toast(make ? 'Sent to Claude: it makes the jobs' : 'Saved and matched again'); }
    catch (e) { toast(`Could not save the sort: ${e.message}`); }
  } });
}
async function saveGrade(settings) {
  try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/grade`, settings); toast('Grade saved: rendering it (Claude is told)'); }
  catch (e) { toast(`Could not save the grade: ${e.message}`); }
}
/** Live grade unless the file playing already has it baked in. */
const gradeLive = () => !!(S.B?.grade && grader.ok && grader.settings && S.gradeOn && !(S.mode === 'rendered' && S.B.cut?.graded));

// ---------- M9: the mix, live (stems + every SFX cue from its own file) ----------
const snd = createSound();
/** Live mix unless the file playing already has it (Rendered on cut-mix.mp4) or the edit is unsaved (the stems are on the old clock). */
const soundLive = () => !!(S.B?.sound && snd.ok && snd.ready() && S.soundOn && !dirty() && !(S.mode === 'rendered' && S.B.cut?.mixed));
async function loadSound() {
  $('#soundBtn').hidden = !S.B?.sound || !snd.ok;
  try { await snd.setBundle(S.B?.sound || null, media); } catch (e) { console.warn('sound', e); }
  renderSound();
}
function renderSound() {
  renderSoundTab($('#sound'), snd, {
    T: () => S.T, onSave: saveSound, seek: (t) => { pauseAll(); seek(t); },
    onChange: () => { drawTL(); const b = $('#soundSave'); if (b) b.disabled = !snd.dirty(); if (S.playing && soundLive()) snd.play(S.T, S.rate); },
  });
}
async function saveSound(payload) {
  try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/sound`, payload); toast('Mix saved: rendering it (Claude is told)'); return true; }
  catch (e) { toast(`Could not save the mix: ${e.message}`); return false; }
}

// ---------- the monitor ----------
let view = { x: 0, y: 0, w: 0, h: 0 };   // where the picture sits on the canvas (CSS px)
function outDims() {
  if (S.mode === 'rendered' && S.B?.timeline) return [S.B.timeline.width, S.B.timeline.height];
  const s = S.segs[segAt(S.T)]; const c = s && S.B.clips[s.clip]; if (!c) return [16, 9];
  if (s.rf && S.B?.timeline) return [S.B.timeline.width, S.B.timeline.height];   // M18: a reframed 9:16 cut of a wider source
  return c.rotate % 180 ? [c.height, c.width] : [c.width, c.height];
}
function layout() {
  const box = $('#monitor'), r = box.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  for (const c of [screen, overlay]) { c.width = r.width * dpr; c.height = r.height * dpr; }
  const [w, h] = outDims(), side = cmpActive() && S.cmp === 'side', avail = side ? r.width / 2 - 4 : r.width;
  const sc = Math.min(avail / w, r.height / h);
  view = { w: w * sc, h: h * sc, x: (avail - w * sc) / 2, y: (r.height - h * sc) / 2 };
  viewB = side ? { ...view, x: view.x + r.width / 2 + 4 } : view;
  $('#tagB').style.left = side ? `${r.width / 2 + 12}px` : ''; $('#tagB').style.right = side ? '' : '8px';
  const tr = tl.getBoundingClientRect(); tl.width = tr.width * dpr; tl.height = tr.height * dpr;
  $('#empty').hidden = !!S.segs.length; if (!S.segs.length) $('#empty').textContent = S.B ? `No cut for "${S.job}" yet. Ask Claude: "cut ${S.job}".` : '';
  if (S.B?.gfx) { const G = S.B.gfx; const k = view.w / G.W; Object.assign(gfxFrame.style, { left: `${view.x - GPAD * k}px`, top: `${view.y - GPAD * k}px`, transform: `scale(${k})` }); }
  drawOverlay(); drawTL(); drawOverview(); syncZoomSlider(); placeQuick();
}
/** M18: the crop's left edge (0-1) at output frame k (linear between keys), as engine/lib/reframe.mjs keyAt. */
function rfKeyAt(keys, k) {
  if (k <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (k <= keys[i][0]) { const [k0, x0] = keys[i - 1], [k1, x1] = keys[i]; return x0 + ((x1 - x0) * (k - k0)) / (k1 - k0 || 1); }
  return keys[keys.length - 1][1];
}
function drawScreen() { if (!S.active) return; drawScreenMain(); drawMoves(); drawBroll(); drawCompare(); }
// ---------- M22 live: footage moves (the same face-anchored zoom the composite and export take) and B-roll inserts ----------
/** { z, X, Y } (X, Y in view widths / heights) at cut time T, or null; as engine/lib/moves.mjs zoomAt/cropAt. */
function movesAt(T) {
  const M = S.B?.gfx?.moves; if (!M?.length || dirty() || (S.mode === 'rendered' && S.B.cut?.graphics)) return null;
  if (M.some((m) => m.ox != null || ['step', 'frame', 'opener'].includes(m.kind))) {   // M30 camera rules: fixed points (moves.mjs zoomAt/cropAt; the opener's blur is render-only)
    let F = 1, fox = 0.5, foy = 0, P = 1, ax = 0, ay = 0, n = 0;
    for (const m of M) {
      if (T < m.from || T >= m.to) continue;
      if (m.kind === 'frame') { F = m.scale; fox = m.ox ?? 0.5; foy = m.oy ?? 0; continue; }
      const d = m.to - m.from, p = (T - m.from) / d, s = m.scale; let z;
      if (m.kind === 'punch' || m.kind === 'step') z = s;
      else if (m.kind === 'push') { const q = Math.min(1, (T - m.from) / Math.min(0.6, d)); z = 1 + (s - 1) * (q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2); }
      else if (m.kind === 'opener') z = s + (1 - s) * (1 - Math.pow(1 - p, 3));
      else { const s0 = m.scale0 ?? 1; z = s0 + (s - s0) * p; }
      P *= z; ax += m.ox ?? m.cx ?? 0.5; ay += m.oy ?? m.cy ?? 0.4; n++;
    }
    const z = F * P, pox = n ? ax / n : 0.5, poy = n ? ay / n : 0.4; if (z === 1) return null;
    const cl = (v) => Math.min(Math.max(0, v), z - 1);
    return { z, X: cl(fox * (F - 1) * P + pox * (P - 1)), Y: cl(foy * (F - 1) * P + poy * (P - 1)) };
  }
  for (const m of M) {
    if (T < m.from || T >= m.to) continue;
    const d = m.to - m.from; let z;
    if (m.kind === 'punch') z = m.scale;
    else if (m.kind === 'push') { const q = Math.min(1, (T - m.from) / Math.min(0.6, d)); z = 1 + (m.scale - 1) * (q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2); }
    else z = 1 + (m.scale - 1) * (T - m.from) / d;
    const cx = m.cx ?? 0.5, cy = m.cy ?? 0.4;
    return { z, X: Math.min(Math.max(0, cx * z - 0.5), z - 1), Y: Math.min(Math.max(0, cy * z - 0.5), z - 1) };
  }
  return null;
}
const zoomTmp = document.createElement('canvas');
function drawMoves() {
  const mz = movesAt(S.T); if (!mz || mz.z === 1) return;
  const dpr = devicePixelRatio || 1, w = Math.round(view.w * dpr), h = Math.round(view.h * dpr);
  if (zoomTmp.width !== w || zoomTmp.height !== h) { zoomTmp.width = w; zoomTmp.height = h; }
  const t = zoomTmp.getContext('2d'); t.drawImage(screen, Math.round(view.x * dpr), Math.round(view.y * dpr), w, h, 0, 0, w, h);
  const g = screen.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.drawImage(zoomTmp, (mz.X / mz.z) * w, (mz.Y / mz.z) * h, w / mz.z, h / mz.z, view.x, view.y, view.w, view.h);
}
function drawBroll() {
  const B = S.B?.gfx?.broll; if (!B?.length || dirty() || S.mode === 'rendered') return;
  const ins = B.find((x) => S.T >= x.on && S.T < x.off); if (!ins) return;
  const v = mvid(ins.file); if (!syncVid(v, S.T - ins.on)) return;
  const g = screen.getContext('2d'), dpr = devicePixelRatio || 1; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (ins.layout === 'split') {   // the face into the bottom half (the render's crop), the B-roll on top
    const w = Math.round(view.w * dpr), h = Math.round(view.h * dpr);
    if (zoomTmp.width !== w || zoomTmp.height !== h) { zoomTmp.width = w; zoomTmp.height = h; }
    zoomTmp.getContext('2d').drawImage(screen, Math.round(view.x * dpr), Math.round(view.y * dpr), w, h, 0, 0, w, h);
    g.drawImage(zoomTmp, 0, (ins.y0 ?? 0.25) * h, w, h / 2, view.x, view.y + view.h / 2, view.w, view.h / 2);
    g.drawImage(v, view.x, view.y, view.w, view.h / 2);
  } else if (ins.layout === 'below') {   // M29: the face into the top half, the B-roll below
    const w = Math.round(view.w * dpr), h = Math.round(view.h * dpr);
    if (zoomTmp.width !== w || zoomTmp.height !== h) { zoomTmp.width = w; zoomTmp.height = h; }
    zoomTmp.getContext('2d').drawImage(screen, Math.round(view.x * dpr), Math.round(view.y * dpr), w, h, 0, 0, w, h);
    g.drawImage(zoomTmp, 0, (ins.y0 ?? 0.25) * h, w, h / 2, view.x, view.y, view.w, view.h / 2);
    g.drawImage(v, view.x, view.y + view.h / 2, view.w, view.h / 2);
  } else g.drawImage(v, view.x, view.y, view.w, view.h);
}

function drawScreenMain() {
  const g = screen.getContext('2d'), dpr = devicePixelRatio || 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, screen.width, screen.height);
  let el, rot = 0;
  if (S.mode === 'rendered') el = vR;
  else { el = S.live.active; const s = S.segs[S.live.k]; rot = s ? S.B.clips[s.clip]?.rotate || 0 : 0; }
  if (!el || el.readyState < 2) return;
  if (gradeLive()) {
    const clip = S.mode === 'rendered' ? S.segs[segAt(S.T)]?.clip : S.segs[S.live.k]?.clip;
    try { el = grader.apply(el, clip); } catch (e) { console.warn('grade', e); }
  }
  const [w, h] = rot % 180 ? [view.h, view.w] : [view.w, view.h];
  if (drawBackgroundLayer(g)) { drawGfx(); return; }   // M19: a background window (blur / swap) in the live edit
  if (drawTransitionLayer(g)) { drawGfx(); return; }   // M19: a transition window: the rendered cut has it (the proxies are hard cuts)
  const ls = S.mode !== 'rendered' ? S.segs[S.live.k] : null;
  if (ls?.rf && !rot) {   // M18 reframe: the same crop the render takes (keys per output frame from the segment's original in-point)
    const vw = (el.videoWidth || el.width), vh = (el.videoHeight || el.height), k = Math.round(((S.live.active.currentTime || 0) - ls.rfIn) * S.fps);
    const x = rfKeyAt(ls.rf.keys, k) * vw, cw = ls.rf.cw * vw;
    if (ls.rf.mode === 'fit' || (ls.rf.fit || []).some(([a, z]) => k >= a && k < z)) {   // a fit clip, or a shot with no face (slides)   // the whole frame over a blurred copy filling the height (the render: boxblur)
      const cs = view.h / vh; g.save(); g.beginPath(); g.rect(view.x, view.y, view.w, view.h); g.clip(); g.filter = 'blur(10px)'; g.drawImage(el, view.x + (view.w - vw * cs) / 2, view.y, vw * cs, view.h); g.restore();
      g.drawImage(el, 0, 0, vw, vh, view.x, view.y + (view.h - view.w * vh / vw) / 2, view.w, view.w * vh / vw);
    }
    else if (ls.rf.band) {   // zoom-out band: the wider crop fitted to the width, centred on the fill colour (the render: scale + pad)
      const bh = view.w * vh / cw; g.fillStyle = ls.rf.band.fill; g.fillRect(view.x, view.y, view.w, view.h);
      g.drawImage(el, x, 0, cw, vh, view.x, view.y + (view.h - bh) / 2, view.w, bh);
    }
    else g.drawImage(el, x, 0, cw, vh, view.x, view.y, view.w, view.h);
    if (gradeLive()) { const m = grader.vignette(view.w * dpr, view.h * dpr); if (m) { g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(m, view.x, view.y, view.w, view.h); g.restore(); }  grader.finishDraw?.(g, view, dpr, S.T); }
    drawGfx(); return;
  }
  const paint = () => { g.save(); g.translate(view.x + view.w / 2, view.y + view.h / 2); g.rotate(rot * Math.PI / 180); g.drawImage(el, -w / 2, -h / 2, w, h); g.restore(); };
  paint();
  const rf = reframeAt(S.T);
  if (rf) {   // the other half shows the face, re-framed exactly as the render does it
    g.save(); g.beginPath();
    if (rf.y0 != null) { const tp = rf.top ?? 0.5; g.rect(view.x, view.y + view.h * tp, view.w, view.h * (1 - tp)); g.clip(); g.translate(0, (tp - rf.y0) * view.h); }   // M63: a style's split height
    else { g.rect(view.x, view.y, view.w / 2, view.h); g.clip(); g.translate(-rf.x0 * view.w, 0); }
    paint(); g.restore();
  }
  if (gradeLive()) { const m = grader.vignette(view.w * dpr, view.h * dpr); if (m) { g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(m, view.x, view.y, view.w, view.h); g.restore(); }  grader.finishDraw?.(g, view, dpr, S.T); }
  drawGfx();
}
function drawOverlay() {
  const g = overlay.getContext('2d'), dpr = devicePixelRatio || 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, overlay.width, overlay.height);
  const { x, y, w, h } = view;
  if (S.safe) {
    g.strokeStyle = '#ffffff88'; g.setLineDash([6, 4]); g.lineWidth = 1;
    if (h > w) {   // 9:16: keep text out of the platform UI (top bar, caption + buttons at the bottom, icons on the right)
      g.fillStyle = 'rgba(242,131,107,.13)'; g.fillRect(x, y, w, h * 0.13); g.fillRect(x, y + h * 0.75, w, h * 0.25); g.fillRect(x + w * 0.86, y + h * 0.13, w * 0.14, h * 0.62);
      g.strokeRect(x + w * 0.06, y + h * 0.13, w * 0.8, h * 0.62);
    } else { g.strokeRect(x + w * 0.05, y + h * 0.05, w * 0.9, h * 0.9); g.strokeRect(x + w * 0.1, y + h * 0.1, w * 0.8, h * 0.8); }
    g.setLineDash([]);
  }
  if (S.note) paintShapes(g, S.note, x, y, w, h, 2);
}
// ---------- M21 drawing tools (VideoHub: note pin, pen, arrow, box, circle, text, marker, eraser; 5 colours, 3 widths) ----------
const COLORS = ['#ff4d4d', '#ffb02e', '#3ee089', '#5aa9ff', '#ffffff'], WIDTHS = [1, 2, 3.5];
/** Shapes in 0-1 frame space, painted at (x, y, w, h); k = line scale (2 on screen, 4 in the 1080p picture). */
function paintShapes(g, note, x, y, w, h, k) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  const P = ([u, v]) => [x + u * w, y + v * h];
  let mk = 0;
  for (const s of note.shapes || []) {
    g.strokeStyle = g.fillStyle = s.color; g.lineWidth = s.width * k;
    const [a, b] = [P(s.pts[0]), P(s.pts[s.pts.length - 1])];
    if (s.tool === 'pen') { g.beginPath(); s.pts.forEach((p, i) => { const [px, py] = P(p); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke(); }
    else if (s.tool === 'box') g.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    else if (s.tool === 'circle') { g.beginPath(); g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 + 0.5, Math.abs(b[1] - a[1]) / 2 + 0.5, 0, 0, 7); g.stroke(); }
    else if (s.tool === 'arrow') {
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = 6 * k + s.width * k * 2;
      g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45)); g.lineTo(b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45)); g.closePath(); g.fill();
    } else if (s.tool === 'text') {
      const fs = 9 * k + s.width * 2 * k; g.font = `700 ${fs}px Inter, "Segoe UI", sans-serif`; g.textBaseline = 'top';
      const tw = g.measureText(s.text).width; g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(a[0] - 3 * k, a[1] - 2 * k, tw + 6 * k, fs + 4 * k); g.fillStyle = s.color; g.fillText(s.text, a[0], a[1]);
    } else if (s.tool === 'marker') {
      mk++; const r = 7 * k; g.beginPath(); g.arc(a[0], a[1], r, 0, 7); g.fill(); g.fillStyle = s.color === '#ffffff' ? '#000' : '#fff'; g.font = `800 ${r * 1.1}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(mk), a[0], a[1] + 0.5); g.textAlign = 'start';
    }
  }
  if (note.pin) { const [px, py] = P([note.pin.x, note.pin.y]); g.fillStyle = '#f3b54a'; g.beginPath(); g.arc(px, py, 4.5 * k, 0, 7); g.fill(); g.fillStyle = '#221503'; g.beginPath(); g.arc(px, py, 1.6 * k, 0, 7); g.fill(); }
}
function setTool(t) {
  S.tool = t; $$('#toolRail [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  overlay.className = `tool-${t}`;
}
function styleDot() { const d = $('#styleDot'); d.style.background = S.color; d.style.boxShadow = `0 0 0 ${S.width}px rgba(255,255,255,.15)`; try { localStorage.setItem('ms-draw', JSON.stringify({ color: S.color, width: S.width })); } catch {} }
function stylePop() {
  popover($('#styleBtn'), (p) => {
    const r1 = document.createElement('div'); r1.className = 'prow';
    for (const c of COLORS) { const b = document.createElement('button'); b.className = `sw${c === S.color ? ' on' : ''}`; b.style.background = c; b.title = c; b.onclick = () => { S.color = c; styleDot(); p.remove(); }; r1.append(b); }
    const r2 = document.createElement('div'); r2.className = 'prow';
    for (const wv of WIDTHS) { const b = document.createElement('button'); b.className = `wb${wv === S.width ? ' on' : ''}`; b.innerHTML = `<i style="height:${Math.max(1, wv * 1.6)}px"></i>`; b.title = `width ${wv}`; b.onclick = () => { S.width = wv; styleDot(); p.remove(); }; r2.append(b); }
    p.append(r1, r2);
  });
}
/** Where the quick box goes: beside the pin (or the last shape), inside the monitor. */
function placeQuick() {
  const f = $('#noteForm'), mon = $('#monitor').getBoundingClientRect(), n = S.note; if (!n) return;
  const at = n.pin || (n.shapes.length ? (() => { const p = n.shapes.at(-1).pts.at(-1); return { x: p[0], y: p[1] }; })() : { x: 0.5, y: 0.5 });
  let px = view.x + at.x * view.w + 18, py = view.y + at.y * view.h - 20;
  if (px + 280 > mon.width) px = view.x + at.x * view.w - 288;
  px = Math.max(6, Math.min(mon.width - 276, px)); py = Math.max(6, Math.min(mon.height - f.offsetHeight - 6, py));
  Object.assign(f.style, { left: `${px}px`, top: `${py}px` });
}

// ---------- M21 compare: the live edit against the rendered cut (side by side / wipe / difference; VideoHub review.js) ----------
let viewB = null;
const cmpActive = () => S.cmp !== 'off' && S.mode === 'live' && !!S.B?.cut && !dirty();
function setCmp(m) {
  if (m !== 'off' && !S.B?.cut) { toast('No rendered cut to compare with yet.'); m = 'off'; }
  if (m !== 'off' && dirty()) { toast('Apply or revert your edits first: the rendered cut is the old version.'); m = 'off'; }
  S.cmp = m; if (m !== 'off' && S.mode !== 'live') setMode('live');
  $$('#cmpSeg button').forEach((b) => b.classList.toggle('on', b.dataset.cmp === S.cmp));
  if (m !== 'off') vR.muted = true;
  layout();
}
function drawCompare() {
  const on = cmpActive(); $('#tagA').hidden = $('#tagB').hidden = !on; $('#wipe').hidden = !(on && S.cmp === 'wipe');
  if (!on) return;
  const g = screen.getContext('2d'), dpr = devicePixelRatio || 1; vR.muted = true;
  if (!syncVid(vR, S.T)) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (S.cmp === 'side') { g.drawImage(vR, viewB.x, viewB.y, viewB.w, viewB.h); return; }
  if (S.cmp === 'wipe') {
    const xw = view.x + S.wipeX * view.w;
    g.save(); g.beginPath(); g.rect(xw, view.y, view.x + view.w - xw, view.h); g.clip(); g.drawImage(vR, view.x, view.y, view.w, view.h); g.restore();
    $('#wipe').style.left = `${xw}px`; return;
  }
  // difference: |live - rendered|, brightened (an unchanged pixel is black)
  const W = Math.max(2, Math.round(view.w * dpr)), Hh = Math.max(2, Math.round(view.h * dpr));
  const off = drawCompare.c || (drawCompare.c = document.createElement('canvas')); off.width = W; off.height = Hh;
  const o = off.getContext('2d'); o.globalCompositeOperation = 'source-over';
  o.drawImage(screen, view.x * dpr, view.y * dpr, W, Hh, 0, 0, W, Hh);
  o.globalCompositeOperation = 'difference'; o.drawImage(vR, 0, 0, W, Hh);
  g.save(); g.filter = 'brightness(4) contrast(1.4)'; g.drawImage(off, view.x, view.y, view.w, view.h); g.restore();
}
$('#wipe').addEventListener('pointerdown', (e) => {
  const w = $('#wipe'), r = $('#monitor').getBoundingClientRect(); w.setPointerCapture(e.pointerId); e.stopPropagation();
  const mv = (ev) => { S.wipeX = Math.max(0, Math.min(1, (ev.clientX - r.left - view.x) / view.w)); };
  const up = () => { w.removeEventListener('pointermove', mv); w.removeEventListener('pointerup', up); };
  w.addEventListener('pointermove', mv); w.addEventListener('pointerup', up);
});

// ---------- notes ----------
function startNote(pin = null) {
  if (!S.segs.length) return;
  const wasPlaying = S.playing; pauseAll();
  if (!S.note) S.note = { shapes: [], pin: null, t: S.T, resume: wasPlaying };
  if (pin) S.note.pin = pin;
  S.note.strokes = S.note.shapes;   // (older tests and tools read .strokes)
  $('#noteForm').hidden = false;
  $('#noteHint').textContent = `#new · ${tcv(S.note.t)}${S.marks.in != null && S.marks.out != null ? ` · range ${mmss(S.marks.in)}–${mmss(S.marks.out)}` : ''}`;
  if (!('cands' in S.note)) { S.note.cands = onScreen(S.note.t); S.note.target = S.note.cands.length === 1 ? S.note.cands[0] : null; S.note.tag = null; }
  noteMeta();
  placeQuick(); drawOverlay();
  setTimeout(() => $('#noteText').focus(), 0);
}
const NOTE_TAGS = ['Wording', 'Timing', 'Colour', 'Remove', 'Add', 'Image', 'Design', 'Audio'];
const KIND_WORD = { graphic: 'graphic', caption: 'caption', cue: 'sound effect', broll: 'B-roll' };
/** M29: the tag chips and "about" line of the note composer (the one item on screen is attached; several = pick one). */
function noteMeta() {
  const n = S.note; if (!n) return;
  const tags = $('#noteTags'); tags.innerHTML = '';
  for (const t of NOTE_TAGS) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.dataset.tag = t; b.className = n.tag === t ? 'on' : ''; b.onclick = () => { n.tag = n.tag === t ? null : t; noteMeta(); $('#noteText').focus(); }; tags.append(b); }
  const box = $('#noteTarget'); box.innerHTML = ''; box.hidden = !n.cands.length;
  if (!n.cands.length) return;
  const lab = document.createElement('span');
  lab.textContent = n.cands.length === 1 ? 'About the only thing on screen:' : 'About which?';
  box.append(lab);
  const chip = (label, val, title) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title || ''; b.dataset.target = val ? val.id : ''; b.className = (n.target?.id || '') === (val?.id || '') ? 'on' : ''; b.onclick = () => { n.target = val; noteMeta(); $('#noteText').focus(); }; box.append(b); };
  for (const c of n.cands) chip(`${c.id} (${KIND_WORD[c.kind] || c.kind})`, c, c.text);
  chip('General note', null, 'not about one element');
}
function endNote() { const resume = S.note?.resume; S.note = null; $('#noteForm').hidden = true; $('#noteText').value = ''; $('#noteText').blur(); $$('.textin').forEach((x) => x.remove()); drawOverlay(); return resume; }
function hitShape(u, v) {
  const sh = S.note?.shapes || []; let best = -1, bd = 0.03;
  sh.forEach((s, i) => { for (const p of s.pts) { const d = Math.hypot(p[0] - u, p[1] - v); if (d < bd) { bd = d; best = i; } } });
  return best;
}
overlay.addEventListener('pointerdown', (e) => {
  if (S.cmp === 'wipe' && e.target.closest('.wipe')) return;
  const r = overlay.getBoundingClientRect(); const uv = (ev) => [(ev.clientX - r.left - view.x) / view.w, (ev.clientY - r.top - view.y) / view.h];
  const p0 = uv(e);
  if (p0[0] < -0.02 || p0[0] > 1.02 || p0[1] < -0.02 || p0[1] > 1.02) return;   // outside the picture
  if (!S.segs.length) return;
  if (S.tool === 'style') { styleAt(e, p0); return; }
  if (S.tool === 'note') { startNote({ x: p0[0], y: p0[1] }); return; }
  if (!S.note) startNote();
  if (S.tool === 'eraser') { const i = hitShape(...p0); if (i >= 0) { S.note.shapes.splice(i, 1); drawOverlay(); } return; }
  if (S.tool === 'marker') { S.note.shapes.push({ tool: 'marker', color: S.color, width: S.width, pts: [p0] }); drawOverlay(); placeQuick(); return; }
  if (S.tool === 'text') {
    $$('.textin').forEach((x) => x.remove());
    const inp = document.createElement('input'); inp.className = 'textin'; inp.placeholder = 'text, Enter';
    Object.assign(inp.style, { left: `${view.x + p0[0] * view.w}px`, top: `${view.y + p0[1] * view.h}px`, color: S.color });
    $('#monitor').append(inp); setTimeout(() => inp.focus(), 0);
    inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && inp.value.trim()) { S.note.shapes.push({ tool: 'text', color: S.color, width: S.width, pts: [p0], text: inp.value.trim() }); inp.remove(); drawOverlay(); placeQuick(); $('#noteText').focus(); } else if (ev.key === 'Escape') inp.remove(); };
    return;
  }
  const s = { tool: S.tool, color: S.color, width: S.width, pts: [p0] }; S.note.shapes.push(s); overlay.setPointerCapture(e.pointerId);
  const mv = (ev) => { const p = uv(ev); if (s.tool === 'pen') s.pts.push(p); else s.pts[1] = p; drawOverlay(); };
  const up = () => {
    overlay.removeEventListener('pointermove', mv); overlay.removeEventListener('pointerup', up);
    const far = s.pts.some(([u, v]) => Math.hypot(u - p0[0], v - p0[1]) > 0.01);
    if (!far) { S.note.shapes.pop(); S.note.pin = { x: p0[0], y: p0[1] }; }
    drawOverlay(); placeQuick(); $('#noteText').focus();
  };
  overlay.addEventListener('pointermove', mv); overlay.addEventListener('pointerup', up);
});
async function saveNote() {
  const n = S.note; if (!n) return;
  const text = $('#noteText').value.trim();
  if (!text && !n.shapes.length && !n.pin) return toast('Write something or draw on the frame.');
  let drawing = null, bbox = null;
  if (n.shapes.length || n.pin) {
    const [ow, oh] = outDims(); const sc = 1080 / oh; const W = Math.round(ow * sc), Hh = 1080;
    const c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d');
    paintShapes(g, n, 0, 0, W, Hh, 4);
    drawing = c.toDataURL('image/png');
    const pts = n.shapes.flatMap((s) => s.pts);
    if (pts.length) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys)); bbox = { x: x0, y: y0, w: Math.min(1, Math.max(...xs)) - x0, h: Math.min(1, Math.max(...ys)) - y0 }; }
  }
  const range = S.marks.in != null && S.marks.out != null && S.marks.out > S.marks.in;
  $('#noteSave').disabled = true; $('#noteSave').textContent = 'Saving…';
  try {
    await api('POST', `/api/job/${encodeURIComponent(S.job)}/notes`, { t: range ? S.marks.in : n.t, t2: range ? S.marks.out : null, text, pin: n.pin, bbox, drawing, tag: n.tag || null, target: n.target?.id || null, targetKind: n.target?.kind || null });
    const resume = endNote(); S.marks = { in: null, out: null }; updRange(); tab('notes'); await refreshNotes(); if (resume) play();
  } catch (e) { toast(e.message); }
  $('#noteSave').disabled = false; $('#noteSave').textContent = 'Save note';
}
// ---------- M29: typed edits on what is on screen (a caption's text, a graphic's lines, mute a cue, remove the I-O range) ----------
function closeEdit() { const f = $('#editForm'); f.hidden = true; f.innerHTML = ''; f.classList.remove('lookf'); }
function openEdit() {
  if (!S.B || !S.segs.length) return;
  if (dirty()) return toast('Apply or revert your cut edits first.');
  pauseAll(); endNote();
  const T = S.T, f = $('#editForm'), on = onScreen(T); f.innerHTML = '';
  const el = (tag, props = {}, kids = []) => { const x = Object.assign(document.createElement(tag), props); x.append(...kids); return x; };
  f.append(el('div', { className: 'qh', textContent: `Edit what is on screen · ${tcv(T)}` }));
  const go = async (body, btn) => {
    btn.disabled = true;
    try {
      const r = await api('POST', `/api/job/${encodeURIComponent(S.job)}/edits`, body);
      const e = r.edits[0]; closeEdit();
      S.B.edits = [...(S.B.edits || []), ...r.edits]; renderNotes(); tab('notes');
      toast(`Edit ${e.id} saved. ${r.render ? `Re-rendering (${r.cmds.join(', then ')})` : r.waiting ? 'It renders after the current render' : ''}; it is checked in the new preview when that ends.`);
    } catch (err) { btn.disabled = false; toast(err.message); }
  };
  let any = false;
  for (const it of on.filter((i) => i.kind === 'caption')) {
    any = true; const ta = el('textarea', { rows: 2, value: it.text, id: 'edCap' }); ta.dataset.target = it.id;
    const b = el('button', { className: 'primary sm', textContent: 'Change caption', id: 'edCapGo' }); b.onclick = () => go({ type: 'caption-text', target: it.id, to: ta.value }, b);
    f.append(el('h5', { textContent: `Caption ${it.id}` }), ta, el('div', { className: 'row' }, [b]));
  }
  for (const it of on.filter((i) => i.kind === 'graphic' && !i.plan && i.items?.length)) {
    any = true; const ins = it.items.map((t) => el('input', { type: 'text', value: t, className: 'edLine' }));
    const b = el('button', { className: 'primary sm', textContent: 'Change graphic text' }); b.dataset.target = it.id; b.onclick = () => go({ type: 'graphic-text', target: it.id, to: ins.map((i) => i.value) }, b);
    f.append(el('h5', { textContent: `Graphic ${it.id}${it.sub ? ` (${it.sub})` : ''}` }), ...ins, el('div', { className: 'row' }, [b]));
  }
  for (const it of on.filter((i) => i.kind === 'cue')) {
    any = true; const b = el('button', { className: 'sm', textContent: it.muted ? 'Muted' : 'Mute it', disabled: it.muted }); b.dataset.target = it.id; b.onclick = () => go({ type: 'sfx-mute', target: it.id }, b);
    f.append(el('h5', { textContent: `Sound effect ${it.id}: ${it.text}` }), el('div', { className: 'row' }, [b]));
  }
  if (S.marks.in != null && S.marks.out != null && S.marks.out > S.marks.in) {
    any = true; const a = S.marks.in, z = S.marks.out, b = el('button', { className: 'sm danger', textContent: `Remove ${mmss(a)}–${mmss(z)} from the cut`, id: 'edRemove' });
    b.onclick = () => go({ type: 'remove', target: { from: a, to: z } }, b);
    f.append(el('h5', { textContent: 'The I–O range' }), el('div', { className: 'row' }, [b]));
  }
  if (!any) f.append(el('div', { className: 'dim small', textContent: 'Nothing here to edit by typing (no caption, graphic or sound effect on screen; mark I and O to remove a stretch). Leave a note instead (N).' }));
  const x = el('button', { className: 'sm ghost', textContent: 'Close' }); x.onclick = closeEdit;
  f.append(el('div', { className: 'row' }, [el('span', { className: 'spacer' }), x]), el('div', { className: 'qf', textContent: 'Each edit is applied, re-rendered and checked in the new preview: it shows "done" only when the change is really there.' }));
  f.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') closeEdit(); };   // BE1 low: one handler (addEventListener stacked one per open)
  f.hidden = false; setTimeout(() => f.querySelector('textarea, input')?.focus(), 0);
}
// ---------- Style: click a graphic or caption, change its look (live), save → only that graphic re-renders ----------
const MGf = () => { try { const M = gfxFrame.contentWindow?.MG; return M?.ready ? M : null; } catch { return null; } };
const sameObj = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
/** Where the selected graphic is in the monitor (the blue outline). */
function drawSel() {
  const box = $('#selBox'), L = S.look, M = MGf();
  const b = L?.kind === 'graphic' && M && gfxLive() ? M.boxOf(L.id) : null;
  if (!b || !S.B?.gfx) { box.hidden = true; return; }
  const k = view.w / S.B.gfx.W; box.hidden = false;
  Object.assign(box.style, { left: `${view.x + (b.x - GPAD) * k - 3}px`, top: `${view.y + (b.y - GPAD) * k - 3}px`, width: `${b.w * k + 2}px`, height: `${b.h * k + 2}px` });
}
function lookPreview() {
  const L = S.look, M = MGf(); if (!L || !M) return;
  if (L.kind === 'graphic') {
    clearTimeout(L.tm); L.tm = setTimeout(async () => { try { await M.restyle(L.id, L.cur); M.seek(S.T); drawSel(); } catch (e) { toast(e.message); } }, 60);
  } else if (M.caps?.layer) {   // captions: an approximate live preview (size + height); the render places every phrase exactly
    const H = S.B.gfx.H, y0 = L.base.y ?? 0.765, k = L.cur.scale / (L.base.scale || 1);
    Object.assign(M.caps.layer.style, { transformOrigin: `50% ${(y0 * 100).toFixed(1)}%`, transform: `translateY(${((L.cur.y - y0) * H).toFixed(0)}px) scale(${k.toFixed(3)})` });
  }
}
function closeLook(keep = false) {
  const L = S.look; S.look = null; $('#selBox').hidden = true;
  const M = MGf();
  if (L && M && !keep) { if (L.kind === 'graphic') (L.vers && L.pick !== L.pick0 ? showVersion(L, L.pick0) : M.restyle(L.id, L.base)).then(() => M.seek(S.T)).catch(() => {}); else if (M.caps?.layer) M.caps.layer.style.transform = ''; }
  if (!$('#editForm').hidden && $('#editForm').classList.contains('lookf')) closeEdit();
}
/** Show version n of the graphic in the look panel live (its own look, its own layout: a split moves the face too). */
async function showVersion(L, n) {
  const M = MGf(), v = L.vers?.[n]; if (!M || !v) return;
  const sg = S.B.gfx.graphics.find((y) => y.id === L.id);
  if (sg) for (const k of ['template', 'variant', 'layout', 'region', 'reframe', 'panel', 'look', 'params', 'title', 'items']) sg[k] = v[k] ?? null;   // reframeAt reads this: the live picture follows
  if (sg) { if (!('fg0' in sg)) sg.fg0 = sg.fg || null; sg.fg = v.presenter ? sg.pfg || null : v.behind ? sg.fg0 : (sg.fg0 && !sg.behind ? null : sg.fg0); }   // the cut-out presenter layer follows the version
  L.base = v.look || {}; L.cur = JSON.parse(JSON.stringify(L.base));
  $('#editForm').querySelectorAll('.lk input').forEach((i) => { const k = i.dataset.key; i.value = L.cur[k] ?? (k === 'dx' || k === 'dy' ? 0 : 1); i.nextSibling.textContent = k === 'dx' || k === 'dy' ? `${+i.value > 0 ? '+' : ''}${Math.round(i.value * 100)}` : `${Math.round(i.value * 100)}%`; });
  try { await M.swap(L.id, v); seek(S.T); drawSel(); } catch (e) { toast(e.message); }
}
/** Open the look panel for a graphic (id) or for the captions. */
function openLook(kind, id = null) {
  if (!S.B?.gfx) return toast('No graphics yet: render them first.');
  if (dirty()) return toast('Apply or revert your cut edits first.');
  pauseAll(); endNote(); if (S.look) closeLook();
  if (S.mode === 'rendered') setMode('live');
  if (!S.gfxOn) { S.gfxOn = true; $('#gfxBtn').classList.add('on'); }
  const M = MGf(); if (!M) return toast('The graphics are still loading; try again in a second.');
  const B = M.bundle || {}, f = $('#editForm'); f.innerHTML = ''; f.classList.add('lookf');
  const el = (tag, props = {}, kids = []) => { const x = Object.assign(document.createElement(tag), props); x.append(...kids); return x; };
  const toks = Object.entries(B.design?.colors || {}).filter(([, v]) => typeof v === 'string');
  let L;
  if (kind === 'graphic') {
    const x = M.graphics.find((y) => y.g.id === id); if (!x) return toast(`${id} is not in the live graphics.`);
    const base = x.g.look || {}; L = S.look = { kind, id, base, cur: JSON.parse(JSON.stringify(base)), panel: !!x.g.panel };
    const T = x.g.on + Math.min(x.g.dur - 0.05, Math.max(0, x.holdT ?? 0.6)); if (S.T < x.g.on + 0.2 || S.T >= x.g.off) seek(T);
    f.append(el('div', { className: 'qh', textContent: `Style ${id}${x.g.template ? ` · ${x.g.template}` : ''}${L.panel ? ' · full screen' : ''}` }));
    const sg = (B.graphics || []).find((y) => y.id === id);   // the full spec (the iframe's bundle): versions ride in altSpecs
    if (sg?.choices?.length > 1) {   // versions: click to see each one in place; Save keeps the one on screen
      L.pick0 = L.pick = sg.choice || ''; L.vers = { [L.pick]: { ...sg }, ...(sg.altSpecs || {}) };
      const row = el('div', { className: 'vers' });
      const paint = () => row.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.n === L.pick));
      for (const c of sg.choices) {
        const b = el('button', { className: 'sm', textContent: c.label }); b.dataset.n = c.name;
        b.onclick = async () => { if (L.pick === c.name) return; L.pick = c.name; paint(); await showVersion(L, c.name); };
        row.append(b);
      }
      paint(); f.append(el('h5', { textContent: 'Version (click to compare)' }), row);
    }
  } else {
    const c = B.captions || {}, base = { scale: c.scale || 1, y: c.y ?? B.design?.captions?.y ?? 0.765 };
    L = S.look = { kind: 'captions', id: 'captions', base, cur: { ...base } };
    f.append(el('div', { className: 'qh', textContent: 'Style the captions (all of them)' }));
  }
  const slider = (label, key, min, max, step, fmt, def) => {
    const v = L.cur[key] ?? def, inp = el('input', { type: 'range', min, max, step, value: v }), out = el('output', { textContent: fmt(+v) });
    inp.dataset.key = key;
    inp.oninput = () => { L.cur[key] = +inp.value; out.textContent = fmt(+inp.value); lookPreview(); };
    inp.ondblclick = () => { inp.value = def; inp.oninput(); };
    return el('label', { className: 'lk', title: 'Double-click to reset' }, [el('span', { textContent: label }), inp, out]);
  };
  const pct = (v) => `${Math.round(v * 100)}%`, off = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
  if (kind === 'graphic') {
    f.append(slider('Text size', 'text', 0.6, 1.8, 0.02, pct, 1), slider(L.panel ? 'Card size' : 'Size', 'size', 0.5, L.panel ? 1.1 : 1.6, 0.02, pct, 1),
      slider('Left/right', 'dx', -0.4, 0.4, 0.005, off, 0), slider('Up/down', 'dy', -0.4, 0.4, 0.005, off, 0));
    const swatches = (label, get, set) => {
      const row = el('div', { className: 'sw' });
      const paint = () => row.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.n || null) === (get() || null)));
      const mk = (name, val) => { const b = el('button', { title: name || 'brand default', className: name ? '' : 'def', textContent: name ? '' : 'Default' }); if (val) b.style.background = val; b.onclick = () => { set(name); paint(); lookPreview(); }; b.dataset.n = name || ''; return b; };
      row.append(mk(null), ...toks.map(([n, v]) => mk(n, v))); paint();
      return [el('h5', { textContent: label }), row];
    };
    const setColor = (k) => (n) => { const cs = { ...(L.cur.colors || {}) }; if (n && n !== k) cs[k] = n; else delete cs[k]; if (Object.keys(cs).length) L.cur.colors = cs; else delete L.cur.colors; };
    f.append(...swatches('Background', () => L.cur.bg, (n) => { if (n) L.cur.bg = n; else delete L.cur.bg; }),
      ...swatches('Highlight colour (accent)', () => L.cur.colors?.accent, setColor('accent')),
      ...swatches('Text colour', () => L.cur.colors?.ink, setColor('ink')));
  } else {
    f.append(slider('Size', 'scale', 0.6, 1.8, 0.02, pct, L.base.scale || 1), slider('Height', 'y', 0.45, 0.8, 0.005, pct, L.base.y));
  }
  const save = el('button', { className: 'primary sm', textContent: 'Save & render' }), reset = el('button', { className: 'sm', textContent: 'Reset' }), x = el('button', { className: 'sm ghost', textContent: 'Cancel' });
  reset.title = kind === 'graphic' ? 'Back to how the brand kit draws it (then Save to keep that)' : 'Back to the style default';
  reset.onclick = () => {
    L.cur = L.kind === 'graphic' ? {} : { scale: 1, y: B.design?.captions?.y ?? 0.765 };
    f.querySelectorAll('.lk input').forEach((i) => { const k = i.dataset.key; i.value = L.cur[k] ?? (k === 'dx' || k === 'dy' ? 0 : 1); i.nextSibling.textContent = (k === 'dx' || k === 'dy' ? off : pct)(+i.value); });
    f.querySelectorAll('.sw button').forEach((b) => b.classList.toggle('on', !b.dataset.n));
    lookPreview();
  };
  x.onclick = () => closeLook();
  save.onclick = async () => {
    const clean = (o) => JSON.parse(JSON.stringify(o || {}));
    const vChanged = L.vers && L.pick !== L.pick0;
    if (sameObj(clean(L.cur), clean(L.base)) && !vChanged) return closeLook();
    save.disabled = true;
    try {
      if (vChanged) {
        const r = await api('POST', `/api/job/${encodeURIComponent(S.job)}/edits`, { type: 'graphic-pick', target: L.id, to: L.pick });
        S.B.edits = [...(S.B.edits || []), ...r.edits];
        if (sameObj(clean(L.cur), clean(L.base))) { closeLook(true); return toast(`Saved (${r.edits[0].id}): ${L.id} uses that version. ${r.render ? `Re-rendering ${L.id}` : r.waiting ? 'It renders after the current render' : ''}.`); }
      }
      const body = L.kind === 'graphic' ? { type: 'graphic-look', target: L.id, to: clean(L.cur) } : { type: 'caption-look', to: clean(L.cur) };
      const r = await api('POST', `/api/job/${encodeURIComponent(S.job)}/edits`, body);
      S.B.edits = [...(S.B.edits || []), ...r.edits]; closeLook(true);
      toast(`Saved (${r.edits[0].id}). ${r.render ? (L.kind === 'graphic' ? `Re-rendering ${L.id} only` : 'Re-rendering the captions') : r.waiting ? 'It renders after the current render' : ''}.`);
    } catch (err) { save.disabled = false; toast(err.message); }
  };
  f.append(el('div', { className: 'row' }, [save, reset, el('span', { className: 'spacer' }), x]),
    el('div', { className: 'qf', textContent: kind === 'graphic' ? 'Colours come from your brand kit. Text stays inside its box and the graphic stays inside the safe area. With the Style tool (Y) you can also drag the graphic in the picture.' : 'The preview is close; the render places every phrase exactly (below the face, clear of graphics, inside the platform safe area).' }));
  f.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') closeLook(); };
  f.hidden = false; drawSel();
}
/** Style tool: click in the picture → the graphic (or caption) there; drag a graphic to move it. */
function styleAt(e, p0) {
  const M = MGf(); if (!M || !gfxLive()) { toast(S.mode === 'rendered' ? 'Switch to Live edit to style graphics.' : 'Turn graphics on (Shift+G) to style them.'); return; }
  const G = S.B.gfx, px = p0[0] * G.W + GPAD, py = p0[1] * G.H + GPAD, id = M.hitAt(px, py);
  if (!id) {
    const ci = M.capInspect?.(); const hitCap = ci?.texts?.some((t) => px >= t.x - 20 && px <= t.x + t.w + 20 && py >= t.y - 20 && py <= t.y + t.h + 20);
    if (hitCap) return openLook('captions');
    return toast('Nothing to style there: click a graphic or a caption.');
  }
  if (S.look?.id !== id) openLook('graphic', id);
  const L = S.look; if (!L) return;
  const x = M.graphics.find((y) => y.g.id === id), k = view.w / G.W, x0 = e.clientX, y0 = e.clientY, d0 = { dx: L.cur.dx || 0, dy: L.cur.dy || 0 };
  let moved = false;
  const mv = (ev) => {
    const ddx = (ev.clientX - x0) / k, ddy = (ev.clientY - y0) / k; if (Math.hypot(ddx, ddy) > 3) moved = true; if (!moved) return;
    x.el.style.translate = `${ddx.toFixed(0)}px ${ddy.toFixed(0)}px`; drawSel();
  };
  const up = (ev) => {
    overlay.removeEventListener('pointermove', mv); overlay.removeEventListener('pointerup', up);
    if (!moved) return;
    const ddx = (ev.clientX - x0) / k, ddy = (ev.clientY - y0) / k;
    for (const [key, v] of [['dx', d0.dx + ddx / G.W], ['dy', d0.dy + ddy / G.H]]) { const i = $(`#editForm .lk input[data-key="${key}"]`); if (i) { i.value = v.toFixed(4); i.oninput(); } else L.cur[key] = +v.toFixed(4); }
  };
  overlay.setPointerCapture(e.pointerId); overlay.addEventListener('pointermove', mv); overlay.addEventListener('pointerup', up);
}
// ---------- M29: "Approve + these notes": the drafts go to Claude as the last notes, the review is approved, the export follows ----------
function renderFinalBtn(drafts) {
  const b = $('#approveFinalBtn'); if (!b) return;
  const rv = S.B?.stages?.find((s) => s.key === 'review');
  b.hidden = !S.B?.cut || !rv || ['todo', 'skipped', 'approved'].includes(rv.status);
  if (!S.finalArm) b.lastChild.textContent = drafts ? ` Approve + these ${drafts} note(s)` : ' Approve (no notes)';
}
async function approveFinal() {
  const b = $('#approveFinalBtn'), typed = $('#noteText').value.trim();
  if (S.note && typed) await saveNote();
  const drafts = (S.B.notes || []).filter((n) => n.status === 'draft').length;
  if (!S.finalArm) { S.finalArm = true; b.lastChild.textContent = drafts ? ` Click again: approve + send ${drafts} last note(s)` : ' Click again: approve now'; setTimeout(() => { S.finalArm = false; renderFinalBtn((S.B.notes || []).filter((n) => n.status === 'draft').length); }, 5000); return; }
  S.finalArm = false;
  try {
    const r = await api('POST', `/api/job/${encodeURIComponent(S.job)}/approve-final`, {});
    toast(r.finalNotes.length ? `Approved. Claude applies your ${r.finalNotes.length} last note(s), then exports (no new review round).` : 'Approved: Claude exports it.');
    await refreshNotes();
  } catch (e) { toast(e.message); }
}
async function sendNotes() {
  try { const r = await api('POST', `/api/job/${encodeURIComponent(S.job)}/send`); toast(r.listening ? `Sent ${r.sent.length} note(s): Claude is on it.` : `Sent ${r.sent.length} note(s). Claude will get them the next time it checks (tell it "check my notes").`); } catch (e) { toast(e.message); }
}
function copyComments() {
  const L = [`# Benefic Studio notes: ${S.job} (v${S.B.version})`, ''];
  for (const n of S.B.notes.filter((x) => !['approved'].includes(x.status))) L.push(`- ${n.id} [${mmss(n.t)}${n.t2 != null ? `–${mmss(n.t2)}` : ''}] (${n.status}) ${n.text || '(drawing)'}${n.said ? ` — said: "${n.said}"` : ''}${n.frame ? ` — frame: projects/${S.job}/${n.frame}` : ''}`);
  if (dirty()) L.push('', 'Unsaved edits (segments in play order, source seconds); put into plan/cut-plan.json "segments" with in/out:', '```json', JSON.stringify(S.segs.map(({ clip, in: i, out, why }) => ({ clip, in: +i.toFixed(3), out: +out.toFixed(3), why })), null, 1), '```');
  navigator.clipboard.writeText(L.join('\n')).then(() => toast('Copied. Paste it into Claude.'), () => toast('Copy failed'));
}

// ---------- ask ----------
function showAsk(q) {
  const m = $('#ask'); if (!q?.question) { m.hidden = true; return; }
  $('#askQ').textContent = q.question; const box = $('#askOpts'); box.innerHTML = '';
  for (const o of q.options || []) {
    const b = document.createElement('button'); b.innerHTML = `<b></b><div class="muted small"></div>`; b.querySelector('b').textContent = o.label; b.querySelector('div').textContent = o.detail || '';
    if (o.image) { const img = document.createElement('img'); img.src = media(o.image); b.append(img); }
    b.onclick = () => answer(q.id, o.label, ''); box.append(b);
  }
  $('#askSend').onclick = () => answer(q.id, 'other', $('#askText').value);
  m.hidden = false;
}
async function answer(id, label, text) { try { await api('POST', `/api/job/${encodeURIComponent(S.job)}/ask/answer`, { id, label, text }); $('#ask').hidden = true; } catch (e) { toast(e.message); } }

// ---------- editing ----------
function pushUndo() { S.undo.push(JSON.stringify(S.segs)); if (S.undo.length > 200) S.undo.shift(); }
function edited() { if (S.mode === 'rendered') setMode('live'); renderScript(); updateEditBar(); renderTop(); seek(S.T); }
function updateEditBar() {
  const d = dirty(), busy = !!S.B?.render?.running && false;
  $('#applyBtn').disabled = !d || busy || ($('#renderLine').textContent || '').startsWith('⏳');
  $('#revertBtn').disabled = !d; $('#undoBtn').disabled = !S.undo.length;
  $('#delBtn').disabled = S.sel < 0;
  $('#dirty').textContent = d ? `● unsaved edits · ${mmss(total())} (was ${mmss(JSON.parse(S.base).reduce((a, s) => a + s[2] - s[1], 0))})` : '';
  $$('#modeSeg button')[1].disabled = !S.B?.cut || d;
}
function split() {
  if (!S.segs.length) return;
  const k = segAt(S.T), st = starts(), s = S.segs[k], at = snap(s.in + (S.T - st[k]));
  if (at - s.in < 2 / S.fps || s.out - at < 2 / S.fps) return toast('Too close to an edge to split.');
  pushUndo(); S.segs.splice(k, 1, { ...s, out: at }, { ...s, in: at }); S.sel = k + 1; edited();
}
function removeSel() {
  if (S.sel < 0 || S.segs.length <= 1) return;
  pushUndo(); S.segs.splice(S.sel, 1); S.sel = -1; edited();
}
function undo() { if (!S.undo.length) return; S.segs = JSON.parse(S.undo.pop()); S.sel = -1; edited(); }
function revert() { if (!dirty()) return; pushUndo(); openJob(S.job, true); }
async function applyEdits() {
  if (!dirty()) return;
  const note = prompt('What did you change? (kept with the version)', 'trimmed in the Studio') ?? null; if (note === null) return;
  try {
    pauseAll();
    await api('POST', `/api/job/${encodeURIComponent(S.job)}/edit`, { segments: S.segs.map(({ clip, in: i, out, why }) => ({ clip, in: i, out, why })), note, verify: $('#verifyChk').checked });
    S.baseBefore = S.base;   // BE1 #33: put back if the render fails, so the edits stay unsaved and Apply can retry
    S.base = JSON.stringify(S.segs.map(({ clip, in: i, out }) => [clip, +i.toFixed(3), +out.toFixed(3)]));   // the render will bring it back as the new version
    $('#renderLine').textContent = '⏳ rendering…'; updateEditBar();
  } catch (e) { toast(e.message); }
}

// ---------- timeline (M21: VideoHub's rows: 128 px headers with a colour bar, M/S on the sound rows, click a name to fold it to
// 14 px, a 24 px ruler with frame ticks, the I/O range band, a flagged playhead, a hover line, follow mode, an overview bar) ----------
const GUT = 128, FOLD = 14;
const LANE_DEF = [
  ['', 24, 'ruler', '#121318'], ['VIDEO', 40, 'video', '#8f8f9a'], ['B-ROLL', 18, 'broll', '#c9a86a'], ['GFX', 22, 'gfx', '#609cff'], ['CAPS', 20, 'caps', '#d9a521'],
  ['WORDS', 26, 'words', '#a7abb4'], ['VOICE', 30, 'voice', '#46c480'], ['MUSIC', 24, 'music', '#5f8fe0'], ['SFX', 24, 'sfx', '#c9a86a'], ['CUTS', 18, 'cuts', '#f2836b'], ['NOTES', 20, 'notes', '#e6c14d'],
];
let LANES = LANE_DEF;
function lanes() { LANES = LANE_DEF.map(([l, h, k, c]) => [l, k !== 'ruler' && S.collapsed[k] ? FOLD : h, k, c]); return LANES; }
const laneY = (name) => { let y = 0; for (const l of lanes()) { if (l[2] === name) return [y, l[1]]; y += l[1]; } return [0, 0]; };
const tx = (T) => GUT + (T - S.scroll) * S.zoom;
const fromX = (x) => S.scroll + (x - GUT) / S.zoom;
const NOTE_COL = { draft: '#e6c14d', sent: '#7fa8ff', claude: '#f08a3c', fixed: '#46c480', approved: '#3a7d58', wontfix: '#e85454', reopened: '#e85454' };
function fitZoom() { const w = (tl.clientWidth || 1000) - GUT - 10; S.zoom = Math.max(0.5, w / Math.max(5, total())); S.scroll = 0; syncZoomSlider(); drawTL(); drawOverview(); }
function zoomAt(f, x = null) { const at = x == null ? S.T : fromX(x), px = x == null ? tx(S.T) : x; S.zoom = Math.max(0.3, Math.min(800, S.zoom * f)); S.scroll = at - (px - GUT) / S.zoom; syncZoomSlider(); drawTL(); drawOverview(); }
function zoomToRange() {   // Z: the I/O range, else ±5 s around the playhead
  const a = S.marks.in != null && S.marks.out != null ? S.marks.in : S.T - 5, b = S.marks.in != null && S.marks.out != null ? S.marks.out : S.T + 5;
  const w = (tl.clientWidth || 1000) - GUT - 20; S.zoom = Math.max(0.3, Math.min(800, w / Math.max(0.5, b - a))); S.scroll = a - 10 / S.zoom; syncZoomSlider(); drawTL(); drawOverview();
}
function syncZoomSlider() {   // slider 0-100: span = dur · (2/dur)^(v/100) (VideoHub)
  const sl = $('#zoomSlider'); if (!sl) return; const dur = Math.max(2.5, total()), span = ((tl.clientWidth || 1000) - GUT) / S.zoom;
  sl.value = String(Math.max(0, Math.min(100, Math.round((100 * Math.log(span / dur)) / Math.log(2 / dur)))));
}
function rulerStep() { const c = [1 / S.fps, 2 / S.fps, 5 / S.fps, 10 / S.fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200]; return c.find((s) => s * S.zoom >= 80) || 1200; }
function fmtRuler(t, step) { if (step < 1) { const f = Math.round(t * S.fps); return step < 0.5 ? `${Math.floor(t)}s+${f % Math.round(S.fps)}f` : `${t.toFixed(1)}s`; } return mmss(t).replace(/\.0$/, ''); }
function drawTL() {
  if (!S.B || !S.active) return;
  if (!(S.zoom > 0) || !isFinite(S.zoom)) S.zoom = Math.max(0.5, ((tl.clientWidth || 1000) - GUT - 10) / Math.max(5, total()));
  const g = tl.getContext('2d'), dpr = devicePixelRatio || 1, W = tl.clientWidth, H = tl.clientHeight;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#16171c'; g.fillRect(0, 0, W, H);
  const st = starts(), T1 = fromX(W);
  // rows: alternating stripes; headers with a colour bar, the name, M/S on sound rows
  let y = 0, i = 0; S.laneTops = [];
  for (const [label, h, kind, col] of lanes()) {
    S.laneTops.push([kind, y, h]);
    if (kind === 'ruler') { g.fillStyle = '#121318'; g.fillRect(0, 0, W, h); g.fillStyle = '#0d0e11'; g.fillRect(0, 0, GUT, h); g.fillStyle = '#70747e'; g.font = '10px Inter, "Segoe UI", sans-serif'; g.fillText(S.follow ? 'follow' : '', 10, 15); y += h; continue; }
    g.fillStyle = i++ % 2 ? '#14151a' : '#17181e'; g.fillRect(GUT, y, W - GUT, h);
    g.fillStyle = '#121317'; g.fillRect(0, y, GUT, h); g.fillStyle = '#22242a'; g.fillRect(0, y + h - 1, W, 1);
    g.fillStyle = col; g.fillRect(4, y + 3, 3, h - 6);
    g.fillStyle = S.collapsed[kind] ? '#70747e' : '#eceef1'; g.font = `600 ${h <= FOLD ? 9 : 11}px Inter, "Segoe UI", sans-serif`; g.fillText(label, 13, y + h / 2 + (h <= FOLD ? 3 : 4));
    const stem = { voice: 'voice', music: 'music', sfx: 'sfx' }[kind];
    if (stem && snd.B && h > FOLD) {
      for (const [k2, on, xx] of [['M', snd.mute[stem], GUT - 50], ['S', snd.solo === stem, GUT - 26]]) {
        g.fillStyle = on ? (k2 === 'M' ? '#f3b54a' : '#7fa8ff') : '#1d1f25'; g.strokeStyle = '#2d3038'; g.lineWidth = 1;
        g.beginPath(); g.roundRect(xx, y + h / 2 - 8, 20, 16, 4); g.fill(); g.stroke();
        g.fillStyle = on ? '#141518' : '#a7abb4'; g.font = '700 10px Inter, sans-serif'; g.fillText(k2, xx + 6, y + h / 2 + 4);
      }
    }
    y += h;
  }
  g.fillStyle = '#22242a'; g.fillRect(GUT - 1, 0, 1, H);
  g.save(); g.beginPath(); g.rect(GUT, 0, W - GUT, H); g.clip();
  // ruler: ticks at a step with >= 80 px between labels, minor ticks between
  const step = rulerStep(), minor = step / 5;
  g.fillStyle = '#4a4d58';
  for (let t = Math.floor(S.scroll / minor) * minor, n = 0; t < T1 && n < 4000; t += minor, n++) { const x = tx(t); g.fillRect(Math.round(x), 18, 1, 6); }
  g.font = '10px Inter, "Segoe UI", sans-serif';
  for (let t = Math.max(0, Math.floor(S.scroll / step) * step), n = 0; t < T1 && n < 2000; t += step, n++) { const x = tx(t); g.fillStyle = '#4a4d58'; g.fillRect(Math.round(x), 10, 1, 14); g.fillStyle = '#8c8f9a'; g.fillText(fmtRuler(t, step), x + 4, 11); }
  if (total()) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(tx(total()), 0, W, H); }
  // I/O range band (yellow) with diamonds on the ruler
  if (S.marks.in != null) {
    const a = tx(S.marks.in), b = S.marks.out != null ? tx(S.marks.out) : a;
    g.fillStyle = 'rgba(255,216,61,.12)'; g.fillRect(a, 0, Math.max(2, b - a), H);
    g.fillStyle = '#ffd83d'; for (const xx of S.marks.out != null ? [a, b] : [a]) { g.beginPath(); g.moveTo(xx, 14); g.lineTo(xx + 5, 19); g.lineTo(xx, 24); g.lineTo(xx - 5, 19); g.fill(); }
  }
  const [vy, vh] = laneY('video');
  if (vh > FOLD) S.segs.forEach((s, k) => {   // video lane: filmstrip per segment
    const x0 = tx(st[k]), x1 = tx(st[k + 1]); if (x1 < GUT || x0 > W) return;
    const c = S.B.clips[s.clip], fm = c?.filmstrip, img = S.film[S.job + s.clip];
    g.save(); g.beginPath(); g.rect(x0, vy + 2, x1 - x0, vh - 4); g.clip();
    g.fillStyle = '#25272e'; g.fillRect(x0, vy + 2, x1 - x0, vh - 4);
    if (fm && img?.complete && img.naturalWidth) {
      const rot = c.rotate || 0, tw = (rot % 180 ? fm.tileH / fm.tileW : fm.tileW / fm.tileH) * (vh - 4);
      for (let x = Math.max(x0, GUT - tw); x < Math.min(x1, W); x += tw) {
        const src = s.in + fromX(x) - st[k], ii = Math.min(fm.count - 1, Math.max(0, Math.floor(src / fm.per)));
        const sx = (ii % fm.cols) * fm.tileW, sy = Math.floor(ii / fm.cols) * fm.tileH;
        g.save(); g.translate(x + tw / 2, vy + vh / 2); g.rotate(rot * Math.PI / 180);
        const [dw, dh] = rot % 180 ? [vh - 4, tw] : [tw, vh - 4];
        g.drawImage(img, sx, sy, fm.tileW, fm.tileH, -dw / 2, -dh / 2, dw, dh); g.restore();
      }
    }
    g.restore();
    g.strokeStyle = k === S.sel ? '#e8cc5c' : '#0d0e11'; g.lineWidth = k === S.sel ? 2 : 1; g.strokeRect(x0 + 0.5, vy + 2.5, x1 - x0 - 1, vh - 5);
    g.fillStyle = 'rgba(236,238,241,.85)'; g.fillRect(x0, vy + 2, 3, vh - 4); g.fillRect(x1 - 3, vy + 2, 3, vh - 4);   // drag handles
  });
  else S.segs.forEach((s, k) => { const x0 = tx(st[k]), x1 = tx(st[k + 1]); g.fillStyle = k % 2 ? '#5a5d68' : '#70747e'; g.fillRect(x0, vy + 3, x1 - x0 - 1, vh - 6); });
  // M6 beats: GFX (overlay / fullscreen) and B-ROLL lanes, from the timed beat map (cut clock; hidden while edits are unsaved)
  const P = !dirty() ? S.B.plan : null;
  if (P?.beats) {
    for (const b of P.beats.filter((x) => x.treatment !== 'face')) {
      const [ly, lh] = laneY(b.treatment === 'broll' ? 'broll' : 'gfx');
      // B-roll: where it really plays (the rendered spec, after any slide), and the ghost while it is being dragged
      const sb = b.treatment === 'broll' ? S.B.gfx?.broll?.find((x) => x.id === b.id) : null, dd = S.brollDrag?.id === b.id ? S.brollDrag.d : 0;
      const a = tx((sb ? sb.on : b.on) + dd), z = tx((sb ? sb.off : b.off) + dd); if (z < GUT || a > W) continue;
      if (dd) { g.strokeStyle = '#c9a86a'; g.setLineDash([3, 3]); g.strokeRect(tx(sb.on), ly + 2, Math.max(2, tx(sb.off) - tx(sb.on)), lh - 4); g.setLineDash([]); }
      g.fillStyle = b.treatment === 'overlay' ? '#3d63b0' : b.treatment === 'fullscreen' ? '#7a5cc4' : '#9c7a35';
      g.beginPath(); g.roundRect(a, ly + 2, Math.max(2, z - a), lh - 4, 3); g.fill();
      if (lh > FOLD) { g.fillStyle = '#fff'; g.font = '10px Inter, sans-serif'; const label = `${b.id} ${b.kind || ''}`; if (z - a > g.measureText(label).width + 6) g.fillText(label, a + 4, ly + lh - 6); }
      g.fillStyle = '#ffffffcc'; g.fillRect(tx(b.anchor.t), ly + 1, 1, lh - 2);   // the anchor word
    }
  }
  if (S.B.gfx?.captions?.length && !dirty()) {   // M7 caption phrases (grey = hidden there, e.g. under a full-screen graphic)
    const [cy, ch] = laneY('caps'); g.font = '10px Inter, sans-serif';
    for (const [s, e, text, shown] of S.B.gfx.captions) {
      const a = tx(s), z = tx(e); if (z < GUT || a > W) continue;
      g.fillStyle = shown ? (S.T >= s && S.T < e ? '#d9a521' : '#5b4a1c') : '#25272e'; g.fillRect(a, cy + 2, Math.max(1, z - a - 1), ch - 4);
      if (ch > FOLD && z - a > g.measureText(text).width + 6) { g.fillStyle = '#f2ead8'; g.fillText(text, a + 3, cy + ch - 6); }
    }
  }
  const SM = !dirty() ? S.B.sound?.music : null;
  if (SM) {   // M9: the bed as mixed: where it comes in, loop joins (white), the drop (red)
    const [my, mh] = laneY('music');
    g.fillStyle = '#274a86'; g.fillRect(tx(SM.entry), my + 2, tx(total()) - tx(SM.entry), mh - 4);
    g.fillStyle = '#ffffff'; for (const j of SM.joins || []) g.fillRect(tx(j) - 1, my, 2, mh);
    if (SM.drop) { const x = tx(SM.drop.videoT); g.fillStyle = '#ff5c6c'; g.beginPath(); g.moveTo(x, my + 1); g.lineTo(x + 5, my + mh / 2); g.lineTo(x, my + mh - 1); g.lineTo(x - 5, my + mh / 2); g.fill(); }
  }
  if (snd.B && !dirty()) {   // M9: SFX cues (drag to move; grey = off; orange = edited; outlined = selected)
    const [sy, sh] = laneY('sfx'); g.font = '9px Inter, sans-serif';
    for (const c of [...snd.cues.map((q) => ({ ...q, ...(snd.edits.get(q.id) || {}) })), ...snd.adds]) {
      const x = tx(c.hit); if (x < GUT - 40 || x > W + 40) continue;
      const pre = Math.max(0, (c.hit - c.start) * S.zoom), w0 = Math.max(3, (c.dur - (c.hit - c.start)) * S.zoom);
      g.fillStyle = c.off ? '#3a3d47' : c.role === 'riser' ? '#7a5cc4' : snd.edits.has(c.id) || c.added ? '#f08a3c' : '#6d5330';
      g.globalAlpha = 0.45; g.fillRect(x - pre, sy + 3, pre + w0, sh - 6); g.globalAlpha = 1;
      g.fillStyle = c.off ? '#4d515a' : '#c9a86a'; g.fillRect(x - 1, sy + 1, 3, sh - 2);
      if (snd.sel === c.id) { g.strokeStyle = '#25d0c2'; g.lineWidth = 1.5; g.strokeRect(x - 3.5, sy + 0.5, 7, sh - 1); }
      if (S.zoom > 25 && sh > FOLD) { g.fillStyle = '#eadfc8'; g.fillText(c.role, x + 4, sy + sh - 6); }
    }
  }
  if (P?.grid) {   // music beat grid: bars bold, drops red
    const [my, mh] = laneY('music'), off = SM ? -SM.offset : P.grid.offset || 0;
    for (const t of P.grid.beats) { const x = tx(t + off); if (x < GUT || x > W) continue; g.fillStyle = '#5a5f69'; g.fillRect(x, my + mh / 2, 1, mh / 2 - 2); }
    P.grid.bars.forEach((t, k) => { const x = tx(t + off); if (x < GUT || x > W) return; g.fillStyle = P.grid.drops.includes(k) ? '#ff5c6c' : '#c9c34a'; g.fillRect(x, my + 2, 2, mh - 4); });
    for (const h of P.grid.hits || []) { const x = tx(h.t + off); if (x < GUT || x > W) continue; const hh = Math.max(3, Math.round((mh / 2 - 2) * h.s)); g.fillStyle = '#25d0c2'; g.fillRect(x - 1, my + mh / 2 - hh, 3, hh); }   // M52: strong music hits (height = strength)
  }
  const [wy, wh] = laneY('words');   // words
  g.font = '11px Inter, "Segoe UI", sans-serif';
  for (const w of liveWords()) {
    const a = tx(w.t), b = tx(w.t2); if (b < GUT || a > W) continue;
    const cur = S.T >= w.t && S.T <= w.t2;
    g.fillStyle = cur ? '#b6f067' : w.p != null && w.p < 0.6 ? '#4a3a20' : '#25272e'; g.fillRect(a, wy + 4, Math.max(1, b - a - 1), wh - 8);
    if (wh > FOLD && b - a > g.measureText(w.text).width + 4) { g.fillStyle = cur ? '#142208' : '#eceef1'; g.fillText(w.text, a + 2, wy + wh / 2 + 4); }
  }
  const [ay, ah] = laneY('voice');   // voice waveform (primary audio on each clip's clock), sqrt amplitude
  for (let x = Math.max(GUT, 0); x < W; x++) {
    const T = fromX(x); if (T < 0 || T > total()) continue;
    const k = segAt(T), s = S.segs[k]; if (!s) continue;   // no cut yet (a sort session): nothing on the timeline
    const c = S.B.clips[s.clip], PK = S.peaks[S.job + s.clip]; if (!PK || !c) continue;
    const t = s.in + (T - st[k]); const m = c.peaksMap || { a: 0, b: 1 };
    const ii = Math.round((m.a + m.b * t) * PK.rate); const v = Math.sqrt(Math.min(1, (PK.data[ii] || 0) * (PK.gain || 1) / 99));
    g.fillStyle = c.audio === 'mic' ? '#46c480' : '#c9a227'; g.fillRect(x, ay + ah / 2 - v * (ah - 4) / 2, 1, Math.max(1, v * (ah - 4)));
  }
  const [cy, ch] = laneY('cuts');   // cuts (joins), coloured by how big the jump in picture is
  const joins = !dirty() && S.B.timeline ? S.B.timeline.joins || [] : [];
  const jcol = { big: '#f2836b', visible: '#f3b54a', small: '#c9c34a', invisible: '#46c480' };
  for (let k = 1; k < S.segs.length; k++) { const x = tx(st[k]); if (x < GUT || x > W) continue; g.fillStyle = jcol[joins[k - 1]?.size] || '#8d919b'; g.beginPath(); g.moveTo(x, cy + 3); g.lineTo(x + 5, cy + ch - 3); g.lineTo(x - 5, cy + ch - 3); g.fill(); }
  // notes: dots by status; dots within 14 px merge into a count pill; range notes draw a 3 px bar
  const [ny, nh] = laneY('notes'), groups = [];
  for (const n of [...(S.B.notes || [])].sort((a, b) => a.t - b.t)) { const x = tx(n.t), last = groups.at(-1); if (last && x - last.x < 14) last.items.push(n); else groups.push({ x, items: [n] }); }
  for (const gr of groups) {
    for (const n of gr.items) if (n.t2 != null) { g.fillStyle = NOTE_COL[n.status] || '#888'; g.fillRect(tx(n.t), ny + nh - 5, Math.max(2, tx(n.t2) - tx(n.t)), 3); }
    const n = gr.items[0], cyy = ny + nh / 2 - 1;
    if (gr.items.length > 1) { const lab = String(gr.items.length); g.fillStyle = NOTE_COL[n.status] || '#888'; g.beginPath(); g.roundRect(gr.x - 9, cyy - 7, 18, 14, 7); g.fill(); g.fillStyle = '#141518'; g.font = '700 9px Inter, sans-serif'; g.fillText(lab, gr.x - g.measureText(lab).width / 2, cyy + 3); }
    else { g.fillStyle = NOTE_COL[n.status] || '#888'; g.beginPath(); g.arc(gr.x, cyy, S.selNote === n.id ? 6 : 4.5, 0, 7); g.fill(); if (S.selNote === n.id) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } }
  }
  if (S.selItem) { const it = whatsIn().find((i) => i.id === S.selItem); if (it) { const [iy, ih] = laneY(it.lane); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.strokeRect(tx(it.on) - 1, iy + 1, Math.max(4, tx(it.off) - tx(it.on)) + 2, ih - 2); } }
  if (S.hoverX != null && S.hoverX > GUT) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(Math.round(S.hoverX), 0, 1, H); }
  const px = tx(S.T); g.fillStyle = '#ff5c6c'; g.fillRect(px - 1, 0, 2, H);   // playhead with a flag
  g.beginPath(); g.moveTo(px - 6, 0); g.lineTo(px + 6, 0); g.lineTo(px + 6, 7); g.lineTo(px, 13); g.lineTo(px - 6, 7); g.fill();
  g.restore();
}
/** The overview bar: the whole video; the window is what the timeline shows (drag to pan, drag an edge to zoom). */
const ovc = $('#overview');
function drawOverview() {
  if (!ovc || !S.B || !S.active) return;
  const g = ovc.getContext('2d'), dpr = devicePixelRatio || 1, W = ovc.clientWidth, Hh = ovc.clientHeight;
  if (ovc.width !== Math.round(W * dpr)) { ovc.width = Math.round(W * dpr); ovc.height = Math.round(Hh * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0d0e11'; g.fillRect(0, 0, W, Hh);
  const dur = Math.max(0.5, total()), X = (t) => GUT + (t / dur) * (W - GUT - 8);
  const a = X(Math.max(0, S.scroll)), b = X(Math.min(dur, fromX(tl.clientWidth || W)));
  g.strokeStyle = '#5f8fe0'; g.lineWidth = 1; g.fillStyle = 'rgba(95,143,224,.16)'; g.beginPath(); g.roundRect(a, 2, Math.max(4, b - a), Hh - 4, 3); g.fill(); g.stroke();
  for (const n of S.B.notes || []) { g.fillStyle = NOTE_COL[n.status] || '#888'; g.fillRect(X(n.t), 4, 2, Hh - 8); }
  g.fillStyle = '#ff5c6c'; g.fillRect(X(S.T), 0, 2, Hh);
  g.fillStyle = '#4d515a'; g.font = '9px Inter, sans-serif'; g.fillText('whole video', 10, Hh - 4);
}
ovc?.addEventListener('pointerdown', (e) => {
  const r = ovc.getBoundingClientRect(), W = r.width, dur = Math.max(0.5, total()), T = (x) => ((x - GUT) / (W - GUT - 8)) * dur;
  const span = ((tl.clientWidth || W) - GUT) / S.zoom, a = GUT + (S.scroll / dur) * (W - GUT - 8), b = GUT + ((S.scroll + span) / dur) * (W - GUT - 8), x0 = e.clientX - r.left;
  const mode = Math.abs(x0 - a) < 6 ? 'a' : Math.abs(x0 - b) < 6 ? 'b' : x0 > a && x0 < b ? 'move' : 'jump';
  if (mode === 'jump') { S.scroll = Math.max(-1, T(x0) - span / 2); drawTL(); drawOverview(); return; }
  ovc.setPointerCapture(e.pointerId); const s0 = S.scroll;
  const mv = (ev) => {
    const x = ev.clientX - r.left;
    if (mode === 'move') S.scroll = s0 + T(x) - T(x0);
    else { const lo = mode === 'a' ? T(x) : S.scroll, hi = mode === 'b' ? T(x) : S.scroll + span; if (hi - lo > 0.5) { S.zoom = ((tl.clientWidth || W) - GUT) / (hi - lo); S.scroll = lo; syncZoomSlider(); } }
    drawTL(); drawOverview();
  };
  const up = () => { ovc.removeEventListener('pointermove', mv); ovc.removeEventListener('pointerup', up); };
  ovc.addEventListener('pointermove', mv); ovc.addEventListener('pointerup', up);
});
function hitCue(x, y) {
  const [sy, sh] = laneY('sfx'); if (y < sy || y >= sy + sh || !snd.B || dirty()) return null;
  let best = null;
  for (const c of [...snd.cues.map((q) => ({ ...q, ...(snd.edits.get(q.id) || {}) })), ...snd.adds]) { const d = Math.abs(tx(c.hit) - x); if (d < 7 && (!best || d < best.d)) best = { id: c.id, hit: c.hit, d }; }
  return best;
}
function hit(x, y) {
  const [vy, vh] = laneY('video'), st = starts();
  if (y >= vy && y < vy + vh) for (let k = 0; k < S.segs.length; k++) {
    if (Math.abs(x - tx(st[k])) < 6) return { k, edge: 'in' };
    if (Math.abs(x - tx(st[k + 1])) < 6) return { k, edge: 'out' };
  }
  return null;
}
// ---------- M29: "what's in it": every graphic, B-roll, caption and sound effect, by stable id ----------
function whatsIn() {
  if (!S.B || dirty()) return [];
  const G = S.B.gfx, out = [];
  if (G) {
    for (const g of G.graphics || []) out.push({ kind: 'graphic', lane: 'gfx', id: g.id, on: g.on, off: g.off, text: g.text || '', items: g.items || [], sub: g.template });
    for (const b of G.broll || []) out.push({ kind: 'broll', lane: 'broll', id: b.id, on: b.on, off: b.off, text: `${b.layout} · ${String(b.file).split('/').pop()}` });
    for (const c of G.captions || []) if (c[4]) out.push({ kind: 'caption', lane: 'caps', id: c[4], on: c[0], off: c[1], text: c[2], hidden: !c[3] });
  } else if (S.B.plan?.beats) for (const b of S.B.plan.beats.filter((x) => x.treatment !== 'face')) out.push({ kind: b.treatment === 'broll' ? 'broll' : 'graphic', lane: b.treatment === 'broll' ? 'broll' : 'gfx', id: b.id, on: b.on, off: b.off, text: b.said || '', sub: b.kind, plan: true });
  if (snd.B) for (const q of snd.cues) { const c = { ...q, ...(snd.edits.get(q.id) || {}) }; out.push({ kind: 'cue', lane: 'sfx', id: c.id, on: c.hit, off: c.hit + Math.max(0.3, (c.dur || 0) - (c.hit - (c.start ?? c.hit))), text: `${c.role}${c.why ? ` · ${c.why}` : ''}`, muted: !!c.off }); }
  return out.sort((a, b) => a.on - b.on || a.lane.localeCompare(b.lane));
}
/** What is on screen at T (a cue counts from just before its hit until it ends). */
function onScreen(T) { return whatsIn().filter((i) => (i.kind === 'cue' ? T >= i.on - 0.15 && T <= Math.min(i.off, i.on + 0.6) : T >= i.on && T < i.off && !i.hidden)); }
function itemAt(x, y) {
  const L = laneAt(y); if (!L || !['gfx', 'caps', 'broll', 'sfx'].includes(L[0])) return null;
  return whatsIn().filter((i) => i.lane === L[0]).find((i) => (i.kind === 'cue' ? Math.abs(tx(i.on) - x) < 7 : x >= tx(i.on) - 2 && x <= Math.max(tx(i.off), tx(i.on) + 4))) || null;
}
function showTip(it, x, y = null) {
  const tip = $('#tlTip'); if (!it) { tip.hidden = true; return; }
  tip.innerHTML = '<b></b> <span class="dim"></span><div></div>';
  tip.querySelector('b').textContent = it.id;
  tip.querySelector('span').textContent = `${KIND_WORD[it.kind] || it.kind}${it.sub ? ` · ${it.sub}` : ''} · ${mmss(it.on)}–${mmss(it.off)}${it.muted ? ' · muted' : ''}${it.hidden ? ' · hidden here' : ''}`;
  tip.querySelector('div').textContent = it.items?.length ? it.items.join(' / ') : it.text;
  tip.hidden = false;
  const [ly, lh] = laneY(it.lane), W = tl.clientWidth;
  tip.style.left = `${Math.max(GUT, Math.min(W - 350, x + 10))}px`; tip.style.top = `${tl.offsetTop + (y ?? ly + lh) + 4}px`;
}
function jumpItem(d) {
  const L = whatsIn().filter((i) => i.kind !== 'caption');
  const it = d > 0 ? L.find((i) => i.on > S.T + 0.02) : [...L].reverse().find((i) => i.on < S.T - 0.02);
  if (!it) return toast(d > 0 ? 'No more items after here.' : 'No items before here.');
  pauseAll(); S.selItem = it.id; seek(it.on);
  if (tx(it.on) < GUT || tx(it.on) > tl.clientWidth - 20) { S.scroll = Math.max(-1, it.on - ((tl.clientWidth - GUT) / S.zoom) / 3); drawOverview(); }
  drawTL(); showTip(it, tx(it.on));
  clearTimeout(S.tipTimer); S.tipTimer = setTimeout(() => { if (!S.tipHover) showTip(null); }, 4000);
}
tl.addEventListener('pointermove', (e) => { if (S.drag) return; const r = tl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; S.hoverX = x; const it = x > GUT ? itemAt(x, y) : null; S.tipHover = !!it; showTip(it, x); tl.style.cursor = x < GUT ? 'pointer' : hit(x, y) ? 'ew-resize' : hitCue(x, y) || it?.kind === 'broll' ? 'grab' : it ? 'pointer' : 'default'; if (!S.playing) drawTL(); });
tl.addEventListener('pointerleave', () => { S.hoverX = null; S.tipHover = false; showTip(null); if (!S.playing) drawTL(); });
tl.addEventListener('dblclick', (e) => { const r = tl.getBoundingClientRect(); if (e.clientX - r.left > GUT) fitZoom(); });
function laneAt(y) { return (S.laneTops || []).find(([, t, h]) => y >= t && y < t + h); }
function headerClick(x, y) {
  const L = laneAt(y); if (!L || L[0] === 'ruler') { if (L) { S.follow = !S.follow; $('#followBtn').classList.toggle('on', S.follow); try { localStorage.setItem('ms-tl-follow', S.follow ? '1' : '0'); } catch {} drawTL(); } return; }
  const [kind, top, h] = L, stem = { voice: 'voice', music: 'music', sfx: 'sfx' }[kind];
  if (stem && snd.B && h > FOLD && x >= GUT - 52 && y > top + h / 2 - 9 && y < top + h / 2 + 9) {
    if (x < GUT - 28) snd.mute[stem] = !snd.mute[stem]; else snd.solo = snd.solo === stem ? null : stem;
    snd.levels?.(); renderSound(); drawTL(); return;
  }
  S.collapsed[kind] = !S.collapsed[kind]; try { localStorage.setItem('ms-tl-rows', JSON.stringify(S.collapsed)); } catch {} drawTL();
}
function noteAtX(x) { let best = null; for (const n of S.B?.notes || []) { const d = Math.abs(tx(n.t) - x); if (d < 9 && (!best || d < best.d)) best = { n, d }; } return best?.n || null; }
function selectNote(n) { if (!n) return; S.selNote = n.id; pauseAll(); seek(n.t); tab('notes'); renderNotes(); const el = document.querySelector(`.note[data-id="${n.id}"]`); el?.scrollIntoView({ block: 'nearest' }); drawTL(); }
tl.addEventListener('pointerdown', (e) => {
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (x < GUT) { headerClick(x, y); return; }
  { const L = laneAt(y); if (L?.[0] === 'notes') { const n = noteAtX(x); if (n) { selectNote(n); return; } } }
  { const it = itemAt(x, y);
    if (it && it.kind === 'broll' && !it.plan && S.B.gfx?.broll?.some((b) => b.id === it.id)) {   // slide a B-roll clip along the timeline (same length); a click without moving selects it
      pauseAll(); S.selItem = it.id; const x0 = x, len = it.off - it.on; S.drag = { broll: it.id }; tl.setPointerCapture(e.pointerId);
      const shift0 = S.B.gfx.broll.find((b) => b.id === it.id).shift || 0;
      const mv = (ev) => { const d = snap(Math.max(-it.on, Math.min(total() - it.off, (ev.clientX - r.left - x0) / S.zoom))); S.brollDrag = { id: it.id, d }; $('#tc').textContent = `${it.id} ${mmss(it.on + d)}–${mmss(it.on + d + len)} (${d >= 0 ? '+' : ''}${d.toFixed(2)} s)`; drawTL(); };
      const up = async () => {
        tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); S.drag = null;
        const d = S.brollDrag?.d || 0;
        if (Math.abs(d) < 1 / S.fps) { S.brollDrag = null; seek(it.on); showTip(it, x0); drawTL(); return; }
        try {
          const res = await api('POST', `/api/job/${encodeURIComponent(S.job)}/edits`, { type: 'broll-move', target: it.id, to: { shift: +(shift0 + d).toFixed(3) } });
          S.B.edits = [...(S.B.edits || []), ...res.edits];
          toast(`${it.id} moved ${d >= 0 ? 'later' : 'earlier'} by ${Math.abs(d).toFixed(2)} s. ${res.render ? 'Re-rendering the graphics' : res.waiting ? 'It renders after the current render' : ''}.`);
        } catch (err) { toast(err.message); S.brollDrag = null; }
        drawTL();
      };
      tl.addEventListener('pointermove', mv); tl.addEventListener('pointerup', up); return;
    }
    if (it && it.kind !== 'cue') { pauseAll(); S.selItem = it.id; seek(it.on); showTip(it, x); drawTL(); if (it.kind === 'graphic' && !it.plan && MGf()?.graphics.some((y) => y.g.id === it.id)) openLook('graphic', it.id); else if (it.kind === 'caption') openLook('captions'); return; } }
  const hc = hitCue(x, y);
  if (hc) {   // M9: drag a cue; snaps to frames; heard at once, baked by Save & render (Sound tab)
    const x0 = x, h0 = hc.hit; snd.sel = hc.id; S.drag = hc; tl.setPointerCapture(e.pointerId);
    const mv = (ev) => { const t = snap(Math.max(0, Math.min(total(), h0 + (ev.clientX - r.left - x0) / S.zoom))); snd.moveCue(hc.id, t); $('#tc').textContent = `${hc.id} at ${mmss(t)}`; drawTL(); };
    const up = () => { tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); S.drag = null; renderSound(); if (S.playing && soundLive()) snd.play(S.T, S.rate); };
    tl.addEventListener('pointermove', mv); tl.addEventListener('pointerup', up);
    tab('sound'); renderSound(); drawTL();
    return;
  }
  const h = hit(x, y);
  if (h) {   // drag an edge: trim or restore; the monitor shows the source frame at the edge
    pauseAll(); pushUndo();
    const s = S.segs[h.k], c = S.B.clips[s.clip], orig = { ...s }, x0 = x, prevMode = S.mode;
    if (S.mode === 'rendered') setMode('live');
    S.drag = h; tl.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const d = (ev.clientX - r.left - x0) / S.zoom;
      if (h.edge === 'in') s.in = snap(Math.max(0, Math.min(orig.in + d, s.out - 0.2)));
      else s.out = snap(Math.max(s.in + 0.2, Math.min(orig.out + d, c?.duration ?? Infinity)));
      const L = S.live; L.active = L.active || vA; prep(L.active, s.clip, h.edge === 'in' ? s.in : s.out - 1 / S.fps); L.k = h.k;
      $('#tc').textContent = `${h.edge === 'in' ? 'in' : 'out'} ${mmss(h.edge === 'in' ? s.in : s.out)} (source)`;
      drawTL();
    };
    const up = () => {
      tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); S.drag = null;
      if (s.in === orig.in && s.out === orig.out) S.undo.pop();
      void prevMode; S.sel = h.k; edited();
    };
    tl.addEventListener('pointermove', mv); tl.addEventListener('pointerup', up);
    return;
  }
  const T = Math.max(0, Math.min(total(), fromX(x)));
  const [vy, vh] = laneY('video');
  if (y >= vy && y < vy + vh) { S.sel = segAt(T); updateEditBar(); }
  seek(T);
  const mv = (ev) => seek(Math.max(0, Math.min(total(), fromX(ev.clientX - r.left))));
  const up = () => { tl.removeEventListener('pointermove', mv); tl.removeEventListener('pointerup', up); };
  tl.setPointerCapture(e.pointerId); tl.addEventListener('pointermove', mv); tl.addEventListener('pointerup', up);
});
tl.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = tl.getBoundingClientRect(), x = e.clientX - r.left;
  const y = e.clientY - r.top;
  if (e.ctrlKey || e.metaKey || (y < 24 && !e.shiftKey && !e.deltaX)) { zoomAt(e.deltaY < 0 ? 1.25 : 0.8, Math.max(GUT, x)); return; }
  S.scroll = Math.max(-1, S.scroll + (e.deltaY + e.deltaX) / S.zoom * 0.6);
  drawTL(); drawOverview();
}, { passive: false });

// ---------- wiring ----------
function tab(name) { $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name)); $$('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${name}`)); try { localStorage.setItem('ms-side-tab', name); } catch {} }
$$('#tabs button').forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
try { const t = localStorage.getItem('ms-side-tab'); if (t && $(`#tab-${t}`)) tab(t); } catch {}
$$('#modeSeg button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$$('#cmpSeg button').forEach((b) => (b.onclick = () => setCmp(b.dataset.cmp)));
$$('[data-step]').forEach((b) => (b.onclick = () => { pauseAll(); seek(S.T + Number(b.dataset.step) / S.fps); }));
$('#playBtn').onclick = () => (S.playing ? pauseAll() : play());
$('#tStart').onclick = () => { pauseAll(); seek(0); }; $('#tEnd').onclick = () => { pauseAll(); seek(total()); };
$('#tBack5').onclick = () => seek(S.T - 5); $('#tFwd5').onclick = () => seek(S.T + 5);
$('#gfxBtn').onclick = () => { S.gfxOn = !S.gfxOn; $('#gfxBtn').classList.toggle('on', S.gfxOn); drawScreen(); };
$('#soundBtn').onclick = () => { S.soundOn = !S.soundOn; $('#soundBtn').classList.toggle('on', S.soundOn); if (S.playing) { const T = S.T; pauseAll(); seek(T); play(); } };
$('#gradeBtn').onclick = () => { S.gradeOn = !S.gradeOn; $('#gradeBtn').classList.toggle('on', S.gradeOn); drawScreen(); };
$('#safeBtn').onclick = () => { S.safe = !S.safe; $('#safeBtn').classList.toggle('on', S.safe); drawOverlay(); };
$('#noteBtn').onclick = () => startNote(); $('#editBtn').onclick = () => openEdit(); $('#approveFinalBtn').onclick = () => approveFinal(); $('#noteSave').onclick = saveNote; $('#noteCancel').onclick = () => endNote();
$('#noteClear').onclick = () => { if (S.note) { S.note.shapes.length = 0; S.note.pin = null; drawOverlay(); } };
$('#drawClear').onclick = () => $('#noteClear').click();
$('#drawUndo').onclick = () => { if (S.note?.shapes.length) { S.note.shapes.pop(); drawOverlay(); } };
$$('#toolRail [data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
$('#styleBtn').onclick = stylePop; styleDot();
// the quick box: Enter saves, Shift+Enter a new line, Esc cancels, Space on an empty box plays, ←/→ on an empty box step a frame
$('#noteText').addEventListener('keydown', (e) => {
  const empty = !e.target.value;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveNote(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const resume = endNote(); if (resume) play(); }
  else if (e.key === ' ' && empty && !(S.note?.shapes.length)) { e.preventDefault(); endNote(); play(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && empty) { e.preventDefault(); const t = S.T + (e.key === 'ArrowLeft' ? -1 : 1) / S.fps; seek(t); if (S.note) S.note.t = S.T; $('#noteHint').textContent = `#new · ${tcv(S.T)}`; }
});
$('#tourPrev').onclick = () => tourStep(S.tour.i - 1); $('#tourNext').onclick = () => tourStep(S.tour.i + 1); $('#tourReplay').onclick = () => tourStep(S.tour.i);
$('#tourOk').onclick = () => tourAnswer(true); $('#tourReopen').onclick = () => tourAnswer(false); $('#tourClose').onclick = endTour;
$('#tourBA').onclick = () => { const f = $$('#tour .ba figure'); f[0].hidden = !f[0].hidden; f[1].hidden = !f[0].hidden; if (f[0].hidden && f[1].hidden) f[1].hidden = false; };
$('#sendBtn').onclick = sendNotes; $('#copyBtn').onclick = copyComments; $('#copyLink').onclick = copyComments;
$('#undoBtn').onclick = undo; $('#splitBtn').onclick = split; $('#delBtn').onclick = removeSel; $('#revertBtn').onclick = revert; $('#applyBtn').onclick = applyEdits;
$('#zoomIn').onclick = () => zoomAt(1.6); $('#zoomOut').onclick = () => zoomAt(1 / 1.6); $('#zoomFit').onclick = fitZoom;
$('#zoomSlider').oninput = (e) => { const dur = Math.max(2.5, total()), span = dur * Math.pow(2 / dur, Number(e.target.value) / 100), at = S.T; S.zoom = ((tl.clientWidth || 1000) - GUT) / span; S.scroll = Math.max(-1, at - span / 2); drawTL(); drawOverview(); };
$('#followBtn').onclick = () => { S.follow = !S.follow; $('#followBtn').classList.toggle('on', S.follow); try { localStorage.setItem('ms-tl-follow', S.follow ? '1' : '0'); } catch {} drawTL(); };
$('#followBtn').classList.toggle('on', S.follow);
$('#speedSel').onchange = (e) => { S.rate = Number(e.target.value); if (S.playing) play(); };
function speedStep(d) { const opts = [0.1, 0.25, 0.5, 1, 1.5, 2], i = Math.max(0, Math.min(opts.length - 1, opts.indexOf(S.rate) + d)); S.rate = opts[i < 0 ? 3 : i]; $('#speedSel').value = String(S.rate); if (S.playing) play(); }
// range I / O
function updRange() {
  const a = S.marks.in, b = S.marks.out, set = a != null && b != null;
  $('#rangeInfo').textContent = set ? `frame ${Math.round(a * S.fps)} → ${Math.round(b * S.fps)} · ${(b - a).toFixed(2)} s` : a != null ? `from frame ${Math.round(a * S.fps)}` : 'no range';
  $('#rangeInfo').classList.toggle('set', a != null); $('#rngIn').classList.toggle('set', a != null); $('#rngOut').classList.toggle('set', b != null);
  drawTL();
}
const markIn = () => { S.marks.in = S.T; if (S.marks.out != null && S.marks.out <= S.T) S.marks.out = null; updRange(); };
const markOut = () => { S.marks.out = S.T; if (S.marks.in != null && S.marks.in >= S.T) S.marks.in = null; updRange(); };
$('#rngIn').onclick = (e) => (e.shiftKey && S.marks.in != null ? seek(S.marks.in) : markIn());
$('#rngOut').onclick = (e) => (e.shiftKey && S.marks.out != null ? seek(S.marks.out) : markOut());
$('#loopBtn').onclick = () => { S.loop = !S.loop; $('#loopBtn').classList.toggle('on', S.loop); if (S.loop && S.marks.in != null && S.marks.out != null) { seek(S.marks.in); play(); } };
// typed timecode (G or click)
function editTime() {
  const b = $('#tc'), i = $('#tcIn'); b.hidden = true; i.hidden = false; i.value = tcv(S.T).split(' · ')[0]; i.classList.remove('bad'); i.focus(); i.select();
  i.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { const t = parseTime(i.value, S.T); if (t == null) { i.classList.add('bad'); return; } pauseAll(); seek(t); i.hidden = true; b.hidden = false; }
    else if (e.key === 'Escape') { i.hidden = true; b.hidden = false; }
  };
  i.onblur = () => { i.hidden = true; b.hidden = false; };
}
$('#tc').onclick = editTime;
$('#muteBtn').onclick = () => { S.muted = !S.muted; for (const v of [vA, vB, vR]) v.volume = S.muted ? 0 : 1; snd.setVolume?.(S.muted ? 0 : 1); if (snd.master) snd.master.gain.value = S.muted ? 0 : 1; setIcon($('#muteBtn'), S.muted ? 'mute' : 'volume'); $('#muteBtn').classList.toggle('on', S.muted); };
$('#fsBtn').onclick = () => { const el = $('#rv2'); if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => {}); };
document.addEventListener('fullscreenchange', () => setTimeout(layout, 50));
// J/K/L shuttle: L steps 1×, 2×, 4×, 8× forward; J plays backwards by seeking frame by frame (no sound)
let rev = null;
function shuttle(dir) {
  const steps = [1, 2, 4, 8];
  if (dir > 0) { if (rev) { clearInterval(rev); rev = null; S.shuttle = 0; } S.shuttle = S.shuttle > 0 ? Math.min(8, S.shuttle * 2) : 1; S.rate = Math.min(2, S.shuttle) === S.shuttle ? S.shuttle : 2; if (S.shuttle > 2) S.rate = 2; play(); }
  else { pauseAll(); S.shuttle = S.shuttle < 0 ? Math.max(-8, S.shuttle * 2) : -1; clearInterval(rev); rev = setInterval(() => { if (S.T <= 0) { clearInterval(rev); rev = null; S.shuttle = 0; $('#shuttle').hidden = true; return; } seek(S.T + (S.shuttle * 4) / 100); }, 40); }
  void steps; $('#shuttle').hidden = false; $('#shuttle').textContent = `${S.shuttle > 0 ? '▶' : '◀'} ${Math.abs(S.shuttle)}×`;
}
const stopShuttle = () => { if (rev) { clearInterval(rev); rev = null; } S.shuttle = 0; $('#shuttle').hidden = true; S.rate = Number($('#speedSel').value) || 1; };
function nextNote(d) { const L = [...(S.B?.notes || [])].sort((a, b) => a.t - b.t); const n = d > 0 ? L.find((x) => x.t > S.T + 0.02) : [...L].reverse().find((x) => x.t < S.T - 0.02); if (n) selectNote(n); }
window.addEventListener('resize', layout);
document.addEventListener('keydown', (e) => {
  if (!S.active) return;
  if (e.target.matches('textarea, input, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (S.tour && (k === 'y' || k === 'Y')) { e.preventDefault(); tourAnswer(true); return; }
  if (S.tour && (k === 'b' || k === 'B')) { e.preventDefault(); $('#tourBA').click(); return; }
  if (k === ' ') { e.preventDefault(); stopShuttle(); if (S.playing) pauseAll(); else play(); }
  else if (k === 'k' || k === 'K') { e.preventDefault(); if (S.shuttle) { stopShuttle(); pauseAll(); } else if (S.playing) pauseAll(); else play(); }
  else if (k === 'l' || k === 'L') shuttle(1);
  else if ((k === 'j' || k === 'J') && !ctrl) shuttle(-1);
  else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); pauseAll(); seek(S.T + (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1 / S.fps)); }
  else if (k === 'Home') seek(0); else if (k === 'End') seek(total());
  else if (k === '[') jumpItem(-1); else if (k === ']') jumpItem(1);
  else if (k === '{') speedStep(-1); else if (k === '}') speedStep(1);
  else if (k === 'E' && !ctrl) { e.preventDefault(); openEdit(); }
  else if (k === '\\' || (ctrl && (k === 'l' || k === 'L'))) { e.preventDefault(); $('#loopBtn').click(); }
  else if (k === ',' || k === '<') nextNote(-1); else if (k === '.' || k === '>') nextNote(1);
  else if ((k === 's' || k === 'S') && !ctrl) split();
  else if (k === 'Delete' || k === 'Backspace') removeSel();
  else if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); if (S.note?.shapes.length) $('#drawUndo').click(); else undo(); }
  else if ((k === 'G') && e.shiftKey && S.B?.gfx) $('#gfxBtn').click();
  else if (k === 'g') { e.preventDefault(); editTime(); }
  else if ((k === 'c' || k === 'C') && !ctrl && S.B?.grade) $('#gradeBtn').click();
  else if ((k === 'm' || k === 'M') && !ctrl) { if (S.tool !== 'note' || !S.B?.sound) setTool('marker'); else $('#soundBtn').click(); }
  else if (k === 'n' || k === 'N') { e.preventDefault(); startNote(); }
  else if (k === 'I') { if (S.marks.in != null) seek(S.marks.in); } else if (k === 'O') { if (S.marks.out != null) seek(S.marks.out); }
  else if (k === 'i') markIn(); else if (k === 'o') markOut();
  else if (k === 'z' && !ctrl) zoomToRange(); else if (k === 'Z' && !ctrl) fitZoom();
  else if (k === 'f' || k === 'F') $('#fsBtn').click();
  else if (k === 'u' || k === 'U') $('#muteBtn').click();
  else if (k === 'Escape') { if (S.look) closeLook(); else if (!$('#editForm').hidden) closeEdit(); else if (S.note) endNote(); else if (S.tool !== 'note') setTool('note'); else { S.marks = { in: null, out: null }; updRange(); } }
  else if (k === '+' || k === '=') zoomAt(1.5); else if (k === '-') zoomAt(1 / 1.5);
  else if (!ctrl && !e.altKey) { const tool = { v: 'note', p: 'pen', a: 'arrow', r: 'box', e: 'circle', t: 'text', x: 'eraser', y: 'style' }[k]; if (tool) setTool(tool); }
});
// test / debugging hook (engine/test/studio-ui-test.mjs drives the real UI through it)
window.__benefic = { mvids: () => [...mvids.entries()].map(([f, v]) => ({ f, rs: v.readyState, err: v.error?.code || null, t: v.currentTime })), S, starts, total, tx, laneY, seek, play, pauseAll, split, removeSel, undo, dirty, startNote, saveNote, sendNotes, applyEdits, setMode, tab, gfxFrame, gfxLive, grader, gradeLive, drawScreen, segAt, snd, soundLive, renderSound, startTour, tourStep, endTour, renderChecks, view: () => view,
  parseTime, movesAt, setTool, setCmp, markIn, markOut, zoomToRange, fitZoom, selectNote, nextNote, layout, drawTL, whatsIn, onScreen, jumpItem, openEdit, itemAt, approveFinal, openLook, closeLook, styleAt, MGf };
export { layout, tab };
// M29: what the Guide tab needs from the review page (the live cut, the players, undo)
initGuide({ S: () => S, bundle: () => S.B, media, seek, play: () => play(), pauseAll, pushUndo, undo: () => undo(), edited, tab,
  markApplied: () => { S.base = JSON.stringify(S.segs.map(({ clip, in: i, out }) => [clip, +i.toFixed(3), +out.toFixed(3)])); updateEditBar(); } });
