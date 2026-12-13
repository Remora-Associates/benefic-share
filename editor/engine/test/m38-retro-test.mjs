// M38 retro archive footage, offline parts (no archive.org):
//   1. licence classes: public domain / CC0 / mark usable, NC / ND / empty skipped
//   2. shot bounds on a synthetic film: a hard cut and a 2 s slow dissolve both end the shot around the picked frame,
//      and the picked frame is always inside the bounds
//   3. a project in a temp retro dir: --script makes lines.json; --search without looks refuses; status prints
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, '.cache', 'tmp', 'm38');
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
process.env.BENEFIC_RETRO_DIR = path.join(TMP, 'retro');
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
const R = await import('../lib/retro.mjs');

// 1. licences
const L = (u) => R.licenceOf(u).cls;
ok('public domain', L('http://creativecommons.org/licenses/publicdomain/') === 'pd');
ok('CC0', L('https://creativecommons.org/publicdomain/zero/1.0/') === 'pd');
ok('PD mark', L('https://creativecommons.org/publicdomain/mark/1.0/') === 'pd');
ok('attribution', L('https://creativecommons.org/licenses/by/4.0/') === 'by');
ok('non-commercial', L('https://creativecommons.org/licenses/by-nc/4.0/') === 'nc');
ok('no derivatives', L('https://creativecommons.org/licenses/by-nd/4.0/') === 'nd');
ok('nothing listed', L('') === 'none' && R.licenceOf('').label === 'no licence listed');

// 2. synthetic film: A (testsrc 0-4 s) | hard cut | B (noisy grey-blue 4-9 s) → 2 s dissolve → C (mandelbrot)
const film = path.join(TMP, 'film.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y',
  '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=24:d=4',
  '-f', 'lavfi', '-i', 'color=c=0x4060a0:s=320x240:r=24:d=7',
  '-f', 'lavfi', '-i', 'mandelbrot=s=320x240:r=24',
  '-filter_complex', '[1:v]noise=alls=12:allf=t,format=yuv420p[b];[2:v]trim=duration=6,setpts=PTS-STARTPTS,format=yuv420p[c];[0:v]format=yuv420p[a];[b][c]xfade=transition=fade:duration=2:offset=5[bc];[a][bc]concat=n=2:v=1[v]',
  '-map', '[v]', '-c:v', 'libx264', '-crf', '18', film]);
const S = await R.shotAround(film, 6.0);   // picked inside B (B runs 4.0 s → dissolve 9.0-11.0 s)
ok('picked frame inside the shot', S.a <= 6.0 && S.b >= 6.0, `${S.a}-${S.b}`);
ok('hard cut ends the shot (starts after 4.0 s)', S.a >= 4.0 && S.a <= 4.6, S.a);
ok('slow dissolve ends the shot before the blend shows (≤ 9.6 s)', S.b <= 9.6 && S.b >= 8.4, S.b);
const S2 = await R.shotAround(film, 2.0);   // inside A
ok('first shot ends at the cut', S2.a === 0 && S2.b <= 4.0 && S2.b >= 3.4, `${S2.a}-${S2.b}`);

// 3. a project
const script = path.join(TMP, 'script.txt'); fs.writeFileSync(script, 'People have always tried to see the future.\n\nNow here is the next one.\n');
const st = await R.startRetro('t-proj', script);
ok('lines from the script (blank lines dropped)', st.lines.length === 2 && st.lines[0].words === 8, st.lines.length);
let refused = false; try { await R.searchFilms('t-proj'); } catch (e) { refused = /no "looks"/.test(e.message); }
ok('search refuses lines without looks', refused);
ok('status prints', /t-proj/.test(R.formatStatus(await R.readLines('t-proj'))));
let again = false; const Lj = path.join(process.env.BENEFIC_RETRO_DIR, 't-proj', 'lines.json'); const j = JSON.parse(fs.readFileSync(Lj)); j.lines[0].film = 'x'; fs.writeFileSync(Lj, JSON.stringify(j));
try { await R.startRetro('t-proj', script); } catch { again = true; }
ok('a second --script never overwrites picks', again);

fs.rmSync(TMP, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
