// M39 archive footage inside edits, offline (a synthetic "film" stands in for archive.org):   node engine/test/m39-archive-assets-test.mjs
//   1. an archive option picked on a B-roll beat is cut to the beat's length, inside its one shot (no hard cut, no dissolve),
//      at the job's frame size, silent; the beat map points at the clip and the asset resolves as a video
//   2. --archive-frames replaces the archive options with Claude's own frames (stills from the film); bad specs refuse
//   3. credits carry the archive.org credit line; the hunt report shows the survey sheet
// Throwaway job projects/_test-m39 (plan files COPIED from _m15-gfx, which is compared byte-for-byte after).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, '.cache', 'tmp', 'm39');
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), J = '_test-m39', JD = path.join(ROOT, 'projects', J);
const guard = [sha(path.join(SRC, 'plan', 'beatmap.json')), sha(path.join(SRC, 'plan', 'beatmap.timed.json'))];
fs.rmSync(JD, { recursive: true, force: true }); fs.mkdirSync(path.join(JD, 'plan'), { recursive: true });
fs.writeFileSync(path.join(JD, 'project.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')), job: J }, null, 2));
for (const f of ['beatmap.json', 'beatmap.timed.json']) fs.copyFileSync(path.join(SRC, 'plan', f), path.join(JD, 'plan', f));

// the film: A (testsrc 0-4 s) | hard cut | B (noisy blue 4-9 s) → 2 s dissolve → C (mandelbrot)
const film = path.join(TMP, 'film.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x480:r=24:d=4', '-f', 'lavfi', '-i', 'color=c=0x4060a0:s=640x480:r=24:d=7', '-f', 'lavfi', '-i', 'mandelbrot=s=640x480:r=24',
  '-filter_complex', '[1:v]noise=alls=12:allf=t,format=yuv420p[b];[2:v]trim=duration=6,setpts=PTS-STARTPTS,format=yuv420p[c];[0:v]format=yuv420p[a];[b][c]xfade=transition=fade:duration=2:offset=5[bc];[a][bc]concat=n=2:v=1[v]',
  '-map', '[v]', '-c:v', 'libx264', '-crf', '18', film]);
const rgbAt = (file, t) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=32:32,format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 20 }); const b = r.stdout; let R = 0, G = 0, B = 0; for (let i = 0; i < b.length; i += 3) { R += b[i]; G += b[i + 1]; B += b[i + 2]; } const n = b.length / 3 || 1; return [R / n, G / n, B / n].map(Math.round); };
const probe = (f) => JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', f], { encoding: 'utf8' }).stdout);

