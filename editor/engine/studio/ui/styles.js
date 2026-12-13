// M28: the Styles page (#/styles: every whole-edit style as a card with its 8 s sample on your footage, Help me pick,
// details + mixing) and the New edit page (#/new, #/new/<job>: pick or make a video, drop footage, the engine starts
// intake + transcript in the background, then pick the style, with Claude's recommendation once the transcript exists).
import { $, $$, api, toast, decorate, esc, icon } from './ui.js';
import { STYLE_TAGS, pickStyles, scoreStyle, MIX_PARTS } from '/gfx/styles-core.js';

const ST = { cat: null, tab: 'short', q: '', tags: new Set(), hover: null, timer: null };
try { ST.tab = localStorage.getItem('ms-st-tab') || 'short'; } catch {}

async function catalog(reload = false) { if (!ST.cat || reload) ST.cat = await api('GET', '/api/styles'); return ST.cat; }
const TABS = [['short', 'Short reels (9:16)'], ['long', 'Long-form (16:9)'], ['captions', 'Captions only'], ['all', 'All']];
const inTab = (s, tab) => tab === 'all' || (tab === 'short' ? s.kind === 'reel' && s.aspect !== '16:9' : tab === 'long' ? s.aspect === '16:9' || s.aspect === 'any' : s.kind === 'caption');

/** Badges: why a style is (or isn't) a fit, each with its reason on hover. */
function badges(s, ctx) {
  const B = [];
  if (ctx.recommended?.includes(s.id)) B.push(['rec', 'Recommended', ctx.why?.[s.id] || 'recommended for this video']);
  if (ctx.fits?.includes(s.id)) B.push(['fit', 'Fits', 'matches what you typed or ticked']);
  if (s.yours) B.push(['yours', 'Yours', 'made from your own reference']);
  if (s.engine === 'motus') B.push(['motus', 'motus', 'a motus style: it draws the whole frame']);
  if (s.aspect === '16:9') B.push(['shape', '16:9', 'made for horizontal video']);
  if (ctx.format && s.aspect !== 'any' && s.aspect !== ctx.format) B.push(['warn', `not ${ctx.format}`, `this video is ${ctx.format}; the style is made for ${s.aspect}`]);
  if (s.needs?.broll) B.push(['need', 'needs B-roll', 'works best with your own B-roll in the job']);
  if (s.needs?.inputs) B.push(['need', 'special footage', `needs ${s.needs.inputs}`]);
  if (s.needs?.matte) B.push(['need', 'cut-out', 'cuts you out of the background (GPU time)']);
  return B.map(([k, l, t]) => `<span class="st-badge ${k}" title="${esc(t)}">${esc(l)}</span>`).join('');
}

function card(s, ctx) {
  const thumb = s.still ? `<img src="${esc(s.still)}" alt="" loading="lazy">` : '<div class="noimg">no sample yet: benefic library</div>';
  return `<div class="st-card${ctx.recommended?.includes(s.id) ? ' rec' : ''}${ctx.fits?.includes(s.id) ? ' fit' : ''}" data-id="${esc(s.id)}" tabindex="0">
    <div class="st-prev${s.aspect === '16:9' ? ' wide' : ''}">${thumb}${s.loop ? `<span class="fx-moves" title="Hover to play the 8 s sample">${icon('play').outerHTML}</span>` : ''}</div>
    <div class="st-body"><div class="st-badges">${badges(s, ctx)}</div>
      <div class="st-name">${esc(s.label)}<button class="st-fav${s.fav ? ' on' : ''}" data-id="${esc(s.id)}" title="${s.fav ? 'Remove from favourites' : 'Add to favourites'}" aria-label="Favourite">${s.fav ? '★' : '☆'}</button></div><div class="st-from dim small">${esc(s.from)}</div>
      <div class="st-blurb">${esc(s.blurb)}</div>
      <div class="st-say dim small">Say: “${esc(s.say)}”</div>
      ${ctx.job ? `<button class="primary st-use" data-id="${esc(s.id)}">Use this style</button>` : ''}</div></div>`;
}

