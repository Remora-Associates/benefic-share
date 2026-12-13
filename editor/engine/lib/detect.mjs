// M3 detectors over a clip's words: lines, retakes (last clean take wins), false starts, asides/slates,
// fillers, doubled words and in-line restarts. Produces flags + an automatic draft plan that Claude reviews.
//
// Sources: Club make_cutlist.py (5-word heads, >=0.6 similarity, next 4 lines, keep last), rubric cut.mjs
// (4-word repeats), Snipp repeats.ts (LCS), pack flubs/drops (reasons per word index).

export const FILLERS = new Set(['um', 'umm', 'uhm', 'uh', 'uhh', 'er', 'erm', 'ah', 'ahh', 'eh', 'hmm', 'hm', 'mm', 'mmm', 'mhm']);
const SOFT = new Set(['like', 'basically', 'actually', 'literally']);
const ASIDE_WORDS = new Set(['okay', 'ok', 'alright', 'right', 'sorry', 'again', 'cut', 'so', 'yeah', 'yep', 'no', 'wait', 'hold', 'on', 'go', 'one', 'more', 'time', 'lets', "let's", 'start', 'from', 'the', 'top', 'and', 'hang', 'what', 'oh', 'let', 'me', 'yay', 'woo', 'whoo', 'yes', 'phew', ...FILLERS]);
const SLATE_RE = /\b(video is recording|we('| a)re recording|is it recording|let('|)s go again|one more time|start (that |this |the )?(line |bit |sentence |one )?(again|over)|from the top|take (\d+|two|three|four)|let me (try|do) (that|it|this) again|scratch that)\b/;
const SWEAR_RE = /\b(fuck\w*|shit\w*|damn\w*|bloody|crap)\b/;

