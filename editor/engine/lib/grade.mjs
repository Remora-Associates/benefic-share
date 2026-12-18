// M8 Colour grade: one look for the whole video, the same numbers in the Studio (WebGL) and the render (ffmpeg lut3d).
//   benefic grade <job> --suggest   per-clip balance + a sheet of every look on real frames → grade/looks.jpg, grade/grade.json
//   benefic grade <job>             build the grade LUT(s) → conform/cut-graded.mp4 (under the graphics: the M7 composite
//                                   is redone on top), measured before/after → grade-report.md; grade/<job>.cube for Resolve
// grade/grade.json (Claude edits; the user can also set it from the Studio Grade tab):
//   { "look": "warm-film", "intensity": 0.8, "saturation": 1.15, "contrast": 1.0, "exposure": 0, "temperature": 0,
//     "tint": 0, "balance": "auto" | "off", "vignette": 0.12, "finish": "tutorial" }
// finish (M23, engine/lib/finish.mjs): none | tutorial | film | vhs | soft | dream, or { "preset": "film", "grain": 0.6, "ca": 0.2 }
// look = a built-in (clean, warm-film, teal-orange, autumn, moody, mono, none) or a .cube file in assets/luts/ ("file:MyLook.cube").
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FFMPEG, BeneficError, log, run, runOk, renameRetry, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime } from './util.mjs';
import { stageSettings } from './preset.mjs';
import { projectDir, loadProject, saveProject, staleAfter } from './project.mjs';
import { GRADE_DEFAULTS, LOOKS, parseCube, gradeFn, buildLut, toCube, vignetteAt } from '../gfx/lut-core.js';
import { timestampFont } from './visuals.mjs';
import { newAcc, addPx, result } from './colourstats.mjs';
import { finishSettings, finishActive, finishLabel, finishRgb, finishYuv, measureFinish } from './finish.mjs';

export const LUT_DIR = path.join(ROOT, 'assets', 'luts');
const CM = 'in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int';   // proxies and cuts are BT.709 video range: say so, never let ffmpeg guess

export async function gradeSettings(pDir) {
  const job = pDir ? (await readJSON(path.join(pDir, 'grade', 'grade.json'))) || {} : {};
  const s = await stageSettings('grade', { pDir, defaults: GRADE_DEFAULTS, job, about: 'Benefic grade defaults (M8). Looks: ' + Object.keys(LOOKS).join(', ') + ', none, or "file:<name>.cube" from assets/luts. profile.json "grade" and the job\'s style preset override; a job\'s grade/grade.json wins.' });
  // M12 "match": a style preset can give target numbers (measured from its reference) instead of fixed sliders. The solved
  // exposure/saturation/temperature live in grade/match.json (written by benefic grade) so the Studio and the render agree.
  if (s.match && pDir) {
    const m = await readJSON(path.join(pDir, 'grade', 'match.json'));
    if (m && m.key === matchKey(s)) Object.assign(s, m.solved);
  }
  return s;
}
const matchKey = (s) => JSON.stringify([s.match, s.look, s.intensity, s.contrast, s.tint, s.balance, s.exposure, s.saturation, s.temperature]);

/** The shared picture numbers (colourstats.mjs) of sample frames, through a grade function. */
function stats(frames, fnOf) {
  const a = newAcc();
  for (const { px, clip } of frames) {
    const fn = fnOf(clip);
    for (let i = 0; i < px.length; i += 3) {
      let r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
      if (fn) [r, g, b] = fn(r, g, b);
      addPx(a, r * 255, g * 255, b * 255);
    }
  }
  return result(a);
}
/**
 * Solve the grade so the footage takes on the reference's GRADE: colourfulness for its brightness (satRatio → saturation),
 * white balance (neutralWarmth → temperature), and brightness (luma → exposure) only as far as the highlights allow
 * (clipping may rise by 0.3 % of the picture at most, ±0.75 stop). Scene numbers that cannot be reached are reported, not forced.
 */
