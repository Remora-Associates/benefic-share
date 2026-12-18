// M3 Rough cut.
//   benefic cut <job> --suggest   detectors + mic health + A/V sync check -> plan/cut-candidates.md + draft plan/cut-plan.json
//   benefic cut <job> --dry       plan -> edges snapped to the audio -> cut-review.md (read it before rendering)
//   benefic cut <job>             + render conform/cut.mp4 (frame-exact, 8 ms fades, camera-audio patches),
//                                   timeline.json (V1/A1), retimed words, jump-cut sizes, verify by re-transcribing
//
// The plan (plan/cut-plan.json) is written by Claude, anchored to WORD INDEXES of analysis/words/<clip>.json:
//   { "settings": { "maxPause": 0.5, "preAir": 0.08, "postAir": 0.12 },
//     "segments": [ { "clip": "raw01-c0001", "words": [12, 40], "drop": [15, [20, 21]], "why": "last clean take of the intro" } ],
//     "cuts":     [ { "clip": "raw01-c0001", "words": [0, 11], "why": "earlier takes of the intro" } ],
//     "audio":    [ { "clip": "raw01-c0001", "from": 61.2, "to": 63.0, "use": "camera" } ] }
// Segments play in the order listed (a pickup is just a segment from a later clip placed earlier).
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { FFMPEG, BeneficError, log, runOk, run, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime, pool } from './util.mjs';
import { projectDir, inboxDir, loadProject, saveProject } from './project.mjs';
import { detect, autoPlan, norm, FILLERS, lcs } from './detect.mjs';
import { loadClipAudio, uncoveredBursts, micHealth, avSyncCheck, readWav16, writeWav16 } from './speech.mjs';
import { whisperx, loadVocab } from './stt.mjs';
import { pickEncoder, sdrVf } from './visuals.mjs';
import { wantsReframe, reframeCut, reframeSize, reframeVf, targetAspect } from './reframe.mjs';
import { resolveTransitions, windowReframe, renderWindow, spliceWindows } from './transitions.mjs';
import { faceScan, eyeSheet, closedFrames, lookWindows, blinkSafeEdge, eqPowerIn, joinMeasure, subParts, transcribeParts, restartFlags, vadIslands, scriptUnits, findTakes, pickTake } from './precision.mjs';
import { faceTakes, detectGroups, swapInPlan, takeWhy, takesMd, TAKE_RULES } from './takes.mjs';

// M15: xfadeMs = equal-power crossfade centred on every join (real audio handles, length unchanged; fadeMs stays the fade at
// the very start/end); levelMatch = per-take speech level matched to the median (±3 dB); blinkSafe = edges slid off closed
// eyes; restartCheck = verify transcribes every pause-split part on its own (hidden restarts).
const DEFAULTS = { maxPause: 0.5, preAir: 0.08, postAir: 0.12, cutBursts: true, backup: 'auto', fadeMs: 8, xfadeMs: 35, levelMatch: true, blinkSafe: true, restartCheck: true, faceTakes: true };
const r3 = (x) => Math.round(x * 1000) / 1000;
const Ln = (n) => `L${String(n + 1).padStart(3, '0')}`;
const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

// ---------- shared loading ----------

async function loadJob(job, { needAudio = true } = {}) {
  const pDir = projectDir(job);
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  if (!media) throw new BeneficError(`"${job}" hasn't been through intake yet`, `Run: benefic intake ${job}`);
  const project = await loadProject(job);
  if (!['done', 'approved'].includes(project.stages.transcribe?.status)) throw new BeneficError(`"${job}" isn't transcribed yet`, `Run: benefic transcribe ${job}`);
  const sync = await readJSON(path.join(pDir, 'analysis', 'sync.json')) || { clips: {} };
  const byId = new Map(media.assets.map((a) => [a.id, a]));
  const clips = new Map();
  for (const id of media.rawOrder) {
    const c = byId.get(id);
    const w = await readJSON(path.join(pDir, 'analysis', 'words', `${id}.json`));
    if (!w) continue;
    const v = c.probe.video || {};
    // BE1 low: r_frame_rate can read 1000 / 90000 on phone (VFR) files: above 120 use the average rate, else 30
    const fps = v.fps?.value > 0 && v.fps.value <= 120 ? v.fps : v.avgFps?.value > 0 && v.avgFps.value <= 120 ? v.avgFps : { num: 30, den: 1, value: 30, str: '30/1' };
    const astart = c.probe.audio?.[0]?.startTime ?? 0;
    const voff = (v.startTime ?? 0) - astart;   // picture start on the audio clock (clip time 0 = first audio sample)
    clips.set(id, { id, asset: c, words: w.words, fps, voff, ca: needAudio ? await loadClipAudio(pDir, c, byId, sync.clips) : null, language: w.language });
  }
  if (!clips.size) throw new BeneficError(`No transcribed clips in "${job}"`, `Run: benefic transcribe ${job}`);
  return { pDir, media, sync, byId, clips, project };
}

// ---------- suggest ----------

