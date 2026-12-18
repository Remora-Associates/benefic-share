// M6 Beat map & scene plan: what appears on screen, and when, decided (and approved) before anything is built.
//   benefic plan <job> --suggest   numbered words of the cut by sentence + candidates (counts, lists, names, numbers,
//                                  B-roll matches) + music beat grids + an all-face draft plan/beatmap.json
//   benefic plan <job>             re-base on the current cut if it changed, validate against the ceilings
//                                  (presets/default/beatmap.json), time every beat, storyboard stills over real frames
//
// plan/beatmap.json (Claude writes it; word numbers are the cut's words, conform/words.json):
//   { "format": "9:16",
//     "music": { "asset": "mus01-track", "offset": 0, "snap": true },            (optional)
//     "beats": [
//       { "id": "B01", "first": 0, "last": 12, "treatment": "face", "why": "..." },
//       { "id": "B02", "first": 13, "last": 24, "treatment": "overlay", "kind": "count", "anchor": 18, "count": 2,
//         "items": [ { "text": "physical product", "word": 19 }, { "text": "functional product", "word": 23 } ],
//         "options": [ { "id": "A", "layout": "lower", "look": "two stacked pills" }, { "id": "B", "layout": "top", "look": "split card" } ],
//         "pick": "A", "why": "He says two products: show both, each on its word." },
//       { "id": "B05", "first": 60, "last": 70, "treatment": "broll", "kind": "cutaway", "anchor": 61,
//         "broll": { "asset": "brl01-cutaway", "query": "furniture showroom" }, "layout": "full", "why": "..." },
//       { "id": "B07", "first": 71, "last": 90, "treatment": "picture", "why": "...",                       (M30 picture slot)
//         "slot": { "anchor": "overhead", "aspect": "16:9", "layout": "single", "pictures": [ { "asset": "...", "from": 72 }, { "query": "...", "from": "cap-w80" } ] } } ] }
// Treatments: face (default) · overlay (face stays fully visible) · fullscreen (graphic hides or splits the face) · broll ·
// picture (M30: pictures in a box by the head, switched on phrases; the full shape is in engine/lib/slots.mjs).
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, BeneficError, log, runOk, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime, canvasSize } from './util.mjs';
import { stageSettings } from './preset.mjs';
import { projectDir, inboxDir, loadProject, saveProject } from './project.mjs';
import { timestampFont } from './visuals.mjs';
import { beatGrid, gridStale, strongHits } from './musicbeats.mjs';
import { assetRefs } from './assetref.mjs';
import { FILLERS } from './detect.mjs';
import { checkPictureBeat, timeSlot, ensureHead, slotGeometry, pictureWord } from './slots.mjs';
import { BOARD_KINDS, checkKitBeat, kitItemExtras } from './cardkit.mjs';

// ---------- the ceilings (the user changes them on purpose; Claude never edits them to make a plan pass) ----------
export const BEAT_DEFAULTS = {
  maxGraphicsPerMin: 6, maxGraphicShare: 0.35, maxSentenceShare: 0.5, minCleanGap: 3.0, maxBareStretch: 15.0,
  minGraphicDur: 1.4, maxGraphicDur: 8.0, minItemGap: 0.34, maxItems: 6, lead: 0.12, tail: 0.6, minWhyChars: 12,
  snapToBeat: 0.15,
  minPictureHold: 0.5, maxPictureDur: 12,   // M30 picture slots: each picture on screen at least this long; one slot beat at most this long
  maxBoardDur: 40, maxBoardItems: 12,   // M30 boards (ranking, tier list, T-chart, if/then, numbered list): one board holds a whole list
};
export const LAYOUTS = {
  '9:16': { overlay: ['top', 'center', 'lower'], fullscreen: ['split', 'full'], broll: ['full', 'split'] },
  '16:9': { overlay: ['float', 'panel'], fullscreen: ['split', 'full'], broll: ['full', 'split'] },
};
const REGION = {   // where each layout's graphic sits (fractions of the frame): used for the storyboard mock-ups
  '9:16': { top: [0.08, 0.10, 0.84, 0.22], center: [0.08, 0.38, 0.84, 0.22], lower: [0.08, 0.55, 0.84, 0.18], split: [0, 0, 1, 0.5], full: [0, 0, 1, 1] },
  '16:9': { float: [0.6, 0.1, 0.35, 0.42], panel: [0.52, 0.08, 0.44, 0.78], split: [0.5, 0, 0.5, 1], full: [0, 0, 1, 1] },
};
const ANCHOR_FILLER = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'so', 'but', 'or', 'in', 'on', 'at', 'is', 'it', 'i', 'that', 'this', 'for', 'with', ...FILLERS]);
const NUMBER_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ORDINALS = /^(first(ly)?|second(ly)?|third(ly)?|fourth|fifth|lastly|finally|next)$/;
const clean = (t) => String(t).toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}'%$£€.]/gu, '').replace(/\.$/, '');

async function limits(pDir) {
  // 2026-12-13: a deliberate per-job change (like plan/audit-rules.json) = plan/beatmap-limits.json, only with the user's OK, said in the report
  const job = pDir ? await readJSON(path.join(pDir, 'plan', 'beatmap-limits.json')) : null;
  return stageSettings('beatmap', { pDir, job, defaults: BEAT_DEFAULTS, about: 'Benefic beat-map ceilings (M6). Change on purpose; Claude never edits these to make a plan pass. profile.json "beatmap" and the job style preset (presets/<style>/beatmap.json) override.' });
}

async function loadCut(job) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  if (!['done', 'approved'].includes(project.stages.cut?.status)) throw new BeneficError(`The cut for "${job}" isn't done yet`, `Run: benefic cut ${job}`);
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words;
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  if (!words || !tl) throw new BeneficError('No rendered cut', `Run: benefic cut ${job}`);
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  const duration = tl.frames / fps;
  const format = tl.height > tl.width ? '9:16' : '16:9';
  return { pDir, project, words, tl, fps, duration, format };
}

