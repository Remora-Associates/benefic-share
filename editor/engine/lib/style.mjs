// M12 style sampling: a reference video → measured numbers → a DRAFT preset, then Claude (and analyst subagents) look at
// the sheets and finish it, then the preset drives an edit and `--compare` measures the edit against the reference.
//   benefic style <name> --from <url|file> [--from …] [--section 0-60] [--label "…"] [--no-transcript]
//   benefic style <name> --compare <job>        same measures on the job's finished video + a side-by-side sheet
// Measures (each the same function on both sides, so the comparison is fair):
//   pacing   shots (frame-difference cuts at the native rate), cuts/min, median shot, words/min, pauses
//   captions where burnt-in text sits (bright, edgy rows), its height → size, outline/box (dark next to the glyphs),
//            how often it changes (→ words per caption), white vs yellow
//   colour   mean luma / saturation (max-min) / warmth (R-B) / contrast (p95-p5), clipped/crushed: the grade's own scale
//   sound    loudness, speech vs the gaps between words (→ music bed under the voice), onsets outside speech (→ SFX/min)
// Writes presets/<name>/reference/ (the video, wav, transcript, measure.json, sheets) and drafts preset.json, design.json,
// grade.json (a "match" target, solved per job by benefic grade), sound.json, beatmap.json, STYLE.md, analysts/*.md.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FFMPEG, BeneficError, log, run, runOk, ensureDir, readJSON, writeJSON, writeFileAtomic, exists, slug } from './util.mjs';
import { probe } from './probe.mjs';
import { whisperx } from './stt.mjs';
import { loudness } from './polish.mjs';
import { timestampFont } from './visuals.mjs';
import { newAcc, addPx, result } from './colourstats.mjs';
import { PRESET_DIR, presetCheck } from './preset.mjs';
import { projectDir, loadProject } from './project.mjs';

import { download, isUrl, parseSection } from './fetch.mjs';
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
const pct = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; };
const r = (x, d = 2) => (x == null || !isFinite(x) ? null : +x.toFixed(d));

// ---------- getting the reference ----------
async function fetchRef(src, dir, i, section) {
  const base = path.join(dir, `ref-${i}`);
  if (isUrl(src)) {   // the same downloader as benefic fetch (M14): edit-friendly H.264 up to 1920 px tall
    const d = await download(src, { section: parseSection(section), maxHeight: 1920 });
    try {
      await fsp.rm(`${base}.mp4`, { force: true }); await fsp.rename(d.file, `${base}.mp4`);
    } finally { await fsp.rm(d.dir, { recursive: true, force: true }); }
    const keep = { url: src, title: d.info.title || null, uploader: d.info.uploader || d.info.channel || null, duration: d.info.duration || null, section: section || null };
    await writeJSON(`${base}.json`, keep);
    return { ...keep, file: `${base}.mp4` };
  }
  if (!exists(src)) throw new BeneficError(`Reference not found: ${src}`, 'Give a URL or the path of a video file (quote paths with spaces)');
  const out = `${base}${path.extname(src).toLowerCase() || '.mp4'}`;
  // audit 2026-12-03 (hard rule 1): ref-N may be a HARD LINK to the source (an inbox original) from an earlier run. Writing onto it
  // (ffmpeg -y, copyFile) would rewrite the source's data, so always unlink it first: removing a link never touches the original.
  if (path.resolve(out).toLowerCase() === path.resolve(src).toLowerCase()) throw new BeneficError('The reference is already the style\'s own copy', 'Give the original file, not presets/<style>/reference/ref-N');
  await fsp.rm(out, { force: true });
  if (section) {
    const sc = parseSection(section), a = sc.from, b = sc.to;   // BE1 low: "1:02-1:10" was Number("1:02") = NaN; same parser as fetch
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', String(a), ...(b != null ? ['-to', String(b)] : []), '-i', src, '-c', 'copy', out], 'cut the reference section');
  } else { try { await fsp.link(src, out); } catch { await fsp.copyFile(src, out); } }
  const keep = { file: src, title: path.basename(src), section: section || null };
  await writeJSON(`${base}.json`, keep);
  return { ...keep, file: out };
}

// ---------- measuring (shared by the reference and the edit) ----------
async function decode(file, vf, pixFmt, bytesPer) {
  const chunks = []; let total = 0;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-an', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', pixFmt, '-'], 'decode frames', { stdoutStream: (d) => { chunks.push(d); total += d.length; } });
  const b = Buffer.concat(chunks, total); const n = Math.floor(b.length / bytesPer);
  return Array.from({ length: n }, (_, i) => b.subarray(i * bytesPer, (i + 1) * bytesPer));
}

/** Hard cuts: frame-difference peaks at the native rate (48 px wide grey), 3× the local median and above an absolute floor. */
async function shots(file, fps, W, H) {
  const w = 48, h = Math.max(2, Math.round((48 * H) / W / 2) * 2);
  const fr = await decode(file, `scale=${w}:${h}:flags=area,format=gray`, 'gray', w * h);
  const d = [0];
  for (let i = 1; i < fr.length; i++) { let s = 0; const a = fr[i], b = fr[i - 1]; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]); d.push(s / a.length); }
  const cuts = [];
  for (let i = 1; i < d.length; i++) {
    const win = d.slice(Math.max(1, i - 8), i).concat(d.slice(i + 1, i + 9));
    const m = median(win) || 0;
    if (d[i] > 14 && d[i] > 3 * m + 4 && d[i] >= d[i - 1] && d[i] >= (d[i + 1] ?? 0) && (!cuts.length || i - cuts.at(-1) > fps * 0.25)) cuts.push(i);
  }
  return cuts.map((i) => +(i / fps).toFixed(3));
}

