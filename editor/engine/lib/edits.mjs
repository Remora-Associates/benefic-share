// M29: typed direct edits with a "done must be true" check.   benefic edits <job> [--apply] [--check]
// review/edits.json: [{ id: "e1", type, target, from, to, status: open|applied|done|failed, note?, why?, at, appliedAt?, cmd? }]
//   caption-text  target cap-w<N> (spec.json caption id), to = the new words ("" hides the phrase) → gfx.json captions.edits.w<N>
//   graphic-text  target B07 / HOOK, to = [line, line…] (one per item of the graphic)                → gfx.json graphics.<id>.text / hook.lines
//   sfx-mute      target S03 (sound/cues.json)                                                        → cues.json cue.off = true
//   remove        target { from, to } seconds on the cut clock                                       → plan/cut-plan.json segments (in/out)
//   mix           to = { voice, sfx, music } dB                                                      → sound/sound.json mix
//   graphic-look  target B07 / HOOK, to = { text, size, dx, dy, bg, colors:{accent:'ink'} } (Studio look panel; colours are kit tokens) → gfx.json graphics.<id>.look
//   graphic-pick  target B04, to = a version name from the graphic's choices ("" = its own settings; Studio version buttons)    → gfx.json graphics.<id>.use
//   caption-look  to = { scale, y } (every caption: size multiplier, preferred centre height 0-1)                                   → gfx.json captions.scale / .y
//   broll-move    target B02 / I1 (a B-roll beat or hand-placed insert), to = { shift } s (total, from its planned time) → gfx.json broll.<id>.shift / inserts[].shift
// --apply writes each open edit into its job file and marks it applied (+ the render it needs: gfx | sound | cut).
// --check reads the REBUILT outputs (gfx/spec.json + the composite, sound/sound.applied.json, timeline.json + conform/words.json)
// and marks an edit done only when the change is really there, else failed with why. Claude never opens gfx.json for these.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { BeneficError, readJSON, writeJSON, ensureDir, exists } from './util.mjs';
import { projectDir } from './project.mjs';

export const EDIT_TYPES = {
  'caption-text': { cmd: 'gfx', file: 'gfx/gfx.json' },
  'graphic-text': { cmd: 'gfx', file: 'gfx/gfx.json' },
  'sfx-mute': { cmd: 'sound', file: 'sound/cues.json' },
  remove: { cmd: 'cut', file: 'plan/cut-plan.json' },
  mix: { cmd: 'sound', file: 'sound/sound.json' },
  'broll-move': { cmd: 'gfx', file: 'gfx/gfx.json' },
  'graphic-look': { cmd: 'gfx', file: 'gfx/gfx.json' },
  'caption-look': { cmd: 'gfx', file: 'gfx/gfx.json' },
  'graphic-pick': { cmd: 'gfx', file: 'gfx/gfx.json' },
};
/** A look from the Studio, cleaned: numbers in range, colours only as token names (the off-token check stays green). */
export function cleanLook(to, tokens = null) {
  const L = {}, num = (v, a, b) => { const x = Number(v); return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : null; };
  const tok = (v) => (typeof v === 'string' && /^[a-z][\w-]*$/i.test(v) && (!tokens || tokens.includes(v)) ? v : null);
  const t = num(to?.text, 0.6, 1.8); if (t != null && Math.abs(t - 1) > 0.005) L.text = +t.toFixed(2);
  const z = num(to?.size, 0.5, 1.6); if (z != null && Math.abs(z - 1) > 0.005) L.size = +z.toFixed(2);
  for (const k of ['dx', 'dy']) { const v = num(to?.[k], -0.5, 0.5); if (v != null && Math.abs(v) > 0.0005) L[k] = +v.toFixed(4); }
  if (to?.bg && tok(to.bg)) L.bg = to.bg;
  const cs = {}; for (const [k, v] of Object.entries(to?.colors || {})) if (tok(k) && tok(v) && k !== v) cs[k] = v;
  if (Object.keys(cs).length) L.colors = cs;
  return L;
}
const sameLook = (a, b) => JSON.stringify(cleanLook(a || {})) === JSON.stringify(cleanLook(b || {}));
const fileOf = (job) => path.join(projectDir(job), 'review', 'edits.json');
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const capKey = (s) => norm(s).split(' ').map((w) => w.replace(/^[,.;:]+|[,.;:]+$/g, '')).filter(Boolean).join(' ');   // the caption builder drops , . ; : at word ends
const phraseText = (p) => p.words.map((w) => w.text).join(' ');
const linesOf = (to) => (Array.isArray(to) ? to : String(to ?? '').split(/\r?\n/)).map((x) => norm(x)).filter(Boolean);
const mtime = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
const fpsOf = (tl) => { const [n, d] = String(tl.fps).split('/').map(Number); return n / (d || 1); };
const short = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 70 ? s.slice(0, 69) + '…' : s; };

