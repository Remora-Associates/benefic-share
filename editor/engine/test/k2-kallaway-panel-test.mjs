// K2 kallaway panel test.   node engine/test/k2-kallaway-panel-test.mjs [--reuse] [--keep] [--no-export]
// Done-when: the panel geometry comes from presets/kallaway/design.json "panel" (and scales with the frame); the wide plate
// (conform/wide.mp4) exists, has the cut's frame count and lands on the same frame as the 9:16 cut at every join; above the panel
// top the composite shows the speaker where the wide matte says person and the (black) graphic elsewhere; the composite equals the
// Studio's live layers (cut + graphic .mov + captions + gfx/<id>.presenter.webm) within tolerance; the export at 1080×1920 matches
// the composite scaled. Stills (look at them): .cache/tmp/k2-panel/*.png
// Throwaway job projects/_test-k2-panel: a COPY of _test-reframe's analysis (no hard links), its wide-talk clip re-framed into a
// tight 4K 16:9 "camera original" (projects/_test-k2-panel/src/, read from the inbox, never written there), cut to 3 segments
// (~11 s), style kallaway. --reuse: the wide plate + its mattes from an earlier run are put back (no GPU time).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = '_test-k2-panel', TD = path.join(ROOT, 'projects', JOB), SRC = path.join(ROOT, 'projects', '_test-reframe');
const OUT = path.join(ROOT, '.cache', 'tmp', 'k2-panel'), STORE = path.join(ROOT, '.cache', 'k2-reuse');
const REUSE = process.argv.includes('--reuse'), KEEP = process.argv.includes('--keep'), NOEXPORT = process.argv.includes('--no-export');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const ff = (args) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status) throw new Error(`ffmpeg ${args.join(' ').slice(0, 200)}: ${r.stderr}`); return r; };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const INBOX = path.join(ROOT, 'inbox', '_test-reframe', 'raw', 'wide-talk.mp4');
const guard = { inbox: sha(INBOX), srcTl: sha(path.join(SRC, 'timeline.json')), srcMedia: sha(path.join(SRC, 'analysis', 'media.json')) };
/** frame k of a video as raw pixels (rgba or gray) at W×H. pre = input args (e.g. the VP9 alpha decoder). */
function frame(file, k, W, H, { fmt = 'rgba', pre = [], input = [] } = {}) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...pre, ...input, '-i', file, '-vf', `select=eq(n\\,${k}),scale=${W}:${H}:flags=lanczos,format=${fmt}`, '-fps_mode', 'passthrough', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', fmt, '-'], { maxBuffer: 1 << 28 });
  const n = W * H * (fmt === 'gray' ? 1 : 4);
  return r.stdout?.length >= n ? r.stdout.subarray(0, n) : null;
}
const still = (file, k, out, vf = '') => ff(['-i', file, '-vf', `select=eq(n\\,${k})${vf ? `,${vf}` : ''}`, '-fps_mode', 'passthrough', '-frames:v', '1', out]);