export async function cutSuggest(job, { replan = false, script = null, islands = true, faceTakesOn = true } = {}) {
  const t0 = Date.now();
  const J = await loadJob(job);
  log(`▶ Cut suggest "${job}": ${J.clips.size} clip(s)`);
  const planDir = await ensureDir(path.join(J.pDir, 'plan'));
  const det = {}, md = [`# Cut candidates: ${job}`, '',
    'Every line of the transcript, numbered, with what the detectors think. `DROP` lines are left out of the draft plan; everything else is kept.',
    'Word numbers (#) are the indexes in `analysis/words/<clip>.json`. Edit `plan/cut-plan.json`, then run `benefic cut ' + job + ' --dry`.', ''];
  const plan = { job, created: new Date().toISOString(), settings: { ...DEFAULTS }, segments: [], cuts: [], audio: [] };
  // M15: a script (inbox/<job>/script.txt or --script) → every attempt at every line, found by Smith-Waterman alignment
  const scriptFile = script || ['script.txt', 'script.md'].map((n) => path.join(inboxDir(job), n)).find((f) => exists(f));
  const units = scriptFile && exists(scriptFile) ? scriptUnits(await fsp.readFile(scriptFile, 'utf8')) : null;
  const takes = [];
  // M26: face-scored take choice: retakes of one line scored on the eyes / face inside their words (engine/lib/takes.mjs)
  const oldPlan = await readJSON(path.join(planDir, 'cut-plan.json'));
  const vfOf = (id) => ROT_VF[rotOf(oldPlan || {}, id)] || '';
  const doFace = faceTakesOn && oldPlan?.settings?.faceTakes !== false;
  const faceGroups = [];
  for (const C of J.clips.values()) {
    if (!C.ca) { md.push(`## ${C.id}`, '', '_No audio: nothing to cut on._', ''); continue; }
    const d = detect(C.words);
    const bursts = uncoveredBursts(C.ca, C.words);
    const health = await micHealth(C.ca);
    const av = await avSyncCheck(C.ca);
    det[C.id] = { lines: d.lines.map(({ toks, ...l }) => l), inline: d.inline, bursts, health, avSync: av, audio: { kind: C.ca.kind, primary: C.ca.primary, thrDb: +C.ca.thr.toFixed(1), floorDb: +C.ca.floor.toFixed(1), coverage: +C.ca.coverage.toFixed(3) } };
    const ap = autoPlan(C.id, C.words, d);
    plan.segments.push(...ap.segments); plan.cuts.push(...ap.cuts);
    if (!units && doFace) faceGroups.push(...detectGroups(C.id, C.words, d).map((g) => ({ ...g, words: C.words })));
    if (units) for (const u of findTakes(units, C.words)) for (const a of u.attempts) takes.push({ unit: u, clip: C.id, ...a });
    // M15: silero-vad speech islands the transcript has no words for, each transcribed on its own (missed restarts, mutters)
    let missed = [];
    if (islands) {
      try {
        const v = await vadIslands(C.ca.primaryWav, path.join(J.pDir, 'analysis', 'vad', `${C.ca.primary}.json`));
        const m = C.ca.map, toClip = (t) => (t - m.a) / m.b;
        const cand = v.raw.map((x) => ({ a: toClip(x.a), b: toClip(x.b) })).filter((x) => x.a >= 0 && x.b <= C.asset.probe.duration && x.b - x.a >= 0.2)
          .filter((x) => { let cov = 0; for (const w of C.words) cov += Math.max(0, Math.min(w.end, x.b) - Math.max(w.start, x.a)); return cov / (x.b - x.a) < 0.25; });
        if (cand.length) {
          const tx = await transcribeParts(C.ca.primaryWav, cand.map((x) => [m.a + m.b * (x.a - 0.15), m.a + m.b * (x.b + 0.15)]), path.join(J.pDir, 'analysis', 'vad', `${C.id}.missed.json`), { language: C.language });
          missed = cand.map((x, k) => ({ start: r3(x.a), end: r3(x.b), text: tx[k].text })).filter((x) => x.text.trim());
        }
        det[C.id].vad = { islands: v.islands.length, speechSec: r3(v.islands.reduce((s2, x) => s2 + x.b - x.a, 0)), missed };
      } catch (e) { log(`  (speech islands skipped for ${C.id}: ${e.message})`); }
    }

    md.push(`## ${C.id}  ·  ${fmtTime(C.asset.probe.duration)}  ·  audio: ${C.ca.kind === 'mic' ? `external mic (${C.ca.primary})` : 'camera mic'}`, '');
    if (C.ca.kind === 'mic') {
      md.push(`**Mic health (L3):** ${health.length ? '' : 'no dropouts, clipping or gaps found.'}`);
      for (const e of health) md.push(`- ${e.kind} ${mmss(e.start)}-${mmss(e.end)}${e.hits ? ` (${e.hits} clipped spots)` : ''}: ${e.kind === 'mic-silent' ? 'mic heard nothing while the camera heard voice (off-mic muttering or a dropout); camera audio stands in only if a kept word is here' : 'camera audio will stand in here (`settings.backup: "auto"`)'}`);
      md.push(`**A/V sync check:** ${av?.windows ? `mic vs picture ${av.medianMs} ms median, worst ${av.maxMs} ms over ${av.windows} windows${Math.abs(av.maxMs) > 20 ? '  ⚠ over 20 ms: check sync' : '  ✔'}` : 'not enough speech to measure'}`, '');
    }
    md.push('```');
    const inl = new Map(); for (const x of d.inline) { const l = d.lines.find((L) => x.i >= L.a && x.i <= L.b); if (l) (inl.get(l.n) || inl.set(l.n, []).get(l.n)).push(x); }
    for (const L of d.lines) {
      const f = L.flag;
      const tag = f ? `DROP ${f.drop}${f.kept != null ? `→${Ln(f.kept)}` : ''}` : 'keep';
      md.push(`${Ln(L.n)} #${L.a}-${L.b}`.padEnd(18) + ` ${mmss(L.start)}  ${tag.padEnd(20)} ${L.text}`);
      for (const x of inl.get(L.n) || []) md.push(`${''.padEnd(26)}${x.note ? 'note' : 'drop'} #${x.i}${x.j !== x.i ? `-${x.j}` : ''} ${x.why}`);
      const bs = bursts.filter((b) => b.after >= L.a && b.after <= L.b);
      for (const x of missed.filter((q) => q.start >= L.start - 0.05 && q.start < (d.lines[d.lines.indexOf(L) + 1]?.start ?? Infinity))) md.push(`${''.padEnd(26)}note ${mmss(x.start)}-${mmss(x.end)}: speech the transcript missed, heard on its own as "${x.text}" (a restart or mutter: check the keep around it)`);
      for (const after of [...new Set(bs.map((b) => b.after))]) {
        const g = bs.filter((b) => b.after === after);
        md.push(`${''.padEnd(26)}note after #${after}: ${g.length > 1 ? `${g.length} bursts of ` : ''}uncovered voiced sound ${mmss(g[0].start)}-${mmss(g[g.length - 1].end)} (hidden false start, "um", or muttering?)`);
      }
    }
    md.push('```', '');
  }
  if (units) {
    // the plan follows the script: per unit, the last clean full take (ghost takes.py + Benefic's "last clean take wins")
    md.push(`## Script takes (${path.basename(scriptFile)}: ${units.length} lines)`, '', 'Every attempt at every script line, found by alignment (FULL = all words, in order). The draft plan keeps the marked take.', '', '```');
    const segs = [];
    const order = (a, b) => (a.clip === b.clip ? a.start - b.start : [...J.clips.keys()].indexOf(a.clip) - [...J.clips.keys()].indexOf(b.clip));
    const unitFace = new Map();
    if (doFace) {   // M26: units with 2+ clean full takes: the face decides (a blink in the words loses)
      for (const u of units) {
        const at = takes.filter((t) => t.unit.id === u.id).sort(order);
        const cl = at.filter((a) => a.full && a.extra.length <= Math.max(2, Math.round(0.15 * u.toks.length))).slice(-(TAKE_RULES.maxAlts + 1));
        if (cl.length > 1) unitFace.set(u.id, { key: `script ${u.id}`, cands: cl.map((a) => ({ clip: a.clip, w0: a.w0, w1: a.w1, start: a.start, end: a.end, label: `${a.clip} #${a.w0}-${a.w1}`, att: a })) });
      }
      if (unitFace.size) await faceTakes(J.pDir, J.clips, [...unitFace.values()], vfOf);
    }
    for (const u of units) {
      const at = takes.filter((t) => t.unit.id === u.id).sort(order);
      let pick = pickTake({ ...u, attempts: at });
      const fg = unitFace.get(u.id);
      if (fg?.scored && pick) { pick = { ...fg.chosen.att, reason: `${fg.changed ? 'face-scored clean take' : pick.reason}; ${takeWhy(fg)}` }; faceGroups.push(fg); }
      md.push(`[${u.id}] ${u.text}`);
      for (const t of at) md.push(`   ${t === at.find((x) => pick && x.clip === pick.clip && x.w0 === pick.w0) ? '→' : ' '} ${t.clip} #${t.w0}-${t.w1} ${mmss(t.start)} ${t.full ? 'FULL' : 'part'} ${Math.round(t.cov * 100)}%${t.extra.length ? ` +${t.extra.length} extra (${t.extra.slice(0, 6).join(' ')})` : ''}${t.missing.length ? ` -${t.missing.length} missing` : ''} | ${t.said.slice(0, 110)}`);
      if (!at.length) md.push('     NOT FOUND in the recording');
      if (pick) segs.push({ clip: pick.clip, words: [pick.w0, pick.w1], why: `script ${u.id}: ${pick.reason}` });
    }
    md.push('```', '');
    // neighbouring units taken from one continuous stretch become one segment
    plan.segments = [];
    for (const sg of segs) { const l = plan.segments[plan.segments.length - 1]; if (l && l.clip === sg.clip && sg.words[0] >= l.words[1] && sg.words[0] - l.words[1] <= 2) { l.words[1] = sg.words[1]; l.why += ` + ${sg.why}`; } else plan.segments.push(sg); }
    plan.script = path.basename(scriptFile);
    for (const C of J.clips.values()) if (det[C.id]) det[C.id].script = { units: units.length, found: units.filter((u) => takes.some((t) => t.unit.id === u.id && t.clip === C.id)).length };
  } else if (faceGroups.length) {
    // M26: no script: the kept line (last clean take) against earlier complete takes of the same line, scored on the face
    log(`  face-scored takes: ${faceGroups.length} line(s) with retakes…`);
    await faceTakes(J.pDir, J.clips, faceGroups, vfOf);
    for (const g of faceGroups.filter((x) => x.scored)) {
      if (g.changed) swapInPlan(plan, g, g.words);
      else { const K = g.cands[g.cands.length - 1], s = plan.segments.find((x) => x.clip === K.clip && x.words[0] <= K.w0 && K.w1 <= x.words[1]); if (s && !/face:/.test(s.why)) s.why += `; ${g.key} ${takeWhy(g)}`; }
    }
  }
  if (faceGroups.some((g) => g.scored)) {
    const sc = faceGroups.filter((g) => g.scored);
    plan.takes = sc.map((g) => ({ line: g.key, chosen: g.chosen.label, changed: g.changed, why: takeWhy(g), cands: g.cands.map((c) => ({ label: c.label, clip: c.clip, words: [c.w0, c.w1], score: c.face.score, clean: c.face.clean, faceShare: c.face.faceShare, angle: c.face.angle, blinks: c.face.blinks.length, reason: c.face.reason })) }));
    md.push(`## Face-scored takes (M26): ${sc.length} line(s), ${sc.filter((g) => g.changed).length} changed`, '', 'Each retake of a line scored on its face over its own words (blink in the words, face found, on the lens). A take with a blink loses to a clean one even when it is not the last; otherwise the last clean take wins. The scores are in plan/cut-plan.json "takes"; set settings.faceTakes false (or --no-face-takes) to turn it off.', '', '```', ...takesMd(sc), '```', '');
  }
  await writeJSON(path.join(J.pDir, 'analysis', 'cut-detect.json'), det);
  await writeFileAtomic(path.join(planDir, 'cut-candidates.md'), md.join('\n') + '\n');
  const planFile = path.join(planDir, 'cut-plan.json');
  const wrote = replan || !exists(planFile) ? planFile : path.join(planDir, 'cut-plan.auto.json');
  await writeJSON(wrote, plan);
  J.project.stages.cut = { status: 'running', at: new Date().toISOString(), note: 'plan drafted: review cut-candidates.md' };
  await saveProject(J.project);
  const n = Object.values(det).reduce((a, d) => ({ lines: a.lines + d.lines.length, drops: a.drops + d.lines.filter((l) => l.flag).length, inline: a.inline + d.inline.filter((x) => !x.note).length, health: a.health + d.health.filter((e) => e.kind !== 'mic-silent').length, micSilent: a.micSilent + d.health.filter((e) => e.kind === 'mic-silent').length }), { lines: 0, drops: 0, inline: 0, health: 0, micSilent: 0 });
  log(`✔ ${n.lines} lines, ${n.drops} dropped (retakes/asides), ${n.inline} in-line drops, ${n.health} mic problem(s) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { job, ...n, candidates: path.join(planDir, 'cut-candidates.md'), plan: wrote, planIsNew: wrote === planFile, detect: det };
}

// ---------- resolve: plan -> frame-exact segments ----------

function edgeTools(C) {
  const { ca, words } = C;
  const dur = C.asset.probe.duration;
  // How far an edge may follow the sound past the transcript's own word edge: words the aligner squeezed
  // (under 45 ms) get more room, because their real sound runs well past the timing.
  const reach = (w, normal, squeezed) => (w.end - w.start < 0.045 ? squeezed : normal);
  const onsetOf = (w, lo) => {
    let k = Math.floor(w.start * 100);
    if (ca.loud(k)) { for (let g = 0, m = reach(w, 15, 30); g < m && ca.loud(k - 1) && (k - 1) / 100 > lo; g++) k--; return Math.max(lo, k / 100); }
    for (let g = 0; g < 20; g++) if (ca.loud(k + g) && ca.loud(k + g + 1) && (k + g) / 100 < w.end) return (k + g) / 100;
    return w.start;
  };
  const offsetOf = (w, hi) => {
    let k = Math.ceil(w.end * 100) - 1;
    if (ca.loud(k)) { for (let g = 0, m = reach(w, 25, 50); g < m && ca.loud(k + 1) && (k + 2) / 100 < hi; g++) k++; return Math.min(hi, (k + 1) / 100); }
    for (let g = 0; g < 20; g++) if (ca.loud(k - g) && ca.loud(k - g - 1) && (k - g + 1) / 100 > w.start) return (k - g + 1) / 100;
    return w.end;
  };
  const trough = (x, y) => {
    if (y <= x) return y;
    let best = Infinity, bt = (x + y) / 2;
    for (let k = Math.ceil(x * 100); k <= Math.floor(y * 100); k++) if (ca.db[k] < best) { best = ca.db[k]; bt = k / 100 + 0.005; }
    return Math.min(y, Math.max(x, bt));
  };
  const fr = (t) => C.voff + t / C.fps.value;            // frame index -> clip time... (inverse below)
  const tOf = (f) => C.voff + f / C.fps.value;
  const fOf = (t) => Math.round((t - C.voff) * C.fps.value);
  void fr;
  return {
    start(i, s) {
      const w = words[i], prev = words[i - 1];
      const lo0 = prev ? prev.end : 0;
      const on = onsetOf(w, lo0);
      const lo = prev ? Math.min(on, Math.max(lo0, offsetOf(prev, w.start))) : 0;
      let t = on - s.preAir, note = null;
      if (t < lo + 0.01) { t = prev ? trough(lo, on) : Math.max(0, t); if (prev && on - lo < 0.03) note = `no pause between "${prev.text}" and "${w.text}" at ${mmss(on)}: the cut is inside connected speech, listen there`; }
      let f = fOf(t);
      if (tOf(f) > on) f = Math.floor((on - C.voff) * C.fps.value);
      if (tOf(f) < lo - 1e-6 && tOf(f + 1) <= on) f++;
      return { f: Math.max(0, f), note, onset: on };
    },
    end(j, s) {
      const w = words[j], next = words[j + 1];
      const hi0 = next ? next.start : dur;
      const off = offsetOf(w, hi0);
      const hi = next ? Math.max(off, Math.min(hi0, onsetOf(next, w.end))) : dur;
      let t = off + s.postAir, note = null;
      if (t > hi - 0.01) { t = next ? trough(off, hi) : Math.min(dur, t); if (next && hi - off < 0.03) note = `no pause between "${w.text}" and "${next.text}" at ${mmss(off)}: the cut is inside connected speech, listen there`; }
      let f = fOf(t);
      if (tOf(f) < off) f = Math.ceil((off - C.voff) * C.fps.value);
      if (tOf(f) > hi + 1e-6 && tOf(f - 1) >= off) f--;
      return { f: Math.min(Math.floor((dur - C.voff) * C.fps.value), f), note, offset: off };
    },
    tOf,
  };
}

function resolvePlan(plan, J, det) {
  const s = { ...DEFAULTS, ...(plan.settings || {}) };
  const out = [], checks = [];
  const tools = new Map();
  (plan.segments || []).forEach((seg, si) => {
    const C = J.clips.get(seg.clip);
    if (!C) throw new BeneficError(`Plan segment ${si + 1}: unknown clip "${seg.clip}"`, `Clips in this job: ${[...J.clips.keys()].join(', ')}`);
    if (!C.ca) throw new BeneficError(`Plan segment ${si + 1}: clip ${seg.clip} has no audio to cut on`, 'Remove it from the plan.');
    // Exact edges (set by dragging in the Studio, or by hand): "in"/"out" in source seconds, only frame-snapped.
    // The words are whatever falls inside; no pause splitting.
    if (seg.in != null && seg.out != null) {
      const fa = Math.max(0, Math.round((Number(seg.in) - C.voff) * C.fps.value)), fb = Math.min(Math.floor((C.asset.probe.duration - C.voff) * C.fps.value), Math.round((Number(seg.out) - C.voff) * C.fps.value));
      if (!(fb > fa)) { checks.push(`segment ${si + 1}: in/out ${seg.in}-${seg.out} is empty and was left out`); return; }
      const t0 = C.voff + fa / C.fps.value, t1 = C.voff + fb / C.fps.value;
      const ws = C.words.filter((w) => (w.start + w.end) / 2 >= t0 && (w.start + w.end) / 2 < t1).map((w) => w.i);
      out.push({ clip: C.id, fa, fb, words: ws.length ? ws : [], why: seg.why || '', seg: si, exact: true });
      return;
    }
    const [a, b] = seg.words || [];
    if (!(Number.isInteger(a) && Number.isInteger(b) && a <= b && a >= 0 && b < C.words.length)) throw new BeneficError(`Plan segment ${si + 1}: "words" must be [first, last] word indexes within 0-${C.words.length - 1}`, 'Fix plan/cut-plan.json (indexes are the # numbers in cut-candidates.md).');
    if (!tools.has(C.id)) tools.set(C.id, edgeTools(C));
    const T = tools.get(C.id);
    const drop = new Set();
    for (const d of seg.drop || []) { if (Array.isArray(d)) for (let i = d[0]; i <= d[1]; i++) drop.add(i); else drop.add(d); }
    const bursts = s.cutBursts ? (det?.[C.id]?.bursts || []) : [];
    const keep = []; for (let i = a; i <= b; i++) if (!drop.has(i)) keep.push(i);
    if (!keep.length) { checks.push(`segment ${si + 1} keeps no words and was left out`); return; }
    // M30: held pauses "holds": [[i, seconds, "label"]]: the pause after word i is left at that length (never shortened by
    // maxPause, no breath cut inside it): a chapter card sits on it (the label is its title)
    const holds = new Map();
    for (const h of seg.holds || []) {
      const [hi, hs, label] = Array.isArray(h) ? h : [h.word, h.seconds, h.label];
      if (!keep.includes(hi) || !keep.includes(hi + 1)) throw new BeneficError(`Plan segment ${si + 1}: hold after word #${hi} needs #${hi} and #${hi + 1} both kept in the segment`, 'A hold is the pause between two kept words of the same segment.');
      if (!(hs >= 0.3 && hs <= 4)) throw new BeneficError(`Plan segment ${si + 1}: hold after #${hi} is ${hs} s`, 'Hold a pause for 0.3-4 s (a chapter card: about 1.7).');
      holds.set(hi, { i: hi, s: +hs, label: label || null, natural: +(C.words[hi + 1].start - C.words[hi].end).toFixed(3) });
    }
    const runs = []; let cur = [keep[0]];
    for (let q = 1; q < keep.length; q++) {
      const p = keep[q - 1], i = keep[q];
      const gap = C.words[i].start - C.words[p].end;
      const burst = bursts.some((x) => x.after === p && gap > 0.25);
      if (holds.has(p) && i === p + 1) {   // the held pause: kept whole when it is at most 0.3 s over the hold (no jump cut for a tiny trim), else cut to the hold
        if (gap <= holds.get(p).s + 0.3) { holds.get(p).whole = true; cur.push(i); } else { runs.push(cur); cur = [i]; }
        continue;
      }
      if (i !== p + 1 || gap > s.maxPause || burst) { runs.push(cur); cur = [i]; } else cur.push(i);
    }
    runs.push(cur);
    for (const r of runs) {
      const hd = holds.get(r[r.length - 1]) || null;
      for (const x of r) { const w = holds.get(x); if (w?.whole) { w.kept = w.natural; if (w.natural < w.s - 0.05) checks.push(`hold after "${C.words[w.i].text}" (#${w.i}): the natural pause is only ${w.natural.toFixed(2)} s, so it is held at that, not ${w.s} s`); } }
      // a held pause is measured word to word (what the viewer hears as silence): aim the edge so the transcript gap = the hold
      let holdAir = null;
      if (hd) { const off0 = T.end(hd.i, s).offset, on1 = T.start(hd.i + 1, s).onset; holdAir = Math.max(s.postAir, hd.s - s.preAir - Math.max(0, off0 - C.words[hd.i].end) - Math.max(0, C.words[hd.i + 1].start - on1)); }
      const st = T.start(r[0], s), en = T.end(r[r.length - 1], hd ? { ...s, postAir: holdAir } : s);
      if (hd) hd.kept = hd.s;
      if (st.note) checks.push(st.note); if (en.note) checks.push(en.note);
      if (en.f <= st.f) { checks.push(`segment ${si + 1}: words #${r[0]}-${r[r.length - 1]} came out shorter than a frame and were left out`); continue; }
      const last = out[out.length - 1];
      const hs = [...r.map((x) => holds.get(x)).filter((w) => w?.whole), ...(hd ? [hd] : [])];
      if (last && last.clip === C.id && st.f <= last.fb && st.f >= last.fa) { last.fb = Math.max(last.fb, en.f); last.words.push(...r); last.why = last.why || seg.why; if (hs.length) (last.holds = last.holds || []).push(...hs); continue; }
      out.push({ clip: C.id, fa: st.f, fb: en.f, words: [...r], why: seg.why || '', seg: si, ...(hs.length ? { holds: hs } : {}) });
    }
  });
  for (const o of out) { const C = J.clips.get(o.clip); o.srcIn = r3(C.voff + o.fa / C.fps.value); o.srcOut = r3(C.voff + o.fb / C.fps.value); }
  return { segments: out, checks, settings: s };
}

