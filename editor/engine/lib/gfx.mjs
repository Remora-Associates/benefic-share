// M7 Graphics & captions: build every graphic of the APPROVED beat map as its own alpha layer, plus captions.
//   benefic gfx <job> --suggest   template per beat → gfx/gfx.json (Claude edits it) + gfx/briefs.md
//   benefic gfx <job>             face boxes → resolve + place (off the face, inside the safe area) → check-page
//                                 → render ONLY changed graphics to gfx/<id>.mov (ProRes 4444, alpha) → captions
//                                 → composite conform/cut-gfx.mp4 → gfx/sheet.jpg + gfx-review.md
//
// gfx/gfx.json (Claude edits; times always come from the timed beat map, never from here):
//   { "captions": { "look": "pop", "emphasis": ["swipe"] },                       (overrides of design.json "captions")
//     "graphics": {
//       "B01": { "template": "word", "variant": "slam" },
//       "B07": { "template": "cards", "title": "two products" },
//       "B05": { "template": "tag", "variant": "name", "sub": "Breakthrough Advertising" },
//       "B15": { "template": "custom-B15", "script": "gfx/custom/B15.js", "brief": "..." },   (a bespoke template)
//       "B09": { "text": ["Right for me?", "Worth my money?"] } },                 (item text, same count as the plan)
//     "skip": ["B11"] }
// Templates: engine/gfx/templates.js (word, tag, cards, brand, stat, steps, cta). A custom template is a script that
// calls MG.tpl("<name>", (el, g, c) => ({ seek(t) {} })) using only design tokens (var(--accent) …).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, STORAGE_ENV, BeneficError, log, runOk, renameRetry, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime, canvasSize } from './util.mjs';
import { stageSettings, presetTemplate, presetOf } from './preset.mjs';
import { projectDir, loadProject, saveProject, staleAfter } from './project.mjs';
import { PY } from './stt.mjs';
import { launch } from './cdp.mjs';
import { CAPTION_DEFAULTS, buildPhrases, placePhrases, toSrt, captionOptions, checkCoverage, checkCaptionPage } from './captions.mjs';
import { measureCaptions, scrimFor, hexRgb as rgbOfHex, framesAt, letterContrast } from './legibility.mjs';
import { imageDiff, decodePng } from './png.mjs';
import { matteWindows, computeMattes, matteFrame, coverage, backgroundGraph, behindGraph, presenterGraph, kallawayGraph, reelMatte, reelMatteSync, behindLayer } from './matte.mjs';
import { wideInfo, kallawayFrame, widePlate, wideMattes, PANEL_DEFAULTS } from './wide.mjs';
import { joinsOf, snapToCut, brollPlan, conformInsert, brollGraph, movesFilter, checkMoves, cropAt } from './moves.mjs';
import { slotsFor, slotRects, captionHits, slotGraph, formatSlots } from './slots.mjs';
import { headSync } from './head.mjs';
import { KIT_KINDS, KIT_TEMPLATES, kitResolve } from './cardkit.mjs';
import { lookFor, lookVariant } from './looks.mjs';
import { splitOf, splitGraph } from './split.mjs';   // M63

const GFX = path.join(ROOT, 'engine', 'gfx');
export const DESIGN_DEFAULTS = {
  _about: 'Benefic design tokens (M7). Graphics may use ONLY these colours and fonts (check-page fails anything else). profile.json "design" overrides.',
  colors: { ink: '#FFFFFF', paper: '#0E0F12', accent: '#FF5A36', accent2: '#FFD23F', muted: '#B4B8C2', stroke: '#000000' },
  css: {
    card: 'rgba(14,15,18,0.86)', line: 'rgba(255,255,255,0.18)', shadow: 'rgba(0,0,0,0.55)',
    lift: '0 18px 44px rgba(0,0,0,0.45)',
    field: 'radial-gradient(110% 80% at 12% 0%, rgba(255,90,54,0.30) 0%, rgba(255,90,54,0) 55%), linear-gradient(170deg, #1A1C21 0%, #0E0F12 100%)',
    grain: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>\")",
  },
  fonts: {
    display: { family: 'Inter', fallback: 'Arial, sans-serif' },
    text: { family: 'Inter', fallback: 'Arial, sans-serif' },
    caption: { family: 'Inter', fallback: 'Arial, sans-serif' },
    serif: { family: 'Instrument Serif', fallback: 'Georgia, serif' },
  },
  fontFiles: [
    { family: 'Inter', file: 'Inter-Variable.ttf', weight: '100 900' },
    { family: 'Instrument Serif', file: 'InstrumentSerif-Regular.ttf', weight: '400' },
    { family: 'Instrument Serif', file: 'InstrumentSerif-Italic.ttf', weight: '400', style: 'italic' },
  ],
  captions: {},
};
// where each layout's graphic may sit (fractions of the frame); the runtime then moves it off the face
export const REGION = {
  '9:16': { top: [0.07, 0.14, 0.79, 0.2], center: [0.07, 0.40, 0.79, 0.2], lower: [0.07, 0.60, 0.79, 0.16], split: [0, 0, 1, 0.5], full: [0, 0, 1, 1], behind: [0.06, 0.27, 0.80, 0.18] },   // behind (M19): where the top of the head overlaps the words
  '16:9': { float: [0.58, 0.12, 0.36, 0.5], panel: [0.52, 0.08, 0.44, 0.84], split: [0.5, 0, 0.5, 1], full: [0, 0, 1, 1], behind: [0.08, 0.10, 0.84, 0.32] },
};
const SAFE = { '9:16': [0.06, 0.13, 0.80, 0.65], '16:9': [0.05, 0.07, 0.90, 0.86] };   // x, y, w, h (fallback)
/** M16 platform safe zones (ghost-editor's measured app chrome, px at 1080×1920): what each app covers with its buttons and text.
 *  design.json "safe": { "platform": "all" | "instagram" | "tiktok" | "shorts" | "none" } ("all" = the union, the default for 9:16). */
export const SAFE_ZONES = { instagram: { top: 220, bottom: 420, right: 130, left: 60 }, tiktok: { top: 160, bottom: 480, right: 150, left: 60 }, shorts: { top: 140, bottom: 380, right: 140, left: 60 } };
export function safeArea(format, W, H, platform = 'all') {
  if (format !== '9:16' || platform === 'none' || !(platform === 'all' || SAFE_ZONES[platform])) { const S = SAFE[format] || SAFE['16:9']; return { x: Math.round(S[0] * W), y: Math.round(S[1] * H), w: Math.round(S[2] * W), h: Math.round(S[3] * H), platform: 'default' }; }
  const zs = platform === 'all' ? Object.values(SAFE_ZONES) : [SAFE_ZONES[platform]], k = W / 1080;
  const m = (key) => Math.max(...zs.map((z) => z[key])) * k;
  return { x: Math.round(m('left')), y: Math.round(m('top')), w: Math.round(W - m('left') - m('right')), h: Math.round(H - m('top') - m('bottom')), platform };
}
const TEMPLATE_BY_KIND = { hero_word: 'word', word: 'word', tag: 'tag', name: 'tag', name_tag: 'tag', quote: 'tag', count: 'cards', list: 'cards', logos: 'brand', logo: 'brand', brand: 'brand', stat: 'stat', number: 'stat', diagram: 'steps', steps: 'steps', flow: 'steps', process: 'steps', cta: 'cta' };
Object.assign(TEMPLATE_BY_KIND, { blackout: 'blackout', text_on_black: 'blackout', chapter_marker: 'chapmark', chapmark: 'chapmark', side_text: 'sidetext', sidetext: 'sidetext', impact: 'impact' });   // M31 long-form (engine/gfx/youtube.js)
Object.assign(TEMPLATE_BY_KIND, KIT_KINDS);   // M30: card kit (flip, statement, caps, payoff, typecard, paper, spotlight, uicard) + boards (engine/lib/cardkit.mjs)
const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, thousand: 1000 };

export async function design(pDir) {
  const { _about, ...defs } = DESIGN_DEFAULTS; void _about;
  return stageSettings('design', { pDir, defaults: defs, about: DESIGN_DEFAULTS._about });
}

async function loadJob(job) {
  const pDir = projectDir(job);
  const project = await loadProject(job);
  const bm = project.stages.beatmap?.status;
  if (bm !== 'approved') throw new BeneficError(`The beat map for "${job}" is ${bm || 'not made'}, not approved`, bm === 'done' ? `Approve it in the Studio (Plan tab) or: benefic approve ${job} beatmap` : `Run: benefic plan ${job}`);
  const timed = await readJSON(path.join(pDir, 'plan', 'beatmap.timed.json'));
  const words = (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words;
  const tl = await readJSON(path.join(pDir, 'timeline.json'));
  if (!timed?.pass || !words || !tl) throw new BeneficError('No passing timed beat map', `Run: benefic plan ${job}`);
  if (fs.statSync(path.join(pDir, 'conform', 'words.json')).mtimeMs > fs.statSync(path.join(pDir, 'plan', 'beatmap.timed.json')).mtimeMs + 1000)
    throw new BeneficError('The cut changed after the beat map was timed', `Run: benefic plan ${job}  (re-bases the plan), then approve it again`);
  const [n, d] = tl.fps.split('/').map(Number), fps = n / (d || 1);
  const format = timed.format || (tl.height > tl.width ? '9:16' : '16:9');
  const [W, H] = canvasSize(format, tl.width, tl.height);   // audit #6: the canvas has the cut's shape (4:5 / 1:1 were stretched from 1080x1920 / 1920x1080)
  const look = await lookFor(pDir).catch(() => null);   // M31: the style's seeded look (plan/look.json), null for most styles
  return { pDir, project, timed, words, tl, fps, fpsStr: tl.fps, duration: tl.frames / fps, format, W, H, look };
}

/** The picture under the graphics: graded (M8) > polished sound (M5) > cut, each only while it is newer than what it was made from. */
const cutVideo = (pDir) => {
  const m = (f) => (exists(f) ? fs.statSync(f).mtimeMs : -1);
  const cut = path.join(pDir, 'conform', 'cut.mp4'), pol = path.join(pDir, 'conform', 'cut-polished.mp4'), gr = path.join(pDir, 'conform', 'cut-graded.mp4');
  const polOk = m(pol) >= m(cut);
  if (m(gr) >= Math.max(m(cut), polOk ? m(pol) : -1)) return gr;
  return polOk ? pol : cut;
};

/** Face boxes every 0.5 s of the cut (YuNet), cached on the cut's size + mtime. */
async function faces(C) {
  const video = path.join(C.pDir, 'conform', 'cut.mp4');
  const st = fs.statSync(video), key = `${st.size}-${Math.round(st.mtimeMs)}`;
  const f = path.join(C.pDir, 'analysis', 'faces.json');
  const old = await readJSON(f);
  if (old?.key === key) return old;
  log('  face boxes (YuNet, every 0.5 s)…');
  const r = await runOk(PY, [path.join(ROOT, 'engine', 'py', 'faces.py'), video, f, '0.5', FFMPEG], 'face detection', { env: { PYTHONIOENCODING: 'utf-8' }, lock: 'gpu' });
  const j = await readJSON(f); j.key = key; await writeJSON(f, j);
  void r;
  return j;
}
/** Union of the face over [s, e] in canvas px, padded (fractions of the face size). */
function faceBox(F, s, e, W, H, pad = { x: 0.25, top: 0.3, bottom: 0.2 }) {
  const fr = F.frames.filter((x) => x.face && x.t >= s - 0.25 && x.t <= e + 0.25);
  if (!fr.length) return null;
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0, fw = 0, fh = 0;
  for (const { face: b } of fr) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); fw += b.w; fh += b.h; }
  fw /= fr.length; fh /= fr.length;
  x0 -= fw * pad.x; x1 += fw * pad.x; y0 -= fh * pad.top; y1 += fh * pad.bottom;
  return { x: Math.round(Math.max(0, x0) * W), y: Math.round(Math.max(0, y0) * H), w: Math.round((Math.min(1, x1) - Math.max(0, x0)) * W), h: Math.round((Math.min(1, y1) - Math.max(0, y0)) * H) };
}
/** Night-class presenter geometry (canvas px): the cut picture scaled by s so its width is the panel's (the body's edges are the
 *  panel's sides), the eyes ~110 px (at 1080) under the panel top, the frame reaching the bottom. capBottom = where a caption
 *  must end (above the head). o: { s, top } overrides (fractions). */
