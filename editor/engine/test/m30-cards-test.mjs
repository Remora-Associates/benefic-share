// M30 pieces 6 + 7: the full-screen card kit and the board engine.   node engine/test/m30-cards-test.mjs [--keep] [--fmt 9:16|16:9] [--only C1,B1]
// Done-when (docs/06-EDIT-STUDIO-PLAN.md §4 M30): every card template (flip, statement, caps, payoff, typecard, paper, uicard,
// spotlight ×8) and every board (top5, list, tier, tchart, ifthen) goes through the real `benefic plan` (the beat map accepts the
// kinds, items anchored to words) and `benefic gfx` (resolve → check-page → seek order → render) in 9:16 AND 16:9, and is seeked
// again in the page forward / backward (DOM state identical, pixels within raster noise); the 5-item ranking from the real
// transcript (words 188-278 of _m15-gfx: Alta, Moku, Snow, "one feature", "a little bit of proof"; pictures from a job file and the
// B-roll library) renders: each item pops within 0.15 s of its word and ends in its slot; the layout tester picks a different layout
// on two different heads (and C / NEEDS A LOOK on a close-up) and says why; the logo spotlight takes the client kit's logo.
// Contact sheets on real frames: .cache/tmp/m30-cards/sheet-{cards,boards}-{9x16,16x9}.jpg (look at them).
// Throwaway: projects/_test-m30card-9 (COPY of _m15-gfx), _test-m30card-16 (COPY of _m24-16x9), assets/kits/zz-test-m30card (a client kit:
// logo + the ceilings a board-led style would set), a B-roll library in .cache/tmp/m30-cards/broll (BENEFIC_BROLL_DIR). All
// removed after (--keep leaves them). Fixtures and profile.json are hashed before and after.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, PATHS } from '../lib/util.mjs';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const NORENDER = process.argv.includes('--no-render');   // while iterating: check-page + seek order only
const KEEP = process.argv.includes('--keep'), ONLYF = arg('--fmt'), ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;
const OUT = path.join(PATHS.tmp, 'm30-cards');
if (!ONLY && !ONLYF) fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });   // a partial run keeps the other sheets
const LIBDIR = path.join(OUT, 'broll'); fs.mkdirSync(LIBDIR, { recursive: true });
process.env.BENEFIC_BROLL_DIR = LIBDIR;   // before the engine modules load (assetref reads it once)
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const PJ = (...p) => path.join(ROOT, 'projects', ...p);
const ff = (args, cwd) => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', cwd, maxBuffer: 1 << 26 });
const FIX = ['_test-raw', '_m15-gfx', '_m24-16x9', '_m24-9x16'];
const guardOf = () => ({ profile: sha(path.join(ROOT, 'profile.json')), ...Object.fromEntries(FIX.map((j) => [j, ['project.json', 'gfx/gfx.json', 'plan/beatmap.json', 'plan/beatmap.timed.json', 'analysis/faces.json', 'timeline.json'].map((f) => sha(PJ(j, f))).join('')])) });
const guard = guardOf();

const { planCheck } = await import('../lib/beatmap.mjs');
const { gfxBuild } = await import('../lib/gfx.mjs');
const K = await import('../lib/cardkit.mjs');
const { headMetrics, formatHead } = await import('../lib/head.mjs');
const { launch } = await import('../lib/cdp.mjs');
const { imageDiff } = await import('../lib/png.mjs');
const { timestampFont } = await import('../lib/visuals.mjs');

const KIT = 'zz-test-m30card', KITDIR = path.join(ROOT, 'assets', 'kits', KIT);
const JOBS = { '9:16': { T: '_test-m30card-9', src: '_m15-gfx', W: 1080, H: 1920, overlay: 'lower', tag: '9x16' }, '16:9': { T: '_test-m30card-16', src: '_m24-16x9', W: 1920, H: 1080, overlay: 'float', tag: '16x9' } };

