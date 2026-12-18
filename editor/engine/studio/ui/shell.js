// M21 Benefic Studio shell (VideoHub layout): left rail, top bar, hash router, the Films / Now / Renders pages, the Claude drawer,
// the editor splitters, help. One global event stream drives every badge; the review page (app.js) keeps its own per-job stream.
//   #/            Films (every video as a card)            #/now      what is happening (working, waiting for you, renders)
//   #/renders     the render queue + machine slots          #/review/<job>   the editor (old links #<job> still work)
import { $, $$, api, toast, decorate, tooltips, popover, fitRow, esc, mmss, ago, icon } from './ui.js';
import * as app from './app.js';
import { effectsPage, tutorialsPage, closeEffect } from './pages.js';
import { settingsPage } from './settings.js';
import { brandPage } from './brand.js';
import { stylesPage, newEditPage } from './styles.js';
import { blenderPage } from './blender.js';
import { blogPage } from './blog.js';
import { planPage } from './lineplan.js';   // M68

const ST = { page: null, job: null, ov: null, queue: [], parallel: 1, locks: [], filter: 'all', q: '', sort: 'updated', tests: false };
try { Object.assign(ST, JSON.parse(localStorage.getItem('ms-films') || '{}')); } catch {}
const saveFilters = () => { try { localStorage.setItem('ms-films', JSON.stringify({ filter: ST.filter, sort: ST.sort, tests: ST.tests })); } catch {} };

// ---------- status of a job, in words (icon + word, never colour alone) ----------
function statusOf(j) {
  const n = j.edit?.next;
  if (j.render?.running) return { cls: 'work', icon: 'spin', word: j.render.queued ? `queued #${j.render.position}` : 'rendering', doing: j.render.line || 'rendering' };
  if (j.notes.fixed) return { cls: 'wait', icon: 'eye', word: `${j.notes.fixed} fix${j.notes.fixed > 1 ? 'es' : ''} to check`, doing: 'Claude fixed notes: watch only the changes (Check fixes)' };
  if (n?.kind === 'gate') return { cls: 'wait', icon: 'hand', word: 'needs you', doing: n.text };
  if (n?.kind === 'claude') return { cls: 'claude', icon: 'claude', word: "Claude's turn", doing: n.text };
  if (n?.kind === 'run') return { cls: 'work', icon: 'bolt', word: 'ready to run', doing: `benefic edit ${j.job} --go: ${n.text}` };
  if (n?.kind === 'done') return { cls: 'ok', icon: 'check', word: 'finished', doing: n.text };
  const last = [...j.stages].reverse().find((s) => s.status !== 'todo');
  return last ? { cls: last.status === 'approved' ? 'ok' : last.status === 'stale' ? 'chg' : 'idle', icon: 'dot', word: `${last.key} ${last.status}`, doing: '' } : { cls: 'idle', icon: 'dot', word: 'new', doing: 'Intake next: benefic intake' };
}
const pill = (s) => `<span class="pill ${s.cls}">${icon(s.icon).outerHTML}${esc(s.word)}</span>`;
const engineChips = (j) => (j.edit?.engines || []).filter((e) => e !== 'benefic').map((e) => `<span class="pill motus">${esc(e.replace('motus:', ''))}</span>`).join('');
const fmtDur = (d) => (d == null ? '' : `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}`);
const posterUrl = (j) => `/api/poster/${encodeURIComponent(j.job)}?v=${encodeURIComponent(j.updated || '')}`;

// ---------- data ----------
async function refresh(bg = false) {   // bg: a background refresh (server events): see putPage
  try { const r = await api('GET', '/api/overview'); ST.ov = r.jobs; ST.queue = r.queue; ST.parallel = r.parallel; ST.locks = r.locks || []; }
  catch (e) { toast(`Could not load the videos: ${e.message}`, null, { err: true }); return; }
  badges(); if (ST.page && ST.page !== 'review') { tick = bg; try { render(); } finally { tick = false; } }
}
let refreshT = null; const soon = (ms = 400) => { clearTimeout(refreshT); refreshT = setTimeout(() => refresh(true), ms); };

function badges() {
  const J = ST.ov || [], run = ST.queue.filter((x) => x.state === 'running').length, qd = ST.queue.filter((x) => x.state === 'queued').length;
  const need = J.filter((j) => !j.test && !j.posted && ['wait'].includes(statusOf(j).cls)).length, claude = J.filter((j) => j.listening || statusOf(j).cls === 'claude').length;
  const set = (id, n) => { const b = $(id); b.hidden = !n; b.textContent = n; };
  set('#badgeFilms', need); set('#badgeNow', claude); set('#badgeRenders', run + qd);
  const chip = $('#slotChip'); chip.classList.toggle('busy', !!run); chip.querySelector('span').textContent = run ? `${run} rendering${qd ? ` · ${qd} queued` : ''}` : qd ? `${qd} queued` : 'idle';
}

