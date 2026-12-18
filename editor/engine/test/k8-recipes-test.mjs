// K8-K11 kallaway round 2 test (2026-12-17): every scene recipe (presets/kallaway/recipes/index.mjs) on synthetic beats about
// email, built by the real `benefic gfx` (check-page + seek order) in a throwaway 9:16 job; each seeked forward / backward in the
// page (same DOM + pixels), a 6-frame contact sheet, a short sample render (5.6 s, 540x960, 25 fps, a grey box where the K2 speaker
// panel goes) measured by the M47 motion meter (scene events / min, pops); recipe expansion + the planner's pick; the K11 rules
// (pure + on the built job); the K9 entrance timings against K7's measured frames.
//   node engine/test/k8-recipes-test.mjs [--only phone-inbox,funnel] [--no-render]
// Test job: projects/_test-k8 (made from _m15-gfx: its cut, words and face boxes are only READ; style set to kallaway on the copy).
// Out: .cache/tmp/kw8/samples/<recipe>.mp4 + <recipe>.jpg, kw8/overview.jpg, kw8/samples/measure.txt
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { imageDiff, decodePng } from '../lib/png.mjs';
import { gfxBuild, safeArea } from '../lib/gfx.mjs';
import { motionVideo } from '../lib/motion.mjs';
import { sceneRules, sceneRulesJob, expandRecipes, elementCount, cameraMoves } from '../lib/kwscenes.mjs';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null, RENDER = !process.argv.includes('--no-render');
const OUT = path.join(PATHS.tmp, 'kw8'), SAM = path.join(OUT, 'samples'); fs.mkdirSync(SAM, { recursive: true });
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), JOB = '_test-k8', TD = path.join(ROOT, 'projects', JOB);
const REC = await import(pathToFileURL(path.join(ROOT, 'presets', 'kallaway', 'recipes', 'index.mjs')).href);
const W = 1080, H = 1920, DUR = 5.6, STEP = 7, SW = 540, SH = 960, FPS = 25;
// (2026-12-17 fix round) frame check on every rendered sample frame, in pixels (motion blur fooled a one-snapshot look):
// canvas content = pixels with a channel > 70 (the ground and its dots stay under ~50) in the canvas band y 300-1400; title = the
// same in the title band y 90-235. Measured in 1080 units. The safe band is M16's union (x 60-930).
const SAFE = safeArea('9:16', W, H, 'all'), TOL = 10;
function frameBox(buf) {
  const P = decodePng(buf), k = P.w / W, cols = new Uint16Array(P.w), lit = (x, y) => { const i = (y * P.w + x) * P.ch; return Math.max(P.data[i], P.data[i + 1], P.data[i + 2]) > 70 && (P.ch < 4 || P.data[i + 3] > 128); };
  // rows 744-776 skipped: the camera's light streak (a full-width line at the focus y while the camera moves fast) is not content
  for (let y = Math.round(300 * k); y < Math.round(1400 * k); y++) { if (y >= 744 * k && y <= 776 * k) continue; for (let x = 0; x < P.w; x++) if (lit(x, y)) cols[x]++; }
  let x0 = -1, x1 = -1; for (let x = 0; x < P.w; x++) if (cols[x] >= 3) { if (x0 < 0) x0 = x; x1 = x; }
  let title = 0; for (let y = Math.round(90 * k); y < Math.round(235 * k); y++) for (let x = 0; x < P.w; x++) if (lit(x, y)) title++;
  return { x0: x0 < 0 ? null : Math.round(x0 / k), x1: x1 < 0 ? null : Math.round((x1 + 1) / k), title: title / (k * k) };
}
const inSafe = (b) => b.x0 != null && b.x0 >= SAFE.x - TOL && b.x1 <= SAFE.x + SAFE.w + TOL;
const EDGE = 24, inFrameX = (b) => b.x0 != null && b.x0 >= EDGE && b.x1 <= W - EDGE;
// recipes held to the M16 band in their settled frames (fixed 2026-12-17 from Matthew's overview look); the rest must stay off the
// frame edges (the bug class he saw) and are listed in measure.txt when they reach into the platform rails (x > 930)
const STRICT = new Set(['story-chain', 'chapter-list', 'funnel', 'revenue-chart', 'popup-discount']);
const frameRows = [];

