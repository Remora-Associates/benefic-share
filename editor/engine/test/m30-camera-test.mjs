// M30 piece 5: the camera rules engine.   node engine/test/m30-camera-test.mjs   (no Studio needed)
// On throwaway copies of _m15-gfx (9:16, and a 16:9 one made from the same take: the speaker in the left third of a 960×540
// frame, face boxes found again on it), with a test style whose presets/<style>/moves.json turns the rules on:
//   clips < 2 s get no cycle punch, 2-6 s cycle 10/10/15 %, ≥ 6 s a slow push (or pull-out); every join switches wide↔tight;
//   the zoom keeps the eye line still (faces found on rendered frames: the eye point moves < 3 % of the frame); the opener is
//   blurred then sharp (measured); MUST-hide joins all get a framing change or a suggestion; the default style's suggested moves
//   are exactly what they were before M30 (engine/test/m30-default-moves.json, taken before the change); the zoom level
//   scales the rules; the headroom fix moves the face where it says; the graphics build passes with the rule moves.
// Contact sheets: .cache/tmp/m30-camera/sheet-9x16.jpg, sheet-16x9.jpg (look at them). The copies and the test style are deleted.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, FFMPEG, PATHS, run } from '../lib/util.mjs';
import { PY } from '../lib/stt.mjs';
import * as MV from '../lib/moves.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm30-camera'); fs.mkdirSync(OUT, { recursive: true });
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const cli = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'none');
const rj = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const STYLE = 'zz-test-m30', SDIR = path.join(ROOT, 'presets', STYLE);
const SRC = path.join(ROOT, 'projects', '_m15-gfx');
const T9 = '_test-m30cam-9x16', T16 = '_test-m30cam-16x9', TD = (t) => path.join(ROOT, 'projects', t);
const FIX = ['_test-raw', '_m15-gfx', '_m24-16x9', '_m24-9x16'];
const guardFiles = [path.join(ROOT, 'profile.json'), ...FIX.flatMap((j) => ['project.json', 'gfx/gfx.json', 'timeline.json'].map((f) => path.join(ROOT, 'projects', j, f)))];
const guard = Object.fromEntries(guardFiles.map((f) => [f, sha(f)]));

function copyJob(T) {
  fs.rmSync(TD(T), { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);   // never link outputs (renders write in place)
  const walk = (from, to, rel = '') => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b);
    }
  };
  walk(SRC, TD(T));
  const pj = rj(path.join(TD(T), 'project.json')); pj.job = T; delete pj.kit; delete pj.preset; delete pj.mix; fs.writeFileSync(path.join(TD(T), 'project.json'), JSON.stringify(pj, null, 2));
}
const setStyle = (T, s) => { const f = path.join(TD(T), 'project.json'), pj = rj(f); if (s) pj.preset = s; else delete pj.preset; fs.writeFileSync(f, JSON.stringify(pj, null, 2)); };
const setGfx = (T, fn) => { const f = path.join(TD(T), 'gfx', 'gfx.json'), c = rj(f); fn(c); fs.writeFileSync(f, JSON.stringify(c, null, 2)); };

// ---------- picture measures ----------
async function grayAt(file, t, W, H) { const ch = []; await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-vf', `scale=${W}:${H}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { stdoutStream: (d) => ch.push(d) }); return Buffer.concat(ch); }
/** Sharpness: variance of the Laplacian over the frame's middle (where the face is). */
function sharp(g, W, H) { let s = 0, s2 = 0, n = 0; for (let y = Math.floor(H * 0.15); y < H * 0.85; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]; s += l; s2 += l * l; n++; } return s2 / n - (s / n) ** 2; }
/** The un-zoomed frame at t, scaled by c.z and cropped at (c.X, c.Y): what the zoom should look like. */
async function cropRef(file, t, c, W, H) { const ch = []; await run(FFMPEG, ['-v', 'error', '-nostdin', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-vf', `scale=${Math.round(W * c.z / 2) * 2}:${Math.round(H * c.z / 2) * 2}:flags=lanczos,crop=${W}:${H}:${Math.round(c.X)}:${Math.round(c.Y)}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { stdoutStream: (d) => ch.push(d) }); return Buffer.concat(ch); }
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
async function faceTrack(video, tag) { const f = path.join(OUT, `faces-${tag}.json`); await run(PY, [path.join(ROOT, 'engine', 'py', 'faces.py'), video, f, '0.5', FFMPEG], { env: { PYTHONIOENCODING: 'utf-8' } }); return rj(f); }
const eyeOf = (fr) => (fr?.face ? { x: fr.face.x + fr.face.w / 2, y: fr.face.y + 0.38 * fr.face.h, top: fr.face.y, w: fr.face.w } : null);

/** One copy: rules on, suggest through the CLI, check the plan, render the zoom, measure. */
async function caseFor(T, label, W, H) {
  setStyle(T, STYLE);
  const r = await cli(['moves', T, '--suggest', '--replace']);
  ok(`${label}: benefic moves --suggest runs with the rules style and prints the jump report`, r.code === 0 && /Camera rules: \d+ join/.test(r.o), r.o.split('\n').filter((l) => /Camera rules|NEEDS A LOOK|FAIL/.test(l)).join(' | ').slice(0, 300));
  const moves = rj(path.join(TD(T), 'gfx', 'gfx.json')).moves || [], cam = rj(path.join(TD(T), 'plan', 'camera.json'));
  const tl = rj(path.join(TD(T), 'timeline.json')), V = tl.tracks.V1, fps = 25;
  const clips = V.map((v, k) => ({ k, a: v.recIn / fps, b: v.recOut / fps, len: (v.recOut - v.recIn) / fps }));
  const onClip = (c) => moves.filter((m) => ['punch', 'drift'].includes(m.kind) && m.from >= c.a - 0.01 && m.from < c.b - 0.01);
  // clip-length rules
  const short = clips.filter((c) => c.len < 2), shortBad = short.filter((c) => onClip(c).some((m) => !/MUST-hide/.test(m.why)));
  ok(`${label}: clips under 2 s get no cycle punch (the only moves on them are MUST-hide toggles)`, short.length && !shortBad.length, `${short.length} short clips, ${short.filter((c) => onClip(c).length).length} with a MUST-hide toggle`);
  const cyc = moves.filter((m) => m.kind === 'punch' && /clip: punch/.test(m.why));
  const want = [1.1, 1.1, 1.15], seqOk = cyc.every((m, i) => Math.abs(m.scale - want[i % 3]) < 1e-6);
  const midOk = cyc.every((m) => { const c = clips.find((x) => Math.abs(x.a - m.from) < 0.01); return c && c.len >= 2 && c.len < 6; });
  ok(`${label}: 2-6 s clips punch in the 10 / 10 / 15 % cycle`, cyc.length >= 3 && seqOk && midOk, cyc.map((m) => `${m.from}:${Math.round((m.scale - 1) * 100)}%`).join(' '));
  const longs = clips.filter((c) => c.len >= 6 && c.k > 0), longOk = longs.every((c) => { const d = onClip(c).find((m) => m.kind === 'drift'); return d ? Math.abs(Math.abs(d.scale - (d.scale0 ?? 1)) - 0.1) < 1e-6 : cam.jumps.find((j) => j.k === c.k)?.hidden === 'covered' || !onClip(c).length; });
  const longMoved = longs.filter((c) => onClip(c).some((m) => m.kind === 'drift')).length;
  ok(`${label}: clips of 6 s or more get the slow 100↔110 % push`, longs.length && longMoved >= 1 && longOk, `${longMoved}/${longs.length} long clips drift (the rest sit under a full-screen graphic)`);
  // A/B: each join that changes the framing goes wide↔tight, never tight→tighter
  const base = moves.filter((m) => m.kind !== 'step'), zb = (t) => { const x = MV.zoomAt(base, t); return x.P ?? x.z; };
  const fr = cam.jumps.filter((j) => j.hidden === 'framing change'), ab = fr.filter((j) => { const p = zb(j.t - 0.001), q = zb(j.t + 0.001); return (Math.abs(p - 1) < 0.005) !== (Math.abs(q - 1) < 0.005); });
  const free = cam.jumps.filter((j) => j.hidden !== 'covered');
  ok(`${label}: consecutive joins alternate the framing (wide↔tight at every join that changes it; ≥ 80 % of the uncovered joins change it)`, fr.length && ab.length === fr.length && fr.length >= 0.8 * free.length, `${fr.length}/${free.length} uncovered joins change the framing, ${ab.length} of them wide↔tight`);
  const must = cam.jumps.filter((j) => j.level === 'must');
  ok(`${label}: every MUST-hide join gets a framing change, a cover, or a B-roll / graphic suggestion`, must.length && must.every((j) => j.hidden || j.suggest), `${must.length} MUST · ${must.filter((j) => j.hidden === 'framing change').length} framing · ${must.filter((j) => j.hidden === 'covered').length} covered · ${must.filter((j) => j.suggest).length} suggested`);
  const steps = moves.filter((m) => m.kind === 'step');
  ok(`${label}: word steps +5 % on stressed words, capped (≤ 2 a minute, never across a join)`, steps.length >= 1 && steps.length <= Math.floor(106.68 / 60 * 2) && steps.every((s) => Math.abs(s.scale - 1.05) < 1e-6 && clips.some((c) => s.from > c.a && s.to < c.b)), steps.map((s) => `${s.from} ${s.why.replace('word step on ', '')}`).join(', '));
  const chk = MV.checkMoves({ moves, duration: 106.68, joins: MV.joinsOf(tl, fps), limits: await MV.moveLimits(TD(T)) });
  ok(`${label}: the rule moves pass the checks with the style's punch rate`, !chk.errors.length && !chk.warnings.some((w) => /punch-ins in/.test(w.msg)), chk.errors.map((e) => e.msg).join('; ') + ` · ${chk.stats.punchPerMin}/min`);

  // render the first 30 s of the zoom (the same filter the composite and the export use)
  const cut = path.join(TD(T), 'conform', 'cut.mp4'), rend = path.join(OUT, `render-${label}.mp4`), src30 = path.join(OUT, `src-${label}.mp4`);
  const mv30 = moves.filter((m) => m.from < 30).map((m) => ({ ...m, to: Math.min(m.to, 30) }));
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-t', '30', '-i', cut, '-an', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', src30]);
  const rr = await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-t', '30', '-i', cut, '-filter_complex', `[0:v]${MV.movesFilter(mv30, W, H, 25)}[v]`, '-map', '[v]', '-an', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', rend]);
  ok(`${label}: the zoom filter renders (fixed points + blurred opener)`, fs.existsSync(rend) && fs.statSync(rend).size > 1e5, (rr.stderr || '').slice(0, 200));
  // the render = the shared crop maths (cropAt), sampled inside a punch, a drift and a word step
  const probes = [mv30.find((m) => m.kind === 'punch'), mv30.find((m) => m.kind === 'drift'), mv30.find((m) => m.kind === 'step')].filter(Boolean).map((m) => +(m.from + Math.min(0.3, (m.to - m.from) / 2)).toFixed(2));
  const ds = [];
  for (const t of probes) { const c = MV.cropAt(mv30, t, W, H); ds.push(diff(await grayAt(rend, t, W, H), await cropRef(src30, t, c, W, H))); }
  ok(`${label}: the rendered zoom matches the shared crop maths (what the Studio plays) within 8 levels`, ds.length >= 2 && ds.every((d) => d < 8), probes.map((t, i) => `${t}s ${ds[i].toFixed(2)}`).join(' / '));
  // the eye line stays put: faces found on the rendered frames vs the same frames un-zoomed, inside punches / drifts
  const fa = await faceTrack(src30, `${label}-src`), fb = await faceTrack(rend, `${label}-zoom`);
  const zoomed = fb.frames.map((f, i) => ({ t: f.t, z: MV.zoomAt(mv30, f.t).z, a: eyeOf(fa.frames[i]), b: eyeOf(f) })).filter((x) => x.z > 1.05 && x.a && x.b && x.t > 0.7);
  const dy = zoomed.map((x) => Math.abs(x.a.y - x.b.y)), dx = zoomed.map((x) => Math.abs(x.a.x - x.b.x)).sort((p, q) => p - q);
  const worstY = Math.max(0, ...dy), p90X = dx[Math.floor(dx.length * 0.9)] ?? 1, worst = Math.max(worstY, dx[dx.length - 1] ?? 1);
  // what the M22 face-centring maths would have done to the same frames (the face pulled toward the middle)
  const oldMv = mv30.filter((m) => ['punch', 'drift'].includes(m.kind)).map((m) => ({ kind: m.kind, from: m.from, to: m.to, scale: Math.max(m.scale, m.scale0 || 1), cx: m.ox, cy: m.oy + 0.03 }));   // M22 centred the face box (its middle sits ~0.03 under the eyes)
  const oldWorst = zoomed.reduce((m, x) => { const c = MV.cropAt(oldMv, x.t, 1, 1); if (c.z === 1) return m; const ny = x.a.y * c.z - c.Y, nx = x.a.x * c.z - c.X; return Math.max(m, Math.abs(nx - x.a.x), Math.abs(ny - x.a.y)); }, 0);
  ok(`${label}: zoomed around the eye line, the face stays put on rendered frames (eye line moves < 3 % of the frame; sideways < 3 % in 9 of 10 samples, the rest is the speaker swaying inside the clip)`, zoomed.length >= 6 && worstY < 0.03 && p90X < 0.03, `${zoomed.length} zoomed samples: eye line worst ${(worstY * 100).toFixed(1)} %, sideways 90th pct ${(p90X * 100).toFixed(1)} %, worst of all ${(worst * 100).toFixed(1)} % (the old face-centring maths would move it up to ${(oldWorst * 100).toFixed(1)} %)`);
  // the opener: blurred, then sharp
  const sh = async (f, t) => sharp(await grayAt(f, t, W, H), W, H);
  const o0 = (await sh(rend, 0.04)) / (await sh(src30, 0.04)), o1 = (await sh(rend, 0.9)) / (await sh(src30, 0.9));
  ok(`${label}: the opener starts blurred and settles sharp (sharpness vs the un-zoomed frame)`, o0 < 0.45 && o1 > 0.8, `frame 1: ${(o0 * 100).toFixed(0)} % of the source's sharpness, at 0.9 s: ${(o1 * 100).toFixed(0)} %`);
  return { moves, cam, rend, src30, clips };
}

/** Contact sheet: the opener, then before / after joins and a word step, labelled with the time and the zoom. */
async function sheet(file, src, moves, cam, W, H, out) {
  const font = path.join(ROOT, 'assets', 'fonts', 'Inter-Variable.ttf').replace(/\\/g, '/').replace(':', '\\:');
  const js = cam.jumps.filter((j) => j.t < 29).slice(0, 7), st = moves.find((m) => m.kind === 'step' && m.from < 29);
  const ts = [['src 0.04', 0.04, src], ['0.04', 0.04], ['0.3', 0.3], ['0.7', 0.7], ...js.flatMap((j) => [[`${(j.t - 0.12).toFixed(2)} before`, j.t - 0.12], [`${(j.t + 0.12).toFixed(2)} after ${j.level}`, j.t + 0.12]]), ...(st ? [[`${(st.from - 0.2).toFixed(2)} pre-step`, st.from - 0.2], [`${(st.from + 0.3).toFixed(2)} step`, st.from + 0.3]] : [])];
  const tw = W > H ? 320 : 180, th = Math.round(tw * H / W / 2) * 2, dir = path.join(OUT, `sheet-${path.basename(out, '.jpg')}`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  for (const [i, [lab, t, f]] of ts.entries()) {
    const z = MV.zoomAt(moves, t).z.toFixed(3);
    await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', t.toFixed(3), '-i', f || file, '-frames:v', '1', '-vf', `scale=${tw}:${th},drawtext=fontfile='${font}':text='${lab} ×${f ? '1' : z}':x=6:y=6:fontsize=${Math.round(tw / 14)}:fontcolor=white:box=1:boxcolor=black@0.6`, path.join(dir, `f${String(i).padStart(2, '0')}.png`)]);
  }
  const cols = W > H ? 6 : 9, rows = Math.ceil(ts.length / cols);
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-framerate', '1', '-i', path.join(dir, 'f%02d.png'), '-vf', `tile=${cols}x${rows}:padding=4:color=gray`, '-frames:v', '1', '-q:v', '3', out]);
  return fs.existsSync(out);
}

try {
  // the test style: rules on (a reel style would ship a moves.json like this)
  fs.rmSync(SDIR, { recursive: true, force: true }); fs.mkdirSync(SDIR, { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'preset.json'), JSON.stringify({ name: STYLE, label: 'M30 camera test', extends: 'default', status: 'draft', about: 'test only (deleted by m30-camera-test)' }, null, 2));
  fs.writeFileSync(path.join(SDIR, 'moves.json'), JSON.stringify({ rules: true, punchPerMin: 12 }, null, 2));

  // ---------- 1. the default style: the suggested moves are exactly what they were before M30 ----------
  copyJob(T9);
  const before = rj(path.join(ROOT, 'engine', 'test', 'm30-default-moves.json')), same = [];   // taken before the M30 change
  for (const lvl of ['normal', 'gentle', 'lots', 'off']) {
    setGfx(T9, (c) => { delete c.moves; if (lvl === 'normal') delete c.movesLevel; else c.movesLevel = lvl; });
    const r = await MV.movesSuggestJob(T9, { replace: true });
    same.push([lvl, JSON.stringify(r.moves) === JSON.stringify(before[lvl].moves), r.moves.length, r.camera.rules]);
  }
  ok('default style: the suggested moves are byte-identical to before M30 at every zoom level (normal / gentle / lots / off)', same.every((s) => s[1] && s[3] === false), same.map((s) => `${s[0]} ${s[2]}${s[1] ? '' : ' DIFFERENT'}`).join(' · '));
  const dset = await MV.moveSettings(TD(T9));
  ok('default style: moves settings come through the settings layer with rules off and the old 1.5/min rate', dset.rules === false && dset.punchPerMin === 1.5 && fs.existsSync(path.join(ROOT, 'presets', 'default', 'moves.json')));
  setGfx(T9, (c) => { delete c.moves; delete c.movesLevel; });

  // ---------- 2. 9:16 with the rules ----------
  const A = await caseFor(T9, '9x16', 540, 960);
  // the zoom level scales the rules (M29 Guide look "zoom")
  setGfx(T9, (c) => { c.movesLevel = 'gentle'; });
  const g = (await MV.movesSuggestJob(T9, { replace: true })).moves;
  setGfx(T9, (c) => { c.movesLevel = 'off'; });
  const o = (await MV.movesSuggestJob(T9, { replace: true })).moves;
  setGfx(T9, (c) => { c.movesLevel = 'lots'; });
  const l = (await MV.movesSuggestJob(T9, { replace: true })).moves;
  const mx = (ms, k) => Math.max(0, ...ms.filter((m) => m.kind === k).map((m) => m.scale));
  ok('zoom level: gentle shrinks the punches (×0.6), lots grows them, off = no moves', mx(g, 'punch') < mx(A.moves, 'punch') && Math.abs(mx(g, 'punch') - 1.09) < 0.011 && mx(l, 'punch') > mx(A.moves, 'punch') && o.length === 0 && g.filter((m) => m.kind === 'step').length <= A.moves.filter((m) => m.kind === 'step').length, `max punch normal ${mx(A.moves, 'punch')}, gentle ${mx(g, 'punch')}, lots ${mx(l, 'punch')}; off ${o.length} moves`);
  setGfx(T9, (c) => { delete c.movesLevel; });
  await MV.movesSuggestJob(T9, { replace: true });

  // ---------- 3. the headroom fix: pinned zoom, the face moves where it says, the head is never cut ----------
  {
    const { computeHead } = await import('../lib/head.mjs');
    const tl = rj(path.join(TD(T9), 'timeline.json')), F = rj(path.join(TD(T9), 'analysis', 'faces.json')), head = computeHead(F);
    const results2 = [];
    for (const [tgt, pin] of [[0.32, 'top'], [0.17, 'bottom']]) {
      const S = { ...MV.MOVES_DEFAULTS, rules: true, opener: { on: false }, wordSteps: { on: false }, headroom: { on: true, headTop: tgt, max: 1.4, maxTotal: 1.5 } };
      const p = MV.planCamera({ tl, fps: 25, duration: 106.68, F, head, S });
      const fr = p.frame, mvs = p.moves.filter((m) => m.kind === 'frame');   // the frame alone, to measure it cleanly
      const out = path.join(OUT, `headroom-${pin}.mp4`);
      if (!fr) { results2.push([pin, null, 1, 0, false, 1]); continue; }
      const rr = await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-t', '8', '-i', path.join(TD(T9), 'conform', 'cut.mp4'), '-filter_complex', `[0:v]${MV.movesFilter(mvs, 540, 960, 25)}[v]`, '-map', '[v]', '-an', '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', out]);
      if (!fs.existsSync(out)) { console.log(`  headroom ${pin}: render failed: ${rr.code} ${(rr.stderr || '').slice(0, 300)}`); results2.push([pin, fr, 1, 0, false, 1]); continue; }
      const fz = await faceTrack(out, `hr-${pin}`), f0 = F.frames.filter((x) => x.t < 8);
      const pairs = fz.frames.map((f, i) => [eyeOf(f0[i]), eyeOf(f)]).filter(([a, b]) => a && b);
      const predErr = Math.max(...pairs.map(([a, b]) => Math.abs((fr.oy + (a.top - fr.oy) * fr.scale) - b.top)));
      const topAfter = head.headTop * fr.scale + fr.oy * (1 - fr.scale);
      results2.push([pin, fr, predErr, topAfter, (fr.oy === 0) === (pin === 'top'), head.chinLow * fr.scale + fr.oy * (1 - fr.scale)]);
    }
    ok('headroom: head too high → zoom pinned at the top moves the person down; too much room above → pinned at the bottom moves them up; measured face top within 2 % of the prediction; head never cut (top ≥ 0, chin ≤ 0.99)', results2.every(([, fr, e, top, pinOk, chin]) => fr && pinOk && e < 0.02 && top >= 0 && chin <= 0.99), results2.map(([pin, fr, e, top]) => `${pin}: ×${fr?.scale} head top → ${(top * 100).toFixed(0)} % (measured within ${(e * 100).toFixed(1)} %)`).join(' · '));
  }

  // ---------- 4. 16:9: the same take, the speaker in the left third of a 960×540 frame ----------
  copyJob(T16);
  {
    const cut = path.join(TD(T16), 'conform', 'cut.mp4'), wide = path.join(OUT, 'cut-16x9.mp4');
    await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', path.join(SRC, 'conform', 'cut.mp4'), '-filter_complex', '[0:v]split[a][b];[a]scale=960:540:force_original_aspect_ratio=increase,crop=960:540,gblur=sigma=24,eq=brightness=-0.08[bg];[b]scale=-2:540[fg];[bg][fg]overlay=120:0,format=yuv420p[v]', '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-c:a', 'copy', wide]);
    fs.rmSync(cut, { force: true }); fs.copyFileSync(wide, cut);
    const tf = path.join(TD(T16), 'timeline.json'), tl = rj(tf); tl.width = 960; tl.height = 540; fs.writeFileSync(tf, JSON.stringify(tl, null, 2));
    const ff = await faceTrack(cut, '16x9-cut'); fs.writeFileSync(path.join(TD(T16), 'analysis', 'faces.json'), JSON.stringify({ ...ff, key: 'm30-test' }));
    fs.rmSync(path.join(TD(T16), 'analysis', 'head.json'), { force: true });
  }
  const B = await caseFor(T16, '16x9', 960, 540);

  // ---------- 5. contact sheets (look at them) ----------
  const s9 = await sheet(A.rend, A.src30, A.moves, A.cam, 540, 960, path.join(OUT, 'sheet-9x16.jpg'));
  const s16 = await sheet(B.rend, B.src30, B.moves, B.cam, 960, 540, path.join(OUT, 'sheet-16x9.jpg'));
  ok('contact sheets written (opener, before/after joins, a word step; 9:16 + 16:9)', s9 && s16, path.join(OUT, 'sheet-9x16.jpg'));

  // ---------- 6. the graphics build takes the rule moves (the composite = what the export repeats) ----------
  if (!process.env.M30_SKIP_GFX) {
    const { gfxBuild } = await import('../lib/gfx.mjs');
    const r = await gfxBuild(T9, {});
    const comp = path.join(TD(T9), 'conform', 'cut-gfx.mp4');
    const spec = rj(path.join(TD(T9), 'gfx', 'spec.json'));
    const pm = spec.moves.find((m) => m.kind === 'punch' && !spec.graphics.some((x) => x.on < m.to && m.from < x.off));
    let zc = 99, zu = 0;
    if (pm && fs.existsSync(comp)) {
      const t = +(pm.from + 0.5).toFixed(2), c = MV.cropAt(spec.moves, t, 540, 960), base = path.join(TD(T9), 'conform', 'cut.mp4');
      const ref = await cropRef(base, t, c, 540, 960);
      const cg = await grayAt(comp, t, 540, 960), un = await grayAt(base, t, 540, 960), band = 540 * Math.round(960 * 0.22);
      zc = diff(cg.subarray(0, band), ref.subarray(0, band)); zu = diff(cg.subarray(0, band), un.subarray(0, band));
    }
    ok('graphics build: passes with the rule moves, and the composite shows the eye-anchored punch (top band = the shared crop, not the un-zoomed picture)', r.pass && !r.errors.some((e) => e.check === 'moves') && zc < 10 && zu > 2 * zc, `${r.errors.map((e) => e.msg).join('; ').slice(0, 200)} · vs zoomed ${zc.toFixed(2)}, vs un-zoomed ${zu.toFixed(2)}`);
  }
} finally {
  if (!process.env.M30_KEEP) for (const t of [T9, T16]) fs.rmSync(TD(t), { recursive: true, force: true });
  fs.rmSync(SDIR, { recursive: true, force: true });
  const changed = guardFiles.filter((f) => sha(f) !== guard[f]);
  ok('profile.json and the shared fixtures are byte-identical after; the copies and the test style are gone', !changed.length && !fs.existsSync(SDIR) && (process.env.M30_KEEP || ![T9, T16].some((t) => fs.existsSync(TD(t)))), changed.map((f) => path.relative(ROOT, f)).join(', '));
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed  (sheets: ${path.join(OUT, 'sheet-9x16.jpg')}, ${path.join(OUT, 'sheet-16x9.jpg')})`);
process.exit(pass === results.length ? 0 : 1);
