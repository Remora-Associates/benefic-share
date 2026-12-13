// The Effects page (#/effects: every effect / look Benefic can do, grouped by where it came from, with previews made by
// `benefic library`) and the Tutorials page (#/tutorials/<slug>: docs/tutorials/*.md rendered by md.js).
import { $, $$, api, toast, decorate, esc, icon } from './ui.js';
import { markdown } from './md.js';

const FX = { lib: null, type: 'all', q: '' };
try { Object.assign(FX, { type: localStorage.getItem('ms-fx-type') || 'all' }); } catch {}
const TYPE_ICON = { graphic: 'layers', caption: 'text', preset: 'palette', motus: 'video', colour: 'sun', finish: 'spark', transition: 'swap', footage: 'camera', sound: 'music' };

async function copy(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(what); } catch { toast('Could not copy: select the text and press Ctrl+C', null, { err: true }); }
}

// ---------- Effects ----------
export async function effectsPage(P, { reload = false } = {}) {
  if (!FX.lib || reload) {
    P.innerHTML = '<div class="empty">Loading the effects library…</div>';
    try { FX.lib = await api('GET', '/api/library'); } catch (e) { P.innerHTML = `<div class="empty">Could not load the library: ${esc(e.message)}</div>`; return; }
  }
  drawEffects(P);
}

