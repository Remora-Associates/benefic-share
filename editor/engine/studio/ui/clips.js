// M18 Studio Clips tab: the ranked clips of a long recording (benefic clips <job>), each playable from the proxy, with its score
// on the five-part rubric, hook lines and why; the user ticks the keepers and sends them (Claude gets them through studio_wait,
// then runs benefic clips <job> --make <ids>). Clips already made into jobs show their child job.
const DIMS = [['hook', 'Hook'], ['coherence', 'Stands alone'], ['emotion', 'Emotion'], ['value', 'Value'], ['payoff', 'Payoff']];
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function renderClipsTab(root, job, B, { onSend, toast }) {
  root.innerHTML = '';
  const C = B?.clipsMined;
  if (!C?.clips?.length) { root.append(el('p', 'muted small', 'No clips yet. For a long recording ask Claude: "find the clips" (benefic clips <job>).')); return; }
  const made = new Map((C.made || []).map((m) => [m.id, m]));
  const picked = new Set(C.picks || []);
  root.append(el('div', 'muted small', `${C.clips.length} clips ranked from ${fmt(C.sourceSec || 0)} of recording${C.dropped?.length ? ` · ${C.dropped.length} under ${C.rules?.minScore || 60} left out` : ''}. ▶ plays the clip; tick the ones to make.`));
  const player = el('video', 'clipPlayer'); Object.assign(player, { controls: true, playsInline: true, preload: 'metadata' }); player.hidden = true;
  let stopAt = null; player.ontimeupdate = () => { if (stopAt != null && player.currentTime >= stopAt) { player.pause(); stopAt = null; } };
  root.append(player);
  const list = el('div', 'clipList'); root.append(list);
  for (const c of C.clips) {
    const row = el('div', `clipRow${made.has(c.id) ? ' made' : ''}`); row.dataset.id = c.id;
    const head = el('div', 'clipHead');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = picked.has(c.id) || made.has(c.id); cb.disabled = made.has(c.id); cb.dataset.id = c.id;
    cb.onchange = () => { if (cb.checked) picked.add(c.id); else picked.delete(c.id); send.disabled = !picked.size; };
    head.append(cb, el('b', 'clipRank', `#${c.rank}`), el('b', 'clipScore', String(c.score)), el('span', 'clipTitle', `${c.id} ${c.title || ''}`), el('span', 'muted small', `${fmt(c.start)}–${fmt(c.end)} · ${Math.round(c.dur)} s`));
    const play = el('button', '', '▶'); play.title = 'Play this clip (proxy, camera sound)';
    play.onclick = () => {
      const clip = B.clips?.[c.clip]; if (!clip?.proxy) { toast('No proxy for this clip'); return; }
      const src = `/media/${encodeURIComponent(job)}/${clip.proxy}`;
      if (!player.src.endsWith(src)) { player.src = src; player.load(); }   // load even if play() is refused (no click yet)
      player.hidden = false; stopAt = c.end;
      const go = () => { player.currentTime = c.start; player.play().catch(() => {}); };
      if (player.readyState >= 1) go(); else player.onloadedmetadata = () => { player.onloadedmetadata = null; go(); };
    };
    head.append(play);
    row.append(head);
    if (c.thumb) { const im = el('img', 'clipThumb'); im.src = `/media/${encodeURIComponent(job)}/${c.thumb}`; im.alt = c.id; row.append(im); }
    const bars = el('div', 'clipBars');
    for (const [k, label] of DIMS) { const b = el('div', 'clipBar'); const f = el('i'); f.style.width = `${c.scores?.[k] ?? 0}%`; b.append(el('span', '', label), f, el('em', '', String(c.scores?.[k] ?? '-'))); bars.append(b); }
    row.append(bars);
    if (c.hooks?.length) row.append(el('div', 'clipHooks', c.hooks.map((h) => `“${h}”`).join('  ·  ')));
    if (c.why) row.append(el('div', 'muted small', c.why));
    for (const w of c.warn || []) row.append(el('div', 'clipWarn small', `CHECK ${w}`));
    if (made.has(c.id)) row.append(el('div', 'small', `Made: ${made.get(c.id).job}${made.get(c.id).reframe ? ` (${made.get(c.id).format}, reframe ${made.get(c.id).reframe})` : ''}`));
    list.append(row);
  }
  const bar = el('div', 'row');
  const send = el('button', 'accent', 'Make the ticked clips'); send.id = 'clipsSend'; send.disabled = !picked.size;
  send.onclick = () => onSend([...picked].filter((id) => !made.has(id)));
  bar.append(send, el('span', 'muted small', 'Claude makes one job per clip (9:16, following the speaker)'));
  root.append(bar);
}
