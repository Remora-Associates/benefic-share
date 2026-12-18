// B10 + B13 (2026-12-12): the new sfa-* audit warnings, the review hook check, the post kit and the posted-reel retro.
// Pure parts on planted inputs; the post kit on a 2 s generated clip (ffmpeg, no job files touched); the retro in a temp
// projects folder. Optional: --job <job> also runs `benefic audit` on that job and prints which sfa-* warnings fired.
//   node engine/test/b10-b13-test.mjs [--job _test-k2-panel]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sfaChecks } from '../lib/editorial.mjs';
import { hookCheck, loadOpeners } from '../lib/hookcheck.mjs';
import { readPosted, POSTED_RULES } from '../lib/posted.mjs';
import { coverMoment, postPaths, jobOf } from '../lib/postkit.mjs';
import { ROOT, FFMPEG, runOk } from '../lib/util.mjs';

let n = 0; const ok = async (name, f) => { await f(); n++; console.log('✔', name); };
const C = (o) => sfaChecks({ hook: { lines: ['x'] }, ...o }).map((w) => w.check);
const busy = (dur, step = 2) => Array.from({ length: Math.floor(dur / step) }, (_, k) => ({ on: k * step, off: k * step + step, state: 'overlay' }));
const W = (list) => list.map(([text, start]) => ({ text, start, end: start + 0.3 }));

// ---------- B10 audit warnings ----------
await ok('sfa-rehook: 60 s with no pivot on a switch warns; a "But" on a switch (or a marked beat) every 25 s clears it', () => {
  const words = W([['Start.', 0.2], ['Middle', 20], ['words.', 20.4], ['End', 40], ['here.', 59]]);
  assert.ok(C({ duration: 60, moments: busy(60), words }).includes('sfa-rehook'));
  const piv = W([['Start.', 0.2], ['But', 25.1], ['then.', 25.5], ['Therefore', 50.05], ['done.', 50.4]]);
  assert.ok(!C({ duration: 60, moments: busy(60).map((m, k) => ({ ...m, on: k === 12 ? 25 : k === 25 ? 50 : m.on })), words: piv }).includes('sfa-rehook'));
  assert.ok(!C({ duration: 60, moments: busy(60), words, rehooks: [20, 45] }).includes('sfa-rehook'));
  assert.ok(!C({ duration: 25, moments: busy(25), words }).includes('sfa-rehook'), 'a reel shorter than the gap never warns');
});
await ok('sfa-naked: 4 s of face + captions warns; punch-ins do not cover it; left_alone does', () => {
  const m = [{ on: 0, off: 3, state: 'overlay' }, { on: 7, off: 12, state: 'split' }];
  const w = sfaChecks({ hook: { lines: ['x'] }, duration: 12, moments: m }).filter((x) => x.check === 'sfa-naked');
  assert.equal(w.length, 1); assert.equal(w[0].at, 3);
  assert.ok(C({ duration: 12, moments: [...m, { on: 3, off: 7, state: 'punch' }] }).includes('sfa-naked'));
  assert.ok(!C({ duration: 12, moments: m, leftAlone: [[3, 7]] }).includes('sfa-naked'));
  assert.ok(!C({ duration: 12, moments: [{ on: 0, off: 3 }, { on: 5, off: 12 }] }).includes('sfa-naked'), '2 s is fine');
});
await ok('sfa-split: a 73 % kallaway panel or a 30 % region warns, 50 % does not', () => {
  const frame = { W: 1080, H: 1920 };
  assert.ok(C({ duration: 10, moments: busy(10), frame, graphics: [{ on: 0, off: 5, presenter: { panel: { y: 1408 } } }] }).includes('sfa-split'));
  assert.ok(C({ duration: 10, moments: busy(10), frame, graphics: [{ on: 0, off: 5, layout: 'split', region: { h: 576 } }] }).includes('sfa-split'));
  assert.ok(!C({ duration: 10, moments: busy(10), frame, graphics: [{ on: 0, off: 5, layout: 'split', region: { h: 960 } }] }).includes('sfa-split'));
  assert.ok(!C({ duration: 10, moments: busy(10), frame, graphics: [{ on: 0, off: 5, layout: 'top', region: { h: 300 } }] }).includes('sfa-split'), 'no split, no check');
});
await ok('sfa-colours / sfa-fonts: 4 caption colours, 4 font families warn; 3 do not', () => {
  const st = (o) => ({ look: 'pop', phrases: [], style: { color: 'var(--ink)', now: 'var(--accent2)', emph: 'var(--accent2)', box: false, ...o } });
  assert.ok(!C({ duration: 10, moments: busy(10), captions: st({}) }).includes('sfa-colours'));
  assert.ok(C({ duration: 10, moments: busy(10), captions: st({ emph: 'var(--accent)', now: 'var(--muted)', box: true }) }).includes('sfa-colours'));
  const f = (k) => Object.fromEntries(Array.from({ length: k }, (_, i) => [`f${i}`, { family: `Font ${i}` }]));
  assert.ok(C({ duration: 10, moments: busy(10), fonts: f(4) }).includes('sfa-fonts'));
  assert.ok(!C({ duration: 10, moments: busy(10), fonts: { ...f(3), caption: { family: 'Font 0' } } }).includes('sfa-fonts'));
});
await ok('a style switches single warnings off (sfaOff)', () => {
  const m = [{ on: 0, off: 2 }, { on: 8, off: 12 }];
  assert.ok(C({ duration: 12, moments: m }).includes('sfa-naked'));
  assert.ok(!C({ duration: 12, moments: m, off: ['sfa-naked'] }).includes('sfa-naked'));
  assert.ok(C({ duration: 12, moments: m, off: ['sfa-naked'] }).includes('sfa-motion'), 'the others still run');
});

