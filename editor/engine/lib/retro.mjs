// M38 retro archive footage: script lines → archive.org films (public domain first) → frame sheets → the user's picks →
// only the seconds needed, each inside its one shot, bars cropped, frame filled (9:16 by default), no original sound,
// small subtitles → rough cut + clean clips + shot list with licences. From Artem Novitckii's "Claude + Internet Archive".
//   benefic retro <name> --script <file.txt>        start: one narration line per line → retro/<name>/lines.json
//   (Claude writes lines[].looks: 2-3 real things a camera could have filmed 1920-1970)
//   benefic retro <name> --search                   find films per line → candidates.md, one different film per line
//   benefic retro <name> --survey [--line 3]        36 frames from each line's film → survey/line-N.jpg (times on them)
//   (Claude writes lines[].shots: [t, t, t]: 3 different shots that fit the line; no titles, logos, black, damage)
//   benefic retro <name> --frames                   sharp frames → sheet.jpg (1A 1B 1C / 2A …) + picks.md; the user picks
//   benefic retro <name> --cut --pick 1A,2B,3C      the rough cut (+ --format 16:9, --crop 3C=0.3, --to-library)
// archive.org needs no key. Generic User-Agent, at most 3 requests at once, 3 tries, waits on 429.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, FFMPEG, PATHS, STORAGE_ENV, BeneficError, runOk, run, readJSON, readJSONStrict, writeJSON, exists, ensureDir, log, pool, sleep, slug } from './util.mjs';
import { PY } from './stt.mjs';

const UA = 'BeneficArchive/1.0 (personal video editor)';
const FONTS = path.join(ROOT, 'assets', 'fonts');
export const RETRO_DIR = process.env.BENEFIC_RETRO_DIR || path.join(ROOT, 'retro');
export const COLLECTIONS = { prelinger: 'Prelinger Archives (ads, factory and school films)', universal_newsreels: 'Universal Newsreels 1929-67', FedFlix: 'US government films', nasa: 'NASA' };
export const CREDIT = 'Archival footage supplied by Internet Archive (at archive.org)';
const WORDS_PER_SEC = 2, MIN_SEC = 3, FPS = 24;
const dirOf = (name) => path.join(RETRO_DIR, slug(name));
const linesFile = (name) => path.join(dirOf(name), 'lines.json');
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---------- archive.org, politely ----------
async function http(url, { json = true, tries = 3 } = {}) {
  let last;
  for (let k = 0; k < tries; k++) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 45000);
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: ac.signal });
      if (r.status === 429) { last = new Error('HTTP 429'); await sleep(5000 * (k + 1)); continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return json ? await r.json() : Buffer.from(await r.arrayBuffer());
    } catch (e) { last = e; await sleep(1500 * (k + 1)); } finally { clearTimeout(t); }
  }
  throw new BeneficError(`archive.org: ${last?.message || 'failed'} (${url})`, 'archive.org is sometimes slow: run the same command again.');
}

