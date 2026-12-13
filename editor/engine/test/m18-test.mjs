// M18 clip mining (+ the reframe on real footage), on _test-long: a 35-min MIT OpenCourseWare lecture (CC BY-NC-SA, personal
// test use), 1920x1080, a lecturer walking in front of a blackboard with slides cut in.
//   node engine/test/m18-test.mjs     (needs: benefic clips _test-long run with the scored clips/clips.json, the children
//   _test-long-c07 / -c09 made and cut, the Studio running; see the session log)
// Done-when: a 20+ min recording becomes ranked clips; the reframe keeps the face in frame with no jitter.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, readJSON } from '../lib/util.mjs';
import { clipsBuild, sentencesOf, RUBRIC, CLIP_RULES } from '../lib/clips.mjs';
import { pathStats } from '../lib/reframe.mjs';
import { py } from '../lib/precision.mjs';
import { launch } from '../lib/cdp.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const JOB = '_test-long', P = path.join(ROOT, 'projects', JOB), OUT = path.join(PATHS.tmp, 'm18-test'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const media = await readJSON(path.join(P, 'analysis', 'media.json'));
const words = (await readJSON(path.join(P, 'analysis', 'words', `${media.rawOrder[0]}.json`))).words;
const srcSec = media.assets.find((a) => a.id === media.rawOrder[0]).probe.duration;

// 1. mining
const R = await clipsBuild(JOB);
ok('a 20+ min recording becomes ranked clips', srcSec >= 1200 && R.pass && R.clips.length >= 8, `${(srcSec / 60).toFixed(1)} min → ${R.clips.length} ranked (${R.dropped} under ${CLIP_RULES.minScore})`);
ok('ranked by the weighted rubric (hook .30, standalone .25, emotion .20, value .15, payoff .10)', R.clips.every((c, k) => c.rank === k + 1 && (k === 0 || R.clips[k - 1].score >= c.score) && Math.abs(c.score - Object.entries(RUBRIC).reduce((t, [d, w]) => t + c.scores[d] * w, 0)) < 0.06));
const S = sentencesOf(words.map((w) => ({ ...w, clip: media.rawOrder[0] })));
const startsS = new Set(S.map((s) => s.w0));
ok('every clip starts on a sentence and ends on . ? !', R.clips.every((c) => startsS.has(c.w0) && c.endsClean), R.clips.filter((c) => !c.endsClean).map((c) => c.id).join(', '));
ok(`every clip is ${CLIP_RULES.minSec}-${CLIP_RULES.maxSec} s, no two overlap`, R.clips.every((c) => c.dur >= CLIP_RULES.minSec && c.dur <= CLIP_RULES.maxSec) && R.errors.length === 0, R.clips.map((c) => `${c.id} ${c.dur.toFixed(0)}s`).join(' '));
ok('edges sit in the air between words (start ≥ previous word end, end ≤ next word start)', R.clips.every((c) => { const i0 = words.findIndex((w) => w.i === c.w0), i1 = words.findIndex((w) => w.i === c.w1); return (!words[i0 - 1] || c.start >= words[i0 - 1].end - 1e-3) && c.start <= words[i0].start && c.end >= words[i1].end && (!words[i1 + 1] || c.end <= words[i1 + 1].start + 1e-3); }));
const low = (await readJSON(path.join(P, 'clips', 'ranked.json'))).dropped;
ok('a clip under 60 is left out (C01, 59)', low.length === 1 && low[0].id === 'C01' && !R.clips.some((c) => c.id === 'C01'));
ok('thumbnails and a sheet for every ranked clip', R.clips.every((c) => c.thumb && fs.existsSync(path.join(P, c.thumb))) && fs.existsSync(path.join(P, 'clips', 'sheet.jpg')));
{ // planted: a missing score, an overlap, ids out of order → refused
  const cf = path.join(P, 'clips', 'clips.json'), saved = fs.readFileSync(cf, 'utf8'), cfg = JSON.parse(saved);
  cfg.clips.push({ ...cfg.clips[6], id: 'C90' }, { ...cfg.clips[2], id: 'C91', scores: { ...cfg.clips[2].scores, payoff: null } }, { ...cfg.clips[3], id: 'C92', from: cfg.clips[3].to, to: cfg.clips[3].from });
  fs.writeFileSync(cf, JSON.stringify(cfg));
  let r; try { r = await clipsBuild(JOB, { thumbs: false }); } finally { fs.writeFileSync(cf, saved); await clipsBuild(JOB); }
  const e = r.errors.join(' | ');
  ok('planted problems are refused (overlap, missing score, from/to reversed)', !r.pass && /C90.*overlap|overlap.*C90/.test(e) && /C91: score payoff/.test(e) && /C92: from\/to/.test(e), e.slice(0, 220));
}

// 2. child jobs
for (const id of ['C07', 'C09']) {
  const cj = `${JOB}-${id.toLowerCase()}`, cp = path.join(ROOT, 'projects', cj), c = R.clips.find((x) => x.id === id);
  const plan = await readJSON(path.join(cp, 'plan', 'cut-plan.json')), proj = await readJSON(path.join(cp, 'project.json'));
  const prox = media.assets[0].outputs.proxy, a = fs.statSync(path.join(P, prox)), b = fs.statSync(path.join(cp, prox));
  ok(`${id} → ${cj}: plan = the clip's words, 9:16 + face reframe, parent recorded, proxy hard-linked (no copy)`,
    plan?.format === '9:16' && plan.reframe?.mode === 'face' && plan.segments[0].words[0] === c.w0 && plan.segments.at(-1).words[1] === c.w1 && proj.parent?.job === JOB && proj.stages.transcribe.status === 'done' && a.ino === b.ino && b.nlink >= 2,
    `words ${plan?.segments[0]?.words?.[0]}-${plan?.segments.at(-1)?.words?.[1]}, links ${b.nlink}`);
}