// ---------- router ----------
function route() {
  const h = location.hash || '#/';
  let m;
  if ((m = /^#\/review\/(.+)$/.exec(h))) return show('review', decodeURIComponent(m[1]));
  if (h === '#/now') return show('now');
  if (h === '#/renders') return show('renders');
  if (h === '#/effects') return show('effects');
  if (h === '#/settings') return show('settings');
  if ((m = /^#\/brand(?:\/(.+))?$/.exec(h))) return show('brand', m[1] ? decodeURIComponent(m[1]) : null);
  if (h === '#/styles') return show('styles');
  if ((m = /^#\/new(?:\/(.+))?$/.exec(h))) return show('new', m[1] ? decodeURIComponent(m[1]) : null);
  if ((m = /^#\/tutorials(?:\/(.+))?$/.exec(h))) return show('tutorials', m[1] ? decodeURIComponent(m[1]) : null);
  if (h === '#/blender') return show('blender');
  if ((m = /^#\/blog(?:\/(.+))?$/.exec(h))) return show('blog', m[1] ? decodeURIComponent(m[1]) : null);
  if ((m = /^#\/plan(?:\/(.+))?$/.exec(h))) return show('plan', m[1] ? decodeURIComponent(m[1]) : null);   // M68
  if ((m = /^#\/(scripts|storyboard)(?:\/(.+))?$/.exec(h))) return show(m[1], m[2] ? decodeURIComponent(m[2]) : null);
  if (/^#[^/]/.test(h)) { location.replace(`#/review/${h.slice(1)}`); return; }   // old links: #<job>
  show('films');
}
async function show(page, job) {
  const was = ST.page; ST.page = page;
  for (const p of ['films', 'now', 'renders', 'effects', 'tutorials', 'settings', 'brand', 'styles', 'new', 'review', 'scripts', 'storyboard', 'blender', 'blog', 'plan']) $(`#page-${p}`).hidden = p !== page;
  if (page !== 'effects' && page !== 'styles' && page !== 'new') closeEffect();
  $('#mainArea').classList.toggle('editor', page === 'review' || page === 'scripts' || page === 'storyboard');
  $$('.rail-btn[data-page]').forEach((b) => b.classList.toggle('on', b.dataset.page === page && (page !== 'review' || b.id === 'railFilm')));
  if (page === 'review') {
    ST.job = job; try { localStorage.setItem('ms-last', job); } catch {}
    railFilm(job); topFilm(job);
    await app.enterReview(job);
    requestAnimationFrame(() => { fits(); app.layout(); });
  } else {
    if (was === 'review') app.leaveReview();
    $('#tbLeft').className = 'tb-page'; $('#tbLeft').textContent = { films: 'Films', now: 'Now', renders: 'Renders', effects: 'Effects', tutorials: 'Tutorials', settings: 'Settings', brand: 'Brand', styles: 'Styles', new: 'New edit', scripts: 'Benefic Scripts', storyboard: 'Benefic Storyboard', blender: 'Benefic Blender', blog: 'Benefic Blog', plan: 'Line plan' }[page];
    if (page === 'scripts' || page === 'storyboard') return appPage(page, job);
    if (page === 'blender') return blenderPage($('#page-blender'));
    if (page === 'blog') return blogPage($('#page-blog'), job);
    if (page === 'plan') return planPage($('#page-plan'), job || (() => { try { return localStorage.getItem('ms-last'); } catch { return null; } })());
    if (page === 'effects') return effectsPage($('#page-effects'));
    if (page === 'tutorials') return tutorialsPage($('#page-tutorials'), job);
    if (page === 'settings') return settingsPage($('#page-settings'));
    if (page === 'brand') return brandPage($('#page-brand'), job);
    if (page === 'styles') return stylesPage($('#page-styles'));
    if (page === 'new') return newEditPage($('#page-new'), job);
    if (!ST.ov) await refresh(); else render();
  }
}
function railFilm(job) {
  const a = $('#railFilm'); if (!job) { a.hidden = true; return; }
  a.hidden = false; a.href = `#/review/${encodeURIComponent(job)}`; a.title = job;
  $('#railFilmName').textContent = job.length > 8 ? `${job.slice(0, 8)}…` : job;
  $('#railThumb').style.backgroundImage = `url("/api/poster/${encodeURIComponent(job)}")`;
  const j = ST.ov?.find((x) => x.job === job), b = $('#badgeFilm'); b.hidden = !j?.notes.open; b.textContent = j?.notes.open || '';
}
function topFilm(job) {
  const j = ST.ov?.find((x) => x.job === job), el = $('#tbLeft');
  el.className = 'tb-film';
  el.innerHTML = `<span class="tb-thumb" style="background-image:url('/api/poster/${encodeURIComponent(job)}')"></span><div class="tb-film-text"><div class="tb-title">${esc(job)}</div><div class="tb-meta" id="tbMeta"></div></div>`;
  const meta = [];
  if (j) { if (j.duration) meta.push(fmtDur(j.duration)); if (j.width) meta.push(`${j.width}×${j.height}`); meta.push(`${j.notes.open} open note${j.notes.open === 1 ? '' : 's'}`); if (j.preset) meta.push(`style ${j.preset}`); if (j.edit?.engines?.some((e) => e !== 'benefic')) meta.push(j.edit.engines.join(' + ')); }
  $('#tbMeta').innerHTML = meta.map((x) => `<span>${esc(x)}</span>`).join('');
}

// ---------- the turtle menu: Benefic Editor / Benefic Scripts / Benefic Storyboard / Benefic Blender ----------
// The two RUBRIC apps run as their own servers and are shown here in a frame (started on demand by the Studio).
const APP_INFO = {
  editor: { name: 'Benefic Editor', sub: 'Films, edits, review', href: '#/' },
  scripts: { name: 'Benefic Scripts', sub: 'Write and pick the scripts (RUBRIC Scripts)', href: '#/scripts' },
  storyboard: { name: 'Benefic Storyboard', sub: 'Boards and review (RUBRIC Storyboards)', href: '#/storyboard' },
  blender: { name: 'Benefic Blender', sub: 'Latest renders + what the boards need', href: '#/blender', local: true },
  blog: { name: 'Benefic Blog', sub: 'Scripts turned into website posts', href: '#/blog', local: true },
};
const appFrames = {};   // page -> { src } so switching back keeps the app where it was
async function appPage(page, sub) {
  const P = $(`#page-${page}`), info = APP_INFO[page];
  const wait = (msg, err) => { P.innerHTML = `<div class="app-wait">${icon(err ? 'warn' : 'spin').outerHTML}<div>${esc(msg)}</div>${err ? '<button id="appRetry">Try again</button>' : ''}</div>`; if (err) $('#appRetry').onclick = () => appPage(page, sub); };
  let st = null;
  try { st = (await api('GET', '/api/apps')).apps?.find((a) => a.id === page); } catch (e) { return wait(`Could not ask the Studio: ${e.message}`, true); }
  if (!st) return wait(`The Studio does not know the app "${page}" (settings.json "apps")`, true);   // BE1 low: was a TypeError
  if (!st.up) {
    if (!st.installed) return wait(`${info.name} is not installed where settings.json says (${st.url}).`, true);
    wait(`Starting ${info.name}…`);
    try { st = await api('POST', `/api/apps/${page}/start`); } catch (e) { return wait(`${info.name} did not start: ${e.message}`, true); }
    if (!st.up) return wait(`${info.name} did not answer at ${st.url}.`, true);
  }
  // a deep link: #/scripts/<script id> → the script's page; #/storyboard/<project id> → that project
  const src = sub ? (page === 'scripts' ? `${st.url}/s/${encodeURIComponent(sub)}` : `${st.url}/#${encodeURIComponent(sub)}`) : st.url + '/';
  const f = P.querySelector('iframe');
  if (f && (!sub || appFrames[page] === src)) return;   // already showing: keep its state
  P.innerHTML = ''; const fr = document.createElement('iframe'); fr.title = info.name; fr.src = src; fr.allow = 'clipboard-read; clipboard-write; autoplay; fullscreen'; P.append(fr);
  appFrames[page] = src;
}
function appMenu(anchor) {
  const cur = ['scripts', 'storyboard', 'blender', 'blog'].includes(ST.page) ? ST.page : 'editor';
  popover(anchor, async (p) => {
    p.innerHTML = Object.entries(APP_INFO).map(([id, a]) => `<a href="${a.href}" data-app="${id}" class="${id === cur ? 'on' : ''}"><div><b>${esc(a.name)}</b><small>${esc(a.sub)}</small></div>${id === 'editor' || a.local ? '' : `<i class="dot" data-dot="${id}" title="checking…"></i>`}</a>`).join('');
    p.querySelectorAll('a').forEach((a) => (a.onclick = () => p.remove()));
    try { for (const s of (await api('GET', '/api/apps')).apps) { const d = p.querySelector(`[data-dot="${s.id}"]`); if (d) { d.classList.toggle('up', s.up); d.title = s.up ? 'running' : 'starts when you open it'; } } } catch {}
  }, 'appmenu');
}

// ---------- pages ----------
/** BE1 low: the Films / Now / Renders pages were rebuilt every 2 s under the user (a click or a typed search was lost). The same
 *  HTML = nothing to do; while a field there is being typed in or the pointer is pressed on the page, it waits for the next tick. */
let pointerDown = false, tick = false;
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
document.addEventListener('pointerup', () => { pointerDown = false; }, true);
function putPage(P, html) {
  if (!tick) { P.innerHTML = html; P._html = html; return true; }   // a render the user asked for (typed, clicked) always goes
  if (P._html === html) return false;
  const a = document.activeElement;
  if (P._html != null && ((a && P.contains(a) && a.matches('input, textarea, select')) || (pointerDown && P.matches(':hover')))) return false;
  P.innerHTML = html; P._html = html; return true;
}
function render() { if (ST.page === 'films') films(); else if (ST.page === 'now') now(); else if (ST.page === 'renders') renders(); }

function films() {
  const P = $('#page-films'), ALL = (ST.ov || []).filter((j) => ST.tests || !j.test), POSTED = ALL.filter((j) => j.posted), J = ALL.filter((j) => !j.posted);
  const run = ST.queue.filter((x) => x.state === 'running').length, open = J.reduce((a, j) => a + j.notes.open, 0), exp = J.reduce((a, j) => a + j.exports.length, 0);
  const want = (j) => {
    const s = statusOf(j);
    if (ST.q && !j.job.toLowerCase().includes(ST.q.toLowerCase())) return false;
    if (ST.filter === 'posted') return true;
    return ST.filter === 'all' || (ST.filter === 'you' && s.cls === 'wait') || (ST.filter === 'claude' && s.cls === 'claude') || (ST.filter === 'render' && s.cls === 'work') || (ST.filter === 'done' && s.cls === 'ok');
  };
  const parents = new Set(ALL.map((j) => j.job)), inTrial = (j) => j.trial?.of && parents.has(j.trial.of);   // M40: a trial version shows inside its parent's card
  const list = (ST.filter === 'posted' ? POSTED : J).filter((j) => !inTrial(j)).filter(want).sort((a, b) => (ST.sort === 'name' ? a.job.localeCompare(b.job) : ST.filter === 'posted' ? String(b.posted.at).localeCompare(String(a.posted.at)) : String(b.updated).localeCompare(String(a.updated))));
  if (!putPage(P, `<div class="page-head"><div><h1>Films</h1><div class="sub">${J.length} video${J.length === 1 ? '' : 's'} in progress${POSTED.length ? ` · ${POSTED.length} posted` : ''} · ${open} open note${open === 1 ? '' : 's'} · ${run ? `${run} rendering` : 'nothing rendering'}</div></div><div class="spacer"></div>
      <label class="search">${icon('search').outerHTML}<input type="search" id="fq" placeholder="Search videos" value="${esc(ST.q)}"></label><button id="fRe" data-icon="refresh">Rescan</button></div>
    <div class="tiles"><div class="tile"><span class="v">${J.length}</span><span class="k">videos</span></div><div class="tile"><span class="v">${J.filter((j) => statusOf(j).cls === 'wait').length}</span><span class="k">need you</span></div><div class="tile"><span class="v">${open}</span><span class="k">open notes</span></div><div class="tile"><span class="v">${run}</span><span class="k">rendering</span></div><div class="tile"><span class="v">${exp}</span><span class="k">exports</span></div><div class="tile"><span class="v">${POSTED.length}</span><span class="k">posted</span></div></div>
    <h2>${ST.filter === 'posted' ? 'Posted' : 'Working on'}</h2>
    <div class="filters"><select id="fFilter"><option value="all">All videos</option><option value="you">Needs you</option><option value="claude">Claude's turn</option><option value="render">Rendering / ready to run</option><option value="done">Finished</option><option value="posted">Posted (${POSTED.length})</option></select>
      <label class="small muted"><input type="checkbox" id="fTests" ${ST.tests ? 'checked' : ''}> show test jobs (_name)</label><span class="spacer"></span>
      <select id="fSort"><option value="updated">Recently updated</option><option value="name">Name</option></select></div>
    ${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : `<div class="empty">${ST.filter === 'posted' ? 'Nothing marked posted yet. Use “Mark posted” on a finished video.' : J.length ? 'No video matches.' : 'No videos yet. Drop footage into inbox/&lt;job&gt;/ and tell Claude "edit &lt;job&gt;".'}</div>`}`)) return;
  decorate(P);
  $('#fFilter').value = ST.filter; $('#fSort').value = ST.sort;
  $('#fFilter').onchange = (e) => { ST.filter = e.target.value; saveFilters(); films(); };
  $('#fSort').onchange = (e) => { ST.sort = e.target.value; saveFilters(); films(); };
  $('#fTests').onchange = (e) => { ST.tests = e.target.checked; saveFilters(); films(); };
  $('#fq').oninput = (e) => { ST.q = e.target.value; clearTimeout(ST.qt); ST.qt = setTimeout(() => { films(); const f = $('#fq'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 200); };
  $('#fRe').onclick = refresh;
  $$('.card', P).forEach((c) => (c.onclick = () => { location.hash = `#/review/${encodeURIComponent(c.dataset.job)}`; }));
  $$('[data-trial]', P).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); location.hash = `#/review/${encodeURIComponent(b.dataset.trial)}`; }));
  $$('[data-post]', P).forEach((b) => (b.onclick = async (e) => {   // Mark posted / Back to working: project.json "posted"; nothing on disk moves
    e.stopPropagation(); const job = b.dataset.post, on = b.dataset.on === '1';
    try { await api('POST', `/api/job/${encodeURIComponent(job)}/posted`, { posted: on }); const j = ST.ov.find((x) => x.job === job); if (j) j.posted = on ? { at: new Date().toISOString() } : null; films(); badges();
      toast(on ? `“${job}” marked posted: it's under Posted now.` : `“${job}” is back in the working list.`, on ? { label: 'Undo', run: async () => { await api('POST', `/api/job/${encodeURIComponent(job)}/posted`, { posted: false }); refresh(); } } : null); }
    catch (er) { toast(er.message, null, { err: true }); }
  }));
  // posters: a card whose picture fails shows a placeholder
  $$('.card .thumb', P).forEach((t) => { const img = new Image(); img.onerror = () => { t.style.backgroundImage = 'none'; t.insertAdjacentHTML('beforeend', '<div class="noimg">no picture yet</div>'); }; img.src = t.dataset.src; });
}
function card(j) {
  const s = statusOf(j), pct = j.edit ? Math.round((100 * j.edit.done) / Math.max(1, j.edit.of)) : 0;
  return `<div class="card${j.job === ST.job ? ' current' : ''}" data-job="${esc(j.job)}"><div class="thumb" data-src="${posterUrl(j)}" style="background-image:url('${posterUrl(j)}')">
      <span class="fstatus">${pill(s)}</span>${j.notes.open ? `<span class="fnotes">${icon('note').outerHTML}${j.notes.open}</span>` : ''}
      ${j.width ? `<span class="fmt">${j.height > j.width ? '9:16' : '16:9'}</span>` : ''}${j.duration ? `<span class="dur">${fmtDur(j.duration)}</span>` : ''}<span class="play">${icon('play').outerHTML}</span></div>
    <div class="body"><div class="t">${esc(j.job)}</div>
      ${j.script ? `<div class="fscript" title="RUBRIC script ${esc(j.script.id)}${j.script.hook ? ` · hook ${esc(j.script.hook)}` : ''}${j.script.status ? ` · in Scripts: ${esc(j.script.status)}` : ''}">${icon('note').outerHTML}<span>${esc(j.script.title)}</span><b>${esc(String(j.script.version).toUpperCase())}</b>${j.script.post ? `<i>post ${esc(j.script.post)}</i>` : ''}</div>` : ''}
      <div class="meta">${j.preset ? `<span class="pill fam">${esc(j.preset)}</span>` : ''}${engineChips(j)}${j.edit ? `<span>${j.edit.done}/${j.edit.of} steps</span>` : ''}<span>${ago(j.updated)}</span>${j.exports.length ? `<span class="pill ok">${icon('check').outerHTML}${j.exports.length} export${j.exports.length > 1 ? 's' : ''}</span>` : ''}</div>
      ${j.trial?.versions ? `<div class="ftrial" title="Trial reels (M40): this cut in three styles, each its own export"><span class="dim small">Trial reels</span>${j.trial.versions.map((v) => `<button class="sm ghost" data-trial="${esc(v.job)}" title="${esc(v.job)}">t${v.k} ${esc(v.style.replace(/^motus:/, ''))}${v.exported ? ` ${icon('check').outerHTML}` : ''}</button>`).join('')}</div>` : ''}${j.trial?.of ? `<div class="ftrial"><span class="dim small">trial t${j.trial.k} of ${esc(j.trial.of)} · ${esc(j.trial.style)}</span></div>` : ''}
      ${s.doing ? `<div class="next">${icon(s.cls === 'wait' ? 'hand' : 'chevr').outerHTML}<span title="${esc(s.doing)}">${esc(s.doing)}</span></div>` : ''}
      <div class="fpost">${j.posted ? `<span class="pill ok">${icon('check').outerHTML}posted ${new Date(j.posted.at).toLocaleDateString()}</span><button class="sm ghost" data-post="${esc(j.job)}" data-on="0">Back to working</button>` : `<button class="sm ghost" data-post="${esc(j.job)}" data-on="1" title="Done and posted: move it out of the working list (no files are deleted)">${icon('check').outerHTML}Mark posted</button>`}</div>
      <div class="bloat${pct >= 100 ? ' done' : ''}"><i style="width:${pct}%"></i></div></div></div>`;
}

function nowCard(j, s) {
  return `<div class="now-card ${s.cls === 'work' || s.cls === 'claude' ? 'working' : s.cls === 'wait' ? 'waiting' : 'idle'}" data-job="${esc(j.job)}">
    <div class="hd"><span class="tb-thumb" style="background-image:url('${posterUrl(j)}')"></span><div><b>${esc(j.job)}</b><div class="dim small">${j.edit ? `${j.edit.done}/${j.edit.of} steps · ` : ''}${ago(j.updated)}</div></div><span class="spacer"></span>${pill(s)}</div>
    <div class="doing"><div class="k">${s.cls === 'wait' ? 'Waiting for you' : s.cls === 'claude' ? "Claude's turn" : 'Doing now'}</div><p>${esc(s.doing || '—')}</p></div>
    ${j.listening ? `<div class="small" style="color:var(--ok)">${icon('dot').outerHTML} Claude is listening for your notes on this video</div>` : ''}
    ${j.render?.running ? `<div class="progress${j.render.pct == null ? ' ind' : ''}"><i style="width:${j.render.pct || 0}%"></i></div>` : ''}</div>`;
}
function now() {
  const P = $('#page-now'), J = (ST.ov || []).filter((j) => (!j.test && !j.posted) || j.render?.running || j.listening);
  const S = J.map((j) => [j, statusOf(j)]);
  const working = S.filter(([j, s]) => s.cls === 'work' || j.listening), waiting = S.filter(([j, s]) => s.cls === 'wait' && !working.some(([k]) => k === j)), claude = S.filter(([j, s]) => s.cls === 'claude' && !working.some(([k]) => k === j));
  const fin = S.filter(([, s]) => s.cls === 'ok').slice(0, 6);
  const sec = (title, arr, empty) => `<h2>${title} · ${arr.length}</h2>${arr.length ? `<div class="now-grid">${arr.map(([j, s]) => nowCard(j, s)).join('')}</div>` : `<div class="empty">${empty}</div>`}`;
  if (!putPage(P, `<div class="page-head"><div><h1>Now</h1><div class="sub">Several videos can be in progress at once: each card is one.</div></div></div>
    ${sec('Working', working, 'Nothing rendering and Claude is not listening on any video.')}
    ${sec('Waiting for you', waiting, 'Nothing waits for you.')}
    ${sec("Claude's turn", claude, 'No judgement step is waiting for Claude.')}
    <h2>Renders</h2>${queueBox(ST.queue.filter((x) => x.state === 'running' || x.state === 'queued'), 'No render running.')}
    ${fin.length ? sec('Finished recently', fin, '') : ''}`)) return;
  decorate(P); wireQueue(P);
  $$('.now-card', P).forEach((c) => (c.onclick = () => { location.hash = `#/review/${encodeURIComponent(c.dataset.job)}`; }));
}
function queueBox(items, empty) {
  if (!items.length) return `<div class="empty">${empty}</div>`;
  return `<div class="panel" style="padding:0">${items.map((x) => {
    const el = x.started ? Math.round(((x.ended || Date.now()) - x.started) / 1000) : 0;
    return `<div class="qrow ${x.state}"><span class="qi">${icon(x.state === 'running' ? 'spin' : x.state === 'queued' ? 'clock' : x.ok ? 'check' : 'warn').outerHTML}</span>
      <div style="min-width:0"><div><b>${esc(x.job)}</b> <span class="dim">· ${esc(x.cmd)}${x.note ? ` · ${esc(x.note)}` : ''}</span> <span class="pill ${x.state === 'done' ? 'ok' : x.state}">${x.state === 'queued' ? `queued #${x.position}` : x.state}</span></div><div class="ql" title="${esc(x.line)}">${esc(x.line || '')}</div></div>
      <div>${x.state === 'running' ? `<div class="progress${x.pct == null ? ' ind' : ''}"><i style="width:${x.pct || 0}%"></i></div><div class="dim small mono">${mmss(el)} elapsed${x.pct ? ` · ${x.pct}%` : ''}</div>` : x.ended ? `<div class="dim small">${new Date(x.ended).toLocaleTimeString()} · ${mmss(el)}</div>` : '<div class="dim small">waits for a free slot</div>'}</div>
      <div class="row" style="margin:0">${x.state === 'running' || x.state === 'queued' ? `<button class="sm danger" data-cancel="${x.id}">${x.state === 'queued' ? 'Remove' : 'Stop'}</button>` : ''}${x.state === 'failed' || x.state === 'cancelled' ? `<button class="sm" data-retry="${x.id}">Again</button>` : ''}<button class="sm ghost" data-open="${esc(x.job)}">Open</button></div></div>`;
  }).join('')}</div>`;
}
function wireQueue(P) {
  $$('[data-cancel]', P).forEach((b) => (b.onclick = async (e) => { e.stopPropagation(); try { await api('POST', `/api/queue/${b.dataset.cancel}/cancel`); } catch (er) { toast(er.message, null, { err: true }); } }));
  $$('[data-retry]', P).forEach((b) => (b.onclick = async (e) => { e.stopPropagation(); try { await api('POST', `/api/queue/${b.dataset.retry}/retry`); } catch (er) { toast(er.message, null, { err: true }); } }));
  $$('[data-open]', P).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); location.hash = `#/review/${encodeURIComponent(b.dataset.open)}`; }));
}
async function renders() {
  const P = $('#page-renders'), live = ST.queue.filter((x) => x.state === 'running' || x.state === 'queued'), hist = ST.queue.filter((x) => !(x.state === 'running' || x.state === 'queued')).reverse().slice(0, 40);
  let slots = { gpu: 1, render: 2 }; try { const r = await api('GET', '/api/queue'); slots = { gpu: 1, render: 2, ...(r.slotsCfg || {}) }; ST.locks = r.locks || ST.locks; } catch {}
  const held = ST.locks.filter((x) => !x.stale);
  if (!putPage(P, `<div class="page-head"><div><h1>Renders</h1><div class="sub">One queue for every video. The command line takes the same machine slots, so two videos at once never fight over the GPU.</div></div></div>
    <div class="tiles big"><div class="tile"><span class="k">rendering</span><span class="v">${live.filter((x) => x.state === 'running').length}</span></div><div class="tile"><span class="k">queued</span><span class="v">${live.filter((x) => x.state === 'queued').length}</span></div>
      <div class="tile"><span class="k">Studio renders side by side</span><span class="v"><select id="parSel">${[1, 2, 3, 4].map((n) => `<option ${n === ST.parallel ? 'selected' : ''}>${n}</option>`).join('')}</select></span></div>
      <div class="tile"><span class="k">machine slots held (GPU · render)</span><span class="v">${held.filter((x) => x.name === 'gpu').length} · ${held.filter((x) => x.name === 'render').length}</span></div></div>
    <h2>Now</h2>${queueBox(live, 'Nothing rendering. Renders start from the Studio (Apply &amp; render, a saved grade or mix) or from the command line.')}
    <h2>Machine slots</h2><div class="panel">${held.length ? `<table class="t"><tr><th>slot</th><th>video</th><th>doing</th><th>since</th><th>pid</th></tr>${held.map((x) => `<tr><td class="mono">${x.name}#${x.slot}</td><td>${esc(x.job || '?')}</td><td>${esc(x.what)}</td><td class="mono">${String(x.since).slice(11, 19)}</td><td class="mono">${x.pid}</td></tr>`).join('')}</table>` : '<span class="dim">Nothing holds the GPU or a render slot.</span>'}
      <div class="dim small" style="margin-top:8px">Slots: GPU ${slots.gpu} · render ${slots.render} (change: <span class="mono">benefic locks --slots gpu=1,render=2</span>; an 8 GB card holds one model at a time).</div></div>
    <h2>History</h2>${queueBox(hist, 'No renders yet.')}`)) return;
  decorate(P); wireQueue(P);
  $('#parSel').onchange = async (e) => { try { await api('POST', '/api/settings', { parallel: Number(e.target.value) }); toast(`Up to ${e.target.value} render(s) at once.`); } catch (er) { toast(er.message, null, { err: true }); } };
}

// ---------- the Claude drawer ----------
function drawer(open) {
  const d = $('#drawer'), on = open ?? !d.classList.contains('open');
  d.classList.toggle('open', on); $('#scrim').classList.toggle('open', on); d.setAttribute('aria-hidden', String(!on));
  if (on) drawDrawer();
}
function drawDrawer() {
  const B = app.bundle(), body = $('#drBody'), job = ST.page === 'review' ? ST.job : null;
  const lis = !!B?.listening;
  $('#drAvatar').classList.toggle('on', lis); $('#drState').textContent = job ? (lis ? `listening on ${job}` : `away from ${job}`) : 'pick a video';
  const parts = [];
  if (!job) {
    const L = (ST.ov || []).filter((j) => j.listening);
    parts.push(`<div class="doing"><div class="k">Listening on</div><p>${L.length ? L.map((j) => esc(j.job)).join(', ') : 'no video right now. Tell Claude "review &lt;job&gt;" (one video) or "review &lt;a&gt; and &lt;b&gt;" (several: studio_wait_any).'}</p></div>`);
  } else {
    if (B?.ask) parts.push(`<div class="qcard"><h3>${esc(B.ask.question)}</h3><div class="qopts">${B.ask.options.map((o, i) => `<button data-a="${i}"><b>${esc(o.label)}</b><span class="dim small">${esc(o.detail || '')}</span>${o.image ? `<img src="/media/${encodeURIComponent(job)}/${esc(o.image)}">` : ''}</button>`).join('')}</div><div class="row"><input id="drText" placeholder="or type an answer" style="flex:1"><button class="primary" id="drSend">Send</button></div></div>`);
    const E = B?.edit;
    if (E) {
      parts.push(`<div class="doing"><div class="k">${E.next.kind === 'gate' ? 'Waiting for you' : E.next.kind === 'claude' ? "Claude's turn" : E.next.kind === 'done' ? 'Finished' : 'Next'}</div><p>${esc(E.next.text)}</p></div>`);
      parts.push(`<div class="row" style="margin:0">${(E.engines || []).map((e) => `<span class="pill ${e === 'benefic' ? 'fam' : 'motus'}">${esc(e)}</span>`).join('')}${E.preset ? `<span class="pill fam">style ${esc(E.preset)}</span>` : ''}<span class="dim small">${E.done}/${E.of} steps</span></div>`);
      if (E.steps) parts.push(`<div><h4>The edit, step by step</h4><div class="steps">${E.steps.map((s) => `<div class="step ${s.done ? 'done' : s.id === E.next.id ? 'next' : ''}"><span class="dot"></span><span>${esc(s.id)} <span class="dim small">${s.kind}</span></span></div>`).join('')}</div></div>`);
    } else parts.push('<div class="doing"><div class="k">Edit loop</div><p>Not started for this video (benefic edit).</p></div>');
    const notes = B?.notes || [], by = (st) => notes.filter((n) => n.status === st).length;
    parts.push(`<div><h4>Notes</h4><div class="row" style="margin:0"><span class="pill draft">${by('draft')} draft</span><span class="pill sent">${by('sent')} sent</span><span class="pill claude">${by('claude')} with Claude</span><span class="pill fixed">${by('fixed')} fixed</span><span class="pill approved">${by('approved')} approved</span></div></div>`);
  }
  body.innerHTML = parts.join('');
  $$('[data-a]', body).forEach((b) => (b.onclick = () => app.answerAsk(B.ask.id, B.ask.options[Number(b.dataset.a)].label, '')));
  const s = $('#drSend', body); if (s) s.onclick = () => app.answerAsk(B.ask.id, 'other', $('#drText').value);
}
export function claudeState(on, ask) {
  const p = $('#agentPill'); p.classList.toggle('on', !!on && !ask); p.classList.toggle('waiting', !!ask);
  $('#claude span').textContent = ask ? 'asks you something' : on ? 'listening' : 'away';
  const c = $('#apCount'); c.hidden = !ask; c.textContent = ask ? '1' : '';
  if ($('#drawer').classList.contains('open')) drawDrawer();
}

// ---------- splitters (persisted, double-click resets) ----------
function splitters() {
  const rv = $('#rv2');
  const W = () => (innerWidth < 1500 ? 300 : 340), Hd = () => Math.max(200, Math.min(420, Math.round(innerHeight * 0.38)));
  const get = (k, d) => { try { return Number(localStorage.getItem(k)) || d; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, String(Math.round(v))); } catch {} };
  const apply = () => { rv.style.setProperty('--side-w', `${Math.max(260, Math.min(560, get('ms-side-w', W())))}px`); rv.style.setProperty('--dock-h', `${Math.max(120, Math.min(innerHeight - 260, get('ms-dock-h', Hd())))}px`); };
  apply();
  for (const s of [$('#xsplit'), $('#ysplit')]) {
    const x = s.dataset.axis === 'x';
    s.addEventListener('pointerdown', (e) => {
      s.setPointerCapture(e.pointerId); s.classList.add('drag');
      const r = rv.getBoundingClientRect();
      const mv = (ev) => { if (x) put('ms-side-w', Math.max(260, Math.min(560, r.right - ev.clientX - 4))); else put('ms-dock-h', Math.max(120, Math.min(innerHeight - 260, r.bottom - ev.clientY - 3))); apply(); app.layout(); fits(); };
      const up = () => { s.classList.remove('drag'); s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', up); };
      s.addEventListener('pointermove', mv); s.addEventListener('pointerup', up);
    });
    s.addEventListener('dblclick', () => { try { localStorage.removeItem(x ? 'ms-side-w' : 'ms-dock-h'); } catch {} apply(); app.layout(); fits(); });
  }
}
function fits() { if (ST.page !== 'review') return; fitRow($('#rvTop'), $('#moreTop')); fitRow($('#transport'), $('#moreTr')); }

// ---------- help ----------
const KEYS = [['Space / K', 'Play / pause'], ['J / L', 'Shuttle back / forward (1× 2× 4× 8×)'], ['← / →', 'One frame'], ['Shift+← / →', '5 seconds'], ['Home / End', 'Start / end'], ['[ / ]', 'Previous / next item (graphic, B-roll, sound effect)'], ['{ / }', 'Slower / faster'], ['Shift+E', 'Edit what is on screen (typed edit)'],
  ['I / O', 'Range start / end'], ['Shift+I / Shift+O', 'Go to range start / end'], ['\\', 'Loop the range'], [', / .', 'Previous / next note'], ['N', 'New note at this frame (or the range)'], ['G', 'Type a time'],
  ['Z / Shift+Z', 'Zoom to the range (±5 s) / whole video'], ['+ / −', 'Timeline zoom'], ['F', 'Fullscreen the editor'], ['U', 'Mute'], ['Shift+G', 'Graphics on / off'], ['C', 'Grade before / after'], ['M', 'Mix on / off'],
  ['V P A R E T X', 'Tools: note, pen, arrow, box, circle, text, eraser'], ['S', 'Split at the playhead'], ['Delete', 'Remove the selected segment'], ['Ctrl+Z', 'Undo'], ['Y / B', 'Check fixes: approve / before ⇄ after'], ['Esc', 'Cancel / close'], ['?', 'This help']];
function help(on = true) { $('#helpBody').innerHTML = KEYS.map(([k, v]) => `<div><span>${esc(v)}</span><kbd>${esc(k)}</kbd></div>`).join(''); $('#helpModal').hidden = !on; }

// ---------- boot ----------
decorate(); tooltips(); splitters();
$('#agentPill').onclick = () => drawer(); $('#scrim').onclick = () => drawer(false); $('#drClose').onclick = () => drawer(false);
$('#helpBtn').onclick = () => help(true); $('#helpClose').onclick = () => help(false); $('#helpModal').onclick = (e) => { if (e.target.id === 'helpModal') help(false); };
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#drawer').classList.contains('open')) { drawer(false); e.stopImmediatePropagation(); return; }
  if (e.key === 'Escape' && !$('#helpModal').hidden) { help(false); e.stopImmediatePropagation(); return; }
  if (e.key === 'Escape' && !$('#fxModal').hidden) { closeEffect(); e.stopImmediatePropagation(); return; }
  if ((e.key === '?' || e.key === 'F1') && !e.target.matches('textarea, input, select')) { e.preventDefault(); help(true); }
}, true);
addEventListener('resize', () => { fits(); });
addEventListener('hashchange', route);
app.init({ claudeState, onBundle: (B) => { if (ST.page === 'review') { topFilm(ST.job); if ($('#drawer').classList.contains('open')) drawDrawer(); } }, fits });

// one stream for every page: queue / render / notes / version of any job keep the badges and pages current
let down = null, ES = null, focusJob = null; const jobSubs = new Set();
// 2026-12-13: ONE stream per page (the review page used to open a second one). Chrome allows 6 connections per host across
// all tabs; two streams a tab plus the video proxies starved the media requests, so videos never loaded and play broke.
function stream(focus = focusJob) {
  if (ES && focus === focusJob && ES.readyState !== 2) return ES;
  focusJob = focus; if (ES) ES.close();
  const es = ES = new EventSource('/api/events' + (focus ? `?focus=${encodeURIComponent(focus)}` : ''));
  for (const t of ['version', 'notes', 'listening', 'render', 'ask']) es.addEventListener(t, (e) => { for (const s of jobSubs) s(t, e); });
  es.addEventListener('queue', (e) => { const d = JSON.parse(e.data); ST.queue = d.items; ST.parallel = d.parallel || ST.parallel; badges(); soon(600); });
  for (const t of ['version', 'notes', 'listening']) es.addEventListener(t, () => soon(800));
  es.onopen = () => { if (down) { clearTimeout(down); down = null; } $$('.downbar').forEach((x) => x.remove()); };
  es.onerror = () => { if (!down) down = setTimeout(() => { if (!$('.downbar')) document.body.insertAdjacentHTML('beforeend', '<div class="downbar">The Studio server is not answering. Start it again: benefic studio</div>'); }, 4000); };
}
stream();
window.__studioEvents = { open(job, on) {
  stream(job);
  const f = (t, e) => { let d = {}; try { d = JSON.parse(e.data) || {}; } catch {} if (!d.job || d.job === job) on(t, e); };
  jobSubs.add(f); return { close() { jobSubs.delete(f); } };
} };
$('#railLogo').addEventListener('click', (e) => { e.preventDefault(); appMenu(e.currentTarget); });   // the turtle: Editor / Scripts / Storyboard
refresh().then(() => { if (!location.hash || location.hash === '#/' ) { /* stay on Films */ } route(); });
setInterval(() => { if (ST.page === 'renders' || ST.page === 'now') { tick = true; try { render(); } finally { tick = false; } } }, 2000);
window.__shell = { ST, route, refresh, drawer, statusOf, fits };