/** One sample plays at a time, after a 120 ms hover (so sweeping the mouse across the grid doesn't start them all). */
function wireHover(root) {
  for (const c of $$('.st-card', root)) {
    const s = ST.cat.styles.find((x) => x.id === c.dataset.id); if (!s?.loop) continue;
    const box = c.querySelector('.st-prev');
    c.onmouseenter = () => { clearTimeout(ST.timer); ST.timer = setTimeout(() => {
      $$('.st-prev video', root).forEach((v) => v.remove());
      const v = document.createElement('video'); Object.assign(v, { muted: true, loop: true, autoplay: true, playsInline: true, src: s.loop }); box.append(v); v.play?.().catch(() => {});
    }, 120); };
    c.onmouseleave = () => { clearTimeout(ST.timer); box.querySelector('video')?.remove(); };
  }
}

/** The gallery (shared by #/styles and #/new/<job>). ctx: { job, format, recommended: [ids], why: {id: text}, onPick } */
function drawGallery(G, ctx) {
  const cat = ST.cat, all = cat.styles;
  const q = { text: ST.q, tags: [...ST.tags], aspect: ctx.format || null };
  const asked = ST.q.trim() || ST.tags.size;
  const best = asked ? pickStyles(all, q, 2) : [];
  const ctx2 = { ...ctx, fits: best.map((b) => b.id) };
  const shown = all.filter((s) => inTab(s, ST.tab));
  const recFirst = (list) => (ctx.recommended?.length ? [...list].sort((a, b) => (ctx.recommended.indexOf(a.id) + 1 || 99) - (ctx.recommended.indexOf(b.id) + 1 || 99)) : list);
  const order = asked ? [...shown].sort((a, b) => scoreStyle(b, q).score - scoreStyle(a, q).score) : recFirst(shown);
  G.innerHTML = `<div class="st-tabs">${TABS.map(([k, l]) => `<button class="fx-chip${ST.tab === k ? ' on' : ''}" data-tab="${k}">${esc(l)} <span class="n">${all.filter((s) => inTab(s, k)).length}</span></button>`).join('')}</div>
    <details class="st-help"${asked ? ' open' : ''}><summary>${icon('spark').outerHTML} Help me pick</summary>
      <div class="st-help-body"><input type="text" id="stq" placeholder="What is the video? e.g. a tier list of my favourite tools, or a story about my first client" value="${esc(ST.q)}">
        <div class="st-tags">${Object.entries(cat.tags).map(([k, l]) => `<button class="st-tag${ST.tags.has(k) ? ' on' : ''}" data-tag="${k}">${esc(l)}</button>`).join('')}</div>
        ${best.length ? `<div class="st-best">Best fits: ${best.map((b) => `<b>${esc(all.find((s) => s.id === b.id)?.label || b.id)}</b> <span class="dim">(${esc(b.why.join('; ') || 'closest')})</span>`).join(' · ')}</div>` : '<div class="dim small">Type a sentence or tick what is in the video: the two best styles are marked "Fits". It runs here, no AI.</div>'}</div></details>
    ${order.some((s) => s.fav) ? `<h3 class="st-sec">★ Favourites</h3><div class="st-grid st-favs">${order.filter((s) => s.fav).map((s) => card(s, ctx2)).join('')}</div><h3 class="st-sec">All styles</h3>` : ''}
    <div class="st-grid">${order.filter((s) => !s.fav).map((s) => card(s, ctx2)).join('') || '<div class="empty">No other style in this tab.</div>'}</div>`;
  decorate(G);
  $$('.st-tabs .fx-chip', G).forEach((b) => (b.onclick = () => { ST.tab = b.dataset.tab; try { localStorage.setItem('ms-st-tab', ST.tab); } catch {} drawGallery(G, ctx); }));
  const qi = $('#stq', G); if (qi) qi.oninput = (e) => { ST.q = e.target.value; clearTimeout(ST.qt); ST.qt = setTimeout(() => { drawGallery(G, ctx); const f = $('#stq', G); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 250); };
  $$('.st-tag', G).forEach((b) => (b.onclick = () => { const k = b.dataset.tag; if (ST.tags.has(k)) ST.tags.delete(k); else ST.tags.add(k); drawGallery(G, ctx); }));
  for (const c of $$('.st-card', G)) {
    const s = all.find((x) => x.id === c.dataset.id);
    c.onclick = (e) => { if (e.target.closest('.st-use') || e.target.closest('.st-fav')) return; openStyle(s, ctx); };
    c.onkeydown = (e) => { if (e.key === 'Enter') openStyle(s, ctx); };
  }
  $$('.st-use', G).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); ctx.onPick?.(b.dataset.id, {}); }));
  $$('.st-fav', G).forEach((b) => (b.onclick = async (e) => {   // star: saved in presets/favourites.json
    e.stopPropagation(); const s = all.find((x) => x.id === b.dataset.id); if (!s) return;
    try { await api('POST', '/api/styles/fav', { id: s.id, on: !s.fav }); s.fav = !s.fav; drawGallery(G, ctx); } catch (err) { toast(`Could not save the favourite: ${err.message}`); }
  }));
  wireHover(G);
}