// ---- cases: [case, recipe | {name, ...args}, items [text, s], said, title] ----
const CASES = [
  ['phone-inbox', 'phone-inbox', [['Welcome to the list', 0.5], ['Your cart misses you', 1.1], ['Last chance 20%', 1.8], ['New drop is live', 2.4]], 'Four emails land in the inbox: welcome to the list, your cart misses you, last chance 20%, new drop is live.', 'What Lands | *In Their Inbox*'],
  ['doc-build', 'doc-build', [['Subject line', 0.5], ['The hook', 1.4], ['One offer', 2.3], ['Clear CTA', 3.1]], 'Every email needs a subject line, the hook, one offer and a clear CTA.', 'Build The Email | *Section By Section*'],
  ['flow-tree', 'flow-tree', [['Joins the list', 0.4], ['Wait 1 day', 1.1], ['Welcome email', 1.8], ['Bought yet?', 2.5], ['Thank you', 3.1], ['Offer email', 3.7]], 'Someone joins the list, wait 1 day, welcome email. Bought yet? If yes, thank you; if not, the offer email.', 'The Welcome Flow | *Step By Step*'],
  ['live-counter', 'live-counter', [['$40K', 0.5], ['From one flow', 2.6]], 'That flow made $40K from one flow.', 'One Flow | *Keeps Paying*'],
  ['ring-3d', 'ring-3d', [['Every campaign', 0.4], ['Holiday', 1.7], ['Welcome', 2.5]], 'Every campaign you sent this year, holiday, welcome, all of it.', 'A Year Of | *Campaigns*'],
  ['grid-flood', 'grid-flood', [['One email', 0.3], ['Two', 1.0], ['Six', 1.7], ['Twelve', 2.4]], 'One email becomes two, then six, then twelve, and most of them land in spam.', 'More Sends | *Same Spam*'],
  ['funnel', 'funnel', [['Pop-up', 0.4], ['Email list', 1.2], ['Flows', 2.0], ['Revenue', 2.8]], 'Pop-up, email list, flows, revenue, and back again.', 'Traffic Into | *Revenue*'],
  ['meters-gauge', 'meters', [['Open rate 42%', 0.8]], 'Your open rate 42% looks fine.', 'Your *Open Rate*'],
  ['meters-bars', 'meters', [['Campaigns 30%', 0.6], ['Flows 70%', 1.8]], 'Campaigns bring 30% and flows 70%.', 'Where Revenue | *Comes From*'],
  ['bar-compare', 'bar-compare', [['Batch 2%', 0.5], ['Segmented 5%', 1.3], ['Flows 9%', 2.1]], 'Batch sends convert 2%, segmented 5%, flows 9%.', 'Conversion | *By Send Type*'],
  ['node-network', 'node-network', [['Social', 0.3], ['Ads', 0.9], ['SEO', 1.5], ['Email', 2.2]], 'Social, ads, SEO, and all of it flows into email.', 'The Owned | *Channel*'],
  ['versus', 'versus', [['More emails means more unsubscribes', 0.4], ['Better emails keep people', 2.0]], 'More emails means more unsubscribes. But better emails keep people.', 'Myth Vs *Truth*'],
  ['story-chain', 'story-chain', [['They join', 0.3], ['They browse', 1.6], ['They buy', 2.9]], 'They join, they browse, they buy.', 'The *Journey*'],
  ['chapter-list', { name: 'chapter-list', active: 1 }, [['Welcome', 0.5], ['Abandoned cart', 1.1], ['Browse', 1.7], ['Winback', 2.3]], 'Welcome, abandoned cart, browse and winback. Number two, abandoned cart.', 'Four Flows | *Every Store Needs*'],
  ['before-after', 'before-after', [['Before', 0.4], ['After', 1.8]], 'Before the redesign, and after.', 'Same Email | *Rebuilt*'],
  ['zero-stamp', 'zero-stamp', [['You spent 500', 0.5], ['Zero', 2.4]], 'You spent 500 on ads and got zero back.', 'What You *Got Back*'],
  ['crowd-percent', { name: 'crowd-percent', label: 'Never open' }, [['Only 22%', 0.6], ['78%', 2.2]], 'Only 22% open, 78% never open.', 'Who Reads | *Your Emails*'],
  ['calendar-fill', 'calendar-fill', [['12 sends', 0.5], ['Only flows', 2.0]], '12 sends a month, only flows.', 'Your Send | *Calendar*'],
  ['popup-discount', 'popup-discount', [['Get 10% off', 0.8]], 'A pop-up with 10% off.', 'The Pop-Up | *That Converts*'],
  ['coupon-stamp', { name: 'coupon-stamp', code: 'WELCOME10' }, [['10% off', 0.5], ['Used', 2.0]], 'The 10% off code WELCOME10 gets used once.', 'One Code | *Used Once*'],
  ['ab-split', 'ab-split', [['Version A 18%', 0.6], ['Version B 31%', 1.8]], 'Version A got 18%, version B 31%.', 'A/B Test | *The Subject*'],
  ['revenue-chart', 'revenue-chart', [['$12K', 0.5], ['Up 32%', 2.2]], '$12K from email this month, up 32%.', 'Email *Revenue*'],
  ['picked', null, [['Welcome email', 0.5], ['Wait 2 days', 1.4], ['Offer email', 2.3]], 'Welcome email, wait 2 days, then the offer email in the flow.', 'Picked | *By The Planner*'],
].filter((c) => !ONLY || ONLY.has(c[0]));

