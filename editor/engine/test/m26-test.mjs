// M26 editorial engine.   node engine/test/m26-test.mjs
// Done-when: the audit flags a planted bad plan; takes with blinks lose to clean ones.
// Also: clip-mining gates + lists + hook to front, and the deliverables (with / without music, phone copy < 30 MB).
// Reads _test-raw and _m15-gfx; everything it writes goes to .cache/tmp/m26/ or throwaway jobs projects/_m26-* (removed at the end).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, run, readJSON } from '../lib/util.mjs';
import { auditPlan, auditJob, reasonOf, WHY_VOCAB } from '../lib/editorial.mjs';
import { scanFrames, scoreTake, chooseTake, faceTakes, detectGroups, swapInPlan, TAKE_RULES } from '../lib/takes.mjs';
import { closedFrames } from '../lib/precision.mjs';
import { detect, autoPlan } from '../lib/detect.mjs';
import { clipGates, hookToFront, hookSegments, clipsBuild } from '../lib/clips.mjs';
import { deliverJob } from '../lib/deliver.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm26'); fs.mkdirSync(OUT, { recursive: true });
const med = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const made = [];
const mkJob = (name) => { const d = path.join(ROOT, 'projects', name); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); made.push(d); return d; };
const link = (s, d) => { fs.mkdirSync(path.dirname(d), { recursive: true }); try { fs.linkSync(s, d); } catch { fs.copyFileSync(s, d); } };