/** COPY a fixture (proxies/ + analysis media hard-linked, rendered graphics left out); re-key its face boxes for the copied cut. */
function copyJob(src, T) {
  const TD = PJ(T);
  fs.rmSync(TD, { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);
  const SKIP = (r) => /^gfx\/.*\.(mov|webm)$/.test(r) || /^gfx\/(matte|captions|broll|stills|sheet)(\/|$)/.test(r) || /^conform\/cut-(gfx|mix|graded|polished)\.mp4$/.test(r);
  const walk = (from, to, rel = '') => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue;
      if (SKIP(r)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b);
    }
  };
  walk(PJ(src), TD);
  const pj = J(path.join(TD, 'project.json')); pj.job = T; pj.kit = KIT;
  for (const k of ['beatmap', 'graphics', 'color', 'sound', 'review', 'export']) if (pj.stages[k]) pj.stages[k] = { status: 'todo' };
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
  const st = fs.statSync(path.join(TD, 'conform', 'cut.mp4')), fj = path.join(TD, 'analysis', 'faces.json'), F = J(fj);
  F.key = `${st.size}-${Math.round(st.mtimeMs)}`; fs.writeFileSync(fj, JSON.stringify(F));
  fs.rmSync(path.join(TD, 'analysis', 'head.json'), { force: true });
  // pictures for the board items and the paper card: real frames of the cut (a job file each)
  const own = path.join(TD, 'assets', 'own'); fs.mkdirSync(own, { recursive: true });
  for (const [name, t, crop] of [['alta.jpg', 61, 'crop=iw:iw*9/16:0:ih*0.30'], ['snow.jpg', 76, 'crop=iw:iw*9/16:0:ih*0.55'], ['object.jpg', 39, 'crop=iw*0.8:iw*0.8:iw*0.1:ih*0.3'], ['logo2.png', 0, 'crop=iw*0.6:iw*0.6:iw*0.2:ih*0.36']])
    ff(['-ss', String(t), '-i', path.join(TD, 'conform', 'cut.mp4'), '-frames:v', '1', '-vf', crop, '-q:v', '3', path.join(own, name)]);
  return TD;
}

