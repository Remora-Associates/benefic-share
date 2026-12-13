// M42 Instagram safe-zone check:   node engine/test/m42-safezone-test.mjs
//   zones at 1080×1920 (top 220, bottom 420, right-hand buttons); a planted caption under the buttons FAILS, a graphic in
//   the right-hand buttons and one in the top bar FAIL; captions in a row are one entry; the red-zone sheet is drawn on
//   a "social copy"; QA (a real run) lists the safe-zone fail and (M41) a misheard caption name as FAILs.
// Throwaway job projects/_test-m42 (media hard-linked, JSON copied from _m15-gfx, which is compared after).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let fails = 0; const ok = (name, cond, got = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `: ${got}` : ''}`); if (!cond) fails++; };
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const SRC = path.join(ROOT, 'projects', '_m15-gfx'), J = '_test-m42', JD = path.join(ROOT, 'projects', J);
const guard = sha(path.join(SRC, 'gfx', 'spec.json')) + sha(path.join(SRC, 'project.json'));
fs.rmSync(JD, { recursive: true, force: true });
const LINK = (r) => /\.(mp4|wav|webm|mov|jpg|png)$/i.test(r);   // media read-only here (QA writes only qa/ and reports)
const walk = (from, to, rel = '') => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (!rel && ['qa', 'exports', 'proxies'].includes(e.name)) continue; const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b); } };
walk(SRC, JD);
const pj = JSON.parse(fs.readFileSync(path.join(JD, 'project.json'), 'utf8')); pj.job = J; fs.writeFileSync(path.join(JD, 'project.json'), JSON.stringify(pj, null, 2));
const specF = path.join(JD, 'gfx', 'spec.json');

try {
  const SZ = await import('../lib/safezone.mjs');
  const Z = SZ.zonesFor(1080, 1920);
  ok('Instagram zones at 1080×1920: top 220, bottom 420, right-hand buttons', Z[0].h === 220 && Z[1].y === 1500 && Z[1].h === 420 && Z[2].x === 950 && Z[2].y === 960 && Z[2].y + Z[2].h === 1500, JSON.stringify(Z.map((z) => [z.id, z.x, z.y, z.w, z.h])));
  const base = await SZ.zoneIssues(J);
  // BE8 (2026-12-11): this used to expect "2 captions just inside the bottom zone": true of the fixture built before M42
  // moved 9:16 captions above 1920 − 428 px. The fixture is rebuilt by other tests (studio-gfx / m16-studio), so it now
  // carries the M42 placement and has no caption in a zone; the check is that the placement keeps every box out.
  const capBoxes = JSON.parse(fs.readFileSync(specF, 'utf8')).captions?.phrases?.map((p) => p.box).filter(Boolean) || [];
  const lowest = Math.max(...capBoxes.map((b) => b.y + b.h));
  ok('the fixture as built (M42 caption line): no caption in a zone, every caption box above 1920 − 420', base.length === 0 && capBoxes.length > 0 && lowest <= 1500, `${base.length} issue(s); ${capBoxes.length} caption boxes, lowest bottom ${Math.round(lowest)} px`);

  const spec = JSON.parse(fs.readFileSync(specF, 'utf8'));
  const p0 = spec.captions.phrases[0]; p0.box = { ...p0.box, y: 1640 };                  // under the buttons
  for (const p of spec.captions.phrases.slice(5, 9)) p.box = { ...p.box, y: 1600 };       // four in a row
  const gR = spec.graphics.find((g) => !g.panel && g.layout !== 'full' && g.treatment !== 'fullscreen'); gR.placed = { ...gR.placed, x: 960, y: 1100, w: 110, h: 200 };
  const gT = spec.graphics.filter((g) => !g.panel && g.layout !== 'full' && g.treatment !== 'fullscreen')[1]; gT.placed = { ...gT.placed, y: 60 };
  spec.captions.phrases[2].words[0].text = 'Novitsky';   // M41 in the same QA run
  fs.writeFileSync(specF, JSON.stringify(spec, null, 2));
  fs.writeFileSync(path.join(JD, 'glossary.txt'), 'Novitckii = Novitski, Novitsky\n');
  const iss = await SZ.zoneIssues(J);
  ok('a planted caption under the buttons FAILS', iss.some((x) => x.sev === 'fail' && x.zone === 'bottom' && /cap-w0/.test(x.msg)), iss.map((x) => x.msg.slice(0, 70)).join(' | '));
  ok('four captions in a row are one entry', iss.some((x) => x.n === 4), iss.filter((x) => x.run).map((x) => x.n).join(','));
  ok('a graphic in the right-hand buttons FAILS', iss.some((x) => x.zone === 'right' && x.msg.includes(gR.id)));
  ok('a graphic in the top bar FAILS', iss.some((x) => x.zone === 'top' && x.msg.includes(gT.id)));

  // the red-zone sheet on a "social copy" (the first 8 s)
  const ex = path.join(JD, 'exports'); fs.mkdirSync(ex, { recursive: true });
  const soc = path.join(ex, `${J}-shorts-social.mp4`);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(JD, 'conform', 'cut-mix.mp4'), '-t', '8', '-c:v', 'libx264', '-crf', '24', '-c:a', 'aac', soc]);
  const sh = await SZ.zoneSheet(J, { file: soc, out: soc.replace(/\.mp4$/, '-safezone.jpg') });
  ok('the red-zone sheet is made beside the social copy', sh.sheet && fs.existsSync(sh.sheet) && /-social-safezone\.jpg$/.test(sh.sheet) && sh.frames.length >= 2, `${sh.frames.length} frames`);
  const tile = path.join(JD, 'qa', 'safezone', '000.jpg');
  const px = spawnSync('ffmpeg', ['-v', 'error', '-i', tile, '-vf', 'crop=iw:8:0:4,scale=8:1,format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 16 }).stdout;
  ok('the top bar is drawn red on the frames', px.length >= 3 && px[0] > px[1] + 60 && px[0] > px[2] + 60, [...px.slice(0, 3)].join('/'));

  // a real QA run: both new checks in qa-report.md
  const { qaRun } = await import('../lib/qa.mjs');
  const q = await qaRun(J);
  const rep = fs.readFileSync(q.report, 'utf8');
  ok('QA fails on the safe zone', !q.pass && /safe-zone/.test(rep) && /cap-w0/.test(rep), `${q.fails} fail(s)`);
  ok('QA fails on the misheard caption (M41)', /spelling/.test(rep) && /"Novitsky" should be spelled "Novitckii"/.test(rep));
} finally {
  if (!process.env.M42_KEEP) fs.rmSync(JD, { recursive: true, force: true });
}
ok('the fixture job is untouched', sha(path.join(SRC, 'gfx', 'spec.json')) + sha(path.join(SRC, 'project.json')) === guard);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