/** Licence class from licenseurl: pd (public domain / CC0), by (credit), nc/nd (not for this), none (nothing listed). */
export function licenceOf(url) {
  const u = String(url || '').toLowerCase();
  if (!u) return { cls: 'none', label: 'no licence listed' };
  if (/publicdomain|\/zero\/|cc0|\/mark\//.test(u)) return { cls: 'pd', label: /zero|cc0/.test(u) ? 'CC0' : 'Public Domain' };
  if (/-nd|nd\//.test(u)) return { cls: 'nd', label: 'NoDerivatives (cannot be cut)' };
  if (/-nc|nc\//.test(u)) return { cls: 'nc', label: 'NonCommercial' };
  if (/\/by/.test(u)) return { cls: 'by', label: 'Attribution (credit them)' };
  return { cls: 'none', label: `unclear (${url})` };
}
const usable = (cls, allow) => cls === 'pd' || cls === 'by' || (allow && cls === 'none');

async function search(q, rows = 40) {
  const fl = ['identifier', 'title', 'year', 'date', 'licenseurl', 'subject', 'description', 'downloads', 'collection'].map((f) => `fl[]=${f}`).join('&');
  const j = await http(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&${fl}&rows=${rows}&page=1&output=json&sort[]=downloads+desc`);
  return j.response?.docs || [];
}
const txt = (v) => (Array.isArray(v) ? v.join('; ') : String(v || '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const terms = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['the', 'and', 'with', 'for', 'from', 'into', 'its', 'are'].includes(w));

/** archive.org thumbnails: "<id>.thumbs/<id>_000480.jpg" = the second number, but late: the real moment is about a tenth of the gap earlier. */
function thumbsOf(id, files) {
  const raw = files.filter((f) => f.format === 'Thumbnail').map((f) => ({ name: f.name, n: Number((f.name.match(/_(\d+)\.jpg$/i) || [])[1]) })).filter((x) => Number.isFinite(x.n)).sort((a, b) => a.n - b.n);
  if (raw.length < 3) return [];
  const gaps = raw.slice(2).map((x, i) => x.n - raw[i + 1].n).sort((a, b) => a - b), gap = gaps[Math.floor(gaps.length / 2)] || 30;
  return raw.map((x) => ({ t: +Math.max(0, x.n - gap / 10).toFixed(1), url: `https://archive.org/download/${id}/${encodeURI(x.name)}` }));
}

const metaCache = new Map();
export async function filmMeta(id) {
  if (metaCache.has(id)) return metaCache.get(id);
  const j = await http(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  const m = j.metadata || {}, files = j.files || [];
  const mp4 = files.filter((f) => /\.mp4$/i.test(f.name)).map((f) => ({ name: f.name, format: f.format, size: Number(f.size || 0), w: Number(f.width || 0), h: Number(f.height || 0), len: Number(f.length || 0) }));
  // sharp = the h.264 derivative (else the widest mp4 up to 1080 high); survey = the smallest mp4 (fast seeks)
  const sharp = mp4.find((f) => f.format === 'h.264') || mp4.filter((f) => !f.h || f.h <= 1080).sort((a, b) => b.w - a.w || b.size - a.size)[0];
  const survey = [...mp4].sort((a, b) => (a.w || 9999) - (b.w || 9999) || a.size - b.size)[0];
  const len = Number(sharp?.len || survey?.len || 0) || Number(String(m.runtime || '').split(':').reduce((a, b) => a * 60 + Number(b), 0)) || 0;
  const L = licenceOf(m.licenseurl);
  const r = { id, title: txt(m.title), year: txt(m.year || m.date).slice(0, 24), licenseurl: m.licenseurl || null, licence: L.label, lic: L.cls, collection: [].concat(m.collection || []),
    description: txt(m.description).slice(0, 700), shotlist: txt(m.shotlist).slice(0, 900), subject: txt(m.subject).slice(0, 300), len,
    sharp: sharp ? `https://archive.org/download/${id}/${encodeURI(sharp.name)}` : null, survey: survey ? `https://archive.org/download/${id}/${encodeURI(survey.name)}` : null,
    sharpSize: sharp ? `${sharp.w}x${sharp.h}` : null, page: `https://archive.org/details/${id}`, thumbs: thumbsOf(id, files) };
  metaCache.set(id, r); return r;
}

// ---------- step 0: start from a script ----------
export async function startRetro(name, scriptFile) {
  if (!scriptFile || !exists(scriptFile)) throw new BeneficError(`No script file ${scriptFile || ''}`, 'benefic retro <name> --script script.txt (one narration line per line)');
  const text = (await fsp.readFile(scriptFile, 'utf8')).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const D = await ensureDir(dirOf(name));
  const old = await readJSON(linesFile(name));
  if (old?.lines?.some((l) => l.film || l.shots?.length)) throw new BeneficError(`${D} already has picks`, 'Use another name, or delete lines.json there yourself first.');
  await fsp.copyFile(scriptFile, path.join(D, 'script.txt'));
  const lines = text.map((t, i) => ({ n: i + 1, text: t, words: t.split(/\s+/).length, looks: [] }));
  await writeJSON(linesFile(name), { benefic: 1, name, format: '9:16', collections: ['prelinger'], lines });
  return { dir: D, lines };
}
export async function readLines(name) {
  const L = await readJSON(linesFile(name));
  if (!L) throw new BeneficError(`No retro project "${name}"`, `benefic retro ${name} --script script.txt`);
  return L;
}

// ---------- step 2: find the films ----------
/** Films for some looks ("a hand on a telephone dial"), best first: subject hits, then title, then plain words. Public domain only unless allow. */
export async function findFilms(looks, { collections = ['prelinger'], allow = false, tag = '' } = {}) {
  const colQ = `(${collections.map((c) => `collection:${c}`).join(' OR ')})`;
  const pdQ = allow ? '' : ' AND (licenseurl:*publicdomain* OR licenseurl:*zero* OR licenseurl:*mark*)';
  const scores = new Map();
  for (const look of looks) {
    const w = terms(look); if (!w.length) continue;
    const words = w.join(' ');
    // subject first, then title, plain words last (they match films that mention a word once)
    const qs = [[`subject:(${words})`, 3], [`title:(${words})`, 2], [`(${w.join(' AND ')})`, 1]];
    for (const [q, weight] of qs) {
      let docs = []; try { docs = await search(`${colQ} AND mediatype:movies${pdQ} AND ${q}`); } catch (e) { log(`  ${tag}: ${e.message}`); }
      for (const d of docs) {
        const hay = { s: txt(d.subject).toLowerCase(), t: txt(d.title).toLowerCase(), d: txt(d.description).toLowerCase() };
        const hit = w.filter((x) => hay.s.includes(x)).length * 3 + w.filter((x) => hay.t.includes(x)).length * 2 + w.filter((x) => hay.d.includes(x)).length;
        const s = scores.get(d.identifier) || { id: d.identifier, title: txt(d.title), year: txt(d.year || d.date).slice(0, 4), lic: licenceOf(d.licenseurl), score: 0, looks: new Set(), downloads: Number(d.downloads || 0), description: txt(d.description).slice(0, 220) };
        s.score += weight * (1 + hit / (w.length * 3)); s.looks.add(look); scores.set(d.identifier, s);
      }
      if (docs.length >= 8) break;
    }
  }
  // few films: any of the words anywhere ("rocket" OR "launch"); films matching more words, in the title or subject, still rank higher
  if (scores.size < 6) for (const look of looks) {
    const w = terms(look); if (w.length < 2) continue;
    let docs = []; try { docs = await search(`${colQ} AND mediatype:movies${pdQ} AND (${w.join(' OR ')})`); } catch (e) { log(`  ${tag}: ${e.message}`); }
    for (const d of docs) {
      if (scores.has(d.identifier)) continue;
      const hay = { s: txt(d.subject).toLowerCase(), t: txt(d.title).toLowerCase(), d: txt(d.description).toLowerCase() };
      const hit = w.filter((x) => hay.s.includes(x)).length * 3 + w.filter((x) => hay.t.includes(x)).length * 2 + w.filter((x) => hay.d.includes(x)).length;
      scores.set(d.identifier, { id: d.identifier, title: txt(d.title), year: txt(d.year || d.date).slice(0, 4), lic: licenceOf(d.licenseurl), score: 1.2 * (hit / (w.length * 3)), looks: new Set([look]), downloads: Number(d.downloads || 0), description: txt(d.description).slice(0, 220) });
    }
  }
  return [...scores.values()].map((s) => ({ ...s, looks: [...s.looks], score: +(s.score * (1 + 0.15 * (s.looks.size - 1)) + Math.log10(1 + s.downloads) * 0.1).toFixed(2) })).sort((a, b) => b.score - a.score).slice(0, 12);
}

export async function searchFilms(name, { collections = null, allow = false, line = null, n = 5 } = {}) {
  const L = await readLines(name);
  const cols = collections ? String(collections).split(',') : (L.collections || ['prelinger']);
  const missing = L.lines.filter((l) => !l.looks?.length);
  if (missing.length) throw new BeneficError(`Lines ${missing.map((l) => l.n).join(', ')} have no "looks"`, `Write 2-3 filmable things per line in ${linesFile(name)} (lines[].looks), e.g. "switchboard operator", "finger on a rotary dial"`);
  const out = [];
  if (line != null && !L.lines.some((x) => x.n === Number(line))) throw new BeneficError(`No line ${line}`, `Lines: ${L.lines.map((x) => x.n).join(', ')}`);   // BE1 low
  const todo = L.lines.filter((l) => !line || l.n === Number(line));
  await pool(todo, 3, async (l) => { out.push({ n: l.n, ranked: await findFilms(l.looks, { collections: cols, allow, tag: `line ${l.n}` }) }); });
  out.sort((a, b) => a.n - b.n);
  // one different film per line (keep a film Claude already set)
  const used = new Set(L.lines.map((l) => l.film).filter(Boolean));
  for (const r of out) {
    const l = L.lines.find((x) => x.n === r.n);
    l.candidates = r.ranked.slice(0, n).map((c) => c.id);
    if (l.film) continue;
    const c = r.ranked.find((c) => !used.has(c.id) && usable(c.lic.cls, allow));
    if (c) { l.film = c.id; used.add(c.id); }
  }
  L.allowUnlicensed = !!allow; await writeJSON(linesFile(name), L);
  const md = ['# Retro: films per line', '', 'One different film per line is set in lines.json `film`. Change it to any candidate (or `--film <id> --line N`), then `--survey`.', ''];
  for (const r of out) {
    const l = L.lines.find((x) => x.n === r.n);
    md.push(`## ${r.n}. ${l.text}`, `looks: ${l.looks.join(' · ')}`, '');
    for (const c of r.ranked.slice(0, n)) md.push(`- ${c.id === l.film ? '**→** ' : ''}\`${c.id}\` ${c.title} (${c.year || '?'}) · ${c.lic.label}${usable(c.lic.cls, allow) ? '' : ' · SKIPPED'} · score ${c.score} · ${c.description}`);
    if (!r.ranked.length) md.push('- nothing found: try plainer, more physical looks ("a hand on a telephone dial", not "communication")');
    md.push('');
  }
  await fsp.writeFile(path.join(dirOf(name), 'candidates.md'), md.join('\n'));
  return { lines: L.lines, md: path.join(dirOf(name), 'candidates.md'), out };
}

// ---------- frames (ffmpeg seeks inside the archive mp4; never the whole film) ----------
async function grab(url, t, file, { w = 640 } = {}) {
  for (let k = 0; k < 3; k++) {
    const r = await run(FFMPEG, ['-v', 'error', '-y', ...(/^https?:/.test(url) ? ['-user_agent', UA] : []), '-ss', t.toFixed(2), '-i', url, '-frames:v', '1', '-vf', `scale=${w}:-2`, '-q:v', '3', file]);
    if (r.code === 0 && exists(file) && fs.statSync(file).size > 1000) return true;
    await sleep(1500 * (k + 1));
  }
  return false;
}
async function label(src, dst, text, { W = 480, H = 360, big = false } = {}) {
  const fs_ = big ? 44 : 26;
  const vf = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x111111,drawtext=fontfile=Inter-Variable.ttf:text='${String(text).replace(/[':\\]/g, ' ')}':x=10:y=10:fontsize=${fs_}:fontcolor=white:box=1:boxcolor=0x000000@0.75:boxborderw=8`;
  await runOk(FFMPEG, ['-v', 'error', '-y', '-i', src, '-vf', vf, '-q:v', '3', dst], 'label frame', { cwd: FONTS });
}
async function blankTile(dst, W, H) { await runOk(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x111111:s=${W}x${H}`, '-frames:v', '1', dst], 'blank tile'); }
async function tileSheet(tiles, cols, out) {
  const tmp = await ensureDir(path.join(PATHS.tmp, `retro-sheet-${process.pid}-${Date.now()}`));
  for (let i = 0; i < tiles.length; i++) await fsp.copyFile(tiles[i], path.join(tmp, `${String(i).padStart(3, '0')}.jpg`));
  const rows = Math.ceil(tiles.length / cols);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(tmp, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=6:margin=6:color=0x000000`, '-frames:v', '1', '-q:v', '3', out], 'sheet');
  await fsp.rm(tmp, { recursive: true, force: true });
  return out;
}

/** 36 frames spread over each line's film (skipping the first and last 4 %: titles and end cards). */
export async function surveyFilms(name, { line = null, n = 36, film = null, seek = false } = {}) {
  const L = await readLines(name);
  if (line != null && !L.lines.some((x) => x.n === Number(line))) throw new BeneficError(`No line ${line}`, `Lines: ${L.lines.map((x) => x.n).join(', ')}`);   // BE1 low: a bad --line crashed
  if (film && line) {
    const l = L.lines.find((x) => x.n === Number(line)); l.film = film; l.shots = []; await writeJSON(linesFile(name), L);
    // BE1 low: the old film's frames for this line go too (they showed as this line's options after the change)
    for (const k of 'ABCDEF') await fsp.rm(path.join(dirOf(name), 'frames', `${l.n}${k}.jpg`), { force: true });
  }
  const todo = L.lines.filter((l) => l.film && (!line || l.n === Number(line)));
  if (!todo.length) throw new BeneficError('No line has a film yet', `benefic retro ${name} --search`);
  const D = await ensureDir(path.join(dirOf(name), 'survey'));
  const res = [];
  for (const l of todo) {
    const M = await filmMeta(l.film);
    if (!M.survey) { res.push({ n: l.n, film: l.film, error: 'no mp4 on this item' }); continue; }
    const len = M.len || 600, a = len * 0.04, b = len * 0.96;
    const tmp = await ensureDir(path.join(PATHS.tmp, `retro-survey-${l.n}-${Date.now()}`));
    // fast: archive.org's own thumbnails (plain JPEG downloads, ~1 a minute); --seek = n evenly spaced frames (one slow seek each)
    const th = (M.thumbs || []).filter((x) => x.t >= a && x.t <= b);
    const useThumbs = !seek && th.length >= 12;
    const ts = useThumbs ? th.filter((_, k) => th.length <= n || k % Math.ceil(th.length / n) === 0).map((x) => x.t) : Array.from({ length: n }, (_, k) => +(a + ((b - a) * (k + 0.5)) / n).toFixed(1));
    const tiles = await pool(ts, 3, async (t, k) => {
      const raw = path.join(tmp, `r${k}.jpg`), lab = path.join(tmp, `l${k}.jpg`);
      let ok = false;
      if (useThumbs) { try { await fsp.writeFile(raw, await http(th.find((x) => x.t === t).url, { json: false })); ok = true; } catch { ok = false; } }
      else ok = await grab(M.survey, t, raw, { w: 480 });
      if (ok) await label(raw, lab, `${mmss(t)}  (${t}s)`, { W: 320, H: 240 }); else await blankTile(lab, 320, 240);
      return lab;
    });
    const sheet = await tileSheet(tiles, 6, path.join(D, `line-${l.n}.jpg`));
    await fsp.rm(tmp, { recursive: true, force: true });
    res.push({ n: l.n, film: l.film, title: M.title, year: M.year, licence: M.licence, len: Math.round(len), sheet, times: ts, shotlist: M.shotlist || null });
  }
  return { lines: res };
}

/** Sharp frames for lines[].shots → the pick sheet (one row per line, 1A 1B 1C) + picks.md. */
export async function pickFrames(name) {
  const L = await readLines(name);
  const missing = L.lines.filter((l) => !l.film || !(l.shots || []).length);
  if (missing.length) throw new BeneficError(`Lines ${missing.map((l) => l.n).join(', ')} have no film or shots`, 'Look at survey/line-N.jpg and write lines[].shots: [seconds, seconds, seconds] (3 different shots that fit the line)');
  const D = await ensureDir(path.join(dirOf(name), 'frames'));
  const tmp = await ensureDir(path.join(PATHS.tmp, `retro-frames-${Date.now()}`));
  const rows = [], tiles = [];
  for (const l of L.lines) {
    const M = await filmMeta(l.film);
    const shots = l.shots.slice(0, 3);
    const got = await pool(shots, 3, async (t, k) => {
      const lab = String(l.n) + 'ABCDEF'[k], f = path.join(D, `${lab}.jpg`);
      await fsp.rm(f, { force: true });   // BE1 low: a failed grab never leaves the previous frame in place
      const ok = await grab(M.sharp || M.survey, Number(t), f, { w: 960 });
      return { lab, t: Number(t), file: ok ? f : null };
    });
    for (let k = 0; k < 3; k++) {
      const g = got[k], tile = path.join(tmp, `${l.n}-${k}.jpg`);
      if (g?.file) await label(g.file, tile, g.lab, { W: 640, H: 480, big: true }); else await blankTile(tile, 640, 480);
      tiles.push(tile);
      if (g) rows.push({ label: g.lab, n: l.n, line: l.text, film: M.title, id: M.id, year: M.year, t: g.t, page: M.page, licence: M.licence, ok: !!g.file });
    }
  }
  const sheet = await tileSheet(tiles, 3, path.join(dirOf(name), 'sheet.jpg'));
  await fsp.rm(tmp, { recursive: true, force: true });
  const md = ['# Retro picks', '', `Sheet: ${sheet}`, '', '| Label | Script line | Film | Year | Time | Link | Licence |', '|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.label}${r.ok ? '' : ' (no frame)'} | ${r.line} | ${r.film} | ${r.year || '?'} | ${mmss(r.t)} | ${r.page} | ${r.licence} |`), '',
    `Answer with one label per line, e.g. \`${L.lines.map((l) => `${l.n}A`).join(', ')}\`.`];
  await fsp.writeFile(path.join(dirOf(name), 'picks.md'), md.join('\n'));
  L.frames = rows; await writeJSON(linesFile(name), L);
  return { sheet, md: path.join(dirOf(name), 'picks.md'), rows };
}

// ---------- the cut ----------
function rawGray(file, fps, W = 48, H = 36) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { windowsHide: true, env: { ...process.env, ...STORAGE_ENV } });
    const out = []; p.stdout.on('data', (d) => out.push(d)); p.on('error', reject);
    p.on('close', () => { const b = Buffer.concat(out), n = Math.floor(b.length / (W * H)); resolve(Array.from({ length: n }, (_, i) => b.subarray(i * W * H, (i + 1) * W * H))); });
  });
}
const mad = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/** The shot around time `at` in a local window file: hard cuts (frame-to-frame jump) and slow dissolves / drift (far from the picked frame) both end it. */
export async function shotAround(file, at, { fps = 8, cut = 22, drift = 30, guard = 2 } = {}) {
  const F = await rawGray(file, fps);
  if (!F.length) return { a: 0, b: 0, F, k0: 0 };
  const k0 = Math.min(F.length - 1, Math.max(0, Math.round(at * fps))), ref = F[k0];
  // the drift limit follows the shot's own jitter near the picked frame (grain, small moves): 3x it, 14..30.
  // A slow dissolve climbs steadily away from the picked frame while each step stays small; this stops it early.
  const near = []; for (let k = Math.max(0, k0 - 4); k <= Math.min(F.length - 1, k0 + 4); k++) if (k !== k0) near.push(mad(F[k], ref));
  near.sort((p, q) => p - q); const noise = near.length ? near[Math.floor(near.length / 2)] : 5;
  drift = Math.min(drift, Math.max(14, noise * 3));
  let a = k0, b = k0;
  while (a > 0 && mad(F[a - 1], F[a]) < cut && mad(F[a - 1], ref) < drift) a--;
  while (b < F.length - 1 && mad(F[b + 1], F[b]) < cut && mad(F[b + 1], ref) < drift) b++;
  // keep `guard` frames away from each boundary (a slow dissolve's first frames, a cut's last), never past the picked frame
  const A = a === 0 ? 0 : Math.min(k0, a + guard), B = b === F.length - 1 ? b : Math.max(k0, b - guard);
  return { a: A / fps, b: Math.max(A + 1, B) / fps, black: mean(ref) < 18, F, k0 };
}
/** No face: put the crop where the picture's detail is (column edge energy of the picked frame), the centre on a near-tie. */
function detailX(frame, cropFrac, W = 48, H = 36) {
  const col = new Array(W).fill(0);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; col[x] += Math.abs(frame[i + 1] - frame[i - 1]) + Math.abs(frame[i + W] - frame[i - W]); }
  const w = Math.max(1, Math.round(cropFrac * W)); let best = -1, sums = [];
  for (let x0 = 0; x0 + w <= W; x0++) { const s = col.slice(x0, x0 + w).reduce((p, v) => p + v, 0); sums.push(s); best = Math.max(best, s); }
  let pick = null; sums.forEach((s, x0) => { const c = (x0 + w / 2) / W; if (s >= best * 0.93 && (pick == null || Math.abs(c - 0.5) < Math.abs(pick - 0.5))) pick = c; });
  return pick ?? 0.5;
}
const mean = (b) => { let s = 0; for (const v of b) s += v; return s / b.length; };