export function presenterFrame(F, on, off, W, H, o = {}) {
  const fr = F.frames.filter((x) => x.face && x.t >= on - 0.25 && x.t <= off + 0.25);
  const fy = fr.length ? fr.reduce((a, b) => a + b.face.y, 0) / fr.length : 0.3, fh = fr.length ? fr.reduce((a, b) => a + b.face.h, 0) / fr.length : 0.25;
  const fyMin = fr.length ? Math.min(...fr.map((x) => x.face.y)) : fy;
  const s = Math.min(1, Math.max(0.5, +o.s || 0.75)), pw = Math.round(W * s), px = Math.round((W - pw) / 2), u = W / 1080;
  let py = Math.round((+o.top || 0.645) * H);
  const eyes = fy + 0.42 * fh, head = Math.max(0, fyMin - 0.25 * fh);   // the hair rises above the face box
  let ty = Math.round(py + 110 * u - eyes * H * s);
  ty = Math.max(ty, Math.round(H - H * s));   // the picture reaches the bottom of the frame
  ty = Math.min(ty, py);                        // and the top of the panel
  const headTop = Math.round(ty + head * H * s);
  return { s: +s.toFixed(4), x: px, y: ty, w: pw, h: Math.round(H * s), panel: { x: px, y: py, w: pw, r: Math.round(46 * u) }, headTop, capBottom: Math.max(Math.round(0.42 * H), headTop - Math.round(18 * u)) };
}
function faceCentre(F, s, e) {
  const fr = F.frames.filter((x) => x.face && x.t >= s && x.t <= e);
  if (!fr.length) return { x: 0.5, y: 0.5 };
  return { x: fr.reduce((a, b) => a + b.face.x + b.face.w / 2, 0) / fr.length, y: fr.reduce((a, b) => a + b.face.y + b.face.h / 2, 0) / fr.length };
}

/** BE1 #36: an item's times are relative to the graphic's on; when the on moves (snapped to a cut, trimmed by a chapter) the
 *  kit-card word times (wt) and verdict time (vt) move with the item's own t. */
function shiftItem(it, d) {
  const s = (v) => +Math.max(0, v - d).toFixed(3);
  it.t = s(it.t);
  if (it.vt != null) it.vt = s(it.vt);
  if (Array.isArray(it.wt)) it.wt = it.wt.map(s);
  return it;
}

