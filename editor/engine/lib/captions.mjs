// M7 captions: phrase builder, emphasis, and placement (off the face, out of the way of graphics).
// Input: the cut's words (conform/words.json), face boxes, the placed graphics. Output: phrases the runtime draws.
// M30 (caption modes v2): a dynamic-programming grouper for every phrase AND line break, nine new modes (MODES), the chin-line
// anchor (analysis/head.json), per-word entrances, a mini-markup for typed caption text, and a strict coverage check.
import { FILLERS } from './detect.mjs';

export const CAPTION_DEFAULTS = {
  on: true,
  look: 'pop',             // pop (words pop in as spoken) · karaoke (phrase shown, current word in a pill) · clean (phrase at once)
                           // M16 (from HyperFrames): highlight (box sweeps behind the spoken word) · pill (phrase in a light pill, words
                           // light up) · wipe (each word wipes on) · neon (glow, spoken word in the accent) · slam (one big word, alternating sides)
                           // M23: stacked (a small line, then the key words ~2.7x bigger 0.5 s later, the key word in the serif emphasis font)
                           // M30 modes (each sets its own words per phrase, lines, size and entrance; see MODES below):
                           //   one-word (one big word at a time) · phrase-1-3 (1-3 words, one line) · tiktok (2 lines x 2-5 words, a heavy
                           //   outline ring) · plain-3-5 (3-5 words, plain, the phrase at once) · two-size (a small line + a big line) ·
                           //   bold-stack (the stressed word bold x1.45 on its own line) · keyword-slot (a small line, the key word swapping
                           //   in place big under it) · glow-stack (lines staggered left/right/centre, the key word 120-160 px with a glow) ·
                           //   ear-to-ear (16:9 only: the phrase at eye level either side of the head; a 9:16 video falls back to plain-3-5)
  enter: null,             // M30 per-word entrance: rise (rises a few px) · blur (un-blurs) · pop (scales up) · none (just appears) ·
                           // null = the mode's own (the older looks keep their own motion)
  reveal: null,            // M30: word (each word enters as it is spoken) · phrase (the whole phrase enters at once) · null = the mode's own
  scrim: 'auto',           // M23: auto = a phrase measured under minContrast + 0.5 against the finished picture gets a box (token paper/ink) · off
  minContrast: 3,          // M23: letters vs what touches them (WCAG ratio); under this after the scrim fails the graphics stage
  size: { '9:16': 74, '16:9': 60 },          // px at 1080 on the short side (an M30 mode uses its own size unless this is changed)
  maxChars: { '9:16': 16, '16:9': 30 },      // per line (the older looks; M30 modes measure their lines from the size)
  maxLines: 2,
  maxDur: 2.6,             // s per phrase
  gapBreak: 0.38,          // a pause this long always starts a new phrase
  hold: 0.3,               // a phrase stays this long after its last word (unless the next starts)
  punctuation: 'drop',     // drop , . ; : (keep ? !) · keep
  emphasis: [],            // extra words to colour (lower case)
  edits: {},               // M29 typed edits: { "w123": "new text" } replaces the words of the phrase that starts on word 123 of
                           // conform/words.json (its id is cap-w123, stable while the cut is); "" hides that phrase.
                           // M30 mini-markup inside the text:  |  a line break · *word* bold / the key word · {word} hollow (outline
                           // only) · +word an added word that is not spoken (shown with the next word's timing). *two words* works too.
  maxEmphasis: 1,          // per phrase
  hideDuringFull: true,    // no captions over a full-screen graphic
  // M12 style knobs (a preset's design.json "captions" sets them; the runtime draws them, tokens only)
  maxWords: 0,             // words per phrase (0 = no limit; 1 = one word at a time; the "word" look forces 1)
  case: 'none',            // none | upper | lower
  weight: 800,
  stroke: 10,              // outline px at 1080 (0 = none), colour = token "stroke"
  shadow: 0,               // soft drop-shadow blur px at 1080 (0 = none), colour = css token "shadow"
  box: 'none',             // none | phrase (a rounded box behind the words, css token "card")
  position: 'auto',        // auto (under the face) | lower | center | upper | hair (M31: one level on the hair, under an above-head picture) | chin (M30: one fixed level for the whole reel, just under
                           // the lowest chin from analysis/head.json; graphics still win: the phrase moves or hides, with the reason)
  y: null,                 // the usual spot's centre as a fraction of the height (overrides position's default)
  color: 'ink', nowColor: 'accent2', emphColor: 'accent2',   // token names
  emphStyle: 'color',      // color | serif (serif italic) | big | serif-big
  emphScale: 1.3,          // size of an emphasised word with big / serif-big
  lineHeight: 1.12,
  tracking: 0,             // letter spacing in em (the pack styles use -0.05)
  align: 'center',         // center | left (left = a block on the left margin)
};

/** M30 modes. words = [min, max] per phrase (target = the usual), rows = [min, max] lines, rowWords = words per line, size = px at 1080
 *  for [9:16, 16:9]; big / key / slot = a line's size against the base; enter / reveal = the default entrance. */
export const MODES = {
  'one-word': { words: [1, 1], target: 1, rows: [1, 1], size: [100, 84], enter: 'pop', reveal: 'word' },
  'phrase-1-3': { words: [1, 3], target: 2, rows: [1, 1], chars: 16, size: [80, 66], enter: 'rise', reveal: 'word' },
  tiktok: { words: [2, 10], target: 6, rows: [1, 2], rowWords: [2, 5], chars: 28, size: [56, 56], maxSize: 60, enter: 'none', reveal: 'phrase', sentence: 'hard' },
  'plain-3-5': { words: [3, 5], target: 4, rows: [1, 2], chars: { '9:16': 20, '16:9': 34 }, size: [64, 56], enter: 'none', reveal: 'phrase' },
  'two-size': { words: [2, 6], target: 4, rows: [2, 2], big: 1.9, size: [56, 50], enter: 'rise', reveal: 'word' },
  'bold-stack': { words: [2, 7], target: 4, rows: [1, 3], key: 1.45, size: [62, 52], enter: 'rise', reveal: 'word' },
  'keyword-slot': { words: [2, 6], target: 4, rows: [1, 1], slot: 2.0, size: [52, 46], enter: 'pop', reveal: 'word' },
  'glow-stack': { words: [4, 12], target: 7, rows: [1, 5], rowWords: [1, 4], keyPx: 140, size: [56, 48], enter: 'blur', reveal: 'word' },
  'ear-to-ear': { words: [2, 8], target: 6, rows: [1, 2], rowWords: [1, 4], size: [60, 60], enter: 'rise', reveal: 'word', sentence: 'hard', only: '16:9', fallback: 'plain-3-5' },
};
export const CAPTION_LOOKS = ['pop', 'karaoke', 'clean', 'highlight', 'pill', 'wipe', 'neon', 'slam', 'stacked', 'word', ...Object.keys(MODES)];
export const ENTRANCES = ['rise', 'blur', 'pop', 'none'];

