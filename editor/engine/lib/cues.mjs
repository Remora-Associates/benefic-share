// M35 Script cues drive the edit: a RUBRIC script already says what goes on screen.
//   [SHOW: Billie, the gift bundle at the top]          → a visual (B-roll / picture / screen) at the words around it
//   [FOOTNOTE 1: say "Robert Bly, in The Copywriter's Handbook"] → the spoken credit; references[0].onscreen
//                                                         ("Robert Bly, The Copywriter's Handbook (3rd ed., 2005), ch. 14")
//                                                         is the source tag shown while it is said
// Each cue is placed on the CUT's words (conform/words.json) by the script words either side of it (content words in a
// window, so a paraphrase still lands; numbers normalised like the sort matcher). A cue whose words were cut, or that
// can't be told apart, is "unplaced" and listed for Claude.
//   placeCues(job) → plan/script-cues.json + the list for beatmap-words.md; checkCues(plan, cues) → CHECK lines.
import path from 'node:path';
import { readJSON, writeJSON } from './util.mjs';
import { projectDir } from './project.mjs';

export const CUE_RULES = { ctx: 10, win: 12, minHits: 3, minShare: 0.4 };
const STOP = new Set('the a an and or but of to in on at for with is are was were be been it its this that these those you your i my me we our they their them he she his her so just not do does did have has had can will would there here what which who how than then as by from up out about into one'.split(' '));

/** The cues of a script text in order: { id, kind: show|footnote, text, say, n, before, after } (before/after = spoken text). */
export function parseCues(raw, spoken) {
  const out = [], re = /\[(SHOW|FOOTNOTE)\s*(\d+)?\s*:?\s*([^\]]*)\]/gi; let m, k = 0;
  while ((m = re.exec(raw))) {
    const kind = m[1].toLowerCase() === 'show' ? 'show' : 'footnote';
    const say = kind === 'footnote' ? (/say\s*"([^"]*)"/i.exec(m[3])?.[1] || null) : null;
    // tail: the cue closes its sentence ("…the welcome email [SHOW: x].") → it belongs to the words BEFORE it
    const tail = /^[ \t]*([.!?;:,)]|\r?\n|$)/.test(raw.slice(m.index + m[0].length));
    out.push({ id: `C${++k}`, kind, n: m[2] ? Number(m[2]) : null, text: m[3].trim(), say, cue: m[0], tail,
      before: spoken(raw.slice(0, m.index)), after: spoken(raw.slice(m.index + m[0].length)) });
  }
  return out;
}