try {
  // ---------- 1. the editorial audit ----------
  {
    const G = (id, on, off, o) => ({ id, treatment: 'overlay', layout: 'lower', on, off, start: on, end: off, ...o });
    // planted: nothing changes in the first 6 s, the same template 3x in a row, 60 % text-led, speaker visible 40 %, no reason/score on B01
    const bad = auditPlan({ duration: 60, beats: [
      { id: 'B00', treatment: 'face', start: 0, end: 6.4 },
      G('B01', 6.5, 9, { kind: 'hero_word', template: 'hw-mark' }),
      G('B02', 12, 15, { kind: 'hero_word', template: 'hw-mark', reason: 'emphasis', score: 3 }),
      G('B03', 18, 21, { kind: 'hero_word', template: 'hw-mark', reason: 'emphasis', score: 3 }),
      G('B04', 22, 46, { treatment: 'fullscreen', layout: 'full', kind: 'diagram', template: 'diagram', reason: 'explain', score: 2 }),
      G('B05', 46, 58, { treatment: 'broll', layout: 'full', kind: 'cutaway', broll: { asset: 'brl01' }, why: 'example: the showroom he describes', score: 3 }),
    ] });
    const has = (check, re = /./) => bad.errors.concat(bad.warnings).some((e) => e.check === check && re.test(e.msg));
    const isErr = (check) => bad.errors.some((e) => e.check === check);
    ok('planted bad plan: nothing in the first 3 s (first change 6.5 s) is an ERROR', isErr('intro-3s') && bad.stats.firstChange === 6.5);
    ok('planted bad plan: the same template 3x (hw-mark within 150 s) + 3 moments in a row in one state are flagged', has('variety', /hw-mark/) && has('variety', /3 moments in a row/));
    ok('planted bad plan: 60 % text-led is flagged', has('text-led', /60 %/), `${Math.round(bad.stats.textLedShare * 100)} %`);
    ok('planted bad plan: speaker visible 40 % is an ERROR', isErr('speaker') && Math.abs(bad.stats.speakerVisible - 0.4) < 0.01, `${Math.round(bad.stats.speakerVisible * 100)} %`);
    ok('planted bad plan: a graphic beat with no reason / no score is an ERROR; "why" starting with a vocabulary word counts', bad.errors.some((e) => e.check === 'why' && /B01/.test(e.msg)) && bad.errors.some((e) => e.check === 'score' && /B01/.test(e.msg)) && !bad.errors.some((e) => /B05/.test(e.msg)) && reasonOf({ why: 'example: x' }) === 'example');
    ok('planted bad plan: a score-2 moment given a full-screen treatment is flagged; the plan fails', has('score', /B04/) && !bad.pass, `${bad.errors.length} errors, ${bad.warnings.length} warnings: ${[...new Set(bad.errors.concat(bad.warnings).map((e) => e.check))].join(', ')}`);
    const good = auditPlan({ duration: 120, hook: null,
      moves: [{ kind: 'punch', from: 5.5, to: 8, scale: 1.12 }, { kind: 'punch', from: 26, to: 28.5, scale: 1.12 }, { kind: 'drift', from: 60, to: 75, scale: 1.04 }],
      inserts: [{ id: 'I1', on: 16, off: 19, layout: 'split', file: 'showroom.mp4', reason: 'example' }],
      beats: [
        G('B01', 1, 3.5, { kind: 'count', template: 'cards', reason: 'explain', score: 5 }),
        G('B03', 10, 14, { treatment: 'fullscreen', layout: 'split', kind: 'flow', template: 'flow', reason: 'simplify', score: 4 }),
        G('B05', 21, 24, { kind: 'stat', template: 'stat-pill', reason: 'evidence', score: 3 }),
        G('B07', 31, 34, { kind: 'hero_word', template: 'hw-mark', reason: 'emphasis', score: 4 }),
        { id: 'B08', treatment: 'face', start: 34, end: 50, left_alone: true, why: 'the story of the first shop: his face carries it' },
        G('B09', 50, 56, { treatment: 'fullscreen', layout: 'full', kind: 'diagram', template: 'funnel', reason: 'explain', score: 5 }),
        G('B11', 80, 84, { kind: 'quote', template: 'quote-card', reason: 'memory', score: 3 }),
        G('B13', 100, 105, { treatment: 'broll', layout: 'split', kind: 'cutaway', broll: { asset: 'brl02' }, reason: 'demonstrate', score: 4 }),
      ] });
    ok('a good plan passes with no errors and no warnings', good.pass && !good.warnings.length, `${good.errors.length} errors, ${good.warnings.length} warnings ${good.warnings.map((w) => w.msg).join(' | ').slice(0, 200)}; speaker ${Math.round(good.stats.speakerVisible * 100)} %, text-led ${Math.round(good.stats.textLedShare * 100)} %`);
    // the job path: a copy of _m15-gfx's cut + beat map (+ gfx.json), the beats given reasons and scores
    const src = path.join(ROOT, 'projects', '_m15-gfx'), J = '_m26-audit', d = mkJob(J);
    for (const f of ['conform/words.json', 'timeline.json', 'gfx/gfx.json']) link(path.join(src, f), path.join(d, f));
    fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify({ benefic: 1, job: J, inbox: 'inbox/_test-raw', stages: { cut: { status: 'done' } } }));
    const plan = JSON.parse(fs.readFileSync(path.join(src, 'plan', 'beatmap.json'), 'utf8'));
    fs.mkdirSync(path.join(d, 'plan'), { recursive: true });
    fs.writeFileSync(path.join(d, 'plan', 'beatmap.json'), JSON.stringify(plan));
    const before = await auditJob(J);
    plan.beats.forEach((b, k) => { if (b.treatment !== 'face') { b.reason = WHY_VOCAB[k % 7]; b.score = 3 + (k % 3); } });
    fs.writeFileSync(path.join(d, 'plan', 'beatmap.json'), JSON.stringify(plan));
    const after = await auditJob(J);
    const rep = fs.readFileSync(path.join(d, 'audit-report.md'), 'utf8');
    ok('benefic audit on a real cut: an old plan with no reasons/scores fails; given reasons + scores the why/score errors are gone; report + JSON written',
      !before.pass && before.errors.some((e) => e.check === 'why') && !after.errors.some((e) => ['why', 'score'].includes(e.check)) && /# Editorial audit/.test(rep) && fs.existsSync(path.join(d, 'plan', 'audit.json')),
      `before ${before.errors.length}E/${before.warnings.length}W, after ${after.errors.length}E/${after.warnings.length}W (${after.warnings.map((w) => w.check).join(',')})`);
  }
} catch (e) { ok('audit section ran', false, e.stack); }

