// M10 test: prove the QA checker works by planting defects in a copy of the finished video (Club rule: plant a problem).
//   node engine/test/qa-test.mjs [job]
// Plants: 0.4 s of black at 40 s, a 1.5 s freeze at 60 s, a 2-frame flash (frames from 10 s) at 85 s, the sound 160 ms late,
//   and 0.44 s of lost sound inside the spoken word "technology" (62.68-63.20 s): the camera heard speech there, so it must FAIL.
//   (The clean cut has a gated-mic pause inside a stretched "discount." at 57.5 s: the camera was quiet, so it is only a CHECK.)
// Each must be found at the right time; the clean video must pass with lip sync within ±60 ms.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const qa = (extra = []) => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'qa', JOB, '--json', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  return JSON.parse(r.stdout);
};
const clean = qa();
check('clean video passes', clean.pass, clean.issues.filter((x) => x.sev === 'fail').map((x) => `${x.kind} ${x.t}s`).join(', ') || `${clean.checks} check(s) to look at`);
check('clean video: lip sync within ±60 ms', clean.sync && Math.abs(clean.sync.lagMs) <= 60, clean.sync ? `${clean.sync.lagMs} ms (${clean.sync.agree}/${clean.sync.of} windows agree)` : 'not measured');

const src = path.join(P, 'qa.json') && JSON.parse(fs.readFileSync(path.join(P, 'qa', 'qa.json'), 'utf8')).video;
const bad = path.join(ROOT, '.cache', 'tmp', 'qa-defects.mp4');
const tl = JSON.parse(fs.readFileSync(path.join(P, 'timeline.json'), 'utf8'));
const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1), dur = tl.frames / fps;
const fr = (t) => Math.round(t * fps);
const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', path.join(P, src), '-filter_complex',
  `[0:v]split[a][b];[a][b]freezeframes=first=${fr(60)}:last=${fr(61.5)}:replace=${fr(60)}[f1];[f1]split[c][d];[c][d]freezeframes=first=${fr(85)}:last=${fr(85) + 1}:replace=${fr(10)}[f2];` +
  `[f2]drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,40,40.4)'[v];[0:a]adelay=160|160,atrim=0:${dur.toFixed(3)},volume=0:enable='between(t,62.72,63.16)'[au]`,
  '-map', '[v]', '-map', '[au]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', bad], { encoding: 'utf8' });
if (r.status !== 0) { console.log(r.stderr); process.exit(1); }
const b = qa(['--video', bad]);
const found = (kind, t, tol) => b.issues.find((x) => x.kind === kind && x.sev === 'fail' && (t == null || Math.abs(x.t - t) <= tol));
check('planted black frames found', !!found('black', 40, 0.2), found('black', 40, 0.2)?.msg);
check('planted freeze found', !!found('frozen', 60.5, 0.8), found('frozen', 60.5, 0.8)?.msg);
check('planted 2-frame flash found', !!found('flash', 85, 0.2), found('flash', 85, 0.2)?.msg);
check('planted dropout inside a spoken word found (the camera heard speech there)', !!found('dropout', 62.68, 0.2), found('dropout', 62.68, 0.2)?.msg);
check('the gated-mic pause in the clean cut is a CHECK, not a fail', clean.issues.some((x) => x.kind === 'dropout' && x.sev === 'check' && /noise-gated/.test(x.msg)) && !clean.issues.some((x) => x.kind === 'dropout' && x.sev === 'fail'));
check('planted 160 ms sound delay found', !!found('lip-sync') && Math.abs(b.sync.lagMs - 160) <= 50, b.sync ? `measured +${b.sync.lagMs} ms` : 'not measured');
check('ffmpeg cross-check agrees on the planted black and freeze (M14)', b.crosscheck && b.crosscheck.black.matched >= 1 && b.crosscheck.frozen.matched >= 1, b.crosscheck ? JSON.stringify(b.crosscheck) : 'no cross-check');
check('clean video: ffmpeg cross-check sees no black or freeze', clean.crosscheck && clean.crosscheck.black.ffmpeg === 0 && clean.crosscheck.frozen.ffmpeg === 0, clean.crosscheck ? JSON.stringify(clean.crosscheck) : '');
check('nothing else fails', b.issues.filter((x) => x.sev === 'fail').length === 5, b.issues.filter((x) => x.sev === 'fail').map((x) => `${x.kind} ${x.t}s`).join(', '));
qa();   // leave the job's QA files from the clean video
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed.`);
process.exit(fails ? 1 : 0);
