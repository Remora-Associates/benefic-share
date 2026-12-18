// B10 (2026-12-12): the hook check in review. The first ~3 s of the transcript + the title text, checked against the method
// brain's hook rules (map in docs/SFA-BRAIN.md: hooks §2 alignment, §9 quality gates, §11 banned / weak openers).
// The script flags what a script can (opener phrases, title text missing / too long / repeating the speech / a question,
// no shared word between title and speech); on-target, curiosity loop and the silent check stay Claude's judgement (one
// line in the review note). The opener phrases are read from the brain at run time, never copied into this file; without
// the brain (or BENEFIC_SFA_BRAIN pointing nowhere) the opener check is skipped and says so.
//   hookCheck({ words, titleText, openers }) → { opening, title, items: [{ check, sev, msg }], judge }
//   hookCheckJob(job) → the same for a job (conform/words.json, gfx/gfx.json hook.lines, else the RUBRIC hook cue)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON } from './util.mjs';
import { projectDir } from './project.mjs';

export const HOOK_RULES = { openSec: 3, titleMaxWords: 5, titleMinWords: 2 };   // [hooks §9 A: text 3-5 words; hooks §2: spoken = first 3-5 s]
const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'is', 'are', 'it', 'its', "it's", 'this', 'that', 'these', 'those', 'for', 'with', 'you', 'your', 'i', 'me', 'my', 'we', 'our', 'be', 'was', 'were', 'do', 'does', 'did', 'have', 'has', 'how', 'what', 'why', 'so', 'just', 'not', 'no', 'can', 'will', 'from', 'up', 'out', 'about', 'if', 'they', 'them', 'their', 'he', 'she', 'his', 'her']);
const norm = (t) => String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const stem = (w) => w.replace(/'s$/, '').replace(/(ing|ed|es|s)$/, '').slice(0, 6);
const content = (t) => norm(t).split(' ').filter((w) => w && !STOP.has(w) && w.length > 2).map(stem);

export function brainDir() { return process.env.BENEFIC_SFA_BRAIN || path.resolve(ROOT, '..', 'BRAINS', 'short-form-academy', 'brain'); }

/** The banned / weak opener phrases quoted in the brain's hooks.md §11 → [{ phrase, sev: 'banned'|'weak' }] (null = no brain). */
export function loadOpeners(dir = brainDir()) {
  let t; try { t = fs.readFileSync(path.join(dir, 'hooks.md'), 'utf8'); } catch { return null; }
  const sec = t.split(/\r?\n## /).find((s) => /^11\./.test(s)); if (!sec) return null;
  const out = [];
  for (const l of sec.split(/\r?\n/)) {
    const m = l.match(/^- \*\*(Banned|Weak)\*\*/i); if (!m) continue;
    const first = l.split(/\.\s+(?=[A-Z(\["])/)[0];   // the bullet's first sentence names the openers; later ones give the better way
    for (const q of first.matchAll(/"([^"/]{4,})"/g)) {
      for (const part of q[1].split(/,\s+(?=[A-Z])/)) {   // a quote that strings several openers together
        const words = norm(part.replace(/…|\.\.\./g, ' ')).split(' ').filter(Boolean);
        if (words.length >= 2) out.push({ phrase: words.slice(0, 4).join(' '), sev: m[1].toLowerCase() });
      }
    }
  }
  return out;
}

/** Pure check. words: conform words [{ text, start, end }]; titleText: string or null; openers: loadOpeners() or null. */
export function hookCheck({ words = [], titleText = null, openers = null, rules = HOOK_RULES }) {
  const R = { ...HOOK_RULES, ...rules }, items = [];
  const add = (check, sev, msg) => items.push({ check, sev, msg });
  // the opening: words that start in the first openSec seconds, finished to the end of that sentence
  const ws = []; for (const w of words) { if (+w.start >= R.openSec && (!ws.length || /[.?!]["')]*$/.test(String(ws.at(-1).text)))) break; if (+w.start >= R.openSec + 3) break; ws.push(w); }
  const opening = ws.map((w) => w.text).join(' ').trim();
  const title = titleText ? String(titleText).trim() : '';
  const o = norm(opening);
  if (!opening) add('hook-speech', 'warn', 'no speech in the first 3 s: the spoken hook starts late (no dead space before the first word) [hooks §2, editing §3]');
  // title text [hooks §2 text > visual > spoken; §9 A: 3-5 words; editing §8: not the spoken line, a question in text answered in speech fails]
  if (!title) add('hook-title-missing', 'warn', 'no title text in the hook: ~3 words that say what it is about, on screen from frame 1 [hooks §2, editing §8]');
  else {
    const n = norm(title).split(' ').filter(Boolean).length;
    if (n > R.titleMaxWords) add('hook-title-long', 'warn', `title text "${title}" is ${n} words: ${R.titleMinWords + 1}-${R.titleMaxWords} words [hooks §9]`);
    if (n >= 2 && o.includes(norm(title))) add('hook-title-spoken', 'check', `title text "${title}" repeats the spoken line word for word: it should add context, not echo the speech [editing §8]`);
    if (/\?\s*$/.test(title)) add('hook-title-question', 'check', `title text "${title}" is a question: if the speech answers it, the hook fails [editing §8]`);
    // alignment heuristic: title and speech share no content word (stemmed) → they may be saying different things
    if (opening) { const a = new Set(content(title)), b = content(opening); if (a.size && !b.some((w) => a.has(w))) add('hook-align', 'check', `title text "${title}" and the opening "${opening}" share no word: do text, visual and speech say the same thing? [hooks §2 max alignment]`); }
  }
  // openers [hooks §11]
  if (openers == null) add('hook-openers', 'info', 'banned-opener list not found (the method brain is not on this machine): opener check skipped');
  else if (opening) {
    const head = o.split(' ').slice(0, 10).join(' ');
    for (const x of openers) if (head.includes(x.phrase)) { add(x.sev === 'banned' ? 'hook-banned' : 'hook-weak', x.sev === 'banned' ? 'warn' : 'check', `the opening "${opening}" uses a ${x.sev} opener ("${x.phrase}…") [hooks §11]`); break; }
    if (/^(i|i'm|im|me|my)\b/.test(o)) add('hook-weak', 'check', `the opening starts on "${o.split(' ')[0]}": weak in an educational hook unless it is a story [hooks §11]`);
  }
  const judge = 'Claude judges (one line in the review note): on-target for the buyer? a curiosity loop from contrast? the silent check (text + visual alone) and the eyes-closed check pass? [hooks §9 A-B]';
  return { opening, title, items, judge };
}

/** hookCheck for a job: title text from gfx.json hook.lines, else the RUBRIC hook cue (plan/script-cues.json hook.titleText). */
export async function hookCheckJob(job) {
  const pDir = projectDir(job);
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
  const gfx = (await readJSON(path.join(pDir, 'gfx', 'gfx.json'))) || {};
  const cues = await readJSON(path.join(pDir, 'plan', 'script-cues.json'));
  const titleText = gfx.hook?.lines?.length ? gfx.hook.lines.join(' ') : cues?.hook?.titleText || null;
  return hookCheck({ words, titleText, openers: loadOpeners() });
}
