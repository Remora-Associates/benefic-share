// M10 QA: check the finished video the way a picky viewer would, without spending tokens.
//   benefic qa <job> [--video file]   → qa/qa.json, qa-report.md, qa/sheets/sheet-NNN.jpg (10 fps, 3 s per sheet, white gaps),
//                                       qa/frames/<issue>.jpg (the frame at each issue)
// Detectors (Club check-my-video + Videohub autoscan): black frames, frozen picture, flashes (two hard picture changes within
// 0.5 s), a graphic over the face, text on screen too short to read, repeated words / retakes left in, lip sync (mouth motion
// vs the sound, per 30 s), audio dropouts and clipping. Planted-defect test: engine/test/qa-test.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG, BeneficError, runOk, run, log, ensureDir, readJSON, writeJSON, writeFileAtomic, exists } from './util.mjs';
import { loadProject, saveProject, projectDir } from './project.mjs';
import { decodeMono } from './audio.mjs';
import { timestampFont } from './visuals.mjs';
import { finalPicture } from './sound.mjs';

const mt = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
/** The video to check: the finished mix (M9) while it is current, else the newest picture. */
export function finishedVideo(pDir) {
  const pic = finalPicture(pDir), mix = path.join(pDir, 'conform', 'cut-mix.mp4');
  return mt(mix) >= mt(pic) ? mix : pic;
}

async function rawFrames(file, vf, w, h, fps) {
  const chunks = []; let total = 0;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-an', '-vf', `fps=${fps},${vf}scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], 'decode frames',
    { stdoutStream: (d) => { chunks.push(d); total += d.length; } });
  const b = Buffer.concat(chunks, total), n = Math.floor(b.length / (w * h));
  return Array.from({ length: n }, (_, i) => b.subarray(i * w * h, (i + 1) * w * h));
}
const meanDiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const mean = (a) => { let s = 0; for (const v of a) s += v; return s / a.length; };
const median = (v) => { const s = [...v].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9']/g, '');

/** Lip sync: mouth motion against the sound's level (both smoothed over 3 frames), lag > 0 = the sound is late.
 *  Picked by experiment on the test job: motion vs |Δlevel| and mouth "openness" (dark pixels, fooled by a beard) failed;
 *  motion vs level read +1 ms on the clean cut and +162 ms with the sound delayed 160 ms. Answer = median of 30 s windows. */
// Calibration: the export cut from the camera originals (frame-exact, checked against the source at every cut) reads +38 ms raw:
// the mouth moves a little before the sound it makes. Subtracting that makes in-sync read about 0. One-frame shifts are caught
// exactly by the cut check above, so this only has to catch big offsets (the threshold is 80 ms).
const LIP_LEAD_MS = 38;
function lipSync(mot, env, fps, skip) {
  const sm = (v) => { const o = new Float64Array(v.length); for (let i = 0; i < v.length; i++) { let a = 0, c = 0; for (let j = Math.max(0, i - 1); j <= Math.min(v.length - 1, i + 1); j++) { a += v[j]; c++; } o[i] = a / c; } return o; };
  const m = sm(mot), e = sm(env), L = Math.round(0.4 * fps);
  const at = (i0, i1) => {
    const idx = []; for (let i = Math.max(L, i0); i < Math.min(i1, m.length - L, e.length - L); i++) if (!skip[i]) idx.push(i);
    if (idx.length < fps * 6) return null;
    const z = (v, sh) => { let mu = 0; for (const i of idx) mu += v[i + sh]; mu /= idx.length; let sd = 0; for (const i of idx) sd += (v[i + sh] - mu) ** 2; sd = Math.sqrt(sd / idx.length) || 1; return (i) => (v[i + sh] - mu) / sd; };
    const zm = z(m, 0), out = [];
    for (let l = -L; l <= L; l++) { const ze = z(e, l); let a = 0; for (const i of idx) a += zm(i) * ze(i); out.push(a / idx.length); }
    let bi = 0; out.forEach((v, i) => { if (v > out[bi]) bi = i; });
    let off = 0; if (bi > 0 && bi < out.length - 1) { const y0 = out[bi - 1], y1 = out[bi], y2 = out[bi + 1], d = y0 - 2 * y1 + y2; if (d < 0) off = 0.5 * (y0 - y2) / d; }
    const o = out.filter((_, i) => Math.abs(i - bi) > 2), mu = mean(o), sd = Math.sqrt(mean(o.map((v) => (v - mu) ** 2))) || 1;
    return { lagMs: Math.round(((bi - L + off) / fps) * 1000) - LIP_LEAD_MS, r: +out[bi].toFixed(3), z: +((out[bi] - mu) / sd).toFixed(1) };
  };
  const win = Math.round(30 * fps), hop = Math.round(15 * fps), windows = [];
  for (let i0 = 0; i0 < m.length; i0 += hop) { const w = at(i0, i0 + win); if (w) windows.push({ t: +(i0 / fps).toFixed(1), ...w }); if (i0 + win >= m.length) break; }
  const all = at(0, m.length);
  const lagMs = windows.length >= 3 ? median(windows.map((w) => w.lagMs)) : all?.lagMs ?? 0;
  const agree = windows.filter((w) => Math.abs(w.lagMs - lagMs) <= 60).length;
  return { lagMs, overall: all, windows, agree, of: windows.length };
}

/** M13: turn the lip-sync windows (cut time) into the cut plan's picture shift per clip (source time), on top of any shift
 *  already there. A drift (the lag grows) becomes two points; a steady lag one number. */
async function syncFix(pDir, sync, dur) {
  const tl = await readJSON(path.join(pDir, 'timeline.json')), plan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  if (!tl || !plan) return null;
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  const by = {};
  for (const w of sync.windows) {
    const ct = Math.min(dur - 0.5, w.t + 15), f = ct * fps;
    const seg = tl.tracks.V1.find((v) => f >= v.recIn && f < v.recOut); if (!seg) continue;
    const src = (seg.srcIn + (f - seg.recIn)) / fps;
    (by[seg.clip] = by[seg.clip] || []).push([src, w.lagMs + ((seg.shift || 0) / fps) * 1000]);
  }
  const out = {};
  for (const [clip, pts] of Object.entries(by)) {
    if (pts.length < 2) { out[clip] = Math.round(pts[0][1]); continue; }
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const b = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / Math.max(1e-9, pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0));
    const s0 = Math.min(...pts.map((p) => p[0])) - 15, s1 = Math.max(...pts.map((p) => p[0])) + 15;
    const at = (s) => Math.round(my + b * (s - mx));
    out[clip] = Math.abs(b * (s1 - s0)) < 30 ? Math.round(my) : [[+Math.max(0, s0).toFixed(1), at(Math.max(0, s0))], [+s1.toFixed(1), at(s1)]];
  }
  return out;
}