// ---------- the rounds: beats on the real words of the cut (word numbers of conform/words.json) ----------
const it = (text, word, x = {}) => ({ text, word, ...x });
const card = (first, last, kind, anchor, items, entry, why) => ({ first, last, treatment: 'fullscreen', kind, anchor, items, layout: 'full', entry, why: why || `${kind} card on these words` });
const brd = (first, last, kind, anchor, items, entry, why) => ({ first, last, treatment: 'overlay', kind, anchor, items, layout: null, entry, why: why || `${kind} board on these words` });
const ROUNDS = {
  C1: [
    card(0, 13, 'flip', 2, [it('customers', 2), it('comparing', 4), it('price', 7, { style: 'bold' }), it('explained', 11, { style: 'it' }), it('product', 13, { tone: 'win', style: 'big' })], { template: 'flip' }),
    card(30, 39, 'statement', 33, [it("we're looking at", 33, { size: 'S' }), it('a product', 36, { size: 'M' }), it('education campaign', 38, { size: 'L', key: 'education' })], { template: 'statement' }),
    card(49, 64, 'caps', 50, [it('one campaign', 50), it('why that matters', 62)], { template: 'caps' }),
    card(69, 83, 'payoff', 70, [it('Eugene Schwartz says', 70), it('Breakthrough', 82)], { template: 'payoff' }),
    card(92, 101, 'typecard', 93, [it('physical product', 93), it('and the functional product', 98)], { template: 'typecard' }),
  ],
  C2: [
    card(119, 129, 'paper', 124, [it('nobody buys just the physical product', 124), it('physical product', 128, { image: 'assets/own/object.jpg' })], { template: 'paper' }),
    card(145, 155, 'uicard', 147, [it('Right for me?', 147), it('Worth my money?', 153)], { template: 'uicard', title: 'Customer' }),
    card(188, 193, 'spotlight', 189, [it('Alta is a', 189), it('furniture brand', 192)], { template: 'spotlight', variant: 'classic' }),
    card(219, 223, 'spotlight', 220, [it('next brand', 220), it('Moku', 223)], { template: 'spotlight', variant: 'ring' }),
    card(236, 246, 'spotlight', 240, [it('Snow', 240), it('100% cotton', 244)], { template: 'spotlight', variant: 'ripple' }),
  ],
  C3: [
    card(14, 29, 'spotlight', 16, [it('Guess Less', 16), it('one email campaign', 24)], { template: 'spotlight', variant: 'iris' }),
    card(69, 83, 'spotlight', 70, [it('Eugene Schwartz', 70), it('Breakthrough Advertising', 82)], { template: 'spotlight', variant: 'handoff', params: { logo2: 'assets/own/logo2.png' } }),
    card(261, 278, 'spotlight', 265, [it('pattern', 265), it('one feature', 266), it('a little bit of proof', 274)], { template: 'spotlight', variant: 'dark' }),
    card(294, 315, 'spotlight', 294, [it('Tag the feature', 294), it('the most clicks', 304)], { template: 'spotlight', variant: 'orbit' }),
    card(327, 337, 'spotlight', 327, [it('Comment, swipe', 327), it('Guess Less swipe files', 334)], { template: 'spotlight', variant: 'card' }),
  ],
  B1: [
    brd(84, 118, 'tchart', 93, [it('Physical product', 93, { slot: 'Physical' }), it('Functional product', 100, { slot: 'Functional' }), it('What your product does', 110, { slot: 'Functional' })], { template: 'board', params: { columns: ['Physical', 'Functional'] } }),
    brd(188, 293, 'ranking', 189, [it('Alta', 189, { image: 'assets/own/alta.jpg' }), it('Moku', 223, { image: 'lib:m30card-clip' }), it('Snow', 240, { image: 'assets/own/snow.jpg' }), it('One feature', 266), it('A little bit of proof', 275)], { template: 'board', title: 'the pattern' },
      'He walks through three brands and the pattern they share: a five-item countdown on one board, each item on its name.'),
  ],
  B2: [
    brd(130, 172, 'ifthen', 133, [it('Loads of options', 133), it('Quietly asking', 140), it('Right for me?', 147), it('Worth my money?', 153)], { template: 'board', params: { columns: ['If', 'Then'] } }),
    brd(188, 246, 'tier', 189, [it('Alta', 189, { slot: 'S', image: 'assets/own/alta.jpg' }), it('Moku', 223, { slot: 'A' }), it('Snow', 240, { slot: 'B', image: 'assets/own/snow.jpg' })], { template: 'board' }),
    brd(279, 315, 'numbered', 292, [it('A-B testing', 292), it('Tag the feature', 294), it('The most clicks', 304), it('What your customer cares about', 311)], { template: 'board' }),
  ],
};
const RANK_ROUND = 'B1';

function writeRound(TD, fmt, beats0, words) {
  const beats = [], gfx = {};
  let nxt = 0, n = 0;
  const id = () => `B${String(++n).padStart(2, '0')}`;
  for (const b of beats0) {
    if (b.first > nxt) beats.push({ id: id(), first: nxt, last: b.first - 1, treatment: 'face', why: 'Clean face between the test graphics.' });
    const bid = id(), { entry, ...rest } = b;
    beats.push({ id: bid, ...rest, layout: b.layout || JOBS[fmt].overlay });
    gfx[bid] = entry; b._id = bid;
    nxt = b.last + 1;
  }
  if (nxt < words.length) beats.push({ id: id(), first: nxt, last: words.length - 1, treatment: 'face', why: 'Clean face after the test graphics.' });
  fs.writeFileSync(path.join(TD, 'plan', 'beatmap.json'), JSON.stringify({ format: fmt, beats }, null, 1));
  fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify({ captions: { on: false }, graphics: gfx, skip: [] }, null, 2));
  return beats0.map((b) => b._id);
}
const approve = (TD) => { const f = path.join(TD, 'project.json'), pj = J(f); pj.stages.beatmap = { status: 'approved', at: new Date().toISOString() }; fs.writeFileSync(f, JSON.stringify(pj, null, 2)); };

