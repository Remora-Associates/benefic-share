// M31 builder C: the board family styles (9:16), end to end through the M31 harness, plus pure checks of the engine pieces.
//   node engine/test/m31-board-styles-test.mjs [--only top-five,ranking,this-versus-that,rapid-list] [--pure]
// Styles: top-five (board top5), pack-ranking (updated: the S-F tier table = board tier), this-versus-that (board tchart,
// camera 100/107 % from the head top), rapid-list (board rapid: hard pops, example card, the comment-box ending).
// Fixtures: beats on the REAL words of _m15-gfx (conform/words.json). The take's one real ranked list is words 188-278
// (Alta, Moku, Snow, "one feature", "a little bit of proof"); the T-chart uses its feature / benefit walk-through (173-262,
// "the feature and the benefit" said at 178/181); the take has no 20+ item list, so the rapid list is its fastest real run
// (255-278: soft, fast-drying, one feature, what it does for them, a little bit of proof) with the real "comment, swipe" ending
// (word 328). Every label is words actually said. Jobs: _test-m31-c-* (copies; removed unless M31_KEEP=1).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { runStyle, sourceWords, copyJob, cli, ROOT, OUT } from './m31-harness.mjs';

const require = createRequire(import.meta.url);
const KEEP = !!process.env.M31_KEEP; process.env.M31_KEEP = '1';   // the harness keeps the copies; this test reads them, then removes them
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null, PURE = process.argv.includes('--pure');
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const words = sourceWords('9:16');
const said = (i, text) => { const w = String(words[i]?.text || '').toLowerCase().replace(/[^\p{L}\p{N}%-]/gu, ''); return w === String(text).split(/\s+/)[0].toLowerCase().replace(/[^\p{L}\p{N}%-]/gu, ''); };