// Words that sit inside each kept segment (by midpoint), in output order.
function keptWords(R, J) {
  const list = [];
  for (const o of R.segments) {
    const C = J.clips.get(o.clip);
    for (const i of o.words) list.push({ seg: o, clip: o.clip, i, w: C.words[i] });
  }
  return list;
}

function reviewChecks(R, J, det) {
  const checks = [...R.checks];
  R.edgeRefs = new Map();   // CHECK text -> the edge word, so verify can confirm it was heard intact
  const edgeCheck = (clip, i, msg) => { checks.push(msg); R.edgeRefs.set(msg, `${clip}#${i}`); };
  // an edge cutting through a word that isn't kept
  for (const o of R.segments) {
    const C = J.clips.get(o.clip), kept = new Set(o.words);
    for (const w of C.words) {
      if (kept.has(w.i)) continue;
      if (w.start < o.srcIn - 0.03 && w.end > o.srcIn + 0.06) checks.push(`the start at ${mmss(o.srcIn)} cuts into "${w.text}" (${mmss(w.start)}-${mmss(w.end)}): listen there`);
      if (w.start < o.srcOut - 0.06 && w.end > o.srcOut + 0.03) checks.push(`the end at ${mmss(o.srcOut)} cuts into "${w.text}" (${mmss(w.start)}-${mmss(w.end)}): listen there`);
      if (w.start >= o.srcIn && w.end <= o.srcOut && !FILLERS.has(norm(w.text))) checks.push(`"${w.text}" (#${w.i}, ${mmss(w.start)}) is inside a kept stretch but not in the plan's words: it will be heard`);
    }
  }
  // edges on word timings the aligner squeezed (several tiny words) or wasn't sure about: the edge may cut speech
  for (const o of R.segments) {
    const C = J.clips.get(o.clip);
    if (o.exact || !o.words.length) continue;   // edges a person placed by hand
    for (const [i, side] of [[o.words[0], 'start'], [o.words[o.words.length - 1], 'end']]) {
      const near = [i - 1, i, i + 1].map((k) => C.words[k]).filter(Boolean);
      const sq = (w) => w.end - w.start < 0.045, edge = C.words[i];
      const squeezed = near.filter(sq).length, unsure = near.filter((w) => w.p != null && w.p < 0.3).length;
      if (sq(edge) || squeezed >= 2 || (squeezed >= 1 && unsure >= 1)) edgeCheck(o.clip, i, `the ${side} at ${mmss(side === 'start' ? o.srcIn : o.srcOut)} sits on unreliable word timings ("${near.map((w) => w.text).join(' ')}": ${squeezed} squeezed, ${unsure} unsure): listen, the edge may cut speech`);
    }
  }
  const kw = keptWords(R, J);
  // fillers kept
  for (const k of kw) if (FILLERS.has(norm(k.w.text))) checks.push(`filler kept: "${k.w.text}" (${k.clip} #${k.i}, ${mmss(k.w.start)})`);
  // retakes left in: the same 4 words twice, or two kept lines opening with the same 5 words
  const toks = kw.map((k) => ({ t: norm(k.w.text), k })).filter((x) => x.t && !FILLERS.has(x.t));
  for (const [p, i, n] of repeats(toks.map((x) => x.t))) checks.push(`kept twice: "${toks.slice(i, i + n).map((x) => x.k.w.text).join(' ')}" at ${toks[p].k.clip} #${toks[p].k.i} and #${toks[i].k.i} (a retake left in?)`);
  // uncovered sounds inside kept stretches, mic health patches
  for (const o of R.segments) {
    const d = det?.[o.clip]; if (!d) continue;
    for (const b of d.bursts || []) if (b.start >= o.srcIn && b.end <= o.srcOut) checks.push(`uncovered voiced sound kept at ${mmss(b.start)}-${mmss(b.end)} (${o.clip}): a hidden "um" or false start? listen there`);
  }
  return [...new Set(checks)];
}

/** Phrases of 4+ words said twice: [firstIndex, laterIndex, length], merged so one repeat = one entry. */
function repeats(toks, n0 = 4) {
  const seen = new Map(), out = [];
  for (let i = 0; i + n0 <= toks.length; i++) {
    const key = toks.slice(i, i + n0).join(' ');
    const p = seen.get(key);
    if (p == null) { seen.set(key, i); continue; }
    if (i - p < n0) continue;
    const last = out[out.length - 1];
    if (last && i - last[1] === last[2] - n0 + 1 && p - last[0] === i - last[1]) { last[2]++; continue; }
    out.push([p, i, n0]);
  }
  return out;
}

function removedReason(clipId, a, b, J, plan, det) {
  const C = J.clips.get(clipId);
  const ws = C.words.filter((w) => (w.start + w.end) / 2 >= a && (w.start + w.end) / 2 < b);
  if (!ws.length) return { why: 'pause', ws };
  const why = new Set();
  for (const c of plan.cuts || []) if (c.clip === clipId && ws.some((w) => w.i >= c.words[0] && w.i <= c.words[1])) why.add(c.why);
  const d = det?.[clipId];
  if (d) {
    for (const L of d.lines) if (L.flag && ws.some((w) => w.i >= L.a && w.i <= L.b)) why.add(L.flag.why);
    for (const x of d.inline) if (!x.note && ws.some((w) => w.i >= x.i && w.i <= x.j)) why.add(x.why);
  }
  return { why: why.size ? [...why].join('; ') : 'removed in the plan', ws };
}

