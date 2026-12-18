// M51 librosa beat finder behind a setting:   node engine/test/m51-beats-test.mjs
//   The pinned venv runs (librosa 1.0.1); beats.py gives the JS grid's shape + onsets/strength/local tempo; on a synthetic
//   track with exact truth the engine's grid (per-field winners) gets tempo, beats, downbeats and hits right; the setting
//   switches finders (BENEFIC_BEATS=js); a missing venv falls back to the JS finder without an error; old caches are stale.
//   The full comparison on real tracks is engine/test/m51-compare.mjs (slow, ~6 min) → docs/03-ROADMAP.md "M51 result".
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.TEMP = process.env.TMP = path.join(ROOT, '.cache', 'tmp');
const OUT = path.join(ROOT, '.cache', 'tmp', 'm51-test'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (n, c, got = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${got !== '' ? `: ${got}` : ''}`); if (!c) fails++; };
const MB = await import('../lib/musicbeats.mjs');
const { synth } = await import('./m51-synth.mjs');
const F = (est, ref, tol) => { const used = new Set(); let h = 0; for (const e of est) { const i = ref.findIndex((r, k) => !used.has(k) && Math.abs(r - e) <= tol); if (i >= 0) { used.add(i); h++; } } const p = h / (est.length || 1), r = h / (ref.length || 1); return p + r ? +((2 * p * r) / (p + r)).toFixed(3) : 0; };

// 1. the venv and its pin
const pins = fs.readFileSync(path.join(ROOT, 'engine', 'py', 'requirements-audio.txt'), 'utf8');
ok('venv on Z: exists (engine/py/.venv-audio)', fs.existsSync(MB.AUDIO_PY) && /^Z:/i.test(MB.AUDIO_PY), MB.AUDIO_PY);
const v = spawnSync(MB.AUDIO_PY, ['-c', 'import librosa; print(librosa.__version__)'], { encoding: 'utf8' });
ok('librosa imports and matches the pin', v.status === 0 && pins.includes(`librosa==${v.stdout.trim()}`), v.stdout.trim() || v.stderr.slice(-200));

// 2. a synthetic 100 BPM track with exact truth (kick 1+3, snare 2+4, hats on 8ths, chord + bass on bar 1)
const S = synth(OUT, 'test-100', { bpm0: 100, secs: 30, seed: 9, pattern: (bar, b) => [...(b % 2 === 0 ? [{ inst: 'kick', at: 0 }] : [{ inst: 'snare', at: 0 }]), { inst: 'hat', at: 0.5, g: 0.6 }, ...(b === 0 ? [{ inst: 'chord', at: 0 }, { inst: 'bass', at: 0 }] : [])] });
const L = await MB.beatGridLibrosa(S.file), J = await MB.beatGridJs(S.file);
const jsKeys = Object.keys(J).filter((k) => !['finder', 'ms'].includes(k));
ok('beats.py gives every field of the JS grid', jsKeys.every((k) => k in L), jsKeys.filter((k) => !(k in L)).join(', ') || 'all');
ok('…plus onsets {t, s 0..1} in order, a strength per beat, local tempo', L.onsets.length > 10 && L.onsets.every((o, i) => o.s >= 0 && o.s <= 1 && (!i || o.t > L.onsets[i - 1].t)) && L.beatStrength.length === L.beats.length && L.plp?.bpm?.length > 10, `${L.onsets.length} onsets, ${L.beatStrength.length} strengths, ${L.plp?.bpm?.length} tempo points`);
const G = await MB.beatGrid(S.file);
ok('engine grid takes each field from its M51 winner', Object.entries(MB.BEAT_FIELDS).every(([k, w]) => G.finder[k] === (k === 'downbeats' && w === 'js' && MB.BEAT_FIELDS.beats === 'librosa' ? 'js-on-librosa' : w)), JSON.stringify(G.finder));
ok('tempo within 1 % of 100 BPM', Math.abs(G.bpm - 100) <= 1, `${G.bpm}`);
const bF = F(G.beats, S.truth.beats, 0.07), dF = F(G.bars, S.truth.downbeats, 0.07), oF = F(G.onsets.map((o) => o.t), S.truth.onsets, 0.05);
ok('beats F ≥ 0.95 (±70 ms)', bF >= 0.95, bF);
ok('downbeats F ≥ 0.9 (±70 ms)', dF >= 0.9, dF);
ok('onsets F ≥ 0.9 (±50 ms)', oF >= 0.9, oF);
const hits = MB.strongHits(G);
ok('strong hits are real hits (each within 50 ms of a drum/chord hit)', hits.length >= 10 && hits.every((h) => S.truth.onsets.some((t) => Math.abs(t - h.t) <= 0.05)), `${hits.length} hits`);
ok('JS fallback also gives onsets (F ≥ 0.7 here)', F(J.onsets.map((o) => o.t), S.truth.onsets, 0.05) >= 0.7, F(J.onsets.map((o) => o.t), S.truth.onsets, 0.05));

// 2b. the octave guard (follow-up 2026-12-13): a soft piano, chords on every beat at 72 BPM; librosa alone reads 144
const P = synth(OUT, 'piano-72', { bpm0: 72, secs: 42, seed: 6, pattern: (bar, b) => [{ inst: 'chord', at: 0, g: b === 0 ? 1.4 : 0.6 }, ...(b === 0 ? [{ inst: 'bass', at: 0 }] : [])] });
const PL = await MB.beatGridLibrosa(P.file), PG = await MB.beatGrid(P.file), pF = F(PG.beats, P.truth.beats, 0.07);
ok('soft piano: librosa alone doubles it (the case the guard is for)', Math.abs(PL.bpm / 72 - 2) < 0.04, PL.bpm);
ok('soft piano: the octave guard keeps 72 BPM (±1 %) and beats F ≥ 0.9', Math.abs(PG.bpm - 72) <= 0.72 && pF >= 0.9 && PG.octave?.switched === true, `${PG.bpm} BPM, F ${pF}, ${JSON.stringify(PG.octave)}`);

// 2c. S4 (review 2026-12-13): the guard must not break a trap (kick 1, snare 3, kick on 4-and, hats on 8ths) at 140 BPM, which
//     the JS finder reads as 70: the hats on the in-between beats keep the faster reading
const TR = synth(OUT, 'trap-140', { bpm0: 140, seed: 4, pattern: (bar, b) => [...(b === 0 ? [{ inst: 'kick', at: 0 }, { inst: 'bass', at: 0 }, { inst: 'chord', at: 0 }] : []), ...(b === 2 ? [{ inst: 'snare', at: 0 }] : []), ...(b === 3 ? [{ inst: 'kick', at: 0.5 }] : []), { inst: 'hat', at: 0, g: 0.7 }, { inst: 'hat', at: 0.5, g: 0.5 }] });
const TG = await MB.beatGrid(TR.file), tF = F(TG.beats, TR.truth.beats, 0.07);
ok('trap: the octave guard keeps 140 BPM (±1 %) and beats F ≥ 0.95', Math.abs(TG.bpm - 140) <= 1.4 && tF >= 0.95 && TG.octave?.switched === false, `${TG.bpm} BPM, F ${tF}, ${JSON.stringify(TG.octave)}`);
ok('soft piano still 72 after the trap rule (mid-beats mostly empty, F-score decides)', PG.octave?.by === 'F-score' && TG.octave?.by === 'mid-beats played', `${PG.octave?.by} / ${TG.octave?.by}`);

// 2d. S3 (review 2026-12-13): librosa's trim dropped ~2 s of beats at each end; a 120 BPM track with its first beat at 0.0 s
//     and the 100 BPM track (first beat 0.37 s after a silent lead) must keep their first and last beats, and no made-up ones
const Z0 = synth(OUT, 'from0-120', { bpm0: 120, secs: 30, seed: 11, lead: 0, pattern: (bar, b) => [{ inst: 'kick', at: 0, g: b === 0 ? 1 : 0.7 }, ...(b % 2 ? [{ inst: 'snare', at: 0 }] : []), { inst: 'hat', at: 0.5, g: 0.5 }, ...(b === 0 ? [{ inst: 'chord', at: 0 }] : [])] });
for (const [lab, X, Gx] of [['120 BPM from 0 s', Z0, await MB.beatGrid(Z0.file)], ['100 BPM after a 0.37 s silence', S, G]]) {
  const tb = X.truth.beats, e0 = Math.abs(Gx.beats[0] - tb[0]), e1 = Math.abs(Gx.beats.at(-1) - tb.at(-1));
  ok(`${lab}: first and last beat within 70 ms of truth, same count, first downbeat right`, e0 <= 0.07 && e1 <= 0.07 && Gx.beats.length === tb.length && Math.abs(Gx.firstDownbeat - X.truth.downbeats[0]) <= 0.07,
    `first ${Gx.beats[0]} (truth ${tb[0].toFixed(3)}), last ${Gx.beats.at(-1)} (truth ${tb.at(-1).toFixed(3)}), ${Gx.beats.length}/${tb.length} beats, downbeat ${Gx.firstDownbeat}`);
}

// 3. the setting and the fallback (child processes: the env is read at import)
const child = (env) => { const r = spawnSync(process.execPath, ['-e', `import('./engine/lib/musicbeats.mjs').then(async (m) => { const g = await m.beatGrid(${JSON.stringify(S.file)}); console.log(JSON.stringify({ f: g.finder, fb: g.fallback || null, n: g.beats.length, o: g.onsets.length, bpm: g.bpm })); })`], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env } }); try { return JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch { return { err: r.stderr.slice(-300) }; } };
const js = child({ BENEFIC_BEATS: 'js' });
ok('BENEFIC_BEATS=js: every field from the JS finder', js.f && Object.values(js.f).every((x) => x === 'js') && js.n > 10 && js.o > 10, JSON.stringify(js));
const miss = child({ BENEFIC_AUDIO_PYTHON: path.join(OUT, 'no-such', 'python.exe') });
ok('venv missing: no error, JS fallback, reason kept', miss.f && Object.values(miss.f).every((x) => x === 'js') && /not installed/.test(miss.fb || '') && Math.abs(miss.bpm - 100) <= 1, JSON.stringify(miss));

// 4. caches made before M51/M52 are recomputed
ok('an old cached grid (no onsets) is stale, a fresh one is not', MB.gridStale({ bpm: 100, beats: [] }) && !MB.gridStale(G));
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
