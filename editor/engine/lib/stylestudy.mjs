// M43 creator study from many reels (Artem Novitckii's "behind-the-person" skill, done Benefic's way): every reel in a
// folder measured with the same functions as one reference (style.mjs measureVideo), then:
//   majority + exceptions   each measure's majority (median / most reels) and the reels that break it, by how much
//   the first 3 s            measured on their own (cuts, first word, words, captions on screen from the start)
//   3 things                 the three measures furthest from what is usual (the other studied styles, else typical reels)
//   standing rules           dated lines in STYLE.md ("## Standing rules"), added once, never rewritten by a re-study
//   benefic style <name> --from <folder> [--from …]   (5-10 reels; files and URLs mix)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { FFMPEG, PATHS, runOk, readJSON, exists, ensureDir } from './util.mjs';

const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const median = (a) => { const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
const r = (x, d = 2) => (x == null || !isFinite(x) ? null : +x.toFixed(d));

/** --from entries: a folder becomes its videos (sorted by name, at most 12); files and URLs pass through. */
export async function expandFrom(from) {
  const out = [];
  for (const f of from) {
    if (!/^https?:/i.test(f) && exists(f) && fs.statSync(f).isDirectory()) out.push(...(await fsp.readdir(f)).filter((x) => VIDEO.test(x)).sort().slice(0, 12).map((x) => path.join(f, x)));
    else out.push(f);
  }
  return out;
}

/** The first 3 s of one reel, on their own: cuts, first word, words, captions on screen (picture measured on a 3 s trim). */
export async function openingStats(file, M, words, pictureStats) {
  const tmp = path.join(await ensureDir(PATHS.tmp), `open-${process.pid}-${Date.now()}.mp4`);
  let cap = null, luma = null;
  try {
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file, '-t', '3', '-an', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', tmp], 'first 3 s');
    const p = await pictureStats(tmp, M.width, M.height);
    cap = p.captions.coverage; luma = p.colour.luma;
  } catch { /* measured without the picture */ } finally { await fsp.rm(tmp, { force: true }); }
  const w = (words || []).filter((x) => x.start < 3);
  return { cuts: (M.cutTimes || []).filter((t) => t < 3).length, firstWord: words?.length ? r(words[0].start, 2) : null, words: w.length, captionShare: r(cap, 2), captionsAtOnce: cap != null ? cap >= 0.5 : null, luma: r(luma, 1) };
}

// what is measured, how far from the majority counts as an exception, and how to say it
const NUM = [
  ['duration', 'length (s)', (m) => m.duration, (v, x) => Math.abs(v - x) > Math.max(10, 0.6 * x)],
  ['cutsPerMin', 'cuts per minute', (m) => m.pacing.cutsPerMin, (v, x) => Math.abs(v - x) > Math.max(4, 0.5 * x)],
  ['medianShot', 'median shot (s)', (m) => m.pacing.medianShot, (v, x) => Math.abs(v - x) > Math.max(1, 0.5 * x)],
  ['wpm', 'words per minute', (m) => m.pacing.wpm, (v, x) => Math.abs(v - x) > Math.max(25, 0.2 * x)],
  ['captionY', 'caption centre (share of height)', (m) => (m.captions.found ? m.captions.y : null), (v, x) => Math.abs(v - x) > 0.1],
  ['captionSize', 'caption size (px at 1080)', (m) => (m.captions.found ? m.captions.sizePx : null), (v, x) => Math.abs(v - x) > Math.max(12, 0.35 * x)],
  ['wordsPerCaption', 'words per caption', (m) => (m.captions.found ? m.captions.wordsPerCaption : null), (v, x) => Math.abs(v - x) > Math.max(1, 0.5 * x)],
  ['satRatio', 'colourfulness (satRatio)', (m) => m.colour.satRatio, (v, x) => Math.abs(v - x) > Math.max(0.05, 0.3 * x)],
  ['warmth', 'white balance (% warm)', (m) => m.colour.neutralWarmth, (v, x) => Math.abs(v - x) > 6],
  ['sfxPerMin', 'SFX per minute', (m) => m.sound.sfxPerMin, (v, x) => Math.abs(v - x) > Math.max(3, 0.6 * x)],
];
const BOOL = [
  ['captions', 'burnt-in captions', (m) => m.captions.found],
  ['builds', 'caption words appear as spoken', (m) => (m.captions.found ? m.captions.builds : null)],
  ['music', 'a music bed', (m) => m.sound.music],
];
const OPEN = [
  ['open.cuts', 'cuts in the first 3 s', (o) => o.cuts, (v, x) => Math.abs(v - x) >= 2],
  ['open.firstWord', 'first word at (s)', (o) => o.firstWord, (v, x) => Math.abs(v - x) > 0.6],
  ['open.words', 'words in the first 3 s', (o) => o.words, (v, x) => Math.abs(v - x) > Math.max(3, 0.4 * x)],
];

/** Usual values to compare against: the other studied styles' combined measures (≥ 2), else typical short reels. */
const TYPICAL = { cutsPerMin: 12, medianShot: 3.5, wpm: 165, captionY: 0.68, captionSize: 64, wordsPerCaption: 3, satRatio: 0.32, warmth: 2, sfxPerMin: 4, duration: 45, 'open.cuts': 1, 'open.firstWord': 0.3, 'open.words': 7 };
export async function usualValues(presetDir, self) {
  const vals = {};
  for (const d of exists(presetDir) ? await fsp.readdir(presetDir) : []) {
    if (d === self) continue;
    const m = (await readJSON(path.join(presetDir, d, 'reference', 'measure.json')))?.combined; if (!m) continue;
    for (const [k, , f] of NUM) { const v = f(m); if (v != null) (vals[k] = vals[k] || []).push(v); }
  }
  const out = { ...TYPICAL }, from = {};
  for (const [k, list] of Object.entries(vals)) if (list.length >= 2) { out[k] = median(list); from[k] = `${list.length} studied styles`; }
  return { values: out, from };
}

/** Majority, exceptions, the opening, the 3 distinct things. measures[i] / opens[i] / names[i] belong to one reel. */
export function studyMany(measures, opens, names, usual) {
  const majority = {}, exceptions = [], n = measures.length;
  for (const [k, what, f, far] of NUM) {
    const v = measures.map(f), x = median(v); if (x == null) continue;
    majority[k] = { what, value: r(x, 3), of: v.filter((y) => y != null).length };
    v.forEach((y, i) => { if (y != null && far(y, x)) exceptions.push({ reel: names[i], key: k, what, value: r(y, 3), majority: r(x, 3), say: `${what} ${r(y, 2)} (most: ${r(x, 2)})` }); });
  }
  for (const [k, what, f] of BOOL) {
    const v = measures.map(f).filter((y) => y != null); if (!v.length) continue;
    const yes = v.filter(Boolean).length, x = yes * 2 >= v.length;
    majority[k] = { what, value: x, of: v.length, yes };
    measures.forEach((m, i) => { const y = f(m); if (y != null && y !== x) exceptions.push({ reel: names[i], key: k, what, value: y, majority: x, say: `${y ? 'has' : 'no'} ${what} (${yes} of ${v.length} ${x ? 'have' : 'have it'})` }); });
  }
  const opening = {};
  for (const [k, what, f, far] of OPEN) {
    const v = opens.map(f), x = median(v); if (x == null) continue;
    opening[k] = { what, value: r(x, 2) };
    v.forEach((y, i) => { if (y != null && far(y, x)) exceptions.push({ reel: names[i], key: k, what, value: y, majority: r(x, 2), say: `${what} ${y} (most: ${r(x, 2)})` }); });
  }
  const ca = opens.map((o) => o.captionsAtOnce).filter((y) => y != null);
  if (ca.length) { const yes = ca.filter(Boolean).length; opening['open.captions'] = { what: 'captions on screen from the first second', value: yes * 2 >= ca.length, yes, of: ca.length }; }
  // 3 things that make it different: furthest from usual, in units of that measure's own "far" step
  const STEP = { cutsPerMin: 6, medianShot: 1.5, wpm: 30, captionY: 0.1, captionSize: 16, wordsPerCaption: 1.5, satRatio: 0.08, warmth: 6, sfxPerMin: 4, duration: 20, 'open.cuts': 1.5, 'open.firstWord': 0.5, 'open.words': 4 };
  const cand = [];
  for (const [k, o] of Object.entries({ ...majority, ...opening })) {
    if (typeof o.value !== 'number' || usual.values[k] == null) continue;
    const d = (o.value - usual.values[k]) / STEP[k];
    if (Math.abs(d) >= 1) cand.push({ key: k, score: Math.abs(d), say: `${o.what}: ${o.value} (${d > 0 ? 'more' : 'less'} than usual: ~${r(usual.values[k], 2)}${usual.from[k] ? `, ${usual.from[k]}` : ''})` });
  }
  if (majority.captions && majority.captions.value === false) cand.push({ key: 'captions', score: 2.5, say: `no burnt-in captions (${majority.captions.of - majority.captions.yes} of ${majority.captions.of} reels): most short reels have them` });
  if (majority.music && majority.music.value === false) cand.push({ key: 'music', score: 1.2, say: 'no music bed under the voice' });
  if (opening['open.captions']?.value === false) cand.push({ key: 'open.captions', score: 1.1, say: 'no captions in the first second: the opening is picture first' });
  const distinct = cand.sort((a, b) => b.score - a.score).slice(0, 3);
  return { reels: n, majority, opening, exceptions, distinct };
}

/** STYLE.md: the study block (replaced on every study) + "## Standing rules" (dated lines added once, never removed). */
export async function writeStudyMd(file, S, names, date = new Date().toISOString().slice(0, 10)) {
  let md = exists(file) ? await fsp.readFile(file, 'utf8') : '';
  const fmtV = (o) => (typeof o.value === 'boolean' ? `${o.value ? 'yes' : 'no'}${o.yes != null ? ` (${o.yes} of ${o.of})` : ''}` : `${o.value}`);
  const block = ['<!-- study:start (benefic style: rewritten on every study) -->', `## Study of ${S.reels} reels (${date})`, '', `Reels: ${names.join(', ')}`, '',
    '### What most reels do', '| | Majority |', '|---|---|', ...Object.values(S.majority).map((o) => `| ${o.what} | ${fmtV(o)} |`), '',
    '### The first 3 seconds', '| | Majority |', '|---|---|', ...Object.values(S.opening).map((o) => `| ${o.what} | ${fmtV(o)} |`), '',
    '### Exceptions (the reels that break the pattern)', ...(S.exceptions.length ? S.exceptions.map((e) => `- **${e.reel}**: ${e.say}`) : ['- none: every reel follows the majority']), '',
    '### 3 things that make it different', ...(S.distinct.length ? S.distinct.map((d, i) => `${i + 1}. ${d.say}`) : ['_Nothing stands out from usual reels in the numbers: look at the sheets (type, framing, motion)._']), '',
    '_Measured. Claude checks these against the sheets (reference/*-sheet.jpg, *-hook.jpg) and fixes anything the frames disagree with._', '<!-- study:end -->'].join('\n');
  md = /<!-- study:start[\s\S]*?<!-- study:end -->/.test(md) ? md.replace(/<!-- study:start[\s\S]*?<!-- study:end -->/, block) : `${md.trimEnd()}\n\n${block}\n`;
  // standing rules: what the majority does, dated; a rule already there (same text) is not added again
  const M = S.majority, O = S.opening, rules = [];
  if (M.captions) rules.push(M.captions.value ? `Captions on${M.captionY ? `, centred at ${Math.round(M.captionY.value * 100)} % of the height` : ''}${M.wordsPerCaption ? `, about ${Math.round(M.wordsPerCaption.value)} words each` : ''}${M.builds?.value ? ', words appear as spoken' : ''}.` : 'No burnt-in captions.');
  if (M.cutsPerMin) rules.push(`About ${Math.round(M.cutsPerMin.value)} cuts a minute (median shot ${M.medianShot?.value ?? '?'} s).`);
  if (M.wpm) rules.push(`Talks at about ${Math.round(M.wpm.value)} words a minute.`);
  if (O['open.firstWord']) rules.push(`First word by ${O['open.firstWord'].value} s${O['open.cuts'] ? `, ${O['open.cuts'].value} cut(s) in the first 3 s` : ''}${O['open.captions'] ? (O['open.captions'].value ? ', captions from the first second' : ', no captions in the first second') : ''}.`);
  if (M.music) rules.push(M.music.value ? 'A music bed under the voice.' : 'No music bed.');
  if (!/^## Standing rules/m.test(md)) md = `${md.trimEnd()}\n\n## Standing rules\n_Dated; a re-study adds, never rewrites. Change one only on the user's word (then date the change)._\n`;
  const have = md.split(/\r?\n/).map((l) => l.replace(/^- \(\d{4}-\d{2}-\d{2}\) /, '').trim());
  const add = rules.filter((x) => !have.includes(x));
  if (add.length) md = md.replace(/(## Standing rules\n(?:_[^\n]*_\n)?(?:- [^\n]*\n)*)/, (m) => `${m}${add.map((x) => `- (${date}) ${x}`).join('\n')}\n`);
  await fsp.writeFile(file, md.endsWith('\n') ? md : md + '\n');
  return { added: add };
}
