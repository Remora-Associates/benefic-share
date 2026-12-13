// The Blender page (#/blender, in the turtle menu after Benefic Storyboard): the latest renders in OS SYSTEM\BLENDER\renders,
// stand-alone or made for a storyboard, and every storyboard shot marked "Blender: make / have" (engine/lib/blender.mjs).
import { $, $$, api, toast, decorate, esc, icon, ago } from './ui.js';

const BL = { data: null, show: 'all', tests: false, timer: null, shut: [] };
try { Object.assign(BL, JSON.parse(localStorage.getItem('ms-blender') || '{}')); } catch {}
const save = () => { try { localStorage.setItem('ms-blender', JSON.stringify({ show: BL.show, tests: BL.tests, shut: BL.shut })); } catch {} };
const fileUrl = (rel) => `/blender/${rel.split('/').map(encodeURIComponent).join('/')}`;
const posterUrl = (r) => (r.poster ? fileUrl(r.poster) : r.posterFrom ? `/api/blender/poster?f=${encodeURIComponent(r.posterFrom)}&v=${encodeURIComponent(r.updated)}` : '');
const mb = (n) => (n == null ? '' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`);
const tc = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`);
const KIND = { video: ['video', 'preview'], master: ['films', 'master .mov (alpha)'], frames: ['layers', 'PNG frames (alpha)'], still: ['image', 'still'] };

export async function blenderPage(P) {
  clearInterval(BL.timer);
  BL.timer = setInterval(() => { if (P.hidden) return clearInterval(BL.timer); load(P, true); }, 15000);   // new renders show up on their own
  if (!BL.data) P.innerHTML = '<div class="empty">Looking at the Blender renders…</div>';
  await load(P);
}
async function load(P, quiet) {
  try { const d = await api('GET', '/api/blender'); const same = JSON.stringify(d) === JSON.stringify(BL.data); BL.data = d; if (!(quiet && same)) draw(P); }
  catch (e) { if (!quiet) P.innerHTML = `<div class="empty">Could not read the Blender folder: ${esc(e.message)}</div>`; }
}