/** M14: ffmpeg's own scene-change detector (scdet) as a second opinion on the cuts. Returns cut times (s). */
export async function scdetCuts(file, threshold = 10) {
  const res = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-an', '-vf', `scale=160:-2,scdet=t=${threshold}`, '-f', 'null', '-']);
  return [...(res.stderr || '').matchAll(/lavfi\.scd\.time:\s*([\d.]+)/g)].map((m) => +Number(m[1]).toFixed(3));
}
/** Share of `a` cuts that have a `b` cut within ±tol seconds. */
const agreeShare = (a, b, tol) => (a.length ? a.filter((t) => b.some((u) => Math.abs(u - t) <= tol)).length / a.length : null);

/** Bright glyph-edge pixels of one RGB frame (1 white, 2 yellow) + its luma. */
function textMap(px, w, h) {
  const L = new Float32Array(w * h), T = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < w * h; i += 3, j++) L[j] = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  for (let y = 0; y < h; y++) for (let x = 2; x < w - 2; x++) {
    const j = y * w + x, i = j * 3, R = px[i], G = px[i + 1], B = px[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    const white = mn > 205 && mx - mn < 45, yellow = R > 200 && G > 165 && B < 120;
    if (!(white || yellow)) continue;
    if (L[j] - L[j - 2] > 55 || L[j] - L[j + 2] > 55) T[j] = white ? 1 : 2;
  }
  return { T, L };
}
/** The main caption band of a frame from its (persistence-filtered) glyph map, or null. */
function textBand({ T, L }, w, h) {
  const row = new Float32Array(h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) if (T[y * w + x]) s++; row[y] = s; }
  const sm = row.map((v, y) => (row[y - 1] || 0) / 4 + v / 2 + (row[y + 1] || 0) / 4);
  const thr = Math.max(4, w * 0.025), bands = [];
  for (let y = Math.round(h * 0.06); y < Math.round(h * 0.94); y++) {
    if (sm[y] < thr) continue;
    let e = y; while (e + 1 < h && (sm[e + 1] >= thr || (sm[e + 2] >= thr && e + 2 < h))) e++;
    let score = 0; for (let k = y; k <= e; k++) score += sm[k];
    bands.push({ y0: y, y1: e, score }); y = e;
  }
  const ok = bands.filter((b) => b.y1 - b.y0 + 1 >= h * 0.008 && b.y1 - b.y0 + 1 <= h * 0.2);
  if (!ok.length) return null;
  const b = ok.sort((a, c) => c.score - a.score)[0];
  let x0 = w, x1 = 0, n = 0, dark = 0, yel = 0, bgL = 0, bgN = 0;
  for (let y = b.y0; y <= b.y1; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x; if (!T[j]) { bgL += L[j]; bgN++; continue; }
    n++; if (T[j] === 2) yel++; x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    // an outline is a thin dark ring: dark 2-3 px out, brighter again further out (a dark background is dark both near and far)
    let dk = false;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const near = [x + dx * 3, y + dy * 2], far = [x + dx * 9, y + dy * 6];
      if (far[0] < 0 || far[0] >= w || far[1] < 0 || far[1] >= h) continue;
      const ln = L[near[1] * w + near[0]], lf = L[far[1] * w + far[0]];
      if (ln < 55 && lf > ln + 45) dk = true;
    }
    if (dk) dark++;
  }
  if (n < thr * 2) return null;
  return { cy: (b.y0 + b.y1 + 1) / 2 / h, hgt: (b.y1 - b.y0 + 1) / h, x0: x0 / w, x1: (x1 + 1) / w, dark: bgN && bgL / bgN > 100 ? dark / n : null, yellow: yel / n, score: b.score, n };   // dark null: the background behind the text is dark, an outline cannot be told from it
}

