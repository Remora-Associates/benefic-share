// M34 RUBRIC Scripts link: the one place Benefic reads scripts and moves their stage.
//   The app (OS SYSTEM\ROBONUGGET\robonuggets-rubric-scripts\rubric-scripts\app, :50011) is never changed: we read its
//   data folder (scripts.json + state.json) and write the stage through its own API (POST /api/state {rev, state}, a
//   stale rev = 409 → read again, up to 3 tries), else straight into state.json when the app isn't running.
//   Stages: active < torecord < recorded < edited < posted (archived apart). items[id].status + stamps[stage] (epoch ms).
//   A job's script: project.json "script" { id, title, version, hook, … } (written by benefic sort, or benefic script --link).
//   Tests point BENEFIC_RUBRIC_DATA / BENEFIC_RUBRIC_URL at a temp copy: never the real data.
import path from 'node:path';
import fsp from 'node:fs/promises';
import { ROOT, BeneficError, readJSON, writeJSON } from './util.mjs';

export const STAGES_ORDER = ['active', 'torecord', 'recorded', 'edited', 'posted'];

export async function rubricConfig() {
  const s = (await readJSON(path.join(ROOT, 'settings.json'))) || {};
  const r = s.rubricScripts || {};
  return {
    data: process.env.BENEFIC_RUBRIC_DATA || r.data || 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\robonuggets-rubric-scripts\\rubric-scripts\\app\\data',
    url: process.env.BENEFIC_RUBRIC_URL || r.url || 'http://127.0.0.1:50011',
  };
}

/** The text the user actually reads: RUBRIC's own rule (cues out, the quoted footnote credit kept). */
export const spoken = (t) => String(t || '').replace(/\[FOOTNOTE \d+(?::\s*say\s*"([^"]*)")?[^\]]*\]/gi, (m, say) => (say ? ', ' + say + ', ' : ' '))
  .replace(/\[SHOW:[^\]]*\]/gi, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/,\s*([.!?])/g, '$1').replace(/([.!?])\s*,/g, '$1')
  .replace(/,\s*(\n|$)/g, '.$1').replace(/[ \t]+/g, ' ').replace(/ +([.,!?])/g, '$1').trim();

async function readData() {
  const cfg = await rubricConfig();
  const raw = await readJSON(path.join(cfg.data, 'scripts.json'));
  if (!raw?.scripts) throw new BeneficError(`No RUBRIC scripts at ${cfg.data}`, 'Set settings.json "rubricScripts": { "data": "<the app\'s data folder>" }.');
  const st = (await readJSON(path.join(cfg.data, 'state.json'))) || { items: {} };
  return { cfg, raw, st };
}

/** One script as the user has it now: the picked version's RAW body (cues kept), hook, caption, references, tags, stage. */
function resolve(s, it = {}) {
  const e = it.edits || {}, vb = it.vedits?.b || {};
  const B = it.version === 'b' && s.versions?.b?.body ? s.versions.b : null;
  const hooks = (s.hooks || []).filter((h) => h?.text).map((h, j) => {
    const id = String(h.id || `h${j + 1}`).toLowerCase();
    const a = e.hooks?.[h.id] != null ? e.hooks[h.id] : h.text;
    const b = vb.hooks?.[h.id] != null ? vb.hooks[h.id] : s.versions?.b?.hooks?.[h.id] != null ? s.versions.b.hooks[h.id] : a;
    return { id, text: B ? b : a, a, b: s.versions?.b ? b : null };
  });
  const bodyA = e.body != null ? e.body : String(s.body || '');
  const bodyB = s.versions?.b?.body ? (vb.body != null ? vb.body : s.versions.b.body) : null;
  const picked = B ? (it.vhook?.b || B.hook || s.hook) : (it.hook || s.hook);
  return {
    id: s.id, title: s.title || s.id, keyword: s.keyword || '', tags: s.tags || [], status: it.status || s.status || 'active',
    stamps: it.stamps || {}, version: B ? 'b' : 'a', hook: hooks.some((h) => h.id === picked) ? picked : hooks[0]?.id, hooks,
    rawBody: B ? bodyB : bodyA, bodyA, bodyB,
    // RUBRIC R1: Version B may carry its own caption (versions.b.caption, edited in vedits.b.caption)
    caption: B && B.caption != null ? (vb.caption != null ? vb.caption : B.caption) : e.caption != null ? e.caption : s.caption || '', references: [...(s.references || []), ...(it.refs || [])],
  };
}

