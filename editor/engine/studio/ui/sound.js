// M9 Studio sound: the mix plays live with Web Audio, from the same parts the render used:
//   voice stem + music stem (both already at master gain) + every SFX cue scheduled from its own file at its own gain.
// So dragging a cue or changing a level is heard at once; Save & render bakes it (sound/cues.json + sound.json) and tells Claude.
// The render's true-peak limiter is the only thing not reproduced (it touches only the loudest peaks).
export function createSound() {
  const AC = window.AudioContext || window.webkitAudioContext;
  const E = {
    ok: !!AC, B: null, ctx: null, bufs: new Map(), cues: [], edits: new Map(), adds: [], mix: { voice: 0, sfx: 0, music: 0 }, saved: { voice: 0, sfx: 0, music: 0 },
    mute: { voice: false, sfx: false, music: false }, solo: null, run: null, key: '', sel: null, loading: null,
  };
  const db = (x) => 10 ** (x / 20);
  async function buf(url) {
    if (!E.bufs.has(url)) E.bufs.set(url, (async () => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return E.ctx.decodeAudioData(await r.arrayBuffer()); })());
    return E.bufs.get(url);
  }
  /** The bundle from the server (S.B.sound); media(rel) builds a project URL. */
  E.setBundle = async (B, media) => {
    const key = B ? JSON.stringify([B.at, B.stems]) : '';
    if (key === E.key) return;
    E.key = key; E.B = B; E.edits.clear(); E.adds = []; E.sel = null;
    if (!B || !E.ok) { E.cues = []; return; }
    E.cues = B.cues.map((c) => ({ ...c, url: `/sfx/${c.file.split('/').map(encodeURIComponent).join('/')}` }));
    E.saved = { ...B.mix }; E.mix = { ...B.mix };
    E.ctx = E.ctx || new AC({ sampleRate: 48000 });
    E.stemUrls = Object.fromEntries(Object.entries(B.stems).map(([k, rel]) => [k, `${media(rel)}?v=${Math.round(B.at ? Date.parse(B.at) : 0)}`]));
    E.loading = Promise.all([...Object.values(E.stemUrls), ...new Set(E.cues.map((c) => c.url))].map((u) => buf(u).catch((e) => { console.warn(e.message); return null; })));
    await E.loading;
  };
  E.ready = () => !!(E.B && E.ctx);
  const lvl = (stem) => (E.mute[stem] || (E.solo && E.solo !== stem) ? 0 : db(E.mix[stem] - E.saved[stem]));
  /** Every cue as it plays now: the render's, moved/muted by your edits, plus cues you added. */
  E.liveCues = () => [...E.cues.map((c) => {
    const e = E.edits.get(c.id); if (!e) return c;
    let x = { ...c, ...e, start: +(c.start + ((e.hit ?? c.hit) - c.hit)).toFixed(3) };
    if (e.role && e.role !== c.role) { const f = E.B.roles?.[e.role]?.[0]; if (f) x = { ...x, ...cueFile(f, e.role, x.hit) }; }   // the render picks the role's next sound; the preview its first
    return x;
  }), ...E.adds].filter((c) => !c.off);
  function cueFile(f, role, hit) {
    const level = (E.B.levels[role] ?? E.B.levels.other) + E.B.sfxShift;
    return { file: f.file, url: `/sfx/${f.file.split('/').map(encodeURIComponent).join('/')}`, start: +(hit - f.hit).toFixed(3), dur: f.dur, gainDb: +(E.B.voiceLoud + level - f.loudDb).toFixed(2) };
  }
  async function start(ctx, dest, T, { rate = 1, until = Infinity, stems = ['voice', 'music', 'sfx'], when0 = null } = {}) {
    const g = {}, srcs = [];
    for (const k of ['voice', 'music', 'sfx']) { g[k] = ctx.createGain(); g[k].gain.value = lvl(k); g[k].connect(dest); }
    const t0 = when0 ?? ctx.currentTime + 0.03;
    for (const k of ['voice', 'music']) {
      if (!stems.includes(k) || !E.stemUrls[k]) continue;
      const b = await buf(E.stemUrls[k]).catch(() => null); if (!b || T >= b.duration) continue;
      const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(g[k]); s.start(t0, T); srcs.push(s);
    }
    if (stems.includes('sfx')) for (const c of E.liveCues()) {
      if (c.start + c.dur <= T || c.start >= until) continue;
      const b = await buf(c.url).catch(() => null); if (!b) continue;
      const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
      const cg = ctx.createGain(); cg.gain.value = db(c.gainDb + E.B.masterGainDb); s.connect(cg); cg.connect(g.sfx);
      const off = Math.max(0, T - c.start); s.start(t0 + Math.max(0, c.start - T) / rate, off); srcs.push(s);
    }
    return { g, srcs, t0, T, rate };
  }
  E.play = async (T, rate = 1) => {
    E.stop(); if (!E.ready()) return; T = Math.max(0, Number(T) || 0);   // 2026-12-13: guard (a not-yet-loaded video gave T = -28 s and every play threw)
    const token = {}; E.run = token;   // BE1 low: claimed before the await, so a pause during resume() wins (it used to start anyway)
    if (E.ctx.state !== 'running') await E.ctx.resume().catch(() => {});
    if (E.run !== token) return;
    const r = await start(E.ctx, E.ctx.destination, T, { rate });
    if (E.run !== token) { for (const s of r.srcs) try { s.stop(); } catch {} return; }
    E.run = r;
  };
  E.stop = () => { if (E.run?.srcs) for (const s of E.run.srcs) try { s.stop(); } catch {} E.run = null; };
  E.playing = () => !!E.run?.srcs;
  /** Where the audio is on the cut clock (to keep it with the picture). */
  E.pos = () => (E.run?.srcs ? E.run.T + Math.max(0, E.ctx.currentTime - E.run.t0) * E.run.rate : null);
  E.levels = () => { if (E.run?.g) for (const k of ['voice', 'music', 'sfx']) E.run.g[k].gain.value = lvl(k); };
  /** Offline render of [t0, t1] with the exact live scheduling (the test compares it with the rendered SFX stem). */
  E.renderOffline = async (t0, t1, stems = ['sfx']) => {
    const n = Math.round((t1 - t0) * 48000), oc = new OfflineAudioContext(2, n, 48000);
    await start(oc, oc.destination, t0, { stems, until: t1, when0: 0 });
    const b = await oc.startRendering();
    return [Array.from(b.getChannelData(0)), Array.from(b.getChannelData(1))];
  };
  E.moveCue = (id, hit) => { const c = E.cues.find((x) => x.id === id) || E.adds.find((x) => x.id === id); if (!c) return; if (E.adds.includes(c)) { c.start += hit - c.hit; c.hit = hit; } else E.edits.set(id, { ...(E.edits.get(id) || {}), hit: +hit.toFixed(3) }); };
  E.setCue = (id, k, v) => { const a = E.adds.find((x) => x.id === id); if (a) { a[k] = v; return; } E.edits.set(id, { ...(E.edits.get(id) || {}), [k]: v }); };
  E.addCue = (T, role) => {
    const f = E.B.roles?.[role]?.[0]; if (!f) return null;
    const c = { id: `new${E.adds.length + 1}`, role, hit: +T.toFixed(3), ...cueFile(f, role, T), why: 'added in the Studio', added: true };
    E.adds.push(c); buf(c.url).catch(() => {}); return c;
  };
  E.dirty = () => E.edits.size > 0 || E.adds.length > 0 || ['voice', 'sfx', 'music'].some((k) => Math.abs(E.mix[k] - E.saved[k]) > 1e-6);
  /** What Save & render posts. */
  E.payload = () => ({
    mix: { ...E.mix },
    cues: [...E.edits].map(([id, e]) => ({ id, ...(e.hit != null ? { t: e.hit } : {}), ...(e.off != null ? { off: e.off } : {}), ...(e.role ? { role: e.role } : {}) })),
    add: E.adds.filter((c) => !c.off).map((c) => ({ t: c.hit, role: c.role })),
  });
  return E;
}