export const norm = (t) => String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}'-]/gu, '').replace(/^[-']+|[-']+$/g, '');
const isStutter = (t) => { const p = norm(t).split('-'); return p.length > 1 && p.every((x) => x && x === p[0]); };

/** Longest common subsequence length of two token arrays. */
export function lcs(a, b) {
  if (!a.length || !b.length) return 0;
  let prev = new Uint16Array(b.length + 1), cur = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

/**
 * Lines: a new line starts after a sentence end, after a cut-off word ("Comment-"), after a pause over 1.5 s,
 * or after a pause over 0.7 s when the next word starts a new sentence (capital letter). Retakes start on new lines;
 * a thinking pause in the middle of a sentence doesn't split it.
 */
export function linesOf(words) {
  const lines = []; let s = 0;
  const cutOff = (t) => /\p{L}-$/u.test(t);
  for (let i = 0; i < words.length; i++) {
    const nx = words[i + 1], gap = nx ? nx.start - words[i].end : 0;
    const end = !nx || /[.?!]["')\]]?$/.test(words[i].text) || cutOff(words[i].text) || gap > 1.5 || (gap > 0.7 && /^[A-Z]/.test(nx.text) && !/^I('|$)/.test(nx.text));
    if (end) {
      const ws = words.slice(s, i + 1);
      const toks = ws.map((w) => norm(w.text)).filter((t) => t && !FILLERS.has(t));
      lines.push({ n: lines.length, a: s, b: i, start: words[s].start, end: words[i].end, text: ws.map((w) => w.text).join(' '), toks, cutOff: cutOff(words[i].text) });
      s = i + 1;
    }
  }
  return lines;
}

/**
 * Flag everything a careful editor would look at. Returns { lines, inline } where each line may carry
 * { drop: 'retake'|'aside'|'false-start', of: n, why } and inline = [{ i, j, kind, why }] word-index drops/notes.
 */
export function detect(words, { lookLines = 25, lookSec = 120 } = {}) {
  const lines = linesOf(words);

  // asides / slates / swearing outbursts: short lines made only of chatter words
  for (const L of lines) {
    const t = L.text.toLowerCase();
    const chatter = L.toks.length <= 4 && L.toks.every((x) => ASIDE_WORDS.has(x.replace(/'/g, '')) || ASIDE_WORDS.has(x));
    if (!L.toks.length) L.flag = { drop: 'aside', why: 'only filler sounds' };
    else if (SLATE_RE.test(t)) L.flag = { drop: 'aside', why: 'slate / talking to the crew' };
    else if (L.toks.length <= 5 && SWEAR_RE.test(t)) L.flag = { drop: 'aside', why: 'frustrated aside' };
    else if (chatter) L.flag = { drop: 'aside', why: `aside ("${L.text.trim()}")` };
  }

  // retakes: a later line (within lookLines / lookSec) that starts the same way or contains this one
  for (let x = 0; x < lines.length; x++) {
    const A = lines[x];
    if (A.flag || A.toks.length < 2) continue;
    for (let y = x + 1; y < lines.length && y <= x + lookLines && lines[y].start - A.end <= lookSec; y++) {
      const B = lines[y];
      if (B.flag?.drop === 'aside' || B.toks.length < 2) continue;
      const hA = A.toks.slice(0, Math.min(5, A.toks.length)), hB = B.toks.slice(0, hA.length + 1);
      const head = lcs(hA, hB) / hA.length;
      const cover = A.toks.length >= 3 ? lcs(A.toks, B.toks) / A.toks.length : 0;
      const short = A.toks.length <= 4;
      // same opening (4 of 5 words; all of them for a short line), or a weaker opening plus half the words, or 80% of the words
      const sameStart = hA.length >= 4 ? head >= 0.8 : head === 1;
      if (sameStart || (head >= 0.6 && cover >= 0.5) || cover >= 0.8) {
        A.flag = {
          drop: short && B.toks.length > A.toks.length + 2 ? 'false-start' : 'retake', of: y,
          why: `${short && B.toks.length > A.toks.length + 2 ? 'false start' : 'earlier take'} of L${String(y + 1).padStart(3, '0')} (${head >= 0.6 ? `same opening ${Math.round(head * 100)}%` : `${Math.round(cover * 100)}% of its words said again`})`,
        };
        break;
      }
    }
  }
  // abandoned attempts the matching above can't see: a line ending in a cut-off word, or a 1-3 word
  // fragment with no sentence ending that runs into another line within 3 s
  for (let x = 0; x < lines.length - 1; x++) {
    const L = lines[x], N = lines[x + 1];
    if (L.flag) continue;
    if (L.cutOff) L.flag = { drop: 'false-start', why: `cut off mid-word ("${L.text.trim()}")` };
    else if (L.toks.length <= 3 && !/[.?!]["')\]]?$/.test(L.text.trim()) && N.start - L.end < 3) L.flag = { drop: 'false-start', why: `unfinished fragment ("${L.text.trim()}")` };
  }
  // follow chains so every dropped take names the take that is finally kept
  for (const L of lines) {
    if (L.flag?.of == null) continue;
    let k = L.flag.of, guard = 0;
    while (lines[k].flag?.of != null && guard++ < 50) k = lines[k].flag.of;
    L.flag.kept = k;
  }

  // in-line: fillers, stutters, doubled words and restarts ("what your, what your product")
  const inline = [];
  for (const L of lines) {
    if (L.flag) continue;
    const idx = []; for (let i = L.a; i <= L.b; i++) idx.push(i);
    for (const i of idx) {
      const t = norm(words[i].text);
      if (FILLERS.has(t)) inline.push({ i, j: i, kind: 'filler', why: `filler "${words[i].text}"` });
      else if (isStutter(words[i].text)) inline.push({ i, j: i, kind: 'stutter', why: `stutter "${words[i].text}" (one word in the transcript: listen)`, note: true });
      else if (SOFT.has(t)) inline.push({ i, j: i, kind: 'soft-filler', why: `maybe a filler: "${words[i].text}"`, note: true });
    }
    const toks = idx.map((i) => norm(words[i].text));
    for (let p = 0; p < toks.length; p++) {
      for (let n = Math.min(8, Math.floor((toks.length - p) / 2)); n >= 1; n--) {
        let same = true; for (let q = 0; q < n; q++) if (!toks[p + q] || toks[p + q] !== toks[p + n + q]) { same = false; break; }
        if (!same) continue;
        if (n === 1 && ['that', 'had', 'very', 'really', 'no', 'bye', 'so'].includes(toks[p])) break;   // "that that", "very very" can be meant
        inline.push({ i: idx[p], j: idx[p + n - 1], kind: n === 1 ? 'doubled' : 'restart', why: n === 1 ? `doubled word "${words[idx[p]].text}"` : `restart: "${idx.slice(p, p + n).map((i) => words[i].text).join(' ')}" said twice` });
        p += n - 1; break;
      }
    }
  }
  return { lines, inline };
}

/** Draft plan: keep every unflagged line (the last clean take), drop fillers / doubled words / restarts inside them. */
export function autoPlan(clipId, words, det) {
  const segs = []; let cur = null;
  const drops = det.inline.filter((d) => !d.note);
  for (const L of det.lines) {
    if (L.flag) { cur = null; continue; }
    if (!cur) { cur = { clip: clipId, words: [L.a, L.b], drop: [], why: `L${String(L.n + 1).padStart(3, '0')}` }; segs.push(cur); }
    else { cur.words[1] = L.b; cur.why = cur.why.split('-')[0] + `-L${String(L.n + 1).padStart(3, '0')}`; }
    for (const d of drops) if (d.i >= L.a && d.j <= L.b) cur.drop.push(d.i === d.j ? d.i : [d.i, d.j]);
  }
  for (const s of segs) { if (!s.drop.length) delete s.drop; s.why = `lines ${s.why}`; }
  const cuts = det.lines.filter((L) => L.flag).map((L) => ({ clip: clipId, words: [L.a, L.b], why: L.flag.why + (L.flag.kept != null && L.flag.kept !== L.flag.of ? `; kept take is L${String(L.flag.kept + 1).padStart(3, '0')}` : '') }));
  return { segments: segs, cuts };
}
