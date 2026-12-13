// M9 test: the Studio's live mix (Web Audio: voice + music stems + every SFX cue from its own file) equals the rendered mix,
// and editing the mix in the Studio (drag a cue in the SFX lane, add one, change a level) renders what you heard.
//   node engine/test/studio-sound-test.mjs [job]      (Studio server running; the job mixed: benefic sound <job>)
// Preview = render is checked sample by sample: the page renders its own live schedule with an OfflineAudioContext and the
// test compares it with the rendered stems (sfx.wav alone, then voice + music + sfx summed = the master before its limiter).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch } from '../lib/cdp.mjs';
import { readWav } from '../lib/audio.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const OUT = path.join(ROOT, '.cache', 'tmp', 'studio-test'); fs.mkdirSync(OUT, { recursive: true });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const cuesFile = path.join(P, 'sound', 'cues.json'), setFile = path.join(P, 'sound', 'sound.json');
const cuesBak = fs.readFileSync(cuesFile, 'utf8'), setBak = fs.existsSync(setFile) ? fs.readFileSync(setFile, 'utf8') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const SR = 48000;
const stem = (n) => readWav(path.join(P, 'sound', 'stems', n));

const browser = await launch({ width: 1600, height: 1000, profile: 'studio-sound-test' });
const pg = await browser.newPage();
await pg.size(1600, 1000);
const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.eval(`!!(${expr})`).catch(() => false)) return true; await sleep(200); } return false; };
await pg.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/#${JOB}` });
check('Studio loads the job with its mix', await until('window.__benefic && __benefic.S.B && __benefic.S.B.sound && __benefic.snd.ready()', 60000));
await until('__benefic.snd.loading', 5000); await pg.eval('__benefic.snd.loading'); await sleep(500);
const B = await pg.eval('__benefic.S.B.sound');
check('Rendered plays the finished mix (cut-mix.mp4)', (await pg.eval('__benefic.S.B.cut && __benefic.S.B.cut.file')) === 'conform/cut-mix.mp4');
check('SFX lane and Mix button are shown', (await pg.eval(`!document.querySelector('#soundBtn').hidden`)) && B.cues.length > 0, `${B.cues.length} cues`);

/** RMS of (live − render) relative to the render's RMS, over windows around cues. */
async function compare(stems, files, label, wins) {
  const ref = files.map((f) => stem(f).chans[0]);
  let e = 0, r = 0, peak = 0;
  for (const [a, b] of wins) {
    const [L] = await pg.eval(`__benefic.snd.renderOffline(${a}, ${b}, ${JSON.stringify(stems)})`);
    const i0 = Math.round(a * SR);
    for (let i = 0; i < L.length; i++) { const x = ref.reduce((s, c) => s + (c[i0 + i] || 0), 0); e += (L[i] - x) ** 2; r += x * x; peak = Math.max(peak, Math.abs(L[i] - x)); }
  }
  const rel = Math.sqrt(e / Math.max(1e-12, r));
  check(`${label}: live = render`, rel < 0.01, `relative RMS difference ${(rel * 100).toFixed(3)}%, worst sample ${peak.toFixed(5)}`);
  return rel;
}
const pick = [B.cues[0], B.cues[Math.floor(B.cues.length / 2)], B.cues.find((c) => c.role === 'riser') || B.cues[1], B.cues[B.cues.length - 1]];
const wins = pick.map((c) => [Math.max(0, +(c.start - 0.1).toFixed(3)), +(c.start - 0.1 + Math.min(1.5, c.dur + 0.2)).toFixed(3)]);
await compare(['sfx'], ['sfx.wav'], 'SFX (each cue from its own file)', wins);
await compare(['voice', 'music', 'sfx'], ['voice.wav', 'music.wav', 'sfx.wav'].filter((f) => fs.existsSync(path.join(P, 'sound', 'stems', f))), 'whole mix (voice + music + SFX)', wins);

// levels: +6 dB on music doubles the music in the live mix
await pg.eval(`(() => { __benefic.tab('sound'); const r = document.querySelector('#sound input[data-stem="music"]'); r.value = 6; r.dispatchEvent(new Event('input')); })()`);
if (B.stems.music) {
  const w = [B.music.entry + 20, B.music.entry + 21];
  const [L] = await pg.eval(`__benefic.snd.renderOffline(${w[0]}, ${w[1]}, ['music'])`);
  const m = stem('music.wav').chans[0], i0 = Math.round(w[0] * SR); let a = 0, b = 0; for (let i = 0; i < L.length; i++) { a += L[i] * L[i]; b += m[i0 + i] ** 2; }
  check('Sound tab: the music slider changes the live mix', Math.abs(10 * Math.log10(a / b) - 6) < 0.1, `${(10 * Math.log10(a / b)).toFixed(2)} dB for +6`);
}
await pg.eval(`(() => { const r = document.querySelector('#sound input[data-stem="music"]'); r.value = 0; r.dispatchEvent(new Event('input')); })()`);