async function cropBars(file, at) {
  const r = await run(FFMPEG, ['-v', 'info', '-ss', String(Math.max(0, at - 1)), '-i', file, '-t', '2', '-vf', 'cropdetect=limit=28:round=2:reset=0', '-f', 'null', '-']);
  const m = [...r.stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)].pop();
  return m ? { w: +m[1], h: +m[2], x: +m[3], y: +m[4] } : null;
}
/** A real face inside the used seconds [a, b]: big enough (≥ 6 % of the width), confident, in at least half the samples. Old film grain makes small false faces. */
async function faceX(file, a, b) {
  const f = file + '.faces.json';
  if (!exists(f)) { const r = await run(PY, [path.join(ROOT, 'engine', 'py', 'faces.py'), file, f, '0.5', FFMPEG], { env: { PYTHONIOENCODING: 'utf-8' } }); if (r.code !== 0) return null; }
  const fr = ((await readJSON(f))?.frames || []).filter((x) => x.t >= a - 0.01 && x.t <= b + 0.01);
  const xs = fr.filter((x) => x.face && x.score >= 0.75 && x.face.w >= 0.06).map((x) => x.face.x + x.face.w / 2);
  if (!fr.length || xs.length < Math.max(1, fr.length * 0.5)) return null;
  return xs.sort((p, q) => p - q)[Math.floor(xs.length / 2)];
}

