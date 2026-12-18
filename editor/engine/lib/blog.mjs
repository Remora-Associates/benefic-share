// M54–M57 + the local half of M60: blog posts for remoraassociates.com from RUBRIC scripts / finished reels.
//   benefic blog --list                      every post + its state
//   benefic blog <script-id> --prep          blog/<slug>/source.md (script, hooks, caption, references, the reel's
//                                            spoken transcript when it exists, picture list) + meta.json
//   (Claude writes blog/<slug>/post.md with the `blog` skill)
//   benefic blog <slug> --build              post.md → post.json (the site's BlogPost shape) + preview.html + checks
//   benefic blog <slug> --check              on-page + source checks only (FAIL / WARN)
//   benefic blog <slug> --images             card 1200×630, hero 1600×900, in-body pictures → blog/<slug>/images/
//   benefic blog <slug> --notes | --done <n> the Studio Blog page's notes on this post
//   benefic blog <slug> --approve            state approved (Matthew's call, from the Studio or here)
//   benefic blog <slug> --pr                 a DRAFT pull request on Remora-Associates/remora-associates-website.
//                                            Never merges, never pushes the default branch. Merge = publish = a person.
// The site keeps posts in one typed module (src/data/posts.ts, blocks paragraph/heading/list/image, inlines strong/link);
// Lovable *.asset.json images live on Lovable's CDN and can't be made from git, so our pictures go in
// public/images/blog/<slug>/ and the post points at /images/blog/<slug>/<file>.jpg (plain strings, which the type allows).
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { ROOT, BeneficError, readJSON, writeJSON, ensureDir, exists, runOk, run, FFMPEG, log } from './util.mjs';

export const BLOG = path.join(ROOT, 'blog');
export const STATES = ['prep', 'drafted', 'approved', 'pr', 'live'];

export async function blogConfig() {
  const s = (await readJSON(path.join(ROOT, 'settings.json'))) || {};
  const b = s.blog || {};
  return {
    repo: b.repo || 'Remora-Associates/remora-associates-website',
    site: b.site || path.join(ROOT, '.cache', 'site'),
    base: b.base || 'main',
    spelling: b.spelling || 'en-GB',   // the site itself is UK English (team bios, guest post): judgement call 2026-12-16
    author: b.author || {
      name: 'Matthew Morris', role: 'founder of Remora Associates',
      // from the site's own team.ts bio (shortSummary + first lines), not invented
      bio: 'Matthew Morris is the founder of Remora Associates. A data analyst turned email and SMS strategist, he builds Klaviyo flows, campaigns and SMS for DTC brands on their own customer data instead of guesswork.',
    },
    label: b.label || 'Article',
    words: b.words || [900, 1600],
    neverName: b.neverName || [],   // paid course names / creators never named in public copy (scripts-no-course-credits)
    routes: b.routes || ['/', '/blog', '/associates', '/associates/matthew', '/associates/azi', '/book-a-call'],
  };
}

