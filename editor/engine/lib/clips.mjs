// M18 clip mining: a long recording (talk, podcast, lecture, a long take) → ranked short-form clips → child jobs.
// Ideas from claude-shorts (MIT): the five-part rubric (hook .30, standalone .25, emotion .20, value .15, payoff .10), 15-60 s,
// sweet spot 25-40 s, score ≥ 60, spread out; boundary snap (start on a sentence, end on the next . ? ! within 3 s + 0.3 s air).
//   benefic clips <job> --suggest   numbered sentences + heuristic windows → clips/candidates.md + a draft clips/clips.json
//                                   (Claude reads the transcript and scores each clip with the rubric: a judgement step)
//   benefic clips <job>             validate + snap + rank → clips/ranked.json, clips/thumbs/*.jpg, clips/sheet.jpg, clips-report.md
//                                   (the Studio's Clips tab plays each one; the user ticks the keepers → studio_wait)
//   benefic clips <job> --make C01,C03 [--format 9:16|16:9|same] [--reframe face|cursor|center|fit]
//                                   one child job per clip (projects/<job>-c01): the parent's media, proxies and transcript
//                                   hard-linked, a cut plan holding just that clip, format + reframe set; then `benefic edit`.
// Words come from the cut plan's kept segments when the parent has been cut (retakes already gone), else the whole transcript.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { FFMPEG, BeneficError, log, runOk, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime, checkJobName } from './util.mjs';
import { projectDir, loadProject, saveProject, STAGES } from './project.mjs';
import { FILLERS, norm } from './detect.mjs';
import { timestampFont } from './visuals.mjs';

