// M42 Instagram safe-zone check: what the app covers on a 9:16 reel (the top bar, the caption + buttons at the bottom,
// the like / comment / share column on the right), measured against where Benefic put every caption and graphic.
//   benefic safezone <job> [--file exports/x.mp4] [--platform instagram|tiktok|shorts]
//     → qa/safezone.jpg (frames of the video with the app's zones in red) + the boxes that sit in a zone
// QA runs the box check every time (a caption or card in a zone = FAIL); export runs both on the -social.mp4 copy.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { FFMPEG, BeneficError, runOk, readJSON, exists, ensureDir } from './util.mjs';
import { projectDir } from './project.mjs';
import { SAFE_ZONES } from './gfx.mjs';

/** The app's zones in px for a W×H frame: top, bottom, and the right-hand button column (from the middle of the frame
 *  down to the bottom zone). Measured at 1080×1920 (gfx.mjs SAFE_ZONES), scaled. */
export function zonesFor(W, H, platform = 'instagram') {
  const z = SAFE_ZONES[platform] || SAFE_ZONES.instagram, k = W / 1080;
  return [
    { id: 'top', what: `top bar (${z.top} px)`, x: 0, y: 0, w: W, h: Math.round(z.top * k) },
    { id: 'bottom', what: `caption and buttons at the bottom (${z.bottom} px)`, x: 0, y: H - Math.round(z.bottom * k), w: W, h: Math.round(z.bottom * k) },
    { id: 'right', what: `like / comment / share buttons (right ${z.right} px)`, x: W - Math.round(z.right * k), y: Math.round(H * 0.5), w: Math.round(z.right * k), h: H - Math.round(z.bottom * k) - Math.round(H * 0.5) },
  ];
}
const inter = (a, b) => ({ w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) });

/** Boxes in a zone, from gfx/spec.json: caption phrases (box over s..e) and graphics that sit on the picture (placed
 *  box over on..off). Full-frame panels are left to the graphics check (it measures their text against the safe area).
 *  A box counts as in a zone when ≥ 24 px (at 1080 wide) of it is inside, both ways. */
export async function zoneIssues(job, { platform = 'instagram', duration = Infinity } = {}) {
  const spec = await readJSON(path.join(projectDir(job), 'gfx', 'spec.json'));
  if (!spec || !(spec.H > spec.W)) return [];   // 9:16 only
  const Z = zonesFor(spec.W, spec.H, platform), min = 24 * (spec.W / 1080), out = [];
  const test = (box, t, t2, label) => {
    if (!box || !(box.w > 0) || t >= duration) return;
    for (const z of Z) { const o = inter(box, z); if (o.w >= min && o.h >= min) out.push({ sev: 'fail', t, t2, zone: z.id, label, depth: Math.round(z.id === 'right' ? o.w : o.h), msg: `${label} is under ${platform === 'instagram' ? 'Instagram' : platform}'s ${z.what}: ${Math.round(o.w)}×${Math.round(o.h)} px of it (box ${box.x},${box.y} ${box.w}×${box.h}); move it up / in` }); }
  };
  const caps = [];
  for (const p of spec.captions?.phrases || []) { const n = out.length; test(p.box, p.s ?? 0, p.e ?? null, `caption ${p.id} "${(p.words || []).map((w) => w.text).join(' ').slice(0, 40)}"`); caps.push(...out.splice(n)); }
  // captions in a row in the same zone: one entry (first .. last), not one per phrase
  for (const c of caps) {
    const last = out[out.length - 1];
    if (last?.run && last.zone === c.zone && c.t - (last.t2 ?? last.t) < 1.5) { last.t2 = c.t2 ?? c.t; last.n++; last.depth = Math.max(last.depth, c.depth); last.msg = `${last.n} captions in a row (${last.first} … ${c.label}) are under ${platform === 'instagram' ? 'Instagram' : platform}'s ${c.zone === 'bottom' ? 'bottom caption and buttons' : c.zone === 'top' ? 'top bar' : 'right-hand buttons'}, up to ${last.depth} px into it; move the captions up / in`; }
    else out.push({ ...c, run: true, n: 1, first: c.label });
  }
  for (const g of spec.graphics || []) {
    if (g.panel || g.layout === 'full' || g.treatment === 'fullscreen') continue;
    test(g.placed, g.on ?? 0, g.off ?? null, `graphic ${g.id} (${g.template || g.kind})`);
  }
  return out;
}

