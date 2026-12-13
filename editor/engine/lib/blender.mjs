// The Studio's Blender page (#/blender): the latest renders in OS SYSTEM\BLENDER\renders (stand-alone renders and the
// ones made for a storyboard) plus every shot a RUBRIC Storyboards board marks "Blender: make / have".
// Read-only: nothing in BLENDER or Storyboards is changed. settings.json "blender": { "dir" } overrides the folder.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FFMPEG, readJSON, ensureDir, exists, runOk } from './util.mjs';
import { sbConfig } from './storyboards.mjs';

export async function blenderConfig() {
  const s = (await readJSON(path.join(ROOT, 'settings.json'))) || {};
  const dir = process.env.BENEFIC_BLENDER_DIR || s.blender?.dir || 'Z:\\Remora Associates\\CLAUDE CODE\\OS SYSTEM\\BLENDER';
  return { dir, renders: path.join(dir, 'renders'), storyboards: path.join(dir, 'storyboards') };
}

const VIDEO = new Set(['.mp4', '.webm', '.mov']), STILL = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const aspectOf = (n) => (/9x16|vertical/i.test(n) ? '9:16' : /16x9|landscape/i.test(n) ? '16:9' : /1x1|square/i.test(n) ? '1:1' : null);
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const rel = (base, f) => path.relative(base, f).split(path.sep).join('/');

// Which animation made a file: the template token in its name (<slug>_arc_…, <slug>_flap_…); a book folder with no token
// is the book turntable; any other folder is its own animation (hot-take, guess-less).
const ANIMS = [
  { id: 'arc-throw', re: /_arc[_.]/i, name: 'Old Books, New Inbox: arc-throw opener', board: 'old-books-new-inbox' },
  { id: 'flap-reveal', re: /_flap[_.]/i, name: 'Old Books, New Inbox: flap reveal', board: 'flap-reveal' },
  { id: 'doodle', re: /_doodle[_.]/i, name: 'Doodle', board: null },
];
const titleCase = (s) => s.replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
function animOf(name, slug, isBook) {
  const a = ANIMS.find((x) => x.re.test(name)); if (a) return a;
  if (isBook) return { id: 'book-turntable', name: 'Book turntable', board: 'book-turntable' };
  return { id: slug, name: titleCase(slug), board: slug };
}

/** One render folder (renders/<slug>/), split by animation: each part's files as playable previews, masters (.mov), PNG sequences and stills. */
async function scanFolder(R, slug, isBook) {
  const dir = path.join(R, slug), all = await scanFiles(R, dir);
  const parts = new Map();
  for (const it of all) { const a = animOf(it.name, slug, isBook); if (!parts.has(a.id)) parts.set(a.id, { anim: a, items: [] }); parts.get(a.id).items.push(it); }
  return [...parts.values()].map(({ anim, items }) => describe(R, dir, slug, anim, items)).filter(Boolean);
}
async function scanFiles(R, dir) {
  const items = [];
  for (const d of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const f = path.join(dir, d.name), st = await fsp.stat(f).catch(() => null); if (!st) continue;
    const ext = path.extname(d.name).toLowerCase();
    if (d.isDirectory()) {
      const pngs = (await fsp.readdir(f).catch(() => [])).filter((x) => STILL.has(path.extname(x).toLowerCase())).sort();
      if (!pngs.length) continue;
      let last = st.mtimeMs; try { last = Math.max(last, fs.statSync(path.join(f, pngs[pngs.length - 1])).mtimeMs); } catch {}
      items.push({ kind: 'frames', name: d.name, rel: rel(R, f), frames: pngs.length, mid: rel(R, path.join(f, pngs[Math.floor(pngs.length / 2)])), mtime: last, aspect: aspectOf(d.name) });
    } else if (VIDEO.has(ext)) {
      const playable = ext !== '.mov';   // ProRes 4444 masters do not play in a browser: their preview .mp4 does
      items.push({ kind: playable ? 'video' : 'master', name: d.name, rel: rel(R, f), size: st.size, mtime: st.mtimeMs, aspect: aspectOf(d.name) });
    } else if (STILL.has(ext)) items.push({ kind: 'still', name: d.name, rel: rel(R, f), size: st.size, mtime: st.mtimeMs, aspect: aspectOf(d.name), check: /_check\./i.test(d.name) });
  }
  return items;
}
function describe(R, dir, slug, anim, items) {
  if (!items.length || items.every((x) => x.check)) return null;
  const updated = Math.max(...items.map((x) => x.mtime));
  const newest = (k) => items.filter((x) => x.kind === k).sort((a, b) => b.mtime - a.mtime)[0];
  const preview = newest('video'), frames = newest('frames'), master = newest('master'), stills = items.filter((x) => x.kind === 'still' && !x.check).sort((a, b) => b.mtime - a.mtime), still = stills.find((x) => /hero/i.test(x.name)) || stills[0];
  return {
    id: `${slug}::${anim.id}`, slug, anim: anim.id, animName: anim.name, animBoard: anim.board, folder: rel(path.dirname(R), dir), updated: new Date(updated).toISOString(), items: items.sort((a, b) => b.mtime - a.mtime),
    preview: preview?.rel || null, master: master?.rel || null,
    poster: frames?.mid || still?.rel || null,   // a PNG frame or still if there is one; else the Studio makes one (blenderPoster)
    posterFrom: frames || still ? null : (preview || master)?.rel || null,
    alpha: !!(frames || master), aspect: (preview || master || frames || still)?.aspect || null,
    test: slug.startsWith('_'),
  };
}

