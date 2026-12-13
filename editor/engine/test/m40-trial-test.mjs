// M40 trial reels:   node engine/test/m40-trial-test.mjs
//   a COPY of _m15-gfx (projects/_test-m40) → refuses before the cut is approved, refuses a wrong count / a 16:9 style /
//   a repeat; then 3 versions: own style each, cut + audio approved from the parent (copied, never linked), media linked,
//   later-stage files left out, next step past the cut; trial status: 0 → 3 exported (planted) → trial-report.md PASS;
//   two look-alike styles get a CHECK; the Films grouping info on parent and versions; the fixture untouched.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), J = '_test-m40', JD = path.join(ROOT, 'projects', J);
const kids = [1, 2, 3].map((k) => `${J}-t${k}`), KD = kids.map((k) => path.join(ROOT, 'projects', k));
const guard = sha(path.join(SRC, 'project.json')) + sha(path.join(SRC, 'edit.json'));
const clean = () => { for (const d of [JD, ...KD]) fs.rmSync(d, { recursive: true, force: true }); };
clean();
// the copy: media/analysis hard-linked like the M25 test, outputs copied
const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);
const walk = (from, to, rel = '') => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (!rel && ['qa', 'exports'].includes(e.name)) continue; const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b); } };
walk(SRC, JD);
const pj = JSON.parse(fs.readFileSync(path.join(JD, 'project.json'), 'utf8')); pj.job = J; delete pj.trial; pj.stages.cut.status = 'done'; for (const k of ['beatmap', 'color', 'sound']) pj.stages[k].status = 'done'; fs.writeFileSync(path.join(JD, 'project.json'), JSON.stringify(pj, null, 2));

