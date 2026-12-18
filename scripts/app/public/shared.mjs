// RUBRIC Scripts: the rules every part of the app shares, kept in ONE place (R1).
// Node imports this file (server.mjs, check.mjs). The browser gets the same code as /shared.js (the server drops the
// export line and sets window.RSShared), so the stages, the spoken words and the cue rules can never drift apart.

const RSShared = (() => {
  // the stages a script moves through, in order. key = the status saved, hash = the homepage address
  const STAGES = [
    { key: 'active', label: 'Scripts', hash: '', verb: 'Back to Scripts' },
    { key: 'torecord', label: 'To record', hash: 'to-record', verb: 'Ready to record' },
    { key: 'recording', label: 'Recording today', hash: 'recording-today', verb: 'Recording today' },   // 2026-12-13
    { key: 'recorded', label: 'Recorded and edited', hash: 'recorded', verb: 'Mark recorded' },
    // 2026-12-13: Edited is folded into "Recorded and edited" (the app shows it there); the key stays valid so Benefic can still set it
    { key: 'edited', label: 'Edited', hash: 'edited', verb: 'Mark edited', extra: true, into: 'recorded' },
    { key: 'posted', label: 'Posted', hash: 'posted', verb: 'Mark posted' },
    { key: 'archived', label: 'Archived', hash: 'archived', verb: 'Archive', extra: true }   // only shown when something is in it
  ];
  const STATUSES = STAGES.map(s => s.key);

  // the words you say: the on-screen cues go, a footnote's spoken credit (say "...") stays
  const spoken = t => String(t || '')
    .replace(/\[FOOTNOTE \d+(?::\s*say\s*"([^"]*)")?[^\]]*\]/gi, (m, say) => say ? ', ' + say + ', ' : ' ')
    .replace(/\[SHOW:[^\]]*\]/gi, ' ')
    .replace(/,\s*([.!?])/g, '$1').replace(/([.!?])\s*,/g, '$1').replace(/,\s*(\n|$)/g, '.$1')
    .replace(/[ \t]+/g, ' ').replace(/ +([.,!?])/g, '$1').trim();

  // every cue in a text, with where it sits: [SHOW: ...] (put on screen) and [FOOTNOTE n: say "..."] (a citation)
  // { kind: 'show'|'footnote', start, end (exclusive), inner: the text inside, n, say }
  function cues(t) {
    const out = [], re = /\[(SHOW|FOOTNOTE)\b([^\]]*)\]/gi; let m;
    t = String(t || '');
    while ((m = re.exec(t))) {
      const kind = m[1].toUpperCase() === 'SHOW' ? 'show' : 'footnote';
      const c = { kind, start: m.index, end: m.index + m[0].length, inner: m[2].replace(/^\s*:?\s*/, '').trim() };
      if (kind === 'footnote') { const f = /^\s*(\d+)(?::\s*say\s*"([^"]*)")?/i.exec(m[2]); if (f) { c.n = +f[1]; c.say = f[2] || ''; } }
      if (kind === 'show') { const tt = /^text\s+"([^"]+)"\s*(?:over\s+(.*))?$/i.exec(c.inner); if (tt) { c.titleText = tt[1]; c.visual = (tt[2] || '').trim(); } }
      out.push(c);
    }
    return out;
  }

  // small, generic state patches: [{ path: ['items', id, 'status'], value }] or { path, delete: true }
  const BAD = new Set(['__proto__', 'constructor', 'prototype']);
  function applyOps(obj, ops) {
    for (const op of ops || []) {
      const p = Array.isArray(op.path) ? op.path.map(String) : [];
      if (!p.length || p.some(k => BAD.has(k))) continue;
      let o = obj;
      for (let i = 0; i < p.length - 1; i++) { if (o[p[i]] == null || typeof o[p[i]] !== 'object') o[p[i]] = {}; o = o[p[i]]; }
      const k = p[p.length - 1];
      if (op.delete) delete o[k]; else o[k] = op.value === undefined ? null : JSON.parse(JSON.stringify(op.value));
    }
    return obj;
  }
  // what changed between two states, as patches. Top-level keys whole, each script item key by key,
  // so two people changing different things on one script (a comment here, a stage move from Benefic) never clash.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function diffOps(base, cur) {
    const ops = [];
    const keys = new Set([...Object.keys(base || {}), ...Object.keys(cur || {})]);
    keys.delete('rev'); keys.delete('updated');
    for (const k of keys) {
      if (k === 'items') {
        const bi = (base && base.items) || {}, ci = (cur && cur.items) || {};
        for (const id of new Set([...Object.keys(bi), ...Object.keys(ci)])) {
          if (!(id in ci)) { ops.push({ path: ['items', id], delete: true }); continue; }
          if (!(id in bi)) { ops.push({ path: ['items', id], value: ci[id] }); continue; }
          for (const f of new Set([...Object.keys(bi[id] || {}), ...Object.keys(ci[id] || {})])) {
            if (!(f in ci[id])) ops.push({ path: ['items', id, f], delete: true });
            else if (!same(bi[id][f], ci[id][f])) ops.push({ path: ['items', id, f], value: ci[id][f] });
          }
        }
      } else if (!(k in (cur || {}))) ops.push({ path: [k], delete: true });
      else if (!same(base && base[k], cur[k])) ops.push({ path: [k], value: cur[k] });
    }
    return ops;
  }

  return { STAGES, STATUSES, spoken, cues, applyOps, diffOps };
})();

export default RSShared;