export const RUBRIC = { hook: 0.30, coherence: 0.25, emotion: 0.20, value: 0.15, payoff: 0.10 };
export const CLIP_RULES = { minSec: 15, maxSec: 60, sweet: [25, 40], minScore: 60, spacingSec: 120, endSearchSec: 3, endAir: 0.3, startAir: 0.12, hardMin: 5 };
const ROT_VF = { 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' };
const r3 = (x) => Math.round(x * 1000) / 1000;

const HOOK_UP = /\b(never|nobody|no one|wrong|mistake|secret|truth|actually|stop|myth|biggest|worst|best|most people|here'?s|the reason|why|how to|what if|imagine|surprising|nobody tells|i (tested|tried|spent|learned|found|realized)|you'?re|your)\b/i;
const WEAK_OPEN = /^(so|and|but|um|uh|also|because|which|then|okay|ok|well|like|anyway|alright|right)\b/i;
const REF_OPEN = /^(he|she|they|it|this|that|those|these|there|him|her|them)\b/i;
const BACKREF = /\b(as i (said|mentioned)|like i said|earlier|going back|previous(ly)?|last time|the other (one|day)|we (just )?(talked|discussed))\b/i;
// M26 gates (Creator Skill Pack coaching-call-clips / youtube-clips): standalone clarity, sensitive content, promos
const MID_OPEN = /^(and|but|because|which|also|or|plus|whereas|although)\b/i;   // "so", "then", "anyway" = a weak opener (a note: trim the word), not a gate
const LEAD_FILL = /^((um+|uh+|er+|ah+|erm|hmm+|okay|ok|well)[,.]?\s+)+/i;
const SEE_HERE = /\b(as you can see|you can see here|this (one|slide|screen) here|right here|over here|this second one|the (first|second|third) one|number (two|three|four))\b/i;
const SENSITIVE = [
  ['health', /\b(diagnos\w*|cancer|tumou?r|depress\w*|anxiety disorder|therap(y|ist)|medication|pregnan\w*|miscarr\w*|surgery|chemo\w*|mental health|suicid\w*|rehab|addict\w*)\b/i],
  ['money trouble', /\b(debt|bankrupt\w*|broke|can'?t pay|overdra\w*|evict\w*|foreclos\w*|repossess\w*|loan shark|behind on (rent|bills))\b/i],
  ['family / private life', /\b(divorc\w*|my (ex|wife|husband|son|daughter|kids?|mum|mom|dad|father|mother)\b|custody|funeral|passed away|affair)\b/i],
  ['named third party', /\b(my client [A-Z][a-z]+|[A-Z][a-z]+'s (husband|wife|business|salary|revenue))\b/],
  ['exact private figures', /\b(my (salary|income|revenue|bank balance)|(made|earn(ed)?|lost) (exactly )?[$£€]\s?\d[\d,.]*k?)\b/i],
];
const PROMO = /\b(sponsor(ed)?|use (my )?code|promo code|discount code|affiliate link|link in (my )?bio|this week only|today only|sale ends|launch(es|ing)? on (monday|tuesday|wednesday|thursday|friday|saturday|sunday|the \d+))\b/i;

/** M26 hard gates of one clip: {out:[why], needsYes:[why], notes:[why]} (Claude's clips.json fields can clear them:
 *  "standalone": "why it still stands alone", "cleared": true (a yes was given), "sensitive" / "needsYes": "<why>"). */
export function clipGates(c, ss, score) {
  const out = [], needsYes = [], notes = [];
  const first = ss[0].text.trim().replace(LEAD_FILL, ''), all = ss.map((s) => s.text).join(' ');
  if (WEAK_OPEN.test(first) && !MID_OPEN.test(first)) notes.push(`weak opener "${first.split(/\s+/)[0]}": trim it in the child's cut`);
  // standalone clarity: a clip that opens mid-thought or leans on earlier context is out (whatever the total)
  const mid = [];
  if (MID_OPEN.test(first)) mid.push(`opens mid-thought ("${first.split(/\s+/).slice(0, 4).join(' ')}…")`);
  if (REF_OPEN.test(first)) mid.push(`opens on a pronoun with nothing before it ("${first.split(/\s+/).slice(0, 4).join(' ')}…")`);
  if (/^[a-z]/.test(ss[0].text.trim())) mid.push('starts inside a sentence (no capital)');
  const br = BACKREF.exec(all) || SEE_HERE.exec(all); if (br) mid.push(`depends on earlier context / the screen ("${br[0]}")`);
  if (Number.isFinite(c.scores?.coherence) && c.scores.coherence < 60) mid.push(`standalone coherence ${c.scores.coherence} < 60`);
  if (mid.length) { if (c.standalone && String(c.standalone).trim().length >= 12) notes.push(`standalone cleared by Claude: ${c.standalone} (flags: ${mid.join('; ')})`); else out.push(`standalone clarity: ${mid.join('; ')}`); }
  // sensitive content: someone's private life is not the speaker's to broadcast without a yes
  const hits = SENSITIVE.filter(([, re]) => re.test(all)).map(([k, re]) => `${k} ("${re.exec(all)[0]}")`);
  if (c.sensitive) out.push(`sensitive (Claude): ${c.sensitive === true ? 'marked sensitive' : c.sensitive}`);
  if (c.needsYes) needsYes.push(String(c.needsYes === true ? 'needs the other person\'s yes' : c.needsYes));
  if (hits.length) { if (c.cleared) notes.push(`sensitive words cleared (a yes was given): ${hits.join(', ')}`); else needsYes.push(`sensitive content: ${hits.join(', ')}`); }
  const pr = PROMO.exec(all); if (pr && !c.cleared) out.push(`promo / dated offer ("${pr[0]}"): left out unless the creator asks`);
  if (score != null && score < CLIP_RULES.minScore && !c.keep) out.push(`score ${score} < ${CLIP_RULES.minScore}`);
  return { out, needsYes, notes };
}

/** M26 auto hook-to-front: the strongest line of the clip (not its first) that stands on its own, as an OPTION.
 *  Claude may name it ("hookLine": "S014"); "hookToFront": true uses it in the child's cut plan (hook first, then the
 *  clip from its start; "hookRepeat": true keeps the line in its natural place too). */
export function hookToFront(c, ss) {
  const score = (s, k) => {
    const t = s.text.trim(), n = s.words.length, why = [];
    let h = 0;
    if (HOOK_UP.test(t)) { h += 3; why.push('hook word'); }
    if (/\d|%|[$£€]/.test(t)) { h += 2; why.push('a number'); }
    if (/\?\s*$/.test(t)) { h += 1; why.push('a question'); }
    if (/\b(not|never|stop|wrong|instead|actually|the (only|real) )/i.test(t)) { h += 2; why.push('contrarian / a claim'); }
    if (n >= 5 && n <= 18) { h += 2; why.push(`${n} words`); } else if (n > 26) h -= 2;
    if (k === ss.length - 1) { h += 1; why.push('the payoff line'); }
    if (MID_OPEN.test(t) || REF_OPEN.test(t) || /^[a-z]/.test(t)) { h -= 6; why.push('does not stand alone'); } else if (WEAK_OPEN.test(t.replace(LEAD_FILL, ''))) h -= 2;
    if (BACKREF.test(t) || SEE_HERE.test(t)) h -= 6;
    return { h, why };
  };
  let best = null;
  ss.forEach((s, k) => {
    if (!k) return;
    const named = c.hookLine && sid(s.n) === String(c.hookLine).toUpperCase();
    const r = score(s, k);
    if (named || (r.h >= 5 && (!best || r.h > best.h))) best = { s, h: named ? 99 : r.h, why: named ? ['named by Claude (hookLine)'] : r.why, named };
  });
  if (!best) return { use: false, sentence: null, note: 'no later line stands alone strongly enough: the opening (or the 9:16 text hook) carries it' };
  const firstScore = score(ss[0], 0).h;
  if (!best.named && best.h <= firstScore) return { use: false, sentence: null, note: `the opening line is already the strongest (${firstScore} vs ${best.h})` };
  return { use: !!c.hookToFront, sentence: sid(best.s.n), clip: best.s.clip, w0: best.s.w0, w1: best.s.w1, start: r3(best.s.t0), end: r3(best.s.t1), text: best.s.text, strength: best.h, why: best.why.join(', '), repeat: !!c.hookRepeat };
}

async function load(job) {
  const pDir = projectDir(job);
  const project = await readJSON(path.join(pDir, 'project.json'));
  if (!project) throw new BeneficError(`No project "${job}"`, `Run: benefic intake ${job}`);
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  if (!media) throw new BeneficError(`${job} has no intake`, `Run: benefic intake ${job}`);
  const plan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  const clips = [];
  for (const id of media.rawOrder || []) {
    const w = await readJSON(path.join(pDir, 'analysis', 'words', `${id}.json`));
    if (!w) throw new BeneficError(`${job}: no transcript for ${id}`, `Run: benefic transcribe ${job}`);
    clips.push({ id, asset: media.assets.find((a) => a.id === id), words: w.words });
  }
  return { job, pDir, project, media, plan, clips };
}

/** The word stream clips are mined from: kept words of the cut plan (if any), else all words. */
function streamOf(J, from) {
  const useCut = from === 'cut' || (from !== 'raw' && J.plan?.segments?.length && ['done', 'approved'].includes(J.project.stages?.cut?.status));
  const out = [];
  for (const c of J.clips) {
    let keep = null;
    if (useCut) { keep = new Set(); for (const s of J.plan.segments.filter((x) => x.clip === c.id && Array.isArray(x.words))) for (let i = s.words[0]; i <= s.words[1]; i++) keep.add(i); }
    for (const w of c.words) if (!keep || keep.has(w.i)) out.push({ ...w, clip: c.id });
  }
  return { words: out, from: useCut ? 'cut' : 'raw' };
}

/** Sentences: break after . ? ! or a pause over 1.2 s (and always between clips). */
export function sentencesOf(words) {
  const S = []; let cur = [];
  const flush = () => { if (cur.length) { S.push({ n: S.length + 1, clip: cur[0].clip, w0: cur[0].i, w1: cur[cur.length - 1].i, t0: cur[0].start, t1: cur[cur.length - 1].end, words: cur, text: cur.map((w) => w.text).join(' ') }); cur = []; } };
  for (let k = 0; k < words.length; k++) {
    const w = words[k], nx = words[k + 1];
    if (cur.length && (w.clip !== cur[0].clip || w.i !== cur[cur.length - 1].i + 1 && w.start - cur[cur.length - 1].end > 0.6)) flush();
    cur.push(w);
    if (/[.?!]["”')\]]*$/.test(w.text) || !nx || nx.clip !== w.clip || nx.start - w.end > 1.2) flush();
  }
  flush();
  return S;
}
const sid = (n) => `S${String(n).padStart(3, '0')}`;

/** Cheap signals for a window of sentences (a starting point for Claude, never the score). */
function heuristics(ss) {
  const first = ss[0].text, last = ss[ss.length - 1].text, all = ss.map((s) => s.text).join(' ');
  const dur = ss[ss.length - 1].t1 - ss[0].t0, words = ss.reduce((a, s) => a + s.words.length, 0);
  const fill = ss.reduce((a, s) => a + s.words.filter((w) => FILLERS.has(norm(w.text))).length, 0) / Math.max(1, words);
  const why = []; let h = 50;
  if (HOOK_UP.test(first)) { h += 12; why.push('hook word'); }
  if (/\d/.test(first)) { h += 8; why.push('number in the opening'); }
  if (/\?\s*$/.test(first)) { h += 6; why.push('opens on a question'); }
  if (WEAK_OPEN.test(first)) { h -= 14; why.push('weak opener'); }
  if (REF_OPEN.test(first)) { h -= 12; why.push('opens on a pronoun'); }
  if (BACKREF.test(all)) { h -= 15; why.push('refers back'); }
  if (!/[.?!]["”')\]]*$/.test(last)) { h -= 10; why.push('ends mid-sentence'); }
  if (dur >= CLIP_RULES.sweet[0] && dur <= CLIP_RULES.sweet[1]) { h += 6; why.push('sweet-spot length'); }
  const wps = words / Math.max(1, dur);
  if (wps < 1.6) { h -= 8; why.push('slow'); } else if (wps > 2.4) h += 3;
  if (fill > 0.05) { h -= 8; why.push(`${Math.round(fill * 100)} % fillers`); }
  return { h: Math.round(h), dur: r3(dur), why };
}

// ---------- suggest ----------
export async function clipsSuggest(job, { from = 'auto', top = 30, draft = 12 } = {}) {
  const J = await load(job);
  const { words, from: used } = streamOf(J, from);
  const S = sentencesOf(words);
  if (!S.length) throw new BeneficError(`${job}: no sentences`, 'Is the transcript empty?');
  const total = words.length ? words[words.length - 1].end - words[0].start : 0;
  // every window of whole sentences 15-60 s, heuristics, then greedy non-overlapping picks
  const wins = [];
  for (let a = 0; a < S.length; a++) for (let b = a; b < S.length && S[b].clip === S[a].clip; b++) {
    const dur = S[b].t1 - S[a].t0; if (dur > CLIP_RULES.maxSec) break; if (dur < CLIP_RULES.minSec) continue;
    wins.push({ a, b, ...heuristics(S.slice(a, b + 1)) });
  }
  wins.sort((x, y) => y.h - x.h || Math.abs(x.dur - 32) - Math.abs(y.dur - 32));
  const picked = [];
  for (const w of wins) { if (picked.some((p) => !(w.b < p.a || w.a > p.b))) continue; picked.push(w); if (picked.length >= top) break; }
  picked.sort((x, y) => x.a - y.a);
  const dir = await ensureDir(path.join(J.pDir, 'clips'));
  const md = [`# Clip candidates: ${job}`, '',
    `${S.length} sentences, ${fmtTime(total)} of speech, mined from the ${used === 'cut' ? 'cut (kept words only: retakes already removed)' : 'whole transcript'}.`, '',
    '**Your job (Claude):** read the sentences, pick 8-12 clips that stand alone, and score each one 0-100 on the rubric in `clips/clips.json`',
    '(hook .30 · standalone coherence .25 · emotion .20 · value density .15 · payoff .10; see `.claude/skills/clips`). Change `from` / `to` to whole',
    'sentences; give each a `title` and two `hooks` (on-screen lines that do NOT repeat the first spoken words) and a one-line `why`. The',
    'windows below are only a cheap starting point (opening words, back-references, length): never their score.', '',
    '## Windows (heuristic, in order of time)', '', '| From | To | Length | Signals | Opening |', '|---|---|---|---|---|',
    ...picked.map((w) => `| ${sid(S[w.a].n)} | ${sid(S[w.b].n)} | ${w.dur.toFixed(0)} s | ${w.h} · ${w.why.join(', ') || '-'} | ${S[w.a].text.slice(0, 80).replace(/\|/g, '/')} |`),
    '', '## Sentences', '', ...S.map((s) => `${sid(s.n)} [${fmtTime(s.t0)}${J.clips.length > 1 ? ` ${s.clip}` : ''}] ${s.text}`), ''];
  await writeFileAtomic(path.join(dir, 'candidates.md'), md.join('\n'));
  await writeJSON(path.join(dir, 'sentences.json'), { job, from: used, sentences: S.map(({ words: _w, ...s }) => s) });
  const cf = path.join(dir, 'clips.json');
  if (!exists(cf)) {
    const best = [...picked].sort((x, y) => y.h - x.h).slice(0, draft).sort((x, y) => x.a - y.a);
    await writeJSON(cf, { job, from: used, rubric: RUBRIC, _about: 'Claude fills scores (0-100 each), title, hooks [2], why; from/to are sentence ids (S012). keep:true keeps a clip under 60.',
      clips: best.map((w, k) => ({ id: `C${String(k + 1).padStart(2, '0')}`, from: sid(S[w.a].n), to: sid(S[w.b].n), scores: { hook: null, coherence: null, emotion: null, value: null, payoff: null }, title: '', hooks: ['', ''], why: '' })) });
  }
  log(`  ${S.length} sentences, ${picked.length} windows → clips/candidates.md (score them in clips/clips.json)`);
  return { job, from: used, sentences: S.length, windows: picked.length, candidates: path.join(dir, 'candidates.md'), clips: cf };
}

// ---------- build: validate, snap, rank, thumbnails ----------
/** Start on the sentence's first word (a little air, never into the previous word); end on . ? ! (up to 3 s further), + 0.3 s air. */
export function snapClip(S, a, b, allWords) {
  const byClip = allWords.filter((w) => w.clip === S[a].clip);
  const idx = new Map(byClip.map((w, k) => [w.i, k]));
  let first = idx.get(S[a].w0), last = idx.get(S[b].w1);
  const ended = (w) => /[.?!]["”')\]]*$/.test(w.text);
  let extended = 0;
  if (!ended(byClip[last])) { for (let k = last + 1; k < byClip.length && byClip[k].end - byClip[last].end <= CLIP_RULES.endSearchSec; k++) if (ended(byClip[k])) { extended = k - last; last = k; break; } }
  const prev = byClip[first - 1], next = byClip[last + 1];
  const start = Math.max(prev ? (prev.end + byClip[first].start) / 2 : 0, byClip[first].start - CLIP_RULES.startAir);
  const end = Math.min(next ? (byClip[last].end + next.start) / 2 : byClip[last].end + CLIP_RULES.endAir, byClip[last].end + CLIP_RULES.endAir);
  return { clip: S[a].clip, w0: byClip[first].i, w1: byClip[last].i, start: r3(start), end: r3(end), extended, endsClean: ended(byClip[last]) };
}

export async function clipsBuild(job, { thumbs = true } = {}) {
  const J = await load(job);
  const cfg = await readJSON(path.join(J.pDir, 'clips', 'clips.json'));
  if (!cfg) throw new BeneficError(`${job}: no clips/clips.json`, `Run: benefic clips ${job} --suggest`);
  const { words } = streamOf(J, cfg.from || 'auto');
  const S = sentencesOf(words), byId = new Map(S.map((s, k) => [sid(s.n), k]));
  const errors = [], out = [];
  for (const c of cfg.clips || []) {
    const a = byId.get(c.from), b = byId.get(c.to);
    if (a == null || b == null || b < a) { errors.push(`${c.id}: from/to (${c.from}..${c.to}) are not sentence ids in order`); continue; }
    if (S[a].clip !== S[b].clip) { errors.push(`${c.id}: crosses from ${S[a].clip} into ${S[b].clip}`); continue; }
    const sc = c.scores || {}, miss = Object.keys(RUBRIC).filter((k) => !(Number.isFinite(sc[k]) && sc[k] >= 0 && sc[k] <= 100));
    if (miss.length) { errors.push(`${c.id}: score ${miss.join(', ')} (0-100) missing`); continue; }
    const score = Math.round(Object.entries(RUBRIC).reduce((t, [k, wt]) => t + sc[k] * wt, 0) * 10) / 10;
    const snap = snapClip(S, a, b, words), dur = r3(snap.end - snap.start);
    const warn = [];
    if (dur < CLIP_RULES.hardMin || dur > CLIP_RULES.maxSec + 5) errors.push(`${c.id}: ${dur.toFixed(1)} s (must be ${CLIP_RULES.hardMin}-${CLIP_RULES.maxSec} s)`);
    else if (dur < CLIP_RULES.minSec || dur > CLIP_RULES.maxSec) warn.push(`${dur.toFixed(0)} s (aim for ${CLIP_RULES.minSec}-${CLIP_RULES.maxSec})`);
    if (!snap.endsClean) warn.push('ends mid-sentence (no . ? ! within 3 s)');
    if (snap.extended) warn.push(`end extended ${snap.extended} word(s) to finish the sentence`);
    if (score < CLIP_RULES.minScore && !c.keep) warn.push(`score ${score} < ${CLIP_RULES.minScore}: dropped (keep: true to keep it)`);
    const hooks = (c.hooks || []).filter(Boolean);
    const opening = S[a].words.slice(0, 6).map((w) => norm(w.text)).join(' ');
    for (const hk of hooks) if (opening && norm(hk.split(/\s+/).slice(0, 4).join(' ')) && opening.startsWith(hk.split(/\s+/).slice(0, 4).map(norm).join(' '))) warn.push(`hook "${hk}" repeats the first spoken words`);
    const text = S.slice(a, b + 1).map((s) => s.text).join(' ');
    const gates = clipGates(c, S.slice(a, b + 1), score), hookFront = hookToFront(c, S.slice(a, b + 1));   // M26
    for (const nt of gates.notes) warn.push(nt);
    out.push({ id: c.id, score, scores: sc, title: c.title || '', hooks, why: c.why || '', from: c.from, to: c.to, ...snap, dur, text, keep: !!c.keep, dropped: score < CLIP_RULES.minScore && !c.keep, warn, gates, hookFront });
  }
  // overlaps and spacing (claude-shorts: at least 2 minutes apart in the source)
  for (const x of out) for (const y of out) if (x.id < y.id && x.clip === y.clip) {
    const ov = Math.min(x.end, y.end) - Math.max(x.start, y.start);
    if (ov > 0.2 * Math.min(x.dur, y.dur)) errors.push(`${x.id} and ${y.id} overlap by ${ov.toFixed(0)} s`);
    else if (Math.abs(x.start - y.start) < CLIP_RULES.spacingSec) { x.warn.push(`within ${CLIP_RULES.spacingSec / 60} min of ${y.id}`); }
  }
  // M26 hard gates: a clip that fails one is "left out (why)"; one that needs someone's yes waits on "needs a yes first"
  const gated = (x) => x.gates.out.some((g) => !/^score /.test(g));
  const ranked = out.filter((x) => !x.dropped && !gated(x) && !x.gates.needsYes.length).sort((x, y) => y.score - x.score).map((x, k) => ({ ...x, rank: k + 1 }));
  const dropped = out.filter((x) => x.dropped && !gated(x));
  const leftOut = out.filter((x) => gated(x) || x.dropped).map(({ text: _t, ...x }) => ({ ...x, why: x.gates.out.length ? x.gates.out : [`score ${x.score} < ${CLIP_RULES.minScore}`] }));
  const needsYes = out.filter((x) => !gated(x) && !x.dropped && x.gates.needsYes.length).map(({ text: _t, ...x }) => ({ ...x, why: x.gates.needsYes }));
  const dir = path.join(J.pDir, 'clips');
  if (thumbs && !errors.length) {
    const td = await ensureDir(path.join(dir, 'thumbs'));
    for (const x of ranked) {
      const a = J.clips.find((c) => c.id === x.clip).asset, rot = (((Number(J.plan?.clips?.[x.clip]?.rotate || 0)) % 360) + 360) % 360;
      const src = a.outputs?.proxy ? path.join(J.pDir, a.outputs.proxy) : a.path, vo = (a.probe.video?.startTime ?? 0) - (a.probe.audio?.[0]?.startTime ?? 0);
      const ts = [x.start + 1, (x.start + x.end) / 2, x.end - 1].map((t) => Math.max(0, t + vo));
      const tiles = ts.map((t, k) => path.join(td, `${x.id}-${k}.jpg`));
      for (let k = 0; k < 3; k++) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', ts[k].toFixed(3), '-i', src, '-frames:v', '1', '-vf', `${ROT_VF[rot] || ''}scale=-2:240`, tiles[k]], `thumb ${x.id}`);
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', tiles[0], '-i', tiles[1], '-i', tiles[2], '-filter_complex', 'hstack=3', path.join(td, `${x.id}.jpg`)], `thumb ${x.id}`);
      for (const t of tiles) await fsp.rm(t, { force: true });
      x.thumb = `clips/thumbs/${x.id}.jpg`;
    }
    if (ranked.length) {
      const ins = ranked.flatMap((x) => ['-i', path.join(J.pDir, x.thumb)]), font = timestampFont();
      for (const x of ranked) await fsp.writeFile(path.join(td, `${x.id}.txt`), `#${x.rank} ${x.id}  ${x.score}  ${x.title}`);
      // labels from text files (cwd = thumbs/): no quoting trouble with titles; the engine's font (fontconfig has no default here)
      const lab = ranked.map((x, k) => (font ? `[${k}]drawtext=fontfile='${font}':expansion=none:textfile=${x.id}.txt:x=10:y=10:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6[t${k}]` : `[${k}]null[t${k}]`)).join(';');
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...ins, '-filter_complex', `${lab};${ranked.map((_, k) => `[t${k}]`).join('')}${ranked.length > 1 ? `vstack=${ranked.length}` : 'null'}`, '-frames:v', '1', path.join(dir, 'sheet.jpg')], 'clips sheet', { cwd: td });
      for (const x of ranked) await fsp.rm(path.join(td, `${x.id}.txt`), { force: true });
    }
  }
  const total = words.length ? words[words.length - 1].end - words[0].start : 0;
  await writeJSON(path.join(dir, 'ranked.json'), { job, at: new Date().toISOString(), from: cfg.from, rubric: RUBRIC, rules: CLIP_RULES, sourceSec: r3(total), clips: ranked, dropped, leftOut, needsYes, errors });
  const md = [`# Clips: ${job}`, '', `**${errors.length ? `FAIL, ${errors.length} problem(s)` : 'PASS'}** · ${ranked.length} clip(s) ranked from ${fmtTime(total)} (${dropped.length} under ${CLIP_RULES.minScore})`, ''];
  for (const e of errors) md.push(`FAIL ${e}`);
  md.push('', '| # | Clip | Score | Hook | Coh. | Emo. | Value | Payoff | Source | Length | Title |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const x of ranked) md.push(`| ${x.rank} | ${x.id} | **${x.score}** | ${x.scores.hook} | ${x.scores.coherence} | ${x.scores.emotion} | ${x.scores.value} | ${x.scores.payoff} | ${fmtTime(x.start)}–${fmtTime(x.end)} | ${x.dur.toFixed(0)} s | ${x.title} |`);
  for (const x of ranked) {
    md.push('', `### #${x.rank} ${x.id}: ${x.title} (${x.score})`, `Hooks: ${x.hooks.map((h) => `"${h}"`).join(' / ') || '-'}  `, `Why: ${x.why}  `, `> ${x.text}`);
    const hf = x.hookFront;
    md.push(hf?.sentence ? `Hook to front (M26${hf.use ? ', USED' : ', option: "hookToFront": true'}): ${hf.sentence} "${hf.text}" (${hf.why})` : `Hook to front: none (${hf?.note || 'no line'})`);
    for (const w of x.warn) md.push(`CHECK ${w}`);
  }
  md.push('', `## Needs a yes first (${needsYes.length})`, '', needsYes.length ? 'Sensitive or someone else\'s: ask before posting, then set "cleared": true in clips/clips.json.' : '_None._', ...needsYes.map((x) => `- ${x.id} "${x.title}" (${x.score}, ${fmtTime(x.start)}-${fmtTime(x.end)}): ${x.why.join('; ')}`));
  md.push('', `## Left out (${leftOut.length})`, '', leftOut.length ? 'Each with why. Standalone clarity is a hard gate whatever the score (give "standalone": "<why it stands alone>" only when it truly does).' : '_None._', ...leftOut.map((x) => `- ${x.id} "${x.title}" (${x.score}, ${fmtTime(x.start)}-${fmtTime(x.end)}): ${x.why.join('; ')}`));
  if (exists(path.join(dir, 'sheet.jpg'))) md.push('', 'Sheet: `clips/sheet.jpg` (start / middle / end of every clip). Pick in the Studio (Clips tab), then `benefic clips ' + job + ' --make C01,C03`.');
  await writeFileAtomic(path.join(J.pDir, 'clips-report.md'), md.join('\n') + '\n');
  log(`${errors.length ? '✖' : '✔'} Clips: ${ranked.length} ranked${dropped.length ? `, ${dropped.length} under ${CLIP_RULES.minScore}` : ''}${errors.length ? `, ${errors.length} problem(s)` : ''} → clips-report.md`);
  return { job, pass: !errors.length, errors, clips: ranked.map(({ text: _t, ...x }) => x), dropped: dropped.length, leftOut, needsYes, report: path.join(J.pDir, 'clips-report.md') };
}

// ---------- make: child jobs ----------
export const LINK_DIRS = ['proxies', path.join('analysis', 'audio'), path.join('analysis', 'peaks'), path.join('analysis', 'filmstrips'), path.join('analysis', 'words'), path.join('analysis', 'transcripts'), path.join('analysis', 'face'), path.join('analysis', 'reframe'), path.join('analysis', 'vad')];
export const COPY_FILES = [path.join('analysis', 'media.json'), path.join('analysis', 'sync.json'), path.join('analysis', 'cut-detect.json'), 'intake-report.md'];
export async function linkTree(src, dst) {
  if (!exists(src)) return 0;
  await ensureDir(dst); let n = 0;
  for (const e of await fsp.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { n += await linkTree(s, d); continue; }
    if (exists(d)) continue;
    try { fs.linkSync(s, d); } catch { await fsp.copyFile(s, d); }   // same drive: a hard link (no copy); else a copy
    n++;
  }
  return n;
}

/** M26: the hook line's words played first, then the clip from its start (the line removed from its natural place
 *  unless hookFront.repeat: then it is heard again there, as a landing). */
export function hookSegments(segments, hf, id) {
  const hook = { clip: hf.clip, words: [hf.w0, hf.w1], why: `${id}: hook to the front (${hf.sentence} "${String(hf.text).slice(0, 60)}")` };
  if (hf.repeat) return [hook, ...segments];
  const rest = [];
  for (const sg of segments) {
    if (sg.clip !== hf.clip || sg.words[1] < hf.w0 || sg.words[0] > hf.w1) { rest.push(sg); continue; }
    const part = (a, b) => { const p = { ...sg, words: [a, b] }; if (sg.drop) { p.drop = sg.drop.filter((d) => (Array.isArray(d) ? d[0] >= a && d[1] <= b : d >= a && d <= b)); if (!p.drop.length) delete p.drop; } return p; };
    if (sg.words[0] < hf.w0) rest.push(part(sg.words[0], hf.w0 - 1));
    if (sg.words[1] > hf.w1) rest.push(part(hf.w1 + 1, sg.words[1]));
  }
  return [hook, ...rest];
}

export async function clipsMake(job, ids, { format = '9:16', reframe = 'face', force = false } = {}) {
  const J = await load(job);
  const R = await readJSON(path.join(J.pDir, 'clips', 'ranked.json'));
  if (!R) throw new BeneficError(`${job}: no ranked clips`, `Run: benefic clips ${job}`);
  if (R.errors?.length) throw new BeneficError(`${job}: clips-report.md has problems`, 'Fix clips/clips.json and run benefic clips again.');
  const want = ids.map((x) => String(x).toUpperCase());
  const made = [];
  for (const id of want) {
    const gatedC = R.needsYes?.find((x) => x.id === id) || R.leftOut?.find((x) => x.id === id);
    const c = R.clips.find((x) => x.id === id) || R.dropped?.find((x) => x.id === id) || (force ? gatedC : null);
    if (!c && gatedC) throw new BeneficError(`${job}: ${id} is ${R.needsYes?.some((x) => x.id === id) ? 'waiting on a yes' : 'left out'} (${gatedC.why.join('; ')})`, 'See clips-report.md; fix or clear it in clips/clips.json and run benefic clips again (or --force to make it anyway).');
    if (!c) throw new BeneficError(`${job}: no clip ${id}`, `Clips: ${R.clips.map((x) => x.id).join(', ')}`);
    const child = checkJobName(`${job}-${id.toLowerCase()}`);
    const cDir = projectDir(child);
    if (exists(path.join(cDir, 'project.json')) && !force) throw new BeneficError(`${child} already exists`, 'Use --force to rebuild its plan (its later stages go stale).');
    await ensureDir(cDir);
    let linked = 0;
    for (const d of LINK_DIRS) linked += await linkTree(path.join(J.pDir, d), path.join(cDir, d));
    for (const f of COPY_FILES) if (exists(path.join(J.pDir, f))) { await ensureDir(path.dirname(path.join(cDir, f))); await fsp.copyFile(path.join(J.pDir, f), path.join(cDir, f)); }
    // the cut plan: the parent's kept segments inside the clip (its retakes already decided), else the clip as one segment
    const inside = (J.plan?.segments || []).filter((s) => s.clip === c.clip && Array.isArray(s.words) && s.words[1] >= c.w0 && s.words[0] <= c.w1).map((s) => ({ ...s, words: [Math.max(s.words[0], c.w0), Math.min(s.words[1], c.w1)], why: `${id}: ${s.why || ''}`.trim() }));
    let segments = R.from === 'cut' && inside.length ? inside : [{ clip: c.clip, words: [c.w0, c.w1], why: `${id} (${fmtTime(c.start)}-${fmtTime(c.end)} of ${job})` }];
    const hf = c.hookFront;
    if (hf?.use && hf.sentence) segments = hookSegments(segments, hf, id);   // M26: the strongest line first
    const a = J.clips.find((x) => x.id === c.clip).asset, rot = (((Number(J.plan?.clips?.[c.clip]?.rotate || 0)) % 360) + 360) % 360;
    let sw = a.probe.video.width, sh = a.probe.video.height; if (rot % 180 === 90) [sw, sh] = [sh, sw];
    const fmt = format === 'same' ? null : format;
    const plan = {
      job: child, created: new Date().toISOString(), settings: J.plan?.settings || { maxPause: 0.5, preAir: 0.08, postAir: 0.12, cutBursts: true, backup: 'auto', fadeMs: 8 },
      segments, cuts: [], audio: [], clips: J.plan?.clips || {},
      ...(fmt ? { format: fmt } : {}), ...(fmt && sw / sh > 1.01 * fmt.split(':').map(Number).reduce((p, q) => p / q) ? { reframe: { mode: reframe } } : {}),
      from: { job, clip: id, title: c.title, hooks: c.hooks, start: c.start, end: c.end, score: c.score, ...(hf?.use && hf.sentence ? { hookFront: { sentence: hf.sentence, text: hf.text, words: [hf.w0, hf.w1], repeat: hf.repeat } } : {}) },
      reviewedBy: `benefic clips --make (${new Date().toISOString().slice(0, 10)}): the clip as mined; run benefic cut ${child} --dry and read cut-review.md`,
    };
    await ensureDir(path.join(cDir, 'plan'));
    await writeJSON(path.join(cDir, 'plan', 'cut-plan.json'), plan);
    await writeJSON(path.join(cDir, 'clip.json'), { parent: job, id, title: c.title, hooks: c.hooks, why: c.why, score: c.score, scores: c.scores, source: { clip: c.clip, start: c.start, end: c.end, words: [c.w0, c.w1] } });
    const p = await loadProject(child);
    p.inbox = J.project.inbox; p.parent = { job, clip: id };
    for (const [k] of STAGES) p.stages[k] = { status: 'todo' };
    p.stages.intake = { ...J.project.stages.intake, note: `from ${job} (${id}): media hard-linked` };
    p.stages.transcribe = { ...J.project.stages.transcribe, note: `from ${job}` };
    await saveProject(p);
    made.push({ id, job: child, segments: segments.length, sec: c.dur, format: fmt || 'same', reframe: plan.reframe?.mode || null, linked });
    log(`  ${id} → ${child}: ${segments.length} segment(s), ${c.dur.toFixed(0)} s${plan.reframe ? `, ${fmt} reframe ${plan.reframe.mode}` : ''} (${linked} files linked)`);
  }
  // remember what was made (the Studio's Clips tab shows it)
  const pf = path.join(J.pDir, 'clips', 'picks.json'), picks = (await readJSON(pf)) || { picks: [], made: [] };
  for (const m of made) { picks.made = picks.made.filter((x) => x.id !== m.id); picks.made.push({ ...m, at: new Date().toISOString() }); }
  await writeJSON(pf, picks);
  return { job, made };
}
