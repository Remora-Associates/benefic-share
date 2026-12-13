// M30 piece 3 (picture slots) test.   node engine/test/m30-slots-test.mjs [--keep] [--fmt 9:16|16:9]
// Done-when: on a 9:16 copy and a 16:9 copy of _m15-gfx, a beat map with an overhead (16:9: beside the head) slot of 3 pictures
// switching on phrases (one a muted clip) and a below-chin trio renders through the real `benefic plan` + `benefic gfx`; frames at
// each picture's time show the right picture in the right box (the box's pixels measured against every source picture of that
// slot: its own must be the closest); no box touches the face (YuNet boxes of every sampled frame); no caption lands on a box; a
// slot that doesn't fit is refused with the reason; the build's check-page + seek-order checks pass; the hunt gives a slot picture
// 3 options; a punch-in hides the box. Contact sheets: .cache/tmp/m30-slots/sheet-<fmt>.jpg (look at them).
// Throwaway jobs projects/_test-m30slot-9x16 and _test-m30slot-16x9 (copies: outputs copied, proxies + analysis media hard-linked); the
// 16:9 job's cut is made from the 9:16 cut (speaker on the left, a blurred copy of the room on the right) and its faces found again.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.on('uncaughtException', (e) => { if (/EPERM/.test(e.message) && /browser-/.test(e.message)) { console.log(`      (ignored: ${e.message.slice(0, 120)})`); return; } throw e; });
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, '.cache', 'tmp', 'm30-slots');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const KEEP = process.argv.includes('--keep'), ONLYF = arg('--fmt');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const ff = (args) => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
const SRC = path.join(ROOT, 'projects', '_m15-gfx');
const PROFILE = path.join(ROOT, 'profile.json');
const guard = { profile: sha(PROFILE), src: sha(path.join(SRC, 'project.json')), srcPlan: sha(path.join(SRC, 'plan', 'beatmap.json')),  };   // (gfx.json / spec.json are left out: m22-test edits and restores them itself)
const KEEP_GFX = ['B01', 'B03'];   // the graphics left on (check-page + seek order still run on real templates); the rest are skipped

