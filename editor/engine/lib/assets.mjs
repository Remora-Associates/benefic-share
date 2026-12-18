// M25 asset hunt: real pictures for B-roll beats (and, M30, picture-slot pictures: one slot "<beat>-P<k>" per picture), in ladder order, 3 options per slot, every one logged with its source.
//   own library (lib:<id>) → Openverse (open licences, no key) → Wikimedia Commons (no key) → Pexels (only when switched on + key)
//   M39: --archive (or a beat's broll.archive: true) puts public-domain archive.org film clips right after the own library
//   benefic assets <job> --beat B05 --archive                       3 film frames (archive-survey.jpg shows every thumbnail)
//   benefic assets <job> --archive-frames "B05=a@83.2,b@140"        Claude's own frames from the survey sheet instead
//   --pick B05-2 on an archive option cuts only the seconds the beat needs, inside one shot, into assets/found/B05/
//   benefic assets <job> [--beat B05] [--query "words"] [--n 3]   hunt; writes assets/found/<beat>/, assets/assets.json, sheet(s)
//   benefic assets <job> --pick B05-2                               that option goes on the beat (plan/beatmap.json broll.asset)
//   benefic assets <job> --credits                                  attribution lines for what was used
// Known stock sites (watermarked previews) are refused; the look-sheet is for Claude to check the rest (watermarks, text,
// wrong subject) before the user sees them. Downloads go to .cache/tmp first.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, FFMPEG, PATHS, BeneficError, runOk, readJSON, writeJSON, exists, ensureDir, log } from './util.mjs';
import { projectDir } from './project.mjs';
import { probe } from './probe.mjs';
import { searchLibrary, readIndex } from './broll.mjs';
import { LIB_INDEX } from './assetref.mjs';
import { pickService } from './services.mjs';
import { timestampFont } from './visuals.mjs';

const UA = 'Benefic/1.0 (personal video editor)';
export const TIERS = { own: 'your own library', archive: 'public-domain archive film (archive.org)', open: 'openly licensed (Openverse / Wikimedia)', stock: 'stock (Pexels)' };
const STOCK = /shutterstock|istockphoto|gettyimages|alamy|dreamstime|123rf|depositphotos|adobestock|stock\.adobe|bigstockphoto|canstockphoto/i;
const ledgerFile = (job) => path.join(projectDir(job), 'assets', 'assets.json');
export async function readLedger(job) { return (await readJSON(ledgerFile(job))) || { benefic: 1, slots: {} }; }

async function getJSON(url, headers = {}) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
  try { const r = await fetch(url, { headers: { 'user-agent': UA, ...headers }, signal: ac.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } finally { clearTimeout(t); }
}
async function download(url, dest) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 30000);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const type = r.headers.get('content-type') || '';
    if (!/image\/(jpeg|png|webp)/.test(type)) throw new Error(`not a photo (${type || '?'})`);
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 20000) throw new Error('too small');
    const tmp = path.join(PATHS.tmp, `asset-${process.pid}-${Date.now()}${/png/.test(type) ? '.png' : /webp/.test(type) ? '.webp' : '.jpg'}`);
    await fsp.writeFile(tmp, buf);
    const P = await probe(tmp);
    if (!P.ok || !P.video) { await fsp.rm(tmp, { force: true }); throw new Error('unreadable image'); }
    const out = dest + path.extname(tmp); await ensureDir(path.dirname(out)); await fsp.rename(tmp, out);
    return { file: out, w: P.video.width, h: P.video.height };
  } finally { clearTimeout(t); }
}

