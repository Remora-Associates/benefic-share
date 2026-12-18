// M47 motion meter: (1) on the 3 M44d reels the cut count agrees with M44d (ours 34 / 43 / 43) within ±2; (2) a planted
// 20-frame freeze and a 1-frame pop in a made-up clip are found at the right frame, and a planted pan is found as a camera
// move; (3) the coupons reel's panels get numbers (read only: written to .cache/tmp/m4x); (4) folder mode + the CLI.
//   node engine/test/m47-motion-test.mjs   (reels: .cache/tmp/m4x/reels/<id>.mp4, downloaded once with the venv's yt-dlp)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, FFMPEG, runOk } from '../lib/util.mjs';
import { motionVideo, motionJob, motionFolder } from '../lib/motion.mjs';
import { tally, OUT } from './m4x-harness.mjs';

const { ok, done } = tally();
const D47 = path.join(OUT, 'm47'); fs.mkdirSync(D47, { recursive: true });

// ---- 1. the M44d reels ----
const REELS = { Dgj84PGzm13: 34, DfSj8X7yc6B: 43, DfXlEZLyTkt: 43 }, RD = path.join(OUT, 'reels'); fs.mkdirSync(RD, { recursive: true });
for (const [id, want] of Object.entries(REELS)) {
  const f = path.join(RD, `${id}.mp4`);
  if (!fs.existsSync(f)) spawnSync(path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'python.exe'), ['-m', 'yt_dlp', '-q', '--no-warnings', '-f', 'bv*[vcodec^=avc1]+ba/b', '--merge-output-format', 'mp4', '-o', f, `https://www.instagram.com/reel/${id}/`], { stdio: 'ignore' });
  if (!fs.existsSync(f)) { ok(`${id}: reel available`, false, 'download failed'); continue; }
  const R = await motionVideo(f, { outDir: D47 });
  ok(`${id}: ${R.cuts.length} cuts vs M44d ${want} (±2)`, Math.abs(R.cuts.length - want) <= 2, R.summary);
}