const postDir = (slug) => path.join(BLOG, slug);
export const slugOf = (title) => String(title || '').replace(/^[^:]{2,40}:\s*/, '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 8).join('-');

async function loadMeta(slug) {
  const m = await readJSON(path.join(postDir(slug), 'meta.json'));
  if (!m) throw new BeneficError(`No blog post "${slug}"`, 'benefic blog --list, or benefic blog <script-id> --prep');
  return m;
}
const saveMeta = (m) => writeJSON(path.join(postDir(m.slug), 'meta.json'), { ...m, updated: new Date().toISOString() });

/** Find the slug for a script id or a slug. */
export async function resolveSlug(x) {
  if (exists(path.join(postDir(x), 'meta.json'))) return x;
  for (const d of (await fsp.readdir(BLOG).catch(() => []))) { const m = await readJSON(path.join(BLOG, d, 'meta.json')); if (m?.script === x) return d; }
  return null;
}

/** The Benefic job that recorded this script (project.json "script".id), if any. */
async function jobFor(scriptId) {
  const P = path.join(ROOT, 'projects');
  for (const d of await fsp.readdir(P).catch(() => [])) {
    if (d.startsWith('_')) continue;
    const p = await readJSON(path.join(P, d, 'project.json'));
    if (p?.script?.id === scriptId) return d;
  }
  // a job made before the M34 link has no script id: fall back to a job named after the script's title (punctuation ignored)
  const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const t = norm((await (await import('./rubric.mjs')).getScript(scriptId))?.title);
  if (t) for (const d of await fsp.readdir(P).catch(() => [])) if (!d.startsWith('_') && norm(d) === t && exists(path.join(P, d, 'project.json'))) return d;
  return null;
}

/** What the reel really says: conform/words.json of the final cut (only if the job was exported). */
async function spokenTranscript(job) {
  const dir = path.join(ROOT, 'projects', job);
  const exp = (await fsp.readdir(path.join(dir, 'exports')).catch(() => [])).filter((f) => /\.mp4$/i.test(f) && !/social|phone/i.test(f));
  const w = await readJSON(path.join(dir, 'conform', 'words.json'));
  if (!w?.words?.length) return null;
  let text = '', last = 0;
  for (const x of w.words) { text += (x.start - last > 0.9 && text ? '\n' : ' ') + x.text; last = x.end; }
  return { exported: exp.length > 0, exports: exp, text: text.replace(/ +/g, ' ').trim(), seconds: w.words.at(-1).end };
}

async function pictures(job) {
  if (!job) return [];
  const dir = path.join(ROOT, 'projects', job), out = [];
  for (const [sub, kind] of [['gfx/stills', 'graphic'], ['plan/stills', 'storyboard']]) {
    for (const f of (await fsp.readdir(path.join(dir, sub)).catch(() => [])).filter((x) => /\.(png|jpe?g)$/i.test(x))) {
      const name = path.parse(f).name; if (out.some((o) => o.name === name)) continue;
      out.push({ name, kind, file: path.join(dir, sub, f) });
    }
  }
  // the export at 70 % through each graphic beat (the graphic stills above are their FIRST frame: often still empty)
  const tb = await readJSON(path.join(dir, 'plan', 'beatmap.timed.json'));
  const hasExport = (await fsp.readdir(path.join(dir, 'exports')).catch(() => [])).some((f) => /\.mp4$/i.test(f) && !/social|phone/i.test(f));
  if (hasExport) for (const b of (tb?.beats || []).filter((x) => /^B\d+$/.test(x.id) && x.end > x.start)) {
    const t = Math.round((b.start + 0.7 * (b.end - b.start)) * 10) / 10;
    out.push({ name: `frame@${t}`, kind: `export frame, graphic ${b.id} panel ("${String(b.said || '').slice(0, 70)}…"); frame@${t}full = with the speaker` });
  }
  const cover = (await fsp.readdir(path.join(dir, 'exports')).catch(() => [])).find((f) => /cover\.jpe?g$/i.test(f));
  if (cover) out.push({ name: 'cover', kind: 'reel cover', file: path.join(dir, 'exports', cover) });
  return out;
}

// ---------------------------------------------------------------- M54 prep
export async function prep(scriptId, { force = false } = {}) {
  const RB = await import('./rubric.mjs');
  const s = await RB.getScript(scriptId);
  if (!s) throw new BeneficError(`No RUBRIC script "${scriptId}"`, 'benefic script --list');
  const slug = (await resolveSlug(scriptId)) || slugOf(s.title);
  const dir = await ensureDir(postDir(slug));
  if (exists(path.join(dir, 'post.md')) && !force) log(`  ${slug}/post.md already exists: source.md refreshed, the draft left alone`);
  const job = await jobFor(scriptId);
  const tr = job ? await spokenTranscript(job) : null;
  const pics = await pictures(job);
  const hook = s.hooks.find((h) => h.id === s.hook);
  const L = [
    `# Source for the blog post "${slug}"`, '',
    `Script: ${s.id} (RUBRIC, version ${s.version.toUpperCase()}, stage ${s.status})`, `Title: ${s.title}`,
    `Job: ${job || 'none (not recorded yet)'}${tr ? ` · transcript of the final cut, ${tr.seconds.toFixed(1)} s${tr.exported ? `, exported (${tr.exports.join(', ')})` : ', NOT exported yet'}` : ''}`, '',
    '## Chosen hook', RB.spoken(hook?.text || ''), '',
    '## Other hooks', ...s.hooks.filter((h) => h.id !== s.hook).map((h) => `- ${RB.spoken(h.text)}`), '',
    '## Script body (cues kept: [SHOW] = what was on screen, [FOOTNOTE] = a source)', s.rawBody, '',
    ...(tr ? ['## What the reel actually says (final cut transcript: wins over the script where they differ)', tr.text, ''] : []),
    '## Caption', s.caption || '(none)', '',
    '## References (the only sources numbers may come from, plus public sources you link in the post)',
    ...(s.references.length ? s.references.map((r) => `- ${typeof r === 'string' ? r : [r.title, r.url, r.note].filter(Boolean).join(' · ')}`) : ['- (none listed)']), '',
    '## Pictures you can use in post.md as image:<name>',
    ...(pics.length ? pics.map((p) => `- ${p.name} (${p.kind})${p.file ? ' ' + path.relative(ROOT, p.file) : ''}`) : ['- none: the post will get a branded text card only']), '',
  ];
  await fsp.writeFile(path.join(dir, 'source.md'), L.join('\n'));
  const old = (await readJSON(path.join(dir, 'meta.json'))) || {};
  const meta = { slug, script: s.id, title: s.title, job, exported: !!tr?.exported, pictures: pics.map((p) => ({ name: p.name, kind: p.kind, file: p.file })),
    state: old.state && STATES.indexOf(old.state) > 0 ? old.state : 'prep', created: old.created || new Date().toISOString(), pr: old.pr || null };
  await saveMeta(meta);
  return { slug, dir, job, transcript: !!tr, exported: !!tr?.exported, pictures: pics.length };
}

// ---------------------------------------------------------------- post.md → blocks
function parseFront(md) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md);
  const front = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const k = /^([A-Za-z]+):\s*(.*)$/.exec(line); if (k) front[k[1]] = k[2].trim().replace(/^"(.*)"$/, '$1'); }
  return { front, body: m ? md.slice(m[0].length) : md };
}
export function inlines(t) {
  const out = []; const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g; let last = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > last) out.push(t.slice(last, m.index));
    out.push(m[1] != null ? { kind: 'strong', text: m[1] } : { kind: 'link', text: m[2], href: m[3] });
    last = re.lastIndex;
  }
  if (last < t.length) out.push(t.slice(last));
  return out.length ? out : [''];
}
export function parsePost(md) {
  const { front, body } = parseFront(md);
  const blocks = [];
  for (const chunk of body.split(/\r?\n\s*\r?\n/).map((c) => c.trim()).filter(Boolean)) {
    if (chunk.startsWith('<!--')) continue;
    let m;
    if ((m = /^(#{2,3})\s+(.+)$/.exec(chunk)) && !chunk.includes('\n')) { blocks.push({ kind: 'heading', level: m[1].length, text: m[2].trim() }); continue; }
    if ((m = /^!\[([^\]]*)\]\(video:reel\)$/.exec(chunk))) { blocks.push({ kind: 'video', caption: m[1] }); continue; }   // the reel itself (benefic blog <slug> --video)
    if ((m = /^!\[([^\]]*)\]\(image:([\w.@-]+)(?:\s+"([^"]*)")?\)$/.exec(chunk))) { blocks.push({ kind: 'image', ref: m[2], alt: m[1], caption: m[3] || '' }); continue; }
    const lines = chunk.split(/\r?\n/);
    if (lines.every((l) => /^\s*[-*]\s+/.test(l) || /^\s{2,}\S/.test(l))) {
      const items = []; for (const l of lines) { if (/^\s*[-*]\s+/.test(l)) items.push(l.replace(/^\s*[-*]\s+/, '')); else items[items.length - 1] += ' ' + l.trim(); }
      blocks.push({ kind: 'list', items: items.map(inlines) }); continue;
    }
    blocks.push({ kind: 'paragraph', content: inlines(lines.map((l) => l.trim()).join(' ')) });
  }
  return { front, blocks };
}
const plain = (c) => c.map((x) => (typeof x === 'string' ? x : x.text)).join('');
const blockText = (b) => (b.kind === 'paragraph' ? plain(b.content) : b.kind === 'list' ? b.items.map(plain).join(' ') : b.kind === 'heading' ? b.text : b.kind === 'video' ? b.caption : b.alt + ' ' + b.caption);
const linksOf = (blocks) => blocks.flatMap((b) => (b.kind === 'paragraph' ? b.content : b.kind === 'list' ? b.items.flat() : [])).filter((x) => typeof x !== 'string' && x.kind === 'link');

// ---------------------------------------------------------------- M60 (local half): on-page + source checks
const NUM = /(?:£|\$|€)?\d[\d,]*(?:\.\d+)?\s?(?:%|percent|x\b|k\b|m\b)?/gi;
const normNum = (s) => s.toLowerCase().replace(/[£$€,\s]/g, '').replace('percent', '%');
const SMALL = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '0']);
export async function checkPost(slug, { md = null, source = null } = {}) {
  const cfg = await blogConfig(), dir = postDir(slug);
  md = md ?? await fsp.readFile(path.join(dir, 'post.md'), 'utf8').catch(() => null);
  if (md == null) throw new BeneficError(`${slug} has no post.md yet`, 'Write it with the blog skill (.claude/skills/blog).');
  source = source ?? await fsp.readFile(path.join(dir, 'source.md'), 'utf8').catch(() => '');
  const { front, blocks } = parsePost(md);
  const R = []; const fail = (id, msg) => R.push({ level: 'FAIL', id, msg }); const warn = (id, msg) => R.push({ level: 'WARN', id, msg });
  for (const k of ['title', 'articleTitle', 'excerpt', 'metaDescription', 'keyword', 'cover']) if (!front[k]) fail('front', `front matter "${k}" is missing`);
  const title = front.title || '', meta = front.metaDescription || '', kw = (front.keyword || '').toLowerCase();
  if (title.length > 60) fail('title', `title is ${title.length} chars (≤ 60 so Google shows it whole)`);
  if (meta && (meta.length < 120 || meta.length > 160)) warn('meta', `meta description is ${meta.length} chars (aim 120–155)`);
  const prose = blocks.filter((b) => b.kind !== 'image' && b.kind !== 'video').map(blockText).join(' ');
  const words = prose.split(/\s+/).filter(Boolean).length;
  if (words < cfg.words[0] || words > cfg.words[1]) warn('length', `${words} words (aim ${cfg.words[0]}–${cfg.words[1]})`);
  if (kw) {
    if (!title.toLowerCase().includes(kw) && !(front.articleTitle || '').toLowerCase().includes(kw)) warn('keyword', `"${kw}" is not in the title or the article title`);
    if (!prose.split(/\s+/).slice(0, 100).join(' ').toLowerCase().includes(kw)) warn('keyword', `"${kw}" is not in the first 100 words`);
    if (!blocks.some((b) => b.kind === 'heading' && b.level === 2 && b.text.toLowerCase().includes(kw.split(' ')[0]))) warn('keyword', `no H2 mentions "${kw.split(' ')[0]}"`);
    if (front.keywordData !== 'measured') warn('keyword', `target "${kw}" has no search data yet (OpenSEO / DataForSEO not connected): a judgement call`);
  }
  if (!blocks.some((b) => b.kind === 'heading' && b.level === 2)) fail('structure', 'no H2 sections');
  if (blocks.some((b) => b.kind === 'heading' && b.level === 1)) fail('structure', 'an H1 in the body (the page makes the H1 from articleTitle)');
  // links
  const links = linksOf(blocks), internal = links.filter((l) => l.href.startsWith('/') || /remoraassociates\.com/.test(l.href));
  if (internal.length < 2) fail('links', `${internal.length} internal link(s) (need ≥ 2: a service page, another post, book a call)`);
  const posts = (await fsp.readdir(BLOG).catch(() => [])).map((d) => `/blog/${d}`);
  for (const l of internal) { const p = l.href.replace(/^https?:\/\/(www\.)?remoraassociates\.com/, '').replace(/[#?].*$/, '').replace(/\/$/, '') || '/'; if (!cfg.routes.includes(p) && !posts.includes(p) && !p.startsWith('/blog/ecommerce-email-templates')) fail('links', `internal link ${l.href} is not a page on the site`); }
  for (const l of links) if (!/^(https:\/\/|\/)/.test(l.href)) fail('links', `link "${l.text}" → ${l.href} is not https or a site path`);
  // images
  const meta0 = await readJSON(path.join(dir, 'meta.json')) || {};
  const names = new Set((meta0.pictures || []).map((p) => p.name));
  for (const b of blocks.filter((x) => x.kind === 'image')) {
    if (!b.alt || b.alt.length < 8) fail('images', `image:${b.ref} needs real alt text`);
    if (!names.has(b.ref) && !/^frame@\d/.test(b.ref)) fail('images', `image:${b.ref} is not one of this post's pictures (source.md lists them)`);
  }
  if (front.cover && !names.has(front.cover) && front.cover !== 'text' && !/^frame@\d/.test(front.cover)) fail('images', `cover "${front.cover}" is not one of this post's pictures`);
  // sources: no placeholder left, and every number either comes from source.md or sits in a block with a link (its source)
  if (/NEEDS A SOURCE/i.test(md)) fail('sources', `"NEEDS A SOURCE" is still in the post (${(md.match(/NEEDS A SOURCE/gi) || []).length}×)`);
  const srcNums = new Set((source.match(NUM) || []).map(normNum));
  for (const b of blocks) {
    if (b.kind === 'image' || b.kind === 'video') continue;
    const t = blockText(b), cited = (b.kind === 'paragraph' ? b.content : b.kind === 'list' ? b.items.flat() : []).some((x) => typeof x !== 'string' && x.kind === 'link' && !x.href.startsWith('/'));
    for (const n of (t.match(NUM) || []).map((x) => x.trim())) {
      const k = normNum(n); if (SMALL.has(k) || /^(19|20)\d\d$/.test(k)) continue;
      if (!srcNums.has(k) && !cited) fail('sources', `"${n}" (in "${t.slice(0, 60)}…") is not in the script/transcript/references and the paragraph cites no source`);
    }
  }
  for (const name of cfg.neverName) if (new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(md)) fail('names', `"${name}" is named (paid course/creator: never in public copy)`);
  const us = /\b(color|behavior|optimize|organization|analyze|favorite|center)\b/i.exec(prose), uk = /\b(colour|behaviour|optimise|organisation|analyse|favourite|centre)\b/i.exec(prose);
  if (cfg.spelling === 'en-GB' && us) warn('spelling', `US spelling "${us[0]}" (blog is ${cfg.spelling})`);
  if (cfg.spelling === 'en-US' && uk) warn('spelling', `UK spelling "${uk[0]}" (blog is ${cfg.spelling})`);
  if (/[\u2014]/.test(prose)) warn('style', `${(prose.match(/\u2014/g) || []).length} em dash(es): Matthew's written voice avoids them`);
  return { slug, words, ok: !R.some((r) => r.level === 'FAIL'), results: R, front, blocks };
}

// ---------------------------------------------------------------- M54 build: post.json + preview
export async function build(slug) {
  const cfg = await blogConfig(), dir = postDir(slug), meta = await loadMeta(slug);
  const chk = await checkPost(slug);
  const { front, blocks } = chk;
  const img = (ref) => `/images/blog/${slug}/${ref.replace(/[^\w-]/g, '_')}.jpg`;
  const post = {
    slug, label: cfg.label, title: front.title, articleTitle: front.articleTitle, excerpt: front.excerpt, metaDescription: front.metaDescription,
    authorName: cfg.author.name, authorRole: cfg.author.role, authorBio: cfg.author.bio,
    image: { src: `/images/blog/${slug}/hero.jpg`, thumbnail: `/images/blog/${slug}/card.jpg`, alt: front.coverAlt || front.articleTitle },
    body: blocks.map((b) => (b.kind === 'image' ? { kind: 'image', src: img(b.ref), alt: b.alt, caption: b.caption }
      : b.kind === 'video' ? { kind: 'video', src: `/videos/blog/${slug}/reel.mp4`, poster: `/videos/blog/${slug}/poster.jpg`, caption: b.caption, width: 720, height: 1280 } : b)),
  };
  await writeJSON(path.join(dir, 'post.json'), post);
  await fsp.writeFile(path.join(dir, 'preview.html'), previewHtml(post, chk));
  await fsp.writeFile(path.join(dir, 'check.md'), checkMd(chk));
  meta.keyword = front.keyword; meta.cover = front.cover; meta.words = chk.words; meta.check = { ok: chk.ok, fails: chk.results.filter((r) => r.level === 'FAIL').length, warns: chk.results.filter((r) => r.level === 'WARN').length };
  meta.bodyImages = [...new Set(blocks.filter((b) => b.kind === 'image').map((b) => b.ref))];   // the cover can also sit in the body: it then needs its own body file
  meta.images = [...new Set([front.cover, ...meta.bodyImages].filter(Boolean))];
  if (meta.state === 'prep') meta.state = 'drafted';
  await saveMeta(meta);
  return { slug, post, check: chk };
}
const checkMd = (c) => [`# Checks: ${c.slug} (${c.words} words) — ${c.ok ? 'PASS' : 'FAIL'}`, '', ...(c.results.length ? c.results.map((r) => `- **${r.level}** [${r.id}] ${r.msg}`) : ['- nothing flagged']), ''].join('\n');

const escH = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function previewHtml(post, chk) {
  const inl = (c) => c.map((x) => (typeof x === 'string' ? escH(x) : x.kind === 'strong' ? `<strong>${escH(x.text)}</strong>` : `<a href="${escH(x.href)}">${escH(x.text)}</a>`)).join('');
  const local = (src) => src.replace(`/images/blog/${post.slug}/`, 'images/');
  const body = post.body.map((b, i) => {
    const a = ` data-block="${i + 1}"`;
    if (b.kind === 'paragraph') return `<p${a}>${inl(b.content)}</p>`;
    if (b.kind === 'heading') return `<h${b.level}${a}>${escH(b.text)}</h${b.level}>`;
    if (b.kind === 'list') return `<ul${a}>${b.items.map((it) => `<li>${inl(it)}</li>`).join('')}</ul>`;
    if (b.kind === 'video') return `<figure${a}><video src="video/reel.mp4" poster="video/poster.jpg" controls playsinline preload="none" style="display:block;margin:0 auto;width:100%;max-width:360px;border-radius:8px;background:#000"></video><figcaption>${escH(b.caption)}</figcaption></figure>`;
    return `<figure${a}><img src="${escH(local(b.src))}" alt="${escH(b.alt)}"><figcaption>${escH(b.caption)}</figcaption></figure>`;
  }).join('\n');
  // The site's look (src/styles.css: oklch tokens, Manrope headings, DM Sans body; blog.$slug.tsx layout)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escH(post.title)} (preview)</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500&family=Manrope:wght@600;700;800&display=swap">
<style>
:root{--bg:oklch(0.14 0.02 320);--fg:oklch(0.96 0.01 320);--muted:oklch(0.72 0.03 320);--glow:oklch(0.68 0.17 320);--card:oklch(0.18 0.03 320);--border:oklch(1 0 0 / 9%)}
body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.7 "DM Sans",system-ui,sans-serif}
.intro{text-align:center;padding:72px 20px 40px;background:radial-gradient(60% 50% at 50% 0%,color-mix(in oklab,var(--glow) 35%,transparent),transparent 70%)}
.eyebrow{color:var(--glow);font-size:12px;letter-spacing:.3em;text-transform:uppercase}
h1,h2,h3{font-family:Manrope,system-ui,sans-serif;letter-spacing:-.02em;text-wrap:balance}
h1{font-size:clamp(30px,5vw,52px);line-height:1.1;max-width:900px;margin:16px auto}
.by{color:var(--muted)}
article{max-width:768px;margin:0 auto;padding:0 20px 96px;color:var(--muted)}
article p,article ul,article figure{margin:0 0 24px}
h2{color:var(--fg);font-size:30px;line-height:1.25;padding-top:24px;margin:0 0 16px}
h3{color:var(--fg);font-size:23px;padding-top:12px;margin:0 0 12px}
strong{color:var(--fg);font-weight:600} a{color:var(--glow)} li{margin-bottom:12px} li::marker{color:var(--glow)}
figure img{width:100%;height:auto;border-radius:10px} figcaption{text-align:center;font-size:14px;margin-top:10px}
.author{border-top:1px solid var(--border);margin-top:56px;padding-top:32px}
.card{max-width:380px;margin:0 auto 48px;border:1px solid var(--border);border-radius:16px;overflow:hidden;background:var(--card)}
.card img{width:100%;aspect-ratio:1200/630;object-fit:cover;display:block}.card div{padding:20px}.card b{font:700 19px/1.3 Manrope,sans-serif;color:var(--fg)}
.card p{color:var(--muted);margin:10px 0 0;font-size:15px}
.chk{max-width:768px;margin:0 auto 32px;padding:12px 18px;border-radius:10px;font-size:14px;background:${chk.ok ? 'oklch(0.3 0.06 150)' : 'oklch(0.3 0.08 30)'}}
[data-block].hl{outline:2px dashed var(--glow);outline-offset:6px}
</style></head><body>
<div class="intro"><div class="eyebrow">${escH(post.label)}</div><h1>${escH(post.articleTitle)}</h1><div class="by">By ${escH(post.authorName)}, ${escH(post.authorRole)}</div></div>
<div class="chk">${chk.ok ? 'Checks pass' : 'Checks FAIL'} · ${chk.words} words · ${chk.results.length} flag(s)${chk.results.length ? ': ' + chk.results.map((r) => escH(`${r.level} ${r.msg}`)).join(' · ') : ''}</div>
<div class="card"><img src="images/card.jpg" alt="${escH(post.image.alt)}" onerror="this.remove()"><div><b>${escH(post.title)}</b><p>${escH(post.excerpt)}</p></div></div>
<article>
${body}
<section class="author"><h2>About the author</h2><p>${escH(post.authorBio)}</p></section>
</article>
<script>addEventListener('message',e=>{if(e.data&&e.data.hl!=null){document.querySelectorAll('.hl').forEach(x=>x.classList.remove('hl'));const el=document.querySelector('[data-block="'+e.data.hl+'"]');if(el){el.classList.add('hl');el.scrollIntoView({block:'center',behavior:'smooth'})}}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-block]');if(b&&parent!==window){e.preventDefault();parent.postMessage({block:+b.dataset.block,text:b.textContent.slice(0,80)},'*')}});</script>
</body></html>`;
}

// ---------------------------------------------------------------- M56 images
const BG = '0x1d1420';   // ≈ the site's --card oklch(0.18 0.03 320)
async function frameAt(job, t, out, full = false) {
  const ex = path.join(ROOT, 'projects', job, 'exports');
  const f = (await fsp.readdir(ex).catch(() => [])).find((x) => /\.mp4$/i.test(x) && !/social|phone/i.test(x));
  if (!f) throw new BeneficError(`frame@${t}: ${job} has no export`, 'Use a graphic still instead');
  // default = the graphic panel only (top 46 % of the reel: above the caption line and the speaker); frame@<t>full = the whole frame
  await runOk(FFMPEG, ['-y', '-v', 'error', '-ss', String(t), '-i', path.join(ex, f), ...(full ? [] : ['-vf', 'crop=iw:trunc(ih*0.46/2)*2:0:0']), '-frames:v', '1', '-q:v', '2', out], 'frame');
  return out;
}
async function fitOn(src, out, W, H, q) {
  // the reel picture is portrait: centre it on the brand background, with a soft blurred copy behind for depth
  const vf = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=30:2,eq=brightness=-0.25[bg];` +
    `[0:v]scale=${W}:${H - 40}:force_original_aspect_ratio=decrease[fg];color=c=${BG}:s=${W}x${H}[c];[c][bg]blend=all_mode=normal:all_opacity=0.55[b2];[b2][fg]overlay=(W-w)/2:(H-h)/2,format=yuvj420p`;
  await runOk(FFMPEG, ['-y', '-v', 'error', '-i', src, '-filter_complex', vf, '-frames:v', '1', '-q:v', String(q), out], 'image');
}
async function textCard(title, out, W, H) {
  // the site's look: Manrope bold title, a short glow bar under it, a small REMORA ASSOCIATES eyebrow
  const t = title.replace(/['\\%]/g, '').replace(/:/g, '\\:').slice(0, 80);
  const lines = []; let cur = '';
  for (const w of t.split(/\s+/)) { if ((cur + ' ' + w).trim().length > 24) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) lines.push(cur.trim());
  const ff = (f) => f.replace(/\\/g, '/').replace(/:/, '\\:');
  // Manrope-Variable.ttf draws at its thinnest weight in ffmpeg (no axis control), so a bold system face stands in
  const font = ff(['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf'].find((f) => exists(f)));
  const fs0 = Math.round(H / 10), lh = Math.round(fs0 * 1.22), top = Math.round(H / 2 - (lines.length * lh) / 2);
  const dt = [`drawtext=fontfile='${font}':text='REMORA ASSOCIATES':fontcolor=0xC77DDB:fontsize=${Math.round(H / 34)}:x=(w-text_w)/2:y=${top - Math.round(H / 9)}`,
    ...lines.map((l, i) => `drawtext=fontfile='${font}':text='${l}':fontcolor=0xF3ECF5:fontsize=${fs0}:x=(w-text_w)/2:y=${top + i * lh}`),
    `drawbox=x=(iw-${Math.round(W / 14)})/2:y=${top + lines.length * lh + Math.round(H / 30)}:w=${Math.round(W / 14)}:h=${Math.max(4, Math.round(H / 120))}:color=0xC77DDB:t=fill`].join(',');
  await runOk(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=${BG}:s=${W}x${H}`, '-vf', `${dt},format=yuvj420p`, '-frames:v', '1', '-q:v', '3', out], 'card');
}
async function underKB(file, kb, redo) {
  for (let q = 3; q <= 12 && fs.statSync(file).size > kb * 1024; q += 2) await redo(q);
  return Math.round(fs.statSync(file).size / 1024);
}
export async function images(slug) {
  const meta = await loadMeta(slug), dir = postDir(slug), I = await ensureDir(path.join(dir, 'images'));
  const pic = (ref) => meta.pictures.find((p) => p.name === ref);
  const srcOf = async (ref) => {
    const m = /^frame@([\d.]+)(full)?$/.exec(ref); if (m) return frameAt(meta.job, Number(m[1]), path.join(I, `_src-${ref.replace(/[^\w]/g, '_')}.jpg`), !!m[2]);
    const p = pic(ref); if (!p) throw new BeneficError(`No picture "${ref}" for ${slug}`, 'source.md lists the pictures'); return p.file;
  };
  const made = [];
  const cov = meta.cover && meta.cover !== 'text' ? await srcOf(meta.cover) : null;
  const card = path.join(I, 'card.jpg'), hero = path.join(I, 'hero.jpg');
  if (cov) { await fitOn(cov, card, 1200, 630, 3); made.push({ f: 'card.jpg', kb: await underKB(card, 200, (q) => fitOn(cov, card, 1200, 630, q)) }); await fitOn(cov, hero, 1600, 900, 3); made.push({ f: 'hero.jpg', kb: await underKB(hero, 400, (q) => fitOn(cov, hero, 1600, 900, q)) }); }
  else { const tt = (await readJSON(path.join(dir, 'post.json')))?.title || meta.title.replace(/^[^:]{2,40}:\s*/, ''); await textCard(tt, card, 1200, 630); await textCard(tt, hero, 1600, 900); made.push({ f: 'card.jpg', kb: Math.round(fs.statSync(card).size / 1024) }, { f: 'hero.jpg', kb: Math.round(fs.statSync(hero).size / 1024) }); }
  for (const ref of bodyRefs(meta)) {
    const src = await srcOf(ref), out = path.join(I, `${ref.replace(/[^\w-]/g, '_')}.jpg`);
    await fitOn(src, out, 1200, 900, 3); made.push({ f: path.basename(out), kb: await underKB(out, 300, (q) => fitOn(src, out, 1200, 900, q)) });
  }
  for (const f of await fsp.readdir(I)) if (f.startsWith('_src-')) await fsp.rm(path.join(I, f));
  meta.imagesMade = made; await saveMeta(meta);
  return { slug, made };
}

// ---------------------------------------------------------------- M55 notes (the Studio Blog page writes them)
export async function loadNotes(slug) { return (await readJSON(path.join(postDir(slug), 'notes.json'))) || { next: 1, notes: [] }; }
export async function addNote(slug, { text, block = null, quote = '' }) {
  if (!String(text || '').trim()) throw new BeneficError('Empty note', 'Type what should change');
  const n = await loadNotes(slug); const note = { id: n.next++, text: String(text).trim(), block, quote: String(quote || '').slice(0, 120), at: new Date().toISOString(), done: false };
  n.notes.push(note); await writeJSON(path.join(postDir(slug), 'notes.json'), n); return note;
}
export async function doneNote(slug, id, reply = '') {
  const n = await loadNotes(slug); const x = n.notes.find((y) => y.id === Number(id)); if (!x) throw new BeneficError(`No note ${id} on ${slug}`, `benefic blog ${slug} --notes`);
  x.done = true; x.doneAt = new Date().toISOString(); if (reply) x.reply = reply; await writeJSON(path.join(postDir(slug), 'notes.json'), n); return x;
}
export async function setState(slug, state) {
  if (!STATES.includes(state)) throw new BeneficError(`Unknown blog state ${state}`, STATES.join(', '));
  const m = await loadMeta(slug); m.state = state; m.stamps = { ...(m.stamps || {}), [state]: new Date().toISOString() }; await saveMeta(m); return m;
}

export async function list() {
  const out = [];
  for (const d of (await fsp.readdir(BLOG).catch(() => [])).sort()) {
    const m = await readJSON(path.join(BLOG, d, 'meta.json')); if (!m) continue;
    const n = await loadNotes(d);
    out.push({ ...m, hasPost: exists(path.join(BLOG, d, 'post.md')), hasPreview: exists(path.join(BLOG, d, 'preview.html')), openNotes: n.notes.filter((x) => !x.done).length });
  }
  return out;
}

// ---------------------------------------------------------------- M57 draft pull request
const git = (cwd, args, what) => runOk('git', ['-C', cwd, ...args], what || `git ${args[0]}`);
const tsLiteral = (post) => JSON.stringify(post, null, 2).split('\n').map((l, i) => (i ? '  ' + l : l)).join('\n');
/** Take a post out of the site's posts.ts (and its images folder). Used to update a live post (remove, then sitePatch) or unpublish one. */
export async function siteRemove(siteDir, slug) {
  const P = path.join(siteDir, 'src', 'data', 'posts.ts');
  const raw = await fsp.readFile(P, 'utf8'), eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const hit = lines.findIndex((l) => new RegExp(`^\\s*"?slug"?: ?"${slug}"`).test(l));
  if (hit < 0) throw new BeneficError(`${slug} is not in posts.ts`, 'Nothing to remove');
  let a = hit; while (a > 0 && lines[a] !== '  {') a--;
  let b = hit; while (b < lines.length && lines[b] !== '  },') b++;
  if (lines[a] !== '  {' || lines[b] !== '  },') throw new BeneficError(`Could not find where ${slug} starts and ends in posts.ts`, 'Remove it by hand');
  lines.splice(a, b - a + 1);
  await fsp.writeFile(P, lines.join('\n').replace(/\n/g, eol));
  await fsp.rm(path.join(siteDir, 'public', 'images', 'blog', slug), { recursive: true, force: true });
}

export async function sitePatch(siteDir, post) {
  // 1. the post, newest first; 2. once: an optional label so our own posts don't say "Guest post";
  // 3. once: the site's test no longer pins the post count to 1 (and checks slugs are unique)
  const P = path.join(siteDir, 'src', 'data', 'posts.ts');
  const raw = await fsp.readFile(P, 'utf8'), eol = raw.includes('\r\n') ? '\r\n' : '\n';   // a Windows checkout has CRLF
  let ts = raw.replace(/\r\n/g, '\n');
  if (new RegExp(`slug: ?"${post.slug}"|"slug": "${post.slug}"`).test(ts)) throw new BeneficError(`${post.slug} is already in posts.ts`, 'Pick another slug or update the existing post by hand');
  if (!/label\?: string;/.test(ts)) ts = ts.replace(/export interface BlogPost \{\n  slug: string;/, 'export interface BlogPost {\n  slug: string;\n  /** Eyebrow above the article title; defaults to "Guest post". */\n  label?: string;');
  const anchor = 'export const posts: BlogPost[] = [\n';
  if (!ts.includes(anchor)) throw new BeneficError('posts.ts changed shape (no "export const posts: BlogPost[] = [")', 'Add the post by hand from blog/<slug>/post.json');
  ts = ts.replace(anchor, `${anchor}  ${tsLiteral(post)},\n`);
  await fsp.writeFile(P, ts.replace(/\n/g, eol));
  const R = path.join(siteDir, 'src', 'routes', 'blog.$slug.tsx');
  let r = await fsp.readFile(R, 'utf8');
  if (r.includes('eyebrow="Guest post"')) { r = r.replace('eyebrow="Guest post"', 'eyebrow={post.label ?? "Guest post"}'); await fsp.writeFile(R, r); }
  const T = path.join(siteDir, 'src', 'data', 'posts.test.ts');
  let t = await fsp.readFile(T, 'utf8');
  if (t.includes('expect(posts).toHaveLength(1);')) {
    const e2 = t.includes('\r\n') ? '\r\n' : '\n';
    t = t.replace('expect(posts).toHaveLength(1);', `expect(posts.length).toBeGreaterThanOrEqual(1);${e2}    expect(new Set(posts.map((post) => post.slug)).size).toBe(posts.length);`);
    await fsp.writeFile(T, t);
  }
}
const bodyRefs = (meta) => meta.bodyImages || (meta.images || []).filter((r) => r !== meta.cover);

export async function openPr(slugs, { dry = false, check = true } = {}) {
  // one PR can carry several posts: separate PRs would all insert at the same line of posts.ts and conflict
  slugs = [].concat(slugs);
  const cfg = await blogConfig(), items = [];
  for (const slug of slugs) {
    const meta = await loadMeta(slug), dir = postDir(slug), post = await readJSON(path.join(dir, 'post.json'));
    if (!post) throw new BeneficError(`${slug} is not built`, `benefic blog ${slug} --build`);
    if (!meta.check?.ok) throw new BeneficError(`${slug} has failing checks`, `benefic blog ${slug} --check`);
    for (const f of ['card.jpg', 'hero.jpg', ...bodyRefs(meta).map((r) => `${r.replace(/[^\w-]/g, '_')}.jpg`)])
      if (!exists(path.join(dir, 'images', f))) throw new BeneficError(`${slug}: images/${f} is missing`, `benefic blog ${slug} --images`);
    items.push({ slug, meta, dir, post });
  }
  const S = cfg.site;
  if (!exists(path.join(S, '.git'))) await runOk('git', ['clone', '-q', `https://github.com/${cfg.repo}.git`, S], 'clone the site');
  await git(S, ['fetch', '-q', 'origin', cfg.base]);
  const branch = items.length === 1 ? `blog/${items[0].slug}` : `blog/${new Date().toISOString().slice(0, 10)}-${items.length}-posts`;
  await git(S, ['checkout', '-q', '-B', branch, `origin/${cfg.base}`]);
  for (const it of [...items].reverse()) {   // reversed so the first slug given ends up first (newest) in the list
    await sitePatch(S, it.post);
    const pub = await ensureDir(path.join(S, 'public', 'images', 'blog', it.slug));
    for (const f of await fsp.readdir(path.join(it.dir, 'images'))) if (/\.jpg$/.test(f)) await fsp.copyFile(path.join(it.dir, 'images', f), path.join(pub, f));
    if (it.post.body.some((b) => b.kind === 'video')) await copyVideo(S, it.slug);
  }
  let tests = 'skipped';
  if (check) {
    if (!exists(path.join(S, 'node_modules'))) await runOk('cmd.exe', ['/c', 'npm', 'install', '--no-audit', '--no-fund', '--loglevel=error'], 'npm install (site)', { cwd: S });
    const t = await run('cmd.exe', ['/c', 'npx', 'vitest', 'run', 'src/data'], { cwd: S });
    const b = await run('cmd.exe', ['/c', 'npx', 'vite', 'build'], { cwd: S });
    tests = `vitest ${t.code === 0 ? 'pass' : 'FAIL'} · build ${b.code === 0 ? 'pass' : 'FAIL'}`;
    if (t.code !== 0 || b.code !== 0) { await fsp.writeFile(path.join(items[0].dir, 'pr-check.log'), `${t.stdout}\n${t.stderr}\n----\n${b.stdout}\n${b.stderr}`); throw new BeneficError(`Site checks failed (${tests}); nothing pushed`, `See blog/${items[0].slug}/pr-check.log; the branch ${branch} is only local`); }
  }
  await git(S, ['add', 'src/data/posts.ts', 'src/data/posts.test.ts', 'src/routes/blog.$slug.tsx', ...items.map((it) => `public/images/blog/${it.slug}`)]);
  const title = items.length === 1 ? `Blog: ${items[0].post.title}` : `Blog: ${items.length} posts (${items.map((it) => it.post.title).join(' · ')})`.slice(0, 240);
  await git(S, ['-c', 'user.name=Benefic', '-c', 'user.email=benefic@localhost', 'commit', '-q', '-m', `${title}\n\nDraft post(s) from Benefic (scripts ${items.map((it) => it.meta.script).join(', ')}). Not published until this PR is merged.`]);
  if (dry) return { slugs, branch, tests, dry: true };
  await git(S, ['push', '-q', '-u', 'origin', branch, '--force-with-lease']);
  const body = [`Draft blog post${items.length > 1 ? 's' : ''} from Benefic. **Merging this PR publishes ${items.length > 1 ? 'them' : 'it'}** (Lovable syncs \`${cfg.base}\`).`, '',
    ...items.map((it) => `- **${it.post.articleTitle}** (\`/blog/${it.slug}\`): script \`${it.meta.script}\`${it.meta.job ? `, reel job \`${it.meta.job}\`` : ''}; ${it.meta.words} words; target search "${it.meta.keyword}" (no search data yet: OpenSEO not connected)`),
    '', `Site checks on this branch: ${tests}.`, '', 'Before merging:', '- [ ] Read each post in the Lovable preview at phone and desktop width', '- [ ] Every number has its source', '- [ ] The cards look right on /blog', '- [ ] Byline and bio are right (taken from the site\'s own team bio)',
    '', 'Site changes carried by the first blog PR: an optional `label` on `BlogPost` (own posts say "Article", the guest post keeps "Guest post"), and the posts test now checks slugs are unique instead of expecting exactly one post. Pictures are plain files in `public/images/blog/<slug>/` (Lovable `*.asset.json` files can only be made inside Lovable).', '', '🤖 Generated with [Claude Code](https://claude.com/claude-code)'].join('\n');
  const bf = path.join(items[0].dir, 'pr-body.md'); await fsp.writeFile(bf, body);
  const r = await run('gh', ['pr', 'create', '--draft', '--repo', cfg.repo, '--base', cfg.base, '--head', branch, '--title', title, '--body-file', bf]);
  if (r.code !== 0) throw new BeneficError(`gh pr create failed: ${r.stderr.trim()}`, 'The branch is pushed; open the PR on GitHub by hand');
  const pr = r.stdout.trim().split('\n').pop();
  for (const it of items) { it.meta.pr = pr; it.meta.state = 'pr'; it.meta.stamps = { ...(it.meta.stamps || {}), pr: new Date().toISOString() }; await saveMeta(it.meta); }
  return { slugs, branch, tests, pr };
}

/**
 * The reel as a web video for the post (Matthew 2026-12-16): 720x1280 H.264, at most ~10 MB, moov at the front so it
 * starts at once, plus a poster. The site plays it with preload="none", so a page downloads nothing until someone
 * presses play. Source = the job's export (camera-original quality), never the 540p proxy.
 */
export async function video(slug) {
  const meta = await loadMeta(slug), dir = postDir(slug);
  if (!meta.job) throw new BeneficError(`${slug} has no job, so there's no reel to add`, 'Only posts from an exported reel can carry the video');
  const ex = path.join(ROOT, 'projects', meta.job, 'exports');
  const src = (await fsp.readdir(ex)).filter((f) => /-shorts\.mp4$/i.test(f)).map((f) => path.join(ex, f))[0];
  if (!src) throw new BeneficError(`No export in projects/${meta.job}/exports`, `benefic export ${meta.job}`);
  const V = await ensureDir(path.join(dir, 'video')), out = path.join(V, 'reel.mp4'), poster = path.join(V, 'poster.jpg');
  const enc = (crf) => runOk(FFMPEG, ['-y', '-v', 'error', '-i', src, '-vf', 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,fps=30',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart', out], 'web video');
  let crf = 26; await enc(crf);
  while (fs.statSync(out).size > 10 * 1024 * 1024 && crf < 34) { crf += 2; await enc(crf); }
  const cover = path.join(ex, path.basename(src).replace(/\.mp4$/i, '-cover.jpg'));
  const pv = 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2';
  if (exists(cover)) await runOk(FFMPEG, ['-y', '-v', 'error', '-i', cover, '-vf', pv, '-q:v', '4', poster], 'poster');
  else await runOk(FFMPEG, ['-y', '-v', 'error', '-ss', '1', '-i', out, '-frames:v', '1', '-q:v', '4', poster], 'poster');
  const mb = +(fs.statSync(out).size / 1048576).toFixed(1), kb = Math.round(fs.statSync(poster).size / 1024);
  meta.video = { mb, crf, posterKb: kb, from: path.relative(ROOT, src) }; await saveMeta(meta);
  return { slug, mb, crf, posterKb: kb };
}

/** Copy a post's web video + poster into the site checkout (public/videos/blog/<slug>/). */
export async function copyVideo(siteDir, slug) {
  const V = path.join(postDir(slug), 'video');
  if (!exists(path.join(V, 'reel.mp4'))) throw new BeneficError(`${slug}: video/reel.mp4 is missing`, `benefic blog ${slug} --video`);
  const pub = await ensureDir(path.join(siteDir, 'public', 'videos', 'blog', slug));
  for (const f of ['reel.mp4', 'poster.jpg']) if (exists(path.join(V, f))) await fsp.copyFile(path.join(V, f), path.join(pub, f));
}