export function sentencesOf(words) {
  const out = []; let a = 0;
  words.forEach((w, i) => { if (/[.?!]["')]*$/.test(w.text) || i === words.length - 1) { out.push([a, i]); a = i + 1; } });
  return out;
}
const refsOf = (words) => words.map((w) => `${w.clip}#${w.src}`);
const keyOf = (refs) => crypto.createHash('sha1').update(refs.join(',')).digest('hex').slice(0, 16);

// ---------- suggest ----------
export async function planSuggest(job, { replan = false } = {}) {
  const C = await loadCut(job);
  const { pDir, words } = C;
  const planDir = await ensureDir(path.join(pDir, 'plan'));
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  // music: beat grids for every track in the job
  const music = {};
  for (const a of (media?.assets || []).filter((x) => x.role === 'music' && x.probe?.ok && x.probe.audio?.length)) {
    const out = path.join(pDir, 'analysis', 'music', `${a.id}.beats.json`);
    let g = await readJSON(out);
    if (!g || g.fingerprint !== a.fingerprint || gridStale(g)) { log(`  music ${a.id}: finding the beat grid…`); g = { fingerprint: a.fingerprint, ...(await beatGrid(a.path)) }; await writeJSON(out, g); }
    music[a.id] = g;
  }
  // M52: strong hits in VIDEO time (video = track + the plan's offset; 0 until the plan sets one), for the candidates below
  const oldPlan = await readJSON(path.join(planDir, 'beatmap.json'));
  const firstId = Object.keys(music)[0], mOff = firstId && oldPlan?.music?.asset === firstId ? oldPlan.music.offset || 0 : 0;
  const hitsV = firstId ? strongHits(music[firstId]).map((h) => ({ t: +(h.t + mOff).toFixed(3), s: h.s })).filter((h) => h.t >= 0 && h.t <= C.duration) : [];
  const dropsV = firstId ? music[firstId].drops.map((i) => ({ bar: i, t: +(music[firstId].bars[i] + mOff).toFixed(3) })).filter((d) => d.t >= 0 && d.t <= C.duration) : [];
  const nearHits = (t0, t1) => {
    const hs = hitsV.filter((h) => h.t >= t0 - 0.3 && h.t <= t1 + 0.3).sort((a, b) => b.s - a.s).slice(0, 3).sort((a, b) => a.t - b.t);
    const ds = dropsV.filter((d) => d.t >= t0 - 1 && d.t <= t1 + 1);
    return [...(hs.length ? [`hits ${hs.map((h) => `${fmtTime(h.t)} (${h.s})`).join(', ')}`] : []), ...ds.map((d) => `DROP bar ${d.bar} ${fmtTime(d.t)}`)];
  };
  // M52 (closes the M44c open item): a linked reference reel's measured music (benefic breakdown <reel> --job <job>)
  const refMaps = [];
  try { for (const f of (await fsp.readdir(path.join(pDir, 'breakdowns'))).filter((x) => x.endsWith('.md'))) { const id = f.slice(0, -3), m = await readJSON(path.join(ROOT, '.cache', 'breakdowns', id, 'benefic-map.json')); if (m) refMaps.push({ id, ...m }); } } catch {}
  const brolls = (media?.assets || []).filter((x) => x.role === 'broll');
  const brTokens = brolls.map((b) => ({ id: b.id, name: b.name, toks: new Set(b.name.toLowerCase().replace(/\.[a-z0-9]+$/, '').split(/[^a-z0-9]+/).filter((t) => t.length > 2).map((t) => t.replace(/s$/, ''))) }));
  const vocab = new Set(); try { for (const l of (await fsp.readFile(path.join(inboxDir(job), 'vocab.txt'), 'utf8')).split(/\r?\n/)) for (const t of l.split(/\s+/)) if (t) vocab.add(clean(t)); } catch {}

  // M15: look-away windows the cut measured (timeline.json "cover"): a speaker off the lens there wants B-roll, a punch-in or a graphic
  const cover = (await readJSON(path.join(pDir, 'timeline.json')))?.cover || [];
  const sents = sentencesOf(words);
  const md = [`# Beat map words: ${job}`, '', `Cut: ${fmtTime(C.duration)}, ${words.length} words, ${sents.length} sentences, format ${C.format}. Word numbers are the cut's (\`conform/words.json\`).`,
    'Candidates are things a graphic could land on; most sentences should stay a clean face.', ''];
  for (const [g, m] of Object.entries(music)) {
    const lt = (m.plp?.bpm || []).filter((v) => v > 0), drift = lt.length > 4 ? [Math.min(...lt), Math.max(...lt)] : null;
    md.push(`Music ${g}: ${m.bpm} BPM, bar ${(m.beat * 4).toFixed(2)} s, first downbeat ${m.firstDownbeat}s, confidence ${m.confidence}${m.solid ? '' : ' (weak lock)'}, drops at bars ${m.drops.join(', ') || 'none'}, ${strongHits(m).length} strong hits${m.finder ? ` (finder: ${typeof m.finder === 'object' ? [...new Set(Object.values(m.finder))].join('+') : m.finder}${m.fallback ? ', librosa missing: JS fallback' : ''})` : ''}${drift && drift[1] / drift[0] > 1.06 && drift[1] / drift[0] < 1.8 ? `, local tempo ${drift[0]}–${drift[1]} BPM (drifts)` : ''}`);
  }
  for (const r of refMaps) if (r.music) md.push(`Reference reel ${r.id} (benefic-map): ${r.music.present ? `music ${r.music.bpm ?? '?'} BPM${r.music.beatSyncedEdit != null ? `, beat-synced edit ${r.music.beatSyncedEdit ? 'yes' : 'no'}` : ''}${r.music.cutsOnOnset != null ? `, ${Math.round(r.music.cutsOnOnset * 100)} % of cuts on an onset` : ''}` : 'no music bed'}${r.sfxPerMin != null ? `, ${r.sfxPerMin} SFX hits/min` : ''}${firstId && r.music.bpm ? ` · your track ${music[firstId].bpm} BPM (×${(music[firstId].bpm / r.music.bpm).toFixed(2)})` : ''}`);
  if (hitsV.length) md.push(`Music hits (strong onsets of ${firstId}, video time at offset ${mOff} s; \`"music": {"snap": "onset"}\` lands an entrance on the nearest one within ${BEAT_DEFAULTS.snapToBeat} s): ${hitsV.slice(0, 60).map((h) => `${fmtTime(h.t)} (${h.s})`).join(' · ')}${hitsV.length > 60 ? ` … +${hitsV.length - 60}` : ''}`);
  if (Object.keys(music).length || refMaps.length) md.push('');
  const cands = [];
  sents.forEach(([a, b], si) => {
    const tags = [];
    for (let i = a; i <= b; i++) {
      const raw = words[i].text, t = clean(raw);
      if (NUMBER_WORDS[t] || /^\d+([.,]\d+)?%?$/.test(t)) tags.push(`count "${raw}" #${i}`);
      if (/[$£€%]/.test(raw) || t === 'percent') tags.push(`number "${raw}" #${i}`);
      if (ORDINALS.test(t)) tags.push(`list "${raw}" #${i}`);
      if ((i > a && /^[A-Z]/.test(raw) && !/^I('|$)/.test(raw)) || vocab.has(t)) tags.push(`name "${raw.replace(/[.,!?]$/, '')}" #${i}`);
    }
    const st = new Set(); for (let i = a; i <= b; i++) st.add(clean(words[i].text).replace(/s$/, ''));
    for (const w of cover) if (w.t1 > words[a].start && w.t0 < words[b].end) tags.push(`look-away ${fmtTime(w.t0)}-${fmtTime(w.t1)} (${w.why}): cover it (B-roll, punch-in or a graphic)`);
    for (const br of brTokens) { const hit = [...br.toks].filter((t) => st.has(t)); if (hit.length) tags.push(`b-roll ${br.id} (${hit.join(', ')})`); }
    if (tags.length) tags.push(...nearHits(words[a].start, words[b].end));   // M52: music hits + drops near a candidate
    md.push(`**S${String(si + 1).padStart(2, '0')}** \`${fmtTime(words[a].start)}\` #${a}-${b}${tags.length ? `  ·  ${[...new Set(tags)].join(' · ')}` : ''}`);
    md.push(words.slice(a, b + 1).map((w) => `${w.i}:${w.text}`).join(' '), '');
    if (tags.length) cands.push({ sentence: si + 1, first: a, last: b, tags: [...new Set(tags)] });
  });
  // M35: the RUBRIC script's own cues ([SHOW: …], footnote credits) placed on the cut's words
  let SC = null; try { SC = await (await import('./cues.mjs')).placeCues(job, words); } catch (e) { log(`  script cues: ${e.message}`); }
  if (SC?.hook) md.push(`## Hook from the script (B7, Short Form Academy): ${SC.hook.id.toUpperCase()}`, `- Title text from frame 1 (not the spoken line): ${SC.hook.titleText ? `"${SC.hook.titleText}" → gfx.json \`hook.lines\` unless the style says otherwise` : 'none given'}`, `- Visual hook / opening shot: ${SC.hook.visual || 'none given'}`, '');
  if (SC?.cues?.length) {
    md.push(`## Script cues (RUBRIC ${SC.script}, version ${SC.version.toUpperCase()}): plan/script-cues.json`, 'Each wants a visual on its words (B-roll, a picture, a screen, a source tag) or a beat with `"cues": ["C1"], "cueSkip": "why"`.', '');
    for (const c of SC.cues) md.push(`- **${c.id}** ${c.kind === 'show' ? `[SHOW: ${c.text}]` : `source tag "${c.onscreen}"`} → ${c.placed ? `#${c.first}-${c.last} \`${fmtTime(c.at)}\` "${c.said}"` : `NOT PLACED (${c.why})`}`);
    md.push('');
  }
  // M36: the RUBRIC Storyboards pitch board for this video (planned before filming), each shot on the words it belongs to
  let BD = null; try { BD = await (await import('./storyboards.mjs')).placeBoard(job, words, C.duration); } catch (e) { log(`  storyboard: ${e.message}`); }
  if (BD) {
    md.push(`## Storyboard "${BD.title}" (RUBRIC Storyboards ${BD.board}, found by ${BD.why}): plan/board.json`, 'The user planned these shots before filming: build each on its words (the still is in the job as `assets/board/<shot>.jpg`), or add `"shots": ["<shot>"]` to the beat that covers it and say why in `why`.', '');
    for (const s of BD.shots) md.push(`- **${s.id}** "${s.title}": ${s.caption.slice(0, 160)} → #${s.first}-${s.last} \`${fmtTime(s.at)}\`${s.by === 'position' ? ' (by position only: no shared words, check it)' : ''}${s.still ? ` · \`${s.still}\`` : ''}`);
    if (BD.comments.length) md.push('', 'Open board comments:', ...BD.comments.map((c) => `- on ${c.panel}: ${c.text}`));
    md.push('');
  }
  // M68: Matthew's line-by-line plan (Studio #/plan/<job>): his notes win over the auto plan; each planned line goes on its beat(s)
  let LP = null; try { LP = await (await import('./lineplan.mjs')).placePlan(job, words); } catch (e) { log(`  line plan: ${e.message}`); }
  if (LP) {
    md.push(`## Line plan (Matthew, plan/lineplan.json: ${LP.planned.length} of ${LP.lines.length} lines planned)`, 'Build each planned line as written (his notes win over the auto plan); put its id on the beat that builds it: `"lineplan": ["L03"]`. References are images in the job (`plan/refs/…`) or the style\'s scene library (`presets/<style>/scenes/<scene>/`: read its breakdown.md). A-roll + text = keep the face (title text allowed).', '');
    for (const l of LP.planned) md.push(`- **${l.id}** #${l.first}-${l.last} \`${fmtTime(l.t0)}\` "${l.text}" → ${l.aroll ? 'A-roll + text' : l.reuse ? `reuse the scene from ${l.reuse}${l.note ? `: ${l.note}` : ''}` : l.note || 'build it like the reference(s)'}${l.refs.length ? ` · refs: ${l.refs.map((r) => (r.scene ? `scene ${r.scene}` : r.file)).join(', ')}` : ''}`);
    md.push('');
  }
  if (brolls.length) md.push('## B-roll in this job', ...brolls.map((b) => `- ${b.id}: ${b.name} (${b.probe?.kind}${b.probe?.duration ? `, ${fmtTime(b.probe.duration)}` : ''})`), '');
  await writeFileAtomic(path.join(planDir, 'beatmap-words.md'), md.join('\n') + '\n');
  // draft: one face beat per sentence (Claude turns the earned ones into graphics)
  const planFile = path.join(planDir, 'beatmap.json');
  const draft = { format: C.format, created: new Date().toISOString(), beats: sents.map(([a, b], k) => {
    const cs = (SC?.cues || []).filter((c) => c.placed && c.anchor >= a && c.anchor <= b);   // M35: the sentence a script cue sits on says so
    const bs = (BD?.shots || []).filter((s) => s.anchor >= a && s.anchor <= b);                // M36: …and a planned board shot
    const lp = (LP?.planned || []).filter((l) => l.first <= b && l.last >= a);                   // M68: …and Matthew's line plan
    const notes = [...(cs.length ? [`Script cue ${cs.map((c) => `${c.id} ${c.kind === 'show' ? `[SHOW: ${c.text}]` : `source "${c.onscreen}"`}`).join('; ')}: give it a visual (or cueSkip with why).`] : []),
      ...(bs.length ? [`Board shot ${bs.map((s) => `${s.id} "${s.title}"${s.still ? ` (${s.still})` : ''}`).join('; ')}: the planned visual.`] : []),
      ...lp.map((l) => `Line plan ${l.id}: ${l.aroll ? 'A-roll + text (keep the face)' : l.reuse ? `reuse the scene from ${l.reuse}${l.note ? `: ${l.note}` : ''}` : l.note || 'build it like the reference(s)'}${l.refs.length ? ` (refs: ${l.refs.map((r) => (r.scene ? `scene ${r.scene}` : r.file)).join(', ')})` : ''}.`)];
    return { id: `B${String(k + 1).padStart(2, '0')}`, first: a, last: b, treatment: 'face', ...(cs.length ? { cues: cs.map((c) => c.id) } : {}), ...(bs.length ? { boardHint: bs.map((s) => s.id) } : {}), ...(lp.length ? { lineplan: lp.map((l) => l.id) } : {}),
      why: notes.length ? notes.join(' ') : 'Draft: clean face until a graphic is earned.' };
  }) };
  const firstMusic = Object.keys(music)[0];
  if (firstMusic) draft.music = { asset: firstMusic, offset: 0, snap: false };
  const wrote = replan || !exists(planFile) ? planFile : path.join(planDir, 'beatmap.auto.json');
  await writeJSON(wrote, draft);
  C.project.stages.beatmap = { status: 'running', at: new Date().toISOString(), note: 'words + candidates ready: write plan/beatmap.json' };
  await saveProject(C.project);
  return { job, words: words.length, sentences: sents.length, candidates: cands.length, music: Object.fromEntries(Object.entries(music).map(([k, v]) => [k, { bpm: v.bpm, confidence: v.confidence }])), brolls: brolls.length, listing: path.join(planDir, 'beatmap-words.md'), plan: wrote, planIsNew: wrote === planFile, format: C.format };
}

// ---------- re-base on a changed cut ----------
function rebase(plan, oldRefs, words) {
  const now = new Map(refsOf(words).map((r, i) => [r, i]));
  const map = (i, dir) => {   // the same source word in the new cut, else the nearest surviving one in the given direction
    for (let k = i, s = 0; k >= 0 && k < oldRefs.length && s < 400; k += dir, s++) if (now.has(oldRefs[k])) return now.get(oldRefs[k]);
    return dir > 0 ? words.length - 1 : 0;
  };
  let changed = 0;
  for (const b of plan.beats) {
    const f = map(b.first, 1), l = map(b.last, -1);
    if (f !== b.first || l !== b.last) changed++;
    b.first = f; b.last = l;
    if (Number.isInteger(b.anchor)) b.anchor = map(b.anchor, 1);
    for (const it of b.items || []) if (Number.isInteger(it.word)) it.word = map(it.word, 1);
    for (const p of b.slot?.pictures || []) { const w = pictureWord(p.from); if (w != null) { const m = map(w, 1); p.from = typeof p.from === 'string' ? `cap-w${m}` : m; } }   // M30
  }
  // re-tile: beats whose words were all cut disappear (a graphic one is reported), the rest close up
  const kept = [], dropped = [];
  for (const b of plan.beats) { if (b.last < b.first) { if (b.treatment !== 'face') dropped.push(b.id); continue; } kept.push(b); }
  // words that appear in a gap (put back into the cut) go to the neighbouring FACE beat, so a graphic never silently
  // stretches over new words; overlaps are trimmed from the later beat
  kept.forEach((b, k) => {
    if (!k) { b.first = 0; return; }
    const prev = kept[k - 1];
    if (b.first > prev.last + 1) { if (prev.treatment === 'face' || b.treatment !== 'face') prev.last = b.first - 1; else b.first = prev.last + 1; }
    else if (b.first <= prev.last) b.first = prev.last + 1;
    if (b.last < b.first) b.last = b.first;
  });
  for (const b of kept) if (Number.isInteger(b.anchor)) b.anchor = Math.min(b.last, Math.max(b.first, b.anchor));
  if (kept.length) kept[kept.length - 1].last = words.length - 1;
  plan.beats = kept;
  return { changed, dropped };
}

// ---------- validate (port of Club beat-map validate.py, + layouts/options/B-roll) ----------
export function validatePlan(plan, words, duration, L, format, brollIds = new Set(), ctx = {}) {   // ctx (M30): { head, capOpts } for picture slots
  const err = []; const bad = (check, msg) => err.push({ check, msg });
  const n = words.length, beats = plan.beats || [];
  if (!beats.length) { bad('coverage', 'the plan has no beats'); return { errors: err, stats: {} }; }
  let nxt = 0;
  for (const b of beats) {
    if (!Number.isInteger(b.first) || !Number.isInteger(b.last)) { bad('indices', `${b.id}: first and last must be word numbers`); return { errors: err, stats: {} }; }
    if (b.first !== nxt) bad('coverage', `${b.id} starts at word ${b.first} but the beat before ended at ${nxt - 1} (${b.first > nxt ? 'gap' : 'overlap'})`);
    if (!(b.first >= 0 && b.first <= b.last && b.last < n)) { bad('indices', `${b.id}: words ${b.first}-${b.last} are outside 0-${n - 1}`); return { errors: err, stats: {} }; }
    nxt = b.last + 1;
  }
  if (nxt !== n) bad('coverage', `the beats end at word ${nxt - 1} but the cut has ${n} words (0-${n - 1})`);
  const ids = new Set(); for (const b of beats) { if (ids.has(b.id)) bad('ids', `beat id ${b.id} is used twice`); ids.add(b.id); }
  const g = [];
  for (const b of beats) {
    const t = b.treatment, i = b.id;
    if (!['face', 'overlay', 'fullscreen', 'broll', 'picture'].includes(t)) { bad('treatment', `${i}: treatment "${t}" is not face, overlay, fullscreen, broll or picture`); continue; }
    if (String(b.why || '').trim().length < L.minWhyChars) bad('why', `${i}: say why this beat has this treatment`);
    if (t === 'face') { for (const k of ['anchor', 'items', 'count', 'kind', 'options']) if (k in b) bad('face', `${i}: a face beat has no "${k}"`); continue; }
    if (t === 'picture') {   // M30: a picture slot (its own checks: pictures, phrases, the box fits by the head)
      const r = checkPictureBeat(b, words, duration, L, format, ctx, brollIds);
      for (const e of r.errors) bad(e.check, e.msg);
      if (r.window) { const [s, e] = r.window; b._w = [s, e]; g.push(b); if (e - s < L.minGraphicDur) bad('duration', `${i}: on screen ${(e - s).toFixed(1)} s, under the ${L.minGraphicDur} s minimum`); }
      continue;
    }
    const a = b.anchor;
    if (!Number.isInteger(a) || a < b.first || a > b.last) { bad('anchor', `${i}: anchor must be a word number inside ${b.first}-${b.last}`); continue; }
    if (ANCHOR_FILLER.has(clean(words[a].text))) bad('anchor', `${i}: anchor #${a} "${words[a].text}" is a filler word; land on a word that means something`);
    if (!b.kind) bad('kind', `${i}: a graphic needs a kind (hero_word, list, count, logos, tag, stat, quote, cutaway…)`);
    // layouts / options
    const allowed = LAYOUTS[format][t];
    const opts = b.options?.length ? b.options : [{ id: '-', layout: b.layout }];
    for (const o of opts) if (!allowed.includes(o.layout)) bad('layout', `${i}${o.id !== '-' ? ` option ${o.id}` : ''}: layout "${o.layout}" is not one of ${allowed.join(', ')} for a ${t} beat in ${format}`);
    if (b.options?.length) { if (b.options.length > 4) bad('options', `${i}: at most 4 options`); if (b.pick && !b.options.some((o) => o.id === b.pick)) bad('options', `${i}: pick "${b.pick}" is not one of the options`); }
    if (t === 'broll') { if (!b.broll || (!b.broll.asset && !b.broll.query)) bad('broll', `${i}: a broll beat needs broll.asset (a B-roll id) or broll.query (what to find)`); else if (b.broll.asset && !brollIds.has(b.broll.asset)) bad('broll', `${i}: B-roll "${b.broll.asset}" is not in this job, the library (lib:<id>) or a job file`); }
    const s = Math.max(0, words[a].start - L.lead), e = Math.min(duration, words[b.last].end + L.tail);
    b._w = [s, e]; g.push(b);
    if (e - s < L.minGraphicDur) bad('duration', `${i}: on screen ${(e - s).toFixed(1)} s, under the ${L.minGraphicDur} s minimum`);
    const board = BOARD_KINDS.has(b.kind), maxDur = board ? L.maxBoardDur : L.maxGraphicDur, maxIt = board ? L.maxBoardItems : L.maxItems;   // M30
    if (e - s > maxDur) bad('duration', `${i}: on screen ${(e - s).toFixed(1)} s, over the ${maxDur} s maximum`);
    const items = b.items || [];
    if (items.length > maxIt) bad('items', `${i}: ${items.length} items, the most that reads is ${maxIt}`);
    for (const m of checkKitBeat(b, words, brollIds)) bad(m.check, `${i}: ${m.msg}`);   // M30 card kit / boards
    let lastT = null;
    for (const it of items) {
      const w = it.word; if (w == null) continue;
      if (!Number.isInteger(w) || w < Math.max(a, b.first) || w > b.last) { bad('items', `${i}: item "${it.text}" word ${w} is outside ${a}-${b.last}`); continue; }
      if (lastT != null && words[w].start - lastT < L.minItemGap) bad('items', `${i}: item "${it.text}" lands ${(words[w].start - lastT).toFixed(2)} s after the one before (under ${L.minItemGap} s)`);
      lastT = words[w].start;
    }
    const spoken = [...new Set(words.slice(b.first, b.last + 1).map((w) => NUMBER_WORDS[clean(w.text)]).filter(Boolean))].sort((x, y) => x - y);
    if (b.countWaived != null && (typeof b.countWaived !== 'string' || b.countWaived.trim().length < 12)) bad('count', `${i}: countWaived needs the reason in words (why the spoken number is not a count of things)`);
    if (spoken.length && b.count == null && !b.countWaived && t !== 'broll' && !board) bad('count', `${i}: the words say ${spoken.join('/')} but the plan has no count: show that many items`);
    if (b.count != null) { if (spoken.length && !spoken.includes(b.count)) bad('count', `${i}: the words say ${spoken.join('/')} but the plan shows ${b.count}`); if (items.length !== b.count) bad('count', `${i}: count is ${b.count} but ${items.length} items are listed`); }
  }
  for (let k = 1; k < beats.length; k++) if (beats[k - 1].treatment !== 'face' && beats[k].treatment !== 'face' && beats[k - 1].treatment && beats[k].treatment) bad('consecutive', `${beats[k - 1].id} and ${beats[k].id} both carry a graphic, back to back`);
  g.sort((x, y) => x._w[0] - y._w[0]);
  let prevEnd = 0, total = 0;
  g.forEach((b, k) => {
    const [s, e] = b._w; total += Math.max(0, e - Math.max(s, prevEnd));
    if (k && s - prevEnd < L.minCleanGap) bad('gap', `${g[k - 1].id} to ${b.id}: ${s > prevEnd ? `only ${(s - prevEnd).toFixed(1)} s of clean face between them` : 'the two graphics overlap'}, minimum ${L.minCleanGap} s`);
    if (s - prevEnd > L.maxBareStretch) bad('bare', `${(s - prevEnd).toFixed(1)} s of bare face before ${b.id} (from ${prevEnd.toFixed(1)} s), maximum ${L.maxBareStretch} s`);
    prevEnd = Math.max(prevEnd, e);
  });
  if (duration - prevEnd > L.maxBareStretch) bad('bare', `${(duration - prevEnd).toFixed(1)} s of bare face at the end, maximum ${L.maxBareStretch} s`);
  const cap = Math.round((L.maxGraphicsPerMin * duration) / 60);
  const sents = sentencesOf(words), hit = sents.filter(([a, z]) => g.some((b) => b.anchor >= a && b.anchor <= z)).length;
  if (g.length > cap) bad('rate', `${g.length} graphic beats in ${duration.toFixed(0)} s: the ceiling is ${L.maxGraphicsPerMin} a minute, ${cap} for this cut`);
  if (total / duration > L.maxGraphicShare) bad('share', `graphics are on screen ${Math.round((100 * total) / duration)}% of the time; the ceiling is ${Math.round(100 * L.maxGraphicShare)}%`);
  if (sents.length && hit / sents.length > L.maxSentenceShare) bad('every-line', `${hit} of ${sents.length} sentences carry a graphic (${Math.round((100 * hit) / sents.length)}%); the ceiling is ${Math.round(100 * L.maxSentenceShare)}%`);
  for (const b of beats) delete b._w;
  return { errors: err, stats: { beats: beats.length, graphicBeats: g.length, cap, graphicSeconds: +total.toFixed(2), graphicShare: +(total / duration).toFixed(3), sentences: sents.length, sentencesWithGraphic: hit, seconds: +duration.toFixed(2) } };
}

// ---------- timing ----------
export function timeBeats(plan, words, duration, L, music) {   // exported for the M26 audit (engine/lib/editorial.mjs)
  // snap: true / "beat" = the nearest beat; "onset" (M52) = the nearest strong music hit, else the nearest beat
  const hits = music && plan.music?.snap === 'onset' ? strongHits(music).map((h) => h.t) : null;
  const snap = (t) => {
    if (!music || !plan.music?.snap) return { t, snapped: false };
    const mt = t - (plan.music.offset || 0), near = (list) => { let best = null; for (const b of list || []) if (best == null || Math.abs(b - mt) < Math.abs(best - mt)) best = b; return best != null && Math.abs(best - mt) <= L.snapToBeat ? best : null; };
    const h = hits ? near(hits) : null;
    if (h != null) return { t: h + (plan.music.offset || 0), snapped: true, to: 'onset' };
    const best = near(music.beats);
    return best != null ? { t: best + (plan.music.offset || 0), snapped: true, to: 'beat' } : { t, snapped: false };
  };
  return plan.beats.map((b) => {
    const base = { id: b.id, treatment: b.treatment, first: b.first, last: b.last, start: +words[b.first].start.toFixed(3), end: +words[b.last].end.toFixed(3), said: words.slice(b.first, b.last + 1).map((w) => w.text).join(' ') };
    if (b.treatment === 'face') return base;
    if (b.treatment === 'picture') {   // M30: the slot is on from its first picture's word (a hard cut, no lead) to the beat's end + tail
      const slot = timeSlot(b, words), a = slot.pictures[0]?.word ?? b.first;
      return { ...base, kind: b.kind || 'picture', layout: slot.layout, pick: null, options: null, on: slot.pictures[0]?.t ?? base.start, off: +Math.min(duration, words[b.last].end + L.tail).toFixed(3), snappedToBeat: false,
        anchor: { word: a, t: +words[a].start.toFixed(3), text: words[a].text, source: `${words[a].clip}#${words[a].src}` }, items: [], count: null, broll: null, slot };
    }
    const s0 = Math.max(0, words[b.anchor].start - L.lead), sn = snap(s0);
    const opt = b.options?.find((o) => o.id === b.pick) || b.options?.[0] || { layout: b.layout };
    return { ...base, kind: b.kind, layout: opt.layout, pick: b.options?.length ? (b.pick || b.options[0].id) : null, options: b.options || null,
      on: +sn.t.toFixed(3), off: +Math.min(duration, words[b.last].end + L.tail).toFixed(3), snappedToBeat: sn.snapped, ...(sn.snapped ? { snappedTo: sn.to } : {}),
      anchor: { word: b.anchor, t: +words[b.anchor].start.toFixed(3), text: words[b.anchor].text, source: `${words[b.anchor].clip}#${words[b.anchor].src}` },
      items: (b.items || []).map((it) => ({ text: it.text, t: Number.isInteger(it.word) ? +words[it.word].start.toFixed(3) : null, ...kitItemExtras(b, it, words) })), count: b.count ?? null, broll: b.broll || null };
  });
}

// ---------- storyboard stills over real frames ----------
const wrap = (s, n) => { const out = []; let line = ''; for (const w of String(s).split(/\s+/)) { if ((line + ' ' + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };
async function stills(job, C, timed, plan) {
  const { pDir, tl, fps, format } = C;
  const dir = await ensureDir(path.join(pDir, 'plan', 'stills'));
  for (const f of await fsp.readdir(dir)) if (/\.(jpg|txt)$/.test(f)) await fsp.rm(path.join(dir, f), { force: true });
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const cutPlan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  const [W, H] = canvasSize(format, tl.width, tl.height, format === '9:16' ? 540 : 720);   // audit #6: the cut's own shape (4:5 / 1:1 were cropped to 9:16 / 16:9)
  const font = timestampFont();
  const made = [];
  let seq = 0;
  for (const b of timed.filter((x) => x.treatment !== 'face')) {
    const opts = b.options?.length ? b.options : [{ id: '-', layout: b.layout, look: '' }];
    for (const o of opts) {
      const t = Math.min(b.off - 0.05, b.anchor.t + 0.6);
      const f = Math.round(t * fps), seg = tl.tracks.V1.find((s) => f >= s.recIn && f < s.recOut) || tl.tracks.V1[tl.tracks.V1.length - 1];
      const asset = media.assets.find((a) => a.id === seg.clip);
      const srcSec = (seg.srcIn + Math.max(0, f - seg.recIn)) / fps;
      const rot = ((Number(cutPlan?.clips?.[seg.clip]?.rotate || 0) % 360) + 360) % 360;
      const rv = { 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' }[rot] || '';
      let input = ['-ss', srcSec.toFixed(3), '-i', exists(asset.path) ? asset.path : path.join(pDir, asset.outputs.proxy)];
      let pre = rv;
      if (b.treatment === 'broll' && b.broll?.asset) {   // B-roll: its own picture
        const br = assetRefs(media, pDir).get(b.broll.asset);
        if (br) { input = br.probe?.kind === 'image' ? ['-i', br.path] : ['-ss', String((br.probe?.duration || 2) / 2), '-i', br.path]; pre = ''; }
      }
      const id = `${b.id}${o.id !== '-' ? `-${o.id}` : ''}`;
      const [rx, ry, rw, rh] = REGION[format][o.layout] || REGION[format].full;
      const lines = b.items?.length ? b.items.map((x) => x.text) : b.treatment === 'picture' ? [`PICTURES: ${(b.slot?.pictures || []).length}`] : [b.treatment === 'broll' ? `B-ROLL: ${b.broll?.query || b.broll?.asset || ''}` : b.anchor.text.replace(/[.,!?]$/, '').toUpperCase()];
      const head = `${(b.kind || b.treatment).toUpperCase()}${b.count ? ` · ${b.count}` : ''}${o.look ? ` · ${o.look}` : ''}`;
      const big = Math.max(14, Math.min(Math.round((rh * H) / (lines.length + 2)), Math.round(W * (format === '9:16' ? 0.075 : 0.045))));
      const tf = async (name, text) => { await fsp.writeFile(path.join(dir, name), text.replace(/\r/g, '')); return name; };
      const fHead = await tf(`${id}.head.txt`, head);
      const fBody = await tf(`${id}.body.txt`, lines.map((l) => wrap(l, format === '9:16' ? 22 : 30).join('\n')).join('\n'));
      const fLabel = await tf(`${id}.label.txt`, `${b.id}${o.id !== '-' ? ` option ${o.id}` : ''}  ${b.treatment} / ${o.layout}  @${fmtTime(b.on)}${b.pick && o.id === b.pick ? '  (picked)' : ''}`);
      const fSaid = await tf(`${id}.said.txt`, wrap(`"${b.said}"`, format === '9:16' ? 40 : 90).slice(0, 3).join('\n'));
      const X = Math.round(rx * W), Y = Math.round(ry * H), RW = Math.round(rw * W), RH = Math.round(rh * H);
      const full = b.treatment === 'broll' && b.broll?.asset;   // real B-roll picture: no panel, just the label
      const vf = [`${pre}scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`,
        ...(full ? [] : [`drawbox=x=${X}:y=${Y}:w=${RW}:h=${RH}:color=0x101114@0.80:t=fill`, `drawbox=x=${X}:y=${Y}:w=${RW}:h=${RH}:color=0xE0483E@0.95:t=3`,
          `drawtext=fontfile='${font}':expansion=none:textfile=${fHead}:fontcolor=0xE0483E:fontsize=${Math.round(big * 0.45)}:x=${X + 14}:y=${Y + 12}`,
          `drawtext=fontfile='${font}':expansion=none:textfile=${fBody}:fontcolor=white:fontsize=${big}:line_spacing=${Math.round(big * 0.25)}:x=${X + 14}:y=${Y + 12 + Math.round(big * 0.75)}`]),
        `drawbox=x=0:y=ih-${Math.round(H * 0.13)}:w=iw:h=${Math.round(H * 0.13)}:color=black@0.72:t=fill`,
        `drawtext=fontfile='${font}':expansion=none:textfile=${fSaid}:fontcolor=0xDDDDDD:fontsize=${Math.round(H * 0.022)}:line_spacing=4:x=12:y=h-${Math.round(H * 0.12)}`,
        `drawtext=fontfile='${font}':expansion=none:textfile=${fLabel}:fontcolor=white:fontsize=${Math.round(H * 0.022)}:box=1:boxcolor=black@0.7:boxborderw=6:x=10:y=10`];
      const out = `${id}.jpg`;
      const geo = b.treatment === 'picture' && b.slot ? slotGeometry(b.slot, format, W, H, C.slotCtx?.head, C.slotCtx?.capOpts || {}) : null;
      if (geo?.ok) {   // M30: the slot's boxes over the real frame, each with its picture (or what to find)
        const refs = assetRefs(media, pDir), single = geo.cards.length === 1, extra = [];
        const shown = single ? [b.slot.pictures.filter((p) => p.t <= t).at(-1) || b.slot.pictures[0]] : b.slot.pictures;
        const parts = [`[0:v]${vf[0]}[s0]`]; let cur = '[s0]';
        for (const [k, p] of shown.entries()) {
          const c = geo.cards[single ? 0 : k], a = refs.get(p.asset);
          if (a) {
            extra.push(...(a.probe?.kind === 'image' ? [] : ['-ss', String(p.in ?? 1)]), '-i', a.path);
            parts.push(`[${extra.filter((x) => x === '-i').length}:v]scale=${c.w}:${c.h}:force_original_aspect_ratio=increase,crop=${c.w}:${c.h}:(iw-${c.w})*${p.fx}:(ih-${c.h})*${p.fy},setsar=1[p${k}]`, `${cur}[p${k}]overlay=${c.x}:${c.y}[q${k}]`);
          } else {
            const fq = await tf(`${id}.q${k}.txt`, wrap(`FIND: ${p.query || p.asset || '?'}`, 18).join('\n'));
            parts.push(`${cur}drawbox=x=${c.x}:y=${c.y}:w=${c.w}:h=${c.h}:color=0x101114@0.80:t=fill,drawbox=x=${c.x}:y=${c.y}:w=${c.w}:h=${c.h}:color=0xE0483E@0.95:t=3,drawtext=fontfile='${font}':expansion=none:textfile=${fq}:fontcolor=white:fontsize=${Math.max(12, Math.round(Math.min(c.w, c.h) / 8))}:x=${c.x + 8}:y=${c.y + 8}[q${k}]`);
          }
          cur = `[q${k}]`;
        }
        parts.push(`${cur}${vf.slice(-3).join(',')}[out]`);
        await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...input, ...extra, '-filter_complex', parts.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '3', out], `storyboard still ${id}`, { cwd: dir });
      } else await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...input, '-frames:v', '1', '-vf', vf.join(','), '-q:v', '3', out], `storyboard still ${id}`, { cwd: dir });
      seq++;
      made.push({ beat: b.id, option: o.id === '-' ? null : o.id, file: `plan/stills/${out}`, seq });
    }
  }
  for (const f of await fsp.readdir(dir)) if (f.endsWith('.txt')) await fsp.rm(path.join(dir, f), { force: true });
  // contact sheet with white gaps (PDF lesson: tiles must not touch)
  let sheet = null;
  if (made.length) {
    const sq = await ensureDir(path.join(dir, 'seq'));
    for (const f of await fsp.readdir(sq)) await fsp.rm(path.join(sq, f), { force: true });
    for (const m of made) await fsp.copyFile(path.join(pDir, m.file), path.join(sq, `${String(m.seq).padStart(3, '0')}.jpg`));
    const cols = format === '9:16' ? Math.min(5, made.length) : Math.min(3, made.length), rows = Math.ceil(made.length / cols);
    sheet = 'plan/storyboard.jpg';
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-framerate', '1', '-i', path.join(sq, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=16:margin=16:color=white`, '-frames:v', '1', '-q:v', '3', path.join(pDir, sheet)], 'storyboard sheet');
  }
  return { stills: made, sheet };
}

// ---------- check (validate + time + storyboard) ----------
export async function planCheck(job, { noStills = false } = {}) {
  const t0 = Date.now();
  const C = await loadCut(job);
  const { pDir, words, duration, format } = C;
  const planFile = path.join(pDir, 'plan', 'beatmap.json');
  const plan = await readJSON(planFile);
  if (!plan) throw new BeneficError('No beat map yet', `Run: benefic plan ${job} --suggest   (then write plan/beatmap.json)`);
  const L = await limits(pDir);
  const fmt = plan.format || format;
  if (!LAYOUTS[fmt]) throw new BeneficError(`Unknown format "${fmt}"`, 'Use "9:16" or "16:9".');
  // re-base when the cut changed under the plan (word numbers follow their source words)
  const snapFile = path.join(pDir, 'plan', 'beatmap.words.json');
  const snapOld = await readJSON(snapFile), refs = refsOf(words), key = keyOf(refs);
  let rebased = null;
  if (snapOld && snapOld.key !== key) {
    rebased = rebase(plan, snapOld.refs, words);
    plan.rebased = { at: new Date().toISOString(), from: snapOld.key, to: key, ...rebased };
    await ensureDir(path.join(pDir, 'plan', 'history'));
    await writeJSON(planFile, plan);
    log(`  the cut changed: plan re-based (${rebased.changed} beat(s) moved${rebased.dropped.length ? `, graphic beat(s) ${rebased.dropped.join(', ')} lost all their words` : ''})`);
  }
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const brollIds = assetRefs(media, pDir);   // M25: job B-roll ids, lib:<id>, or a file in the job (assets/found/…)
  const work = JSON.parse(JSON.stringify(plan));
  // M30: picture slots are placed from the head (analysis/head.json; the face boxes are made here if the graphics stage hasn't yet)
  let ctx = {};
  if (work.beats?.some((b) => b.treatment === 'picture')) {
    const head = await ensureHead(job, pDir).catch((e) => ({ ok: false, why: e.message }));
    const D = await stageSettings('design', { pDir, defaults: {} }).catch(() => ({}));
    ctx = { head, capOpts: { ...(D.captions || {}), ...((await readJSON(path.join(pDir, 'gfx', 'gfx.json')))?.captions || {}) }, size: [C.tl?.width, C.tl?.height] };   // size: the cut's shape for the slot check (BE8)
  }
  const v = validatePlan(work, words, duration, L, fmt, brollIds, ctx);
  let music = plan.music?.asset ? await readJSON(path.join(pDir, 'analysis', 'music', `${plan.music.asset}.beats.json`)) : null;
  if (music && plan.music.snap === 'onset' && !Array.isArray(music.onsets)) {   // M52: a grid cached before onsets existed
    const a = ((await readJSON(path.join(pDir, 'analysis', 'media.json')))?.assets || []).find((x) => x.id === plan.music.asset);
    if (a?.path && exists(a.path)) { log(`  music ${a.id}: finding the hits…`); music = { fingerprint: a.fingerprint, ...(await beatGrid(a.path)) }; await writeJSON(path.join(pDir, 'analysis', 'music', `${a.id}.beats.json`), music); }
  }
  const pass = !v.errors.length;
  const timed = pass || !v.errors.some((e) => ['coverage', 'indices', 'anchor', 'treatment'].includes(e.check)) ? timeBeats(work, words, duration, L, music) : null;
  let sb = { stills: [], sheet: null };
  if (timed && !noStills) { log('  storyboard stills over real frames…'); sb = await stills(job, { ...C, format: fmt, slotCtx: ctx }, timed, work); }
  const out = { job, at: new Date().toISOString(), format: fmt, pass, errors: v.errors, stats: v.stats, limits: L, rebased, music: music ? { asset: plan.music.asset, bpm: music.bpm, confidence: music.confidence, offset: plan.music.offset || 0, snap: plan.music.snap === 'onset' ? 'onset' : !!plan.music.snap } : null, beats: timed, stills: sb.stills, storyboard: sb.sheet };
  await writeJSON(path.join(pDir, 'plan', 'beatmap.timed.json'), out);
  if (pass) await writeJSON(snapFile, { key, refs });
  // review file
  const g = (timed || []).filter((b) => b.treatment !== 'face');
  const md = [`# Beat map: ${job}`, '', `**${pass ? 'PASS' : `FAIL, ${v.errors.length} problem(s)`}** · ${fmt} · ${fmtTime(duration)}`,
    v.stats.beats ? `${v.stats.beats} beats, ${v.stats.graphicBeats} with a graphic (ceiling ${v.stats.cap}); on screen ${Math.round(v.stats.graphicShare * 100)}% (ceiling ${Math.round(L.maxGraphicShare * 100)}%); sentences with a graphic ${v.stats.sentencesWithGraphic}/${v.stats.sentences}.` : '', ''];
  const seen = {};
  for (const e of v.errors) { seen[e.check] = (seen[e.check] || 0) + 1; if (seen[e.check] <= 4) md.push(`FAIL [${e.check}] ${e.msg}`); else if (seen[e.check] === 5) md.push(`FAIL [${e.check}] …and more of the same kind`); }
  if (v.errors.length) md.push('', 'Fix the plan, never the ceilings (`presets/default/beatmap.json` belongs to the user).', '');
  if (rebased) md.push(`The cut changed since the last check: the plan was re-based onto the new words (${rebased.changed} beat(s) moved).`, '');
  // M35: script cues are placed again on the current cut, then each must have a visual or a reason (CHECK, not FAIL: Claude judges)
  let cueChecks = [];
  try { const CU = await import('./cues.mjs'), SC = await CU.placeCues(job, words); cueChecks = CU.checkCues(work, SC); } catch (e) { cueChecks = [`script cues could not be read: ${e.message}`]; }
  // M36: the pitch board's shots, re-placed on the current cut
  try { const SBm = await import('./storyboards.mjs'), BD = await SBm.placeBoard(job, words, duration); cueChecks.push(...SBm.checkBoard(work, BD)); } catch (e) { cueChecks.push(`the storyboard could not be read: ${e.message}`); }
  try { const LPm = await import('./lineplan.mjs'), LP = await LPm.placePlan(job, words); cueChecks.push(...LPm.checkPlan(work, LP)); } catch (e) { cueChecks.push(`the line plan could not be read: ${e.message}`); }   // M68
  for (const c of cueChecks) md.push(`CHECK ${c}`);
  if (g.length) {
    md.push('| Beat | On | Treatment / layout | Kind | Anchor | Items | Options |', '|---|---|---|---|---|---|---|');
    for (const b of g) md.push(`| ${b.id} | ${fmtTime(b.on)}–${fmtTime(b.off)}${b.snappedToBeat ? (b.snappedTo === 'onset' ? ' ♪hit' : ' ♪') : ''} | ${b.treatment} / ${b.layout} | ${b.kind || ''} | #${b.anchor.word} "${b.anchor.text}" | ${b.items.map((x) => x.text).join(', ')} | ${b.options ? b.options.map((o) => `${o.id === b.pick ? '**' : ''}${o.id}: ${o.layout}${o.look ? ` (${o.look})` : ''}${o.id === b.pick ? '**' : ''}`).join('; ') : ''} |`);
  }
  if (sb.sheet) md.push('', `Storyboard: \`${sb.sheet}\` (one still per graphic option, over the real frame 0.6 s after the anchor, with the words being said). Approve it in the Studio (Plan tab).`);
  await writeFileAtomic(path.join(pDir, 'beatmap-review.md'), md.filter((x) => x !== '').join('\n').replace(/\n(\| Beat)/, '\n\n$1') + '\n');
  C.project.stages.beatmap = pass ? { status: 'done', at: new Date().toISOString(), note: `${v.stats.graphicBeats} graphic beat(s), storyboard ready; awaiting approval` } : { status: 'running', at: new Date().toISOString(), note: `validator: ${v.errors.length} problem(s)` };
  for (const k of ['graphics', 'color', 'sound', 'review', 'export']) if (['done', 'approved'].includes(C.project.stages[k]?.status) && rebased) C.project.stages[k].status = 'stale';
  await saveProject(C.project);
  log(`${pass ? '✔' : '✖'} Beat map ${pass ? 'PASS' : `FAIL (${v.errors.length})`} in ${((Date.now() - t0) / 1000).toFixed(1)} s → beatmap-review.md`);
  return { job, pass, errors: v.errors, cueChecks, stats: v.stats, rebased, stills: sb.stills.length, storyboard: sb.sheet ? path.join(pDir, sb.sheet) : null, review: path.join(pDir, 'beatmap-review.md') };
}

/** The Studio picks an option for a beat. */
export async function pickOption(job, beatId, optionId) {
  const f = path.join(projectDir(job), 'plan', 'beatmap.json');
  const plan = await readJSON(f); if (!plan) throw new BeneficError('No beat map', 'Run the plan stage first.');
  const b = plan.beats.find((x) => x.id === beatId); if (!b?.options?.some((o) => o.id === optionId)) throw new BeneficError(`No option ${optionId} on ${beatId}`, 'Pick one of the beat\'s options.');
  b.pick = optionId; await writeJSON(f, plan);
  return { beat: beatId, pick: optionId };
}
