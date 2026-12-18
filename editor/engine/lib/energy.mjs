// M31 (minimal-youtube): local-loudness passages. Each sentence's RMS (over its spoken words only) against the minute around
// it (±30 s of speech); sentences at least minDb louder than their minute are "loud", and loud neighbours join into passages of
// 2-22 s → analysis/energy.json. The held punch-in (moves.json "held", engine/lib/moves.mjs) lands on these passages.
// "Loudness is a hint, not a decision": the list is a shortlist; a style or Claude may drop one (gfx.json "held": { "drop": [k] }).
//   import { energyJob, energyPassages } from './energy.mjs'
// Audio: conform/voice.wav when it is newer than the cut, else one ffmpeg extract of the cut's sound (analysis/energy.wav, kept
// while the cut is unchanged); read in Node (audio.mjs readWav), never one ffmpeg call per sentence.
import fs from 'node:fs';
import path from 'node:path';
import { BeneficError, readJSON, writeJSON, exists, renameRetry } from './util.mjs';
import { readWav, extractWav } from './audio.mjs';
import { sentencesOf } from './beatmap.mjs';

export const ENERGY_DEFAULTS = { minDb: 2.5, context: 30, minLen: 2, maxLen: 22, joinGap: 1.5, relaxTo: null };   // relaxTo: when nothing reaches minDb (a levelled voice), try this many dB (flagged relaxed)
const r3 = (x) => Math.round(x * 1000) / 1000;
const db = (ms) => 10 * Math.log10(Math.max(1e-12, ms));

/** Mean-square energy in 10 ms frames + a prefix sum: { hop, ms(s, e) } (mean square over [s, e] seconds). */
export function energyIndex(samples, rate, hop = 0.01) {
  const n = Math.max(1, Math.floor(samples.length / (rate * hop))), per = Math.floor(rate * hop);
  const pre = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) { let s = 0; for (let i = k * per, e = i + per; i < e; i++) s += samples[i] * samples[i]; pre[k + 1] = pre[k] + s / per; }
  const at = (t) => Math.min(n, Math.max(0, Math.round(t / hop)));
  return { hop, frames: n, sum: (s, e) => { const a = at(s), b = at(e); return [pre[b] - pre[a], b - a]; } };
}

/**
 * Pure: the sentences and passages of a cut. words = [{ text, start, end }]; sum(s, e) → [sum of mean squares, frames].
 * @returns {{ sentences: Array, passages: Array }}
 */
export function energyPassages(words, sum, o = {}) {
  const O = { ...ENERGY_DEFAULTS, ...o };
  const spoken = (a, b) => { let S = 0, N = 0; for (let i = a; i <= b; i++) { const [s, n] = sum(words[i].start, words[i].end); S += s; N += n; } return N ? S / N : 0; };
  const sents = sentencesOf(words).map(([a, b]) => ({ first: a, last: b, s: words[a].start, e: words[b].end, ms: spoken(a, b) }));
  // the minute around each sentence: the spoken words within ±context s of its middle
  const wordsMs = words.map((w) => { const [s, n] = sum(w.start, w.end); return { t: (w.start + w.end) / 2, s, n }; });
  for (const x of sents) {
    const mid = (x.s + x.e) / 2; let S = 0, N = 0;
    for (const w of wordsMs) if (Math.abs(w.t - mid) <= O.context) { S += w.s; N += w.n; }
    x.db = +db(x.ms).toFixed(2); x.ctx = +db(N ? S / N : x.ms).toFixed(2); x.delta = +(x.db - x.ctx).toFixed(2); x.loud = x.delta >= O.minDb;
    delete x.ms;
  }
  const passages = [];
  let cur = null;
  for (const x of sents) {
    if (x.loud && cur && x.s - cur.e <= O.joinGap && x.e - cur.s <= O.maxLen) { cur.last = x.last; cur.e = x.e; cur.d.push(x.delta); continue; }
    if (cur) passages.push(cur);
    cur = x.loud ? { first: x.first, last: x.last, s: x.s, e: x.e, d: [x.delta] } : null;
  }
  if (cur) passages.push(cur);
  const out = passages.filter((p) => p.e - p.s >= O.minLen && p.e - p.s <= O.maxLen).map((p, k) => ({
    k: k + 1, first: p.first, last: p.last, s: r3(p.s), e: r3(p.e), dur: r3(p.e - p.s), delta: +(p.d.reduce((a, b) => a + b, 0) / p.d.length).toFixed(2),
    text: words.slice(p.first, p.last + 1).map((w) => w.text).join(' '),
  }));
  return { sentences: sents.map((x) => ({ ...x, s: r3(x.s), e: r3(x.e) })), passages: out };
}

/** The job's voice as mono samples (see the header for the source). */
async function voiceOf(pDir) {
  const cut = path.join(pDir, 'conform', 'cut.mp4'), voice = path.join(pDir, 'conform', 'voice.wav'), own = path.join(pDir, 'analysis', 'energy.wav');
  const mt = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
  let file = mt(voice) >= mt(cut) && mt(voice) > 0 ? voice : null;
  if (!file) {
    if (!exists(cut)) throw new BeneficError('No cut to measure', 'Run the cut first');
    if (mt(own) < mt(cut)) { const tmp = own.replace(/\.wav$/, `.part-${process.pid}.wav`); await extractWav(cut, tmp); await renameRetry(tmp, own); }   // BE1 low: an interrupted extract never leaves a truncated energy.wav that looks current
    file = own;
  }
  const w = readWav(file);
  if (!w) throw new BeneficError(`Could not read ${file} as a WAV`);
  const ch = w.chans; let samples = ch[0];
  if (ch.length > 1) { samples = new Float32Array(ch[0].length); for (const c of ch) for (let i = 0; i < c.length; i++) samples[i] += c[i] / ch.length; }
  return { samples, rate: w.rate, file };
}

/** `analysis/energy.json` for a job (rebuilt when the cut or the words are newer). */
export async function energyJob(pDir, o = {}) {
  const out = path.join(pDir, 'analysis', 'energy.json');
  const wf = path.join(pDir, 'conform', 'words.json'), cut = path.join(pDir, 'conform', 'cut.mp4');
  const mt = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
  const O = { ...ENERGY_DEFAULTS, ...o };
  const old = await readJSON(out);
  if (old && !o.force && mt(out) >= Math.max(mt(wf), mt(cut)) && old.minDb === O.minDb && old.relaxTo === O.relaxTo) return old;
  const words = (await readJSON(wf))?.words;
  if (!words?.length) throw new BeneficError('No words for the cut', 'Run the cut first');
  const { samples, rate, file } = await voiceOf(pDir);
  const idx = energyIndex(samples, rate);
  let r = energyPassages(words, idx.sum, O), relaxed = false;
  if (!r.passages.length && O.relaxTo != null && O.relaxTo < O.minDb) { r = energyPassages(words, idx.sum, { ...O, minDb: O.relaxTo }); relaxed = true; }
  const res = { at: new Date().toISOString(), source: path.relative(pDir, file).split(path.sep).join('/'), ...O, relaxed, note: 'Loudness is a hint, not a decision: each passage is a candidate for a held punch-in.', passages: r.passages, sentences: r.sentences };
  await writeJSON(out, res);
  return res;
}
