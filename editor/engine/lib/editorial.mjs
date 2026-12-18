// M26 Editorial engine: the decision-engine audit of a beat-map plan (ideas from the Creator Skill Pack educational
// decision engine, decision-engine.md + plan_check.py; rewritten for Benefic's beat map, gfx.json inserts/moves and hook).
//   benefic audit <job> [--json] [--strict]   → plan/audit.json + audit-report.md (errors fail; --strict fails on warnings too)
//
// Every graphic beat (overlay / fullscreen / broll) carries a reason from WHY_VOCAB and a 1-5 score:
//   { "id": "B03", "treatment": "overlay", ..., "reason": "explain", "score": 4, "why": "names the campaign type" }
//   (or the reason as the first word of "why": "explain: names the campaign type"). A face beat is the default; a face beat
//   that is a decision ("leave the speaker alone here") says so: "left_alone": true + a why (12+ characters).
// Checks (errors E, warnings W):
//   E why/score      a graphic beat with no reason from the vocabulary or no 1-5 score; a left_alone beat with no why
//   E intro-3s       nothing changes on screen in the first 3 s (a graphic, B-roll, punch-in or the hook block)
//   W intro-pace     a gap over 5 s with nothing new in the first 30 s (something new every 2-5 s)
//   W variety        the same component/template again within 150 s; 3 moments in a row in the same visual state
//   W text-led       more than 40 % of the graphic beats are text-led (words on screen instead of the idea shown)
//   E/W speaker      speaker visible under 65 % (error) / 70 % (warning) of the runtime: full-screen graphics and
//                    full-frame B-roll (beat-map broll beats + gfx.json inserts) hide the speaker; split layouts keep them
//   W score          a 1-2 given a full / split / full-frame treatment; a 5 given only an overlay after 45 s
//   W momentum       more than a third of the reasons are "momentum" (decorating, not explaining)
//   W pace           body over 9 moments a minute; a face stretch over 75 s that is not marked left_alone
// B7 Short Form Academy warnings (sfa-hook-text, sfa-motion, sfa-captions, sfa-length; B10: sfa-rehook, sfa-naked, sfa-split, sfa-colours,
// sfa-fonts): see sfaChecks below; on unless a style says "sfa": false (all of them) or "sfaOff": ["sfa-split", ...] (some).
// M30 style gates (a style turns them on in presets/<style>/audit.json "gates": true; benefic audit --style-gates forces them):
//   E joins          every visible join (camera jump score "must", or "small" too with joins: "small") is hidden: a framing
//                    change across it (punch / A-B), a full / split / B-roll moment over it, or a card landing on it (±0.08 s)
//   E hold           every landed state holds ≥ minHold (0.5 s): a moment that short, or two switches closer than that
//   E same-kind      the same window kind (component) twice in a row (sameKindMax 1; line-by-line styles allow more)
//   E first-switch   the first switch off the plain face after firstSwitch (1.5 s)
//   E text-face      a placed graphic's text box or a caption over the face (gfx/spec.json boxes vs the face boxes)
//   E coverage       captions: a spoken word missing, shown twice or out of order (captions.mjs checkCoverage)
// M48 motion gates (audit.json "motionGates": true, or --style-gates): engine/lib/motion.mjs motionGates on each gfx/<id>.mov
import path from 'node:path';
import { BeneficError, log, readJSON, writeJSON, writeFileAtomic, fmtTime } from './util.mjs';
import { projectDir, loadProject } from './project.mjs';
import { stageSettings } from './preset.mjs';
import { BEAT_DEFAULTS, LAYOUTS, validatePlan, timeBeats } from './beatmap.mjs';
import { jumpScores, zoomAt } from './moves.mjs';
import { checkCoverage } from './captions.mjs';

export const AUDIT_GATES = { sfa: true, sfaOff: [], gates: false, firstSwitch: 1.5, minHold: 0.5, sameKindMax: 1, joins: 'must', textOffFace: true, coverage: true };

/** The M30 style gates as a pure function. joins: jumpScores() rows; moves: gfx.json moves; moments: auditPlan's;
 *  spec: gfx/spec.json (placed boxes + caption phrases) or null; words: conform words; F: faces.json; W/H: the spec canvas. */