// ---- 2. planted clip: a square sliding 3 px/f over a dot grid; frames 50-69 frozen; frame 90 a one-frame square ----
const PW = 540, PH = 960, N = 150, raw = path.join(D47, 'planted.rgb'), planted = path.join(D47, 'planted.mp4');
{
  const fd = fs.openSync(raw, 'w'), fr = Buffer.alloc(PW * PH * 3);
  for (let k = 0; k < N; k++) {
    fr.fill(16); for (let y = 20; y < PH; y += 40) for (let x = 20; x < PW; x += 40) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) fr.fill(90, ((y + j) * PW + x + i) * 3, ((y + j) * PW + x + i) * 3 + 3);
    const pos = k < 50 ? 3 * k : k < 70 ? 3 * 49 : 3 * (k - 20), sx = 20 + pos, sy = 200;
    for (let y = sy; y < sy + 120; y++) fr.fill(235, (y * PW + sx) * 3, (y * PW + sx + 120) * 3);
    if (k === 90) for (let y = 700; y < 800; y++) fr.fill(240, (y * PW + 40) * 3, (y * PW + 140) * 3);
    fs.writeSync(fd, fr);
  }
  fs.closeSync(fd);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${PW}x${PH}`, '-r', '30', '-i', raw, '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', planted], 'planted clip');
  fs.rmSync(raw, { force: true });
  const R = await motionVideo(planted, { outDir: D47 });
  const fz = R.stillness.runs.find((s) => Math.abs(s.at * 30 - 50) <= 1);
  ok('planted 20-frame freeze found at frame 50', !!fz && fz.frames >= 19 && fz.frames <= 21, fz ? `still ${fz.at}-${fz.to} s (${fz.frames} f)` : `runs: ${JSON.stringify(R.stillness.runs)}`);
  const ds = R.deadStops.find((e) => Math.abs(e.frame - 50) <= 1);
  ok('the freeze reads as a dead stop at frame 50', !!ds, ds ? `${ds.at} s ${ds.where}` : R.deadStops.map((e) => e.frame).join(','));
  const pop = R.pops.find((e) => Math.abs(e.frame - 90) <= 1);
  ok('planted 1-frame pop found at frame 90 (bottom left)', !!pop && /bottom|middle/.test(pop.where) && /left/.test(pop.where), pop ? `${pop.at} s ${pop.where}, ${pop.frames}-frame spike` : R.pops.map((e) => e.frame).join(','));
  ok('no other pops in the planted clip', R.pops.length === 1, R.pops.map((e) => `${e.frame} ${e.where}`).join(', '));
  ok('strip PNG written (1600×500)', !!R.strip && fs.existsSync(R.strip) && fs.readFileSync(R.strip).readUInt32BE(16) === 1600 && fs.readFileSync(R.strip).readUInt32BE(20) === 500);
}
// a pan: a 2-second crop moving right across a test pattern
{
  const pan = path.join(D47, 'planted-pan.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1600x960:r=30:d=3', '-vf', "crop=540:960:x='if(lt(t,1),0,min(1000,(t-1)*500))':y=0", '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', pan], 'pan clip');
  const R = await motionVideo(pan, { outDir: D47, range: [0.5, 3] });
  const m = R.camera.list.find((c) => /pan/.test(c.kind) && c.at >= 0.9 && c.at <= 1.2);
  ok('planted pan found as a camera move starting at 1.0 s', !!m, m ? `${m.at}-${m.to} s ${m.kind} (${m.frames} f)` : JSON.stringify(R.camera.list));
  // S1 review fix (2026-12-13): testsrc2's own diagonal line moves before the pan; a line moving over flat colour is not a pan
  const early = R.camera.list.filter((c) => c.at < 0.95);
  ok('the moving test-pattern line before 1.0 s is not read as a camera move', !early.length, early.length ? JSON.stringify(early) : `${R.camera.list.length} move(s), first at ${R.camera.list[0]?.at} s`);
  // the same pan over a frozen pattern (only the crop moves): found, and nothing before it
  const pan2 = path.join(D47, 'planted-pan-static.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1600x960:r=30:d=0.04', '-vf', "loop=loop=89:size=1:start=0,setpts=N/30/TB,crop=540:960:x='if(lt(t,1),0,min(1000,(t-1)*500))':y=0", '-r', '30', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', pan2], 'static pan clip');
  const R2 = await motionVideo(pan2, { outDir: D47, range: [0.5, 2.9] });
  const m2 = R2.camera.list.find((c) => /pan right/.test(c.kind) && c.at >= 0.95 && c.at <= 1.1);
  ok('pan over a frozen pattern: one pan right from 1.0 s, nothing before', !!m2 && R2.camera.list.every((c) => c.at >= 0.95), JSON.stringify(R2.camera.list));
}

// ---- 3. the coupons reel's panels (read only) ----
{
  const job = 'book-zero-saving-coupons', JD = path.join(ROOT, 'projects', job);
  if (!fs.existsSync(path.join(JD, 'conform', 'cut-gfx.mp4'))) ok('coupons reel present', false);
  else {
    const before = fs.readdirSync(JD, { recursive: true }).length;
    const r = await motionJob(job, { outDir: path.join(D47, 'coupons') });
    ok(`coupons: ${r.beats.length} panels measured`, r.beats.length >= 5 && r.beats.every((b) => Number.isFinite(b.stillness.share) && Number.isFinite(b.events.perMin)), r.beats.map((b) => `${b.beat} still ${Math.round(b.stillness.share * 100)} % longest ${b.stillness.longest?.frames ?? 0} f, ${b.events.perMin} ev/min, ${b.camera.moves} cam`).join(' | '));
    ok('coupons job untouched (outputs in .cache/tmp)', fs.readdirSync(JD, { recursive: true }).length === before);
  }
}

// ---- 4. folder mode + the CLI ----
{
  const fdir = path.join(D47, 'folder'); fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir, { recursive: true });
  fs.copyFileSync(planted, path.join(fdir, 'a.mp4')); fs.copyFileSync(path.join(D47, 'planted-pan.mp4'), path.join(fdir, 'b.mp4'));
  const r = await motionFolder(fdir);
  ok('folder: every video + SUMMARY.md', r.rows.length === 2 && fs.existsSync(path.join(r.outDir, 'SUMMARY.md')));
  const c = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'motion', planted, '--range', '1-4', '--out', path.join(D47, 'cli')], { encoding: 'utf8', cwd: ROOT });
  ok('CLI: benefic motion <video> --range', c.status === 0 && /still runs > 8 f: 1\.667/.test(c.stdout), (c.stdout || c.stderr).split('\n').slice(0, 2).join(' / '));
}
console.log(`      look: ${D47}\\*.motion.png and ${path.join(D47, 'coupons')}\\B*.motion.png`);
done();