/** Colour numbers on the grade's scale + caption bands, 2 frames a second at 270 px wide. */
export async function pictureStats(file, W, H) {
  const w = 270, h = Math.round((w * H) / W / 2) * 2, fps = 2;
  const fr = await decode(file, `fps=${fps},scale=${w}:${h}:flags=area:in_color_matrix=bt709:in_range=tv,format=rgb24`, 'rgb24', w * h * 3);
  const per = [], acc = newAcc(), maps = [];
  for (const px of fr) {
    const lum = [];
    for (let i = 0; i < px.length; i += 12) { const R = px[i], G = px[i + 1], B = px[i + 2]; addPx(acc, R, G, B); lum.push(0.2126 * R + 0.7152 * G + 0.0722 * B); }   // every 4th pixel
    per.push({ contrast: pct(lum, 0.95) - pct(lum, 0.05) }); maps.push(textMap(px, w, h));
  }
  // captions change every second or two; wallpaper, logos and printed text stay put. A glyph pixel that is lit in the same
  // place in more than 60 % of the frames within ±3 s is background, not a caption: drop it before looking for bands.
  const R = 6, cnt = new Uint16Array(w * h);
  const add = (k, d) => { const T = maps[k]?.T; if (T) for (let j = 0; j < T.length; j++) if (T[j]) cnt[j] += d; };
  for (let k = 0; k <= Math.min(R, maps.length - 1); k++) add(k, 1);
  for (let k = 0; k < maps.length; k++) {
    if (k > 0 && k + R < maps.length) add(k + R, 1);
    if (k - R - 1 >= 0) add(k - R - 1, -1);
    const win = Math.min(maps.length - 1, k + R) - Math.max(0, k - R) + 1, lim = Math.max(2, Math.floor(win * 0.6));
    const T = maps[k].T, F = new Uint8Array(T.length);
    for (let j = 0; j < T.length; j++) if (T[j] && cnt[j] <= lim) F[j] = T[j];
    per[k].band = textBand({ T: F, L: maps[k].L }, w, h);
  }
  // caption changes: the band moved, or its pixels changed a lot
  // a phrase starts when text appears, jumps, or shrinks (cleared and refilled); text that only grows = words popping in
  let changes = 0, starts = 0;
  for (let k = 1; k < fr.length; k++) {
    const a = per[k].band, b = per[k - 1].band;
    if (!a && !b) continue;
    if (a && (!b || Math.abs(a.cy - b.cy) > 0.04 || a.n < 0.6 * b.n)) starts++;
    if (!a || !b || Math.abs(a.cy - b.cy) > 0.02) { changes++; continue; }
    const y0 = Math.floor(Math.min(a.cy - a.hgt / 2, b.cy - b.hgt / 2) * h), y1 = Math.ceil(Math.max(a.cy + a.hgt / 2, b.cy + b.hgt / 2) * h);
    let s = 0, m = 0; for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 3; s += Math.abs(fr[k][i] - fr[k - 1][i]); m++; }
    if (m && s / m > 18) changes++;
  }
  const bands = per.map((p) => p.band).filter(Boolean);
  const mean = (k) => per.reduce((s, p) => s + p[k], 0) / Math.max(1, per.length);
  const short = Math.min(W, H);
  return {
    frames: per.length, fps,
    colour: { ...result(acc), contrast: r(mean('contrast'), 1) },
    captions: bands.length < per.length * 0.15 ? { coverage: r(bands.length / Math.max(1, per.length)), found: false } : {
      found: true, coverage: r(bands.length / per.length),
      y: r(median(bands.map((b) => b.cy)), 3), yLow: r(pct(bands.map((b) => b.cy), 0.1), 3), yHigh: r(pct(bands.map((b) => b.cy), 0.9), 3),
      // band height (one line, glyph top to bottom incl. descenders) → font size at 1080 on the short side
      sizePx: Math.round((median(bands.map((b) => b.hgt)) * (H / short) * 1080) / 0.9),
      width: r(median(bands.map((b) => b.x1 - b.x0)), 2), outline: bands.filter((b) => b.dark != null).length >= bands.length * 0.2 ? r(median(bands.filter((b) => b.dark != null).map((b) => b.dark)), 2) : null, yellow: r(median(bands.map((b) => b.yellow)), 2),
      changesPerMin: null, _changes: changes, _starts: starts,
    },
  };
}

/** Speech vs gaps (music bed), onsets outside speech (SFX), loudness. words: [{start,end}] on the file's clock. */
async function soundStats(file, words, wavOut) {
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wavOut], 'extract audio');
  const buf = await fsp.readFile(wavOut);
  let off = 12; while (off < buf.length - 8 && buf.toString('ascii', off, off + 4) !== 'data') off += 8 + buf.readUInt32LE(off + 4);
  const pcm = new Int16Array(buf.buffer, buf.byteOffset + off + 8, Math.floor((buf.length - off - 8) / 2));
  const fr = 320, n = Math.floor(pcm.length / fr), db = new Float32Array(n), dbH = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0, sh = 0;
    for (let i = k * fr; i < (k + 1) * fr; i++) { const x = pcm[i] / 32768, hp = x - 0.97 * (i ? pcm[i - 1] / 32768 : 0); s += x * x; sh += hp * hp; }
    db[k] = 10 * Math.log10(s / fr + 1e-10); dbH[k] = 10 * Math.log10(sh / fr + 1e-10);   // dbH: pre-emphasised (above ~250 Hz): room rumble and AC hum drop out, music does not
  }
  const inWord = new Uint8Array(n);
  for (const w of words || []) for (let k = Math.max(0, Math.floor((w.start - 0.03) * 50)); k < Math.min(n, Math.ceil((w.end + 0.03) * 50)); k++) inWord[k] = 1;
  const sp = [], gap = [], spH = [], gapH = [], gapAt = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (inWord[k]) { sp.push(db[k]); spH.push(dbH[k]); continue; }
    let near = false; for (let d = -4; d <= 4; d++) if (inWord[k + d]) near = true;   // 80 ms margin
    if (!near) { gap.push(db[k]); gapH.push(dbH[k]); gapAt[k] = 1; }
  }
  const enough = (words || []).length > 0 && gap.length >= 150;   // no transcript = no idea where the pauses are   // 3 s of pauses at least, or the bed and SFX are not measurable (say unsure)
  const speech = pct(sp, 0.7), bed = enough ? median(gap) : null, under = enough ? pct(spH, 0.7) - median(gapH) : null;
  // onsets outside speech: a 9 dB jump over the last 100 ms, loud enough to be heard under a voice
  let sfx = 0, last = -99;
  for (let k = 5; k < n && enough; k++) {
    if (!gapAt[k]) continue;
    const prev = Math.max(db[k - 5], db[k - 4], db[k - 3]);
    if (db[k] - prev > 9 && speech != null && db[k] > speech - 18 && k - last > 15) { sfx++; last = k; }
  }
  const L = await loudness(file).catch(() => ({}));
  const mins = n / 50 / 60;
  return { lufs: L.lufs ?? null, truePeak: L.truePeak ?? null, speechDb: r(speech, 1), gapDb: r(bed, 1), bedUnderDb: r(under, 1),
    music: enough ? under < 26 && median(gapH) > -60 : null,   // null = unsure (too few pauses to hear a bed)
    sfxPerMin: enough ? r(sfx / Math.max(0.1, mins), 1) : null, gapSeconds: r(gap.length / 50, 1), measurable: enough };
}

