// M68 Line plan page (#/plan/<job>): Joseph's planning document inside the Studio. One row per spoken line of the cut: what happens on
// screen (note), references (Ctrl+V a screenshot into the clicked row, drop image files, or "+ library" = the style's scene library),
// "A-roll + text", "reuse scene from Lxx", a section tag, ▶ play the line from the cut. Autosaves to plan/lineplan.json; the beat-map
// step builds from it (engine/lib/lineplan.mjs). "Send to Claude" copies the plan as markdown.
import { $, $$, api, toast, esc } from './ui.js';

const S = { job: null, P: null, focus: null, timers: {} };
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; };

export async function planPage(P, job) {
  S.job = job || S.job;
  if (!S.job) { P.innerHTML = '<div class="empty">Open a film first (Films), then come back to its line plan.</div>'; return; }
  try { S.P = await api('GET', `/api/lineplan/${encodeURIComponent(S.job)}`); }
  catch (e) { P.innerHTML = `<div class="empty">No line plan for ${esc(S.job)}: ${esc(e.message)}</div>`; return; }
  draw(P);
}

function draw(P) {
  const D = S.P, planned = D.lines.filter((l) => l.note || l.refs.length || l.aroll || l.reuse).length;
  P.innerHTML = `<style>
    .lp{display:flex;flex-direction:column;gap:14px;max-width:1500px;margin:0 auto;padding-bottom:60px}
    .lp-top{display:flex;align-items:center;gap:14px;background:#0a0a0a;color:#fff;border-radius:var(--r3);padding:14px 18px;position:sticky;top:0;z-index:5}
    .lp-top b{font-size:17px}.lp-top small{color:#9a9a9a;font-size:12.5px}.lp-top .sp{flex:1}
    .lp-top .saved{color:#4cb848;font-size:12px}
    .lp-top button{border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}
    .lp-exp{background:#2a2a2a;color:#fff}.lp-send{background:#c8101a;color:#fff}
    .lp h2{margin:6px 2px 0;font-size:20px}
    .lp-row{display:grid;grid-template-columns:40% 27% 1fr;gap:12px;background:var(--s1);border:1px solid var(--line);border-radius:var(--r3);padding:12px}
    .lp-row.on{outline:2px solid var(--accent)}.lp-row.aroll .lp-note{opacity:.45}
    .lp-note{width:100%;min-height:96px;resize:vertical;border:1px solid var(--line);border-radius:10px;background:var(--s2);color:var(--t1);padding:10px;font:14px/1.45 inherit}
    .lp-refs{border:1px dashed var(--line);border-radius:10px;padding:8px;display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start;position:relative;min-height:96px}
    .lp-refs.drag{border-color:var(--accent);background:var(--accent-a)}
    .lp-refs .hint{color:var(--t3);font-size:11.5px;line-height:1.4;max-width:100%}
    .lp-ref{position:relative}.lp-ref img{height:120px;border-radius:8px;display:block;box-shadow:0 4px 12px #0006}
    .lp-ref i{position:absolute;top:-6px;right:-6px;background:#000;color:#fff;border-radius:50%;width:18px;height:18px;font:12px/18px sans-serif;text-align:center;cursor:pointer;font-style:normal}
    .lp-ref span{display:block;font-size:10.5px;color:var(--t3);max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .lp-lib{position:absolute;right:8px;bottom:8px;background:#000;color:#fff;border:0;border-radius:999px;padding:5px 11px;font-size:11.5px;font-weight:700;cursor:pointer}
    .lp-line{display:flex;flex-direction:column;gap:8px;background:var(--s2);border-radius:10px;padding:10px 12px}
    .lp-meta{display:flex;align-items:center;gap:8px;font-size:12px}.lp-meta b{font-size:13px}.lp-meta small{color:var(--t3)}
    .lp-meta input{width:96px;border:1px solid var(--line);border-radius:999px;background:var(--s1);color:var(--t1);padding:2px 8px;font-size:11px;text-transform:uppercase}
    .lp-play{margin-left:auto;background:#000;color:#fff;border:0;border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer}
    .lp-text{font-size:17px;font-weight:700;line-height:1.3}
    .lp-opts{display:flex;gap:12px;align-items:center;font-size:12px;color:var(--t2)}
    .lp-opts select{background:var(--s1);color:var(--t1);border:1px solid var(--line);border-radius:6px;font-size:12px}
    .lp-vid{position:fixed;right:24px;bottom:24px;width:220px;border-radius:12px;box-shadow:0 10px 30px #000a;z-index:20;display:none}
    .lp-pick{position:fixed;inset:0;background:#000b;z-index:30;display:flex;align-items:center;justify-content:center}
    .lp-pick>div{background:var(--s1);border-radius:16px;padding:18px;max-width:1100px;max-height:84vh;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
    .lp-pick figure{margin:0;cursor:pointer;text-align:center}.lp-pick img{width:100%;border-radius:8px}.lp-pick figcaption{font-size:11.5px;margin-top:4px}
    .lp-pick figure.gap{opacity:.5}
    .lp-lost{color:#d08a2a;font-size:12.5px}
  </style>
  <div class="lp">
    <div class="lp-top"><div><b>Line plan</b><br><small>${esc(D.job)} · ${fmt(D.duration)} · ${D.lines.length} lines · ${planned} planned · style ${esc(D.style)}</small></div><div class="sp"></div>
      <span class="saved" id="lpSaved">${D.updated ? 'saved' : ''}</span><button class="lp-exp" id="lpExp">Export .md</button><button class="lp-send" id="lpSend">Send to Claude</button></div>
    <h2>Plan it line by line</h2>
    ${D.lost.length ? `<div class="lp-lost">The recut removed ${D.lost.length} planned line(s): ${D.lost.map((x) => `${esc(x.id)} "${esc(x.text.slice(0, 40))}"`).join('; ')}</div>` : ''}
    ${D.lines.map((l) => row(l, D)).join('')}
    <h2>Batch previews</h2><div id="lpBatches" class="lp-lost">Loading the batch strips…</div>
  </div>
  <video class="lp-vid" id="lpVid" ${D.video ? `src="${D.video}"` : ''} preload="metadata" controls></video>`;
  wire(P);
  batches(P);
}

