// K3 kallaway graphics kit test: every kw-scene element kind, a full sample scene (title + 8 elements + 3 camera moves), the
// auto layout (chain / list / counter), dark and light, built by the real `benefic gfx` (check-page + its seek-order check) in a
// throwaway 9:16 job, then seeked again in the page at six times forward / backward (DOM state identical, pixels within raster
// noise), and a contact sheet per case. Then the ref-1 replica (0-15 s as three panel beats, ref-1's own word times) side by side
// with the reference at 4 fps.
//   node engine/test/k3-kallaway-kit-test.mjs [--only box,sample] [--no-replica] [--replica-only]
// Test job: projects/_test-k3 (made from _m15-gfx: its cut, words and face boxes are only READ; style set to kallaway on the copy).
// Out: .cache/tmp/k3/<case>.jpg (6 frames), k3/overview.jpg (every case at its hold), k3/replica-ref1.jpg (left ref, right ours).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { imageDiff } from '../lib/png.mjs';
import { gfxBuild } from '../lib/gfx.mjs';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null, REPLICA = !process.argv.includes('--no-replica'), KIT = !process.argv.includes('--replica-only');
const OUT = path.join(PATHS.tmp, 'k3'); fs.mkdirSync(OUT, { recursive: true });
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), JOB = '_test-k3', TD = path.join(ROOT, 'projects', JOB);
const TPL = path.join(ROOT, 'presets', 'kallaway', 'templates', 'kw-scene.js');
const W = 1080, H = 1920, DUR = 5.6, STEP = 7;

