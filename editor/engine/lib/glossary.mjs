// M41 names glossary: the names and products the user says, spelled right everywhere.
// Sources (all merged, one term per line, "Term = misheard, misheard" for known mishearings, # for a comment):
//   profile.json "vocab": ["Remora Associates", "Novitckii = Novitski, Novitsky"]   every job
//   profile.json "glossary": { "Novitckii": ["Novitski", "Novitsky"] }              every job
//   inbox/<job>/vocab.txt or glossary.txt                                           the user's, for one job (read only)
//   projects/<job>/glossary.txt                                                    Claude's, for one job
// Used three ways: (1) the terms go to the transcriber (prompt / keyterms); (2) known mishearings are corrected in the
// words right after transcription (and `benefic glossary <job> --fix` on a job already transcribed); same word count
// only, so word numbers never move; near misses ("Novitzki") are listed, never changed; (3) QA fails a caption or graphic
// text that still spells a term wrong.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, readJSON, writeJSON, writeFileAtomic, exists, BeneficError } from './util.mjs';
import { projectDir, inboxDir } from './project.mjs';

const norm = (s) => String(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9']/g, '').replace(/'s$/, '');
const toks = (s) => String(s).trim().split(/\s+/).filter(Boolean);

function parseLine(line) {
  const l = String(line).trim(); if (!l || l.startsWith('#')) return null;
  const [t, v] = l.split('=').map((x) => x?.trim());
  return t ? { term: t, variants: v ? v.split(',').map((x) => x.trim()).filter(Boolean) : [] } : null;
}
async function lines(f) { try { return (await fsp.readFile(f, 'utf8')).split(/\r?\n/); } catch { return []; } }

/** The merged glossary: [{ term, tokens, variants: [[tokens]] }] (+ where each came from). */
export async function loadGlossary(job) {
  const raw = [], prof = (await readJSON(path.join(ROOT, 'profile.json'))) || {};
  for (const x of Array.isArray(prof.vocab) ? prof.vocab : []) raw.push({ ...parseLine(x), from: 'profile vocab' });
  for (const [t, v] of Object.entries(prof.glossary && typeof prof.glossary === 'object' ? prof.glossary : {})) raw.push({ term: t, variants: [].concat(v || []), from: 'profile glossary' });
  if (job) {
    for (const f of ['vocab.txt', 'glossary.txt']) for (const l of await lines(path.join(inboxDir(job), f))) raw.push({ ...parseLine(l), from: `inbox ${f}` });
    for (const l of await lines(path.join(projectDir(job), 'glossary.txt'))) raw.push({ ...parseLine(l), from: 'job glossary.txt' });
  }
  const by = new Map();
  for (const r of raw.filter((x) => x?.term)) {
    const k = r.term.toLowerCase(), e = by.get(k) || { term: r.term, variants: new Set(), from: new Set() };
    for (const v of r.variants || []) if (v.toLowerCase() !== k) e.variants.add(v);
    e.from.add(r.from); by.set(k, e);
  }
  return [...by.values()].map((e) => ({ term: e.term, tokens: toks(e.term), variants: [...e.variants].map(toks), from: [...e.from] }));
}
/** Just the terms (what the transcriber is told). */
export async function glossaryTerms(job) { return (await loadGlossary(job)).map((g) => g.term); }