try {
  const A = await import('../lib/assets.mjs');
  const { assetRefs } = await import('../lib/assetref.mjs');
  const { CREDIT } = await import('../lib/retro.mjs');
  const ledger = path.join(JD, 'assets', 'assets.json'); fs.mkdirSync(path.dirname(ledger), { recursive: true });
  const films = [{ key: 'a', id: 'synthetic-film', title: 'Synthetic Film', year: '1956', licence: 'Public Domain', licenseurl: 'http://creativecommons.org/licenses/publicdomain/', page: 'https://archive.org/details/synthetic-film', src: film, len: 15 }];

  // 2 first: frames from the "survey" (builds the options the pick uses)
  let refused = ''; try { await A.archiveFrames(J, 'B07=a@6'); } catch (e) { refused = e.message; }
  ok('--archive-frames refuses a beat with no archive films yet', /no archive films/.test(refused), refused);
  fs.writeFileSync(ledger, JSON.stringify({ benefic: 1, slots: { B07: { query: 'blue sky', options: [], pick: null, tried: [], archive: { films, survey: null } } } }));
  const fr = await A.archiveFrames(J, 'B07=a@6.0, a@2');
  ok('two archive options from Claude\'s frames', fr.options.length === 2 && fr.options.every((o) => o.tier === 'archive'), fr.options.map((o) => o.id).join(','));
  ok('each option has a still on disk and a look-sheet', fs.existsSync(path.join(JD, 'assets', 'found', 'B07', '1-archive.jpg')) && fr.sheets.length === 1);
  let bad = ''; try { await A.archiveFrames(J, 'B07=b@3'); } catch (e) { bad = e.message; }
  ok('an unknown film letter refuses and keeps the options', /No film "b"/.test(bad) && JSON.parse(fs.readFileSync(ledger, 'utf8')).slots.B07.options.length === 2, bad);

  // 1. pick B07-1 (t = 6.0 s, inside shot B): B07 runs 27.5-32.544 = 5.044 s; shot B is ~4.9 s, so it is slowed a little
  const need = await A.beatSeconds(J, 'B07');
  ok('the beat length comes from the timed beat map', Math.abs(need - 5.044) < 0.01, need);
  const r = await A.pickOption(J, 'B07-1');
  const clip = path.join(JD, r.asset), P = probe(clip), v = P.streams.find((s) => s.codec_type === 'video');
  ok('the pick is a clip inside the job', /^assets\/found\/B07\/1-archive\.mp4$/.test(r.asset) && fs.existsSync(clip), r.asset);
  ok('clip is the job\'s 9:16 frame, silent', v.width === 1080 && v.height === 1920 && !P.streams.some((s) => s.codec_type === 'audio'), `${v.width}x${v.height}`);
  const dur = Number(P.format.duration);
  ok('clip runs the beat\'s length', Math.abs(dur - need) < 0.12, dur.toFixed(3));
  const L = JSON.parse(fs.readFileSync(ledger, 'utf8')), o = L.slots.B07.options.find((x) => x.id === 'B07-1');
  ok('stays inside the one shot (starts after the hard cut at 4 s, ends before the dissolve at 9 s)', o.cut.used[0] >= 4.0 && o.cut.used[1] <= 9.6, o.cut.used.join('-'));
  ok('every frame is shot B (blue), never the test card or the mandelbrot', [0.05, dur / 2, dur - 0.05].every((t) => { const [R, G, B] = rgbAt(clip, t); return B > R + 40 && B > G; }), [0.05, dur / 2, dur - 0.05].map((t) => rgbAt(clip, t).join('/')).join(' '));
  const plan = JSON.parse(fs.readFileSync(path.join(JD, 'plan', 'beatmap.json'), 'utf8')), b = plan.beats.find((x) => x.id === 'B07');
  ok('the beat map points at the clip as a B-roll cutaway', b.treatment === 'broll' && b.broll.asset === r.asset && b.kind === 'cutaway', JSON.stringify(b.broll));
  const ref = assetRefs(null, JD).get(r.asset);
  ok('the asset resolves as a video', ref?.probe?.kind === 'video');
  ok('the ledger keeps the pick and the ref follows the clip', L.slots.B07.pick === 'B07-1' && o.ref === r.asset);
  const t0 = fs.statSync(clip).mtimeMs; await A.pickOption(J, 'B07-1');
  ok('picking again reuses the clip (no second download)', fs.statSync(clip).mtimeMs === t0);

  // 3. credits + report
  const c = await A.credits(J);
  ok('credits name the film and the archive.org line', c.some((x) => /Synthetic Film/.test(x)) && c.includes(`${CREDIT}.`), c.join(' | '));
  const rep = A.formatHunt({ slots: [{ beat: 'B07', query: 'blue sky', options: [], tried: ['archive.org 0'], survey: 'assets/found/B07/archive-survey.jpg' }], sheets: [], notes: [] });
  ok('the hunt report points at the survey sheet and --archive-frames', /archive-survey\.jpg/.test(rep) && /--archive-frames "B07=/.test(rep));
} finally {
  if (!process.env.M39_KEEP) fs.rmSync(JD, { recursive: true, force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
}
ok('the fixture job is untouched', sha(path.join(SRC, 'plan', 'beatmap.json')) === guard[0] && sha(path.join(SRC, 'plan', 'beatmap.timed.json')) === guard[1]);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