// ---- cases: [name, scene | null (auto layout), items [text, s], said, extra gfx.json fields] ----
const sc = (elements, o = {}) => ({ elements, ...o });
const CASES = [
  ['box', sc([{ id: 'a', kind: 'box', x: 540, y: 640, w: 560, text: 'The Easiest Way To Build Understanding', at: 0.4 }, { id: 'b', kind: 'box', x: 540, y: 900, text: 'Relating *It* To', tag: 'New Concept', at: 1.4 }, { id: 'c', kind: 'box', tone: 'red', x: 540, y: 1100, text: 'Problem', at: 2.2 }], { title: 'Outlined *Label* Boxes' }),
    [['easiest way', 0.4]], 'outlined label boxes: the easiest way to build understanding is relating it to a new concept, the problem'],
  ['node', sc([{ id: 'a', kind: 'node', x: 260, y: 760, w: 220, text: 'New Concept', dot: 'top', at: 0.4 }, { id: 'b', kind: 'node', x: 820, y: 760, w: 220, icon: 'brain', text: 'Existing Concept', dot: ['top', 'bottom'], at: 1.0 }, { id: 'c', kind: 'node', x: 540, y: 1060, icon: 'target', tone: 'green', text: 'Goal', at: 1.6 }], { title: 'Nodes With *Icons*' }),
    [['new concept', 0.4]], 'nodes with icons: a new concept, an existing concept, the goal'],
  ['icon', sc(['anchor', 'person', 'brain', 'doc', 'phone', 'play', 'eye', 'dollar', 'chart', 'clock', 'target', 'check', 'cross', 'star'].map((n, i) => ({ id: n, kind: 'icon', icon: n, x: 180 + (i % 4) * 240, y: 420 + Math.floor(i / 4) * 240, w: 150, tone: ['red', 'white', 'green'][i % 3], at: 0.2 + i * 0.08 })), { title: 'Every *Icon*' }),
    [['icon', 0.2]], 'every icon'],
  ['line', sc([{ id: 'a', kind: 'node', x: 200, y: 600, text: 'New', dot: 'right', at: 0.2 }, { id: 'b', kind: 'node', x: 880, y: 600, text: 'Known', at: 0.3 }, { id: 'c', kind: 'icon', icon: 'anchor', x: 540, y: 960, at: 0.3 }, { id: 'd', kind: 'node', x: 880, y: 1150, text: 'Proof', at: 0.3 },
    { id: 'l1', kind: 'line', from: 'a', to: 'b', at: 0.6, label: 'Relating To', dots: 'both' }, { id: 'l2', kind: 'line', from: 'c', to: 'a.bottom', style: 'solid', at: 1.4, dots: 'end' }, { id: 'l3', kind: 'line', from: 'c', to: 'd', route: 'elbow', tone: 'red', style: 'solid', at: 2.0, dots: 'start' }, { id: 'l4', kind: 'line', from: 'c', to: 'b.bottom', curve: 0.2, tone: 'green', at: 2.6 }], { title: 'Connectors *Draw On*' }),
    [['relating to', 0.6]], 'connectors draw on: new, relating to known, proof'],
  ['pill', sc([{ id: 'a', kind: 'pill', x: 540, y: 640, text: 'Common Problem', sub: 'Before', at: 0.4 }, { id: 'b', kind: 'pill', tone: 'green', x: 540, y: 860, text: '*Desired* Outcome', at: 1.2 }]),
    [['common problem', 0.4]], 'the common problem before, the desired outcome'],
  ['chip', sc([{ id: 'a', kind: 'chip', n: 1, x: 540, y: 640, w: 800, text: 'Broaden The Outcome Frame', at: 0.4 }, { id: 'b', kind: 'chip', n: 2, x: 540, y: 800, w: 800, text: 'Anchor *Terms*', at: 1.0 }], { title: 'Glossy *Chips*' }),
    [['broaden', 0.4]], 'glossy chips: broaden the outcome frame, anchor terms'],
  ['list', sc([{ id: 'L', kind: 'list', x: 540, y: 760, at: 0.2, items: [{ text: 'Anchor Terms', at: 0.8 }, { text: 'Villain Framing', at: 1.5 }, { text: 'Open Loops', at: 2.2 }, { text: 'Callbacks', at: 2.9 }], active: { index: 1, at: 3.8 } }], { title: 'Four *Storytelling* Hacks' }),
    [['anchor terms', 0.8], ['villain', 1.5]], 'four storytelling hacks: anchor terms, villain framing, open loops and callbacks. Number two, villain framing'],
  ['counter', sc([{ id: 'a', kind: 'counter', x: 540, y: 420, text: '457K', from: 12, at: 0.3 }, { id: 'b', kind: 'counter', look: 'card', w: 520, x: 540, y: 760, label: 'Views This Month', text: '94K', chart: true, tone: 'good', at: 0.8 }, { id: 'c', kind: 'counter', look: 'plain', x: 540, y: 1110, text: '$30K', tone: 'good', at: 1.4 }]),
    [['457K', 0.3]], 'from 12 to 457K followers, 94K views this month, $30K'],
  ['pulse', sc([{ id: 'a', kind: 'node', x: 540, y: 760, text: 'Tap', at: 0.2 }, { id: 'p1', kind: 'pulse', x: 540, y: 760, at: 0.8 }, { id: 'p2', kind: 'pulse', x: 540, y: 760, tone: 'green', at: 2.0 }, { id: 'p3', kind: 'pulse', x: 540, y: 760, at: 4.0 }], { title: 'Tap *Pulse*' }),
    [['tap', 0.2]], 'tap pulse'],
  ['phone', sc([{ id: 'ph', kind: 'phone', x: 330, y: 760, name: 'Remora', stats: [{ n: '544', l: 'posts' }, { n: '457k', l: 'followers' }, { n: '437', l: 'following' }], counter: { text: '457K', from: 120 }, at: 0.3 }, { id: 'r', kind: 'phone', reel: true, x: 790, y: 760, w: 300, at: 1.0 }], { title: 'Phone *Mockups*' }),
    [['457K', 0.3]], 'phone mockups: remora went from 120 to 457K followers'],
  ['card', sc([{ id: 'a', kind: 'card', x: 300, y: 740, w: 300, h: 540, tag: 'New Concept', title: 'Using A Villain', at: 0.3 }, { id: 'b', kind: 'card', x: 780, y: 740, at: 0.9 }], { title: 'Clip *Cards*' }),
    [['villain', 0.3]], 'clip cards: a new concept, using a villain'],
  ['grid', sc([{ id: 'g', kind: 'grid', x: 540, y: 760, n: 6, cols: 3, at: 0.3, flash: 4, flashAt: 1.6, flashHold: true }], { title: 'Six *Formats*' }),
    [['formats', 0.3]], 'six formats'],
  ['ring', sc([{ id: 'r', kind: 'ring', x: 540, y: 760, n: 8, at: 0.2, center: '*Better Storyteller*', centerAt: 1.2 }]),
    [['storyteller', 1.2]], 'a better storyteller'],
  ['crowd', sc([{ id: 'c', kind: 'crowd', x: 540, y: 760, n: 18, rings: 2, red: 6, redAt: 1.8, at: 0.2 }], { title: 'Most People *Scroll*' }),
    [['people', 0.2]], 'most people scroll'],
  ['doc', sc([{ id: 'd', kind: 'doc', x: 540, y: 760, w: 640, title: 'New Script', lines: ['What does the viewer', 'already understand?'], at: 0.3 }]),
    [['script', 0.3]], 'new script: what does the viewer already understand?'],
  ['cta', sc([{ id: 'c', kind: 'cta', x: 540, y: 740, keyword: 'Story', sub: 'To Get The Doc', at: 0.3 }]),
    [['story', 0.3]], 'comment story to get the doc'],
  ['text', sc([{ id: 'a', kind: 'text', x: 540, y: 640, text: 'More Views', at: 0.3 }, { id: 'b', kind: 'text', style: 'serif', x: 540, y: 760, text: 'Fewer Buyers', tone: 'red', at: 1.0 }]),
    [['views', 0.3]], 'more views, fewer buyers'],
  ['scanner', sc([{ id: 'k', kind: 'card', x: 540, y: 760, w: 360, h: 600, at: 0.2 }, { id: 's', kind: 'scanner', target: 'k', at: 0.9, dur: 1.0, hold: 3 }], { title: 'Scan The *Clip*' }),
    [['clip', 0.2]], 'scan the clip'],
  ['sample', {
    title: { lines: ['Relate The New Concept', 'To An *Existing Concept*'], mark: 'bar', markLine: 2 },
    elements: [
      { id: 'anchor', kind: 'icon', icon: 'anchor', x: 540, y: 470, at: 0.1 },
      { id: 'new', kind: 'node', x: 220, y: 930, w: 290, size: 50, text: 'New Concept', dot: 'top', at: 0.3 },
      { id: 'old', kind: 'node', x: 860, y: 930, w: 290, size: 50, text: 'Existing Concept', dot: 'top', at: 0.5 },
      { id: 'la', kind: 'line', from: 'anchor', to: 'new.top', style: 'solid', at: 0.5 },
      { id: 'lb', kind: 'line', from: 'anchor', to: 'old.top', style: 'solid', at: 0.7 },
      { id: 'rel', kind: 'line', from: 'new', to: 'old', label: 'Relating To', labelSize: 50, at: 1.0 },
      { id: 'pulse', kind: 'pulse', x: 540, y: 470, at: 1.5 },
      { id: 'phone', kind: 'phone', x: 1640, y: 760, counter: { text: '457K', from: 12, size: 52 }, at: 2.1 },
      { id: 'pill', kind: 'pill', tone: 'green', x: 1640, y: 1180, size: 52, text: 'Proof', at: 2.9 },
    ],
    camera: [{ at: 2.0, x: 1640, y: 760, move: 'whip' }, { at: 3.1, zoom: 1.35, move: 'ease' }, { at: 4.0, x: 1090, y: 760, zoom: 0.62, move: 'ease', ease: 'out' }],
  }, [['relating', 1.0], ['457K', 2.1]], 'relate the new concept to an existing concept, relating to, 457K followers, proof'],
  ['sample-light', 'sample', [['relating', 1.0], ['457K', 2.1]], 'relate the new concept to an existing concept, relating to, 457K followers, proof', { theme: 'light' }],
  ['auto-chain', null, [['Write the hook before the script', 0.4], ['Show the proof on screen early', 1.6], ['Ask for one single comment', 2.8]], 'Write the hook before the script, show the proof on screen early, then ask for one single comment.', { title: 'Three *Steps*' }],
  ['auto-list', null, [['Anchor terms', 0.5], ['Villains', 1.2], ['Open loops', 1.9], ['Callbacks', 2.6]], 'Anchor terms, villains, open loops and callbacks.', { title: 'The *Storytelling* Kit' }],
  ['auto-counter', null, [['Followers 457K', 0.6]], 'We hit 457K followers.', { title: 'Growth | *In One Year*' }],
  ['auto-list-light', null, [['Anchor terms', 0.5], ['Villains', 1.2], ['Open loops', 1.9]], 'Anchor terms, villains and open loops.', { title: 'The *Storytelling* Kit', theme: 'light' }],
].filter((c) => !ONLY || ONLY.has(c[0]));
const sceneOf = (c) => { const s = c[1] === 'sample' ? CASES.find((x) => x[0] === 'sample')?.[1] || null : c[1]; return s ? { ...s, ...(c[4]?.theme ? { theme: c[4].theme } : {}) } : null; };

