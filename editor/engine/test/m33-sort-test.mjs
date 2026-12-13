// M33 sort, end to end on a spoken fixture: Piper reads three RUBRIC scripts (a false start, chatter between) into ONE mic WAV;
// two "camera" clips carry the same sound (quieter, noisier, started later) over a test picture, like the user's Sony + Audacity.
// Everything runs against test paths: its own drop folder, ledger, job prefix _t33-, and a COPY of the RUBRIC data.
//   node engine/test/m33-sort-test.mjs [--keep]
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, readJSON } from '../lib/util.mjs';

const T = path.join(ROOT, '.cache', 'tmp', 'm33');
const DROP = path.join(T, 'drop'), RUB = path.join(T, 'rubric-data'), FIX = path.join(T, 'fixture');
const RUBRIC_REAL = 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\ROBONUGGET\\robonuggets-rubric-scripts\\rubric-scripts\\app';
const PIPER = path.join(RUBRIC_REAL, 'tts', '.venv', 'Scripts', 'python.exe'), VOICE = path.join(RUBRIC_REAL, 'tts', 'voices', 'en_GB-alan-medium.onnx');
Object.assign(process.env, { BENEFIC_SORT_DROP: DROP, BENEFIC_SORT_LEDGER: path.join(T, 'ledger.json'), BENEFIC_SORT_PREFIX: '_t33-', BENEFIC_RUBRIC_DATA: RUB, BENEFIC_RUBRIC_URL: 'http://127.0.0.1:9' });

