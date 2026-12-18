// M24 graphics library test: every new template (and the imported HyperFrames blocks, and the entrances) built by the real
// `benefic gfx` (check-page + its seek-order check) in a 9:16 and a 16:9 test job, then seeked again in the page at five
// times forward / backward (DOM state identical, pixels within raster noise).
//   node engine/test/m24-test.mjs [--only chart-line,funnel] [--fmt 9:16]
// Test jobs: projects/_m24-9x16 and _m24-16x9, made from _m15-gfx (its cut, words and face boxes; hard-linked video; the 16:9
// job's faces moved to the left third, as a 16:9 speaker sits); a synthetic timed beat map per group of <= 6 graphics (the
// build's seek-order check covers 6). Stills over a frame of the cut: .cache/tmp/m24/<fmt>-<case>.jpg (look at them).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { imageDiff } from '../lib/png.mjs';
import { gfxBuild } from '../lib/gfx.mjs';

// a headless browser's profile folder is removed 1.5 s after it closes; on Windows that sometimes hits a lock (EPERM) after
// the test moved on: the folder is only a cache, so that one error is logged, not fatal
process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null, FMT = arg('--fmt');
const OUT = path.join(PATHS.tmp, 'm24'); if (!ONLY && !FMT) fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const SRC = path.join(ROOT, 'projects', '_m15-gfx');
const T = path.join(ROOT, 'presets', 'default', 'templates');