// ---------- setup: the client kit (logo + board-style ceilings), the B-roll library ----------
fs.rmSync(KITDIR, { recursive: true, force: true }); fs.mkdirSync(KITDIR, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'assets', 'brand', 'turtle-512.png'), path.join(KITDIR, 'logo-dark.png'));   // the green mark reads on dark, the black SVG on light
fs.writeFileSync(path.join(KITDIR, 'kit.json'), JSON.stringify({ id: KIT, name: 'Test Client M30', brand: { brandName: 'Test Client', logo: { light: 'assets/brand/turtle.svg', dark: `assets/kits/${KIT}/logo-dark.png` } },
  beatmap: { maxGraphicsPerMin: 30, maxGraphicShare: 0.9, maxSentenceShare: 1, minCleanGap: 0.3, maxBareStretch: 200 } }, null, 2));
const clip = path.join(LIBDIR, 'clip.mp4');
ff(['-ss', '69', '-t', '3', '-i', PJ('_m15-gfx', 'conform', 'cut.mp4'), '-an', '-vf', 'crop=iw:iw*9/16:0:ih*0.32', '-c:v', 'libx264', '-crf', '23', clip]);
fs.writeFileSync(path.join(LIBDIR, 'index.json'), JSON.stringify({ clips: [{ id: 'm30card-clip', path: clip, kind: 'video', dur: 3 }] }));