// ---------- suggest ----------
export async function gfxSuggest(job, { replan = false } = {}) {
  const C = await loadJob(job);
  const dir = await ensureDir(path.join(C.pDir, 'gfx'));
  const f = path.join(dir, 'gfx.json');
  const old = !replan && (await readJSON(f));
  const G = C.timed.beats.filter((b) => b.treatment !== 'face' && b.treatment !== 'picture');
  const cfg = old || { captions: {}, graphics: {}, skip: [] };
  // a style's per-treatment defaults (design.json "graphics": { "fullscreen": { label, alts, use } }): e.g. every full-screen
  // card gets a night-class version and uses it. Only what the beat can draw: presenter needs 9:16.
  const byT = (await design(C.pDir)).graphics || {};
  for (const b of G) {
    if (cfg.graphics[b.id]) continue;
    const picked = b.options?.find((o) => o.id === b.pick);
    const look = (picked?.look || '').toLowerCase();
    const e = { template: TEMPLATE_BY_KIND[b.kind] || ((b.items?.length || 0) > 1 ? 'cards' : 'tag') };
    if (e.template === 'word' && /tag/.test(look)) e.variant = 'tag';
    if (e.template === 'cards' && /column/.test(look)) e.variant = 'columns';
    if (e.template === 'tag' && (/name/.test(look) || b.kind === 'name')) e.variant = 'name';
    if (e.template === 'cards' && b.count) {   // "two products": the count word + the next word
      const w = C.words[b.anchor.word], nx = C.words[b.anchor.word + 1];
      e.title = nx ? nx.text.replace(/[^\p{L}\p{N}' -]/gu, '').toLowerCase() : null;
      void w;
    }
    const st = byT[b.treatment];
    if (st && typeof st === 'object') {
      const s = JSON.parse(JSON.stringify(st));
      if (C.format !== '9:16' && s.alts) for (const a of Object.values(s.alts)) delete a.presenter;
      Object.assign(e, s);
    }
    cfg.graphics[b.id] = e;
  }
  if (!old || replan) await writeJSON(f, cfg); else await writeJSON(f, cfg);
  const md = [`# Graphics briefs: ${job}`, '', `${G.length} graphic beat(s) from the approved beat map (${C.format}). Templates: word, tag, cards, brand, stat, steps, cta (engine/gfx/templates.js).`,
    'Edit `gfx/gfx.json` (template, variant, title/eyebrow/sub, item text) or write a custom template for a beat that needs one. Then: `benefic gfx ' + job + '`.', ''];
  for (const b of G) {
    const e = cfg.graphics[b.id], picked = b.options?.find((o) => o.id === b.pick);
    md.push(`## ${b.id} · ${b.treatment} / ${b.layout} · ${b.kind} · ${fmtTime(b.on)}–${fmtTime(b.off)} (${(b.off - b.on).toFixed(1)} s)`,
      `- Said: "${b.said}"`, `- Items: ${b.items.map((i) => `"${i.text}" @${fmtTime(i.t)}`).join(', ')}${b.count ? ` (count ${b.count})` : ''}`,
      picked ? `- Picked option ${picked.id}: ${picked.layout}${picked.look ? `, ${picked.look}` : ''}` : '', `- Why: ${C.timed.beats.find((x) => x.id === b.id)?.why || ''}`,
      `- Template: **${e.template}**${e.variant ? ` (${e.variant})` : ''}${e.title ? `, title "${e.title}"` : ''}`, '');
  }
  await writeFileAtomic(path.join(dir, 'briefs.md'), md.filter((x) => x !== '').join('\n').replace(/\n## /g, '\n\n## ') + '\n');
  return { job, graphics: G.length, config: f, briefs: path.join(dir, 'briefs.md') };
}

// ---------- resolve: plan + gfx.json + layout + face → what the runtime draws ----------
function resolve(C, cfg, F, D = {}) {
  const { W, H, fps, format, timed } = C;
  const { platform: _p, ...safe } = safeArea(format, W, H, D.safe?.platform || 'all');
  const out = [];
  for (const b of timed.beats.filter((x) => x.treatment !== 'face' && x.treatment !== 'broll' && x.treatment !== 'picture')) {   // M30: picture slots are drawn by ffmpeg (slots.mjs)
    if ((cfg.skip || []).includes(b.id)) continue;
    // versions: gfx.json graphics.<id>.alts = { "night-class": { template, layout, … } } and "use" = the one drawn ("" / missing =
    // the graphic's own settings). Every version is resolved; the others ride along in altSpecs so the Studio swaps them live.
    const e0 = cfg.graphics?.[b.id] || {}, alts = e0.alts && typeof e0.alts === 'object' && Object.keys(e0.alts).length ? e0.alts : null;
    const pick = alts && e0.use && alts[e0.use] ? e0.use : '';
    const mk = (n) => { const { alts: _a, use: _u, label: _l, ...base } = e0; return n ? { ...base, look: null, ...alts[n] } : base; };
    const g = one(b, mk(pick));
    if (alts) {
      const names = ['', ...Object.keys(alts)];
      g.choice = pick; g.choices = names.map((n) => ({ name: n, label: n ? alts[n].label || n : e0.label || 'Original' }));
      g.altSpecs = Object.fromEntries(names.filter((n) => n !== pick).map((n) => { const a = one(b, mk(n)); delete a.notes; return [n, a]; }));
    }
    out.push(g);
  }
  function one(b, e) {
    const on = Math.round(b.on * fps) / fps, off = Math.round(b.off * fps) / fps;
    const panel = b.treatment === 'fullscreen';
    const layout = e.layout || (e.behind && !panel ? 'behind' : null) || b.layout || (panel ? 'split' : format === '9:16' ? 'top' : 'float');   // gfx.json may move a graphic (M19: a word behind the head)
    let r = REGION[format][layout] || REGION[format][panel ? 'full' : format === '9:16' ? 'top' : 'float'];
    if (layout === 'behind' && format === '16:9' && !e.layout) {   // M30: in 16:9 the speaker is often off-centre: the behind band centres on the face
      const cx = faceCentre(F, on, off).x, x0 = safe.x / W, x1 = (safe.x + safe.w) / W, w = Math.min(r[2], 2 * Math.min(cx - x0, x1 - cx));   // inside the safe area
      // its bottom below the head top of that moment (head.json track over the graphic, else the whole-cut top): the hair covers the lower part
      const hd = headSync(C.pDir), tr = (hd?.track || []).filter((x) => x.t >= Math.floor(on) && x.t <= off).map((x) => x.top), top = tr.length ? Math.min(...tr) : hd?.headTop;
      const bh = 0.22, by = hd?.ok && top != null ? Math.max(safe.y / H, top + 0.1 - bh) : null;
      if (w > 0.3) r = [+(cx - w / 2).toFixed(4), by != null ? +by.toFixed(4) : r[1], +w.toFixed(4), by != null ? bh : r[3]];
    }
    // BE1 #35: a beat with no items crashed the whole stage in the page with a bare TypeError; now it is named (a title stands in)
    if (!b.items?.length && !e.title) throw new BeneficError(`Graphic ${b.id} (${b.kind || 'beat'}) has no items: nothing to draw`, `Give it words in plan/beatmap.json, or a "title" in gfx/gfx.json graphics.${b.id}, or skip it there ("skip": ["${b.id}"])`);
    const items = b.items?.length ? b.items.map((it, i) => ({ text: Array.isArray(e.text) && e.text[i] != null ? String(e.text[i]) : it.text, t: +Math.max(0, it.t - on).toFixed(3) })) : [{ text: String(e.title), t: 0 }];
    const g = {
      id: b.id, treatment: b.treatment, kind: b.kind, template: e.template || TEMPLATE_BY_KIND[b.kind] || 'cards', variant: e.variant || lookVariant(C.look, e.template || TEMPLATE_BY_KIND[b.kind]) || null, layout, panel,
      on: +on.toFixed(3), off: +off.toFixed(3), dur: +(off - on).toFixed(3), items, count: e.count === false ? null : (b.count || null),
      title: e.title ?? null, eyebrow: e.eyebrow ?? null, sub: e.sub ?? null, params: e.params || {}, look: e.look || null, behind: !panel && !!e.behind, script: scriptPath(C.pDir, e.script || libraryScript(C.pDir, e.template) || libraryScript(C.pDir, e.params?.inner)),
      said: b.said, region: { x: Math.round(r[0] * W), y: Math.round(r[1] * H), w: Math.round(r[2] * W), h: Math.round(r[3] * H) }, safe,
      avoid: panel || e.behind ? null : faceBox(F, on, off, W, H), reframe: null,
    };
    if (e.presenter && format === '9:16') {   // night-class: the speaker cut out over a rounded panel at the bottom, the head above it
      g.panel = true; g.layout = 'presenter'; g.region = { x: 0, y: 0, w: W, h: H }; g.avoid = null; g.behind = false;
      const pv = e.presenter === true ? {} : e.presenter;
      if (pv.variant === 'kallaway') {   // K2: the WIDE shot in the style's panel (design.json "panel"), the speaker breaking out above it
        const pn = { ...PANEL_DEFAULTS, ...(D.panel || {}) }, wi = C.wideInfo || wideInfo(C.pDir, C.tl);
        if (wi.wide) g.presenter = kallawayFrame(F, on, off, W, H, wi, pn, pv);
        else {   // a vertical source: night-class (the 9:16 cut scaled into the same panel)
          const u = W / 1080, nc = presenterFrame(F, on, off, W, H, { s: pn.w / 1080, top: pn.top / 1920, ...pv });
          g.presenter = { ...nc, variant: 'kallaway', panel: { ...nc.panel, x: Math.round(pn.x * u), r: Math.round(pn.radius * u) } };
        }
      } else g.presenter = presenterFrame(F, on, off, W, H, pv);
      return kitResolve(g, b, e, C, F);
    }
    if (panel && layout === 'split') {   // the face moves into the other half for the length of the graphic
      const fc = faceCentre(F, on, off);
      if (format === '9:16') {   // M63: a style's split (design.json "split": top = the graphic's share, face = where the face centre sits in the head panel, region "full" = the graphic may draw over the head panel too)
        const SP = splitOf(D), y0 = Math.min(SP.top, Math.max(0, fc.y - SP.face * (1 - SP.top)));
        g.reframe = { y0: +y0.toFixed(4), ...(SP.top !== 0.5 ? { top: SP.top } : {}) };
        if (SP.region === 'full') g.region = { x: 0, y: 0, w: W, h: H };
        else if (SP.top !== 0.5) g.region = { x: 0, y: 0, w: W, h: Math.round(SP.top * H) };
      } else g.reframe = { x0: +Math.min(0.5, Math.max(0, fc.x - 0.25)).toFixed(4) };
    }
    return kitResolve(g, b, e, C, F);   // M30: cards fill the frame; a board is sized and placed by the layout tester
  }
  // M30: a chapter card on every labelled held pause (cut plan "holds"); gfx.json "chapters": { "off": true } or { "CH2": { "title": "…" } }
  if (!cfg.chapters?.off) (C.tl?.holds || []).filter((x) => x.label).forEach((hd, k) => {
    const id = `CH${k + 1}`, e = cfg.chapters?.[id] || {};
    if ((cfg.skip || []).includes(id)) return;
    const on = Math.round(hd.t0 * fps) / fps, off = Math.round(hd.t1 * fps) / fps;
    if (off - on < 0.5) return;
    const r = REGION[format].full;
    out.push({ id, treatment: 'fullscreen', kind: 'chapter', template: 'chapter', variant: e.variant || null, layout: 'full', panel: true, on: +on.toFixed(3), off: +off.toFixed(3), dur: +(off - on).toFixed(3),
      items: [{ text: String(e.title || hd.label), t: 0 }], count: null, title: String(e.title || hd.label), eyebrow: `Chapter ${k + 1}`, sub: null, params: e.params || {}, behind: false, script: null,
      said: '', region: { x: Math.round(r[0] * W), y: Math.round(r[1] * H), w: Math.round(r[2] * W), h: Math.round(r[3] * H) }, safe, avoid: null, reframe: null, chapter: k + 1 });
  });
  // the chapter card wins its pause: a graphic overlapping it ends before it or starts after it (dropped if under 0.5 s is left)
  for (const ch of out.filter((x) => x.kind === 'chapter')) for (const g of out.filter((x) => x.kind !== 'chapter' && x.on < ch.off && x.off > ch.on)) {
    const before = ch.on - g.on, after = g.off - ch.off;
    if (before >= 0.5 && before >= after) { g.off = ch.on; g.trimmedBy = ch.id; }
    else if (after >= 0.5) { const shift = ch.off - g.on; g.on = ch.off; g.trimmedBy = ch.id; g.items = g.items.map((it) => shiftItem({ ...it }, shift)); }
    else g.drop = ch.id;
    g.dur = +(g.off - g.on).toFixed(3);
  }
  return out.filter((g) => !g.drop);
}

/** M23: a phrase's identity for the remembered scrim (its words, start and spot). */
const scrimKey = (p) => `${p.s}|${p.y}|${p.words.map((w) => w.text).join(' ')}`;

/** The caption style the runtime draws (CSS variables + classes; colours are token names -> var(--token)). */
export function capStyle(o) {
  const tok = (k, d) => `var(--${/^[a-z0-9]+$/i.test(String(k || '')) ? k : d})`;
  return { weight: o.weight, stroke: o.stroke, shadow: o.shadow, box: o.box === 'phrase', case: o.case === 'upper' ? 'uppercase' : o.case === 'lower' ? 'lowercase' : 'none',
    color: tok(o.color, 'ink'), now: tok(o.nowColor, 'accent2'), emph: tok(o.emphColor, 'accent2'), emphStyle: o.emphStyle || 'color', emphScale: o.emphScale || 1.3, lineHeight: o.lineHeight || 1.12, tracking: o.tracking || 0, align: o.align === 'left' ? 'left' : 'center',
    enter: o.enter || null, reveal: o.reveal || null };   // M30 per-word entrance
}

/** M16: a template name that isn't built in but has a file in the style's templates/ (an imported hf-* block, a ported GSAP
 *  template) needs no "script": { "template": "hf-lt-clean-bar" } is enough. */
const BUILT_IN = new Set(['word', 'tag', 'cards', 'brand', 'stat', 'steps', 'cta', 'hook', 'chapter']);
for (const t of KIT_TEMPLATES) BUILT_IN.add(t);
for (const t of ['blackout', 'chapmark', 'sidetext', 'impact', 'nightclass']) BUILT_IN.add(t);   // M31 (engine/gfx/youtube.js)   // M30 (engine/gfx/cards.js, boards.js)
function libraryScript(pDir, template) {
  if (!template || BUILT_IN.has(template)) return null;
  return presetTemplate(pDir, `${template}.js`) ? `preset:${template}.js` : null;
}

/** gfx.json "script": a path in the job (gfx/custom/B15.js) or "preset:<file>.js" = the job's style's templates/ (M12). */
function scriptPath(pDir, script) {
  if (!script) return null;
  if (!String(script).startsWith('preset:')) return script;
  const f = presetTemplate(pDir, script.slice(7));
  if (!f) throw new BeneficError(`${script} not found in the style's templates/`, `Put it in presets/<style>/templates/ (style: ${presetOf(pDir)})`);
  return path.relative(pDir, f).split(path.sep).join('/');
}

// ---------- check-page ----------
function parseColor(s) {
  const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { r, g, b, a };
}
const hexRgb = (h) => { const x = h.replace('#', ''); const v = x.length === 3 ? x.split('').map((c) => c + c).join('') : x.slice(0, 6); return { r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16), b: parseInt(v.slice(4, 6), 16) }; };
/** M24: "10,000" is one number (thousands commas dropped) on screen and in the words; a comma between other digits is a decimal. */
const unThousand = (s) => String(s).replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
function spokenNumbers(said) {
  const set = new Set();
  for (const w of unThousand(said).toLowerCase().split(/[\s,;:!?"“”()]+|\.(?!\d)/)) {   // 2026-12-14: a dot splits only when no digit follows, so a spoken "0.1" stays one number
    const d = w.match(/\d+(?:[.,]\d+)?/g); if (d) d.forEach((x) => set.add(x.replace(',', '.')));
    const n = NUM[w.replace(/[^a-z]/g, '')]; if (n != null) set.add(String(n));
  }
  return set;
}
function checkGraphic(g, ins, D, C, F) {
  const errs = [], warns = [];
  const u = Math.min(C.W, C.H) / 1080;
  const tokens = Object.values(D.colors).map(hexRgb);
  const fams = new Set(Object.values(D.fonts).map((f) => f.family));
  if (g.placed?.conflict) errs.push({ check: 'face', msg: `${g.id} cannot fit in the ${g.layout} area without covering the face (moved and shrunk as far as allowed)` });
  else if (g.placed?.moved) warns.push({ check: 'placement', msg: `${g.id} moved off the face (${g.placed.moved})` });
  if (!ins) { errs.push({ check: 'render', msg: `${g.id} drew nothing at its hold time` }); return { errs, warns }; }
  const hold = g.on + (g.holdT || 0.5);
  const rawFace = !g.panel && !g.behind ? faceBox(F, hold - 0.25, hold + 0.25, C.W, C.H, { x: 0.05, top: 0.15, bottom: 0.05 }) : null;
  const ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const said = spokenNumbers(g.said), saidWords = new Set(String(g.said).toLowerCase().split(/[^\p{L}\p{N}']+/u));
  for (const t of ins.texts) {
    if (!t.text.trim()) continue;
    if (t.x < -1 || t.y < -1 || t.x + t.w > C.W + 1 || t.y + t.h > C.H + 1) errs.push({ check: 'frame', msg: `${g.id}: "${t.text}" runs off the frame` });
    else if (t.x < g.safe.x - 2 || t.y < g.safe.y - 2 || t.x + t.w > g.safe.x + g.safe.w + 2 || t.y + t.h > g.safe.y + g.safe.h + 2) (g.panel ? warns : errs).push({ check: 'safe', msg: `${g.id}: "${t.text}" is outside the safe area (platform buttons/captions)` });
    if (rawFace && ov(t, rawFace)) errs.push({ check: 'face', msg: `${g.id}: "${t.text}" covers the face` });
    if (!t.check) { /* decorative (index badges): no size or number check */ }
    else if (t.size < 30 * u) errs.push({ check: 'size', msg: `${g.id}: "${t.text}" is ${Math.round(t.size / u)} px (at 1080): too small to read` });
    else if (t.size < 40 * u) warns.push({ check: 'size', msg: `${g.id}: "${t.text}" is small (${Math.round(t.size / u)} px at 1080)` });
    if (t.check) {
      for (const d of unThousand(t.text).match(/\d+(?:[.,]\d+)?/g) || []) if (!said.has(d.replace(',', '.'))) errs.push({ check: 'number', msg: `${g.id}: "${t.text}" shows ${d}, which is never said in this beat` });
      for (const w of t.text.match(/\p{Lu}[\p{L}']{3,}/gu) || []) if (!saidWords.has(w.toLowerCase())) warns.push({ check: 'unspoken', msg: `${g.id}: "${w}" is on screen but not said in this beat` });
    }
  }
  for (const s of ins.colors) {
    const c = parseColor(s); if (!c || c.a === 0) continue;
    if (!tokens.some((t) => Math.abs(t.r - c.r) + Math.abs(t.g - c.g) + Math.abs(t.b - c.b) <= 12)) errs.push({ check: 'colour', msg: `${g.id}: off-token colour ${s}` });
  }
  for (const f of ins.fonts) if (!fams.has(f)) errs.push({ check: 'font', msg: `${g.id}: off-token font "${f}"` });
  for (const it of g.items) {   // reading time
    const shown = g.dur - 0.26 - Math.max(0, it.t - 0.12), need = 0.4 + 0.2 * it.text.split(/\s+/).length;
    if (shown < need) warns.push({ check: 'reading', msg: `${g.id}: "${it.text}" is on screen ${shown.toFixed(1)} s (needs about ${need.toFixed(1)} s)` });
  }
  return { errs: dedupe(errs), warns: dedupe(warns) };
}
const dedupe = (a) => [...new Map(a.map((x) => [x.msg, x])).values()];
function scanScript(file, D) {
  const src = fs.readFileSync(file, 'utf8'), errs = [];
  const tokens = Object.values(D.colors).map((h) => h.toLowerCase());
  for (const m of src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []) if (!tokens.includes(m.toLowerCase())) errs.push({ check: 'colour', msg: `${path.basename(file)}: hard-coded colour ${m} (use var(--…) tokens)` });
  for (const m of src.match(/font-family\s*:\s*[^;"'`]+/gi) || []) if (!/var\(--font-/.test(m)) errs.push({ check: 'font', msg: `${path.basename(file)}: hard-coded font (${m.trim()})` });
  return errs;
}

// ---------- render helpers ----------
const sha = (...xs) => crypto.createHash('sha1').update(xs.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\u0000')).digest('hex').slice(0, 16);
function encoder(out, fps, W, H, blur = 1) {   // blur > 1 (M63b motion blur): `blur` sub-frames arrive per output frame and are averaged, premultiplied (no dark fringes on the alpha)
  const mb = blur > 1 ? ['-vf', `format=rgba,premultiply=inplace=1,tmix=frames=${blur},unpremultiply=inplace=1,select='eq(mod(n\,${blur})\,${blur - 1})',setpts=N/(${fps})/TB`, '-r', String(fps)] : [];
  const p = spawn(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-f', 'image2pipe', '-framerate', blur > 1 ? `(${fps})*${blur}` : String(fps), '-c:v', 'png', '-i', '-', ...mb,
    '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0', '-s', `${W}x${H}`, out], { windowsHide: true, env: { ...process.env, ...STORAGE_ENV } });
  let err = '';
  p.stderr.on('data', (d) => (err += d));
  const done = new Promise((res, rej) => p.on('close', (code) => (code ? rej(new Error(`ffmpeg: ${err.slice(-400)}`)) : res())));
  return {
    async write(buf) { if (!p.stdin.write(buf)) await new Promise((r) => p.stdin.once('drain', r)); },
    async end() { p.stdin.end(); await done; },
  };
}
async function openPage(browser, C) {
  const pg = await browser.newPage();
  await pg.size(C.W, C.H); await pg.transparent();
  await pg.goto(pathToFileURL(path.join(GFX, 'page.html')).href, '!!window.MG && !!document.getElementById("stage")');
  return pg;
}

// ---------- build ----------
export async function gfxBuild(job, { only = null, noRender = false, noComposite = false, workers = 3 } = {}) {
  const t0 = Date.now();
  const C = await loadJob(job);
  const dir = await ensureDir(path.join(C.pDir, 'gfx'));
  if (!exists(path.join(dir, 'gfx.json'))) await gfxSuggest(job);
  const cfg = await readJSON(path.join(dir, 'gfx.json'));
  const D = await design(C.pDir);
  const F = await faces(C);
  C.wideInfo = wideInfo(C.pDir, C.tl);   // K2: was this cut made from a wider source (the kallaway panel's wide plate)?
  const graphics = resolve(C, cfg, F, D);
  // M22: full-screen graphics switch on real cuts (snapped within 0.3 s: a mode switch on a cut hides it); the hook block
  const joins = joinsOf(C.tl, C.fps), snappedIds = [];
  for (const g of graphics.filter((x) => x.panel)) {
    const a = snapToCut(g.on, joins, C.fps), b = snapToCut(g.off, joins, C.fps);
    if (!a.snapped && !b.snapped) continue;
    const d = a.t - g.on;
    for (const x of [g, ...Object.values(g.altSpecs || {})]) { x.on = a.t; x.off = b.t; x.dur = +(x.off - x.on).toFixed(3); x.items.forEach((it) => shiftItem(it, d)); if (x.items[0] && x.items[0].t > 0.15 && x.items[0].t <= 0.45) x.items[0].t = 0.08; }
    snappedIds.push(g.id);   // a full-screen card never opens empty: snapped back to a cut, its first line shows from the start (QA: black picture)
  }
  // K8 (2026-12-17): kw-scene recipes -> params.scene on the snapped word times; a style with recipes never uses the auto layout
  if (graphics.some((g) => g.template === 'kw-scene')) await (await import('./kwscenes.mjs')).expandRecipes(C.pDir, graphics);
  if (cfg.hook?.lines?.length) {
    const firstStop = (C.words || []).find((w) => /[.?!]["')]*$/.test(String(w.text)))?.end;   // M31: until "sentence" = to the end of the first sentence
    const until = Math.min(C.duration, cfg.hook.until === 'sentence' ? firstStop || 3 : +cfg.hook.until || 3), rr0 = REGION[C.format].top || REGION[C.format].float, { platform: _pp, ...sf } = safeArea(C.format, C.W, C.H, D.safe?.platform || 'all');
    const rr = cfg.hook.top != null && +cfg.hook.top >= 0 && +cfg.hook.top < 0.5 ? [rr0[0], +cfg.hook.top, rr0[2], rr0[3]] : rr0;   // M31: hook.top = the block's top (fraction of the height)
    graphics.unshift({ id: 'HOOK', treatment: 'overlay', kind: 'hook', template: 'hook', variant: cfg.hook.variant || cfg.hookVariant || null, layout: 'top', panel: false, on: 0, off: +until.toFixed(3), dur: +until.toFixed(3),
      items: cfg.hook.lines.slice(0, 2).map((text) => ({ text: String(text), t: 0 })), count: null, title: null, eyebrow: null, sub: null, params: cfg.hook.params || {}, look: cfg.hook.look || null, behind: false, script: null, said: (C.words || []).filter((w) => +w.start < until).map((w) => w.text).join(' '),   /* the hook's numbers must be spoken while it is up */
      region: { x: Math.round(rr[0] * C.W), y: Math.round(rr[1] * C.H), w: Math.round(rr[2] * C.W), h: Math.round(rr[3] * C.H) }, safe: sf, avoid: faceBox(F, 0, until, C.W, C.H), reframe: null, hook: true });
  }
  const moves = (cfg.moves || []).map((m) => ({ ...m, from: +m.from, to: +m.to, scale: +(m.scale || 1.12) }));
  const inserts = brollPlan(C.timed, await readJSON(path.join(C.pDir, 'analysis', 'media.json')), cfg.broll || {}, C.fps, joins, cfg.inserts || [], C.pDir);
  for (const ins of inserts) if (ins.layout === 'split' || ins.layout === 'below') { const fc = faceCentre(F, ins.on, ins.off); ins.y0 = +Math.min(0.5, Math.max(0, fc.y - (ins.layout === 'below' ? 0.25 : 0.22))).toFixed(4); }
  const capOpts = captionOptions({ ...CAPTION_DEFAULTS, ...(D.captions || {}), ...(cfg.captions || {}) }, C.format);   // M30: the look's knobs (word/slam/stacked/M29 scale/modes) live in captions.mjs
  for (const g of graphics) if (g.script && !exists(path.join(C.pDir, g.script))) throw new BeneficError(`${g.id}: custom template ${g.script} not found`, 'Write the script (see .claude/skills/graphics) or remove "script" from gfx/gfx.json.');
  const bundle = (extra = {}) => ({ format: C.format, W: C.W, H: C.H, fps: C.fps, design: D, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base: pathToFileURL(C.pDir).href + '/', graphics, ...extra });

  // M19: person mattes for "behind" graphics and background windows, computed on the cut (same geometry as every later picture)
  const background = (cfg.background || []).map((b) => ({ ...b, from: +b.from, to: +b.to, effect: b.effect || 'blur', image: b.image ? path.resolve(exists(path.join(C.pDir, b.image)) ? C.pDir : ROOT, b.image) : null }));
  for (const b of background) { if (!(b.to > b.from)) throw new BeneficError(`background ${b.from}-${b.to}: "to" must be after "from"`, 'Times are cut seconds.'); if (b.effect === 'swap' && !(b.image && exists(b.image))) throw new BeneficError(`background swap image not found: ${b.image}`, 'Give a path in the job or under assets/.'); }
  // M20 engines: a switched-off tool stops the graphic that needs it (benefic engines --enable <tool>)
  { const { needTool } = await import('./engines.mjs');
    for (const g of graphics) {
      const t = String(g.template || ''), sp = g.script ? path.resolve(C.pDir, g.script) : null, src = sp && exists(sp) ? fs.readFileSync(sp, 'utf8') : '';   // BE1 low: the script path is job-relative (was read from the working folder, so never)
      if (/^3d-/.test(t) || src.includes('MG.tpl3d(')) await needTool('three', `graphic ${g.id} (${t})`);
      if (/^(hf-|hw-)/.test(t) || src.includes('MG.tplGsap(')) await needTool('gsap', `graphic ${g.id} (${t})`);
      if (g.behind) await needTool('matte', `graphic ${g.id} ("behind": true)`);
    }
    if (background.length) await needTool('matte', 'gfx.json "background"'); }
  // M30 piece 4: the whole-reel matte (analysis/matte, once per cut) serves every behind layer when it is current, when a picture slot
  // sits behind the person, when a behind graphic meets a move (it is moved with the picture), or gfx.json "matte": "reel"; "beats" = M19 per beat
  const behindSlotBeats = (C.timed?.beats || []).filter((b) => b.treatment === 'picture' && b.slot?.z === 'behind' && !(cfg.skip || []).includes(b.id));
  let reel = cfg.matte === 'beats' ? null : reelMatteSync(C.pDir);
  if (!reel && cfg.matte !== 'beats' && (cfg.matte === 'reel' || behindSlotBeats.length || graphics.some((g) => g.behind && moves.some((m) => m.from < g.off && g.on < m.to)))) {
    const { needTool } = await import('./engines.mjs'); await needTool('matte', behindSlotBeats.length ? `picture slot ${behindSlotBeats[0].id} ("z": "behind")` : 'the whole-reel matte');
    await reelMatte(job); reel = reelMatteSync(C.pDir);
  }
  const altP = graphics.filter((g) => !g.presenter && Object.values(g.altSpecs || {}).some((a) => a.presenter && !a.presenter.wide)).map((g) => ({ id: g.id, on: g.on, off: g.off, presenter: true }));
  const mWin = matteWindows([...(reel ? graphics.filter((g) => !g.behind) : graphics).filter((g) => !g.presenter?.wide), ...altP], background, C.fps);
  // K2: kallaway panel beats: the wide plate (conform/wide.mp4) and a matte of it per panel beat (analysis/matte/wide)
  let plate = null, wM = {};
  if (graphics.some((g) => g.presenter?.wide)) {
    const { needTool } = await import('./engines.mjs'); await needTool('matte', 'a kallaway panel');
    plate = await widePlate(job);
    wM = await wideMattes(C.pDir, plate.file, graphics, C.fps, C.tl);
  }
  if (graphics.some((g) => g.presenter) || altP.length) { const { needTool } = await import('./engines.mjs'); await needTool('matte', 'a night-class presenter panel'); }
  const mattes = mWin.length ? await computeMattes(path.join(C.pDir, 'conform', 'cut.mp4'), C.fps, mWin, path.join(dir, 'matte')) : {};
  const mv = checkMoves({ moves, inserts, hook: cfg.hook || null, graphics, duration: C.duration, joins, mattes: mWin.map((w) => ({ name: w.name, on: w.a / C.fps, off: (w.b + 1) / C.fps })), limits: await (await import('./moves.mjs')).moveLimits(C.pDir) });   // M30: the style's punch rate
  for (const ins of inserts) if (!ins.file) mv.errors.push({ check: 'broll', msg: `${ins.id}: B-roll "${ins.query || ins.asset || '?'}" has no file yet (find one: benefic fetch <job> <url> --as broll, intake, then broll.asset in the beat map)` });
  const SL = await slotsFor(job, C, { cfg, moves, capOpts }), slots = SL.slots;   // M30: picture slots (engine/lib/slots.mjs)
  mv.errors.push(...SL.errors); mv.warnings.push(...SL.warnings);
  log(`  placing and checking ${graphics.length} graphic(s)…`);
  const browser = await launch({ width: C.W, height: C.H, profile: 'gfx' });
  const errors = [...mv.errors], warnings = [...mv.warnings, ...snappedIds.map((id) => ({ check: 'cuts', msg: `${id}: switched onto the nearest cut (moved under 0.3 s)` }))];
  for (const g of graphics) for (const n of g.notes || []) (n.level === 'error' ? errors : warnings).push({ check: n.check, msg: n.msg });   // M30 card kit / boards
  let seekOrder = null;
  try {
    // 1. mount everything, place, inspect at each graphic's hold time, keep a still
    const page = await openPage(browser, C);
    const placed = await page.eval(`MG.load(${JSON.stringify(bundle())}, { mode: 'all' })`);
    const stillDir = await ensureDir(path.join(dir, 'stills'));
    const textsOf = {};
    for (const g of graphics) {
      const p = placed.find((x) => x.id === g.id); g.placed = p.placed; g.holdT = +p.holdT.toFixed(3);
      await page.eval(`MG.seek(${g.on + g.holdT})`);
      const ins = (await page.eval('MG.inspect()')).find((x) => x.id === g.id);
      textsOf[g.id] = (ins?.texts || []).filter((t) => t.text.trim());
      await fsp.writeFile(path.join(stillDir, `${g.id}.png`), await page.png());
      for (const [suf, fr] of [['-a', 0.3], ['-b', 0.65]]) { await page.eval(`MG.seek(${g.on + g.holdT * fr})`); await fsp.writeFile(path.join(stillDir, `${g.id}${suf}.png`), await page.png()); }   // M69: two build frames for the batch strips
      await page.eval(`MG.seek(${g.on + g.holdT})`);
      const r = checkGraphic(g, ins, D, C, F);
      if (g.script) r.errs.push(...scanScript(path.join(C.pDir, g.script), D));
      if (g.behind && (mattes[g.id] || reel)) {   // M19 visual check: how much of each word the speaker covers at the hold frame (M30: or the whole-reel matte)
        const k = Math.round((g.on + g.holdT) * C.fps) - (mattes[g.id] ? Math.round(g.on * C.fps) : 0), alpha = await matteFrame(mattes[g.id] || reel.file, k, C.tl.width, C.tl.height);
        const sx = C.tl.width / C.W, cov = alpha ? textsOf[g.id].filter((t) => t.check).map((t) => ({ text: t.text, c: coverage(alpha, C.tl.width, C.tl.height, { x: t.x * sx, y: t.y * sx, w: t.w * sx, h: t.h * sx }) })) : [];
        g.occlusion = cov.map((x) => ({ text: x.text, covered: +x.c.toFixed(3) }));
        for (const x of cov) if (x.c > 0.45) r.errs.push({ check: 'behind', msg: `${g.id}: "${x.text}" is ${Math.round(x.c * 100)} % behind the speaker: unreadable (move it, make it bigger, or not behind)` });
        if (cov.length && cov.every((x) => x.c < 0.03)) r.warns.push({ check: 'behind', msg: `${g.id}: nothing goes behind the speaker (${cov.map((x) => `${Math.round(x.c * 100)} %`).join(', ')}): the effect won't show; move the words so the head overlaps them` });
      }
      errors.push(...r.errs); warnings.push(...r.warns);
    }
    // M15 seek order (ghost framecheck): the same times seeked forward, then backward after a far jump, must give the same
    // pixels. A template that keeps state between seeks (counts on from the last frame, a tween left mid-way) differs.
    // Each shot shows only that graphic (the others hidden, clipped to its box): another graphic on screen at the same time must
    // not be blamed on it. Two animation frames are awaited after each seek: a screenshot straight after a seek sometimes showed
    // the previous paint (measured: stock templates "differed" in 3 of 4 runs without the wait, 0 of 4 with it).
    const seekG = graphics.slice(0, 6), seekT = seekG.map((g) => +(g.on + g.holdT * 0.6).toFixed(3));
    const clipOf = (g) => (g.placed ? { x: Math.max(0, g.placed.x), y: Math.max(0, g.placed.y), width: Math.max(1, Math.min(C.W, g.placed.w * (g.placed.scale || 1))), height: Math.max(1, Math.min(C.H, g.placed.h * (g.placed.scale || 1))) } : undefined);
    const shot = async (k) => {
      await page.eval(`MG.seek(${seekT[k]}); MG.graphics.forEach((x) => { x.el.style.visibility = x.g.id === ${JSON.stringify(seekG[k].id)} ? '' : 'hidden'; }); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      return { png: await page.png(clipOf(seekG[k])), dom: (await page.eval(`MG.state(${JSON.stringify(seekG[k].id)})`)).replace(/visibility: hidden;?/g, '') };
    };
    const shotsA = []; for (let k = 0; k < seekT.length; k++) shotsA.push(await shot(k));
    await page.eval(`MG.seek(${Math.max(0, ...graphics.map((g) => g.off)) + 1})`);
    const shotsB = new Array(seekT.length); for (let k = seekT.length - 1; k >= 0; k--) shotsB[k] = await shot(k);
    await page.eval(`MG.graphics.forEach((x) => { x.el.style.visibility = ''; })`);
    // tolerant: > 150 pixels changed by > 40 levels (shadows and blurs rasterise a few levels differently paint to paint)
    // the DOM state must be identical; the pixels may differ only by raster noise (> 150 px changed by > 40 levels = a real difference)
    const seekBad = seekT.map((t, k) => (shotsA[k].dom !== shotsB[k].dom || imageDiff(shotsA[k].png, shotsB[k].png).differ ? seekG[k].id : null)).filter(Boolean);
    for (const id of seekBad) warnings.push({ check: 'seek-order', msg: `${id}: a frame differs when reached backwards; the template keeps state between seeks (make seek(t) depend on t only)` });
    seekOrder = { checked: seekT.length, differ: seekBad };
    if (page.errors.length) errors.push(...page.errors.slice(0, 3).map((m) => ({ check: 'script', msg: m.split('\n')[0] })));
    page.close();

    // 2. captions, placed around the face and the placed graphics
    let captions = { on: false, phrases: [] }, capStats = null, capCov = null, capCheck = null;
    if (capOpts.on) {
      const keyTerms = new Set(graphics.flatMap((g) => g.items.flatMap((i) => i.text.toLowerCase().split(/[^\p{L}\p{N}%]+/u))).filter((w) => w.length > 2));
      const phrases = buildPhrases(C.words, capOpts, C.format, keyTerms);
      capCov = checkCoverage(C.words, phrases);   // M30: every spoken word in exactly one phrase, in order
      if (!capCov.ok) errors.push({ check: 'coverage', msg: capCov.line });
      for (const s of phrases.staleEdits || []) warnings.push({ check: 'captions', msg: `typed caption edit on ${s.id} ("${String(s.text).slice(0, 40)}") was made on words ${s.was.join('-')}; that phrase now covers ${s.now.join('-')} (look change or recut), so the spoken words are shown: retype it in the Studio` });   // audit 2026-12-03
      const head = capOpts.position === 'chin' || capOpts.position === 'hair' || capOpts.look === 'ear-to-ear' ? await (await import('./head.mjs')).headMetrics(job).catch((e) => ({ ok: false, why: e.message })) : null;
      const rects = graphics.map((g) => ({ on: g.on, off: g.off, treatment: g.treatment, layout: g.layout, presenter: g.presenter || null, reframe: g.reframe || null, params: g.params?.capY != null ? { capY: g.params.capY } : null, rect: g.placed ? { x: g.placed.x, y: g.placed.y, w: g.placed.w, h: g.placed.h } : null })).concat(slotRects(slots, C.W, C.H));   // M30: captions keep off the picture boxes
      for (const g of graphics) for (const t of textsOf[g.id] || []) rects.push({ on: g.on, off: g.off, treatment: 'overlay', layout: 'text', rect: { x: t.x, y: t.y, w: t.w, h: t.h } });   // M30: and off every measured graphic word (a tall caption block reaches further than a graphic's placed box)
      const pl = placePhrases(phrases, capOpts, C.format, C.W, C.H, (s, e) => faceBox(F, s, e, C.W, C.H, { x: 0.15, top: 0.35, bottom: 0.06 }), rects, { head, crop: moves.length ? (t) => cropAt(moves, t, C.W, C.H) : null });   // 2026-12-14: punch-ins move the face, captions follow
      captions = { on: true, look: capOpts.look === 'word' ? 'pop' : capOpts.look, size: pl.size, maxW: pl.maxW, phrases: pl.phrases, style: capStyle(capOpts), scale: capOpts.scale || 1, y: capOpts.y ?? null };
      if (capOpts.scrim !== 'off') {   // M23: scrims measured last build (same phrase, same place) start on, so a rebuild renders captions once
        const prev = ((await readJSON(path.join(dir, 'render.json'))) || {}).scrims || {};
        for (const p of captions.phrases) { const sc = prev[scrimKey(p)]; if (sc && p.y != null) p.scrim = sc; }
      }
      // measured: no caption on top of a graphic's text
      const ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      for (const p of pl.phrases.filter((x) => x.y != null)) {
        const hgt = p.lines * pl.size * 1.12 + pl.size * 0.3, r = p.box || { x: (C.W - pl.maxW) / 2, y: p.y * C.H - hgt / 2, w: pl.maxW, h: hgt };
        for (const g of graphics.filter((x) => x.on < p.e && x.off > p.s)) {
          const hit = (textsOf[g.id] || []).find((t) => ov(r, t));
          if (hit) errors.push({ check: 'captions', msg: `caption "${p.words.map((w) => w.text).join(' ')}" (${fmtTime(p.s)}) covers "${hit.text}" in ${g.id}` });
        }
      }
      errors.push(...captionHits(pl.phrases, pl.size, pl.maxW, slots, C.W, C.H));   // M30
      capStats = pl.stats;
      for (const n of pl.stats.notes || []) warnings.push({ check: 'captions', msg: n });   // M30: ear-to-ear fallback in 9:16, no face for the chin line
      { const cp = await openPage(browser, C);   // M30: caption check-page (tokens, frame, size, chin line, face) + seek order
        await cp.eval(`MG.load(${JSON.stringify(bundle({ graphics: [], captions }))}, { mode: 'captions' })`);
        capCheck = await checkCaptionPage(cp, captions, { D, W: C.W, H: C.H, duration: C.duration, faceAt: (s, e) => faceBox(F, s, e, C.W, C.H, { x: 0.02, top: 0.05, bottom: 0.02 }) });
        cp.close(); errors.push(...capCheck.errors); warnings.push(...capCheck.warnings); }
      if (pl.stats.hidden) warnings.push({ check: 'captions', msg: `${pl.stats.hidden} caption phrase(s) hidden (${Object.entries(pl.stats.reasons).map(([k, v]) => `${v}× ${k}`).join(', ')})` });
      await writeFileAtomic(path.join(dir, 'captions.srt'), toSrt(phrases));
    }
    const spec = { job, at: new Date().toISOString(), format: C.format, W: C.W, H: C.H, fps: C.fps, design: D, graphics, captions, background, moves, broll: inserts.map((x) => ({ ...x, src: x.file, file: `gfx/broll/${x.id}.mp4` })), hook: cfg.hook || null, moveStats: mv.stats, slots, ...(reel ? { reel: true } : {}), ...(plate ? { wide: { file: 'conform/wide.mp4', w: plate.w, h: plate.h, key: plate.key } } : {}) };
    await writeJSON(path.join(dir, 'spec.json'), spec);

    // 3. render only what changed
    const code = ['runtime.js', 'templates.js', 'gfx.css', 'page.html', 'kit.css', 'board-core.js', 'cards.js', 'boards.js', 'youtube.js'].map((f) => fs.readFileSync(path.join(GFX, f), 'utf8')).join('\n');
    const stateFile = path.join(dir, 'render.json');
    const state = (await readJSON(stateFile)) || { graphics: {}, captions: null };
    const rendered = [], reused = [];
    let renderCaps = null;
    // M69: batch still previews; with the style's batch gate on, nothing moving is rendered until every batch is approved
    let gateHeld = null;
    if (!errors.length && !only) { try { const BT = await import('./batches.mjs'); await BT.makeBatches(job, { graphics }, { base: cutVideo(C.pDir) }); const gs = await BT.gateState(job); if (gs.on && !gs.open && !noRender) { gateHeld = gs.waiting.map((b) => b.id); warnings.push({ check: 'batches', msg: `batch gate: waiting for ${gateHeld.join(', ')} (approve in the Studio Line plan page, or benefic gfx ${job} --batches ok all)` }); } } catch (e) { warnings.push({ check: 'batches', msg: `batch previews: ${e.message}` }); } }
    if (gateHeld) noRender = true;
    if (!noRender && !errors.length) {
      const todo = [];
      for (const g of graphics) {
        const { placed: _p, holdT: _h, ...pure } = g;
        const h = sha(pure, D, code, g.script ? fs.readFileSync(path.join(C.pDir, g.script), 'utf8') : '', C.W, C.H, C.fps);
        g.hash = h;
        const mov = path.join(dir, `${g.id}.mov`);
        if (state.graphics[g.id]?.hash === h && exists(mov) && !(only && only.includes(g.id))) { reused.push(g.id); continue; }
        if (only && !only.includes(g.id) && exists(mov)) { reused.push(g.id); continue; }
        todo.push(g);
      }
      const pages = await Promise.all(Array.from({ length: Math.min(workers, Math.max(1, todo.length)) }, () => openPage(browser, C)));
      const free = [...pages];
      const take = async () => { while (!free.length) await new Promise((r) => setTimeout(r, 20)); return free.pop(); };
      await Promise.all(todo.map(async (g) => {
        const pg = await take();
        try {
          const ts = Date.now();
          await pg.goto(pathToFileURL(path.join(GFX, 'page.html')).href, '!!window.MG && !!document.getElementById("stage")');
          await pg.eval(`MG.load(${JSON.stringify(bundle())}, { mode: 'beat', beat: ${JSON.stringify(g.id)} })`);
          const n = Math.max(1, Math.round(g.dur * C.fps));
          const tmp = path.join(dir, `${g.id}.part.mov`);
          const MB = Math.max(1, Math.min(12, Math.round(+(g.params?.motionBlur ?? D.motionBlur?.samples ?? 1)))), shutter = +(D.motionBlur?.shutter ?? 0.5);   // M63b: opt-in motion blur (graphic params.motionBlur or design.json motionBlur.samples)
          const enc = encoder(tmp, C.fpsStr, C.W, C.H, MB);
          const dump = process.env.BENEFIC_GFX_DUMP ? await ensureDir(path.join(process.env.BENEFIC_GFX_DUMP, g.id)) : null;   // debug: the exact frames sent to the encoder
          for (let k = 0; k < n; k++) {
            if (MB > 1) {   // sub-frames across the shutter, centred on the frame; a still frame is captured once and repeated
              const at = (i) => Math.max(0, (k + (i - (MB - 1) / 2) * (shutter / MB)) / C.fps);
              await pg.eval(`MG.seek(${at(0)})`); const a = await pg.png(); await pg.eval(`MG.seek(${at(MB - 1)})`); const z = await pg.png();
              if (a.equals(z)) { for (let i = 0; i < MB; i++) await enc.write(a); }
              else { await enc.write(a); for (let i = 1; i < MB - 1; i++) { await pg.eval(`MG.seek(${at(i)})`); await enc.write(await pg.png()); } await enc.write(z); }
              continue;
            }
            await pg.eval(`MG.seek(${k / C.fps})`); const png = await pg.png(); if (dump) await fsp.writeFile(path.join(dump, `${String(k).padStart(4, "0")}.png`), png); await enc.write(png);
          }
          await enc.end();
          await renameRetry(tmp, path.join(dir, `${g.id}.mov`));
          state.graphics[g.id] = { hash: g.hash, frames: n, at: new Date().toISOString(), seconds: +((Date.now() - ts) / 1000).toFixed(1) };
          rendered.push(g.id);
          log(`  rendered ${g.id} (${n} frames, ${state.graphics[g.id].seconds} s)`);
        } finally { free.push(pg); }
      }));
      // captions: one PNG per distinct caption state, timed with an ffconcat list (a function: the M23 scrim pass renders again)
      renderCaps = async (pages) => {
        const ch = sha(captions, D, code, C.W, C.H, C.fps, C.duration);
        const capDir = path.join(dir, 'captions'), list = path.join(capDir, 'captions.ffconcat');
        if (state.captions?.hash === ch && exists(list)) reused.push('captions');
        else {
          const ts = Date.now();
          await fsp.rm(capDir, { recursive: true, force: true }); await ensureDir(capDir);
          const N = Math.round(C.duration * C.fps), chunks = pages.length, per = Math.ceil(N / chunks);
          const parts = await Promise.all(pages.map(async (pg, ci) => {
            await pg.goto(pathToFileURL(path.join(GFX, 'page.html')).href, '!!window.MG && !!document.getElementById("stage")');
            await pg.eval(`MG.load(${JSON.stringify(bundle({ graphics: [], captions }))}, { mode: 'captions' })`);
            const ent = []; let last = null;
            for (let k = ci * per; k < Math.min(N, (ci + 1) * per); k++) {
              const key = await pg.eval(`MG.seek(${(k + 0.001) / C.fps})`);
              if (key === last) continue;
              last = key;
              const file = key === '' ? 'blank.png' : `c${String(k).padStart(6, '0')}.png`;
              if (key !== '' || !exists(path.join(capDir, 'blank.png'))) await fsp.writeFile(path.join(capDir, file), await pg.png());
              ent.push({ k, file });
            }
            return ent;
          }));
          const all = parts.flat().filter((x, i, a) => !i || x.file !== a[i - 1].file || x.file !== 'blank.png');
          const lines = ['ffconcat version 1.0'];
          all.forEach((x, i) => { const nk = i + 1 < all.length ? all[i + 1].k : N; lines.push(`file '${x.file}'`, `duration ${((nk - x.k) / C.fps).toFixed(6)}`); });
          lines.push(`file '${all.at(-1).file}'`);
          await fsp.writeFile(list, lines.join('\n') + '\n');
          state.captions = { hash: ch, states: all.length, seconds: +((Date.now() - ts) / 1000).toFixed(1) };
          rendered.push('captions');
          log(`  captions: ${all.length} distinct frames of ${N} (${state.captions.seconds} s)`);
        }
      };
      if (captions.on) await renderCaps(pages);
      for (const pg of pages) pg.close();
      await writeJSON(stateFile, state);
    }
    browser.close();

    // 4. composite + sheet
    let composite = null;
    const brollFiles = {};
    if (!noRender && !errors.length) for (const ins of inserts) { const m = await conformInsert(ins, cutVideo(C.pDir), C.tl.width, C.tl.height, C.fps, path.join(dir, 'broll', `${ins.id}.mp4`)); brollFiles[ins.id] = path.join(dir, 'broll', `${ins.id}.mp4`); ins.conform = m; }
    if (!noRender && !noComposite && !errors.length) composite = await compositeCut(C, graphics, captions, dir, { mattes, background, moves, inserts, brollFiles, F, slots, reel, plate, wM });
    // M23 legibility: every caption's letters against what really touches them on the finished picture (graded, moved, B-roll,
    // graphics); under minContrast + 0.5 gets a scrim (a token-colour box, opacity solved for 4.5:1), captions re-render, re-composite,
    // measured again: anything still under minContrast (default 3:1) fails the stage. Graphic text over the picture is measured too.
    let legib = null;
    if (composite && captions.on && renderCaps) {
      const capDir = path.join(dir, 'captions'), fillRgb = rgbOfHex(D.colors?.[capOpts.color || 'ink']) || [255, 255, 255], minC = +(capOpts.minContrast || 3);
      const emphRgb = rgbOfHex(D.colors?.[capOpts.emphColor || 'accent2']) || null, emphMin = 4.5;   // accent words: a box under 4.5:1 (user, 2026-12-14: purple must pop)
      const measure = () => measureCaptions({ caps: captions, capDir, video: composite, W: C.W, H: C.H, fps: C.fps, fillRgb, emphRgb, composite: true });
      let m = await measure(); const first = m;
      const low = capOpts.scrim === 'off' ? [] : m.filter((x) => x.ratio < (x.emph ? emphMin : minC + 0.5) && !(captions.phrases[x.i].scrim?.a >= 0.88));
      if (low.length) {
        for (const x of low) {
          const p = captions.phrases[x.i], tok = x.light ? 'paper' : 'ink';
          p.scrim = { tok, a: +Math.min(0.88, Math.max(scrimFor(x, rgbOfHex(D.colors?.[tok]) || (x.light ? [0, 0, 0] : [255, 255, 255])), (p.scrim?.a || 0) + 0.2)).toFixed(2) };
        }
        log(`  legibility: ${low.length} caption phrase(s) under ${minC + 0.5}:1 on the picture → scrim, captions again…`);
        const b2 = await launch({ width: C.W, height: C.H, profile: 'gfx' });
        try { await renderCaps([await openPage(b2, C)]); } finally { b2.close(); }
        spec.captions = captions; await writeJSON(path.join(dir, 'spec.json'), spec);
        composite = await compositeCut(C, graphics, captions, dir, { mattes, background, moves, inserts, brollFiles, F, slots, reel, plate, wM });
        m = await measure();
      }
      state.scrims = Object.fromEntries(captions.phrases.filter((p) => p.scrim).map((p) => [scrimKey(p), p.scrim]));
      await writeJSON(stateFile, state);
      const rs = m.map((x) => x.ratio).sort((a, b) => a - b);
      legib = { measured: m.length, min: rs[0] ?? null, median: rs[Math.floor(rs.length / 2)] ?? null, under: m.filter((x) => x.ratio < minC).length, minContrast: minC, scrims: captions.phrases.filter((p) => p.scrim).length, firstMin: first.map((x) => x.ratio).sort((a, b) => a - b)[0] ?? null, phrases: m.map(({ i, t, text, ratio }) => ({ i, t, text, ratio, scrim: captions.phrases[i].scrim || null })) };
      for (const x of m.filter((y) => y.ratio < minC)) errors.push({ check: 'legibility', msg: `caption "${x.text}" (${fmtTime(x.t)}) is ${x.ratio}:1 against the picture (under ${minC}:1 even with a scrim: move it or change the look)` });
      // graphic text that sits on the picture (no card behind it) at each graphic's hold frame: warnings only
      const gk = graphics.filter((g) => g.holdT != null && (textsOf[g.id] || []).some((t) => t.check)).map((g) => ({ g, k: Math.round((g.on + g.holdT) * C.fps) }));
      const gfr = gk.length ? await framesAt(composite, gk.map((x) => x.k), C.W, C.H, C.fps) : new Map();
      legib.graphics = [];
      for (const { g, k } of gk) {
        const sf = path.join(dir, 'stills', `${g.id}.png`); if (!exists(sf) || !gfr.get(k)) continue;
        const png = decodePng(await fsp.readFile(sf));
        if (png.w !== C.W || png.h !== C.H) continue;
        for (const t of (textsOf[g.id] || []).filter((x) => x.check && x.color)) {
          const rgb = (t.color.match(/\d+/g) || []).slice(0, 3).map(Number);
          const r = letterContrast(png, gfr.get(k), { x: t.x - t.h * 0.2, y: t.y - t.h * 0.1, w: t.w + t.h * 0.4, h: t.h * 1.2 }, rgb.length === 3 ? rgb : null, t.size || t.h, { composite: true });
          if (!r) continue;
          legib.graphics.push({ id: g.id, text: t.text.slice(0, 40), ratio: r.ratio });
          if (r.ratio < minC) warnings.push({ check: 'legibility', msg: `${g.id}: "${t.text.slice(0, 40)}" is ${r.ratio}:1 against what is behind it (under ${minC}:1: give it a card or move it)` });
        }
      }
    }
    if (!noRender && !errors.length && (Object.keys(mattes).length || Object.keys(wM).length || (reel && graphics.some((g) => g.behind)))) await liveLayers(C, graphics, background, mattes, dir, reel, { plate, wM });
    const sheet = await gfxSheet(C, graphics, dir, composite);
    const pass = !errors.length;
    // report
    const md = [`# Graphics & captions: ${job}`, '', `**${pass ? 'PASS' : `FAIL, ${errors.length} problem(s)`}** · ${C.format} · ${graphics.length} graphic(s) · captions ${captions.on ? `${captions.look}, ${captions.phrases.length} phrases` : 'off'}`, ''];
    for (const e of errors) md.push(`FAIL [${e.check}] ${e.msg}`);
    for (const w of warnings) md.push(`CHECK [${w.check}] ${w.msg}`);
    md.push('', '| Graphic | On | Template | Layout | Placed | Render |', '|---|---|---|---|---|---|');
    for (const g of graphics) md.push(`| ${g.id} | ${fmtTime(g.on)}–${fmtTime(g.off)} | ${g.template}${g.variant ? ` (${g.variant})` : ''} | ${g.treatment} / ${g.layout}${g.reframe ? ' (face re-framed)' : ''} | ${g.placed ? `${g.placed.x},${g.placed.y} ${g.placed.w}×${g.placed.h}${g.placed.scale !== 1 ? ` ×${g.placed.scale}` : ''}${g.placed.moved ? ` (${g.placed.moved})` : ''}` : ''} | ${rendered.includes(g.id) ? 'rendered' : reused.includes(g.id) ? 'reused' : '-'} |`);
    for (const g of graphics.filter((x) => x.board)) md.push('', `Board ${g.id} (${g.board.variant}), layout tester: ${g.board.why}.`);   // M30
    if (seekOrder) md.push('', `Seek order (M15): ${seekOrder.checked} graphic frame(s) seeked forward, then backward after a far jump: ${seekOrder.differ.length ? `${seekOrder.differ.join(', ')} DIFFER (state kept between seeks)` : 'identical ✔'}.`);
    if (slots.length) md.push('', `Picture slots (M30): ${slots.length}`, ...formatSlots(slots));
    md.push('', `Footage moves (M22): ${mv.stats.moves} move(s), ${mv.stats.punches} punch-in(s) = ${mv.stats.punchPerMin}/min · B-roll ${mv.stats.inserts} insert(s), ${(mv.stats.brollShare * 100).toFixed(0)} % of the runtime · speaker on screen ${(mv.stats.speakerShare * 100).toFixed(0)} %${cfg.hook?.lines?.length ? ` · hook "${cfg.hook.lines.join(' / ')}"` : ''}`);
    for (const ins of inserts) if (ins.conform) md.push(`- ${ins.id} ${ins.layout} ${ins.on}-${ins.off}s: ${ins.asset}${ins.conform.speed !== 1 ? ` slowed to ${ins.conform.speed}×` : ''}${ins.conform.loop ? ' (looped)' : ''}${ins.conform.applied ? `, matched to the speaker: brightness ${ins.conform.applied.brightness}, saturation ${ins.conform.applied.saturation}` : ''}`);
    if (capCov) md.push('', `Caption coverage (M30): ${capCov.line}.${capCheck ? ` Caption check-page: ${capCheck.checked} phrase(s), seek order ${capCheck.seek.differ.length ? `${capCheck.seek.differ.length} of ${capCheck.seek.checked} DIFFER` : `identical over ${capCheck.seek.checked}`}.` : ''}`);
    if (capStats) md.push('', `Captions: ${captions.phrases.length} phrases, ${capStats.hidden} hidden, ${capStats.moved} moved away from their usual spot. SRT: \`gfx/captions.srt\`.`);
    if (legib) md.push('', `Legibility (M23, measured on the finished picture): ${legib.measured} caption phrase(s), contrast min ${legib.min}:1, median ${legib.median}:1${legib.firstMin != null && legib.firstMin !== legib.min ? ` (before scrims: min ${legib.firstMin}:1)` : ''}; ${legib.scrims} with a scrim; ${legib.under} under ${legib.minContrast}:1.${legib.graphics?.length ? ` Graphic text on the picture: min ${Math.min(...legib.graphics.map((x) => x.ratio))}:1 over ${legib.graphics.length} line(s).` : ''}`);
    if (sheet) md.push('', `Sheet: \`gfx/sheet.jpg\` (each graphic at its hold time over the real frame). **Look at it.**`);
    if (composite) md.push(`Watch: \`conform/cut-gfx.mp4\``);
    await writeFileAtomic(path.join(C.pDir, 'gfx-review.md'), md.join('\n') + '\n');
    const project = await loadProject(job);
    project.stages.graphics = pass && composite ? { status: 'done', at: new Date().toISOString(), note: `${graphics.length} graphic(s) + captions; awaiting approval` } : { status: 'running', at: new Date().toISOString(), note: pass ? 'checked, not rendered' : `check-page: ${errors.length} problem(s)` };
    if (pass && composite) staleAfter(project, ['export'], 'the graphics or captions changed after the export: export again');
    await saveProject(project);
    if (composite) {   // M9: the mixed video follows the new picture (re-mux), or the sound is marked stale if graphics moved
      const { soundAfterPicture } = await import('./sound.mjs');
      const sr = await soundAfterPicture(job).catch((e) => ({ error: e.message }));
      if (sr?.remuxed) log('  sound: re-muxed conform/cut-mix.mp4 on the new picture'); else if (sr?.stale) log(`  sound: graphics moved, the mix is stale (benefic sound ${job})`);
    }
    log(`${pass ? '✔' : '✖'} Graphics ${pass ? 'PASS' : `FAIL (${errors.length})`}: rendered ${rendered.length ? rendered.join(', ') : 'nothing'}${reused.length ? `, reused ${reused.length}` : ''} in ${((Date.now() - t0) / 1000).toFixed(1)} s → gfx-review.md`);
    return { job, pass, errors, warnings, seekOrder, graphics: graphics.length, rendered, reused, captions: captions.phrases.length, legibility: legib, composite, sheet, review: path.join(C.pDir, 'gfx-review.md') };
  } catch (e) { browser.close(); throw e; }
}

/** Overlay every graphic (at its time), the split-screen re-framing and the captions on the cut. */
async function compositeCut(C, graphics, captions, dir, { mattes = {}, background = [], moves = [], inserts = [], brollFiles = {}, F = null, slots = [], reel = null, plate = null, wM = {} } = {}) {
  const base = cutVideo(C.pDir), W0 = C.tl.width, H0 = C.tl.height;
  const out = path.join(C.pDir, 'conform', 'cut-gfx.mp4'), tmp = out.replace(/\.mp4$/, '.part.mp4');
  const inputs = ['-i', base], f = [];
  let cur = '[0:v]', idx = 1;
  // M19: the picture for cut-outs is split off first; background windows next (exactly as the export does it)
  if (moves.length) { f.push(`[0:v]${movesFilter(moves, W0, H0, C.fps)}[mv]`); cur = '[mv]'; }   // M22: punch-ins / pushes / drift first (never inside a matte window)
  // M30 piece 4: with the whole-reel matte, behind slots + behind graphics form one behind layer under the cut-out person
  const rG = reel ? graphics.filter((g) => g.behind) : [], rS = reel ? slots.filter((s) => s.z === 'behind') : [], rOn = rG.length + rS.length > 0;
  const behind = graphics.filter((g) => (g.behind || (g.presenter && !g.presenter.wide)) && mattes[g.id] && !rG.includes(g));
  if (behind.length || rOn) { f.push(`${cur}split=${behind.length + 1 + (rOn ? 1 : 0)}[b00]${behind.map((g) => `[fg${g.id}]`).join('')}${rOn ? '[fgREEL]' : ''}`); cur = '[b00]'; }
  const kw = plate ? graphics.filter((g) => g.presenter?.wide && wM[g.id]) : [];   // K2: the wide plate, once, split per panel beat
  if (kw.length) { inputs.push('-i', plate.file); f.push(`[${idx}:v]split=${kw.length}${kw.map((g) => `[wp${g.id}]`).join('')}`); idx++; }
  if (background.length) { const S = { f, inputs, cur, idx }; backgroundGraph(S, background, mattes, W0, H0, C.fps); ({ cur, idx } = S); }
  if (inserts.length) { const S = { f, inputs, cur, idx }; brollGraph(S, inserts, brollFiles, W0, H0, F); ({ cur, idx } = S); }   // M22: B-roll under the graphics and captions
  if (rOn) { const S = { f, inputs, cur, idx }; await behindLayer(S, { graphics: rG, slots: rS, base: '[fgREEL]', matte: reel.file, moves, W: W0, H: H0, fps: C.fps, dur: C.duration, gfxDir: dir, slotDir: path.join(dir, 'slots') }); ({ cur, idx } = S); }
  const fS = slots.filter((s) => !rS.includes(s));
  if (fS.length) { const S = { f, inputs, cur, idx }; await slotGraph(S, fS, W0, H0, C.fps, path.join(dir, 'slots')); ({ cur, idx } = S); }   // M30: picture slots above the B-roll, under the graphics and captions
  const splits = graphics.filter((g) => g.reframe);
  if (splits.length) { f.push(`${cur}split=${splits.length + 1}[b0]${splits.map((_, i) => `[r${i}]`).join('')}`); cur = '[b0]'; }
  splits.forEach((g, i) => {
    const en = `enable='between(t,${g.on},${g.off - 0.001})'`;
    if (C.format === '9:16') f.push(...splitGraph(g.reframe, `[r${i}]`, cur, `s${i}`, en));
    else f.push(`[r${i}]crop=iw/2:ih:iw*${g.reframe.x0}:0[c${i}]`, `${cur}[c${i}]overlay=0:0:${en}[s${i}]`);
    cur = `[s${i}]`;
  });
  for (const g of graphics.filter((x) => !rG.includes(x))) {
    inputs.push('-itsoffset', g.on.toFixed(4), '-i', path.join(dir, `${g.id}.mov`));
    f.push(`[${idx}:v]scale=${W0}:${H0}:flags=lanczos[g${idx}]`, `${cur}[g${idx}]overlay=0:0:eof_action=pass:enable='between(t,${g.on},${g.off - 0.001})'[o${idx}]`);
    cur = `[o${idx}]`; idx++;
    if (g.behind && mattes[g.id]) { const S = { f, inputs, cur, idx }; behindGraph(S, g, `[fg${g.id}]`, mattes[g.id], C.fps); ({ cur, idx } = S); }
    if (g.presenter && !g.presenter.wide && mattes[g.id]) { const S = { f, inputs, cur, idx }; presenterGraph(S, g, `[fg${g.id}]`, mattes[g.id], C.fps, W0 / C.W); ({ cur, idx } = S); }
    if (kw.includes(g)) { const S = { f, inputs, cur, idx }; kallawayGraph(S, g, `[wp${g.id}]`, wM[g.id], C.fps, W0 / C.W); ({ cur, idx } = S); }   // K2
  }
  if (captions.on) {
    inputs.push('-f', 'concat', '-safe', '0', '-i', path.join(dir, 'captions', 'captions.ffconcat'));
    f.push(`[${idx}:v]scale=${W0}:${H0}:flags=lanczos,format=rgba[cap]`, `${cur}[cap]overlay=0:0:eof_action=pass[oc]`);
    cur = '[oc]'; idx++;
  }
  f.push(`${cur}format=yuv420p[vout]`);
  log('  compositing graphics + captions onto the cut…');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...inputs, '-filter_complex', f.join(';'), '-map', '[vout]', '-map', '0:a?', '-t', C.duration.toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-r', C.fpsStr, '-c:a', 'copy', '-movflags', '+faststart', tmp], 'composite');
  await renameRetry(tmp, out);
  return out;
}

/** M19: the Studio's live edit plays the proxies, so it gets the matte work as small files it lays over the picture:
 *  gfx/<id>.fg.webm (the speaker cut out, VP9 with alpha) for a behind graphic, gfx/<BGn>.bg.webm (the finished picture) for a
 *  background window. Made from the same picture and mattes as the composite. */
async function liveLayers(C, graphics, background, mattes, dir, reel = null, { plate = null, wM = {} } = {}) {
  const base = cutVideo(C.pDir), out = [];
  const vp9 = ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-an'];
  for (const g of graphics.filter((x) => x.behind && (mattes[x.id] || reel))) {
    const a = Math.round(g.on * C.fps), f = path.join(dir, `${g.id}.fg.webm`);
    if (!mattes[g.id]) {   // M30: from the whole-reel matte (the same frames of picture and matte, for the graphic's length)
      const ss = (a / C.fps).toFixed(4), n = Math.max(1, Math.round(g.off * C.fps) - a);
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', ss, '-i', base, '-ss', ss, '-i', reel.file, '-filter_complex', '[0:v][1:v]alphamerge=shortest=1,format=yuva420p', '-frames:v', String(n), ...vp9, '-auto-alt-ref', '0', '-r', C.fpsStr, f], `live layer ${g.id}`);
      out.push(g.id); continue;
    }
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', ((a - 0.25) / C.fps).toFixed(4), '-i', base, '-i', mattes[g.id], '-filter_complex', '[0:v][1:v]alphamerge=shortest=1,format=yuva420p', ...vp9, '-auto-alt-ref', '0', '-r', C.fpsStr, f], `live layer ${g.id}`);
    out.push(g.id);
  }
  for (const g of graphics) {   // night-class: gfx/<id>.presenter.webm = the cut-out speaker, scaled and placed as the render does
    const P = g.presenter || Object.values(g.altSpecs || {}).find((a) => a.presenter)?.presenter;
    const kwl = P?.wide && plate && wM[g.id];   // K2: the kallaway panel + cut-out from the wide plate
    if (!P || !(kwl || (!P.wide && mattes[g.id]))) continue;
    const a = Math.round(g.on * C.fps), f = path.join(dir, `${g.id}.presenter.webm`), k = C.tl.width / C.W;
    const S = { f: [], inputs: ['-ss', ((a - 0.25) / C.fps).toFixed(4), '-i', kwl ? plate.file : base], cur: '', idx: 1 };
    S.f.push(`color=c=black@0:s=${C.tl.width}x${C.tl.height}:r=${C.fpsStr},format=rgba[cv]`); S.cur = '[cv]';
    if (kwl) kallawayGraph(S, { ...g, presenter: P, on: 0, off: g.off - g.on }, '[0:v]', wM[g.id], C.fps, k);
    else presenterGraph(S, { ...g, presenter: P, on: 0, off: g.off - g.on }, '[0:v]', mattes[g.id], C.fps, k);
    S.inputs = S.inputs.map((x, j, arr) => (arr[j - 1] === '-itsoffset' ? '0' : x));
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...S.inputs, '-filter_complex', `${S.f.join(';')};${S.cur}format=yuva420p[v]`, '-map', '[v]', '-frames:v', String(Math.max(1, Math.round(g.off * C.fps) - a)), ...vp9, '-auto-alt-ref', '0', '-r', C.fpsStr, f], `live layer ${g.id}`);
    out.push(g.id);
  }
  for (const [i, b] of background.entries()) {
    const name = `BG${i + 1}`; if (!mattes[name]) continue;
    const a = Math.round(b.from * C.fps), n = Math.round(b.to * C.fps) - a, f = path.join(dir, `${name}.bg.webm`);
    const S = { f: [], inputs: ['-ss', ((a - 0.25) / C.fps).toFixed(4), '-i', base], cur: '[0:v]', idx: 1 };
    backgroundGraph(S, [{ ...b, from: 0, to: n / C.fps }], { [name]: mattes[name] }, C.tl.width, C.tl.height, C.fps);
    S.inputs = S.inputs.map((x, k, arr) => (arr[k - 1] === '-itsoffset' ? '0' : x));   // the window starts at 0 in this file
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...S.inputs, '-filter_complex', `${S.f.join(';')};${S.cur}format=yuv420p[v]`, '-map', '[v]', '-frames:v', String(n), ...vp9, '-r', C.fpsStr, f], `live layer ${name}`);
    out.push(name);
  }
  return out;
}

/** One tile per graphic: its hold frame over the real picture (split re-framing included). */
async function gfxSheet(C, graphics, dir, composite = null) {
  if (!graphics.length) return null;
  const base = cutVideo(C.pDir), sq = await ensureDir(path.join(dir, 'sheet'));
  for (const f of await fsp.readdir(sq)) await fsp.rm(path.join(sq, f), { force: true });
  const [w, h] = C.format === '9:16' ? canvasSize('9:16', C.W, C.H, 432) : [Math.round((432 * C.W) / C.H / 2) * 2, 432];
  let i = 0;
  for (const g of graphics) {
    const t = g.on + (g.holdT || 0.5);
    const still = path.join(dir, 'stills', `${g.id}.png`);
    if (!exists(still)) continue;
    if ((g.behind || g.presenter) && composite) {   // M19: the real composite, the speaker in front of the words
      await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', t.toFixed(3), '-i', composite, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-q:v', '3', path.join(sq, `${String(++i).padStart(3, '0')}.jpg`)], `sheet ${g.id}`);
      continue;
    }
    const pre = g.reframe ? (C.format === '9:16' ? `split[a][b];${splitGraph(g.reframe, '[b]', '[a]', 'sq').join(';')};[sq]` : `split[a][b];[b]crop=iw/2:ih:iw*${g.reframe.x0}:0[c];[a][c]overlay=0:0,`) : '';
    await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', t.toFixed(3), '-i', base, '-i', still, '-frames:v', '1',
      '-filter_complex', `[0:v]${pre}scale=${w}:${h}[v];[1:v]scale=${w}:${h}[o];[v][o]overlay=0:0`, '-q:v', '3', path.join(sq, `${String(++i).padStart(3, '0')}.jpg`)], `sheet ${g.id}`);
  }
  const cols = C.format === '9:16' ? Math.min(5, i) : Math.min(3, i), rows = Math.ceil(i / cols);
  const out = path.join(dir, 'sheet.jpg');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-framerate', '1', '-i', path.join(sq, '%03d.jpg'), '-vf', `tile=${cols}x${rows}:padding=16:margin=16:color=white`, '-frames:v', '1', '-q:v', '3', out], 'graphics sheet');
  return out;
}
