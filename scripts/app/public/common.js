// RUBRIC Scripts: what both pages share. Theme, the store (scripts + your saved work), and small helpers.
(function () {
  const root = document.documentElement;
  const local = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window: the page still works */ } }
  };

  // ---------- theme: dark first, the toggle flips to paper, the choice is remembered on this computer ----------
  function applyTheme(t) { root.setAttribute('data-theme', t); root.style.colorScheme = t; }
  applyTheme(local.get('robo-theme') || 'dark');
  function wireTheme(btn) {
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      local.set('robo-theme', next); applyTheme(next); btn.blur();
    });
  }

  // ---------- helpers ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const words = t => (String(t || '').match(/[A-Za-z0-9'’$%.-]+/g) || []).filter(w => /[A-Za-z0-9]/.test(w)).length;
  const secs = w => Math.max(1, Math.round(w / 3.8));          // about 3.8 spoken words a second, a fast short-video pace
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ms = d => (d ? (typeof d === 'number' ? d : Date.parse(d)) || 0 : 0);
  const day = d => { const t = ms(d); if (!t) return '-'; const x = new Date(t); return x.getDate() + ' ' + MON[x.getMonth()]; };
  const ago = d => {
    const t = ms(d); if (!t) return '-'; const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + ' h ago';
    return Math.round(h / 24) < 7 ? Math.round(h / 24) + ' d ago' : day(t);
  };
  // the script's drawing comes from data/scripts.json; keep it to drawing tags only
  const cleanSvg = s => String(s || '').replace(/<\/?(script|foreignObject|iframe|style)[^>]*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, '');
  const art = (s, size) => '<svg class="art" viewBox="0 0 48 48" width="' + size + '" height="' + size + '" aria-hidden="true">' +
    (cleanSvg(s.icon) || '<path d="M14 8h14l8 8v24H14z"/><path class="a" d="M18 22h14"/><path d="M18 29h14M18 35h9"/>') + '</svg>';

  // ---------- the stages a script moves through: one list for the whole app, in public/shared.mjs (served as /shared.js) ----------
  const SH = window.RSShared;
  const STAGES = SH.STAGES;
  const stageIco = k => '<svg class="sico s-' + k + '" viewBox="0 0 24 24" aria-hidden="true">' + ({
    active: '<path d="M7 4h7l4 4v12H7z"/><path d="M10 12h5M10 16h5"/>',
    torecord: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2" class="f"/>',
    recording: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2" class="f"/><path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2"/>',
    recorded: '<rect x="3.5" y="6.5" width="12" height="11" rx="2"/><path d="M15.5 10.5l5-3v9l-5-3"/>',
    edited: '<circle cx="7" cy="7" r="2.6"/><circle cx="7" cy="17" r="2.6"/><path d="M9 8.5 20 17M9 15.5 20 7"/>',
    posted: '<path d="M4 12l16-7-6 16-3-7z"/>',
    archived: '<rect x="4" y="5" width="16" height="4" rx="1"/><path d="M6 9v10h12V9M10 13h4"/>'
  }[k] || '') + '</svg>';

  // ---------- the store: GET /api/data once, then each save sends only what changed (R1: POST /api/state/patch) ----------
  // base = the state as last read from or saved to disk; a save diffs against it, so a change made elsewhere at the same
  // moment (Benefic moving a stage, another tab) is kept instead of lost.
  const clone = o => JSON.parse(JSON.stringify(o));
  const Store = {
    scripts: [], state: null, base: null, problems: [], status: '', listeners: [],
    on(fn) { this.listeners.push(fn); },
    emit(kind) { this.listeners.forEach(fn => { try { fn(kind); } catch (e) { console.error(e); } }); },
    async load() {
      const r = await fetch('/api/data', { cache: 'no-store' });
      const d = await r.json();
      this.scripts = d.scripts || []; this.problems = d.problems || []; this.state = d.state; this.base = clone(d.state);
      this.tidy();
      return this;
    },
    tidy() {
      const st = this.state; st.items = st.items || {}; st.order = Array.isArray(st.order) ? st.order : [];
      if (st.tone == null) st.tone = true;
      const ids = this.scripts.map(s => s.id);
      st.order = st.order.filter(id => ids.includes(id)).concat(ids.filter(id => !st.order.includes(id)));
    },
    item(id) {
      const it = (this.state.items[id] = this.state.items[id] || {});
      it.comments = it.comments || []; it.edits = it.edits || {}; it.refs = it.refs || []; if (it.note == null) it.note = '';
      return it;
    },
    ordered() { const by = new Map(this.scripts.map(s => [s.id, s])); return this.state.order.map(id => by.get(id)).filter(Boolean); },
    byId(id) { return this.scripts.find(s => s.id === id); },
    // versions: a script can carry a Version B (s.versions.b) beside its own text (Version A). The one you pick (state items.<id>.version)
    // is what every view shows, reads aloud, copies and sends to the editor. B keeps its own chosen hook (vhook.b) and hand edits (vedits.b).
    ver(s) { const it = this.state.items[s.id]; return it && it.version === 'b' && s.versions && s.versions.b ? 'b' : 'a'; },
    vb(s) { const it = this.state.items[s.id]; return (it && it.vedits && it.vedits.b) || {}; },
    hookId(s) {
      const it = this.state.items[s.id], has = h => s.hooks.some(x => x.id === h);
      if (this.ver(s) === 'b') { const h = it.vhook && it.vhook.b, d = s.versions.b.hook; return has(h) ? h : has(d) ? d : s.hook; }
      const h = it && it.hook; return has(h) ? h : s.hook;
    },
    baseHook(s, hid) { const h = s.hooks.find(x => x.id === hid); if (this.ver(s) === 'b') { const o = s.versions.b.hooks && s.versions.b.hooks[hid]; if (o != null) return o; } return h ? h.text : ''; },
    hookText(s, hid) {
      const it = this.state.items[s.id];
      const e = this.ver(s) === 'b' ? (this.vb(s).hooks || {})[hid] : it && it.edits && it.edits.hooks && it.edits.hooks[hid];
      return e != null ? e : this.baseHook(s, hid);
    },
    baseBody(s) { return this.ver(s) === 'b' ? s.versions.b.body : s.body; },
    body(s) {
      if (this.ver(s) === 'b') { const e = this.vb(s).body; return e != null ? e : s.versions.b.body; }
      const it = this.state.items[s.id]; return it && it.edits && it.edits.body != null ? it.edits.body : s.body;
    },
    // R1: Version B can have its own caption (versions.b.caption); without one it shares Version A's
    ownCaptionB(s) { return this.ver(s) === 'b' && s.versions.b.caption != null; },
    baseCaption(s) { return this.ownCaptionB(s) ? s.versions.b.caption : s.caption; },
    caption(s) {
      if (this.ownCaptionB(s)) { const e = this.vb(s).caption; return e != null ? e : s.versions.b.caption; }
      const it = this.state.items[s.id]; return it && it.edits && it.edits.caption != null ? it.edits.caption : s.caption;
    },
    edited(s) { const it = this.state.items[s.id]; return it && it.touched ? Math.max(ms(s.updated), it.touched) : ms(s.updated); },
    openComments(s) { const it = this.state.items[s.id]; return it && it.comments ? it.comments.filter(c => !c.applied) : []; },
    touch(id) { this.item(id).touched = Date.now(); },
    // the stage a script is at: what you set in the app (state.json) wins over what the agent wrote in scripts.json
    stage(s) { const it = this.state.items[s.id]; const st = (it && it.status) || s.status || 'active', x = STAGES.find(x => x.key === st); return x ? (x.into || st) : 'active'; },   // into: a stage shown inside another tab (edited > Recorded and edited)
    stageAt(s) { const it = this.state.items[s.id] || {}, st = this.stage(s); return (it.stamps && it.stamps[st]) || (st === 'recorded' && it.recordedAt) || 0; },   // recordedAt: the first version's date
    setStage(id, st) { this.move(id, st); },
    // 2026-12-13: the ONE place a script changes stage. Touches only status, stamps and recordedAt, and hands back an
    // undo that puts exactly those three back as they were (or removes them if they weren't there).
    move(id, st) {
      const items = this.state.items, had = Object.prototype.hasOwnProperty.call(items, id), it = items[id] || (items[id] = {});
      const KEYS = ['status', 'stamps', 'recordedAt'], prev = {};
      KEYS.forEach(k => { prev[k] = k in it ? { v: clone(it[k] === undefined ? null : it[k]) } : null; });
      it.status = st; it.stamps = Object.assign({}, it.stamps); it.stamps[st] = Date.now(); delete it.recordedAt;
      this.save();
      return () => {
        const now = this.state.items[id] || (this.state.items[id] = {});
        KEYS.forEach(k => { if (prev[k]) now[k] = clone(prev[k].v); else delete now[k]; });
        if (!had && !Object.keys(now).length) delete this.state.items[id];
        this.save();
      };
    },
    timer: 0, saving: false, again: false,
    save() { clearTimeout(this.timer); this.setStatus('Saving'); this.timer = setTimeout(() => this.flush(), 350); },
    async flush() {
      if (this.saving) { this.again = true; return; }
      const sent = clone(this.state), ops = SH.diffOps(this.base, sent);
      if (!ops.length) { this.setStatus('Saved'); return; }
      this.saving = true;
      try {
        const r = await fetch('/api/state/patch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops }) });
        const d = await r.json();
        if (d.ok && d.state) {
          // disk now holds our changes plus anything saved elsewhere; keep what was typed while this save was on its way
          const typedSince = SH.diffOps(sent, this.state), newer = d.rev !== (sent.rev || 0) + 1;
          this.base = clone(d.state);
          this.state = SH.applyOps(clone(d.state), typedSince); this.tidy();
          this.setStatus('Saved');
          if (newer) this.emit('reload');   // something else saved too: show it
        } else this.setStatus('Not saved');
      } catch (e) { this.setStatus('Offline, not saved'); }
      this.saving = false;
      if (this.again) { this.again = false; this.flush(); }
    },
    setStatus(t) { this.status = t; const el = document.getElementById('saveState'); if (el) { el.textContent = t; clearTimeout(this.st); if (t === 'Saved') this.st = setTimeout(() => { el.textContent = ''; }, 1600); } },
    // pick up what the agent wrote while you were away (new scripts, applied comments), unless a save is waiting
    async refresh() {
      if (this.saving || this.timer && this.status === 'Saving') return false;
      try {
        const r = await fetch('/api/data', { cache: 'no-store' }); const d = await r.json();
        const changed = JSON.stringify(d.scripts) !== JSON.stringify(this.scripts) || (d.state && d.state.rev !== this.state.rev);
        if (!changed) return false;
        this.scripts = d.scripts || []; this.problems = d.problems || []; this.state = d.state; this.base = clone(d.state); this.tidy(); this.emit('reload'); return true;
      } catch (e) { return false; }
    }
  };

  // toast(msg, ms, action): action = { label, fn } adds a button (Undo) to the toast
  function toast(msg, t, action) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg;
    if (action) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = action.label;
      b.addEventListener('click', () => { el.hidden = true; clearTimeout(toast.t); action.fn(); });
      el.appendChild(b);
    }
    el.hidden = false; clearTimeout(toast.t); toast.ms = t || 3200; toast.t = setTimeout(() => { el.hidden = true; }, toast.ms);
    // while the pointer is on the toast it stays, so Undo never vanishes under the click
    if (!el.dataset.hold) {
      el.dataset.hold = '1';
      el.addEventListener('mouseenter', () => clearTimeout(toast.t));
      el.addEventListener('mouseleave', () => { clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2500); });
    }
  }

  // ---------- 2026-12-13: two separate jobs, kept apart on purpose ----------
  // 1. The stage bar (stageNav) only SHOWS a stage's list. It never changes a script.
  // 2. "Move to..." (moveMenu + moveScript) is the only thing that changes a script's stage, with Undo in the toast.
  const MOVE_TARGETS = STAGES.filter(x => !x.extra || x.key === 'archived');
  const stageLabel = k => (STAGES.find(x => x.key === k) || {}).label || k;
  function stageCounts() { const c = {}; Store.scripts.forEach(s => { const k = Store.stage(s); c[k] = (c[k] || 0) + 1; }); return c; }
  // the bar: Scripts > To record > Recording today > Recorded and edited > Posted, each with its count (Archived only when used)
  function stageNav(active, hrefOf) {
    const c = stageCounts(), shown = STAGES.filter(x => !x.into && (!x.extra || c[x.key] || active === x.key));
    return shown.map((x, i) => (i && !x.extra ? '<span class="arrow" aria-hidden="true">&rsaquo;</span>' : '') +
      '<a href="' + esc(hrefOf(x)) + '" data-group="' + x.key + '" class="' + (active === x.key ? 'on' : '') + '"' + (active === x.key ? ' aria-current="page"' : '') +
      ' title="Show ' + esc(x.label) + ' (only shows the list, moves nothing)"><span class="st-' + x.key + '" style="display:inline-flex">' + stageIco(x.key) + '</span>' + esc(x.label) +
      '<span class="n">' + (c[x.key] || 0) + '</span></a>').join('');
  }
  // move one script, then say so with an Undo that puts it back exactly
  function moveScript(id, k, after) {
    const s = Store.byId(id); if (!s || Store.stage(s) === k) return false;
    const from = Store.stage(s), undo = Store.move(id, k);
    if (after) after();
    toast('Moved to ' + stageLabel(k) + '.', 10000, { label: 'Undo', fn: () => { undo(); if (after) after(); toast('Moved back to ' + stageLabel(from) + '.', 1800); } });
    return true;
  }
  // the Move to... menu: opens under a button, lists every stage with the current one ticked. Arrows or 1-6 pick, Esc closes
  const moveMenu = {
    el: null, id: null, after: null, anchor: null,
    open(anchor, id, after) {
      const s = Store.byId(id); if (!s) return;
      if (this.el && this.id === id && this.anchor === anchor) { this.close(); return; }
      this.close(); this.id = id; this.after = after; this.anchor = anchor;
      const cur = Store.stage(s), m = document.createElement('div');
      m.className = 'movemenu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Move to');
      m.innerHTML = '<div class="mm-h">Move &ldquo;' + esc(s.keyword || s.title) + '&rdquo; to</div>' + MOVE_TARGETS.map((x, i) =>
        '<button type="button" role="menuitemradio" aria-checked="' + (x.key === cur) + '" data-move="' + x.key + '"' + (x.key === cur ? ' class="here"' : '') + '>' +
        '<span class="st-' + x.key + '" style="display:inline-flex">' + stageIco(x.key) + '</span><span class="mm-l">' + esc(x.label) + '</span>' +
        (x.key === cur ? '<span class="mm-here">here now</span>' : '') + '<kbd>' + (i + 1) + '</kbd></button>').join('');
      document.body.appendChild(m); this.el = m;
      const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
      let left = Math.min(r.left, innerWidth - w - 12), top = r.bottom + 6;
      if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
      m.style.left = Math.max(8, left) + 'px'; m.style.top = top + 'px';
      anchor.setAttribute('aria-expanded', 'true');
      const first = m.querySelector('[data-move]:not(.here)'); if (first) first.focus();
    },
    close() { if (!this.el) return; this.el.remove(); this.el = null; if (this.anchor) this.anchor.setAttribute('aria-expanded', 'false'); this.anchor = null; },
    pick(k) { const id = this.id, after = this.after, a = this.anchor; this.close(); moveScript(id, k, after); if (a && document.body.contains(a)) a.focus(); }
  };
  document.addEventListener('click', e => {
    if (!moveMenu.el) return;
    const b = e.target.closest('.movemenu [data-move]'); if (b) { e.preventDefault(); e.stopPropagation(); moveMenu.pick(b.dataset.move); return; }
    if (!e.target.closest('.movemenu') && !(moveMenu.anchor && moveMenu.anchor.contains(e.target))) moveMenu.close();
  }, true);
  document.addEventListener('keydown', e => {
    if (!moveMenu.el) return;
    const items = [...moveMenu.el.querySelectorAll('[data-move]')], i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); const a = moveMenu.anchor; moveMenu.close(); if (a) a.focus(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); return; }
    if (/^[1-9]$/.test(e.key) && items[+e.key - 1]) { e.preventDefault(); e.stopImmediatePropagation(); moveMenu.pick(items[+e.key - 1].dataset.move); return; }
    if (e.key === 'Tab') { moveMenu.close(); return; }
    if (!(e.key === 'Enter' || e.key === ' ')) { e.stopImmediatePropagation(); }   // other keys don't reach the page while the menu is open
  }, true);
  addEventListener('resize', () => moveMenu.close()); addEventListener('scroll', () => moveMenu.close(), true);
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove(); return ok;
    }
  }

  // ---------- the hand-off to the agent: comments, notes and edits, plus the /tone instruction (on by default) ----------
  function exportText(scripts, scope) {
    const st = Store.state, d = new Date(), pad = n => (n < 10 ? '0' : '') + n, out = [], body = [];
    let count = 0;
    scripts.forEach(s => {
      const it = st.items[s.id] || {}, cm = (it.comments || []).filter(c => !c.applied), e = it.edits || {};
      const editedHooks = Object.keys(e.hooks || {}), note = (it.note || '').trim(), refs = it.refs || [];
      const vb = (it.vedits && it.vedits.b) || {}, vbHooks = Object.keys(vb.hooks || {});
      const has = cm.length || note || editedHooks.length || e.body != null || e.caption != null || refs.length || vbHooks.length || vb.body != null || vb.caption != null;
      if (!has && scope !== 'one') return;
      const n = Store.state.order.indexOf(s.id) + 1, hid = Store.hookId(s);
      body.push('## ' + n + '. ' + s.title + ' (' + s.keyword + '), hook ' + hid.toUpperCase() + ' chosen' + (s.versions && s.versions.b ? ', Version ' + Store.ver(s).toUpperCase() + ' chosen' : ''));
      vbHooks.forEach(h => body.push('', '### Edited Version B hook ' + h.toUpperCase() + ' (goes in versions.b.hooks)', '', vb.hooks[h]));
      if (vb.body != null) body.push('', '### Edited Version B script (goes in versions.b.body)', '', vb.body);
      if (vb.caption != null) body.push('', '### Edited Version B caption (goes in versions.b.caption)', '', vb.caption);
      count += vbHooks.length + (vb.body != null ? 1 : 0) + (vb.caption != null ? 1 : 0);
      if (note) body.push('- Note: ' + note.replace(/\n+/g, ' / '));
      (it.comments || []).forEach((c, i) => { if (!c.applied) body.push('- Comment ' + (i + 1) + ' [' + c.where + '] on "' + c.quote.replace(/\s+/g, ' ') + '": ' + (c.note || '(no text)')); });
      refs.forEach(r => body.push('- Reference added: ' + [r.label, r.url, r.note].filter(Boolean).join(', ')));
      editedHooks.forEach(h => body.push('', '### Edited hook ' + h.toUpperCase(), '', e.hooks[h]));
      if (e.body != null) body.push('', '### Edited script', '', e.body);
      if (e.caption != null) body.push('', '### Edited caption', '', e.caption);
      if (!has) body.push('- No comments, notes or edits yet.');
      count += cm.length + (note ? 1 : 0) + editedHooks.length + (e.body != null ? 1 : 0) + (e.caption != null ? 1 : 0) + refs.length;
      body.push('');
    });
    out.push('# RUBRIC Scripts comments, ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + (scope === 'one' && scripts[0] ? ', ' + scripts[0].keyword : ', all scripts'), '');
    out.push(st.tone
      ? 'For my agent: apply each comment to its script in data/scripts.json and mark it applied. Then fold what these comments teach about how I talk into my /tone skill, so my next scripts sound more like me.'
      : 'For my agent: apply each comment to its script in data/scripts.json and mark it applied. Leave my /tone skill as it is this time.', '');
    if ((st.note || '').trim()) { out.push('## Across all scripts', '', st.note.trim(), ''); count++; }
    // a second note just for the Brain versions (versions.b): apply it to every script's Version B and to how the brain writes
    if ((st.noteB || '').trim()) { out.push('## Across all Brain versions (apply to every versions.b, and to the brain-writing method)', '', st.noteB.trim(), ''); count++; }
    out.push(...body);
    if (!count && scope !== 'one') out.push('(no comments, notes or edits yet)');
    return { text: out.join('\n').split(String.fromCharCode(0x2014)).join(' - '), count };   // never hand a long dash to the agent
  }

  window.RS = { STAGES, SH, stageIco, stageNav, stageLabel, moveMenu, moveScript, MOVE_TARGETS, local, esc, words, secs, day, ago, ms, art, Store, toast, copyText, exportText, wireTheme };
})();