export function styleGates({ joins = [], moves = [], moments = [], spec = null, words = [], F = null, G = AUDIT_GATES }) {
  const errors = [];
  const E = (check, msg, at = null) => errors.push({ check, msg, ...(at != null ? { at: r3(at) } : {}) });
  // joins hidden
  // M31: joins "none" = a style whose tight cut shows its jumps on purpose (tiktok-style: no zooms at all); the other gates still run
  const want = G.joins === 'none' ? [] : joins.filter((j) => j.level === 'must' || (G.joins === 'small' && j.level === 'small'));
  // M31: every picture-slot window (spec.slots cards: a picture hard-cutting in or out, zoom gaps taken out) is a landed state too
  const pics = (spec?.slots || []).flatMap((s) => (s.cards || []).flatMap((c) => (c.windows || []).map(([a, b]) => ({ id: c.id, on: +a, off: +b }))));
  let hidden = 0;
  for (const j of want) {
    const za = zoomAt(moves, j.t - 0.02).z, zb = zoomAt(moves, j.t + 0.02).z;
    const how = Math.abs(za - zb) >= 0.04 ? 'framing' : moments.some((m) => m.on <= j.t && m.off >= j.t && ['full', 'split', 'broll-full'].includes(m.state)) ? 'covered'
      : moments.some((m) => m.state !== 'punch' && (Math.abs(m.on - j.t) <= 0.08 || Math.abs(m.off - j.t) <= 0.08)) ? 'card'
      : pics.some((p) => Math.abs(p.on - j.t) <= 0.08 || Math.abs(p.off - j.t) <= 0.08) ? 'picture' : null;
    if (how) hidden++; else E('joins', `the join at ${j.t.toFixed(2)} s is visible (jump score ${j.score}, ${j.level}) and nothing hides it: a punch / framing change across it, a card landing on it, or B-roll over it`, j.t);
  }
  // holds + same kind + first switch (punch-ins count as switches; push/drift don't)
  const ms = [...moments].sort((a, b) => a.on - b.on);
  for (const m of ms) if (m.off - m.on < G.minHold - 1e-3) E('hold', `${m.id} is on screen only ${(m.off - m.on).toFixed(2)} s (every landed state holds at least ${G.minHold} s)`, m.on);
  for (const p of pics) if (p.off - p.on < G.minHold - 1e-3) E('hold', `picture ${p.id} is on screen only ${(p.off - p.on).toFixed(2)} s at ${p.on.toFixed(2)} s (a zoom or the next picture cuts it short; at least ${G.minHold} s)`, p.on);   // M31
  const sw = [...new Set(ms.flatMap((m) => [m.on, m.off]).map(r3))].sort((a, b) => a - b);
  for (let k = 1; k < sw.length; k++) if (sw[k] - sw[k - 1] < G.minHold - 1e-3 && sw[k] - sw[k - 1] > 0.01) E('hold', `two switches ${(sw[k] - sw[k - 1]).toFixed(2)} s apart at ${sw[k - 1].toFixed(2)} s (the state in between doesn't land)`, sw[k - 1]);
  let run = 1;
  const cards = ms.filter((m) => m.state !== 'punch');
  for (let k = 1; k < cards.length; k++) {
    run = cards[k].component && cards[k].component === cards[k - 1].component ? run + 1 : 1;
    if (run > G.sameKindMax) E('same-kind', `${cards[k].id}: "${cards[k].component}" ${run} times in a row (at most ${G.sameKindMax}): change the window kind`, cards[k].on);
  }
  const first = ms.length ? ms[0].on : Infinity;
  if (!(first <= G.firstSwitch)) E('first-switch', `the first switch off the face is at ${Number.isFinite(first) ? first.toFixed(2) + ' s' : 'never'} (by ${G.firstSwitch} s in this style)`, 0);
  // text never on the face
  let faceChecked = 0;
  if (G.textOffFace && spec && F?.frames) {
    const W = spec.W, H = spec.H;
    const faceAt = (a, b) => F.frames.filter((x) => x.face && x.t >= a - 0.25 && x.t <= b + 0.25).map((x) => ({ x: x.face.x * W, y: x.face.y * H, w: x.face.w * W, h: x.face.h * H }));
    const hit = (r, fs) => fs.some((f) => r.x < f.x + f.w && f.x < r.x + r.w && r.y < f.y + f.h && f.y < r.y + r.h);
    for (const g of spec.graphics || []) {
      if (g.panel || g.behind || !g.placed) continue; faceChecked++;
      if (hit(g.placed, faceAt(g.on, g.off))) E('text-face', `${g.id} (${g.template}) sits on the face`, g.on);
    }
    for (const p of spec.captions?.on !== false ? spec.captions?.phrases || [] : []) {
      if (p.y == null || !p.box) continue; faceChecked++;
      if (hit(p.box, faceAt(p.s, p.e))) E('text-face', `caption ${p.id} "${p.words.map((w) => w.text).join(' ').slice(0, 40)}" sits on the face`, p.s);
    }
  }
  // caption coverage
  let cov = null;
  if (G.coverage && spec?.captions?.phrases?.length && spec.captions.on !== false && words.length) {
    cov = checkCoverage(words, spec.captions.phrases);
    if (!cov.ok) E('coverage', `captions: ${cov.line}`);
  }
  return { errors, stats: { joinsToHide: want.length, joinsHidden: hidden, faceChecked, coverage: cov ? cov.line : null } };
}

