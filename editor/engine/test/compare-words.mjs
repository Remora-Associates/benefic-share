// Compare a Benefic clip transcript against a reference word list (e.g. ElevenLabs/AssemblyAI).
// usage: node compare-words.mjs <clip-words.json> <reference.json> [refOffsetSec]
//   reference: [{text,start,end}] or {words:[...]}; refOffsetSec is subtracted from reference times.
// Prints word agreement and start/end timing differences on matched words.
import fs from 'node:fs';

const [, , oursPath, refPath, offArg] = process.argv;
const off = Number(offArg || 0);
const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9']/g, '');
const ours = JSON.parse(fs.readFileSync(oursPath, 'utf8')).words.map((w) => ({ t: norm(w.text), s: w.start, e: w.end })).filter((w) => w.t);
let ref = JSON.parse(fs.readFileSync(refPath, 'utf8')); ref = Array.isArray(ref) ? ref : ref.words;
const dur = ours.length ? ours[ours.length - 1].e + 1 : 0;
const R = ref.map((w) => ({ t: norm(w.text ?? w.word), s: (w.start ?? w.s) - off, e: (w.end ?? w.e) - off }))
  .filter((w) => w.t && w.s >= -0.2 && w.e <= dur + 0.5);

// LCS alignment on normalised words.
const n = ours.length, m = R.length;
const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = ours[i].t === R[j].t ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
const pairs = []; let i = 0, j = 0;
while (i < n && j < m) { if (ours[i].t === R[j].t) { pairs.push([ours[i], R[j]]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }

const stat = (arr) => { const a = [...arr].sort((x, y) => x - y); const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))]; return { median: +(q(0.5) * 1000).toFixed(0), p90: +(q(0.9) * 1000).toFixed(0) }; };
const ds = pairs.map(([o, r]) => Math.abs(o.s - r.s)), de = pairs.map(([o, r]) => Math.abs(o.e - r.e));
const res = {
  oursWords: n, refWords: m, matched: pairs.length,
  agreement: +(pairs.length / Math.max(n, m)).toFixed(3),
  startDiffMs: stat(ds), endDiffMs: stat(de),
  within30msStart: +(ds.filter((d) => d <= 0.03).length / pairs.length).toFixed(3),
  within60msStart: +(ds.filter((d) => d <= 0.06).length / pairs.length).toFixed(3),
};
console.log(JSON.stringify(res, null, 2));
