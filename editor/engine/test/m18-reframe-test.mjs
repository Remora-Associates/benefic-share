// M18 auto-reframe, measured against a known path. Needs the _test-reframe job cut (see the session log for how its two
// sources were made: a real 40 s talk composited into 1920x1080 along X(t) below, and a screen recording with a pointer on CX(t)).
//   node engine/test/m18-reframe-test.mjs
// Done-when: the reframe keeps the face in frame with no jitter.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { keyAt, pathStats } from '../lib/reframe.mjs';
import { py } from '../lib/precision.mjs';
import { decodePng } from '../lib/png.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const JOB = '_test-reframe', P = path.join(ROOT, 'projects', JOB), OUT = path.join(PATHS.tmp, 'm18-reframe'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const tl = await readJSON(path.join(P, 'timeline.json'));
const fps = 25, SW = 1920;
// the generators' paths (source pixels, 1920 wide; t = source seconds)
const X = (t) => (t < 10 ? 576 + t * 28.8 : t < 20 ? 864 + (t - 10) * 57.6 : t < 30 ? 384 + 12 * Math.sin(2 * Math.PI * t) : 384);   // centre of the talker's strip
const CX = (t) => 9 + (t < 6 ? 300 : t < 14 ? 300 + (t - 6) * 162.5 : t < 20 ? 1600 : t < 26 ? 1600 - (t - 20) * 116.67 : 900);     // pointer centre
const talk = tl.tracks.V1.find((v) => v.clip.includes('wide-talk')), scr = tl.tracks.V1.find((v) => v.clip.includes('screen'));
ok('the cut is 9:16 at the preview size and both segments carry a reframe', tl.width === 540 && tl.height === 960 && talk?.reframe && scr?.reframe, `${tl.width}x${tl.height}, ${talk?.reframe?.mode} / ${scr?.reframe?.mode}`);