export const WHY_VOCAB = ['explain', 'demonstrate', 'evidence', 'example', 'simplify', 'curiosity', 'emphasis', 'momentum', 'memory'];
export const AUDIT_RULES = {
  firstChange: 3.0, introSec: 30, introMaxGap: 5.2, varietySec: 150, sameStateRun: 3, maxTextShare: 0.4,
  speakerWarn: 0.70, speakerMin: 0.65, bodyPerMin: 9, faceStretchSec: 75, momentumShare: 0.34, bigLateSec: 45, minWhyChars: 12,
};
// kinds / templates that put words on screen (the narration as text) rather than show the idea
const TEXT_KINDS = new Set(['hero_word', 'quote', 'tag', 'title', 'term', 'text', 'emph', 'rows', 'list', 'headline', 'caption', 'kicker', 'lower_third']);
const TEXT_TEMPLATE = /^(hw-|hero|quote|title|tag|term|text|emph|rows|list|headline|kicker|pill|hf-lt-|lt-)/i;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** The reason of a beat: "reason" field, else the first word of "why" when it is a vocabulary word. */
export function reasonOf(b) {
  const r = String(b.reason || '').trim().toLowerCase();
  if (r) return r;
  const m = /^\s*([a-z_]+)\s*[:\-–—]/i.exec(String(b.why || ''));
  return m && WHY_VOCAB.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
}

/** The visual state a moment puts on screen (what "three in a row" compares). */
export function stateOf(m) {
  if (m.kind === 'punch' || m.state === 'punch') return 'punch';
  if (m.state) return m.state;
  if (m.treatment === 'overlay' || m.treatment === 'picture') return 'overlay';   // M30: a picture slot leaves the face fully visible
  if (m.treatment === 'fullscreen') return m.layout === 'split' ? 'split' : 'full';
  if (m.treatment === 'broll') return m.layout === 'split' ? 'split' : 'broll-full';
  return 'face';
}

const isTextLed = (m) => (m.textLed != null ? !!m.textLed : TEXT_KINDS.has(String(m.kind || '').toLowerCase()) || TEXT_TEMPLATE.test(String(m.template || '')));
const union = (wins) => { let tot = 0, end = -Infinity; for (const [a, b] of [...wins].sort((x, y) => x[0] - y[0])) { const s = Math.max(a, end); if (b > s) { tot += b - s; end = b; } else end = Math.max(end, b); } return tot; };

/**
 * The audit as a pure function (the test plants plans straight into it).
 *   beats:   timed beats [{id, treatment, layout, kind, template, on, off, start, end, reason, why, score, left_alone, textLed}]
 *            (face beats need only id, treatment, start, end; graphic beats need on/off)
 *   inserts: gfx.json "inserts" [{id, on, off, layout: full|split, why?, reason?}]
 *   moves:   gfx.json "moves" [{kind: punch|push|drift, from, to}]   (a punch-in is a visual change; push/drift are not moments)
 *   hook:    gfx.json "hook" {lines, until} (on screen from frame 1)
 */