async function solveMatch(C, s, bal) {
  const base = baseVideo(C.pDir), frames = [];
  const clipAt = (t) => C.tl.tracks.V1.find((v) => t * C.fps >= v.recIn && t * C.fps < v.recOut)?.clip || C.tl.tracks.V1[0].clip;
  for (let k = 0; k < 12; k++) { const t = ((k + 0.5) / 12) * C.duration; frames.push({ px: await grabRaw(base, t, 64), clip: clipAt(t) }); }
  const T = s.match, cube = await loadCube(s.look);
  const evalS = (x) => stats(frames, (clip) => gradeFn({ ...s, ...x }, cube, s.balance === 'off' ? null : bal[clip]));
  const x = { exposure: s.exposure || 0, saturation: s.saturation ?? 1, temperature: s.temperature || 0 };
  const start = evalS(x); let got = start;
  const clipMax = start.clipped + 0.3, notes = [];
  const keys = [['saturation', 'satRatio', 0.6, 1.6, 0.05, 0.004], ['temperature', 'neutralWarmth', -1.2, 1.2, 0.08, 0.4], ['exposure', 'luma', -0.75, 0.75, 0.08, 1]]
    .filter(([, m]) => T[m] != null && start[m] != null);
  for (let it = 0; it < 8; it++) {
    for (const [p, m, lo, hi, h] of keys) {   // one secant step per parameter (finite-difference slope)
      const d = (evalS({ ...x, [p]: x[p] + h })[m] - got[m]) / h;
      if (Math.abs(d) < 1e-6) continue;
      let v = Math.min(hi, Math.max(lo, x[p] + (T[m] - got[m]) / d));
      if (p === 'exposure') { while (v > x[p] + 0.01 && evalS({ ...x, exposure: v }).clipped > clipMax) v = (v + x[p]) / 2; }   // the highlights decide how far up
      x[p] = +v.toFixed(3); got = evalS(x);
    }
    if (keys.every(([, m, , , , tol]) => Math.abs(got[m] - T[m]) < tol)) break;
  }
  // the final guard: saturation/temperature steps can push highlights too; take exposure down until clipping is back in bounds
  for (let k = 0; k < 20 && got.clipped > clipMax && x.exposure > -0.75; k++) { x.exposure = +(x.exposure - 0.05).toFixed(3); got = evalS(x); }
  if (got.clipped > clipMax && !keys.some(([p]) => p === 'exposure')) notes.push(`highlights: clipping ${got.clipped}% (was ${start.clipped}%)`);
  for (const [p, m, lo, hi, , tol] of keys) if (Math.abs(got[m] - T[m]) >= tol * 2) notes.push(`${m}: reached ${got[m]} of ${T[m]} (${x[p] <= lo || x[p] >= hi ? `${p} at its limit` : p === 'exposure' ? 'held back to protect the highlights' : 'closest'}): the scene differs from the reference`);
  const solved = Object.fromEntries(keys.map(([p]) => [p, x[p]]));
  const out = { key: matchKey(s), target: T, solved, before: start, got, notes, at: new Date().toISOString(), note: 'solved on 12 frames of the cut; benefic grade rewrites this when the target or the look changes' };
  await writeJSON(path.join(C.pDir, 'grade', 'match.json'), out);
  return out;
}
/** Settings without the solved match (what the solver starts from). */
async function gradeSettingsRaw(pDir) {
  const job = pDir ? (await readJSON(path.join(pDir, 'grade', 'grade.json'))) || {} : {};
  return stageSettings('grade', { pDir, defaults: GRADE_DEFAULTS, job });
}
export async function listLooks() {
  await ensureDir(LUT_DIR);
  const files = (await fsp.readdir(LUT_DIR)).filter((f) => /\.cube$/i.test(f));
  return [...Object.entries(LOOKS).map(([id, l]) => ({ id, label: l.label, about: l.about })), ...files.map((f) => ({ id: `file:${f}`, label: f.replace(/\.cube$/i, ''), about: 'your .cube' }))];
}
async function loadCube(look) {
  if (!String(look).startsWith('file:')) return null;
  const f = path.join(LUT_DIR, look.slice(5));
  if (!exists(f)) throw new BeneficError(`LUT ${look.slice(5)} not found`, `Put the .cube file in ${LUT_DIR}`);
  return parseCube(await fsp.readFile(f, 'utf8'));
}

