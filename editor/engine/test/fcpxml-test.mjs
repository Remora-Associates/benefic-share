// M11 test: read the exported FCPXML back with an independent parser (no code shared with the writer) and check it against the
// project and the finished MP4.
//   node engine/test/fcpxml-test.mjs [job]       (after: benefic export <job>)
// 1. structure: V1 gapless and as long as the cut, every graphic at its frame, every SFX hit within a sample of the mix, stems, markers.
// 2. frame-exact: for cuts not under a graphic, the source frame the XML points at (its asset start = the camera timecode, the clip
//    start, its rotation) is pulled from the camera original and must be the frame the export shows right after the cut
//    (and the export's frame before the cut must be the previous clip's last frame).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const JOB = process.argv[2] || '_test-raw';
const P = path.join(ROOT, 'projects', JOB);
const X = fs.readFileSync(path.join(P, 'exports', `${JOB}-resolve`, `${JOB}.fcpxml`), 'utf8');
const results = []; const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };

// a tiny XML reader: elements with attributes and children
function parse(xml) {
  const root = { name: '#root', attrs: {}, kids: [] }, stack = [root];
  const re = /<(\/?)([A-Za-z][\w-]*)([^>]*?)(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/g; let m;
  while ((m = re.exec(xml))) {
    if (!m[2]) continue;
    if (m[1]) { stack.pop(); continue; }
    const attrs = {}; for (const a of m[3].matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[a[1]] = a[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const el = { name: m[2], attrs, kids: [] }; stack[stack.length - 1].kids.push(el);
    if (!m[4]) stack.push(el);
  }
  return root;
}
const sec = (s) => { if (!s) return 0; const m = /^(-?\d+)(?:\/(\d+))?s$/.exec(s); if (!m) throw new Error(`bad time ${s}`); return Number(m[1]) / Number(m[2] || 1); };
const all = (el, name, out = []) => { for (const k of el.kids) { if (k.name === name) out.push(k); all(k, name, out); } return out; };
const doc = parse(X);
check('FCPXML 1.10, well formed enough to read', all(doc, 'fcpxml')[0]?.attrs.version === '1.10' && all(doc, 'sequence').length === 1);
const assets = new Map(all(doc, 'asset').map((a) => [a.attrs.id, { ...a.attrs, src: decodeURIComponent(all(a, 'media-rep')[0].attrs.src.replace(/^file:\/\/\//, '')) }]));
check('every asset file exists', [...assets.values()].every((a) => fs.existsSync(a.src)), `${assets.size} assets`);
const seq = all(doc, 'sequence')[0], fmt = new Map(all(doc, 'format').map((f) => [f.attrs.id, f.attrs])), sf = fmt.get(seq.attrs.format);
const fps = 1 / sec(sf.frameDuration);
const spine = all(seq, 'spine')[0].kids.filter((k) => k.name === 'asset-clip');
// absolute positions: a connected clip's offset is in its parent's source time
const items = [];
for (const p of spine) {
  const po = sec(p.attrs.offset), ps = sec(p.attrs.start);
  items.push({ lane: 0, ref: p.attrs.ref, at: po, dur: sec(p.attrs.duration), start: ps, name: p.attrs.name, el: p });
  for (const k of p.kids.filter((x) => x.name === 'asset-clip')) items.push({ lane: Number(k.attrs.lane), ref: k.attrs.ref, at: po + sec(k.attrs.offset) - ps, dur: sec(k.attrs.duration), start: sec(k.attrs.start), name: k.attrs.name, el: k });
}
const tl = JSON.parse(fs.readFileSync(path.join(P, 'timeline.json'), 'utf8')), T = tl.frames / fps;
const v1 = items.filter((i) => i.lane === 0);
let gapless = true; v1.forEach((c, i) => { if (Math.abs(c.at - (i ? v1[i - 1].at + v1[i - 1].dur : 0)) > 1e-6) gapless = false; });
check('V1 is gapless and as long as the cut', gapless && Math.abs(v1.at(-1).at + v1.at(-1).dur - T) < 1e-6 && Math.abs(sec(seq.attrs.duration) - T) < 1e-6, `${v1.length} clips, ${T.toFixed(3)} s`);
const spec = JSON.parse(fs.readFileSync(path.join(P, 'gfx', 'spec.json'), 'utf8'));
const gfx = items.filter((i) => i.lane > 0 && /^B\d+/.test(i.name));
const badG = spec.graphics.filter((g) => { const it = gfx.find((x) => x.name.startsWith(g.id)); return !it || Math.abs(it.at - g.on) > 0.5 / fps || Math.abs(it.dur - (g.off - g.on)) > 0.5 / fps; });
check('every graphic on its frame (V2+)', !badG.length && gfx.length === spec.graphics.length, badG.length ? badG.map((g) => g.id).join(', ') : `${gfx.length} graphics`);
const ap = JSON.parse(fs.readFileSync(path.join(P, 'sound', 'sound.applied.json'), 'utf8'));
const sfx = items.filter((i) => i.el.attrs.audioRole === 'effects');
const badS = ap.cues.filter((c) => { const it = sfx.find((x) => x.name.startsWith(c.id + ' ')); if (!it) return true; const fileStartAt = it.at - it.start; return Math.abs(fileStartAt - c.start) > 1 / 48000 + 1e-9; });
check('every SFX lands where the mix has it', !badS.length && sfx.length === ap.cues.length, badS.length ? `${badS.length} off: ${badS.slice(0, 3).map((c) => c.id).join(', ')}` : `${sfx.length} SFX, file starts within a sample of the mix`);
const gains = sfx.every((it) => { const c = ap.cues.find((q) => it.name.startsWith(q.id + ' ')); const v = all(it.el, 'adjust-volume')[0]; return v && Math.abs(parseFloat(v.attrs.amount) - (c.gainDb + ap.masterGainDb)) < 0.01; });
check('SFX levels = the mix (cue gain + master gain)', gains);
const stems = items.filter((i) => ['Voice (final)', 'Music (ducked)'].includes(i.name));
check('voice and music stems span the whole timeline', stems.length === 2 && stems.every((s) => Math.abs(s.at) < 1e-6 && Math.abs(s.dur - T) < 1e-6));
check('camera sound on V1 is muted', v1.every((c) => all(c.el, 'adjust-volume')[0]?.attrs.amount === '-96dB'));
check('markers for graphics, the drop and notes', all(seq, 'marker').length >= spec.graphics.length, `${all(seq, 'marker').length} markers`);

// frame-exact at the cuts, through the XML's own numbers
const ff = (args) => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { maxBuffer: 1 << 26 }).stdout;
const W = 36, H = 64;
const exp = ff(['-i', path.join(P, 'exports', `${JOB}-shorts.mp4`), '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-']);
const EF = (i) => exp.subarray(i * W * H, (i + 1) * W * H);
const md = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const srcFrame = (clip, which) => {   // which: 'first' | 'last'
  const a = assets.get(clip.ref), af = fmt.get(a.format), afps = 1 / sec(af.frameDuration);
  const tr = all(clip.el, 'adjust-transform')[0]?.attrs || {}, rot = Number(tr.rotation || 0);
  const vf = { 0: '', 90: 'transpose=2,', 180: 'hflip,vflip,', 270: 'transpose=1,' }[((rot % 360) + 360) % 360];
  const frame = Math.round((clip.start - sec(a.start)) * afps) + (which === 'last' ? Math.round(clip.dur * afps) - 1 : 0);   // media frame index (from the file's first frame)
  return ff(['-ss', ((frame - 0.25) / afps).toFixed(4), '-i', a.src, '-frames:v', '1', '-vf', `${vf}scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=area,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,format=gray`, '-f', 'rawvideo', '-']);
};
const under = (t) => spec.graphics.some((g) => t >= g.on - 0.3 && t <= g.off + 0.3);
let judged = 0, okN = 0; const bad = [];
for (let i = 1; i < v1.length; i++) {
  const c = v1[i], p = v1[i - 1], k = Math.round(c.at * fps);
  if (under(c.at)) continue;
  const nw = srcFrame(c, 'first'), old = srcFrame(p, 'last');
  if (md(nw, old) < 4) continue;
  judged++;
  const after = md(EF(k), nw) < md(EF(k), old), before = md(EF(k - 1), old) < md(EF(k - 1), nw);
  if (after && before) okN++; else bad.push(`${c.at.toFixed(2)} s`);
}
check('the XML points at the exact frames the MP4 shows at each cut', judged >= 5 && okN === judged, `${okN}/${judged} cuts (camera timecode ${assets.get(v1[0].ref).start} = ${(sec(assets.get(v1[0].ref).start)).toFixed(2)} s)${bad.length ? `; off at ${bad.join(', ')}` : ''}`);
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed.`);
process.exit(fails ? 1 : 0);