/** Place cues on words [{text,start,end}]: { first, last, anchor, hits, placed, why }. toks = the sort tokenizer. */
export function alignCues(cues, words, toks0, R = CUE_RULES) {
  // the sort tokenizer keeps "one" as a word mid-sentence but makes it "1" alone: one spelling on both sides here
  const toks = (x) => toks0(x).map((t) => (t === 'one' ? '1' : t));
  const T = [], tw = [];
  words.forEach((w, i) => { for (const t of toks(w.text)) { T.push(t); tw.push(i); } });
  const content = (a) => a.filter((t) => !STOP.has(t));
  const inWin = (set, a, b) => { const seen = new Set(); for (let j = Math.max(0, a); j < Math.min(T.length, b); j++) if (set.has(T[j])) seen.add(T[j]); return seen.size; };
  return cues.map((c) => {
    const L = content(toks(c.before)).slice(-R.ctx), Rt = content(toks(c.after)).slice(0, R.ctx), S = c.say ? content(toks(c.say)) : [];
    let best = { j: -1, hits: 0 }, second = 0;
    if (S.length) {   // a footnote is placed on its own spoken credit
      const s = new Set(S);
      for (let j = 0; j < T.length; j++) { if (!s.has(T[j])) continue; const h = inWin(s, j, j + S.length + 4); if (h > best.hits) { second = best.hits; best = { j, hits: h, need: S.length }; } }
      if (best.j >= 0) {   // the credit ends at its last own word, inside its sentence
        let e = best.j;
        for (let j = best.j; j < Math.min(T.length, best.j + S.length + 2); j++) { if (s.has(T[j])) e = j; if (/[.?!]["')]*$/.test(words[tw[j]].text)) break; }
        best.e = e;
      }
    } else {
      const l = new Set(L), r = new Set(Rt), lOnly = new Set(L.filter((t) => !r.has(t))), rOnly = new Set(Rt.filter((t) => !l.has(t))), eL = toks(c.before).at(-1), eR = toks(c.after)[0];   // the raw edge words (stop words too)
      const span = (a, n) => { let k = 0, m = 0; for (const t of a) { k++; if (!STOP.has(t) && ++m >= n) break; } return k; };
      const wL = Math.max(R.win, span(toks(c.before).reverse(), L.length)), wR = Math.max(R.win, span(toks(c.after), Rt.length));
      for (let j = 1; j < T.length; j++) {
        // + half a hit each when the cue's exact edges meet here (the last word before it, the first after): ties go to the true spot
        // BE8: minus half a hit per after-only word already behind j / before-only word still ahead: a repeated phrase
        // ("Fast and Slow … Fast and Slow", "Example one … Example three") no longer lets the spot drift past the cue
        // BE8: each side's window is at least as long as its context really is (10 content words + the stop words between),
        // so at the true spot every context word is already counted and drifting on gains nothing
        const h = inWin(l, j - wL, j) + inWin(r, j, j + wR) - 0.5 * (inWin(rOnly, j - wL, j) + inWin(lOnly, j, j + wR)) + (eR && T[j] === eR ? 0.5 : 0) + (eL && T[j - 1] === eL ? 0.5 : 0);
        if (h > best.hits) { if (best.j < 0 || Math.abs(j - best.j) > R.win) second = best.hits; best = { j, hits: h, need: l.size + r.size }; }
        else if (h > second && Math.abs(j - best.j) > R.win) second = h;
      }
    }
    const need = Math.max(1, best.need || 1), ok = best.j >= 0 && best.hits >= Math.min(R.minHits, need) && best.hits / need >= R.minShare && best.hits > second;
    if (!ok) return { ...c, placed: false, hits: best.hits, need, why: best.j < 0 || best.hits / need < R.minShare ? 'its words are not in the cut' : 'two places match equally' };
    const endsSent = (i) => /[.?!]["')]*$/.test(words[i].text);
    let anchor = tw[Math.min(best.j, T.length - 1)], first = anchor, last;
    // the span: a footnote = its spoken credit; a show cue = from its anchor to the end of that sentence (max 14 words);
    // a cue that closes its sentence = that sentence up to the word before the cue (max 14 words back)
    if (c.kind === 'footnote') last = tw[best.e];
    else if (c.tail && best.j > 0) { last = anchor = tw[best.j - 1]; first = last; while (first > 0 && last - first < 14 && !endsSent(first - 1)) first--; }
    else { last = anchor; while (last < words.length - 1 && last - anchor < 14 && !endsSent(last)) last++; }
    return { ...c, placed: true, anchor, first, last, hits: best.hits, need, at: +words[anchor].start.toFixed(2), said: words.slice(first, last + 1).map((w) => w.text).join(' ') };
  });
}

/** The job's script cues placed on its cut → plan/script-cues.json (null when the job has no RUBRIC script). */
export async function placeCues(job, words) {
  const RB = await import('./rubric.mjs'), { toks } = await import('./sort.mjs');
  const ln = await RB.scriptFor(job); if (!ln) return null;
  const S = await RB.getScript(ln.id, { version: ln.version }).catch(() => null); if (!S) return null;
  const cues = parseCues(S.rawBody, RB.spoken).map((c) => (c.kind === 'footnote' ? { ...c, onscreen: (S.references.filter((r) => r?.onscreen)[(c.n || 1) - 1] || S.references[(c.n || 1) - 1])?.onscreen || c.say } : c));
  const placed = alignCues(cues, words, toks).map(({ before, after, ...c }) => c);
  const out = { script: S.id, version: S.version, at: new Date().toISOString(), cues: placed };
  const H = S.hooks.find((h) => h.id === (ln.hook || S.hook)) || S.hooks[0], hc = H && hookCue(H.text);
  if (hc) out.hook = { id: H.id, ...hc };   // B7: the hook's title text + visual hook, for gfx.json hook.lines and the opening shot
  await writeJSON(path.join(projectDir(job), 'plan', 'script-cues.json'), out);
  return out;
}

/** B7: a RUBRIC hook (written with the Short Form Academy brain) opens with [SHOW: text "<title text>" over <visual hook>].
 *  → { titleText, visual } or null. The title text is NOT the spoken line: it goes on screen from frame 1. */
export function hookCue(text) {
  const m = /^\s*\[SHOW:\s*([^\]]*)\]/i.exec(String(text || '')); if (!m) return null;
  const t = /text\s*["“]([^"”]+)["”]/i.exec(m[1]), v = /\bover\s+(.+)$/i.exec(m[1]);
  return t || v ? { titleText: t ? t[1].trim() : null, visual: v ? v[1].trim() : t ? null : m[1].trim() } : null;
}

/** M35 validator part: every placed cue needs a visual (a non-face beat over its anchor) or a beat that says why not. */
export function checkCues(plan, cuesFile) {
  if (!cuesFile?.cues?.length) return [];
  const beats = plan.beats || [], out = [];
  for (const c of cuesFile.cues) {
    const what = c.kind === 'show' ? `[SHOW: ${c.text}]` : `footnote ${c.n || ''} (${c.onscreen || c.say})`;
    if (!c.placed) { out.push(`script cue ${c.id} ${what}: not placed (${c.why}); place it by hand or say why it is left out ("cueSkip" on a beat)`); continue; }
    const skip = beats.find((b) => (b.cues || []).includes(c.id) && b.cueSkip);
    const over = beats.find((b) => b.treatment !== 'face' && b.first <= c.anchor && b.last >= c.anchor);
    if (!over && !skip) out.push(`script cue ${c.id} ${what} at word #${c.anchor} "${c.said?.slice(0, 50)}": no visual on it yet${c.kind === 'footnote' ? ' (a source tag)' : ''}`);
  }
  return out;
}