export async function loadEdits(job) { const j = await readJSON(fileOf(job)); return Array.isArray(j) ? j : []; }
async function saveEdits(job, L) { await ensureDir(path.dirname(fileOf(job))); await writeJSON(fileOf(job), L); }
export const editLine = (e) => `${e.id} ${e.type}${e.target != null ? ` → ${typeof e.target === 'object' ? `${e.target.from}-${e.target.to}s` : e.target}` : ''}: ${short(e.to ?? '')}`;

/** Add typed edits (validated against the current outputs; `from` = what is there now). Returns the new edits. */
export async function addEdits(job, items) {
  const pDir = projectDir(job), L = await loadEdits(job);
  const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  let n = L.reduce((m, e) => Math.max(m, Number(String(e.id).slice(1)) || 0), 0);
  const made = [];
  for (const it of items) {
    const type = String(it.type || ''), T = EDIT_TYPES[type];
    if (!T) throw new BeneficError(`Unknown edit type "${type}"`, `Types: ${Object.keys(EDIT_TYPES).join(', ')}`);
    const e = { id: `e${++n}`, type, target: it.target ?? null, from: null, to: it.to ?? null, status: 'open', at: new Date().toISOString(), cmd: T.cmd, ...(it.note ? { note: String(it.note).slice(0, 400) } : {}) };
    if (type === 'caption-text') {
      if (!/^cap-w\d+$/.test(String(e.target))) throw new BeneficError(`caption-text needs a caption id like cap-w12, not "${e.target}"`, 'The Studio sends the id of the phrase on screen (gfx/spec.json captions.phrases[].id).');
      const p = spec?.captions?.phrases?.find((x) => x.id === e.target);
      if (spec && !p) throw new BeneficError(`No caption ${e.target} in the current preview`, `Re-render the captions (benefic gfx ${job}) so every phrase has its id, then edit again.`);
      e.from = p ? phraseText(p) : null; e.to = norm(e.to);
    } else if (type === 'graphic-text') {
      const g = spec?.graphics?.find((x) => x.id === e.target);
      if (!g) throw new BeneficError(`No graphic ${e.target} in the current preview`, 'Use a graphic id from the GFX lane (B07, HOOK…).');
      const lines = linesOf(e.to);
      if (!lines.length || lines.length > g.items.length) throw new BeneficError(`${e.target} has ${g.items.length} line(s); give 1-${g.items.length}`, 'One line per item of the graphic.');
      e.from = g.items.map((i) => i.text); e.to = lines;
    } else if (type === 'sfx-mute') {
      const cj = await readJSON(path.join(pDir, 'sound', 'cues.json'));
      const c = cj?.cues?.find((x) => x.id === String(e.target));
      if (!c) throw new BeneficError(`No SFX cue ${e.target}`, 'Use a cue id from the SFX lane (sound/cues.json).');
      e.from = { role: c.role, off: !!c.off }; e.to = true;
    } else if (type === 'remove') {
      const a = Number(e.target?.from), b = Number(e.target?.to);
      const tl = await readJSON(path.join(pDir, 'timeline.json'));
      if (!tl) throw new BeneficError('No cut yet', `Run: benefic cut ${job}`);
      const dur = tl.frames / fpsOf(tl);
      if (!(b > a) || a < 0 || b > dur + 0.05 || b - a < 0.1) throw new BeneficError(`remove needs a range from < to inside the cut (0-${dur.toFixed(2)} s), at least 0.1 s`, 'Mark it with I and O on the timeline.');
      e.target = { from: +a.toFixed(3), to: +b.toFixed(3) };
      const w = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
      e.from = w.filter((x) => (x.start + x.end) / 2 >= a && (x.start + x.end) / 2 < b).map((x) => x.text).join(' ');
      e.to = 'cut out';
    } else if (type === 'mix') {
      const to = {}; for (const k of ['voice', 'sfx', 'music']) if (e.to?.[k] != null) { const v = Number(e.to[k]); if (!(v >= -24 && v <= 12)) throw new BeneficError(`mix ${k} ${e.to[k]} dB is out of range`, '-24 to +12 dB'); to[k] = v; }
      if (!Object.keys(to).length) throw new BeneficError('mix needs voice, sfx or music (dB)', '{ "music": -4 }');
      const sj = await readJSON(path.join(pDir, 'sound', 'sound.json'));
      e.from = { voice: 0, sfx: 0, music: 0, ...(sj?.mix || {}) }; e.to = to; e.target = 'mix';
    } else if (type === 'graphic-look') {
      const g = spec?.graphics?.find((x) => x.id === String(e.target));
      if (!g) throw new BeneficError(`No graphic ${e.target} in the current preview`, 'Use a graphic id from the GFX lane (B07, HOOK…).');
      const toks = Object.keys(spec?.design?.colors || {});
      e.from = g.look || {}; e.to = cleanLook(e.to, toks.length ? toks : null);
    } else if (type === 'graphic-pick') {
      const g = spec?.graphics?.find((x) => x.id === String(e.target));
      if (!g) throw new BeneficError(`No graphic ${e.target} in the current preview`, 'Use a graphic id from the GFX lane (B04…).');
      const names = (g.choices || []).map((c) => c.name);
      if (!names.length) throw new BeneficError(`${e.target} has no other versions`, 'Give it versions in gfx/gfx.json graphics.<id>.alts first.');
      e.to = String(e.to ?? ''); if (!names.includes(e.to)) throw new BeneficError(`${e.target} has no version "${e.to}"`, `One of: ${names.map((n) => n || '"" (original)').join(', ')}`);
      e.from = g.choice || '';
    } else if (type === 'caption-look') {
      if (!spec?.captions) throw new BeneficError('No captions in the current preview', `Render the captions first: benefic gfx ${job}`);
      const to = {}, sc = Number(e.to?.scale), y = Number(e.to?.y);
      if (Number.isFinite(sc)) to.scale = +Math.min(1.8, Math.max(0.6, sc)).toFixed(2);
      if (Number.isFinite(y)) to.y = +Math.min(0.9, Math.max(0.1, y)).toFixed(3);
      if (!Object.keys(to).length) throw new BeneficError('caption-look needs scale and/or y', '{ "scale": 1.1, "y": 0.75 }');
      const cfg = (await readJSON(path.join(pDir, 'gfx', 'gfx.json'))) || {};
      e.from = { scale: cfg.captions?.scale ?? 1, y: cfg.captions?.y ?? null }; e.to = to; e.target = 'captions';
    } else if (type === 'broll-move') {
      const b = spec?.broll?.find((x) => x.id === String(e.target));
      if (!b) throw new BeneficError(`No B-roll ${e.target} in the current preview`, 'Use a B-roll id from the B-ROLL lane (render the graphics first: benefic gfx <job>).');
      const sh = Number(e.to?.shift ?? e.to);
      if (!Number.isFinite(sh) || Math.abs(sh) > 60) throw new BeneficError(`broll-move needs a shift in seconds, not ${JSON.stringify(e.to)}`, '{ "shift": 0.8 } (from its planned time, + = later)');
      if (b.on + sh - (b.shift || 0) < 0) throw new BeneficError(`${e.target} would start before 0:00`, 'Slide it less far left.');
      e.from = { on: b.on, off: b.off, shift: b.shift || 0 }; e.to = { shift: +sh.toFixed(3) };
    }
    L.push(e); made.push(e);
  }
  await saveEdits(job, L);
  return made;
}