/** Details: the sample big, what it does, when, what it can't do yet, and (with a job) mixing parts of another style. */
function openStyle(s, ctx) {
  const lenders = (part) => ST.cat.styles.filter((x) => x.id !== s.id && x.lends.includes(part));
  const B = $('#fxModalBody');
  const media = s.loop ? `<video src="${esc(s.loop)}" poster="${esc(s.still || '')}" muted loop autoplay playsinline></video>` : s.still ? `<img src="${esc(s.still)}" alt="">` : '<div class="noimg">no sample</div>';
  B.innerHTML = `<div class="fx-big${s.aspect === '16:9' ? ' wide' : ''}">${media}</div>
    <div class="fx-detail"><div class="row" style="margin:0"><span class="pill fam">${icon('palette').outerHTML}Style · ${esc(s.from)}</span><span class="spacer"></span><button class="icon-btn" id="fxClose" data-icon="x" title="Close (Esc)"></button></div>
      <h2 class="fx-title">${esc(s.label)}</h2><div class="dim small mono">${esc(s.id)} · ${esc(s.aspect)} · ${esc(s.kind)}</div>
      <div class="st-badges" style="margin-top:8px">${badges(s, ctx)}</div>
      <h4>What it looks like</h4><p>${esc(s.blurb)}</p>
      ${s.cues?.length ? `<h4>Best for</h4><ul>${s.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${s.paceNote ? `<h4>Pace</h4><p>${esc(s.pace)}: ${esc(s.paceNote)}</p>` : ''}
      ${s.notYet?.length ? `<h4>Not reproduced yet</h4><p class="dim small">The sample shows what Benefic does in this style today. Still to come (M30–M31):</p><ul class="dim small">${s.notYet.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      <h4>Use it</h4><pre class="code"><code>${esc(s.use)}</code></pre><p class="dim small">Or tell Claude: “${esc(s.say)}”.</p>
      ${ctx.job && s.engine === 'benefic' ? `<h4>Mix in parts of another style</h4><div class="st-mix">${Object.entries(MIX_PARTS).map(([part, P]) => {
        const L = lenders(part); if (!s.lends.includes(part) && !L.length) return '';
        return `<label><span>${esc(P.label)}</span><select data-part="${part}"><option value="">this style's own</option>${L.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</select></label>`;
      }).join('')}</div>` : ''}
      ${s.mixConflicts?.length ? `<p class="dim small">${esc(s.mixConflicts.join(' · '))}</p>` : ''}
      ${ctx.job ? `<div class="row" style="margin-top:14px"><button class="primary" id="stUse">${icon('check').outerHTML} Use this style for ${esc(ctx.job)}</button></div>` : ''}</div>`;
  decorate(B);
  $('#fxModal').hidden = false;
  $('#fxClose').onclick = closeModal;
  $('#fxModal').onclick = (e) => { if (e.target.id === 'fxModal') closeModal(); };
  const u = $('#stUse'); if (u) u.onclick = () => { const mix = {}; $$('.st-mix select', B).forEach((sel) => { if (sel.value) mix[sel.dataset.part] = sel.value; }); closeModal(); ctx.onPick?.(s.id, mix); };
}
function closeModal() { const m = $('#fxModal'); if (!m || m.hidden) return; m.hidden = true; $('#fxModalBody').innerHTML = ''; }

// ---------- #/styles ----------
export async function stylesPage(P) {
  P.innerHTML = '<div class="empty">Loading the styles…</div>';
  try { await catalog(true); } catch (e) { P.innerHTML = `<div class="empty">Could not load the styles: ${esc(e.message)}</div>`; return; }
  const n = ST.cat.styles.length, withSample = ST.cat.styles.filter((s) => s.loop).length;
  P.innerHTML = `<div class="page-head"><div><h1>Styles</h1><div class="sub">${n} whole-edit styles. Each card plays an 8 s sample on your own footage: hover to watch, click for details. To start a video in one, use <a href="#/new">New edit</a>.${withSample < n ? ` (${n - withSample} without a sample yet: run <span class="mono">benefic library</span>.)` : ''}</div></div></div><div id="stGallery"></div>`;
  drawGallery($('#stGallery', P), {});
}

// ---------- #/new and #/new/<job> ----------
const NE = { poll: null };
export async function newEditPage(P, job) {
  clearInterval(NE.poll);
  if (!job) return chooseJob(P);
  return pickForJob(P, job);
}

async function chooseJob(P) {
  P.innerHTML = '<div class="empty">Loading…</div>';
  let jobs; try { jobs = (await api('GET', '/api/inbox')).jobs; } catch (e) { P.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const fresh = jobs.filter((j) => !j.test && !j.started);
  const files = (j) => Object.entries(j.files).filter(([, n]) => n).map(([r, n]) => `${n} ${r}`).join(', ') || 'empty';
  P.innerHTML = `<div class="page-head"><div><h1>New edit</h1><div class="sub">1. Pick a video (or make one and drop the footage in) · 2. Benefic gets it ready while you choose · 3. Pick the style before anything is edited.</div></div></div>
    <section class="ne-sec"><h2>Make a new video</h2>
      <div class="row ne-make"><input type="text" id="neName" placeholder="name, e.g. tier-list-tools" spellcheck="false"><button class="primary" id="neMake">${icon('plus').outerHTML} Make it</button></div>
      <p class="dim small">Makes <span class="mono">inbox\\&lt;name&gt;\\raw, audio, broll, music</span>. Then drop your files on the next screen, or copy them into that folder.</p></section>
    <section class="ne-sec"><h2>Or pick one that is waiting</h2>
      ${fresh.length ? `<div class="ne-list">${fresh.map((j) => `<a class="ne-job" href="#/new/${encodeURIComponent(j.job)}"><b>${esc(j.job)}</b><span class="dim small">${esc(files(j))}</span><span class="small">${j.picked ? `style: ${esc(j.preset || 'default')}` : j.transcript === 'done' ? 'ready to style' : j.render?.running ? 'getting ready…' : 'not started'}</span></a>`).join('')}</div>` : '<div class="dim">No video is waiting in the inbox.</div>'}</section>`;
  decorate(P);
  $('#neMake', P).onclick = async () => {
    const name = $('#neName', P).value.trim();
    try { await api('POST', '/api/new', { job: name }); location.hash = `#/new/${encodeURIComponent(name)}`; } catch (e) { toast(e.message, null, { err: true }); }
  };
  $('#neName', P).onkeydown = (e) => { if (e.key === 'Enter') $('#neMake', P).click(); };
}

async function pickForJob(P, job) {
  await catalog().catch(() => null);
  ST.q = ''; ST.tags.clear();   // a fresh pick: the recommendation leads until the user types or ticks something here
  P.innerHTML = `<div class="page-head"><div><h1>New edit: ${esc(job)}</h1><div class="sub" id="neSub">Loading…</div></div><div class="spacer"></div><button id="neReveal" data-icon="folder">Open the folder</button></div>
    <div class="ne-drop" id="neDrop">${icon('upload').outerHTML} Drop your footage here (video → raw, audio → audio). Files already in the inbox are never replaced.<div id="neFiles" class="small"></div></div>
    <div class="ne-state" id="neState"></div>
    <div id="neRec"></div><div id="stGallery"></div>`;
  decorate(P);
  $('#neReveal', P).onclick = () => api('POST', `/api/job/${encodeURIComponent(job)}/reveal`).catch((e) => toast(e.message, null, { err: true }));
  const drop = $('#neDrop', P);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('on'); };
  drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = async (e) => {
    e.preventDefault(); drop.classList.remove('on');
    for (const f of [...e.dataTransfer.files]) {
      const line = document.createElement('div'); line.textContent = `${f.name}: uploading…`; $('#neFiles', P).append(line);
      try {
        const r = await fetch(`/api/upload/${encodeURIComponent(job)}?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'x-benefic': '1' }, body: f });
        const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status);
        line.textContent = `${f.name} → ${j.file} ✓`;
      } catch (err) { line.textContent = `${f.name}: ${err.message}`; line.style.color = 'var(--bad, #e66)'; }
    }
    // the engine starts on it straight away (intake + transcript, on this PC) while the user looks at styles
    if ($$('#neFiles div', P).some((d) => d.textContent.endsWith('✓'))) await api('POST', `/api/job/${encodeURIComponent(job)}/prep`).catch(() => {});
    refresh();
  };
  const ctx = { job, onPick: async (id, mix) => {
    try {
      const r = await api('POST', `/api/job/${encodeURIComponent(job)}/style`, { preset: id, mix });
      toast(`${job}: ${ST.cat.styles.find((s) => s.id === id)?.label || id}${Object.keys(r.mix || {}).length ? ' + mix' : ''}. Claude starts the edit.`);
      refresh();
    } catch (e) { toast(e.message, null, { err: true }); }
  } };
  let drawn = '';
  async function refresh() {
    let s; try { s = await api('GET', `/api/job/${encodeURIComponent(job)}/suggest`); } catch (e) { $('#neSub', P).textContent = e.message; return; }
    const inbox = (await api('GET', '/api/inbox')).jobs.find((j) => j.job === job);
    const nfiles = inbox ? inbox.files.raw + inbox.files.audio : 0;
    const running = s.render && (s.render.running || s.render.queued);
    $('#neSub', P).innerHTML = nfiles ? `${inbox.files.raw} video file(s), ${inbox.files.audio} audio file(s)${inbox.files.broll ? `, ${inbox.files.broll} B-roll` : ''}${s.format ? ` · ${esc(s.format)}` : ''}` : 'No footage yet: drop it below or copy it into the folder.';
    const stateBits = [`${s.intake ? '✔' : running ? '…' : '·'} footage checked`, `${s.transcript ? '✔' : running ? '…' : '·'} transcript`, `${s.suggest ? '✔' : '·'} recommendation`, `${s.picked ? '✔' : '·'} style picked`];
    $('#neState', P).innerHTML = `<div class="ne-steps">${stateBits.map((b) => `<span>${esc(b)}</span>`).join('')}</div>
      ${!s.transcript && !running && nfiles ? `<button class="primary" id="nePrep">${icon('bolt').outerHTML} Get it ready (checks the footage and transcribes it, on this PC)</button>` : ''}
      ${running ? `<div class="small dim">${esc(s.render.line || 'working…')}</div>` : ''}
      ${s.picked ? `<div class="ne-picked">${icon('check').outerHTML} Style: <b>${esc(ST.cat.styles.find((x) => x.id === s.preset || x.id === `motus:${s.preset}`)?.label || s.preset || 'default')}</b>${Object.keys(s.mix || {}).length ? ` with ${esc(Object.entries(s.mix).map(([p, f]) => `${MIX_PARTS[p]?.label || p} from ${f}`).join(', '))}` : ''}. Claude has been told; it starts the edit (<span class="mono">benefic edit ${esc(job)} --go</span>). You can still pick another.</div>` : ''}`;
    decorate($('#neState', P));
    const pb = $('#nePrep', P); if (pb) pb.onclick = async () => { try { await api('POST', `/api/job/${encodeURIComponent(job)}/prep`); refresh(); } catch (e) { toast(e.message, null, { err: true }); } };
    const sg = s.suggest;
    ctx.format = s.format; ctx.recommended = sg?.picks?.map((p) => p.style) || []; ctx.why = Object.fromEntries((sg?.picks || []).map((p) => [p.style, p.why]));
    $('#neRec', P).innerHTML = sg ? `<div class="ne-rec">${icon(sg.by === 'claude' ? 'claude' : 'spark').outerHTML}<div><b>${sg.by === 'claude' ? 'Claude recommends' : 'Recommended'}:</b> ${sg.picks.map((p) => `<b>${esc(ST.cat.styles.find((x) => x.id === p.style)?.label || p.style)}</b>${p.why ? ` <span class="dim">(${esc(p.why)})</span>` : ''}`).join(' or ')}
      <div class="dim small">Heard: “${esc(sg.heard)}”</div></div></div>` : s.transcript ? '' : '<div class="dim small ne-rec-wait">The recommendation appears when the transcript is ready. You can pick a style already.</div>';
    decorate($('#neRec', P));
    const key = JSON.stringify([ctx.recommended, ctx.format]);
    if (key !== drawn) { drawn = key; drawGallery($('#stGallery', P), ctx); }
    if (!running && (s.transcript || !nfiles)) { clearInterval(NE.poll); NE.poll = null; }
    else if (!NE.poll) NE.poll = setInterval(() => { if (!document.body.contains(P) || P.hidden) { clearInterval(NE.poll); NE.poll = null; return; } refresh(); }, 3000);
  }
  await refresh();
}
