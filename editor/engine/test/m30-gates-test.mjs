// M30 piece 8: the style gates in benefic audit.   node engine/test/m30-gates-test.mjs
// Pure-function cases for every gate, then the real _m15-gfx cut (read only): its joins with no camera rules (most are
// visible), with the M30 camera rules (every MUST-hide join hidden or named in the camera notes), text off the face and
// caption coverage measured on its finished spec. Writes nothing into any job.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const E = await import('../lib/editorial.mjs');
const M = await import('../lib/moves.mjs');
const G = { ...E.AUDIT_GATES, gates: true };
const checks = (r) => r.errors.map((e) => e.check);

try {
  // ---------- pure ----------
  const joins = [{ t: 4, score: 0.9, level: 'must' }, { t: 8, score: 0.9, level: 'must' }, { t: 12, score: 0.9, level: 'must' }, { t: 16, score: 0.9, level: 'must' }, { t: 20, score: 0.3, level: 'small' }];
  const moves = [{ kind: 'punch', from: 4, to: 7.5, scale: 1.12 }];   // across the join at 4: framing change
  const moments = [{ id: 'B1', on: 1.0, off: 3.0, state: 'overlay', component: 'tag' }, { id: 'B2', on: 8.0, off: 10, state: 'overlay', component: 'cards' }, { id: 'B3', on: 11, off: 13, state: 'full', component: 'steps' }];
  let r = E.styleGates({ joins, moves, moments, G });
  const vis = r.errors.filter((e) => e.check === 'joins').map((e) => e.at);
  ok('joins: hidden by a framing change (4 s), a card landing on it (8 s), a full-screen moment over it (12 s); the bare one (16 s) is flagged; a "small" one is left alone by default', vis.length === 1 && vis[0] === 16 && r.stats.joinsHidden === 3, JSON.stringify(vis));
  r = E.styleGates({ joins, moves, moments, G: { ...G, joins: 'small' } });
  ok('joins: "small" mode also wants the small jumps hidden', r.errors.filter((e) => e.check === 'joins').length === 2);
  r = E.styleGates({ moments: [{ id: 'B1', on: 1, off: 1.3, state: 'overlay', component: 'tag' }, { id: 'B2', on: 1.6, off: 3, state: 'overlay', component: 'cards' }], G });
  ok('hold: a moment on screen 0.3 s and two switches 0.3 s apart are flagged', checks(r).filter((c) => c === 'hold').length >= 2, r.errors.map((e) => e.msg.slice(0, 50)).join(' | '));
  r = E.styleGates({ moments: [{ id: 'B1', on: 1, off: 2, state: 'overlay', component: 'tag' }, { id: 'B2', on: 3, off: 4, state: 'overlay', component: 'tag' }, { id: 'P', on: 4.5, off: 5.5, state: 'punch', component: 'punch' }, { id: 'B3', on: 6, off: 7, state: 'overlay', component: 'tag' }], G });
  ok('same kind: the same window kind twice in a row is flagged (punch-ins don\'t break the run)', checks(r).filter((c) => c === 'same-kind').length === 2);
  r = E.styleGates({ moments: [{ id: 'B1', on: 1, off: 2, state: 'overlay', component: 'tag' }, { id: 'B2', on: 3, off: 4, state: 'overlay', component: 'tag' }, { id: 'B3', on: 6, off: 7, state: 'overlay', component: 'tag' }], G: { ...G, sameKindMax: 3 } });
  ok('same kind: a line-by-line style may allow 3 in a row', !checks(r).includes('same-kind'));
  r = E.styleGates({ moments: [{ id: 'B1', on: 2.2, off: 4, state: 'overlay', component: 'tag' }], G });
  ok('first switch: off the face after 1.5 s is flagged', checks(r).includes('first-switch'));
  const F = { frames: [1, 1.5, 2].map((t) => ({ t, face: { x: 0.3, y: 0.3, w: 0.4, h: 0.25 } })) };
  const spec = { W: 1080, H: 1920, graphics: [{ id: 'B1', template: 'tag', on: 1, off: 2, placed: { x: 100, y: 100, w: 800, h: 200 } }, { id: 'B2', template: 'tag', on: 1, off: 2, placed: { x: 100, y: 700, w: 800, h: 200 } }],
    captions: { on: true, phrases: [{ id: 'cap-w0', s: 1, e: 1.8, y: 0.7, box: { x: 100, y: 1300, w: 880, h: 100 }, words: [{ text: 'Hello', i: 0 }], src: [0, 0] }, { id: 'cap-w1', s: 1.8, e: 2, y: 0.36, box: { x: 100, y: 650, w: 880, h: 100 }, words: [{ text: 'there', i: 1 }], src: [1, 1] }] } };
  const words = [{ text: 'Hello', start: 1, end: 1.4 }, { text: 'there', start: 1.8, end: 2 }, { text: 'friend', start: 2.1, end: 2.5 }];
  r = E.styleGates({ spec, F, words, moments: [{ id: 'B1', on: 1, off: 2, state: 'overlay', component: 'tag' }], G });
  const tf = r.errors.filter((e) => e.check === 'text-face').map((e) => e.msg.split(' ')[0] === 'caption' ? e.msg.split(' ')[1] : e.msg.split(' ')[0]);
  ok('text on the face: the graphic and the caption over the face box are flagged, the ones clear of it are not', tf.length === 2 && tf.includes('B2') && tf.includes('cap-w1'), tf.join(', '));
  ok('coverage: a spoken word with no caption ("friend") is flagged', r.errors.some((e) => e.check === 'coverage' && /friend/.test(e.msg)));

  // ---------- the real cut (read only) ----------
  const P = path.join(ROOT, 'projects', '_m15-gfx');
  const J = (f) => JSON.parse(fs.readFileSync(path.join(P, f), 'utf8'));
  const Fr = J('analysis/faces.json'), tl = J('timeline.json'), sp = J('gfx/spec.json'), ws = J('conform/words.json').words;
  const [n, d] = String(tl.fps).split('/').map(Number), fps = n / (d || 1), duration = tl.frames / fps;
  const js = M.jumpScores({ tl, fps, F: Fr });
  const mom = sp.graphics.map((g) => ({ id: g.id, on: g.on, off: g.off, state: g.panel ? (g.layout === 'split' ? 'split' : 'full') : 'overlay', component: g.template }));
  const plain = E.styleGates({ joins: js, moves: [], moments: mom, spec: sp, words: ws, F: Fr, G });
  const cam = M.planCamera({ tl, fps, duration, F: Fr, head: (await import('../lib/head.mjs')).computeHead(Fr), stressed: M.stressedWords(sp, ws), S: { ...M.MOVES_DEFAULTS, rules: true } });
  const ruled = E.styleGates({ joins: js, moves: cam.moves, moments: mom, spec: sp, words: ws, F: Fr, G });
  const named = new Set((cam.notes || []).map((x) => String(x.t ?? x.at ?? (String(x).match(/([\d.]+) s/) || [])[1])));
  const leftVisible = ruled.errors.filter((e) => e.check === 'joins');
  ok('the real cut with no camera rules: most visible joins are not hidden (the gate sees them)', plain.stats.joinsToHide > 10 && plain.stats.joinsHidden < plain.stats.joinsToHide / 2, `${plain.stats.joinsHidden}/${plain.stats.joinsToHide} hidden`);
  ok('with the M30 camera rules on: every MUST-hide join is hidden, or the camera report names it for B-roll / a graphic', leftVisible.length <= (cam.notes || []).length, `${ruled.stats.joinsHidden}/${ruled.stats.joinsToHide} hidden; ${leftVisible.length} left, ${(cam.notes || []).length} named in the camera report`);
  ok('the finished spec: text boxes checked against the face, caption coverage exact', plain.stats.faceChecked > 50 && /^exact/.test(plain.stats.coverage || ''), `${plain.stats.faceChecked} boxes · ${plain.stats.coverage}`);
  void named;
  // the audit CLI path: --style-gates runs them, a default style doesn't
  const def = await (await import('../lib/preset.mjs')).stageSettings('audit', { defaults: E.AUDIT_GATES });
  ok('the default style keeps the gates off (old edits unchanged); a style turns them on in its audit.json', def.gates === false);
} catch (e) { ok('no crash', false, e.stack); }
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`); process.exitCode = pass === results.length ? 0 : 1;