// the cases: [name, template, panel?, items ([text, seconds after on]), said, extra gfx.json fields]
const P = true, O = false;
const CASES = [
  ['chart-line', 'chart-line', P, [['Jan 12', 0.6], ['Mar 18', 1.3], ['May 27', 2.0], ['Jul 40', 2.8]], 'In January we had 12 signups, by March 18, in May 27, and by July 40.', { title: 'monthly signups' }],
  ['chart-area', 'chart-area', P, [['2021 3', 0.5], ['2022 9', 1.2], ['2023 14', 1.9], ['2024 31', 2.7]], 'Revenue went from 3 in 2021 to 9 in 2022, 14 in 2023 and 31 in 2024.', { title: 'revenue, thousands' }],
  ['chart-bars', 'chart-bars', P, [['Instagram 40%', 0.5], ['TikTok 25%', 1.3], ['YouTube 35%', 2.1]], 'Instagram brings 40 percent, TikTok 25 percent and YouTube 35 percent.', { title: 'where buyers find us' }],
  ['chart-bars-v', 'chart-bars', P, [['Mon 4', 0.4], ['Tue 7', 0.9], ['Wed 5', 1.4], ['Thu 9', 1.9], ['Fri 12', 2.4]], 'Monday 4 sales, Tuesday 7, Wednesday 5, Thursday 9, Friday 12.', { params: { dir: 'v' } }],
  ['chart-race', 'chart-race', P, [['Instagram 10 22 30', 0.5], ['TikTok 4 18 41', 0.8], ['YouTube 15 20 26', 1.1], ['Email 8 12 19', 1.4]], 'In 2022 Instagram had 10, TikTok 4, YouTube 15, email 8. In 2023 22, 18, 20 and 12. By 2024 TikTok hit 41, Instagram 30, YouTube 26, email 19.', { title: 'leads per week', params: { steps: ['2022', '2023', '2024'] } }],
  ['chart-race-count', 'chart-race', P, [['Sofas 120', 0.4], ['Chairs 95', 0.7], ['Tables 60', 1.0], ['Lamps 140', 1.3]], 'We sold 120 sofas, 95 chairs, 60 tables and 140 lamps.', {}],
  ['checklist', 'checklist', P, [['Hook in the first second', 0.4], ['One idea per reel', 1.3], ['Captions on every line', 2.2], ['End with one ask', 3.1]], 'Hook in the first second, one idea per reel, captions on every line, end with one ask.', { title: 'before you post' }],
  ['checklist-overlay', 'checklist', O, [['Clear offer', 0.4], ['Real proof', 1.1], ['One ask', 1.8]], 'A clear offer, real proof, one ask.', {}],
  ['before-after', 'before-after', P, [['Features nobody reads', 0.4], ['One clear benefit', 1.8]], 'Before: features nobody reads. After: one clear benefit.', {}],
  ['before-after-wipe', 'before-after', P, [['Generic stock photo', 0.4], ['Your product in real use', 1.8]], 'Swap the generic stock photo for your product in real use.', { variant: 'wipe' }],
  ['versus', 'versus', P, [['Email: you own the list', 0.5], ['Instagram: you rent the reach', 1.8]], 'With email you own the list, on Instagram you rent the reach.', {}],
  ['funnel', 'funnel', P, [['Viewers 900', 0.4], ['Clicks 240', 1.1], ['Signups 60', 1.8], ['Buyers 12', 2.5]], '900 viewers, 240 clicks, 60 signups and 12 buyers.', { title: 'from view to buyer' }],
  ['ig-notifications', 'ig-notifications', O, [['maya started following you', 0.4], ['alta.home liked your reel', 1.2], ['38 people saved your post', 2.0]], 'Maya started following you, alta.home liked your reel, and 38 people saved your post.', {}],
  ['doc-scroll', 'doc-scroll', P, [['Lead with the problem, not the product', 1.6]], 'In the plan I wrote: lead with the problem, not the product.', { title: 'Launch plan' }],
  ['doc-scroll-two', 'doc-scroll', P, [['Say who it is for', 1.4], ['Show it working', 3.2]], 'First say who it is for, then show it working.', { params: { lines: ['Who it is for', 'What it does', 'Why it matters'], at: 2 } }],
  ['notion-page', 'notion-page', P, [['Film three hooks per idea', 0.6], ['Post at the same time daily', 2.0]], 'Film three hooks per idea and post at the same time daily.', { title: 'Content plan' }],
  ['notion-callout', 'notion-page', P, [['Write the hook last', 0.8]], 'Write the hook last.', { title: 'Script notes', params: { block: 'callout' } }],
  ['phone-save', 'phone-save', P, [['How to write a hook', 0.4], ['save this', 2.2]], 'Here is how to write a hook, so save this.', { params: { user: '@remora' }, layouts: { '9:16': 'full' } }],
  ['emoji-pop', 'emoji-pop', O, [['price', 0.5]], 'It comes down to price.', {}],
  ['emoji-pop-left', 'emoji-pop', O, [['Viral', 0.5]], 'This went viral.', { params: { side: 'left', emoji: '🔥' } }],
  ['entrance-blur-word', 'word', O, [['PRICE?', 0.5]], 'Are they comparing you on price?', { params: { entrance: 'blur' } }],
  ['entrance-scatter-tag', 'tag', O, [['Product education', 0.5]], 'This episode is about product education.', { eyebrow: 'This episode', params: { entrance: 'scatter' } }],
  ['entrance-blur-cards', 'cards', P, [['Right for me?', 0.5], ['Worth my money?', 1.4]], 'Is this right for me, and is it worth my money?', { count: false, params: { entrance: 'blur' } }],
  ['entrance-scatter-checklist', 'checklist', O, [['Clear offer', 0.4], ['Real proof', 1.2]], 'A clear offer and real proof.', { params: { entrance: 'scatter' } }],
  ['hf-mk-specs-list', 'hf-mk-specs-list', O, [['Design: minimal', 0.4], ['Type: one family', 0.8], ['Motion: restrained', 1.2]], 'Design minimal, type one family, motion restrained.', {}],
  ['hf-split-flap-board', 'hf-split-flap-board', O, [['NOW LIVE', 0.4]], 'It is now live.', {}],
  ['hf-lt-accent-underline', 'hf-lt-accent-underline', O, [['Eugene Schwartz', 0.4]], 'Eugene Schwartz, the author of Breakthrough Advertising.', { sub: 'Breakthrough Advertising' }],
].filter((c) => !ONLY || ONLY.has(c[0]) || ONLY.has(c[1]));
const FORMATS = { '9:16': { job: '_m24-9x16', W: 1080, H: 1920, overlay: 'top' }, '16:9': { job: '_m24-16x9', W: 1920, H: 1080, overlay: 'float' } };
const DUR = 5.6, STEP = 7;

