// M27: `benefic brief <job>`: the job in about 15 plain lines, ONLY what differs from the defaults, with ids.
// Claude reads this instead of opening edit.json, project.json, notes.json, choices.json or the rules files.
// `--short` (also appended to every studio_wait answer) = the state line + counts, no note bodies.
import path from 'node:path';
import { ROOT, readJSON, exists, fmtTime } from './util.mjs';
import { projectDir, loadProject } from './project.mjs';
import { editSettings, editStatus, EDIT_DEFAULTS } from './edit.mjs';
import { serviceStatus } from './services.mjs';
import fsp from 'node:fs/promises';

const clip = (s, n = 140) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const mmss = (t) => (t == null ? '?' : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);

/** Rules as bullet lines from a markdown file (headings, blanks and the _about paragraph skipped). */
export async function ruleLines(file) {
  const t = await fsp.readFile(file, 'utf8').catch(() => '');
  return t.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^[-*] /.test(l)).map((l) => l.replace(/^[-*] /, ''));
}

/** Flatten an object into "a.b.c: value" lines, keeping only leaves that differ from `defaults` at the same path. */
function diffLines(obj, defaults = {}, pre = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    if (k.startsWith('_')) continue;
    const d = defaults?.[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...diffLines(v, d || {}, `${pre}${k}.`));
    else if (JSON.stringify(v) !== JSON.stringify(d)) out.push(`${pre}${k}: ${Array.isArray(v) ? v.join(', ') || '(none)' : v}`);
  }
  return out;
}

