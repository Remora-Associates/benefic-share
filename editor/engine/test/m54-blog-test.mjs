// M54/M57/M60-local: post.md parsing, the checks (a planted made-up statistic must FAIL), and the site patch on a temp
// copy of the website's files. No network, no real post touched.
import path from 'node:path';
import os from 'node:os';
import fsp from 'node:fs/promises';
import { parsePost, checkPost, sitePatch, slugOf } from '../lib/blog.mjs';
import { ROOT } from '../lib/util.mjs';

const res = []; const ok = (n, c, i = '') => { res.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i ? `  ${i}` : ''}`); };
const front = (o = {}) => `---\ntitle: ${o.title || 'Email Open Rate Isn\'t a Result'}\narticleTitle: Your Email Open Rate Isn't a Result\nexcerpt: x\nmetaDescription: ${'m'.repeat(130)}\nkeyword: email open rate\ncover: text\n---\n`;
const body = (extra = '') => `The email open rate is a number most brands look at first.\n\n## Why the email open rate misleads\n\nSome text with **bold** and [book a call](/book-a-call) and [the blog](/blog).\n\n- **One:** item\n- Two item\n\n${extra}`;
const SRC = 'Script: open rates. Source says 94 percent let her skip.';

const p = parsePost(front() + body());
ok('front matter read', p.front.keyword === 'email open rate' && p.front.cover === 'text');
ok('blocks: paragraph, H2, paragraph, list', p.blocks.map((b) => b.kind).join() === 'paragraph,heading,paragraph,list', p.blocks.map((b) => b.kind).join());
ok('inline strong + link kept', JSON.stringify(p.blocks[2].content).includes('"kind":"link","text":"book a call","href":"/book-a-call"') && p.blocks[3].items[0][0].kind === 'strong');
ok('slug drops the series prefix', slugOf('Hot Take: Open rate isn\'t a result') === 'open-rate-isnt-a-result');

let c = await checkPost('_t', { md: front() + body(), source: SRC });
ok('a clean post passes', c.ok, c.results.filter((r) => r.level === 'FAIL').map((r) => r.msg).join(' | '));
c = await checkPost('_t', { md: front() + body('And 73% of shoppers ignore reviews.'), source: SRC });
ok('a planted made-up statistic FAILs', !c.ok && c.results.some((r) => r.id === 'sources' && /73%/.test(r.msg)));
c = await checkPost('_t', { md: front() + body('And [a study](https://example.org/study) found 73% of shoppers ignore reviews.'), source: SRC });
ok('the same number with a linked source passes', c.ok);
c = await checkPost('_t', { md: front() + body('And 94 percent let her skip.'), source: SRC });
ok('a number that is in the script passes', c.ok);
c = await checkPost('_t', { md: front() + body('NEEDS A SOURCE: a real example.'), source: SRC });
ok('NEEDS A SOURCE FAILs', !c.ok && c.results.some((r) => /NEEDS A SOURCE/.test(r.msg)));
c = await checkPost('_t', { md: front({ title: 'x'.repeat(70) }) + body(), source: SRC });
ok('a 70-char title FAILs', !c.ok && c.results.some((r) => r.id === 'title'));
c = await checkPost('_t', { md: front() + body('See [this page](/pricing).'), source: SRC });
ok('a link to a page the site does not have FAILs', !c.ok && c.results.some((r) => /\/pricing/.test(r.msg)));

// site patch on a temp copy (needs the clone from M57; skipped if it is not there)
const SITE = path.join(ROOT, '.cache', 'site');
try {
  const T = await fsp.mkdtemp(path.join(os.tmpdir(), 'm54-site-'));
  for (const f of ['src/data/posts.ts', 'src/data/posts.test.ts', 'src/routes/blog.$slug.tsx']) { await fsp.mkdir(path.dirname(path.join(T, f)), { recursive: true }); await fsp.copyFile(path.join(SITE, f), path.join(T, f)); }
  // the clone may be on a blog branch already: patch a pristine copy from git
  const post = { slug: 'm54-test', label: 'Article', title: 't', articleTitle: 't', excerpt: 'e', metaDescription: 'm', authorName: 'a', authorRole: 'r', authorBio: 'b', image: { src: '/a.jpg', thumbnail: '/b.jpg', alt: 'x' }, body: [{ kind: 'paragraph', content: ['hi'] }] };
  await sitePatch(T, post);
  const ts = await fsp.readFile(path.join(T, 'src/data/posts.ts'), 'utf8');
  ok('site patch: post inserted first + label on the type', ts.indexOf('"slug": "m54-test"') > 0 && ts.indexOf('"slug": "m54-test"') < ts.indexOf('ecommerce-email-templates') && /label\?: string;/.test(ts));
  ok('site patch: eyebrow uses the label', (await fsp.readFile(path.join(T, 'src/routes/blog.$slug.tsx'), 'utf8')).includes('post.label ?? "Guest post"'));
  let dup = false; try { await sitePatch(T, post); } catch { dup = true; }
  ok('site patch: the same slug twice is refused', dup);
  await fsp.rm(T, { recursive: true, force: true });
} catch (e) { ok('site patch (needs .cache/site)', false, e.message); }

console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
if (res.includes(false)) process.exitCode = 1;