export async function measureVideo(file, { words = null, wavOut, cutsFrom = null } = {}) {
  const p = await probe(file);
  if (!p.ok || !p.video) throw new BeneficError(`Not a readable video: ${file}`, p.error || 'Check the file');
  const W = p.video.width, H = p.video.height, fps = p.video.fps?.value || 30, dur = p.duration;
  log('  shots…'); const cuts = cutsFrom || (await shots(file, fps, W, H));
  const sc = await scdetCuts(file).catch(() => null);   // cross-check (M14)
  log('  picture + captions…'); const pic = await pictureStats(file, W, H);
  log('  sound…'); const snd = await soundStats(file, words, wavOut);
  const mins = dur / 60;
  const spoken = (words || []).length;
  const span = spoken ? words.at(-1).end - words[0].start : 0;
  let pauses = 0; for (let i = 1; i < spoken; i++) if (words[i].start - words[i - 1].end > 0.35) pauses++;
  const shotLens = [0, ...cuts, dur].map((t, i, a) => (i ? t - a[i - 1] : null)).filter((x) => x != null && x > 0);
  if (pic.captions.found) {
    const ch = pic.captions._changes, st = pic.captions._starts; delete pic.captions._changes; delete pic.captions._starts;
    pic.captions.changesPerMin = r(ch / Math.max(0.1, mins), 1);
    pic.captions.phrasesPerMin = r(st / Math.max(0.1, mins), 1);
    pic.captions.wordsPerCaption = spoken && st ? r(spoken / st, 1) : null;
    pic.captions.builds = ch > st * 1.6;   // most changes add to the text on screen: words appear as spoken
  }
  return {
    file: path.basename(file), format: H > W ? '9:16' : '16:9', width: W, height: H, fps: r(fps, 3), duration: r(dur, 2),
    pacing: { cuts: cuts.length, cutsPerMin: r(cuts.length / Math.max(0.1, mins), 1), medianShot: r(median(shotLens), 2), words: spoken, wpm: span > 5 ? Math.round(spoken / (span / 60)) : null, pausesPerMin: span > 5 ? r(pauses / (span / 60), 1) : null, speechShare: r(span / Math.max(1, dur)), ...(sc ? { scdet: { cuts: sc.length, agree: r(agreeShare(cuts, sc, 2.5 / fps), 2) } } : {}) },
    captions: pic.captions, colour: pic.colour, sound: snd, cutTimes: cuts,
  };
}

// ---------- sheets ----------
async function sheets(file, dir, dur, tag) {
  const font = timestampFont();
  const ts = font ? `,drawtext=fontfile='${font}':text='%{pts\\:hms}':x=4:y=4:fontsize=16:fontcolor=yellow:box=1:boxcolor=black@0.65:boxborderw=3` : '';
  const every = Math.max(1, Math.ceil(dur / 30));
  const all = path.join(dir, `${tag}-sheet.jpg`), hook = path.join(dir, `${tag}-hook.jpg`);
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file, '-vf', `fps=1/${every},scale=216:-2${ts},tile=6x5:padding=6:margin=6:color=white`, '-frames:v', '1', '-q:v', '3', all], 'contact sheet');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-t', '6', '-i', file, '-vf', `fps=5,scale=216:-2${ts},tile=6x5:padding=6:margin=6:color=white`, '-frames:v', '1', '-q:v', '3', hook], 'hook sheet');
  const spec = path.join(dir, `${tag}-spectrum.png`);   // for the audio analyst: steady horizontal lines = music, bright vertical ticks in pauses = SFX
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', file, '-lavfi', '[0:a]showspectrumpic=s=1200x420:legend=1:scale=log:fscale=log', spec], 'spectrogram').catch(() => null);
  return { sheet: all, hook, every, spectrum: spec };
}