// ---- the test job (never the source job: only read from it) ----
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
  group.forEach((c, j) => { const s = sceneOf(c), x = c[4] || {}; graphics[beats[j].id] = { template: 'kw-scene', ...(x.title ? { title: x.title } : {}), params: s ? { scene: s } : x.theme ? { theme: x.theme } : {} }; });
  fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify({ captions: { on: false }, graphics, skip: [] }, null, 2));
  return beats;
}

const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
const pageUrl = pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href;
const fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/';
async function loadOne(pg, g, design, tag) {
  await pg.goto(`${pageUrl}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
  const bundle = { format: '9:16', W, H, fps: 25, design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [g] };
  await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'beat', beat: ${JSON.stringify(g.id)} })`);
}
async function sheet(pngs, out, cols, w = 360) {
  const dir = path.join(OUT, '_frames'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  pngs.forEach((b, i) => fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, '0')}.png`), b));
  const rows = Math.ceil(pngs.length / cols);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, 'f%03d.png'), '-vf', `scale=${w}:-2,pad=iw+6:ih+6:3:3:color=0x404040,tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '3', out], 'sheet');
}

const browser = await launch({ width: W, height: H, profile: 'k3-test' });
const pg = await browser.newPage();
let design = null;
const holds = [];
try {
  makeJob();
  if (KIT) for (let gi = 0; gi < CASES.length; gi += 6) {
    const group = CASES.slice(gi, gi + 6), beats = writeGroup(group);
    let r;
    try { r = await gfxBuild(JOB, { noRender: true }); } catch (e) { for (const c of group) ok(`${c[0]}: builds`, false, e.message.slice(0, 400)); continue; }
    const spec = await readJSON(path.join(TD, 'gfx', 'spec.json')); design = spec.design;
    await pg.size(W, H); await pg.transparent();
    for (const [j, c] of group.entries()) {
      const id = beats[j].id, g = spec.graphics.find((x) => x.id === id), label = c[0];
      const errs = r.errors.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg)), warns = r.warnings.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg) && e.check !== 'safe');
      const scriptErr = r.errors.filter((e) => e.check === 'script' || /kw-scene/.test(e.msg));
      ok(`${label}: check-page clean`, !errs.length && !scriptErr.length, [...errs, ...scriptErr].map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 600) + (warns.length ? `  (CHECK: ${warns.map((w) => `${w.check}: ${w.msg}`).join(' | ').slice(0, 300)})` : ''));
      ok(`${label}: build seek-order check identical`, r.seekOrder && !r.seekOrder.differ.includes(id), r.seekOrder ? `differ: ${r.seekOrder.differ.join(', ') || 'none'}` : 'no seek check');
      if (!g) { ok(`${label}: in spec`, false); continue; }
      await loadOne(pg, g, spec.design, label);
      const e0 = pg.errors.length;
      const ts = [0.25, 0.7, 1.3, 2.2, g.holdT, Math.min(g.dur - 0.12, 4.6)].map((x) => +Math.max(0, Math.min(g.dur - 0.02, x)).toFixed(3));
      const A = [], B = [];
      for (const t of ts) { await pg.eval(`MG.seek(${t}); ${raf}`); A.push({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
      await pg.eval(`MG.seek(${g.dur + 3}); ${raf}`);
      for (const t of [...ts].reverse()) { await pg.eval(`MG.seek(${t}); ${raf}`); B.unshift({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
      const bad = ts.filter((t, i) => A[i].dom !== B[i].dom || imageDiff(A[i].png, B[i].png).differ);
      if (bad.length) { const i = ts.indexOf(bad[0]), a = A[i].dom.split('\n'), b = B[i].dom.split('\n'), k = a.findIndex((l, x) => l !== b[x]); if (k >= 0) console.log(`      DOM differs at ${bad[0]} s: ${(a[k] || '').slice(0, 160)}  <>  ${(b[k] || '').slice(0, 160)}`); }
      ok(`${label}: same frame forward and backward at ${ts.length} times`, !bad.length && pg.errors.length === e0, `${bad.length ? `differs at ${bad.join(', ')} s` : 'identical'}${pg.errors.length > e0 ? `; page error ${pg.errors.at(-1).slice(0, 200)}` : ''}`);
      await pg.eval(`MG.seek(${g.holdT}); ${raf}`);
      const eff = await pg.eval(`[...document.querySelectorAll('[data-text="1"]')].map((e) => { const r = e.getBoundingClientRect(); return e.offsetHeight ? { t: e.textContent.slice(0, 24), px: Math.round(parseFloat(getComputedStyle(e).fontSize) * r.height / e.offsetHeight) } : null; }).filter((x) => x && x.px < 30)`);
      if (eff.length) console.log(`      CHECK ${label}: on screen under 30 px at the hold (camera zoom): ${eff.map((x) => `"${x.t}" ${x.px}`).join(', ')}`);
      await sheet(A.map((x) => x.png), path.join(OUT, `${label}.jpg`), 6);
      holds.push(A[4].png);
    }
  }
  if (holds.length) await sheet(holds, path.join(OUT, 'overview.jpg'), 6, 300);

  // ---- ref-1 replica: 0-15 s as the three panel beats of the reel (fullface 3.25-5.1 is K2's job: left black here) ----
  if (REPLICA) {
    const words = (await readJSON(path.join(ROOT, 'presets', 'kallaway', 'reference', 'ref-1.transcript.json'))).words;
    const wt = (w, from, on) => { const x = words.find((q) => q.start >= from - 0.01 && String(q.text).toLowerCase().replace(/[^a-z']/g, '') === w); return x ? +(x.start - on).toFixed(3) : null; };
    const R = [
      { on: 0, off: 3.25, said: 'This is one of the easiest techniques for becoming a better storyteller.', scene: {
        title: { lines: ['The Easiest Technique', 'For Becoming A *Better Storyteller*'], markLine: 2, at: 0, enterDur: 0.6 },
        elements: [
          { id: 'anchor', kind: 'icon', icon: 'anchor', x: 540, y: 490, w: 104, at: 0 , enter: 'fade' },
          { id: 'new', kind: 'node', x: 220, y: 946, w: 176, size: 28, text: 'New Concept', dot: 'top', at: 0, enter: 'fade' },
          { id: 'old', kind: 'node', x: 860, y: 946, w: 176, size: 28, text: 'Existing Concept', dot: 'top', at: 0, enter: 'fade' },
          { id: 'la', kind: 'line', from: 'anchor', to: 'new.top', style: 'solid', width: 2, at: 0, dur: 0.01 },
          { id: 'lb', kind: 'line', from: 'anchor', to: 'old.top', style: 'solid', width: 2, at: 0, dur: 0.01 },
          { id: 'rel', kind: 'line', from: 'new', to: 'old', label: 'Relating To', labelType: false, labelSize: 30, at: 0, dur: 0.01 },
          { id: 'blur', kind: 'text', x: 540, y: 776, size: 50, text: 'Anchor Terms', blur: true, blurPx: 16, type: false, at: 0, enter: 'fade' },
          { id: 'p1', kind: 'pulse', x: 540, y: 776, w: 196, at: wt('techniques', 0, 0) - 0.05 },
          { id: 'ring', kind: 'ring', x: 1720, y: 740, r: 250, n: 8, iw: 112, ih: 196, angle: -60, spin: 10, at: 1.45, stagger: 0.03, center: '*Better Storyteller*', centerAt: 2.3 },
          { id: 'p2', kind: 'pulse', x: 1720, y: 740, w: 300, at: wt('storyteller', 2, 0) - 0.15 },
        ],
        camera: [{ at: 1.5, x: 1720, y: 740, move: 'whip', dur: 0.35 }],
      } },
      { on: 5.1, off: 9.7, said: "I've gotten billions of views on my own content, and this is one of the core principles I always use.", scene: {
        title: { lines: ["I've Gotten Billions Of Views", 'Using This Same Principle'], markLine: 2, at: 0.15 },
        elements: [
          { id: 'ph', kind: 'phone', x: 540, y: 800, w: 310, name: 'Kallaway', stats: [{ n: '544', l: 'posts' }, { n: '457k', l: 'followers' }, { n: '437', l: 'following' }], counter: { text: '611M', from: 31, dur: 2.6 }, at: 0.15 },
          { id: 'anchor', kind: 'icon', icon: 'anchor', x: 540, y: 258, w: 283, stroke: 1.6, at: 2.4, enter: 'fade' },
          { id: 'new', kind: 'node', x: -143, y: 1258, w: 333, size: 57, text: 'New Concept', dot: 'top', at: 2.4, enter: 'fade' },
          { id: 'old', kind: 'node', x: 1223, y: 1258, w: 333, size: 57, text: 'Existing Concept', dot: 'top', at: 2.4, enter: 'fade' },
          { id: 'la', kind: 'line', from: 'anchor', to: 'new.top', style: 'solid', width: 3.4, at: 2.4, dur: 0.01 },
          { id: 'lb', kind: 'line', from: 'anchor', to: 'old.top', style: 'solid', width: 3.4, at: 2.4, dur: 0.01 },
          { id: 'rel', kind: 'line', from: 'new', to: 'old', label: 'Relating To', labelType: false, labelSize: 57, width: 3.4, at: 2.4, dur: 0.01 },
        ],
        camera: [{ at: 0, x: 540, y: 1258, zoom: 2.4, move: 'cut' }, { at: 0.01, x: 540, y: 800, zoom: 1, move: 'cut' }, { at: 2.4, x: 540, y: 1258, zoom: 2.2, move: 'cut' }, { at: 2.45, x: 540, y: 820, zoom: 0.6, move: 'ease', ease: 'out', dur: 0.55 }],
      } },
      { on: 9.75, off: 15.25, said: 'When you introduce a new concept, the easiest way to build understanding is by relating it to an existing thing the viewer already', scene: {
        title: { lines: ['Relate The New Concept', 'To An Existing Concept'], markLine: 2, at: 0 },
        elements: [
          { id: 'c1', kind: 'card', x: 540, y: 690, w: 270, h: 456, tag: 'New Concept', title: 'Using A Villain In Educational Content', at: 0.15, enter: 'fade' },
          { id: 'b', kind: 'box', x: 1110, y: 590, w: 350, size: 31, text: 'The Easiest Way To Build Understanding', at: 1.5, out: 4.3 },
          { id: 'lb', kind: 'line', from: [700, 700], to: 'b.left', route: 'elbow', style: 'solid', width: 2, dots: 'start', at: 1.45, dur: 0.3, out: 4.3 },
          { id: 'rel', kind: 'line', from: 'c1.right', to: 'c2.left', label: 'Relating It To', labelSize: 34, at: 3.6, dur: 0.5 },
          { id: 'c2', kind: 'card', x: 1350, y: 690, w: 270, h: 456, tag: 'Existing Concept', title: 'Disney-Style Entertainment Content', at: 4.0, enter: 'fade' },
        ],
        camera: [{ at: 1.2, x: 790, y: 760, move: 'ease' }, { at: 3.5, x: 870, y: 760, move: 'ease' }, { at: 4.6, x: 1180, y: 760, move: 'whip' }],
      } },
    ];
    if (!design) { const D = await (await import('../lib/gfx.mjs')).design(TD); design = D; }
    // check-page + seek order for the replica beats too (numbers: the reel's 611M isn't spoken: expected to FAIL the number rule only)
    const RD = path.join(OUT, 'replica'); fs.rmSync(RD, { recursive: true, force: true }); fs.mkdirSync(RD, { recursive: true });
    await runOk(FFMPEG, ['-v', 'error', '-y', '-i', path.join(ROOT, 'presets', 'kallaway', 'reference', 'ref-1.mp4'), '-t', '15', '-vf', 'fps=4,scale=1080:1920', path.join(RD, 'ref_%03d.png')], 'ref frames');
    await pg.size(W, H); await pg.transparent();
    const black = await (async () => { await pg.goto(`${pageUrl}?case=blank`, "location.search === '?case=blank' && !!window.MG"); await pg.eval(`document.body.style.background='black'; ${raf}`); return pg.png(); })();
    const mk = (b, k) => ({ id: `R${k + 1}`, template: 'kw-scene', on: b.on, off: b.off, dur: +(b.off - b.on).toFixed(3), panel: true, layout: 'full', items: [{ text: 'x', t: 0 }], params: { scene: b.scene }, said: b.said, region: { x: 0, y: 0, w: W, h: H }, safe: { x: 60, y: 220, w: 870, h: 1220 }, avoid: null, script: path.relative(TD, TPL).split(path.sep).join('/') });
    let cur = -1, n = 0;
    for (let i = 0; i < 60; i++) {
      const t = (i + 1) / 4 - 0.25 + 0.125, k = R.findIndex((b) => t >= b.on && t < b.off);   // ffmpeg fps=4 samples the middle of each quarter second
      let png = black;
      if (k >= 0) { if (k !== cur) { await loadOne(pg, mk(R[k], k), design, `rep${k}`); cur = k; } await pg.eval(`MG.seek(${(t - R[k].on).toFixed(3)}); ${raf}`); png = await pg.png(); }
      fs.writeFileSync(path.join(RD, `our_${String(i + 1).padStart(3, '0')}.png`), png); n++;
    }
    // ours: the K2 panel area is not ours to draw; paste the reference's bottom (y >= 1290: caption + speaker panel) for context
    await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '4', '-i', path.join(RD, 'ref_%03d.png'), '-framerate', '4', '-i', path.join(RD, 'our_%03d.png'),
      '-filter_complex', `[0:v]format=rgb24,split[r0][r1];[r1]crop=1080:630:0:1290[bot];[1:v]format=rgb24[o];[o][bot]overlay=0:1290[ours];[r0]scale=270:480[a];[ours]scale=270:480[b];[a][b]hstack,pad=iw+8:ih+8:4:4:color=0x606060,tile=6x10`,
      '-frames:v', '1', '-q:v', '3', path.join(OUT, 'replica-ref1.jpg')], 'replica sheet');
    // bigger pairs at the key moments (for looking closely)
    const keys = [3, 5, 11, 26, 35, 41, 51, 58].map((k) => String(k).padStart(3, '0'));
    const kin = keys.flatMap((k) => ['-i', path.join(RD, `ref_${k}.png`), '-i', path.join(RD, `our_${k}.png`)]);
    const kf = keys.map((_, i) => `[${2 * i}:v]scale=432:768[a${i}];[${2 * i + 1}:v]scale=432:768[b${i}];[a${i}][b${i}]hstack[p${i}]`).join(';') + `;${keys.map((_, i) => `[p${i}]`).join('')}xstack=inputs=${keys.length}:layout=0_0|w0_0|w0+w1_0|w0+w1+w2_0|0_h0|w0_h0|w0+w1_h0|w0+w1+w2_h0`;
    await runOk(FFMPEG, ['-v', 'error', '-y', ...kin, '-filter_complex', kf, '-frames:v', '1', '-q:v', '3', path.join(OUT, 'replica-ref1-keys.jpg')], 'key sheet');
    ok(`replica: ${n} frames, sheet written`, fs.existsSync(path.join(OUT, 'replica-ref1.jpg')) && pg.errors.length === 0, pg.errors.length ? pg.errors.at(-1).slice(0, 200) : path.join(OUT, 'replica-ref1.jpg'));
  }
} finally { browser.close(); }

// tokens only, no network in the kit file (check-page's own script scan, repeated)
const src = fs.readFileSync(TPL, 'utf8');
const badHex = src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [], badFont = (src.match(/font-family\s*:\s*[^;"'`]+/gi) || []).filter((m) => !/var\(--font-/.test(m));
ok('kw-scene.js: tokens only, no Math.random / timers / fetch', !badHex.length && !badFont.length && !/Math\.random|setTimeout|setInterval|requestAnimationFrame|fetch\(|XMLHttpRequest/.test(src), [...badHex, ...badFont].join(', '));

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed  (sheets in ${OUT})`);
process.exitCode = failed ? 1 : 0;
