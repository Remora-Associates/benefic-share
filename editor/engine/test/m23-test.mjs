// M23 finishing + legibility.   node engine/test/m23-test.mjs   (job _m15-gfx: its gfx.json, grade and project state restored at the end)
// Done-when: the tutorial's finishing recipe reproduced and measured (and the same in the 540p preview and the delivery-size export
// graph); no caption under 3:1 (a low-contrast caption look gets scrims and is measured again on the finished picture).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, run, readJSON } from '../lib/util.mjs';
import { finishSettings, finishActive, finishRgb, finishYuv, measureFinish, rgbFrames, finishNumbers, FINISH_PRESETS } from '../lib/finish.mjs';
import { letterContrast, relLum, contrast, scrimFor } from '../lib/legibility.mjs';
import { gradeApply } from '../lib/grade.mjs';
import { gfxBuild } from '../lib/gfx.mjs';
import { launch } from '../lib/cdp.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm23-test'); fs.mkdirSync(OUT, { recursive: true });
const J = '_m15-gfx', P = (...p) => path.join(ROOT, 'projects', J, ...p);

// ---------- 1. settings ----------
{
  const t = finishSettings({ finish: 'tutorial' });
  ok('the tutorial preset = grain + scan lines + glow + chromatic aberration + lens', ['grain', 'scanlines', 'glow', 'ca', 'lens'].every((k) => t[k] > 0) && !t.halation && !t.leak, JSON.stringify(t));
  const o = finishSettings({ finish: { preset: 'film', grain: 0.9, ca: 0.3 } });
  ok('a preset with overrides; none / missing = off; an unknown preset is refused', o.grain === 0.9 && o.ca === 0.3 && o.halation > 0 && !finishActive(finishSettings({})) && !finishActive(finishSettings({ finish: 'none' })) && (() => { try { finishSettings({ finish: 'nope' }); return false; } catch { return true; } })());
}

// ---------- 2. the same graph at 540p (grade preview) and 1080p (export), measured at one size ----------
const src = P('conform', 'cut.mp4');
const renderAt = async (W, H, fin, out) => {
  const dir = path.join(OUT, `g${W}`); fs.mkdirSync(dir, { recursive: true });
  const S = { f: [`[0:v]scale=${W}:${H}:flags=lanczos,format=rgb24[b0]`], inputs: ['-ss', '20', '-t', '4', '-i', src], cur: '[b0]', idx: 1 };
  await finishRgb(S, fin, W, H, 25, dir);
  S.f.push(`${S.cur}format=yuv420p${finishYuv(fin, W)}[v]`);
  const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...S.inputs, '-filter_complex', S.f.join(';'), '-map', '[v]', '-c:v', 'libx264', '-crf', '10', '-preset', 'veryfast', out], { cwd: dir });
  if (r.code) throw new Error(r.stderr);
  return out;
};
{
  const fin = finishSettings({ finish: 'tutorial' }), plain = { preset: 'none' };
  const a540 = await renderAt(540, 960, fin, path.join(OUT, 'fin540.mp4')), a1080 = await renderAt(1080, 1920, fin, path.join(OUT, 'fin1080.mp4'));
  const p540 = await renderAt(540, 960, plain, path.join(OUT, 'plain540.mp4'));
  const T = [0.5, 1.5, 2.5, 3.5];
  const m = await measureFinish(p540, a540, T);
  ok('the tutorial look is measurably there: fine detail up (grain), scan-line ripple up, red/blue edges offset (CA), edges move more than the centre (lens)',
    m.after.detail > m.before.detail * 1.3 && m.after.rowRipple > m.before.rowRipple * 2 && Math.abs(m.after.caShift) >= 1 && m.before.caShift === 0 && m.edgeVsCentre > 1.5, JSON.stringify(m));
  const n540 = (await rgbFrames(a540, T)).map(finishNumbers), n1080 = (await rgbFrames(a1080, T)).map(finishNumbers);   // the export graph seen at the same size
  const av = (arr, k) => arr.reduce((s, x) => s + x[k], 0) / arr.length;
  const rel = (k) => Math.abs(av(n540, k) - av(n1080, k)) / Math.max(1e-6, Math.abs(av(n540, k)));
  ok('preview (540p) and export (1080p) finish match at one size: detail, scan-line ripple, CA shift, brightness within 25 % / 1 px',
    rel('detail') < 0.25 && rel('rowRipple') < 0.25 && Math.abs(av(n540, 'caShift') - av(n1080, 'caShift')) <= 1 && Math.abs(av(n540, 'luma') - av(n1080, 'luma')) < 3,
    ['detail', 'rowRipple', 'caShift', 'luma'].map((k) => `${k} ${av(n540, k).toFixed(2)} vs ${av(n1080, k).toFixed(2)}`).join(' · '));
  const film = finishSettings({ finish: 'film' }), f540 = await renderAt(540, 960, film, path.join(OUT, 'film540.mp4'));
  const mf = await measureFinish(p540, f540, T);
  ok('film (grain + halation + light leak) lifts the picture and adds grain, no scan lines', mf.after.luma > mf.before.luma + 2 && mf.after.detail > mf.before.detail * 1.2 && mf.after.rowRipple < mf.before.rowRipple * 2, JSON.stringify(mf.after));
  ok('every preset renders', (await Promise.all(Object.keys(FINISH_PRESETS).filter((k) => k !== 'none').map(async (k) => { try { await renderAt(540, 960, finishSettings({ finish: k }), path.join(OUT, `p-${k}.mp4`)); return true; } catch (e) { console.log(k, e.message.slice(0, 200)); return false; } }))).every(Boolean));
}