// ---------- the draft preset ----------
const ANALYSTS = {
  captions: 'Caption look: font family/weight/case, size, position, words per caption, how words appear (pop per word / whole phrase / one word / karaoke), emphasis (colour, serif italic, bigger), outline/shadow/box, colours. Map to design.json "captions" (look, size, maxWords, maxChars, case, weight, stroke, shadow, box, position/y, color/nowColor/emphColor, emphStyle, emphScale) and design.json colors/fonts.',
  type: 'Typography beyond captions: hook/title text, graphic text, fonts (closest available in assets/fonts or a free font to add), weights, tracking. Map to design.json fonts/fontFiles and note fonts to install.',
  layout: 'Framing and layout: talking head size/position, split screens, full-screen graphics, B-roll share, safe areas, where graphics sit. Map to beatmap.json (maxGraphicShare, maxGraphicsPerMin, minCleanGap, maxBareStretch) and to notes on layouts the engine lacks.',
  motion: 'Motion: zoom punch-ins, transitions, how graphics/captions animate in and out, camera moves, speed. Map to caption look + note anything the engine cannot do yet (effect-by-effect recreation list).',
  colour: 'Colour and finish: grade feel, warmth, saturation, contrast, grain, vignette, glow. Check the measured numbers against the frames. Map to grade.json (look, intensity, contrast, vignette, match target).',
  audio: 'Sound: music (present? genre/energy, level under the voice), SFX (how many, which kinds: whoosh/pop/click/impact...), loudness. Map to sound.json (music.enabled, music.underLu, sfx.enabled, sfx.maxPerMin, sfx.levelDb, landing roles).',
  pacing: 'Pacing and structure: cuts per minute, shot length, hook in the first 2 s, how tight pauses are, length. Map to beatmap.json limits and note cut-tightness for the cut stage.',
};

function draft(name, M, refs, label) {
  const c = M.captions, col = M.colour, s = M.sound, fmt = M.format;
  const caps = c.found ? {
    on: true, look: c.builds ? 'pop' : 'clean', size: { [fmt]: Math.max(28, Math.min(140, c.sizePx)) },
    maxWords: c.wordsPerCaption ? Math.max(1, Math.min(8, Math.round(c.wordsPerCaption))) : 0,
    position: 'auto', y: c.y, stroke: c.outline > 0.35 ? 8 : 0, shadow: c.outline > 0.35 ? 0 : 14,   // outline null (dark backgrounds): no outline, the analyst checks
    color: 'ink', emphColor: c.yellow > 0.25 ? 'accent2' : 'ink', nowColor: c.yellow > 0.25 ? 'accent2' : 'ink', maxLines: c.wordsPerCaption > 4 ? 3 : 2,
    _measured: `y ${c.y} (10-90%: ${c.yLow}-${c.yHigh}), size ~${c.sizePx}px, ${c.coverage * 100}% of frames, ${c.changesPerMin}/min changes, ~${c.wordsPerCaption} words each, outline ${c.outline}, yellow ${c.yellow}`,
  } : { on: false, _measured: `no burnt-in captions found (${Math.round(c.coverage * 100)}% of frames had text)` };
  const design = { _about: `${name}: drafted from the reference by benefic style; finish by looking (analysts/*.md). Only what differs from presets/default/design.json.`, captions: caps };
  if (c.found) design.css = { shadow: 'rgba(0,0,0,0.55)' };
  const grade = { _about: `${name}: "match" = the reference's measured picture numbers; benefic grade solves exposure/saturation/temperature per job to hit them.`, look: 'clean', intensity: 0.5,
    match: { satRatio: col.satRatio, ...(col.neutralWarmth != null ? { neutralWarmth: col.neutralWarmth } : {}), luma: col.luma }, vignette: 0, _measured: col };
  const sound = { _about: `${name}: from the reference's sound (speech vs the gaps between words, onsets outside speech).`,
    ...(s.sfxPerMin != null ? { sfx: { enabled: s.sfxPerMin >= 1.5, maxPerMin: Math.max(2, Math.min(40, Math.round(s.sfxPerMin * 1.2))) } } : {}),
    ...(s.music != null ? { music: { enabled: s.music, ...(s.music && s.bedUnderDb ? { underLu: Math.max(10, Math.min(32, s.bedUnderDb)) } : {}) } } : {}),
    _unsure: s.measurable ? [] : [`only ${s.gapSeconds} s of pauses: music and SFX cannot be measured; the audio analyst decides (listen or look at a spectrogram)`],
    _measured: s };
  const beatmap = { _about: `${name}: graphics density cannot be measured automatically; set by the layout analyst after looking.`, _measured: M.pacing };
  const preset = { name, label: label || name, extends: 'default', format: fmt, status: 'draft', about: `Drafted ${new Date().toISOString().slice(0, 10)} from ${refs.map((x) => x.title || x.url || x.file).join(', ')}`,
    source: { kind: 'reference', refs: refs.map(({ file, ...x }) => ({ ...x, local: path.basename(file) })) }, notReproduced: [] };
  return { preset, design, grade, sound, beatmap };
}

