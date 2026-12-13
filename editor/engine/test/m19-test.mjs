// M19 matte & transitions.   node engine/test/m19-test.mjs   (Studio running; jobs: _m15-gfx, _test-reframe, _m15-cut, _test-long-c07)
// Done-when: words behind the head pass a visual check; transitions measured in QA.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, FFMPEG, PATHS, run, readJSON } from '../lib/util.mjs';
import { gfxBuild } from '../lib/gfx.mjs';
import { cutApply } from '../lib/cut.mjs';
import { qaRun } from '../lib/qa.mjs';
import { matteFrame } from '../lib/matte.mjs';
import { TRANSITIONS, easeFn } from '../lib/transitions.mjs';
import { launch } from '../lib/cdp.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm19-test'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const pj = (job, ...p) => path.join(ROOT, 'projects', job, ...p);
const gray = async (file, frame, W, H, byTime = null) => {   // one frame as gray bytes (by index, passthrough: see M18)
  const ch = []; let tot = 0;
  const args = byTime != null ? ['-ss', byTime.toFixed(4), '-i', file, '-frames:v', '1'] : ['-i', file, '-vf', `select=eq(n\\,${frame})`, '-fps_mode', 'passthrough', '-frames:v', '1'];
  if (byTime != null) args.push('-vf', 'null');
  await run(FFMPEG, ['-v', 'error', '-nostdin', ...args, '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-f', 'rawvideo', '-'], { stdoutStream: (d) => { ch.push(d); tot += d.length; } });
  return Buffer.concat(ch, tot);
};
const frameAt = async (file, k, W, H) => gray(file, k, W, H);