// ---------- 3. contrast maths ----------
{
  const W = 200, H = 80, mk = (bg) => Buffer.alloc(W * H * 3, bg);
  const png = (stroke) => { const d = new Uint8Array(W * H * 4); for (let y = 20; y < 60; y++) for (let x = 40; x < 160; x++) { const i = (y * W + x) * 4, inner = y >= 30 && y < 50 && x >= 50 && x < 150; if (inner) { d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255; } else if (stroke) { d[i + 3] = 255; } } return { w: W, h: H, ch: 4, data: d }; };
  const bright = letterContrast(png(false), mk(235), { x: 0, y: 0, w: W, h: H }, [255, 255, 255], 40), dark = letterContrast(png(false), mk(20), { x: 0, y: 0, w: W, h: H }, [255, 255, 255], 40), stroked = letterContrast(png(true), mk(235), { x: 0, y: 0, w: W, h: H }, [255, 255, 255], 40);
  ok('white letters: on a bright picture ~1:1, on a dark one high, with a black outline high even on bright', bright.ratio < 1.3 && dark.ratio > 10 && stroked.ratio > 10, `${bright.ratio} / ${dark.ratio} / ${stroked.ratio}`);
  const a = scrimFor(bright, [14, 15, 18]);
  const Lafter = relLum(235, 235, 235) * (1 - a) + relLum(14, 15, 18) * a;
  ok('the solved scrim brings it to at least 4.5:1', contrast(relLum(255, 255, 255), Lafter) >= 4.5, `scrim ${a} → ${contrast(relLum(255, 255, 255), Lafter).toFixed(2)}:1`);
}

// ---------- 4. SFX by meaning ----------
{
  const S = await readJSON(path.join(ROOT, 'presets', 'default', 'sound.json'));
  const kw = S.sfx.keywords.map((k) => ({ ...k, re: new RegExp(k.match, 'i') }));
  const pick = (text, kind) => kw.find((x) => (!x.kinds || x.kinds.includes('*') || x.kinds.includes(kind)) && x.re.test(text))?.role || null;
  const cases = [['I got a notification', 'tag', 'notify'], ['why does this keep happening?', 'hero_word', 'question'], ['every minute counts', 'list', 'tick'], ['crystal clear glass', 'tag', 'glass'], ['my heart was racing, I was nervous', 'tag', 'heartbeat'],
    ['turn the page', 'tag', 'page'], ['sign the contract', 'tag', 'paper'], ['instant energy boost', 'hero_word', 'zap'], ['that was so funny', 'tag', 'funny'], ['ring the bell', 'tag', 'bell'], ['during the call', 'tag', null], ['the platform grew', 'tag', null], ['$40k revenue', 'stat', 'money']];
  const bad = cases.filter(([t, k, want]) => pick(t, k) !== want);
  ok(`SFX picked by meaning (${cases.length} lines: notify, question, clock tick, glass, heartbeat, page, paper, zap, funny, bell, money; "during"/"platform" don't fire)`, !bad.length, bad.map(([t, k, w]) => `"${t}" → ${pick(t, k)} (want ${w})`).join('; '));
}