// 1. face: the talker's face region (strip centre ± 110 px: the face is ~190 px wide at 1080 tall) inside the crop on every frame
{
  const rf = talk.reframe, n = talk.srcOut - talk.srcIn, cwPx = rf.cw * SW;
  let inside = 0, worst = Infinity, tot = 0;
  for (let k = 0; k < n; k++) {
    const t = (talk.srcIn + k) / fps, x0 = keyAt(rf.keys, k) * SW, c = X(t);
    if (Math.abs(t - 20) < 0.08) continue;   // the cut frame itself
    tot++; const m = Math.min(c - 110 - x0, x0 + cwPx - (c + 110)); worst = Math.min(worst, m); if (m >= 0) inside++;
  }
  ok('face region inside the 9:16 crop on every frame (drift, fast move, sway, second face)', inside === tot, `${inside}/${tot} frames, tightest margin ${worst.toFixed(0)} px of ${cwPx.toFixed(0)}`);
  const st = pathStats(rf, n, fps);
  ok('no jitter: the camera never reverses while moving, and stays under the speed limit', st.reversals === 0 && st.maxSpeed <= 0.95, `${st.reversals} reversals, max ${st.maxSpeed} crop widths/s`);
  const sway = st.xs.slice(Math.round(20.5 * fps) - talk.srcIn, Math.round(30 * fps) - talk.srcIn).map((x) => x * SW);
  ok('the dead zone holds through the ±12 px sway (20.5-30 s): the crop does not move', Math.max(...sway) - Math.min(...sway) < 1, `range ${(Math.max(...sway) - Math.min(...sway)).toFixed(2)} px`);
  const k20 = 20 * fps - talk.srcIn, jump = Math.abs(st.xs[k20] - st.xs[k20 - 1]) * SW, before = Math.abs(st.xs[k20 - 1] - st.xs[k20 - 3]) * SW;
  ok('the camera cut at 20 s is a cut in the crop too (found as a shot change; no pan across it)', (rf.shots || []).includes(k20) && jump > 300 && before < 10, `shots ${JSON.stringify(rf.shots)}, jump ${jump.toFixed(0)} px, 2 frames before ${before.toFixed(1)} px`);
  const late = st.xs.slice(Math.round(31 * fps) - talk.srcIn).map((x) => x * SW + cwPx / 2);
  ok('a second, smaller face (30-40 s, at x≈1560) does not steal the crop', late.every((c) => Math.abs(c - 384) < 150), `crop centre ${Math.min(...late).toFixed(0)}-${Math.max(...late).toFixed(0)} px (talker at 384)`);
  // lag: during the fast move (10-20 s) the face stays within the dead zone of the crop centre. The face is not at the strip's
  // centre: its offset is measured where the camera has settled on it (31-40 s, the crop starts on the face's median there)
  const faceOff = late.reduce((p, c) => p + c, 0) / late.length - 384;
  const lagOk = Array.from({ length: Math.round(8 * fps) }, (_, j) => { const k = Math.round(11 * fps) + j - talk.srcIn; const t = (talk.srcIn + k) / fps; return Math.abs(keyAt(rf.keys, k) * SW + cwPx / 2 - (X(t) + faceOff)); });
  ok('during the fast move the face stays within the dead zone (no lag beyond it)', Math.max(...lagOk) <= rf.cw * SW * 0.2 + 12, `max offset ${Math.max(...lagOk).toFixed(0)} px (dead zone ${(rf.cw * SW * 0.2).toFixed(0)}; face sits ${faceOff.toFixed(0)} px from its strip centre)`);
  console.log(`  path: ${rf.keys.length} keys for ${n} frames`);
}
// 2. cursor
{
  const rf = scr.reframe, n = scr.srcOut - scr.srcIn, cwPx = rf.cw * SW;
  let inside = 0;
  for (let k = 0; k < n; k++) { const t = (scr.srcIn + k) / fps, x0 = keyAt(rf.keys, k) * SW, c = CX(t); if (c - 12 >= x0 && c + 12 <= x0 + cwPx) inside++; }
  const st = pathStats(rf, n, fps);
  ok('screen recording: the pointer stays inside the crop', inside / n >= 0.98, `${inside}/${n} frames (${(inside / n * 100).toFixed(1)} %)`);
  ok('screen recording: no jitter', st.reversals === 0, `${st.reversals} reversals, max ${st.maxSpeed} crop widths/s`);
}
// 3. the render applies exactly these keys (sendcmd timing): a cut frame = the proxy frame cropped at the key, not ±2 frames
{
  const media = await readJSON(path.join(P, 'analysis', 'media.json'));
  const prox = path.join(P, media.assets.find((a) => a.id === talk.clip).outputs.proxy);
  const k = Math.round(15 * fps) - talk.srcIn, rec = talk.recIn + k;   // mid fast move: the crop moves ~2.3 proxy px per frame
  const grab = async (file, vf, out) => { await runOk(FFMPEG, ['-v', 'error', '-y', '-i', file, '-map', '0:v', '-vf', vf, '-fps_mode', 'passthrough', '-frames:v', '1', '-pix_fmt', 'rgb24', out], 'frame'); return decodePng(fs.readFileSync(out)); };   // passthrough: a cfr image output hands back the wrong frame for select
  const cut = await grab(path.join(P, 'conform', 'cut.mp4'), `select=eq(n\\,${rec}),scale=180:320`, path.join(OUT, 'cut.png'));
  const err = async (dk) => {
    const x = Math.round(keyAt(talk.reframe.keys, k + dk) * 960), cw = Math.round(talk.reframe.cw * 960 / 2) * 2;
    const ref = await grab(prox, `select=eq(n\\,${talk.srcIn + k}),crop=${cw}:540:${x}:0,scale=180:320`, path.join(OUT, `ref${dk}.png`));
    let s = 0; for (let i = 0; i < ref.data.length; i++) s += Math.abs(ref.data[i] - cut.data[i]); return s / ref.data.length;
  };
  const e0 = await err(0), eM = await err(-8), eP = await err(8);
  ok('the rendered crop is the keyed crop (closer than the crop 8 frames off either side)', e0 < eM && e0 < eP && e0 < 6, `mean diff ${e0.toFixed(2)} vs ${eM.toFixed(2)} / ${eP.toFixed(2)}`);
}
// 4. independent: YuNet on the rendered 9:16 cut (every 2nd frame): the face is found and never touches the frame edge
{
  const spec = path.join(OUT, 'scan-in.json'), out = path.join(OUT, 'scan.json');
  fs.writeFileSync(spec, JSON.stringify({ fps, ranges: [[talk.recIn, talk.recOut - 1]], step: 2 }));
  await py(['facescan.py', path.join(P, 'conform', 'cut.mp4'), spec, out, FFMPEG], 'scan the cut');
  const fr = JSON.parse(fs.readFileSync(out, 'utf8')).frames.filter((f) => Math.abs((f.n - talk.recIn + talk.srcIn) / fps - 20) > 0.1);
  const found = fr.filter((f) => f.face), edge = found.filter((f) => f.box[0] < 0.02 || f.box[0] + f.box[2] > 0.98);
  ok('in the rendered cut a face is found on ≥ 98 % of talk frames and never at the edge', found.length / fr.length >= 0.98 && !edge.length, `${found.length}/${fr.length} with a face, ${edge.length} at the edge`);
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