try {
  // ---------- 1. the fixture ----------
  fs.rmSync(TD, { recursive: true, force: true });
  const walk = (from, to, rel = '') => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && ['conform', 'qa', 'review', 'exports', 'gfx'].includes(e.name)) continue;
      if (/^analysis\/(face|reframe|sheets|filmstrips)/.test(r) || /^proxies\/raw02/.test(r)) continue;   // made again for the new clip
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b, r); else fs.copyFileSync(a, b);
    }
  };
  walk(SRC, TD);
  // a tight wide "camera original": the talker's 16:9 region of wide-talk (x 0-960, y 300-840), at 4K, same clock (inbox read only)
  const srcDir = path.join(TD, 'src'); fs.mkdirSync(srcDir, { recursive: true });
  const orig = path.join(srcDir, 'k2-wide-4k.mp4'), keptSrc = path.join(STORE, 'k2-wide-4k.mp4');
  if (REUSE && fs.existsSync(keptSrc)) { fs.copyFileSync(keptSrc, orig); }
  else {
    ff(['-i', INBOX, '-vf', 'crop=960:540:0:300,scale=3840:2160:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '25', '-c:a', 'copy', orig]);
    fs.mkdirSync(STORE, { recursive: true }); fs.copyFileSync(orig, keptSrc);
  }
  const media = JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'media.json'), 'utf8'));
  const A = media.assets.find((a) => a.id === 'raw02-wide-talk');
  const st = fs.statSync(orig);
  Object.assign(A, { path: orig, name: 'k2-wide-4k.mp4', rel: 'src\\k2-wide-4k.mp4', fingerprint: `${st.size}-k2wide4k` });
  A.probe = { ...A.probe, size: st.size, video: { ...A.probe.video, width: 3840, height: 2160, codedWidth: 3840, codedHeight: 2160 } };
  const { makeProxy } = await import('../lib/visuals.mjs');
  const px = await makeProxy(A, path.join(TD, 'proxies', 'raw02-wide-talk.mp4'));
  A.proxy = { ...A.proxy, file: px.file, width: px.width, height: px.height }; delete A.outputs.filmstrip; delete A.outputs.sheets;
  media.job = JOB; fs.writeFileSync(path.join(TD, 'analysis', 'media.json'), JSON.stringify(media, null, 2));
  const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.job = JOB; pj.preset = 'kallaway';
  for (const k of ['cut', 'audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export']) pj.stages[k] = { status: 'todo' };
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
  const plan = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'cut-plan.json'), 'utf8'));
  plan.job = JOB; plan.segments = [[34, 44], [45, 52], [53, 60]].map((w) => ({ clip: 'raw02-wide-talk', words: w, why: 'K2 test' })); plan.reframe = { mode: 'face' };
  fs.writeFileSync(path.join(TD, 'plan', 'cut-plan.json'), JSON.stringify(plan, null, 2));
  for (const f of ['beatmap.json', 'beatmap.timed.json', 'beatmap.words.json']) fs.rmSync(path.join(TD, 'plan', f), { force: true });

  const { cutApply } = await import('../lib/cut.mjs');
  await cutApply(JOB, { verify: false });
  const tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8')), fps = 25, VW = tl.width, VH = tl.height;
  ok('fixture: a 9:16 cut of a 4K 16:9 source, 3 reframed segments', VW === 540 && VH === 960 && tl.tracks.V1.length === 3 && tl.tracks.V1.every((v) => v.reframe), `${VW}x${VH}, ${tl.frames} frames (${(tl.frames / fps).toFixed(1)} s)`);
  const words = JSON.parse(fs.readFileSync(path.join(TD, 'conform', 'words.json'), 'utf8')).words;
  const segW = tl.tracks.V1.map((v) => words.filter((w) => w.start * fps >= v.recIn - 1 && w.start * fps < v.recOut).map((w) => w.i));
  const wi = (seg, re) => segW[seg].find((i) => re.test(words[i].text)) ?? segW[seg][1];
  const panelBeat = (id, seg) => ({ id, first: segW[seg][0], last: segW[seg].at(-1), treatment: 'fullscreen', kind: 'count', anchor: wi(seg, /^says/i), count: 2, items: [{ text: 'Every product', word: wi(seg, /^every/i) }, { text: 'Two products', word: wi(seg, /^two/i) }], options: [{ id: 'A', layout: 'full', look: 'kallaway panel' }], pick: 'A', why: 'K2 test: panel beat' });
  const bm = { format: '9:16', created: new Date().toISOString(), beats: [
    panelBeat('B01', 0),
    { id: 'B02', first: segW[1][0], last: segW[1].at(-1), treatment: 'face', why: 'K2 test: full face' },
    panelBeat('B03', 2)] };
  fs.writeFileSync(path.join(TD, 'plan', 'beatmap.json'), JSON.stringify(bm, null, 2));
  const { planCheck } = await import('../lib/beatmap.mjs');
  const pc = await planCheck(JOB, { noStills: true });
  if (!pc.pass) throw new Error(`beat map check failed: ${fs.readFileSync(path.join(TD, 'beatmap-review.md'), 'utf8').slice(0, 600)}`);
  const pj2 = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj2.stages.beatmap = { status: 'approved', at: new Date().toISOString() }; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj2, null, 2));
  // the graphic: a stand-in for kw-scene (K3): black over the whole frame + a title, so "black elsewhere" is exact
  fs.mkdirSync(path.join(TD, 'gfx', 'custom'), { recursive: true });
  fs.writeFileSync(path.join(TD, 'gfx', 'custom', 'kw-test.js'), `// K2 test stand-in for kw-scene: the black ground over the whole frame and a title at the top
MG.tpl('kw-test', (el, g, c) => {
  el.style.cssText = 'position: absolute; left: 0; top: 0; width: ' + g.region.w + 'px; height: ' + g.region.h + 'px; background: var(--paper);';
  const t = document.createElement('div');
  t.style.cssText = 'position: absolute; left: ' + (90 * c.u) + 'px; right: ' + (90 * c.u) + 'px; top: ' + (180 * c.u) + 'px; font-family: var(--font-display); font-weight: 800; font-size: ' + (56 * c.u) + 'px; color: var(--ink); text-align: center;';
  t.textContent = g.items.map((i) => i.text).join(' ');
  el.appendChild(t);
  return { holdT: Math.min(1, g.dur / 2), seek() {} };
});
`);
  const gcfg = { captions: {}, graphics: Object.fromEntries(['B01', 'B03'].map((id) => [id, { template: 'kw-test', script: 'gfx/custom/kw-test.js', presenter: { variant: 'kallaway' } }])), skip: [] };
  // the full-face beat gets the K2 push (moves.json "facePush" rule, here written as the rule writes it)
  const { facePushMoves } = await import('../lib/moves.mjs');
  const b2 = tl.tracks.V1[1];
  gcfg.moves = facePushMoves({ moves: [], covers: [{ on: 0, off: b2.recIn / fps }, { on: b2.recOut / fps, off: tl.frames / fps }], duration: tl.frames / fps, S: { facePush: { on: true, scale: 1.15 } } });
  ok('facePush: one slow push 1.00 → 1.15 over exactly the full-face beat', gcfg.moves.length === 1 && gcfg.moves[0].kind === 'drift' && gcfg.moves[0].scale === 1.15 && Math.abs(gcfg.moves[0].from - b2.recIn / fps) < 1e-3 && Math.abs(gcfg.moves[0].to - b2.recOut / fps) < 1e-3, JSON.stringify(gcfg.moves.map(({ why: _w, ...m }) => m)));
  fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify(gcfg, null, 2));
  if (REUSE && fs.existsSync(path.join(STORE, 'wide.json'))) {   // the plate + mattes of an earlier run (same timeline → same key)
    for (const [a, b] of [['wide.mp4', 'conform/wide.mp4'], ['wide.json', 'conform/wide.json']]) { fs.copyFileSync(path.join(STORE, a), path.join(TD, b)); const s = fs.statSync(path.join(STORE, a)); fs.utimesSync(path.join(TD, b), s.atime, s.mtime); }
    fs.mkdirSync(path.join(TD, 'analysis', 'matte', 'wide'), { recursive: true });
    for (const f of fs.readdirSync(path.join(STORE, 'matte'))) fs.copyFileSync(path.join(STORE, 'matte', f), path.join(TD, 'analysis', 'matte', 'wide', f));
  }

  // ---------- 2. the graphics build ----------
  const { gfxBuild } = await import('../lib/gfx.mjs');
  const t0 = Date.now();
  const r = await gfxBuild(JOB, { workers: 2 });
  const gfxSec = (Date.now() - t0) / 1000;
  ok('graphics build passes with two kallaway panel beats', r.pass && r.composite, `${(r.errors || []).map((e) => e.msg).join(' | ').slice(0, 400)} (${gfxSec.toFixed(0)} s)`);
  for (const w of r.warnings || []) console.log(`      CHECK ${w.msg}`);
  const spec = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8'));
  const g1 = spec.graphics.find((g) => g.id === 'B01'), g3 = spec.graphics.find((g) => g.id === 'B03'), P = g1.presenter;

  // geometry from design.json
  const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'presets', 'kallaway', 'design.json'), 'utf8')).panel;
  ok('panel geometry = design.json "panel" (x, w, top, radius) at 1080×1920', P.variant === 'kallaway' && P.wide && P.panel.x === D.x && P.panel.w === D.w && P.panel.y === D.top && P.panel.r === D.radius && g3.presenter.panel.y === D.top,
    `panel ${JSON.stringify(P.panel)}; plate ${P.w}×${P.h} at ${P.x},${P.y} (zoom ${P.zoom}), eyes at ${P.eyesY} (${P.eyesY - P.panel.y} px under the top), head top ${P.headTop}`);
  const { kallawayFrame } = await import('../lib/wide.mjs');
  const F = JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'faces.json'), 'utf8'));
  const P4 = kallawayFrame(F, g1.on, g1.off, 2160, 3840, P.plate, D);
  ok('…and scales with the frame (vertical 4K: every number ×2)', P4.panel.x === 2 * D.x && P4.panel.w === 2 * D.w && P4.panel.y === 2 * D.top && P4.panel.r === 2 * D.radius && Math.abs(P4.w - 2 * P.w) <= 2 && Math.abs(P4.y - 2 * P.y) <= 2, JSON.stringify(P4.panel));
  ok('eyes 110-150 px under the panel top, the picture reaching the frame bottom, its top above the panel (the breakout room)', P.eyesY - P.panel.y >= 110 && P.eyesY - P.panel.y <= 150 && P.y + P.h >= 1920 && P.y < P.panel.y, `eyes +${P.eyesY - P.panel.y}, bottom ${P.y + P.h}, plate top ${P.y} (${P.panel.y - P.y} px above the panel)`);

  // ---------- 3. the wide plate ----------
  const plate = path.join(TD, 'conform', 'wide.mp4'), pm = JSON.parse(fs.readFileSync(path.join(TD, 'conform', 'wide.json'), 'utf8'));
  const pr = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'csv=p=0', plate], { encoding: 'utf8' }).stdout.trim().split(',').map(Number);
  ok('the wide plate exists: landscape proxy size, the cut\'s frame count', pr[0] === 960 && pr[1] === 540 && pr[2] === tl.frames, `${pr[0]}x${pr[1]}, ${pr[2]} frames (cut ${tl.frames}); made in ${pm.seconds} s`);
  // frame-accurate at the joins: the cut's frame = the plate frame cropped by the reframe key, at offset 0 (not ±1, ±2)
  const { keyAt } = await import('../lib/reframe.mjs');
  const tw = 54, th = 96, gray = (b) => b;
  const cutG = (k) => frame(path.join(TD, 'conform', 'cut.mp4'), k, tw, th, { fmt: 'gray' });
  const plateCrop = (k, v) => { const j = Math.min(Math.max(0, k - v.recIn), v.recOut - v.recIn - 1), x = Math.round(keyAt(v.reframe.keys, j) * 960), cw = Math.round(v.reframe.cw * 960 / 2) * 2; const r2 = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', plate, '-vf', `select=eq(n\\,${k}),crop=${cw}:540:${x}:0,scale=${tw}:${th}:flags=lanczos,format=gray`, '-fps_mode', 'passthrough', '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 }); return r2.stdout; };
  const md = (a, b) => { if (!a || !b || a.length !== b.length) return 255; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
  const joinRes = [];
  for (const v of tl.tracks.V1.slice(1)) {
    const prev = tl.tracks.V1[tl.tracks.V1.indexOf(v) - 1], score = {};
    for (const o of [-2, -1, 0, 1, 2]) { let s = 0; for (const k of [v.recIn - 2, v.recIn - 1, v.recIn, v.recIn + 1]) { const seg = k < v.recIn ? prev : v; s += md(gray(cutG(k)), plateCrop(k + o, seg)); } score[o] = +(s / 4).toFixed(2); }
    const best = Object.entries(score).sort((a, b) => a[1] - b[1])[0];
    joinRes.push({ join: v.recIn, best: +best[0], score });
  }
  ok('the plate lands on the same frame as the 9:16 cut at every join (2 frames each side)', joinRes.every((j) => j.best === 0), joinRes.map((j) => `@${j.join}: best ${j.best} (${Object.entries(j.score).map(([o, s]) => `${o}:${s}`).join(' ')})`).join('; '));

  // ---------- 4. the breakout ----------
  const comp = path.join(TD, 'conform', 'cut-gfx.mp4'), k_ = VW / 1080;
  const mattes = Object.fromEntries(['B01', 'B03'].map((id) => [id, path.join(TD, 'analysis', 'matte', 'wide', `${id}.mkv`)]));
  const gpu = ['B01', 'B03'].map((id) => JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'matte', 'wide', `${id}.key.json`), 'utf8')));
  const breakout = [];
  for (const g of [g1, g3]) {
    const PP = g.presenter, a = Math.round(g.on * fps);
    for (const dk of [Math.round((g.off - g.on) * fps * 0.3), Math.round((g.off - g.on) * fps * 0.7)]) {
      const k = a + dk, C1 = frame(comp, k, VW, VH), PL = frame(plate, k, 960, 540), M = frame(mattes[g.id], dk, 960, 540, { fmt: 'gray' });
      const y1 = Math.round(PP.panel.y * k_), y0 = Math.max(0, Math.round((PP.panel.y - 150) * k_));
      let person = 0, pDiff = 0, bg = 0, bgHi = 0, bgSum = 0, top = null;
      for (let y = y0; y < y1 - 1; y++) for (let x = 0; x < VW; x++) {
        const cx = x / k_ + 1, cy = y / k_ + 1, u = Math.floor((cx - PP.x) / PP.w * 960), v = Math.floor((cy - PP.y) / PP.h * 540);
        const al = u >= 0 && u < 960 && v >= 0 && v < 540 ? M[v * 960 + u] : 0, i = (y * VW + x) * 4;
        if (al > 235) { person++; const j = (v * 960 + u) * 4; pDiff += (Math.abs(C1[i] - PL[j]) + Math.abs(C1[i + 1] - PL[j + 1]) + Math.abs(C1[i + 2] - PL[j + 2])) / 3; if (top == null) top = y; }
        else if (al < 8) { bg++; const l = (C1[i] + C1[i + 1] + C1[i + 2]) / 3; bgSum += l; if (l > 24) bgHi++; }
      }
      let ref = 0; const r0 = Math.round(300 * k_), r1 = Math.round(400 * k_);   // the field's own black far from the panel (rgb ~6 after the yuv round trip, in every path)
      for (let y = r0; y < r1; y++) for (let x = 0; x < VW; x++) { const i = (y * VW + x) * 4; ref += (C1[i] + C1[i + 1] + C1[i + 2]) / 3; }
      breakout.push({ ref: +(ref / (VW * (r1 - r0))).toFixed(2), id: g.id, k, person, pDiff: person ? +(pDiff / person).toFixed(1) : null, bg, bgMean: +(bgSum / Math.max(1, bg)).toFixed(2), bgHi, rise: top == null ? 0 : Math.round(PP.panel.y - top / k_) });
      if (dk === Math.round((g.off - g.on) * fps * 0.3)) { still(comp, k, path.join(OUT, `${g.id}-composite.png`)); still(comp, k, path.join(OUT, `${g.id}-edge-zoom.png`), `crop=${Math.round(560 * k_)}:${Math.round(300 * k_)}:${Math.round(100 * k_)}:${Math.round((PP.panel.y - 150) * k_)},scale=1120:-2:flags=lanczos`); still(comp, k, path.join(OUT, `${g.id}-corner-zoom.png`), `crop=${Math.round(160 * k_)}:${Math.round(120 * k_)}:${Math.round((PP.panel.x - 40) * k_)}:${Math.round((PP.panel.y - 40) * k_)},scale=640:-2:flags=neighbor`); }
    }
  }
  ok('above the panel top: the speaker shows where the wide matte says person (the composite = the plate there)', breakout.every((b) => b.person >= 150 && b.pDiff < 28), breakout.map((b) => `${b.id}@${b.k}: ${b.person} px, rises ${b.rise} px over the edge, diff ${b.pDiff}`).join('; '));
  ok('…and the black graphics field everywhere else above the edge', breakout.every((b) => b.bgMean - b.ref < 1.5 && b.bgHi / b.bg < 0.01), breakout.map((b) => `${b.id}@${b.k}: mean ${b.bgMean} (field far away ${b.ref}), ${b.bgHi}/${b.bg} px over 24`).join('; '));

  // ---------- 5. composite = the Studio's live layers ----------
  const capList = fs.readFileSync(path.join(TD, 'gfx', 'captions', 'captions.ffconcat'), 'utf8').split('\n');
  const capAt = (k) => { let t = 0, file = null; for (let i = 0; i < capList.length; i++) { const m = /^file '(.+)'$/.exec(capList[i]), d = /^duration ([\d.]+)/.exec(capList[i + 1] || ''); if (!m) continue; if (!d || k / fps < t + +d[1] - 1e-6) { file = m[1]; break; } t += +d[1]; } return file ? path.join(TD, 'gfx', 'captions', file) : null; };
  const over = (dst, src) => { for (let i = 0; i < dst.length; i += 4) { const a = src[i + 3] / 255; for (let c = 0; c < 3; c++) dst[i + c] = dst[i + c] * (1 - a) + src[i + c] * a; } };
  const studio = [];
  for (const g of [g1, g3]) {
    const a = Math.round(g.on * fps), k = a + Math.round((g.off - g.on) * fps * 0.5);
    const base = Float32Array.from(frame(path.join(TD, 'conform', 'cut.mp4'), k, VW, VH));
    over(base, frame(path.join(TD, 'gfx', `${g.id}.mov`), k - a, VW, VH));
    const cf = capAt(k); if (cf) { const cb = spawnSync('ffmpeg', ['-v', 'error', '-i', cf, '-vf', `scale=${VW}:${VH}:flags=lanczos,format=rgba`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 26 }).stdout; over(base, cb); }
    over(base, frame(path.join(TD, 'gfx', `${g.id}.presenter.webm`), k - a, VW, VH, { pre: ['-c:v', 'libvpx-vp9'] }));
    const C1 = frame(comp, k, VW, VH);
    let s = 0, sp = 0, np = 0, big = 0;
    const py0 = Math.round((g.presenter.panel.y - 160) * k_);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const i = (y * VW + x) * 4, d = (Math.abs(base[i] - C1[i]) + Math.abs(base[i + 1] - C1[i + 1]) + Math.abs(base[i + 2] - C1[i + 2])) / 3; s += d; if (d > 40) big++; if (y >= py0) { sp += d; np++; } }
    studio.push({ id: g.id, k, mean: +(s / (VW * VH)).toFixed(2), panel: +(sp / np).toFixed(2), big });
    const png = Buffer.from(Uint8Array.from(base, (v) => Math.round(v)));
    fs.writeFileSync(path.join(OUT, `${g.id}-studio.rgba`), png);
    ff(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${VW}x${VH}`, '-i', path.join(OUT, `${g.id}-studio.rgba`), path.join(OUT, `${g.id}-studio.png`)]); fs.rmSync(path.join(OUT, `${g.id}-studio.rgba`));
  }
  ok('composite = the Studio frame (cut + graphic + captions + presenter.webm) within tolerance', studio.every((s) => s.mean < 3 && s.panel < 5 && s.big < VW * VH * 0.004), studio.map((s) => `${s.id}@${s.k}: mean ${s.mean}, panel+edge ${s.panel}, ${s.big} px over 40`).join('; '));
  const srv = await import('../studio/server.mjs').catch(() => null); void srv;
  ok('the Studio gets gfx/<id>.presenter.webm for each panel beat', ['B01', 'B03'].every((id) => fs.existsSync(path.join(TD, 'gfx', `${id}.presenter.webm`))), '');

  // ---------- 6. the export at 1080×1920 ----------
  let expDiff = null;
  if (!NOEXPORT) {
    const { exportJob } = await import('../lib/export.mjs');
    const te = Date.now();
    const ex = await exportJob(JOB, { resolve: false, social: false });
    const exSec = (Date.now() - te) / 1000;
    ok('benefic export runs to the end (the social fix) and writes the MP4', !!ex.file && fs.existsSync(ex.file), `${path.relative(ROOT, ex.file || '')} in ${exSec.toFixed(0)} s; checks ${ex.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.got}`).join(' | ') || 'all ok'}`);
    const exPlate = path.join(TD, 'exports', 'work', 'wide.mp4');
    const epr = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', exPlate], { encoding: 'utf8' }).stdout.trim();
    const ew = Math.max(...[g1, g3].map((g) => Math.round(g.presenter.w / 2) * 2));
    ok('the export\'s wide plate is cut from the 4K original at the panel\'s delivery size (the widest panel beat)', epr === `${ew},${Math.round(ew * 540 / 960 / 2) * 2}`, `${epr} (panel plates ${g1.presenter.w}×${g1.presenter.h}, ${g3.presenter.w}×${g3.presenter.h} at 1080)`);
    expDiff = [];
    for (const g of [g1, g3]) {
      const k = Math.round(g.on * fps) + Math.round((g.off - g.on) * fps * 0.5);
      const E = frame(ex.file, k, VW, VH), C1 = frame(comp, k, VW, VH);
      let s = 0, sp = 0, np = 0; const py0 = Math.round((g.presenter.panel.y - 160) * k_);
      for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const i = (y * VW + x) * 4, d = (Math.abs(E[i] - C1[i]) + Math.abs(E[i + 1] - C1[i + 1]) + Math.abs(E[i + 2] - C1[i + 2])) / 3; s += d; if (y >= py0) { sp += d; np++; } }
      expDiff.push({ id: g.id, k, mean: +(s / (VW * VH)).toFixed(2), panel: +(sp / np).toFixed(2) });
      still(ex.file, k, path.join(OUT, `${g.id}-export.png`));
      still(ex.file, k, path.join(OUT, `${g.id}-export-edge.png`), `crop=560:360:260:${g.presenter.panel.y - 200},scale=1120:-2`);
    }
    ok('export frame (1080×1920, from the originals) = the composite scaled, within tolerance', expDiff.every((s) => s.mean < 5 && s.panel < 10), expDiff.map((s) => `${s.id}@${s.k}: mean ${s.mean}, panel+edge ${s.panel}`).join('; '));
  }
  // the GPU cost
  const fr = gpu.reduce((s, x) => s + (x.frames || 0), 0), sec = gpu.reduce((s, x) => s + (x.seconds || 0), 0);
  console.log(`      GPU: wide mattes ${gpu.map((x) => `${x.frames} fr ${x.seconds} s`).join(', ')} → ${fr ? (sec / fr * 1000).toFixed(0) : '?'} ms/frame = ${fr ? (sec / fr * fps * 60 / 60).toFixed(1) : '?'} min per minute of panel${REUSE ? ' (reused: numbers from the run that made them)' : ''}`);
  if (!REUSE || !fs.existsSync(path.join(STORE, 'wide.json'))) {
    fs.mkdirSync(path.join(STORE, 'matte'), { recursive: true });
    for (const [a, b] of [['wide.mp4', 'conform/wide.mp4'], ['wide.json', 'conform/wide.json']]) { fs.copyFileSync(path.join(TD, b), path.join(STORE, a)); const s = fs.statSync(path.join(TD, b)); fs.utimesSync(path.join(STORE, a), s.atime, s.mtime); }
    for (const f of fs.readdirSync(path.join(TD, 'analysis', 'matte', 'wide'))) fs.copyFileSync(path.join(TD, 'analysis', 'matte', 'wide', f), path.join(STORE, 'matte', f));
  }
  console.log(`      stills: ${path.relative(ROOT, OUT)}/ (${fs.readdirSync(OUT).join(', ')})`);
} finally {
  ok('guard: the inbox source and _test-reframe are untouched', sha(INBOX) === guard.inbox && sha(path.join(SRC, 'timeline.json')) === guard.srcTl && sha(path.join(SRC, 'analysis', 'media.json')) === guard.srcMedia);
  if (!KEEP) console.log(`      (job kept for a look: projects/${JOB}; delete it or re-run)`);
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