function reviewMd(job, R, J, plan, det, checks) {
  const md = [`# Cut review: ${job}`, '',
    'Read every KEPT TEXT the way the viewer will hear it: a line said twice is a retake left in, a sentence missing its start is a keep that starts late.',
    `Edges: moved into real pauses (quiet = under the room noise + 14 dB), ${R.settings.preAir}s of air before a word, ${R.settings.postAir}s after, then onto a frame edge. Pauses over ${R.settings.maxPause}s inside a keep are cut out.`, ''];
  let total = 0, prevClipEnd = new Map();
  R.segments.forEach((o, k) => {
    const C = J.clips.get(o.clip);
    const gapFrom = prevClipEnd.get(o.clip) ?? Math.max(0, o.srcIn - 3);
    if (o.srcIn - gapFrom > 0.02) {
      const { why, ws } = removedReason(o.clip, gapFrom, o.srcIn, J, plan, det);
      md.push(`cut  ${mmss(gapFrom)}-${mmss(o.srcIn)}  ${why}${ws.length ? `: "${ws.map((w) => w.text).join(' ')}"` : ''}`);
    }
    const len = (o.fb - o.fa) / C.fps.value; total += len;
    md.push(`KEEP ${mmss(o.srcIn)}-${mmss(o.srcOut)}  [${String(k + 1).padStart(3, '0')} ${o.clip} ${o.words.length ? `#${o.words[0]}-${o.words[o.words.length - 1]}` : 'no words'}${o.exact ? ', exact' : ''}]  ${o.words.map((i) => C.words[i].text).join(' ')}`);
    prevClipEnd.set(o.clip, Math.max(prevClipEnd.get(o.clip) || 0, o.srcOut));
  });
  md.push('', 'KEPT TEXT: ' + keptWords(R, J).map((k) => k.w.text).join(' '), '');
  if (R.blink) md.push(`Blink-safe edges (M15): ${R.blink.closedBefore} of ${R.blink.edges} edges opened or closed on closed eyes; ${R.blink.moved.length} slid off (${R.blink.moved.map((m) => `#${m.seg} ${m.side} ${m.frames > 0 ? '+' : ''}${m.frames}f`).join(', ') || 'none'}), ${R.blink.stuck.length} had no quiet room to move${R.blink.stuck.length ? ` (${R.blink.stuck.map((m) => `#${m.seg} ${m.side} ${mmss(m.at)}`).join(', ')}: a punch-in or B-roll there hides it)` : ''}. The detector catches clear blinks, not every lowered lid: **look at ${(R.eyeSheets || []).join(', ') || 'the edge eyes sheet'}** (the eyes at every segment's first and last frame) and move an edge with "in"/"out" if it opens or closes on shut eyes.`, '');
  if (plan.takes?.length) md.push(`Face-scored takes (M26): ${plan.takes.length} line(s) with retakes scored on the face inside their words, ${plan.takes.filter((t) => t.changed).length} changed: ${plan.takes.map((t) => `${t.line} → ${t.chosen} (${t.cands.map((c) => `${c.label} ${c.score}${c.clean ? '' : ' x'}`).join(', ')})`).join('; ')}.`, '');
  for (const c of checks) md.push('CHECK ' + c);
  const rawTotal = [...J.clips.values()].reduce((a, C) => a + C.asset.probe.duration, 0);
  md.push('', `Total kept: ${mmss(total)} of ${mmss(rawTotal)} raw, ${R.segments.length} segments, ${Math.max(0, R.segments.length - 1)} joins, ${checks.length} CHECK line(s).`);
  return { md: md.join('\n') + '\n', total };
}

// ---------- M15: blink-safe edges, look-away windows ----------

/** Picture frames of a clip in the proxy's own frame numbers (the proxy starts where the clip's picture does). */
const proxyOff = (C) => Math.round(C.voff * C.fps.value);

async function scanForPlan(R, J, plan) {
  const out = new Map();
  for (const C of J.clips.values()) {
    const segs = R.segments.filter((o) => o.clip === C.id);
    if (!segs.length) continue;
    const off = proxyOff(C), sh = (o) => Math.round(avShiftSec(plan, C.id, o.srcIn) * C.fps.value);
    const ranges = segs.map((o) => [o.fa - sh(o) - 8 + off, o.fb - sh(o) + 8 + off]);
    const scan = await faceScan(J.pDir, C, ranges, ROT_VF[rotOf(plan, C.id)] || '').catch((e) => { log(`  (face scan skipped for ${C.id}: ${e.message})`); return null; });
    if (!scan || !Object.values(scan.frames).some((f) => f.face)) continue;
    // closed-eye frames on the CLIP's frame grid
    const closed = new Set([...closedFrames(scan)].map((n) => n - off));
    out.set(C.id, { scan, closed, off, sh });
  }
  return out;
}

/** Slide every edge that opens or closes on a closed-eye frame (≤ 6 frames, only through quiet audio, never into a word). */
function blinkSafeEdges(R, J, faces) {
  const st = { edges: 0, closedBefore: 0, closedAfter: 0, moved: [], stuck: [] };
  R.segments.forEach((o, idx) => {
    const F = faces.get(o.clip); if (!F || o.exact || !o.words.length) return;
    const C = J.clips.get(o.clip), fps = C.fps.value, ca = C.ca, sh = F.sh(o);
    const tOf = (f) => C.voff + f / fps;
    const quiet = (t0, t1) => { for (let k = Math.floor(Math.min(t0, t1) * 100); k < Math.ceil(Math.max(t0, t1) * 100); k++) if (ca.loud(k)) return false; return true; };
    // the picture shown is shifted by the lip-sync fix: closed[] is checked on shown frames
    const closedShown = { has: (n) => F.closed.has(n - sh) };
    const prev = R.segments[idx - 1], next = R.segments[idx + 1];
    const w0 = C.words[o.words[0]], w1 = C.words[o.words[o.words.length - 1]];
    for (const side of ['start', 'end']) {
      st.edges++;
      const f = side === 'start' ? o.fa : o.fb;
      const okMove = (g) => {
        if (side === 'start') {
          if (prev && prev.clip === o.clip && g < prev.fb) return false;
          return g < f ? quiet(tOf(g), tOf(f)) : tOf(g) <= w0.start - 0.03 && quiet(tOf(f), tOf(g));
        }
        if (next && next.clip === o.clip && g > next.fa) return false;
        if (g > Math.floor((C.asset.probe.duration - C.voff) * fps)) return false;
        return g > f ? quiet(tOf(f), tOf(g)) : tOf(g) >= w1.end + 0.06 && quiet(tOf(g), tOf(f));
      };
      const r = blinkSafeEdge(f, side, closedShown, okMove);
      const was = side === 'start' ? [f, f + 1] : [f - 1, f - 2];
      if (was.some((n) => closedShown.has(n))) st.closedBefore++;
      if (r.moved) { if (side === 'start') o.fa = r.f; else o.fb = r.f; st.moved.push({ seg: idx + 1, side, frames: r.moved, at: r3(tOf(f)) }); }
      else if (r.note) { st.closedAfter++; st.stuck.push({ seg: idx + 1, side, at: r3(tOf(f)) }); }
    }
    o.srcIn = r3(C.voff + o.fa / fps); o.srcOut = r3(C.voff + o.fb / fps);
  });
  return st;
}

/** Look-away windows on the OUTPUT clock (after the render set recIn): keep = blink/glance/nod, cover = a real look-away. */
function outputLookWindows(R, J, faces, fps) {
  const all = [];
  for (const o of R.segments) {
    const F = faces.get(o.clip); if (!F) continue;
    const sh = o.shiftF ?? F.sh(o);
    // shown proxy frames of this segment
    const n0 = o.fa - sh + F.off, n1 = o.fb - 1 - sh + F.off;
    for (const w of lookWindows(F.scan, n0, n1, new Set([...F.closed].map((n) => n + F.off)))) {
      const t0 = (o.recIn + (w.n0 - n0)) / fps, t1 = (o.recIn + (w.n1 - n0) + 1) / fps;
      all.push({ t0: r3(t0), t1: r3(t1), verdict: w.verdict, why: w.why, span: w.span, angle: w.angle, eyesOff: w.eyesOff, clip: o.clip });
    }
  }
  return all;
}

// ---------- render ----------

const rotOf = (plan, id) => { const r = Number(plan.clips?.[id]?.rotate || 0); return ((r % 360) + 360) % 360; };
/** Frames the shift pulls in from outside [fa, fb): stop short of a hard picture change (a cut baked into the source).
 *  Returns { shift, hold }: hold = frames the first picture after the baked cut is held at the segment's head (≤ shift + 3). */
async function safeShift(file, C, fa, fb, shF) {
  if (!shF) return { shift: 0, hold: 0 };
  const HEAD = 3;   // also look this many frames into the segment: a baked-in cut right after the in-point flashes too
  const a = shF > 0 ? fa - shF - 1 : fb - 1, cnt = Math.abs(shF) + 2 + (shF > 0 ? HEAD : 0);
  if (a < 0) return { shift: shF > 0 ? Math.min(shF, fa) : shF, hold: 0 };   // at the very start of the file: as far back as there are frames
  const w = 32, h = 18, ch = []; let tot = 0;
  const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', Math.max(0, C.voff + (a - 0.25) / C.fps.value).toFixed(6), '-i', file, '-frames:v', String(cnt), '-an', '-vf', `scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
  const buf = Buffer.concat(ch, tot), n = Math.floor(buf.length / (w * h));
  if (r.code !== 0 || n < 2) return { shift: shF, hold: 0 };
  const d = []; for (let k = 1; k < n; k++) { let x = 0; for (let i = 0; i < w * h; i++) x += Math.abs(buf[k * w * h + i] - buf[(k - 1) * w * h + i]); d.push(x / (w * h)); }
  const base = Math.max(1, Math.min(...d));
  if (shF > 0) {   // frames a+1 .. a+shF+1 = fa-shF .. fa; a hard change into frame j means start at j
    // keep the full shift (lip sync) and HOLD the first frame after the baked cut instead of showing the other side of it
    let start = fa - shF;
    for (let k = 0; k < d.length; k++) { const j = a + 1 + k; if (j > fa - shF && j <= fa + HEAD && d[k] > 8 && d[k] > 3 * base) start = j; }
    return { shift: shF, hold: Math.min(fb - fa - 1, start - (fa - shF)) };
  }
  let end = fb - shF;   // shF < 0: the picture runs on past fb by |shF| frames
  for (let k = 0; k < d.length; k++) { const j = a + 1 + k; if (j > fb - 1 && j < end && d[k] > 8 && d[k] > 3 * base) { end = j; break; } }
  return { shift: fb - end, hold: 0 };
}

/**
 * Lip-sync fix (M13; Club measure_sync: shift the PICTURE, never the sound). Plan "clips": {id: {"avShiftMs": 120}} or
 * {"avShiftMs": [[srcSec, ms], [srcSec, ms]]} (a drift: linear between points, held at the ends). Positive = the sound is late
 * against the mouth, so the picture is taken that much earlier. Returns seconds for a source time (clip clock).
 */
export function avShiftSec(plan, id, srcSec) {
  const v = plan?.clips?.[id]?.avShiftMs;
  if (v == null) return 0;
  if (typeof v === 'number') return v / 1000;
  const pts = [...v].filter((p) => Array.isArray(p) && p.length === 2).sort((a, b) => a[0] - b[0]);
  if (!pts.length) return 0;
  if (srcSec <= pts[0][0]) return pts[0][1] / 1000;
  for (let i = 1; i < pts.length; i++) if (srcSec <= pts[i][0]) { const [t0, m0] = pts[i - 1], [t1, m1] = pts[i]; return (m0 + ((m1 - m0) * (srcSec - t0)) / (t1 - t0 || 1)) / 1000; }
  return pts.at(-1)[1] / 1000;
}
const ROT_VF = { 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' };
/** M18: the picture size a segment's filter sees after rotation (the proxy's, or the source's for --full). */
function frameSize(C, rot, full, J) {
  const v = full ? C.asset.probe.video : (C.asset.proxy || C.asset.probe.video);
  let w = v.width, h = v.height; if (rot % 180 === 90) [w, h] = [h, w];
  return [w, h];
}

async function renderVideo(R, J, outDir, { full, plan }) {
  // M20 engines: reframe switched off = a centre crop; transitions switched off = hard cuts
  { const { toolOn } = await import('./engines.mjs');
    if (plan.format && plan.reframe?.mode !== 'center' && !(await toolOn('reframe'))) { log('  reframe is switched off (benefic engines): centre crop'); plan = { ...plan, reframe: { ...(plan.reframe || {}), mode: 'center' } }; }
    if (plan.transitions?.length && !(await toolOn('transitions'))) { log(`  transitions are switched off (benefic engines): ${plan.transitions.length} join(s) stay hard cuts`); plan = { ...plan, transitions: [] }; } }
  const first = J.clips.get(R.segments[0].clip);
  const fps = first.fps;
  const src = (C) => (full ? C.asset.path : path.join(J.pDir, C.asset.outputs?.proxy || ''));
  for (const C of J.clips.values()) if (!exists(src(C))) throw new BeneficError(`No ${full ? 'source' : 'proxy'} for ${C.id}`, full ? 'Check the inbox file is still there.' : `Run: benefic intake ${J.media.job} (with proxies)`);
  const probeV = full ? first.asset.probe.video : J.media.assets.find((a) => a.id === first.id).proxy;
  let W = (probeV?.width || 960) & ~1, H = (probeV?.height || 540) & ~1;
  if (rotOf(plan, first.id) % 180 === 90) [W, H] = [H, W];   // sideways camera: the plan's "clips": {id: {rotate: 90}}
  // M18: a wider source cut into a 9:16 (4:5, 1:1) job: a crop that follows the speaker (reframe.mjs), keyed per segment
  const srcW = W, srcH = H, reframe = wantsReframe(plan, W, H);
  if (reframe) {
    ({ W, H } = reframeSize(H, targetAspect(plan), full));
    if (!R.reframed) {   // computed once per plan on the proxies, reused by the full-size render (same numbers)
      const rep = await reframeCut(J, R, plan, (id) => (ROT_VF[rotOf(plan, id)] || ''), (id) => { const C = J.clips.get(id), pv = J.media.assets.find((a) => a.id === id)?.proxy || C.asset.probe.video; let w = pv.width, h = pv.height; if (rotOf(plan, id) % 180 === 90) [w, h] = [h, w]; return { w, h }; });
      R.reframed = rep;
      log(`  reframe ${plan.format}: ${rep.length} segment(s), ${rep.filter((x) => x.noFaceShots).length} with a shot without a face`);
    }
  }
  const enc = full ? await pickEncoder() : 'x264';
  const venc = enc === 'nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '20', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', full ? 'medium' : 'veryfast', '-crf', full ? '18' : '20'];
  const partsDir = await ensureDir(path.join(outDir, 'parts'));
  const parts = await pool(R.segments, 3, async (o) => {
    const C = J.clips.get(o.clip);
    const n = o.fb - o.fa;
    const rot = rotOf(plan, C.id);
    // lip-sync shift (whole frames, at the segment's middle), never reaching across a hard picture change in the source
    // (pre-edited footage has jump cuts baked in: pulling frames from the other side flashes). The result is recorded per
    // segment in timeline.json (V1[].shift) so export, FCPXML and QA use exactly this number.
    const sf = await safeShift(src(C), C, o.fa, o.fb, Math.round(avShiftSec(plan, C.id, C.voff + (o.fa + n / 2) / C.fps.value) * C.fps.value));
    o.shiftF = sf.shift; o.holdF = sf.hold;
    const sh = (o.shiftF - o.holdF) / C.fps.value, hold = o.holdF;
    const key = crypto.createHash('sha1').update(JSON.stringify([C.asset.fingerprint, full, o.fa, n, W, H, fps.str, enc, 'bt709', rot, o.shiftF || 0, hold || 0, ...(full && C.asset.probe?.hdr ? ['sdr'] : []), ...(o.reframe ? [o.reframe] : [])])).digest('hex').slice(0, 16);
    const file = path.join(partsDir, `${key}.mp4`);
    if (!exists(file)) {
      const ss = Math.max(0, C.voff + (o.fa - 0.25) / C.fps.value - sh);
      const tmp = file.replace(/\.mp4$/, '.part.mp4');
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', ss.toFixed(6), '-i', src(C), '-map', '0:v:0', '-frames:v', String(n), '-an',
        '-vf', `${full ? sdrVf(C.asset.probe) : ''}${ROT_VF[rot] || ''}${o.reframe ? `setpts=PTS-STARTPTS,${reframeVf(o.reframe, ...frameSize(C, rot, full), W, H, file.replace(/.mp4$/, '.rf.txt'), C.fps.value)}` : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=bicubic,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,`}setsar=1,format=yuv420p,setpts=PTS-STARTPTS${hold ? `,tpad=start=${hold}:start_mode=clone` : ''}`,
        '-fps_mode', 'cfr', '-r', fps.str, ...venc, '-g', String(Math.round(fps.value)), '-bf', '0',
        // M18: every part tagged the same: a colour tag that changes at a join makes ffmpeg rebuild its filter graph mid-stream, and
        // frame numbers (select n) restart there (measured: a screen recording tagged bt709 + an untagged proxy)
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', tmp], `cut part ${o.clip} @${fmtTime(o.srcIn)}`);
      await fsp.rename(tmp, file);
    }
    return file;
  });
  const list = path.join(outDir, 'parts.txt');
  await writeFileAtomic(list, parts.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const video = path.join(outDir, 'video.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-r', fps.str, video], 'joining cut parts');
  // M19: eased transitions at chosen joins (picture only; the voice stays a hard cut): windows from the source handles, each with
  // exactly its segment's picture filter, laid over the joined cut at their frames
  R.transitions = [];
  if (plan.transitions?.length) {
    const frames = (id) => { const C = J.clips.get(id); return Math.floor((C.asset.probe.video?.frames || C.asset.probe.duration * C.fps.value)) - 2; };
    const { list: txs, warn } = resolveTransitions(plan.transitions, R.segments, fps.value, frames);
    for (const w of warn) log(`  CHECK ${w}`);
    R.txWarn = warn;
    const txDir = await ensureDir(path.join(outDir, 'tx'));
    for (const f of await fsp.readdir(txDir)) await fsp.rm(path.join(txDir, f), { force: true });
    const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
    const side = (k, from, d, tag) => {
      const o = R.segments[k], C = J.clips.get(o.clip), rot = rotOf(plan, C.id);
      const sh = ((o.shiftF || 0) - (o.holdF || 0)) / C.fps.value, ss = Math.max(0, C.voff + (from - 0.25) / C.fps.value - sh);
      const rf = windowReframe(o.reframe, from - o.fa, d);
      const vf = `${full ? sdrVf(C.asset.probe) : ''}${ROT_VF[rot] || ''}${rf ? `setpts=PTS-STARTPTS,${reframeVf(rf, ...frameSize(C, rot, full), W, H, path.join(txDir, `${tag}.rf.txt`), C.fps.value, tag)}` : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=bicubic,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,`}setsar=1,format=yuv420p,setpts=PTS-STARTPTS,`;
      return { inp: ['-ss', ss.toFixed(6), '-i', src(C)], vf };
    };
    const wins = [];
    for (const tx of txs) {
      const A = side(tx.a.k, tx.a.from, tx.d, `ta${tx.join}`), B = side(tx.b.k, tx.b.from, tx.d, `tb${tx.join}`);
      const file = await renderWindow({ inA: A.inp, inB: B.inp, vfA: A.vf, vfB: B.vf, tx, fps: fps.value, fpsStr: fps.str, out: path.join(txDir, `join${tx.join}.mp4`), venc, tags });
      wins.push({ ...tx, file });
    }
    if (wins.length) {
      const tmp = path.join(outDir, 'video.tx.mp4');
      await spliceWindows(video, wins, fps.value, fps.str, tmp, venc, tags);
      await fsp.rm(video, { force: true }); await fsp.rename(tmp, video);
    }
    R.transitions = wins.map(({ file: _f, ...t }) => t);
  }
  // remove parts no longer used by this plan
  const keep = new Set(parts.map((p) => path.basename(p)));
  for (const f of await fsp.readdir(partsDir)) if (!keep.has(f)) await fsp.rm(path.join(partsDir, f), { force: true });
  return { video, fps, W, H, encoder: enc };
}

/** Voice track built sample-exact in JS: primary (mic) audio, camera patches where the mic failed.
 *  M15 joins (ghost voice_smooth): an equal-power crossfade of xfadeMs centred on each edit point, made from real audio
 *  handles (each piece runs xfadeMs/2 past its edges), so the length never changes and nothing dips to silence; raw-contiguous
 *  joins get no fade at all. Per take (plan segment), the speech level inside its words is matched to the median (±3 dB). */
async function renderAudio(R, J, outDir, det, plan, fps) {
  const RATE = 48000;
  const wavs = new Map();
  const wav = async (f) => { if (!wavs.has(f)) wavs.set(f, await readWav16(f)); return wavs.get(f); };
  const totalFrames = R.segments.reduce((a, o) => a + o.fb - o.fa, 0);
  const out = new Float32Array(Math.round(totalFrames / fps.value * RATE));
  const fadeN = Math.round((R.settings.fadeMs / 1000) * RATE), xN = Math.round(0.01 * RATE);
  const hN = Math.round(((R.settings.xfadeMs || 0) / 2000) * RATE);
  const patchesUsed = [];
  // per-take speech level: mean power of the 10 ms frames inside the take's kept words (clip clock, primary audio).
  // (A percentile of the frames, as ghost-editor uses, exaggerated the gaps 3-4x on _test-raw: mean power follows LUFS.)
  const takeLv = new Map();
  for (const o of R.segments) {
    const C = J.clips.get(o.clip), key = `${o.seg}`;
    const L = takeLv.get(key) || takeLv.set(key, []).get(key);
    for (const i of o.words) { const w = C.words[i]; for (let k = Math.floor(w.start * 100); k < Math.ceil(w.end * 100); k++) if (C.ca.db[k] > -125) L.push(Math.pow(10, C.ca.db[k] / 10)); }
  }
  const lvOf = new Map([...takeLv].map(([k, L]) => [k, L.length > 20 ? 10 * Math.log10(L.reduce((a, b) => a + b, 0) / L.length) : null]));
  const lvs = [...lvOf.values()].filter((x) => x != null).sort((x, y) => x - y), lvMed = lvs[lvs.length >> 1];
  const gainOf = (o) => { const lv = lvOf.get(`${o.seg}`); return R.settings.levelMatch === false || lv == null ? 1 : Math.pow(10, Math.max(-3, Math.min(3, lvMed - lv)) / 20); };
  const joinsAt = [];
  let cum = 0;
  for (let si = 0; si < R.segments.length; si++) {
    const o = R.segments[si], prev = R.segments[si - 1], next = R.segments[si + 1];
    const C = J.clips.get(o.clip);
    const p = await wav(C.ca.primaryWav), cam = C.ca.cameraWav ? await wav(C.ca.cameraWav) : null;
    const o0 = Math.round(cum / fps.value * RATE), o1 = Math.round((cum + o.fb - o.fa) / fps.value * RATE);
    const t0 = o.srcIn;
    // camera patches (L3): automatic mic problems + manual "audio" entries
    const patches = [];
    if (C.ca.kind === 'mic' && cam) {
      if (R.settings.backup !== 'off') for (const e of det?.[C.id]?.health || []) {
        if (e.kind === 'mic-silent' && !o.words.some((i) => { const w = C.words[i]; return w.start < e.end && w.end > e.start; })) continue;
        patches.push({ from: e.start, to: e.end, why: e.kind });
      }
      for (const a of plan.audio || []) if (a.clip === C.id && a.use === 'camera') patches.push({ from: a.from, to: a.to, why: 'plan' });
    }
    const live = patches.filter((q) => q.to > o.srcIn && q.from < o.srcOut);
    for (const q of live) patchesUsed.push({ clip: C.id, from: r3(Math.max(q.from, o.srcIn)), to: r3(Math.min(q.to, o.srcOut)), why: q.why });
    const micLv = J.byId.get(C.ca.primary)?.levels?.speechDb, camLv = C.asset.levels?.speechDb;
    const gain = Number.isFinite(micLv) && Number.isFinite(camLv) ? Math.pow(10, (micLv - camLv) / 20) : 1;
    const sampleAt = (t) => {
      const si2 = Math.round((C.ca.map.a + C.ca.map.b * t) * p.rate);
      let v = si2 >= 0 && si2 < p.data.length ? p.data[si2] / 32768 : 0;
      if (live.length) {
        let wgt = 0;
        for (const q of live) { const d = Math.min(t - q.from, q.to - t) * RATE; if (d > -xN) wgt = Math.max(wgt, Math.min(1, (d + xN) / (2 * xN))); }
        if (wgt > 0) { const ci = Math.round(t * cam.rate); const cv = ci >= 0 && ci < cam.data.length ? cam.data[ci] / 32768 * gain : 0; v = v * (1 - wgt) + cv * wgt; }
      }
      return v;
    };
    // join kinds: 'first'/'last' = plain short fade; 'contig' = the same source continues (no fade); 'x' = crossfade with handles
    const contigPrev = prev && prev.clip === o.clip && prev.fb === o.fa, contigNext = next && next.clip === o.clip && next.fb !== undefined && o.fb === next.fa;
    const head = !prev ? 'first' : contigPrev ? 'contig' : hN ? 'x' : 'fade';
    const tail = !next ? 'last' : contigNext ? 'contig' : hN ? 'x' : 'fade';
    const g = gainOf(o);
    const n0 = head === 'x' ? o0 - hN : o0, n1 = tail === 'x' ? o1 + hN : o1;
    for (let n = Math.max(0, n0); n < Math.min(out.length, n1); n++) {
      let v = sampleAt(t0 + (n - o0) / RATE) * g;
      if (head === 'x' && n < o0 + hN) v *= eqPowerIn(n - (o0 - hN), 2 * hN);
      else if ((head === 'first' || head === 'fade') && n - o0 < fadeN) v *= 0.5 - 0.5 * Math.cos(Math.PI * (n - o0) / fadeN);
      if (tail === 'x' && n >= o1 - hN) v *= eqPowerIn(o1 + hN - 1 - n, 2 * hN);
      else if ((tail === 'last' || tail === 'fade') && o1 - 1 - n < fadeN) v *= 0.5 - 0.5 * Math.cos(Math.PI * (o1 - 1 - n) / fadeN);
      out[n] += v;
    }
    if (prev) joinsAt.push(o0);
    o.recIn = cum; o.recOut = cum + o.fb - o.fa; o.gainDb = +(20 * Math.log10(g)).toFixed(1);
    cum += o.fb - o.fa;
  }
  const file = path.join(outDir, 'voice.wav');
  await writeWav16(file, out, RATE);
  const spread = lvs.length ? +(lvs[lvs.length - 1] - lvs[0]).toFixed(1) : 0;
  return { file, patches: patchesUsed, samples: out, rate: RATE, joins: joinMeasure(out, RATE, joinsAt), levelSpreadDb: spread, xfadeMs: R.settings.xfadeMs || 0 };
}

/** Jump-cut size per join: mean absolute change of a 32x18 grey frame across the join, vs the clip's normal frame-to-frame change. */
async function jumpCuts(video, R) {
  const W = 32, H = 18, F = W * H; const chunks = []; let total = 0;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-i', video, '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-'], 'jump-cut scan', { stdoutStream: (d) => { chunks.push(d); total += d.length; } });
  const buf = Buffer.concat(chunks, total), n = Math.floor(buf.length / F);
  const diff = (f) => { let s = 0; for (let k = 0; k < F; k++) s += Math.abs(buf[f * F + k] - buf[(f - 1) * F + k]); return s / F; };
  const all = []; for (let f = 1; f < n; f++) all.push(diff(f));
  const median = all.slice().sort((a, b) => a - b)[all.length >> 1] || 0.01;
  return R.segments.slice(1).map((o, k) => {
    const f = o.recIn; const d = f > 0 && f < n ? diff(f) : 0;
    const ratio = d / Math.max(0.3, median);
    return { join: k + 1, frame: f, at: null, change: +d.toFixed(2), ratio: +ratio.toFixed(1), size: d < 2 ? 'invisible' : d < 5 ? 'small' : d < 12 ? 'visible' : 'big' };
  });
}

/** Join sheet: the frame before | after every join, 4 joins per row in order (picture check of every cut). */
async function joinSheet(video, jumps, out) {
  if (!jumps.length) return null;
  const frames = jumps.flatMap((j) => [j.frame - 1, j.frame]);
  const sel = frames.map((f) => `eq(n\,${f})`).join('+');
  const rows = Math.ceil(jumps.length / 4);
  const file = path.join(out, 'joins.jpg');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', video, '-vf',
    `select='${sel}',scale=240:-2,tile=8x${rows}:padding=6:margin=6:color=white`,
    '-fps_mode', 'passthrough', '-frames:v', '1', '-q:v', '3', file], 'join sheet');
  return file;
}

// ---------- verify ----------

export function alignTokens(A, B) {
  const n = A.length, m = B.length, W = m + 1;
  const T = new Uint16Array((n + 1) * W);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) T[i * W + j] = A[i - 1] === B[j - 1] ? T[(i - 1) * W + j - 1] + 1 : Math.max(T[(i - 1) * W + j], T[i * W + j - 1]);
  const pairs = []; let i = n, j = m;
  while (i > 0 && j > 0) { if (A[i - 1] === B[j - 1]) { pairs.push([i - 1, j - 1]); i--; j--; } else if (T[(i - 1) * W + j] >= T[i * W + j - 1]) i--; else j--; }
  return pairs.reverse();
}

