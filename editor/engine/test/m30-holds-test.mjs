// M30 piece 9: held pauses (cut plan "holds") + the typed chapter card.   node engine/test/m30-holds-test.mjs
// On a throwaway copy of _m15-gfx (outputs copied, never linked): the real 1.94 s pause after word #2524 ("files.") is held
// at 1.7 s with a label; the re-cut keeps it (measured on the cut's words), verify still passes, and the graphics build puts a
// chapter card exactly on the pause (typed title, no captions over it), passing check-page + seek order.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const cli = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
const T = '_test-m30h', TD = path.join(ROOT, 'projects', T), OUT = path.join(ROOT, '.cache', 'tmp', 'm30-holds'); fs.mkdirSync(OUT, { recursive: true });
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const SRC = path.join(ROOT, 'projects', '_m15-gfx');
const guard = [path.join(SRC, 'conform', 'cut.mp4'), path.join(SRC, 'timeline.json'), path.join(SRC, 'plan', 'cut-plan.json'), path.join(SRC, 'project.json')].map((f) => [f, sha(f)]);
const J = (f) => JSON.parse(fs.readFileSync(path.join(TD, f), 'utf8'));

function copyJob() {
  fs.rmSync(TD, { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);   // never link outputs
  const walk = (from, to, rel = '') => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue; const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b); } };
  walk(SRC, TD);
  const pj = J('project.json'); pj.job = T; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
}

try {
  copyJob();
  const before = J('conform/words.json').words;
  const kb = before.findIndex((w) => w.src === 2524);
  const gapBefore = kb >= 0 ? before[kb + 1].start - before[kb].end : null;
  const plan = J('plan/cut-plan.json');
  plan.segments[21].holds = [[2524, 1.7, 'The part most brands skip']];   // natural 1.94 s: within 0.3 s of the hold, kept whole (no jump cut)
  plan.segments[2].holds = [[406, 1.7]];                                  // natural 4.44 s: cut to 1.7 s; no label = no card
  const k406 = before.findIndex((w) => w.src === 406), gap406Before = k406 >= 0 ? before[k406 + 1].start - before[k406].end : null;
  fs.writeFileSync(path.join(TD, 'plan', 'cut-plan.json'), JSON.stringify(plan, null, 2));
  // a bad hold is refused with a reason
  const bad = JSON.parse(JSON.stringify(plan)); bad.segments[21].holds = [[2529, 1.7, 'x']];
  fs.writeFileSync(path.join(OUT, 'bad-plan.json'), JSON.stringify(bad));
  const c = await cli(['cut', T]);
  ok('the re-cut with a hold runs', c.code === 0, c.o.split('\n').filter((x) => /FAIL|hold|verify/i.test(x)).slice(0, 4).join(' | '));
  const tl = J('timeline.json'), words = J('conform/words.json').words;
  const k = words.findIndex((w) => w.src === 2524), gap = words[k + 1].start - words[k].end;
  const k2 = words.findIndex((w) => w.src === 406), gap2 = words[k2 + 1].start - words[k2].end;
  ok('a long pause (4.44 s) is cut to the hold (1.7 s)', Math.abs(gap2 - 1.7) < 0.1 && gap406Before < 0.8, `before ${gap406Before?.toFixed(2)} s → now ${gap2.toFixed(2)} s`);
  ok('a pause just over the hold (1.94 s) is kept whole: no jump cut for a 0.24 s trim', Math.abs(gap - 1.94) < 0.06 && gapBefore < 0.8, `before ${gapBefore?.toFixed(2)} s → now ${gap.toFixed(2)} s`);
  const lab = (tl.holds || []).find((x) => x.label);
  ok('timeline.json lists both holds on the cut clock (one with a label)', tl.holds?.length === 2 && lab?.label === 'The part most brands skip' && Math.abs(lab.t0 - words[k].end) < 0.01, JSON.stringify(tl.holds));
  ok('verify still passes (no word lost or repeated)', /verify[^\n]*PASS|PASS[^\n]*verify/i.test(c.o) || !/verify[^\n]*FAIL/i.test(c.o), (c.o.match(/verify[^\n]*/i) || [''])[0]);
  const others = words.filter((w, i) => i !== k && i !== k2 && words[i + 1] && words[i + 1].src === w.src + 1 && words[i + 1].clip === w.clip).map((w, i0) => { const i = words.indexOf(w); return words[i + 1].start - w.end; });
  ok('every other pause inside a kept stretch is still trimmed (≤ maxPause + air)', others.every((g) => g <= 0.75), `max ${Math.max(...others).toFixed(2)} s`);
  // the beat map follows the new cut, then the graphics build adds the chapter card
  const pl = await cli(['plan', T]);
  ok('the beat map re-bases onto the new cut', pl.code === 0, pl.code ? pl.o.slice(-400) : '');
  await cli(['approve', T, 'beatmap']);   // re-planning needs the beat map approved again (the gate)
  const g = await cli(['gfx', T]);
  const spec = J('gfx/spec.json'), ch = spec.graphics.find((x) => x.id === 'CH1');
  ok('the graphics build passes with the chapter card (check-page + seek order)', g.code === 0 && /PASS/.test(g.o), g.o.split('\n').filter((x) => /FAIL|CH1/.test(x)).slice(0, 4).join(' | '));
  ok('the card sits exactly on the held pause', ch && Math.abs(ch.on - lab.t0) < 0.05 && Math.abs(ch.off - lab.t1) < 0.05 && ch.template === 'chapter' && !spec.graphics.some((x) => x.id === 'CH2'), ch ? `${ch.on}–${ch.off} vs ${lab.t0}–${lab.t1}` : 'no CH1');
  ok('the card wins its pause: no other graphic overlaps it (the moved CTA ends before or starts after)', !!ch && !spec.graphics.some((x) => x.id !== 'CH1' && x.on < ch.off - 0.01 && x.off > ch.on + 0.01), spec.graphics.filter((x) => x.trimmedBy).map((x) => `${x.id} ${x.on}-${x.off}`).join(', '));
  const caps = spec.captions?.phrases || [];
  ok('no caption is shown over the card', !!ch && !caps.some((p) => p.y != null && p.s < ch.off - 0.05 && p.e > ch.on + 0.05));
  // look at it: the frame when the title has finished typing, from the composite
  const comp = path.join(TD, 'conform', 'cut-gfx.mp4');
  const tA = ch.on + 0.3, tB = Math.min(ch.off - 0.1, ch.on + 0.18 + ch.title.length / 22 + 0.1);
  for (const [n, t] of [['typing', tA], ['typed', tB]]) spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', comp, '-frames:v', '1', '-vf', 'scale=360:-2', path.join(OUT, `chapter-${n}.png`)]);
  ok('frames of the card written to look at', fs.existsSync(path.join(OUT, 'chapter-typed.png')), path.join(OUT, 'chapter-typed.png'));
  // refused: a hold on the segment's last word
  fs.writeFileSync(path.join(TD, 'plan', 'cut-plan.json'), JSON.stringify(bad, null, 2));
  const b = await cli(['cut', T, '--dry']);
  ok('a hold whose next word is not kept is refused with the reason', b.code !== 0 && /hold after word #2529/.test(b.o), b.o.split('\n').find((x) => /hold/.test(x)) || b.o.slice(-200));
} catch (e) { ok('no crash', false, e.stack); }
finally {
  if (!process.env.M30_KEEP) fs.rmSync(TD, { recursive: true, force: true });
  ok('the _m15-gfx fixture is untouched', guard.every(([f, h]) => sha(f) === h));
  const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`); process.exitCode = pass === results.length ? 0 : 1;
}