// drag a cue in the SFX lane (real pointer events on the timeline canvas)
const target = B.cues.find((c) => c.role !== 'riser' && c.hit > 10) || B.cues[0];
await pg.eval(`(() => { const M = __benefic; M.S.zoom = 40; M.S.scroll = ${Math.max(0, target.hit - 5)}; M.seek(${target.hit}); })()`);
await sleep(200);
const geo = await pg.eval(`(() => { const M = __benefic, r = document.querySelector('#tl').getBoundingClientRect(), [y, h] = M.laneY('sfx'); return { x: r.left + M.tx(${target.hit}), y: r.top + y + h / 2, zoom: M.S.zoom }; })()`);
const dx = 0.8 * geo.zoom;   // 0.8 s later
const mouse = (type, x) => pg.send('Input.dispatchMouseEvent', { type, x, y: geo.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse' });
await mouse('mousePressed', geo.x); for (let k = 1; k <= 8; k++) { await mouse('mouseMoved', geo.x + (dx * k) / 8); await sleep(20); } await mouse('mouseReleased', geo.x + dx);
await sleep(300);
const moved = await pg.eval(`(__benefic.snd.edits.get(${JSON.stringify(target.id)}) || {}).hit`);
check('dragging a cue in the SFX lane moves it', moved != null && Math.abs(moved - (target.hit + 0.8)) < 0.05, `${target.id} ${target.hit.toFixed(2)} → ${moved?.toFixed(2)} s`);
// the drag is heard at once: the live render now has the cue at its new place
const [Lm] = await pg.eval(`__benefic.snd.renderOffline(${(moved - 1).toFixed(3)}, ${(moved + 1).toFixed(3)}, ['sfx'])`);
const onset = (arr, from) => { let pk = 0; for (const v of arr) pk = Math.max(pk, Math.abs(v)); for (let i = from; i < arr.length; i++) if (Math.abs(arr[i]) > pk * 0.25) return i; return -1; };
const liveHit = moved - 1 + onset(Lm, 0) / SR;
check('the moved cue is heard at its new place live', Math.abs(liveHit - moved) < 0.2, `loud part starts ${liveHit.toFixed(3)} s (cue hit ${moved.toFixed(3)} s)`);
// add a cue at a quiet spot
const addAt = +(target.hit + 3).toFixed(2);
await pg.eval(`(() => { const M = __benefic; M.seek(${addAt}); M.renderSound(); const s = document.querySelector('#cueRole'); s.value = 'ding'; document.querySelector('#cueAdd').click(); })()`);
check('+ cue at playhead adds a cue', (await pg.eval('__benefic.snd.adds.length')) === 1);
fs.writeFileSync(path.join(OUT, '11-sound-tab.png'), await pg.png());
await pg.eval(`document.querySelector('#soundSave').click()`);
const t0 = Date.now();
check('Save & render renders the edited mix', await until(`__benefic.S.B.sound && __benefic.S.B.sound.at > ${JSON.stringify(B.at)} && !(__benefic.S.B.render && __benefic.S.B.render.running)`, 300000), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
const ap = JSON.parse(fs.readFileSync(path.join(P, 'sound', 'sound.applied.json'), 'utf8'));
const rc = ap.cues.find((c) => c.id === target.id), added = ap.cues.find((c) => c.why === 'added in the Studio');
check('the render has the cue where it was dragged', rc && Math.abs(rc.hit - moved) < 0.002, `${rc?.hit} vs ${moved}`);
check('the render has the added cue', added && Math.abs(added.hit - addAt) < 0.05 && added.role === 'ding', added ? `${added.id} ${added.role} at ${added.hit}` : 'missing');
// and the written SFX stem: the moved cue's sound starts at its new place
const sf = stem('sfx.wav').chans[0], a0 = Math.round((rc.start - 0.05) * SR), seg = sf.slice(a0, a0 + Math.round(0.6 * SR));
const so = (a0 + onset(seg, 0)) / SR;
check('the written stem has the moved cue', Math.abs(so - rc.start) < 0.06 || Math.abs(so - rc.hit) < 0.06, `sound starts ${so.toFixed(3)} s (cue start ${rc.start}, hit ${rc.hit})`);
check('the edited mix still measures on target', ap.pass || ap.checks.filter((c) => !c.ok).every((c) => c.name === 'SFX under the voice'), ap.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.got}`).join('; ') || 'all checks pass');
check('Claude is told about the mix change', fs.readFileSync(path.join(P, 'review', 'inbox.json'), 'utf8').includes('"type": "sound"'));
check('No errors in the browser console', !pg.errors.length, pg.errors.slice(0, 2).join(' | '));
pg.close(); browser.close();

// restore and render again
fs.writeFileSync(cuesFile, cuesBak); if (setBak != null) fs.writeFileSync(setFile, setBak);
spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'sound', JOB], { cwd: ROOT, stdio: 'ignore' });
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed. Screenshots: ${OUT}`);
process.exit(fails ? 1 : 0);
