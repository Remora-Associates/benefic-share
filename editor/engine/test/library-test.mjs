// Effects library + Tutorials pages + the turtle mark.   node engine/test/library-test.mjs   (Studio running: benefic studio)
// Done-when: `benefic library` builds; every catalog item has a source, a type, a how-to and a preview file that exists; the
// Studio's Effects page shows a section per source and a card per item with no console errors, the type filter and search
// work and a card opens its detail; the Tutorials page lists every docs/tutorials/*.md and renders one; the favicon and the
// rail logo are there. Screenshots: .cache/tmp/library-test/*.png (look at them).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port, BASE = `http://127.0.0.1:${PORT}`;
const OUT = path.join(ROOT, '.cache', 'tmp', 'library-test'); fs.mkdirSync(OUT, { recursive: true });
const LIB = path.join(ROOT, 'assets', 'library');

// ---------- 1. benefic library builds (incremental: only what changed renders) ----------
{
  const r = await new Promise((resolve) => { const p = spawn(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'library', '--json', '--no-sheet'], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
  let j = null; try { j = JSON.parse(r.o); } catch {}
  ok('benefic library builds with no failed preview', r.code === 0 && j && !j.failed.length && j.items > 100, j ? `${j.items} items, ${j.rendered.length} rendered, ${j.reused} unchanged, ${j.seconds} s` : r.o.slice(0, 200));
  const again = await new Promise((resolve) => { const p = spawn(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'library', '--json', '--no-sheet'], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', () => resolve(o)); });
  let j2 = null; try { j2 = JSON.parse(again); } catch {}
  ok('re-running renders nothing that did not change', j2 && j2.rendered.length === 0 && j2.reused === j2.items, j2 ? `${j2.rendered.length} rendered, ${j2.reused} unchanged` : '');
}

// ---------- 2. the catalog ----------
const lib = JSON.parse(fs.readFileSync(path.join(LIB, 'library.json'), 'utf8'));
{
  const S = new Set(lib.sources.map((s) => s.id)), T = new Set(lib.types.map((t) => t.id));
  const bad = lib.items.filter((it) => !S.has(it.source) || !T.has(it.type) || !it.how?.trim() || !it.what?.trim() || !it.preview?.still || !fs.existsSync(path.join(LIB, it.preview.still)) || (it.preview.loop && !fs.existsSync(path.join(LIB, it.preview.loop))));
  ok('every item: a known source and type, what it does, a how-to, a preview file that exists', !bad.length, bad.length ? bad.slice(0, 5).map((x) => x.id).join(', ') : `${lib.items.length} items`);
  ok('ids are unique', new Set(lib.items.map((x) => x.id)).size === lib.items.length);
  const want = ['ajene', 'motus', 'hyperframes', 'tutorial', 'inspirations', 'sfx', 'own', 'benefic'];
  ok('a section per source (Ajené Pinnock, motus, HyperFrames, the tutorial, Inspirations, Digital Empire SFX, your own, Benefic)', want.every((s) => lib.items.some((x) => x.source === s)), JSON.stringify(lib.counts.bySource));
  const types = ['graphic', 'caption', 'preset', 'motus', 'colour', 'finish', 'transition', 'footage', 'sound'];
  ok('every type has items', types.every((t) => lib.items.some((x) => x.type === t)), JSON.stringify(lib.counts.byType));
  const tpl = fs.readdirSync(path.join(ROOT, 'presets', 'default', 'templates')).filter((f) => f.endsWith('.js')).map((f) => `gfx-${f.slice(0, -3)}`);
  ok('every template file in presets/default/templates is in the catalog', tpl.every((id) => lib.items.some((x) => x.id === id)), `${tpl.length} template files`);
  const sp = (id) => lib.items.find((x) => x.id === id)?.source;
  ok('attributions: pack presets = Ajené, hf-* = HyperFrames, tutorial finish = the tutorial, soft-ugc = yours, motus = motus, SFX = Digital Empire',
    sp('preset-pack-business') === 'ajene' && sp('gfx-hf-lt-clean-bar') === 'hyperframes' && sp('finish-tutorial') === 'tutorial' && sp('preset-soft-ugc') === 'own' && sp('motus-ribbon-depth') === 'motus' && sp('sfx-whoosh') === 'sfx' && sp('cap-stacked') === 'ajene' && sp('cap-neon') === 'hyperframes' && sp('cap-pop') === 'benefic');
  let bytes = 0; for (const f of fs.readdirSync(path.join(LIB, 'previews'))) bytes += fs.statSync(path.join(LIB, 'previews', f)).size;
  ok('previews under 150 MB', bytes < 150 * 1048576, `${(bytes / 1048576).toFixed(1)} MB in ${fs.readdirSync(path.join(LIB, 'previews')).length} files`);
  const loop = lib.items.find((x) => x.preview.loop);
  const pr = await new Promise((resolve) => { const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', path.join(LIB, loop.preview.loop)]); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', () => resolve(JSON.parse(o || '{}'))); });
  ok('loops: silent H.264, 360×640, ≤ 3 s', pr.streams?.length === 1 && pr.streams[0].width === 360 && pr.streams[0].height === 640 && Number(pr.format?.duration) <= 3.05, `${loop.id}: ${pr.streams?.map((s) => s.codec_type).join(',')} ${pr.streams?.[0]?.width}x${pr.streams?.[0]?.height} ${pr.format?.duration} s`);
}

// ---------- 3. the server ----------
{
  const a = await (await fetch(`${BASE}/api/library`)).json();
  ok('/api/library serves the catalog', a.items?.length === lib.items.length);
  const it = lib.items.find((x) => x.preview.loop);
  const r = await fetch(`${BASE}/library/${it.preview.loop}`, { headers: { range: 'bytes=0-99' } });
  ok('previews are served (with ranges, for video)', r.status === 206 && /video\/mp4/.test(r.headers.get('content-type')), `${r.status} ${r.headers.get('content-type')}`);
  const bad = await fetch(`${BASE}/library/..%2F..%2Fenv.local`);
  ok('nothing outside assets/library is served', bad.status === 403 || bad.status === 404, String(bad.status));
}

// ---------- 4. the pages ----------
const mds = fs.readdirSync(path.join(ROOT, 'docs', 'tutorials')).filter((f) => f.endsWith('.md')).sort();
const B = await openBrowser({ width: 1600, height: 1000, port: 9336 });
try {
  await B.go(`${BASE}/#/effects`);
  ok('Effects page renders its sections', await B.until(`document.querySelectorAll('#page-effects .fx-sec').length`, 20000));
  await B.js(`document.querySelector('#fxTypes [data-type="all"]').click(); const q = document.querySelector('#fxq'); if (q.value) { q.value = ''; q.dispatchEvent(new Event('input')); }`); await sleep(600);
  const pg = await B.js(`return { secs: [...document.querySelectorAll('#page-effects .fx-sec')].map((s) => s.dataset.source), cards: document.querySelectorAll('#page-effects .fx-card').length, imgs: document.querySelectorAll('#page-effects .fx-card img').length, rail: !!document.querySelector('.rail-btn[data-page="effects"].on') }`);
  const srcWith = lib.sources.filter((s) => lib.items.some((x) => x.source === s.id)).map((s) => s.id);
  ok('a section per source, a card per item, the rail button lit', JSON.stringify(pg.secs) === JSON.stringify(srcWith) && pg.cards === lib.items.length && pg.imgs === lib.items.length && pg.rail, `${pg.secs.length} sections, ${pg.cards} cards`);
  await sleep(1500);
  const broken = await B.js(`return [...document.querySelectorAll('#page-effects .fx-card img')].filter((i) => i.complete && !i.naturalWidth).length`);
  await B.js(`document.querySelector('#page-effects').parentElement.scrollTop = 0`);
  await B.shot(path.join(OUT, 'effects.png'));
  ok('no broken preview image (the visible ones loaded)', broken === 0, `${broken} broken`);
  await B.js(`document.querySelector('#fxTypes [data-type="caption"]').click()`); await sleep(500);
  const cap = await B.js(`return { n: document.querySelectorAll('#page-effects .fx-card').length, types: [...new Set([...document.querySelectorAll('#page-effects .fx-card')].map((c) => c.dataset.type))] }`);
  ok('filter by type: only caption looks', cap.n === lib.counts.byType.caption && cap.types.length === 1 && cap.types[0] === 'caption', JSON.stringify(cap));
  await B.js(`document.querySelector('#fxTypes [data-type="all"]').click()`); await sleep(400);
  await B.js(`const q = document.querySelector('#fxq'); q.value = 'chart race'; q.dispatchEvent(new Event('input'))`); await sleep(700);
  const srch = await B.js(`return [...document.querySelectorAll('#page-effects .fx-card')].map((c) => c.dataset.id)`);
  ok('search narrows the cards ("chart race")', srch.length >= 1 && srch.length < 5 && srch.includes('gfx-chart-race'), srch.join(', '));
  await B.js(`const q = document.querySelector('#fxq'); q.value = ''; q.dispatchEvent(new Event('input'))`); await sleep(700);
  // hover plays the loop
  await B.js(`const c = document.querySelector('.fx-card[data-id="gfx-chart-race"]'); c.scrollIntoView(); c.dispatchEvent(new MouseEvent('mouseenter'))`); await sleep(1200);
  const hov = await B.js(`const v = document.querySelector('.fx-card[data-id="gfx-chart-race"] video'); return v ? { src: v.getAttribute('src'), w: v.videoWidth, muted: v.muted } : null`);
  ok('hovering a card plays its silent loop', hov && hov.muted && /gfx-chart-race\.mp4/.test(hov.src) && hov.w === 360, JSON.stringify(hov));
  await B.js(`document.querySelector('.fx-card[data-id="gfx-chart-race"]').dispatchEvent(new MouseEvent('mouseleave'))`);
  // a card opens the detail
  await B.js(`document.querySelector('.fx-card[data-id="gfx-chart-race"]').click()`); await sleep(800);
  const det = await B.js(`const m = document.querySelector('#fxModal'); return { open: !m.hidden, title: m.querySelector('.fx-title')?.textContent, how: m.querySelector('.fx-howbig code')?.textContent, video: !!m.querySelector('.fx-big video'), src: m.querySelector('.fx-detail')?.textContent.includes('Inspirations') }`);
  ok('a card opens a big preview + the full detail (what, when, how, source)', det.open && det.title === 'Chart race' && /"template": "chart-race"/.test(det.how || '') && det.video && det.src, JSON.stringify(det).slice(0, 160));
  await B.shot(path.join(OUT, 'effect-detail.png'));
  await B.key('Escape'); await sleep(300);
  ok('Esc closes it', await B.js(`return document.querySelector('#fxModal').hidden`));
  await B.js(`document.querySelector('.fx-card[data-id="sfx-whoosh"]').click()`); await sleep(500);
  const snd = await B.js(`const a = document.querySelector('#fxModal audio'); return a ? a.getAttribute('src') : null`);
  const sr = snd ? await fetch(BASE + snd, { headers: { range: 'bytes=0-15' } }) : null;
  ok('a sound card opens with its sound to play', !!snd && sr && (sr.status === 206 || sr.status === 200), `${snd} ${sr?.status}`);
  await B.key('Escape');

  // Tutorials
  await B.go(`${BASE}/#/tutorials`);
  ok('Tutorials page lists every docs/tutorials/*.md', await B.until(`document.querySelectorAll('#tutNav a').length === ${mds.length} && document.querySelector('#tutBody h1')`, 15000), `${mds.length} files`);
  const t1 = await B.js(`return { first: document.querySelector('#tutBody').dataset.slug, h1: document.querySelector('#tutBody h1').textContent, code: document.querySelectorAll('#tutBody pre.code').length, table: document.querySelectorAll('#tutBody table').length, lists: document.querySelectorAll('#tutBody ol li, #tutBody ul li').length }`);
  ok('the first tutorial renders (heading, code, table, lists)', t1.first === mds[0].slice(0, -3) && t1.h1 === 'Getting started' && t1.code >= 2 && t1.table >= 1 && t1.lists >= 5, JSON.stringify(t1));
  await B.shot(path.join(OUT, 'tutorials.png'));
  await B.js(`document.querySelectorAll('#tutNav a')[2].click()`);
  const want = mds[2].slice(0, -3);
  ok('clicking another tutorial opens it (#/tutorials/<slug>)', await B.until(`document.querySelector('#tutBody').dataset.slug === '${want}' && location.hash === '#/tutorials/${want}'`, 8000), want);
  const links = await B.js(`return [...document.querySelectorAll('#tutBody a')].map((a) => a.getAttribute('href')).filter((h) => h.startsWith('#/tutorials/'))`);
  const allSlugs = mds.map((f) => `#/tutorials/${f.slice(0, -3)}`);
  ok('links between tutorials point at real tutorials', links.every((h) => allSlugs.includes(h)), links.join(' '));
  let allOk = true; const missing = [];
  for (const f of mds) { const t = await (await fetch(`${BASE}/api/tutorials/${f.slice(0, -3)}`)).json(); for (const m of t.md.matchAll(/\]\(([\w.-]+\.md)\)/g)) if (!mds.includes(m[1])) { allOk = false; missing.push(`${f} → ${m[1]}`); } }
  ok('every tutorial-to-tutorial link in every file resolves', allOk, missing.join(', '));

  // brand: favicon, rail logo, title
  const br = await B.js(`const l = document.querySelector('link[rel="icon"]'); return { title: document.title, icon: l?.getAttribute('href'), logo: !!document.querySelector('#railLogo svg ellipse') }`);
  const fav = await fetch(BASE + br.icon); const favT = await fav.text();
  ok('the turtle: favicon, rail logo, page title "Benefic"', br.title === 'Benefic' && fav.status === 200 && /<svg/.test(favT) && br.logo, JSON.stringify(br));
  ok('master turtle + 512 px PNG exist', fs.existsSync(path.join(ROOT, 'assets', 'brand', 'turtle.svg')) && /currentColor/.test(fs.readFileSync(path.join(ROOT, 'assets', 'brand', 'turtle.svg'), 'utf8')) && fs.statSync(path.join(ROOT, 'assets', 'brand', 'turtle-512.png')).size > 2000);

  // the older pages still work beside the new ones
  await B.go(`${BASE}/#/`); await sleep(1200);
  ok('Films page still renders after the new pages', await B.js(`return !document.querySelector('#page-films').hidden && !!document.querySelector('#page-films h1')`));
  ok('no console errors on any page', !B.errors.length, B.errors.slice(0, 3).join(' | '));
} finally { B.close(); }

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
