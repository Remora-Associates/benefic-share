// M20 motus styles + engines.   node engine/test/m20-test.mjs [--style ribbon-depth]   (job _test-raw prepped: benefic motus _test-raw --style <s>)
// Done-when: a Benefic job renders in a motus style (prep → plan → validate → stills → render → deliver at -14 LUFS), engines/tools
// switch what runs, and several engines make one version each.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, run, readJSON } from '../lib/util.mjs';
import { motusStyles, motusDir, motusEnv, motusCli, resolveStyle } from '../lib/motus.mjs';
import { ENGINES_FILE, parseEngines, setEngines, takeEngines, toolOn, needTool, enginesStatus } from '../lib/engines.mjs';
import { editStatus } from '../lib/edit.mjs';
import { gfxBuild } from '../lib/gfx.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const JOB = '_test-raw', STYLE = arg('style', 'ribbon-depth');
const pj = (job, ...p) => path.join(ROOT, 'projects', job, ...p);
const probe = async (f) => { const r = await run(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,nb_read_packets,r_frame_rate', '-of', 'json', f]); return JSON.parse(r.stdout).streams[0]; };

// ---------- 1. the vendored engine ----------
const styles = await motusStyles();
ok('7 motus styles found in engine/vendor/motus/styles', styles.length >= 7, styles.map((s) => s.id).join(', '));
const doc = await motusCli(['doctor', '--json'], { capture: true }).catch((e) => ({ stdout: String(e.message) }));
let dj = null; try { dj = JSON.parse(doc.stdout); } catch {}
ok('motus doctor under motusEnv: ready', dj?.ready === true, dj ? '' : String(doc.stdout).slice(0, 160));
ok('motusEnv keeps storage on Z: (TEMP in Benefic/.cache)', /\.cache/.test(motusEnv().TEMP || '') && !/^C:/i.test(motusEnv().TEMP || ''), motusEnv().TEMP);

// ---------- 2. engines + tools (engines.json backed up and restored) ----------
const savedE = fs.existsSync(ENGINES_FILE) ? fs.readFileSync(ENGINES_FILE, 'utf8') : null;
try {
  fs.rmSync(ENGINES_FILE, { force: true });
  ok('default engine is benefic, every tool on', (await enginesStatus()).default.join() === 'benefic' && (await enginesStatus()).tools.every((t) => t.on));
  ok('"ribbon-depth" alone means motus:ribbon-depth; several engines parse', (await parseEngines('benefic, ribbon-depth')).join() === 'benefic,motus:ribbon-depth');
  let bad = null; try { await parseEngines('motus:nope'); } catch (e) { bad = e; }
  ok('unknown engine refused with the list', bad && /Unknown engine/.test(bad.message) && /motus:/.test(bad.fix || ''));
  await setEngines({ use: 'motus:ribbon-depth', next: 2 });
  const t1 = await takeEngines('_a'), t2 = await takeEngines('_b'), t3 = await takeEngines('_c');
  ok('queue: motus for the next 2 reels, then back to the default', t1.engines.join() === 'motus:ribbon-depth' && t2.engines.join() === 'motus:ribbon-depth' && t3.engines.join() === 'benefic' && t3.from === 'default', `${t1.from} | ${t2.from} | ${t3.from}`);
  await setEngines({ use: 'motus:prop-room', next: 3 });
  const tf = await takeEngines('_d', 'benefic,motus:seamline');
  ok('a --engines flag wins over the queue and does not use it up', tf.from === 'flag' && (await enginesStatus()).queue[0]?.left === 3);
  await setEngines({ clear: true, default: 'motus:night-class' });
  ok('--clear empties the queue; --default changes the default', (await enginesStatus()).queue.length === 0 && (await takeEngines('_e')).engines.join() === 'motus:night-class');
  await setEngines({ disable: 'three,matte' });
  ok('tools switch off', !(await toolOn('three')) && !(await toolOn('matte')) && (await toolOn('gsap')));
  let te = null; try { await needTool('three', 'graphic B01 (3d-stat)'); } catch (e) { te = e; }
  ok('a switched-off tool blocks with the fix', te && /switched off/.test(te.message) && /--enable three/.test(te.fix));
  // graphics build refuses a 3D graphic and a behind word while their tools are off (no render)
  const GJ = '_m15-gfx', gj = pj(GJ, 'gfx', 'gfx.json'), savedG = fs.readFileSync(gj, 'utf8');
  try {
    const cfg = JSON.parse(savedG), first = Object.keys(cfg.graphics || {})[0] || 'B01';
    cfg.graphics[first] = { ...(cfg.graphics[first] || {}), template: '3d-stat' }; fs.writeFileSync(gj, JSON.stringify(cfg, null, 2));
    let e3 = null; try { await gfxBuild(GJ, { noRender: true }); } catch (e) { e3 = e; }
    ok('gfx: a 3d-* graphic is refused while "three" is off', e3 && /three/.test(e3.message), e3?.message?.slice(0, 120));
    cfg.graphics[first] = { ...JSON.parse(savedG).graphics[first], behind: true }; fs.writeFileSync(gj, JSON.stringify(cfg, null, 2));
    let em = null; try { await gfxBuild(GJ, { noRender: true }); } catch (e) { em = e; }
    ok('gfx: a behind word is refused while "matte" is off', em && /matte/.test(em.message), em?.message?.slice(0, 120));
  } finally { fs.writeFileSync(gj, savedG); }
  await setEngines({ enable: 'three,matte' });
  let ut = null; try { await setEngines({ disable: 'nope' }); } catch (e) { ut = e; }
  ok('unknown tool refused', ut && /Unknown tool/.test(ut.message));
} finally { if (savedE != null) fs.writeFileSync(ENGINES_FILE, savedE); else fs.rmSync(ENGINES_FILE, { force: true }); }

// ---------- 3. edit loop steps per engine choice (edit.json backed up and restored) ----------
const ej = pj(JOB, 'edit.json'), savedEdit = fs.readFileSync(ej, 'utf8');
try {
  const set = (engines) => { const s = JSON.parse(savedEdit); s.engines = engines; fs.writeFileSync(ej, JSON.stringify(s, null, 2)); };
  set([`motus:${STYLE}`]);
  let st = await editStatus(JOB), ids = st.steps.map((x) => x.id);
  ok('motus only: Benefic beat map / graphics / colour / sound are skipped, motus steps follow the audio', ['motus-prep', 'motus-plan', 'motus-validate', 'motus-stills', 'motus-look', 'motus-deliver'].every((i) => ids.includes(i)) && ['beatmap', 'graphics', 'color', 'sound'].every((k) => ids.includes(`${k}-skip`)) && ids.indexOf('motus-prep') > ids.indexOf('audio'), ids.filter((i) => i.startsWith('motus')).join(' '));
  ok('motus commands carry --style', st.steps.filter((x) => x.cmd && /motus/.test(x.cmd)).every((x) => x.cmd.includes(`--style ${STYLE}`)));
  set(['benefic', `motus:${STYLE}`, 'motus:prop-room']);
  st = await editStatus(JOB); ids = st.steps.map((x) => x.id);
  ok('several engines: the native edit + one motus version per style, ids suffixed @style', ids.includes(`motus-prep@${STYLE}`) && ids.includes('motus-prep@prop-room') && ids.includes(`motus-deliver@${STYLE}`) && ids.includes('motus-deliver@prop-room'), ids.filter((i) => i.startsWith('motus-prep')).join(' '));
  ok('status shows the engines', st.settings.engines.join() === `benefic,motus:${STYLE},motus:prop-room`);
} finally { fs.writeFileSync(ej, savedEdit); }

// ---------- 4. the prepped project (bridge output in motus's own layout) ----------
const M = motusDir(JOB, STYLE);
if (!fs.existsSync(path.join(M, 'conform', 'packed.mp4'))) {
  ok(`prepped ${JOB} (${STYLE})`, false, `run: benefic motus ${JOB} --style ${STYLE}`);
} else {
  ok('resolveStyle finds the only motus folder', (await resolveStyle(JOB, STYLE)) === STYLE);
  const tl = await readJSON(path.join(M, 'conform', 'timeline.json')), mp = await readJSON(path.join(M, 'project.json'));
  ok('project.json: stages ingest + conform done by benefic, style set', mp.style === STYLE && mp.stages?.conform?.by === 'benefic' && mp.stages?.ingest?.by === 'benefic');
  const f = await probe(path.join(M, 'conform', 'footage.mp4')), m = fs.existsSync(path.join(M, 'conform', 'matte.mp4')) ? await probe(path.join(M, 'conform', 'matte.mp4')) : null;
  ok('footage 1080x1920 with the timeline frame count', f.width === 1080 && f.height === 1920 && Math.abs(Number(f.nb_read_packets) - tl.frames) <= 1, `${f.width}x${f.height}, ${f.nb_read_packets} frames vs ${tl.frames}`);
  ok('matte: same size and frame count as the footage (hasMatte)', tl.hasMatte && m && m.width === 1080 && m.height === 1920 && Math.abs(Number(m.nb_read_packets) - tl.frames) <= 1, m ? `${m.nb_read_packets} frames` : 'no matte');
  const fr = tl.framing || {};
  ok('framing (pixels): eyes, face and head box inside the frame, face found in most samples', fr.eyeY > 0.1 * 1920 && fr.eyeY < 0.7 * 1920 && fr.eyeX > 0.2 * 1080 && fr.eyeX < 0.8 * 1080 && fr.headTopY < fr.eyeY && fr.chinY > fr.eyeY && fr.faceW > 100 && fr.found / fr.of > 0.8, JSON.stringify(fr).slice(0, 160));
  const words = await readJSON(path.join(M, 'conform', 'words.json'));
  ok('words.json: the cut\'s words on the output clock, inside the duration', Array.isArray(words?.words || words) && (words.words || words).length > 50 && (words.words || words).every((w) => w.end <= tl.duration + 0.05), `${(words.words || words).length} words, ${tl.duration}s`);
  const v = await motusCli(['validate', '--json', M], { capture: true }).catch((e) => ({ stdout: '', stderr: e.message }));
  let vj = null; try { vj = JSON.parse(v.stdout); } catch {}
  if (fs.existsSync(path.join(M, 'plan', 'edit.json'))) ok('the plan validates in motus', vj?.ok === true || /valid/i.test(v.stdout) && !/error/i.test(v.stdout), String(v.stdout || v.stderr).slice(0, 200));
  const out = pj(JOB, 'exports', `${JOB}-${STYLE}.mp4`);
  if (fs.existsSync(out)) {
    const r = await run(FFMPEG, ['-hide_banner', '-nostdin', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
    const I = Number((r.stderr.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0]), TP = Number((r.stderr.match(/Peak:\s+(-?[\d.]+) dBFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0]);
    const p = await probe(out);
    ok('delivered: 1080x1920, -14 LUFS ±1, true peak ≤ -1 dBTP (measured here)', p.width === 1080 && p.height === 1920 && Math.abs(I + 14) <= 1 && TP <= -1, `${p.width}x${p.height}, ${I} LUFS, ${TP} dBTP, ${p.nb_read_packets} frames`);
    ok('delivered length matches the cut (±2 frames)', Math.abs(Number(p.nb_read_packets) - tl.frames) <= 2);
  } else ok('delivered', false, `run: benefic motus ${JOB} render --style ${STYLE} && benefic motus ${JOB} deliver --style ${STYLE}`);
}

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
