// M40 trial reels (Artem Novitckii's "trial-reels" skill, done Benefic's way): one approved cut → 3 genuinely different
// looks, each its own job (<job>-t1, -t2, -t3) with its own style, edit, export and social copy, for Instagram trial reels.
//   benefic trial <job> --styles a,b,c     make the three versions (the cut must be approved; styles from `benefic styles`)
//   benefic trial <job>                    where each version is; trial-report.md once all three are exported
// Each version starts at the beat map: the cut and the audio polish are the parent's (copied, so a re-render in one
// version never writes into another), the media and analysis are hard-linked (read-only), the style is its own.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { BeneficError, readJSON, writeJSON, writeFileAtomic, exists, ensureDir, log, checkJobName } from './util.mjs';
import { projectDir, loadProject, saveProject, STAGES } from './project.mjs';
import { LINK_DIRS, COPY_FILES, linkTree } from './clips.mjs';

const COPY_ROOT = /^(timeline\.json|cut-review\.md|cut-report\.md|audio-report\.md)$/;
const LATER = /^cut-(gfx|graded|mix)\b|^review\b/;   // conform files of the stages each version redoes in its own style
const trialFile = (job) => path.join(projectDir(job), 'trial.json');

async function copyTree(src, dst, skip = () => false) {
  if (!exists(src)) return 0;
  await ensureDir(dst); let n = 0;
  for (const e of await fsp.readdir(src, { withFileTypes: true })) {
    if (skip(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) n += await copyTree(s, d); else { await fsp.copyFile(s, d); n++; }
  }
  return n;
}

/** Is the cut settled? Approved, or a later stage approved (which only happens after the cut was). */
function cutSettled(p) {
  const st = p.stages || {}, later = ['audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export'];
  return st.cut?.status === 'approved' || later.some((k) => st[k]?.status === 'approved');
}

/** Two styles that share most of their tags and their kind look alike: a trial needs three looks that differ. */
function alike(a, b) {
  const A = new Set(a.tags || []), B = new Set(b.tags || []), inter = [...A].filter((x) => B.has(x)).length, uni = new Set([...A, ...B]).size || 1;
  return a.kind === b.kind && inter / uni >= 0.75;
}

export async function makeTrial(job, styles, { force = false } = {}) {
  job = checkJobName(job);
  const pDir = projectDir(job), p = await loadProject(job);
  if (p.parent?.trial) throw new BeneficError(`${job} is itself a trial version of ${p.parent.job}`, `Make trials from the parent: benefic trial ${p.parent.job} --styles a,b,c`);
  if (!cutSettled(p)) throw new BeneficError(`${job}: the cut is not approved yet`, 'Trial reels start from an approved cut: approve it in the Studio (or benefic approve <job> cut) first.');
  if (!exists(path.join(pDir, 'plan', 'cut-plan.json')) || !exists(path.join(pDir, 'conform', 'cut.mp4'))) throw new BeneficError(`${job}: no rendered cut`, `benefic cut ${job}`);
  const list = (Array.isArray(styles) ? styles : String(styles || '').split(',')).map((s) => s.trim()).filter(Boolean);
  const { styleCatalog, formatOf } = await import('./styles.mjs');
  const cat = (await styleCatalog()).styles, fmt = (await formatOf(job).catch(() => null)) || '9:16';
  if (list.length !== 3) {
    const fit = cat.filter((s) => s.aspect === fmt || s.aspect === 'any').map((s) => s.id);
    throw new BeneficError(`Name exactly 3 styles (got ${list.length})`, `benefic trial ${job} --styles a,b,c: three that look clearly different. ${fmt} styles: ${fit.join(', ')}`);
  }
  if (new Set(list).size !== 3) throw new BeneficError('The three styles must differ', 'A trial tests three different looks.');
  const picked = list.map((id) => { const s = cat.find((x) => x.id === id || x.id === `motus:${id}`); if (!s) throw new BeneficError(`No style "${id}"`, 'benefic styles lists them'); return s; });
  for (const s of picked) if (s.aspect !== fmt && s.aspect !== 'any') throw new BeneficError(`${s.id} is a ${s.aspect} style but ${job} is ${fmt}`, `Pick ${fmt} styles.`);
  const warnings = [];
  for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) if (alike(picked[i], picked[k])) warnings.push(`${picked[i].id} and ${picked[k].id} look alike (same kind, mostly the same tags): a trial learns more from looks that differ`);

  const parentEdit = (await readJSON(path.join(pDir, 'edit.json'))) || {};
  const made = [];
  for (let i = 0; i < 3; i++) {
    const s = picked[i], child = checkJobName(`${job}-t${i + 1}`), cDir = projectDir(child);
    if (exists(path.join(cDir, 'project.json')) && !force) throw new BeneficError(`${child} already exists`, `benefic trial ${job} shows it; --force remakes all three (their edits start again from the beat map).`);
    if (force) for (const d of ['plan', 'conform', 'gfx', 'review', 'exports', 'qa']) await fsp.rm(path.join(cDir, d), { recursive: true, force: true });
    await ensureDir(cDir);
    let linked = 0, copied = 0;
    for (const d of LINK_DIRS) linked += await linkTree(path.join(pDir, d), path.join(cDir, d));
    for (const f of COPY_FILES) if (exists(path.join(pDir, f))) { await ensureDir(path.dirname(path.join(cDir, f))); await fsp.copyFile(path.join(pDir, f), path.join(cDir, f)); copied++; }
    for (const f of ['cut-plan.json', 'cut-plan.auto.json', 'cut-candidates.md']) if (exists(path.join(pDir, 'plan', f))) { await ensureDir(path.join(cDir, 'plan')); await fsp.copyFile(path.join(pDir, 'plan', f), path.join(cDir, 'plan', f)); copied++; }
    copied += await copyTree(path.join(pDir, 'conform'), path.join(cDir, 'conform'), (n) => LATER.test(n));
    for (const f of await fsp.readdir(pDir)) if (COPY_ROOT.test(f)) { await fsp.copyFile(path.join(pDir, f), path.join(cDir, f)); copied++; }
    // the edit settings: the parent's, with this version's style; the cut and audio gates are already passed
    const motus = s.engine === 'motus';
    const { _about, steps: _s, ...keep } = parentEdit;
    await writeJSON(path.join(cDir, 'edit.json'), { _about: `benefic edit (M13), trial version ${i + 1} of ${job} (M40): style ${s.id}.`, ...keep,
      preset: motus ? null : s.id, engines: motus ? [s.id] : ['benefic'], gates: (keep.gates || ['beatmap', 'graphics', 'color', 'sound', 'review']).filter((g) => g !== 'cut' && g !== 'audio'), mix: undefined, steps: {} });
    const c = await loadProject(child);
    c.inbox = p.inbox; c.parent = { job, trial: i + 1, style: s.id }; if (p.script) c.script = p.script;
    for (const [k] of STAGES) c.stages[k] = { status: 'todo' };
    for (const k of ['intake', 'transcribe']) c.stages[k] = { ...p.stages[k], note: `from ${job}` };
    for (const k of ['cut', 'audio']) c.stages[k] = { status: 'approved', at: new Date().toISOString(), note: `trial ${i + 1} of ${job}: the parent's ${k}` };
    if (p.stages.audio?.status === 'todo' || p.stages.audio?.status == null) c.stages.audio = { status: 'todo' };   // the parent skipped audio polish: this version does it
    await saveProject(c);
    made.push({ k: i + 1, job: child, style: s.id, engine: s.engine, label: s.label || s.id, linked, copied });
    log(`  t${i + 1} → ${child}: ${s.id} (${linked} files linked, ${copied} copied)`);
  }
  const T = { benefic: 1, _about: 'M40 trial reels: three versions of one cut, one style each (benefic trial <job>).', parent: job, at: new Date().toISOString(), format: fmt, versions: made.map(({ k, job: j, style, engine, label }) => ({ k, job: j, style, engine, label })), warnings };
  await writeJSON(trialFile(job), T);
  p.trial = { at: T.at, versions: T.versions.map((v) => v.job) }; await saveProject(p);
  return { job, versions: made, warnings };
}

