// M25 brand: the creator profile (one interview, asked once), client brand kits (one job only), fonts found on disk,
// colours + logo read from a website, and the contrast checks the brand-kit page shows.
//   profile.json "brand"  { creatorName, brandName, handle, platform, niche, website, tagline, logo: {light, dark}, brollDirs[], asked[] }
//   profile.json "design" { colors.accent/accent2/ink/paper, fonts.display/text/caption, fontFiles[] }   (the settings layer every style reads)
//   assets/kits/<id>/kit.json  { id, name, brand: {...}, design: {...} }   a client's kit; project.json "kit": "<id>" puts it on ONE job,
//   layered over the style (preset.mjs stageSettings), so the client's colours and fonts win there and nowhere else.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, PATHS, BeneficError, readJSON, readJSONStrict, writeJSON, exists, ensureDir, slug, log } from './util.mjs';
import { loadProject, saveProject } from './project.mjs';

export const PROFILE = path.join(ROOT, 'profile.json');
export const KITS_DIR = path.join(ROOT, 'assets', 'kits');
export const FONT_DIR = path.join(ROOT, 'assets', 'fonts');
const UA = 'Benefic/1.0 (personal video editor)';

// ---------- the interview: one question at a time, each answer saved straight away, never asked twice ----------
/** type: text | choice | color | font | logo | folders | url. to: where the answer lives (brand.* or design.*). */
export const QUESTIONS = [
  { id: 'creatorName', q: 'What name do you go by on camera?', type: 'text', to: 'brand.creatorName', hint: 'Used on name tags and lower thirds.' },
  { id: 'brandName', q: 'What is the brand called? (Leave it as your name if it is you.)', type: 'text', to: 'brand.brandName', def: (b) => b.creatorName },
  { id: 'handle', q: 'Your main handle?', type: 'text', to: 'brand.handle', hint: 'e.g. @yourname: end cards and the brand graphic.' },
  { id: 'platform', q: 'Where do most of your videos go?', type: 'choice', to: 'brand.platform', options: ['instagram', 'tiktok', 'shorts', 'youtube', 'linkedin', 'everywhere'], def: () => 'everywhere', hint: 'Sets the safe zones 9:16 graphics keep clear of.' },
  { id: 'niche', q: 'What are your videos about, in a few words?', type: 'text', to: 'brand.niche', hint: 'Helps Claude pick styles, hooks and pictures.' },
  { id: 'website', q: 'Do you have a website? Benefic can read your colours and logo from it.', type: 'url', to: 'brand.website', optional: true },
  { id: 'accent', q: 'Your main brand colour?', type: 'color', to: 'design.colors.accent', def: () => '#FF5A36', hint: 'Highlights, pills, emphasis words.' },
  { id: 'accent2', q: 'A second colour, for numbers and small highlights?', type: 'color', to: 'design.colors.accent2', def: () => '#FFD23F' },
  { id: 'display', q: 'Headline font?', type: 'font', to: 'design.fonts.display', def: () => 'Inter', hint: 'Fonts on this PC are listed; each is shown in real words.' },
  { id: 'caption', q: 'Caption font?', type: 'font', to: 'design.fonts.caption', def: (b, d) => d?.fonts?.display?.family || 'Inter' },
  { id: 'logo', q: 'Your logo? (a PNG or SVG; one for dark backgrounds and, if you have it, one for light)', type: 'logo', to: 'brand.logo', optional: true },
  { id: 'brollDirs', q: 'Where do you keep your own B-roll? (one or more folders)', type: 'folders', to: 'brand.brollDirs', optional: true, hint: 'Benefic indexes it once, then finds your own clips for a line before looking anywhere else.' },
  { id: 'tagline', q: 'A tagline or one-line promise, if you use one?', type: 'text', to: 'brand.tagline', optional: true },
];

const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) { const ks = p.split('.'); let a = o; for (const k of ks.slice(0, -1)) a = a[k] = (a[k] && typeof a[k] === 'object') ? a[k] : {}; a[ks.at(-1)] = v; }

