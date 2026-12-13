// M19 eased transitions at chosen joins (idea: ghost-editor transitions.py, MIT; rewritten): picture only, the voice stays a hard
// cut and every word stays where it was. A transition of d frames is centred on the join: the outgoing shot runs on past its
// out-point and the incoming one starts before its in-point (handles from the source), xfade blends them, and its progress is
// eased by warping the window frames' timestamps (stock ffmpeg xfade has no easing). The window is rendered as its own short
// clip with exactly the segment's picture filter (rotation, reframe crop, scale) and laid over the cut at its frames.
// Plan: "transitions": [{ "join": 3 (between segment 3 and 4, 1-based) | "at": <cut seconds>, "type": "dissolve", "dur": 0.4, "ease": "inout" }]
import path from 'node:path';
import { FFMPEG, runOk, log } from './util.mjs';

/** The curated set for talking heads (name → ffmpeg xfade transition, default easing, default seconds, what it is for). */
export const TRANSITIONS = {
  dissolve: { x: 'fade', ease: 'inout', dur: 0.4, what: 'eased cross-dissolve: hides a jump cut without calling attention to it' },
  dip: { x: 'fadeblack', ease: 'inout', dur: 0.5, what: 'dip through black: a new section' },
  flash: { x: 'fadewhite', ease: 'out', dur: 0.3, what: 'white flash: a reveal or a punchline' },
  'smooth-left': { x: 'smoothleft', ease: 'inout', dur: 0.5, what: 'soft-edged push to the left: next point' },
  'smooth-up': { x: 'smoothup', ease: 'inout', dur: 0.5, what: 'soft-edged push upward (9:16 feels natural)' },
  'slide-left': { x: 'slideleft', ease: 'inout', dur: 0.45, what: 'hard-edged slide: a list moving on' },
  'push-up': { x: 'slideup', ease: 'inout', dur: 0.45, what: 'the next shot pushes the last one up (feed-like)' },
  wipe: { x: 'wiperight', ease: 'inout', dur: 0.4, what: 'clean wipe left to right' },
  circle: { x: 'circleopen', ease: 'inout', dur: 0.5, what: 'iris open from the centre: a reveal' },
  zoom: { x: 'zoomin', ease: 'in', dur: 0.4, what: 'zoom into the next shot: energy' },
  blur: { x: 'hblur', ease: 'inout', dur: 0.4, what: 'horizontal blur through: a fast change of topic' },
  pixelize: { x: 'pixelize', ease: 'linear', dur: 0.5, what: 'pixel dissolve: a glitchy/tech beat' },
};
/** Easing curves as ffmpeg expressions of x (0→1 over the window): the warped timestamp is ease(x) × duration. */
export const EASES = {
  linear: (x) => `(${x})`,
  in: (x) => `pow(${x},3)`,
  out: (x) => `(1-pow(1-${x},3))`,
  inout: (x) => `if(lt(${x},0.5),4*pow(${x},3),1-pow(-2*${x}+2,3)/2)`,
  expo: (x) => `if(lt(${x},0.5),pow(2,20*${x}-10)/2,(2-pow(2,-20*${x}+10))/2)`,
};
export const easeFn = { linear: (x) => x, in: (x) => x ** 3, out: (x) => 1 - (1 - x) ** 3, inout: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2), expo: (x) => (x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2) };

/**
 * Plan transitions → windows. segs: the cut's segments in order ({fa, fb, recIn, clip, ...}); frames(clip) = frames in the source.
 * Each: { join (1-based), type, ease, d, h1, h2, start (first cut frame of the window), a: {k, from}, b: {k, from}, warn }.
 */