export function auditPlan({ beats = [], inserts = [], moves = [], hook = null, duration, rules = AUDIT_RULES }) {
  const R = { ...AUDIT_RULES, ...rules };
  const errors = [], warnings = [];
  const E = (check, msg, at = null) => errors.push({ check, msg, ...(at != null ? { at: r3(at) } : {}) });
  const W = (check, msg, at = null) => warnings.push({ check, msg, ...(at != null ? { at: r3(at) } : {}) });
  const graphic = beats.filter((b) => b.treatment && b.treatment !== 'face');
  // ---- why + score ----
  for (const b of graphic) {
    const r = reasonOf(b);
    if (!r) E('why', `${b.id}: no reason; give "reason" one of ${WHY_VOCAB.join(', ')} (or start "why" with it)`, b.on);
    else if (!WHY_VOCAB.includes(r)) E('why', `${b.id}: reason "${r}" is not one of ${WHY_VOCAB.join(', ')}`, b.on);
    if (!(Number.isInteger(b.score) && b.score >= 1 && b.score <= 5)) E('score', `${b.id}: no 1-5 score (5 hook / promise / key framework · 4 new section, comparison, list · 3 supporting · 1-2 usually nothing)`, b.on);
  }
  for (const b of beats.filter((x) => (x.treatment || 'face') === 'face' && x.left_alone)) if (String(b.why || '').trim().length < R.minWhyChars) E('why', `${b.id}: left_alone needs a why (what the face carries here: a story, a feeling, a strong line)`, b.start);
  for (const ins of inserts) if (!reasonOf(ins) && !ins.why) W('why', `insert ${ins.id}: no reason / why (what does this B-roll explain?)`, ins.on);
  // ---- the moments on screen, in time order ----
  const moments = [
    ...graphic.map((b) => ({ id: b.id, on: b.on, off: b.off, state: stateOf(b), component: b.template || (b.treatment === 'broll' ? `broll:${b.broll?.asset || b.broll?.query || b.id}` : b.kind || b.treatment), textLed: isTextLed(b), src: 'beat', score: b.score, reason: reasonOf(b), treatment: b.treatment, layout: b.layout })),
    ...inserts.map((x) => ({ id: x.id, on: +x.on, off: +x.off, state: x.layout === 'split' || x.layout === 'below' ? 'split' : 'broll-full', component: `broll:${path.basename(String(x.file || x.asset || x.id))}`, src: 'insert', reason: reasonOf(x) })),
    ...moves.filter((m) => m.kind === 'punch').map((m, k) => ({ id: `punch${k + 1}`, on: +m.from, off: +m.to, state: 'punch', component: 'punch', src: 'move' })),
  ].filter((m) => Number.isFinite(m.on) && Number.isFinite(m.off)).sort((a, b) => a.on - b.on);
  // ---- intro ----
  const hookOn = hook?.lines?.length ? 0 : null;
  const first = Math.min(hookOn ?? Infinity, ...moments.map((m) => m.on));
  if (!(first <= R.firstChange)) E('intro-3s', `nothing changes on screen in the first ${R.firstChange} s (first change ${Number.isFinite(first) ? `at ${first.toFixed(1)} s` : 'never'}): open on the face, then a graphic / split / punch-in that supports the line, or the hook block`, 0);
  const introEnd = Math.min(R.introSec, duration);
  const ev = [...new Set([0, introEnd, ...moments.flatMap((m) => [m.on, m.off]), ...(hook?.lines?.length ? [0, +hook.until || 0] : [])].filter((x) => x >= 0 && x <= introEnd).map(r3))].sort((a, b) => a - b);
  for (let k = 1; k < ev.length; k++) if (ev[k] - ev[k - 1] > R.introMaxGap) W('intro-pace', `opening: ${(ev[k] - ev[k - 1]).toFixed(1)} s with nothing new (${ev[k - 1].toFixed(1)}-${ev[k].toFixed(1)} s); the first ${R.introSec} s should change every 2-5 s (a punch-in counts when no graphic genuinely helps)`, ev[k - 1]);
  // ---- variety ----
  const lastEnd = new Map();
  for (const m of moments) {
    if (m.component && m.component !== 'punch' && lastEnd.has(m.component) && m.on - lastEnd.get(m.component) < R.varietySec) W('variety', `${m.id}: "${m.component}" again only ${(m.on - lastEnd.get(m.component)).toFixed(0)} s after the last one (${R.varietySec} s apart: vary the component, its variant or the metaphor)`, m.on);
    if (m.component) lastEnd.set(m.component, Math.max(lastEnd.get(m.component) ?? -Infinity, m.off));
  }
  for (let i = 0; i < moments.length;) {   // runs of the same state: one warning per run of 3+
    let j = i; while (j + 1 < moments.length && moments[j + 1].state === moments[i].state) j++;
    if (j - i + 1 >= R.sameStateRun) W('variety', `${moments.slice(i, j + 1).map((m) => m.id).join(', ')}: ${j - i + 1} moments in a row in the same state (${moments[i].state})`, moments[i].on);
    i = j + 1;
  }
  const textN = moments.filter((m) => m.src === 'beat' && m.textLed).length, beatN = moments.filter((m) => m.src === 'beat').length;
  if (beatN && textN / beatN > R.maxTextShare) W('text-led', `${Math.round((100 * textN) / beatN)} % of the graphic beats are text-led (${textN}/${beatN}; at most ${Math.round(R.maxTextShare * 100)} %): show the idea (flow, diagram, metaphor, the real thing) instead of the narration as words`);
  // ---- speaker visible ----
  const hidden = union(moments.filter((m) => m.state === 'full' || m.state === 'broll-full').map((m) => [Math.max(0, m.on), Math.min(duration, m.off)]));
  const split = union(moments.filter((m) => m.state === 'split').map((m) => [Math.max(0, m.on), Math.min(duration, m.off)]));
  const speaker = duration ? 1 - hidden / duration : 1;
  if (speaker < R.speakerMin) E('speaker', `speaker visible ${Math.round(speaker * 100)} % of the runtime (full-screen graphics + full-frame B-roll hide them ${hidden.toFixed(1)} s); at least ${Math.round(R.speakerWarn * 100)} %: shorten them or use split layouts`);
  else if (speaker < R.speakerWarn) W('speaker', `speaker visible ${Math.round(speaker * 100)} % of the runtime; aim for at least ${Math.round(R.speakerWarn * 100)} % (split layouts keep the face on screen)`);
  // ---- score vs treatment, momentum, pace ----
  for (const m of moments.filter((x) => x.src === 'beat' && Number.isInteger(x.score))) {
    if (m.score <= 2 && ['split', 'full', 'broll-full'].includes(m.state)) W('score', `${m.id}: score ${m.score} but a ${m.state} treatment; spend that on a moment that matters more`, m.on);
    if (m.score >= 5 && m.state === 'overlay' && m.on > R.bigLateSec) W('score', `${m.id}: a top-priority moment (5) with only an overlay; would a split or a full-screen explanation land it better?`, m.on);
  }
  const reasons = moments.map((m) => m.reason).filter(Boolean), mom = reasons.filter((r) => r === 'momentum').length;
  if (reasons.length >= 3 && mom / reasons.length > R.momentumShare) W('momentum', `${mom} of ${reasons.length} reasons are "momentum": the edit is decorating, not explaining`);
  const body = moments.filter((m) => m.on >= R.introSec + 15), bodyMin = Math.max(0, duration - R.introSec - 15) / 60;
  if (bodyMin > 0.5 && body.length / bodyMin > R.bodyPerMin) W('pace', `body: ${(body.length / bodyMin).toFixed(1)} moments a minute (over ${R.bodyPerMin}: reel pacing in a long-form video)`);
  const busy = moments.map((m) => [m.on, m.off]).sort((a, b) => a[0] - b[0]);
  let prev = 0;
  for (const [a, b] of [...busy, [duration, duration]]) {
    if (a - prev > R.faceStretchSec) {
      const marked = beats.some((x) => (x.treatment || 'face') === 'face' && x.left_alone && x.start < a && x.end > prev);
      if (!marked) W('pace', `${(a - prev).toFixed(0)} s of face with nothing (${fmtTime(prev)}-${fmtTime(a)}): mark it left_alone with a why if it is deliberate`, prev);
    }
    prev = Math.max(prev, b);
  }
  const stats = { duration: r3(duration), moments: moments.length, graphicBeats: beatN, inserts: inserts.length, punches: moments.filter((m) => m.state === 'punch').length,
    firstChange: Number.isFinite(first) ? r3(first) : null, textLedShare: beatN ? +(textN / beatN).toFixed(3) : 0, speakerVisible: +speaker.toFixed(3), hiddenSec: r3(hidden), splitSec: r3(split),
    momentumShare: reasons.length ? +(mom / reasons.length).toFixed(3) : 0, leftAlone: beats.filter((x) => x.left_alone).length,
    scores: Object.fromEntries([1, 2, 3, 4, 5].map((s) => [s, graphic.filter((b) => b.score === s).length])) };
  return { pass: !errors.length, errors, warnings, stats, moments };
}