/** Fill W:H without stretching: the biggest W:H box inside the picture (bars removed), placed on the subject:
 *  your crop (cx 0-1) → a real face in [a, b] → where the detail is → the centre. Only a frame narrower than the source moves sideways. */
async function placeCrop(win, { at, a, b, ref, W, H, cx = null }) {
  const bars = await cropBars(win, at);
  const P = (await run(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', win])).stdout.trim().split(',').map(Number);
  const c = bars && bars.w > P[0] * 0.5 && bars.h > P[1] * 0.5 ? bars : { w: P[0], h: P[1], x: 0, y: 0 };
  const asp = W / H; let cw = c.w, ch = Math.round(c.w / asp); if (ch > c.h) { ch = c.h; cw = Math.round(c.h * asp); }
  cw -= cw % 2; ch -= ch % 2;
  const narrow = cw < c.w - 4;
  let how = 'your crop'; cx = cx != null && cx !== '' ? Number(cx) : null;
  if (cx == null && narrow) { const fx = await faceX(win, a, b); if (fx != null) { cx = fx; how = 'face'; } }
  if (cx == null && narrow && ref) { cx = detailX(ref, cw / P[0]); how = Math.abs(cx - 0.5) < 0.02 ? 'centre' : `detail (x ${cx.toFixed(2)})`; }
  if (cx == null) { cx = 0.5; how = narrow ? 'centre' : 'full width'; }
  const x = Math.round(Math.max(c.x, Math.min(c.x + c.w - cw, c.x + cx * P[0] - cw / 2))), y = Math.round(c.y + (c.h - ch) / 2);
  return { cw, ch, x, y, how, bars, c, P };
}

// ---------- M39: one archive cutaway for a B-roll beat ----------
/** Detail and brightness of a small picture (a thumbnail): black, washed-out and plain frames score low. */
async function frameScore(file) {
  const [g] = await rawGray(file, 1);
  if (!g) return { score: -1, mean: 0 };
  const W = 48, H = 36; let e = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; e += Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + W] - g[i - W]); }
  const m = mean(g), edge = e / ((W - 2) * (H - 2));
  return { score: m < 30 || m > 225 ? edge * 0.2 : edge, mean: m };
}

