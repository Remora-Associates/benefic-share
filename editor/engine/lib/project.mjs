// Project state (project.json) and the human-readable gate file (PLAN.md).
import path from 'node:path';
import fs from 'node:fs';
import { ROOT, BeneficError, readJSON, writeJSON, writeFileAtomic, checkJobName } from './util.mjs';

export const STAGES = [
  ['intake', 'Intake: probe, sync, proxies, sheets', 'M1'],
  ['transcribe', 'Transcription (word-timed)', 'M2'],
  ['cut', 'Rough cut (last clean take, verified)', 'M3'],
  ['audio', 'Audio polish', 'M5'],
  ['beatmap', 'Beat map & scene plan (approve stills)', 'M6'],
  ['graphics', 'Graphics & captions', 'M7'],
  ['color', 'Colour grade', 'M8'],
  ['sound', 'SFX & music', 'M9'],
  ['review', 'Review & revisions', 'M10'],
  ['export', 'Export (MP4 + DaVinci timeline)', 'M11'],
];

export const inboxDir = (job) => path.join(ROOT, 'inbox', checkJobName(job));
export const projectDir = (job) => path.join(ROOT, 'projects', checkJobName(job));

export async function loadProject(job) {
  const dir = projectDir(job);
  const f = path.join(dir, 'project.json'), p = await readJSON(f);
  if (p) return p;
  // BE1 #26: a project.json that exists but can't be read (half-written, damaged) is an error, never a fresh project:
  // saving a fresh one over it would wipe every stage status
  if (fs.existsSync(f)) throw new BeneficError(`projects\${job}\project.json can't be read (damaged or half-written)`, 'Restore it from a backup or fix the JSON by hand; nothing was changed');
  return {
    benefic: 1, job, created: new Date().toISOString(), updated: null,
    inbox: path.relative(ROOT, inboxDir(job)),
    stages: Object.fromEntries(STAGES.map(([k]) => [k, { status: 'todo' }])),
  };
}

/** A later stage made from what just changed is out of date: done/approved → stale (with why), so it can't be approved
 *  or delivered as it is (e.g. an SFX muted after the export: the old MP4 still has it). Returns the stages it marked. */
export function staleAfter(p, stages, why) {
  const out = [];
  for (const k of stages) {
    const s = p.stages?.[k];
    if (s && ['done', 'approved'].includes(s.status)) { p.stages[k] = { ...s, status: 'stale', note: why, wasStatus: s.status }; out.push(k); }
  }
  return out;
}

export async function saveProject(p) {
  p.updated = new Date().toISOString();
  const dir = projectDir(p.job);
  await writeJSON(path.join(dir, 'project.json'), p);
  await writePlan(p);
}

/** PLAN.md mirrors project.json; edit statuses via the engine, not by hand. */
async function writePlan(p) {
  const icon = { todo: '⬜', running: '⏳', done: '✅', approved: '✅', skipped: '⏭️', failed: '❌', stale: '⚠️' };
  const rows = STAGES.map(([k, label, m]) => {
    const s = p.stages[k] || { status: 'todo' };
    return `| ${icon[s.status] || ''} ${s.status} | ${label} | ${m} | ${s.at ? s.at.slice(0, 16).replace('T', ' ') : ''} | ${s.note || ''} |`;
  });
  const md = `# PLAN: ${p.job}

Gate file for this job. Claude does not start a stage until the one before it is done or approved.
Generated from \`project.json\` by the Benefic engine. Don't edit by hand.

| Status | Stage | Milestone | When | Note |
|---|---|---|---|---|
${rows.join('\n')}

Inbox: \`${p.inbox}\`
`;
  await writeFileAtomic(path.join(projectDir(p.job), 'PLAN.md'), md);
}