// ---------- the rungs: each returns candidates { url, title, creator, licence, licenceUrl, landing, w, h, source } ----------
async function openverse(q, fmt) {
  // BE1 #37: only licences that allow commercial use and changes (a cut / crop is a change): no NC, no ND
  const j = await getJSON(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=20&mature=false&license_type=commercial,modification${fmt === '9:16' ? '' : '&aspect_ratio=wide'}`);
  return (j.results || []).filter((x) => !/(^|-)n[cd](-|$)/i.test(String(x.license || ''))).map((x) => ({ url: x.url, title: x.title, creator: x.creator, licence: `CC ${String(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim(), licenceUrl: x.license_url, landing: x.foreign_landing_url, w: x.width, h: x.height, source: 'openverse', via: x.source }));
}
async function wikimedia(q) {
  const j = await getJSON(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&gsrlimit=15&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=1600`);
  const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').trim();
  return Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).map((p) => { const ii = p.imageinfo?.[0] || {}, m = ii.extmetadata || {}; return { url: ii.thumburl || ii.url, title: p.title.replace(/^File:/, ''), creator: strip(m.Artist?.value).slice(0, 80), licence: strip(m.LicenseShortName?.value), licenceUrl: m.LicenseUrl?.value || null, landing: ii.descriptionurl, w: ii.thumbwidth || ii.width, h: ii.thumbheight || ii.height, source: 'wikimedia', mime: ii.mime }; }).filter((x) => /jpeg|png|webp/.test(x.mime || 'image/jpeg'));
}
async function pexels(q, fmt) {
  const j = await getJSON(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=15&orientation=${fmt === '9:16' ? 'portrait' : 'landscape'}`, { authorization: process.env.PEXELS_API_KEY });
  return (j.photos || []).map((x) => ({ url: x.src?.large2x || x.src?.original, title: x.alt || `Pexels ${x.id}`, creator: x.photographer, licence: 'Pexels licence', licenceUrl: 'https://www.pexels.com/license/', landing: x.url, w: x.width, h: x.height, source: 'pexels' }));
}

/** M30: the pictures of a picture-slot beat that still need a file: one hunt slot each, "<beat>-P<k>" (k from 1). */
const slotPics = (b) => (b?.slot?.pictures || []).map((p, k) => ({ beat: `${b.id}-P${k + 1}`, query: p.query, asset: p.asset })).filter((x) => x.query && !x.asset).map(({ beat, query }) => ({ beat, query }));
const picRef = (plan, id) => { const m = /^(.+)-P(\d+)$/.exec(String(id)); const b = m && plan?.beats?.find((x) => x.id === m[1] && x.treatment === 'picture'); return b && b.slot?.pictures?.[+m[2] - 1] ? { b, p: b.slot.pictures[+m[2] - 1] } : null; };

/** Which beats need a picture: B-roll beats with a query and no asset yet (or the one named), and (M30) slot pictures with a
 *  query and no asset (each its own slot <beat>-P<k>). */
async function slotsOf(job, { beat, query }) {
  const plan = await readJSON(path.join(projectDir(job), 'plan', 'beatmap.json'));
  if (beat) {
    const pr = picRef(plan, beat);   // one slot picture: B09-P2
    if (pr) { const q = query || pr.p.query; if (!q) throw new BeneficError(`${beat} has no query`, `Say what to find: benefic assets ${job} --beat ${beat} --query "words"`); return [{ beat, query: q }]; }
    const pb = plan?.beats?.find((x) => x.id === beat && x.treatment === 'picture');
    if (pb && !query) { const s = slotPics(pb); if (!s.length) throw new BeneficError(`Every picture of ${beat} has a file already`, `Name one to hunt again: --beat ${beat}-P1 --query "words"`); return s; }
    const b = plan?.beats?.find((x) => x.id === beat);
    if (!b && !query) throw new BeneficError(`No beat ${beat}`, 'Name a beat in plan/beatmap.json, or give --query with --beat as a label.');
    const q = query || b?.broll?.query;
    if (!q) throw new BeneficError(`${beat} has no broll.query`, `Say what to find: benefic assets ${job} --beat ${beat} --query "words"`);
    return [{ beat, query: q, archive: !!b?.broll?.archive }];
  }
  if (query) return [{ beat: 'X1', query }];
  const s = (plan?.beats || []).filter((b) => b.treatment === 'broll' && b.broll?.query && !b.broll.asset).map((b) => ({ beat: b.id, query: b.broll.query, archive: !!b.broll.archive }));
  for (const b of (plan?.beats || []).filter((x) => x.treatment === 'picture')) s.push(...slotPics(b));   // M30
  if (!s.length) throw new BeneficError('No B-roll beat or slot picture is waiting for a picture', 'B-roll beats with broll.query and no broll.asset, and slot pictures with a query and no asset, are hunted; or name one: --beat B05 [--query "words"].');
  return s;
}

