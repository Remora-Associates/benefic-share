// M10 "bake it in": a note the user approved becomes a rule. Claude rewrites the rule (a preset in presets/, a skill's SKILL.md,
// profile.json: rewrite, never stack a contradicting rule), then `benefic bake` logs it in NOTES_LOG.md with the diff of the
// rule file against its last snapshot, so every rule change is visible and traceable to the note that caused it.
// Snapshots live in .cache/rules/ (taken when notes are sent from the Studio, on every bake, and by `benefic qa`).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, BeneficError, readJSON, writeJSON, ensureDir, exists } from './util.mjs';
import { projectDir } from './project.mjs';

const SNAP = path.join(ROOT, '.cache', 'rules');
export const NOTES_LOG = path.join(ROOT, 'NOTES_LOG.md');

/** Every file that holds a rule: presets, skills, the profile. */
export function ruleFiles() {
  const out = [];
  const walk = (d, test) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f, test); else if (test(e.name)) out.push(f); } };
  if (exists(path.join(ROOT, 'presets'))) walk(path.join(ROOT, 'presets'), (n) => n.endsWith('.json') || n === 'RULES.md' || n === 'STYLE.md');   // M27: the global rules file + style notes are rules too
  if (exists(path.join(ROOT, '.claude', 'skills'))) walk(path.join(ROOT, '.claude', 'skills'), (n) => n === 'SKILL.md');
  if (exists(path.join(ROOT, 'profile.json'))) out.push(path.join(ROOT, 'profile.json'));
  return out;
}
const relOf = (f) => path.relative(ROOT, f).split(path.sep).join('/');
/** Snapshot rule files that have none yet (a bake refreshes its own file's snapshot). */
export async function snapshotRules() {
  for (const f of ruleFiles()) { const s = path.join(SNAP, relOf(f)); if (!exists(s)) { await ensureDir(path.dirname(s)); await fsp.copyFile(f, s); } }
}

/** Line diff (LCS), as "- old" / "+ new" lines with 1 line of context, … between hunks. */
export function lineDiff(a, b) {
  const A = a.split(/\r?\n/), B = b.split(/\r?\n/), n = A.length, m = B.length;
  if (n * m > 4e6) return '(file too big to diff)';
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { ops.push([' ', A[i]]); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { ops.push(['+', B[j]]); j++; }
    else { ops.push(['-', A[i]]); i++; }
  }
  const keep = ops.map((o, k) => o[0] !== ' ' || ops.slice(Math.max(0, k - 1), k + 2).some((x) => x[0] !== ' '));
  const out = []; let gap = false;
  ops.forEach((o, k) => { if (keep[k]) { if (gap && out.length) out.push('…'); gap = false; out.push(`${o[0]} ${o[1]}`); } else gap = true; });
  return ops.some((o) => o[0] !== ' ') ? out.join('\n') : '';
}

export async function bakeRule(job, { note = null, file, rule }) {
  const abs = path.isAbsolute(file) ? file : path.join(ROOT, file);
  if (!exists(abs)) throw new BeneficError(`Rule file not found: ${file}`, 'Give a path under presets/, .claude/skills/<skill>/SKILL.md or profile.json');
  const rel = relOf(abs);
  const snap = path.join(SNAP, rel);
  const now = await fsp.readFile(abs, 'utf8');
  const before = exists(snap) ? await fsp.readFile(snap, 'utf8') : null;
  const diff = before == null ? '' : lineDiff(before, now);
  // the note it came from
  let n = null;
  const nf = path.join(projectDir(job), 'review', 'notes.json');
  const N = await readJSON(nf);
  if (note && N) { n = N.notes.find((x) => x.id === note) || null; if (!n) throw new BeneficError(`No note ${note} in ${job}`, 'Check the id with studio_notes'); }
  const at = new Date().toISOString();
  if (!exists(NOTES_LOG)) await fsp.writeFile(NOTES_LOG, '# Notes → rules\n\nEvery note that became a rule: what the user said, the rule that changed, and the diff. Rewrite rules, never stack contradicting ones.\n');
  const entry = [`\n## ${at.slice(0, 16).replace('T', ' ')} · ${job}${note ? ` · note ${note}` : ''}`, '',
    n ? `**Note:** ${n.text || '(drawing)'}${n.said ? `  \n**Being said:** ${n.said}` : ''}` : null,
    `**Rule:** ${rule}`, `**File:** \`${rel}\``, '',
    diff ? '```diff\n' + diff + '\n```' : before == null ? '_(no earlier snapshot of this file: the change is described above; later changes will show a diff)_' : '_(the file is unchanged since its last snapshot)_'].filter((x) => x != null).join('\n');
  await fsp.appendFile(NOTES_LOG, entry + '\n');
  await ensureDir(path.dirname(snap)); await fsp.writeFile(snap, now);
  if (n) { n.rule = { at, file: rel, rule }; await writeJSON(nf, N); }
  return { job, note, file: rel, rule, diff, log: NOTES_LOG };
}
