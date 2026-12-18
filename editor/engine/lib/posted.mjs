// B13 (2026-12-12): the posted-reel retro. The user pastes a posted reel's numbers; Benefic compares them with the method
// brain's analytics rules (map in docs/SFA-BRAIN.md: growth §2, hooks §9 C) and the creator's own earlier reels, then
// PROPOSES one rule change in review/rule-proposals.md. It never applies it: the user says yes, then the rule is rewritten
// and logged with `benefic bake` like any note (hard rule 4).
//   benefic posted <job> --views N [--hold3 %] [--hold5 %] [--ret50 %] [--shares N] [--saves N] [--follows N] [--conversions N]
//   → review/posted.json (history), review/rule-proposals.md (appended, dated)
// Thresholds are numbers with their brain tag; the course gives none for 3 s hold or 50 % retention, so those are read
// against the creator's own median (and hook rate is confirmatory only [growth §2]).
import fs from 'node:fs';
import path from 'node:path';
import { BeneficError, readJSON, writeJSON, writeFileAtomic, ROOT } from './util.mjs';
import { projectDir } from './project.mjs';

export const POSTED_RULES = {
  study: 5, winner: 10,          // × the creator's median views: 5× worth studying, 10× a winner [growth §2 outlier review]
  hold5Solid: 50, hold5Big: 70,  // 5-s view rate % [hooks §9 C]
  baselineMin: 3,                // reels needed before "the creator's median" means anything (Benefic's own floor, not the course's)
  batch: 10,                     // judge after a batch of 10 [growth §2, the 13.4 loop]
  low: 0.8,                      // under 80 % of the creator's median = below their norm (Benefic's own band)
};
const median = (a) => { const v = a.filter(Number.isFinite).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const pct = (x) => (x == null ? '-' : `${(+x).toFixed(1)} %`);

/** Every job's latest posted numbers except this one (the creator's baseline). */
export async function baseline(job, { root = path.join(ROOT, 'projects') } = {}) {
  const out = [];
  let dirs = []; try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== job).map((d) => d.name); } catch { /* no projects */ }
  for (const d of dirs) { const h = (await readJSON(path.join(root, d, 'review', 'posted.json')))?.history; if (h?.length) out.push({ job: d, ...h.at(-1) }); }
  return out;
}