function styleMd(name, M, refs, label) {
  const c = M.captions, col = M.colour, s = M.sound, p = M.pacing;
  return [`# ${label || name}`, '', `**Status: draft** (measured, not yet looked at). Reference: ${refs.map((x) => x.url || x.title).join(', ')}`, '',
    '## In words', '_Fill after looking at `reference/*-sheet.jpg` and `reference/*-hook.jpg` (the analysts write this)._', '',
    '## Measured', '| | |', '|---|---|',
    `| Format | ${M.format}, ${M.width}×${M.height}, ${M.fps} fps, ${M.duration} s |`,
    `| Pacing | ${p.cuts} cuts (${p.cutsPerMin}/min, median shot ${p.medianShot} s)${p.scdet ? ` [ffmpeg scdet: ${p.scdet.cuts}, ${Math.round((p.scdet.agree ?? 0) * 100)} % of ours confirmed]` : ''}, ${p.wpm ?? '-'} words/min, ${p.pausesPerMin ?? '-'} pauses/min |`,
    `| Captions | ${c.found ? `centre at ${Math.round(c.y * 100)}% of the height (10-90%: ${Math.round(c.yLow * 100)}-${Math.round(c.yHigh * 100)}%), ~${c.sizePx}px, on ${Math.round(c.coverage * 100)}% of frames, ${c.changesPerMin} changes/min (~${c.wordsPerCaption} words per phrase, ${c.builds ? 'words appear as spoken' : 'whole phrases'}), outline/box ${c.outline}, yellow ${c.yellow}` : 'none burnt in'} |`,
    `| Colour | luma ${col.luma}, saturation ${col.saturation} (${col.satRatio} of the brightness), white balance ${col.neutralWarmth ?? '-'}% warm, contrast ${col.contrast}, clipped ${col.clipped}%, crushed ${col.crushed}% |`,
    `| Sound | ${s.lufs} LUFS, music ${s.music == null ? `unsure (only ${s.gapSeconds} s of pauses)` : s.music ? `yes, ~${s.bedUnderDb} dB under the voice` : 'not detected'}, SFX ${s.sfxPerMin == null ? 'unsure' : `~${s.sfxPerMin}/min (onsets in pauses)`} |`, '',
    '## Not reproduced yet', '_Effects the engine cannot do (list them; each one is an effect-by-effect recreation task)._', ''].join('\n');
}