function makeJob() {
  for (const d of ['plan', 'conform', 'analysis', 'gfx']) fs.mkdirSync(path.join(TD, d), { recursive: true });
  const proj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); proj.job = JOB; proj.preset = 'kallaway'; delete proj.stages.graphics; delete proj.mix; delete proj.kit;
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(proj, null, 2));
  for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json', 'analysis/faces.json']) fs.copyFileSync(path.join(SRC, f), path.join(TD, f));
  const cut = path.join(TD, 'conform', 'cut.mp4');
  if (!fs.existsSync(cut)) { try { fs.linkSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } catch { fs.copyFileSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } }
  const st = fs.statSync(path.join(SRC, 'conform', 'cut.mp4')); fs.utimesSync(cut, st.atime, st.mtime);
}
function writeGroup(group) {
  const beats = group.map((c, j) => {
    const on = 2 + STEP * j;
    return { id: `K${String(j + 1).padStart(2, '0')}`, treatment: 'fullscreen', kind: 'diagram', layout: 'full', said: c[3], on, off: on + DUR, anchor: { word: 0, t: on },
      items: c[2].map(([text, dt]) => ({ text, t: +(on + dt).toFixed(3) })), count: null, broll: null, first: 0, last: 0, start: on, end: on + DUR };
  });
  fs.writeFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), JSON.stringify({ job: JOB, format: '9:16', pass: true, errors: [], beats }, null, 1));
  const graphics = {};
  group.forEach((c, j) => { graphics[beats[j].id] = { template: 'kw-scene', title: c[4], params: c[1] ? { recipe: c[1] } : {} }; });
  fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify({ captions: { on: false }, graphics, skip: [] }, null, 2));
  return beats;
}