/** One version's export state: the MP4 (not the social copy), its social copy, PASS from export-report.md. */
async function exportOf(child) {
  const dir = projectDir(child), ex = path.join(dir, 'exports');
  const mp4 = exists(ex) ? (await fsp.readdir(ex)).filter((f) => /\.mp4$/i.test(f) && !/-social\.mp4$/i.test(f)) : [];
  if (!mp4.length) return null;
  const file = mp4.map((f) => path.join(ex, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const social = file.replace(/\.mp4$/i, '-social.mp4'), rep = exists(path.join(dir, 'export-report.md')) ? await fsp.readFile(path.join(dir, 'export-report.md'), 'utf8') : '';
  const cap = exists(path.join(ex, `${child}-caption.txt`)) ? path.join(ex, `${child}-caption.txt`) : null;
  const exSt = (await readJSON(path.join(dir, 'project.json')))?.stages?.export?.status;   // BE1 low: a stale export (changed after it) is not a PASS
  return { file, social: exists(social) ? social : null, stale: exSt === 'stale', pass: exSt !== 'stale' && (/\*\*(PASS|NEEDS A LOOK)\*\*/.exec(rep) || [])[1] === 'PASS' && (!exists(social) || !/Social copy: \*\*NEEDS A LOOK/.test(rep)), caption: cap, mb: +(fs.statSync(file).size / 1048576).toFixed(1) };
}

/** Where each version is; trial-report.md in the parent once all three are exported. */
export async function trialStatus(job) {
  job = checkJobName(job);
  const T = await readJSON(trialFile(job));
  if (!T) throw new BeneficError(`${job} has no trial reels`, `benefic trial ${job} --styles a,b,c`);
  const { editStatus } = await import('./edit.mjs');
  const rows = [];
  for (const v of T.versions) {
    if (!exists(path.join(projectDir(v.job), 'project.json'))) { rows.push({ ...v, missing: true }); continue; }
    let next = null; try { const st = await editStatus(v.job); next = st.next ? `${st.next.id}: ${st.next.text}` : null; } catch {}
    const p = await loadProject(v.job);
    rows.push({ ...v, next, posted: p.posted || null, export: await exportOf(v.job) });
  }
  const done = rows.filter((r) => r.export), allPass = done.length === 3 && done.every((r) => r.export.pass && r.export.social);
  let report = null;
  if (done.length === 3) {
    const rel = (f) => (f ? path.relative(projectDir(job), f).replace(/\\/g, '/') : '-');
    const md = [`# Trial reels: ${job}`, '', `**${allPass ? 'PASS' : 'NEEDS A LOOK'}**: 3 versions of one cut (${T.format}), one style each. Post all three as Instagram trial reels (shown to non-followers first), keep the one that wins, and say which so its style becomes the rule.`, '',
      '| # | Style | Export | Social copy | Caption | Checks |', '|---|---|---|---|---|---|',
      ...rows.map((r) => `| t${r.k} | ${r.style} | \`${rel(r.export.file)}\` (${r.export.mb} MB) | ${r.export.social ? `\`${rel(r.export.social)}\`` : 'missing'} | ${r.export.caption ? `\`${rel(r.export.caption)}\`` : '-'} | ${r.export.pass ? 'PASS' : 'NEEDS A LOOK'} |`), '',
      ...(T.warnings || []).map((w) => `CHECK ${w}`)];
    report = path.join(projectDir(job), 'trial-report.md'); await writeFileAtomic(report, md.join('\n') + '\n');
  }
  return { job, format: T.format, versions: rows, exported: done.length, pass: allPass, report, warnings: T.warnings || [] };
}

/** For the Studio's Films page: { of, k, style } on a version; { versions: [...] } on a parent. */
export async function trialInfo(job, p) {
  if (p?.parent?.trial) return { of: p.parent.job, k: p.parent.trial, style: p.parent.style };
  if (!p?.trial) return null;
  const T = await readJSON(trialFile(job)); if (!T) return null;
  return { versions: await Promise.all(T.versions.map(async (v) => ({ job: v.job, k: v.k, style: v.style, exported: !!(await exportOf(v.job).catch(() => null)) }))) };
}

export function formatTrial(r) {
  return [`${r.job}: trial reels (${r.format}), ${r.exported}/3 exported${r.exported === 3 ? `: ${r.pass ? 'PASS' : 'NEEDS A LOOK'}` : ''}`,
    ...r.versions.map((v) => `  t${v.k} ${v.job.padEnd(28)} ${v.style.padEnd(22)} ${v.missing ? 'MISSING' : v.export ? `exported ${path.basename(v.export.file)}${v.export.social ? ' + social' : ' (no social copy)'} ${v.export.pass ? 'PASS' : 'NEEDS A LOOK'}` : `next: ${v.next || '?'}`}`),
    ...r.warnings.map((w) => `CHECK ${w}`),
    r.report ? `→ ${r.report}` : `Each version: benefic edit <version> --go (it starts at the beat map; the cut and audio are the parent's).`].join('\n');
}
