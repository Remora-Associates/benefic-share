// M21 shared UI pieces (VideoHub patterns): toasts, light tooltips, icons from data-icon, popovers, the "⋯" row fit, the API.
import { icon } from './vendor/videohub/icons.js';
export { icon };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function api(method, p, body) {
  const r = await fetch(p, { method, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

/** Light toast, bottom right: 4 s, 7 s for errors, 15 s with an action (VideoHub). */
export function toast(msg, action, { err = false, ms } = {}) {
  const box = $('#toast'); if (!box) return;
  const d = document.createElement('div'); if (err) d.className = 'err';
  d.append(msg);
  if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = () => { d.remove(); action.run(); }; d.append(b); }
  box.append(d);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => d.remove(), ms || (action ? 15000 : err ? 7000 : 4000));
}

/** Put the icon named in data-icon in front of each element's label (once). */
export function decorate(root = document) {
  for (const el of $$('[data-icon]', root)) {
    if (el.dataset.iconDone) continue; el.dataset.iconDone = '1';
    el.prepend(icon(el.dataset.icon));
  }
}
export function setIcon(el, name) { el.querySelector('svg.i')?.remove(); el.prepend(icon(name)); el.dataset.icon = name; }

/** Tooltips: the title attribute becomes a light bubble after 250 ms. */
export function tooltips() {
  let tip = null, timer = null, cur = null;
  const hide = () => { clearTimeout(timer); tip?.remove(); tip = null; if (cur?.dataset.tip) { cur.title = cur.dataset.tip; delete cur.dataset.tip; } cur = null; };
  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest('[title], [data-tip]'); if (el === cur) return;
    hide(); if (!el || !(el.title || el.dataset.tip)) return;
    cur = el; el.dataset.tip = el.title || el.dataset.tip; el.title = '';
    timer = setTimeout(() => {
      if (!document.body.contains(el)) return;
      tip = document.createElement('div'); tip.className = 'tip'; tip.textContent = el.dataset.tip; document.body.append(tip);
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
      let x = Math.min(innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2)), y = r.bottom + 6;
      if (y + t.height > innerHeight - 6) y = r.top - t.height - 6;
      Object.assign(tip.style, { left: `${x}px`, top: `${y}px` });
    }, 250);
  });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
}

/** A popover under an element; returns the box. Closes on outside click / Esc. */
export function popover(anchor, build, cls = '') {
  $$('.pop').forEach((p) => p.remove());
  const p = document.createElement('div'); p.className = `pop ${cls}`; build(p); decorate(p); document.body.append(p);
  const r = anchor.getBoundingClientRect(), b = p.getBoundingClientRect();
  let x = r.left, y = r.bottom + 4;
  if (x + b.width > innerWidth - 8) x = innerWidth - b.width - 8;
  if (y + b.height > innerHeight - 8) y = r.top - b.height - 4;
  if (anchor.closest('.rv2-tools')) { x = r.right + 6; y = Math.min(r.top, innerHeight - b.height - 8); }
  Object.assign(p.style, { left: `${Math.max(8, x)}px`, top: `${Math.max(8, y)}px` });
  const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !p.contains(e.target) && !anchor.contains(e.target)) { p.remove(); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', close, true); } };
  setTimeout(() => { document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', close, true); });
  return p;
}

/** One-line rows that never wrap: the lowest data-pri children hide first; "⋯" shows them (VideoHub dock.js fitRow). */
export function fitRow(row, moreBtn) {
  const kids = [...row.children].filter((c) => c !== moreBtn && c.dataset.pri);
  kids.forEach((c) => c.classList.remove('fit-hide'));
  const hidden = [];
  const over = () => row.scrollWidth > row.clientWidth + 1;
  const order = [...kids].sort((a, b) => Number(a.dataset.pri) - Number(b.dataset.pri));
  for (const c of order) { if (!over()) break; if (c.hidden) continue; c.classList.add('fit-hide'); hidden.push(c); }
  if (moreBtn) {
    moreBtn.hidden = !hidden.length;
    moreBtn.onclick = () => popover(moreBtn, (p) => {
      p.classList.add('menu');
      for (const c of hidden) {
        const clone = c.cloneNode(true); clone.classList.remove('fit-hide'); clone.removeAttribute('id'); clone.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
        if (c.matches('button')) { clone.onclick = () => { c.click(); p.remove(); }; p.append(clone); }
        else if (c.matches('select')) { clone.value = c.value; clone.onchange = () => { c.value = clone.value; c.dispatchEvent(new Event('change')); }; p.append(clone); }
        else { clone.querySelectorAll('button').forEach((b, i) => { const orig = c.querySelectorAll('button')[i]; b.onclick = () => { orig.click(); p.remove(); }; }); p.append(clone); }
      }
    }, 'menu');
  }
}

export const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export const ago = (iso) => { const s = (Date.now() - Date.parse(iso)) / 1000; if (!isFinite(s)) return ''; return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };
