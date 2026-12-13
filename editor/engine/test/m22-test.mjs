// M22 footage moves + B-roll + hook.   node engine/test/m22-test.mjs   (Studio running; job _m15-gfx, its gfx.json restored at the end)
// Done-when: a jump-cut take gets punch-ins and B-roll that preview = render (measured), with the checks working.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, run, readJSON } from '../lib/util.mjs';
import { zoomAt, cropAt, movesFilter, checkMoves, suggestMoves, snapToCut, joinsOf, MOVE_LIMITS } from '../lib/moves.mjs';
import { gfxBuild } from '../lib/gfx.mjs';
import { openBrowser, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm22-test'); fs.mkdirSync(OUT, { recursive: true });
const J = '_m15-gfx', P = (...p) => path.join(ROOT, 'projects', J, ...p);
const gray = async (file, k, vf = '', W = 540, H = 960) => { const ch = []; await run(FFMPEG, ['-v', 'error', '-nostdin', '-i', file, '-vf', `${vf ? vf + ',' : ''}select='eq(n\\,${k})',scale=${W}:${H}`, '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { stdoutStream: (d) => ch.push(d) }); return Buffer.concat(ch); };
const diff = (a, b, y0 = 0, y1 = 1, W = 540) => { const H = a.length / W, r0 = Math.floor(y0 * H), r1 = Math.floor(y1 * H); let s = 0, n = 0; for (let y = r0; y < r1; y++) for (let x = 0; x < W; x++) { s += Math.abs(a[y * W + x] - b[y * W + x]); n++; } return s / n; };

// ---------- 1. the zoom: one set of numbers for the engine (ffmpeg) and the Studio ----------
const mv = [{ kind: 'punch', from: 1, to: 3, scale: 1.2, cx: 0.48, cy: 0.42 }, { kind: 'push', from: 4, to: 6, scale: 1.15, cx: 0.5, cy: 0.4 }, { kind: 'drift', from: 7, to: 12, scale: 1.05, cx: 0.5, cy: 0.4 }];
ok('zoomAt: punch snaps, push eases over 0.6 s, drift is linear, 1 outside', zoomAt(mv, 2).z === 1.2 && Math.abs(zoomAt(mv, 4.6).z - 1.15) < 1e-9 && zoomAt(mv, 4.3).z > 1 && zoomAt(mv, 4.3).z < 1.15 && Math.abs(zoomAt(mv, 9.5).z - 1.025) < 1e-9 && zoomAt(mv, 0.5).z === 1);
{
  const src = P('conform', 'cut.mp4'), out = path.join(OUT, 'zoom.mp4');
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-t', '13', '-i', src, '-vf', movesFilter(mv, 540, 960, 25), '-c:v', 'libx264', '-crf', '12', '-preset', 'veryfast', '-an', out]);
  const ds = [];
  for (const t of [2, 5.5, 9.6]) { const c = cropAt(mv, t, 540, 960), k = Math.round(t * 25); ds.push(diff(await gray(out, k), await gray(src, k, `scale=${Math.round(540 * c.z / 2) * 2}:${Math.round(960 * c.z / 2) * 2}:flags=lanczos,crop=540:960:${Math.round(c.X)}:${Math.round(c.Y)}`))); }
  ok('the ffmpeg zoom (zoompan) matches the shared crop maths within 8 levels', ds.every((d) => d < 8), ds.map((d) => d.toFixed(2)).join(' / '));
}

// ---------- 2. checks ----------
{
  const joins = [4.52, 12.6, 20];
  const bad = checkMoves({ moves: [{ kind: 'punch', from: 1, to: 1.4, scale: 1.5 }, { kind: 'drift', from: 1.2, to: 9, scale: 1.04 }, { kind: 'punch', from: 30, to: 33, scale: 1.1 }], inserts: [{ id: 'I1', on: 40, off: 80, layout: 'full' }], duration: 100, joins, mattes: [{ name: 'B01', on: 31, off: 32 }] });
  const has = (re) => bad.errors.some((e) => re.test(e.msg));
  ok('planted: scale over 1.35, a punch under 0.8 s, overlapping moves, a move in a matte window, speaker under 65 % are refused', has(/outside 1-1.35/) && has(/reads as a glitch/) && has(/overlap$/) && has(/matte window/) && has(/speaker on screen 60 %/), bad.errors.map((e) => e.check).join(','));
  const fine = checkMoves({ moves: [{ kind: 'punch', from: 4.52, to: 8, scale: 1.12 }], inserts: [{ id: 'I1', on: 12.6, off: 20, layout: 'split' }], hook: { lines: ['a', 'b'] }, duration: 30, joins });
  ok('a punch on a cut + a split insert covering a jump cut + a hook: no errors', !fine.errors.length, fine.warnings.map((w) => w.msg).join(' | ').slice(0, 160));
  ok('snap onto a cut within 0.3 s (to the frame)', snapToCut(4.4, joins, 25).t === 4.52 && snapToCut(4.0, joins, 25).t === 4.0);
}

// ---------- 3. the build on a real take: moves + hook + inserts, preview composite measured ----------
const gj = P('gfx', 'gfx.json'), saved = fs.readFileSync(gj, 'utf8');
try {
  const tl = await readJSON(P('timeline.json')), F = await readJSON(P('analysis', 'faces.json'));
  const sug = suggestMoves({ tl, fps: 25, duration: 106.68, F });
  const joins = joinsOf(tl, 25);
  ok('suggest: punch-ins at jump cuts, capped at 1.5 a minute, each starting on a cut', sug.filter((m) => m.kind === 'punch').length >= 1 && sug.filter((m) => m.kind === 'punch').length <= Math.floor(106.68 / 60 * MOVE_LIMITS.punchPerMin) && sug.filter((m) => m.kind === 'punch').every((m) => joins.some((j) => Math.abs(j - m.from) < 0.05)), sug.map((m) => `${m.kind}@${m.from}`).join(' '));
  // a synthetic B-roll clip (test pattern, 3 s) for one full and one split insert
  const br = path.join(OUT, 'broll-test.mp4');
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', br]);
  const cfg = JSON.parse(saved), punch = sug.find((m) => m.kind === 'punch');
  const spec0 = await readJSON(P('gfx', 'spec.json'));
  const freeAt = (a, b) => !spec0.graphics.some((g) => g.on < b && a < g.off) && !(a < punch.to && punch.from < b);
  let s1 = 30; while (!freeAt(s1, s1 + 2.4) && s1 < 90) s1 += 0.5;
  let s2 = s1 + 6; while (!freeAt(s2, s2 + 2.4) && s2 < 100) s2 += 0.5;
  cfg.moves = [punch]; cfg.hook = { lines: ['Stop competing on price', 'Explain your product'], until: 3 };
  cfg.inserts = [{ id: 'I1', on: s1, off: s1 + 2.4, file: br, layout: 'full' }, { id: 'I2', on: s2, off: s2 + 2.4, file: br, layout: 'split' }];
  fs.writeFileSync(gj, JSON.stringify(cfg, null, 2));
  const r = await gfxBuild(J, {});
  const spec = await readJSON(P('gfx', 'spec.json'));
  ok('graphics build passes with moves, a hook and two inserts', r.pass, r.errors.map((e) => e.msg).join('; ').slice(0, 200));
  const comp = P('conform', 'cut-gfx.mp4'), base = (() => {   // BE8: the picture the build really drew on (gfx.mjs cutVideo): a grade older than the cut is stale and not used
    const m = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : -1), cut = P('conform', 'cut.mp4'), pol = P('conform', 'cut-polished.mp4'), gr = P('conform', 'cut-graded.mp4');
    const polOk = m(pol) >= m(cut); return m(gr) >= Math.max(m(cut), polOk ? m(pol) : -1) ? gr : polOk ? pol : cut; })();
  // hook on frame 0 (top region changes), gone after 3 s
  const hy0 = spec.graphics.find((g) => g.id === 'HOOK').placed.y / spec.H, hy1 = hy0 + spec.graphics.find((g) => g.id === 'HOOK').placed.h / spec.H;
  // BE8: a frame with a caption in the hook's band can't show the hook is gone (captions jump above the head when the face sits low)
  const capInBand = (t) => (spec.captions?.phrases || []).some((p) => p.box && p.s <= t + 0.1 && p.e >= t - 0.1 && p.box.y < hy1 * spec.H && p.box.y + p.box.h > hy0 * spec.H);
  const h0 = diff(await gray(comp, 0), await gray(base, 0), hy0, hy1), hk = (() => { for (let t = 3.2; t < 30; t += 0.2) if (!spec.graphics.some((g) => g.id !== 'HOOK' && g.on <= t + 0.1 && g.off >= t - 0.1) && !cfg.moves.some((m) => m.from <= t && t < m.to) && !capInBand(t)) return Math.round(t * 25); return 100; })(), h4 = diff(await gray(comp, hk), await gray(base, hk), hy0, hy1);
  ok('hook block on screen from frame 1, gone after its 3 s', h0 > 15 && h4 < 6, `hook band change ${h0.toFixed(1)} at frame 0, ${h4.toFixed(1)} at frame ${hk}`);
  // the punch: the composite equals the base zoomed by the crop maths (where no graphic or caption is: the top 22 %)
  const tk = punch.from + 1, ck = cropAt([punch], tk, 540, 960), kk = Math.round(tk * 25);
  const zref = await gray(base, kk, `scale=${Math.round(540 * ck.z / 2) * 2}:${Math.round(960 * ck.z / 2) * 2}:flags=lanczos,crop=540:960:${Math.round(ck.X)}:${Math.round(ck.Y)}`);
  const zc = diff(await gray(comp, kk), zref, 0, 0.22), zu = diff(await gray(comp, kk), await gray(base, kk), 0, 0.22);
  ok('punch-in in the composite = the base zoomed by the shared crop (and clearly not the un-zoomed base)', zc < 10 && zu > 2 * zc, `vs zoomed ${zc.toFixed(2)}, vs un-zoomed ${zu.toFixed(2)}`);
  // full insert: the composite is the conformed B-roll (top band, above captions); split: top half B-roll, bottom half the face
  const i1 = spec.broll.find((x) => x.id === 'I1'), i2 = spec.broll.find((x) => x.id === 'I2');
  const k1 = Math.round((i1.on + 1) * 25), b1 = await gray(P('gfx', 'broll', 'I1.mp4'), 25);
  const cb1 = diff(await gray(comp, k1), b1, 0, 0.22), cbase1 = diff(await gray(comp, k1), await gray(base, k1), 0, 0.22);
  ok('full-frame B-roll: the composite shows the conformed insert, not the speaker (snapped onto cuts when within 0.3 s)', cb1 < 16 && cb1 < 0.4 * cbase1, `vs insert ${cb1.toFixed(2)}, vs speaker ${cbase1.toFixed(2)} · ` + `window ${i1.on}-${i1.off}${i1.snapped ? ' (snapped)' : ''}`);
  const k2 = Math.round((i2.on + 1) * 25), b2 = await gray(P('gfx', 'broll', 'I2.mp4'), 25, '', 540, 480);
  const c2 = await gray(comp, k2), top = c2.subarray(0, 540 * 480);
  const faceRef = await gray(base, k2, `crop=iw:ih/2:0:ih*${i2.y0}`, 540, 480), bottom = c2.subarray(540 * 480);
  // the band above the caption (M23: a caption over bright B-roll gets a scrim box, which is not the insert)
  const tb = diff(top, b2, 0, 0.3), tbase = diff(top, (await gray(base, k2)).subarray(0, 540 * 480), 0, 0.3);
  ok('split B-roll: top half the insert, bottom half the face (re-framed)', tb < 16 && tb < 0.4 * tbase && diff(bottom, faceRef, 0, 0.5) < 10, `top ${tb.toFixed(2)}, bottom ${diff(bottom, faceRef, 0, 0.5).toFixed(2)}`);
  const m1 = await readJSON(P('gfx', 'broll', 'I1.mp4.json'));
  ok('the insert was conformed: 3 s clip fits the 2.4 s window, brightness pulled toward the speaker', m1 && Math.abs(m1.need - 2.4) < 0.05 && m1.applied && Math.abs(m1.applied.brightness) <= 0.12, JSON.stringify(m1?.applied));
  const rev = fs.readFileSync(P('gfx-review.md'), 'utf8');
  ok('gfx-review.md reports the moves, inserts, speaker share and hook', /Footage moves \(M22\)/.test(rev) && /speaker on screen \d+ %/.test(rev) && /hook "/.test(rev));
  // ---------- 4. the Studio plays the same moves and inserts live ----------
  const B = await openBrowser({ port: 9336 });
  try {
    const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
    await B.go(`http://127.0.0.1:${PORT}/#/review/${J}`); await B.until(`window.__benefic?.S.B?.gfx?.moves?.length`, 20000); await sleep(800);
    const lv = await B.js(`const M = __benefic; M.seek(${tk}); const z = M.movesAt(${tk}); M.seek(${i1.on + 1}); return { z, broll: M.S.B.gfx.broll.length }`);
    ok('Studio: the live edit has the same zoom at the same moment, and the inserts', Math.abs(lv.z.z - ck.z) < 1e-9 && Math.abs(lv.z.X * 540 - ck.X) < 1 && lv.broll === 2, JSON.stringify(lv));
    await sleep(1500); await B.shot(path.join(OUT, 'studio-insert.png'));
    ok('no console errors', !B.errors.length, B.errors.slice(0, 2).join(' | '));
  } finally { B.close(); }
} finally { fs.writeFileSync(gj, saved); }

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed  (gfx.json restored; run benefic gfx ${J} to rebuild its composite without the test moves)`);
process.exit(pass === results.length ? 0 : 1);