const SPOT = { '9:16': { lower: 0.72, center: 0.5, upper: 0.3 }, '16:9': { lower: 0.86, center: 0.5, upper: 0.16 } };
const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'so', 'but', 'or', 'in', 'on', 'at', 'is', 'it', 'that', 'this', 'for', 'with', 'you', 'your', 'we', 'are', 'was', 'be', 'have', 'not', 'what', 'they', 'their', 'can', 'will', 'just', 'like', 'i', 'my', 'me', 'our', 'do', 'if', 'as', 'from', 'by', 'has', 'had', 'were', 'he', 'she', 'his', 'her', 'its', "it's", "i'm", "don't", 'there', 'then', 'than', 'about', 'into', 'up', 'out', 'all', 'some', 'one', 'how', 'when', 'who', 'get', 'got']);
/** Words a line or phrase must not end on (unless a pause or a punctuation mark follows): articles, prepositions, conjunctions,
 *  possessives, subject pronouns, auxiliaries. Exported for the tests. */
export const FUNCTION_WORDS = new Set(('a an the to of in on at for with from by into onto about as than and or but nor so if because ' +
  'my your our their his her its i we you they he she i\'m we\'re you\'re they\'re he\'s she\'s is are was were be been am ' +
  'have has had will would can could should shall may might must').split(' '));
