// M30 piece 4 (whole-reel matte + behind layer) test.   node engine/test/m30-matte-test.mjs [--keep] [--fmt 9:16|16:9] [--reuse] [--no-export]
// Done-when: on a 9:16 copy and a 16:9 copy of _m15-gfx: `benefic matte` computes the whole-reel matte once (timed) and the second
// run is a cache hit (timed); head-top.json is written and `benefic head` reports "yunet + matte alpha"; a picture slot with
// "z": "behind" renders behind the head (measured: inside the box, person pixels of the matte stay the camera's pixels, the rest is
// the picture); a cut-out still (benefic matte --still) has alpha and shows see-through in a slot; a behind graphic reuses the
// whole-reel matte (no per-beat matte) and works under a punch-in (the cut-out follows the zoom: measured with the moved matte);
// the graphics build passes (check-page + seek order); the export (9:16) renders the behind layer at full size (full-size window
// mattes, edge softness of an upscaled 540p matte measured). Contact sheets: .cache/tmp/m30-matte/sheet-<fmt>.jpg (look at them).
// Throwaway jobs projects/_test-m30mat-9x16 / _test-m30mat-16x9 (outputs copied, proxies + analysis media hard-linked).
// --reuse: a matte made by an earlier run for the same cut is put back first (store: .cache/m30-matte-reuse; the 16:9 cut is kept
// there too so its key stays the same), so a re-run costs no GPU time; run 1 then reports a cache hit.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, '.cache', 'tmp', 'm30-matte'), STORE = path.join(ROOT, '.cache', 'm30-matte-reuse');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const KEEP = process.argv.includes('--keep'), ONLYF = arg('--fmt'), REUSE = process.argv.includes('--reuse'), NOEXPORT = process.argv.includes('--no-export');
for (const f of fs.existsSync(OUT) ? fs.readdirSync(OUT) : []) if (!/^(speed|patch|matte-add)/.test(f)) fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const ff = (args) => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), PROFILE = path.join(ROOT, 'profile.json');
const guard = { profile: sha(PROFILE), srcPlan: sha(path.join(SRC, 'plan', 'beatmap.json')), srcAnalysis: fs.existsSync(path.join(SRC, 'analysis', 'matte')) };
const KEEP_GFX = ['B03', 'B05', 'B07', 'B11', 'B13', 'B15', 'B17'];   // the fixture's front graphics, reused as they are (no bare-face stretch; seek order runs on them and on the behind word)
const cli = (args) => { const t = Date.now(); const r = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), ...args], { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, TEMP: path.join(ROOT, '.cache', 'tmp'), TMP: path.join(ROOT, '.cache', 'tmp') } }); return { code: r.status, o: r.stdout || '', e: r.stderr || '', s: (Date.now() - t) / 1000 }; };

function copyJob(name) {
  const TD = path.join(ROOT, 'projects', name);
  fs.rmSync(TD, { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);
  const SKIP = (r) => (/^gfx\/(B\d+|HOOK)\.(mov|fg\.webm)$/.test(r) && !KEEP_GFX.some((g) => r === `gfx/${g}.mov`)) || r.startsWith('gfx/matte') || r.startsWith('analysis/matte') || /^conform\/cut-(gfx|mix)\.mp4$/.test(r);
  const walk = (from, to, rel = '') => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue;
      if (SKIP(r)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else { fs.copyFileSync(a, b); const st = fs.statSync(a); fs.utimesSync(b, st.atime, st.mtime); }
    }
  };
  walk(SRC, TD);
  const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.job = name; delete pj.kit;
  for (const k of ['beatmap', 'graphics', 'color', 'sound', 'review', 'export']) if (pj.stages[k]) pj.stages[k] = { status: 'todo' };
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
  return TD;
}
const cutVideo = (TD) => {   // as engine/lib/gfx.mjs picks the preview picture
  const m = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : -1), c = path.join(TD, 'conform');
  const cut = path.join(c, 'cut.mp4'), pol = path.join(c, 'cut-polished.mp4'), gr = path.join(c, 'cut-graded.mp4'), polOk = m(pol) >= m(cut);
  if (m(gr) >= Math.max(m(cut), polOk ? m(pol) : -1)) return gr;
  return polOk ? pol : cut;
};
/** One frame (index k) as gray bytes W×H; vf = filters before the frame pick (moves); input = demuxer args. */
function grayAt(file, k, W, H, { vf = '', input = [] } = {}) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...input, '-i', file, '-vf', `${vf ? `${vf},` : ''}select=eq(n\\,${k}),scale=${W}:${H}:flags=bicubic,format=gray`, '-fps_mode', 'passthrough', '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
  return r.stdout?.length >= W * H ? r.stdout : null;
}
const stillGray = (file, W, H, vf = 'format=gray') => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-frames:v', '1', '-vf', `scale=${W}:${H},${vf}`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }).stdout;
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);