async function loadJob(job) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  if (!['done', 'approved'].includes(project.stages.cut?.status)) throw new BeneficError(`The cut for "${job}" isn't done yet`, `Run: benefic cut ${job}`);
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  if (!tl) throw new BeneficError('No rendered cut', `Run: benefic cut ${job}`);
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  return { pDir, project, tl, media, fps, duration: tl.frames / fps, W: tl.width, H: tl.height };
}
/** The video the grade starts from: the polished-sound cut when it is current. */
function baseVideo(pDir) {
  const cut = path.join(pDir, 'conform', 'cut.mp4'), pol = path.join(pDir, 'conform', 'cut-polished.mp4');
  return exists(pol) && fs.statSync(pol).mtimeMs >= fs.statSync(cut).mtimeMs ? pol : cut;
}
/** One small RGB frame, decoded with the BT.709 matrix stated. */
async function grabRaw(file, t, w, vf = '') {
  return new Promise((resolve, reject) => {
    const chunks = [];
    run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-vf', `${vf}scale=${w}:-2:${CM}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdoutStream: (d) => chunks.push(d) })
      .then((r) => (r.code ? reject(new Error(r.stderr.slice(-300))) : resolve(Buffer.concat(chunks)))).catch(reject);
  });
}

/** Per-clip balance from the footage the cut actually uses: white balance from near-neutral pixels only (greys/whites,
 *  never skin; half strength, ±8%, nothing if under 3% of the picture is neutral) + exposure. */
async function balance(C) {
  const out = {};
  const used = new Map();
  for (const s of C.tl.tracks.V1) { if (!used.has(s.clip)) used.set(s.clip, []); used.get(s.clip).push([s.srcInSec ?? s.srcIn / C.fps, s.srcOutSec ?? s.srcOut / C.fps]); }
  for (const [clip, ranges] of used) {
    const a = C.media.assets.find((x) => x.id === clip);
    const src = a?.outputs?.proxy ? path.join(C.pDir, a.outputs.proxy) : a?.path;
    const total = ranges.reduce((n, [x, y]) => n + (y - x), 0), K = 12; const times = [];
    for (let k = 0; k < K; k++) { let want = ((k + 0.5) / K) * total; for (const [x, y] of ranges) { if (want <= y - x) { times.push(x + want); break; } want -= y - x; } }
    let R = 0, G = 0, B = 0, n = 0, all = 0; const L = [];
    for (const t of times) {
      const px = await grabRaw(src, t, 96);
      for (let i = 0; i < px.length; i += 3) {
        const r = (px[i] / 255) ** 2.2, g = (px[i + 1] / 255) ** 2.2, b = (px[i + 2] / 255) ** 2.2;
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        L.push(l); all++;
        const d = [px[i], px[i + 1], px[i + 2]], mx = Math.max(...d), mn = Math.min(...d);
        if (mx > 60 && mx < 245 && (mx - mn) / mx < 0.12) { R += r; G += g; B += b; n++; }   // near-neutral, not black, not clipped
      }
    }
    L.sort((x, y) => x - y);
    const p99 = L[Math.floor(L.length * 0.99)] || 1, mean = L.reduce((x, y) => x + y, 0) / (L.length || 1);
    const neutral = n / Math.max(1, all);
    const gw = neutral >= 0.03 ? [G / R, 1, G / B] : [1, 1, 1];
    const gains = gw.map((x) => +Math.min(1.08, Math.max(0.92, 1 + (x - 1) * 0.5)).toFixed(4));
    // exposure: bring a dark clip up (highlights to ~0.85 linear, mean toward 0.18), never down more than half a stop
    const up = Math.log2(Math.min(0.85 / Math.max(1e-3, p99), 0.18 / Math.max(1e-3, mean)));
    const headroom = Math.log2(0.6 / Math.max(1e-3, p99));   // never lift the brightest 1% past 0.6 linear (the look's S-curve still adds a little)
    const exposure = +Math.max(-0.5, Math.min(0.75, up * 0.5, Math.max(0, headroom))).toFixed(3);
    out[clip] = { gains, neutral: +neutral.toFixed(3), exposure, mean: +mean.toFixed(4), p99: +p99.toFixed(4), samples: times.length };
  }
  return out;
}

/** The grade function for one clip with the current settings. */
async function clipFn(s, bal) {
  const cube = await loadCube(s.look);
  return gradeFn(s, cube, s.balance === 'off' ? null : bal);
}