export async function readProfile() { return (await readJSONStrict(PROFILE)) || {}; }   // BE1 #39: a damaged file is an error, never saved over
const kitFile = (id) => path.join(KITS_DIR, slug(id), 'kit.json');
export async function readKit(id) { const k = await readJSON(kitFile(id)); if (!k) throw new BeneficError(`No brand kit "${id}"`, 'benefic kit (lists them) · benefic kit new <id> --name "Client" [--site https://…]'); return k; }
/** The target an answer is written to: the profile, or a client kit (same shape: brand + design). */
async function loadTarget(kit) { return kit ? readKit(kit) : readProfile(); }
async function saveTarget(kit, obj) { if (kit) await writeJSON(kitFile(kit), obj); else await writeJSON(PROFILE, obj); }

/** The value shown for a question (colour/font answers read back from the design tokens). */
function answerOf(obj, Q) {
  const v = getPath(obj, Q.to);
  if (Q.type === 'font') return v?.family || null;
  return v ?? null;
}

/** Where the interview is: answered / skipped / the next question (with its default and any website suggestions). */
export async function interview({ kit } = {}) {
  const obj = await loadTarget(kit), b = obj.brand || {}, asked = new Set(b.asked || []);
  const rows = QUESTIONS.map((Q) => ({ ...Q, def: Q.def ? Q.def(b, obj.design) : null, answer: answerOf(obj, Q), asked: asked.has(Q.id) }));
  const next = rows.find((r) => !r.asked) || null;
  if (next?.type === 'color' && b.site?.colors?.length) next.suggest = b.site.colors;
  if (next?.type === 'logo' && b.site?.logos?.length) next.suggest = b.site.logos;
  return { kit: kit || null, done: !next, next, rows: rows.map(({ def, ...r }) => ({ ...r, def })) };
}

