// M55: the Studio Blog page against the running Studio: list, preview, click a paragraph → pinned note → saved with its
// block; screenshot to .cache/tmp/m55/. Uses a scratch post (blog/_m55-test, copied from the first real post) and removes it.
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { launch } from '../lib/cdp.mjs';
import { ROOT, sleep } from '../lib/util.mjs';

const OUT = path.join(ROOT, '.cache', 'tmp', 'm55'); fs.mkdirSync(OUT, { recursive: true });
const port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port;
const BLOG = path.join(ROOT, 'blog'), src = fs.readdirSync(BLOG).find((d) => fs.existsSync(path.join(BLOG, d, 'preview.html')) && !d.startsWith('_'));
const T = path.join(BLOG, '_m55-test');
await fsp.rm(T, { recursive: true, force: true });
await fsp.cp(path.join(BLOG, src), T, { recursive: true });
await fsp.rm(path.join(T, 'notes.json'), { force: true });
const meta = JSON.parse(await fsp.readFile(path.join(T, 'meta.json'), 'utf8')); meta.slug = '_m55-test'; meta.script = '_m55-test'; meta.title = 'M55 test post'; await fsp.writeFile(path.join(T, 'meta.json'), JSON.stringify(meta));

const res = []; const ok = (name, cond, info = '') => { res.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? `  ${info}` : ''}`); };
const B = await launch({ width: 1600, height: 1000, profile: 'm55' });
try {
  const P = await B.newPage(); await P.size(1600, 1000);
  await P.goto(`http://127.0.0.1:${port}/#/blog/_m55-test`);
  let n = 0; for (; n < 50 && !(await P.eval(`!!document.querySelector('#bgFrame')?.contentDocument?.querySelector('[data-block]')`)); n++) await sleep(200);
  ok('the Blog page lists the posts', await P.eval(`document.querySelectorAll('#page-blog .bgi').length`) >= 2);
  ok('the preview loads in the frame', n < 50);
  await P.eval(`document.querySelector('#bgFrame').contentDocument.querySelector('[data-block="3"]').click()`);
  await sleep(400);
  const pin = await P.eval(`document.querySelector('#bgPin').textContent`);
  ok('clicking a paragraph pins the note to it', /block 3/.test(pin), pin.slice(0, 60));
  await P.eval(`document.querySelector('#bgText').value = 'Test note from m55'; document.querySelector('#bgAdd').click()`);
  for (n = 0; n < 25 && !fs.existsSync(path.join(T, 'notes.json')); n++) await sleep(200);
  const notes = fs.existsSync(path.join(T, 'notes.json')) ? JSON.parse(fs.readFileSync(path.join(T, 'notes.json'), 'utf8')).notes : [];
  ok('the note is saved with its block', notes[0]?.block === 3 && notes[0]?.text === 'Test note from m55', JSON.stringify(notes[0] || {}).slice(0, 90));
  await sleep(800);
  fs.writeFileSync(path.join(OUT, 'blog-page.png'), await P.png());
  ok('no page errors', !P.errors.length, P.errors.join(' | ').slice(0, 120));
} finally { B.close(); await fsp.rm(T, { recursive: true, force: true }); }
console.log(`\n${res.filter(Boolean).length}/${res.length} passed. Screenshot: ${path.join(OUT, 'blog-page.png')}`);
if (res.includes(false)) process.exitCode = 1;