/** The red-zone sheet: up to 24 frames (each caption's middle and each graphic's, else every 2 s) with the zones drawn. */
export async function zoneSheet(job, { file = null, platform = 'instagram', out = null } = {}) {
  const pDir = projectDir(job), spec = await readJSON(path.join(pDir, 'gfx', 'spec.json'));
  const vid = file ? path.resolve(pDir, file) : ['conform/cut-mix.mp4', 'conform/cut-gfx.mp4'].map((f) => path.join(pDir, f)).find(exists);
  if (!vid || !exists(vid)) throw new BeneficError('No video to check', `benefic safezone ${job} --file exports/<name>.mp4`);
  const P = JSON.parse((await runOk(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', vid], 'probe')).stdout);
  const W = P.streams[0].width, H = P.streams[0].height, dur = Number(P.format.duration) || 0;
  if (!(H > W)) return { file: vid, sheet: null, note: 'not a 9:16 video: no app zones to check' };
  const issues = await zoneIssues(job, { platform, duration: dur });
  let ts = [...issues.map((x) => x.t + 0.3), ...(spec?.captions?.phrases || []).map((p) => (p.s + p.e) / 2), ...(spec?.graphics || []).map((g) => (g.on + g.off) / 2)].filter((t) => t > 0 && t < dur - 0.05);
  if (!ts.length) ts = Array.from({ length: Math.max(1, Math.floor(dur / 2)) }, (_, i) => i * 2 + 1).filter((t) => t < dur);
  ts = [...new Set(ts.map((t) => +t.toFixed(1)))].sort((a, b) => a - b);
  const bad = new Set(issues.map((x) => +(x.t + 0.3).toFixed(1)));
  if (ts.length > 24) { const keep = ts.filter((t) => bad.has(t)), rest = ts.filter((t) => !bad.has(t)), step = Math.ceil(rest.length / Math.max(1, 24 - keep.length)); ts = [...keep, ...rest.filter((_, i) => i % step === 0)].slice(0, 24).sort((a, b) => a - b); }
  const Z = zonesFor(W, H, platform), dir = await ensureDir(path.join(pDir, 'qa', 'safezone')), tiles = [];
  for (const f of await fsp.readdir(dir)) await fsp.rm(path.join(dir, f), { force: true });
  const boxes = Z.map((z) => `drawbox=x=${z.x}:y=${z.y}:w=${z.w}:h=${z.h}:color=red@0.38:t=fill,drawbox=x=${z.x}:y=${z.y}:w=${z.w}:h=${z.h}:color=red@0.9:t=4`).join(',');
  for (let i = 0; i < ts.length; i++) {
    const f = path.join(dir, `${String(i).padStart(3, '0')}.jpg`);
    await runOk(FFMPEG, ['-v', 'error', '-y', '-ss', String(ts[i]), '-i', vid, '-frames:v', '1', '-vf', `${boxes},scale=270:-2`, '-q:v', '4', f], 'zone frame').catch(() => null);
    if (exists(f)) tiles.push(f);
  }
  const sheet = out || path.join(pDir, 'qa', 'safezone.jpg'), cols = Math.min(8, tiles.length), rows = Math.ceil(tiles.length / cols);
  if (tiles.length) await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=6:margin=6:color=white`, '-frames:v', '1', '-q:v', '3', sheet], 'zone sheet');
  return { file: vid, sheet: tiles.length ? sheet : null, frames: ts, issues, size: `${W}x${H}`, platform };
}

export function formatZones(r, job) {
  if (!r.sheet) return `${job}: ${r.note || 'no frames'}`;
  const L = [`${job}: ${r.issues.length ? `FAIL (${r.issues.length})` : 'PASS'}: ${r.platform} zones on ${path.basename(r.file)} (${r.size})`, `Sheet (zones in red): ${r.sheet}`];
  for (const x of r.issues) L.push(`  FAIL ${x.t.toFixed(1)} s: ${x.msg}`);
  if (!r.issues.length) L.push('  Every caption and on-picture graphic is clear of the app. NEEDS A LOOK: the sheet, for text inside full-frame cards and B-roll.');
  return L.join('\n');
}