function draw(P) {
  const D = BL.data, all = D.renders.filter((r) => BL.tests || !r.test);
  const list = all.filter((r) => BL.show === 'all' || r.origin === BL.show);
  const make = D.needs.filter((n) => n.state === 'make'), have = D.needs.filter((n) => n.state !== 'make');
  P.innerHTML = `<div class="page-head"><div><h1>Blender</h1><div class="sub">The latest renders from <span class="mono">${esc(D.dir)}\\renders</span>, stand-alone or made for a storyboard, and the storyboard shots that need one.</div></div><div class="spacer"></div><button id="blRe" data-icon="refresh">Rescan</button></div>
    ${D.installed ? '' : `<div class="empty">No renders folder at <span class="mono">${esc(D.dir)}\\renders</span>. Set <span class="mono">"blender": { "dir": "…" }</span> in settings.json.</div>`}
    <div class="tiles"><div class="tile"><span class="v">${all.length}</span><span class="k">renders</span></div><div class="tile"><span class="v">${all.filter((r) => r.origin === 'storyboard').length}</span><span class="k">for a storyboard</span></div><div class="tile"><span class="v">${all.filter((r) => r.origin === 'standalone').length}</span><span class="k">stand-alone</span></div><div class="tile"><span class="v">${make.length}</span><span class="k">to make</span></div></div>
    <h2>Needed by storyboards · ${make.length} to make${have.length ? `, ${have.length} ready` : ''}</h2>
    ${D.needs.length ? `<div class="bl-needs">${[...make, ...have].map(need).join('')}</div>` : '<div class="empty">No storyboard shot asks for Blender. Shots with a “Blender: make …” line in RUBRIC Storyboards show up here.</div>'}
    <h2>Latest renders</h2>
    <div class="filters"><select id="blShow"><option value="all">All renders</option><option value="storyboard">For a storyboard</option><option value="standalone">Stand-alone</option></select>
      <label class="small muted"><input type="checkbox" id="blTests" ${BL.tests ? 'checked' : ''}> show samples (_name)</label></div>
    ${list.length ? (D.groups || []).map((g) => group(g, list.filter((r) => r.anim === g.id))).join('') : '<div class="empty">No render matches.</div>'}`;
  decorate(P);
  $('#blShow').value = BL.show;
  $('#blShow').onchange = (e) => { BL.show = e.target.value; save(); draw(P); };
  $('#blTests').onchange = (e) => { BL.tests = e.target.checked; save(); draw(P); };
  $('#blRe').onclick = () => load(P);
  $$('details.bl-group', P).forEach((d) => (d.ontoggle = () => { BL.shut = BL.shut.filter((x) => x !== d.dataset.g); if (!d.open) BL.shut.push(d.dataset.g); save(); }));
  // hover plays the preview; click opens it full size
  $$('.bl-card', P).forEach((c) => {
    const v = c.querySelector('video');
    if (v) { c.onmouseenter = () => v.play().catch(() => {}); c.onmouseleave = () => { v.pause(); v.currentTime = 0; }; }
    c.querySelector('.thumb').onclick = () => openRender(D.renders.find((r) => r.id === c.dataset.id));
  });
  $$('[data-copy]', P).forEach((b) => (b.onclick = async (e) => { e.stopPropagation(); const p = `${D.dir}\\renders\\${b.dataset.copy.replaceAll('/', '\\')}`; try { await navigator.clipboard.writeText(p); toast('Path copied'); } catch { toast(p); } }));
  $$('[data-reveal]', P).forEach((b) => (b.onclick = async (e) => { e.stopPropagation(); try { await api('POST', '/api/blender/reveal', { rel: b.dataset.reveal }); } catch (er) { toast(er.message, null, { err: true }); } }));
  $$('[data-goto]', P).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); let r = $(`.bl-card[data-id="${CSS.escape(b.dataset.goto)}"]`, P); if (!r) { BL.show = 'all'; BL.tests = true; draw(P); r = $(`.bl-card[data-id="${CSS.escape(b.dataset.goto)}"]`, P); if (!r) return; } const g = r.closest('details'); if (g && !g.open) g.open = true; r.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1400); }));
  $$('[data-board]', P).forEach((b) => (b.onclick = () => { location.hash = `#/storyboard/${encodeURIComponent(b.dataset.board)}`; }));
  $$('.bl-card img.bl-poster', P).forEach((img) => (img.onerror = () => { img.remove(); }));
}