/** Save one answer (or skip it with value null on an optional question). Fonts are copied into assets/fonts when needed. */
export async function answer(id, value, { kit } = {}) {
  const Q = QUESTIONS.find((x) => x.id === id); if (!Q) throw new BeneficError(`No question "${id}"`, `One of: ${QUESTIONS.map((x) => x.id).join(', ')}`);
  const obj = await loadTarget(kit); obj.brand = obj.brand || {};
  if (value == null || value === '') {
    if (!Q.optional && !Q.def) throw new BeneficError(`"${Q.q}" needs an answer`, 'Give one, or the default.');
    if (!Q.optional) value = Q.def(obj.brand, obj.design);
  }
  if (value != null && value !== '') {
    if (Q.type === 'color') { value = normHex(value); if (!value) throw new BeneficError(`Not a colour: ${value}`, 'Use #RRGGBB, e.g. #FF5A36'); }
    if (Q.type === 'choice' && !Q.options.includes(value)) throw new BeneficError(`"${value}" is not one of ${Q.options.join(', ')}`, '');
    if (Q.type === 'url') { value = String(value).trim(); if (!/^https?:\/\//i.test(value)) value = 'https://' + value; }
    if (id === 'handle') value = String(value).trim().replace(/^@?/, '@');
    if (Q.type === 'folders') { value = (Array.isArray(value) ? value : String(value).split(/[;\n]/)).map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean); for (const d of value) if (!exists(d)) throw new BeneficError(`Folder not found: ${d}`, 'Give a folder that exists (quote paths with spaces).'); }
    if (Q.type === 'logo') value = await saveLogo(value, kit);
    if (Q.type === 'font') { const f = await useFont(String(value), obj); value = { family: f.family, fallback: f.fallback }; }
    setPath(obj, Q.to, value);
    if (id === 'display') setPath(obj, 'design.fonts.text', value);
    if (id === 'platform') setPath(obj, 'design.safe', { platform: ['instagram', 'tiktok', 'shorts'].includes(value) ? value : 'all' });
  }
  obj.brand.asked = [...new Set([...(obj.brand.asked || []), id])];
  if (id === 'website' && value) { try { obj.brand.site = await scanSite(value, kit ? path.join(KITS_DIR, slug(kit), 'site') : path.join(ROOT, 'assets', 'brand', 'site')); } catch (e) { obj.brand.site = { error: e.message }; } }
  await saveTarget(kit, obj);
  return { id, value, next: (await interview({ kit })).next };
}

/** Logo: a file path (copied into the brand folder) or { light, dark } paths. Stored relative to the Benefic folder. */
async function saveLogo(v, kit) {
  const dir = await ensureDir(kit ? path.join(KITS_DIR, slug(kit)) : path.join(ROOT, 'assets', 'brand'));
  const one = async (src, tag) => {
    if (!src) return null;
    const abs = path.isAbsolute(src) ? src : path.join(ROOT, src);
    if (!exists(abs)) throw new BeneficError(`Logo not found: ${src}`, 'Give a PNG or SVG file.');
    if (!/\.(png|svg|jpe?g|webp)$/i.test(abs)) throw new BeneficError(`A logo must be PNG, SVG, JPG or WebP: ${src}`, '');
    const dest = path.join(dir, `logo-${tag}${path.extname(abs).toLowerCase()}`);
    if (path.resolve(abs) !== path.resolve(dest)) await fsp.copyFile(abs, dest);
    return path.relative(ROOT, dest).replace(/\\/g, '/');
  };
  if (typeof v === 'string') return { dark: await one(v, 'dark'), light: null };
  return { dark: await one(v.dark, 'dark'), light: await one(v.light, 'light') };
}

// ---------- colours ----------
export function normHex(s) {
  const m = String(s || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return '#' + h.toUpperCase();
}
const rgb = (h) => { const n = parseInt(normHex(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (h) => { const [r, g, b] = rgb(h).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio, 1..21. */
export function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; }
function hsl(h) { const [r, g, b] = rgb(h).map((c) => c / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; return { s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l }; }

/** The brand-kit page's checks: each pair the graphics actually draw, PASS ≥ 4.5 (text), OK ≥ 3 (large text), else LOW. */
export function contrastChecks(colors) {
  const c = { ink: '#FFFFFF', paper: '#0E0F12', accent: '#FF5A36', accent2: '#FFD23F', ...(colors || {}) };
  const pairs = [['ink', 'paper', 'text on the card'], ['accent', 'paper', 'accent words on the card'], ['ink', 'accent', 'text on an accent pill'], ['accent2', 'paper', 'numbers on the card']];
  return pairs.map(([f, b, what]) => { const r = contrast(c[f], c[b]); return { fg: f, bg: b, what, ratio: r, verdict: r >= 4.5 ? 'PASS' : r >= 3 ? 'OK (large text only)' : 'LOW' }; });
}

// ---------- fonts on this PC ----------
const FONT_DIRS = () => [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'), process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts') : null, FONT_DIR].filter((d) => d && exists(d));

/** Family + style names from a TTF/OTF (first face of a TTC): the 'name' table, Windows English first. */
export function fontNames(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const rd = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b; };
    let base = 0; const head = rd(0, 12);
    if (head.toString('latin1', 0, 4) === 'ttcf') base = rd(12, 4).readUInt32BE(0);
    const off = rd(base, 12), n = off.readUInt16BE(4); if (n > 200) return null;
    const recs = rd(base + 12, n * 16); let name = null, variable = false;
    for (let i = 0; i < n; i++) { const tag = recs.toString('latin1', i * 16, i * 16 + 4); if (tag === 'name') name = { o: recs.readUInt32BE(i * 16 + 8), l: recs.readUInt32BE(i * 16 + 12) }; if (tag === 'fvar') variable = true; }
    if (!name || name.l > 2e6) return null;
    const t = rd(name.o, name.l), count = t.readUInt16BE(2), so = t.readUInt16BE(4), got = {};
    for (let i = 0; i < count; i++) {
      const p = 6 + i * 12, plat = t.readUInt16BE(p), lang = t.readUInt16BE(p + 4), id = t.readUInt16BE(p + 6), len = t.readUInt16BE(p + 8), o = so + t.readUInt16BE(p + 10);
      if (![1, 2, 4, 16, 17].includes(id) || o + len > t.length) continue;
      let s = null, rank = 0;
      if (plat === 3) { const b = Buffer.from(t.subarray(o, o + len)); b.swap16(); s = b.toString('utf16le'); rank = lang === 0x409 ? 3 : 2; }
      else if (plat === 1 && lang === 0) { s = t.toString('latin1', o, o + len); rank = 1; }
      if (s && (!got[id] || got[id].rank < rank)) got[id] = { s, rank };
    }
    const family = (got[16] || got[1])?.s, style = (got[17] || got[2])?.s || 'Regular';
    return family ? { family: family.trim(), style: style.trim(), full: got[4]?.s || family, variable } : null;
  } catch { return null; } finally { if (fd != null) fs.closeSync(fd); }
}

/** Every font family on this PC: [{ family, faces: [{ style, file, weight, italic, variable }] }], cached by folder state. */
export async function diskFonts() {
  const dirs = FONT_DIRS(), files = [];
  for (const d of dirs) for (const f of await fsp.readdir(d).catch(() => [])) if (/\.(ttf|otf|ttc)$/i.test(f)) files.push(path.join(d, f));
  const key = crypto.createHash('sha1').update(files.map((f) => { try { return f + fs.statSync(f).mtimeMs; } catch { return f; } }).join('|')).digest('hex').slice(0, 16);
  const cacheF = path.join(PATHS.cache, 'fonts.json');
  const cached = await readJSON(cacheF);
  if (cached?.key === key) return cached.families;
  const fam = new Map();
  for (const f of files) {
    const n = fontNames(f); if (!n) continue;
    const st = n.style.toLowerCase();
    const weight = n.variable ? '100 900' : /thin|hairline/.test(st) ? '100' : /extra ?light|ultra ?light/.test(st) ? '200' : /light/.test(st) ? '300' : /medium/.test(st) ? '500' : /semi ?bold|demi/.test(st) ? '600' : /extra ?bold|ultra ?bold/.test(st) ? '800' : /black|heavy/.test(st) ? '900' : /bold/.test(st) ? '700' : '400';
    if (!fam.has(n.family)) fam.set(n.family, { family: n.family, faces: [] });
    fam.get(n.family).faces.push({ style: n.style, file: f, weight, italic: /italic|oblique/.test(st), variable: n.variable });
  }
  const families = [...fam.values()].sort((a, b) => a.family.localeCompare(b.family));
  await ensureDir(path.dirname(cacheF)); await writeJSON(cacheF, { key, at: new Date().toISOString(), families });
  return families;
}

/** Make a family usable by the renderer: copy its regular/bold/italic faces (or its variable file) into assets/fonts and
 *  add them to the target's design.fontFiles (preset.mjs unions fontFiles across layers, so a style's own fonts stay). */
export async function useFont(family, target) {
  const all = await diskFonts();
  const F = all.find((x) => x.family.toLowerCase() === family.toLowerCase());
  if (!F) { const near = all.filter((x) => x.family.toLowerCase().includes(family.toLowerCase().split(' ')[0])).slice(0, 5).map((x) => x.family); throw new BeneficError(`Font "${family}" is not on this PC`, near.length ? `Close: ${near.join(', ')}` : 'Install it (double-click the .ttf → Install), or pick one benefic brand --fonts lists.'); }
  const serifish = /serif|garamond|times|georgia|playfair|baskerville|caslon|bodoni/i.test(F.family) && !/sans/i.test(F.family);
  const pick = F.faces.some((x) => x.variable) ? F.faces.filter((x) => x.variable) : F.faces.filter((x) => ['400', '700'].includes(x.weight)).slice(0, 4);
  const faces = pick.length ? pick : F.faces.slice(0, 2);
  await ensureDir(FONT_DIR);
  target.design = target.design || {};
  const list = target.design.fontFiles || [];
  for (const fc of faces) {
    const name = path.basename(fc.file);
    const dest = path.join(FONT_DIR, name);
    if (!exists(dest)) await fsp.copyFile(fc.file, dest);
    if (!list.some((x) => x.file === name)) list.push({ family: F.family, file: name, weight: fc.weight, ...(fc.italic ? { style: 'italic' } : {}) });
  }
  target.design.fontFiles = list;
  return { family: F.family, fallback: serifish ? 'Georgia, serif' : 'Arial, sans-serif', files: faces.map((x) => path.basename(x.file)) };
}

// ---------- a website's colours and logo ----------
async function get(url, { binary = false, timeout = 15000 } = {}) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: binary ? '*/*' : 'text/html,text/css,*/*' }, redirect: 'follow', signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { url: r.url, type: r.headers.get('content-type') || '', body: binary ? Buffer.from(await r.arrayBuffer()) : await r.text() };
  } finally { clearTimeout(t); }
}