const browser = await launch({ width: 1920, height: 1920, profile: 'm30-cards-test' });
const pg = await browser.newPage();
const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
const font = timestampFont();
const tiles = { cards: { '9:16': [], '16:9': [] }, boards: { '9:16': [], '16:9': [] } };
const counts = {};
const boardInfo = {};
try {
  for (const [fmt, Jb] of Object.entries(JOBS)) {
    if (ONLYF && ONLYF !== fmt) continue;
    const TD = copyJob(Jb.src, Jb.T), words = J(path.join(TD, 'conform', 'words.json')).words;
    const hd = await headMetrics(Jb.T);
    console.log(`\n== ${fmt} (${Jb.T}) ==\n${formatHead(hd)}`);
    counts[fmt] = { pass: 0, total: 0 };
    // the 16:9 contact-sheet picture: the portrait take over a blurred copy, placed where the 16:9 face boxes say the speaker is
    const F = J(path.join(TD, 'analysis', 'faces.json')), F9 = J(PJ('_m15-gfx', 'analysis', 'faces.json'));
    const cxOf = (FF) => { const fr = FF.frames.filter((x) => x.face); return fr.reduce((a, b) => a + b.face.x + b.face.w / 2, 0) / fr.length; };
    const ox = Math.round(cxOf(F) * 1920 - cxOf(F9) * 607.5);
    const bgChain = fmt === '9:16' ? '[0:v]scale=1080:1920[b]' : `[0:v]split[a][c];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,gblur=sigma=30,eq=brightness=-0.12[bg];[c]scale=-2:1080[fg];[bg][fg]overlay=${ox}:0[b]`;
    for (const [rid, beats0] of Object.entries(ROUNDS)) {
      if (ONLY && !ONLY.has(rid)) continue;
      const kind = rid.startsWith('B') ? 'boards' : 'cards';
      const ids = writeRound(TD, fmt, beats0, words);
      const pc = await planCheck(Jb.T, { noStills: true });
      ok(`${fmt} ${rid}: the beat map accepts the ${kind} (items on their words)`, pc.pass, pc.pass ? `${pc.stats.graphicBeats} graphic beats` : pc.errors.map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 600));
      if (!pc.pass) continue;
      const timed = J(path.join(TD, 'plan', 'beatmap.timed.json'));
      if (rid === RANK_ROUND) {
        const rb = timed.beats.find((b) => b.kind === 'ranking');
        ok(`${fmt} ranking: the timed beat map carries each item's word, picture and word times`, rb && rb.items.length === 5 && rb.items.every((x) => Number.isInteger(x.word) && x.wt?.length) && rb.items.filter((x) => x.image).length === 3, rb ? rb.items.map((x) => `${x.text}@${x.t}${x.image ? ` [${x.image}]` : ''}`).join(', ') : 'no ranking beat');
      }
      approve(TD);
      fs.rmSync(path.join(TD, 'gfx', 'stills'), { recursive: true, force: true });
      const composite = fmt === '9:16' && rid === RANK_ROUND;
      let r;
      const t0 = Date.now();
      try { r = await gfxBuild(Jb.T, { noComposite: !composite, noRender: NORENDER, workers: 3 }); } catch (e) { ok(`${fmt} ${rid}: gfx builds`, false, e.stack.slice(0, 500)); continue; }
      console.log(`      (${rid}: built in ${((Date.now() - t0) / 1000).toFixed(0)} s; rendered ${r.rendered.join(', ')})`);
      const spec = J(path.join(TD, 'gfx', 'spec.json'));
      const scriptErr = r.errors.filter((e) => e.check === 'script');
      await pg.size(Jb.W, Jb.H); await pg.transparent();
      for (const [j, b0] of beats0.entries()) {
        const id = ids[j], g = spec.graphics.find((x) => x.id === id), label = `${fmt} ${rid} ${id} ${b0.entry.template}${b0.entry.variant ? `/${b0.entry.variant}` : ''}${g?.variant && !b0.entry.variant ? `/${g.variant}` : ''}`;
        const errs = r.errors.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg)), warns = r.warnings.filter((e) => new RegExp(`\\b${id}\\b`).test(e.msg));
        ok(`${label}: check-page clean`, !errs.length && !scriptErr.length, [...errs, ...scriptErr].map((e) => `[${e.check}] ${e.msg}`).join('; ').slice(0, 500) + (warns.length ? `  (CHECK: ${warns.map((w) => `[${w.check}] ${w.msg}`).join('; ').slice(0, 300)})` : ''));
        ok(`${label}: build seek order identical`, r.seekOrder && !r.seekOrder.differ.includes(id), r.seekOrder ? `differ: ${r.seekOrder.differ.join(', ') || 'none'}` : 'no seek check');
        const mov = path.join(TD, 'gfx', `${id}.mov`);
        const nf = g ? Math.max(1, Math.round(g.dur * spec.fps)) : 0;
        const probe = spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=nb_read_packets,width,height', '-of', 'csv=p=0', mov], { encoding: 'utf8' }).stdout.trim();
        if (!NORENDER) ok(`${label}: rendered (${nf} frames, alpha ProRes)`, fs.existsSync(mov) && probe.startsWith(`${Jb.W},${Jb.H},${nf}`), probe);
        if (!g) continue;
        // page: the graphic alone, seeked at 6 times forward, then backward after a far jump
        const bundle = { format: fmt, W: Jb.W, H: Jb.H, fps: spec.fps, design: spec.design, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base: pathToFileURL(TD).href + '/', graphics: [g] };
        const tag = `${Jb.tag}-${rid}-${id}`;
        await pg.goto(`${pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href}?case=${tag}`, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
        const e0 = pg.errors.length;
        await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'beat', beat: ${JSON.stringify(id)} })`);
        const ts = [0.1, 0.35 * g.holdT, 0.7 * g.holdT, g.holdT, (g.holdT + g.dur) / 2, g.dur - 0.1].map((x) => +Math.max(0, Math.min(g.dur - 0.02, x)).toFixed(3));
        const A = [], Bk = [];
        for (const t of ts) { await pg.eval(`MG.seek(${t}); ${raf}`); A.push({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
        await pg.eval(`MG.seek(${g.dur + 3}); ${raf}`);
        for (const t of [...ts].reverse()) { await pg.eval(`MG.seek(${t}); ${raf}`); Bk.unshift({ png: await pg.png(), dom: await pg.eval('MG.state()') }); }
        const bad = ts.filter((t, i) => A[i].dom !== Bk[i].dom || imageDiff(A[i].png, Bk[i].png).differ);
        ok(`${label}: page seek order identical at ${ts.length} times`, !bad.length && pg.errors.length === e0, `${bad.length ? `differs at ${bad.join(', ')} s` : 'identical'}${pg.errors.length > e0 ? `; page error ${pg.errors.at(-1).slice(0, 160)}` : ''}`);
        const imgsOk = await pg.eval(`[...document.querySelectorAll('#stage img')].map((i) => i.naturalWidth > 0)`);
        if (imgsOk.length) ok(`${label}: its ${imgsOk.length} picture(s) load in the page`, imgsOk.every(Boolean), JSON.stringify(imgsOk));
        counts[fmt].total++; if (!errs.length && !scriptErr.length && !bad.length && !r.seekOrder?.differ.includes(id)) counts[fmt].pass++;
        // sheet frames: mid-way and the hold, over the real frame
        for (const [k, t] of [[0, Math.max(0.1, g.holdT * 0.45)], [1, g.holdT]]) {
          await pg.eval(`MG.seek(${t}); ${raf}`);
          const png = path.join(OUT, `${tag}-${k}.png`); await fsp.writeFile(png, await pg.png());
          tiles[kind][fmt].push({ png, t: g.on + t, label: `${id} ${b0.entry.template}${g.variant ? ` ${g.variant}` : ''}${kind === 'boards' ? ` [${g.board?.option}]` : ''} ${k ? 'hold' : 'mid'}`, bg: path.join(TD, 'conform', 'cut.mp4'), chain: bgChain });
        }
        // ---- the ranking: pops within 0.15 s of each name, ends in its slot ----
        if (g.kind === 'ranking') {
          boardInfo[fmt] = { board: g.board, heads: K.headBoxes(F, g.on, g.off, Jb.W, Jb.H, TD) };
          console.log(`      layout tester (${fmt}): ${g.board.why}`);
          const items = g.items, rep = [];
          let popOk = true, slotOk = true;
          for (const [k, x] of items.entries()) {
            let first = null;
            for (let t = Math.max(0, x.t - 0.3); t <= x.t + 0.3; t += 0.02) { await pg.eval(`MG.seek(${t.toFixed(3)})`); const p = await pg.eval(`MG.graphics[0].inst.probe()[${k}]`); if (p.card && p.card.op > 0) { first = t; break; } }
            const d = first == null ? null : first - x.t;
            if (d == null || Math.abs(d) > 0.15) popOk = false;
            const P = await pg.eval(`MG.graphics[0].inst.probe()[${k}]`);
            await pg.eval(`MG.seek(${(P.land - 0.02).toFixed(3)})`); const pre = await pg.eval(`MG.graphics[0].inst.probe()[${k}]`);
            await pg.eval(`MG.seek(${Math.min(g.dur - 0.3, P.land + 0.35).toFixed(3)})`); const post = await pg.eval(`MG.graphics[0].inst.probe()[${k}]`);
            const c = pre.card, s = pre.slot, cdx = c ? Math.abs(c.x + c.w / 2 - (s.x + s.w / 2)) : 999, cdy = c ? Math.abs(c.y + c.h / 2 - (s.y + s.h / 2)) : 999;
            const sized = c ? (x.image ? Math.abs(c.w - s.w) <= 4 && Math.abs(c.h - s.h) <= 4 : c.w <= s.w + 4 && c.h <= s.h + 4) : false;
            const landed = !post.card && post.label && (!x.image || (post.thumb && post.thumb.op === 1)) && !post.clip;
            if (!(cdx <= 3 && cdy <= 3 && sized && landed)) slotOk = false;
            rep.push(`${x.text}: word ${x.t.toFixed(2)} s, pops ${first == null ? 'never' : `${(d >= 0 ? '+' : '') + d.toFixed(2)} s`}, shrinks ${P.vt.toFixed(2)}-${P.land.toFixed(2)} s, ends ${cdx.toFixed(1)}/${cdy.toFixed(1)} px from its slot${landed ? ', label written' : ', NOT landed'}`);
          }
          console.log(`      ${rep.join('\n      ')}`);
          ok(`${fmt} ranking: every item pops within 0.15 s of its word`, popOk);
          ok(`${fmt} ranking: every item ends in its slot (card centred on it, sized to it, then the label / thumbnail stays)`, slotOk);
          const ranks = K.BC.assign('top5', items.map((x) => ({ ...x }))).slots;
          ok(`${fmt} ranking: a countdown (first named = 5, last = 1), no rank twice`, ranks.join(',') === '5,4,3,2,1', ranks.join(','));
          ok(`${fmt} ranking: pictures come from a job file and the B-roll library (a still of the clip), copied into the job`, items.filter((x) => x.image).length === 3 && items.filter((x) => x.image).every((x) => /^gfx\/assets\//.test(x.image) && fs.existsSync(path.join(TD, x.image))) && /\.jpg$/.test(items[1].image), items.map((x) => x.image || '-').join(', '));
          if (composite && !NORENDER) {
            const cg = path.join(TD, 'conform', 'cut-gfx.mp4');
            ok('9:16 ranking: composited onto the cut', r.composite && fs.existsSync(cg), r.composite || 'no composite');
            const fr = path.join(OUT, 'ranking-composite-9x16.jpg');
            const at = items.map((x) => g.on + x.t + 0.1).concat([g.on + g.holdT]);
            const cd = path.join(OUT, 'composite'); fs.mkdirSync(cd, { recursive: true });
            at.forEach((t, i) => ff(['-ss', t.toFixed(3), '-i', cg, '-frames:v', '1', '-vf', 'scale=270:480', '-q:v', '3', path.join(cd, `${String(i).padStart(3, '0')}.jpg`)]));
            ff(['-framerate', '1', '-i', path.join(cd, '%03d.jpg'), '-vf', `tile=${at.length}x1:padding=8:color=white`, '-frames:v', '1', '-q:v', '3', fr]);
            ok('9:16 ranking: frames of the finished video at each name + the hold', fs.existsSync(fr), fr);
          }
        }
        if (b0.entry.template === 'spotlight') {
          const fromKit = /client kit/.test(g.logoFrom || ''), file = g.logo && fs.existsSync(path.join(TD, g.logo));
          if (b0.entry.variant === 'classic' || b0.entry.variant === 'dark') ok(`${label}: takes the client kit's logo (${b0.entry.variant === 'dark' ? 'the one for dark backgrounds' : 'the one for light backgrounds'})`, fromKit && file && (b0.entry.variant === 'dark' ? /\.png$/.test(g.logo) : /\.svg$/.test(g.logo)) && imgsOk.length >= 1 && imgsOk.every(Boolean), `${g.logoFrom} → ${g.logo}`);
        }
      }
    }
  }
  // ---- the layout tester on two different heads (+ a close-up) ----
  if (boardInfo['9:16'] && boardInfo['16:9']) {
    const a = boardInfo['9:16'].board, b = boardInfo['16:9'].board;
    ok('layout tester: two different heads give two different layouts, each with its reason', a.option !== b.option && /picked/.test(a.why) && /picked/.test(b.why), `9:16 → ${a.option}; 16:9 → ${b.option}`);
    const heads = boardInfo['9:16'].heads, big = heads.map((h) => ({ ...h, x: h.x - h.w * 0.35, w: h.w * 1.7, y: h.y - h.h * 0.1, h: h.h * 1.85 }));
    const { platform: _p, ...safe } = (await import('../lib/gfx.mjs')).safeArea('9:16', 1080, 1920, 'all'); void _p;
    const Gm = K.BC.geometry('top5', [1, 2, 3, 4, 5].map((n) => ({ text: `x${n}`, image: n < 4 })), { title: true });
    const L = K.testLayouts({ format: '9:16', W: 1080, H: 1920, bw: Gm.w, bh: Gm.h, safe, heads: big, labelPx: Gm.labelPx, minPx: 32 });
    console.log(`      close-up head: ${L.why}`);
    ok('layout tester: a close-up head (face 1.7× wider) falls to C90 / C80 or says NEEDS A LOOK, with the reason', /^C/.test(L.pick.id) || L.conflict, L.pick.id);
    const minP = Math.round(Gm.labelPx * 0.95), tight = K.testLayouts({ format: '9:16', W: 1080, H: 1920, bw: Gm.w, bh: Gm.h, safe, heads: [], labelPx: Gm.labelPx, minPx: minP });
    ok(`layout tester: the text minimum rules out the scaled layouts (${Gm.labelPx} px × 0.9 < ${minP} px)`, !tight.tried.find((x) => x.id === 'C90').textOk && new RegExp(`under the ${minP} px minimum`).test(tight.tried.find((x) => x.id === 'C90').why), tight.tried.find((x) => x.id === 'C90').why);
  }
  for (const [fmt, c] of Object.entries(counts)) ok(`${fmt}: ${c.pass} of ${c.total} graphics fully clean (check-page + both seek-order checks)`, c.pass === c.total && c.total > 0);
} finally { pg.close(); browser.close(); }