// B7 Short Form Academy checks (brain: BRAINS\short-form-academy\brain\editing.md; map in docs/SFA-BRAIN.md). WARNINGS only,
// so no style breaks; a style turns them off with presets/<style>/audit.json "sfa": false.
export const SFA_RULES = { motionGap: 5.0, hookTextBy: 0.5, capWords: 3, capChars: 18, capShare: 0.10, maxLength: 90,
  // B10 (2026-12-12): re-hook gap [scripts §4, hooks §9: a major re-hook every 20-30 s], naked A-roll [editing §5: ~2 s max],
  // split share [editing §7: ~50 %], caption colours + reel fonts [editing §11: 2-3 colours, 3 fonts]
  rehookGap: 30, rehookNear: 0.6, nakedMax: 2.5, splitTarget: 0.5, splitTol: 0.15, capColours: 3, maxFonts: 3 };
// B10: a sentence that opens on one of these and lands on a switch counts as a re-hook (a beat map may also mark beats "rehook": true)
const PIVOTS = new Set(['but', 'therefore', 'however', 'yet', 'except', 'now', "here's", 'heres', 'so']);
const PHRASE_LOOKS = new Set(['pop', 'karaoke', 'clean', 'highlight', 'pill', 'wipe', 'neon']);   // looks that show phrases (stacked / word / slam / M30 modes are deliberate styles)

/** The SFA checks as a pure function: moments (auditPlan's), moves (gfx.json), hook (gfx.json), joins (timeline.json, visible
 *  jump cuts count as motion), captions (gfx/spec.json captions: { look, phrases }), duration. → warnings [{check, msg, at?}] */
