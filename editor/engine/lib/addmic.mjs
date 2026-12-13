// Add the external mic (Audacity) recording to a job AFTER it was shot/cut on camera audio, or swap in a better export.
//   benefic add-mic <job> "<file.wav>" [--replace]
// 1. The file is linked into inbox/<job>/mic/ (hard link on the same drive, else copied; the original is never touched).
//    --replace sets the job's current mic file(s) aside: they stay in the inbox, listed in project.json "excluded".
// 2. Intake runs again (only the new file is processed) and syncs it to every camera clip (offset + drift).
// 3. Transcription runs again from the mic (the camera-mic transcripts stay cached).
// 4. The cut plan was anchored to the OLD transcript's word numbers: it is moved onto the new transcript by aligning
//    the two word lists (same speech, so most words match exactly; the rest are placed by time). Exact in/out
//    segments (Studio trims) are clip times and stay as they are.
// 5. The cut is re-rendered with the mic as its voice and verified.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { BeneficError, log, exists, readJSON, writeJSON, ensureDir, fingerprint } from './util.mjs';
import { extKind } from './probe.mjs';
import { inboxDir, projectDir, loadProject, saveProject } from './project.mjs';
import { intake } from './intake.mjs';
import { transcribeJob } from './stt.mjs';
import { cutSuggest, cutApply, alignTokens } from './cut.mjs';
import { norm } from './detect.mjs';

/** Move a word-index plan from old word lists to new ones (per clip). Returns stats. */
export function remapPlan(plan, oldWords, newWords) {
  const maps = {}; let matched = 0, total = 0, approx = 0;
  for (const clip of Object.keys(newWords)) {
    const O = oldWords[clip] || [], N = newWords[clip] || [];
    const pairs = alignTokens(O.map((w) => norm(w.text)), N.map((w) => norm(w.text)));
    const m = new Int32Array(O.length).fill(-1); for (const [a, b] of pairs) m[a] = b;
    matched += pairs.length; total += O.length;
    maps[clip] = {
      start(i) { if (m[i] >= 0) return m[i]; if (!N.length) return null; approx++; const t = O[i]?.start ?? 0; const j = N.findIndex((w) => w.start >= t - 0.15); return j < 0 ? N.length - 1 : j; },
      end(i) { if (m[i] >= 0) return m[i]; if (!N.length) return null; approx++; const t = O[i]?.end ?? 0; let j = -1; for (let k = 0; k < N.length; k++) if (N[k].end <= t + 0.15) j = k; return Math.max(0, j); },
      // audit 2026-12-03: a dropped word spelled differently in the mic transcript ("um" vs "uh") keeps its drop: the new word that
      // overlaps it in time (most overlap, ≥ 40 % of the shorter), instead of silently un-dropping it
      one(i) {
        if (m[i] >= 0) return m[i];
        const o = O[i]; if (!o || !N.length) return null;
        let best = null, bo = 0;
        for (let k = 0; k < N.length; k++) { const ov = Math.min(o.end, N[k].end) - Math.max(o.start, N[k].start); if (ov > bo) { bo = ov; best = k; } }
        if (best == null || bo < 0.4 * Math.min(o.end - o.start, N[best].end - N[best].start)) return null;
        approx++; return best;
      },
    };
  }
  const warnings = [];
  const mapRange = (clip, [a, b]) => { const M = maps[clip]; if (!M) return null; const r = [M.start(a), M.end(b)]; return r[0] != null && r[1] != null && r[0] <= r[1] ? r : null; };
  plan.segments = (plan.segments || []).flatMap((s, i) => {
    if (s.in != null && s.out != null) return [s];   // clip-time edges: unchanged
    if (!maps[s.clip] || !s.words) return [s];
    const w = mapRange(s.clip, s.words);
    if (!w) { warnings.push(`segment ${i + 1} (${s.why || ''}) matched no words in the new transcript and was left out`); return []; }
    const drop0 = (s.drop || []).map((d) => (Array.isArray(d) ? mapRange(s.clip, d) : maps[s.clip].one(d)));
    if (drop0.some((d) => d == null)) warnings.push(`segment ${i + 1} (${s.why || ''}): ${drop0.filter((d) => d == null).length} dropped word(s) have no match in the new transcript and will be heard again: check the cut`);
    const drop = drop0.filter((d) => d != null);
    return [{ ...s, words: w, ...(drop.length ? { drop } : {}) }].map((x) => { if (!drop.length) delete x.drop; return x; });
  });
  plan.cuts = (plan.cuts || []).map((c) => { const w = maps[c.clip] && c.words ? mapRange(c.clip, c.words) : c.words; return w ? { ...c, words: w } : null; }).filter(Boolean);
  return { matched: total ? Math.round((100 * matched) / total) : 100, approx, segments: plan.segments.length, warnings };
}