/** Archive options for one query: the best public-domain films, their thumbnails on a survey sheet (a@83.2 …), and n frames
 *  chosen by detail, spread across the films and ≥ 20 s apart. Claude checks the look-sheet; `--archive-frames` overrides. */
export async function archiveOptions(query, { n = 3, films = 2, collections = ['prelinger'], dir, exclude = [] } = {}) {
  const ranked = (await findFilms([query], { collections, tag: query })).filter((f) => f.lic.cls === 'pd' && !exclude.includes(f.id));
  const got = [];
  for (const f of ranked) {
    if (got.length >= films) break;
    const M = await filmMeta(f.id).catch(() => null);
    if (!M?.sharp && !M?.survey) continue;
    const len = M.len || 600, th = (M.thumbs || []).filter((x) => x.t >= len * 0.04 && x.t <= len * 0.96);
    if (th.length < 6) continue;
    got.push({ key: 'abcdef'[got.length], M, th: th.filter((_, k) => th.length <= 24 || k % Math.ceil(th.length / 24) === 0) });
  }
  if (!got.length) return { films: [], frames: [], survey: null };
  await ensureDir(dir); const tmp = await ensureDir(path.join(PATHS.tmp, `archive-opt-${process.pid}-${Date.now()}`));
  const cells = [];
  for (const g of got) {
    const res = await pool(g.th, 3, async (x, k) => {
      const raw = path.join(tmp, `${g.key}${k}.jpg`), lab = path.join(tmp, `${g.key}${k}-l.jpg`);
      let ok = false; try { await fsp.writeFile(raw, await http(x.url, { json: false })); ok = true; } catch { ok = false; }
      if (ok) await label(raw, lab, `${g.key}@${x.t}`, { W: 320, H: 240 }); else await blankTile(lab, 320, 240);
      return { key: g.key, t: x.t, raw: ok ? raw : null, lab, ...(ok ? await frameScore(raw) : { score: -1 }) };
    });
    cells.push(...res);
  }
  const survey = await tileSheet(cells.map((c) => c.lab), 6, path.join(dir, 'archive-survey.jpg'));
  // best frames: round-robin over the films, each ≥ 20 s from the ones already taken in that film
  const pick = [], byFilm = got.map((g) => cells.filter((c) => c.key === g.key && c.raw).sort((p, q) => q.score - p.score));
  for (let round = 0; pick.length < n && round < 12; round++) for (const list of byFilm) {
    if (pick.length >= n) break;
    const c = list.find((x) => !pick.includes(x) && pick.filter((p) => p.key === x.key).every((p) => Math.abs(p.t - x.t) >= 20));
    if (c) pick.push(c);
  }
  const films_ = got.map((g) => ({ key: g.key, id: g.M.id, title: g.M.title, year: g.M.year, licence: g.M.licence, licenseurl: g.M.licenseurl, page: g.M.page, src: g.M.sharp || g.M.survey, len: g.M.len }));
  const frames = [];
  for (const c of pick) { const keep = path.join(dir, `archive-${c.key}-${c.t}.jpg`); await fsp.copyFile(c.raw, keep); frames.push({ key: c.key, t: c.t, thumb: keep }); }
  await fsp.rm(tmp, { recursive: true, force: true });
  return { films: films_, frames, survey };
}