const realItems = () => { const st = JSON.parse(fs.readFileSync(path.join(RUBRIC_REAL, 'data', 'state.json'), 'utf8')); return JSON.stringify(['bk-peak-end', 'bk-restaurant', 'mm-revenue-not-profit'].map((id) => st.items?.[id] || null)); };
const REAL_STATE = realItems();
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const sh = (cmd, args, input) => { const r = spawnSync(cmd, args, { input, windowsHide: true, maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(`${path.basename(cmd)}: ${String(r.stderr).slice(-400)}`); return r; };

// clean old test output (only _t33- names)
for (const d of ['inbox', 'projects']) for (const n of fs.existsSync(path.join(ROOT, d)) ? fs.readdirSync(path.join(ROOT, d)) : []) if (/^(_sort-)?_t33-/.test(n)) fs.rmSync(path.join(ROOT, d, n), { recursive: true, force: true });
fs.rmSync(DROP, { recursive: true, force: true }); fs.rmSync(RUB, { recursive: true, force: true }); fs.rmSync(path.join(T, 'ledger.json'), { force: true });
await fsp.mkdir(path.join(DROP, 'camera'), { recursive: true }); await fsp.mkdir(RUB, { recursive: true }); await fsp.mkdir(FIX, { recursive: true });
for (const f of ['scripts.json', 'state.json']) await fsp.copyFile(path.join(RUBRIC_REAL, 'data', f), path.join(RUB, f));

const { loadRubric } = await import('../lib/sort.mjs');
const S = await loadRubric();
const IDS = ['bk-peak-end', 'bk-restaurant', 'mm-revenue-not-profit'];
const sc = IDS.map((id) => S.find((s) => s.id === id));
ok(sc.every(Boolean), `the three test scripts exist (${IDS.join(', ')})`);
// make all three To record in the COPY, so the test does not depend on the user's current stages
{ const st = await readJSON(path.join(RUB, 'state.json')); for (const id of IDS) (st.items[id] = st.items[id] || {}).status = 'torecord'; fs.writeFileSync(path.join(RUB, 'state.json'), JSON.stringify(st)); }

// 1. speech pieces (cached by text)
const say = (text, name) => {
  const out = path.join(FIX, `${name}-${crypto.createHash('sha1').update(text).digest('hex').slice(0, 10)}.wav`);   // keyed on the text: scripts change
  if (!fs.existsSync(out)) sh(PIPER, ['-m', 'piper', '-m', VOICE, '-f', out, '--sentence-silence', '0.3'], Buffer.from(text, 'utf8'));
  return out;
};
const hook = (s, id) => (s.hooks.find((h) => h.id === (id || s.hook)) || s.hooks[0]).text;
const firstSentences = (t, n) => t.split(/(?<=[.!?])\s+/).slice(0, n).join(' ');
const pieces = [
  ['Okay, is this recording? Yeah. Okay, here we go.', 'chat1'],
  [`${hook(sc[0])} ${firstSentences(sc[0].body, 2)}`, 'a-false'],
  ['Sorry, I messed that up. Let me go again from the top.', 'chat2'],
  [`${hook(sc[0])} ${sc[0].body}`, 'a-full'],
  ['Right, that one is done. Quick drink of water, then the restaurant one.', 'chat3'],
  [`${hook(sc[1], sc[1].hooks[1]?.id)} ${sc[1].body}`, 'b-full'],
  ['And the last one for today.', 'chat4'],
  [`${hook(sc[2])} ${sc[2].body}`, 'c-full'],
  ['That is a wrap, thanks.', 'chat5'],
].map(([t, n]) => say(t, n));

// 2. one mic WAV: pieces with 2 s gaps, 48 kHz
const list = path.join(FIX, 'list.txt'), gap = path.join(FIX, 'gap.wav');
sh(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono', '-t', '2', gap]);
fs.writeFileSync(list, pieces.flatMap((p) => [`file '${p.replace(/\\/g, '/')}'`, `file '${gap.replace(/\\/g, '/')}'`]).join('\n'));
const mic = path.join(DROP, 'Audacity session.wav');
sh(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-af', 'apad=pad_dur=1', '-ar', '48000', '-c:a', 'pcm_s16le', mic]);
const dur = Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mic]).stdout.toString());
ok(dur > 120, `mic WAV ${dur.toFixed(0)} s`);

// 3. two camera clips: the camera started 3 s after the mic; clip 1 stops mid-gap before the restaurant script, clip 2 runs to the end
const camAt = 3, cut1 = (() => { // the gap after chat3 (pieces 0..4 + 5 gaps)
  let t = 0; for (let i = 0; i <= 4; i++) t += Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', pieces[i]]).stdout.toString()) + 2; return t - 1; })();
const cam = (name, a, b) => sh(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30000/1001:d=${(b - a).toFixed(3)}`, '-ss', a.toFixed(3), '-t', (b - a).toFixed(3), '-i', mic,
  '-filter_complex', '[1:a]volume=0.35,highpass=f=200,aresample=48000[ca];anoisesrc=c=pink:a=0.004:r=48000[n];[ca][n]amix=inputs=2:duration=first[a]', '-map', '0:v', '-map', '[a]',
  '-c:v', 'libx264', '-preset', 'veryfast', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', path.join(DROP, 'camera', name)]);
cam('C0001.MP4', camAt, cut1); cam('C0002.MP4', cut1 + 0.5, dur);

// 4. a session
const { sortNew, sortApply, sortStatus, sortMatch } = await import('../lib/sort.mjs');
const st0 = await sortStatus();
ok(st0.files.length === 3 && st0.files.every((f) => !f.sorted), `drop folder shows 3 new files (${st0.files.map((f) => f.file).join(', ')})`);
const r = await sortNew({ name: 'fixture' });
const P = path.join(ROOT, 'projects', r.session);
const O = await readJSON(path.join(P, 'sort', 'sort.json'));
for (const [i, id] of IDS.entries()) {
  const f = r.found.find((x) => x.script === id);
  ok(!!f, `${id} found`);
  if (!f) continue;
  ok(f.coverage >= 0.8, `${id}: ${Math.round(f.coverage * 100)} % of the script found`);
  ok(f.rows.length === 1, `${id}: one span (${f.rows.join(', ')})${i === 0 ? ' (the false start joined to the full take)' : ''}`);
  if (i === 1) ok(f.hookUsed === sc[1].hooks[1]?.id, `${id}: the other hook was noticed (said ${f.hookUsed}, RUBRIC pick ${f.pickedHook})`);
}
ok(r.found.length === 3, `exactly 3 scripts found (${r.found.map((f) => f.script).join(', ')})`);
const rowA = O.rows.find((x) => x.script === IDS[0]);
const durOf = (f) => Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.toString());
const falseAt = durOf(pieces[0]) + 2, fullAt = falseAt + durOf(pieces[1]) + 2 + durOf(pieces[2]) + 2;
ok(rowA && rowA.t0 > falseAt - 0.6 && rowA.t0 < falseAt + 0.8 && rowA.t1 > fullAt + 30, `span A starts on the false start's hook (${rowA?.t0} s, hook at ${falseAt.toFixed(1)} s: the opening chatter is out) and runs through the full take`);
const rowB = O.rows.find((x) => x.script === IDS[1]);
ok(rowB && rowB.clips.length === 1 && rowB.clips[0].includes('c0002'), `span B is on the second camera clip (${rowB?.clips})`);

// 5. picks: leave the third out, then apply
fs.writeFileSync(path.join(P, 'sort', 'picks.json'), JSON.stringify({ rows: { [`${O.rows.find((x) => x.script === IDS[2]).timeline}@${O.rows.find((x) => x.script === IDS[2]).t0}`]: { include: false } } }));
const r2 = await sortMatch(r.session);
ok(r2.found.length === 2 && !r2.found.some((f) => f.script === IDS[2]), 'a pick that leaves a span out is honoured on re-match');
fs.rmSync(path.join(P, 'sort', 'picks.json'));
await sortMatch(r.session);
const ap = await sortApply(r.session);
ok(ap.jobs.length === 3, `3 jobs made (${ap.jobs.map((j) => j.job).join(', ')})`);
for (const j of ap.jobs) {
  const dir = path.join(ROOT, 'inbox', j.job);
  const raws = fs.existsSync(path.join(dir, 'raw')) ? fs.readdirSync(path.join(dir, 'raw')) : [], auds = fs.existsSync(path.join(dir, 'audio')) ? fs.readdirSync(path.join(dir, 'audio')) : [];
  ok(raws.length >= 1 && auds.length === 1, `${j.job}: ${raws.length} camera piece(s), ${auds.length} mic piece`);
  const txt = fs.readFileSync(path.join(dir, 'script.txt'), 'utf8');
  ok(txt.includes(sc[IDS.indexOf(j.script)].body.split(/\n/)[0].slice(0, 40)), `${j.job}: script.txt holds the script`);
  const pj = await readJSON(path.join(ROOT, 'projects', j.job, 'project.json'));
  ok(pj?.script?.id === j.script, `${j.job}: project.json knows its script`);
}
const stCopy = await readJSON(path.join(RUB, 'state.json'));
ok(IDS.every((id) => stCopy.items[id].status === 'recorded' && stCopy.items[id].stamps?.recorded), `RUBRIC copy: all three marked Recorded (via ${ap.marked.via})`);
ok(realItems() === REAL_STATE, 'the three scripts in the real RUBRIC state are unchanged (the test used a copy)');
const st1 = await sortStatus();
ok(st1.files.every((f) => f.sorted), 'the drop files are in the ledger (a later --new leaves them out)');
let threw = false; try { await sortApply(r.session); } catch { threw = true; }
ok(threw, 'applying twice is refused');

// 6. a made job runs through intake: the pieces sync again, and the cut finds the script
const job = ap.jobs.find((j) => j.script === IDS[0]).job;
const { intake } = await import('../lib/intake.mjs');
const ir = await intake(job, { sheets: false });
ok(Object.values(ir.sync).every((s) => s.status === 'synced'), `${job}: every camera piece synced to the mic piece (${Object.values(ir.sync).map((s) => s.confidence).join(', ')})`);

console.log(`\n${fails ? `${fails} FAILED` : 'ALL PASS'}`);
process.exitCode = fails ? 1 : 0;