/** Colours from CSS text, most used first, greys and near-white/black dropped, near-duplicates merged. */
export function rankColors(cssTexts, extra = []) {
  const count = new Map();
  const add = (h, w = 1) => { h = normHex(h); if (!h) return; const { s, l } = hsl(h); if (s < 0.22 || l < 0.08 || l > 0.94) return; count.set(h, (count.get(h) || 0) + w); };
  for (const t of cssTexts) {
    for (const m of t.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) add('#' + m[1]);
    for (const m of t.matchAll(/rgba?\(\s*(\d{1,3})[ ,]+(\d{1,3})[ ,]+(\d{1,3})/gi)) add('#' + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, '0')).join(''));
  }
  for (const h of extra) add(h, 25);   // theme-color and similar declared brand colours weigh most
  const out = [];
  for (const [h] of [...count.entries()].sort((a, b) => b[1] - a[1])) {
    const [r, g, b] = rgb(h);
    if (out.some((o) => { const [x, y, z] = rgb(o); return Math.abs(x - r) + Math.abs(y - g) + Math.abs(z - b) < 60; })) continue;
    out.push(h); if (out.length >= 5) break;
  }
  return out;
}

/** Read a site's brand colours (theme-color, CSS) and logo candidates (icons, og:image, <img> named logo), saved to outDir. */
export async function scanSite(url, outDir) {
  const page = await get(url);
  const html = page.body, base = page.url;
  const abs = (u) => { try { return new URL(u.replace(/&amp;/g, '&'), base).href; } catch { return null; } };
  const attr = (tag, a) => (tag.match(new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`, 'i')) || [])[1];
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const theme = metas.filter((m) => /name\s*=\s*["'](theme-color|msapplication-TileColor)["']/i.test(m)).map((m) => attr(m, 'content')).filter(Boolean);
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  css.push(...[...html.matchAll(/style\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]));
  const host = new URL(base).host;
  const sheets = links.filter((l) => /rel\s*=\s*["']stylesheet["']/i.test(l)).map((l) => abs(attr(l, 'href') || '')).filter((u) => u && new URL(u).host === host).slice(0, 3);
  for (const s of sheets) { try { css.push((await get(s)).body.slice(0, 2e6)); } catch { /* one sheet failing is fine */ } }
  const colors = rankColors(css, theme);
  const cands = [];   // the logo drawn on the page first, then the biggest app icon, the share image, other icons, the favicon
  for (const m of [...html.matchAll(/<img\b[^>]*>/gi)].map((x) => x[0]).filter((t) => /logo/i.test(t)).slice(0, 2)) cands.push({ url: abs(attr(m, 'src') || ''), kind: 'logo on the page' });
  const icons = links.map((l) => ({ l, rel: (attr(l, 'rel') || '').toLowerCase() })).filter((x) => /apple-touch-icon|icon|mask-icon/.test(x.rel)).map(({ l, rel }) => ({ url: abs(attr(l, 'href') || ''), kind: rel.includes('apple') ? 'app icon' : 'icon', px: Number((attr(l, 'sizes') || '').split('x')[0]) || (/\.svg/i.test(attr(l, 'href') || '') ? 999 : 0) })).sort((a, b) => b.px - a.px);
  if (icons[0]) cands.push(icons[0]);
  const og = metas.find((m) => /property\s*=\s*["']og:image["']/i.test(m)); if (og) cands.push({ url: abs(attr(og, 'content') || ''), kind: 'share image' });
  cands.push(...icons.slice(1, 3));
  cands.push({ url: abs('/favicon.ico'), kind: 'favicon' });
  await ensureDir(outDir);
  const logos = [], seen = new Set();
  for (const c of cands.filter((x) => x.url && !seen.has(x.url) && seen.add(x.url))) {
    if (logos.length >= 5) break;
    try {
      const r = await get(c.url, { binary: true });
      const ext = /svg/.test(r.type) || /\.svg(\?|$)/i.test(c.url) ? '.svg' : /png/.test(r.type) ? '.png' : /jpe?g/.test(r.type) ? '.jpg' : /webp/.test(r.type) ? '.webp' : /icon/.test(r.type) || /\.ico(\?|$)/i.test(c.url) ? '.ico' : null;
      if (!ext || r.body.length < 200 || r.body.length > 8e6) continue;
      const f = path.join(outDir, `${logos.length + 1}-${slug(c.kind)}${ext}`);
      await fsp.writeFile(f, r.body);
      logos.push({ file: path.relative(ROOT, f).replace(/\\/g, '/'), kind: c.kind, from: c.url });
    } catch { /* skip that candidate */ }
  }
  const title = (html.match(/<title[^>]*>([^<]*)</i) || [])[1]?.trim() || '';
  const desc = attr(metas.find((m) => /name\s*=\s*["']description["']/i.test(m)) || '', 'content') || '';
  return { url: base, at: new Date().toISOString(), colors, logos, title, description: desc.slice(0, 300) };
}

// ---------- client kits ----------
export async function listKits() {
  const out = [];
  for (const d of await fsp.readdir(KITS_DIR, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue; const k = await readJSON(path.join(KITS_DIR, d.name, 'kit.json')); if (k) out.push({ id: d.name, name: k.name || d.name, accent: k.design?.colors?.accent || null, site: k.brand?.website || null });
  }
  return out;
}

/** A new client kit, starting from the user's own tokens (so an unanswered question looks like the user's brand, not blank). */
export async function newKit(id, { name, site } = {}) {
  const sid = slug(id); if (!sid) throw new BeneficError('A kit needs an id', 'benefic kit new <id> --name "Client name"');
  if (exists(kitFile(sid))) throw new BeneficError(`Kit "${sid}" already exists`, `benefic kit ${sid} (shows it) · benefic kit ${sid} --set accent=#…`);
  const kit = { id: sid, name: name || id, created: new Date().toISOString(), brand: { brandName: name || id, asked: ['brandName'] }, design: { colors: {}, fonts: {} } };
  await ensureDir(path.dirname(kitFile(sid))); await writeJSON(kitFile(sid), kit);
  if (site) { await answer('website', site, { kit: sid }); const k = await readKit(sid); if (k.brand.site?.colors?.[0]) { k.design.colors.accent = k.brand.site.colors[0]; if (k.brand.site.colors[1]) k.design.colors.accent2 = k.brand.site.colors[1]; k.brand.asked = [...new Set([...k.brand.asked, 'accent', 'accent2'])]; await writeJSON(kitFile(sid), k); } }
  return readKit(sid);
}

const KIT_STAGES = ['graphics', 'review', 'export'];   // what a kit's colours and fonts change (graphics are drawn from design tokens)
/** Put a client kit on ONE job (null = the user's own brand again). The done stages it changes become stale. */
export async function setJobKit(job, id) {
  if (id) await readKit(id);
  const p = await loadProject(job), was = p.kit || null;
  if ((id || null) === was) return { job, kit: was, was, stale: [] };
  if (id) p.kit = slug(id); else delete p.kit;
  const stale = [], restored = [], now = p.kit || null;
  for (const s of KIT_STAGES) {
    const st = p.stages?.[s]; if (!st) continue;
    if (st.status === 'stale' && st.kitPrev && (st.kitPrev.kit || null) === now) { p.stages[s] = { status: st.kitPrev.status, at: st.kitPrev.at, note: st.kitPrev.note }; restored.push(s); continue; }   // switched back to the kit it was made with
    if (['done', 'approved'].includes(st.status)) { p.stages[s] = { status: 'stale', at: st.at, note: `brand kit ${id ? `"${slug(id)}"` : 'removed'}`, kitPrev: { kit: was, status: st.status, at: st.at, note: st.note } }; stale.push(s); }
  }
  await saveProject(p);
  return { job, kit: now, was, stale, restored };
}

/** The kit layer for stageSettings: { [stage]: settings } from the job's kit, or null. Sync (stageSettings is hot). */
export function kitLayer(pDir) {
  if (!pDir) return null;
  try {
    const p = JSON.parse(fs.readFileSync(path.join(pDir, 'project.json'), 'utf8'));
    if (!p.kit) return null;
    return JSON.parse(fs.readFileSync(kitFile(p.kit), 'utf8'));
  } catch { return null; }
}

/** One short status block for `benefic brand` / `benefic kit <id>`: answers, the palette with its contrast checks, what's missing. */
export async function brandReport({ kit } = {}) {
  const obj = await loadTarget(kit), iv = await interview({ kit });
  const { stageSettings } = await import('./preset.mjs');
  const { DESIGN_DEFAULTS } = await import('./gfx.mjs');
  const { _about, ...dd } = DESIGN_DEFAULTS; void _about;
  const D = kit ? (await import('./preset.mjs')).deepMerge(await stageSettings('design', { defaults: dd }), obj.design || {}) : await stageSettings('design', { defaults: dd });
  const lines = [`${kit ? `KIT ${kit} (${obj.name})` : 'YOUR BRAND'}: ${iv.rows.filter((r) => r.asked).length}/${QUESTIONS.length} answered`];
  for (const r of iv.rows) lines.push(`  ${r.asked ? (r.answer == null || (Array.isArray(r.answer) && !r.answer.length) ? '–' : '✓') : '·'} ${r.id.padEnd(12)} ${r.answer == null ? (r.asked ? '(skipped)' : '') : typeof r.answer === 'object' && !Array.isArray(r.answer) ? JSON.stringify(r.answer) : Array.isArray(r.answer) ? r.answer.join(' ; ') : r.answer}`);
  const checks = contrastChecks(D.colors);
  lines.push(`Palette: ${Object.entries(D.colors || {}).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  for (const c of checks) if (c.verdict !== 'PASS') lines.push(`  ${c.verdict === 'LOW' ? 'WARN' : 'NOTE'} ${c.fg} on ${c.bg} (${c.what}): ${c.ratio}:1 ${c.verdict}`);
  if (obj.brand?.site?.colors?.length) lines.push(`From ${obj.brand.site.url}: colours ${obj.brand.site.colors.join(' ')} · ${obj.brand.site.logos?.length || 0} logo file(s) in ${kit ? `assets/kits/${kit}/site/` : 'assets/brand/site/'}`);
  if (iv.next) lines.push(`NEXT QUESTION (${iv.next.id}): ${iv.next.q}${iv.next.def ? ` [default: ${iv.next.def}]` : ''}${iv.next.suggest ? ` [from the site: ${iv.next.suggest.map((s) => s.file || s).join(', ')}]` : ''}`);
  lines.push(`Brand kit page: the Studio's Brand page (#/brand${kit ? `/${kit}` : ''}).`);
  return { text: lines.join('\n'), kit: kit || null, design: { colors: D.colors, fonts: D.fonts }, checks, interview: iv };
}