export async function brief(job, { short = false } = {}) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  const s = await editSettings(job);
  const st = await editStatus(job);
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const raws = (media?.assets || []).filter((a) => a.role === 'raw');
  const rawSec = raws.reduce((t, a) => t + (a.probe?.duration || 0), 0);
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const nd = await readJSON(path.join(pDir, 'review', 'notes.json'));
  const notes = Array.isArray(nd) ? nd : nd?.notes || [];
  const open = notes.filter((n) => ['sent', 'claude', 'reopened'].includes(n.status));
  const fixed = notes.filter((n) => n.status === 'fixed');
  const stale = Object.entries(project.stages || {}).filter(([, v]) => v.status === 'stale').map(([k]) => k);
  const skipped = Object.entries(project.stages || {}).filter(([, v]) => v.status === 'skipped').map(([k]) => k);
  const globalRules = await ruleLines(path.join(ROOT, 'presets', 'RULES.md'));
  const nx = st.next;
  const stateLine = `NEXT ${nx.id}${nx.kind && nx.kind !== 'done' ? ` (${nx.kind === 'claude' ? `you, skill ${nx.skill}` : nx.kind === 'gate' ? 'the user approves in the Studio' : 'engine'})` : ''} · ${st.done}/${st.of} steps`;
  const counts = `notes: ${open.length} open, ${fixed.length} fixed awaiting the user${stale.length ? ` · stale: ${stale.join(', ')}` : ''}`;
  if (short) return { job, text: `${stateLine} · ${counts}`, next: nx, open: open.length };

  const cutSec = tl?.frames && tl?.fps ? tl.frames / (typeof tl.fps === 'number' ? tl.fps : Number(String(tl.fps).split('/')[0]) / Number(String(tl.fps).split('/')[1] || 1)) : 0;
  const L = [`JOB ${job} · ${raws.length} clip(s), ${fmtTime(rawSec)} raw${cutSec ? ` → ${fmtTime(cutSec)} cut` : ''}${tl?.width ? ` · ${tl.width > tl.height ? '16:9' : '9:16'}` : ''}`];
  L.push(stateLine);
  if (nx.kind !== 'done') L.push(`  ${clip(nx.text, 220)}`);
  const setup = diffLines({ preset: s.preset, engines: s.engines || ['benefic'], layers: s.layers, music: s.music, gates: s.gates, exports: s.exports, resolve: s.resolve },
    { ...EDIT_DEFAULTS, engines: ['benefic'] });
  L.push(`SETUP ${setup.length ? setup.join(' · ') : 'all defaults (full edit, default style, gates: ' + EDIT_DEFAULTS.gates.join(', ') + ')'}`);
  if (skipped.length) L.push(`SKIPPED ${skipped.join(', ')}`);
  if (stale.length) L.push(`STALE (re-run in order) ${stale.join(', ')}`);
  // M29 writes choices.json (the guided Studio). Print only what was changed from Claude's picks.
  const ch = await readJSON(path.join(pDir, 'choices.json'));
  if (ch) { const d = diffLines(ch.user || ch, ch.claude || {}); L.push(`CHOICES ${d.length ? d.join(' · ') : 'the user kept every pick'}`); }
  const edits = (await readJSON(path.join(pDir, 'review', 'edits.json')))?.filter?.((e) => e.status !== 'done') || [];
  for (const e of edits) L.push(`EDIT ${e.id} ${e.type}${e.target ? ` → ${e.target}` : ''}: ${clip(JSON.stringify(e.to ?? e.value ?? ''), 100)}`);
  for (const n of open) L.push(`NOTE ${n.id} (${n.status}${n.tag ? `, ${n.tag}` : ''}) ${mmss(n.t)}${n.target ? ` on ${n.target}` : ''}: ${clip(n.text || '(drawing only)')}${n.said ? ` · said: "${clip(n.said, 70)}"` : ''}${n.frame ? ` · ${n.frame}` : ''}`);
  const presetRules = s.preset ? await ruleLines(path.join(ROOT, 'presets', s.preset, 'STYLE.md')).then((r) => r.length) : 0;
  L.push(`RULES ${globalRules.length ? globalRules.map((r, i) => `(${i + 1}) ${clip(r, 120)}`).join(' ') : 'no global rules yet (presets/RULES.md)'}${s.preset ? ` · style ${s.preset}: ${presetRules} rule line(s) in its STYLE.md` : ''}`);
  const on = (await serviceStatus(job)).filter((x) => x.on);
  {   // M25: whose brand this job wears, and B-roll beats still waiting for a picture
    const prof = (await readJSON(path.join(ROOT, 'profile.json'))) || {};
    if (project.kit) { const k = await readJSON(path.join(ROOT, 'assets', 'kits', project.kit, 'kit.json')); L.push(`BRAND client kit "${project.kit}"${k?.name ? ` (${k.name})` : ''} on this job only${k ? '' : ' (KIT FILE MISSING: benefic kit)'}`); }
    else if (!(prof.brand?.asked || []).length) L.push('BRAND not set up: ask the user the questions one at a time (benefic brand) or point them at the Studio Brand page');
    const bm = await readJSON(path.join(pDir, 'plan', 'beatmap.json')), led = await readJSON(path.join(pDir, 'assets', 'assets.json'));
    const waiting = (bm?.beats || []).filter((b) => b.treatment === 'broll' && !b.broll?.asset).map((b) => `${b.id}${led?.slots?.[b.id]?.options?.length ? ` (${led.slots[b.id].options.length} options)` : ''}`);
    for (const b of (bm?.beats || []).filter((x) => x.treatment === 'picture')) (b.slot?.pictures || []).forEach((p, k) => { if (!p.asset) waiting.push(`${b.id}-P${k + 1}`); });   // M30 slot pictures
    if (waiting.length) L.push(`ASSETS B-roll beat(s) with no picture: ${waiting.join(', ')}: benefic broll search "<line>" (your library) · benefic assets ${job} (the ladder, 3 options each)`);
  }
  L.push(`SERVICES ${on.length ? on.map((x) => `${x.id} ${x.state}`).join(', ') : 'all local (nothing leaves this PC)'}`);
  if (rawSec >= 20 * 60 && !s.long && !exists(path.join(pDir, 'plan', 'cut-plan.json'))) L.push('LONG RECORDING (≥ 20 min): ask the user: find clips (benefic clips) or one long edit (benefic edit --long-edit)');
  return { job, text: L.join('\n'), next: nx, open: open.length, lines: L.length };
}