export async function addMic(job, file, { replace = false, verify = true } = {}) {
  const src = path.resolve(file);
  if (!exists(src)) throw new BeneficError(`File not found: ${src}`, 'Give the full path of the Audacity export (WAV), in quotes.');
  if (extKind(src) !== 'audio') throw new BeneficError(`Not an audio file: ${path.basename(src)}`, 'Export the mic take from Audacity as WAV (File > Export > Export as WAV), then add that.');
  const inDir = inboxDir(job), pDir = projectDir(job);
  if (!exists(inDir)) throw new BeneficError(`No job "${job}"`, `Create it first: benefic new ${job}`);

  // 1. link it into the inbox (same file = reuse)
  const micDir = await ensureDir(path.join(inDir, 'mic'));
  const fp = await fingerprint(src);
  let dest = path.join(micDir, path.basename(src));
  for (let n = 2; exists(dest) && (await fingerprint(dest)) !== fp; n++) dest = path.join(micDir, `${path.parse(src).name}-${n}${path.extname(src)}`);
  let how = 'already there';
  if (!exists(dest)) { try { await fsp.link(src, dest); how = 'hard link'; } catch { await fsp.copyFile(src, dest); how = 'copy'; } }
  const rel = path.relative(inDir, dest);
  log(`▶ Add mic to "${job}": ${path.basename(src)} → inbox\\${job}\\${rel} (${how})`);

  // set the old mic aside if asked (never deleted)
  const project = await loadProject(job);
  const before = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const setAside = [];
  if (replace && before) for (const a of before.assets) if (a.role === 'audio' && a.rel !== rel) setAside.push(a.rel);
  project.excluded = [...new Set([...(project.excluded || []).filter((r) => r !== rel), ...setAside])];
  await saveProject(project);

  // snapshot the transcript words + plan the cut was made on
  const oldWords = {};
  for (const id of before?.rawOrder || []) { const w = await readJSON(path.join(pDir, 'analysis', 'words', `${id}.json`)); if (w) oldWords[id] = w.words; }
  const planFile = path.join(pDir, 'plan', 'cut-plan.json');
  const plan = await readJSON(planFile);
  if (plan) { await ensureDir(path.join(pDir, 'plan', 'history')); await fsp.copyFile(planFile, path.join(pDir, 'plan', 'history', `cut-plan-${new Date().toISOString().replace(/[:.]/g, '-')}-before-mic.json`)); }

  // 2-3. intake (incremental) + transcribe (from the mic now)
  const ir = await intake(job, {});
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const asset = media.assets.find((a) => path.resolve(a.path) === path.resolve(dest));
  const clips = Object.entries(ir.sync).map(([clip, s]) => ({ clip, status: s.status, audio: s.audio, offsetSec: s.offsetSec, confidence: s.confidence, toNewMic: s.audio === asset?.id }));
  if (!clips.some((c) => c.toNewMic)) {
    return { job, added: path.basename(src), asset: asset?.id, how, setAside, clips, plan: null, cut: null,
      warning: 'The recording did not line up with any camera clip, so nothing was switched. Is it the same take? (It stays in the inbox; remove it from inbox\\' + job + '\\mic if it was a mistake.)' };
  }
  const project2 = await loadProject(job);
  const wasCut = ['done', 'approved', 'stale', 'running'].includes(project2.stages.cut?.status);
  if (project2.stages.transcribe?.status === 'done' || project2.stages.transcribe?.status === 'approved' || Object.keys(oldWords).length) await transcribeJob(job, {});

  // 4. move the plan onto the new transcript
  let planStats = null;
  if (plan) {
    const newWords = {};
    for (const id of media.rawOrder) { const w = await readJSON(path.join(pDir, 'analysis', 'words', `${id}.json`)); if (w) newWords[id] = w.words; }
    planStats = remapPlan(plan, oldWords, newWords);
    plan.remapped = { at: new Date().toISOString(), to: asset.id, ...planStats };
    plan.lastEdit = `switched the voice to the external mic (${path.basename(src)})`;
    await writeJSON(planFile, plan);
    for (const w of planStats.warnings) log(`  ⚠ ${w}`);
    log(`  plan moved onto the mic transcript: ${planStats.matched}% of words matched, ${planStats.approx} edge(s) placed by time`);
  }

  // 5. refresh detection (mic health, bursts) without replacing the plan, then re-render + verify
  let cut = null;
  if (plan && wasCut) {
    await cutSuggest(job, { replan: false });
    cut = await cutApply(job, { verify, note: plan.lastEdit });
  }
  return { job, added: path.basename(src), asset: asset.id, how, setAside, clips, plan: planStats, cut: cut ? { segments: cut.segments, keptSec: cut.keptSec, verify: cut.verify, checks: cut.checks.length } : null };
}
void fs;
