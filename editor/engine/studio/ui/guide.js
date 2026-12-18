// M29: the Guide tab on the review page: steer the edit before anything renders. Style → Rough cut → Hook → Look →
// Visuals → Preview → Export. Every step opens with Claude's pick; Next with no change saves only the choice (so Next all
// the way = the edit benefic edit --go makes). The rough cut plays live from the footage (no render) while you click words
// or switch the pause length; only a changed cut is rendered when you press Next.
import { $, $$, api, toast, decorate, esc, icon } from './ui.js';
import { LOOKS } from '/gfx/lut-core.js';
import { FINISH_PRESETS } from '/gfx/finish-core.js';

const STEPS = [['style', 'Style'], ['cut', 'Rough cut'], ['hook', 'Hook'], ['look', 'Look'], ['visuals', 'Visuals'], ['preview', 'Preview'], ['export', 'Export']];
const SPEED_NAME = { claude: "Claude's cut", keep: 'Keep pauses', short: 'Short', tight: 'Tight', tightest: 'Tightest' };
const CAP_LOOKS = ['pop', 'karaoke', 'clean', 'highlight', 'pill', 'wipe', 'neon', 'slam', 'stacked', 'word', 'one-word', 'phrase-1-3', 'tiktok', 'plain-3-5', 'two-size', 'bold-stack', 'keyword-slot', 'glow-stack', 'ear-to-ear'];
const G = { job: null, data: null, step: 'cut', speed: 'claude', fillers: 'keep', removed: new Set(), restored: new Set(), hook: null, look: null, live: null, audio: null };

export function initGuide(live) { G.live = live; }

/** Open (or refresh) the Guide for the job on the review page. */
export async function renderGuide(job, { keepStep = false } = {}) {
  const box = $('#guide'); if (!box) return;
  if (G.job !== job) { Object.assign(G, { job, step: null, speed: 'claude', fillers: 'keep', removed: new Set(), restored: new Set(), hook: null, look: null }); }
  try { G.data = await api('GET', `/api/job/${encodeURIComponent(job)}/guide`); } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const ch = G.data.choices?.user || {};
  if (!keepStep || !G.step) G.step = !ch.cut ? (G.data.cut && !G.data.cut.error ? 'cut' : 'style') : !ch.hook ? 'hook' : !ch.look ? 'look' : !G.data.edit?.gates || G.data.edit.gates.join() !== 'review' ? 'visuals' : 'preview';
  if (ch.cut && G.speed === 'claude' && !G.removed.size) { G.speed = ch.cut.speed; G.fillers = ch.cut.fillers; }
  // a video started from New edit opens on the Guide until its steps are done
  if (!G.autoTab?.has(job) && G.data.edit?.picked && !ch.look) { (G.autoTab = G.autoTab || new Set()).add(job); G.live.tab('guide'); }
  draw();
}