export function sfaChecks({ moments = [], moves = [], hook = null, joins = [], captions = null, duration, rules = SFA_RULES,
  words = null, rehooks = [], leftAlone = [], graphics = null, frame = null, fonts = null, off = [] }) {
  const R = { ...SFA_RULES, ...rules }, W = [], OFF = new Set(off || []);
  const warn = (check, msg, at = null) => { if (!OFF.has(check)) W.push({ check, msg, ...(at != null ? { at: r3(at) } : {}) }); };
  // title text from frame 1 [editing §8, hooks §2]
  const hookText = (hook?.lines?.length) || moments.some((m) => m.textLed && m.on <= R.hookTextBy);
  if (!hookText) warn('sfa-hook-text', `no title text on screen from frame 1: give the hook ~3 words that say what it is about (not the spoken line), e.g. gfx.json hook.lines; RUBRIC hooks carry it as [SHOW: text "..."] [editing §8]`, 0);
  // motion floor: something moves or changes every 2-3 s, 5+ s of nothing is boring [editing §5]
  const busy = [...moments.map((m) => [m.on, m.off]), ...moves.map((m) => [+m.from, +m.to]),
    ...joins.filter((j) => j.size === 'big' || j.size === 'visible').map((j) => [j.at, j.at])].filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).sort((a, b) => a[0] - b[0]);
  let prev = 0;
  for (const [a, b] of [...busy, [duration, duration]]) {
    if (a - prev > R.motionGap) warn('sfa-motion', `${(a - prev).toFixed(1)} s with nothing moving or changing (${fmtTime(prev)}-${fmtTime(a)}): a punch-in, push, split or B-roll every 2-3 s [editing §5]`, prev);
    prev = Math.max(prev, b);
  }
  // captions: 2-3 words, <= 18 characters, never single words [editing §8]
  const ph = captions?.phrases || [];
  if (ph.length && PHRASE_LOOKS.has(captions.look || 'pop')) {
    const long = ph.filter((p) => (p.words?.length || 0) > R.capWords || (p.chars || 0) > R.capChars);
    if (long.length / ph.length > R.capShare) warn('sfa-captions', `${long.length} of ${ph.length} caption phrases are over ${R.capWords} words or ${R.capChars} characters (first at ${fmtTime(long[0].s)}): group 2-3 words as phrases are read [editing §8]`, long[0].s);
  }
  if (duration > R.maxLength) warn('sfa-length', `${fmtTime(duration)} long: most shorts land 45-60 s, over ${R.maxLength} s is too long; cut fluff lines [editing §13, §0]`);
  // B10 re-hooks: a marked beat / move ("rehook": true) or a pivot word opening a sentence on a switch; none in a 30 s stretch warns
  if (words?.length && duration > R.rehookGap) {
    const switches = [...moments.map((m) => +m.on), ...moves.map((m) => +m.from)].filter(Number.isFinite);
    const marks = rehooks.map(Number).filter(Number.isFinite);
    words.forEach((w, i) => {
      const t = +w.start, prev = words[i - 1], word = String(w.text || '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z']/g, '');
      if (PIVOTS.has(word) && (!prev || /[.?!]["')]*$/.test(String(prev.text))) && switches.some((s) => Math.abs(s - t) <= R.rehookNear)) marks.push(t);
    });
    let prev = 0;
    for (const t of [...marks.sort((a, b) => a - b), duration]) {
      if (t - prev > R.rehookGap) warn('sfa-rehook', `${(t - prev).toFixed(0)} s with no re-hook (${fmtTime(prev)}-${fmtTime(t)}): a "but" / "therefore" turn landing on a switch (or a beat marked "rehook": true) every 20-30 s [scripts §4, editing §7]`, prev);
      prev = Math.max(prev, t);
    }
  }
  // B10 naked A-roll: face + captions only (no graphic, B-roll or hook block; punch-ins and pushes are still the face) over ~2 s
  {
    const cover = moments.filter((m) => m.state !== 'punch').map((m) => [+m.on, +m.off]);
    if (hook?.lines?.length) cover.push([0, Number.isFinite(+hook.until) ? +hook.until : 3]);
    for (const [a, b] of leftAlone) cover.push([+a, +b]);   // a stretch the beat map left alone on purpose (with a why) is a decision
    const naked = []; let p = 0;
    for (const [a, b] of [...cover.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).sort((x, y) => x[0] - y[0]), [duration, duration]]) { if (a - p > R.nakedMax) naked.push([p, a]); p = Math.max(p, b); }
    if (naked.length) {
      const top = naked.reduce((x, y) => (y[1] - y[0] > x[1] - x[0] ? y : x));
      warn('sfa-naked', `${naked.length} stretch(es) of face + captions only over ${R.nakedMax} s (longest ${(top[1] - top[0]).toFixed(1)} s at ${fmtTime(top[0])}; first at ${fmtTime(naked[0][0])}): break them with big text or a split, or mark the beat left_alone with a why [editing §5]`, naked[0][0]);
    }
  }
  // B10 split share: where the reel uses split, the visual takes ~50 % of the frame (time-weighted over the split graphics)
  if (graphics?.length && frame?.W && frame?.H) {
    let tot = 0, wsum = 0;
    for (const g of graphics) {
      const d = Math.max(0, (+g.off || 0) - (+g.on || 0)); if (!d) continue;
      let share = null;
      if (g.presenter?.panel && Number.isFinite(+g.presenter.panel.y) && frame.H > frame.W) share = +g.presenter.panel.y / frame.H;   // creator in a lower panel: the visual is everything above it
      else if (g.layout === 'split' && g.region) share = frame.H > frame.W ? +g.region.h / frame.H : +g.region.w / frame.W;
      if (share == null || !Number.isFinite(share)) continue;
      tot += share * d; wsum += d;
    }
    if (wsum > 0) {
      const share = tot / wsum;
      if (Math.abs(share - R.splitTarget) > R.splitTol) warn('sfa-split', `split screens give the visual ${Math.round(share * 100)} % of the frame (over ${wsum.toFixed(1)} s); the course splits at ~${Math.round(R.splitTarget * 100)} %, creator below [editing §7]`);
    }
  }
  // B10 caption colours (fill, now, emphasis, box) and the reel's font families: 2-3 colours, 3 fonts
  if (captions?.style) {
    const st = captions.style, cols = new Set([st.color, st.now, st.emph, st.box ? 'var(--card)' : null].filter(Boolean));
    if (cols.size > R.capColours) warn('sfa-colours', `captions use ${cols.size} colours (${[...cols].join(', ')}): 2-3 colours, 1-2 main + 1 accent [editing §11]`);
  }
  if (fonts) {
    const fam = new Set(Object.values(fonts).map((f) => (typeof f === 'string' ? f : f?.family)).filter(Boolean));
    if (fam.size > R.maxFonts) warn('sfa-fonts', `${fam.size} font families in the reel's design (${[...fam].join(', ')}): 3 at most, 1 bold primary, 1 caption, 1 accent used sparingly [editing §11]`);
  }
  return W;
}