/** The camera's own sound under a stretch of the cut (a..b s), from the timeline's muted A1cam scratch track: its level
 *  and the camera's noise floor around it (10th percentile of 100 ms levels over the kept segment, ≥ 10 s of it).
 *  null when the timeline has no scratch track. Camera files are decoded once each (8 kHz mono). */
async function cameraLevels(tl, F) {
  const E = (tl?.tracks?.A1cam || []).filter((x) => x.media && exists(x.media));
  if (!E.length) return null;
  const cache = new Map(), R = 8000;
  const dbOf = (au, t0, t1) => { const i0 = Math.max(0, Math.floor(t0 * R)), i1 = Math.min(au.length, Math.floor(t1 * R)); if (i1 - i0 < 80) return null; let s = 0; for (let i = i0; i < i1; i++) s += au[i] * au[i]; return 10 * Math.log10(s / (i1 - i0) + 1e-10); };
  return async (a, b) => {
    const m = (a + b) / 2, e = E.find((x) => m >= x.recIn / F && m < x.recOut / F); if (!e) return null;
    if (!cache.has(e.media)) cache.set(e.media, await decodeMono(e.media, R).catch(() => null));
    const au = cache.get(e.media); if (!au) return null;
    const off = e.srcInSec - e.recIn / F, db = dbOf(au, a + off, b + off); if (db == null) return null;
    const mid = (e.srcInSec + e.srcOutSec) / 2, half = Math.max(5, (e.srcOutSec - e.srcInSec) / 2), lv = [];
    for (let t = mid - half; t < mid + half; t += 0.1) { const d = dbOf(au, t, t + 0.1); if (d != null) lv.push(d); }
    lv.sort((x, y) => x - y); const floor = lv[Math.floor(lv.length * 0.1)];
    // a dropout loses speech the camera hears all through it; a pause has the camera at its floor for a good part of it
    let n = 0, quiet = 0; for (let t = a + off; t < b + off - 0.05; t += 0.1) { const d = dbOf(au, t, t + 0.1); if (d == null) continue; n++; if (d <= floor + 8) quiet++; }
    const share = n ? quiet / n : 0;
    return { db: Math.round(db), floor: Math.round(floor), quiet: +share.toFixed(2), pause: share >= 0.4 };
  };
}

