// M52 music hits in the beat map:   node engine/test/m52-hits-test.mjs
//   strongHits keeps one hit per drum hit; "snap": "onset" lands an entrance on the nearest strong hit (else the beat);
//   `benefic plan --suggest` lists hits + drops near candidates and a linked reference reel's BPM (M44 benefic-map.json);
//   on a COPY of _m15-gfx (projects/_test-m52, outputs copied or hard-linked read-only, never written): every graphic
//   snapped to a hit lands within 1 frame of a hit measured independently (the M51 spectral-flux reference, not librosa's curve);
//   the sound stage keeps the music still, moves SFX onto hits and its "graphics still on their music hits" check passes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.TEMP = process.env.TMP = path.join(ROOT, '.cache', 'tmp');
let fails = 0; const ok = (n, c, got = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${got !== '' ? `: ${got}` : ''}`); if (!c) fails++; };
const MB = await import('../lib/musicbeats.mjs');
const BM = await import('../lib/beatmap.mjs');
const T = '_test-m52', TD = path.join(ROOT, 'projects', T), SRC = path.join(ROOT, 'projects', '_m15-gfx');
const REF = 'zz-m52-ref', REFDIR = path.join(ROOT, '.cache', 'breakdowns', REF);
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const guard = { pj: sha(path.join(SRC, 'project.json')), plan: sha(path.join(SRC, 'plan', 'beatmap.json')), timed: sha(path.join(SRC, 'plan', 'beatmap.timed.json')), spec: sha(path.join(SRC, 'gfx', 'spec.json')) };

// ---------- 1. units ----------
const H = MB.strongHits({ onsets: [{ t: 1, s: 0.9 }, { t: 1.1, s: 0.6 }, { t: 2, s: 0.4 }, { t: 3, s: 0.55 }, { t: 3.2, s: 0.55 }] }).map((h) => h.t);
ok('strongHits: strong only, one per ±0.25 s (the stronger / earlier wins)', H.join(',') === '1,3', H.join(','));
const words = [{ text: 'a', start: 1.62, end: 1.9, clip: 'C', src: 0 }, { text: 'b', start: 2.0, end: 2.3, clip: 'C', src: 1 }, { text: 'c', start: 3.27, end: 3.5, clip: 'C', src: 2 }];
const mus = { beats: [1, 1.5, 2, 2.5, 3], onsets: [{ t: 1.2, s: 0.3 }, { t: 2.65, s: 0.9 }] };
const L = { ...BM.BEAT_DEFAULTS };
const tb = (snap, anchor) => BM.timeBeats({ music: { asset: 'm', offset: 0.5, snap }, beats: [{ id: 'B01', treatment: 'overlay', kind: 'tag', layout: 'top', first: anchor, last: anchor, anchor }] }, words, 10, L, mus)[0];
const a1 = tb('onset', 2), a2 = tb('onset', 0), a3 = tb(true, 2);
ok('snap "onset": lands on the hit (track 2.65 + offset 0.5 = 3.15)', a1.on === 3.15 && a1.snappedTo === 'onset', `${a1.on} ${a1.snappedTo}`);
ok('snap "onset": no strong hit near → the nearest beat', a2.on === 1.5 && a2.snappedTo === 'beat', `${a2.on} ${a2.snappedTo}`);
ok('snap true: the beat grid as before', a3.on === 3 && a3.snappedTo === 'beat', `${a3.on}`);

// ---------- 2. a copy of the music fixture ----------
fs.rmSync(TD, { recursive: true, force: true });
const LINK = (r) => r.startsWith('proxies/') || /\.(mov|mp4|wav|jpg)$/.test(r);   // big media: hard links, read only here
const walk = (from, to, rel = '') => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (!rel && ['qa', 'exports', 'review', 'sound'].includes(e.name)) continue; const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b); } };
walk(SRC, TD);
const pjf = path.join(TD, 'project.json'), pj = JSON.parse(fs.readFileSync(pjf, 'utf8'));
pj.job = T; pj.stages.audio = { status: 'skipped', at: new Date().toISOString(), note: 'test: mix the conform voice (no polished voice on the fixture)' }; delete pj.stages.sound;
fs.writeFileSync(pjf, JSON.stringify(pj, null, 2));
fs.mkdirSync(path.join(TD, 'breakdowns'), { recursive: true }); fs.writeFileSync(path.join(TD, 'breakdowns', `${REF}.md`), '# test link\n');
fs.mkdirSync(REFDIR, { recursive: true }); fs.writeFileSync(path.join(REFDIR, 'benefic-map.json'), JSON.stringify({ music: { present: true, bpm: 96, beatSyncedEdit: true, cutsOnOnset: 0.4 }, sfxPerMin: 12 }));

try {
  // ---------- 3. suggest: hits, drops, reference BPM ----------
  const sg = await BM.planSuggest(T);
  const md = fs.readFileSync(sg.listing, 'utf8');
  const hitLine = md.split('\n').find((l) => l.startsWith('Music hits'));
  ok('beatmap-words.md lists the music hits', !!hitLine && (hitLine.match(/\(\d?\.\d+\)|\(1\)/g) || []).length >= 10, hitLine?.slice(0, 140));
  const cand = md.split('\n').filter((l) => /^\*\*S\d+/.test(l) && / · hits \d/.test(l));
  ok('candidates carry the hits near them', cand.length >= 1, cand[0]?.slice(0, 160));
  ok('a linked reference reel\'s BPM is read (M44 benefic-map.json)', /Reference reel zz-m52-ref \(benefic-map\): music 96 BPM, beat-synced edit yes, 40 % of cuts on an onset, 12 SFX hits\/min · your track [\d.]+ BPM/.test(md), md.split('\n').find((l) => l.startsWith('Reference reel')));
  ok('the music line names the finder and the hit count', /Music mus01-test-beat-120bpm: [\d.]+ BPM.*strong hits \(finder: /.test(md), md.split('\n').find((l) => l.startsWith('Music mus01')));

  // ---------- 4. snap to hits, measured against independent onsets ----------
  const planF = path.join(TD, 'plan', 'beatmap.json'), plan = JSON.parse(fs.readFileSync(planF, 'utf8'));
  plan.music.snap = 'onset'; fs.writeFileSync(planF, JSON.stringify(plan, null, 2));
  await BM.planCheck(T, { noStills: true });
  const timed = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), 'utf8'));
  const fps = (() => { const tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8')); const [n, d] = tl.fps.split('/').map(Number); return n / (d || 1); })();
  const onHit = timed.beats.filter((b) => b.snappedTo === 'onset');
  const musicFile = JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'media.json'), 'utf8')).assets.find((a) => a.id === timed.music.asset).path;
  const { refOnsets } = await import('./m51-synth.mjs'), { decodeMono } = await import('../lib/audio.mjs');
  const indep = await refOnsets(await decodeMono(musicFile, 22050));   // the M51 neutral reference (own spectral flux): not librosa's curve
  const err = onHit.map((b) => { const t = b.on - (timed.music.offset || 0); return { id: b.id, ms: Math.min(...indep.map((o) => Math.abs(o - t))) * 1000 }; });
  ok('timed music keeps snap "onset"', timed.music.snap === 'onset', timed.music.snap);
  ok(`graphics snapped to a hit land within 1 frame (${(1000 / fps).toFixed(1)} ms) of an independently measured onset`, onHit.length >= 2 && err.every((e) => e.ms <= 1000 / fps), err.map((e) => `${e.id} ${e.ms.toFixed(1)} ms`).join(', '));

  // ---------- 5. sound: music stays, SFX on hits, the check passes ----------
  const spec = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8'));   // what the graphics stage would write from the new timing
  for (const g of spec.graphics) { const b = timed.beats.find((x) => x.id === g.id); if (b?.on != null) g.on = b.on; }
  fs.writeFileSync(path.join(TD, 'gfx', 'spec.json'), JSON.stringify(spec, null, 2));
  const SD = await import('../lib/sound.mjs');
  await SD.soundBuild(T, { noMux: true });
  const ap = JSON.parse(fs.readFileSync(path.join(TD, 'sound', 'sound.applied.json'), 'utf8'));
  const ck = (n) => ap.checks.find((c) => c.name === n);
  ok('sound check "graphics still on their music hits" passes', ck('graphics still on their music hits')?.ok === true, ck('graphics still on their music hits')?.got);
  ok('music not moved off the beat map (offset kept)', Math.abs(ap.music.offset - -(timed.music.offset || 0)) < 1e-6, `${ap.music.offset}`);
  const hitsV = MB.strongHits(JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'music', `${timed.music.asset}.beats.json`), 'utf8'))).map((h) => h.t - ap.music.offset);
  const moved = ap.cues.filter((c) => c.onHit && !c.onHit.back), back = ap.cues.filter((c) => c.onHit?.back);
  ok('SFX placed on hits (each exactly on a strong hit)', moved.length >= 1 && moved.every((c) => hitsV.some((h) => Math.abs(h - c.hit) < 0.002)), `${moved.length} of ${ap.cues.length} cues: ${moved.map((c) => `${c.id}@${c.hit}`).join(', ')}`);
  // A hit under loud speech: on this fixture S11 (whoosh) moved onto the hit at 75.24 s measured 7.7 dB over the voice there
  // before the guard (2026-12-13). Now every cue moved onto a hit stays under the voice around its new time.
  // (S11 sits next to the S12 riser, so turning S11 down cannot get that spot under the voice: its move is undone instead.)
  const loudGot = ck('SFX under the voice')?.got || '', turned = moved.filter((c) => c.onHit.turnedDownDb > 0);
  ok('a hit under loud speech: the cue is turned down under the voice, or its move undone (old time) when other cues make the spot loud', turned.length + back.length >= 1 && turned.every((c) => c.measured.cueDb < c.measured.voiceDb) && back.every((c) => Math.abs(c.hit - c.onHit.from) < 0.002), [...turned.map((c) => `${c.id} -${c.onHit.turnedDownDb} dB → ${(c.measured.cueDb - c.measured.voiceDb).toFixed(1)} dB vs voice`), ...back.map((c) => `${c.id} back at ${c.hit} s`)].join(', '));
  ok('no cue moved onto a hit is named by "SFX under the voice"', moved.every((c) => !loudGot.split(/[;,]\s*/).some((part) => part.trim().split(' ')[0] === c.id)), loudGot);
  // Same spot without the riser (muted in cues.json): now only S11's own level counts, so it must stay on its hit, turned down
  const cjF = path.join(TD, 'sound', 'cues.json'), cj = JSON.parse(fs.readFileSync(cjF, 'utf8'));
  for (const c of cj.cues) if (c.role === 'riser') c.off = true;
  fs.writeFileSync(cjF, JSON.stringify(cj, null, 2));
  await SD.soundBuild(T, { noMux: true });
  const ap2 = JSON.parse(fs.readFileSync(path.join(TD, 'sound', 'sound.applied.json'), 'utf8'));
  const t2 = ap2.cues.filter((c) => c.onHit?.turnedDownDb > 0 && !c.onHit.back), got2 = ap2.checks.find((c) => c.name === 'SFX under the voice')?.got || '';
  ok('riser muted: the cue on a hit under loud speech stays on the hit, turned down under the voice', t2.length >= 1 && t2.every((c) => c.measured.cueDb < c.measured.voiceDb && hitsV.some((h) => Math.abs(h - c.hit) < 0.002)), t2.map((c) => `${c.id}@${c.hit} -${c.onHit.turnedDownDb} dB → ${(c.measured.cueDb - c.measured.voiceDb).toFixed(1)} dB vs voice`).join(', ') || 'none');
  ok('…and "SFX under the voice" names no cue that is on a hit', ap2.cues.filter((c) => c.onHit && !c.onHit.back).every((c) => !got2.split(/[;,]s*/).some((p) => p.trim().split(' ')[0] === c.id)), got2);
  // This fixture's raw conform voice (no polished voice) already fails two level checks with plain beat snapping (measured
  // 2026-12-13 on the same copy with snap: true: 'SFX under the voice', 'music ducks under speech'). M52 must add no other failure.
  const KNOWN = ['SFX under the voice', 'music ducks under speech'], bad = ap.checks.filter((c) => !c.ok);
  ok('no sound check fails beyond the two known fixture level failures', bad.every((c) => KNOWN.includes(c.name)) && ap.checks.length >= 8, bad.map((c) => `${c.name}: ${c.got}`).join('; ') || 'all pass');
} finally {
  if (!process.env.M52_KEEP) fs.rmSync(TD, { recursive: true, force: true });   // M52_KEEP=1 leaves the copy to look at
  fs.rmSync(REFDIR, { recursive: true, force: true });
}
ok('the original fixture is untouched', sha(path.join(SRC, 'project.json')) === guard.pj && sha(path.join(SRC, 'plan', 'beatmap.json')) === guard.plan && sha(path.join(SRC, 'plan', 'beatmap.timed.json')) === guard.timed && sha(path.join(SRC, 'gfx', 'spec.json')) === guard.spec);
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
