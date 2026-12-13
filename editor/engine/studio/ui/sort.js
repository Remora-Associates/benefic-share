// M33 Studio Sort tab (a sort session _sort-…): every stretch of the recording matched to a RUBRIC script, playable, with how
// much of the script it holds and the hook said. The user can move a stretch to another script, leave it out, or give
// unmatched talk a script; "Make the jobs" sends it to Claude (studio_wait), who runs benefic sort <session> --apply.
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function renderSortTab(root, job, B, { onSave, toast }) {
  root.innerHTML = '';
  const O = B?.sort;
  if (!O) { root.append(el('p', 'muted small', 'Not a sort session. Drop camera files and mic WAVs in inbox\\_drop and ask Claude to sort them (benefic sort --new).')); return; }
  const applied = !!O.applied;
  root.append(el('div', 'muted small', applied
    ? `Applied: ${O.applied.jobs.map((j) => j.job).join(', ')}.`
    : `${O.found.length} script(s) found${O.missing.length ? `, ${O.missing.length} To-record script(s) not in this recording` : ''}. ▶ plays the stretch. Change a script, or untick to leave it out, then Make the jobs.`));
  const player = el('video', 'clipPlayer'); Object.assign(player, { controls: true, playsInline: true, preload: 'metadata' }); player.hidden = true;
  let stopAt = null; player.ontimeupdate = () => { if (stopAt != null && player.currentTime >= stopAt) { player.pause(); stopAt = null; } };
  root.append(player);
  const changes = {};
  const list = el('div', 'clipList'); root.append(list);
  const flagsOf = (id) => (O.found.find((f) => f.script === id)?.flags || []);
  for (const r of O.rows) {
    const key = `${r.timeline}@${r.t0}`;
    const row = el('div', `clipRow sortRow${r.script ? '' : ' unmatched'}`); row.dataset.key = key;
    const head = el('div', 'clipHead');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!r.include; cb.disabled = applied;
    const sel = el('select', 'sortPick'); sel.disabled = applied;
    sel.append(new Option('(no script: leave out)', ''));
    for (const s of O.scripts) { const o = new Option(`${s.title}${s.status === 'torecord' ? '' : `  [${s.status}]`}`, s.id); sel.append(o); }
    sel.value = r.script || '';
    const mark = () => { changes[key] = { script: sel.value || null, include: cb.checked && !!sel.value }; save.disabled = false; };
    cb.onchange = mark; sel.onchange = () => { if (sel.value) cb.checked = true; mark(); };
    const play = el('button', '', '▶'); play.title = 'Play this stretch';
    play.onclick = () => {
      const m = O.play?.[r.timeline]; if (!m) { toast('Nothing to play for this recording'); return; }
      const src = `/media/${encodeURIComponent(job)}/${m.file}`;
      if (!player.src.endsWith(src)) { player.src = src; player.load(); }
      player.hidden = false; stopAt = r.t1;
      const go = () => { player.currentTime = r.t0; player.play().catch(() => {}); };
      if (player.readyState >= 1) go(); else player.onloadedmetadata = () => { player.onloadedmetadata = null; go(); };
    };
    head.append(cb, el('b', 'clipRank', r.id), play, sel);
    row.append(head);
    row.append(el('div', 'muted small', `${r.timeline} ${fmt(r.t0)}–${fmt(r.t1)} · ${Math.round(r.t1 - r.t0)} s${r.clips?.length ? ` · camera ${r.clips.join(', ')}` : ' · sound only'}${r.script ? ` · ${Math.round((r.coverage || 0) * 100)} % of the script · hook ${r.hookUsed || 'not found'}` : ''}`));
    row.append(el('div', 'clipHooks', `“${r.text}”`));
    if (r.script) for (const w of flagsOf(r.script)) row.append(el('div', 'clipWarn small', `CHECK ${w}`));
    list.append(row);
  }
  if (O.missing.length) { const m = el('div', 'muted small'); m.textContent = `Not found: ${O.missing.map((x) => x.title).join(' · ')}`; root.append(m); }
  if (applied) return;
  const bar = el('div', 'row');
  const save = el('button', '', 'Save changes'); save.disabled = true; save.onclick = () => onSave(changes, false);
  const make = el('button', 'accent', 'Make the jobs'); make.id = 'sortMake';
  make.onclick = () => onSave(changes, true);
  bar.append(save, make, el('span', 'muted small', 'Claude makes one job per script (named by its id) and marks them Recorded in RUBRIC Scripts'));
  root.append(bar);
}
