// M14 engine upgrades test (no network): section parsing, HDR → SDR on a synthetic PQ clip through the same filter the
// full cut and the export use, ffmpeg scdet agreeing with the style pacing cuts, and fetched files' sidecars/extras
// staying out of intake. The voice options have their own test (audio14-test.mjs); fetch itself needs the network
// (benefic fetch _test-fetch <url>).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, runOk, run, readJSON } from '../lib/util.mjs';
import { parseSection } from '../lib/fetch.mjs';
import { sdrVf } from '../lib/visuals.mjs';
import { probe } from '../lib/probe.mjs';
import { scdetCuts } from '../lib/style.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };

// 1. sections
const s1 = parseSection('1:02-1:10'), s2 = parseSection('62'), s3 = parseSection('0:05-0:07.5');
ok('section m:ss-m:ss', s1.from === 62 && s1.to === 70 && s1.arg === '*62-70', s1.arg);
ok('section open end', s2.from === 62 && s2.to === null && s2.arg === '*62-inf', s2.arg);
ok('section decimals', s3.from === 5 && s3.to === 7.5, s3.arg);
let threw = false; try { parseSection('10-5'); } catch { threw = true; }
ok('section end before start is refused', threw);

// 2. HDR: a 1 s 10-bit HEVC clip tagged PQ/bt2020 → probe says HDR → the export filter turns it into bt709 SDR
const dir = path.join(PATHS.tmp, 'm14-test'); fs.mkdirSync(dir, { recursive: true });
const hdr = path.join(dir, 'hdr-pq.mp4'), sdr = path.join(dir, 'hdr-pq-sdr.mp4');
await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=1:r=30', '-vf', 'format=yuv420p10le', '-c:v', 'libx265', '-x265-params', 'colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:log-level=error', '-color_primaries', 'bt2020', '-color_trc', 'smpte2084', '-colorspace', 'bt2020nc', hdr], 'make HDR clip');
const P = await probe(hdr);
ok('probe flags the PQ clip as HDR', P.hdr && sdrVf(P).includes('tonemap'), `${P.video.colorTransfer}/${P.video.colorPrimaries}`);
ok('an SDR clip gets no tone-map', sdrVf({ hdr: false }) === '');
await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', hdr, '-vf', `${sdrVf(P)}scale=640:360:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', sdr], 'tone-map like the export');
const Q = await probe(sdr);
const st = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', sdr, '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']);
const yavg = [...st.stderr.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1])); const ymean = yavg.reduce((a, b) => a + b, 0) / Math.max(1, yavg.length);
ok('tone-mapped output is SDR bt709 with all frames', !Q.hdr && Q.video.colorTransfer === 'bt709' && Q.video.frames === 30, `${Q.video.colorTransfer}, ${Q.video.frames} frames`);
ok('tone-mapped picture is neither black nor blown out', ymean > 25 && ymean < 220, `mean luma ${ymean.toFixed(1)}`);

// 3. scdet agrees with the style pacing cuts on the soft-ugc reference
const ref = path.join(ROOT, 'presets', 'soft-ugc', 'reference', 'ref-1.mp4'), m = await readJSON(path.join(ROOT, 'presets', 'soft-ugc', 'reference', 'measure.json'));
if (fs.existsSync(ref) && m?.each?.[0]?.cutTimes) {
  const ours = m.each[0].cutTimes, sc = await scdetCuts(ref), fps = m.each[0].fps || 30;
  const agree = ours.filter((t) => sc.some((u) => Math.abs(u - t) <= 2.5 / fps)).length / ours.length;
  ok('scdet confirms ≥ 85 % of the measured cuts', agree >= 0.85, `${sc.length} scdet vs ${ours.length} ours, ${Math.round(agree * 100)} % confirmed`);
} else ok('scdet check skipped (no soft-ugc reference)', true);

// 4. fetched files: sidecar + extras are not footage
const media = await readJSON(path.join(ROOT, 'projects', '_test-fetch', 'analysis', 'media.json'));
if (media) {
  const names = media.assets.map((a) => path.basename(a.path));
  ok('intake took the fetched clip and music, not the .fetch.json / thumbnail', names.length === 2 && !names.some((n) => /\.json$|\.png$/.test(n)), names.join(', '));
} else ok('fetch/intake check skipped (run: benefic fetch _test-fetch <url> && benefic intake _test-fetch)', true);

fs.rmSync(dir, { recursive: true, force: true });
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