function row(l, D) {
  const opts = D.lines.filter((x) => x.id < l.id).map((x) => `<option value="${x.id}" ${l.reuse === x.id ? 'selected' : ''}>${x.id}</option>`).join('');
  return `<div class="lp-row${l.aroll ? ' aroll' : ''}" data-id="${l.id}">
    <textarea class="lp-note" placeholder="What happens on screen for this line? (design, animation, text, camera…)">${esc(l.note)}</textarea>
    <div class="lp-refs">${l.refs.length ? '' : '<div class="hint">References: click this line, then Ctrl+V a screenshot, or drop image files here.</div>'}
      ${l.refs.map((r, k) => `<div class="lp-ref"><img src="${r.scene ? `/api/lineplan/lib?f=${encodeURIComponent(`presets/${D.style}/scenes/${r.scene}/design.png`)}` : `/media/${encodeURIComponent(D.job)}/${r.file}`}"><i data-k="${k}" title="remove">×</i><span>${esc(r.scene || r.name || '')}</span></div>`).join('')}
      ${D.library.length ? `<button class="lp-lib">+ ${esc(D.style)} library</button>` : ''}</div>
    <div class="lp-line"><div class="lp-meta"><b>${l.id}</b><small>${fmt(l.t0)}-${fmt(l.t1)} s</small><input class="lp-tag" placeholder="section" value="${esc(l.tag)}"><button class="lp-play">▶ play</button></div>
      <div class="lp-text">${esc(l.text)}</div>
      <div class="lp-opts"><label><input type="checkbox" class="lp-aroll" ${l.aroll ? 'checked' : ''}> A-roll + text</label>
        <label>reuse scene from <select class="lp-reuse"><option value="">—</option>${opts}</select></label></div></div></div>`;
}

