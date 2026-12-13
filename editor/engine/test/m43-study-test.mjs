// M43 creator study from many reels:   node engine/test/m43-study-test.mjs
//   a folder of 5 synthetic 9:16 reels (no transcript): 4 with captions low in the frame and a cut every 2 s, one of them
//   with its captions at the top; the 5th with no captions and a cut every 0.8 s.
//   → one style (presets/zz-test-m43), majority = captions on, ~30 cuts/min; exceptions name reel 5 (no captions, fast
//   cuts) and reel 4 (captions high); the first 3 s measured; 3 distinct things; STYLE.md study block + dated standing
//   rules, a second write adds none; each reel keeps its own numbers in measure.json (the combined medians are separate).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, '.cache', 'tmp', 'm43'), NAME = 'zz-test-m43', PD = path.join(ROOT, 'presets', NAME), FONTS = path.join(ROOT, 'assets', 'fonts');
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
fs.rmSync(TMP, { recursive: true, force: true }); fs.rmSync(PD, { recursive: true, force: true });
const reels = path.join(TMP, 'reels'); fs.mkdirSync(reels, { recursive: true });
const WORDS = ['THE', 'BEST', 'WAY', 'TO', 'SAVE', 'MONEY', 'EVERY', 'SINGLE', 'DAY', 'NOW'];
function reel(file, { cutEvery = 2, captions = true, capY = 0.7 } = {}) {
  const geq = `geq=lum='40+X/W*60+mod(floor(T/${cutEvery}),3)*55':cb=128:cr=128`;
  const caps = captions ? WORDS.map((w, i) => `drawtext=fontfile=Inter-Variable.ttf:text='${w}':fontsize=58:fontcolor=white:borderw=5:bordercolor=black:x=(w-tw)/2:y=h*${capY}-th/2:enable='between(t,${i},${i + 0.98})'`).join(',') : 'null';
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=540x960:r=30:d=10', '-f', 'lavfi', '-i', 'sine=f=220:d=10', '-vf', `format=yuv420p,${geq},${caps},format=yuv420p`, '-c:v', 'libx264', '-crf', '20', '-c:a', 'aac', '-shortest', file], { cwd: FONTS, encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
}
reel(path.join(reels, 'a-reel1.mp4')); reel(path.join(reels, 'b-reel2.mp4')); reel(path.join(reels, 'c-reel3.mp4'));
reel(path.join(reels, 'd-reel4.mp4'), { capY: 0.22 }); reel(path.join(reels, 'e-reel5.mp4'), { cutEvery: 0.8, captions: false });
fs.writeFileSync(path.join(reels, 'notes.txt'), 'not a video');

try {
  const cli = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
  const res = await new Promise((resolve) => { const p = spawn(process.execPath, [cli, 'style', NAME, '--from', reels, '--no-transcript'], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
  ok('benefic style --from <folder> runs', res.code === 0, res.code ? res.o.slice(-600) : '');
  const S = JSON.parse(fs.readFileSync(path.join(PD, 'reference', 'study.json'), 'utf8'));
  ok('the folder gave 5 reels (the .txt skipped)', S.reels === 5 && S.names.length === 5, S.names.join(' | '));
  ok('one style: majority = captions on (4 of 5)', S.majority.captions?.value === true && S.majority.captions.yes === 4, JSON.stringify(S.majority.captions));
  ok('majority cut rate ≈ 30 a minute (a cut every 2 s)', Math.abs(S.majority.cutsPerMin.value - 30) <= 8, S.majority.cutsPerMin.value);
  const ex = (reel, key) => S.exceptions.some((e) => e.reel.includes(reel) && e.key === key);
  ok('exception: reel 5 has no captions', ex('e-reel5', 'captions'), S.exceptions.map((e) => `${e.reel.split(' ')[1]} ${e.key}`).join(', '));
  ok('exception: reel 5 cuts much faster', ex('e-reel5', 'cutsPerMin'));
  ok('exception: reel 4 has its captions high', ex('d-reel4', 'captionY'));
  ok('reels 1-3 break nothing big', !S.exceptions.some((e) => /reel[123]/.test(e.reel) && ['captions', 'cutsPerMin', 'captionY'].includes(e.key)));
  ok('the first 3 s measured on their own (cuts, captions from the first second)', S.opens.length === 5 && S.opening['open.cuts'] && S.opening['open.captions']?.value === true && S.opens[4].captionsAtOnce === false, JSON.stringify(S.opens.map((o) => [o.cuts, o.captionsAtOnce])));
  ok('3 things that make it different (fast cuts among them)', S.distinct.length >= 1 && S.distinct.length <= 3 && S.distinct.some((d) => d.key === 'cutsPerMin'), S.distinct.map((d) => d.say).join(' | '));
  const md = fs.readFileSync(path.join(PD, 'STYLE.md'), 'utf8');
  ok('STYLE.md: the study block with exceptions and the 3 things', /## Study of 5 reels/.test(md) && /### Exceptions/.test(md) && /e-reel5/.test(md) && /### 3 things that make it different/.test(md));
  const today = new Date().toISOString().slice(0, 10);
  ok('STYLE.md: dated standing rules', new RegExp(`## Standing rules[\\s\\S]*- \\(${today}\\) Captions on`).test(md));
  const SS = await import('../lib/stylestudy.mjs');
  const again = await SS.writeStudyMd(path.join(PD, 'STYLE.md'), S, S.names, '2099-01-01');
  const md2 = fs.readFileSync(path.join(PD, 'STYLE.md'), 'utf8');
  ok('a re-study rewrites the block but adds no repeated rule', again.added.length === 0 && (md2.match(/<!-- study:start/g) || []).length === 1 && !/2099-01-01\) Captions/.test(md2));
  const MJ = JSON.parse(fs.readFileSync(path.join(PD, 'reference', 'measure.json'), 'utf8'));
  ok('each reel keeps its own numbers (reel 1 is not overwritten by the combined medians)', MJ.each[0].captions.found === true && MJ.each[4].captions.found === false && MJ.each[0].file !== undefined && MJ.each[0].pacing.cutsPerMin !== MJ.each[4].pacing.cutsPerMin);
  ok('the CLI printed the study', /study of 5 reels/.test(res.o) && /exception/.test(res.o));
} finally {
  if (!process.env.M43_KEEP) { fs.rmSync(PD, { recursive: true, force: true }); fs.rmSync(TMP, { recursive: true, force: true }); }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