// ---------- suggest: every look on real frames ----------
export async function gradeSuggest(job) {
  const C = await loadJob(job);
  const dir = await ensureDir(path.join(C.pDir, 'grade'));
  let s0 = await gradeSettings(C.pDir);
  const bal = await balance(C);
  await writeJSON(path.join(dir, 'balance.json'), bal);
  if (s0.match) { await solveMatch(C, await gradeSettingsRaw(C.pDir), bal); s0 = await gradeSettings(C.pDir); }
  if (!exists(path.join(dir, 'grade.json'))) await writeJSON(path.join(dir, 'grade.json'), { _about: 'This job only: its own grade changes only; everything else comes from the preset (presets/<style>/grade.json → presets/default/grade.json). Put a key here to override it.' });
  const base = baseVideo(C.pDir);
  // three moments with a face: 20 %, 50 %, 80 % of the cut
  const times = [0.2, 0.5, 0.8].map((f) => f * C.duration);
  const looks = [{ id: 'none', label: 'Original' }, ...(await listLooks())];
  const work = await ensureDir(path.join(dir, 'looks')); for (const f of await fsp.readdir(work)) await fsp.rm(path.join(work, f), { force: true });
  const font = timestampFont();
  const clipAt = (t) => C.tl.tracks.V1.find((v) => t * C.fps >= v.recIn && t * C.fps < v.recOut)?.clip || C.tl.tracks.V1[0].clip;
  let k = 0;
  for (const t of times) {   // one row per moment, the looks side by side
    for (const L of looks) {
      const s = L.id === 'none' ? { ...s0, look: 'none', intensity: 0, saturation: 1, contrast: 1, exposure: 0, temperature: 0, tint: 0, balance: 'off' } : { ...s0, look: L.id };
      const fn = await clipFn(s, bal[clipAt(t)]);
      await fsp.writeFile(path.join(work, 'l.cube'), toCube(buildLut(fn, 33), 33));
      await fsp.writeFile(path.join(work, 'label.txt'), L.label);
      const lab = font && t === times[0] ? `,drawtext=fontfile='${font}':expansion=none:textfile=label.txt:fontcolor=white:fontsize=22:box=1:boxcolor=black@0.7:boxborderw=6:x=8:y=8` : '';
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', t.toFixed(3), '-i', base, '-frames:v', '1', '-vf', `scale=270:-2:${CM},format=rgb24,lut3d=file=l.cube:interp=tetrahedral${lab}`, '-q:v', '3', `${String(++k).padStart(3, '0')}.jpg`], `look ${L.id}`, { cwd: work });
    }
  }
  const sheet = path.join(dir, 'looks.jpg');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-framerate', '1', '-i', path.join(work, '%03d.jpg'), '-vf', `tile=${looks.length}x${times.length}:padding=8:margin=8:color=white`, '-frames:v', '1', '-q:v', '3', sheet], 'look sheet');
  // a wide copy: looks side by side (one frame each) is easier to compare
  await writeFileAtomic(path.join(dir, 'looks.md'), [`# Looks: ${job}`, '', `Rows of \`grade/looks.jpg\`, top to bottom (3 moments of the cut each, balance applied):`, ...looks.map((l, i) => `${i + 1}. **${l.label}**${l.about ? ` — ${l.about}` : ''} (\`${l.id}\`)`), '', `Balance per clip: ${Object.entries(bal).map(([c, b]) => `${c} gains ${b.gains.join('/')} exposure ${b.exposure >= 0 ? '+' : ''}${b.exposure} stop`).join('; ')}`].join('\n') + '\n');
  return { job, sheet, looks: looks.map((l) => l.id), balance: bal, settings: path.join(dir, 'grade.json') };
}