export async function qaRun(job, { video = null } = {}) {
  const t0 = Date.now();
  const pDir = projectDir(job);
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  if (!tl) throw new BeneficError(`"${job}" has no cut yet`, `Run: benefic cut ${job}`);
  const file = video ? path.resolve(video) : finishedVideo(pDir);
  if (!exists(file)) throw new BeneficError(`No video to check: ${file}`, `Render the job first (benefic cut / gfx / sound ${job})`);
  const [fn, fd] = tl.fps.split('/').map(Number), fps = fn / (fd || 1), duration = tl.frames / fps;
  const dir = await ensureDir(path.join(pDir, 'qa'));
  for (const sub of ['sheets', 'frames']) { const d = await ensureDir(path.join(dir, sub)); for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { force: true }); }
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
  const spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  const faces = await readJSON(path.join(pDir, 'analysis', 'faces.json'));
  const cuts = [...new Set(tl.tracks.V1.map((v) => v.recIn / fps))].filter((t) => t > 0.01);
  const issues = [];
  const add = (kind, sev, t, msg, t2 = null) => issues.push({ kind, sev, t: +t.toFixed(2), t2: t2 == null ? null : +t2.toFixed(2), msg });
  log(`▶ QA "${job}": ${path.basename(file)}`);

  // ---- timing: the picture must start at 0 and have exactly the cut's frames (a muxer shifting the video by the AAC priming
  //      once made every preview after the grade run one frame late against the sound: found by the M11 export check) ----
  const pv = await run('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=start_time,nb_read_frames', '-of', 'csv=p=0', file]);
  const [vStart, vFrames] = pv.stdout.trim().split(',').map(Number);
  if (vStart > 0.5 / fps) add('timing', 'fail', 0, `the picture starts ${Math.round(vStart * 1000)} ms late (its first frame is at ${vStart.toFixed(3)} s): it plays behind the sound`);
  if (vFrames && Math.abs(vFrames - tl.frames) > 0) add('timing', 'fail', 0, `${vFrames} frames, the cut has ${tl.frames} (${vFrames < tl.frames ? 'a frame was dropped' : 'extra frames'})`);

  // ---- picture at the full frame rate, small (one decode for black / frozen / flashes / the mouth) ----
  const portrait = tl.height > tl.width, W = portrait ? 180 : 320, H = portrait ? 320 : 180, F = fps;
  const fr = await rawFrames(file, '', W, H, F);
  const sub = (f) => { const w = W / 4, o = new Float32Array(w * (H / 4)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[(y >> 2) * w + (x >> 2)] += f[y * W + x] / 16; return o; };   // 4×4 block averages (point samples are too noisy)
  const small = fr.map(sub), luma = small.map(mean), diff = small.map((f, i) => (i ? meanDiff(f, small[i - 1]) : 0));
  const runs = (pred, minLen) => { const out = []; let st = -1; for (let i = 0; i <= fr.length; i++) { const ok = i < fr.length && pred(i); if (ok && st < 0) st = i; if (!ok && st >= 0) { if (i - st >= minLen) out.push([st, i]); st = -1; } } return out; };
  // M19: planned transitions (timeline.transitions, cut frames) are measured below, not flagged as flashes / black / flicker
  const TX = tl.transitions || [], inTx = (i) => TX.some((t) => i >= t.start - 1 && i <= t.start + t.frames);
  const peak = (f) => { let m = 0; for (let k = 0; k < f.length; k++) if (f[k] > m) m = f[k]; return m; };   // dark AND nothing bright: a dark card with its text on it is not black
  const black = runs((i) => luma[i] < 18 && !inTx(i) && peak(fr[i]) < 90, 2);
  const cardOpen = (a, b) => b - a <= 3 && (spec?.graphics || []).some((g) => g.treatment === 'fullscreen' && Math.abs(a / F - g.on) <= 1.5 / F);   // a full-screen card's own fade-in (≤ 3 frames at its start) is its entrance, not a blackout
  for (const [a, b] of black) if (!cardOpen(a, b)) add('black', 'fail', a / F, `black picture for ${((b - a) / F).toFixed(2)} s`, b / F);
  // frozen: no change at all for ≥ 1 s (a talking head always moves a little)
  // a full-screen card holding still after its last word is designed, not a freeze: only the frames outside its on..off count
  const cardHold = (i) => (spec?.graphics || []).some((g) => g.treatment === 'fullscreen' && i / F >= g.on && i / F <= g.off + 0.1);
  for (const [a, b] of runs((i) => i > 0 && diff[i] < 0.25 && luma[i] >= 18 && !cardHold(i), Math.round(F))) add('frozen', 'fail', a / F, `picture frozen for ${((b - a) / F).toFixed(1)} s`, b / F);
  // flashes: a hard change and back within 0.5 s (A-B-A) = fail; two hard changes within 0.5 s without coming back = check. Black runs are reported once, as black.
  // (measured on the test job: jump cuts change the small picture by 1-3, a planted 2-frame flash by 9 out and 9 back)
  const dMed = median(diff.slice(1)), planned = (i) => inTx(i) || (spec?.graphics || []).some((g) => Math.abs(i / F - g.on) < 0.4 || Math.abs(i / F - g.off) < 0.4);
  // 4× the typical frame change (was 5×): a stray frame from the same camera (a twitch) jumps ~8 on a talking head with
  // dMed ~1.5; jump cuts there are 15-23 and never come back. Measured 2026-12-03: no A-B-A events on 6 clean videos at 4×.
  const jumps = []; for (let i = 1; i < diff.length; i++) if (diff[i] > Math.max(5, 4 * dMed) && !planned(i) && !black.some(([x, y]) => i >= x - 1 && i <= y + 1)) jumps.push(i);
  const seen = new Set();
  for (let k = 1; k < jumps.length; k++) {
    const p = jumps[k - 1], q = jumps[k];
    if (q - p > Math.round(0.5 * F) || seen.has(p)) continue;
    const back = meanDiff(small[p - 1], small[q]) < Math.max(3, 2 * dMed);
    const strong = diff[p] > Math.max(10, 6 * dMed) && diff[q] > Math.max(10, 6 * dMed);
    if (!back && (!strong || q - p < 2)) continue;   // a change spread over 2 frames (a jump cut + a hand moving) is one transition, not two
    seen.add(q);
    add('flash', back ? 'fail' : 'check', p / F, `${back ? 'flash: the picture jumps away and back' : 'two hard picture changes'} within ${((q - p) / F).toFixed(2)} s (${q - p} frame${q - p > 1 ? 's' : ''})`, q / F);
  }

  // M15 flicker ratio (ghost framecheck): a frame that differs from BOTH neighbours while they agree with each other.
  //   ratio[i] = (d(i-1,i) + d(i,i+1)) / 2 / max(d(i-1,i+1), floor); smooth motion ~0.5, a jump cut ~0.5, a one-frame flash or
  //   missed draw ≫ 1 (flag > 2.5). Catches one-frame glitches too small for the flash detector above.
  const floor = Math.max(0.05, dMed * 0.25); let ratioMax = 0; const flick = [];
  for (let i = 1; i + 1 < small.length; i++) {
    const m = (diff[i] + diff[i + 1]) / 2, r = m / Math.max(meanDiff(small[i - 1], small[i + 1]), floor);
    if (m > Math.max(0.5, 2 * dMed)) ratioMax = Math.max(ratioMax, r);
    if (r > 2.5 && m > Math.max(0.5, 2 * dMed) && !planned(i) && !black.some(([x, y]) => i >= x - 1 && i <= y + 1)) flick.push({ i, r });
  }
  for (const f of flick) if (!issues.some((x) => x.kind === 'flash' && Math.abs(x.t - f.i / F) < 0.1)) add('flicker', f.r > 5 ? 'fail' : 'check', f.i / F, `one-frame flicker: frame ${f.i} differs from both neighbours ${f.r.toFixed(1)}× more than they differ from each other`);
  const flickerStats = { ratioMax: +ratioMax.toFixed(2), frames: flick.length };

  // M19 transitions, measured: no pop where the window starts or ends (the change into and out of it is no bigger than ordinary
  // motion), and the picture travels from the outgoing shot to the incoming one: progress p = d(A) / (d(A) + d(B)) against the
  // frame just before (A) and just after (B), which must rise (monotonic) and, eased, start slowly (p at a quarter ≤ 0.35)
  const txStats = TX.map((t) => {
    const s = t.start, e = t.start + t.frames, A = small[s - 1], B = small[e];
    if (!A || !B) return { join: t.join, type: t.type, frames: t.frames, measured: false };
    const p = []; for (let i = s; i < e; i++) { const da = meanDiff(small[i], A), db = meanDiff(small[i], B); p.push(da + db > 1e-6 ? da / (da + db) : 0.5); }
    let back = 0; for (let k = 1; k < p.length; k++) if (p[k] < p[k - 1] - 0.08) back++;
    const at = (q) => p[Math.min(p.length - 1, Math.round(q * (p.length - 1)))];
    const pop = Math.max(diff[s] || 0, diff[e] || 0), ordinary = Math.max(6, 5 * dMed);
    const r = { join: t.join, type: t.type, ease: t.ease, frames: t.frames, at: +(s / F).toFixed(2), entry: +(diff[s] || 0).toFixed(2), exit: +(diff[e] || 0).toFixed(2), reversals: back, p25: +at(0.25).toFixed(2), p50: +at(0.5).toFixed(2), p75: +at(0.75).toFixed(2), measured: true };
    // dips/flashes go through black/white: progress against A/B is not meaningful there, only the pops and the black length are
    const through = /fadeblack|fadewhite/.test(t.x || '');
    const motion = [1, 2, 3].map((j) => (diff[s - j] || 0) + (diff[e + j] || 0)).reduce((x, y) => x + y, 0) / 6, gap = meanDiff(A, B);
    // judged only when the shots differ far more than the footage moves over the window: otherwise the outgoing shot's own motion
    // (hands, walking, a join only a few frames apart in the source) looks like progress (measured on the lecture: all 4 noise)
    r.judged = !through && motion * t.frames < 0.5 * gap;
    r.motion = +motion.toFixed(2); r.gap = +gap.toFixed(2);
    if (pop > ordinary) add('transition', 'fail', s / F, `transition at join ${t.join} (${t.type}) pops: the picture jumps ${pop.toFixed(1)} where it starts or ends (ordinary motion < ${ordinary.toFixed(1)})`);
    if (r.judged && back > Math.max(1, 0.2 * p.length)) add('transition', 'check', s / F, `transition at join ${t.join} (${t.type}) does not travel steadily from one shot to the other (${back} step(s) back)`);
    if (r.judged && t.ease && t.ease !== 'linear' && !(r.p25 <= 0.35)) add('transition', 'check', s / F, `transition at join ${t.join} (${t.type}, ${t.ease}): a quarter of the way in it is already ${Math.round(r.p25 * 100)} % across (not eased)`);
    return r;
  });

  // ---- frame-exact: at up to 12 cuts (not under a graphic) the first frame after the cut must show the NEW shot and the last one
  //      before it the OLD shot (source frames from the proxies). A late picture shows the old shot after the cut. Found the hard way:
  //      a muxer flag had made every preview after the grade one frame late; "nearest neighbour" tests can't see that (talking-head
  //      frames all look alike), this one can. ----
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const plan = await readJSON(path.join(pDir, 'plan', 'cut-plan.json'));
  const ROT = { 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' };
  const under = (t) => (spec?.graphics || []).some((g) => t >= g.on - 0.3 && t <= g.off + 0.3);
  const V1 = tl.tracks.V1, cand = V1.map((v, i) => i).filter((i) => i > 0 && !under(V1[i].recIn / fps) && !TX.some((t) => t.join === i));   // a join with a transition blends on purpose
  const pick = cand.filter((_, j) => j % Math.max(1, Math.ceil(cand.length / 12)) === 0).slice(0, 12);
  const w4 = W / 4, h4 = H / 4;
  const srcFrame = async (v, frame) => {
    const a0 = media?.assets?.find((x) => x.id === v.clip); const src = a0?.outputs?.proxy ? path.join(pDir, a0.outputs.proxy) : a0?.path;
    if (!src || !exists(src)) return null;
    const vfps = a0.probe?.video?.fps?.value || fps, rot = ((Number(plan?.clips?.[v.clip]?.rotate || 0) % 360) + 360) % 360, ch = []; let tot = 0;
    const shF = v.shift || 0;   // the cut's lip-sync picture shift (timeline.json), in frames
    // M18/M19: a reframed segment shows a crop of the source: compare with the same crop (a fitted, faceless shot: not judged)
    let crop = '';
    if (v.reframe) {
      const k = frame - v.srcIn; if ((v.reframe.fit || []).some(([a, b]) => k >= a && k < b) || v.reframe.mode === 'fit') return null;
      const ks = v.reframe.keys, at = k <= ks[0][0] ? ks[0][1] : k >= ks[ks.length - 1][0] ? ks[ks.length - 1][1] : (() => { for (let i = 1; i < ks.length; i++) if (k <= ks[i][0]) { const [k0, x0] = ks[i - 1], [k1, x1] = ks[i]; return x0 + ((x1 - x0) * (k - k0)) / (k1 - k0 || 1); } })();
      crop = `crop=iw*${v.reframe.cw}:ih:iw*${at.toFixed(5)}:0,`;
    }
    const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', Math.max(0, (frame - shF - 0.25) / vfps).toFixed(4), '-i', src, '-frames:v', '1', '-an', '-vf', `${ROT[rot] || ''}${crop}scale=${w4}:${h4}:force_original_aspect_ratio=decrease:flags=area,pad=${w4}:${h4}:(ow-iw)/2:(oh-ih)/2,format=gray`, '-f', 'rawvideo', '-'], { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
    const buf = Buffer.concat(ch, tot); return r.code === 0 && buf.length >= w4 * h4 ? buf.subarray(0, w4 * h4) : null;
  };
  let late = 0, early = 0, judged = 0; const where = [];
  for (const i of pick) {
    const v = V1[i], p = V1[i - 1], k = v.recIn;
    if (!small[k] || !small[k - 1]) continue;
    const nw = await srcFrame(v, v.srcIn + (v.hold || 0)), old = await srcFrame(p, p.srcOut - 1);   // a held head shows its first frame after the hold point
    if (!nw || !old || meanDiff(nw, old) < 4) continue;   // the two shots look too alike to tell
    judged++;
    if (meanDiff(small[k], old) < meanDiff(small[k], nw)) { late++; where.push(`${(k / fps).toFixed(2)} s late`); }
    else if (meanDiff(small[k - 1], nw) < meanDiff(small[k - 1], old)) { early++; where.push(`${(k / fps).toFixed(2)} s early`); }
  }
  if (judged >= 3 && (late + early) / judged > 0.5) add('timing', 'fail', 0, `the picture is ${late >= early ? 'LATE' : 'EARLY'} against the sound by about a frame: ${late + early} of ${judged} cuts checked show the ${late >= early ? 'old shot after' : 'new shot before'} the cut (${where.slice(0, 4).join(', ')})`);
  else if (late + early) add('timing', 'check', 0, `cuts not on their frame: ${where.join(', ')}`);

  // ---- graphics: over the face, too short to read ----
  if (spec?.graphics?.length && faces?.frames?.length) {
    for (const g of spec.graphics) {
      const wordsOn = g.items.map((i) => i.text).concat(g.title || [], g.eyebrow || [], g.sub || []).join(' ').split(/\s+/).filter(Boolean).length;
      const need = 1.0 + 0.3 * wordsOn, shown = g.off - Math.max(g.on, g.on + Math.max(0, (g.items.at(-1)?.t ?? 0) - 0.12));
      if (g.off - g.on < need) add('short-text', 'check', g.on, `${g.id} is on screen ${(g.off - g.on).toFixed(1)} s for ${wordsOn} word(s) (needs about ${need.toFixed(1)} s)`, g.off);
      else if (shown < 0.8) add('short-text', 'check', g.on, `${g.id}'s last item is on screen only ${shown.toFixed(1)} s before it leaves`, g.off);
      if (g.treatment === 'fullscreen' || g.panel || g.reframe || !g.placed) continue;
      let worst = 0, at = g.on;
      for (const f of faces.frames) {
        if (!f.face || f.t < g.on + 0.2 || f.t > g.off - 0.2) continue;
        const fx = f.face.x * spec.W, fy = f.face.y * spec.H, fw = f.face.w * spec.W, fh = f.face.h * spec.H, p = g.placed;
        const ix = Math.max(0, Math.min(fx + fw, p.x + p.w) - Math.max(fx, p.x)), iy = Math.max(0, Math.min(fy + fh, p.y + p.h) - Math.max(fy, p.y));
        const o = (ix * iy) / (fw * fh); if (o > worst) { worst = o; at = f.t; }
      }
      if (worst > 0.12) add('over-face', worst > 0.3 ? 'fail' : 'check', at, `${g.id} covers ${(worst * 100).toFixed(0)}% of the face box`);
    }
  }
  for (const p of spec?.captions?.on ? spec.captions.phrases : []) if (p.e - p.s < 0.35 && p.y != null) add('short-text', 'check', p.s, `caption "${p.words.map((w) => w.text).join(' ')}" shows ${(p.e - p.s).toFixed(2)} s`, p.e);

  // ---- words: repeats and retakes left in ----
  for (let i = 1; i < words.length; i++) {
    const a = norm(words[i - 1].text), b = norm(words[i].text);
    if (a && a === b && a.length > 1 && !['that', 'had', 'very', 'no', 'yeah', 'bye'].includes(a)) add('repeat', 'check', words[i - 1].start, `"${words[i - 1].text} ${words[i].text}": a doubled word`, words[i].end);
  }
  for (let i = 0; i + 3 < words.length; i++) {   // a 3-word phrase said again within 6 s = a retake left in
    const key = words.slice(i, i + 3).map((w) => norm(w.text)).join(' ');
    if (key.split(' ').some((x) => !x)) continue;
    for (let j = i + 3; j + 3 <= words.length && words[j].start - words[i].start < 6; j++) {
      if (words.slice(j, j + 3).map((w) => norm(w.text)).join(' ') === key) { add('retake', 'check', words[i].start, `"${words.slice(i, i + 3).map((w) => w.text).join(' ')}" is said twice within ${(words[j].start - words[i].start).toFixed(1)} s (a retake left in?)`, words[j + 2].end); i = j; break; }
    }
  }

  // ---- sound: clipping (real channels, not a mono fold-down), dropouts inside words, lip sync ----
  const st = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-vn', '-af', 'astats=measure_overall=Peak_level:measure_perchannel=none', '-f', 'null', '-']);
  const peakDb = Number((/Peak level dB:\s*(-?[\d.inf]+)/.exec(st.stderr) || [])[1]);
  if (peakDb >= -0.05) add('clipping', 'fail', 0, `the mix reaches full scale (${peakDb} dBFS): it clips`);
  const AR = 8000, au = await decodeMono(file, AR).catch(() => null);
  let sync = null;
  if (au) {
    const hop = AR / F, env = []; for (let i = 0; i + hop <= au.length; i += hop) { let a = 0; for (let k = Math.floor(i); k < Math.floor(i + hop); k++) a += au[k] * au[k]; env.push(10 * Math.log10(a / hop + 1e-10)); }
    // dropouts: ≥ 0.3 s of near-silence inside a word. A noise-gated mic is also silent in every pause, and the transcriber
    // sometimes stretches a word over the pause after it, so each one is checked against the camera's own sound at that
    // moment (the timeline's muted A1cam scratch track): camera quiet too = a pause (a CHECK); camera heard sound = lost
    // sound (FAIL). No scratch track (camera-only jobs, a --video from elsewhere): FAIL as before.
    const camAt = await cameraLevels(tl, F);
    for (const w of words) {
      if (w.end - w.start < 0.3) continue;
      let low = 0, best = 0, bestEnd = 0;
      for (let f = Math.floor(w.start * F); f < Math.floor(w.end * F); f++) { low = env[f] < -60 ? low + 1 : 0; if (low > best) { best = low; bestEnd = f + 1; } }
      if (best < Math.round(0.3 * F)) continue;
      const a = (bestEnd - best) / F, b = bestEnd / F, cam = camAt ? await camAt(a, b) : null;
      if (cam?.pause) add('dropout', 'check', a, `the mic is silent for ${(b - a).toFixed(1)} s inside "${w.text}" but the camera was at its room noise for ${Math.round(cam.quiet * 100)} % of it (floor ${cam.floor} dB): a pause with a noise-gated mic, the word timed across it`, b);
      else add('dropout', 'fail', w.start, `sound drops out during "${w.text}"${cam ? ` (the camera heard sound there: ${cam.db} dB, its floor ${cam.floor} dB)` : ''}`, w.end);
    }
    const ff = faces?.frames?.filter((x) => x.face) || [];
    if (ff.length > 10) {
      const boxAt = (t) => { let b = ff[0]; for (const x of ff) { if (Math.abs(x.t - t) < Math.abs(b.t - t)) b = x; if (x.t > t + 1) break; } return Math.abs(b.t - t) <= 0.75 ? b.face : null; };
      const mot = new Float64Array(fr.length), skip = new Uint8Array(fr.length); let prev = null;
      for (let i = 0; i < fr.length; i++) {
        const t = i / F, bx = boxAt(t);
        if (!bx || cuts.some((c) => Math.abs(c - t) < 0.1) || (spec?.graphics || []).some((g) => (g.treatment === 'fullscreen' || g.panel || g.reframe) && t >= g.on - 0.1 && t <= g.off + 0.1)) { skip[i] = 1; prev = null; continue; }
        const x0 = Math.round((bx.x + bx.w * 0.25) * W), x1 = Math.round((bx.x + bx.w * 0.75) * W), y0 = Math.round((bx.y + bx.h * 0.62) * H), y1 = Math.min(H, Math.round((bx.y + bx.h * 0.95) * H));
        const px = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.push(fr[i][y * W + x]);
        if (prev && prev.length === px.length) { let d = 0; for (let k = 0; k < px.length; k++) d += Math.abs(px[k] - prev[k]); mot[i] = d / px.length; } else skip[i] = 1;
        prev = px;
      }
      sync = lipSync(mot, Float64Array.from(env), F, skip);
      if (sync.of >= 3 && sync.agree >= Math.ceil(sync.of / 2) && Math.abs(sync.lagMs) > 80) {
        add('lip-sync', 'fail', 0, `sound is ${Math.abs(sync.lagMs)} ms ${sync.lagMs > 0 ? 'late' : 'early'} against the mouth (${sync.agree}/${sync.of} windows agree)`);
        if (!video) sync.fix = await syncFix(pDir, sync, duration).catch(() => null);
      } else if (sync.of < 3 && sync.overall && sync.overall.z >= 3 && Math.abs(sync.overall.lagMs) > 80 && sync.windows.every((w) => Math.abs(w.lagMs - sync.overall.lagMs) <= 60)) {
        // BE1 #17: a reel under ~45 s has < 3 windows, so it could never FAIL; a clear whole-reel lag is now a check (look at it)
        add('lip-sync', 'check', 0, `sound may be ${Math.abs(sync.overall.lagMs)} ms ${sync.overall.lagMs > 0 ? 'late' : 'early'} against the mouth (short reel: ${sync.of} window${sync.of === 1 ? '' : 's'}, too few to fail on; watch the mouth)`);
      }
    }
  }

  // ---- M14 cross-check: ffmpeg's own detectors (blackdetect, freezedetect, silencedetect) as a second opinion. Anything they
  //      see that ours didn't becomes a "check" (look at it), so a blind spot in either shows up; the counts go in the report. ----
  const xc = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-vf', 'blackdetect=d=0.06:pix_th=0.08,freezedetect=n=-60dB:d=1', '-af', 'silencedetect=n=-55dB:d=1.5', '-f', 'null', '-']);
  const xs = xc.stderr || '', pairs = (re) => [...xs.matchAll(re)].map((m) => [Number(m[1]), Number(m[2])]);
  const ffBlack = pairs(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g);
  const fz = [...xs.matchAll(/freeze_start:\s*([\d.]+)/g)].map((m) => Number(m[1])), fze = [...xs.matchAll(/freeze_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const ffFreeze = fz.map((a, i) => [a, fze[i] ?? duration]);
  const ss = [...xs.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1]))), se = [...xs.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const ffSilence = ss.map((a, i) => [a, se[i] ?? duration]);
  const ffSeen = (kind, [a, b]) => issues.some((x) => x.kind === kind && x.t <= b + 0.2 && (x.t2 ?? x.t) >= a - 0.2);
  const crosscheck = { black: { ffmpeg: ffBlack.length, matched: ffBlack.filter((r) => ffSeen('black', r)).length }, frozen: { ffmpeg: ffFreeze.length, matched: ffFreeze.filter((r) => ffSeen('frozen', r)).length }, silence: ffSilence.length };
  for (const r of ffBlack) if (!ffSeen('black', r) && !inTx(Math.round(((r[0] + r[1]) / 2) * F))) add('black', 'check', r[0], `ffmpeg blackdetect sees a dark picture for ${(r[1] - r[0]).toFixed(2)} s (our check didn't call it black): look`, r[1]);
  for (const r of ffFreeze) if (!ffSeen('frozen', r)) add('frozen', 'check', r[0], `ffmpeg freezedetect sees a still picture for ${(r[1] - r[0]).toFixed(1)} s (our check didn't): look`, r[1]);
  for (const r of ffSilence) if (r[1] - r[0] >= 1.5 && r[0] > 0.3 && r[1] < duration - 0.3) add('silence', 'check', r[0], `${(r[1] - r[0]).toFixed(1)} s of silence (dead air in the finished mix): intended?`, r[1]);

  // ---- M41: names spelled as the glossary says (captions + graphic text); M42: nothing under the app's buttons ----
  try { for (const x of await (await import('./glossary.mjs')).captionIssues(job)) add('spelling', x.sev, Math.min(x.t, duration), x.msg); } catch (e) { add('spelling', 'check', 0, `glossary check failed: ${e.message}`); }
  try { const SZ = await import('./safezone.mjs'); for (const x of await SZ.zoneIssues(job, { duration })) add('safe-zone', x.sev, Math.min(x.t, duration), x.msg, x.t2 != null ? Math.min(x.t2, duration) : null); } catch (e) { add('safe-zone', 'check', 0, `safe-zone check failed: ${e.message}`); }
  // ---- B10: the hook check (first ~3 s of speech + the title text vs the method brain's hook rules); CHECKs only, never a FAIL ----
  let hookRes = null;
  try { hookRes = await (await import('./hookcheck.mjs')).hookCheckJob(job); for (const x of hookRes.items.filter((i) => i.sev !== 'info')) add('hook', 'check', 0, x.msg); } catch (e) { add('hook', 'check', 0, `hook check failed: ${e.message}`); }

  // ---- M48: motion of each rendered graphic layer (gfx/<id>.mov): readout always; FAIL/CHECK when the style's motion gates are on ----
  let motionRes = null;
  try { motionRes = await (await import('./motion.mjs')).motionGates(job); for (const x of motionRes.errors) add('motion', 'fail', Math.min(x.at ?? 0, duration), x.msg); for (const x of motionRes.warnings) add('motion', 'check', Math.min(x.at ?? 0, duration), x.msg); } catch (e) { add('motion', 'check', 0, `motion check failed: ${e.message}`); }
  // ---- K11: kw-scene rules (style audit.json "scenes": { "on": true }): auto layout, camera per panel, same recipe twice, elements, events/min ----
  try { const sc = await (await import('./kwscenes.mjs')).sceneRulesJob(job, projectDir(job), { motion: motionRes }); if (sc) { for (const x of sc.errors) add('scenes', 'fail', Math.min(x.at ?? 0, duration), x.msg); for (const x of sc.warnings) add('scenes', 'check', Math.min(x.at ?? 0, duration), x.msg); } } catch (e) { add('scenes', 'check', 0, `scene rules failed: ${e.message}`); }

  // ---- 10 fps contact sheets (6×5 = 3 s each, white gaps) + a frame per issue ----
  const font = timestampFont();
  const text = font ? `,drawtext=fontfile='${font}':text='%{pts\\:hms}':x=5:y=5:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.65:boxborderw=3` : '';
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file, '-an', '-vf', `fps=10,scale=${tl.height > tl.width ? 180 : 320}:-2${text},tile=6x5:padding=10:margin=10:color=white`, '-q:v', '4', path.join(dir, 'sheets', 'sheet-%03d.jpg')], 'QA sheets');
  issues.sort((a, b) => a.t - b.t);
  issues.forEach((x, i) => { x.id = `q${i + 1}`; x.sheet = `qa/sheets/sheet-${String(Math.floor(x.t / 3) + 1).padStart(3, '0')}.jpg`; });
  for (const x of issues.filter((q) => q.t > 0 || q.t2)) {
    const f = path.join(dir, 'frames', `${x.id}.jpg`);
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', Math.max(0, x.t + 0.05).toFixed(3), '-i', file, '-frames:v', '1', '-vf', 'scale=-2:720', '-q:v', '3', f], 'QA frame').catch(() => null);
    if (exists(f)) x.frame = `qa/frames/${x.id}.jpg`;
  }

  const fails = issues.filter((x) => x.sev === 'fail'), checks = issues.filter((x) => x.sev === 'check');
  const pass = !fails.length;
  const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const md = [`# QA: ${job}`, '', `**${pass ? 'PASS' : `FAIL (${fails.length})`}** · ${checks.length} to look at · ${path.basename(file)} · ${mmss(duration)} · ${fr.length} frames checked`, '',
    issues.length ? '| # | At | Kind | | What | Frame |' : 'No issues found.', issues.length ? '|---|---|---|---|---|---|' : null,
    ...issues.map((x) => `| ${x.id} | ${mmss(x.t)}${x.t2 != null ? `–${mmss(x.t2)}` : ''} | ${x.kind} | ${x.sev === 'fail' ? '✖' : '?'} | ${x.msg} | ${x.frame ? `\`${x.frame}\`` : ''} |`), '',
    sync ? `Lip sync: sound ${sync.lagMs >= 0 ? '+' : ''}${sync.lagMs} ms vs the mouth (median of ${sync.of} windows of 30 s, ${sync.agree} within 60 ms of it: ${sync.windows.map((w) => `${w.t}s ${w.lagMs >= 0 ? '+' : ''}${w.lagMs}`).join(', ')}).` : 'Lip sync: not measured (no face boxes or sound).',
    sync?.fix ? `**Fix (shift the picture, never the sound):** put this in \`plan/cut-plan.json\` "clips" and re-cut (everything after re-runs): ${Object.entries(sync.fix).map(([c, v]) => `\`"${c}": { "avShiftMs": ${JSON.stringify(v)} }\``).join(', ')}. Check the footage first: a lag that is in the camera file itself is the source, not the edit.` : null,
    `Flicker ratio (M15): max ${flickerStats.ratioMax} (smooth motion ~0.5, flag > 2.5), ${flickerStats.frames} flickering frame(s).`,
    ...(txStats.length ? [`Transitions (M19): ${txStats.map((t) => (t.measured ? `join ${t.join} ${t.type} ${t.frames} fr at ${t.at}s (in ${t.entry} / out ${t.exit}, progress ${t.p25}→${t.p50}→${t.p75}, ${t.reversals} back)` : `join ${t.join} not measured`)).join('; ')}. Voice: a hard cut at every join (picture-only windows).`] : []),
    `ffmpeg cross-check: blackdetect ${crosscheck.black.ffmpeg} (${crosscheck.black.matched} also ours), freezedetect ${crosscheck.frozen.ffmpeg} (${crosscheck.frozen.matched} also ours), silences ≥ 1.5 s ${crosscheck.silence}.`,
    hookRes ? `Hook check (B10): opening "${hookRes.opening || '(none)'}" · title text "${hookRes.title || '(none)'}" · ${hookRes.items.filter((i) => i.sev !== 'info').length} flag(s)${hookRes.items.some((i) => i.sev === 'info') ? ' · opener list not found, skipped' : ''}. ${hookRes.judge}` : null,
    motionRes?.rows?.length ? (await import('./motion.mjs')).formatGates(motionRes).split(String.fromCharCode(10)).filter((l) => !/^\s+(ERROR|WARN)/.test(l)).join('  ' + String.fromCharCode(10)) : null,
    `Sheets: \`qa/sheets/\` (10 fps, 3 s per sheet, sheet N starts at ${'(N−1)×3'} s). **Look at the sheets around each issue**, and skim the rest.`].filter((x) => x != null);
  await writeFileAtomic(path.join(pDir, 'qa-report.md'), md.join('\n') + '\n');
  const out = { at: new Date().toISOString(), video: path.relative(pDir, file).split(path.sep).join('/'), pass, issues, sync, frames: fr.length, crosscheck, flicker: flickerStats, transitions: txStats };
  await writeJSON(path.join(dir, 'qa.json'), out);
  if (!video) {
    const project = await loadProject(job);
    const st = project.stages.review?.status;
    // M13: QA passing with no open notes = the review is done, awaiting the user's approval in the Studio
    const notes = ((await readJSON(path.join(pDir, 'review', 'notes.json')))?.notes || []).filter((n) => !['approved', 'deleted'].includes(n.status));
    const ready = pass && !notes.length;
    if (!['approved'].includes(st)) project.stages.review = { status: ready ? 'done' : 'running', at: new Date().toISOString(), note: `QA ${pass ? 'PASS' : `${fails.length} fail(s)`}, ${checks.length} to look at${notes.length ? `, ${notes.length} note(s) not approved yet` : ''}${ready ? '; awaiting your approval' : ''}` };
    await saveProject(project);
  }
  log(`${pass ? '✔' : '✖'} QA ${pass ? 'PASS' : `FAIL (${fails.length})`}, ${checks.length} to look at, in ${((Date.now() - t0) / 1000).toFixed(1)} s → qa-report.md`);
  return { job, pass, fails: fails.length, checks: checks.length, crosscheck, flicker: flickerStats, transitions: txStats, issues, sync: sync ? { lagMs: sync.lagMs, agree: sync.agree, of: sync.of } : null, report: path.join(pDir, 'qa-report.md'), sheets: path.join(dir, 'sheets') };
}