// ---------- contact sheets (over real frames) ----------
for (const [kind, byF] of Object.entries(tiles)) for (const [fmt, list] of Object.entries(byF)) {
  if (!list.length) continue;
  const tw = fmt === '9:16' ? 270 : 480, th = fmt === '9:16' ? 480 : 270, dir = path.join(OUT, `tiles-${kind}-${JOBS[fmt].tag}`); fs.mkdirSync(dir, { recursive: true });
  list.forEach((x, i) => {
    const lf = path.join(dir, `l${i}.txt`); fs.writeFileSync(lf, x.label);
    ff(['-ss', x.t.toFixed(3), '-i', x.bg, '-i', x.png, '-filter_complex', `${x.chain};[b][1:v]overlay=0:0,scale=${tw}:${th},drawtext=fontfile='${font}':expansion=none:textfile=l${i}.txt:fontcolor=white:fontsize=13:box=1:boxcolor=black@0.7:boxborderw=4:x=6:y=6`, '-frames:v', '1', '-q:v', '3', path.join(dir, `${String(i).padStart(3, '0')}.jpg`)], dir);
  });
  const cols = fmt === '9:16' ? 8 : 4, rows = Math.ceil(list.length / cols), out = path.join(OUT, `sheet-${kind}-${JOBS[fmt].tag}.jpg`);
  ff(['-framerate', '1', '-i', path.join(dir, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=10:margin=10:color=white`, '-frames:v', '1', '-q:v', '3', out]);
  ok(`contact sheet ${kind} ${fmt} written: look at it`, fs.existsSync(out), out);
}

// ---------- clean up + guards ----------
if (!KEEP) { for (const Jb of Object.values(JOBS)) fs.rmSync(PJ(Jb.T), { recursive: true, force: true }); fs.rmSync(KITDIR, { recursive: true, force: true }); }
const after = guardOf();
ok('fixtures and profile.json untouched (byte-identical)', JSON.stringify(after) === JSON.stringify(guard), Object.keys(guard).filter((k) => guard[k] !== after[k]).join(', ') || 'all identical');
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed${KEEP ? `  (kept: ${Object.values(JOBS).map((x) => `projects/${x.T}`).join(', ')}, assets/kits/${KIT})` : ''}`);
process.exit(fails ? 1 : 0);