const STEMS = [['voice', 'Voice'], ['music', 'Music'], ['sfx', 'SFX']];
/** The Sound tab: stem levels with mute/solo, the cue list (role, mute), add a cue at the playhead, Save & render. */
export function renderSoundTab(root, E, { T, onChange, onSave, seek }) {
  root.innerHTML = '';
  if (!E.B) { root.innerHTML = '<p class="muted small">No mix yet. Ask Claude: "add the sound" (benefic sound &lt;job&gt;).</p>'; return; }
  const B = E.B;
  const top = document.createElement('div'); top.className = 'small';
  top.innerHTML = `<p class="${B.pass ? 'ok' : 'warn'}">${B.pass ? 'PASS' : 'NEEDS A LOOK'} · master ${B.final?.lufs ?? '-'} LUFS / ${B.final?.truePeak ?? '-'} dBTP${B.stale ? ' · <b>stale: graphics or voice changed</b>' : ''}</p>
    <p class="muted">${B.music ? `Music ${B.music.bpm} BPM · ${B.music.drop ? `drop on the reveal at ${B.music.drop.videoT.toFixed(1)} s` : 'no drop aligned'} · ducks ${B.music.duckDb ?? '-'} dB` : 'No music'} · ${B.cues.length} SFX</p>`;
  root.appendChild(top);
  for (const [k, label] of STEMS) {
    if (k === 'music' && !B.stems.music) continue;
    const row = document.createElement('div'); row.className = 'gslider stem';
    const val = document.createElement('b'); val.textContent = `${E.mix[k] >= 0 ? '+' : ''}${E.mix[k].toFixed(1)}`;
    const r = document.createElement('input'); Object.assign(r, { type: 'range', min: -18, max: 12, step: 0.5, value: E.mix[k] }); r.dataset.stem = k;
    r.oninput = () => { E.mix[k] = Number(r.value); val.textContent = `${E.mix[k] >= 0 ? '+' : ''}${E.mix[k].toFixed(1)}`; E.levels(); onChange(); };
    const m = document.createElement('button'); m.textContent = 'M'; m.title = 'Mute (preview only)'; m.className = `ms${E.mute[k] ? ' on' : ''}`; m.dataset.mute = k;
    m.onclick = () => { E.mute[k] = !E.mute[k]; m.classList.toggle('on', E.mute[k]); E.levels(); };
    const s = document.createElement('button'); s.textContent = 'S'; s.title = 'Solo (preview only)'; s.className = `ms${E.solo === k ? ' on' : ''}`; s.dataset.solo = k;
    s.onclick = () => { E.solo = E.solo === k ? null : k; renderSoundTab(root, E, { T, onChange, onSave, seek }); E.levels(); };
    const lab = document.createElement('span'); lab.textContent = `${label} dB`;
    const btns = document.createElement('span'); btns.append(m, s);
    row.append(lab, r, val, btns); root.appendChild(row);
  }
  const roles = Object.keys(B.roles || {}).sort();
  const add = document.createElement('div'); add.className = 'row';
  const sel = document.createElement('select'); sel.id = 'cueRole'; for (const r of roles) { const o = document.createElement('option'); o.value = o.textContent = r; sel.appendChild(o); } sel.value = 'pop';
  const ab = document.createElement('button'); ab.textContent = '+ cue at playhead'; ab.id = 'cueAdd';
  ab.onclick = () => { const c = E.addCue(T(), sel.value); if (c) { E.sel = c.id; renderSoundTab(root, E, { T, onChange, onSave, seek }); onChange(); } };
  add.append(sel, ab); root.appendChild(add);
  const list = document.createElement('div'); list.className = 'cues';
  for (const c of [...E.cues.map((x) => ({ ...x, ...(E.edits.get(x.id) || {}) })), ...E.adds].sort((a, b) => a.hit - b.hit)) {
    const d = document.createElement('div'); d.className = `cue${c.off ? ' off' : ''}${E.sel === c.id ? ' sel' : ''}`; d.dataset.cue = c.id;
    const t = document.createElement('span'); t.className = 't'; t.textContent = `${c.hit.toFixed(2)}s`; t.onclick = () => { E.sel = c.id; seek(Math.max(0, c.hit - 1)); renderSoundTab(root, E, { T, onChange, onSave, seek }); };
    const rs = document.createElement('select'); for (const r of roles) { const o = document.createElement('option'); o.value = o.textContent = r; rs.appendChild(o); } rs.value = c.role;
    rs.onchange = () => { E.setCue(c.id, 'role', rs.value); onChange(); };
    const why = document.createElement('span'); why.className = 'muted small'; why.textContent = `${c.id} · ${c.why || ''}`;
    const off = document.createElement('input'); off.type = 'checkbox'; off.checked = !c.off; off.title = 'On / off';
    off.onchange = () => { E.setCue(c.id, 'off', !off.checked); d.classList.toggle('off', !off.checked); onChange(); };
    d.append(off, t, rs, why); list.appendChild(d);
  }
  root.appendChild(list);
  const row = document.createElement('div'); row.className = 'row';
  const save = document.createElement('button'); save.className = 'accent'; save.id = 'soundSave'; save.textContent = 'Save & render'; save.disabled = !E.dirty();
  save.onclick = async () => {   // BE1 #32: one save per click (a double click posted the new cues twice)
    if (save.disabled) return;
    save.disabled = true; save.textContent = 'Savingâ€¦';
    const ok = await onSave(E.payload());
    save.textContent = ok === false ? 'Save & render' : 'Saved: rendering';
    if (ok === false) save.disabled = !E.dirty();
  };
  const hint = document.createElement('span'); hint.className = 'muted small'; hint.textContent = 'Drag cues in the SFX lane · M: sound on/off';
  row.append(save, hint); root.appendChild(row);
}