const FORMATS = { '9:16': { job: '_test-m30mat-9x16', anchor: 'overhead', aspect: '16:9', tuck: 0.16 }, '16:9': { job: '_test-m30mat-16x9', anchor: 'side', aspect: '4:5', tuck: 0.12 } };
const made = [];
try {
  const { planCheck } = await import('../lib/beatmap.mjs');
  const { gfxBuild } = await import('../lib/gfx.mjs');
  const { headMetrics, computeHead } = await import('../lib/head.mjs');
  const { cutKey, matteMoves, matteFrame, behindWindows } = await import('../lib/matte.mjs');
  const { movesFilter } = await import('../lib/moves.mjs');
  const srcPlan = JSON.parse(fs.readFileSync(path.join(SRC, 'plan', 'beatmap.json'), 'utf8'));
  const timing = [];

  for (const [fmt, FD] of Object.entries(FORMATS)) {
    if (ONLYF && ONLYF !== fmt) continue;
    const tag = fmt.replace(':', 'x');
    console.log(`\n== ${fmt} (${FD.job})`);
    const TD = copyJob(FD.job); made.push(TD);
    const store = path.join(STORE, tag);
    if (fmt === '16:9') {   // a 16:9 cut from the 9:16 one (as m30-slots-test): the speaker on the left, the room blurred on the right
      const cut = path.join(TD, 'conform', 'cut.mp4'), kept = path.join(store, 'cut.mp4');
      for (const f of ['cut.mp4', 'cut-polished.mp4', 'cut-graded.mp4']) fs.rmSync(path.join(TD, 'conform', f), { force: true });
      if (REUSE && fs.existsSync(kept)) { fs.copyFileSync(kept, cut); const st = fs.statSync(kept); fs.utimesSync(cut, st.atime, st.mtime); }
      else {
        const r = ff(['-i', path.join(SRC, 'conform', 'cut.mp4'), '-filter_complex', '[0:v]split[a0][b];[a0]crop=540:720:0:40,scale=406:540[a];[b]crop=540:540:0:200,scale=960:540,boxblur=24:2,eq=brightness=-0.06[bg];[bg][a]overlay=70:0,setsar=1[v]', '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'copy', cut]);
        if (r.status) throw new Error(`16:9 cut: ${r.stderr}`);
        fs.mkdirSync(store, { recursive: true }); fs.copyFileSync(cut, kept); const st = fs.statSync(cut); fs.utimesSync(kept, st.atime, st.mtime);
      }
      const tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8')); tl.width = 960; tl.height = 540;
      fs.writeFileSync(path.join(TD, 'timeline.json'), JSON.stringify(tl));
      fs.rmSync(path.join(TD, 'analysis', 'faces.json'), { force: true });
    }
    fs.rmSync(path.join(TD, 'analysis', 'head.json'), { force: true });
    const tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8')), VW = tl.width, VH = tl.height;
    const fps = tl.fps.split('/').map(Number).reduce((a, b) => a / b), key = cutKey(path.join(TD, 'conform', 'cut.mp4'));
    const md = path.join(TD, 'analysis', 'matte');
    let reused = false;
    if (REUSE && fs.existsSync(path.join(store, 'reel.json')) && JSON.parse(fs.readFileSync(path.join(store, 'reel.json'), 'utf8')).key === key) {
      fs.mkdirSync(md, { recursive: true }); for (const f of ['reel.mkv', 'reel.json']) fs.copyFileSync(path.join(store, f), path.join(md, f)); reused = true;
    }

    // 1. the whole-reel matte: run 1 computes (GPU, timed), run 2 is a cache hit (timed)
    const m1 = cli(['matte', FD.job, '--json']); const j1 = (() => { try { return JSON.parse(m1.o); } catch { return null; } })();
    ok(`${fmt}: benefic matte makes the whole-reel matte${reused ? ' (reused from an earlier run: --reuse)' : ''}`, m1.code === 0 && j1 && j1.cached === reused && j1.frames === tl.frames && fs.existsSync(path.join(md, 'reel.mkv')),
      j1 ? `${j1.frames}/${tl.frames} frames, GPU ${j1.seconds} s = ${j1.msPerFrame} ms/frame = ${j1.perMinute} min per minute of cut, ${(j1.bytes / 1048576).toFixed(1)} MB; call ${m1.s.toFixed(0)} s` : (m1.e + m1.o).slice(-400));
    if (!j1) continue;
    if (!reused) { fs.mkdirSync(store, { recursive: true }); for (const f of ['reel.mkv', 'reel.json']) fs.copyFileSync(path.join(md, f), path.join(store, f)); }
    const m2 = cli(['matte', FD.job, '--json']); const j2 = (() => { try { return JSON.parse(m2.o); } catch { return null; } })();
    ok(`${fmt}: second run = cache hit (no GPU work)`, m2.code === 0 && j2?.cached === true && m2.s < 30, `${m2.s.toFixed(1)} s (first ${m1.s.toFixed(0)} s)`);
    timing.push({ fmt, frames: j1.frames, gpu: j1.seconds, ms: j1.msPerFrame, perMin: j1.perMinute, first: m1.s, second: m2.s, reused, mb: +(j1.bytes / 1048576).toFixed(1), flicker: j1.flickerMean });
    const tlKey = JSON.parse(fs.readFileSync(path.join(md, 'reel.json'), 'utf8')).key;
    ok(`${fmt}: the matte is keyed by the cut (size + mtime)`, tlKey === key, `${tlKey} vs ${key}`);

    // 2. head top from the alpha → head.json
    const ht = JSON.parse(fs.readFileSync(path.join(md, 'head-top.json'), 'utf8'));
    ok(`${fmt}: head-top.json written for this cut`, ht.key === key && ht.track.length > tl.frames / fps * 1.5, `${ht.track.length} samples`);
    const hcli = cli(['head', FD.job, '--force']);
    const H1 = await headMetrics(FD.job), F = JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'faces.json'), 'utf8')), H0 = computeHead(F);
    ok(`${fmt}: benefic head uses the matte alpha`, /yunet \+ matte alpha/.test(hcli.o) && H1.source === 'yunet + matte alpha', hcli.o.split('\n')[0]);
    // consistency of the half-size read: at 6 samples the track's top equals the full-size matte's first person row (± 1 %)
    const samp = ht.track.filter((x) => x.face !== false).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 6)) === 0).slice(0, 6), dev = [];
    for (const s of samp) {
      const k = Math.round(s.t * fps), a = await matteFrame(path.join(md, 'reel.mkv'), k, VW, VH), fr = F.frames.find((x) => Math.abs(x.t - s.t) < 0.25 && x.face); if (!a || !fr) continue;
      const x0 = Math.floor((fr.face.x + 0.2 * fr.face.w) * VW), x1 = Math.ceil((fr.face.x + 0.8 * fr.face.w) * VW), need = Math.max(2, Math.round(0.04 * (x1 - x0)));
      let top = null; for (let y = 0; y < VH && top == null; y++) { let c = 0; for (let x = x0; x < x1; x++) if (a[y * VW + x] > 127) c++; if (c >= need) top = y; }
      if (top != null) dev.push(Math.abs(top / VH - s.top));
    }
    ok(`${fmt}: the head-top track matches the full-size matte (${dev.length} frames)`, dev.length >= 4 && Math.max(...dev) <= 0.01, `max off ${(Math.max(...dev) * 100).toFixed(2)} % of the height`);
    console.log(`      head top: matte ${(H1.headTop * 100).toFixed(1)} % vs YuNet hair guess ${(H0.headTop * 100).toFixed(1)} % of the height (the sheet shows the line on the picture)`);

    // 3. still cut-out: a frame of the speaker → RGBA PNG
    const own = path.join(TD, 'assets', 'own'); fs.mkdirSync(own, { recursive: true });
    ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720', '-frames:v', '1', path.join(own, 'pic-a.png')]);
    ff(['-ss', '20', '-i', path.join(SRC, 'conform', 'cut.mp4'), '-frames:v', '1', path.join(own, 'speaker.jpg')]);
    const cs = cli(['matte', FD.job, '--still', 'assets/own/speaker.jpg', '--name', 'speaker', '--json']); const jc = (() => { try { return JSON.parse(cs.o); } catch { return null; } })();
    const png = path.join(TD, 'assets', 'cutout', 'speaker.png');
    const pf = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=pix_fmt,width,height', '-of', 'csv=p=0', png], { encoding: 'utf8' }).stdout.trim();
    const al = fs.existsSync(png) ? stillGray(png, 54, 96, 'format=rgba,alphaextract,format=gray') : null;
    const corner = al ? mean([al[0], al[1], al[52], al[53]]) : -1, face = al ? al[54 * 34 + 27] : -1;   // the top corners (the shirt fills the bottom ones)
    ok(`${fmt}: a still cut out (benefic matte --still): RGBA, the background see-through, the person solid`, cs.code === 0 && /rgba/.test(pf) && jc && jc.transparent > 0.2 && jc.transparent < 0.9 && corner < 10 && face > 245, `${pf}; ${jc ? `${Math.round(jc.transparent * 100)} % see-through` : cs.e.slice(-200)}, corners alpha ${corner}, face alpha ${face}`);

    // 4. the plan: B09 → a picture slot BEHIND the head (picture, then the cut-out); B01 → big type behind the head under a punch-in
    const plan = JSON.parse(JSON.stringify(srcPlan)); plan.format = fmt; delete plan.rebased;
    if (fmt === '16:9') for (const b of plan.beats) { if (b.treatment === 'overlay') { b.layout = 'float'; for (const o of b.options || []) o.layout = 'float'; } if (b.treatment === 'fullscreen') { b.layout = b.layout === 'full' ? 'full' : 'split'; for (const o of b.options || []) o.layout = o.layout === 'full' ? 'full' : 'split'; } }
    const b9 = plan.beats.find((b) => b.id === 'B09');
    for (const k of ['anchor', 'items', 'count', 'kind', 'options', 'pick', 'layout']) delete b9[k];
    Object.assign(b9, { treatment: 'picture', why: 'test: pictures behind the head', slot: { anchor: FD.anchor, aspect: FD.aspect, layout: 'single', z: 'behind', tuck: FD.tuck, pictures: [{ asset: 'assets/own/pic-a.png', from: 130 }, { asset: 'assets/cutout/speaker.png', from: 147 }] } });
    fs.writeFileSync(path.join(TD, 'plan', 'beatmap.json'), JSON.stringify(plan, null, 2));
    fs.rmSync(path.join(TD, 'plan', 'beatmap.words.json'), { force: true });
    const g0 = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'gfx.json'), 'utf8'));
    const gcfg = { captions: g0.captions || {}, graphics: { B01: { template: 'word', behind: true }, ...Object.fromEntries(KEEP_GFX.filter((id) => g0.graphics[id]).map((id) => [id, g0.graphics[id]])) }, skip: Object.keys(g0.graphics || {}).filter((id) => !['B01', ...KEEP_GFX].includes(id) && id !== 'B09') };
    fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify(gcfg, null, 2));
    const pc = await planCheck(FD.job, { noStills: true });
    ok(`${fmt}: beat map with a behind picture slot passes`, pc.pass, pc.errors.map((e) => e.msg).join(' | '));
    const timed = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), 'utf8')), tb1 = timed.beats.find((b) => b.id === 'B01');
    const punch = { kind: 'punch', from: +(tb1.on + 0.1).toFixed(3), to: +(tb1.off - 0.1).toFixed(3), scale: 1.15, cx: 0.5, cy: 0.4, why: 'test: the cut-out follows a punch-in' };
    gcfg.moves = [punch]; fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify(gcfg, null, 2));
    const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.stages.beatmap = { status: 'approved', at: new Date().toISOString() }; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
    const t0 = Date.now();
    const r = await gfxBuild(FD.job, { workers: 2 });
    ok(`${fmt}: graphics build passes and composites (${((Date.now() - t0) / 1000).toFixed(0)} s)`, r.pass && r.composite, [...r.errors.map((e) => `FAIL ${e.msg}`), ...r.warnings.filter((w) => /slot|behind|moves/.test(w.check)).map((w) => `CHECK ${w.msg}`)].join(' | '));
    if (!r.composite) continue;
    ok(`${fmt}: check-page + seek order pass`, r.seekOrder && r.seekOrder.checked >= 1 && !r.seekOrder.differ.length, JSON.stringify(r.seekOrder));
    const spec = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8'));
    const sl = spec.slots.find((s) => s.id === 'B09'), g1 = spec.graphics.find((g) => g.id === 'B01');
    ok(`${fmt}: the behind word reuses the whole-reel matte (no per-beat matte made)`, spec.reel === true && g1?.behind && !fs.existsSync(path.join(TD, 'gfx', 'matte', 'B01.mkv')), `spec.reel ${spec.reel}, gfx/matte: ${fs.existsSync(path.join(TD, 'gfx', 'matte')) ? fs.readdirSync(path.join(TD, 'gfx', 'matte')).join(' ') || 'empty' : 'none'}`);
    ok(`${fmt}: the slot is a behind slot and its box overlaps the head`, sl?.z === 'behind' && sl.cards[0].box && (fmt === '9:16' ? sl.cards[0].box.y + sl.cards[0].box.h > H1.headTop : sl.cards[0].box.x < H1.xMax), JSON.stringify(sl?.cards[0].box));

    // 5. measured on the composite: behind picture (P1), see-through cut-out (P2)
    const comp = r.composite, base = cutVideo(TD), reelF = path.join(md, 'reel.mkv');
    const boxPx = (b) => ({ x: Math.round(b.x * VW), y: Math.round(b.y * VH), w: Math.max(2, Math.round((b.w * VW) / 2) * 2), h: Math.max(2, Math.round((b.h * VH) / 2) * 2) });
    const c1 = sl.cards[0], [a1, e1] = c1.windows[0], B1 = boxPx(c1.box);
    const hi = ht.track.filter((x) => x.t >= a1 + 0.2 && x.t <= e1 - 0.3).sort((p, q) => p.top - q.top)[0];   // the moment in picture 1 when the head is highest (most of it behind the box)
    const k1 = Math.round((hi ? hi.t : (a1 + e1) / 2) * fps), topK1 = hi?.top ?? H1.headTop;
    const C1 = grayAt(comp, k1, VW, VH), S1 = grayAt(base, k1, VW, VH), A1 = grayAt(reelF, k1, VW, VH);
    const p1f = fs.readdirSync(path.join(TD, 'gfx', 'slots')).find((f) => f.startsWith('B09-P1') && f.endsWith('.mp4'));
    const P1 = stillGray(path.join(TD, 'gfx', 'slots', p1f), B1.w, B1.h);
    const dPer = [], dPic = [], dPicBase = [];
    for (let y = 0; y < B1.h; y++) for (let x = 0; x < B1.w; x++) {
      const X = B1.x + x, Y = B1.y + y; if (X >= VW || Y >= VH) continue; const i = Y * VW + X;
      if (A1[i] > 230) dPer.push(Math.abs(C1[i] - S1[i])); else if (A1[i] < 20) { dPic.push(Math.abs(C1[i] - P1[y * B1.w + x])); dPicBase.push(Math.abs(C1[i] - S1[i])); }
    }
    ok(`${fmt}: behind picture: the person stays in front inside the box, the rest of the box is the picture`, dPer.length > 300 && mean(dPer) < 6 && mean(dPic) < 12 && mean(dPicBase) > 3 * mean(dPic),
      `person px ${dPer.length}: change ${mean(dPer).toFixed(2)} · picture px ${dPic.length}: vs picture ${mean(dPic).toFixed(2)}, vs camera ${mean(dPicBase).toFixed(2)}`);
    const c2 = sl.cards[1], [a2, e2] = c2.windows[0], k2 = Math.round(((a2 + e2) / 2) * fps), B2 = boxPx(c2.box);
    const C2 = grayAt(comp, k2, VW, VH), S2 = grayAt(base, k2, VW, VH), A2 = grayAt(reelF, k2, VW, VH);
    const p2f = fs.readdirSync(path.join(TD, 'gfx', 'slots')).find((f) => f.startsWith('B09-P2') && f.endsWith('.png'));
    const P2a = p2f ? stillGray(path.join(TD, 'gfx', 'slots', p2f), B2.w, B2.h, 'format=rgba,alphaextract,format=gray') : null, P2g = p2f ? stillGray(path.join(TD, 'gfx', 'slots', p2f), B2.w, B2.h) : null;
    const dSee = [], dSolid = [], dSolidCam = [];
    if (P2a) for (let y = 0; y < B2.h; y++) for (let x = 0; x < B2.w; x++) {
      const X = B2.x + x, Y = B2.y + y; if (X >= VW || Y >= VH) continue; const i = Y * VW + X, j = y * B2.w + x;
      if (A2[i] > 20) continue; if (P2a[j] < 10) dSee.push(Math.abs(C2[i] - S2[i])); else if (P2a[j] > 245) { dSolid.push(Math.abs(C2[i] - P2g[j])); dSolidCam.push(Math.abs(C2[i] - S2[i])); }
    }
    ok(`${fmt}: the cut-out still in a slot keeps its alpha (camera shows around it, the cut-out where it is solid)`, !!p2f && dSee.length > 200 && dSolid.length > 200 && mean(dSee) < 6 && mean(dSolid) < 20 && mean(dSolidCam) > 2 * mean(dSolid), `${p2f || 'no PNG conform'}: see-through px ${dSee.length} change ${mean(dSee).toFixed(2)}, solid px ${dSolid.length} vs the cut-out ${mean(dSolid).toFixed(2)} (vs the camera ${mean(dSolidCam).toFixed(2)}; a small detailed cut-out through x264)`);

    // 6. the behind word under the punch-in: the cut-out follows the zoom (moved matte), measured at the word's hold frame
    const kh = Math.round((g1.on + g1.holdT) * fps), mvM = matteMoves(spec.moves, VW, VH, fps), mvP = movesFilter(spec.moves, VW, VH, fps);
    const Ch = grayAt(comp, kh, VW, VH), Bm = grayAt(base, kh, VW, VH, { vf: mvP }), Am = grayAt(reelF, kh, VW, VH, { vf: `format=gray,${mvM}` }), Au = grayAt(reelF, kh, VW, VH);
    const sx = VW / spec.W, P = g1.placed, gb = { x0: Math.max(0, Math.round(P.x * sx)), y0: Math.max(0, Math.round(P.y * sx)), x1: Math.min(VW, Math.round((P.x + P.w) * sx)), y1: Math.min(VH, Math.round((P.y + P.h) * sx)) };
    const dIn = [], dNaive = [];
    for (let y = gb.y0; y < gb.y1; y++) for (let x = gb.x0; x < gb.x1; x++) { const i = y * VW + x; if (Am[i] > 230) dIn.push(Math.abs(Ch[i] - Bm[i])); if (Au[i] > 230 && Am[i] < 20) dNaive.push(Math.abs(Ch[i] - Bm[i])); }
    const inPunch = g1.on + g1.holdT > punch.from && g1.on + g1.holdT < punch.to;
    ok(`${fmt}: behind word under a punch-in: the zoomed person stays in front (matte moved with the picture)`, inPunch && dIn.length > 200 && mean(dIn) < 6, `hold ${(g1.on + g1.holdT).toFixed(2)} s in the punch ${punch.from}-${punch.to}: zoomed-person px ${dIn.length} change ${mean(dIn).toFixed(2)}; px the un-zoomed matte would have wrongly cut out: ${dNaive.length} (change there ${mean(dNaive).toFixed(2)})`);
    const cov = g1.occlusion?.[0]?.covered;
    ok(`${fmt}: the word really goes behind the head (partly covered, still readable)`, cov > 0.03 && cov < 0.45, `"${g1.occlusion?.[0]?.text}" ${((cov || 0) * 100).toFixed(1)} % covered`);

    // 7. flicker: 3 consecutive frames at the head edge inside the box
    const hx = Math.round((H1.cx ?? 0.5) * VW), hy = Math.round(topK1 * VH), band = [];
    const fr3 = [0, 1, 2].map((d) => ({ c: grayAt(comp, k1 + d, VW, VH), a: grayAt(reelF, k1 + d, VW, VH) }));
    for (let d = 0; d < 2; d++) for (let y = Math.max(0, hy - 30); y < Math.min(VH, hy + 30); y++) for (let x = Math.max(0, hx - 80); x < Math.min(VW, hx + 80); x++) { const i = y * VW + x, a = fr3[d].a[i]; if (a > 20 && a < 235) band.push(Math.abs(fr3[d].a[i] - fr3[d + 1].a[i])); }
    ok(`${fmt}: the matte edge is steady over 3 consecutive frames at the head top`, band.length > 20 && mean(band) < 25, `edge px ${band.length}, mean alpha change ${mean(band).toFixed(1)} levels/frame (reel flicker ${j1.flickerMean})`);

    // 8. export (9:16: the copy's camera originals): the behind layer at full size
    let expTile = null;
    if (fmt === '9:16' && !NOEXPORT) {
      const pj2 = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj2.stages.graphics = { status: 'approved', at: new Date().toISOString() }; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj2, null, 2));
      const { exportJob } = await import('../lib/export.mjs');
      const te = Date.now(), ex = await exportJob(FD.job, { resolve: false }).catch((e) => ({ error: e.message }));
      const file = ex.file || (fs.existsSync(path.join(TD, 'exports')) ? fs.readdirSync(path.join(TD, 'exports')).filter((f) => f.endsWith('.mp4')).map((f) => path.join(TD, 'exports', f))[0] : null);
      ok(`9:16: export renders (${((Date.now() - te) / 1000).toFixed(0)} s)`, file && fs.existsSync(file), ex.error || file);
      if (file && fs.existsSync(file)) {
        const EW = 1080, EH = 1920, wins = behindWindows(spec.graphics.filter((g) => g.behind), spec.slots.filter((s) => s.z === 'behind'));
        const wi = wins.findIndex(([a, b]) => k1 / fps >= a && k1 / fps < b), R = path.join(TD, 'exports', 'work', 'matte', `R${wi + 1}.mkv`);
        ok('9:16: export made full-size mattes for the behind windows only', wi >= 0 && fs.existsSync(R) && !fs.existsSync(path.join(TD, 'exports', 'work', 'matte', 'B01.mkv')), fs.existsSync(path.join(TD, 'exports', 'work', 'matte')) ? fs.readdirSync(path.join(TD, 'exports', 'work', 'matte')).filter((f) => f.endsWith('.mkv')).join(' ') : 'no matte dir');
        if (wi >= 0 && fs.existsSync(R)) {
          const kr = k1 - Math.round(wins[wi][0] * fps), AR = grayAt(R, kr, EW, EH), EX = grayAt(file, k1, EW, EH), PT = grayAt(path.join(TD, 'exports', 'work', 'parts.txt'), k1, EW, EH, { input: ['-f', 'concat', '-safe', '0'] });
          const EB = { x: Math.round(c1.box.x * EW), y: Math.round(c1.box.y * EH), w: Math.round(c1.box.w * EW), h: Math.round(c1.box.h * EH) };
          const ePer = [], eBox = [];
          for (let y = EB.y; y < Math.min(EH, EB.y + EB.h); y++) for (let x = EB.x; x < Math.min(EW, EB.x + EB.w); x++) { const i = y * EW + x; if (AR[i] > 230) ePer.push(Math.abs(EX[i] - PT[i])); else if (AR[i] < 20) eBox.push(Math.abs(EX[i] - PT[i])); }
          ok('9:16: export: inside the behind box the person is the camera picture, the rest is the picture', ePer.length > 1000 && mean(ePer) < 8 && mean(eBox) > 3 * mean(ePer), `person px ${ePer.length} change ${mean(ePer).toFixed(2)}, box px ${eBox.length} change ${mean(eBox).toFixed(2)}`);
          // edge softness: the 540p reel matte upscaled vs the full-size matte (semi-transparent pixels = the soft edge)
          const UP = grayAt(reelF, k1, EW, EH), soft = (a) => { let n = 0; for (const v of a) if (v > 12 && v < 243) n++; return n; };
          let dis = 0; for (let i = 0; i < AR.length; i++) if (Math.abs(AR[i] - UP[i]) > 64) dis++;
          console.log(`      edge at 1080×1920: upscaled 540p matte ${soft(UP)} soft px vs full-size ${soft(AR)} (×${(soft(UP) / Math.max(1, soft(AR))).toFixed(2)}); ${(dis / AR.length * 100).toFixed(2)} % of px differ by > 25 %`);
          // the behind word in the export (moved cut-out at full size) vs the preview composite
          const EXh = grayAt(file, kh, VW, VH); const dW = []; for (let y = gb.y0; y < gb.y1; y++) for (let x = gb.x0; x < gb.x1; x++) { const i = y * VW + x; dW.push(Math.abs(EXh[i] - Ch[i])); }
          ok('9:16: export: the behind word under the punch-in matches the preview', mean(dW) < 12, `mean difference in the word box ${mean(dW).toFixed(2)} (export downscaled vs preview)`);
          expTile = { file, t: k1 / fps };
        }
      }
    }

    // 9. contact sheet: behind picture, behind type (punch-in), cut-out in a slot, the cut-out still, head top line, 3 frames of the edge, export
    const sd = path.join(OUT, `tiles-${tag}`); fs.mkdirSync(sd, { recursive: true });
    const [tw, th] = fmt === '9:16' ? [360, 640] : [640, 360];
    const font = "fontfile='C\\:/Windows/Fonts/arial.ttf'";
    const lab = (i, text) => { const f = path.join(sd, `l${i}.txt`); fs.writeFileSync(f, text); return `drawtext=${font}:textfile='${f.replace(/\\/g, '/').replace(/:/g, '\\:')}':expansion=none:fontcolor=white:fontsize=18:box=1:boxcolor=black@0.7:boxborderw=5:x=8:y=8`; };
    const tiles = [];
    const tile = (i, inp, vf, text) => { const o = path.join(sd, `${String(i).padStart(3, '0')}.jpg`); ff([...inp, '-frames:v', '1', '-vf', `${vf},${lab(i, text)}`, o]); tiles.push(o); };
    let n = 0;
    tile(++n, ['-i', comp], `select=eq(n\\,${k1}),scale=${tw}:${th}`, `behind picture ${(k1 / fps).toFixed(2)}s`);
    tile(++n, ['-i', comp], `select=eq(n\\,${kh}),scale=${tw}:${th}`, `behind type + punch-in ${(kh / fps).toFixed(2)}s`);
    tile(++n, ['-i', comp], `select=eq(n\\,${k2}),scale=${tw}:${th}`, `cut-out still in the slot ${(k2 / fps).toFixed(2)}s`);
    tile(++n, ['-f', 'lavfi', '-i', `color=c=0x9a9a9a:s=${tw}x${th},geq=lum='if(mod(floor(X/20)+floor(Y/20)\\,2)\\,200\\,140)':cb=128:cr=128[bg];movie='${png.replace(/\\/g, '/').replace(/:/g, '\\:')}',scale=${tw}:${th}:force_original_aspect_ratio=decrease[c];[bg][c]overlay=(W-w)/2:(H-h)/2`], 'null', 'the cut-out still (checkerboard = see-through)');
    const ty = Math.round(H1.headTop * th), ty0 = Math.round(H0.headTop * th);
    tile(++n, ['-i', base], `select=eq(n\\,${Math.round(20 * fps)}),scale=${tw}:${th},drawbox=x=0:y=${ty}:w=${tw}:h=2:color=red@0.9:t=fill,drawbox=x=0:y=${ty0}:w=${tw}:h=2:color=yellow@0.9:t=fill`, `head top: red = matte ${(H1.headTop * 100).toFixed(1)}%, yellow = YuNet guess ${(H0.headTop * 100).toFixed(1)}%`);
    const cw = Math.min(VW, 200), chh = Math.min(VH, 140), cx = Math.max(0, Math.min(VW - cw, hx - cw / 2)), cy = Math.max(0, Math.min(VH - chh, hy - chh / 2));
    for (let d = 0; d < 3; d++) tile(++n, ['-i', comp], `select=eq(n\\,${k1 + d}),crop=${cw}:${chh}:${cx}:${cy},scale=${tw}:${Math.round((tw * chh) / cw)}:flags=neighbor,pad=${tw}:${th}:0:(oh-ih)/2:black`, `edge, frame ${k1 + d} (3 in a row)`);
    if (expTile) tile(++n, ['-i', expTile.file], `select=eq(n\\,${Math.round(expTile.t * fps)}),scale=${tw}:${th}`, `EXPORT 1080p behind picture ${expTile.t.toFixed(2)}s`);
    const cols = fmt === '9:16' ? 5 : 3, rows = Math.ceil(tiles.length / cols);
    ff(['-framerate', '1', '-i', path.join(sd, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=12:margin=12:color=white`, '-frames:v', '1', '-q:v', '3', path.join(OUT, `sheet-${tag}.jpg`)]);
    ok(`${fmt}: contact sheet written`, fs.existsSync(path.join(OUT, `sheet-${tag}.jpg`)), path.join(OUT, `sheet-${tag}.jpg`));
  }
  console.log('\nGPU time:', timing.map((x) => `${x.fmt} ${x.frames} frames ${x.gpu} s (${x.ms} ms/frame, ${x.perMin} min per minute of cut, ${x.mb} MB)${x.reused ? ' [reused]' : ''}; run 1 ${x.first.toFixed(0)} s, run 2 ${x.second.toFixed(1)} s`).join(' · '));
} catch (e) { console.error(e); ok('no crash', false, e.message); }
finally {
  if (!KEEP) for (const d of made) fs.rmSync(d, { recursive: true, force: true });
  ok('the fixture plan and profile.json are untouched, no matte written into _m15-gfx (its project.json is left out: other builders tests rebuild _m15-gfx)', sha(PROFILE) === guard.profile && sha(path.join(SRC, 'plan', 'beatmap.json')) === guard.srcPlan && fs.existsSync(path.join(SRC, 'analysis', 'matte')) === guard.srcAnalysis);
  const n = results.filter(Boolean).length;
  console.log(`\n${n}/${results.length} passed${KEEP ? ' (jobs kept: delete projects/_test-m30mat-* after)' : ''}`);
  process.exit(n === results.length ? 0 : 1);
}