// 3. the reframe on real footage: YuNet on each child's rendered 9:16 cut (every 2nd frame)
for (const cj of [`${JOB}-c07`, `${JOB}-c09`]) {
  const cp = path.join(ROOT, 'projects', cj), tl = await readJSON(path.join(cp, 'timeline.json'));
  const fitAt = new Set(); let segs = 0, rev = 0, maxV = 0;
  for (const t of tl.transitions || []) for (let k = t.start - 1; k <= t.start + t.frames; k++) fitAt.add(k);   // M19: a slide/zoom moves the face on purpose
  for (const v of tl.tracks.V1) { segs++; for (const [a, z] of v.reframe?.fit || []) for (let k = a; k < z; k++) fitAt.add(v.recIn + k); const st = pathStats(v.reframe, v.srcOut - v.srcIn, 30); rev += st.reversals; maxV = Math.max(maxV, st.maxSpeed); }
  const spec = path.join(OUT, `${cj}-in.json`), out = path.join(OUT, `${cj}.json`);
  fs.writeFileSync(spec, JSON.stringify({ fps: 30, ranges: [[0, tl.frames - 1]], step: 2 }));
  await py(['facescan.py', path.join(cp, 'conform', 'cut.mp4'), spec, out, FFMPEG], 'scan');
  const fr = JSON.parse(fs.readFileSync(out, 'utf8')).frames.filter((f) => !fitAt.has(f.n));
  const found = fr.filter((f) => f.face), edge = found.filter((f) => f.box[0] < 0.01 || f.box[0] + f.box[2] > 0.99);
  ok(`${cj}: tracked shots show the lecturer's face on ≥ 95 % of frames, never cut by the frame edge`, found.length / fr.length >= 0.95 && !edge.length, `${found.length}/${fr.length} frames with a face, ${edge.length} at the edge; ${fitAt.size} slide frames fitted`);
  ok(`${cj}: no jitter in any of ${segs} segments`, rev === 0 && maxV <= 0.95, `${rev} reversals, max ${maxV} crop widths/s`);
}
{ const tl = await readJSON(path.join(ROOT, 'projects', `${JOB}-c09`, 'timeline.json'));
  ok('C09 opens on a slide: that shot is fitted (whole slide over a blur), not cropped', tl.tracks.V1.some((v) => v.reframe?.fit?.length), JSON.stringify(tl.tracks.V1.find((v) => v.reframe?.fit)?.reframe.fit)); }

// 4. Studio: the Clips tab plays, ticks, sends to Claude
{
  const port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
  const pf = path.join(P, 'clips', 'picks.json'), savedPicks = fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8') : null;
  const browser = await launch({ width: 1500, height: 950, profile: 'm18-studio' }); const pg = await browser.newPage(); await pg.size(1500, 950);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.eval(`!!(${expr})`).catch(() => false)) return true; await sleep(200); } return false; };
  try {
    await pg.send('Page.navigate', { url: `http://127.0.0.1:${port}/#${JOB}` });
    ok('Studio: the Clips tab lists every ranked clip with its thumbnail', await until(`window.__benefic && __benefic.S.B && document.querySelectorAll('#clips .clipRow').length === ${R.clips.length}`, 60000) && await until(`[...document.querySelectorAll('#clips .clipThumb')].every((i) => i.complete && i.naturalWidth > 0)`, 20000));
    // a real click (CDP mouse): headless Edge refuses play() without one
    const r = await pg.eval(`(() => { __benefic.tab('clips'); const b = document.querySelector('#clips .clipRow[data-id="C09"] .clipHead button'); b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await pg.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
    const c9 = R.clips.find((c) => c.id === 'C09');
    ok('Studio: ▶ plays the clip from its start (proxy)', await until(`(() => { const v = document.querySelector('#clips .clipPlayer'); return v && !v.hidden && v.readyState >= 1 && Math.abs(v.currentTime - ${c9.start}) < 1.5; })()`, 20000));
    fs.writeFileSync(path.join(OUT, 'clips-tab.png'), await pg.png());
    const before = (await readJSON(path.join(P, 'review', 'inbox.json')))?.seq || 0;
    await pg.eval(`(() => { const cb = document.querySelector('#clips input[data-id="C10"]'); cb.checked = true; cb.dispatchEvent(new Event('change')); document.querySelector('#clipsSend').click(); return 1; })()`);
    await sleep(1500);
    const ib = await readJSON(path.join(P, 'review', 'inbox.json')), last = ib.items.at(-1), picks = await readJSON(pf);
    ok('Studio: ticked clips reach Claude (inbox → studio_wait) and are recorded', ib.seq > before && last.type === 'clips' && last.picks.includes('C10') && picks.picks.includes('C10'), last?.note);
  } finally { browser.close(); if (savedPicks != null) fs.writeFileSync(pf, savedPicks); }
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
