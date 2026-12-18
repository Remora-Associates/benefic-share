// M44 rea-video breakdowns:   node engine/test/m44-breakdown-test.mjs
//   Fast (no rea-video run): a synthetic breakdown.json → shot list (words per shot from a transcript, text on screen,
//   made-with kept but marked unconfirmed), benefic-map (cuts, transitions, SFX/min, music), a 3-reel study (lighting,
//   framing, camera majority, transitions, SFX), the STYLE.md rea block (rewritten, never stacked, standing rules untouched),
//   the paid gate (--vlm without --yes-spend refuses, no call), the child env (VLM keys blanked, models/memory on Z:).
//   With REA_LIVE=1 it also checks the pinned install starts (engine/py/.venv-rea).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, '.cache', 'tmp', 'm44');
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const BD = await import('../lib/breakdown.mjs');

const shot = (i, start, end, o = {}) => ({ id: `shot_${i}`, start, end, duration: end - start, transition_in: o.tr || (i === 1 ? 'start' : 'cut'),
  aspects: { framing: { result: { shot_size: o.size || 'medium close-up', subject: 'face', position: 'centred' } }, camera: { result: { support: o.cam || 'fixed', move: o.move || null } },
    lighting: { result: { key_direction: 'frontal (from the camera side)', quality: 'soft light (wide ramp)', color_temp: o.temp || 'warm (about 3000–4000K)' } } },
  text: { tracks: [{ kind: 'subtitle', band: 'bottom', texts: o.text || ['HELLO', 'HELLO'] }] }, base: { label: o.made || 'ai_video', confidence: 0.45 }, vlm: {}, assets: { sheet: `shots/shot_00${i}.jpg` } });
const fake = (n, o = {}) => ({ source: { duration: 12 }, shots: [shot(1, 0, 4, o), shot(2, 4, 8, { ...o, tr: o.tr2 || 'jump', size: 'close-up' }), shot(3, 8, 12, { ...o, move: 'push-in', cam: 'moving' })],
  audio: { duration: 12, music: { present: !!o.music, ratio: o.music ? 0.8 : 0 }, voice: { present: true, ratio: 0.9 }, tempo_bpm: o.music ? { bpm: 120 } : null, sfx: { events: [] }, beat_synced_edit: false, cuts_on_onset_ratio: 0.5 },
  audio_plan: { sfx_merged: Array.from({ length: n }, (_, k) => ({ t: k, type: k % 2 ? 'pop' : 'whoosh', confidence: 'low' })) },
  aspects: { lighting: { lines: ['Lighting: soft frontal light'] }, camera: { lines: ['Camera: fixed'] } }, packaging: { files: { srt: 'packaging/subtitles.srt' }, text_cues: [{ kind: 'subtitle' }] } });

try {
  const words = [{ text: 'We', start: 0.1, end: 0.3 }, { text: 'have', start: 0.4, end: 0.6 }, { text: 'seven.', start: 4.2, end: 4.6 }];
  const L = BD.shotList(fake(6), words);
  ok('shot list: 3 shots, cuts/min from the shots, median shot', L.shots.length === 3 && L.cutsPerMin === 10 && L.medianShot === 4, JSON.stringify({ c: L.cutsPerMin, m: L.medianShot }));
  ok('words land in their shot', L.shots[0].said === 'We have' && L.shots[1].said === 'seven.', L.shots.map((s) => s.said).join(' | '));
  ok('text on screen de-duplicated; framing, camera, light read', L.shots[0].textOnScreen.length === 1 && L.shots[2].camera === 'moving, push-in' && /soft light, frontal, warm/.test(L.shots[0].light), `${L.shots[2].camera} / ${L.shots[0].light}`);
  ok('made-with kept as an unconfirmed guess', L.shots[0].made.guess === 'ai_video' && L.shots[0].made.confirmed === false);
  const M = BD.beneficMap(fake(6, { music: true }), TMP);
  ok('map: cuts, non-cut transitions, SFX/min, BPM', M.cuts.join(',') === '4,8' && M.transitions.length === 1 && M.transitions[0].kind === 'jump' && M.sfxPerMin === 30 && M.music.bpm === 120, JSON.stringify({ c: M.cuts, t: M.transitions, s: M.sfxPerMin, b: M.music.bpm }));
  ok('map: a captions file that is not there is null (never a dead path)', M.captions.srt === null);
  const items = [0, 1, 2].map((k) => ({ name: `reel${k + 1}`, id: `r${k}`, list: BD.shotList(fake(4, { temp: k === 2 ? 'cool' : undefined }), []), map: BD.beneficMap(fake(4 + k * 2, { music: k === 0 }), TMP) }));
  const S = BD.reaStudy(items);
  ok('study: majority light (warm, 2 of 3 reels by time)', /warm/.test(S.light[0].k) && S.light[0].share > 0.6, JSON.stringify(S.light));
  ok('study: shot sizes and camera by shot time', S.shotSizes[0].k === 'medium close-up' && S.camera.some((c) => c.k === 'moving, push-in'), JSON.stringify(S.shotSizes));
  ok('study: transitions (jump cuts counted), SFX median, music 1 of 3', S.transitions.some((t) => t.k === 'jump') && S.sfxPerMin === 30 && S.music === 1 && S.rules.some((r) => /No music bed in 2 of 3/.test(r)), S.rules.join(' | '));
  const style = path.join(TMP, 'STYLE.md');
  fs.writeFileSync(style, '# zz\n\n## Standing rules\n- (2026-01-01) Captions on.\n');
  await BD.writeReaBlock(style, S, items.map((i) => i.name)); await BD.writeReaBlock(style, S, items.map((i) => i.name));
  const md = fs.readFileSync(style, 'utf8');
  ok('STYLE.md: one rea block after two runs; standing rules untouched', (md.match(/<!-- rea:start/g) || []).length === 1 && /- \(2026-01-01\) Captions on\./.test(md) && /## rea-video breakdown of 3 reels/.test(md));
  let gate = null; try { await BD.breakdownOne(path.join(TMP, 'none.mp4'), { vlm: true }); } catch (e) { gate = e; }
  ok('--vlm without --yes-spend refuses before anything runs (asks the user)', gate && /calls/.test(gate.message) && /yes-spend/.test(gate.fix), gate?.message);
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'x-test';
  const env = BD.reaEnv();
  ok('child env: VLM keys blanked, models + memory under Benefic (Z:)', env.GEMINI_API_KEY === '' && env.REA_VLM_API_KEY === '' && env.REA_VIDEO_MODELS.startsWith(ROOT) && env.REA_VIDEO_HOME.startsWith(ROOT));
  ok('child env with --vlm keeps the user\'s own key variable (not set by us)', !('GEMINI_API_KEY' in BD.reaEnv({ vlm: true })));
  ok('vendored rea-video is the pinned Apache-2.0 copy with its NOTICE', fs.existsSync(path.join(BD.REA_DIR, 'NOTICE')) && /Apache License/.test(fs.readFileSync(path.join(BD.REA_DIR, 'LICENSE'), 'utf8')));
  if (process.env.REA_LIVE) { const c = await BD.reaCheck(); ok('the rea venv starts (onnxruntime pinned)', c.onnxruntime === '1.20.1', c.onnxruntime); }
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