/** Pure: the reading + one proposed rule change. n: this reel's numbers; base: [numbers] of other reels. */
export function readPosted(n, base = [], R = POSTED_RULES) {
  const lines = [], has = base.length >= R.baselineMin;
  const shareRate = n.views && n.shares != null ? (100 * n.shares) / n.views : null;
  const saveRate = n.views && n.saves != null ? (100 * n.saves) / n.views : null;
  const B = { views: median(base.map((b) => b.views)), hold3: median(base.map((b) => b.hold3)), ret50: median(base.map((b) => b.ret50)),
    shareRate: median(base.map((b) => (b.views && b.shares != null ? (100 * b.shares) / b.views : NaN))) };
  const ratio = has && B.views ? n.views / B.views : null;
  const below = (k, v) => has && B[k] != null && v != null && v < R.low * B[k];
  let verdict = 'normal';
  if (ratio != null && ratio >= R.winner) verdict = 'winner'; else if (ratio != null && ratio >= R.study) verdict = 'strong'; else if (ratio != null && ratio < R.low) verdict = 'below';
  lines.push(has ? `Views ${n.views} = ${ratio.toFixed(1)}× the median of ${base.length} earlier reels (${Math.round(B.views)}): ${verdict === 'winner' ? 'a winner (10× or more) [growth §2]' : verdict === 'strong' ? 'worth studying (5× or more) [growth §2]' : verdict === 'below' ? 'under the norm' : 'within the norm'}.`
    : `Views ${n.views}: only ${base.length} earlier reel(s) logged, so no baseline yet (needs ${R.baselineMin}; the course judges a batch of ${R.batch}) [growth §2].`);
  if (n.conversions != null && n.views) lines.push(`Conversions per view ${(n.conversions / n.views).toFixed(4)}: the #1 metric for choosing content [growth §2].`);
  if (n.follows != null && n.views) lines.push(`Followers per view ${(n.follows / n.views).toFixed(4)}: the #2 metric when there is no offer yet [growth §2].`);
  if (shareRate != null) lines.push(`Share rate ${shareRate.toFixed(2)} %${has && B.shareRate != null ? ` (median ${B.shareRate.toFixed(2)} %)` : ''}: shares and watch time are what the platform rewards [growth §2].`);
  if (saveRate != null) lines.push(`Save rate ${saveRate.toFixed(2)} %: saves = dense, valuable content [growth §2].`);
  let hookWeak = false;
  if (n.hold5 != null) { hookWeak = n.hold5 < R.hold5Solid; lines.push(`5-s view rate ${pct(n.hold5)}: ${n.hold5 > R.hold5Big ? 'likely big' : n.hold5 > R.hold5Solid ? 'solid' : 'under the 50 % "solid" line'} [hooks §9 C].`); }
  else if (n.hold3 != null) {
    if (n.hold3 < R.hold5Solid) { hookWeak = true; lines.push(`3-s hold ${pct(n.hold3)}: the 5-s rate can only be lower, so it is under the 50 % "solid" line [hooks §9 C].`); }
    else lines.push(`3-s hold ${pct(n.hold3)}${has && B.hold3 != null ? ` (median ${pct(B.hold3)})` : ''}: the course's line is for 5 s; paste --hold5 to compare [hooks §9 C].`);
  }
  if (below('hold3', n.hold3)) hookWeak = true;
  const paceWeak = below('ret50', n.ret50);
  if (n.ret50 != null) lines.push(`50 % retention ${pct(n.ret50)}${has && B.ret50 != null ? ` (median ${pct(B.ret50)})` : ''}: the course gives no number; read against your own reels.`);
  lines.push('Hook rate and early drop-off are confirmatory only: they mirror a winner or a dud, so weigh them lightly [growth §2].');
  // one proposal
  let P;
  if (verdict === 'winner' || verdict === 'strong') P = { conf: 'high', brain: 'growth §2 (the 13.4 loop)', where: 'the next batch plan (RUBRIC Scripts content plan)', change: `Make about a third of the next batch replicate this reel's whole stack (format, idea, hook, story structure, CTA, visual layout); list its edit choices (style, layout mix, caption look) as this style's defaults in presets/<style>/STYLE.md.` };
  else if (hookWeak) P = { conf: verdict === 'below' ? 'low' : 'medium', brain: 'hooks §2 + §9 B', where: 'presets/<style>/beatmap.json (hook cadence) and the review hook check', change: 'Hook: title text on from frame 1 in 3-5 words that match the spoken line and the opening shot; a visual switch every 1-2 s in the first 3 s; run the silent check before export.' };
  else if (paceWeak) P = { conf: verdict === 'below' ? 'low' : 'medium', brain: 'editing §5 + scripts §4', where: 'presets/<style>/beatmap.json (body cadence) and sfa-rehook / sfa-naked in benefic audit', change: 'Body: a visual switch every 3 s (not 5), naked A-roll capped at 2 s, a re-hook landing on a switch every 20 s.' };
  else if (shareRate != null && has && B.shareRate != null && shareRate < R.low * B.shareRate) P = { conf: 'low', brain: 'growth §2 + formats-ideas §6', where: 'RUBRIC Scripts idea choice (not the edit)', change: 'Shares sit under your norm while hold and retention are fine: the idea was not remarkable enough to pass on. Pick the next ideas from proven outliers (5×+), change one thing.' };
  else P = { conf: 'none', brain: 'growth §2', where: '-', change: 'No rule change: nothing stands out from your norm. Judge it with the batch.' };
  if (verdict === 'below' && P.conf !== 'none') P.note = 'The course says not to dissect losers: one quick "what did I do differently from the winner?" check, then move on. Hold this until the batch of 10 shows the same pattern [growth §2].';
  return { verdict, ratio, baseline: { n: base.length, ...B }, shareRate, saveRate, lines, proposal: P };
}