// ---------- 1. words behind the speaker + background, on _m15-gfx (9:16, the user's own take) ----------
const GJ = '_m15-gfx', gj = pj(GJ, 'gfx', 'gfx.json'), savedG = fs.readFileSync(gj, 'utf8');
try {
  const cfg = JSON.parse(savedG), sp0 = await readJSON(pj(GJ, 'gfx', 'spec.json')), b5 = sp0.graphics.find((g) => g.id === 'B05');
  cfg.graphics.B01 = { template: 'word', behind: true }; cfg.background = [{ from: b5.on, to: b5.off, effect: 'blur' }];
  fs.writeFileSync(gj, JSON.stringify(cfg, null, 2));
  const r = await gfxBuild(GJ, {});
  const spec = await readJSON(pj(GJ, 'gfx', 'spec.json')), g = spec.graphics.find((x) => x.id === 'B01'), tl = await readJSON(pj(GJ, 'timeline.json'));
  const W = tl.width, H = tl.height, fps = spec.fps;
  const mst = await readJSON(pj(GJ, 'gfx', 'matte', 'B01.json'));
  ok('matte: BiRefNet on the GPU for the behind beat only', mst?.device === 'cuda' && mst.frames === Math.round(g.off * fps) - Math.round(g.on * fps), `${mst?.frames} frames, ${mst?.msPerFrame} ms/frame, ${mst?.device}`);
  ok('matte: the speaker covers a plausible share of the frame and the edge is steady (temporal filter)', mst.coverMean > 0.25 && mst.coverMean < 0.75 && mst.flickerMean < 2, `cover ${(mst.coverMean * 100).toFixed(0)} %, mean frame-to-frame change ${mst.flickerMean} levels`);
  ok('graphics build passes with a behind word and a background window', r.pass, r.errors.map((e) => e.msg).join('; ').slice(0, 200));
  const cov = g.occlusion?.[0]?.covered;
  ok('visual check: the word is partly behind the head (readable: under 45 % covered, the effect shows: over 3 %)', cov > 0.03 && cov < 0.45, `"${g.occlusion?.[0]?.text}" ${(cov * 100).toFixed(1)} % covered`);
  // the composite: inside the word's box, pixels where the matte says "person" are the plain picture (speaker in front), the rest is the word
  const hold = Math.round((g.on + g.holdT) * fps), k = hold - Math.round(g.on * fps);
  const alpha = await matteFrame(pj(GJ, 'gfx', 'matte', 'B01.mkv'), k, W, H);
  const comp = await frameAt(pj(GJ, 'conform', 'cut-gfx.mp4'), hold, W, H), base = await frameAt(pj(GJ, 'conform', fs.existsSync(pj(GJ, 'conform', 'cut-graded.mp4')) ? 'cut-graded.mp4' : 'cut.mp4'), hold, W, H);
  const sx = W / spec.W, P = g.placed, box = { x0: Math.round(P.x * sx), y0: Math.round(P.y * sx), x1: Math.round((P.x + P.w) * sx), y1: Math.round((P.y + P.h) * sx) };
  let pin = 0, pinN = 0, pout = 0, poutN = 0;
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) { const i = y * W + x, d = Math.abs(comp[i] - base[i]); if (alpha[i] > 230) { pin += d; pinN++; } else if (alpha[i] < 20) { pout += d; poutN++; } }
  ok('visual check on the composite: where the head is, the picture is untouched (speaker in front); elsewhere the word shows', pinN > 200 && pin / pinN < 6 && pout / poutN > 3 * (pin / pinN), `in front: mean change ${(pin / pinN).toFixed(2)} over ${pinN} px; around the head: ${(pout / poutN).toFixed(2)} over ${poutN} px`);
  // background blur: inside its window the background changes and the speaker doesn't; outside it nothing changes
  const bk = Math.round(((b5.on + b5.off) / 2) * fps), bkA = await matteFrame(pj(GJ, 'gfx', 'matte', 'BG1.mkv'), bk - Math.round(b5.on * fps), W, H);
  const c2 = await frameAt(pj(GJ, 'conform', 'cut-gfx.mp4'), bk, W, H), b2 = await frameAt(pj(GJ, 'conform', fs.existsSync(pj(GJ, 'conform', 'cut-graded.mp4')) ? 'cut-graded.mp4' : 'cut.mp4'), bk, W, H);
  let bgD = 0, bgN = 0, fgD = 0, fgN = 0;
  for (let y = Math.round(H * 0.25); y < Math.round(H * 0.55); y++) for (let x = 0; x < W; x++) { const i = y * W + x, d = Math.abs(c2[i] - b2[i]); if (bkA[i] > 240) { fgD += d; fgN++; } else if (bkA[i] < 10) { bgD += d; bgN++; } }   // the band above the lower third
  // (the composite is a re-encode: ~4-5 levels of x264 noise everywhere, measured; the blur moves the background ~35)
  ok('background blur: the background changes inside the window, the speaker does not', bgD / bgN > 4 * (fgD / fgN) && fgD / fgN < 6, `background ${(bgD / bgN).toFixed(2)}, speaker ${(fgD / fgN).toFixed(2)} (mean change, 0-255)`);
  ok('Studio live layers made (cut-out speaker with alpha, finished background window)', fs.existsSync(pj(GJ, 'gfx', 'B01.fg.webm')) && fs.existsSync(pj(GJ, 'gfx', 'BG1.bg.webm')));
  // planted: the word put where the face is → refused as unreadable
  const c3 = JSON.parse(fs.readFileSync(gj, 'utf8')); c3.graphics.B01 = { template: 'word', behind: true, layout: 'center' }; fs.writeFileSync(gj, JSON.stringify(c3, null, 2));
  const r3 = await gfxBuild(GJ, { noRender: true });
  ok('planted: a behind word over the face is refused (unreadable)', !r3.pass && r3.errors.some((e) => e.check === 'behind'), r3.errors.filter((e) => e.check === 'behind').map((e) => e.msg).join(' ').slice(0, 160));
  // Studio: the live edit draws the cut-out speaker over the graphics during the behind beat
  {
    fs.writeFileSync(gj, JSON.stringify(cfg, null, 2)); await gfxBuild(GJ, {});
    const port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
    const browser = await launch({ width: 1500, height: 950, profile: 'm19-studio' }); const pg = await browser.newPage(); await pg.size(1500, 950);
    const sleep = (ms) => new Promise((rr) => setTimeout(rr, ms));
    const until = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.eval(`!!(${expr})`).catch(() => false)) return true; await sleep(200); } return false; };
    const lit = `(() => { const c = document.querySelector('#fgLayer'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 128) n++; return n; })()`;
    try {
      await pg.send('Page.navigate', { url: `http://127.0.0.1:${port}/#${GJ}` });
      await until('window.__benefic && __benefic.S.B && __benefic.S.B.gfx', 60000); await pg.eval(`__benefic.setMode('live')`);
      await until('(() => { try { return __benefic.gfxFrame.contentWindow.MG.ready } catch { return false } })()', 30000);
      await pg.eval(`__benefic.pauseAll(); __benefic.seek(${g.on + g.holdT})`); await sleep(1500); await pg.eval(`__benefic.seek(${g.on + g.holdT + 0.04})`); await sleep(800);
      const inBeat = await pg.eval(lit);
      fs.writeFileSync(path.join(OUT, 'studio-behind.png'), await pg.png());
      await pg.eval(`__benefic.seek(${g.off + 1})`); await sleep(800);
      const after = await pg.eval(lit);
      ok('Studio live edit: the speaker is drawn over the graphics during the behind beat, nothing after it', inBeat > 1000 && after === 0, `${inBeat} lit samples in the beat, ${after} after`);
    } finally { browser.close(); }
  }
} finally { fs.writeFileSync(gj, savedG); }