function matches(it, srcName) {
  if (FX.type !== 'all' && it.type !== FX.type) return false;
  if (!FX.q) return true;
  const hay = [it.label, it.name, it.what, it.when, it.how, srcName, it.idea, it.type].join(' ').toLowerCase();
  return FX.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

function drawEffects(P) {
  const L = FX.lib;
  if (L.missing || !L.items?.length) {
    P.innerHTML = `<div class="page-head"><div><h1>Effects</h1><div class="sub">Every effect and look Benefic can do, grouped by where it came from.</div></div></div>
      <div class="empty">The effects library has not been built yet. In a terminal in the Benefic folder run <code class="mono">benefic library</code> (a few minutes), then reload this page.</div>`;
    return;
  }
  const srcName = Object.fromEntries(L.sources.map((s) => [s.id, s.name]));
  const typeName = Object.fromEntries(L.types.map((t) => [t.id, t.name]));
  const shown = L.items.filter((it) => matches(it, srcName[it.source]));
  const counts = Object.fromEntries(L.types.map((t) => [t.id, L.items.filter((x) => x.type === t.id).length]));
  const typeBtn = (id, name, n) => `<button class="fx-chip${FX.type === id ? ' on' : ''}" data-type="${id}">${id !== 'all' ? icon(TYPE_ICON[id] || 'dot').outerHTML : ''}${esc(name)} <span class="n">${n}</span></button>`;
  const secs = L.sources.map((s) => {
    const its = shown.filter((x) => x.source === s.id);
    if (!its.length) return '';
    return `<section class="fx-sec" data-source="${esc(s.id)}"><div class="fx-sec-head"><h2>${esc(s.name)} <span class="n">${its.length}</span></h2>
      <p class="fx-credit">${esc(s.credit)}</p><span class="pill fam" title="Licence">${icon('shield').outerHTML}${esc(s.licence)}</span></div>
      <div class="fx-grid">${its.map((it) => fxCard(it, typeName)).join('')}</div></section>`;
  }).join('');
  P.innerHTML = `<div class="page-head"><div><h1>Effects</h1><div class="sub">${L.items.length} effects and looks from ${L.sources.filter((s) => L.items.some((x) => x.source === s.id)).length} sources. Hover a card to see it move; click it for how to use it. Previews are made by <span class="mono">benefic library</span> (run it again after adding a template).</div></div><div class="spacer"></div>
      <label class="search">${icon('search').outerHTML}<input type="search" id="fxq" placeholder="Search effects" value="${esc(FX.q)}"></label><button id="fxRe" data-icon="refresh" title="Reload the catalog">Reload</button></div>
    <div class="fx-types" id="fxTypes">${typeBtn('all', 'All', L.items.length)}${L.types.filter((t) => counts[t.id]).map((t) => typeBtn(t.id, t.name, counts[t.id])).join('')}</div>
    <div class="fx-count dim small" id="fxCount">${shown.length === L.items.length ? '' : `${shown.length} of ${L.items.length} shown`}</div>
    ${secs || '<div class="empty">No effect matches.</div>'}`;
  decorate(P);
  $$('#fxTypes .fx-chip', P).forEach((b) => (b.onclick = () => { FX.type = b.dataset.type; try { localStorage.setItem('ms-fx-type', FX.type); } catch {} drawEffects(P); }));
  $('#fxq', P).oninput = (e) => { FX.q = e.target.value; clearTimeout(FX.qt); FX.qt = setTimeout(() => { drawEffects(P); const f = $('#fxq', P); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 180); };
  $('#fxRe', P).onclick = () => effectsPage(P, { reload: true });
  for (const c of $$('.fx-card', P)) {
    const it = L.items.find((x) => x.id === c.dataset.id);
    c.onclick = (e) => { if (e.target.closest('.fx-copy')) return; openEffect(it); };
    c.onkeydown = (e) => { if (e.key === 'Enter') openEffect(it); };
    const cp = c.querySelector('.fx-copy'); if (cp) cp.onclick = (e) => { e.stopPropagation(); copy(it.how, 'How-to copied'); };
    if (it.preview?.loop) {   // hover: the short silent loop plays over the still
      const box = c.querySelector('.fx-prev');
      c.onmouseenter = () => { if (box.querySelector('video')) return; const v = document.createElement('video'); Object.assign(v, { muted: true, loop: true, autoplay: true, playsInline: true, src: `/library/${it.preview.loop}` }); v.className = 'fx-loop'; box.append(v); v.play?.().catch(() => {}); };
      c.onmouseleave = () => box.querySelector('video')?.remove();
    }
  }
  // a still that fails shows a placeholder instead of a broken image
  $$('.fx-prev img', P).forEach((im) => (im.onerror = () => { im.replaceWith(Object.assign(document.createElement('div'), { className: 'noimg', textContent: 'no preview yet: benefic library' })); }));
}

/** The how-to's key part for the card: no file prefix, no wrapper, no "(or …)" (the detail shows the whole line). */
const shortHow = (h) => String(h).split(/\s{3}\(/)[0].replace(/^\S+\.json\s{2,}/, '').replace(/^"graphics": \{ "<beat>": (.*) \}$/, '$1').trim();

function fxCard(it, typeName) {
  const pv = it.preview || {};
  return `<div class="fx-card" data-id="${esc(it.id)}" data-type="${esc(it.type)}" tabindex="0">
    <div class="fx-prev${it.type === 'sound' ? ' wave' : ''}">${pv.still ? `<img src="/library/${esc(pv.still)}" alt="" loading="lazy">` : '<div class="noimg">no preview</div>'}
      <span class="fx-type">${icon(TYPE_ICON[it.type] || 'dot').outerHTML}${esc(typeName[it.type] || it.type)}</span>${pv.loop ? `<span class="fx-moves" title="Hover to play">${icon('play').outerHTML}</span>` : ''}${pv.audio ? `<span class="fx-moves" title="Click to listen">${icon('volume').outerHTML}</span>` : ''}</div>
    <div class="fx-body"><div class="fx-name" title="${esc(it.name)}">${esc(it.label || it.name)}</div>
      <div class="fx-what">${esc(it.what)}</div>
      ${it.when ? `<div class="fx-when"><b>Use it when</b> ${esc(it.when)}</div>` : ''}
      <div class="fx-how"><code title="${esc(it.how)}">${esc(shortHow(it.how))}</code><button class="fx-copy icon-btn" title="Copy how to use it">${icon('doc').outerHTML}</button></div></div></div>`;
}

export function openEffect(it) {
  const L = FX.lib, s = L.sources.find((x) => x.id === it.source) || {}, t = L.types.find((x) => x.id === it.type) || {};
  const pv = it.preview || {};
  const media = pv.loop ? `<video src="/library/${esc(pv.loop)}" poster="/library/${esc(pv.still || '')}" muted loop autoplay playsinline></video>` : pv.still ? `<img src="/library/${esc(pv.still)}" alt="">` : '<div class="noimg">no preview</div>';
  const B = $('#fxModalBody');
  B.innerHTML = `<div class="fx-big${it.type === 'sound' ? ' wave' : ''}">${media}</div>
    <div class="fx-detail"><div class="row" style="margin:0"><span class="pill fam">${icon(TYPE_ICON[it.type] || 'dot').outerHTML}${esc(t.name || it.type)}</span><span class="spacer"></span><button class="icon-btn" id="fxClose" data-icon="x" title="Close (Esc)"></button></div>
      <h2 class="fx-title">${esc(it.label || it.name)}</h2><div class="dim small mono">${esc(it.name)}</div>
      ${pv.audio ? `<audio controls src="${esc(pv.audio)}" preload="none"></audio>` : ''}
      <h4>What it does</h4><p>${esc(it.what)}</p>
      ${it.when ? `<h4>Use it when</h4><p>${esc(it.when)}</p>` : ''}
      <h4>How to use it</h4><pre class="code fx-howbig"><button class="copy" type="button">Copy</button><code>${esc(it.how)}</code></pre>
      <p class="dim small">Or just tell Claude: "use ${esc(it.label || it.name)}${it.type === 'graphic' ? ' for that beat' : ''}".</p>
      <h4>Where it came from</h4><p><b>${esc(s.name || it.source)}</b>${it.idea ? `: ${esc(it.idea)}` : ''}. <span class="dim">${esc(s.credit || '')}</span></p><p class="dim small">Licence: ${esc(s.licence || '?')}</p>
      ${it.note ? `<p class="dim small">${esc(it.note)}</p>` : ''}
      ${it.file ? `<p class="dim small">Code: <span class="mono">${esc(it.file)}</span></p>` : ''}
      ${it.warn?.length ? `<p class="small" style="color:var(--wait)">Preview note: ${esc(it.warn.join(' · '))}</p>` : ''}</div>`;
  decorate(B);
  $('#fxModal').hidden = false;
  $('#fxClose').onclick = closeEffect;
  B.querySelector('.copy').onclick = () => copy(it.how, 'How-to copied');
  $('#fxModal').onclick = (e) => { if (e.target.id === 'fxModal') closeEffect(); };
}
export function closeEffect() { const m = $('#fxModal'); if (!m || m.hidden) return; m.hidden = true; $('#fxModalBody').innerHTML = ''; }

// ---------- Tutorials ----------
const TU = { list: null };
export async function tutorialsPage(P, slug) {
  try { if (!TU.list) TU.list = (await api('GET', '/api/tutorials')).tutorials; } catch (e) { P.innerHTML = `<div class="empty">Could not load the tutorials: ${esc(e.message)}</div>`; return; }
  if (!TU.list.length) { P.innerHTML = '<div class="empty">No tutorials yet (docs/tutorials/*.md).</div>'; return; }
  const cur = TU.list.find((t) => t.slug === slug) || TU.list[0];
  if (!P.querySelector('.tut-wrap')) P.innerHTML = '<div class="tut-wrap"><nav class="tut-nav" id="tutNav"></nav><article class="tut-body md" id="tutBody"></article></div>';
  $('#tutNav', P).innerHTML = `<div class="tut-nav-h">${icon('book').outerHTML} Tutorials</div>${TU.list.map((t, i) => `<a href="#/tutorials/${encodeURIComponent(t.slug)}" class="${t.slug === cur.slug ? 'on' : ''}" data-slug="${esc(t.slug)}" title="${esc(t.summary)}"><span class="n">${i + 1}</span><span>${esc(t.title)}</span></a>`).join('')}`;
  const body = $('#tutBody', P);
  body.innerHTML = '<div class="dim">Loading…</div>';
  let t; try { t = await api('GET', `/api/tutorials/${encodeURIComponent(cur.slug)}`); } catch (e) { body.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const i = TU.list.indexOf(cur), prev = TU.list[i - 1], next = TU.list[i + 1];
  body.innerHTML = `${markdown(t.md)}<div class="tut-pager">${prev ? `<a href="#/tutorials/${encodeURIComponent(prev.slug)}">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="#/tutorials/${encodeURIComponent(next.slug)}">${esc(next.title)} →</a>` : ''}</div>`;
  body.dataset.slug = cur.slug;
  $$('pre.code .copy', body).forEach((b) => (b.onclick = () => copy(b.parentElement.querySelector('code').textContent, 'Command copied')));
  P.scrollTop = 0; body.scrollTop = 0;
}