export async function styleSample(name, { from = [], section = null, label = null, transcript = true, model = 'large-v3' } = {}) {
  const t0 = Date.now();
  name = slug(name); if (!name || name === 'default') throw new BeneficError('Give the style a name (not "default")', 'benefic style warm-ugc --from <url|file>');
  if (!from.length) throw new BeneficError('No reference given', `benefic style ${name} --from <url|file|folder>  (repeat --from for several)`);
  const SS = await import('./stylestudy.mjs');
  from = await SS.expandFrom(from);   // M43: a folder = its reels
  if (!from.length) throw new BeneficError('No videos in that folder', 'Put the reels (mp4/mov/webm) in the folder, or give files / URLs.');
  const dir = await ensureDir(path.join(PRESET_DIR, name)), refDir = await ensureDir(path.join(dir, 'reference'));
  log(`▶ Style "${name}" from ${from.length} reference(s)`);
  const refs = [], measures = [], opens = [];
  for (let i = 0; i < from.length; i++) {
    const ref = await fetchRef(from[i], refDir, i + 1, section); refs.push(ref);
    const wav = path.join(refDir, `ref-${i + 1}.wav`);
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', ref.file, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], 'extract audio');
    let words = null;
    if (transcript) {
      const trFile = path.join(refDir, `ref-${i + 1}.transcript.json`), prev = await readJSON(trFile);
      const same = prev && prev.source === ref.file && prev.size === fs.statSync(ref.file).size;
      if (!same) log('  transcribing (WhisperX)…'); else log('  transcript: reused');
      const tr = same ? prev : await whisperx(wav, trFile, { model, language: null, prompt: '', device: 'auto', batch: 8, verbatim: false });
      if (!same) await writeJSON(trFile, { ...tr, source: ref.file, size: fs.statSync(ref.file).size });
      words = (tr.words || []).filter((w) => w.start != null && w.end != null);
    }
    log(`  measuring ref-${i + 1}…`);
    const M = await measureVideo(ref.file, { words, wavOut: wav });
    const sh = await sheets(ref.file, refDir, M.duration, `ref-${i + 1}`);
    const rel = (x) => path.relative(dir, x).split(path.sep).join('/');
    M.sheets = { sheet: rel(sh.sheet), hook: rel(sh.hook), spectrum: rel(sh.spectrum), every: sh.every };
    measures.push(M);
    if (from.length > 1) { log(`  first 3 s of ref-${i + 1}…`); opens.push(await SS.openingStats(ref.file, M, words, pictureStats)); }
  }
  // M43: several reels: majority, exceptions, the first 3 s, the 3 distinct things (from each reel's own numbers)
  const names = refs.map((x, i) => `ref-${i + 1} ${String(x.title || path.basename(x.file)).slice(0, 40)}`);
  const study = measures.length > 1 ? SS.studyMany(measures, opens, names, await SS.usualValues(PRESET_DIR, name)) : null;
  // several references: the median of each number (on a copy: each reel keeps its own numbers in measure.json)
  const M = measures.length > 1 ? structuredClone(measures[0]) : measures[0];
  if (measures.length > 1) {
    const med = (f) => median(measures.map(f).filter((x) => x != null));
    M.colour = Object.fromEntries(Object.keys(M.colour).map((k) => [k, r(med((m) => m.colour[k]), 1)]));
    M.pacing.cutsPerMin = r(med((m) => m.pacing.cutsPerMin), 1); M.pacing.wpm = med((m) => m.pacing.wpm);
    if (measures.every((m) => m.captions.found)) for (const k of ['y', 'sizePx', 'outline', 'yellow', 'wordsPerCaption', 'changesPerMin']) M.captions[k] = med((m) => m.captions[k]);
    M.sound.sfxPerMin = r(med((m) => m.sound.sfxPerMin), 1); M.sound.bedUnderDb = r(med((m) => m.sound.bedUnderDb), 1); M.sound.music = measures.filter((m) => m.sound.music).length * 2 >= measures.length;
  }
  await writeJSON(path.join(refDir, 'measure.json'), { at: new Date().toISOString(), refs: refs.map(({ file, ...x }) => ({ ...x, local: path.basename(file) })), combined: M, each: measures });
  const D = draft(name, M, refs, label);
  const write = async (f, obj) => { const p = path.join(dir, f); if (exists(p) && (await readJSON(p))?._locked) { log(`  kept ${f} (locked)`); return; } await writeJSON(p, obj); };
  await write('preset.json', D.preset); await write('design.json', D.design); await write('grade.json', D.grade); await write('sound.json', D.sound); await write('beatmap.json', D.beatmap);
  if (!exists(path.join(dir, 'STYLE.md'))) await writeFileAtomic(path.join(dir, 'STYLE.md'), styleMd(name, M, refs, label) + '\n');
  let rules = null;
  if (study) { await writeJSON(path.join(refDir, 'study.json'), { at: new Date().toISOString(), names, opens, ...study }); rules = await SS.writeStudyMd(path.join(dir, 'STYLE.md'), study, names); }
  // the measured method: one brief per analyst (Claude runs them as subagents, then merges and verifies)
  const aDir = await ensureDir(path.join(dir, 'analysts'));
  for (const [k, what] of Object.entries(ANALYSTS)) {
    await writeFileAtomic(path.join(aDir, `${k}.md`), [`# Analyst: ${k} (style "${name}")`, '', what, '', 'Look at (Read each image):', ...measures.flatMap((m) => [`- presets/${name}/${m.sheets.sheet} (1 frame every ${m.sheets.every} s, timestamps)`, `- presets/${name}/${m.sheets.hook} (first 6 s at 5 fps)`, ...(k === 'audio' ? [`- presets/${name}/${m.sheets.spectrum} (spectrogram: steady horizontal lines = music; bright ticks in pauses = SFX)`] : [])]),
      `- presets/${name}/reference/measure.json (the measured numbers; trust them over impressions, but say when the frames disagree)`, `- the current draft: presets/${name}/*.json`, '',
      'Answer as JSON: {"findings": ["…what you see, with timestamps…"], "set": {"<file>.json": {<keys to set>}}, "cannot": ["effects the engine cannot do yet"], "confidence": "high|medium|low"}.', 'Never invent a number you cannot see or measure; say "unsure".'].join('\n') + '\n');
  }
  const check = await presetCheck(name);
  log(`✔ Style "${name}" drafted in ${((Date.now() - t0) / 1000).toFixed(0)} s → presets/${name}/`);
  return { name, dir, refs: refs.map((x) => x.url || x.file), measure: M, study, rules, check, sheets: measures.map((m) => m.sheets), analysts: Object.keys(ANALYSTS).map((k) => path.join(aDir, `${k}.md`)) };
}

// ---------- compare an edit with its style's reference ----------
const TOL = [
  ['caption centre (fraction of height)', (m) => (m.captions.found ? m.captions.y : null), (a, b) => Math.abs(a - b) <= 0.07],
  ['caption size (px at 1080)', (m) => (m.captions.found ? m.captions.sizePx : null), (a, b) => Math.abs(a - b) <= Math.max(10, 0.3 * b)],
  ['caption outline/box (dark next to glyphs)', (m) => (m.captions.found ? m.captions.outline : null), (a, b) => (a > 0.35) === (b > 0.35)],
  ['caption colour (yellow share of the glyphs)', (m) => (m.captions.found ? m.captions.yellow : null), (a, b) => Math.abs(a - b) <= 0.1],
  ['words per caption', (m) => (m.captions.found ? m.captions.wordsPerCaption : null), (a, b) => Math.abs(a - b) <= Math.max(1, 0.4 * b)],
  ['captions present', (m) => m.captions.found, (a, b) => a === b],
  ['colourfulness for the brightness (satRatio)', (m) => m.colour.satRatio, (a, b) => Math.abs(a - b) <= Math.max(0.03, 0.2 * b)],
  ['white balance (neutralWarmth, %)', (m) => m.colour.neutralWarmth, (a, b) => Math.abs(a - b) <= 4],
  ['brightness (luma; informational: the scene decides most of it)', (m) => m.colour.luma, null],
  ['music bed', (m) => m.sound.music, (a, b) => a === b],
  ['SFX per minute', (m) => m.sound.sfxPerMin, (a, b) => Math.abs(a - b) <= Math.max(4, 0.5 * b)],
  ['loudness (LUFS; informational: Benefic masters to -14, a raw reference file can be anything)', (m) => m.sound.lufs, null],
];