// ---------- B10 hook check ----------
const OPEN = [{ phrase: 'hey guys', sev: 'banned' }, { phrase: 'check this out', sev: 'weak' }];
const hc = (text, title, openers = OPEN) => hookCheck({ words: text.split(' ').map((t, i) => ({ text: t, start: i * 0.35, end: i * 0.35 + 0.3 })), titleText: title, openers }).items.map((x) => x.check);
await ok('hook check: a clean aligned hook has no flags', () => assert.deepEqual(hc('Most brands guess who their customers are. Here is the fix.', 'Stop guessing customers'), []));
await ok('hook check: banned and weak openers, "I" openings', () => {
  assert.ok(hc('Hey guys, today I want to talk about email.', 'Email tips').includes('hook-banned'));
  assert.ok(hc('Check this out, a new trick for email.', 'Email trick').includes('hook-weak'));
  assert.ok(hc('I tested forty subject lines on email.', 'Subject line test').includes('hook-weak'));
});
await ok('hook check: title text missing, too long, echoing, a question, unaligned', () => {
  assert.ok(hc('Most brands guess.', null).includes('hook-title-missing'));
  assert.ok(hc('Most brands guess their customers.', 'Why most brands always guess their customers').includes('hook-title-long'));
  assert.ok(hc('Most brands guess their customers.', 'brands guess their customers').includes('hook-title-spoken'));
  assert.ok(hc('Most brands guess their customers.', 'Guessing customers?').includes('hook-title-question'));
  assert.ok(hc('Most brands guess their customers.', 'Rocket science').includes('hook-align'));
});
await ok('hook check: no speech in the first 3 s; no brain = opener check skipped (info, not a flag)', () => {
  assert.ok(hookCheck({ words: [{ text: 'Late.', start: 3.4, end: 3.8 }], titleText: 'Late start', openers: OPEN }).items.some((x) => x.check === 'hook-speech'));
  assert.ok(hookCheck({ words: W([['Fine', 0], ['words.', 0.3]]), titleText: 'Fine print', openers: null }).items.every((x) => x.sev === 'info'));
});
await ok('the brain\'s opener list loads from hooks.md §11 (phrases only, the "better way" quotes left out)', () => {
  const L = loadOpeners();
  if (!L) { console.log('  (brain not on this machine: skipped)'); return; }
  assert.ok(L.some((x) => x.sev === 'banned') && L.some((x) => x.sev === 'weak'));
  assert.ok(!L.some((x) => /grow on instagram|trial reels/.test(x.phrase)), 'the brain\'s "lead with the outcome" example is not a banned opener');
});