// ---------- 2. face-scored take choice ----------
try {
  const P = path.join(ROOT, 'projects', '_test-raw');
  const media = await readJSON(path.join(P, 'analysis', 'media.json'));
  const a = media.assets.find((x) => x.id === 'raw01-c0001');
  const words = (await readJSON(path.join(P, 'analysis', 'words', 'raw01-c0001.json'))).words;
  // (a) a real line said five times: the kept (last) take L076 has a blink in its words, L075 does not
  const fake = path.join(OUT, 'takes-job'); fs.mkdirSync(path.join(fake, 'proxies'), { recursive: true });
  const px = path.join(fake, 'proxies', 'raw01-c0001.mp4'); if (!fs.existsSync(px)) link(path.join(P, a.outputs.proxy), px);
  const fps = a.probe.video.fps.value, voff = (a.probe.video.startTime ?? 0) - (a.probe.audio?.[0]?.startTime ?? 0);
  const clips = new Map([['raw01-c0001', { id: 'raw01-c0001', asset: { outputs: { proxy: 'proxies/raw01-c0001.mp4' } }, fps: { value: fps }, voff }]]);
  const det = detect(words);
  const groups = detectGroups('raw01-c0001', words, det).filter((g) => g.key === 'L076');
  const t0 = Date.now();
  await faceTakes(fake, clips, groups, () => 'transpose=2');
  const g = groups[0], last = g?.cands[g.cands.length - 1];
  console.log(`   real takes of "${words.slice(last.w0, last.w1 + 1).map((w) => w.text).join(' ')}" (${((Date.now() - t0) / 1000).toFixed(1)} s):`);
  for (const c of g.cands) console.log(`     ${c === g.chosen ? '→' : ' '} ${c.label} score ${c.face.score} ${c.face.clean ? 'clean' : 'NOT clean'} open ${c.face.open}: ${c.face.reason}`);
  ok('real retakes: the kept last take (L076) has a blink in its words and loses to the clean L075', g && last.label === 'L076' && !last.face.clean && last.face.blinks.length && g.chosen.label === 'L075' && g.chosen.face.clean && g.changed, g ? `chosen ${g.chosen.label} (${g.chosen.face.score}) over ${last.label} (${last.face.score})` : 'no group');
  // the plan: L075 plays where L076 was, L076 goes to the cuts with the reason
  const ap = autoPlan('raw01-c0001', words, det), plan = { segments: ap.segments, cuts: ap.cuts };
  const segBefore = plan.segments.findIndex((s) => s.words[0] <= last.w0 && last.w1 <= s.words[1]);
  swapInPlan(plan, g, words);
  const at = plan.segments.findIndex((s) => s.words[0] === g.chosen.w0 && s.words[1] === g.chosen.w1);
  ok('the plan swap: the clean take plays in the same place in the order, the blink take is cut with the face reason', at >= segBefore && at <= segBefore + 1 && plan.cuts.some((c) => c.words[0] === last.w0 && /face-scored/.test(c.why)) && /face: L075/.test(plan.segments[at].why) && !plan.segments.some((s) => s.words[0] <= last.w0 && last.w1 <= s.words[1]), plan.segments[at]?.why.slice(0, 160));
  // (b) synthetic: the clean take, and the same take with the eyes painted shut for 7 frames inside the words
  const n0 = g.chosen.n0 - 8, n1 = g.chosen.n1 + 8, sc = await readJSON(path.join(fake, 'analysis', 'face', 'raw01-c0001.takes.json'));
  const ref = sc.frames[Math.round((g.chosen.n0 + g.chosen.n1) / 2)];
  const [rx, ry, lx, ly] = ref.eyes, dd = ref.d, bw = Math.round(0.5 * dd), bh = Math.round(0.32 * dd);
  const cleanF = path.join(OUT, 'take-clean.mp4'), blinkF = path.join(OUT, 'take-blink.mp4');
  const k0 = 34, k1 = 40;   // clip frames (the words run from frame 8 to the end - 8)
  const enc = ['-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an'];
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', (n0 / fps).toFixed(3), '-i', path.join(P, a.outputs.proxy), '-frames:v', String(n1 - n0 + 1), '-vf', 'transpose=2', ...enc, cleanF]);
  // skin tone from just under each eye, so the lid reads as closed skin (no edges, no dark pupil)
  const box = (x, y) => `drawbox=x=${Math.round(x - bw / 2)}:y=${Math.round(y - bh / 2)}:w=${bw}:h=${bh}:color=0x8a6450:t=fill:enable='between(n\\,${k0}\\,${k1})',drawbox=x=${Math.round(x - bw / 2)}:y=${Math.round(y + bh / 2 - 2)}:w=${bw}:h=2:color=0x2a1a14:t=fill:enable='between(n\\,${k0}\\,${k1})'`;
  await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', cleanF, '-vf', `${box(rx, ry)},${box(lx, ly)}`, ...enc, blinkF]);
  const N = n1 - n0;
  const sClean = await scanFrames(cleanF, { fps, ranges: [[0, N]], cacheFile: path.join(OUT, 'take-clean.faces.json') });
  const sBlink = await scanFrames(blinkF, { fps, ranges: [[0, N]], cacheFile: path.join(OUT, 'take-blink.faces.json') });
  const all = [...Object.values(sClean.frames), ...Object.values(sBlink.frames)].filter((f) => f.face);
  const B = { yaw: med(all.map((f) => f.yaw)), pitch: med(all.map((f) => f.pitch)) };
  const fc = scoreTake(sClean, 8, N - 8, B), fb = scoreTake(sBlink, 8, N - 8, B);
  const openAt = (s, a2, b2) => med(Object.values(s.frames).filter((f) => f.n >= a2 && f.n <= b2 && f.face).map((f) => (f.vedgeL + f.vedgeR) / 2));
  console.log(`   synthetic: clean score ${fc.score} (${fc.reason}); painted score ${fb.score} (${fb.reason}); eye openness in frames ${k0}-${k1}: clean ${openAt(sClean, k0, k1)?.toFixed(2)}, painted ${openAt(sBlink, k0, k1)?.toFixed(2)}`);
  const cands = [{ label: 'clean (earlier)', face: fc }, { label: 'blink (later)', face: fb }];
  ok('synthetic blink: eyes painted shut for 7 frames inside the words → a blink is found there, the take is not clean', !fb.clean && fb.blinks.some((x) => x.n0 <= k1 && x.n1 >= k0), fb.blinks.map((x) => `${x.n0}-${x.n1} ${x.how}`).join('; '));
  ok('synthetic blink: the clean take wins even though the blink take is the later one', fc.clean && chooseTake(cands).label === 'clean (earlier)' && fc.score > fb.score, `clean ${fc.score} vs blink ${fb.score}`);
  const both = [{ label: 'x', face: { ...fb } }, { label: 'y', face: { ...fb, score: fb.score - 5 } }];
  ok('no clean take: the best score wins (ties → the later take); the GPU lock is taken for the Python run', chooseTake(both).label === 'x' && TAKE_RULES.maxAlts >= 2 && /lock: 'gpu'/.test(fs.readFileSync(path.join(ROOT, 'engine', 'lib', 'precision.mjs'), 'utf8')));
  void closedFrames;
} catch (e) { ok('take section ran', false, e.stack); }

