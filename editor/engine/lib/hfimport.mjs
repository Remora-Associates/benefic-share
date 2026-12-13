// M16: import a HyperFrames registry block as a Benefic graphic template.
//   benefic gfx --import-hf <block> [--as <name>] [--from <registry dir>] [--force] [--allow-net]
// Reads <registry>/blocks/<block>/<block>.html (or components/), and writes presets/default/templates/hf-<block>.js:
//   MG.tplGsap('hf-<block>', { id, width, height, css, html, slots, script(document, window, gsap, PARAMS), config(g, P) })
// What it changes on the way (so check-page passes and the block follows the user's design):
//   - every colour → a design token by role (saturated → accent / accent2 by hue, light → ink, dark → paper, grey → muted);
//     with alpha → color-mix(token, transparent); colours inside the script → MG.tok('<token>') (scripts interpolate real values)
//   - every font-family → var(--font-display) (rules with weight ≥ 600) or var(--font-text)
//   - SVG fill/stroke/stop-color attributes → style (CSS variables don't work in presentation attributes)
//   - html/body rules and the CDN <script>/<link> tags dropped; local assets copied next to the template
//   - leaf text elements become slots (the beat's words fill them, biggest text first)
//   - a `var CONFIG = {…}` gets the job's overrides merged in (config(g, P) + gfx.json params.config)
// The block's own code is READ by the importer and refused if it reaches the network, storage or eval (--allow-net to override
// after reading it). It then runs only inside Benefic's headless page, in the block's shadow root.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, BeneficError, exists, ensureDir, readJSON, writeFileAtomic } from './util.mjs';

export const HF_REGISTRY = process.env.BENEFIC_HF_REGISTRY || path.join(ROOT, '..', 'REFERENCE', 'hyperframes', 'registry');
const OUT_DIR = path.join(ROOT, 'presets', 'default', 'templates');

// ---------- colours → tokens ----------
const TOK = { ink: '#FFFFFF', paper: '#0E0F12', accent: '#FF5A36', accent2: '#FFD23F', muted: '#B4B8C2' };
function rgbOf(s) {
  s = s.trim();
  let m = s.match(/^#([0-9a-f]{3,8})$/i);
  if (m) { let x = m[1]; if (x.length <= 4) x = x.split('').map((c) => c + c).join(''); return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16), a: x.length === 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1 }; }
  m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    const ch = (v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : parseFloat(v));
    const al = (v) => (v == null ? 1 : v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v));
    const o = { r: ch(p[0]), g: ch(p[1]), b: ch(p[2]), a: al(p[3]) };
    return [o.r, o.g, o.b, o.a].every(Number.isFinite) ? o : null;   // rgba(0,0,0,var(--x)) stays as it is
  }
  return null;
}
function hsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : mx === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return { h, s, l };
}
const hueDist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
export function tokenFor(c) {
  const x = hsl(c);
  if (x.s >= 0.35 && x.l > 0.15 && x.l < 0.92) {
    const ha = hsl(rgbOf(TOK.accent)).h, hb = hsl(rgbOf(TOK.accent2)).h;
    return hueDist(x.h, hb) < hueDist(x.h, ha) ? 'accent2' : 'accent';
  }
  if (x.l >= 0.8) return 'ink';
  if (x.l <= 0.25) return 'paper';
  return 'muted';
}
const COLOR_RE = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)/g;
const cssColor = (s) => { const c = rgbOf(s); if (!c) return s; const t = tokenFor(c); return c.a < 1 ? `color-mix(in srgb, var(--${t}) ${Math.round(c.a * 100)}%, transparent)` : `var(--${t})`; };
const jsColor = (s) => { const c = rgbOf(s); if (!c) return null; const t = tokenFor(c); return c.a < 1 ? `MG.tok("${t}", ${+c.a.toFixed(3)})` : `MG.tok("${t}")`; };