/** Every script with its readable versions: picked hook/body (with the user's in-app edits), the other hooks, version A and B. */
export async function loadRubric() {
  const { raw, st } = await readData();
  return raw.scripts.filter((s) => s && s.id).map((s) => {
    const R = resolve(s, st.items?.[s.id]);
    return {
      id: R.id, title: R.title, keyword: R.keyword, status: R.status, version: R.version, hook: R.hook,
      hooks: R.hooks.map((h) => ({ id: h.id, text: spoken(h.text) })),
      body: spoken(R.rawBody),
      texts: [...R.hooks.map((h) => h.a), ...(R.bodyB ? R.hooks.map((h) => h.b) : []), R.bodyA, ...(R.bodyB ? [R.bodyB] : [])].map(spoken),
    };
  }).filter((s) => s.status !== 'archived');
}

/** One script in full (raw body with its [SHOW]/[FOOTNOTE] cues), or null. `version` forces a or b. */
export async function getScript(id, { version = null } = {}) {
  const { raw, st } = await readData();
  const s = raw.scripts.find((x) => x?.id === id); if (!s) return null;
  const it = { ...(st.items?.[id] || {}) }; if (version) it.version = version === 'b' ? 'b' : 'a';
  return resolve(s, it);
}

/** Every script's stage + post tag, by id (cheap: for the Films page). */
export async function scriptIndex() {
  try {
    const { raw, st } = await readData();
    const out = {};
    for (const s of raw.scripts) if (s?.id) { const it = st.items?.[s.id] || {}; out[s.id] = { title: s.title || s.id, status: it.status || s.status || 'active', stamps: it.stamps || {}, post: postTag(s.tags), version: it.version === 'b' ? 'b' : 'a' }; }
    return out;
  } catch { return {}; }
}
/** "Post 1 Dec" style tag → "1 Dec" (the user's planned post date), else null. */
export const postTag = (tags = []) => { const t = (tags || []).find((x) => /^post\b/i.test(String(x))); return t ? String(t).replace(/^post\s*/i, '').trim() || null : null; };

/**
 * Move scripts to a stage through the running app (open tabs stay in step), else on disk.
 * forward-only by default: a script already further on (e.g. posted) is left alone unless force.
 * Returns { via: app|file|none, ids (changed), skipped }.
 */