/** Hunt: 3 options per slot down the ladder; logs every option; writes the look-sheet. */
export async function huntAssets(job, { beat = null, query = null, n = 3, archive = false } = {}) {
  if (beat != null && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/.test(String(beat))) throw new BeneficError(`Bad beat id "${beat}"`, 'A beat is an id from plan/beatmap.json, e.g. B05 or B09-P2');   // BE1 #42: it becomes a folder name
  const pDir = projectDir(job), slots = await slotsOf(job, { beat, query });
  const fmt = (await (await import('./styles.mjs')).formatOf(job).catch(() => null)) || '9:16';
  const svc = await pickService('images', { job });
  const ledger = await readLedger(job), notes = [];
  for (const s of slots) {
    const opts = [], tried = [];
    // 1. the user's own library
    // (asking for old film skips it: every option is then archive film; the Studio shows the library in its own row)
    const own = archive || s.archive ? { results: [] } : await searchLibrary(s.query, { n, job, minScore: 1.5 }).catch(() => ({ results: [] }));
    for (const r of own.results.filter((x) => !x.inJob)) if (opts.length < n) opts.push({ id: `${s.beat}-${opts.length + 1}`, ref: r.ref, file: null, sheet: r.sheet, tier: 'own', source: 'library', title: r.name, desc: r.desc, creator: r.licence ? (r.origin || 'archive') : 'you', licence: r.licence || 'yours', ...(r.licence ? { landing: r.page || null, credit: r.credit || null } : {}), w: r.w, h: r.h, kind: r.kind, dur: r.dur });   // BE1 #38: a library clip with a licence sidecar (archive film) keeps its credit
    tried.push(`library ${own.results.length}`);
    // M39: public-domain archive film, when asked for (--archive, the Studio's "Old film", or broll.archive on the beat)
    let arch = null;
    if ((archive || s.archive) && opts.length < n) {
      try {
        const R = await import('./retro.mjs'), dir = path.join(pDir, 'assets', 'found', s.beat);
        for (const f of await fsp.readdir(dir).catch(() => [])) if (/^archive-|^\d+-archive\./.test(f)) await fsp.rm(path.join(dir, f), { force: true });
        const r = await R.archiveOptions(s.query, { n: n - opts.length, dir });
        for (const fr of r.frames) opts.push(await archiveOption(job, s.beat, opts.length + 1, r.films.find((f) => f.key === fr.key), fr.t, fr.thumb));
        arch = { films: r.films, survey: r.survey ? path.relative(pDir, r.survey).replace(/\\/g, '/') : null };
        tried.push(`archive.org ${r.frames.length} (${r.films.map((f) => f.id).join(', ') || 'no public-domain film'})`);
      } catch (e) { tried.push(`archive.org failed (${e.message})`); }
    }
    // 2-4. the free sources, then Pexels if on
    const rungs = archive || s.archive ? [] : [['openverse', () => openverse(s.query, fmt)], ['wikimedia', () => wikimedia(s.query)]];   // old film asked for: film only
    if (archive || s.archive) { /* film only */ }
    else if (svc.engine === 'pexels') rungs.push(['pexels', () => pexels(s.query, fmt)]);
    else if (svc.fallback) notes.push(svc.reason);
    for (const [name, fn] of rungs) {
      if (opts.length >= n) break;
      let cands = [];
      try { cands = await fn(); } catch (e) { tried.push(`${name} failed (${e.message})`); continue; }
      cands = cands.filter((c) => c.url && !STOCK.test(c.url + ' ' + (c.landing || '')) && Math.min(c.w || 0, c.h || 0) >= 480);
      const portrait = (c) => (c.h || 0) / Math.max(1, c.w || 1);
      if (fmt === '9:16') cands.sort((a, b) => portrait(b) - portrait(a) > 0.3 ? 1 : portrait(a) - portrait(b) > 0.3 ? -1 : 0);
      let got = 0;
      for (const c of cands) {
        if (opts.length >= n) break;
        const id = `${s.beat}-${opts.length + 1}`;
        try {
          const d = await download(c.url, path.join(pDir, 'assets', 'found', s.beat, `${opts.length + 1}-${name}`));
          opts.push({ id, ref: path.relative(pDir, d.file).replace(/\\/g, '/'), file: path.relative(pDir, d.file).replace(/\\/g, '/'), tier: name === 'pexels' ? 'stock' : 'open', source: name, via: c.via || null, title: c.title, creator: c.creator, licence: c.licence, licenceUrl: c.licenceUrl, landing: c.landing, w: d.w, h: d.h, kind: 'image' });
          got++;
        } catch { /* next candidate */ }
      }
      tried.push(`${name} ${got}`);
    }
    // keep the old pick if it is still an option; drop old files that are no longer listed
    const old = ledger.slots[s.beat];
    ledger.slots[s.beat] = { query: s.query, at: new Date().toISOString(), options: opts, pick: old?.pick && opts.some((o) => o.id === old.pick) ? old.pick : null, tried, ...(arch ? { archive: arch } : {}) };
  }
  await ensureDir(path.dirname(ledgerFile(job))); await writeJSON(ledgerFile(job), ledger);
  const sheets = await lookSheets(job, ledger, slots.map((s) => s.beat));
  return { job, slots: slots.map((s) => ({ beat: s.beat, query: s.query, options: ledger.slots[s.beat].options.map((o) => ({ id: o.id, tier: o.tier, source: o.source, title: o.title, licence: o.licence, ref: o.ref, at: o.archive?.t })), tried: ledger.slots[s.beat].tried, survey: ledger.slots[s.beat].archive?.survey || null })), sheets, notes, ledger: path.relative(ROOT, ledgerFile(job)) };
}