try {
  const T = await import('../lib/trial.mjs');
  const { editStatus } = await import('../lib/edit.mjs');
  const refuse = async (fn, re) => { try { await fn(); return false; } catch (e) { return re.test(e.message) ? true : e.message; } };
  ok('refuses before the cut is approved', await refuse(() => T.makeTrial(J, 'glow-stack,old-books-new-inbox,motus:night-class'), /not approved/));
  pj.stages.cut.status = 'approved'; fs.writeFileSync(path.join(JD, 'project.json'), JSON.stringify(pj, null, 2));
  ok('refuses two styles', await refuse(() => T.makeTrial(J, 'glow-stack,soft-ugc'), /exactly 3/));
  ok('refuses a 16:9 style on a 9:16 cut', await refuse(() => T.makeTrial(J, 'glow-stack,soft-ugc,minimal-youtube'), /16:9 style/));
  ok('refuses the same style twice', await refuse(() => T.makeTrial(J, 'glow-stack,glow-stack,soft-ugc'), /must differ/));

  const r = await T.makeTrial(J, 'glow-stack,old-books-new-inbox,motus:night-class');
  ok('three versions made', r.versions.length === 3 && kids.every((k) => fs.existsSync(path.join(ROOT, 'projects', k, 'project.json'))), r.versions.map((v) => v.job).join(', '));
  ok('no look-alike warning for three different looks', r.warnings.length === 0, r.warnings.join(' | '));
  const E = kids.map((k) => JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', k, 'edit.json'), 'utf8')));
  ok('each version has its own style (preset or motus engine)', E[0].preset === 'glow-stack' && E[1].preset === 'old-books-new-inbox' && E[2].preset == null && E[2].engines[0] === 'motus:night-class');
  ok('cut and audio gates dropped in the versions', E.every((e) => !e.gates.includes('cut') && !e.gates.includes('audio')), E[0].gates.join(','));
  const P = kids.map((k) => JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', k, 'project.json'), 'utf8')));
  ok('versions: cut + audio approved, beat map onward to do, parent recorded', P.every((p, i) => p.stages.cut.status === 'approved' && p.stages.audio.status === 'approved' && p.stages.beatmap.status === 'todo' && p.stages.export.status === 'todo' && p.parent.job === J && p.parent.trial === i + 1));
  const cut = path.join(KD[0], 'conform', 'cut.mp4');
  ok('the cut is a copy (a re-render in one version never writes into another)', fs.existsSync(cut) && fs.statSync(cut).nlink === 1 && sha(cut) === sha(path.join(JD, 'conform', 'cut.mp4')), `nlink ${fs.existsSync(cut) ? fs.statSync(cut).nlink : '-'}`);
  ok('the polished voice came too', fs.existsSync(path.join(KD[1], 'conform', 'cut-polished.mp4')) || !fs.existsSync(path.join(JD, 'conform', 'cut-polished.mp4')));
  ok('later-stage renders are left out (each style makes its own)', !['cut-gfx.mp4', 'cut-graded.mp4', 'cut-mix.mp4'].some((f) => fs.existsSync(path.join(KD[0], 'conform', f))) && !fs.existsSync(path.join(KD[0], 'gfx')) && !fs.existsSync(path.join(KD[0], 'plan', 'beatmap.json')));
  const prox = fs.readdirSync(path.join(KD[0], 'proxies'))[0];
  ok('media is hard-linked, not copied', prox && fs.statSync(path.join(KD[0], 'proxies', prox)).nlink >= 2, prox);
  ok('the cut plan is there', fs.existsSync(path.join(KD[2], 'plan', 'cut-plan.json')));
  const st = await editStatus(kids[0]);
  ok('the next step is past the cut and audio (applying the style first)', st.next && !/^(cut|audio|intake|transcribe)/.test(st.next.id) && st.steps.filter((x) => /^(cut|audio)/.test(x.stage)).every((x) => x.done), `${st.next?.id} (${st.next?.stage})`);
  ok('a second trial without --force refuses', await refuse(() => T.makeTrial(J, 'glow-stack,old-books-new-inbox,motus:night-class'), /already exists/));
  ok('a trial version cannot make its own trial', await refuse(() => T.makeTrial(kids[0], 'a,b,c'), /itself a trial version/));

  let s = await T.trialStatus(J);
  ok('status: nothing exported yet', s.exported === 0 && !s.report && s.versions.every((v) => v.next), s.versions.map((v) => v.next).join(' | '));
  // plant the three exports (an export is the stage's job; this checks the grouping and the report)
  for (const k of kids) {
    const ex = path.join(ROOT, 'projects', k, 'exports'); fs.mkdirSync(ex, { recursive: true });
    fs.copyFileSync(path.join(JD, 'conform', 'cut.mp4'), path.join(ex, `${k}-shorts.mp4`)); fs.copyFileSync(path.join(JD, 'conform', 'cut.mp4'), path.join(ex, `${k}-shorts-social.mp4`));
    fs.writeFileSync(path.join(ex, `${k}-caption.txt`), 'caption');
    fs.writeFileSync(path.join(ROOT, 'projects', k, 'export-report.md'), `# Export: ${k}\n\n**${k.endsWith('t3') ? 'NEEDS A LOOK' : 'PASS'}** · shorts\n\nSocial copy: **PASS** · x\n`);
  }
  s = await T.trialStatus(J);
  ok('status: 3 exported, one needs a look → NEEDS A LOOK', s.exported === 3 && !s.pass && fs.existsSync(s.report), `${s.exported} ${s.pass}`);
  fs.writeFileSync(path.join(KD[2], 'export-report.md'), `# Export\n\n**PASS** · shorts\n\nSocial copy: **PASS** · x\n`);
  s = await T.trialStatus(J);
  const rep = fs.readFileSync(s.report, 'utf8');
  ok('all three PASS with their social copies → trial-report.md PASS', s.pass && /\*\*PASS\*\*/.test(rep) && (rep.match(/-social\.mp4/g) || []).length === 3, path.relative(ROOT, s.report));
  ok('the report text says one line per version with its style', /t1 \| glow-stack/.test(rep) && /t3 \| motus:night-class/.test(rep));
  const ip = await T.trialInfo(J, JSON.parse(fs.readFileSync(path.join(JD, 'project.json'), 'utf8')));
  const ic = await T.trialInfo(kids[1], P[1]);
  ok('Films grouping: the parent lists its versions, exported; a version points at its parent', ip?.versions?.length === 3 && ip.versions.every((v) => v.exported) && ic?.of === J && ic.k === 2 && ic.style === 'old-books-new-inbox');
  const r2 = await T.makeTrial(J, 'line-by-line,flip-cards,soft-ugc', { force: true });
  ok('two look-alike styles get a CHECK (--force remakes)', r2.warnings.length === 1 && /line-by-line and flip-cards/.test(r2.warnings[0]), r2.warnings.join(' | '));
  ok('--force started the versions again (old exports gone)', !fs.existsSync(path.join(KD[0], 'exports')));
} finally {
  if (!process.env.M40_KEEP) clean();
}
ok('the fixture job is untouched', sha(path.join(SRC, 'project.json')) + sha(path.join(SRC, 'edit.json')) === guard);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