// ---------- measure ----------
function hueOf(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx === mn) return 0; let h; if (mx === r) h = ((g - b) / (mx - mn)) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4; return ((h * 60) + 360) % 360; }
async function measure(file, times, faces) {
  let n = 0, L = 0, Sa = 0, Wm = 0, clip = 0, crush = 0; const skin = [];
  for (const t of times) {
    const w = 135, px = await grabRaw(file, t, w), h = px.length / 3 / w;
    for (let i = 0; i < px.length; i += 3) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      L += 0.2126 * r + 0.7152 * g + 0.0722 * b; Sa += Math.max(r, g, b) - Math.min(r, g, b); Wm += r - b; n++;
      if (Math.max(r, g, b) >= 252) clip++; if (Math.max(r, g, b) <= 4) crush++;
    }
    const f = faces?.frames?.reduce((best, x) => (x.face && Math.abs(x.t - t) < Math.abs((best?.t ?? 1e9) - t) ? x : best), null);
    if (f?.face && Math.abs(f.t - t) < 0.6) {   // skin: the middle of the face box (cheeks, nose)
      const b0 = f.face; let R = 0, G = 0, B = 0, m = 0;
      for (let y = Math.floor((b0.y + b0.h * 0.35) * h); y < (b0.y + b0.h * 0.75) * h; y++) for (let x = Math.floor((b0.x + b0.w * 0.25) * w); x < (b0.x + b0.w * 0.75) * w; x++) { const o = (y * w + x) * 3; R += px[o]; G += px[o + 1]; B += px[o + 2]; m++; }
      if (m) skin.push([R / m, G / m, B / m]);
    }
  }
  const sk = skin.length ? skin.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]).map((x) => x / skin.length) : null;
  return { luma: +(L / n).toFixed(1), saturation: +(Sa / n).toFixed(1), warmth: +(Wm / n).toFixed(1), clipped: +((clip / n) * 100).toFixed(2), crushed: +((crush / n) * 100).toFixed(2), skinHue: sk ? +hueOf(...sk).toFixed(1) : null, skin: sk ? sk.map((x) => Math.round(x)) : null };
}

/** Vignette mask (PGM, white = untouched) for the output size; the Studio shader uses the same formula. */
async function vignetteMask(file, W, H, amount) {
  const head = Buffer.from(`P5\n${W} ${H}\n255\n`), px = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = Math.round(255 * vignetteAt((x + 0.5) / W, (y + 0.5) / H, amount, W / H));
  await fsp.writeFile(file, Buffer.concat([head, px]));
}

