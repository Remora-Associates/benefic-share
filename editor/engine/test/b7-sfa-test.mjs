// B7: Short Form Academy audit warnings (engine/lib/editorial.mjs sfaChecks). Pure: planted inputs, no job, no render.
//   node engine/test/b7-sfa-test.mjs
import assert from 'node:assert/strict';
import { sfaChecks, AUDIT_GATES } from '../lib/editorial.mjs';
import { hookCue } from '../lib/cues.mjs';

const checks = (o) => sfaChecks(o).map((w) => w.check);
const ph = (n, words, chars) => Array.from({ length: n }, (_, k) => ({ s: k, words: Array(words).fill({}), chars }));
let n = 0; const ok = (name, f) => { f(); n++; console.log('✔', name); };

ok('sfa on by default', () => assert.equal(AUDIT_GATES.sfa, true));

ok('clean edit: no warnings', () => {
  const w = checks({ duration: 50, hook: { lines: ['Ask at signup'] },
    moments: Array.from({ length: 13 }, (_, k) => ({ on: k * 4, off: k * 4 + 2 })), captions: { look: 'pop', phrases: ph(20, 3, 15) } });
  assert.deepEqual(w, []);
});

ok('no title text from frame 1', () => assert.ok(checks({ duration: 10, moments: [{ on: 0, off: 10 }] }).includes('sfa-hook-text')));
ok('a text-led beat at 0 s counts as title text', () => assert.ok(!checks({ duration: 10, moments: [{ on: 0, off: 10, textLed: true }] }).includes('sfa-hook-text')));

ok('6 s of nothing → sfa-motion at the gap', () => {
  const w = sfaChecks({ duration: 12, hook: { lines: ['x'] }, moments: [{ on: 0, off: 2 }, { on: 8, off: 12 }] }).filter((x) => x.check === 'sfa-motion');
  assert.equal(w.length, 1); assert.equal(w[0].at, 2);
});
ok('a visible jump cut or a push fills the gap', () => {
  assert.ok(!checks({ duration: 12, hook: { lines: ['x'] }, moments: [{ on: 0, off: 2 }, { on: 8, off: 12 }], joins: [{ at: 5, size: 'visible' }] }).includes('sfa-motion'));
  assert.ok(!checks({ duration: 12, hook: { lines: ['x'] }, moments: [{ on: 0, off: 2 }, { on: 8, off: 12 }], moves: [{ kind: 'push', from: 2, to: 8 }] }).includes('sfa-motion'));
  assert.ok(checks({ duration: 12, hook: { lines: ['x'] }, moments: [{ on: 0, off: 2 }, { on: 8, off: 12 }], joins: [{ at: 5, size: 'small' }] }).includes('sfa-motion'));
});

ok('long caption phrases warn on phrase looks only', () => {
  assert.ok(checks({ duration: 10, hook: { lines: ['x'] }, moments: [{ on: 0, off: 10 }], captions: { look: 'pop', phrases: ph(10, 5, 30) } }).includes('sfa-captions'));
  assert.ok(!checks({ duration: 10, hook: { lines: ['x'] }, moments: [{ on: 0, off: 10 }], captions: { look: 'stacked', phrases: ph(10, 5, 30) } }).includes('sfa-captions'));
  assert.ok(!checks({ duration: 10, hook: { lines: ['x'] }, moments: [{ on: 0, off: 10 }], captions: { look: 'pop', phrases: [...ph(19, 3, 15), ...ph(1, 4, 20)] } }).includes('sfa-captions'));   // 5 % over: fine
});

ok('over 90 s → sfa-length', () => assert.ok(checks({ duration: 95, hook: { lines: ['x'] }, moments: Array.from({ length: 24 }, (_, k) => ({ on: k * 4, off: k * 4 + 3 })) }).includes('sfa-length')));

ok('hook cue: title text + visual from a RUBRIC hook', () => {
  assert.deepEqual(hookCue('[SHOW: text "Ask at signup" over a signup form with one question] Most brands guess who you are.'), { titleText: 'Ask at signup', visual: 'a signup form with one question' });
  assert.deepEqual(hookCue('[SHOW: text “Stop discounting”] Discounts train customers.'), { titleText: 'Stop discounting', visual: null });
  assert.equal(hookCue('Most brands guess who you are.'), null);
  assert.equal(hookCue('Most brands [SHOW: x] guess.'), null);   // only a cue that opens the hook
});

console.log(`B7 SFA checks: ${n} passed`);