function draw() {
  const box = $('#guide'), D = G.data, ch = D.choices?.user || {};
  const doneOf = (k) => (k === 'style' ? !!D.edit?.picked || !!D.edit?.preset : k === 'cut' ? !!ch.cut : k === 'hook' ? !!ch.hook : k === 'look' ? !!ch.look : k === 'visuals' ? D.stages.beatmap === 'approved' : k === 'preview' ? D.edit?.gates?.join() === 'review' : k === 'export' ? D.exports.length > 0 : false);
  box.innerHTML = `<div class="gd-steps">${STEPS.map(([k, l], i) => `<button class="gd-step${G.step === k ? ' on' : ''}${doneOf(k) ? ' done' : ''}" data-step="${k}"><span class="n">${doneOf(k) ? '✓' : i + 1}</span>${esc(l)}</button>`).join('')}</div>
    <div class="gd-body" id="gdBody"></div>
    <div class="gd-foot"><button id="gdBack" ${G.step === 'style' ? 'disabled' : ''}>Back</button><span class="spacer"></span>
      ${['preview', 'export'].includes(G.step) ? '' : `<button id="gdRest" title="Keep Claude's picks for every step left and build the preview">Use Claude's picks for the rest</button>`}
      ${G.step === 'export' ? '' : `<button class="primary" id="gdNext">${G.step === 'visuals' ? 'Build my preview' : G.step === 'preview' ? 'Build my preview' : 'Next'}</button>`}</div>`;
  $$('.gd-step', box).forEach((b) => (b.onclick = () => { G.step = b.dataset.step; draw(); }));
  $('#gdBack', box).onclick = () => { const i = STEPS.findIndex(([k]) => k === G.step); G.step = STEPS[Math.max(0, i - 1)][0]; draw(); };
  const nx = $('#gdNext', box); if (nx) nx.onclick = () => next();
  const rest = $('#gdRest', box); if (rest) rest.onclick = () => restClaude();
  ({ style: drawStyle, cut: drawCut, hook: drawHook, look: drawLook, visuals: drawVisuals, preview: drawPreview, export: drawExport })[G.step]($('#gdBody', box));
  decorate(box);
}

// ---------- 1. Style ----------
function drawStyle(B) {
  const e = G.data.edit || {};
  const mix = Object.entries(e.mix || {}).map(([p, f]) => `${p} from ${f}`).join(', ');
  B.innerHTML = `<h3>Style</h3><p>This video uses <b>${esc(e.engines?.find((x) => x.startsWith('motus:')) || e.preset || 'default')}</b>${mix ? ` with ${esc(mix)}` : ''}.</p>
    <p><a href="#/new/${encodeURIComponent(G.job)}">See every style on your footage and change it</a></p>`;
}

// ---------- 2. Rough cut: live, no render ----------
const segKey = (L) => JSON.stringify(L.map((s) => [s.clip, +s.in.toFixed(3), +s.out.toFixed(3)]));
function baseSegs() { const c = G.data.cut; const L = G.speed === 'claude' ? c.claude : c.variants[G.speed][G.fillers]; return L.map((s) => ({ ...s })); }
/** Apply the word clicks on top of the chosen speed. */
function composeSegs() {
  let segs = baseSegs();
  const words = G.live.bundle().clips;
  for (const id of G.removed) { const [clip, i] = id.split(':'); const w = words[clip]?.words.find((x) => x[0] === +i); if (w) segs = cutOut(segs, clip, w[2], w[3]); }
  for (const id of G.restored) { const [clip, i] = id.split(':'); const w = words[clip]?.words.find((x) => x[0] === +i); if (w) segs = putBack(segs, clip, w[2], w[3]); }
  const rf = Object.fromEntries(G.data.cut.claude.map((s) => [s.clip, s]));
  return segs.map((s) => { const o = G.live.S().segs.find((x) => x.clip === s.clip && x.rf); return o ? { ...s, rf: o.rf, rfIn: o.rfIn } : s; }).filter((s) => rf[s.clip] || true);
}
function cutOut(segs, clip, a, b) {
  const out = [];
  for (const s of segs) {
    if (s.clip !== clip || b <= s.in || a >= s.out) { out.push(s); continue; }
    if (a - 0.02 > s.in + 0.05) out.push({ ...s, out: +(a - 0.02).toFixed(3) });
    if (b + 0.02 < s.out - 0.05) out.push({ ...s, in: +(b + 0.02).toFixed(3) });
  }
  return out;
}
function putBack(segs, clip, a, b) {
  const r = { clip, in: +(a - 0.04).toFixed(3), out: +(b + 0.06).toFixed(3), why: 'put back in the Studio' };
  let at = segs.findIndex((s) => s.clip === clip && s.in >= r.out - 1e-3);
  if (at < 0) { const last = segs.map((s, k) => [s, k]).filter(([s]) => s.clip === clip && s.out <= r.in + 1e-3).pop(); at = last ? last[1] + 1 : segs.length; }
  const L = [...segs.slice(0, at), r, ...segs.slice(at)];
  const merged = [];
  for (const s of L) { const p = merged[merged.length - 1]; if (p && p.clip === s.clip && s.in <= p.out + 0.08 && s.out >= p.in) { p.in = Math.min(p.in, s.in); p.out = Math.max(p.out, s.out); } else merged.push({ ...s }); }
  return merged;
}
function applyLive() { const S = G.live.S(); G.live.pushUndo(); S.segs = composeSegs(); G.live.edited(); }

function drawCut(B) {
  const c = G.data.cut;
  if (!c || c.error) { B.innerHTML = `<h3>Rough cut</h3><p class="dim">${c?.error ? esc(c.error) : 'Claude is still cutting this video. The rough cut shows up here when the first cut is rendered.'}</p>`; return; }
  const key = G.speed === 'claude' ? 'claude' : `${G.speed}/${G.fillers}`, st = c.stats[key];
  const S = G.live.S();
  const kept = new Set(); const segKeyNow = segKey(S.segs);
  B.innerHTML = `<h3>Rough cut</h3><p class="dim small">Click a word to take it out, a grey word to put it back. It plays straight away from your footage; the cut is rendered when you press Next.</p>
    <div class="gd-seg" id="gdSpeed">${Object.keys(SPEED_NAME).map((k) => `<button class="${G.speed === k ? 'on' : ''}" data-speed="${k}" title="${k === 'claude' ? 'the cut as Claude planned it' : `pauses up to ${c.speeds[k]} s`}">${esc(SPEED_NAME[k])}</button>`).join('')}</div>
    <label class="gd-chk"><input type="checkbox" id="gdFill" ${G.fillers === 'drop' ? 'checked' : ''} ${G.speed === 'claude' ? 'disabled' : ''}> Take out fillers (um, uh…)${c.fillers ? ` · ${c.fillers} in this cut` : ' · none found'}</label>
    <div class="gd-stats">${esc(SPEED_NAME[G.speed])}: <b>${fmt(S.segs.reduce((a, s) => a + s.out - s.in, 0))}</b> · ${S.segs.length} pieces${G.removed.size ? ` · ${G.removed.size} word(s) out` : ''}${G.restored.size ? ` · ${G.restored.size} back` : ''} <span class="dim">(Claude's cut ${fmt(c.stats.claude.seconds)})</span></div>
    <div class="row"><button id="gdUndo" data-icon="back">Undo</button><button id="gdReset" data-icon="reset">Back to Claude's cut</button><button id="gdPlay" data-icon="play">Play from the start</button></div>
    <div class="gd-words" id="gdWords"></div>`;
  void kept; void segKeyNow;
  // the words of every clip in the cut: kept ones normal, cut ones grey (only near the cut, not the whole raw take)
  const box = $('#gdWords', B), clips = G.live.bundle().clips, segs = S.segs;
  const ranges = {}; for (const s of segs) (ranges[s.clip] = ranges[s.clip] || []).push([s.in, s.out]);
  const order = [...new Set(segs.map((s) => s.clip))];
  for (const clip of order) {
    const R = ranges[clip], lo = Math.min(...R.map((r) => r[0])) - 1, hi = Math.max(...R.map((r) => r[1])) + 1;
    for (const [i, text, a, b] of clips[clip].words) {
      if (b < lo || a > hi) continue;
      const m = (a + b) / 2, on = R.some(([x, y]) => m >= x && m < y);
      const sp = document.createElement('span'); sp.textContent = text; sp.className = on ? 'w' : 'w out'; sp.dataset.id = `${clip}:${i}`;
      sp.title = on ? 'click: take it out' : 'click: put it back';
      sp.onclick = () => { const id = sp.dataset.id; if (on) { if (G.restored.has(id)) G.restored.delete(id); else G.removed.add(id); } else { if (G.removed.has(id)) G.removed.delete(id); else G.restored.add(id); } applyLive(); drawCut(B); decorate(B); };
      box.append(sp, ' ');
    }
  }
  $$('#gdSpeed button', B).forEach((b) => (b.onclick = () => { G.speed = b.dataset.speed; if (G.speed === 'claude') G.fillers = 'keep'; G.removed.clear(); G.restored.clear(); applyLive(); drawCut(B); decorate(B); }));
  $('#gdFill', B).onchange = (e) => { G.fillers = e.target.checked ? 'drop' : 'keep'; applyLive(); drawCut(B); decorate(B); };
  $('#gdUndo', B).onclick = () => { G.live.undo(); };
  $('#gdReset', B).onclick = () => { G.speed = 'claude'; G.fillers = 'keep'; G.removed.clear(); G.restored.clear(); applyLive(); drawCut(B); decorate(B); };
  $('#gdPlay', B).onclick = () => { G.live.seek(0); G.live.play(); };
}
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// ---------- 3. Hook ----------
function drawHook(B) {
  const H = G.data.hooks, cur = G.data.currentHook;
  if (!H) { B.innerHTML = '<h3>Hook</h3><p class="dim">The hook options come after the cut.</p>'; return; }
  if (!G.hook) G.hook = { id: cur?.lines?.length ? 'current' : 'none', text: cur?.lines?.join(' ') || '', variant: cur?.variant || G.data.look?.now?.hook?.variant || 'block', front: false, open: null };
  const opts = [...(cur?.lines?.length ? [{ id: 'current', text: cur.lines.join(' '), angle: 'already on the video', why: '' }] : []), ...H.options, { id: 'none', text: '', angle: 'no text hook', why: 'just you, from the first frame' }];
  B.innerHTML = `<h3>Hook</h3><p class="dim small">${H.by === 'claude' ? 'Claude wrote these.' : 'Lines you said that could open the video (Claude can write better ones: say "write hooks for this").'} The first 1.5 seconds decide if people stay.</p>
    <div class="gd-hooks">${opts.map((o) => `<label class="gd-hook${G.hook.id === o.id ? ' on' : ''}"><input type="radio" name="gdh" value="${esc(o.id)}" ${G.hook.id === o.id ? 'checked' : ''}>
      <div><div class="t">${o.id === 'none' ? '<i>No text hook</i>' : esc(o.text)}</div><div class="dim small">${esc(o.angle)}${o.why ? ` · ${esc(o.why)}` : ''}</div>
      ${o.open ? `<div class="row"><button class="gd-hear" data-id="${esc(o.id)}" data-icon="volume">Hear it</button>${o.open.cutT > 1.5 ? `<label class="gd-chk"><input type="checkbox" class="gd-front" data-id="${esc(o.id)}" ${G.hook.id === o.id && G.hook.front ? 'checked' : ''}> Move this line to the very start</label>` : ''}</div>` : ''}</div></label>`).join('')}</div>
    ${G.hook.id !== 'none' ? `<h4>Words on screen</h4><textarea id="gdHookText" rows="2">${esc(G.hook.text)}</textarea>` : ''}
    <h4>Hook style</h4><div class="gd-seg" id="gdHv">${G.data.hookVariants.map((v) => `<button class="${G.hook.variant === v ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</div>
    ${G.hook.id !== 'none' ? `<div class="gd-hookprev"><img src="/api/poster/${encodeURIComponent(G.job)}" alt=""><div class="gd-hp hook-${G.hook.variant}">${(G.hook.text.length > 34 ? splitTwo(G.hook.text) : [G.hook.text]).map((l) => `<span>${esc(l)}</span>`).join('')}</div></div>` : ''}`;
  $$('input[name=gdh]', B).forEach((r) => (r.onchange = () => { const o = opts.find((x) => x.id === r.value); G.hook = { ...G.hook, id: o.id, text: o.text, front: false, open: o.open || null }; drawHook(B); decorate(B); }));
  const ta = $('#gdHookText', B); if (ta) ta.oninput = () => { G.hook.text = ta.value; const p = $('.gd-hp', B); if (p) p.innerHTML = (ta.value.length > 34 ? splitTwo(ta.value) : [ta.value]).map((l) => `<span>${esc(l)}</span>`).join(''); };
  $$('#gdHv button', B).forEach((b) => (b.onclick = () => { G.hook.variant = b.dataset.v; drawHook(B); decorate(B); }));
  $$('.gd-front', B).forEach((c) => (c.onchange = () => { const o = opts.find((x) => x.id === c.dataset.id); G.hook = { ...G.hook, id: o.id, text: G.hook.id === o.id ? G.hook.text : o.text, front: c.checked, open: o.open }; drawHook(B); decorate(B); }));
  $$('.gd-hear', B).forEach((b) => (b.onclick = (e) => { e.preventDefault(); const o = opts.find((x) => x.id === b.dataset.id); hear(o.open); }));
}
function splitTwo(t) { const w = String(t).split(' '); let best = null; for (let k = 1; k < w.length; k++) { const a = w.slice(0, k).join(' '), b = w.slice(k).join(' '), s = Math.max(a.length, b.length); if (!best || s < best.s) best = { s, L: [a, b] }; } return best ? best.L : [t]; }
function hear(open) {
  const c = G.live.bundle().clips[open.clip]; if (!c?.proxy && !c?.voice) return toast('No proxy for that clip');
  if (!G.audio) { G.audio = document.createElement('video'); G.audio.style.display = 'none'; document.body.append(G.audio); }
  const v = G.audio; v.src = G.live.media(c.voice || c.proxy); v.currentTime = open.in; v.play().catch(() => {});
  if (G.hearStop) v.removeEventListener('timeupdate', G.hearStop);   // BE1 low: an earlier hear's stop no longer stacks up / cuts this one short
  const stop = () => { if (v.currentTime >= open.out) { v.pause(); v.removeEventListener('timeupdate', stop); G.hearStop = null; } }; G.hearStop = stop; v.addEventListener('timeupdate', stop);
}

// ---------- 4. Look ----------
function drawLook(B) {
  const D = G.data.look; const base = D.user || D.now || D.claude;
  if (!G.look) G.look = JSON.parse(JSON.stringify(base));
  const L = G.look;
  const sel = (id, opts, val) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const seg = (id, opts, val) => `<div class="gd-seg" id="${id}">${opts.map(([v, l]) => `<button class="${String(v) === String(val) ? 'on' : ''}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  const prev = (id) => `<img src="/library/previews/${id}.jpg" alt="" onerror="this.style.display='none'">`;
  B.innerHTML = `<h3>Look</h3><p class="dim small">Starts on Claude's picks for this style. Only what you change is saved. The pictures are the library previews on your own footage.</p>
    <div class="gd-look">
      <section><h4>Brand</h4><div class="gd-brand"><select id="lkKit" disabled><option>Loading…</option></select></div>
        <div class="dim small" id="lkKitNote">Whose colours, fonts and logo the graphics use. Changing it redoes the graphics, the final review and the export of this video only.</div></section>
      <section><h4>Captions</h4><label class="gd-chk"><input type="checkbox" id="lkCapOn" ${L.captions.on ? 'checked' : ''}> Captions on</label>
        ${sel('lkCapLook', CAP_LOOKS.map((x) => [x, x]), L.captions.look)}
        ${seg('lkCapPos', [['auto', 'Auto'], ['upper', 'Upper'], ['center', 'Centre'], ['lower', 'Lower']], L.captions.position)}
        <label class="gd-range">Size <input type="range" id="lkCapSize" min="70" max="140" step="5" value="${L.captions.size}"><span>${L.captions.size} %</span></label>
        <div class="gd-prev" id="lkCapPrev">${prev(`cap-${L.captions.look === 'word' ? 'pop' : L.captions.look}`)}</div></section>
      <section><h4>Zoom (punch-ins on you)</h4>${seg('lkZoom', [['off', 'Off'], ['gentle', 'Gentle'], ['normal', 'Normal'], ['lots', 'Lots']], L.zoom)}</section>
      <section><h4>Colour</h4>${sel('lkGrade', [['none', 'none'], ...Object.entries(LOOKS).map(([k, v]) => [k, v.label || k])], L.grade.look)}
        <h4>Finishing</h4>${sel('lkFinish', Object.keys(FINISH_PRESETS).map((k) => [k, k]), L.grade.finish)}
        <div class="gd-prev two">${prev(`look-${L.grade.look}`)}${L.grade.finish !== 'none' ? prev(`finish-${L.grade.finish}`) : ''}</div></section>
      <section><h4>Music</h4><label class="gd-chk"><input type="checkbox" id="lkMusic" ${L.music.on ? 'checked' : ''}> Music bed</label>
        <label class="gd-range">Start the track at <input type="number" id="lkMusicStart" min="0" step="0.5" value="${L.music.start}" style="width:70px"> s</label></section>
      <section><h4>Sound effects</h4>${seg('lkSfx', [['on', 'On'], ['quiet', 'Quiet'], ['off', 'Off']], L.sfx)}
        <label class="gd-range">SFX level <input type="range" id="lkMixSfx" min="-12" max="6" step="1" value="${L.mix.sfx}"><span>${L.mix.sfx} dB</span></label>
        <label class="gd-range">Music level <input type="range" id="lkMixMusic" min="-12" max="6" step="1" value="${L.mix.music}"><span>${L.mix.music} dB</span></label></section>
      <section><h4>Anything else?</h4><textarea id="lkNote" rows="2" placeholder="Say it in your words: Claude takes it into account"></textarea></section>
      <section><h4>Saved looks</h4><div class="row">${Object.keys(G.data.looks || {}).length ? sel('lkSaved', [['', 'Load a saved look…'], ...Object.keys(G.data.looks).map((k) => [k, k])], '') : '<span class="dim small">None yet.</span>'}
        <input type="text" id="lkName" placeholder="name" style="width:120px"><button id="lkSave" data-icon="save">Save my look</button></div></section>
    </div><div id="lkOffers"></div>`;
  const on = (id, ev, fn) => { const el = $(`#${id}`, B); if (el) el[ev] = fn; };
  brandSelect(B);
  on('lkCapOn', 'onchange', (e) => { L.captions.on = e.target.checked; });
  on('lkCapLook', 'onchange', (e) => { L.captions.look = e.target.value; $('#lkCapPrev', B).innerHTML = prev(`cap-${L.captions.look === 'word' ? 'pop' : L.captions.look}`); });
  on('lkCapSize', 'oninput', (e) => { L.captions.size = +e.target.value; e.target.nextElementSibling.textContent = `${L.captions.size} %`; });
  on('lkGrade', 'onchange', (e) => { L.grade.look = e.target.value; drawLook(B); decorate(B); });
  on('lkFinish', 'onchange', (e) => { L.grade.finish = e.target.value; drawLook(B); decorate(B); });
  on('lkMusic', 'onchange', (e) => { L.music.on = e.target.checked; });
  on('lkMusicStart', 'onchange', (e) => { L.music.start = Math.max(0, +e.target.value || 0); });
  on('lkMixSfx', 'oninput', (e) => { L.mix.sfx = +e.target.value; e.target.nextElementSibling.textContent = `${L.mix.sfx} dB`; });
  on('lkMixMusic', 'oninput', (e) => { L.mix.music = +e.target.value; e.target.nextElementSibling.textContent = `${L.mix.music} dB`; });
  for (const [id, set] of [['lkCapPos', (v) => (L.captions.position = v)], ['lkZoom', (v) => (L.zoom = v)], ['lkSfx', (v) => (L.sfx = v)]]) $$(`#${id} button`, B).forEach((b) => (b.onclick = () => { set(b.dataset.v); $$(`#${id} button`, B).forEach((x) => x.classList.toggle('on', x === b)); }));
  on('lkSaved', 'onchange', (e) => { const s = G.data.looks[e.target.value]; if (!s) return; const { at, ...lk } = s; void at; G.look = { ...JSON.parse(JSON.stringify(base)), ...lk }; drawLook(B); decorate(B); toast(`Loaded "${e.target.value}"`); });
  on('lkSave', 'onclick', async () => { const name = $('#lkName', B).value.trim(); try { const r = await api('POST', '/api/looks', { name, look: G.look }); G.data.looks = r.looks; toast(`Saved "${name}"`); drawLook(B); decorate(B); } catch (e) { toast(e.message, null, { err: true }); } });
}

/** M25: which brand this video uses (your own, or a client kit on this job only). */
async function brandSelect(B) {
  const sel = $('#lkKit', B); if (!sel) return;
  let K; try { K = await api('GET', `/api/job/${encodeURIComponent(G.job)}/kit`); } catch (e) { sel.innerHTML = `<option>${esc(e.message)}</option>`; return; }
  sel.innerHTML = [['', 'Your brand'], ...K.kits.map((k) => [k.id, `${k.name} (client kit)`])].map(([v, l]) => `<option value="${esc(v)}" ${(K.kit || '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  sel.disabled = false;
  if (G.kitMsg?.job === G.job) $('#lkKitNote', B).textContent = G.kitMsg.text;   // the page reloads after a change: keep saying what happened
  sel.onchange = async () => {
    try {
      const r = await api('POST', `/api/job/${encodeURIComponent(G.job)}/kit`, { kit: sel.value || null });
      const what = r.stale?.length ? `redo: ${r.stale.join(', ')}` : r.restored?.length ? `back as before: ${r.restored.join(', ')}` : 'nothing to redo yet';
      G.kitMsg = { job: G.job, text: `Now using ${sel.value ? sel.selectedOptions[0].textContent : 'your brand'} (${what}). Claude is told.` };
      $('#lkKitNote', B).textContent = `Now using ${sel.value ? sel.selectedOptions[0].textContent : 'your brand'} (${what}). Claude is told.`;
      toast(`Brand: ${sel.value ? sel.selectedOptions[0].textContent : 'your brand'} (${what})`);
    } catch (e) { toast(e.message, null, { err: true }); }
  };
}

// ---------- 5. Visuals: every graphic / B-roll moment, its options on the real frame, a mini player, your own file ----------
const OWN_LAYOUT = [['full', 'Covering'], ['split', 'Above me'], ['below', 'Below me']];
async function drawVisuals(B) {
  B.innerHTML = '<h3>Visuals</h3><p class="dim small">Loading the moments…</p>';
  let V; try { V = await api('GET', `/api/job/${encodeURIComponent(G.job)}/visuals`); } catch (e) { B.innerHTML = `<h3>Visuals</h3><p class="dim">${esc(e.message)}</p>`; return; }
  G.visuals = V;
  if (!V.moments) { B.innerHTML = '<h3>Visuals</h3><p class="dim">Claude writes the plan of graphics and B-roll after the cut; each moment shows up here with its options. You can also just build the preview and leave notes after.</p>'; return; }
  const med = (rel) => G.live.media(rel);
  B.innerHTML = `<h3>Visuals</h3><p class="dim small">${V.moments.length} moment(s). Click a picture to pick that option (it is drawn on your own frame), play the moment, or drop your own picture or clip on it.</p>
    <video id="gdMini" class="gd-mini" muted playsinline hidden></video><div class="gd-moments" id="gdMoments"></div>
    <p class="dim small">Next: <b>Build my preview</b> asks Claude to make the rest with your choices; only the final review stays for you to approve.</p>`;
  const box = $('#gdMoments', B), mini = $('#gdMini', B);
  for (const m of V.moments) {
    const card = document.createElement('div'); card.className = 'gd-moment'; card.dataset.beat = m.id;
    const tiles = m.options.length ? m.options : [{ id: null, look: m.kind || m.treatment, still: m.still }];
    card.innerHTML = `<div class="hd"><b>${esc(m.id)}</b> <span class="dim small">${esc(m.treatment)}${m.layout ? ` / ${esc(m.layout)}` : ''}${m.kind ? ` · ${esc(m.kind)}` : ''} · ${fmt(m.on)}–${fmt(m.off)}</span><span class="spacer"></span><button class="sm gd-playm" data-icon="play" title="Play the moment (0.7 s either side)">Play</button></div>
      ${m.said ? `<div class="said small">“${esc(m.said)}”</div>` : ''}
      <div class="gd-tiles">${tiles.map((o) => `<button class="gd-tile${o.id && m.pick === o.id ? ' on' : ''}${o.id ? '' : ' only'}" ${o.id ? `data-opt="${esc(o.id)}"` : 'disabled'} title="${esc(o.look || '')}">${o.still ? `<img src="${med(o.still)}" alt="">` : '<span class="noimg">no still yet</span>'}<span class="cap">${o.id ? `${esc(o.id)} · ` : ''}${esc(o.look || o.layout || '')}</span></button>`).join('')}</div>
      ${m.treatment === 'broll' || m.found ? foundBlock(m) : ''}
      <div class="gd-drop" tabindex="0">${m.own ? `Your file: <b>${esc(m.own.file.split('/').pop())}</b>` : 'Drop your own picture or clip here (or click)'}</div>
      <div class="row gd-ownrow">${OWN_LAYOUT.map(([v, l]) => `<button class="sm${(m.own?.layout || 'full') === v ? ' on' : ''}" data-lay="${v}">${l}</button>`).join('')}
        ${m.treatment !== 'broll' ? `<label class="gd-chk small"><input type="checkbox" class="gd-repl" ${m.own?.skipped ? 'checked' : ''}> instead of the graphic</label>` : ''}
        ${m.own ? '<button class="sm ghost gd-ownrm">Remove</button>' : ''}<input type="file" class="gd-file" accept="video/*,image/*" hidden></div>`;
    box.append(card);
    const layOf = () => card.querySelector('.gd-ownrow button.on')?.dataset.lay || 'full';
    const repl = () => !!card.querySelector('.gd-repl')?.checked;
    const own = async (file, extra = {}) => {
      const q = new URLSearchParams({ beat: m.id, layout: extra.layout || layOf(), replace: repl() ? '1' : '0', ...(file ? { name: file.name } : {}), ...(extra.remove ? { remove: '1' } : {}) });
      try {
        const r = await fetch(`/api/job/${encodeURIComponent(G.job)}/visuals/own?${q}`, { method: 'POST', headers: { 'x-benefic': '1' }, body: file || undefined });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText);
        toast(extra.remove ? `${m.id}: your file is off` : `${m.id}: ${j.file} (${OWN_LAYOUT.find(([v]) => v === (j.insert?.layout))?.[1] || ''}) is used from the next preview`);
        drawVisuals(B); decorate(B);
      } catch (e) { toast(e.message, null, { err: true }); }
    };
    const zone = card.querySelector('.gd-drop'), fin = card.querySelector('.gd-file');
    zone.ondragover = (e) => { e.preventDefault(); zone.classList.add('over'); };
    zone.ondragleave = () => zone.classList.remove('over');
    zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove('over'); const f = e.dataTransfer?.files?.[0]; if (f) own(f); };
    zone.onclick = () => fin.click(); fin.onchange = () => { if (fin.files[0]) own(fin.files[0]); };
    card.querySelectorAll('.gd-ownrow button[data-lay]').forEach((b) => (b.onclick = () => { card.querySelectorAll('.gd-ownrow button[data-lay]').forEach((x) => x.classList.toggle('on', x === b)); if (m.own) own(null, { layout: b.dataset.lay }); }));
    const rp = card.querySelector('.gd-repl'); if (rp) rp.onchange = () => { if (m.own) own(null); };
    const rm = card.querySelector('.gd-ownrm'); if (rm) rm.onclick = () => own(null, { remove: true });
    card.querySelectorAll('.gd-tile[data-opt]').forEach((t) => (t.onclick = async () => {
      try { await api('POST', `/api/job/${encodeURIComponent(G.job)}/plan/pick`, { beat: m.id, option: t.dataset.opt }); m.pick = t.dataset.opt; card.querySelectorAll('.gd-tile').forEach((x) => x.classList.toggle('on', x === t)); toast(`${m.id}: option ${t.dataset.opt} (the storyboard redraws)`); }
      catch (e) { toast(e.message, null, { err: true }); }
    }));
    card.querySelector('.gd-playm').onclick = () => playMoment(mini, m, V.video);
    if (m.treatment === 'broll' || m.found) wireFound(card, m, B);
    if (m.treatment === 'broll' && !m.options.length && !m.still) card.querySelector(':scope > .gd-tiles')?.remove();   // no storyboard still yet: the picture options below say it better
  }
  decorate(B);
}
// M25: picture options for a B-roll moment: what the hunt found (source + licence), a "Find pictures" button, your library
const short = (s, n = 26) => (String(s || '').length > n ? `${String(s).slice(0, n - 1)}…` : String(s || ''));
function foundBlock(m) {
  const opts = m.found?.options || [];
  return `<div class="gd-found">
    <div class="lbl">Pictures${m.query ? ` for “${esc(m.query)}”` : ''}<span class="spacer"></span><button class="sm gd-hunt" data-icon="search">${opts.length ? 'Find others' : 'Find pictures'}</button><button class="sm gd-film" data-icon="video" title="Public-domain old film clips from archive.org (takes about a minute)">Old film</button></div>
    <div class="gd-tiles">${opts.length ? opts.map((o) => `<button class="gd-tile pic${m.asset && m.asset === o.ref ? ' on' : ''}" data-fopt="${esc(o.id)}" title="${esc(`${o.title || ''}${o.creator ? ` by ${o.creator}` : ''} (${o.licence || ''})`)}">${o.url ? `<img src="${esc(o.url)}" alt="" loading="lazy">` : '<span class="noimg">no picture</span>'}<span class="cap">${esc(o.source === 'library' ? 'your library' : o.tier === 'archive' ? 'old film' : o.source)} · ${esc(short(o.licence, 18))}</span></button>`).join('') : '<span class="dim small">No pictures found yet. Find pictures looks in your library first, then free open-licence sources.</span>'}</div>
    <div class="lbl">From your library</div><div class="gd-tiles gd-lib"><span class="dim small">Looking…</span></div></div>`;
}
async function wireFound(card, m, B) {
  const pickT = async (body, t) => {
    try { const r = await api('POST', `/api/job/${encodeURIComponent(G.job)}/visuals/asset`, body); m.asset = r.asset; card.querySelectorAll('.gd-found .gd-tile').forEach((x) => x.classList.toggle('on', x === t)); toast(`${m.id}: picture set (Claude redraws the stills with it)`); }
    catch (e) { toast(e.message, null, { err: true }); }
  };
  card.querySelectorAll('.gd-tile[data-fopt]').forEach((t) => (t.onclick = () => { if ((m.found?.options || []).find((o) => o.id === t.dataset.fopt)?.tier === 'archive') toast(`${m.id}: cutting the film clip (about 20 s)`); pickT({ option: t.dataset.fopt }, t); }));
  const fb = card.querySelector('.gd-film');   // M39: public-domain archive film for this moment
  fb.onclick = async () => {
    fb.disabled = true; fb.lastChild.textContent = 'Searching films';
    try { const r = await api('POST', `/api/job/${encodeURIComponent(G.job)}/visuals/hunt`, { beat: m.id, archive: true, query: m.query ? null : (m.said || null) }); toast(`${m.id}: ${(r.found?.options || []).filter((o) => o.tier === 'archive').length} old-film option(s)`); drawVisuals(B); }
    catch (e) { toast(e.message, null, { err: true }); fb.disabled = false; fb.lastChild.textContent = 'Old film'; }
  };
  const hb = card.querySelector('.gd-hunt');
  hb.onclick = async () => {
    hb.disabled = true; hb.lastChild.textContent = 'Looking…';
    try { const r = await api('POST', `/api/job/${encodeURIComponent(G.job)}/visuals/hunt`, { beat: m.id, query: m.query ? null : (m.said || null) }); toast(`${m.id}: ${r.found?.options?.length || 0} picture(s) found`); drawVisuals(B); }
    catch (e) { toast(e.message, null, { err: true }); hb.disabled = false; hb.lastChild.textContent = 'Find pictures'; }
  };
  const lib = card.querySelector('.gd-lib'), words = m.query || m.said;
  if (!words) { lib.innerHTML = '<span class="dim small">No words to search with.</span>'; return; }
  try {
    const r = await api('GET', `/api/broll/search?q=${encodeURIComponent(words)}&job=${encodeURIComponent(G.job)}&n=4`);
    lib.innerHTML = r.results.length ? r.results.map((x) => `<button class="gd-tile pic${m.asset === x.ref ? ' on' : ''}" data-lib="${esc(x.id)}" title="${esc(x.desc || x.name)}">${x.sheetUrl ? `<img src="${esc(x.sheetUrl)}" alt="" loading="lazy">` : '<span class="noimg">no sheet</span>'}<span class="cap">${esc(short(x.name, 22))}${x.inJob ? ' · in this video' : ''}</span></button>`).join('')
      : `<span class="dim small">${esc(r.note || 'Nothing in your library for these words.')}</span>`;
    lib.querySelectorAll('.gd-tile[data-lib]').forEach((t) => (t.onclick = () => pickT({ beat: m.id, lib: t.dataset.lib }, t)));
  } catch (e) { lib.innerHTML = `<span class="dim small">${esc(e.message)}</span>`; }
}

/** The mini player: the moment from 0.7 s before to 0.7 s after, in the preview (or the cut). */
function playMoment(v, m, video) {
  if (!video) return toast('No preview rendered yet: the moment plays once the cut is rendered.');
  const a = Math.max(0, m.on - 0.7), b = m.off + 0.7;
  v.hidden = false; if (!v.src.includes(encodeURI(video.split('/').pop()))) v.src = G.live.media(video);
  v.ontimeupdate = () => { if (v.currentTime >= b) { v.pause(); v.ontimeupdate = null; } };
  const go = () => { v.currentTime = a; v.play().catch(() => {}); };
  if (v.readyState >= 1) go(); else v.onloadedmetadata = () => { v.onloadedmetadata = null; go(); };
  v.dataset.from = String(a); v.dataset.to = String(b); v.dataset.beat = m.id;
}

// ---------- 6. Preview, 7. Export ----------
function drawPreview(B) {
  const n = G.live.bundle()?.edit?.next;
  B.innerHTML = `<h3>Preview</h3><p>${G.data.edit?.gates?.join() === 'review' ? 'Claude is building the preview with your choices.' : 'Build the preview: Claude makes the rest with your choices.'}</p>
    ${n ? `<p class="dim small">Where the edit is: ${esc(n.kind === 'done' ? 'finished' : `${n.id} (${n.kind})`)}</p>` : ''}
    <p class="dim small">When it is ready it plays here (Rendered). Leave notes on anything, then approve the review in the top bar.</p>`;
}
function drawExport(B) {
  const ex = G.data.exports;
  B.innerHTML = `<h3>Export</h3>${ex.length ? `<p>Done:</p><ul>${ex.map((f) => `<li class="mono">exports/${esc(f)}</li>`).join('')}</ul>` : '<p class="dim">After you approve the review, Claude renders the final MP4 from your camera files (and the DaVinci Resolve timeline).</p>'}`;
}

// ---------- Next ----------
async function next() {
  const job = encodeURIComponent(G.job);
  let offers = null;   // BE1 #31: shown after the re-render below (it rebuilt #guide and wiped the offer at once)
  try {
    if (G.step === 'cut' && G.data.cut && !G.data.cut.error) {
      const S = G.live.S(), changed = segKey(S.segs) !== segKey(G.data.cut.claude);
      const r = await api('POST', `/api/job/${job}/guide/cut`, { speed: G.speed, fillers: G.fillers, removed: [...G.removed], restored: [...G.restored], segments: changed ? S.segs.map(({ clip, in: i, out, why }) => ({ clip, in: i, out, why })) : null });
      if (r.changed) { G.live.markApplied(); toast('Your cut is rendering. Carry on with the hook.'); }
    } else if (G.step === 'hook' && G.hook) {
      const r = await api('POST', `/api/job/${job}/guide/hook`, { id: G.hook.id, text: G.hook.text, variant: G.hook.variant, front: G.hook.front, open: G.hook.open });
      if (r.changed) toast(G.hook.front ? 'Hook saved; its line moves to the start (rendering).' : 'Hook saved.');
    } else if (G.step === 'look' && G.look) {
      const r = await api('POST', `/api/job/${job}/guide/look`, { look: G.look, note: $('#lkNote')?.value || '' });
      if (r.offers?.length) offers = r.offers;
      if (r.changed.length) toast(`Look saved (${r.changed.length} change${r.changed.length > 1 ? 's' : ''}).`);
    } else if (G.step === 'visuals' || G.step === 'preview') {
      await api('POST', `/api/job/${job}/guide/build`, {});
      toast('Claude is building your preview.');
    }
  } catch (e) { return toast(e.message, null, { err: true }); }
  const i = STEPS.findIndex(([k]) => k === G.step);
  G.step = STEPS[Math.min(STEPS.length - 1, i + 1)][0];
  await renderGuide(G.job, { keepStep: true });
  if (offers) offerRules(offers);
}
async function restClaude() {
  const job = encodeURIComponent(G.job), ch = G.data.choices?.user || {};
  try {
    if (!ch.cut && G.data.cut && !G.data.cut.error && G.step !== 'cut') await api('POST', `/api/job/${job}/guide/cut`, { speed: 'claude', fillers: 'keep' });
    if (G.step === 'cut') await next();
    if (!ch.hook && G.data.hooks) { const cur = G.data.currentHook; await api('POST', `/api/job/${job}/guide/hook`, { id: cur?.lines?.length ? 'current' : 'none', text: cur?.lines?.join(' ') || '', variant: cur?.variant || 'block' }); }
    if (!ch.look && G.data.look?.claude) await api('POST', `/api/job/${job}/guide/look`, { look: G.data.look.claude });
    await api('POST', `/api/job/${job}/guide/build`, { rest: 'claude' });
    toast("Claude's picks for the rest: building your preview.");
  } catch (e) { return toast(e.message, null, { err: true }); }
  G.step = 'preview'; await renderGuide(G.job, { keepStep: true });
}
function offerRules(offers) {
  const box = document.createElement('div'); box.className = 'gd-offers';
  box.innerHTML = offers.map((o, k) => `<div class="gd-offer">${icon('spark').outerHTML}<span>You set <b>${esc(o.field)}</b> to <b>${esc(JSON.stringify(o.value))}</b> on ${o.jobs.length} videos. Make it your rule for every video?</span><button class="primary" data-k="${k}">Save as my rule</button></div>`).join('');
  $('#guide').prepend(box); decorate(box);
  $$('button[data-k]', box).forEach((b) => (b.onclick = async () => { const o = offers[+b.dataset.k]; try { await api('POST', '/api/looks/rule', { field: o.field, value: o.value }); b.closest('.gd-offer').remove(); toast(`Rule saved: ${o.field} = ${JSON.stringify(o.value)}`); } catch (e) { toast(e.message, null, { err: true }); } }));
}
