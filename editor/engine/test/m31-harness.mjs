// M31 shared style harness: one style, end to end, on a throwaway copy of your own footage.
//   import { runStyle } from './m31-harness.mjs'
//   const r = await runStyle({ style: 'logo-spotlight', name: 'logo', beats: [...], ok })
// Steps: copy the source job (9:16 _m15-gfx, 16:9 _m24-16x9; outputs copied, never hard-linked) to _test-m31-<name> →
// benefic preset <copy> <style> → write plan/beatmap.json (your beats on the real words) → benefic plan --no-stills →
// approve → benefic moves --suggest --replace (the style's camera rules) → benefic gfx (check-page + seek order) →
// benefic audit --style-gates (the style's own gates from its audit.json) → copy the sheet to .cache/tmp/m31/<name>-sheet.jpg.
// The source job is never written (sha-guarded). M31_KEEP=1 keeps the copy. Never run two harness tests on the same name.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
export const OUT = path.join(ROOT, '.cache', 'tmp', 'm31');
export const cli = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
export const SOURCES = { '9:16': '_m15-gfx', '16:9': '_m24-16x9' };

export function copyJob(src, T) {
  const S = path.join(ROOT, 'projects', src), TD = path.join(ROOT, 'projects', T);
  fs.rmSync(TD, { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r) || r === 'analysis/matte/reel.mkv';   // inputs only, never outputs
  const walk = (from, to, rel = '') => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue; if (r === 'gfx/spec.json') continue; /* the source's graphics: the camera rules (moves --suggest) would keep out of its old full-screen windows */ const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b); } };
  walk(S, TD);
  const pjf = path.join(TD, 'project.json'), pj = JSON.parse(fs.readFileSync(pjf, 'utf8')); pj.job = T; fs.writeFileSync(pjf, JSON.stringify(pj, null, 2));
  return TD;
}

/** Words of the source job's cut, for writing fixture beats: [{i, text, start, end}] (i = the beat-map word number). */
export function sourceWords(fmt = '9:16') {
  const f = path.join(ROOT, 'projects', SOURCES[fmt], 'conform', 'words.json');
  return (JSON.parse(fs.readFileSync(f, 'utf8')).words || []).map((w, i) => ({ i, text: w.text, start: w.start, end: w.end }));
}

/**
 * @param o.style   preset name    @param o.name  short unique test name (job = _test-m31-<name>)
 * @param o.beats   beat-map beats (word numbers of the source cut)   @param o.fmt '9:16' | '16:9'
 * @param o.gfx     optional object merged into gfx/gfx.json before the build (e.g. chapters titles)
 * @param o.cutPlan optional (plan) => void edit of plan/cut-plan.json, then a re-cut + re-plan (e.g. holds)
 * @param o.prep    optional (TD) => void, run on the copy before the beat map is written (e.g. stand-in pictures in assets/)
 * @param o.ok      the test's ok(name, pass, detail)
 * @returns {{ T, TD, spec, audit, gfxOut, sheet }}
 */