// ---------- 1. pure checks: the board core (rapid variant) ----------
{
  const BC = require('../gfx/board-core.js');
  const its = [{ text: 'Soft', t: 1 }, { text: 'Fast-drying', t: 1.6 }, { text: 'One feature', t: 4.8 }, { text: 'swipe', t: 20, slot: 'cta' }];
  const A = BC.assign('rapid', its, {});
  ok('rapid: rows in spoken order, the cta item takes no row', A.errors.length === 0 && A.rows === 3 && A.slots.join() === '1,2,3,', JSON.stringify(A));
  const G = BC.geometry('rapid', its, { title: true });
  const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= G.w && r.y + r.h <= G.h;
  ok('rapid: one column beside a 9:16 example card, the document and pill inside the board', G.rows.length === 3 && Math.abs(G.example.w / G.example.h - 9 / 16) < 0.02 && G.example.x > G.rows[0].box.x + G.rows[0].box.w && inside(G.example) && inside(G.doc) && inside(G.pill) && G.slots[3] === null, `${G.w}x${G.h} card ${JSON.stringify(G.example)}`);
  const T = BC.times('rapid', its, 25);
  ok('rapid: each name hard-pops on its word (no card to shrink), the ending flagged', T.every((x, k) => x.pt === its[k].t && x.land === its[k].t) && T[3].cta && !T[0].short, JSON.stringify(T.map((x) => [x.pt, x.show])));
  const many = Array.from({ length: 24 }, (_, i) => ({ text: `item ${i}`, t: i * 0.9 }));
  const G2 = BC.geometry('rapid', many, {});
  const cols = new Set(G2.rows.map((r) => r.box.x));
  ok('rapid: 20+ items go to two columns, the example card below, text ≥ 30 px', cols.size === 2 && G2.example.y > Math.max(...G2.rows.map((r) => r.box.y + r.box.h)) && G2.labelPx >= 30 && G2.rows.slice(0, 12).every((r) => r.box.x === G2.rows[0].box.x), `${G2.w}x${G2.h}, cols ${[...cols]}`);
  const dup = BC.assign('rapid', [{ text: 'a', t: 0, slot: 2 }, { text: 'b', t: 1, slot: 2 }], {});
  ok('rapid: a number given twice is refused', dup.errors.some((e) => /twice/.test(e)), dup.errors.join(' | '));
  const top5 = BC.assign('top5', [{ text: 'a', slot: 3 }, { text: 'b', slot: 5 }, { text: 'c', slot: 4 }, { text: 'd', slot: 1 }, { text: 'e', slot: 2 }], {});
  ok('top5 (unchanged): out-of-order ranks accepted, 5 rows', top5.errors.length === 0 && top5.rows === 5, JSON.stringify(top5));
  const css = fs.readFileSync(path.join(ROOT, 'engine', 'gfx', 'kit.css'), 'utf8'), bj = fs.readFileSync(path.join(ROOT, 'engine', 'gfx', 'boards.js'), 'utf8');
  ok('medal tokens fall back to the M30 colours (the default style looks the same)', /r1 \{ background: var\(--gold, var\(--accent2\)\)/.test(css) && /r4 \{ background: var\(--grey1, var\(--ink\)\)/.test(css), '');
  ok('tchart focus pull + rapid builder are in the page code', /M31 focus pull/.test(bj) && /function buildRapid/.test(bj), '');
  const K = await import('../lib/cardkit.mjs');
  ok('beat kind rapid_list → board variant rapid', K.BOARD_KIND_VARIANT.rapid_list === 'rapid' && K.BOARD_KINDS.has('rapid_list'), '');
}

// ---------- 2. the fixtures ----------
const it = (text, word, x = {}) => { if (!said(word, text)) throw new Error(`fixture label "${text}" does not start on word ${word} ("${words[word]?.text}")`); return { text, word, ...x }; };
const face = (id, first, last) => ({ id, first, last, treatment: 'face', why: 'Clean face between the graphics: the talk carries it.' });
// the stretch before each list: a hook by 1.5 s, then a supporting graphic at most every ~25 s, never the same template twice in a row
const intro = (kind3 = 'tag') => [
  { id: 'B01', first: 0, last: 9, treatment: 'overlay', kind: 'tag', anchor: 4, layout: 'top', items: [it('Comparing you on price', 4)], reason: 'curiosity', score: 5, why: 'curiosity: the hook line, on screen by 1.5 s' },
  face('B02', 10, 13),
  { id: 'B03', first: 14, last: 24, treatment: 'overlay', kind: 'hero_word', anchor: 16, layout: 'top', items: [it('Guess Less', 16)], reason: 'memory', score: 3, why: 'memory: the show name, once' },
  face('B04', 25, 87),
  { id: 'B05', first: 88, last: 103, treatment: 'overlay', kind: 'count', anchor: 90, count: 2, layout: 'top', items: [it('Physical product', 93), it('Functional product', 100)], reason: 'explain', score: 4, why: 'explain: every product is two products, both named' },
  face('B06', 104, 144),
  { id: 'B07', first: 145, last: 159, treatment: 'overlay', kind: kind3, anchor: 153, layout: 'top', items: [it('Worth my money?', 153)], reason: 'emphasis', score: 3, why: "emphasis: the customer's real question" },
];
const ENTRY = { B01: { template: 'tag' }, B03: { template: 'word' }, B05: { template: 'cards', count: false } };
const gfxOf = (extra) => ({ captions: {}, skip: [], graphics: { ...ENTRY, ...extra } });

const FIX = {
  'top-five': {
    name: 'c-top5', board: 'B09',
    beats: [...intro(), face('B08', 160, 184),
      { id: 'B09', first: 185, last: 294, treatment: 'overlay', kind: 'ranking', anchor: 185, layout: 'lower', reason: 'example', score: 4,
        why: 'example: the three brands and the pattern they share, ranked out of order on one board',
        items: [it('Alta', 189, { slot: 3, verdict: 202 }), it('Moku', 223, { slot: 5 }), it('Snow', 240, { slot: 4 }), it('One feature', 266, { slot: 1 }), it('A little bit of proof', 274, { slot: 2 })] },
      face('B10', 295, 342)],
    gfx: gfxOf({ B07: { template: 'tag' }, B09: { template: 'board', variant: 'top5', title: 'the pattern' } }),
  },
  'pack-ranking': {
    name: 'c-tier', board: 'B09',
    beats: [...intro(), face('B08', 160, 184),
      { id: 'B09', first: 185, last: 281, treatment: 'overlay', kind: 'tier', anchor: 185, layout: 'lower', reason: 'example', score: 4,
        why: 'example: three brands and the pattern, each dropped into a tier',
        items: [it('Alta', 189, { slot: 'A' }), it('Moku', 223, { slot: 'S' }), it('Snow', 240, { slot: 'B' }), it('Proof', 278, { slot: 'S' })] },
      face('B10', 282, 342)],
    gfx: gfxOf({ B07: { template: 'tag' }, B09: { template: 'board', variant: 'tier' } }),
  },
  'this-versus-that': {
    name: 'c-tvt', board: 'B09',
    beats: [...intro(), face('B08', 160, 172),
      { id: 'B09', first: 173, last: 262, treatment: 'overlay', kind: 'tchart', anchor: 178, layout: 'lower', reason: 'simplify', score: 4,
        why: 'simplify: each brand sorted into feature or benefit, his own two words',
        items: [it('Own technology', 198, { slot: 'Feature' }), it('Cleaning is easy', 205, { slot: 'Benefit', verdict: 207 }), it('Each ingredients', 227, { slot: 'Feature' }),
          it('Explains the benefit', 230, { slot: 'Benefit', verdict: 232 }), it('100% cotton blends', 244, { slot: 'Feature' }), it('Fast-drying', 259, { slot: 'Benefit' })] },
      face('B10', 263, 342)],
    gfx: gfxOf({ B07: { template: 'tag' }, B09: { template: 'board', variant: 'tchart', params: { columns: ['Feature', 'Benefit'] } } }),
  },
  'rapid-list': {
    name: 'c-rapid', board: 'B11',
    beats: [...intro('hero_word'), face('B08', 160, 187),
      { id: 'B09', first: 188, last: 195, treatment: 'overlay', kind: 'name', anchor: 192, layout: 'top', items: [it('Furniture brand', 192)], reason: 'example', score: 3, why: 'example: the first brand he walks through, named' },
      face('B10', 196, 254),
      { id: 'B11', first: 255, last: 342, treatment: 'overlay', kind: 'rapid_list', anchor: 258, layout: 'lower', reason: 'memory', score: 4,
        why: 'memory: the fastest run of the take as a numbered list, then the comment-swipe ending',
        items: [it('Soft', 258), it('Fast-drying', 259), it('One feature', 266), it('What it does for them', 268), it('A little bit of proof', 274), it('swipe', 328, { slot: 'cta' })] }],
    gfx: gfxOf({ B07: { template: 'word' }, B09: { template: 'tag' }, B11: { template: 'board', variant: 'rapid', title: 'the pattern' } }),
  },
};

const runs = {};
if (!PURE) for (const [style, F] of Object.entries(FIX)) {
  const short = style === 'pack-ranking' ? 'ranking' : style;
  if (ONLY && !ONLY.has(style) && !ONLY.has(short)) continue;
  console.log(`\n== ${style} (_test-m31-${F.name})`);
  const r = await runStyle({ style, name: F.name, beats: F.beats, gfx: F.gfx, ok });
  runs[style] = r;
  const g = r.spec?.graphics?.find((x) => x.id === F.board);
  const st = r.audit?.gates || {};
  console.log(`      audit gates: joins ${st.joinsHidden}/${st.joinsToHide} · ${st.faceChecked} boxes · ${st.coverage || 'no captions'}${g?.board ? ` · board ${g.board.variant} layout ${g.board.option}: ${g.board.why}` : ''}`);
  ok(`${style}: the board is placed by the layout tester (A → B → C90 → C80, tried in order)`, g?.board && ['A', 'B', 'C90', 'C80'].slice(0, g.board.tried.length).join() === g.board.tried.map((x) => x.id).join(), g?.board ? `${g.board.option}${g.board.conflict ? ' NEEDS A LOOK' : ''}` : 'no board in spec');
  if (!g) continue;
  const items = g.items || [];
  if (style === 'top-five') {
    ok('top-five: ranks fill out of order (3, 5, 4, 1, 2), Alta shrinks on "three"', items.map((x) => x.slot).join() === '3,5,4,1,2' && Math.abs(items[0].vt - (words[202].start - g.on)) < 0.05, items.map((x) => `${x.text}:${x.slot}`).join(' '));
    const caps = (r.spec.captions?.phrases || []).filter((p) => p.s < g.off && p.e > g.on && p.box);
    const above = caps.filter((p) => p.box.y + p.box.h <= g.placed.y + 2);
    ok('top-five: captions during the board sit above it (never on it)', caps.length > 0 && above.length === caps.length, `${above.length}/${caps.length} above y ${g.placed.y}`);
  }
  if (style === 'pack-ranking') {
    ok('ranking: the S-F tier table is the board (tier variant, tiers S-F)', g.board.variant === 'tier' && items.map((x) => x.slot).join() === 'A,S,B,S', items.map((x) => `${x.text}:${x.slot}`).join(' '));
  }
  if (style === 'this-versus-that') {
    const tl = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', '_m15-gfx', 'timeline.json'), 'utf8')), fps = String(tl.fps || '25').split('/').reduce((a, b) => a / b);
    const joins = (tl.tracks?.V1 || []).slice(1).map((v) => v.recIn / fps);
    const BC = require('../gfx/board-core.js'), T = BC.times('tchart', items, g.dur);
    const across = items.filter((x, k) => joins.some((j) => j > g.on + x.t + 0.02 && j < g.on + T[k].land - 0.02));
    ok('this-versus-that: no cut between an item\'s name and its verdict (landing)', across.length === 0, across.map((x) => x.text).join(', ') || `${items.length} items clear of ${joins.length} joins`);
    const mv = (r.audit && JSON.parse(fs.readFileSync(path.join(r.TD || path.join(ROOT, 'projects', r.T), 'gfx', 'gfx.json'), 'utf8')).moves) || [];
    const sizes = [...new Set(mv.filter((m) => m.kind === 'punch').map((m) => m.scale))];
    ok('this-versus-that: every punch is 107 %, anchored at the head top', sizes.length === 1 && Math.abs(sizes[0] - 1.07) < 0.005, `sizes ${sizes.join(',')} · oy ${[...new Set(mv.filter((m) => m.kind === 'punch').map((m) => m.oy))].slice(0, 4).join(',')}`);
  }
  if (style === 'rapid-list') {
    ok('rapid-list: no captions (the list is the captions)', r.spec.captions?.on === false || !(r.spec.captions?.phrases || []).length, `captions ${r.spec.captions?.on}`);
    const cta = items.find((x) => String(x.slot).toLowerCase() === 'cta');
    ok('rapid-list: the ending keyword is the spoken "swipe", timed on its word', cta && Math.abs(cta.t - (words[328].start - g.on)) < 0.05, cta ? `${cta.text} at +${cta.t}` : 'no cta item');
  }
}

// ---------- 3. pack-ranking: an older job (its plan from before M31, no board) still validates ----------
if (!PURE && (!ONLY || ONLY.has('ranking') || ONLY.has('pack-ranking'))) {
  const T = '_test-m31-c-oldrank';
  try {
    copyJob('_m15-gfx', T);
    const p = await cli(['preset', T, 'pack-ranking']);
    const pl = await cli(['plan', T, '--no-stills']);
    ok('pack-ranking: an older job and its pre-M31 beat map still take the style and validate', p.code === 0 && pl.code === 0, (p.code ? p.o : pl.o).split('\n').filter((x) => /FAIL|ERROR/.test(x)).slice(0, 3).join(' | '));
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'presets', 'pack-ranking', 'preset.json'), 'utf8'));
    ok('pack-ranking: same name and card, the tier table no longer "not reproduced"', man.name === 'pack-ranking' && man.card.say === 'edit this ranking video' && man.card.lends.join() === 'tokens' && !(man.notReproduced || []).some((x) => /tier/i.test(x)) && man.card.sample?.graphics?.[0]?.variant === 'tier', man.status);
  } finally { if (!KEEP) fs.rmSync(path.join(ROOT, 'projects', T), { recursive: true, force: true }); }
}

if (!KEEP) for (const r of Object.values(runs)) fs.rmSync(path.join(ROOT, 'projects', r.T), { recursive: true, force: true });
console.log(`\n${results.filter(Boolean).length}/${results.length} passed${Object.values(runs).length ? `  (sheets in ${OUT})` : ''}`);
process.exit(results.every(Boolean) ? 0 : 1);