// ---------- 5. on the real job: the grade with the tutorial finish; captions legibility; stacked captions ----------
const backup = path.join(OUT, 'backup'); await fsp.rm(backup, { recursive: true, force: true }); fs.mkdirSync(backup, { recursive: true });
const keep = ['gfx/gfx.json', 'grade/grade.json', 'project.json', 'conform/cut-graded.mp4', 'grade/grade.applied.json', 'grade-report.md', 'gfx/render.json'];
for (const f of keep) if (fs.existsSync(P(f))) { fs.mkdirSync(path.dirname(path.join(backup, f)), { recursive: true }); fs.copyFileSync(P(f), path.join(backup, f)); }
try {
  // 5a. grade + finish: measured in the report
  const hadGrade = fs.existsSync(P('grade')); fs.mkdirSync(P('grade'), { recursive: true });
  const g0 = (await readJSON(P('grade', 'grade.json'))) || {};
  fs.writeFileSync(P('grade', 'grade.json'), JSON.stringify({ ...g0, finish: 'tutorial' }, null, 2));
  const gr = await gradeApply(J, { noComposite: true });
  const fm = gr.finishMeasured, rep = fs.readFileSync(P('grade-report.md'), 'utf8');
  ok('benefic grade with "finish": "tutorial" renders the preview with the finish and measures it (grain, scan lines, CA, lens) in grade-report.md',
    fm && fm.after.detail > fm.before.detail * 1.2 && fm.after.rowRipple > fm.before.rowRipple * 1.5 && Math.abs(fm.after.caShift) >= 1 && fm.edgeVsCentre > 1.3 && /Finish \*\*tutorial/.test(rep), JSON.stringify(fm));
  // put the old graded picture back before the graphics builds (they composite on it)
  for (const f of ['conform/cut-graded.mp4', 'grade/grade.json', 'grade/grade.applied.json', 'grade-report.md']) { if (fs.existsSync(path.join(backup, f))) fs.copyFileSync(path.join(backup, f), P(f)); else fs.rmSync(P(f), { force: true }); }

  // 5b. a hard-to-read caption look (grey letters, no outline, no shadow): scrims appear, nothing under 3:1 on the finished picture
  const saved = JSON.parse(fs.readFileSync(path.join(backup, 'gfx/gfx.json'), 'utf8'));
  fs.writeFileSync(P('gfx', 'gfx.json'), JSON.stringify({ ...saved, captions: { ...(saved.captions || {}), look: 'clean', color: 'muted', stroke: 0, shadow: 0, box: 'none' } }, null, 2));
  { const rj = P('gfx', 'render.json'), st0 = fs.existsSync(rj) ? JSON.parse(fs.readFileSync(rj, 'utf8')) : null; if (st0) { delete st0.scrims; fs.writeFileSync(rj, JSON.stringify(st0)); } }   // no remembered scrims: measure from scratch
  const r1 = await gfxBuild(J, {});
  const L = r1.legibility;
  ok('low-contrast captions: measured on the finished picture, scrims added where needed, then none under 3:1', r1.pass && L && L.firstMin < 3.5 && L.scrims > 0 && L.under === 0 && L.min >= 3, L ? `first min ${L.firstMin}:1 → min ${L.min}:1, median ${L.median}:1, ${L.scrims} scrim(s) over ${L.measured} phrases` : r1.errors.map((e) => e.msg).join('; '));
  const r2 = await gfxBuild(J, {});
  ok('a rebuild remembers the scrims (captions not re-rendered, same result)', r2.reused.includes('captions') && r2.legibility?.under === 0 && r2.legibility.scrims === L.scrims, `${r2.reused.includes('captions') ? 'reused' : 're-rendered'}, ${r2.legibility?.scrims} scrim(s)`);
  const spec1 = await readJSON(P('gfx', 'spec.json'));
  const scrimP = spec1.captions.phrases.find((p) => p.scrim);
  // a still of a scrimmed phrase over the real frame, to look at
  if (scrimP) { const t = ((scrimP.s + scrimP.e) / 2).toFixed(2); await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', t, '-i', P('conform', 'cut-gfx.mp4'), '-frames:v', '1', path.join(OUT, 'scrim.jpg')]); }

  // 5c. stacked captions: small line + big line ~2.7x, revealed 0.5 s later, the key word in the serif
  fs.writeFileSync(P('gfx', 'gfx.json'), JSON.stringify({ ...saved, captions: { ...(saved.captions || {}), look: 'stacked' } }, null, 2));
  const r3 = await gfxBuild(J, {});
  const spec3 = await readJSON(P('gfx', 'spec.json'));
  const st = spec3.captions.phrases.find((p) => p.y != null && p.words.length >= 3 && p.big > 0 && p.words[p.big].s < p.s + 0.45);
  ok('stacked build passes; phrases carry the big-line split', r3.pass && spec3.captions.look === 'stacked' && spec3.captions.phrases.every((p) => p.big != null), r3.errors.map((e) => e.msg).join('; ').slice(0, 200));
  const browser = await launch({ width: spec3.W, height: spec3.H, profile: 'gfx' });
  try {
    const pg = await browser.newPage(); await pg.size(spec3.W, spec3.H); await pg.transparent();
    await pg.goto(pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href, '!!window.MG && !!document.getElementById("stage")');
    await pg.eval(`MG.load(${JSON.stringify({ ...spec3, graphics: [], fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base: pathToFileURL(P()).href + '/' })}, { mode: 'captions' })`);
    const probe = async (t) => { await pg.eval(`MG.seek(${t})`); return pg.eval(`(() => { const s = document.querySelector('.st-small'), b = document.querySelector('.st-big'); if (!s || !b) return null; const op = (el) => Math.max(...[...el.querySelectorAll('.cw')].map((x) => +getComputedStyle(x).opacity)); const e = b.querySelector('.emph'); return { small: parseFloat(getComputedStyle(s).fontSize), big: parseFloat(getComputedStyle(b).fontSize), bigW: b.offsetWidth, smallOp: op(s), bigOp: op(b), emphFont: e ? getComputedStyle(e).fontFamily : null }; })()`); };
    const early = await probe(st.s + 0.2), late = await probe(Math.min(st.e - 0.02, Math.max(st.s + 0.75, st.words[st.big].s + 0.3)));
    ok('stacked: big line ~2.7x the small one (or fitted to the width), shown 0.5 s after the small line', early && late && early.smallOp > 0.9 && early.bigOp === 0 && late.bigOp > 0.9 && (Math.abs(late.big / late.small - 2.69) < 0.15 || late.bigW <= spec3.captions.maxW + 1),
      `"${st.words.map((w) => w.text).join(' ')}": small ${late?.small}px, big ${late?.big}px (×${(late?.big / late?.small).toFixed(2)}), at +0.2 s small ${early?.smallOp} / big ${early?.bigOp}, later big ${late?.bigOp}`);
    const em = spec3.captions.phrases.find((p) => p.y != null && p.big != null && p.words.slice(p.big).some((w) => w.emph));
    if (em) { const r = await probe(Math.min(em.e - 0.02, Math.max(em.s + 0.75, em.words[em.big].s + 0.3))); ok('stacked: the key word in the big line uses the serif emphasis font', /serif/i.test(r?.emphFont || ''), r?.emphFont); }
    await pg.eval(`MG.seek(${Math.min(st.e - 0.02, st.s + 0.9)})`); await fsp.writeFile(path.join(OUT, 'stacked.png'), await pg.png());
    pg.close();
  } finally { browser.close(); }
} finally {
  for (const f of keep) if (fs.existsSync(path.join(backup, f))) fs.copyFileSync(path.join(backup, f), P(f));
  if (!fs.existsSync(path.join(backup, 'grade'))) fs.rmSync(P('grade'), { recursive: true, force: true });   // the job had no grade folder
  console.log('restoring the job\'s graphics…');
  const rr = await gfxBuild(J, {}).catch((e) => ({ pass: false, errors: [{ msg: e.message }] }));
  console.log('restored + rebuilt', rr.pass);
}
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} passed`);
process.exit(n === results.length ? 0 : 1);