const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
const pageUrl = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href;
const fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/';
async function loadOne(pg, g, design, tag, w = W, h = H) {
  await pg.goto(`${pageUrl}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
  const gg = w === W ? g : { ...g, region: { x: 0, y: 0, w, h }, safe: { x: g.safe.x * w / W, y: g.safe.y * h / H, w: g.safe.w * w / W, h: g.safe.h * h / H } };
  const bundle = { format: '9:16', W: w, H: h, fps: FPS, design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [gg] };
  await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'beat', beat: ${JSON.stringify(g.id)} })`);
}
async function tile(dir, pattern, out, cols, rows, w) {
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, pattern), '-vf', `scale=${w}:-2,pad=iw+6:ih+6:3:3:color=0x404040,tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '3', out], 'sheet');
}

const browser = await launch({ width: W, height: H, profile: 'k8-test' });
const pg = await browser.newPage();
const measured = [], built = [];
let spec0 = null;
try {
  makeJob();
  for (let gi = 0; gi < CASES.length; gi += 6) {
    const group = CASES.slice(gi, gi + 6), beats = writeGroup(group);
    let r;
    try { r = await gfxBuild(JOB, { noRender: true }); } catch (e) { for (const c of group) ok(`${c[0]}: builds`, false, e.message.slice(0, 400)); continue; }
    const spec = await readJSON(path.join(TD, 'gfx', 'spec.json')); spec0 = spec;
    for (const [j, c] of group.entries()) {
      const id = beats[j].id, g = spec.graphics.find((x) => x.id === id), label = c[0];
      const errs = r.errors.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg)), scriptErr = r.errors.filter((e) => e.check === 'script' || /kw-scene/.test(e.msg));
      const warns = r.warnings.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg) && !['safe', 'unspoken', 'reading'].includes(e.check));
      ok(`${label}: check-page clean`, !errs.length && !scriptErr.length, [...errs, ...scriptErr].map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 700) + (warns.length ? `  (CHECK: ${warns.map((w) => `${w.check}: ${w.msg}`).join(' | ').slice(0, 300)})` : ''));
      ok(`${label}: build seek-order check identical`, r.seekOrder && !r.seekOrder.differ.includes(id), r.seekOrder ? `differ: ${r.seekOrder.differ.join(', ') || 'none'}` : 'no seek check');
      if (!g) { ok(`${label}: in spec`, false); continue; }
      const want = c[1] ? (typeof c[1] === 'string' ? c[1] : c[1].name) : null;
      ok(`${label}: expanded from ${want ? `recipe "${want}"` : 'a picked recipe'}`, g.params?.scene && (want ? g.params.recipeName === want && g.params.sceneFrom === 'recipe' : g.params.sceneFrom === 'picked' && REC.NAMES.includes(g.params.recipeName)), `${g.params?.sceneFrom}: ${g.params?.recipeName}`);
      built.push(g);
      // seek forward / backward at 6 times (full size)
      await pg.size(W, H); await pg.transparent();
      await loadOne(pg, g, spec.design, label);
      const e0 = pg.errors.length, ts = [0.3, 0.9, 1.6, 2.4, 3.3, Math.min(g.dur - 0.12, 4.8)];
      const A = [], B = [];
      for (const t of ts) { await pg.eval(`MG.seek(${t}); ${raf}`); A.push({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
      await pg.eval(`MG.seek(${g.dur + 3}); ${raf}`);
      for (const t of [...ts].reverse()) { await pg.eval(`MG.seek(${t}); ${raf}`); B.unshift({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
      const bad = ts.filter((t, i) => A[i].dom !== B[i].dom || imageDiff(A[i].png, B[i].png).differ);
      ok(`${label}: same frame forward and backward at ${ts.length} times`, !bad.length && pg.errors.length === e0, `${bad.length ? `differs at ${bad.join(', ')} s` : 'identical'}${pg.errors.length > e0 ? `; page error ${pg.errors.at(-1).slice(0, 200)}` : ''}`);
      const fd = path.join(OUT, '_frames'); fs.rmSync(fd, { recursive: true, force: true }); fs.mkdirSync(fd, { recursive: true });
      A.forEach((x, i) => fs.writeFileSync(path.join(fd, `f${String(i).padStart(3, '0')}.png`), x.png));
      await tile(fd, 'f%03d.png', path.join(SAM, `${label}.jpg`), 6, 1, 360);
      fs.copyFileSync(path.join(fd, 'f004.png'), path.join(OUT, `_hold-${String(gi + j).padStart(2, '0')}.png`));
      // the sample render: 5.6 s at 540x960, 25 fps, every frame seeked; the K2 panel area drawn as a grey box for context
      if (RENDER) {
        await pg.size(SW, SH); await pg.transparent();
        await loadOne(pg, g, spec.design, `${label}-s`, SW, SH);
        const sd = path.join(OUT, '_render'); fs.rmSync(sd, { recursive: true, force: true }); fs.mkdirSync(sd, { recursive: true });
        const N = Math.round(g.dur * FPS);
        const boxes = [];
        for (let k = 0; k < N; k++) { await pg.eval(`MG.seek(${(k / FPS).toFixed(3)}); ${raf}`); const png = await pg.png(); fs.writeFileSync(path.join(sd, `r${String(k).padStart(4, '0')}.png`), png); boxes.push({ t: k / FPS, ...frameBox(png) }); }
        // settled frames = the hold time the overview shows (3.3 s) and the last 1.2 s (the whole picture); every frame after 1 s needs a title
        const settled = boxes.filter((b) => Math.abs(b.t - 3.3) < 0.02 || b.t >= g.dur - 1.2), strict = STRICT.has(label), out = settled.filter((b) => !(strict ? inSafe(b) : inFrameX(b)));
        const allIn = boxes.filter(inSafe).length, untitled = boxes.filter((b) => b.t >= 1.0 && b.title < 300);
        const ext = (L) => { const v = L.filter((b) => b.x0 != null); return v.length ? `x ${Math.min(...v.map((b) => b.x0))}-${Math.max(...v.map((b) => b.x1))}` : 'empty'; };
        frameRows.push(`${label.padEnd(16)} settled ${ext(settled).padEnd(12)} all frames ${ext(boxes).padEnd(12)} in safe ${String(Math.round(100 * allIn / boxes.length)).padStart(3)} %  untitled ${untitled.length}${settled.every(inSafe) ? '' : '  WARN settled frames reach past the M16 band'}`);
        ok(`${label}: settled frames (3.3 s + last 1.2 s, ${settled.length}) have content, all inside ${strict ? `the M16 safe band x ${SAFE.x}-${SAFE.x + SAFE.w}` : `the frame (x ${EDGE}-${W - EDGE})`}`, settled.length > 0 && !out.length, `${ext(settled)}; ${out.length ? `outside at ${out.slice(0, 4).map((b) => `${b.t.toFixed(2)} s (${b.x0}-${b.x1})`).join(', ')}` : 'ok'}; ${Math.round(100 * allIn / boxes.length)} % of all ${boxes.length} frames inside`);
        ok(`${label}: titled in every frame after 1 s`, boxes.length > 0 && !untitled.length, untitled.length ? `${untitled.length} untitled, first at ${untitled[0].t.toFixed(2)} s` : `${boxes.filter((b) => b.t >= 1).length} frames`);
        const mp4 = path.join(SAM, `${label}.mp4`);
        await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(sd, 'r%04d.png'), '-vf', `drawbox=x=35:y=704:w=470:h=256:color=0x3a3340@1:t=fill,drawbox=x=150:y=640:w=240:h=22:color=0x6a6070@1:t=fill,format=yuv420p`, '-c:v', 'libx264', '-crf', '24', '-preset', 'veryfast', mp4], 'sample');
        fs.rmSync(sd, { recursive: true, force: true });
        const M = await motionVideo(mp4, { outDir: path.join(SAM, '_motion'), name: label, crop: null, stripPng: false });
        measured.push({ label, recipe: g.params.recipeName, events: M.events.perMin, camera: M.camera.moves, pops: M.pops.length, still: M.stillness.share });
        ok(`${label}: sample rendered (${N} frames) and measured`, fs.existsSync(mp4) && Number.isFinite(M.events.perMin), `${M.events.perMin} events/min, ${M.camera.moves} camera, still ${Math.round(M.stillness.share * 100)} %, pops ${M.pops.length}`);
      }
    }
  }
} finally { browser.close(); }
// overview of every recipe at its 5th sheet time
{ const holds = fs.readdirSync(OUT).filter((f) => /^_hold-\d+\.png$/.test(f)).sort(); const fd = path.join(OUT, '_ov'); fs.rmSync(fd, { recursive: true, force: true }); fs.mkdirSync(fd, { recursive: true });
  holds.forEach((f, i) => fs.renameSync(path.join(OUT, f), path.join(fd, `f${String(i).padStart(3, '0')}.png`)));
  if (holds.length) await tile(fd, 'f%03d.png', path.join(OUT, 'overview.jpg'), 6, Math.ceil(holds.length / 6), 300);
  fs.rmSync(fd, { recursive: true, force: true }); fs.rmSync(path.join(OUT, '_frames'), { recursive: true, force: true }); }
if (measured.length) {
  const lines = ['recipe sample measures (M47 on the 540x960 sample; whole frame incl. title; K7 panels: 24.4 events/min median, 18.3-27.3)', ...measured.map((m) => `${m.label.padEnd(16)} ${String(m.recipe).padEnd(15)} events/min ${String(m.events).padStart(6)}  camera ${String(m.camera).padStart(2)}  pops ${m.pops}  still ${Math.round(m.still * 100)} %`)];
  lines.push('', `frame check (every sample frame, 1080 units; safe band x ${SAFE.x}-${SAFE.x + SAFE.w})`, ...frameRows); fs.writeFileSync(path.join(SAM, 'measure.txt'), lines.join('\n') + '\n'); console.log(lines.map((l) => `      ${l}`).join('\n'));
  // K11 on the samples by the rule itself (measured events + the planned second route): no recipe may FAIL kw-events
  const fake = { graphics: built.map((g, i) => ({ ...g, id: `S${i}`, on: i * 10, panel: true })) }, rr = sceneRules(fake, {}, measured.map((m, i) => ({ id: `S${i}`, eventsPerMin: m.events })));   // built[] and measured[] are pushed in the same case order
  const evE = rr.errors.filter((e) => e.check === 'kw-events'), evW = rr.warnings.filter((e) => e.check === 'kw-events' && /meter reads/.test(e.msg));
  ok('K11 events rule on the samples: no recipe FAILs (a low meter reading on continuous motion WARNs with the planned count)', !evE.length, `${evE.map((e) => e.msg.slice(0, 80)).join(' | ') || 'no FAIL'}; meter-vs-plan warnings: ${evW.map((e) => e.msg.split(':')[0]).join(', ') || 'none'}`);
  ok('measures disagree and are both reported: planned events/min per sample', rr.rows.every((r) => r.plannedPerMin > 0), rr.rows.map((r) => `${r.recipe} ${r.eventsPerMin}/${r.plannedPerMin}`).join(', '));
}

// ---- recipes as data: every recipe expands, has camera moves and named things; the pick never repeats ----
{
  const beat = { items: [{ text: 'Welcome email 40%', t: 0.6 }, { text: 'Wait 2 days', t: 1.6 }, { text: 'Offer email', t: 2.5 }], dur: 5.5, said: 'welcome email 40%, wait 2 days, offer email', title: 'T' };
  const bad = REC.NAMES.filter((n) => { const S = REC.expand(n, beat); return !(S._recipe === n && cameraMoves(S) >= 1 && elementCount(S) >= 2 && (S.enter === 'snap')); });
  ok(`all ${REC.NAMES.length} recipes expand with >= 1 camera move, >= 2 named things and snap entrances`, !bad.length, bad.join(', '));
  const n1 = REC.pick(beat), n2 = REC.pick(beat, [n1]);
  ok('pick: a flow beat picks flow-tree, and something else when the previous panel used it', n1 === 'flow-tree' && n2 !== n1 && REC.NAMES.includes(n2), `${n1} then ${n2}`);
  ok('pick: words decide (coupon / pop-up / A/B / percent of list)', REC.pick({ items: [{ text: 'the code WELCOME10', t: 0.5 }] }) === 'coupon-stamp' && REC.pick({ items: [{ text: 'a pop-up', t: 0.5 }] }) === 'popup-discount' && REC.pick({ items: [{ text: 'A/B test it', t: 0.5 }] }) === 'ab-split' && REC.pick({ items: [{ text: '22% of your list', t: 0.5 }] }) === 'crowd-percent');
  let threw = false; try { REC.expand('nope', beat); } catch { threw = true; }
  ok('an unknown recipe name is an error that lists the names', threw);
  // no overshoot in any recipe (K7: none seen): no pop entrances, no overshooting eases
  const over = REC.NAMES.filter((n) => (REC.expand(n, beat).elements || []).some((e) => ['pop'].includes(e.enter) || ['popOver', 'bounceHard', 'crashIn'].includes(e.ease)));
  ok('no recipe uses an overshooting entrance or ease', !over.length, over.join(', '));
}
// ---- K9 entrance timings against K7's measured frames (24 fps): snap 2-3 f, streak 4 f, depth 9 f, tilt ~18 f; push2 0.42 s + >= 1.2 s ----
{
  const src = fs.readFileSync(path.join(ROOT, 'presets', 'kallaway', 'templates', 'kw-scene.js'), 'utf8');
  const E = Object.fromEntries([...src.matchAll(/(snap|depth|streak|tilt): (\d\.\d+)/g)].map((m) => [m[1], +m[2]]));
  ok('K9 entrances match K7 (snap 0.08-0.17 s, streak 0.17, depth 0.37, tilt 0.75)', E.snap >= 0.08 && E.snap <= 0.17 && E.streak === 0.17 && E.depth === 0.37 && E.tilt === 0.75, JSON.stringify(E));
  ok('K9 snap / depth / streak / tilt are ease-out curves (no back ease)', /enter === 'snap'\) \{ const r = \(cv \|\| ease\.out3\)/.test(src) && /enter === 'depth'\) \{ const r = \(cv \|\| ease\.out5\)/.test(src) && /enter === 'tilt'\) \{ const r = \(cv \|\| ease\.out5\)/.test(src));
  ok('K9 push2: 0.42 s fast phase, slow glide default 1.4 s', /move === 'push2' \? 0\.42/.test(src) && /k\.slow \?\? 1\.4/.test(src));
  const badHex = src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [], badFont = (src.match(/font-family\s*:\s*[^;"'`]+/gi) || []).filter((m) => !/var\(--font-/.test(m));
  ok('kw-scene.js still tokens only, no Math.random / timers / fetch', !badHex.length && !badFont.length && !/Math\.random|setTimeout|setInterval|requestAnimationFrame|fetch\(|XMLHttpRequest/.test(src), [...badHex, ...badFont].join(', '));
}
// ---- K11 rules: pure ----
{
  const sc = (o = {}) => ({ enter: 'snap', elements: [{ kind: 'box' }, { kind: 'box' }, { kind: 'box' }], camera: [{ at: 1, move: 'ease' }], ...o });
  const G = (id, on, dur, params) => ({ id, template: 'kw-scene', panel: true, on, dur, params });
  const spec = { graphics: [
    G('A', 0, 5, { sceneFrom: 'auto' }),
    G('B', 6, 5, { scene: sc({ camera: [] }), sceneFrom: 'scene' }),
    G('C', 12, 5, { scene: sc(), sceneFrom: 'recipe', recipeName: 'funnel' }),
    G('D', 18, 5, { scene: sc(), sceneFrom: 'recipe', recipeName: 'funnel' }),
    G('E', 24, 5, { scene: sc({ elements: [{ kind: 'box' }] }), sceneFrom: 'recipe', recipeName: 'meters' }),
    G('F', 30, 5, { scene: sc({ enter: undefined }), sceneFrom: 'scene' }),
    G('G', 36, 3, { scene: sc({ camera: [] }), sceneFrom: 'recipe', recipeName: 'versus' }),
  ] };
  const rows = [{ id: 'C', eventsPerMin: 15 }, { id: 'D', eventsPerMin: 25 }, { id: 'E', eventsPerMin: 35 }];
  const r = sceneRules(spec, {}, rows), has = (k, id, list = r.errors) => list.some((x) => x.check === k && x.msg.startsWith(`${id}:`));
  ok('K11: auto layout panel FAILs', has('kw-auto', 'A'));
  ok('K11: a 5 s panel with no camera move FAILs; a 3 s one does not', has('kw-camera', 'B') && !has('kw-camera', 'G'));
  ok('K11: the same recipe twice in a row FAILs (the second one)', has('kw-same', 'D') && !has('kw-same', 'C'));
  ok('K11: 1 named thing FAILs', has('kw-elements', 'E'));
  ok('K11: events/min 15 FAIL, 25 passes, 35 WARNs (target 22-30)', has('kw-events', 'C') && !has('kw-events', 'D') && !has('kw-events', 'D', r.warnings) && has('kw-events', 'E', r.warnings));
  ok('K11: default pop entrances WARN as overshoot', has('kw-overshoot', 'F', r.warnings) && !has('kw-overshoot', 'C', r.warnings));
  ok('K11: unmeasured panels are listed, not passed silently', r.unmeasured.includes('A') && r.unmeasured.includes('B'));
}
// ---- K11 on the built job (the function benefic audit / qa call) + expansion is deterministic ----
if (spec0) {
  const r = await sceneRulesJob(JOB, TD);
  ok('K11 on the built test job: runs from the style audit.json, a row per panel, no auto layout, no camera error', r && r.rows.length === spec0.graphics.filter((g) => g.template === 'kw-scene').length && !r.errors.some((e) => e.check === 'kw-auto' || e.check === 'kw-camera'), r ? `${r.errors.length} error(s): ${r.errors.map((e) => `${e.check} ${e.msg.slice(0, 60)}`).join(' | ').slice(0, 300)}` : 'off');
  const g = built[0], copy = JSON.parse(JSON.stringify({ ...g, params: { recipe: g.params.recipeName } }));
  await expandRecipes(TD, [copy]);
  ok('expansion is deterministic (rebuilt scene identical)', JSON.stringify(copy.params.scene) === JSON.stringify(g.params.scene));
}

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed  (samples + sheets in ${SAM}, overview ${path.join(OUT, 'overview.jpg')})`);
process.exitCode = failed ? 1 : 0;