/** A sharp still at t (960 wide) for the look-sheet and the Studio tile; the thumbnail stays if the seek fails. */
export async function archiveStill(src, t, file) { return grab(src, Number(t), file, { w: 960 }); }

/** The cutaway: only the seconds needed, inside the one shot around t (the picked frame early in it), bars cropped, W×H
 *  filled, no sound; a short shot is slowed up to 1.5x, then its last frame held. */
export async function archiveCutaway({ src, t, need, W, H, out, crop = null, winDir }) {
  t = Number(t); need = Math.max(1, Number(need) || 4);
  const pre = Math.min(8, t), win = path.join(await ensureDir(winDir), `win-${slug(path.basename(out, '.mp4'))}.mp4`);
  await runOk(FFMPEG, ['-v', 'error', '-y', ...(/^https?:/.test(src) ? ['-user_agent', UA] : []), '-ss', String(t - pre), '-i', src, '-t', String(Math.max(20, need + 12)), '-an', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p', win], 'download the archive shot');
  const S = await shotAround(win, pre);
  const span = S.b - S.a;
  let a, b;
  if (span >= need) { a = Math.max(S.a, Math.min(pre - need * 0.35, S.b - need)); b = a + need; } else { a = S.a; b = S.b; }
  const have = b - a, slow = have < need ? Math.min(1.5, need / have) : 1, hold = Math.max(0, need - have * slow);
  const { cw, ch, x, y, how } = await placeCrop(win, { at: pre, a, b, ref: S.F[S.k0], W, H, cx: crop });
  const vf = [`trim=start=${a.toFixed(3)}:end=${b.toFixed(3)}`, 'setpts=PTS-STARTPTS', slow > 1.005 ? `setpts=${slow.toFixed(3)}*PTS` : null, `crop=${cw}:${ch}:${x}:${y}`, `scale=${W}:${H}:flags=lanczos`, 'unsharp=5:5:0.4', `fps=${FPS}`, hold > 0.02 ? `tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)}` : null, 'format=yuv420p'].filter(Boolean).join(',');
  await ensureDir(path.dirname(out));
  await runOk(FFMPEG, ['-v', 'error', '-y', '-i', win, '-vf', vf, '-an', '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-profile:v', 'high', '-r', String(FPS), out], 'cut the archive shot');
  await fsp.rm(win, { force: true }); await fsp.rm(win + '.faces.json', { force: true });
  return { file: out, dur: +(have * slow + hold).toFixed(3), shot: [+(t - pre + S.a).toFixed(2), +(t - pre + S.b).toFixed(2)], used: [+(t - pre + a).toFixed(2), +(t - pre + b).toFixed(2)], slow: +slow.toFixed(3), hold: +hold.toFixed(2), crop: how, black: S.black };
}

function assHeader(W, H, vertical) {
  const size = vertical ? 54 : 46, marginV = vertical ? 520 : 70;   // 9:16: clear of Instagram's bottom 420 px
  return ['[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', '', '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Sub,Inter,${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2.2,1.2,2,${vertical ? 110 : 160},${vertical ? 150 : 160},${marginV},1`, '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'].join('\n');
}
const assT = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = (s % 60).toFixed(2).padStart(5, '0'); return `${h}:${String(m).padStart(2, '0')}:${x}`; };

/** The rough cut from the picks ("1A,2B,…"). Each line gets ≥ 3 s and ~2 words a second. */
export async function cutRetro(name, { picks, format = null, crops = {}, toLibrary = false } = {}) {
  const L = await readLines(name);
  const fmt = format || L.format || '9:16', vertical = fmt === '9:16';
  const W = vertical ? 1080 : 1920, H = vertical ? 1920 : 1080;
  const pickList = String(picks || L.picks || '').split(/[\s,]+/).filter(Boolean).map((s) => s.toUpperCase());
  if (!pickList.length) throw new BeneficError('No picks', `benefic retro ${name} --cut --pick 1A,2B,…`);
  const frames = L.frames || []; if (!frames.length) throw new BeneficError('No frames yet', `benefic retro ${name} --frames`);
  for (const l of L.lines) if (!pickList.some((p) => p.startsWith(String(l.n)) && /^[0-9]+[A-F]$/.test(p) && parseInt(p) === l.n)) throw new BeneficError(`No pick for line ${l.n}`, `Pick one of ${l.n}A/${l.n}B/${l.n}C`);
  const D = dirOf(name), CL = await ensureDir(path.join(D, 'clips')), WIN = await ensureDir(path.join(D, 'windows'));
  const segs = [], report = [];
  for (const l of L.lines) {
    const pick = pickList.find((p) => parseInt(p) === l.n);
    const need = Math.max(MIN_SEC, l.words / WORDS_PER_SEC);
    const row = frames.filter((f) => f.n === l.n && f.ok);
    const order = [row.find((f) => f.label === pick), ...row.filter((f) => f.label !== pick)].filter(Boolean);
    const M = await filmMeta(l.film);
    if (!usable(M.lic, L.allowUnlicensed)) throw new BeneficError(`Line ${l.n}: ${M.title} is ${M.licence}`, 'Pick another film for this line (--film <id> --line N --survey).');
    let have = 0; const lineSegs = [];
    for (const f of order) {
      if (have >= need - 0.05) break;
      const pre = Math.min(8, f.t), win = path.join(WIN, `${f.label}.mp4`);
      if (!exists(win)) await runOk(FFMPEG, ['-v', 'error', '-y', '-user_agent', UA, '-ss', String(f.t - pre), '-i', M.sharp || M.survey, '-t', '20', '-an', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p', win], `download ${f.label}`);
      const S = await shotAround(win, pre);
      const span = S.b - S.a, want = need - have;
      let a, b;
      if (span >= want) { a = Math.max(S.a, Math.min(pre - want * 0.35, S.b - want)); b = a + want; }   // the picked frame sits early in the clip
      else { a = S.a; b = S.b; }
      if (b - a < 0.6) continue;
      lineSegs.push({ label: f.label, win, a, b, at: pre, t: f.t, film: M, ref: S.F[S.k0] }); have += b - a;
    }
    if (!lineSegs.length) throw new BeneficError(`Line ${l.n}: no usable shot`, 'Pick another frame or film for this line.');
    // still short: slow the shots down up to 1.5x, then hold the last frame
    const slow = have < need ? Math.min(1.5, need / have) : 1;
    const hold = Math.max(0, need - have * slow);
    lineSegs.forEach((s, i) => { s.slow = slow; s.hold = i === lineSegs.length - 1 ? hold : 0; s.dur = (s.b - s.a) * slow + s.hold; });
    for (const s of lineSegs) {
      const { cw, ch, x, y, how, bars, c, P } = await placeCrop(s.win, { at: s.at, a: s.a, b: s.b, ref: s.ref, W, H, cx: crops[s.label] });
      const out = path.join(CL, `${String(l.n).padStart(2, '0')}-${s.label}${lineSegs.length > 1 ? `-${lineSegs.indexOf(s) + 1}` : ''}.mp4`);
      const vf = [`trim=start=${s.a.toFixed(3)}:end=${s.b.toFixed(3)}`, 'setpts=PTS-STARTPTS', s.slow > 1 ? `setpts=${s.slow.toFixed(3)}*PTS` : null, `crop=${cw}:${ch}:${x}:${y}`, `scale=${W}:${H}:flags=lanczos`, 'unsharp=5:5:0.4', `fps=${FPS}`, s.hold ? `tpad=stop_mode=clone:stop_duration=${s.hold.toFixed(3)}` : null, 'format=yuv420p'].filter(Boolean).join(',');
      await runOk(FFMPEG, ['-v', 'error', '-y', '-i', s.win, '-vf', vf, '-an', '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-profile:v', 'high', '-r', String(FPS), out], `cut ${s.label}`);
      segs.push({ n: l.n, text: l.text, looks: l.looks || [], file: out, dur: s.dur, label: s.label, t: s.t + (s.a - s.at), film: s.film, crop: how, slow: s.slow, hold: s.hold });
      report.push(`${s.label}: ${mmss(s.t)} in ${s.film.title}, shot ${(s.b - s.a).toFixed(1)} s${s.slow > 1.005 ? `, slowed ${s.slow.toFixed(2)}x` : ''}${s.hold > 0.05 ? `, held ${s.hold.toFixed(1)} s` : ''}, crop: ${how}${bars && c === bars && (bars.w < P[0] - 4 || bars.h < P[1] - 4) ? `, bars removed (${bars.w}x${bars.h} of ${P[0]}x${P[1]})` : ''}`);
    }
  }
  // join the clean clips, then the subtitled rough cut (silent stereo track so editors import it cleanly)
  const list = path.join(D, 'clips.txt');
  await fsp.writeFile(list, segs.map((s) => `file '${s.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  const clean = path.join(D, 'clean.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', clean], 'join clips');
  let t = 0; const ev = [];
  for (const l of L.lines) { const d = segs.filter((s) => s.n === l.n).reduce((a, s) => a + s.dur, 0); ev.push(`Dialogue: 0,${assT(t + 0.15)},${assT(t + d - 0.1)},Sub,,0,0,0,,${l.text.replace(/[{}]/g, '')}`); t += d; }
  await fsp.writeFile(path.join(D, 'subs.ass'), assHeader(W, H, vertical) + '\n' + ev.join('\n') + '\n');
  const rough = path.join(D, 'rough-cut.mp4');
  await runOk(FFMPEG, ['-v', 'error', '-y', '-i', 'clean.mp4', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-vf', `subtitles=subs.ass:fontsdir='${path.relative(D, FONTS).replace(/\\/g, '/')}'`, '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', 'rough-cut.mp4'], 'rough cut', { cwd: D });
  const checks = await checkCut(rough, D, t);
  // shot list with links, licences and the credit line
  const films = [...new Map(segs.map((s) => [s.film.id, s.film])).values()];
  const md = ['# Retro shot list', '', `Rough cut: ${rough} (${fmt}, ${t.toFixed(1)} s, ${FPS} fps, no original sound)`, '',
    '| # | Pick | Script line | Film | Year | Time | Link | Licence |', '|---|---|---|---|---|---|---|---|',
    ...segs.map((s) => `| ${s.n} | ${s.label} | ${s.text} | ${s.film.title} | ${s.film.year || '?'} | ${mmss(s.t)} | ${s.film.page} | ${s.film.licence} |`), '',
    `**Credit (description):** ${CREDIT}.`, ...films.map((f) => `- ${f.title} (${f.year || '?'}), ${f.page}, ${f.licence}`), '',
    'Check each film page before posting: archive.org does not guarantee what uploaders write. These films show real people and brands: never make it look as if they endorse anything.', '',
    '## How each clip was made', ...report.map((r) => `- ${r}`), '', '## Checks', ...checks.map((c) => `- ${c.ok ? 'ok' : 'NEEDS A LOOK'} ${c.name}: ${c.got}`)];
  await fsp.writeFile(path.join(D, 'shotlist.md'), md.join('\n'));
  L.picks = pickList.join(','); L.cut = { at: new Date().toISOString(), format: fmt, seconds: +t.toFixed(2) }; await writeJSON(linesFile(name), L);
  let lib = null; if (toLibrary) lib = await addToLibrary(name, segs);
  return { rough, clean, clips: segs.map((s) => s.file), shotlist: path.join(D, 'shotlist.md'), sheet: path.join(D, 'check.jpg'), checks, seconds: t, library: lib };
}

async function checkCut(file, D, dur) {
  const checks = [];
  const bl = await run(FFMPEG, ['-v', 'info', '-i', file, '-vf', 'blackdetect=d=0.25:pix_th=0.08', '-an', '-f', 'null', '-']);
  const blacks = [...bl.stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => `${(+m[1]).toFixed(1)}-${(+m[2]).toFixed(1)} s`);
  checks.push({ name: 'black frames', ok: !blacks.length, got: blacks.length ? blacks.join(', ') : 'none' });
  const cd = await run(FFMPEG, ['-v', 'info', '-i', file, '-vf', 'cropdetect=limit=24:round=2:reset=1', '-an', '-f', 'null', '-']);
  const crops = [...cd.stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)].map((m) => [+m[1], +m[2]]);
  const P = (await run(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file])).stdout.trim().split(',').map(Number);
  const barred = crops.filter(([w, h]) => w < P[0] - 24 || h < P[1] - 24).length;
  checks.push({ name: 'black bars', ok: barred <= crops.length * 0.1, got: `${barred} of ${crops.length} samples show bars` });
  checks.push({ name: 'size', ok: P[0] && P[1], got: `${P[0]}x${P[1]}, ${(fs.statSync(file).size / 1048576).toFixed(1)} MB, ${dur.toFixed(1)} s` });
  // one frame a second → check.jpg (look at it)
  const n = Math.max(1, Math.ceil(dur)), cols = Math.min(8, n);
  await runOk(FFMPEG, ['-v', 'error', '-y', '-i', file, '-vf', `fps=1,scale=${P[0] > P[1] ? 320 : 180}:-2,tile=${cols}x${Math.ceil(n / cols)}:padding=4:color=black`, '-frames:v', '1', '-q:v', '3', path.join(D, 'check.jpg')], 'contact sheet');
  return checks;
}

/** Clean clips → assets/archive/ with a licence sidecar each; the folder joins profile.json brand.brollDirs so `benefic broll index` finds them. */
async function addToLibrary(name, segs) {
  const LIB = await ensureDir(path.join(ROOT, 'assets', 'archive'));
  const added = [];
  for (const s of segs) {
    const base = `${slug(s.film.id)}-${Math.round(s.t)}s`, dst = path.join(LIB, `${base}.mp4`);
    await fsp.copyFile(s.file, dst);
    await writeJSON(path.join(LIB, `${base}.json`), { source: 'archive.org', id: s.film.id, title: s.film.title, year: s.film.year, at: +s.t.toFixed(2), page: s.film.page, licence: s.film.licence, licenseurl: s.film.licenseurl, credit: CREDIT, line: s.text, project: name,
      desc: `Vintage ${s.film.year ? s.film.year.slice(0, 4) + ' ' : ''}archive film footage from "${s.film.title}": ${s.looks.join(', ')} (used for: "${s.text}").`.slice(0, 300),
      tags: [...new Set(['archive', 'retro', 'vintage', ...s.looks.flatMap((x) => x.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length > 3)])].slice(0, 12) });
    added.push(dst);
  }
  const pf = path.join(ROOT, 'profile.json'), P = (await readJSONStrict(pf)) || {};
  P.brand = P.brand || {}; P.brand.brollDirs = P.brand.brollDirs || [];
  let joined = false; if (!P.brand.brollDirs.some((d) => path.resolve(d) === path.resolve(LIB))) { P.brand.brollDirs.push(LIB); await writeJSON(pf, P); joined = true; }
  return { dir: LIB, added, joined };
}

export function formatStatus(L) {
  return [`${L.name} (${L.format}, collections ${L.collections.join(', ')}) in ${dirOf(L.name)}`,
    ...L.lines.map((l) => `  ${String(l.n).padStart(2)}. ${l.text}\n      looks: ${(l.looks || []).join(' · ') || '(none yet)'} | film: ${l.film || '-'} | shots: ${(l.shots || []).join(', ') || '-'}`),
    L.picks ? `  picks: ${L.picks}${L.cut ? ` → cut ${L.cut.seconds} s` : ''}` : ''].filter(Boolean).join('\n');
}
