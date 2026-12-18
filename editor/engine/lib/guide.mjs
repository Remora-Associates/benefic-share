// M29: the guided Studio's engine side. Every stage opens with Claude's pick, and pressing Next with no change writes
// nothing but choices.json, so "Next all the way" gives exactly the edit `benefic edit <job> --go` makes.
//   cutVariants(job)   the cut at 4 pause lengths × fillers on/off, worked out at once (the page switches instantly)
//   hookOptions(job)   plan/hooks.json (Claude's 3-5 written hooks; an engine draft when Claude hasn't written them)
//   lookFor(job)       the look panel's fields with Claude's picks (what the style + the job's files resolve to)
//   applyLook(job, v)  write ONLY the fields that differ from Claude's picks into the job's own files
//   choices.json       { claude: {part: value}, user: {part: value} } (benefic brief prints what differs)
import path from 'node:path';
import fsp from 'node:fs/promises';
import { ROOT, readJSON, readJSONStrict, writeJSON, exists, ensureDir, BeneficError } from './util.mjs';
import { projectDir } from './project.mjs';

export const SPEEDS = { keep: 0.45, short: 0.25, tight: 0.12, tightest: 0.06 };   // the longest pause left between words (s)
export const FILLERS = new Set(['um', 'uh', 'erm', 'er', 'ah', 'uhm', 'umm', 'hmm', 'mm', 'mhm', 'uhh', 'ahh']);
const r3 = (x) => Math.round(x * 1000) / 1000;
const bare = (t) => String(t).toLowerCase().replace(/[^a-z']/g, '');

async function clipWords(pDir, clip) { return (await readJSON(path.join(pDir, 'analysis', 'words', `${clip}.json`)))?.words || []; }

/** The cut's segments (source seconds) from timeline.json. */
async function claudeSegments(pDir) {
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  if (!tl?.tracks?.V1?.length) throw new BeneficError('No cut yet', 'Run the cut first (benefic cut <job>).');
  const [n, d] = String(tl.fps).split('/').map(Number), fps = n / (d || 1);
  return { fps, segs: tl.tracks.V1.map((v) => ({ clip: v.clip, in: r3(v.srcInSec ?? v.srcIn / fps), out: r3(v.srcOutSec ?? v.srcOut / fps), why: v.why || '' })) };
}

/** Tighten one segment: keep its words, leave at most `gap` s between them, drop fillers when asked. */
export function tightenSegment(seg, words, gap, dropFillers) {
  const inside = words.filter((w) => (w.start + w.end) / 2 >= seg.in && (w.start + w.end) / 2 < seg.out);
  if (!inside.length) return [seg];
  const keep = dropFillers ? inside.filter((w) => !FILLERS.has(bare(w.text))) : inside;
  if (!keep.length) return [];
  const half = gap / 2, out = [];
  let start = Math.max(seg.in, keep[0].start - half), prev = keep[0];
  for (let k = 1; k < keep.length; k++) {
    const w = keep[k];
    const dropped = dropFillers && inside.some((f) => f.start >= prev.end - 1e-3 && f.end <= w.start + 1e-3 && FILLERS.has(bare(f.text)));
    if (w.start - prev.end > gap + 1e-3 || dropped) {
      const pad = dropped ? Math.min(half, 0.04) : half;
      out.push({ clip: seg.clip, in: r3(start), out: r3(Math.min(seg.out, prev.end + pad)), why: seg.why });
      start = Math.max(seg.in, w.start - pad);
    }
    prev = w;
  }
  out.push({ clip: seg.clip, in: r3(start), out: r3(Math.min(seg.out, prev.end + half)), why: seg.why });
  return out.filter((s) => s.out - s.in > 0.05);
}

/** All 8 versions of the cut at once, plus Claude's own (the plan as it stands). */
export async function cutVariants(job) {
  const pDir = projectDir(job);
  const { fps, segs } = await claudeSegments(pDir);
  const W = {};
  for (const c of new Set(segs.map((s) => s.clip))) W[c] = await clipWords(pDir, c);
  const len = (L) => r3(L.reduce((a, s) => a + s.out - s.in, 0));
  const variants = {}, stats = { claude: { seconds: len(segs), segments: segs.length } };
  for (const [speed, gap] of Object.entries(SPEEDS)) {
    variants[speed] = {};
    for (const fillers of ['keep', 'drop']) {
      const L = segs.flatMap((s) => tightenSegment(s, W[s.clip], gap, fillers === 'drop').map((x) => ({ ...x, why: x.why ? `${x.why} · ${speed} pauses${fillers === 'drop' ? ', no fillers' : ''}` : `${speed} pauses` })));
      variants[speed][fillers] = L;
      stats[`${speed}/${fillers}`] = { seconds: len(L), segments: L.length };
    }
  }
  const fillerCount = segs.reduce((a, s) => a + W[s.clip].filter((w) => (w.start + w.end) / 2 >= s.in && (w.start + w.end) / 2 < s.out && FILLERS.has(bare(w.text))).length, 0);
  return { job, fps, speeds: SPEEDS, claude: segs, variants, stats, fillers: fillerCount };
}

// ---------- choices.json ----------
const choicesFile = (job) => path.join(projectDir(job), 'choices.json');
export async function readChoices(job) { return (await readJSON(choicesFile(job))) || { claude: {}, user: {} }; }
/** Record one stage: Claude's pick and the user's (equal when they pressed Next without changing anything). */
export async function saveChoice(job, part, user, claude) {
  const c = await readChoices(job);
  c._about = 'M29: the guided Studio. claude = Claude\'s pick per stage, user = what the user chose (benefic brief prints only what differs).';
  if (claude !== undefined) c.claude[part] = claude;
  c.user[part] = user;
  c.at = new Date().toISOString();
  await writeJSON(choicesFile(job), c);
  return c;
}

// ---------- hooks ----------
/** Claude's hook options (plan/hooks.json), or an engine draft from the transcript when Claude hasn't written them. */
export async function hookOptions(job) {
  const pDir = projectDir(job);
  const f = path.join(pDir, 'plan', 'hooks.json');
  const mine = await readJSON(f);
  if (mine?.options?.length) return { by: 'claude', ...mine };
  return { by: 'engine', options: await draftHooks(job), _about: 'An engine draft (lines you said that could open the video). Claude replaces it with 3-5 written hooks in plan/hooks.json.' };
}
async function draftHooks(job) {
  const pDir = projectDir(job);
  const { segs } = await claudeSegments(pDir).catch(() => ({ segs: [] }));
  const out = [];
  let cutT = 0;
  for (const s of segs) {
    const words = (await clipWords(pDir, s.clip)).filter((w) => (w.start + w.end) / 2 >= s.in && (w.start + w.end) / 2 < s.out);
    // sentences inside this segment
    let cur = [];
    const flush = () => {
      if (cur.length >= 4 && cur.length <= 18) {
        const text = cur.map((w) => w.text).join(' ').replace(/\s+([,.!?])/g, '$1');
        let score = 0; const why = [];
        if (/\?/.test(text)) { score += 2; why.push('a question'); }
        if (/\d|percent|million|thousand|hundred/i.test(text)) { score += 2; why.push('a number'); }
        if (/\b(you|your)\b/i.test(text)) { score += 1; why.push('talks to the viewer'); }
        if (/\b(never|always|stop|mistake|secret|why|how|wrong|nobody|most)\b/i.test(text)) { score += 1.5; why.push('a strong word'); }
        if (cur.length <= 12) { score += 0.5; why.push('short'); }
        const at = cutT + (cur[0].start - s.in);
        out.push({ text, angle: why[0] || 'a line you said', why: why.join(', ') || 'clear and short', score, open: { clip: s.clip, in: r3(Math.max(s.in, cur[0].start - 0.05)), out: r3(Math.min(s.out, cur.at(-1).end + 0.12)), cutT: r3(at) } });
      }
      cur = [];
    };
    for (const w of words) { cur.push(w); if (/[.!?]$/.test(w.text)) flush(); }
    flush();
    cutT += s.out - s.in;
  }
  const first = out.find((o) => o.open.cutT < 1.5);
  const ranked = out.filter((o) => o !== first).sort((a, b) => b.score - a.score).slice(0, first ? 4 : 5);
  return [...(first ? [{ ...first, angle: 'your own opening line', why: 'what you open with now (no change to the cut)', open: null }] : []), ...ranked]
    .map((o, i) => ({ id: `H${i + 1}`, text: o.text, angle: o.angle, why: o.why, rank: i + 1, open: o.open }));
}
/** Split a hook into the 2 lines the hook block shows (each ≤ 34 characters when it can). */
export function hookLines(text) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  if (t.length <= 34) return [t];
  const words = t.split(' '); let best = null;
  for (let k = 1; k < words.length; k++) { const a = words.slice(0, k).join(' '), b = words.slice(k).join(' '); const s = Math.max(a.length, b.length); if (!best || s < best.s) best = { s, L: [a, b] }; }
  return best.L;
}

// ---------- the look panel ----------
export const HOOK_VARIANTS = ['block', 'accent', 'glass', 'serif'];
export const ZOOM_LEVELS = { off: 0, gentle: 0.75, normal: 1.5, lots: 3 };   // punch-ins per minute at most
/** The look's fields with Claude's picks: what the style + the job's own files resolve to now. */
export async function lookFor(job) {
  const pDir = projectDir(job);
  const { stageSettings } = await import('./preset.mjs');
  const { DESIGN_DEFAULTS } = await import('./gfx.mjs');
  const { GRADE_DEFAULTS } = await import('../gfx/lut-core.js');
  const { _about, ...dd } = DESIGN_DEFAULTS; void _about;
  const D = await stageSettings('design', { pDir, defaults: dd });
  const gfxJ = (await readJSON(path.join(pDir, 'gfx', 'gfx.json'))) || {};
  const cap = { ...(D.captions || {}), ...(gfxJ.captions || {}) };
  const G = await stageSettings('grade', { pDir, defaults: GRADE_DEFAULTS, job: await readJSON(path.join(pDir, 'grade', 'grade.json')) });
  const Sd = await stageSettings('sound', { pDir, job: await readJSON(path.join(pDir, 'sound', 'sound.json')) });
  const finish = typeof G.finish === 'string' ? G.finish : G.finish?.preset || 'none';
  return {
    captions: { on: cap.on !== false, look: cap.look || 'pop', position: cap.position || 'auto', size: 100 },
    hook: { variant: gfxJ.hook?.variant || 'block' },
    zoom: gfxJ.movesLevel || 'normal',
    grade: { look: G.look || 'none', finish },
    music: { on: Sd.music?.enabled !== false, start: +(Sd.music?.start || 0) },
    sfx: Sd.sfx?.enabled === false ? 'off' : (Sd.sfx?.levelDb ?? 0) <= -4 ? 'quiet' : 'on',
    mix: { voice: 0, sfx: +(Sd.mix?.sfx ?? 0), music: +(Sd.mix?.music ?? 0) },
  };
}

const flat = (o, pre = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${pre}${k}.`) : [[`${pre}${k}`, v]]));
/** The fields the user changed from Claude's picks, as [path, value]. */
export const lookDiff = (claude, user) => { const c = Object.fromEntries(flat(claude)); return flat(user).filter(([k, v]) => JSON.stringify(c[k]) !== JSON.stringify(v)); };

/** Write ONLY the changed fields into the job's own files (gfx.json, grade/grade.json, sound/sound.json). */
export async function applyLook(job, user) {
  const pDir = projectDir(job);
  const claude = await lookFor(job);
  const changed = lookDiff(claude, user);
  const touched = new Set();
  const edit = async (rel, fn) => { const f = path.join(pDir, rel); await ensureDir(path.dirname(f)); const j = (await readJSON(f)) || {}; fn(j); await writeJSON(f, j); touched.add(rel); };
  for (const [k, v] of changed) {
    if (k.startsWith('captions.')) await edit('gfx/gfx.json', (j) => {
      j.captions = j.captions || {};
      if (k === 'captions.size') { const { size } = j.captions; j.captions.scale = +(v / 100).toFixed(2); void size; } else j.captions[k.slice(9)] = v;
    });
    else if (k === 'hook.variant') await edit('gfx/gfx.json', (j) => { if (j.hook) j.hook.variant = v; else j.hookVariant = v; });
    else if (k === 'zoom') await edit('gfx/gfx.json', (j) => { j.movesLevel = v; });
    else if (k.startsWith('grade.')) await edit('grade/grade.json', (j) => { j[k.slice(6)] = v; });
    else if (k === 'music.on') await edit('sound/sound.json', (j) => { j.music = { ...(j.music || {}), enabled: !!v }; });
    else if (k.startsWith('music.')) await edit('sound/sound.json', (j) => { j.music = { ...(j.music || {}), [k.slice(6)]: v }; });
    else if (k === 'sfx') await edit('sound/sound.json', (j) => { j.sfx = { ...(j.sfx || {}), enabled: v !== 'off', levelDb: v === 'quiet' ? -6 : 0 }; });
    else if (k.startsWith('mix.')) await edit('sound/sound.json', (j) => { j.mix = { ...(j.mix || {}), [k.slice(4)]: v }; });
  }
  return { changed, touched: [...touched], claude };
}

// ---------- saved looks + "save as my rule" ----------
const PROFILE = path.join(ROOT, 'profile.json');
export async function savedLooks() { return (await readJSON(PROFILE))?.looks || {}; }
export async function saveLook(name, look) {
  const n = String(name || '').trim().slice(0, 40); if (!n) throw new BeneficError('Give the look a name', 'e.g. "my reels"');
  const p = (await readJSONStrict(PROFILE)) || {}; p.looks = { ...(p.looks || {}), [n]: { ...look, at: new Date().toISOString() } }; await writeJSON(PROFILE, p);
  return p.looks;
}
/** Remember a change the user made; return the ones they made the same way on another video (→ "save as my rule?"). */
export async function noteLookChanges(job, changed) {
  const p = (await readJSONStrict(PROFILE)) || {};
  const H = p.lookHistory || {}, offers = [];
  for (const [k, v] of changed) {
    const key = `${k}=${JSON.stringify(v)}`;
    const jobs = new Set(H[key] || []); jobs.add(job);
    H[key] = [...jobs].slice(-6);
    if (jobs.size >= 2 && !(p.lookRules || {})[k]) offers.push({ field: k, value: v, jobs: [...jobs] });
  }
  p.lookHistory = H; await writeJSON(PROFILE, p);
  return offers;
}
const RULE_PATH = { 'captions.look': ['design', 'captions', 'look'], 'captions.position': ['design', 'captions', 'position'], 'grade.look': ['grade', 'look'], 'grade.finish': ['grade', 'finish'], 'zoom': ['look', 'zoom'], 'hook.variant': ['look', 'hookVariant'], 'sfx': ['look', 'sfx'] };
/** Make a repeated change a rule for every video: profile.json (the settings layer's user level) + a line in presets/RULES.md. */
export async function lookRule(field, value) {
  const at = RULE_PATH[field]; if (!at) throw new BeneficError(`"${field}" can't be a rule yet`, `One of: ${Object.keys(RULE_PATH).join(', ')}`);
  const p = (await readJSONStrict(PROFILE)) || {};
  let o = p; for (const k of at.slice(0, -1)) o = o[k] = o[k] || {};
  o[at.at(-1)] = value;
  p.lookRules = { ...(p.lookRules || {}), [field]: { value, at: new Date().toISOString() } };
  await writeJSON(PROFILE, p);
  const rf = path.join(ROOT, 'presets', 'RULES.md');
  if (exists(rf)) {
    const t = await fsp.readFile(rf, 'utf8'), line = `- Look: ${field} = ${JSON.stringify(value)} on every video (made a rule in the Studio after the same change on two videos).`;
    const lines = t.split(/\r?\n/).filter((l) => !l.startsWith(`- Look: ${field} =`));
    await fsp.writeFile(rf, lines.join('\n').replace(/\s*$/, '\n') + line + '\n');
  }
  return { field, value, file: 'profile.json' };
}