// ---------- B13 posted retro ----------
const base = [{ views: 1000, hold3: 60, ret50: 35, shares: 10 }, { views: 1200, hold3: 62, ret50: 33, shares: 12 }, { views: 900, hold3: 58, ret50: 36, shares: 9 }];
await ok('posted: 10× the median = winner → replicate proposal (high)', () => {
  const r = readPosted({ views: 11000, hold3: 70, ret50: 40, shares: 300 }, base);
  assert.equal(r.verdict, 'winner'); assert.equal(r.proposal.conf, 'high'); assert.match(r.proposal.brain, /growth §2/);
});
await ok('posted: a 3-s hold under 50 % → hook proposal; low retention → pace proposal', () => {
  assert.match(readPosted({ views: 1100, hold3: 42, ret50: 35, shares: 11 }, base).proposal.brain, /hooks §2/);
  assert.match(readPosted({ views: 1100, hold3: 61, ret50: 20, shares: 11 }, base).proposal.brain, /editing §5/);
});
await ok('posted: a dud gets confidence low + the "don\'t dissect losers" note; no baseline says so', () => {
  const r = readPosted({ views: 300, hold3: 40, ret50: 20 }, base);
  assert.equal(r.verdict, 'below'); assert.equal(r.proposal.conf, 'low'); assert.ok(r.proposal.note);
  assert.match(readPosted({ views: 500 }, []).lines[0], /no baseline yet/);
  assert.equal(POSTED_RULES.winner, 10);
});
await ok('benefic posted writes review/posted.json + rule-proposals.md and never touches a rule file', async () => {
  const { postedJob } = await import('../lib/posted.mjs');
  const job = '_test-b13-posted', dir = path.join(ROOT, 'projects', job);
  fs.mkdirSync(path.join(dir, 'review'), { recursive: true });
  try {
    const r = await postedJob(job, { views: 2000, hold3: 45, ret50: 30, shares: 20, saves: 5 });
    const md = fs.readFileSync(r.file, 'utf8');
    assert.match(md, /Proposed rule change/); assert.match(md, /not applied/);
    assert.equal(JSON.parse(fs.readFileSync(r.json, 'utf8')).history.length, 1);
    await assert.rejects(() => postedJob(job, { views: 100, shares: 500 }), /more than the views/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
await ok('benefic posted also puts the proposal on the job as a Studio note (next stable id, user notes untouched)', async () => {
  const { postedJob } = await import('../lib/posted.mjs');
  const job = '_test-b13-posted-note', dir = path.join(ROOT, 'projects', job);
  fs.mkdirSync(path.join(dir, 'review'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'review', 'notes.json'), JSON.stringify({ next: 4, notes: [{ id: 'n3', status: 'sent', by: 'user', t: 1, text: 'mine' }] }));
  try {
    const r = await postedJob(job, { views: 2000, hold3: 45, ret50: 30 });
    assert.equal(r.note, 'n4');
    const N = JSON.parse(fs.readFileSync(path.join(dir, 'review', 'notes.json'), 'utf8'));
    assert.equal(N.next, 5); assert.equal(N.notes.length, 2); assert.equal(N.notes[0].text, 'mine', "the user's note is untouched");
    const n = N.notes[1];
    assert.equal(n.kind, 'rule-proposal'); assert.equal(n.status, 'claude'); assert.equal(n.by, 'benefic');
    assert.match(n.text, /Not applied/); assert.ok(n.text.includes(r.proposal.change));
    assert.match(fs.readFileSync(r.file, 'utf8'), /Studio note n4/);
    assert.equal(JSON.parse(fs.readFileSync(r.json, 'utf8')).history[0].note, 'n4');
    const r2 = await postedJob(job, { views: 2100, hold3: 44 });
    assert.equal(r2.note, 'n5', 'a second reading gets the next id, never reuses one');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- B13 post kit ----------
await ok('cover moment: the hook title text, else the first text graphic, else 0.5 s', () => {
  assert.equal(coverMoment({ hook: { lines: ['Ask at signup'], until: 3 } }).t, 1.2);
  assert.equal(coverMoment({ graphics: [{ id: 'B02', on: 4, items: [{ text: '3 steps' }] }], duration: 20 }).t, 4.6);
  assert.equal(coverMoment({}).t, 0.5);
  assert.equal(postPaths('x/exports/j-kallaway-social.mp4').md, 'x/exports/j-kallaway-post.md');
  assert.equal(jobOf(path.join(ROOT, 'projects', 'abc', 'exports', 'abc-social.mp4')), 'abc');
});
await ok('post kit beside a -social.mp4: caption draft, cover jpg, the checklist from docs/POST-KIT.md', async () => {
  const { postKit } = await import('../lib/postkit.mjs');
  const d = path.join(ROOT, '.cache', 'tmp', 'b13-postkit'); fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, 'demo-default-social.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=30:duration=2', '-pix_fmt', 'yuv420p', f], 'test clip');
  const r = await postKit(f, { job: null });
  const md = fs.readFileSync(r.file, 'utf8');
  assert.ok(r.cover && fs.existsSync(r.cover));
  assert.match(md, /## Caption draft/); assert.match(md, /## Posting checklist/); assert.match(md, /\[growth §1/);
  assert.match(md, /never invents/);
  fs.rmSync(d, { recursive: true, force: true });
});

// ---------- optional: a real job ----------
const ji = process.argv.indexOf('--job');
if (ji > 0) {
  const { auditJob } = await import('../lib/editorial.mjs');
  const r = await auditJob(process.argv[ji + 1]);
  const s = r.warnings.filter((w) => w.check.startsWith('sfa-'));
  console.log(`  audit ${process.argv[ji + 1]}: ${s.map((w) => w.check).join(', ') || 'no sfa warnings'}`);
  for (const w of s) console.log(`    ${w.check}: ${w.msg.slice(0, 140)}`);
}
console.log(`B10/B13: ${n} passed`);