const norm = (t) => String(t).toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}'%$£€]/gu, '');
const NUMWORD = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million|billion|percent)$/;
const LEAN = 1000;   // the cost of ending a line or phrase on a leaning word: above every other soft cost, so it only happens when nothing else fits
const ENDS = /[.?!]["”')]*$/, SOFT = /[,;:]["”')]*$/;
/** True when a break after this word is a "leaning" break (a function word with no punctuation and no pause after it). */
export const leans = (text, gapAfter, gapBreak = CAPTION_DEFAULTS.gapBreak) => FUNCTION_WORDS.has(norm(text)) && !ENDS.test(text) && !SOFT.test(text) && !(gapAfter >= gapBreak);

function display(t, mode) {
  let s = String(t).trim();
  if (mode === 'drop') s = s.replace(/[,.;:]+$/g, '').replace(/^[,.;:]+/, '');
  return s;
}
const sizeOf = (o, fmt) => (o.size && o.size[fmt]) || CAPTION_DEFAULTS.size[fmt] || 64;

/** Resolve a caption config for one format: the look's derived knobs (mode words, size, entrance), the M29 size scale, and the
 *  ear-to-ear fallback in 9:16 (o.fallback = the reason). Idempotent. */
export function captionOptions(o0, fmt) {
  if (o0?._resolved === fmt) return o0;
  const o = { ...CAPTION_DEFAULTS, ...(o0 || {}) };
  const userSize = JSON.stringify(o.size) !== JSON.stringify(CAPTION_DEFAULTS.size);
  if (!CAPTION_LOOKS.includes(o.look)) o.look = 'pop';
  const want = MODES[o.look];
  if (want?.only && want.only !== fmt) { o.fallback = `${o.look} needs a ${want.only} frame (room beside the head at eye level); this ${fmt} video uses ${want.fallback} instead`; o.look = want.fallback; }
  const M = MODES[o.look];
  if (M) {
    if (!userSize) o.size = { ...o.size, [fmt]: M.size[fmt === '16:9' ? 1 : 0] };
    if (M.maxSize) o.size = { ...o.size, [fmt]: Math.min(M.maxSize, sizeOf(o, fmt)) };
    o.enter = ENTRANCES.includes(o.enter) ? o.enter : M.enter;
    o.reveal = o.reveal === 'phrase' || o.reveal === 'word' ? o.reveal : M.reveal;
    o.maxEmphasis = Math.max(1, o.maxEmphasis || 1);
  } else {
    if (o.look === 'word' || o.look === 'slam') o.maxWords = 1;
    if (o.look === 'stacked') { o.maxWords = o.maxWords || 5; o.maxEmphasis = Math.max(1, o.maxEmphasis || 1); }
    if (o.look === 'slam') o.size = Object.fromEntries(Object.entries(o.size || {}).map(([k, v]) => [k, Math.round(v * 1.6)]));
    o.enter = ENTRANCES.includes(o.enter) ? o.enter : null;
  }
  if (o.scale && o.scale !== 1) o.size = Object.fromEntries(Object.entries(o.size || {}).map(([k, v]) => [k, Math.round(v * o.scale)]));   // M29: the look panel's size
  o._resolved = fmt;
  return o;
}

/** The usable width (px) of a caption block. */
const blockW = (fmt, W, look) => { const w = Math.round(fmt === '9:16' ? 0.8 * W : 0.7 * W); const u = (fmt === '9:16' ? W : (W * 9) / 16) / 1080; return look === 'glow-stack' ? Math.min(w, Math.round(940 * u)) : w; };   // glow-stack: a block <= 940 px (at 1080)
/** The grouping rules of a resolved config: words per phrase, lines, characters per line (at the base size, 1080 canvas). */
function rulesOf(o, fmt) {
  const M = MODES[o.look];
  const W = fmt === '9:16' ? 1080 : 1920, size = sizeOf(o, fmt), maxW = blockW(fmt, W, o.look);
  const perPx = (scale = 1) => Math.max(4, Math.floor(maxW / (size * scale * 0.6)));
  if (!M) {
    const maxC = (o.maxChars && o.maxChars[fmt]) || 16;
    const mw = o.maxWords > 0 ? o.maxWords : 99;
    return { words: [1, mw], target: 0, rows: [1, Math.max(1, o.maxLines || 2)], rowWords: [1, 99], chars: () => maxC, sentence: 'soft' };
  }
  const base = (o.modeChars && o.modeChars[fmt]) || (M.chars ? (typeof M.chars === 'object' ? M.chars[fmt] : M.chars) : perPx());   // M63: a style's modeChars beats the mode's (maxChars is in CAPTION_DEFAULTS, so it can't be the switch); maxLinesStrict caps the mode's rows at maxLines (opt-in: this-versus-that / top-five set maxLines 1 without it)
  let chars = () => base;
  if (o.look === 'two-size') chars = (r, n) => (n === 2 && r === 1 ? perPx(M.big) : base);
  if (o.look === 'ear-to-ear') chars = () => Math.floor(perPx() * 0.42);   // each side gets about 30 % of the frame width
  return { words: [M.words[0], o.maxWords > 0 ? Math.min(o.maxWords, M.words[1]) : M.words[1]], target: M.target, rows: o.maxLinesStrict && o.maxLines > 0 ? [M.rows[0], Math.max(M.rows[0], Math.min(M.rows[1], o.maxLines))] : M.rows, rowWords: M.rowWords || [1, 99], chars, sentence: M.sentence || 'soft', soft: 1.25 };
}

// ---------- the DP grouper ----------
/** Cost of breaking after word k (between k and k+1) of `ws` (texts = display texts). */
function breakCost(ws, k, gapBreak, leanCost = LEAN) {
  if (k >= ws.length - 1) return 0;
  const w = ws[k], nx = ws[k + 1], gap = nx.start - w.end;
  if (gap >= gapBreak || ENDS.test(w.text)) return 0;
  let c = SOFT.test(w.text) ? 1 : gap >= gapBreak * 0.6 ? 2.5 : 5;
  if (leans(w.text, gap, gapBreak)) c += leanCost;                            // never end on the/to/and/my… (only when nothing else fits)
  if (ENDS.test(nx.text)) c += 6;   // the sentence's last word would start the next line alone
  if (gap < 0.05 && norm(w.text).length <= 3 && norm(nx.text).length <= 3) c += 3;   // inside a short tight phrase
  return c;
}
/** Split words a..b-1 into lines: minimise raggedness + break costs. Returns { cost, rows: [[k...]] } (k relative to a) or null. */
function breakRows(ws, a, b, R, len, gapBreak, forceRows = null, leanCost = LEAN) {
  const n = b - a;
  const [r0, r1] = forceRows || R.rows;
  let best = null;
  for (let nr = Math.max(1, r0); nr <= Math.min(r1, n); nr++) {
    // dp[r][k] = best cost to put the first k words into r rows
    const dp = Array.from({ length: nr + 1 }, () => new Array(n + 1).fill(Infinity)), from = Array.from({ length: nr + 1 }, () => new Array(n + 1).fill(-1));
    dp[0][0] = 0;
    for (let r = 1; r <= nr; r++) {
      const lim = R.chars(r - 1, nr);
      for (let k = 1; k <= n; k++) for (let i = r - 1; i < k; i++) {
        if (dp[r - 1][i] === Infinity) continue;
        const cnt = k - i, L = len(a + i, a + k);
        if (L > lim * (R.soft || 1) && cnt > 1) continue;   // a mode's line may run a little long: the runtime shrinks it to fit
        let c = dp[r - 1][i];
        if (cnt < R.rowWords[0] || cnt > R.rowWords[1]) c += 30;
        if (k < n) c += breakCost(ws, a + k - 1, gapBreak, leanCost) * 0.8;
        if (nr > 1) c += 10 * ((lim - L) / lim) ** 2 * (k < n || nr === 1 ? 1 : 0.5);   // raggedness (the last line may be shorter)
        if (L > lim) c += 40 * (L / lim - 1) + 4;
        if (c < dp[r][k]) { dp[r][k] = c; from[r][k] = i; }
      }
    }
    if (dp[nr][n] === Infinity) continue;
    let c = dp[nr][n] + (nr - 1) * 1.5;
    if (nr > 1) { const ls = []; let k = n; for (let r = nr; r > 0; r--) { const i = from[r][k]; ls.push(len(a + i, a + k)); k = i; } const m = ls.reduce((x, y) => x + y, 0) / nr; c += ls.reduce((x, y) => x + ((y - m) / R.chars(0, nr)) ** 2, 0) * 6; }
    if (!best || c < best.cost) {
      const rows = []; let k = n;
      for (let r = nr; r > 0; r--) { const i = from[r][k]; rows.unshift(Array.from({ length: k - i }, (_, j) => i + j)); k = i; }
      best = { cost: c, rows };
    }
  }
  return best;
}
/** Group words into phrases (and each phrase into lines) by dynamic programming over the whole list. */
function groupDP(ws, o, R) {
  const N = ws.length, gapBreak = o.gapBreak, lc = o.leanCost || LEAN;
  const L = ws.map((w) => display(w.text, o.punctuation).length);
  const pre = [0]; for (const x of L) pre.push(pre.at(-1) + x + 1);
  const len = (i, j) => pre[j] - pre[i] - 1;
  const best = new Array(N + 1).fill(Infinity), from = new Array(N + 1).fill(-1), rowsAt = new Array(N + 1);
  best[0] = 0;
  const [wMin, wMax] = R.words, span = Math.max(1, wMax - wMin);
  for (let j = 1; j <= N; j++) {
    for (let i = j - 1; i >= Math.max(0, j - wMax); i--) {
      if (best[i] === Infinity) continue;
      const n = j - i;
      if (n > 1) {   // hard: a pause >= gapBreak inside, over maxDur (both only grow as the phrase reaches further back)
        if (ws[i + 1].start - ws[i].end >= gapBreak) break;
        if (ws[j - 1].end - ws[i].start > o.maxDur) break;
      }
      let c = best[i] + 2;
      for (let k = i; k < j - 1; k++) if (ENDS.test(ws[k].text)) c += R.sentence === 'hard' ? 5000 : 25;   // a sentence end inside
      if (n < wMin) c += (o.shortCost || 100) * (wMin - n);   // under the word range: only when a pause, a leaning break or a hard rule leaves no other way
      if (R.target) c += ((n - R.target) ** 2) / span;
      c += breakCost(ws, j - 1, gapBreak, lc);
      const rows = breakRows(ws, i, j, R, len, gapBreak, null, lc);
      if (!rows) { if (n > 1) continue; }
      c += rows ? rows.cost : 0;
      if (c < best[j]) { best[j] = c; from[j] = i; rowsAt[j] = rows ? rows.rows : [[0]]; }
    }
    if (best[j] === Infinity) { best[j] = best[j - 1] + 50; from[j] = j - 1; rowsAt[j] = [[0]]; }   // a lone word that fits nothing (never happens with sane knobs)
  }
  const out = []; let j = N;
  while (j > 0) { const i = from[j]; out.unshift({ ws: ws.slice(i, j), rows: rowsAt[j] }); j = i; }
  return { phrases: out, len };
}

// ---------- mini-markup ----------
/** Parse typed caption text: "|" line break, *bold*, {hollow}, +added. → [{ text, b, hol, add, br }] (br = a line break before it). */
export function parseMarkup(text) {
  const out = []; let br = false, bold = false, hol = false;
  const toks = String(text).replace(/\|/g, ' | ').trim().split(/\s+/).filter(Boolean);
  for (let t of toks) {
    if (t === '|') { br = out.length > 0; continue; }
    let add = false, b = bold, h = hol;
    if (t.startsWith('+') && t.length > 1) { add = true; t = t.slice(1); }
    if (t.startsWith('*')) { b = true; t = t.slice(1); if (!t.includes('*')) bold = true; }
    if (t.startsWith('{')) { h = true; t = t.slice(1); if (!t.includes('}')) hol = true; }
    if (/\*([^\p{L}\p{N}]*)$/u.test(t)) { b = true; bold = false; t = t.replace(/\*(?=[^\p{L}\p{N}]*$)/u, ''); }
    if (/\}([^\p{L}\p{N}]*)$/u.test(t)) { h = true; hol = false; t = t.replace(/\}(?=[^\p{L}\p{N}]*$)/u, ''); }
    if (!t) continue;
    out.push({ text: t, ...(b ? { b: true } : {}), ...(h ? { hol: true } : {}), ...(add ? { add: true } : {}), ...(br ? { br: true } : {}) });
    br = false;
  }
  return out;
}