function wire(P) {
  const save = (id, patch, now = false) => {
    clearTimeout(S.timers[id]);
    const go = async () => { try { S.P = { ...S.P, ...(await api('POST', `/api/lineplan/${encodeURIComponent(S.job)}/line`, { id, ...patch })) }; $('#lpSaved', P).textContent = 'saved'; } catch (e) { toast(e.message, null, { err: true }); } };
    $('#lpSaved', P).textContent = 'saving…';
    if (now) go(); else S.timers[id] = setTimeout(go, 600);
  };
  const addRef = async (id, body) => { try { S.P = { ...S.P, ...(await api('POST', `/api/lineplan/${encodeURIComponent(S.job)}/ref`, { id, ...body })) }; draw(P); focus(P, id); } catch (e) { toast(e.message, null, { err: true }); } };
  const toData = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  for (const R of $$('.lp-row', P)) {
    const id = R.dataset.id;
    R.addEventListener('mousedown', () => focus(P, id));
    $('.lp-note', R).addEventListener('input', (e) => save(id, { note: e.target.value }));
    $('.lp-tag', R).addEventListener('input', (e) => save(id, { tag: e.target.value }));
    $('.lp-aroll', R).addEventListener('change', (e) => { R.classList.toggle('aroll', e.target.checked); save(id, { aroll: e.target.checked }, true); });
    $('.lp-reuse', R).addEventListener('change', (e) => save(id, { reuse: e.target.value || null }, true));
    $('.lp-play', R).addEventListener('click', () => play(P, id));
    const Z = $('.lp-refs', R);
    Z.addEventListener('dragover', (e) => { e.preventDefault(); Z.classList.add('drag'); });
    Z.addEventListener('dragleave', () => Z.classList.remove('drag'));
    Z.addEventListener('drop', async (e) => { e.preventDefault(); Z.classList.remove('drag'); for (const f of [...e.dataTransfer.files].filter((x) => /^image\//.test(x.type))) await addRef(id, { dataUrl: await toData(f), name: f.name }); });
    for (const x of $$('.lp-ref i', Z)) x.addEventListener('click', async (e) => { e.stopPropagation(); try { S.P = { ...S.P, ...(await api('POST', `/api/lineplan/${encodeURIComponent(S.job)}/unref`, { id, k: +x.dataset.k })) }; draw(P); } catch (er) { toast(er.message, null, { err: true }); } });
    $('.lp-lib', Z)?.addEventListener('click', (e) => { e.stopPropagation(); pick(P, id, addRef); });
  }
  document.onpaste = async (e) => {
    if (!S.focus || !document.body.contains(P) || P.hidden) return;
    const imgs = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith('image/'));
    if (!imgs.length) return;
    e.preventDefault();
    for (const it of imgs) await addRef(S.focus, { dataUrl: await toData(it.getAsFile()), name: 'pasted' });
  };
  $('#lpExp', P).onclick = async () => { try { const r = await api('GET', `/api/lineplan/${encodeURIComponent(S.job)}/md`); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.md], { type: 'text/markdown' })); a.download = `${S.job}-lineplan.md`; a.click(); toast(`Exported (also saved to plan/lineplan.md): ${r.planned} of ${r.lines} lines planned`); } catch (e) { toast(e.message, null, { err: true }); } };
  $('#lpSend', P).onclick = async () => { try { const r = await api('GET', `/api/lineplan/${encodeURIComponent(S.job)}/md`); await navigator.clipboard.writeText(`Here is my line plan for ${S.job}: build the edit from it (benefic beat map reads plan/lineplan.json).\n\n${r.md}`); $('#lpSend', P).textContent = 'Copied'; toast('Plan copied: paste it to Claude (it is also in plan/lineplan.md)'); setTimeout(() => { const b = $('#lpSend', P); if (b) b.textContent = 'Send to Claude'; }, 2500); } catch (e) { toast(e.message, null, { err: true }); } };
}