const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
/** A near miss of a name token: same first letter, ≤ 25 % of the letters different, names of 5+ letters only. */
const near = (w, t) => w.length >= 4 && t.length >= 5 && w !== t && w[0] === t[0] && lev(w, t) / Math.max(w.length, t.length) <= 0.25;
const recase = (orig, tok) => { const lead = (orig.match(/^[^\p{L}\p{N}]*/u) || [''])[0], trail = (orig.match(/(?:['’]s)?[^\p{L}\p{N}]*$/u) || [''])[0]; return lead + tok + trail; };

/** Fix known mishearings in place (same number of words: indices and times never move); list near misses. */
export function fixWords(words, G, { fix = true } = {}) {
  const fixed = [], checks = [], N = words.map((w) => norm(w.text));
  const pats = G.flatMap((g) => g.variants.filter((v) => v.length === g.tokens.length).map((v) => ({ g, v: v.map(norm) }))).sort((a, b) => b.v.length - a.v.length);
  const termNorm = G.map((g) => ({ g, n: g.tokens.map(norm) }));
  for (let i = 0; i < words.length; i++) {
    const p = pats.find(({ v }) => v.every((x, k) => N[i + k] === x));
    if (p) {
      const from = words.slice(i, i + p.v.length).map((w) => w.text).join(' ');
      if (fix) p.g.tokens.forEach((t, k) => { words[i + k].text = recase(words[i + k].text, t); N[i + k] = norm(t); });
      fixed.push({ i, t: words[i].start, from, to: p.g.term });
      i += p.v.length - 1; continue;
    }
    // other variant lengths (a name heard as a different number of words) and near misses: listed for a look
    const pl = G.find((g) => g.variants.some((v) => v.length !== g.tokens.length && v.map(norm).every((x, k) => N[i + k] === x)));
    if (pl) { checks.push({ i, t: words[i].start, word: words[i].text, term: pl.term, why: 'a known mishearing with a different number of words: fix by hand (benefic glossary shows where)' }); continue; }
    if (termNorm.some(({ n }) => n.includes(N[i]))) continue;
    const hit = termNorm.find(({ g, n }) => n.some((t, k) => /^\p{Lu}/u.test(g.tokens[k]) && near(N[i], t)));
    if (hit) checks.push({ i, t: words[i].start, word: words[i].text, term: hit.g.term, why: 'sounds close to a glossary name' });
  }
  return { fixed, checks };
}

/** Caption and graphic text in the rendered spec: a known mishearing = fail, a near miss = check. */
export async function captionIssues(job, G = null) {
  G = G || (await loadGlossary(job)); if (!G.length) return [];
  const spec = await readJSON(path.join(projectDir(job), 'gfx', 'spec.json')); if (!spec) return [];
  const out = [], look = (text, t, where) => {
    const ws = toks(text).map((x) => ({ text: x, start: t }));
    const { fixed, checks } = fixWords(ws, G, { fix: false });
    for (const f of fixed) out.push({ sev: 'fail', t, msg: `${where}: "${f.from}" should be spelled "${f.to}" (glossary)` });
    for (const c of checks) out.push({ sev: 'check', t, msg: `${where}: "${c.word}" looks like "${c.term}" (glossary): spelled right?` });
  };
  for (const p of spec.captions?.phrases || []) look((p.words || []).map((w) => w.text).join(' '), p.s ?? 0, `caption ${p.id}`);
  for (const g of spec.graphics || []) for (const [k, v] of Object.entries({ title: g.title, eyebrow: g.eyebrow, sub: g.sub, ...Object.fromEntries((g.items || []).map((it, j) => [`item ${j + 1}`, it?.text])) })) if (typeof v === 'string' && v) look(v, g.on ?? 0, `${g.id} ${k}`);
  return out;
}

/** `benefic glossary <job> [--fix]`: the terms, every known mishearing and near miss in the words; --fix corrects
 *  analysis/words/*.json and conform/words.json in place (texts only) and says what to re-run. `--add "Term = x, y"`. */
export async function glossaryJob(job, { fix = false, add = null } = {}) {
  const pDir = projectDir(job);
  if (!exists(path.join(pDir, 'project.json'))) throw new BeneficError(`No job "${job}"`, 'benefic jobs lists them');
  if (add) {
    const e = parseLine(add); if (!e) throw new BeneficError('Nothing to add', 'benefic glossary <job> --add "Novitckii = Novitski, Novitsky"');
    const f = path.join(pDir, 'glossary.txt'), old = await lines(f);
    await writeFileAtomic(f, [...(old.length ? old.filter((l) => l.trim()) : ['# names and terms for this job: "Term = misheard, misheard" (benefic glossary)']), add.trim()].join('\n') + '\n');
  }
  const G = await loadGlossary(job), files = [];
  const wDir = path.join(pDir, 'analysis', 'words');
  for (const f of exists(wDir) ? (await fsp.readdir(wDir)).filter((x) => /^[^.]+\.json$/.test(x)) : []) files.push(path.join(wDir, f));
  if (exists(path.join(pDir, 'conform', 'words.json'))) files.push(path.join(pDir, 'conform', 'words.json'));
  const per = [];
  for (const f of files) {
    const j = await readJSON(f); if (!Array.isArray(j?.words)) continue;
    const r = fixWords(j.words, G, { fix });
    if (fix && r.fixed.length) {
      j.glossary = { at: new Date().toISOString(), fixed: [...(j.glossary?.fixed || []), ...r.fixed] };
      if (Array.isArray(j.segments)) for (const sg of j.segments) { const ws = j.words.filter((w) => w.start >= sg.start - 0.001 && w.end <= sg.end + 0.001); if (ws.length) sg.text = ws.map((w) => w.text).join(' '); }
      await writeJSON(f, j);
    }
    per.push({ file: path.relative(pDir, f).replace(/\\/g, '/'), ...r });
  }
  const changedCut = fix && per.some((p) => p.file === 'conform/words.json' && p.fixed.length);
  const caps = await captionIssues(job, G);
  return { job, terms: G.map((g) => ({ term: g.term, variants: g.variants.map((v) => v.join(' ')), from: g.from })), files: per, fixed: per.reduce((a, p) => a + (fix ? p.fixed.length : 0), 0), captions: caps,
    rerun: changedCut ? [`benefic gfx ${job} (captions read conform/words.json)`] : [] };
}

export function formatGlossary(r, fix) {
  const L = [`${r.job}: ${r.terms.length} glossary term(s)`, ...r.terms.map((t) => `  ${t.term}${t.variants.length ? ` = ${t.variants.join(', ')}` : ''}  (${t.from.join(', ')})`)];
  for (const f of r.files) {
    for (const x of f.fixed) L.push(`  ${fix ? 'fixed' : 'WILL FIX'} ${f.file} #${x.i} ${x.t.toFixed(2)} s: "${x.from}" → "${x.to}"`);
    for (const c of f.checks) L.push(`  CHECK ${f.file} #${c.i} ${c.t.toFixed(2)} s: "${c.word}" ~ "${c.term}" (${c.why})`);
  }
  for (const c of r.captions) L.push(`  ${c.sev === 'fail' ? 'FAIL' : 'CHECK'} ${c.msg}`);
  if (!fix && r.files.some((f) => f.fixed.length)) L.push(`Run with --fix to correct them (texts only; word numbers stay).`);
  for (const x of r.rerun) L.push(`Re-run: ${x}`);
  return L.join('\n');
}