// ---------- 2. transitions, measured exactly: two contrasting shots (_test-reframe: the screen recording → the talk) ----------
const RJ = '_test-reframe', rp = pj(RJ, 'plan', 'cut-plan.json'), savedR = fs.readFileSync(rp, 'utf8');
try {
  const voiceHash = () => crypto.createHash('sha1').update(fs.readFileSync(pj(RJ, 'conform', 'voice.wav'))).digest('hex');
  let v0 = null;
  const measure = async (ease) => {
    const p = JSON.parse(savedR); p.transitions = ease ? [{ join: 1, type: 'dissolve', dur: 0.8, ease }] : [];
    const tw = (await readJSON(pj(RJ, 'analysis', 'words', `${p.segments[1].clip}.json`))).words; p.segments[1].words[0] = tw.find((w) => w.start > 2).i;   // the talk starts 2 s in: a head handle for the incoming side
    fs.writeFileSync(rp, JSON.stringify(p, null, 2));
    await cutApply(RJ, { verify: false });
    if (!ease) { v0 = voiceHash(); return null; }   // the same segments without a transition: the voice to compare with
    const tl = await readJSON(pj(RJ, 'timeline.json')), t = tl.transitions[0], W = 54, H = 96, v = pj(RJ, 'conform', 'video.mp4');
    const A = await frameAt(v, t.start - 1, W, H), B = await frameAt(v, t.start + t.frames, W, H), md = (x, y) => { let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s / x.length; };
    const prog = []; for (let i = 0; i < t.frames; i++) { const f = await frameAt(v, t.start + i, W, H); const da = md(f, A), db = md(f, B); prog.push(da / (da + db)); }
    return { t, prog, gap: md(A, B) };
  };
  await measure(null);
  const lin = await measure('linear'), eio = await measure('inout');
  const n = eio.t.frames, want = (fn) => Array.from({ length: n }, (_, i) => fn(i / (n - 1)));
  const err = (m, fn) => Math.max(...m.prog.map((p, i) => Math.abs(p - want(fn)[i])));
  ok('transition: a dissolve between two different shots, centred on the join, picture only', eio.t.frames === 20 && eio.t.start === eio.t.h1 * -1 + (await readJSON(pj(RJ, 'timeline.json'))).tracks.V1[1].recIn, `${eio.t.frames} frames from cut frame ${eio.t.start}`);
  ok('easing measured: ease-in-out follows its curve (slow, fast, slow); linear is straight', err(eio, easeFn.inout) < 0.12 && err(lin, easeFn.linear) < 0.12 && eio.prog[Math.round(n / 4)] < lin.prog[Math.round(n / 4)] - 0.08,
    `in-out ${eio.prog.map((x) => x.toFixed(2)).join(' ')} (max off ${err(eio, easeFn.inout).toFixed(3)}); linear max off ${err(lin, easeFn.linear).toFixed(3)}`);
  ok('the voice is untouched by transitions (a hard cut: voice.wav byte-identical)', voiceHash() === v0);
  const q = await qaRun(RJ, {});
  const qt = q.transitions?.[0];
  ok('QA measures the transition: no pop, steady, eased; not flagged as a flash', qt?.measured && qt.judged && qt.reversals === 0 && qt.p25 <= 0.35 && !q.issues.some((i) => /flash|flicker|black|transition/.test(i.kind) && Math.abs(i.t - qt.at) < 1), qt ? `in ${qt.entry} / out ${qt.exit}, progress ${qt.p25}→${qt.p50}→${qt.p75}` : 'none');
} finally { fs.writeFileSync(rp, savedR); await cutApply(RJ, { verify: false }); }

// ---------- 3. all 12 transitions render, on the user's own take (rotated camera, 29 joins) ----------
const MJ = '_m15-cut', mp = pj(MJ, 'plan', 'cut-plan.json'), savedM = fs.readFileSync(mp, 'utf8');
try {
  const p = JSON.parse(savedM), types = Object.keys(TRANSITIONS);
  p.transitions = types.map((type, i) => ({ join: 2 + i * 2, type })); fs.writeFileSync(mp, JSON.stringify(p, null, 2));
  await cutApply(MJ, { verify: false });
  const tl = await readJSON(pj(MJ, 'timeline.json'));
  ok(`all ${types.length} transitions render into the cut (rotated source)`, tl.transitions?.length === types.length && new Set(tl.transitions.map((t) => t.type)).size === types.length, tl.transitions?.map((t) => `${t.type}:${t.frames}`).join(' '));
  const pr = await run('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', pj(MJ, 'conform', 'video.mp4')]);
  ok('the cut keeps its length exactly (every word where it was)', +pr.stdout.trim() === tl.frames, `${pr.stdout.trim()} frames, timeline ${tl.frames}`);
  const q = await qaRun(MJ, {});
  const pops = q.issues.filter((i) => i.kind === 'transition' && i.sev === 'fail'), falseFlags = q.issues.filter((i) => /flash|flicker|black/.test(i.kind) && tl.transitions.some((t) => Math.abs(i.t - t.start / tl.fps.split('/').map(Number).reduce((p, q) => p / q)) < 1));
  ok('QA: no transition pops, none mistaken for a flash/black/flicker', !pops.length && !falseFlags.length, `${q.transitions.length} measured; ${pops.map((x) => x.msg).join('; ')}${falseFlags.map((x) => x.msg).join('; ')}`.slice(0, 300));
} finally { fs.writeFileSync(mp, savedM); await cutApply(MJ, { verify: false }); }

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