async function batches(P) {   // M69: still strips per batch; Looks right / note, before the moving render
  const box = $('#lpBatches', P); if (!box) return;
  let B; try { B = await api('GET', `/api/batches/${encodeURIComponent(S.job)}`); } catch (e) { box.textContent = `No batch previews yet (run benefic gfx ${S.job}): ${e.message}`; return; }
  if (!B.batches.length) { box.textContent = `No batch previews yet: run benefic gfx ${S.job}.`; return; }
  box.className = ''; box.innerHTML = `<p style="color:var(--t3);font-size:12.5px">${B.gate ? (B.open ? 'Every batch approved: the moving render can run.' : 'The moving render waits until every batch looks right.') : 'Batch gate off for this style (previews only).'}</p>` + B.batches.map((b) => `<div class="lp-row" style="grid-template-columns:1fr 280px" data-b="${esc(b.id)}"><div><b>${esc(b.label)}</b> <small style="color:var(--t3)">${esc(b.graphics.join(', '))} · ${esc(b.status)}</small><br><img src="${b.url}?v=${encodeURIComponent(b.hash)}" style="max-width:100%;border-radius:8px;margin-top:8px"></div><div class="lp-line"><button class="lp-send lp-ok" style="border:0;border-radius:8px;padding:8px;font-weight:700;cursor:pointer;background:${b.status === 'ok' ? '#2e7d32' : '#4cb848'};color:#fff">${b.status === 'ok' ? 'Looks right ✓' : 'Looks right'}</button><textarea class="lp-note lp-bnote" placeholder="What is wrong in this batch?">${esc(b.note)}</textarea><button class="lp-exp lp-bsend" style="border:0;border-radius:8px;padding:8px;font-weight:700;cursor:pointer">Send note</button></div></div>`).join('');
  for (const R of $$('[data-b]', box)) {
    const id = R.dataset.b, set = async (status, note = '') => { try { await api('POST', `/api/batches/${encodeURIComponent(S.job)}`, { id, status, note }); toast(status === 'ok' ? `${id} approved` : `Note on ${id}: Claude re-plans only that batch`); batches(P); } catch (e) { toast(e.message, null, { err: true }); } };
    $('.lp-ok', R).onclick = () => set('ok');
    $('.lp-bsend', R).onclick = () => { const t = $('.lp-bnote', R).value.trim(); if (t) set('note', t); };
  }
}

function focus(P, id) { S.focus = id; for (const R of $$('.lp-row', P)) R.classList.toggle('on', R.dataset.id === id); }

function play(P, id) {
  const v = $('#lpVid', P), l = S.P.lines.find((x) => x.id === id);
  if (!v || !S.P.video || !l) { toast('No cut video to play yet'); return; }
  v.style.display = 'block'; v.currentTime = l.t0; v.play();
  v.ontimeupdate = () => { if (v.currentTime >= l.t1) { v.pause(); v.ontimeupdate = null; } };
}

function pick(P, id, addRef) {
  const D = S.P, box = document.createElement('div'); box.className = 'lp-pick';
  box.innerHTML = `<div>${D.library.map((s) => `<figure data-s="${esc(s.scene)}" class="${s.gap ? 'gap' : ''}" title="${esc(s.where)}"><img src="/api/lineplan/lib?f=${encodeURIComponent(`presets/${D.style}/scenes/${s.scene}/design.png`)}"><figcaption>${esc(s.name)}${s.gap ? ' (not buildable yet)' : ''}</figcaption></figure>`).join('')}</div>`;
  box.addEventListener('click', (e) => { const f = e.target.closest('figure'); box.remove(); if (f) addRef(id, { scene: f.dataset.s }); });
  document.body.appendChild(box);
}