// ---------- 3. clip mining: gates, lists, hook to front ----------
try {
  let n = 0; const S = (text, t0, dur = 3) => { const ws = text.split(' ').map((w, k) => ({ i: n + k, text: w, start: t0 + (k * dur) / text.split(' ').length, end: t0 + ((k + 1) * dur) / text.split(' ').length, clip: 'raw01' })); n += ws.length; return { n: 0, clip: 'raw01', w0: ws[0].i, w1: ws[ws.length - 1].i, t0, t1: t0 + dur, words: ws, text }; };
  const sc = { hook: 80, coherence: 80, emotion: 70, value: 80, payoff: 70 };
  const g1 = clipGates({ scores: sc }, [S('And that is why the second one works better.', 0)], 76);
  const g2 = clipGates({ scores: sc }, [S('Pricing is a story you tell.', 0), S('As I said earlier, nobody reads the label.', 3)], 76);
  const g3 = clipGates({ scores: sc }, [S('Pricing changed after my divorce and the debt.', 0)], 76);
  const g4 = clipGates({ scores: sc }, [S('Use code SAVE20 for this week only.', 0)], 76);
  const g5 = clipGates({ scores: sc }, [S('Most brands never explain their product.', 0), S('Explain it and price stops being the question.', 3)], 76);
  const g6 = clipGates({ scores: sc, standalone: 'the "it" is the product named in the title card' }, [S('It sells itself once you explain it.', 0)], 76);
  ok('gates: opening mid-thought ("And…") and a back-reference ("as I said earlier") are left out', g1.out.some((x) => /mid-thought/.test(x)) && g2.out.some((x) => /earlier/.test(x)));
  ok('gates: sensitive words (divorce, debt) go to "needs a yes first"; a promo / dated offer is left out', g3.needsYes.some((x) => /family|money/.test(x)) && !g3.out.length && g4.out.some((x) => /promo/.test(x)));
  ok('gates: a clean standalone clip passes; Claude can clear a flag with a reason', !g5.out.length && !g5.needsYes.length && !g6.out.length && g6.notes.length);
  n = 0;
  const ss = [S('So I started looking at our emails.', 0), S('They were all about discounts.', 3), S('Ninety percent of brands never explain what the product actually does.', 6, 4), S('That changed everything for us.', 10)];
  ss.forEach((s, k) => { s.n = k + 1; });
  const hf = hookToFront({ hookToFront: true }, ss);
  ok('hook to front: the strongest line (a number, a claim, standalone) is proposed and recorded as an option', hf.sentence === 'S003' && hf.use === true && /claim|number/.test(hf.why), `${hf.sentence} "${hf.text}" (${hf.why})`);
  const segs = hookSegments([{ clip: 'raw01', words: [ss[0].w0, ss[3].w1], drop: [ss[2].w0 + 1] }], { ...hf, clip: 'raw01' }, 'C01');
  ok('hook to front in the child cut plan: the hook segment first, then the clip from its start without the hook line (drops kept in range)', segs.length === 3 && segs[0].words[0] === ss[2].w0 && segs[1].words[0] === ss[0].w0 && segs[1].words[1] === ss[2].w0 - 1 && segs[2].words[0] === ss[2].w1 + 1 && !segs[1].drop && !segs[2].drop, JSON.stringify(segs.map((s) => s.words)));
  // clipsBuild on a throwaway job: the report lists "Needs a yes first" and "Left out (why)"
  const J = '_m26-clips', d = mkJob(J);
  const lines = ['Most brands never explain their product and that costs them every sale.', 'Here is the fix that took our store from flat to growing in a month.', 'You show one feature, what it does for the buyer, and a bit of proof.', 'Do that in every email and price stops being the only question.', 'And then the second one is where it gets interesting for the team.', 'It works because the buyer finally sees the difference for themselves.', 'After my divorce the debt made me rethink how we sold everything.', 'I learned that the hard way and it changed the whole business.', 'Price is never the real reason people walk away from a product.', 'They walk away because nobody told them why this one is different.', 'Tell them clearly and the comparison shopping simply stops for good.', 'That is the whole lesson in one sentence you can use tomorrow.'];
  const W = []; let t = 0; for (const l of lines) for (const [k, w] of l.split(' ').entries()) { W.push({ i: W.length, text: w, start: +t.toFixed(2), end: +(t + 0.4).toFixed(2) }); t += k === l.split(' ').length - 1 ? 1.4 : 0.42; }
  fs.mkdirSync(path.join(d, 'analysis', 'words'), { recursive: true }); fs.mkdirSync(path.join(d, 'clips'), { recursive: true });
  fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify({ benefic: 1, job: J, stages: {} }));
  fs.writeFileSync(path.join(d, 'analysis', 'media.json'), JSON.stringify({ job: J, rawOrder: ['raw01'], assets: [{ id: 'raw01', role: 'raw', probe: { duration: t, video: { width: 1920, height: 1080 } } }] }));
  fs.writeFileSync(path.join(d, 'analysis', 'words', 'raw01.json'), JSON.stringify({ words: W }));
  const sid = (k) => `S${String(k).padStart(3, '0')}`;
  fs.writeFileSync(path.join(d, 'clips', 'clips.json'), JSON.stringify({ job: J, from: 'raw', clips: [
    { id: 'C01', from: sid(1), to: sid(4), scores: sc, title: 'Explain the product', hooks: ['Stop competing on price', 'One feature, one proof'], why: 'the whole method', hookToFront: true, hookLine: 'S004' },
    { id: 'C02', from: sid(5), to: sid(6), scores: sc, title: 'The second one', hooks: ['a', 'b'], why: 'x' },
    { id: 'C03', from: sid(7), to: sid(8), scores: sc, title: 'The hard way', hooks: ['a', 'b'], why: 'x' },
    { id: 'C04', from: sid(9), to: sid(12), scores: sc, title: 'Price is never the reason', hooks: ['a', 'b'], why: 'x' }] }));
  const r = await clipsBuild(J, { thumbs: false });
  const md = fs.readFileSync(path.join(d, 'clips-report.md'), 'utf8'), R = await readJSON(path.join(d, 'clips', 'ranked.json'));
  ok('clips report: C02 left out (opens mid-thought), C03 needs a yes (divorce/debt), C01 + C04 ranked; both lists in the report', r.clips.map((c) => c.id).sort().join() === 'C01,C04' && R.leftOut.some((x) => x.id === 'C02') && R.needsYes.some((x) => x.id === 'C03') && /## Needs a yes first \(1\)/.test(md) && /## Left out \(1\)/.test(md), `ranked ${r.clips.map((c) => c.id).join(',')}; left out ${R.leftOut.map((x) => x.id).join(',')}; needs a yes ${R.needsYes.map((x) => x.id).join(',')}`);
  const c4 = R.clips.find((c) => c.id === 'C04'), c1 = R.clips.find((c) => c.id === 'C01');
  ok('clips report: hook to front recorded per clip (Claude named S004 + hookToFront: used; C04: the opening is already the strongest, noted)', c1?.hookFront?.use === true && c1.hookFront.sentence && /Hook to front \(M26, USED\)/.test(md) && c4?.hookFront && /Hook to front/.test(md), `C01 → ${c1?.hookFront?.sentence} "${c1?.hookFront?.text}"; C04 → ${c4?.hookFront?.sentence || c4?.hookFront?.note}`);
} catch (e) { ok('clips section ran', false, e.stack); }