/** `benefic audit <job>`: the plan (plan/beatmap.json timed on the cut's words) + gfx.json inserts / moves / hook. */
export async function auditJob(job, { strict = false, gates: forceGates = false } = {}) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words;
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  if (!words || !tl) throw new BeneficError(`No rendered cut for "${job}"`, `Run: benefic cut ${job}`);
  const plan = await readJSON(path.join(pDir, 'plan', 'beatmap.json'));
  if (!plan) throw new BeneficError('No beat map yet', `Run: benefic plan ${job} --suggest   (then write plan/beatmap.json)`);
  const [n, d] = String(tl.fps).split('/').map(Number), fps = n / (d || 1), duration = tl.frames / fps;
  const format = plan.format || (tl.height > tl.width ? '9:16' : '16:9');
  if (!LAYOUTS[format]) throw new BeneficError(`Unknown format "${format}"`, 'Use "9:16" or "16:9".');
  const L = await stageSettings('beatmap', { pDir, defaults: BEAT_DEFAULTS });
  const work = JSON.parse(JSON.stringify(plan));
  const v = validatePlan(work, words, duration, L, format, new Set());
  const structural = v.errors.filter((e) => ['coverage', 'indices', 'anchor', 'treatment'].includes(e.check));
  if (structural.length) throw new BeneficError(`The beat map has ${structural.length} structural problem(s) (${structural[0].msg})`, `Fix plan/beatmap.json and run: benefic plan ${job}`);
  const timed = timeBeats(work, words, duration, L, null);
  const gfx = (await readJSON(path.join(pDir, 'gfx', 'gfx.json'))) || {};
  const beats = timed.map((t) => { const b = plan.beats.find((x) => x.id === t.id) || {}; return { ...t, reason: b.reason, why: b.why, score: b.score, left_alone: !!b.left_alone, textLed: b.textLed, template: gfx.graphics?.[t.id]?.template || b.template || null, broll: b.broll || null }; });
  const R = { ...AUDIT_RULES, ...((await readJSON(path.join(pDir, 'plan', 'audit-rules.json'))) || {}) };
  // M31: audit what was built: the graphics stage snaps full-screen cards and B-roll onto the cuts (within 0.3 s), so a built
  // graphic / insert of the same beat (same words) takes its on/off from gfx/spec.json
  const built = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  const bIns = new Map((built?.broll || []).map((x) => [x.id, x]));
  for (const b of beats) { const g = (built?.graphics || []).find((x) => x.id === b.id && x.said === b.said) || (b.treatment === 'broll' ? bIns.get(b.id) : null); if (g && Number.isFinite(+g.on) && Number.isFinite(+g.off)) { b.on = +g.on; b.off = +g.off; } }
  const ins0 = (gfx.inserts || []).map((x) => { const s = bIns.get(String(x.id)); return s ? { ...x, on: s.on, off: s.off } : x; });
  const A = auditPlan({ beats, inserts: ins0, moves: gfx.moves || [], hook: gfx.hook || null, duration, rules: R });
  // M30 style gates (on when the style's audit.json says "gates": true, or forced)
  const G = await stageSettings('audit', { pDir, defaults: AUDIT_GATES });
  let gates = null;
  if (G.gates || forceGates) {
    const F = await readJSON(path.join(pDir, 'analysis', 'faces.json'));
    const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
    gates = styleGates({ joins: F ? jumpScores({ tl, fps, F }) : [], moves: gfx.moves || [], moments: A.moments, spec, words, F, G });
    if (!F) gates.errors.push({ check: 'joins', msg: 'no face boxes yet (analysis/faces.json): run the graphics stage first, then audit again' });
    A.errors.push(...gates.errors); A.pass = !A.errors.length;
  }
  // M48 motion gates: M47 on each rendered graphic layer (on with audit.json "motionGates": true, or --style-gates)
  let motion = null;
  if (G.motionGates || forceGates) {
    try { motion = await (await import('./motion.mjs')).motionGates(job, { force: true }); A.errors.push(...motion.errors); A.warnings.push(...motion.warnings); A.pass = !A.errors.length; }
    catch (e) { A.warnings.push({ check: 'motion', msg: `motion gates could not run: ${e.message}` }); }
  }
  if (G.sfa !== false) {   // B7: Short Form Academy warnings (B10: + re-hooks, naked A-roll, split share, caption colours, fonts)
    const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
    const rehooks = [...beats.filter((b) => plan.beats.find((x) => x.id === b.id)?.rehook).map((b) => b.on), ...(gfx.moves || []).filter((m) => m.rehook).map((m) => +m.from)];
    const leftAlone = beats.filter((b) => b.left_alone).map((b) => [b.on ?? b.start, b.off ?? b.end]);
    A.warnings.push(...sfaChecks({ moments: A.moments, moves: gfx.moves || [], hook: gfx.hook || null, joins: tl.joins || [], captions: spec?.captions || null, duration,
      words, rehooks, leftAlone, graphics: spec?.graphics || null, frame: spec ? { W: spec.W, H: spec.H } : null, fonts: spec?.design?.fonts || null, off: G.sfaOff || [] }));
  }
  if (G.pace) { try { const BD = await import('./boards.mjs'), spec = await readJSON(path.join(pDir, 'gfx', 'spec.json')); A.warnings.push(...BD.paceChecks(spec, duration, G.pace)); } catch (e) { A.warnings.push({ check: 'pace', msg: `pace bands could not be checked: ${e.message}` }); } }   // M71
  let scenes = null;   // K11 (2026-12-17): kw-scene rules (audit.json "scenes": { "on": true, ... }): auto layout, camera, same recipe, elements, events/min
  if (G.scenes?.on) { try { scenes = await (await import('./kwscenes.mjs')).sceneRulesJob(job, pDir, { motion }); if (scenes) { A.errors.push(...scenes.errors); A.warnings.push(...scenes.warnings); A.pass = !A.errors.length; } } catch (e) { A.warnings.push({ check: 'kw-scenes', msg: `scene rules could not run: ${e.message}` }); } }
  const pass = A.pass && (!strict || !A.warnings.length);
  const out = { job, at: new Date().toISOString(), pass, strict, format, gates: gates ? gates.stats : null, errors: A.errors, warnings: A.warnings, stats: A.stats, validator: v.errors.length, rules: R,
    moments: A.moments.map((m) => ({ id: m.id, on: r3(m.on), off: r3(m.off), state: m.state, component: m.component, textLed: !!m.textLed, reason: m.reason || null, score: m.score ?? null })) };
  await writeJSON(path.join(pDir, 'plan', 'audit.json'), out);
  const S = A.stats;
  const md = [`# Editorial audit: ${job}`, '', `**${pass ? 'PASS' : 'FAIL'}** · ${A.errors.length} error(s), ${A.warnings.length} warning(s)${strict ? ' (strict: warnings fail)' : ''} · ${format} · ${fmtTime(duration)}`, '',
    ...(motion ? [(await import('./motion.mjs')).formatGates(motion).split(String.fromCharCode(10)).filter((l) => !/^\s+(ERROR|WARN)/.test(l)).join(String.fromCharCode(10)), ''] : []),
    ...(scenes ? [(await import('./kwscenes.mjs')).formatScenes(scenes), ''] : []),
    ...(gates ? [`Style gates: ${gates.stats.joinsHidden}/${gates.stats.joinsToHide} visible joins hidden · ${gates.stats.faceChecked} text boxes checked against the face${gates.stats.coverage ? ` · captions ${gates.stats.coverage}` : ''}`, ''] : []),
    `${S.moments} moments (${S.graphicBeats} graphic beats, ${S.inserts} inserts, ${S.punches} punch-ins) · first change at ${S.firstChange ?? '-'} s · text-led ${Math.round(S.textLedShare * 100)} % · speaker visible ${Math.round(S.speakerVisible * 100)} % (split ${S.splitSec} s) · scores 5:${S.scores[5]} 4:${S.scores[4]} 3:${S.scores[3]} 2:${S.scores[2]} 1:${S.scores[1]} · left alone ${S.leftAlone}`, ''];
  for (const e of A.errors) md.push(`ERROR [${e.check}]${e.at != null ? ` ${fmtTime(e.at)}` : ''} ${e.msg}`);
  for (const w of A.warnings) md.push(`WARN  [${w.check}]${w.at != null ? ` ${fmtTime(w.at)}` : ''} ${w.msg}`);
  if (v.errors.length) md.push('', `(the beat-map validator also has ${v.errors.length} problem(s): see beatmap-review.md)`);
  md.push('', '| Moment | On | State | Component | Reason | Score | Text |', '|---|---|---|---|---|---|---|',
    ...A.moments.map((m) => `| ${m.id} | ${fmtTime(m.on)}–${fmtTime(m.off)} | ${m.state} | ${m.component || ''} | ${m.reason || ''} | ${m.score ?? ''} | ${m.textLed ? 'yes' : ''} |`),
    '', 'Fix the plan (plan/beatmap.json, gfx/gfx.json), never the rules. Rules: `AUDIT_RULES` in engine/lib/editorial.mjs; a job may override in plan/audit-rules.json on purpose.');
  await writeFileAtomic(path.join(pDir, 'audit-report.md'), md.join('\n') + '\n');
  log(`${pass ? '✔' : '✖'} Audit ${pass ? 'PASS' : 'FAIL'}: ${A.errors.length} error(s), ${A.warnings.length} warning(s) → audit-report.md`);
  void project;
  return { job, pass, errors: A.errors, warnings: A.warnings, stats: S, gates: gates ? gates.stats : null, motion: motion ? { on: motion.on, rows: motion.rows } : null, report: path.join(pDir, 'audit-report.md'), json: path.join(pDir, 'plan', 'audit.json') };
}