/** Words → phrases [{ id, s, e, chars, lines, rows, key, src, words: [{ text, s, e, emph, i }] }]. id = cap-w<N>, N = the index (in `words`,
 *  the cut's conform/words.json) of the phrase's first word: stable across re-renders while the cut stays the same (M29 typed edits).
 *  The returned array carries .dropped (phrases hidden by a typed "" edit, for the coverage check). */
export function buildPhrases(words, o0, fmt, keyTerms = new Set()) {
  const o = captionOptions(o0, fmt), R = rulesOf(o, fmt);
  const index = new Map(words.map((w, i) => [w, i]));
  const ws = words.filter((w) => !FILLERS.has(norm(w.text)) && norm(w.text)).map((w) => ({ ...w, _i: index.get(w) ?? w.i }));
  const { phrases: groups, len } = groupDP(ws, o, R);
  const dropped = [];
  // M29: stable ids + typed caption edits (the new words share the phrase's time, one-to-one when the count is the same)
  const edits = o.edits || {}, spans = o.editSpans || {};
  const phrases = [], staleEdits = [];
  for (const g of groups) {
    const p = g.ws, i0 = p[0]._i, src = [i0, p.at(-1)._i];
    const id = `cap-w${i0}`; let t = edits[`w${i0}`];
    // audit 2026-12-03: an edit made on another grouping (look change, recut) covers other words now: don't apply it (that dropped or
    // repeated spoken words while the coverage check said "exact"); show the spoken words and report the edit so it can be retyped
    const sp = spans[`w${i0}`];
    if (t != null && sp && (sp[0] !== src[0] || sp[1] !== src[1])) { staleEdits.push({ id, was: sp, now: src, text: t }); t = null; }
    if (t == null) { phrases.push({ id, src, ws: p, rows: g.rows }); continue; }
    const toks = parseMarkup(t);
    if (!toks.length) { dropped.push({ id, src }); continue; }
    const a = p[0].start, b = p.at(-1).end, spoken = toks.filter((x) => !x.add);
    if (spoken.length === p.length) spoken.forEach((x, j) => { x.start = p[j].start; x.end = p[j].end; x._i = p[j]._i; });
    else {
      const Lt = spoken.reduce((n, x) => n + x.text.length + 1, 0); let c = 0;
      spoken.forEach((x) => { x.start = a + ((b - a) * c) / Lt; c += x.text.length + 1; x.end = Math.max(x.start + 0.02, a + ((b - a) * c) / Lt - 0.02); });
    }
    toks.forEach((x, j) => { if (!x.add) return; const nx = toks.slice(j + 1).find((y) => !y.add) || [...toks.slice(0, j)].reverse().find((y) => !y.add); x.start = nx ? nx.start : a; x.end = nx ? nx.end : b; });
    const nw = toks.map((x) => ({ ...x, text: x.text }));
    let rows;
    if (nw.some((x) => x.br)) { rows = []; nw.forEach((x, k) => { if (!k || x.br) rows.push([]); rows.at(-1).push(k); }); }
    phrases.push({ id, src, ws: nw, rows, edited: true, marked: nw.some((x) => x.br || x.b || x.hol || x.add) });
  }
  const extra = new Set((o.emphasis || []).map(norm));
  const M = MODES[o.look];
  const out = phrases.map((P, k) => {
    const p = P.ws, next = phrases[k + 1];
    const s = p[0].start, eSpeech = Math.max(...p.map((w) => w.end));
    const e = next ? Math.min(next.ws[0].start, eSpeech + o.hold) : eSpeech + o.hold;
    // emphasis: numbers, words named in the graphics, proper nouns mid-sentence, the user's list, *marked*; longest first, capped
    const cands = p.map((w, i) => {
      const n = norm(w.text), raw = String(w.text).replace(/[^\p{L}\p{N}%$£€]/gu, '');
      let score = 0;
      if (/\d/.test(n) || NUMWORD.test(n)) score = 3;
      if (keyTerms.has(n) && !STOP.has(n)) score = Math.max(score, 3);
      if (extra.has(n)) score = 4;
      if (w.b) score = 5;
      if (!score && i > 0 && /^\p{Lu}/u.test(raw) && raw !== 'I' && raw.length > 2 && !ENDS.test(p[i - 1].text)) score = 2;
      return { i, score, n: n.length };
    }).filter((x) => x.score).sort((a, b) => b.score - a.score || b.n - a.n).slice(0, o.maxEmphasis);
    const emph = new Set(cands.map((x) => x.i));
    // the key (stressed) word for the modes that build around one: emphasis first, else the longest content word (later wins a tie)
    let key = cands.length ? cands[0].i : -1;
    if (M && key < 0 && p.length) { let bl = -1; p.forEach((w, i) => { const n = norm(w.text); const l = STOP.has(n) || w.add ? 0 : n.length; if (l >= bl) { bl = l; key = i; } }); }
    if (M && key >= 0 && !['tiktok', 'plain-3-5', 'one-word', 'phrase-1-3', 'ear-to-ear'].includes(o.look)) emph.add(key);
    const wout = p.map((w, i) => ({ text: display(w.text, o.punctuation), s: +w.start.toFixed(3), e: +w.end.toFixed(3), emph: emph.has(i),
      ...(w._i != null ? { i: w._i } : {}), ...(o.look === 'glow-stack' && STOP.has(norm(w.text)) && i !== key ? { fn: true } : {}), ...(w.b ? { b: true } : {}), ...(w.hol ? { hol: true } : {}), ...(w.add ? { add: true } : {}) }));
    const plen = (i, j) => wout.slice(i, j).reduce((n, w) => n + w.text.length + 1, -1);
    let rows = P.rows;
    if (!rows || (P.edited && !P.marked && rows.flat().length !== p.length)) rows = (breakRows(p.map((w) => ({ ...w, text: w.text })), 0, p.length, R, plen, o.gapBreak) || { rows: [p.map((_, i) => i)] }).rows;
    const ph = { id: P.id, ...(P.edited ? { edited: true } : {}), src: P.src, s: +s.toFixed(3), e: +e.toFixed(3), chars: plen(0, p.length), words: wout };
    ph.rows = rowsFor(ph, rows, key, o, fmt, R);
    ph.key = M ? key : undefined;
    ph.lines = M ? ph.rows.length : Math.min(o.maxLines, Math.max(1, rows.length));
    if (o.look === 'stacked') { const n = wout.length, ei = wout.findIndex((w) => w.emph); ph.big = n < 2 ? 0 : ei >= Math.max(1, n - 3) ? ei : Math.max(1, n - (n > 3 ? 2 : 1)); ph.lines = 2; }   // M23
    return ph;
  });
  out.dropped = dropped;
  out.staleEdits = staleEdits;   // audit 2026-12-03: typed edits not applied because the phrase now covers other words (gfx.mjs reports them)
  return out;
}