// ---- test jobs (never the source job: only read from it) ----
function makeJob(fmt) {
  const F = FORMATS[fmt], P2 = path.join(ROOT, 'projects', F.job);
  for (const d of ['plan', 'conform', 'analysis', 'gfx']) fs.mkdirSync(path.join(P2, d), { recursive: true });
  const proj = JSON.parse(fs.readFileSync(path.join(SRC, 'project.json'), 'utf8')); proj.job = F.job; delete proj.stages.graphics;
  fs.writeFileSync(path.join(P2, 'project.json'), JSON.stringify(proj, null, 2));
  for (const f of ['timeline.json', 'conform/words.json', 'analysis/media.json']) fs.copyFileSync(path.join(SRC, f), path.join(P2, f));
  // S8 (review 2026-12-13): since audit #6 (2026-12-11, util.mjs canvasSize) the graphics canvas takes the cut's real shape
  // from timeline.json. The 16:9 job used to hard-link _m15-gfx's portrait cut (540x960), so it got a 608x1080 canvas and
  // 6 overlays ran off it (171 -> 165/171). Now the 16:9 job gets a real 960x540 cut, made like m30-camera's: the portrait
  // take (304x540) at x 120 over a blurred copy, the speaker in the left third (made once; its own file, no hard link).
  const cut = path.join(P2, 'conform', 'cut.mp4'), wideMark = path.join(P2, 'conform', 'cut.16x9-made');
  if (fmt === '16:9') {
    if (!fs.existsSync(wideMark) || !fs.existsSync(cut)) {
      fs.rmSync(cut, { force: true });
      const r = spawnSync(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', path.join(SRC, 'conform', 'cut.mp4'), '-filter_complex', '[0:v]split[a][b];[a]scale=960:540:force_original_aspect_ratio=increase,crop=960:540,gblur=sigma=24,eq=brightness=-0.08[bg];[b]scale=-2:540[fg];[bg][fg]overlay=120:0,format=yuv420p[v]', '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-c:a', 'copy', cut], { stdio: 'inherit' });
      if (r.status !== 0) throw new Error('could not make the 16:9 test cut');
      fs.writeFileSync(wideMark, 'portrait take over a blurred copy, 960x540 (m24-test)');
    }
    const tl = JSON.parse(fs.readFileSync(path.join(P2, 'timeline.json'), 'utf8')); tl.width = 960; tl.height = 540; fs.writeFileSync(path.join(P2, 'timeline.json'), JSON.stringify(tl, null, 2));
  } else if (!fs.existsSync(cut)) { try { fs.linkSync(path.join(SRC, 'conform', 'cut.mp4'), cut); } catch { fs.copyFileSync(path.join(SRC, 'conform', 'cut.mp4'), cut); fs.utimesSync(cut, fs.statSync(path.join(SRC, 'conform', 'cut.mp4')).atime, fs.statSync(path.join(SRC, 'conform', 'cut.mp4')).mtime); } }
  const faces = JSON.parse(fs.readFileSync(path.join(SRC, 'analysis', 'faces.json'), 'utf8'));
  // the portrait frame sits at x 120..424 of 960: map the face boxes onto it, keyed to the new cut (gfx.mjs faces(): size +
  // mtime) so the build keeps them instead of re-scanning (YuNet also finds the big blurred face in the background copy)
  if (fmt === '16:9') {
    for (const fr of faces.frames) if (fr.face) { fr.face.x = +(0.125 + fr.face.x * (304 / 960)).toFixed(4); fr.face.w = +(fr.face.w * (304 / 960)).toFixed(4); }
    const st = fs.statSync(cut); faces.key = `${st.size}-${Math.round(st.mtimeMs)}`; fs.rmSync(path.join(P2, 'analysis', 'head.json'), { force: true });
  }
  fs.writeFileSync(path.join(P2, 'analysis', 'faces.json'), JSON.stringify(faces));
  return P2;
}
function writeGroup(P2, fmt, group) {
  const beats = group.map(([name, tpl, panel, items, said], j) => {
    const on = 2 + STEP * j;
    return { id: `B${String(j + 1).padStart(2, '0')}`, treatment: panel ? 'fullscreen' : 'overlay', kind: 'list', layout: panel ? ((group[j][5].layouts || {})[fmt] || group[j][5].layout || 'split') : FORMATS[fmt].overlay, said, on, off: on + DUR,
      anchor: { word: 0, t: on }, items: items.map(([text, dt]) => ({ text, t: +(on + dt).toFixed(3) })), count: null, broll: null, first: 0, last: 0, start: on, end: on + DUR };
  });
  fs.writeFileSync(path.join(P2, 'plan', 'beatmap.timed.json'), JSON.stringify({ job: path.basename(P2), format: fmt, pass: true, errors: [], beats }, null, 1));
  const graphics = {};
  group.forEach(([name, tpl, , , , x], j) => { const { layout: _l, layouts: _ls, ...rest } = x; graphics[beats[j].id] = { template: tpl, ...rest }; });
  fs.writeFileSync(path.join(P2, 'gfx', 'gfx.json'), JSON.stringify({ captions: { on: false }, graphics, skip: [] }, null, 2));
  return beats;
}

const browser = await launch({ width: 1920, height: 1920, profile: 'm24-test' });
const pg = await browser.newPage();
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
const counts = {};
try {
  for (const [fmt, F] of Object.entries(FORMATS)) {
    if (FMT && FMT !== fmt) continue;
    const P2 = makeJob(fmt);
    counts[fmt] = { pass: 0, total: 0 };
    for (let gi = 0; gi < CASES.length; gi += 6) {
      const group = CASES.slice(gi, gi + 6);
      const beats = writeGroup(P2, fmt, group);
      fs.rmSync(path.join(P2, 'gfx', 'stills'), { recursive: true, force: true });
      let r;
      try { r = await gfxBuild(F.job, { noRender: true }); } catch (e) { for (const c of group) ok(`${fmt} ${c[0]}: builds`, false, e.message.slice(0, 300)); continue; }
      const spec = await readJSON(path.join(P2, 'gfx', 'spec.json'));
      // a second, stricter seek-order pass in the page: five times per graphic, alone on the page
      await pg.size(F.W, F.H); await pg.transparent();
      for (const [j, c] of group.entries()) {
        const id = beats[j].id, g = spec.graphics.find((x) => x.id === id), label = `${fmt} ${c[0]}`;
        const errs = r.errors.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg)), warns = r.warnings.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg));
        const scriptErr = r.errors.filter((e) => e.check === 'script');
        ok(`${label}: check-page clean (${c[1]}, ${c[2] ? 'panel' : 'overlay'})`, !errs.length && !scriptErr.length, [...errs, ...scriptErr].map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 500) + (warns.length ? `  (${warns.length} CHECK: ${warns.map((w) => w.check).join(', ')})` : ''));
        ok(`${label}: build seek-order check identical`, r.seekOrder && !r.seekOrder.differ.includes(id), r.seekOrder ? `differ: ${r.seekOrder.differ.join(', ') || 'none'}` : 'no seek check');
        if (!g) { ok(`${label}: in spec`, false); continue; }
        const bundle = { format: fmt, W: F.W, H: F.H, fps: spec.fps, design: spec.design, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base: pathToFileURL(P2).href + '/', graphics: [g] };
        const tag = `${fmt.replace(':', 'x')}-${c[0]}`;
        await pg.goto(`${pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
        const e0 = pg.errors.length;
        await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'beat', beat: ${JSON.stringify(id)} })`);
        const ts = [0.15, 0.45, 0.8, 0.55 * g.dur, g.holdT, g.dur - 0.12].map((x) => +Math.max(0, Math.min(g.dur - 0.02, x)).toFixed(3));
        const A = [], Bk = [];
        for (const t of ts) { await pg.eval(`MG.seek(${t}); ${raf}`); A.push({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
        await pg.eval(`MG.seek(${g.dur + 3}); ${raf}`);
        for (const t of [...ts].reverse()) { await pg.eval(`MG.seek(${t}); ${raf}`); Bk.unshift({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
        const bad = ts.filter((t, i) => A[i].dom !== Bk[i].dom || imageDiff(A[i].png, Bk[i].png).differ);
        if (bad.length) { const i = ts.indexOf(bad[0]), a = A[i].dom.split('\n'), b = Bk[i].dom.split('\n'), k = a.findIndex((l, x) => l !== b[x]); if (k >= 0) console.log(`      DOM differs at ${bad[0]} s: ${(a[k] || '').slice(0, 140)}  <>  ${(b[k] || '').slice(0, 140)}`); }
        ok(`${label}: same frame forward and backward at ${ts.length} times`, !bad.length && pg.errors.length === e0, `${bad.length ? `differs at ${bad.join(', ')} s` : 'identical'}${pg.errors.length > e0 ? `; page error ${pg.errors.at(-1).slice(0, 160)}` : ''}`);
        if (c[5].params?.entrance) {   // the entrance runs, then clears: nothing styled at the hold
          const land = Math.max(0, g.items[0].t - 0.12);
          const styled = async (t) => { await pg.eval(`MG.seek(${t})`); return pg.eval(`document.querySelectorAll('.m24-u[style]').length + '/' + document.querySelectorAll('.m24-u').length`); };
          const mid = await styled(land + 0.12), hold = await styled(g.holdT);
          ok(`${label}: entrance "${c[5].params.entrance}" animates the words, then leaves the template's own hold frame`, +mid.split('/')[0] > 0 && +hold.split('/')[0] === 0 && +hold.split('/')[1] > 0, `styled units mid-entrance ${mid}, at hold ${hold}`);
        }
        counts[fmt].total++; if (!errs.length && !scriptErr.length && !bad.length && !r.seekOrder?.differ.includes(id)) counts[fmt].pass++;
        // still over a frame of the cut
        const still = path.join(P2, 'gfx', 'stills', `${id}.png`), out = path.join(OUT, `${tag}.jpg`), at = (g.on + g.holdT).toFixed(3);
        if (fs.existsSync(still)) {
          const bg = fmt === '9:16' ? `[0:v]scale=${F.W}:${F.H}[b]` : `[0:v]scale=-2:${F.H}[v];color=0x24272c:s=${F.W}x${F.H}:d=1[c];[c][v]overlay=200:0[b]`;
          await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', at, '-i', path.join(P2, 'conform', 'cut.mp4'), '-i', still, '-filter_complex', `${bg};[b][1:v]overlay=0:0,scale=${F.W / 2}:-2`, '-frames:v', '1', '-q:v', '3', out], 'still');
        }
      }
    }
  }
} finally { browser.close(); }

// no hard-coded colours or fonts in the new library files (check-page's own script scan, repeated over every file)
const mine = fs.readdirSync(T).filter((f) => /^(chart-|checklist|before-after|versus|funnel|ig-|doc-|notion-|phone-|emoji-|hf-mk-specs|hf-split|hf-lt-accent)/.test(f));
const bad = mine.filter((f) => { const s = fs.readFileSync(path.join(T, f), 'utf8'); return /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/.test(s.replace(/url\(#[^)]*\)|`#\$\{[^}]*\}`|'#'/g, '')) || /font-family\s*:(?!\s*var\(--font-)/i.test(s) || /https?:\/\//.test(s); });
ok(`library files: tokens only, no network (${mine.length} files)`, mine.length >= 16 && !bad.length, bad.join(', '));

const failed = results.filter((x) => !x).length;
console.log(`\n${Object.entries(counts).map(([f, c]) => `${f}: ${c.pass}/${c.total} graphics clean`).join(' · ')}`);
console.log(`${results.length - failed}/${results.length} passed  (stills in ${OUT})`);
process.exitCode = failed ? 1 : 0;