// ---------- CSS ----------
function fixCss(css, assetUrl) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // drop rules that only style html/body (the block's page), keep everything else
  css = css.replace(/(?<=^|[{};])(\s*)([^{}@;]+)\{([^{}]*)\}/g, (all, pre, sel, body) => {
    const sels = sel.split(',').map((x) => x.trim()).filter(Boolean);
    if (sels.length && sels.every((x) => /^(html|body)$/.test(x))) return pre;
    const weight = Number((body.match(/font-weight\s*:\s*(\d+)/) || [])[1] || 400);
    body = body.replace(/font-family\s*:[^;}]+/g, () => `font-family: var(--font-${weight >= 600 ? 'display' : 'text'})`);
    return `${pre}\n${sels.join(', ')}{${body}}`;
  });
  css = css.replace(/@font-face\s*\{[^}]*\}/g, '');   // fonts come from the design tokens
  // will-change: Chrome keeps such a layer's old rasterisation when it scales, so a frame depended on the seek history (measured on lt-soft-pill)
  css = css.replace(/will-change\s*:[^;}]+;?/g, '');
  css = css.replace(/url\((['"]?)(assets\/[^)'"]+)\1\)/g, (m, q, p) => `url("${assetUrl}${p.replace(/^assets\//, '')}")`);
  return css.replace(COLOR_RE, cssColor);
}

// ---------- HTML ----------
function fixHtml(html, assetUrl) {
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/gi, '');
  // SVG presentation attributes can't hold var(): move them into style
  html = html.replace(/<([a-zA-Z]+)([^>]*?)(\/?)>/g, (all, tag, attrs, slash) => {
    const moved = [];
    attrs = attrs.replace(/\s(fill|stroke|stop-color|flood-color)="([^"]+)"/g, (m, k, v) => { if (COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; moved.push(`${k}:${cssColor(v)}`); return ''; } COLOR_RE.lastIndex = 0; return m; });
    attrs = attrs.replace(/\sfont-family="[^"]*"/g, () => { moved.push('font-family:var(--font-text)'); return ''; });
    if (moved.length) {
      if (/\sstyle="/.test(attrs)) attrs = attrs.replace(/\sstyle="([^"]*)"/, (m, st) => ` style="${st.replace(/;?\s*$/, ';')}${moved.join(';')}"`);
      else attrs += ` style="${moved.join(';')}"`;
    }
    attrs = attrs.replace(/\sstyle="([^"]*)"/g, (m, st) => ` style="${st.replace(COLOR_RE, cssColor)}"`);
    attrs = attrs.replace(/\s(src|href)="(assets\/[^"]+)"/g, (m, k, p) => ` ${k}="${assetUrl}${p.replace(/^assets\//, '')}"`);
    return `<${tag}${attrs}${slash}>`;
  });
  // mixed text (words + inline tags like a hashtag span) becomes plain text, so the whole line is one slot
  html = html.replace(/<(div|p)((?:\s[^>]*)?)>((?:(?!<\/?(?:div|p|svg|img)\b)[\s\S])*?)<\/\1>/g, (all, tag, attrs, inner) => {
    if (!/<[a-z]/i.test(inner) || !/[\p{L}\p{N}]/u.test(inner.replace(/<(\w+)[^>]*>[\s\S]*?<\/\1>/g, ''))) return all;   // own words outside the tags
    return `<${tag}${attrs}>${inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}</${tag}>`;
  });
  // text slots: leaf elements with words in them get an id (if missing) so the runtime can fill them
  const slots = []; let k = 0;
  html = html.replace(/<(div|span|p|h[1-6]|strong|em|b|li|label|text)((?:\s[^>]*)?)>([^<]*[\p{L}\p{N}][^<]*)<\/\1>/gu, (all, tag, attrs, text) => {
    let id = (attrs.match(/\sid="([^"]+)"/) || [])[1];
    if (!id) { id = `hf-s${k++}`; attrs += ` id="${id}"`; }
    slots.push({ sel: `#${id}`, demo: text.trim().replace(/\s+/g, ' ').slice(0, 80) });
    return `<${tag}${attrs}>${text.trim().replace(/\s+/g, ' ')}</${tag}>`;
  });
  return { html: html.replace(/\n\s*\n/g, '\n').trim(), slots };
}

// ---------- script ----------
const DANGER = [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /\bimport\s*\(/, /\beval\s*\(/, /new\s+Function/, /localStorage|sessionStorage|indexedDB/, /document\.cookie/, /https?:\/\//];
function fixScript(js) {
  const stripped = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const hits = DANGER.filter((re) => re.test(stripped)).map((re) => String(re));
  js = js.replace(/(["'])(#[0-9a-fA-F]{3,8}|rgba?\([^)'"]*\))\1/g, (m, q, c) => jsColor(c) || m);
  js = js.replace(COLOR_RE, (c) => cssColor(c));   // colours inside longer strings (gradients, shadows) → CSS tokens
  // CONFIG blocks: merge the job's overrides
  let config = null;
  js = js.replace(/\bvar\s+CONFIG\s*=\s*\{/, () => { config = true; return 'var CONFIG = Object.assign({'; });
  if (config) {
    // close Object.assign at the end of the CONFIG literal: find the matching brace
    const at = js.indexOf('var CONFIG = Object.assign({') + 'var CONFIG = Object.assign('.length;
    let depth = 0, i = at;
    for (; i < js.length; i++) { const ch = js[i]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (!depth) break; } }
    js = `${js.slice(0, i + 1)}, PARAMS.config)${js.slice(i + 1)}`;
    config = (js.slice(at, i + 1).match(/^\s{0,12}(\w+)\s*:/gm) || []).map((x) => x.replace(/[\s:]/g, ''));
  }
  return { js, hits, config };
}

/** Import one block. Returns { name, file, slots, config, colours, warnings }. */
export async function importBlock(block, { as = null, from = HF_REGISTRY, force = false, allowNet = false } = {}) {
  const dir = ['blocks', 'components'].map((k) => path.join(from, k, block)).find((d) => exists(path.join(d, `${block}.html`)));
  if (!dir) throw new BeneficError(`HyperFrames block "${block}" not found`, `Looked in ${path.join(from, 'blocks')} and components/. Set BENEFIC_HF_REGISTRY or --from <registry dir>.`);
  const name = as || `hf-${block}`;
  const file = path.join(OUT_DIR, `${name}.js`);
  if (exists(file) && !force) throw new BeneficError(`${path.relative(ROOT, file)} already exists`, 'Use --force to overwrite (your edits to it are lost) or --as <other-name>.');
  const src = await fsp.readFile(path.join(dir, `${block}.html`), 'utf8');
  const meta = await readJSON(path.join(dir, 'registry-item.json')) || {};
  const rootTag = src.match(/<([a-z]+)[^>]*data-composition-id="([^"]+)"[^>]*>/i);
  if (!rootTag) throw new BeneficError(`${block} is not a composition (no data-composition-id)`, 'Catalog snippets and helper components have no timeline to import: port them by hand as an MG.tplGsap template (see .claude/skills/graphics).');
  const attr = (k, d) => Number((rootTag[0].match(new RegExp(`data-${k}="([\\d.]+)"`)) || [])[1] || d);
  const id = rootTag[2], width = attr('width', meta.dimensions?.width || 1920), height = attr('height', meta.dimensions?.height || 1080), duration = attr('duration', meta.duration || 5);
  const assetUrl = '@@ASSETS@@';
  const css = fixCss([...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n'), assetUrl);
  const body = (src.match(/<body[^>]*>([\s\S]*?)<\/body>/i) || [, ''])[1];
  const { html, slots } = fixHtml(body, assetUrl);
  const scripts = [...body.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');
  const S = fixScript(scripts);
  if (S.config) slots.length = 0;   // a CONFIG block builds its own text from CONFIG (filled from the beat by config())
  if (S.hits.length && !allowNet) throw new BeneficError(`${block}'s script reaches outside the page (${S.hits.join(', ')})`, `Read ${path.join(dir, `${block}.html`)}; if it is harmless, re-run with --allow-net.`);
  // local assets (fonts the tokens replace are skipped)
  const assets = [];
  if (exists(path.join(dir, 'assets'))) {
    const adir = await ensureDir(path.join(OUT_DIR, 'hf-assets', name));
    const walk = async (d, rel = '') => { for (const e of await fsp.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) await walk(p, r); else if (!/\.(woff2?|ttf|otf)$/i.test(e.name) && !/^gsap/i.test(e.name)) { await ensureDir(path.dirname(path.join(adir, r))); await fsp.copyFile(p, path.join(adir, r)); assets.push(r); } } };
    await walk(path.join(dir, 'assets'));
  }
  const colours = [...new Set((src.match(COLOR_RE) || []).map((c) => c.replace(/\s+/g, '')))].map((c) => { const x = rgbOf(c); return x ? `${c} → ${tokenFor(x)}${x.a < 1 ? ` @${+x.a.toFixed(2)}` : ''}` : null; }).filter(Boolean);
  const tick = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  const cfgGuess = S.config ? S.config.filter((k) => /^(text|label|title|caption|name|headline|value)$/.test(k)) : [];
  const out = `// Imported from the HyperFrames registry: ${path.basename(path.dirname(dir))}/${block} (${meta.title || block}; Apache-2.0, HeyGen) by benefic gfx --import-hf, ${new Date().toISOString().slice(0, 10)}.
// ${meta.description || ''}
// Use it from gfx/gfx.json: { "template": "${name}" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/${name}/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('${name}', {
    id: ${JSON.stringify(id)}, width: ${width}, height: ${height}, duration: ${duration},
    slots: ${JSON.stringify(slots)},
    css: A(\`${tick(css)}\`),
    html: A(\`${tick(html)}\`),${S.config ? `
    // CONFIG keys of the block: ${S.config.join(', ')}. The beat fills ${cfgGuess.join(', ') || 'none of them'} by default; gfx.json params.config overrides.
    config: (g, P) => {
      const say = g.items.map((i) => i.text), num = (say.join(' ').match(/\\d+(?:\\.\\d+)?/) || [])[0];
      const o = {};
${cfgGuess.map((k, n) => k === 'value' ? `      if (g.count != null || num != null) o.value = Number(g.count ?? num);` : `      if (say[${cfgGuess.filter((x) => x !== 'value').indexOf(k)}] != null) o.${k} = say[${cfgGuess.filter((x) => x !== 'value').indexOf(k)}];`).join('\n')}
      return o;
    },` : ''}
    script(document, window, gsap, PARAMS) {
${S.js.split('\n').map((l) => `      ${l}`).join('\n')}
    },
  });
})();
`;
  await ensureDir(OUT_DIR);
  await writeFileAtomic(file, out);
  const warnings = [];
  if (!slots.length && !S.config) warnings.push('no text slots or CONFIG found: the beat\'s words have nowhere to go');
  if (/onStart|onComplete|eventCallback\("onStart/.test(S.js)) warnings.push('uses onStart/onComplete callbacks: these do not undo when seeking backwards (benefic gfx flags it as seek-order)');
  return { name, file: path.relative(ROOT, file).split(path.sep).join('/'), block, width, height, duration, slots, config: S.config, colours, assets, warnings };
}
