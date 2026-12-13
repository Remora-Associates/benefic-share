// M30 piece 1: head metrics over the whole cut → analysis/head.json.
// One level for the whole reel (text anchored to it never moves): the lowest chin, the highest head top, the widest head,
// the face's left/right range, plus a per-second track. From the YuNet face boxes (analysis/faces.json, every 0.5 s on the
// cut's clock); when the whole-reel matte exists (M30 piece 4, analysis/matte/head-top.json) its alpha gives a truer head top
// (hair included). Fractions of the frame (0..1), so 9:16 and 16:9 read the same.
//   benefic head <job>
import fs from 'node:fs';
import path from 'node:path';
import { BeneficError, readJSON, writeJSON, exists } from './util.mjs';
import { projectDir } from './project.mjs';

// a YuNet box runs roughly brow → chin; hair adds about this much of the box height above it (measured on _test-raw stills)
const HAIR = 0.42, CHIN = 0.04;
const r4 = (x) => +x.toFixed(4);
const pct = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))]; };
/** Median of 3 along the track: one glitched sample never moves the extremes. */
const smooth = (v) => v.map((x, i) => (i === 0 || i === v.length - 1 ? x : [v[i - 1], x, v[i + 1]].sort((a, b) => a - b)[1]));

export function computeHead(F, { alpha = null } = {}) {
  const fr = (F?.frames || []).filter((x) => x.face && x.score !== 0);
  const all = F?.frames?.length || 0;
  if (fr.length < 2) return { ok: false, why: fr.length ? 'the face shows in under a second of the cut' : 'no face found in the cut', coverage: all ? fr.length / all : 0 };
  const tops = smooth(fr.map((x) => x.face.y - HAIR * x.face.h)), chins = smooth(fr.map((x) => x.face.y + (1 + CHIN) * x.face.h));
  const ws = smooth(fr.map((x) => x.face.w * 1.25)), cxs = smooth(fr.map((x) => x.face.x + x.face.w / 2));
  const eyes = fr.map((x) => x.face.y + 0.38 * x.face.h);
  // alpha head top (matte) where it exists for that second: it sees the hair, the box guess doesn't
  const aTop = (t) => { if (!alpha?.track) return null; const a = alpha.track.find((s) => Math.abs(s.t - t) <= 0.5); return a?.top ?? null; };
  // (the alpha wins whenever it is plausible: above the face box's top and under ~0.8 face heights above it; a sample without one
  // gets the box guess moved by this cut's median alpha-vs-guess offset, so one missing sample never sets the extreme)
  const aOk = fr.map((x) => { const a = aTop(x.t); return a != null && a <= x.face.y + 0.01 && a >= x.face.y - 0.8 * x.face.h ? a : null; });
  const offs = aOk.map((a, i) => (a == null ? null : a - tops[i])).filter((d) => d != null), off = offs.length >= 3 ? pct(offs, 0.5) : 0;
  const topsBest = fr.map((x, i) => (aOk[i] != null ? aOk[i] : tops[i] + off));
  // per second (the track): mean of the samples in that second
  const bySec = new Map();
  fr.forEach((x, i) => { const s = Math.floor(x.t); const b = bySec.get(s) || { n: 0, cx: 0, top: 0, chin: 0, w: 0 }; b.n++; b.cx += cxs[i]; b.top += topsBest[i]; b.chin += chins[i]; b.w += ws[i]; bySec.set(s, b); });
  const track = [...bySec.entries()].sort((a, b) => a[0] - b[0]).map(([t, b]) => ({ t, cx: r4(b.cx / b.n), top: r4(b.top / b.n), chin: r4(b.chin / b.n), w: r4(b.w / b.n) }));
  const ext = {
    chinLow: r4(pct(chins, 0.99)),        // the lowest the chin goes (text under it never touches it)
    headTop: r4(Math.max(0, pct(topsBest, 0.01))),   // the highest the head goes (text over it never touches it)
    headW: r4(pct(ws, 0.98)),
    xMin: r4(pct(fr.map((x, i) => cxs[i] - ws[i] / 2), 0.02)),
    xMax: r4(pct(fr.map((x, i) => cxs[i] + ws[i] / 2), 0.98)),
    eyeY: r4(pct(eyes, 0.5)),
    cx: r4(pct(cxs, 0.5)),
  };
  // the travel: how far the head moves (big = a moving speaker, the fixed lines get far from the face)
  const travel = { y: r4(pct(chins, 0.99) - pct(chins, 0.01)), x: r4(pct(cxs, 0.98) - pct(cxs, 0.02)) };
  const gap = 0.025;
  return {
    ok: true, source: alpha?.track ? 'yunet + matte alpha' : 'yunet', coverage: r4(fr.length / all), samples: fr.length, step: F.step,
    ...ext, travel,
    lines: { chin: r4(Math.min(0.97, ext.chinLow + gap)), overhead: r4(Math.max(0.03, ext.headTop - gap)) },   // where chin-line / above-head text anchors
    room: { above: r4(ext.headTop), below: r4(1 - ext.chinLow) },   // free height above the head and below the chin
    track,
  };
}

/** Compute (or read the cached) head metrics of a job's cut. Needs analysis/faces.json (the graphics stage or `benefic moves` makes it). */
export async function headMetrics(job, { force = false } = {}) {
  const pDir = projectDir(job);
  const F = await readJSON(path.join(pDir, 'analysis', 'faces.json'));
  if (!F?.frames) throw new BeneficError('No face boxes for this cut yet', `Run the graphics stage (benefic gfx ${job} --suggest) or benefic moves ${job} --suggest first; they find the face every 0.5 s.`);
  const alphaF = path.join(pDir, 'analysis', 'matte', 'head-top.json');
  const alpha = exists(alphaF) ? await readJSON(alphaF) : null;
  const key = `${F.key || ''}|${alpha?.key || ''}`;
  const out = path.join(pDir, 'analysis', 'head.json');
  const old = await readJSON(out);
  if (!force && old?.key === key) return old;
  const H = { key, at: new Date().toISOString(), w: F.w, h: F.h, ...computeHead(F, { alpha }) };
  await writeJSON(out, H);
  return H;
}

/** Sync read for hot paths (captions, slots, moves): null when not computed. */
export function headSync(pDir) { try { return JSON.parse(fs.readFileSync(path.join(pDir, 'analysis', 'head.json'), 'utf8')); } catch { return null; } }

export function formatHead(H) {
  if (!H.ok) return `NEEDS A LOOK: ${H.why} (coverage ${Math.round((H.coverage || 0) * 100)} %): chin-line and above-head layouts can't be used on this video.`;
  const pc = (x) => `${Math.round(x * 100)} %`;
  return [`Head (${H.source}, face in ${pc(H.coverage)} of the cut): top ${pc(H.headTop)} · chin ${pc(H.chinLow)} · width ${pc(H.headW)} · x ${pc(H.xMin)}–${pc(H.xMax)}`,
    `Lines: chin-line text at ${pc(H.lines.chin)}, above-head text ends at ${pc(H.lines.overhead)} · room above ${pc(H.room.above)}, below ${pc(H.room.below)}`,
    H.travel.y > 0.12 ? `WARN the head moves ${pc(H.travel.y)} up/down: fixed lines sit far from the face at times (a pinned-top push or per-shot lines may look better)` : `Head travel ${pc(H.travel.y)} up/down, ${pc(H.travel.x)} sideways`].join('\n');
}