/** Write each open edit into its job file; returns { applied, cmds (renders needed, in order cut → gfx → sound) }. */
export async function applyEdits(job, { ids = null } = {}) {
  const pDir = projectDir(job), L = await loadEdits(job), applied = [], errors = [];
  const todo = L.filter((e) => (ids ? ids.includes(e.id) && ['open', 'failed'].includes(e.status) : e.status === 'open'));
  const gf = path.join(pDir, 'gfx', 'gfx.json'), cf = path.join(pDir, 'sound', 'cues.json'), sf = path.join(pDir, 'sound', 'sound.json');
  for (const e of todo) {
    try {
      if (e.type === 'caption-text') {
        const cfg = await readJSON(gf); if (!cfg) throw new Error('no gfx/gfx.json');
        cfg.captions = cfg.captions || {}; cfg.captions.edits = { ...(cfg.captions.edits || {}), [e.target.slice(4)]: e.to };
        // audit 2026-12-03: remember which spoken words the edit replaced, so a later regroup (look change, recut) can't move it onto other words
        const ph = ((await readJSON(path.join(pDir, 'gfx', 'spec.json')))?.captions?.phrases || []).find((p) => p.id === e.target);
        if (ph?.src) cfg.captions.editSpans = { ...(cfg.captions.editSpans || {}), [e.target.slice(4)]: ph.src };
        await writeJSON(gf, cfg); e.wrote = `gfx/gfx.json captions.edits.${e.target.slice(4)}`;
      } else if (e.type === 'graphic-text') {
        const cfg = await readJSON(gf); if (!cfg) throw new Error('no gfx/gfx.json');
        if (e.target === 'HOOK') { cfg.hook = { ...(cfg.hook || {}), lines: e.to }; e.wrote = 'gfx/gfx.json hook.lines'; }
        else { cfg.graphics = cfg.graphics || {}; const prev = cfg.graphics[e.target] || {}; const text = (e.from || []).map((t, i) => e.to[i] ?? (Array.isArray(prev.text) ? prev.text[i] : null) ?? t); cfg.graphics[e.target] = { ...prev, text }; e.wrote = `gfx/gfx.json graphics.${e.target}.text`; }
        await writeJSON(gf, cfg);
      } else if (e.type === 'sfx-mute') {
        const cj = await readJSON(cf); const c = cj?.cues?.find((x) => x.id === e.target); if (!c) throw new Error(`no cue ${e.target} in sound/cues.json`);
        c.off = true; c.edited = true; await writeJSON(cf, cj); e.wrote = `sound/cues.json ${e.target}.off`;
      } else if (e.type === 'mix') {
        const sj = (await readJSON(sf)) || {}; sj.mix = { ...(sj.mix || {}), ...e.to }; await ensureDir(path.dirname(sf)); await writeJSON(sf, sj); e.wrote = 'sound/sound.json mix';
      } else if (e.type === 'graphic-look') {
        const cfg = await readJSON(gf); if (!cfg) throw new Error('no gfx/gfx.json');
        const L = e.to && Object.keys(e.to).length ? e.to : null;
        if (e.target === 'HOOK') { cfg.hook = { ...(cfg.hook || {}) }; if (L) cfg.hook.look = L; else delete cfg.hook.look; e.wrote = 'gfx/gfx.json hook.look'; }
        else {
          cfg.graphics = cfg.graphics || {}; const prev = { ...(cfg.graphics[e.target] || {}) }, u = prev.use && prev.alts?.[prev.use] ? prev.use : null;
          const into = u ? (prev.alts = { ...prev.alts, [u]: { ...prev.alts[u] } })[u] : prev;   // a look belongs to the version on screen
          if (L) into.look = L; else delete into.look; cfg.graphics[e.target] = prev; e.wrote = `gfx/gfx.json graphics.${e.target}${u ? `.alts.${u}` : ''}.look`;
        }
        await writeJSON(gf, cfg);
      } else if (e.type === 'graphic-pick') {
        const cfg = await readJSON(gf); if (!cfg) throw new Error('no gfx/gfx.json');
        const prev = { ...(cfg.graphics?.[e.target] || {}) };
        if (e.to && !prev.alts?.[e.to]) throw new Error(`no version ${e.to} in gfx.json graphics.${e.target}.alts`);
        if (e.to) prev.use = e.to; else delete prev.use;
        cfg.graphics = { ...(cfg.graphics || {}), [e.target]: prev }; await writeJSON(gf, cfg); e.wrote = `gfx/gfx.json graphics.${e.target}.use`;
      } else if (e.type === 'caption-look') {
        const cfg = await readJSON(gf); if (!cfg) throw new Error('no gfx/gfx.json');
        cfg.captions = { ...(cfg.captions || {}), ...e.to }; await writeJSON(gf, cfg); e.wrote = `gfx/gfx.json captions ${Object.keys(e.to).join(', ')}`;
      } else if (e.type === 'broll-move') {
        const cfg = await readJSON(gf); if (!cfg) throw new Error('no gfx/gfx.json');
        const ins = (cfg.inserts || []).find((x) => String(x.id) === e.target);
        if (ins) { ins.shift = e.to.shift; e.wrote = `gfx/gfx.json inserts ${e.target}.shift`; }
        else { cfg.broll = cfg.broll || {}; cfg.broll[e.target] = { ...(cfg.broll[e.target] || {}), shift: e.to.shift }; e.wrote = `gfx/gfx.json broll.${e.target}.shift`; }
        await writeJSON(gf, cfg);
      } else if (e.type === 'remove') {
        e.applied = await removeRange(pDir, e.target.from, e.target.to, e.id); e.wrote = 'plan/cut-plan.json segments';
      }
      e.status = 'applied'; e.appliedAt = new Date().toISOString(); delete e.why; applied.push(e);
    } catch (err) { e.status = 'failed'; e.why = `could not apply: ${err.message}`; errors.push(e); }
  }
  await saveEdits(job, L);
  const order = ['cut', 'gfx', 'sound'];
  const cmds = order.filter((c) => applied.some((e) => e.cmd === c));
  return { job, applied, errors, cmds };
}