/** 2026-12-13 (Matthew): the proposal also lands as a Studio note on the job (review/notes.json, next stable id), status
 *  "claude" (with Claude) so `benefic brief` lists it as open; by "benefic", kind "rule-proposal". Approving it in the Studio
 *  is the user's yes; Claude then rewrites the rule and logs it with `benefic bake <job> --note <id>`. A "no rule change"
 *  reading (confidence none) adds no note. */
export async function proposalNote(pDir, entry, res) {
  const P = res.proposal; if (!P || P.conf === 'none') return null;
  const nf = path.join(pDir, 'review', 'notes.json'), N = (await readJSON(nf)) || { next: 1, notes: [] };
  N.notes ||= [];
  if (!Number.isFinite(N.next)) N.next = N.notes.reduce((m, n) => Math.max(m, Number(String(n.id).slice(1)) || 0), 0) + 1;
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const note = { id: `n${N.next++}`, at: entry.at, status: 'claude', by: 'benefic', kind: 'rule-proposal', version: tl?.version || null, t: 0, t2: null,
    text: `Rule proposal from posted numbers (${entry.at.slice(0, 10)}, ${res.verdict}; confidence ${P.conf}; brain ${P.brain}): ${P.change} Would live in: ${P.where}.${P.note ? ` ${P.note}` : ''} Not applied: approve this note to say yes (full reading in review/rule-proposals.md).`.slice(0, 4000),
    pin: null, bbox: null, drawn: false, replies: [], target: 'review/rule-proposals.md', targetKind: 'rule' };
  N.notes.push(note); await writeJSON(nf, N);
  return note;
}

/** `benefic posted <job> ...`: store the numbers, read them, append the proposal to review/rule-proposals.md. */
export async function postedJob(job, nums, { root } = {}) {
  if (!Number.isFinite(nums.views) || nums.views <= 0) throw new BeneficError('Missing --views', 'benefic posted <job> --views 12000 [--hold3 61] [--ret50 34] [--shares 40] [--saves 25]');
  for (const k of ['hold3', 'hold5', 'ret50']) if (nums[k] != null && !(nums[k] >= 0 && nums[k] <= 100)) throw new BeneficError(`--${k} must be a percentage 0-100 (got ${nums[k]})`, 'Paste the percentage, e.g. --hold3 61');
  for (const k of ['shares', 'saves', 'follows', 'conversions']) if (nums[k] != null && nums[k] > nums.views) throw new BeneficError(`--${k} (${nums[k]}) is more than the views (${nums.views})`, 'Check the numbers you pasted.');
  const pDir = projectDir(job), rDir = path.join(pDir, 'review');
  if (!fs.existsSync(pDir)) throw new BeneficError(`No job "${job}"`, 'benefic jobs lists them');
  const entry = { at: new Date().toISOString(), ...Object.fromEntries(Object.entries(nums).filter(([, v]) => v != null)) };
  const base = await baseline(job, root ? { root } : {});
  const res = readPosted(entry, base);
  const note = await proposalNote(pDir, entry, res);
  const pf = path.join(rDir, 'posted.json'), prev = (await readJSON(pf)) || { history: [] };
  prev.history.push({ ...entry, verdict: res.verdict, proposal: res.proposal.change, ...(note ? { note: note.id } : {}) });
  await writeJSON(pf, prev);
  const mf = path.join(rDir, 'rule-proposals.md'), old = fs.existsSync(mf) ? fs.readFileSync(mf, 'utf8') : `# Rule proposals: ${job}\n\nProposed by \`benefic posted\` from posted numbers. **Never applied automatically**: say yes, then the rule is rewritten where it lives and logged with \`benefic bake\`.\n`;
  const P = res.proposal;
  const md = [old.trimEnd(), '', `## ${entry.at.slice(0, 10)}: ${res.verdict}`, '', ...res.lines.map((l) => `- ${l}`), '',
    `**Proposed rule change** (confidence ${P.conf}; brain ${P.brain}; would live in ${P.where}):`, '', `> ${P.change}`, ...(P.note ? ['', P.note] : []), '', `Status: proposed, not applied.${note ? ` Studio note ${note.id}.` : ''}`, ''];
  await writeFileAtomic(mf, md.join('\n'));
  return { job, ...res, file: mf, json: pf, note: note?.id || null };
}