// ---------- apply ----------
export async function gradeApply(job, { noComposite = false } = {}) {
  const t0 = Date.now();
  const C = await loadJob(job);
  const dir = await ensureDir(path.join(C.pDir, 'grade'));
  let s = await gradeSettings(C.pDir);
  let matched = null;
  if (s.match) { matched = await solveMatch(C, await gradeSettingsRaw(C.pDir), (await readJSON(path.join(dir, 'balance.json'))) || (await balance(C))); s = await gradeSettings(C.pDir); log(`  match: target ${JSON.stringify(matched.target)} → exposure ${s.exposure}, saturation ${s.saturation}, temperature ${s.temperature} (got ${JSON.stringify(matched.got)})`); }
  if (s.look !== 'none' && !LOOKS[s.look] && !String(s.look).startsWith('file:')) throw new BeneficError(`Unknown look "${s.look}"`, `Use one of: ${(await listLooks()).map((l) => l.id).join(', ')}, none`);
  const balFile = path.join(dir, 'balance.json');
  const bal = (await readJSON(balFile)) || (await balance(C)); await writeJSON(balFile, bal);
  // one LUT per clip (balance differs); the first clip's is also the job's LUT for Resolve
  const lutDir = await ensureDir(path.join(dir, 'luts'));
  const clips = [...new Set(C.tl.tracks.V1.map((v) => v.clip))];
  const N = s.size || 33;
  for (const c of clips) await writeFileAtomic(path.join(lutDir, `${c}.cube`), toCube(buildLut(await clipFn(s, bal[c]), N), N, `Benefic ${job} ${c}`));
  await fsp.copyFile(path.join(lutDir, `${clips[0]}.cube`), path.join(dir, `${job}.cube`));
  const vig = +(s.vignette || 0);
  if (vig > 0) await vignetteMask(path.join(dir, 'vignette.pgm'), C.W, C.H, vig);

  // render: decode BT.709 → RGB → per-clip LUT (switched at its segments) → vignette → BT.709 again
  const base = baseVideo(C.pDir), out = path.join(C.pDir, 'conform', 'cut-graded.mp4'), tmp = out.replace(/\.mp4$/, '.part.mp4');
  const f = [`[0:v]scale=${CM},format=rgb24${clips.length > 1 ? `,split=${clips.length}${clips.map((_, i) => `[s${i}]`).join('')}` : '[s0]'}`];
  clips.forEach((c, i) => f.push(`[s${i}]lut3d=file=luts/${c}.cube:interp=trilinear[l${i}]`));
  let cur = '[l0]';
  for (let i = 1; i < clips.length; i++) {
    const segs = C.tl.tracks.V1.filter((v) => v.clip === clips[i]).map((v) => `between(t,${(v.recIn / C.fps).toFixed(4)},${(v.recOut / C.fps - 0.001).toFixed(4)})`).join('+');
    f.push(`${cur}[l${i}]overlay=0:0:enable='${segs}'[m${i}]`); cur = `[m${i}]`;
  }
  const inputs = ['-i', base];
  if (vig > 0) { inputs.push('-loop', '1', '-framerate', C.tl.fps, '-i', 'vignette.pgm'); f.push(`[1:v]format=gray,format=rgb24[vm]`, `${cur}[vm]blend=all_mode=multiply:shortest=1[vg]`); cur = '[vg]'; }
  const fin = finishSettings(s);   // M23: the finishing look, the same graph as the export's
  { const S = { f, inputs, cur, idx: inputs.filter((x) => x === '-i').length }; await finishRgb(S, fin, C.W, C.H, C.tl.fps, dir); cur = S.cur; }
  f.push(`${cur}scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p${finishYuv(fin, C.W)}[vout]`);
  log(`  grading (${s.look}, intensity ${s.intensity}, saturation ${s.saturation}${vig ? `, vignette ${vig}` : ''}${finishActive(fin) ? `, finish ${finishLabel(fin)}` : ''})…`);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs, '-filter_complex', f.join(';'), '-map', '[vout]', '-map', '0:a?', '-t', C.duration.toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'copy', '-movflags', '+faststart', tmp], 'grade render', { cwd: dir });
  await renameRetry(tmp, out);

  // measure before / after on the same moments
  const faces = await readJSON(path.join(C.pDir, 'analysis', 'faces.json'));
  const times = Array.from({ length: 10 }, (_, i) => ((i + 0.5) / 10) * C.duration);
  const before = await measure(base, times, faces), after = await measure(out, times, faces);
  const warns = [];
  if (after.clipped - before.clipped > 0.5) warns.push(`highlights clipped went from ${before.clipped}% to ${after.clipped}% of the picture`);
  if (after.crushed - before.crushed > 1) warns.push(`crushed blacks went from ${before.crushed}% to ${after.crushed}%`);
  if (s.look !== 'mono' && after.skinHue != null && before.skinHue != null) {
    const dh = Math.abs(((after.skinHue - before.skinHue + 540) % 360) - 180);
    if (dh > 10) warns.push(`skin hue moved ${dh.toFixed(0)}° (${before.skinHue}° → ${after.skinHue}°)`);
    if (after.skinHue > 50 && after.skinHue < 330) warns.push(`skin hue ${after.skinHue}° is outside the natural skin range (about 5–45°)`);
  }
  const finM = finishActive(fin) ? await measureFinish(base, out, times.slice(2, 6)) : null;
  let pass = !warns.length;
  const md = [`# Grade: ${job}`, '', `**${pass ? 'PASS' : 'NEEDS A LOOK'}** · look **${s.look}** · intensity ${s.intensity} · saturation ${s.saturation} · contrast ${s.contrast} · exposure ${s.exposure} · temperature ${s.temperature} · tint ${s.tint} · balance ${s.balance} · vignette ${vig}`, '',
    matched ? `Matched to the style preset's reference: target ${JSON.stringify(matched.target)}, footage before ${JSON.stringify(matched.before)} → graded ${JSON.stringify(matched.got)} (exposure ${s.exposure}, saturation ${s.saturation}, temperature ${s.temperature}).${matched.notes.length ? ' ' + matched.notes.join('; ') + '.' : ''}` : null, matched ? '' : null,
    ...warns.map((w) => `CHECK ${w}`), warns.length ? '' : null,
    '| Measured (10 frames) | Before | After |', '|---|---|---|',
    `| Mean brightness (0-255) | ${before.luma} | ${after.luma} |`, `| Mean saturation | ${before.saturation} | ${after.saturation} |`, `| Warmth (mean R-B) | ${before.warmth} | ${after.warmth} |`,
    `| Clipped highlights | ${before.clipped}% | ${after.clipped}% |`, `| Crushed blacks | ${before.crushed}% | ${after.crushed}% |`,
    `| Skin (face centre) RGB / hue | ${before.skin ? `${before.skin.join(', ')} / ${before.skinHue}°` : '-'} | ${after.skin ? `${after.skin.join(', ')} / ${after.skinHue}°` : '-'} |`, '',
    finM ? `Finish **${finishLabel(fin)}** measured (4 frames, 540 wide; before → after): fine detail ${finM.before.detail} → ${finM.after.detail} (grain), scan-line ripple ${finM.before.rowRipple} → ${finM.after.rowRipple}, red/blue edge offset ${finM.before.caShift} → ${finM.after.caShift} px (CA), mean brightness ${finM.before.luma} → ${finM.after.luma} (glow / halation / leak lift), edge-vs-centre change ${finM.edgeVsCentre}× (lens).` : null, finM ? '' : null,
    `Balance: ${Object.entries(bal).map(([c, b]) => `${c} gains ${b.gains.join('/')}, exposure ${b.exposure >= 0 ? '+' : ''}${b.exposure} stop`).join('; ')}${s.balance === 'off' ? ' (off)' : ''}.`,
    `Resolve: \`grade/${job}.cube\` (the same grade as a ${N}³ LUT; vignette not included).`, `Watch: \`conform/cut-graded.mp4\`.`].filter((x) => x != null);
  await writeFileAtomic(path.join(C.pDir, 'grade-report.md'), md.join('\n') + '\n');
  await writeJSON(path.join(dir, 'grade.applied.json'), { at: new Date().toISOString(), settings: s, balance: bal, before, after, pass, warns, finish: fin, finishMeasured: finM });
  // graphics go on top of the graded picture
  let composite = null;
  const gs = C.project.stages.graphics?.status;
  if (!noComposite && ['done', 'approved', 'stale'].includes(gs) && exists(path.join(C.pDir, 'gfx', 'spec.json'))) {
    log('  graphics: re-compositing on the graded picture…');
    const { gfxBuild } = await import('./gfx.mjs');
    const r = await gfxBuild(job).catch((e) => ({ error: e.message }));
    composite = r.composite || null;
    if (r.error) {   // BE1 low: this warning came after the report said PASS: the report and grade.applied.json now say so too
      warns.push(`graphics not re-composited: ${r.error}`); pass = false;
      md[2] = md[2].replace('**PASS**', '**NEEDS A LOOK**'); md.splice(3, 0, `CHECK graphics not re-composited: ${r.error}`);
      await writeFileAtomic(path.join(C.pDir, 'grade-report.md'), md.join('\n') + '\n');
      await writeJSON(path.join(dir, 'grade.applied.json'), { at: new Date().toISOString(), settings: s, balance: bal, before, after, pass, warns, finish: fin, finishMeasured: finM });
    }
  }
  if (!composite && !noComposite) { const { soundAfterPicture } = await import('./sound.mjs'); await soundAfterPicture(job).catch(() => null); }   // M9: no graphics on top: re-mux the mix on the graded picture
  const project = await loadProject(job);
  project.stages.color = { status: 'done', at: new Date().toISOString(), note: `${s.look} ${s.intensity}; ${pass ? 'measured OK' : warns.length + ' check(s)'}; awaiting approval` };
  staleAfter(project, ['export'], 'the colour changed after the export: export again');
  await saveProject(project);
  log(`${pass ? '✔' : '⚠'} Grade ${pass ? 'PASS' : 'NEEDS A LOOK'} in ${((Date.now() - t0) / 1000).toFixed(1)} s → grade-report.md`);
  return { job, pass, warnings: warns, look: s.look, finish: fin, finishMeasured: finM, before, after, graded: out, composite, lut: path.join(dir, `${job}.cube`), report: path.join(C.pDir, 'grade-report.md') };
}
void fmtTime;