/** The key word's line starts on the words leaning into it ("on PRICE"), so the line before never ends on a function word. */
function leadIn(ws, key, gapBreak) {
  let a = key;
  while (a > 0 && key - a < 3 && leans(ws[a - 1].text, ws[a].s - ws[a - 1].e, gapBreak)) a--;
  return a;
}
/** The lines of one phrase as the runtime draws them: [{ k: [word indexes], cls, align, scale }]. */
function rowsFor(ph, rows, key, o, fmt, R) {
  const M = MODES[o.look], n = ph.words.length, all = ph.words.map((_, i) => i);
  if (!M) return rows.map((k) => ({ k }));
  const sub = (a, b) => (b > a ? (breakRows(ph.words.map((w) => ({ text: w.text, start: w.s, end: w.e })), a, b, { ...R, rows: [1, 2], chars: R.chars }, (i, j) => ph.words.slice(i, j).reduce((x, w) => x + w.text.length + 1, -1), o.gapBreak) || { rows: [Array.from({ length: b - a }, (_, j) => j)] }).rows.map((r) => r.map((j) => j + a)) : []);
  const explicit = ph.edited && rows.length > 1 && ph.words.length === rows.flat().length && ph.words.some((w) => w.b || w.hol || w.add) ? rows : null;
  switch (o.look) {
    case 'two-size': {
      if (n < 2) return [{ k: all, cls: 'big', scale: M.big }];
      const rr = rows.length === 2 ? rows : (breakRows(ph.words.map((w) => ({ text: w.text, start: w.s, end: w.e })), 0, n, R, (i, j) => ph.words.slice(i, j).reduce((x, w) => x + w.text.length + 1, -1), o.gapBreak, [2, 2]) || { rows: [all.slice(0, n - 1), [n - 1]] }).rows;
      return rr.map((k, r) => (r === rr.length - 1 ? { k, cls: 'big', scale: M.big } : { k, cls: 'small' }));
    }
    case 'bold-stack': {
      if (explicit) return explicit.map((k) => ({ k, ...(k.includes(key) ? { cls: 'key', kw: key, kscale: M.key } : {}) }));
      if (key < 0) return rows.map((k) => ({ k }));
      const a = leadIn(ph.words, key, o.gapBreak);
      return [...sub(0, a).map((k) => ({ k })), { k: all.slice(a, key + 1), cls: 'key', kw: key, kscale: M.key }, ...sub(key + 1, n).map((k) => ({ k }))];
    }
    case 'keyword-slot': {
      const slot = all.filter((i) => i === key || (!STOP.has(norm(ph.words[i].text)) && norm(ph.words[i].text).length > 2));
      return [{ k: all, cls: 'small' }, { k: slot.length ? slot : [Math.max(0, key)], cls: 'slot', scale: M.slot }];
    }
    case 'glow-stack': {
      const u = 1, size = sizeOf(o, fmt) * u, scale = +(Math.min(160, Math.max(120, M.keyPx)) / size).toFixed(3);
      const a0 = key < 0 ? 0 : leadIn(ph.words, key, o.gapBreak);
      const base = explicit ? explicit.map((k) => ({ k, cls: k.includes(key) ? 'key' : '' })) : key < 0 ? rows.map((k) => ({ k })) : [...sub(0, a0).map((k) => ({ k })), { k: all.slice(a0, key + 1), cls: 'key' }, ...sub(key + 1, n).map((k) => ({ k }))];
      const AL = ['left', 'right', 'center']; let a = 0;
      return base.map((r) => (r.cls === 'key' ? { ...r, align: 'center', kw: key, kscale: scale } : { ...r, align: AL[a++ % 3] }));
    }
    case 'ear-to-ear': {
      const rr = rows.length <= 2 ? rows : [rows.slice(0, -1).flat(), rows.at(-1)];
      return rr.map((k, r) => ({ k, cls: r ? 'right' : 'left' }));
    }
    default: return rows.map((k) => ({ k }));
  }
}

/** Every spoken non-filler word appears in exactly one phrase, in order (or inside a phrase replaced or hidden by a typed edit).
 *  → { ok, words, phrases, problem: { kind: 'missing' | 'duplicated' | 'order', i, text } | null, line } */