/** Cut a cut-clock range out of the plan: segments come from the rendered timeline (exact edges, as the Studio edits them). */
async function removeRange(pDir, a, b, id) {
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const planFile = path.join(pDir, 'plan', 'cut-plan.json'), plan = await readJSON(planFile);
  if (!tl || !plan) throw new Error('no timeline.json / plan/cut-plan.json');
  const fps = fpsOf(tl), segs = [], gone = [];
  for (const v of tl.tracks.V1) {
    const rA = v.recIn / fps, rB = v.recOut / fps, sIn = v.srcInSec ?? v.srcIn / fps, sOut = v.srcOutSec ?? v.srcOut / fps, why = v.why || '';
    const x = Math.max(a, rA), y = Math.min(b, rB);
    if (y - x <= 1e-3) { segs.push({ clip: v.clip, in: +sIn.toFixed(3), out: +sOut.toFixed(3), why }); continue; }
    const ca = sIn + (x - rA), cb = sIn + (y - rA);
    gone.push({ clip: v.clip, a: +ca.toFixed(3), b: +cb.toFixed(3) });
    if (ca - sIn >= 0.05) segs.push({ clip: v.clip, in: +sIn.toFixed(3), out: +ca.toFixed(3), why });
    if (sOut - cb >= 0.05) segs.push({ clip: v.clip, in: +cb.toFixed(3), out: +sOut.toFixed(3), why });
  }
  if (!segs.length) throw new Error('that would remove the whole cut');
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
  const removedWords = words.filter((w) => (w.start + w.end) / 2 >= a && (w.start + w.end) / 2 < b).map((w) => [w.clip, w.src]);
  await ensureDir(path.join(pDir, 'plan', 'history'));
  await fsp.copyFile(planFile, path.join(pDir, 'plan', 'history', `cut-plan-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
  plan.segments = segs; plan.lastEdit = `typed edit ${id}: removed ${a.toFixed(2)}-${b.toFixed(2)} s`; plan.editedInStudio = new Date().toISOString();
  await writeJSON(planFile, plan);
  return { before: +(tl.frames / fps).toFixed(3), removed: +(b - a).toFixed(3), gone, words: removedWords };
}

/** Read the rebuilt outputs and mark each applied edit done (the change is there) or failed (why). */
export async function checkEdits(job, { cmd = null, ids = null, before = null, renderError = null } = {}) {
  const pDir = projectDir(job), L = await loadEdits(job), done = [], failed = [];
  const todo = L.filter((e) => e.appliedAt && ['applied', 'failed'].includes(e.status) && (!cmd || e.cmd === cmd) && (!ids || ids.includes(e.id)) && (before == null || Date.parse(e.appliedAt) <= before));
  const specF = path.join(pDir, 'gfx', 'spec.json'), compF = path.join(pDir, 'conform', 'cut-gfx.mp4'), sndF = path.join(pDir, 'sound', 'sound.applied.json'), tlF = path.join(pDir, 'timeline.json');
  const spec = await readJSON(specF), snd = await readJSON(sndF);
  for (const e of todo) {
    const t0 = Date.parse(e.appliedAt) - 1;
    const stale = (f, what, run) => `${what} was not rebuilt since the edit${renderError ? ` (the ${e.cmd} render failed: ${String(renderError).slice(0, 200)})` : ''}: run ${run}, then benefic edits ${job} --check`;
    let why = null;
    if (e.type === 'caption-text' || e.type === 'graphic-text') {
      if (!spec || mtime(specF) < t0) why = stale(specF, 'gfx/spec.json', `benefic gfx ${job}`);
      else if (e.type === 'caption-text') {
        const p = spec.captions?.phrases?.find((x) => x.id === e.target);
        if (!e.to) { if (p) why = `${e.target} is still in the captions ("${phraseText(p)}"), it should be hidden`; }
        else if (!p) why = `no caption ${e.target} in the rebuilt captions (did the cut change? the phrase may start on another word now)`;
        else if (capKey(phraseText(p)) !== capKey(e.to)) why = `${e.target} shows "${phraseText(p)}", not "${e.to}"`;
        else e.result = { text: phraseText(p), s: p.s, e: p.e };
      } else {
        const g = spec.graphics?.find((x) => x.id === e.target);
        const got = g ? g.items.map((i) => norm(i.text)) : null;
        if (!g) why = `no graphic ${e.target} in the rebuilt graphics`;
        else if (e.to.some((t, i) => norm(t) !== got[i])) why = `${e.target} shows ${JSON.stringify(got)}, not ${JSON.stringify(e.to)}`;
        else if (mtime(path.join(pDir, 'gfx', `${e.target}.mov`)) < t0) why = stale(null, `gfx/${e.target}.mov`, `benefic gfx ${job} --only ${e.target}`);
        else e.result = { text: got };
      }
      if (!why && mtime(compF) < t0) why = stale(compF, 'the preview (conform/cut-gfx.mp4)', `benefic gfx ${job}`);
      if (!why && e.result) e.result.preview = 'conform/cut-gfx.mp4';
    } else if (e.type === 'graphic-pick') {
      if (!spec || mtime(specF) < t0) why = stale(specF, 'gfx/spec.json', `benefic gfx ${job}`);
      else {
        const g = spec.graphics?.find((x) => x.id === e.target);
        if (!g) why = `no graphic ${e.target} in the rebuilt graphics`;
        else if ((g.choice || '') !== e.to) why = `${e.target} shows version "${g.choice || ''}", not "${e.to}"`;
        else if (mtime(path.join(pDir, 'gfx', `${e.target}.mov`)) < t0) why = stale(null, `gfx/${e.target}.mov`, `benefic gfx ${job} --only ${e.target}`);
        else e.result = { version: e.to, template: g.template };
      }
      if (!why && mtime(compF) < t0) why = stale(compF, 'the preview (conform/cut-gfx.mp4)', `benefic gfx ${job}`);
    } else if (e.type === 'graphic-look' || e.type === 'caption-look') {
      if (!spec || mtime(specF) < t0) why = stale(specF, 'gfx/spec.json', `benefic gfx ${job}`);
      else if (e.type === 'graphic-look') {
        const g = spec.graphics?.find((x) => x.id === e.target);
        if (!g) why = `no graphic ${e.target} in the rebuilt graphics`;
        else if (!sameLook(g.look, e.to)) why = `${e.target} has look ${JSON.stringify(g.look || {})}, not ${JSON.stringify(e.to)}`;
        else if (mtime(path.join(pDir, 'gfx', `${e.target}.mov`)) < t0) why = stale(null, `gfx/${e.target}.mov`, `benefic gfx ${job} --only ${e.target}`);
        else e.result = { look: g.look || {} };
      } else {
        const o = spec.captions?.options || spec.captions || {};
        const bad = Object.entries(e.to).filter(([k, v]) => o[k] != null && Math.abs(Number(o[k]) - v) > 0.002);
        if (bad.length) why = `the rebuilt captions have ${bad.map(([k]) => `${k} ${o[k]}`).join(', ')}, not ${bad.map(([k, v]) => `${k} ${v}`).join(', ')}`;
        else e.result = { captions: e.to };
      }
      if (!why && mtime(compF) < t0) why = stale(compF, 'the preview (conform/cut-gfx.mp4)', `benefic gfx ${job}`);
    } else if (e.type === 'broll-move') {
      const b = spec?.broll?.find((x) => x.id === e.target);
      if (!spec || mtime(specF) < t0) why = stale(specF, 'gfx/spec.json', `benefic gfx ${job}`);
      else if (!b) why = `no B-roll ${e.target} in the rebuilt graphics`;
      else { const want = e.from.on + (e.to.shift - e.from.shift); if (Math.abs(b.on - want) > 0.35) why = `${e.target} starts at ${b.on} s, expected about ${want.toFixed(2)} s`; else if (mtime(compF) < t0) why = stale(compF, 'the preview (conform/cut-gfx.mp4)', `benefic gfx ${job}`); else e.result = { on: b.on, off: b.off }; }
    } else if (e.type === 'sfx-mute' || e.type === 'mix') {
      if (!snd || mtime(sndF) < t0) why = stale(sndF, 'the mix (sound/sound.applied.json)', `benefic sound ${job}`);
      else if (e.type === 'sfx-mute') { const c = snd.cues?.find((x) => x.id === e.target); if (c) why = `${e.target} (${c.role}) is still in the rendered mix at ${c.hit ?? c.start} s`; else e.result = { muted: e.target }; }
      else { const m = { voice: 0, sfx: 0, music: 0, ...(snd.settings?.mix || {}) }; const bad = Object.entries(e.to).filter(([k, v]) => Number(m[k]) !== Number(v)); if (bad.length) why = `the rendered mix has ${bad.map(([k]) => `${k} ${m[k]} dB`).join(', ')}, not ${bad.map(([k, v]) => `${k} ${v} dB`).join(', ')}`; else e.result = { mix: m }; }
    } else if (e.type === 'remove') {
      const tl = await readJSON(tlF);
      if (!tl || mtime(tlF) < t0) why = stale(tlF, 'the cut (timeline.json)', `benefic cut ${job}`);
      else {
        const dur = tl.frames / fpsOf(tl), want = e.applied.before - e.applied.removed;
        const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
        const gone = new Set((e.applied.words || []).map(([c, s]) => `${c}#${s}`));
        const left = words.filter((w) => gone.has(`${w.clip}#${w.src}`));
        if (Math.abs(dur - want) > 0.3) why = `the cut is ${dur.toFixed(2)} s, expected about ${want.toFixed(2)} s (${e.applied.before} - ${e.applied.removed})`;
        else if (left.length) why = `${left.length} removed word(s) are still in the cut: "${left.slice(0, 6).map((w) => w.text).join(' ')}"`;
        else e.result = { seconds: +dur.toFixed(2), was: e.applied.before };
      }
    }
    e.checkedAt = new Date().toISOString();
    if (why) { e.status = 'failed'; e.why = why; failed.push(e); } else { e.status = 'done'; delete e.why; done.push(e); }
  }
  await saveEdits(job, L);
  return { job, done, failed, checked: todo.length };
}