export async function styleCompare(name, job, { video = null } = {}) {
  const dir = path.join(PRESET_DIR, name), ref = await readJSON(path.join(dir, 'reference', 'measure.json'));
  if (!ref) throw new BeneficError(`Style "${name}" has no measured reference`, `benefic style ${name} --from <url|file>`);
  const pDir = projectDir(job); const project = await loadProject(job);
  const { finishedVideo } = await import('./qa.mjs');
  const exp = path.join(pDir, 'exports');
  const file = video || (exists(exp) ? (await fsp.readdir(exp)).filter((f) => f.endsWith('.mp4')).map((f) => path.join(exp, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] : null) || finishedVideo(pDir);
  if (video == null && file && exists(file) && fs.statSync(file).mtimeMs < fs.statSync(finishedVideo(pDir)).mtimeMs) log('  note: the export is older than the preview; comparing the newer preview');
  const use = video || (file && fs.statSync(file).mtimeMs >= fs.statSync(finishedVideo(pDir)).mtimeMs ? file : finishedVideo(pDir));
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [];
  const out = await ensureDir(path.join(dir, 'reference', `compare-${job}`));
  log(`▶ Compare "${job}" (${path.basename(use)}) with style "${name}"`);
  const E = await measureVideo(use, { words, wavOut: path.join(out, 'edit.wav') });
  const R = ref.combined;
  const rows = TOL.map(([what, f, ok]) => { const a = f(E), b = f(R); const has = a != null && b != null && ok; return { what, edit: a, reference: b, ok: has ? ok(a, b) : null }; });
  // side by side: 6 reference frames over 6 edit frames
  const refFile = path.join(dir, 'reference', R.file);
  const tiles = async (src, dur, tag) => { for (let k = 0; k < 6; k++) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', (((k + 0.5) / 6) * dur).toFixed(2), '-i', src, '-frames:v', '1', '-vf', 'scale=216:384:force_original_aspect_ratio=decrease,pad=216:384:(ow-iw)/2:(oh-ih)/2:white', path.join(out, `${tag}${k}.png`)], 'frame'); };
  await tiles(refFile, R.duration, 'r'); await tiles(use, E.duration, 'e');
  const font = timestampFont();
  const lab = (t) => (font ? `drawtext=fontfile='${font}':text='${t}':x=8:y=8:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=5` : 'null');
  const sheet = path.join(out, 'side-by-side.jpg');
  const ins = []; for (const t of ['r', 'e']) for (let k = 0; k < 6; k++) ins.push('-i', path.join(out, `${t}${k}.png`));
  const fc = `${Array.from({ length: 6 }, (_, k) => `[${k}:v]`).join('')}hstack=6,${lab('REFERENCE')}[top];${Array.from({ length: 6 }, (_, k) => `[${k + 6}:v]`).join('')}hstack=6,${lab(`EDIT (${job})`)}[bot];[top][bot]vstack[v]`;
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...ins, '-filter_complex', fc, '-map', '[v]', '-q:v', '3', sheet], 'side-by-side sheet');
  for (const f of await fsp.readdir(out)) if (/^[re]\d\.png$/.test(f)) await fsp.rm(path.join(out, f), { force: true });
  const scored = rows.filter((x) => x.ok != null), passed = scored.filter((x) => x.ok).length;
  const pass = scored.length > 0 && passed >= Math.ceil(scored.length * 0.8);
  const md = [`# Style compare: ${job} vs "${name}"`, '', `**${pass ? 'MATCHES' : 'DIFFERS'}** on the measures: ${passed}/${scored.length} within tolerance. Job preset: \`${project.preset || 'default'}\`. Edit: \`${path.basename(use)}\`.`, '',
    'Look at `side-by-side.jpg` too: the numbers cannot see fonts, layouts or motion.', '', '| Measure | Edit | Reference | |', '|---|---|---|---|',
    ...rows.map((x) => `| ${x.what} | ${x.edit ?? '-'} | ${x.reference ?? '-'} | ${x.ok == null ? 'n/a' : x.ok ? 'ok' : 'DIFFERS'} |`), '',
    `Pacing (not scored: the cut follows the speaker): edit ${E.pacing.cutsPerMin} cuts/min, ${E.pacing.wpm ?? '-'} wpm; reference ${R.pacing.cutsPerMin} cuts/min, ${R.pacing.wpm ?? '-'} wpm.`].join('\n') + '\n';
  await writeFileAtomic(path.join(out, 'compare.md'), md);
  await writeJSON(path.join(out, 'compare.json'), { at: new Date().toISOString(), job, video: path.basename(use), pass, rows, edit: E });
  return { name, job, pass, passed, of: scored.length, rows, sheet, report: path.join(out, 'compare.md') };
}