/** M39: one archive option: a sharp still at t (the thumbnail if the seek fails) for the look-sheet; the clip is cut on --pick. */
async function archiveOption(job, beat, k, film, t, thumb) {
  const pDir = projectDir(job), R = await import('./retro.mjs');
  const still = path.join(pDir, 'assets', 'found', beat, `${k}-archive.jpg`);
  if (!(await R.archiveStill(film.src, t, still))) await fsp.copyFile(thumb, still);
  const P = await probe(still), rel = path.relative(pDir, still).replace(/\\/g, '/');
  return { id: `${beat}-${k}`, ref: rel, file: rel, tier: 'archive', source: 'archive.org', title: `${film.title}${/\d{4}/.test(film.year || '') ? ` (${/\d{4}/.exec(film.year)[0]}${/\d{4}s/.test(film.year) ? 's' : ''})` : ''} at ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`,
    creator: null, licence: film.licence, licenceUrl: film.licenseurl, landing: film.page, w: P.video?.width, h: P.video?.height, kind: 'video', archive: { id: film.id, key: film.key, t, src: film.src } };
}

/** M39: Claude's own frames from the survey sheet ("a@83.2,b@140"): they replace the slot's archive options. */
export async function archiveFrames(job, spec) {
  const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(String(spec || '').trim());
  if (!m) throw new BeneficError('Say which beat and frames', 'benefic assets <job> --archive-frames "B05=a@83.2,b@140" (letters and seconds from archive-survey.jpg)');
  const beat = m[1], L = await readLedger(job), s = L.slots[beat];
  if (!s?.archive?.films?.length) throw new BeneficError(`${beat} has no archive films yet`, `benefic assets ${job} --beat ${beat} --archive`);
  const want = m[2].split(/[\s,]+/).filter(Boolean).map((x) => { const q = /^([a-f])@([\d.]+)$/i.exec(x); if (!q) throw new BeneficError(`"${x}" is not a frame`, 'Write <film letter>@<seconds>, e.g. a@83.2'); return { key: q[1].toLowerCase(), t: Number(q[2]) }; });
  const pDir = projectDir(job), dir = await ensureDir(path.join(pDir, 'assets', 'found', beat));
  for (const w of want) if (!s.archive.films.some((f) => f.key === w.key)) throw new BeneficError(`No film "${w.key}" for ${beat}`, `Films: ${s.archive.films.map((f) => `${f.key} = ${f.title}`).join('; ')}`);
  const old = s.options.filter((x) => x.tier === 'archive');
  const opts = s.options.filter((o) => o.tier !== 'archive').map((o, i) => ({ ...o, id: `${beat}-${i + 1}` }));
  for (const o of old) { await fsp.rm(path.join(pDir, o.file), { force: true }); if (o.clip) await fsp.rm(path.join(pDir, o.clip), { force: true }); }
  for (const w of want) {
    const film = s.archive.films.find((f) => f.key === w.key);
    const thumb = path.join(dir, `archive-${w.key}-${w.t}.jpg`);
    if (!exists(thumb)) { const R = await import('./retro.mjs'); if (!(await R.archiveStill(film.src, w.t, thumb))) throw new BeneficError(`No frame at ${w.t} s in ${film.id}`, 'Pick a time from the survey sheet.'); }
    opts.push(await archiveOption(job, beat, opts.length + 1, film, w.t, thumb));
  }
  s.options = opts; s.pick = null; await writeJSON(ledgerFile(job), L);
  const sheets = await lookSheets(job, L, [beat]);
  return { job, beat, options: opts.map((o) => ({ id: o.id, tier: o.tier, title: o.title })), sheets };
}