/** Every "Blender" bullet on the RUBRIC Storyboards boards: { project, shot, state make|have, text, render }. */
async function boardNeeds() {
  let SB; try { SB = await sbConfig(); } catch { return { needs: [], projects: [] }; }
  const needs = [], projects = [];
  for (const d of await fsp.readdir(SB.projects, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    const p = await readJSON(path.join(SB.projects, d.name, 'project.json')).catch(() => null); if (!p) continue;
    projects.push({ id: d.name, title: p.title || d.name, kind: p.kind || null, updated: p.updated || null });
    (p.board || []).forEach((s, i) => {
      const b = (s.bullets || []).find((x) => x.label === 'Blender'); if (!b || /^none/i.test(b.text || '')) return;
      const text = String(b.text || ''), state = /^have:/i.test(text) ? 'have' : /^make:/i.test(text) ? 'make' : 'note';
      const src = (s.bullets || []).find((x) => x.label === 'Source' && /^Blender/i.test(x.text || ''))?.text || null;
      const ref = (text.match(/(?:BLENDER[\\/])?renders[\\/]([^\\/ (]+)/i) || [])[1] || null;           // have: BLENDER/renders/<slug>/...
      const tpl = (text.match(/storyboards[\\/]([^\\/ ()]+)/i) || [])[1] || null;                      // make: ... (storyboards/<name>)
      const book = (text.match(/BLENDER[\\/]books[\\/]([^\\/ (]+)/i) || [])[1] || null;                 // needs a cover in BLENDER/books/<slug>
      needs.push({ project: d.name, projectTitle: (p.title || d.name).replace(/^Storyboard - /, ''), updated: p.updated || null,
        shot: i + 1, shotId: s.id || null, title: s.title || '', start: s.start ?? s.t ?? null, end: s.end ?? null,
        still: s.file ? `${d.name}/${s.file}` : null, state, text: text.replace(/^(have|make):\s*/i, ''), source: src, ref, tpl, book });
    });
  }
  return { needs, projects };
}

/** The whole page: renders grouped by animation (newest group first), each tied to the boards that use it; then the boards' Blender shots. */
export async function blenderOverview() {
  const C = await blenderConfig(), installed = exists(C.renders);
  const books = new Set((await fsp.readdir(path.join(C.dir, 'books'), { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory()).map((d) => d.name));
  const renders = [];
  for (const d of await fsp.readdir(C.renders, { withFileTypes: true }).catch(() => [])) if (d.isDirectory()) renders.push(...(await scanFolder(C.renders, d.name, books.has(d.name))));
  const { needs, projects } = await boardNeeds();
  const bTpl = new Set((await fsp.readdir(C.storyboards, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name));
  for (const r of renders) { r.boards = []; r.blenderStoryboard = r.animBoard && bTpl.has(r.animBoard) ? r.animBoard : null; }
  // a folder can hold several animations (_sample): pick the one the text names (…_arc_png, flap), else the newest
  const pick = (slug, text = '') => {
    const L = renders.filter((r) => r.slug === slug); if (!L.length) return null;
    const a = ANIMS.find((x) => x.re.test(text) || new RegExp(x.id, 'i').test(text));
    return (a && L.find((r) => r.anim === a.id)) || L.sort((x, y) => y.updated.localeCompare(x.updated))[0];
  };
  const link = (r, x) => { if (r && !r.boards.some((b) => b.project === x.project && b.shot === x.shot)) r.boards.push(x); };
  for (const n of needs) {
    const r = pick(n.ref, n.text) || pick(n.tpl, n.text) || (n.book && pick(n.book, `${n.text} ${n.source || ''}`)) || null;
    n.render = r ? r.id : null;
    if (r) link(r, { project: n.project, title: n.projectTitle, shot: n.shot, state: n.state });
  }
  // a Storyboards board made for a Blender animation itself (hot-take-opener ↔ renders/hot-take)
  for (const p of projects) { const r = pick(p.id) || pick(p.id.replace(/-(opener|loop|animation|anim)$/, '')); if (r) link(r, { project: p.id, title: p.title, shot: null, state: 'board' }); }
  for (const r of renders) r.origin = r.boards.length ? 'storyboard' : 'standalone';
  renders.sort((a, b) => b.updated.localeCompare(a.updated));
  const groups = new Map();
  for (const r of renders) {
    if (!groups.has(r.anim)) groups.set(r.anim, { id: r.anim, name: r.animName, board: r.blenderStoryboard, updated: r.updated, count: 0, tests: 0 });
    const g = groups.get(r.anim); if (r.test) g.tests++; else g.count++;
  }
  needs.sort((a, b) => (a.state === b.state ? String(b.updated).localeCompare(String(a.updated)) || a.shot - b.shot : a.state === 'make' ? -1 : 1));
  return { dir: C.dir, installed, groups: [...groups.values()], renders, needs, sbUrl: (await sbConfig().catch(() => null))?.url || null };
}

/** A poster for a render with no PNG frame (a .mp4 / .mov only): one frame at 40 %, cached in .cache/blender-posters. */
const busy = new Map();
export async function blenderPoster(relPath) {
  const C = await blenderConfig(), src = path.resolve(C.renders, relPath);
  const r = path.relative(C.renders, src); if (!r || r.startsWith('..') || path.isAbsolute(r) || !exists(src)) return null;
  const out = path.join(ROOT, '.cache', 'blender-posters', `${slugify(r)}.png`);
  if (exists(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) return out;
  if (!busy.has(out)) busy.set(out, (async () => {
    await ensureDir(path.dirname(out));
    const pr = await runOk(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], 'probe').catch(() => null);
    const d = Number(pr?.stdout?.trim()) || 2;
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', (d * 0.4).toFixed(2), '-i', src, '-frames:v', '1', '-vf', 'scale=480:-2', out], 'poster');
  })().catch(() => {}).finally(() => busy.delete(out)));
  await busy.get(out);
  return exists(out) ? out : null;
}