function copyJob(name) {
  const TD = path.join(ROOT, 'projects', name);
  fs.rmSync(TD, { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);
  const SKIP = (r) => /^gfx\/(B\d+|HOOK)\.(mov|fg\.webm)$/.test(r) && !KEEP_GFX.some((g) => r === `gfx/${g}.mov`) || r.startsWith('gfx/matte') || /^conform\/cut-(gfx|mix)\.mp4$/.test(r);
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
/** The box's pixels (rgb, 24×24) of a frame of `video` at t, box in fractions. */
function boxPixels(video, t, box, W, H) {
  const x = Math.round(box.x * W), y = Math.round(box.y * H), w = Math.round(box.w * W), h = Math.round(box.h * H);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-ss', t.toFixed(3), '-i', video, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y},scale=24:24:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
  return r.stdout;
}
/** The same box as the slot draws it, straight from the source picture (a clip at its own time). */
function sourcePixels(card, tIn, W, H) {
  const w = Math.max(2, Math.round((card.box.w * W) / 2) * 2), h = Math.max(2, Math.round((card.box.h * H) / 2) * 2);
  const inp = card.kind === 'video' ? ['-ss', tIn.toFixed(3), '-i', card.src] : ['-i', card.src];
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...inp, '-frames:v', '1', '-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-${w})*${card.fx}:(ih-${h})*${card.fy},scale=24:24:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
  return r.stdout;
}
const mad = (a, b) => { if (!a?.length || !b?.length || a.length !== b.length) return 999; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/** Distinct test pictures + a clip (with sound, so muting shows) inside the job: assets/own/. */
function makeOwnAssets(TD) {
  const d = path.join(TD, 'assets', 'own'); fs.mkdirSync(d, { recursive: true });
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720', '-frames:v', '1', path.join(d, 'pic-a.png')]);
  ff(['-f', 'lavfi', '-i', 'life=s=320x240:mold=10:r=25:ratio=0.3:death_color=#C83232:life_color=#30D0FF,scale=640:480:flags=neighbor', '-f', 'lavfi', '-i', 'sine=f=440:d=8', '-t', '8', '-r', '25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(d, 'clip.mp4')]);
  ff(['-f', 'lavfi', '-i', 'smptehdbars=s=1280x720', '-frames:v', '1', path.join(d, 'pic-b.png')]);
  ff(['-f', 'lavfi', '-i', 'rgbtestsrc=s=720x1280', '-frames:v', '1', path.join(d, 'pic-c.png')]);
  ff(['-f', 'lavfi', '-i', 'yuvtestsrc=s=720x1280', '-frames:v', '1', path.join(d, 'pic-d.png')]);
  ff(['-f', 'lavfi', '-i', 'testsrc=s=720x1280', '-frames:v', '1', path.join(d, 'pic-e.png')]);
  return { a: 'assets/own/pic-a.png', clip: 'assets/own/clip.mp4', b: 'assets/own/pic-b.png', c: 'assets/own/pic-c.png', d: 'assets/own/pic-d.png', e: 'assets/own/pic-e.png' };
}

const FORMATS = { '9:16': { job: '_test-m30slot-9x16', over: 'overhead', trio: 'chin' }, '16:9': { job: '_test-m30slot-16x9', over: 'side', trio: 'chin' } };
const made = [];
try {
  const { planCheck, validatePlan, BEAT_DEFAULTS } = await import('../lib/beatmap.mjs');
  const { gfxBuild } = await import('../lib/gfx.mjs');
  const { huntAssets, pickOption } = await import('../lib/assets.mjs');
  const { buildPhrases, CAPTION_DEFAULTS } = await import('../lib/captions.mjs');
  const { slotGeometry, captionHits } = await import('../lib/slots.mjs');
  const { headMetrics } = await import('../lib/head.mjs');
  const srcPlan = JSON.parse(fs.readFileSync(path.join(SRC, 'plan', 'beatmap.json'), 'utf8'));
  const words = JSON.parse(fs.readFileSync(path.join(SRC, 'conform', 'words.json'), 'utf8')).words;
  let hunted = null;

  for (const [fmt, FD] of Object.entries(FORMATS)) {
    if (ONLYF && ONLYF !== fmt) continue;
    console.log(`\n== ${fmt} (${FD.job})`);
    const TD = copyJob(FD.job); made.push(TD);
    if (fmt === '16:9') {   // a 16:9 cut from the 9:16 one: the speaker on the left 9/16 of the frame, the room blurred on the right
      const cut = path.join(TD, 'conform', 'cut.mp4'), tmp = path.join(TD, 'conform', 'cut.16x9.mp4');
      const r = ff(['-i', cut, '-filter_complex', '[0:v]split[a0][b];[a0]crop=540:720:0:40,scale=406:540[a];[b]crop=540:540:0:200,scale=960:540,boxblur=24:2,eq=brightness=-0.06[bg];[bg][a]overlay=70:0,setsar=1[v]', '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'copy', tmp]);
      if (r.status) throw new Error(`16:9 cut: ${r.stderr}`);
      for (const f of ['cut.mp4', 'cut-polished.mp4', 'cut-graded.mp4']) fs.rmSync(path.join(TD, 'conform', f), { force: true });
      fs.renameSync(tmp, cut);
      const tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8')); tl.width = 960; tl.height = 540;
      fs.writeFileSync(path.join(TD, 'timeline.json'), JSON.stringify(tl));
      const fj = path.join(TD, 'analysis', 'faces.json'); fs.rmSync(fj, { force: true });   // found again on the new cut
    }
    fs.rmSync(path.join(TD, 'analysis', 'head.json'), { force: true });
    const own = makeOwnAssets(TD);
    // caption ids as the build will make them (the job's captions: design defaults + gfx.json)
    const g0 = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'gfx.json'), 'utf8'));
    const gcfg = { captions: g0.captions || {}, graphics: g0.graphics || {}, skip: [] };   // only the fixture's graphics + captions (another test may have left moves / inserts / a hook in it)
    const capOpts = { ...CAPTION_DEFAULTS, ...(gcfg.captions || {}) };
    const phr = buildPhrases(words, capOpts, fmt);
    const capAt = (w) => [...phr].reverse().find((p) => +p.id.slice(5) <= w)?.id;
    // the plan: B09 → overhead (16:9: side) single, 3 pictures (one a muted clip, one hunted); B13 → below-chin trio (hunted)
    const plan = JSON.parse(JSON.stringify(srcPlan)); plan.format = fmt; delete plan.rebased;
    if (fmt === '16:9') for (const b of plan.beats) { if (b.treatment === 'overlay') { b.layout = 'float'; for (const o of b.options || []) o.layout = 'float'; } if (b.treatment === 'fullscreen') { b.layout = b.layout === 'full' ? 'full' : 'split'; for (const o of b.options || []) o.layout = o.layout === 'full' ? 'full' : 'split'; } }
    const b9 = plan.beats.find((b) => b.id === 'B09'), b13 = plan.beats.find((b) => b.id === 'B13');
    for (const b of [b9, b13]) for (const k of ['anchor', 'items', 'count', 'kind', 'options', 'pick', 'layout']) delete b[k];
    Object.assign(b9, { treatment: 'picture', why: 'show: each category and question as a real picture over the head', slot: { anchor: FD.over, aspect: fmt === '9:16' ? '16:9' : '4:5', layout: 'single', pictures: [{ asset: own.a, from: 130 }, { asset: own.clip, from: capAt(138), in: 1 }, { query: 'espresso coffee cup', from: 147, fy: 0.45 }] } });
    Object.assign(b13, { treatment: 'picture', why: 'show: the three fabrics side by side under the chin', slot: { anchor: FD.trio, aspect: '9:16', layout: 'trio', pictures: [{ query: 'mountain lake', from: 236 }, { query: 'city street night', from: 239 }, { query: 'cotton fabric', from: 242 }] } });
    fs.writeFileSync(path.join(TD, 'plan', 'beatmap.json'), JSON.stringify(plan, null, 2));
    fs.rmSync(path.join(TD, 'plan', 'beatmap.words.json'), { force: true });
    gcfg.skip = Object.keys(gcfg.graphics || {}).filter((id) => !KEEP_GFX.includes(id) && !['B09', 'B13'].includes(id)); for (const id of ['B09', 'B13']) delete gcfg.graphics[id];
    fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify(gcfg, null, 2));

    // 1. the plan validates (queries waiting are fine), the head is measured
    let pc = await planCheck(FD.job, { noStills: true });
    ok(`${fmt}: beat map with two picture beats passes (queries still waiting)`, pc.pass, pc.errors.map((e) => e.msg).join(' | '));
    const head = await headMetrics(FD.job);
    ok(`${fmt}: head measured on the cut`, head.ok, `top ${head.headTop} chin ${head.chinLow} x ${head.xMin}-${head.xMax}`);

    // 2. refusals (pure validate): a box that can't fit, an anchor the format doesn't have, no head
    const W = fmt === '9:16' ? 1080 : 1920, H = fmt === '9:16' ? 1920 : 1080;
    const L = BEAT_DEFAULTS, dur = words.at(-1).end + 1;
    const tryPlan = (slot, ctx = { head }) => { const p = JSON.parse(JSON.stringify(plan)); p.beats.find((b) => b.id === 'B09').slot = { ...p.beats.find((b) => b.id === 'B09').slot, pictures: [{ asset: own.a, from: 130 }], ...slot }; return validatePlan(p, words, dur, L, fmt, { has: () => true }, ctx).errors.filter((e) => e.check === 'slot' && e.msg.startsWith('B09')); };
    const tooBig = fmt === '9:16' ? tryPlan({ anchor: 'overhead', aspect: '9:16', layout: 'single' }) : tryPlan({ anchor: 'side', layout: 'grid', aspect: '4:1' });
    ok(`${fmt}: a slot that doesn't fit is refused with the reason`, tooBig.length === 1 && /smallest that reads|no room|cover the face/.test(tooBig[0].msg), tooBig[0]?.msg);
    const badAnchor = tryPlan({ anchor: fmt === '9:16' ? 'side' : 'card-above' });
    ok(`${fmt}: an anchor the format doesn't have is refused`, badAnchor.length === 1 && /does not exist in/.test(badAnchor[0].msg), badAnchor[0]?.msg);
    const noHead = tryPlan({}, {});
    ok(`${fmt}: no head measurements = refused`, noHead.length === 1 && /no head measurements/.test(noHead[0].msg), noHead[0]?.msg);
    const geoO = slotGeometry(b9.slot, fmt, W, H, head, capOpts), geoT = slotGeometry(b13.slot, fmt, W, H, head, capOpts);
    if (fmt === '9:16') ok('9:16: overhead box bottom sits on the overhead line, the trio top on the chin line', geoO.ok && geoT.ok && Math.abs(geoO.cards[0].y + geoO.cards[0].h - head.lines.overhead * H) <= 2 && Math.abs(geoT.cards[0].y - head.lines.chin * H) <= 2, `overhead ${JSON.stringify(geoO.cards?.[0])} trio ${JSON.stringify(geoT.cards?.[0])}`);
    else ok('16:9: the boxes sit beside the head, on the side away from the face', geoO.ok && geoT.ok && [...geoO.cards, ...geoT.cards].every((c) => (head.cx < 0.5 ? c.x >= head.xMax * W : c.x + c.w <= head.xMin * W)), `face x ${head.xMin}-${head.xMax}, boxes ${JSON.stringify([...geoO.cards, ...geoT.cards].map((c) => [c.x, c.w]))}`);

    // 3. the hunt: 3 options per slot picture (once, on the 9:16 job; the 16:9 job reuses the files)
    if (!hunted) {
      const hr = await huntAssets(FD.job).catch((e) => ({ error: e.message, slots: [] }));
      const s3 = hr.slots.find((s) => s.beat === 'B09-P3');
      ok('hunt: the slot picture B09-P3 gets 3 options (same ledger as B-roll)', s3?.options.length === 3, hr.error || `${hr.slots.map((s) => `${s.beat}:${s.options.length}`).join(' ')} (${s3?.tried?.join(', ')})`);
      const led = JSON.parse(fs.readFileSync(path.join(TD, 'assets', 'assets.json'), 'utf8'));
      ok('hunt: every slot picture with a query has its own ledger slot', ['B09-P3', 'B13-P1', 'B13-P2', 'B13-P3'].every((k) => led.slots[k]), Object.keys(led.slots).join(' '));
      hunted = { dir: TD, slots: hr.slots };
    }
    // pick option 1 of each (copy the found files into this job when it isn't the hunting one); fall back to own pictures
    const fallback = { 'B09-P3': own.b, 'B13-P1': own.c, 'B13-P2': own.d, 'B13-P3': own.e };
    const plan2 = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.json'), 'utf8'));
    for (const [id, fb] of Object.entries(fallback)) {
      const s = hunted.slots.find((x) => x.beat === id), o = s?.options?.[0];
      const [bid, k] = [id.replace(/-P\d+$/, ''), +id.split('-P')[1] - 1];
      if (o && hunted.dir === TD) { await pickOption(FD.job, o.id); continue; }
      let ref = fb;
      if (o?.ref && fs.existsSync(path.join(hunted.dir, o.ref))) { const dst = path.join(TD, o.ref); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(hunted.dir, o.ref), dst); ref = o.ref; }
      plan2.beats.find((b) => b.id === bid).slot.pictures[k].asset = ref;
    }
    if (hunted.dir !== TD) fs.writeFileSync(path.join(TD, 'plan', 'beatmap.json'), JSON.stringify(plan2, null, 2));
    const picked = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.json'), 'utf8'));
    ok(`${fmt}: picking an option puts the file on the slot picture (the beat stays a picture beat)`, ['B09', 'B13'].every((id) => { const b = picked.beats.find((x) => x.id === id); return b.treatment === 'picture' && b.slot.pictures.every((p) => p.asset); }));

    // 4. plan again (stills on the 9:16 job), approve, build
    pc = await planCheck(FD.job, { noStills: fmt !== '9:16' });
    ok(`${fmt}: beat map passes with every picture found`, pc.pass, pc.errors.map((e) => e.msg).join(' | '));
    if (fmt === '9:16') {
      const st = ['B09', 'B13'].map((id) => path.join(TD, 'plan', 'stills', `${id}.jpg`));
      ok('9:16: storyboard stills drawn for both picture beats', st.every((f) => fs.existsSync(f)), st.map((f) => path.basename(f)).join(' '));
      for (const f of st) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(OUT, `still-${path.basename(f)}`));
    }
    const timed = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), 'utf8'));
    const tb9 = timed.beats.find((b) => b.id === 'B09');
    // a punch-in inside picture 1 (hide_media_on_zoom): the box must go while it is on
    const p1 = tb9.slot.pictures[0], p2 = tb9.slot.pictures[1];
    const punch = { kind: 'punch', from: +(p1.t + 1.2).toFixed(3), to: +(p1.t + 2.1).toFixed(3), scale: 1.12, why: 'test: the slot hides during a punch-in' };
    ok(`${fmt}: picture 1 is long enough to hold a test punch`, p2.t - p1.t > 2.3, `${p1.t}-${p2.t}`);
    const g2 = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'gfx.json'), 'utf8')); g2.moves = [punch]; fs.writeFileSync(path.join(TD, 'gfx', 'gfx.json'), JSON.stringify(g2, null, 2));
    const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.stages.beatmap = { status: 'approved', at: new Date().toISOString() }; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
    const t0 = Date.now();
    const r = await gfxBuild(FD.job, { workers: 2 });
    ok(`${fmt}: graphics build passes and composites (${((Date.now() - t0) / 1000).toFixed(0)} s)`, r.pass && r.composite, [...r.errors.map((e) => `FAIL ${e.msg}`), ...r.warnings.filter((w) => /slot|captions/.test(w.check)).map((w) => `CHECK ${w.msg}`)].join(' | '));
    if (!r.composite) continue;
    if (fmt === '9:16') ok('9:16: check-page + seek order on the graphics left on', r.seekOrder && r.seekOrder.checked >= 1 && !r.seekOrder.differ.length && !r.errors.length, JSON.stringify(r.seekOrder));
    const spec = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8'));
    ok(`${fmt}: spec.json carries the slots (export rebuilds them from it)`, spec.slots?.length === 2 && spec.slots.every((s) => s.cards.every((c) => c.src && c.windows.length)), spec.slots?.map((s) => `${s.id}:${s.cards.length}`).join(' '));
    const sl9 = spec.slots.find((s) => s.id === 'B09'), sl13 = spec.slots.find((s) => s.id === 'B13');
    // phrase snap: every picture starts on a caption phrase start
    const caps = (spec.captions?.phrases?.length ? spec.captions.phrases : buildPhrases(words, capOpts, fmt)).map((p) => +p.s.toFixed(2));
    const fps = spec.fps, near = (a, t) => Math.abs(Math.round(a * fps) / fps - t) < 0.021, onPhrase = (t) => caps.some((s) => near(s, t));
    const ownWord = (c) => { const tb = timed.beats.find((b) => b.id === c.id.split('-')[0]); return near(tb.slot.pictures[+c.id.split('-P')[1] - 1].t, c.on); };
    ok(`${fmt}: each picture starts on a caption phrase start (or its own word, when that phrase began under 0.5 s after the picture before)`, [...sl9.cards, ...sl13.cards].every((c) => onPhrase(c.on) || ownWord(c)), [...sl9.cards, ...sl13.cards].map((c) => `${c.id}@${c.on}`).join(' '));
    ok(`${fmt}: hard cuts in the single box (each picture ends where the next starts)`, sl9.cards.every((c, k) => k === sl9.cards.length - 1 || Math.abs(c.off - sl9.cards[k + 1].on) < 1e-6));
    ok(`${fmt}: the clip is muted (no sound in its box file)`, (() => { const f = fs.readdirSync(path.join(TD, 'gfx', 'slots')).find((x) => x.startsWith('B09-P2') && x.endsWith('.mp4')); const pr = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', path.join(TD, 'gfx', 'slots', f)], { encoding: 'utf8' }); return f && !/audio/.test(pr.stdout); })());

    // 5. measured: the right picture in the right box at each picture's time
    const comp = r.composite, tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8')), VW = tl.width, VH = tl.height;
    const tiles = [];
    const check = (slot, card, t) => {
      const got = boxPixels(comp, t, card.box, VW, VH);
      const own = mad(got, sourcePixels(card, (card.in || 0) + (t - card.on), VW, VH));
      const others = slot.cards.filter((c) => c.id !== card.id && c.src !== card.src).map((c) => mad(got, sourcePixels(c, (c.in || 0) + 0.5, VW, VH)));
      return { own, others, pass: own < 28 && others.every((o) => o > own) };
    };
    for (const s of [sl9, sl13]) for (const c of s.cards) {
      const [a, b] = c.windows[0], t = s.layout === 'trio' ? Math.max(a + 0.3, s.cards.at(-1).on + 0.3) : (a + b) / 2;
      const m = check(s, c, t);
      ok(`${fmt}: ${c.id} (${c.kind}) shows in its box at ${t.toFixed(2)} s`, m.pass, `box vs own source ${m.own.toFixed(1)}, vs the others ${m.others.map((x) => x.toFixed(1)).join('/')}`);
      tiles.push({ t, label: `${c.id} ${s.layout} @ ${s.anchor}` });
    }
    // hide_media_on_zoom: mid-punch the box is gone (the picture 1 box no longer matches picture 1)
    const c1 = sl9.cards[0], tp = (punch.from + punch.to) / 2;
    const hid = mad(boxPixels(comp, tp, c1.box, VW, VH), sourcePixels(c1, 0, VW, VH));
    ok(`${fmt}: no box while the punch-in is on (${tp.toFixed(2)} s)`, c1.windows.length === 2 && hid > 35, `windows ${JSON.stringify(c1.windows)}, box vs picture 1 ${hid.toFixed(1)}`);
    tiles.push({ t: tp, label: 'B09 hidden (punch-in)' });
    // the face: every YuNet box during a card's windows stays off the card
    const F = JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'faces.json'), 'utf8'));
    const ov = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
    let hits = 0, seen = 0;
    for (const s of spec.slots) for (const c of s.cards) for (const [a, b] of c.windows) for (const fr of F.frames.filter((x) => x.face && x.t >= a && x.t <= b)) { seen++; if (ov(fr.face, c.box)) hits++; }
    ok(`${fmt}: no box covers the face (${seen} face samples inside the slot windows)`, seen > 5 && hits === 0, `${hits} overlap(s)`);
    // captions: none of the shown phrases lands on a box (re-measured from the spec)
    const ch = spec.captions?.on ? captionHits(spec.captions.phrases, spec.captions.size, spec.captions.maxW, spec.slots, spec.W, spec.H) : [];
    const during = (spec.captions?.phrases || []).filter((p) => p.y != null && spec.slots.some((s) => p.s < s.off && p.e > s.on)).length;
    ok(`${fmt}: captions avoid the boxes (${during} phrases shown while a slot is on)`, spec.captions?.on && during > 3 && !ch.length, ch.map((x) => x.msg).join(' | '));

    // 6. contact sheet: real frames of the composite at each picture's time
    const sd = path.join(OUT, `tiles-${fmt.replace(':', 'x')}`); fs.mkdirSync(sd, { recursive: true });
    const [tw, th] = fmt === '9:16' ? [360, 640] : [640, 360];
    tiles.forEach((x, i) => { const lab = path.join(sd, `l${i}.txt`); fs.writeFileSync(lab, `${x.label}  ${x.t.toFixed(2)}s`); ff(['-ss', x.t.toFixed(3), '-i', comp, '-frames:v', '1', '-vf', `scale=${tw}:${th},drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':textfile='${lab.replace(/\\/g, '/').replace(/:/g, '\\:')}':fontcolor=white:fontsize=18:box=1:boxcolor=black@0.7:boxborderw=5:x=8:y=8`, path.join(sd, `${String(i + 1).padStart(3, '0')}.jpg`)]); });
    const cols = fmt === '9:16' ? 4 : 2, rows = Math.ceil(tiles.length / cols);
    ff(['-framerate', '1', '-i', path.join(sd, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=12:margin=12:color=white`, '-frames:v', '1', '-q:v', '3', path.join(OUT, `sheet-${fmt.replace(':', 'x')}.jpg`)]);
    ok(`${fmt}: contact sheet written`, fs.existsSync(path.join(OUT, `sheet-${fmt.replace(':', 'x')}.jpg`)), path.join(OUT, `sheet-${fmt.replace(':', 'x')}.jpg`));
  }
} catch (e) { console.error(e); ok('no crash', false, e.message); }
finally {
  if (!KEEP) for (const d of made) fs.rmSync(d, { recursive: true, force: true });
  ok('the fixture job, its plan and profile.json are untouched', sha(PROFILE) === guard.profile && sha(path.join(SRC, 'project.json')) === guard.src && sha(path.join(SRC, 'plan', 'beatmap.json')) === guard.srcPlan);
  const n = results.filter(Boolean).length;
  console.log(`\n${n}/${results.length} passed${KEEP ? ' (jobs kept: delete projects/_test-m30slot-* after)' : ''}`);
  process.exit(n === results.length ? 0 : 1);
}