export async function setStage(ids, stage, { force = false } = {}) {
  ids = [...new Set((ids || []).filter(Boolean))];
  if (!ids.length) return { via: 'none', ids: [], skipped: [] };
  if (!STAGES_ORDER.includes(stage)) throw new BeneficError(`Unknown script stage "${stage}"`, `Use one of: ${STAGES_ORDER.join(', ')}`);
  const cfg = await rubricConfig();
  let changed = [], skipped = [];
  const change = (st, base) => {
    st.items = st.items || {}; changed = []; skipped = [];
    for (const id of ids) {
      const it = (st.items[id] = st.items[id] || {}), cur = it.status || base[id] || 'active';
      if (cur === 'archived' || (!force && STAGES_ORDER.indexOf(cur) >= STAGES_ORDER.indexOf(stage))) { skipped.push({ id, was: cur }); continue; }
      it.status = stage; it.stamps = { ...(it.stamps || {}), [stage]: Date.now() }; delete it.recordedAt; changed.push(id);
    }
    return st;
  };
  const baseOf = (scripts) => Object.fromEntries((scripts || []).map((s) => [s.id, s.status]));
  // RUBRIC R1: send only the stage fields as a patch (POST /api/state/patch), so an open tab's unsaved typing is never
  // overwritten and never rejected; an older app without the patch route falls back to the whole-state save (409 retry).
  // audit #9 (fixed 2026-12-11): state.json is written directly ONLY when nothing listens on the app's port (connection
  // refused). A slow answer, a bad answer or three stale-rev 409s mean the app IS running: writing the file under it lost
  // stages, so those now stop with an error and the file is left alone. An unreadable state.json is never treated as empty.
  const down = (e) => (e?.cause?.message === 'bad port' || [e?.cause?.code, e?.code].some((c) => ['ECONNREFUSED', 'ENOTFOUND', 'EADDRNOTAVAIL'].includes(c)));
  const busy = (why) => new BeneficError(`RUBRIC Scripts is running but ${why}; nothing was changed`, `Try again in a moment, or move ${ids.join(', ')} to ${stage} in the app by hand.`);
  let appUp = false;
  for (let i = 0; i < 3; i++) {
    let d;
    try {
      const res = await fetch(`${cfg.url}/api/data`, { signal: AbortSignal.timeout(5000) });
      appUp = true;
      d = await res.json();
    } catch (e) {
      if (!appUp && down(e)) break;   // the app isn't running: the file fallback below
      throw busy(e?.name === 'TimeoutError' ? 'did not answer in 5 s' : `its answer could not be read (${e.message})`);
    }
    if (!d?.state || typeof d.state !== 'object') throw busy('sent no state');
    const st = change(d.state, baseOf(d.scripts));
    if (!changed.length) return { via: 'app', ids: [], skipped };
    const ops = changed.flatMap((id) => [
      { path: ['items', id, 'status'], value: stage },
      { path: ['items', id, 'stamps'], value: st.items[id].stamps },
      { path: ['items', id, 'recordedAt'], delete: true },
    ]);
    const p = await fetch(`${cfg.url}/api/state/patch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ops }), signal: AbortSignal.timeout(4000) });
    if (p.ok) return { via: 'app', ids: changed, skipped };
    if (p.status !== 404) throw new BeneficError(`RUBRIC Scripts refused the change (${p.status})`, `Move ${ids.join(', ')} to ${stage} in the app by hand.`);
    const r = await fetch(`${cfg.url}/api/state`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev: d.state.rev, state: st }), signal: AbortSignal.timeout(4000) });
    if (r.ok) return { via: 'app', ids: changed, skipped };
    if (r.status !== 409) throw new BeneficError(`RUBRIC Scripts refused the change (${r.status})`, `Move ${ids.join(', ')} to ${stage} in the app by hand.`);
  }
  if (appUp) throw busy('kept changing under us (3 stale saves in a row)');
  const f = path.join(cfg.data, 'state.json');
  let st;
  try { st = JSON.parse(await fsp.readFile(f, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') throw new BeneficError(`RUBRIC's state.json can't be read (${e.message}); nothing was changed`, `Open RUBRIC Scripts once (it repairs or rewrites it), then try again. File: ${f}`);
    st = { rev: 0, items: {} };
  }
  if (!st || typeof st !== 'object' || Array.isArray(st)) throw new BeneficError(`RUBRIC's state.json is not a state object; nothing was changed`, `Check ${f}`);
  const raw = await readJSON(path.join(cfg.data, 'scripts.json'));
  change(st, baseOf(raw?.scripts));
  if (!changed.length) return { via: 'file', ids: [], skipped };
  st.rev = (st.rev || 0) + 1; st.updated = new Date().toISOString();
  await writeJSON(f, st);
  return { via: 'file', ids: changed, skipped };
}

/** Mark scripts Recorded (benefic sort --apply). */
export const markRecorded = (ids) => setStage(ids, 'recorded', { force: false });

/** The job's script link (project.json "script"), or null. */
export async function scriptFor(job) {
  const { loadProject } = await import('./project.mjs');
  const p = await loadProject(job).catch(() => null);
  return p?.script?.id ? p.script : null;
}

/** benefic script <job> [--link <id>] [--version a|b] [--unlink]: set or show the job's script. */
export async function linkScript(job, { id = null, version = null, unlink = false } = {}) {
  const { loadProject, saveProject } = await import('./project.mjs');
  const p = await loadProject(job);
  if (unlink) { delete p.script; await saveProject(p); return { job, script: null }; }
  if (id) {
    const S = await getScript(id, { version });
    if (!S) throw new BeneficError(`No RUBRIC script "${id}"`, 'benefic script --list shows the ids.');
    p.script = { ...(p.script?.id === id ? p.script : {}), id: S.id, title: S.title, keyword: S.keyword, version: S.version, hook: S.hook, from: p.script?.id === id ? p.script.from || 'link' : 'link' };
    await saveProject(p);
  }
  const s = p.script?.id ? await getScript(p.script.id, { version: p.script.version }).catch(() => null) : null;
  return { job, script: p.script || null, now: s ? { status: s.status, stamps: s.stamps, post: postTag(s.tags), title: s.title } : null };
}

/** The caption file beside an export: the script's caption (+ the hook used as the first line's reference). */
export async function captionText(job) {
  const ln = await scriptFor(job); if (!ln) return null;
  const S = await getScript(ln.id, { version: ln.version }).catch(() => null); if (!S) return null;
  const hook = S.hooks.find((h) => h.id === (ln.hook || S.hook));
  return [S.caption.trim(), '', `# script: ${S.title} (${S.id}, version ${S.version.toUpperCase()})`, hook ? `# hook said: ${spoken(hook.text)}` : null].filter((x) => x != null).join('\n') + '\n';
}