/** M39: how long a beat's cutaway runs (the timed beat map, else 4 s). */
export async function beatSeconds(job, beat) {
  const timed = await readJSON(path.join(projectDir(job), 'plan', 'beatmap.timed.json'));
  const tb = timed?.beats?.find((x) => x.id === beat);
  if (tb && Number.isFinite(tb.on) && Number.isFinite(tb.off) && tb.off > tb.on) return +(tb.off - tb.on).toFixed(3);
  if (tb && Number.isFinite(tb.start) && Number.isFinite(tb.end) && tb.end > tb.start) return +(tb.end - tb.start + 0.4).toFixed(3);
  return 4;
}

/** One row per slot, the options side by side with their id + source: Claude looks for watermarks, text and the wrong subject. */
async function lookSheets(job, ledger, beats) {
  const pDir = projectDir(job), font = timestampFont(), dir = await ensureDir(path.join(pDir, 'assets', 'found')), out = [];
  for (const f of await fsp.readdir(dir)) if (/^sheet-\d+\.jpg$/.test(f)) await fsp.rm(path.join(dir, f), { force: true });
  const rows = beats.filter((b) => ledger.slots[b]?.options?.length);
  for (let i = 0; i < rows.length; i += 6) {
    const part = rows.slice(i, i + 6), args = ['-v', 'error', '-nostdin', '-y'], fc = [], rowLabels = [];
    let k = 0;
    for (const b of part) {
      const cells = [];
      for (const o of ledger.slots[b].options) {
        const src = o.file ? path.join(pDir, o.file) : path.join(ROOT, o.sheet);
        args.push('-i', src);
        const lab = `${o.id} ${o.source}`.replace(/[':\\]/g, ' ');
        fc.push(`[${k}:v]scale=360:360:force_original_aspect_ratio=decrease,pad=360:360:(ow-iw)/2:(oh-ih)/2:color=0x202226${font ? `,drawtext=fontfile='${font}':text='${lab}':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7` : ''},trim=end_frame=1[v${k}]`);
        cells.push(`[v${k}]`); k++;
      }
      while (cells.length < 3) { fc.push(`color=c=0x111214:s=360x360:d=0.04[v${k}]`); cells.push(`[v${k}]`); k++; }
      fc.push(`${cells.join('')}hstack=inputs=${cells.length}[r${rowLabels.length}]`); rowLabels.push(`[r${rowLabels.length}]`);
    }
    fc.push(rowLabels.length > 1 ? `${rowLabels.join('')}vstack=inputs=${rowLabels.length}[out]` : `${rowLabels[0]}null[out]`);
    const f = path.join(dir, `sheet-${out.length + 1}.jpg`);
    await runOk(FFMPEG, [...args, '-filter_complex', fc.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '4', f], 'asset look-sheet');
    out.push(path.relative(ROOT, f).replace(/\\/g, '/'));
  }
  return out;
}

export function formatHunt(r) {
  const L = [];
  for (const s of r.slots) {
    L.push(`${s.beat} "${s.query}": ${s.options.length} option(s) (${s.tried.join(', ')})`);
    for (const o of s.options) L.push(`  ${o.id}  ${o.tier.padEnd(5)} ${o.source.padEnd(9)} ${o.licence || ''} · ${String(o.title || '').slice(0, 70)}`);
    if (s.survey) L.push(`  archive survey: ${s.survey} (every thumbnail, labelled film@seconds); better frames: --archive-frames "${s.beat}=a@83.2,b@140"`);
    if (!s.options.length) L.push('  NEEDS A LOOK: nothing found; try other words (--query), the user\'s own file (the Studio Visuals step), or a graphic instead.');
  }
  if (r.sheets.length) L.push(`NEEDS A LOOK: ${r.sheets.join(', ')}: drop any option with a watermark, burnt-in text or the wrong subject (benefic assets <job> --drop B05-2), then pick (--pick B05-1) or let the user pick in the Studio Visuals step.`);
  for (const n of r.notes) L.push(`NOTE ${n}`);
  return L.join('\n');
}

/** Remove an option Claude rejected on the look-sheet (watermark, text, wrong subject). */
export async function dropOption(job, optId) {
  const L = await readLedger(job), beat = optId.replace(/-\d+$/, ''), s = L.slots[beat];
  const o = s?.options?.find((x) => x.id === optId); if (!o) throw new BeneficError(`No option ${optId}`, 'benefic assets <job> lists them.');
  s.options = s.options.filter((x) => x.id !== optId); s.dropped = [...(s.dropped || []), { id: optId, title: o.title, source: o.source }];
  if (o.file) await fsp.rm(path.join(projectDir(job), o.file), { force: true });
  if (s.pick === optId) s.pick = null;
  await writeJSON(ledgerFile(job), L);
  return { job, dropped: optId, left: s.options.length };
}

/** An option goes on its beat: plan/beatmap.json broll.asset = the file (job-relative) or lib:<id>; the ledger keeps the pick. */
export async function pickOption(job, optId) {
  const L = await readLedger(job), beat = optId.replace(/-\d+$/, ''), s = L.slots[beat];
  const o = s?.options?.find((x) => x.id === optId); if (!o) throw new BeneficError(`No option ${optId}`, 'benefic assets <job> lists them.');
  const f = path.join(projectDir(job), 'plan', 'beatmap.json'), plan = await readJSON(f);
  if (o.tier === 'archive') {   // M39: cut the clip now: the beat's length, in the job's frame size; previews and the export both use this file
    const pDir = projectDir(job), need = await beatSeconds(job, beat), fmt = (await (await import('./styles.mjs')).formatOf(job).catch(() => null)) || '9:16';
    const [W, H] = fmt === '16:9' ? [1920, 1080] : fmt === '1:1' ? [1080, 1080] : fmt === '4:5' ? [1080, 1350] : [1080, 1920];
    const clip = path.join(pDir, 'assets', 'found', beat, `${optId.split('-').pop()}-archive.mp4`);
    if (!o.clip || o.cut?.need !== need || o.cut?.size !== `${W}x${H}` || !exists(path.join(pDir, o.clip))) {
      log(`  ${optId}: cutting ${need.toFixed(1)} s from ${o.archive.id} at ${o.archive.t} s ...`);
      const R = await import('./retro.mjs');
      const c = await R.archiveCutaway({ src: o.archive.src, t: o.archive.t, need, W, H, out: clip, crop: o.archive.crop ?? null, winDir: PATHS.tmp });
      o.clip = path.relative(pDir, clip).replace(/\\/g, '/'); const { file: _f, ...rest } = c; o.cut = { need, size: `${W}x${H}`, ...rest };
    }
    o.ref = o.clip;
  }
  const pr = picRef(plan, beat);
  if (pr) {   // M30: a slot picture gets the file; the beat stays a picture beat
    pr.p.asset = o.ref; await writeJSON(f, plan);
    s.pick = optId; await writeJSON(ledgerFile(job), L);
    log(`  ${beat} ← ${o.ref} (${o.source})`);
    return { job, beat, pick: optId, asset: o.ref, source: o.source };
  }
  const b = plan?.beats?.find((x) => x.id === beat);
  if (!b) throw new BeneficError(`No beat ${beat} in the beat map`, 'A found picture goes on a B-roll beat.');
  if (b.treatment !== 'broll') { b.treatment = 'broll'; for (const k of ['items', 'count', 'options', 'pick']) delete b[k]; b.kind = 'cutaway'; b.layout = b.layout === 'split' ? 'split' : 'full'; }
  b.broll = { ...(b.broll || {}), query: b.broll?.query || s.query, asset: o.ref };
  await writeJSON(f, plan);
  s.pick = optId; await writeJSON(ledgerFile(job), L);
  if (o.tier === 'own') { const idx = await readIndex(), c = idx.clips.find((x) => `lib:${x.id}` === o.ref); if (c) { c.uses = [...(c.uses || []).filter((u) => !(u.job === job && u.beat === beat)), { job, beat, at: new Date().toISOString() }]; await writeJSON(LIB_INDEX, idx); } }
  log(`  ${beat} ← ${o.ref} (${o.source})`);
  return { job, beat, pick: optId, asset: o.ref, source: o.source };
}

/** Attribution for what the edit uses (picked options that aren't the user's own). */
export async function credits(job) {
  const L = await readLedger(job), lines = [];
  let archive = false;
  for (const [beat, s] of Object.entries(L.slots)) { const o = s.options.find((x) => x.id === s.pick); if (o?.tier === 'archive' || o?.credit) archive = true; if (o && (o.tier !== 'own' || o.credit)) lines.push(`${beat}: "${o.title}"${o.creator ? ` by ${o.creator}` : ''} (${o.licence}${o.licenceUrl ? `, ${o.licenceUrl}` : ''}) ${o.landing || ''}`.trim()); }
  if (archive) { const { CREDIT } = await import('./retro.mjs'); lines.push(`${CREDIT}.`); }
  return lines;
}