export function checkCoverage(words, phrases, dropped = phrases?.dropped || []) {
  const want = []; words.forEach((w, i) => { const n = norm(w.text); if (n && !FILLERS.has(n)) want.push(i); });
  const units = [...phrases.map((p) => ({ p, a: p.src?.[0] ?? p.words.find((w) => w.i != null)?.i ?? -1 })), ...dropped.map((d) => ({ d, a: d.src[0] }))];
  const order = phrases.map((p) => p.src?.[0] ?? -1);
  let problem = null;
  for (let k = 1; k < order.length && !problem; k++) if (order[k] <= order[k - 1]) problem = { kind: 'order', i: order[k], text: words[order[k]]?.text };
  units.sort((x, y) => x.a - y.a);
  const seen = [];
  for (const u of units) {
    if (u.d || u.p.edited) { const [a, b] = (u.d || u.p).src; for (const i of want) if (i >= a && i <= b) seen.push(i); }
    else for (const w of u.p.words) if (w.i != null) seen.push(w.i); else if (!w.add && !problem) problem = { kind: 'missing', i: -1, text: w.text };
  }
  let x = 0;
  for (let y = 0; y < seen.length && !problem; y++) {
    const i = seen[y];
    if (i === want[x]) { x++; continue; }
    if (want.indexOf(i) < x) problem = { kind: 'duplicated', i, text: words[i]?.text };
    else problem = { kind: 'missing', i: want[x], text: words[want[x]]?.text };
  }
  if (!problem && x < want.length) problem = { kind: 'missing', i: want[x], text: words[want[x]]?.text };
  const line = problem ? `${problem.kind === 'missing' ? 'missing' : problem.kind === 'duplicated' ? 'shown twice' : 'out of order'}: word ${problem.i} "${problem.text}"` : `exact: all ${want.length} spoken words in ${phrases.length} phrases, once each, in order`;
  return { ok: !problem, words: want.length, phrases: phrases.length, problem, line };
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Estimated height (px) of a phrase block at `size`. */
function heightOf(p, o, size) {
  if (MODES[o.look]) {
    if (o.look === 'ear-to-ear') return size * (o.lineHeight || 1.12) * (p.where === 'beside' ? 2 : 1) + size * 0.3;
    return p.rows.reduce((h, r) => h + (r.scale || r.kscale || 1) * size * (r.cls === 'big' || r.cls === 'key' ? 1.0 : (o.lineHeight || 1.12)), 0) + size * 0.3;
  }
  const big = p.words.some((w) => w.emph) && /big/.test(o.emphStyle || '') ? (o.emphScale || 1.3) : 1;
  return (p.lines || 1) * size * (o.lineHeight || 1.12) * Math.max(1, big * 0.85) * (o.look === 'stacked' ? 1.5 : 1) + size * 0.3;
}

/**
 * Give every phrase a vertical centre (fraction of the frame) or null (hidden), with the reason.
 * faceAt(s, e) → padded face box (px) over that time or null; graphics: [{ on, off, treatment, layout, rect (px, placed) }]
 * extra.head = analysis/head.json (position "chin", ear-to-ear). Each placed phrase gets box (px) = the block's estimated rect.
 */
export function placePhrases(phrases, o0, fmt, W, H, faceAt0, graphics, { head = null, crop = null } = {}) {
  // 2026-12-14 (rt-spam-complaints n7, take-open-rate n1/n3): a punch-in scales the picture, so the face (and the chin) sit lower
  // and bigger than the source says. crop(t) = the renderer's own { z, X, Y } (moves.mjs cropAt); a face box or a level is mapped
  // through it at the phrase's start, middle and end, and the widest result is the one captions keep off.
  const zooms = (s, e) => (crop ? [s, (s + e) / 2, Math.max(s, e - 0.001)].map(crop).filter((c) => c && c.z > 1.001) : []);
  const faceAt = (s, e) => {
    const f = faceAt0(s, e), zs = zooms(s, e);
    if (!f || !zs.length) return f;
    let x0 = f.x, y0 = f.y, x1 = f.x + f.w, y1 = f.y + f.h;
    for (const c of zs) { x0 = Math.min(x0, f.x * c.z - c.X); y0 = Math.min(y0, f.y * c.z - c.Y); x1 = Math.max(x1, (f.x + f.w) * c.z - c.X); y1 = Math.max(y1, (f.y + f.h) * c.z - c.Y); }
    return { ...f, x: Math.max(0, x0), y: Math.max(0, y0), w: Math.min(W, x1) - Math.max(0, x0), h: Math.min(H, y1) - Math.max(0, y0) };
  };
  const chinAt = (lvl, s, e) => zooms(s, e).reduce((m, c) => Math.max(m, (lvl * H * c.z - c.Y) / H), lvl);
  const o = captionOptions(o0, fmt);
  const u = Math.min(W, H) / 1080, size = sizeOf(o, fmt) * u, gap = 26 * u;
  // M42: 9:16 captions stay above Instagram's bottom 420 px (its caption + buttons; gfx.mjs SAFE_ZONES), with an 8 px gap
  const safe = fmt === '9:16' ? { y0: 0.13 * H, y1: Math.min(0.80 * H, H - (420 + 8) * (W / 1080)) } : { y0: 0.07 * H, y1: 0.93 * H };
  const maxW = blockW(fmt, W, o.look), x = (W - maxW) / 2;
  const stats = { hidden: 0, moved: 0, reasons: {}, notes: [] };
  let chin = null;
  if (o.position === 'hair') {   // M31 (overhead explainer): one level for the whole reel on the hair, the block's top just under the above-head line
    if (head?.ok && head.lines?.overhead != null) chin = Math.min(0.9, head.lines.overhead + 0.008);
    else stats.notes.push(`hair line: ${head?.why || 'no head metrics'}; captions use the usual spot (auto) instead`);
  }
  if (o.position === 'chin') {
    if (head?.ok && head.lines?.chin != null) chin = head.lines.chin;
    else stats.notes.push(`chin line: ${head?.why || 'no head metrics'}; captions use the usual spot (auto) instead`);
  }
  if (o.fallback) stats.notes.push(o.fallback);
  for (const p of phrases) {
    let hgt = heightOf(p, o, size);
    delete p.top; delete p.box; delete p.ex; delete p.fit; delete p.v0; delete p.v1;
    let live = graphics.filter((g) => g.on < p.e && g.off > p.s);
    const full = live.find((g) => g.treatment !== 'overlay' && g.layout === 'full');
    let split = live.find((g) => g.treatment !== 'overlay' && (g.layout === 'split' || g.presenter));   // night-class presenter: above the head
    // 2026-12-14 (mm-sale-borrowed n3-n8): a phrase straddling a split-screen switch is placed for the layout it spends most of its
    // time in and is hidden on the other side of the switch (v0/v1 = its visible window), so a seam caption never runs onto the
    // full-frame face and a chin caption never sits inside the panel
    if (split && (split.on > p.s || split.off < p.e)) {
      const inSplit = (Math.min(p.e, split.off) - Math.max(p.s, split.on)) / Math.max(0.001, p.e - p.s);
      if (inSplit >= 0.5) { if (split.on > p.s) p.v0 = +split.on.toFixed(3); if (split.off < p.e) p.v1 = +split.off.toFixed(3); }
      else { if (split.on <= p.s) p.v0 = +split.off.toFixed(3); else p.v1 = +split.on.toFixed(3); live = live.filter((g) => g !== split); split = null; }
    }
    const why = (r) => { p.y = null; p.why = r; stats.hidden++; stats.reasons[r] = (stats.reasons[r] || 0) + 1; };
    const boxes = live.filter((g) => g.rect).map((g) => g.rect);
    if (full && full.params?.capY != null) { p.y = +full.params.capY; p.where = 'full'; p.box = { x, y: Math.round(p.y * H - hgt / 2), w: maxW, h: Math.round(hgt) }; continue; }   // M63: a full graphic that leaves a caption spot (bhairoo finale)
    if (full && o.hideDuringFull) { why('full-screen graphic'); continue; }
    if (split) {   // 9:16: just above the seam, in the panel's free bottom (the re-framed head is right under the seam); 16:9: bottom of the face half
      if (fmt === '9:16') {   // M30: a tall block (stacks, two sizes) must not climb into the panel's own words: shrink it to the free room, or hide it
        const seamY = (split.reframe?.top ?? 0.5) * H;   // M63: the style's split height
        if (o.seam === 'below' && !split.presenter) { p.y = +((seamY + gap * 1.2 + hgt / 2) / H).toFixed(4); p.where = 'seam'; p.box = { x, y: Math.round(p.y * H - hgt / 2), w: maxW, h: Math.round(hgt) }; continue; }   // M63: just under the seam, over the head panel's headroom
        const bottom = (split.presenter ? split.presenter.capBottom : seamY) - gap, roof = Math.max(0, ...live.filter((g) => g.rect && g.layout !== 'split' && g.layout !== 'full' && !g.presenter).map((g) => g.rect).filter((r) => r.y < bottom && r.y + r.h > bottom - hgt && r.x < x + maxW && r.x + r.w > x).map((r) => r.y + r.h + gap * 0.5));
        const room = bottom - roof;
        if (room < hgt * 0.55) { why('no room above the split-screen seam'); continue; }
        if (room < hgt) { p.fit = +(room / hgt).toFixed(3); hgt = room; }
        p.y = +((bottom - hgt / 2) / H).toFixed(4);
      } else p.y = 0.88;
      p.where = 'seam'; if (chin != null) { p.moved = 'a split-screen graphic: above the seam'; stats.moved++; } p.box = { x, y: Math.round(p.y * H - hgt / 2), w: maxW, h: Math.round(hgt) }; continue;
    }
    const face = faceAt(p.s, p.e);
    if (o.look === 'ear-to-ear') {   // M30: either side of the head at eye level, placed for the widest the head gets while the phrase is up
      const r = earToEar(p, o, W, H, face, head, size, boxes);
      if (r.ok) { Object.assign(p, r.set); continue; }
      p.moved = r.why; stats.moved++; stats.reasons[r.why] = (stats.reasons[r.why] || 0) + 1;
      p.rows = [{ k: p.rows.flatMap((x) => x.k) }]; hgt = heightOf(p, { ...o, look: 'plain-3-5' }, size);
    }
    const ok = (cy, h = hgt) => { const r = { x, y: cy - h / 2, w: maxW, h }; return r.y >= safe.y0 && r.y + r.h <= safe.y1 && !(face && overlaps(r, face)) && !boxes.some((b) => overlaps(r, b)); };
    if (chin != null) {   // M30 chin line: the block's top at one level for the whole reel
      const pc = chinAt(chin, p.s, p.e), top = pc * H, floor = fmt === '9:16' ? safe.y1 : 0.97 * H;
      let fit = 1;
      if (top + hgt > floor && floor - top >= 0.6 * hgt) fit = +((floor - top) / hgt).toFixed(3);
      const r = { x, y: top, w: maxW, h: hgt * fit };
      if (r.y + r.h <= floor + 1 && !boxes.some((b) => overlaps(r, b))) {
        p.top = +pc.toFixed(4); if (pc > chin + 0.002) p.zoomed = true; p.y = +((top + (hgt * fit) / 2) / H).toFixed(4); p.where = 'chin'; if (fit < 1) p.fit = fit;
        p.box = { x, y: Math.round(top), w: maxW, h: Math.round(hgt * fit) }; continue;
      }
      p.moved = boxes.some((b) => overlaps(r, b)) ? 'a graphic sits on the chin line' : 'no room under the chin'; stats.moved++;
    }
    const tries = [];
    const spot = o.y != null ? o.y : o.position && !['auto', 'chin', 'hair'].includes(o.position) ? SPOT[fmt][o.position] : null;
    if (spot != null) tries.push(spot * H);
    if (fmt === '9:16') {
      if (face) tries.push(face.y + face.h + gap + hgt / 2);
      tries.push(0.70 * H, safe.y1 - hgt / 2 - gap);
      if (face) tries.push(face.y - gap - hgt / 2);
      tries.push(safe.y0 + hgt / 2 + gap);
    } else {
      tries.push(0.86 * H, safe.y1 - hgt / 2 - gap, safe.y0 + hgt / 2 + gap);
    }
    const yy = tries.find((t) => ok(t));
    if (yy == null) { why(face ? 'no free space off the face' : 'no free space'); continue; }
    p.y = +(yy / H).toFixed(4);
    p.box = { x, y: Math.round(yy - hgt / 2), w: maxW, h: Math.round(hgt) };
    if (chin == null && tries.indexOf(yy) > (spot != null ? 0 : 1)) stats.moved++;
  }
  return { phrases, maxW, size: Math.round(size), stats };
}

/** Ear-to-ear placement of one phrase → { ok, set } or { ok: false, why }. Off-centre speaker: both halves beside the head on the roomy side. */
function earToEar(p, o, W, H, face, head, size, boxes) {
  if (!face) return { ok: false, why: 'no face while this phrase is up' };
  const g = 0.045 * W, m = 0.05 * W, L = face.x - g, Rx = face.x + face.w + g;   // the gap clears hair the face box misses
  const lw = L - m, rw = W - m - Rx, need = 0.16 * W;
  const eye = head?.ok && head.eyeY != null ? head.eyeY * H : face.y + face.h * 0.45;
  const hgt = size * (o.lineHeight || 1.12) + size * 0.3;
  const two = p.rows.length > 1;
  let set;
  if (lw >= need && rw >= need) set = { where: 'ear-to-ear', ex: { l: Math.round(L), r: Math.round(Rx), lw: Math.round(lw), rw: Math.round(rw) }, y: +(eye / H).toFixed(4), box: { x: Math.round(m), y: Math.round(eye - hgt / 2), w: Math.round(W - 2 * m), h: Math.round(hgt) } };
  else if (Math.max(lw, rw) >= 0.3 * W) {   // the speaker is off-centre: both halves stacked beside the head on the free side
    const right = rw >= lw, h2 = hgt * (two ? 2 : 1) - (two ? size * 0.3 : 0);
    set = { where: 'beside', side: right ? 'right' : 'left', ex: { l: Math.round(L), r: Math.round(Rx), lw: Math.round(lw), rw: Math.round(rw) }, y: +(eye / H).toFixed(4), box: { x: Math.round(right ? Rx : m), y: Math.round(eye - h2 / 2), w: Math.round(right ? rw : lw), h: Math.round(h2) } };
  } else return { ok: false, why: 'no room beside the head (the face fills the width)' };
  if (boxes.some((b) => overlaps(set.box, b))) return { ok: false, why: 'a graphic sits beside the head' };
  return { ok: true, set };
}

/** SubRip text for the Resolve export and players. */
export function toSrt(phrases) {
  const ts = (t) => { const ms = Math.round(t * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  return phrases.map((p, i) => `${i + 1}\n${ts(p.s)} --> ${ts(p.e)}\n${p.words.map((w) => w.text).join(' ')}\n`).join('\n');
}

// ---------- M30 caption check-page + seek order (run by the graphics build on a page loaded in 'captions' mode) ----------
const parseRgb = (s) => (String(s).match(/rgba?\([^)]+\)/g) || []).map((m) => { const [r, g, b, a = 1] = m.replace(/rgba?\(|\)/g, '').split(/[\s,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; });
const hexRgb = (h) => { const x = String(h).replace('#', ''); const v = x.length === 3 ? x.split('').map((c) => c + c).join('') : x.slice(0, 6); return { r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16), b: parseInt(v.slice(4, 6), 16) }; };
/**
 * page = a cdp page with the captions loaded (MG.load(bundle, { mode: 'captions' })). Checks every shown phrase with all its words in:
 * colours and fonts are design tokens, text inside the frame, size >= 30 px at 1080, the chin line where it was placed, ear-to-ear
 * words off the face; then seek order: the same times forward, then backward after a far jump, must give the same state.
 * → { errors, warnings, seek: { checked, differ }, checked }
 */
export async function checkCaptionPage(page, caps, { D, W, H, faceAt = null, duration = 0 }) {
  const errors = [], warnings = [];
  const tokens = Object.values(D.colors || {}).map(hexRgb);
  const fams = new Set(Object.values(D.fonts || {}).map((f) => f.family));
  const u = Math.min(W, H) / 1080;
  const shown = caps.phrases.map((p, i) => ({ p, i })).filter((x) => x.p.y != null);
  const tAll = (p) => { const last = Math.max(...p.words.map((w) => w.s)); const a = p.v0 ?? p.s, b = p.v1 ?? p.e; return +Math.max(a, Math.min(b - 0.01, last + 0.34)).toFixed(3); };
  const seen = new Set(); let checked = 0;
  const push = (arr, check, msg) => { if (!seen.has(msg)) { seen.add(msg); arr.push({ check, msg }); } };
  for (const { p } of shown) {
    const T = tAll(p);
    const r = await page.eval(`(MG.seek(${T}), MG.capInspect())`);
    if (!r) { push(errors, 'captions', `caption ${p.id} drew nothing at ${T}s`); continue; }
    checked++;
    const label = `caption ${p.id} "${p.words.map((w) => w.text).join(' ').slice(0, 40)}"`;
    for (const c of r.colors) for (const x of parseRgb(c)) if (x.a > 0 && !tokens.some((t) => Math.abs(t.r - x.r) + Math.abs(t.g - x.g) + Math.abs(t.b - x.b) <= 12)) push(errors, 'colour', `${label}: off-token colour ${c}`);
    for (const f of r.fonts) if (!fams.has(f)) push(errors, 'font', `${label}: off-token font "${f}"`);
    for (const t of r.texts) {
      if (t.x < -1 || t.y < -1 || t.x + t.w > W + 1 || t.y + t.h > H + 1) push(errors, 'frame', `${label}: "${t.text}" runs off the frame`);
      if (t.size < 30 * u) push(errors, 'size', `${label}: "${t.text}" is ${Math.round(t.size / u)} px (at 1080): too small to read`);
    }
    if (p.top != null && Math.abs(r.top - p.top * H) > 2) push(errors, 'chin', `${label}: drawn at y ${Math.round(r.top)} px, not on the chin line (${Math.round(p.top * H)} px)`);
    if (caps.look === 'ear-to-ear' && faceAt) {
      const f = faceAt(p.s, p.e);
      const hit = f && r.texts.find((t) => overlaps(t, f));
      if (hit) push(errors, 'face', `${label}: "${hit.text}" crosses the face`);
    }
  }
  // seek order: up to 10 moments mid-animation (just after a word starts), forward then backward after a far jump
  const ts = [];
  const pick = shown.filter((_, k) => k % Math.max(1, Math.floor(shown.length / 10)) === 0).slice(0, 10);
  for (const { p } of pick) { const w = p.words[Math.floor(p.words.length / 2)]; ts.push(+(Math.max(p.s, w.s + 0.07)).toFixed(3)); }
  const at = async (t) => page.eval(`(() => { const k = MG.seek(${t}); return k + '\\n' + MG.capState(); })()`);
  const A = []; for (const t of ts) A.push(await at(t));
  await page.eval(`MG.seek(${(duration || Math.max(0, ...caps.phrases.map((p) => p.e))) + 5})`);
  const B = new Array(ts.length); for (let k = ts.length - 1; k >= 0; k--) B[k] = await at(ts[k]);
  const differ = ts.filter((t, k) => A[k] !== B[k]);
  for (const t of differ) push(errors, 'seek-order', `captions at ${t}s differ when reached backwards (the caption layer keeps state between seeks)`);
  return { errors, warnings, seek: { checked: ts.length, differ }, checked };
}