export function resolveTransitions(list, segs, fps, frames) {
  const out = [], warn = [];
  const rec = []; let acc = 0; for (const o of segs) { rec.push(o.recIn ?? acc); acc += o.fb - o.fa; }   // where each segment starts in the cut
  for (const t of list || []) {
    let j = t.join != null ? Math.round(t.join) : null;
    if (j == null && t.at != null) { let best = 1; for (let k = 1; k < segs.length; k++) if (Math.abs(rec[k] / fps - t.at) < Math.abs(rec[best] / fps - t.at)) best = k; j = best; }
    if (!(j >= 1 && j < segs.length)) { warn.push(`transition at join ${t.join ?? t.at}: there is no such join (1-${segs.length - 1})`); continue; }
    const def = TRANSITIONS[t.type || 'dissolve']; if (!def) { warn.push(`transition "${t.type}": unknown (${Object.keys(TRANSITIONS).join(', ')})`); continue; }
    const A = segs[j - 1], B = segs[j];
    let d = Math.max(2, Math.round((t.dur ?? def.dur) * fps));
    d = Math.min(d, A.fb - A.fa, B.fb - B.fa);                     // never longer than either shot
    let h1 = Math.floor(d / 2), h2 = d - h1;
    // handles: A continues h2 frames past its out-point, B starts h1 frames before its in-point (as far as the source allows)
    const spareA = frames(A.clip) - A.fb, spareB = B.fa;
    if (spareA < h2 || spareB < h1) { const s = Math.min(spareA, spareB); h1 = Math.min(h1, s); h2 = Math.min(h2, s); d = h1 + h2; warn.push(`join ${j}: only ${s} frame(s) of handle in the source: the ${t.type || 'dissolve'} is ${d} frames`); }
    if (d < 4) { warn.push(`join ${j}: no room for a transition (${d} frames)`); continue; }
    out.push({ join: j, type: t.type || 'dissolve', x: def.x, ease: t.ease || def.ease, d, h1, h2, start: rec[j] - h1, a: { k: j - 1, from: A.fb - h1 }, b: { k: j, from: B.fa - h1 } });
  }
  return { list: out.sort((p, q) => p.start - q.start), warn };
}

/** A segment's reframe moved to a window starting `off` frames after the segment's in-point (keys held past the ends). */
export function windowReframe(rf, off, d) {
  if (!rf) return null;
  const at = (k) => { const ks = rf.keys; if (k <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (k <= ks[i][0]) { const [k0, x0] = ks[i - 1], [k1, x1] = ks[i]; return x0 + ((x1 - x0) * (k - k0)) / (k1 - k0 || 1); } return ks[ks.length - 1][1]; };
  const keys = []; for (let k = 0; k < d; k++) keys.push([k, +at(off + k).toFixed(5)]);
  return { ...rf, keys, shots: (rf.shots || []).map((s) => s - off).filter((s) => s > 0 && s < d), fit: (rf.fit || []).map(([a, b]) => [a - off, b - off]).filter(([a, b]) => b > 0 && a < d) };
}

/** Render one window: A and B (already filtered to the output size) → eased xfade, d frames at fps. */
export async function renderWindow({ inA, inB, vfA, vfB, tx, fps, fpsStr, out, venc, tags }) {
  const D = tx.d / fps, x = `(N/${tx.d - 1})`, warp = `setpts='(${EASES[tx.ease] ? EASES[tx.ease](x) : EASES.inout(x)})*${D.toFixed(6)}/TB+N*0.00001/TB'`;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inA, ...inB, '-filter_complex',
    `[0:v]${vfA}trim=end_frame=${tx.d},${warp}[ta];[1:v]${vfB}trim=end_frame=${tx.d},${warp}[tb];[ta][tb]xfade=transition=${tx.x}:duration=${D.toFixed(6)}:offset=0,setpts=N/(${fps}*TB),format=yuv420p[v]`,
    '-map', '[v]', '-frames:v', String(tx.d), '-an', '-r', fpsStr, ...venc, ...tags, out], `transition at join ${tx.join}`);
  return out;
}

/** Lay rendered windows over a video at their frames (one re-encode). */
export async function spliceWindows(video, wins, fps, fpsStr, out, venc, tags) {
  const inputs = ['-i', video], f = []; let cur = '[0:v]';
  wins.forEach((w, i) => {
    inputs.push('-itsoffset', (w.start / fps).toFixed(6), '-i', w.file);
    f.push(`${cur}[${i + 1}:v]overlay=0:0:eof_action=pass:enable='between(n,${w.start},${w.start + w.d - 1})'[w${i}]`); cur = `[w${i}]`;
  });
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs, '-filter_complex', `${f.join(';')};${cur}format=yuv420p[v]`, '-map', '[v]', '-an', '-r', fpsStr, ...venc, '-bf', '0', ...tags, out], 'transitions into the cut');
  log(`  ${wins.length} transition(s) laid into the cut`);
  return out;
}