async function verifyCut(job, J, R, out, voiceFile, opts) {
  const kw = keptWords(R, J);
  // intended words on the output clock
  const fpsOf = (o) => J.clips.get(o.clip).fps.value;
  const split = (x) => { const parts = x.t.split('-').filter(Boolean); return parts.length > 1 ? parts.map((t) => ({ ...x, t })) : [x]; };
  const intended = kw.map((k) => { const o = k.seg; const off = o.recIn / fpsOf(o) - o.srcIn; return { text: k.w.text, t: norm(k.w.text), start: k.w.start + off, end: k.w.end + off, clip: k.clip, i: k.i }; }).flatMap(split);
  const joins = R.segments.slice(1).map((o) => o.recIn / fpsOf(o));
  const vocab = await loadVocab(job);
  const trFile = path.join(out, 'verify.transcript.json');
  log('  verify: re-transcribing the cut…');
  // 1 s of silence in front: WhisperX's voice detector skips speech that starts on the very first sample
  const LEAD = 1;
  const vwav = path.join(out, 'verify.wav');
  { const { samples, rate } = opts.voice; const padded = new Float32Array(samples.length + Math.round(1.5 * rate)); padded.set(samples, LEAD * rate); await writeWav16(vwav, padded, rate); }
  const tr = await whisperx(vwav, trFile, { model: opts.model || 'large-v3', language: J.clips.values().next().value.language, prompt: vocab.length ? `Names and terms: ${vocab.join(', ')}.` : '', device: opts.device, batch: 8, verbatim: true });
  const heard = tr.words.map((w) => ({ text: w.text, t: norm(w.text), start: w.start - LEAD, end: w.end - LEAD })).flatMap(split);
  const A = intended.map((x) => x.t), B = heard.map((x) => x.t);
  const pairs = alignTokens(A, B);
  const nearJoin = (t) => joins.reduce((m, j) => Math.min(m, Math.abs(j - t)), Infinity);
  const issues = [];
  let pi = 0, ia = 0, ib = 0;
  const flush = (a1, b1) => {
    const miss = intended.slice(ia, a1), extra = heard.slice(ib, b1);
    if (miss.length && extra.length) {
      // heard different words in the same place: the transcriber's spelling/hearing, unless they sound nothing alike
      const ms = miss.map((x) => x.t).join(''), es = extra.map((x) => x.t).join('');
      const sim = lcs([...ms], [...es]) / Math.max(ms.length, es.length, 1);
      const t = Math.min(miss[0].start, extra[0].start), join = nearJoin(t) <= 0.4 || nearJoin(Math.max(miss[miss.length - 1].end, extra[extra.length - 1].end)) <= 0.4;
      issues.push({ kind: sim >= 0.5 ? 'CHANGED' : 'REPLACED', words: `${miss.map((x) => x.text).join(' ')} → heard "${extra.map((x) => x.text).join(' ')}"`, at: r3(t), join, similarity: +sim.toFixed(2), src: `${miss[0].clip} #${miss[0].i}` });
      return;
    }
    if (miss.length) { const t = miss[0].start; const real = miss.filter((x) => !FILLERS.has(x.t)); if (real.length) issues.push({ kind: 'MISSING', words: real.map((x) => x.text).join(' '), toks: real.map((x) => x.t), at: r3(t), end: r3(miss[miss.length - 1].end), join: nearJoin(t) <= 0.4 || nearJoin(miss[miss.length - 1].end) <= 0.4, src: `${miss[0].clip} #${miss[0].i}` }); }
    if (extra.length) { const t = extra[0].start; issues.push({ kind: FILLERS.has(extra[0].t) && extra.length === 1 ? 'EXTRA-FILLER' : 'EXTRA', words: extra.map((x) => x.text).join(' '), at: r3(t), join: nearJoin(t) <= 0.4 || nearJoin(extra[extra.length - 1].end) <= 0.4 }); }
  };
  for (; pi <= pairs.length; pi++) {
    const [a1, b1] = pi < pairs.length ? pairs[pi] : [A.length, B.length];
    flush(a1, b1); ia = a1 + 1; ib = b1 + 1;
  }
  // second listen: runs of 3+ missing words are re-transcribed on their own (the transcriber sometimes skips
  // a stretch, especially the first seconds); words heard there are not a cut problem
  const big = issues.filter((x) => x.kind === 'MISSING' && x.toks.length >= 3);
  if (big.length && opts.voice) {
    const { samples, rate } = opts.voice, gap = new Float32Array(rate);
    const parts = [gap]; for (const x of big) { const a = Math.max(0, Math.floor((x.at - 0.6) * rate)), b = Math.min(samples.length, Math.ceil((x.end + 0.6) * rate)); parts.push(samples.subarray(a, b), gap); }
    const all = new Float32Array(parts.reduce((n, q) => n + q.length, 0)); let k = 0; for (const q of parts) { all.set(q, k); k += q.length; }
    const wav = path.join(out, 'verify.recheck.wav');
    await writeWav16(wav, all, rate);
    log(`  verify: second listen to ${big.length} stretch(es) the transcriber may have skipped…`);
    const tr2 = await whisperx(wav, path.join(out, 'verify.recheck.json'), { model: opts.model || 'large-v3', language: J.clips.values().next().value.language, prompt: '', device: opts.device, batch: 8, verbatim: true });
    const again = tr2.words.flatMap((w) => norm(w.text).split('-').filter(Boolean));
    for (const x of big) if (lcs(x.toks, again) / x.toks.length >= 0.8) { x.kind = 'HEARD-ON-RECHECK'; x.join = false; }
  }
  for (const x of issues) { delete x.toks; delete x.end; }
  // repeats in what is heard (a retake left in)
  const hb = heard.filter((x) => x.t && !FILLERS.has(x.t));
  const meant = new Set(repeats(intended.map((x) => x.t).filter((t) => t && !FILLERS.has(t))).map(([p, i, n]) => A.filter((t) => t && !FILLERS.has(t)).slice(i, i + n).join(' ')));
  for (const [p, i, n] of repeats(hb.map((x) => x.t))) {
    const words = hb.slice(i, i + n).map((x) => x.t).join(' ');
    if (hb[i].start - hb[p].start > 1.5) issues.push({ kind: 'REPEAT', words, at: r3(hb[i].start), first: r3(hb[p].start), join: true, inPlan: meant.has(words) });
  }
  // M15 hidden restarts (ghost subcheck): every kept piece is split at its internal pauses (≥ 0.15 s) and each part is
  // transcribed ON ITS OWN. A whole-file transcriber hears "if your custo- | if your customers are…" as one clean sentence;
  // part by part it shows as two parts opening with the same words.
  let restart = null;
  if (R.settings.restartCheck !== false && opts.voice) {
    const { samples, rate } = opts.voice;
    const pieces = R.segments.map((o, k) => ({ k: k + 1, a: o.recIn / fpsOf(o), b: o.recOut / fpsOf(o), o }));
    for (const pc of pieces) pc.spans = subParts(samples, rate, pc.a, pc.b);
    const flat = pieces.flatMap((pc) => pc.spans.map((sp) => [sp[0] + LEAD, sp[1] + LEAD]));
    log(`  verify: ${flat.length} pause-split part(s) transcribed one by one (hidden restarts)…`);
    const tx = await transcribeParts(vwav, flat, path.join(out, 'verify.parts.json'), { model: opts.restartModel || 'large-v3-turbo', language: J.clips.values().next().value.language, device: opts.device });
    let q = 0; for (const pc of pieces) pc.parts = pc.spans.map(() => { const p = tx[q++]; return { a: p.a - LEAD, b: p.b - LEAD, text: p.text }; });
    const flags = restartFlags(pieces);
    // a restart the plan keeps on purpose (its own words say the opening twice) is accepted
    for (const fl of flags) {
      const pc = pieces[fl.piece - 1];
      const mine = intended.filter((x) => x.start >= pc.a - 0.05 && x.end <= pc.b + 0.05).map((x) => x.t).join(' ');
      fl.inPlan = mine.split(fl.opening).length > 2;
      issues.push({ kind: fl.kind, words: fl.words, at: fl.at, first: fl.first, join: fl.kind === 'RESTART-ACROSS-JOIN', inPlan: fl.inPlan, piece: fl.piece });
    }
    restart = { parts: flat.length, flagged: flags.filter((x) => !x.inPlan).length, seconds: null };
  }
  // timing: matched words near joins should start where planned
  const drift = pairs.map(([a, b]) => heard[b].start - intended[a].start);
  const med = drift.slice().sort((x, y) => x - y)[drift.length >> 1] || 0;
  const agree = pairs.length / Math.max(1, A.length);
  const atJoin = issues.filter((x) => x.join && x.kind !== 'EXTRA-FILLER');
  const summary = {
    agreement: +agree.toFixed(3), medianTimingMs: Math.round(med * 1000),
    clippedAtJoins: atJoin.filter((x) => x.kind === 'MISSING' || x.kind === 'REPLACED').length,
    extraAtJoins: atJoin.filter((x) => x.kind === 'EXTRA').length,
    repeats: issues.filter((x) => x.kind === 'REPEAT' && !x.inPlan).length,
    repeatsInPlan: issues.filter((x) => x.kind === 'REPEAT' && x.inPlan).length,
    changedWords: issues.filter((x) => x.kind === 'CHANGED').length,
    fillersHeard: issues.filter((x) => x.kind === 'EXTRA-FILLER').length,
    asrNoise: issues.filter((x) => !x.join && !['REPEAT', 'HEARD-ON-RECHECK', 'RESTART', 'RESTART-ACROSS-JOIN'].includes(x.kind)).length,
    heardOnRecheck: issues.filter((x) => x.kind === 'HEARD-ON-RECHECK').length,
    unheard: issues.filter((x) => x.kind === 'MISSING' && !x.join && x.words.split(' ').length >= 3).length,
    restarts: restart ? restart.flagged : null, restartParts: restart ? restart.parts : null,
  };
  summary.pass = summary.clippedAtJoins === 0 && summary.repeats === 0 && summary.unheard === 0 && !summary.restarts;
  const heardIntact = [...new Set(pairs.map(([a]) => `${intended[a].clip}#${intended[a].i}`))];
  return { summary, issues, heardIntact };
}