/** CLI text: only what needs action. */
export async function editsCli(job, { apply = false, check = false } = {}) {
  const L0 = await loadEdits(job), out = [];
  let r = {};
  if (apply) {
    r.apply = await applyEdits(job);
    for (const e of r.apply.applied) out.push(`APPLIED ${editLine(e)} (${e.wrote})`);
    for (const e of r.apply.errors) out.push(`FAIL ${editLine(e)}: ${e.why}`);
    if (r.apply.cmds.length) out.push(`RUN ${r.apply.cmds.map((c) => `benefic ${c} ${job}`).join(' && ')}  then: benefic edits ${job} --check`);
  }
  if (check) {
    r.check = await checkEdits(job);
    for (const e of r.check.failed) out.push(`FAIL ${editLine(e)}: ${e.why}`);
    if (r.check.done.length) out.push(`DONE ${r.check.done.map((e) => e.id).join(', ')} (verified in the rebuilt outputs)`);
  }
  const L = await loadEdits(job);
  if (!apply && !check) for (const e of L.filter((x) => x.status !== 'done')) out.push(`EDIT ${editLine(e)} (${e.status}${e.why ? `: ${e.why}` : ''})`);
  const open = L.filter((e) => e.status === 'open').length, applied = L.filter((e) => e.status === 'applied').length;
  if (open && !apply) out.push(`${open} open: benefic edits ${job} --apply`);
  if (applied && !check && !apply) out.push(`${applied} applied, not checked: render (benefic gfx/sound/cut ${job}), then benefic edits ${job} --check`);
  if (!out.length) out.push(L0.length ? `all ${L.length} edit(s) done` : 'no typed edits');
  return { text: out.join('\n'), ...r, edits: L };
}