export async function runStyle({ style, name, beats, fmt = '9:16', gfx = null, cutPlan = null, prep = null, moves = true, ok }) {
  fs.mkdirSync(OUT, { recursive: true });
  const src = SOURCES[fmt], SD = path.join(ROOT, 'projects', src), T = `_test-m31-${name}`;
  const guard = ['conform/cut.mp4', 'timeline.json', 'plan/beatmap.json', 'project.json', 'gfx/gfx.json'].map((f) => [f, sha(path.join(SD, f))]);
  const TD = copyJob(src, T);
  // 16:9 (_m24-16x9): its gfx.json holds the M24 fixture's own B01-B03 templates (hf-* blocks) that would land on your beats and its
  // captions switched off (the style's design.json decides), and its
  // old sheet would be copied as yours if the build fails: both are cleared on the copy (builder D, M31)
  if (fmt === '16:9') { const gf = path.join(TD, 'gfx', 'gfx.json'); try { const g0 = JSON.parse(fs.readFileSync(gf, 'utf8')); g0.graphics = {}; delete g0.captions; fs.writeFileSync(gf, JSON.stringify(g0, null, 2)); } catch { /* none */ } }
  fs.rmSync(path.join(TD, 'gfx', 'sheet.jpg'), { force: true });   // never report the source job's old sheet as this run's
  const J = (f) => { try { return JSON.parse(fs.readFileSync(path.join(TD, f), 'utf8')); } catch { return null; } };
  const W = (f, j) => fs.writeFileSync(path.join(TD, f), JSON.stringify(j, null, 2));
  const res = { T, TD };
  try {
    const p = await cli(['preset', T, style]);
    ok(`${style}: the job takes the style`, p.code === 0, p.code ? p.o.slice(-300) : '');
    if (prep) await prep(TD);
    if (cutPlan) {
      const cp = J('plan/cut-plan.json'); cutPlan(cp); W('plan/cut-plan.json', cp);
      const c = await cli(['cut', T]);
      ok(`${style}: the re-cut runs`, c.code === 0, c.code ? c.o.slice(-300) : '');
      await cli(['approve', T, 'cut']);
      await cli(['audio', T]);
    }
    const bm = J('plan/beatmap.json') || { format: fmt, created: new Date().toISOString() };
    W('plan/beatmap.json', { ...bm, format: fmt, beats, rebased: undefined });
    if (gfx) { const g0 = J('gfx/gfx.json') || {}; W('gfx/gfx.json', { ...g0, ...gfx }); }   // also before the plan: the plan reads gfx.json captions (the source job's own look would override the style's)
    const pl = await cli(['plan', T, '--no-stills']);
    ok(`${style}: its beat map validates against the style's ceilings`, pl.code === 0, pl.o.split('\n').filter((x) => /FAIL|ERROR|✖/.test(x)).slice(0, 5).join(' | ') || (pl.code ? pl.o.slice(-300) : ''));
    await cli(['approve', T, 'beatmap']);
    if (gfx) { const g0 = J('gfx/gfx.json') || {}; W('gfx/gfx.json', { ...g0, ...gfx }); }
    if (moves) { const mv = await cli(['moves', T, '--suggest', '--replace']); res.movesOut = mv.o; }
    const g = await cli(['gfx', T]);
    res.gfxOut = g.o;
    ok(`${style}: the graphics build passes (check-page + seek order)`, g.code === 0 && !/^FAIL/m.test(g.o), g.o.split('\n').filter((x) => /FAIL|✖/.test(x)).slice(0, 5).join(' | '));
    res.spec = J('gfx/spec.json');
    const a = await cli(['audit', T, '--style-gates', '--json']);
    try { res.audit = JSON.parse(a.o.slice(a.o.indexOf('{'))); } catch { res.audit = null; }
    const errs = res.audit?.errors || [];
    ok(`${style}: benefic audit passes with the style's own gates`, a.code === 0 && res.audit?.pass === true && res.audit?.gates, `${res.audit?.gates ? `joins ${res.audit.gates.joinsHidden}/${res.audit.gates.joinsToHide} · ${res.audit.gates.faceChecked} boxes · ${res.audit.gates.coverage || 'no captions'}` : 'gates did not run'}${errs.length ? ` · ${errs.slice(0, 3).map((e) => `${e.check}: ${e.msg}`).join(' | ')}` : ''}`);
    const sheet = path.join(TD, 'gfx', 'sheet.jpg');
    res.sheet = path.join(OUT, `${name}-sheet.jpg`);
    if (fs.existsSync(sheet)) fs.copyFileSync(sheet, res.sheet);
    else {   // the graphics build made no sheet: 20 evenly spaced frames of this run's composite
      const comp = path.join(TD, 'conform', 'cut-gfx.mp4');
      if (fs.existsSync(comp)) {
        const { spawnSync } = await import('node:child_process');
        const tl = J('timeline.json'), [n, d] = String(tl?.fps || '25').split('/').map(Number), dur = tl ? tl.frames / (n / (d || 1)) : 100;
        spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', comp, '-vf', `fps=${(20 / dur).toFixed(4)},scale=${fmt === '16:9' ? '384:-2' : '216:-2'},tile=5x4`, '-frames:v', '1', res.sheet]);
      }
      if (!fs.existsSync(res.sheet)) res.sheet = null;
    }
  } catch (e) { ok(`${style}: no crash`, false, e.stack); }
  finally {
    const moved = guard.filter(([f, h]) => sha(path.join(SD, f)) !== h).map(([f]) => f);
    ok(`${style}: the source job ${src} is untouched`, !moved.length, moved.join(', '));
    if (!process.env.M31_KEEP) fs.rmSync(TD, { recursive: true, force: true });
  }
  return res;
}