function need(n) {
  const isMake = n.state === 'make';
  return `<div class="bl-need ${isMake ? 'make' : 'have'}">
    <div class="bl-still">${n.still ? `<img src="/blender-board/${n.still.split('/').map(encodeURIComponent).join('/')}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>
    <div class="bl-need-body">
      <div class="row" style="margin:0;gap:6px"><span class="pill ${isMake ? 'wait' : 'ok'}">${icon(isMake ? 'hammer' : 'check').outerHTML}${isMake ? 'to make' : 'ready'}</span><b>Shot ${n.shot}${n.title ? `: ${esc(n.title)}` : ''}</b>${n.start != null ? `<span class="dim small mono">${tc(n.start)}${n.end != null ? `–${tc(n.end)}` : ''}</span>` : ''}</div>
      <div class="small">${esc(n.text)}</div>
      <div class="dim small">${esc(n.projectTitle)}</div>
      <div class="row" style="margin:0;gap:6px"><button class="sm ghost" data-board="${esc(n.project)}">${icon('layers').outerHTML}Open board</button>${n.render ? `<button class="sm ghost" data-goto="${esc(n.render)}">${icon('video').outerHTML}${isMake ? 'Its template render' : 'The render'}</button>` : ''}${n.book ? `<span class="dim small">cover: <span class="mono">BLENDER\\books\\${esc(n.book)}</span></span>` : ''}</div>
    </div></div>`;
}

function group(g, rs) {
  if (!rs.length) return '';
  const sb = rs.filter((r) => r.origin === 'storyboard').length;
  return `<details class="bl-group" data-g="${esc(g.id)}"${BL.shut.includes(g.id) ? '' : ' open'}><summary><span class="bl-gname">${esc(g.name)}</span><span class="pill fam">${rs.length} render${rs.length === 1 ? '' : 's'}</span>${sb ? `<span class="pill claude">${sb} for a storyboard</span>` : ''}<span class="dim small">latest ${ago(rs[0].updated)}</span>${g.board ? `<span class="dim small" title="Its Blender storyboard folder">board: <span class="mono">BLENDER\\storyboards\\${esc(g.board)}</span></span>` : ''}</summary>
    <div class="grid bl-grid">${rs.map(card).join('')}</div></details>`;
}

function card(r) {
  const poster = posterUrl(r), fmt = r.aspect;
  const boards = r.boards.map((b) => `<a class="pill fam" href="#/storyboard/${encodeURIComponent(b.project)}" title="${esc(b.title)}">${icon('layers').outerHTML}${esc(b.project)}${b.shot ? ` · shot ${b.shot}` : ''}</a>`).join('');
  const files = r.items.filter((x) => !x.check).slice(0, 5).map((x) => `<div class="bl-file"><span title="${esc(KIND[x.kind][1])}">${icon(KIND[x.kind][0]).outerHTML}</span><span class="mono" title="${esc(x.rel)}">${esc(x.name)}</span><span class="dim">${x.frames ? `${x.frames} frames` : mb(x.size)}</span><button class="sm ghost" data-copy="${esc(x.rel)}" title="Copy the full path">Copy path</button></div>`).join('');
  return `<div class="card bl-card" data-id="${esc(r.id)}"><div class="thumb${r.alpha ? ' bl-alpha' : ''}">
      ${poster ? `<img class="bl-poster" src="${poster}" alt="" loading="lazy">` : ''}
      ${r.preview ? `<video src="${fileUrl(r.preview)}" muted loop playsinline preload="none"${poster ? ` poster="${poster}"` : ''}></video>` : ''}
      <span class="fstatus"><span class="pill ${r.origin === 'storyboard' ? 'claude' : 'idle'}">${icon(r.origin === 'storyboard' ? 'layers' : 'box').outerHTML}${r.origin === 'storyboard' ? 'storyboard' : 'stand-alone'}</span></span>
      ${fmt ? `<span class="fmt">${esc(fmt)}</span>` : ''}${r.preview ? `<span class="play">${icon('play').outerHTML}</span>` : ''}</div>
    <div class="body"><div class="t" title="${esc(r.folder)}">${esc(r.slug)}</div>
      <div class="meta"><span>${ago(r.updated)}</span>${r.alpha ? '<span class="pill ok">transparent</span>' : ''}</div>
      ${boards ? `<div class="bl-boards">${boards}</div>` : ''}
      <div class="bl-files">${files}</div>
      <div class="row" style="margin:0"><button class="sm ghost" data-reveal="${esc(r.master || r.items[0].rel)}">${icon('folder').outerHTML}Show in Explorer</button></div></div></div>`;
}

function openRender(r) {
  if (!r?.preview && !r?.poster && !r?.posterFrom) return;
  const m = document.createElement('div'); m.className = 'bl-modal';
  m.innerHTML = `<div class="bl-modal-box${r.alpha ? ' bl-alpha' : ''}">${r.preview ? `<video src="${fileUrl(r.preview)}" controls autoplay loop playsinline></video>` : `<img src="${posterUrl(r)}" alt="">`}<div class="bl-modal-cap"><b>${esc(r.slug)}</b> <span class="dim small">${esc(r.preview || r.poster || '')}</span><span class="spacer"></span><button class="sm" id="blClose">Close</button></div></div>`;
  const close = () => { m.remove(); removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
  m.onclick = (e) => { if (e.target === m) close(); };
  document.body.append(m); $('#blClose', m).onclick = close; addEventListener('keydown', key, true);
}
