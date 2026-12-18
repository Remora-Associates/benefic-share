// B13 (2026-12-12): the post kit. Every -social.mp4 gets <name>-post.md beside it (exports/<job>-<preset>-post.md) and a
// suggested cover frame <name>-cover.jpg: a caption draft per platform, the cover suggestion, and the posting checklist.
// The checklist text lives in docs/POST-KIT.md (method brain rules with their tags; the public release swaps that file),
// never in this file; without it a short neutral list is used. Nothing is posted or scheduled: a person posts.
//   postKit(socialFile, { job })  → { file, cover, coverAt, caption: 'script' | 'transcript' | 'none' }
import fs from 'node:fs';
import path from 'node:path';
import { FFMPEG, ROOT, readJSON, writeFileAtomic, run } from './util.mjs';
import { projectDir } from './project.mjs';

const CTA_WORDS = /\b(comment|follow|dm|link|save|share|download|subscribe|grab|get the|free)\b/i;
const FALLBACK = ['- [ ] Caption line 1 = the spoken hook', '- [ ] CTA and hashtags per platform', '- [ ] Cover frame picked', '- [ ] Uploaded natively'];

export function postPaths(social) {
  const base = social.replace(/-social\.mp4$/i, '').replace(/\.mp4$/i, '');
  return { md: `${base}-post.md`, cover: `${base}-cover.jpg` };
}

/** The job a file in projects/<job>/exports/ belongs to (null otherwise). */
export function jobOf(file) {
  const d = path.dirname(path.resolve(file));
  return path.basename(d) === 'exports' ? path.basename(path.dirname(d)) : null;
}

/** Sentences of the cut's words. */
function sentences(words) {
  const out = []; let cur = [];
  for (const w of words) { cur.push(w); if (/[.?!]["')]*$/.test(String(w.text))) { out.push(cur); cur = []; } }
  if (cur.length) out.push(cur);
  return out.map((s) => ({ text: s.map((w) => w.text).join(' ').trim(), t: +s[0].start }));
}

/** When to grab the cover: the hook's title text fully on (frame 1 block), else the first text graphic, else 0.5 s. */
export function coverMoment({ hook = null, graphics = [], duration = 10 }) {
  if (hook?.lines?.length) { const until = Number.isFinite(+hook.until) ? +hook.until : 3; return { t: +Math.max(0.3, Math.min(1.2, until - 0.2)).toFixed(2), why: `the hook's title text "${hook.lines.join(' ')}" is on screen` }; }
  const g = (graphics || []).filter((x) => x.items?.some((i) => i.text) && Number.isFinite(+x.on)).sort((a, b) => a.on - b.on)[0];
  if (g) return { t: +Math.min(duration - 0.1, +g.on + 0.6).toFixed(2), why: `the first text graphic (${g.id}: "${g.items.map((i) => i.text).join(' ').slice(0, 40)}") is on screen` };
  return { t: Math.min(0.5, duration / 2), why: 'no title text found: pick a frame whose words match the text hook by hand' };
}

export async function postKit(social, { job = jobOf(social) } = {}) {
  const P = postPaths(social), pDir = job ? projectDir(job) : null;
  const words = pDir ? (await readJSON(path.join(pDir, 'conform', 'words.json')))?.words || [] : [];
  const gfx = pDir ? (await readJSON(path.join(pDir, 'gfx', 'gfx.json'))) || {} : {};
  const spec = pDir ? await readJSON(path.join(pDir, 'gfx', 'spec.json')) : null;
  const S = sentences(words), dur = words.length ? +words.at(-1).end : 10;
  // caption: the RUBRIC script's caption when the job has one, else a draft from the transcript
  let scriptCap = null; try { scriptCap = job ? await (await import('./rubric.mjs')).captionText(job) : null; } catch { scriptCap = null; }
  const hookLine = S[0]?.text || '[the spoken hook]';
  const last = S.at(-1)?.text || '';
  const cta = S.length > 1 && CTA_WORDS.test(last) ? last : '[CTA: the video\'s ask, e.g. the lead magnet keyword; none found in the transcript]';
  const tags = '[hashtags: add your own; Benefic never invents them]';
  const full = S.map((s) => s.text).join(' ');
  // cover
  const cm = coverMoment({ hook: gfx.hook || spec?.hook || null, graphics: spec?.graphics || [], duration: dur });
  const r = await run(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', String(cm.t), '-i', social, '-frames:v', '1', '-q:v', '2', P.cover]).catch(() => ({ code: 1 }));
  const cover = !r.code && fs.existsSync(P.cover) ? P.cover : null;
  // checklist (docs/POST-KIT.md "## Checklist")
  let list = FALLBACK;
  try { const t = fs.readFileSync(path.join(ROOT, 'docs', 'POST-KIT.md'), 'utf8'); const sec = t.split(/\r?\n## Checklist\r?\n/)[1]; if (sec) list = sec.split(/\r?\n/).filter((l) => l.startsWith('- [ ]')); } catch { /* the neutral list */ }
  const md = [`# Post kit: ${path.basename(social)}`, '', `Draft only: a person checks the words and posts. Made ${new Date().toISOString().slice(0, 10)}${job ? ` for job \`${job}\`` : ''}.`, '',
    '## Caption draft', '',
    ...(scriptCap ? ['From the RUBRIC script:', '', '```', scriptCap.trim(), '```', ''] : []),
    '**Instagram / Facebook (short)**', '', '```', hookLine, cta, tags, '```', '',
    '**TikTok**', '', '```', hookLine, '[up to 5 hashtags]', '```', '',
    '**YouTube Shorts**', '', '```', `Title: ${hookLine.slice(0, 90)} #Shorts`, `Description: ${full || '[the full script]'}`, '```', '',
    '**LinkedIn**', '', '```', hookLine, '', S.slice(1).map((s) => s.text).join(' ') || '[the rest of the script]', '', '[follow line: who you make videos for]', '[4-6 broad hashtags]', '```', '',
    '## Cover', '', `Suggested frame: **${cm.t} s**, ${cm.why}.${cover ? ` Saved as \`${path.basename(cover)}\`.` : ' (Could not grab it: pick by hand.)'}`, '',
    '## Posting checklist', '', ...list, '',
    `After posting: \`benefic posted ${job || '<job>'} --views N --hold3 % --ret50 % --shares N --saves N\` compares the numbers and proposes a rule change.`, ''];
  await writeFileAtomic(P.md, md.join('\n'));
  return { file: P.md, cover, coverAt: cm.t, caption: scriptCap ? 'script' : words.length ? 'transcript' : 'none' };
}