// ---------- 4. deliverables ----------
try {
  const src = path.join(ROOT, 'projects', '_test-raw'), J = '_m26-deliver', d = mkJob(J);
  link(path.join(src, 'exports', '_test-raw-shorts.mp4'), path.join(d, 'exports', `${J}-shorts.mp4`));
  for (const s of ['voice', 'sfx', 'music']) link(path.join(src, 'sound', 'stems', `${s}.wav`), path.join(d, 'sound', 'stems', `${s}.wav`));
  fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify({ benefic: 1, job: J, stages: {} }));
  const dl = path.join(OUT, 'downloads'); fs.rmSync(dl, { recursive: true, force: true });
  const r = await deliverJob(J, { to: dl });
  for (const f of r.files) console.log(`   ${f.name}: ${(f.bytes / 1048576).toFixed(1)} MB, ${f.lufs} LUFS / ${f.truePeak} dBTP${f.note ? `, ${f.note}` : ''}`);
  const F = (k) => r.files.find((f) => f.kind === k);
  ok('deliverables: with-music + without-music masters at -14 LUFS (±1) / under -1 dBTP, measured from the written files', Math.abs(F('with-music').lufs + 14) <= 1 && Math.abs(F('no-music').lufs + 14) <= 1 && F('no-music').truePeak <= -1.0, `${F('with-music').lufs} / ${F('no-music').lufs} LUFS`);
  ok('deliverables: the music is in the with-music master and not in the without-music one', r.correlation && r.correlation.withMusic > r.correlation.noMusic + 0.05 && r.correlation.noMusic < 0.2, JSON.stringify(r.correlation));
  ok('deliverables: phone copy under 30 MB, same length, all checks pass', F('phone').bytes < 30 * 1048576 && r.pass, `${(F('phone').bytes / 1048576).toFixed(1)} MB from ${(fs.statSync(path.join(src, 'exports', '_test-raw-shorts.mp4')).size / 1048576).toFixed(0)} MB; ${r.checks.map((c) => `${c.ok ? 'ok' : 'FAIL'} ${c.name}`).join(', ')}`);
  ok('deliverables: the phone copy was copied to the chosen folder (Downloads stand-in) and the report written', r.copied.length === 1 && fs.existsSync(r.copied[0]) && fs.existsSync(path.join(d, 'deliver-report.md')));
} catch (e) { ok('deliver section ran', false, e.stack); }

for (const d of made) fs.rmSync(d, { recursive: true, force: true });
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed  (temp files in .cache/tmp/m26; throwaway jobs removed)`);
process.exit(pass === results.length ? 0 : 1);