// ---------- apply ----------

export async function cutApply(job, opts = {}) {
  const t0 = Date.now();
  const J = await loadJob(job);
  const planFile = path.join(J.pDir, 'plan', 'cut-plan.json');
  const plan = await readJSON(planFile);
  if (!plan) throw new BeneficError('No cut plan yet', `Run: benefic cut ${job} --suggest  (then review plan/cut-plan.json)`);
  const det = await readJSON(path.join(J.pDir, 'analysis', 'cut-detect.json')) || {};
  const R = resolvePlan(plan, J, det);
  if (!R.segments.length) throw new BeneficError('The plan keeps nothing', 'Add segments to plan/cut-plan.json.');
  // M15: face scan of the kept stretches (cached) → edges slid off closed eyes; look-away windows after the render
  const faces = R.settings.blinkSafe !== false || opts.look !== false ? await scanForPlan(R, J, plan) : new Map();
  R.blink = R.settings.blinkSafe !== false && faces.size ? blinkSafeEdges(R, J, faces) : null;
  // the eyes at the first and last frame of every segment, to LOOK at (the detector misses lowered lids: measured in M15)
  R.eyeSheets = [];
  for (const [id, F] of faces) {
    const C = J.clips.get(id), tiles = [];
    R.segments.forEach((o, k) => { if (o.clip !== id) return; const sh = F.sh(o); tiles.push([`#${k + 1} in`, o.fa - sh + F.off], [`#${k + 1} out`, o.fb - 1 - sh + F.off]); });
    const f = await eyeSheet(J.pDir, C, tiles, ROT_VF[rotOf(plan, id)] || '', path.join(J.pDir, 'plan', `edge-eyes-${id}.jpg`)).catch((e) => { log(`  (edge eyes sheet skipped: ${e.message})`); return null; });
    if (f) R.eyeSheets.push(path.relative(J.pDir, f).split(path.sep).join('/'));
  }
  const checks = reviewChecks(R, J, det);
  const rv = reviewMd(job, R, J, plan, det, checks);
  await writeFileAtomic(path.join(J.pDir, 'cut-review.md'), rv.md);
  log(`▶ Cut "${job}": ${R.segments.length} segments, ${mmss(rv.total)} kept, ${checks.length} CHECK line(s) → cut-review.md`);
  const res = { job, segments: R.segments.length, keptSec: r3(rv.total), checks, review: path.join(J.pDir, 'cut-review.md') };
  if (opts.dry) return res;

  const out = await ensureDir(path.join(J.pDir, 'conform'));
  log(`  rendering ${opts.full ? 'full quality from the originals' : 'review copy from the proxies'}…`);
  const V = await renderVideo(R, J, out, { full: !!opts.full, plan });
  const A = await renderAudio(R, J, out, det, plan, V.fps);
  const looks = faces.size ? outputLookWindows(R, J, faces, V.fps.value) : [];
  await writeJSON(path.join(out, 'look.json'), { note: 'Edit-time look-away windows (M15): keep = blink/glance/small nod, cover = a real look-away to hide with B-roll, a punch-in or a held graphic.', windows: looks });
  const cutFile = path.join(out, 'cut.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', V.video, '-i', A.file, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', cutFile], 'muxing the cut');
  const jumps = await jumpCuts(V.video, R);
  jumps.forEach((j) => { j.at = r3(j.frame / V.fps.value); });
  const sheet = await joinSheet(V.video, jumps, out).catch((e) => { log(`  (join sheet skipped: ${e.message})`); return null; });

  // retimed words (output clock), anchored back to their source word
  const fv = V.fps.value;
  const words = keptWords(R, J).map((k, n) => { const o = k.seg; const off = o.recIn / fv - o.srcIn; return { i: n, text: k.w.text, start: r3(Math.max(o.recIn / fv, k.w.start + off)), end: r3(Math.min(o.recOut / fv, k.w.end + off)), clip: k.clip, src: k.i }; });
  await writeJSON(path.join(out, 'words.json'), { job, fps: V.fps.str, words });

  // timeline.json: the single source of truth (V1 picture, A1 voice, A1-cam scratch muted, later tracks empty)
  const fpsStr = V.fps.str;
  const V1 = R.segments.map((o, k) => ({ id: `v1-${String(k + 1).padStart(3, '0')}`, clip: o.clip, media: J.clips.get(o.clip).asset.path, srcIn: o.fa, srcOut: o.fb, srcInSec: o.srcIn, srcOutSec: o.srcOut, recIn: o.recIn, recOut: o.recOut, ...(o.shiftF ? { shift: o.shiftF } : {}), ...(o.holdF ? { hold: o.holdF } : {}), words: o.words.length ? [o.words[0], o.words[o.words.length - 1]] : null, exact: !!o.exact, why: o.why, ...(rotOf(plan, o.clip) ? { rotate: rotOf(plan, o.clip) } : {}), ...(o.reframe ? { reframe: { mode: o.reframe.mode, cw: o.reframe.cw, keys: o.reframe.keys, ...(o.reframe.shots?.length ? { shots: o.reframe.shots } : {}), ...(o.reframe.fit?.length ? { fit: o.reframe.fit } : {}), ...(o.reframe.band ? { band: o.reframe.band } : {}) } } : {}) }));
  const A1 = R.segments.map((o, k) => {
    const C = J.clips.get(o.clip), m = C.ca.map;
    return { id: `a1-${String(k + 1).padStart(3, '0')}`, clip: o.clip, role: C.ca.kind === 'mic' ? 'primary' : 'camera', asset: C.ca.primary, media: J.byId.get(C.ca.primary).path,
      srcInSec: r3(m.a + m.b * o.srcIn), srcOutSec: r3(m.a + m.b * o.srcOut), recIn: o.recIn, recOut: o.recOut, fadeMs: R.settings.fadeMs, xfadeMs: R.settings.xfadeMs || 0, ...(o.gainDb ? { gainDb: o.gainDb } : {}) };
  });
  const A1cam = R.segments.filter((o) => J.clips.get(o.clip).ca.kind === 'mic').map((o, k) => ({ id: `a1c-${String(k + 1).padStart(3, '0')}`, clip: o.clip, role: 'scratch', muted: true, media: J.clips.get(o.clip).asset.path, srcInSec: o.srcIn, srcOutSec: o.srcOut, recIn: o.recIn, recOut: o.recOut }));
  const timeline = {
    benefic: 1, job, generated: new Date().toISOString(), fps: fpsStr, frames: R.segments.reduce((a, o) => a + o.fb - o.fa, 0), width: V.W, height: V.H,
    note: 'srcIn/srcOut/recIn/recOut are frames at fps unless the key ends in Sec. A1 times are on the audio file\'s own clock.',
    tracks: { V1, V2: [], V3: [], V4: [], A1, A1cam, A2: [], A3: [] },
    ...(R.transitions?.length ? { transitions: R.transitions.map((t) => ({ join: t.join, type: t.type, x: t.x, ease: t.ease, start: t.start, frames: t.d, h1: t.h1, from: V1[t.a.k].id, to: V1[t.b.k].id })) } : {}),   // M19: picture only, frames of the cut
    backupPatches: A.patches, joins: jumps,
    ...(() => {   // M30: held pauses on the cut clock (a chapter card sits on each labelled one)
      const H = [];
      for (const o of R.segments) for (const hd of o.holds || []) {
        const k = words.findIndex((w) => w.clip === o.clip && w.src === hd.i);
        if (k < 0 || !words[k + 1]) continue;
        H.push({ after: k, t0: words[k].end, t1: words[k + 1].start, dur: r3(words[k + 1].start - words[k].end), asked: hd.s, label: hd.label });
      }
      return H.length ? { holds: H } : {};
    })(),
    cover: looks.filter((w) => w.verdict === 'cover').map((w) => ({ t0: w.t0, t1: w.t1, why: w.why })),
    voiceJoins: { xfadeMs: A.xfadeMs, levelSpreadDb: A.levelSpreadDb, gainsDb: R.segments.map((o) => o.gainDb) },
  };
  await writeJSON(path.join(J.pDir, 'timeline.json'), timeline);

  let verify = null;
  if (opts.verify !== false) {
    verify = await verifyCut(job, J, R, out, A.file, { ...opts, voice: { samples: A.samples, rate: A.rate } });
    await writeJSON(path.join(out, 'verify.json'), verify);
    const vm = [`# Verify: ${job}`, '', `Re-transcribed the cut and compared it with the words the plan keeps.`, '',
      `- **${verify.summary.pass ? 'PASS' : 'NEEDS A LOOK'}**: ${verify.summary.clippedAtJoins} clipped word(s) at joins, ${verify.summary.extraAtJoins} extra sound(s) at joins, ${verify.summary.repeats} repeated phrase(s), ${verify.summary.fillersHeard} filler(s) heard`,
      verify.summary.restartParts != null ? `- Hidden restarts (M15): ${verify.summary.restartParts} pause-split part(s) transcribed one by one → ${verify.summary.restarts} restart(s) found${verify.summary.restarts ? ' (RESTART rows below: cut the earlier attempt)' : ''}` : '',
      `- Word agreement ${(verify.summary.agreement * 100).toFixed(1)}%, median timing ${verify.summary.medianTimingMs} ms; ${verify.summary.asrNoise} difference(s) away from any join are transcriber noise (that audio is untouched); ${verify.summary.changedWords} CHANGED = heard as a similar-sounding word (not a cut problem); ${verify.summary.heardOnRecheck} stretch(es) the transcriber skipped were heard on a second listen; ${verify.summary.unheard} still unheard; ${verify.summary.repeatsInPlan} repeat(s) are in the plan's own text (accepted in the review).`, '',
      '| Kind | At (cut) | Near a join | Words |', '|---|---|---|---|',
      ...verify.issues.sort((a, b) => b.join - a.join || a.at - b.at).map((x) => `| ${x.kind} | ${mmss(x.at)} | ${x.join ? 'yes' : 'no'} | ${x.words.replace(/\|/g, '/')}${x.src ? ` (${x.src})` : ''} |`)];
    await writeFileAtomic(path.join(out, 'verify.md'), vm.join('\n') + '\n');
  }
  // edge warnings confirmed (or not) by what verify heard; then rebuild the review with them
  let finalChecks = checks;
  if (verify) {
    const ok = new Set(verify.heardIntact);
    finalChecks = checks.map((c) => (R.edgeRefs.has(c) ? `${c} → ${ok.has(R.edgeRefs.get(c)) ? 'verify heard it intact ✔' : 'verify did NOT hear it ✖'}` : c));
    delete verify.heardIntact;
    await writeJSON(path.join(out, 'verify.json'), verify);
    rv.md = reviewMd(job, R, J, plan, det, finalChecks).md;
    res.checks = finalChecks;
  }
  // append the measured parts to the review
  const extra = ['', '## Measured', '',
    `- Jump cuts: ${jumps.filter((j) => j.size === 'big').length} big, ${jumps.filter((j) => j.size === 'visible').length} visible, ${jumps.filter((j) => j.size === 'small').length} small, ${jumps.filter((j) => j.size === 'invisible').length} invisible (big/visible ones are where B-roll or a punch-in helps later).`,
    sheet ? `- Join sheet: conform/joins.jpg (frame before | after each join, 4 joins per row, in order).` : '',
    `- Voice joins (M15): ${A.xfadeMs ? `${A.xfadeMs} ms equal-power crossfades from real handles` : `${R.settings.fadeMs} ms fades`}; take levels spread ${A.levelSpreadDb} dB${R.settings.levelMatch === false ? ' (not matched)' : ', matched to the median (±3 dB)'}; worst join dip ${A.joins.length ? Math.min(...A.joins.map((j) => j.dipDb)) : 0} dB, worst click ${A.joins.length ? Math.max(...A.joins.map((j) => j.clickDb)) : 0} dB.`,
    looks.length ? `- Look-away (M15): ${looks.filter((w) => w.verdict === 'cover').length} window(s) to cover${looks.filter((w) => w.verdict === 'cover').length ? ` (${looks.filter((w) => w.verdict === 'cover').map((w) => `${mmss(w.t0)}-${mmss(w.t1)} ${w.why}`).join('; ')})` : ''}, ${looks.filter((w) => w.verdict === 'keep').length} blink/glance window(s) kept on screen → conform/look.json, timeline.json "cover".` : '- Look-away: no face scan (no proxy or no face).',
    `- Camera audio patches (L3): ${A.patches.length ? A.patches.map((p) => `${p.clip} ${mmss(p.from)}-${mmss(p.to)} (${p.why})`).join(', ') : 'none needed'}.`,
    ...[...J.clips.values()].filter((C) => det[C.id]?.avSync?.windows).map((C) => `- A/V sync ${C.id}: mic vs picture ${det[C.id].avSync.medianMs} ms median, worst ${det[C.id].avSync.maxMs} ms${Math.abs(det[C.id].avSync.maxMs) > 20 ? ' ⚠' : ' ✔'}.`),
    verify ? `- Verify: **${verify.summary.pass ? 'PASS' : 'NEEDS A LOOK'}** (see conform/verify.md).` : '- Verify: skipped.'];
  await writeFileAtomic(path.join(J.pDir, 'cut-review.md'), rv.md + extra.join('\n') + '\n');

  // version history (the Studio shows "v7"; each entry keeps the segments so any version can be restored)
  const vFile = path.join(J.pDir, 'review', 'versions.json');
  const versions = await readJSON(vFile) || [];
  versions.push({ v: versions.length + 1, at: new Date().toISOString(), note: opts.note || plan.lastEdit || '', keptSec: r3(rv.total), segments: plan.segments, verify: verify ? verify.summary.pass : null });
  await writeJSON(vFile, versions);
  timeline.version = versions.length; await writeJSON(path.join(J.pDir, 'timeline.json'), timeline);
  J.project.stages.cut = { status: 'done', at: new Date().toISOString(), note: `${R.segments.length} segments, ${fmtTime(rv.total)} kept${verify ? `, verify ${verify.summary.pass ? 'PASS' : 'needs a look'}` : ''}; awaiting approval` };
  for (const k of ['audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export']) if (['done', 'approved'].includes(J.project.stages[k]?.status)) J.project.stages[k].status = 'stale';
  await saveProject(J.project);
  log(`✔ Cut rendered in ${((Date.now() - t0) / 1000).toFixed(1)} s → conform/cut.mp4`);
  return { ...res, cut: cutFile, timeline: path.join(J.pDir, 'timeline.json'), jumps: { big: jumps.filter((j) => j.size === 'big').length, visible: jumps.filter((j) => j.size === 'visible').length }, patches: A.patches, verify: verify?.summary || null };
}

export async function approveStage(job, stage) {
  const p = await loadProject(job);
  if (!p.stages[stage]) throw new BeneficError(`Unknown stage "${stage}"`, `Stages: ${Object.keys(p.stages).join(', ')}`);
  if (p.stages[stage].status !== 'done') throw new BeneficError(`Stage "${stage}" is ${p.stages[stage].status}, not done`, 'Only a finished stage can be approved.');
  p.stages[stage] = { ...p.stages[stage], status: 'approved', at: new Date().toISOString() };
  await saveProject(p);
  return { job, stage, status: 'approved' };
}

void run;

// for tests (M15 measures the voice joins both ways on the same plan)
export const _internals = { loadJob, resolvePlan, renderAudio, renderVideo, rotOf };
