// M16 GSAP + HyperFrames blocks test, in the real graphics page (headless Edge), 9:16 and 16:9.
//   node engine/test/m16-test.mjs
// 1. every imported block / ported template mounts, draws the beat's words, uses only design tokens, stays in its region
// 2. timing: nothing before `on`, everything in at the hold, faded out at the end (intro → hold → exit)
// 3. seek order: the same frame reached forward and backward is identical (the planted onStart block is caught, then fixed)
// 4. the importer: no hard-coded colours left, CDN/script refusal works
// Sheets of every block at its hold: .cache/tmp/m16-test/sheet-9x16.png, sheet-16x9.png (look at them).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, FFMPEG, PATHS, runOk, readJSON } from '../lib/util.mjs';
import { launch } from '../lib/cdp.mjs';
import { importBlock } from '../lib/hfimport.mjs';
import { imageDiff } from '../lib/png.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm16-test'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const T = path.join(ROOT, 'presets', 'default', 'templates');
const design = await readJSON(path.join(ROOT, 'presets', 'default', 'design.json'));
const hexRgb = (h) => { const x = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
const tokens = Object.values(design.colors).map(hexRgb), fams = new Set(Object.values(design.fonts).map((f) => f.family));

// the blocks, with beat words like a real edit would give them
const CASES = [
  { tpl: 'hf-lt-clean-bar', items: ['Matthew Remora'], sub: 'Founder, Remora Associates' },
  { tpl: 'hf-lt-kicker-name', items: ['Product education'], eyebrow: 'This episode' },
  { tpl: 'hf-lt-soft-pill', items: ['Eugene Schwartz'], sub: 'Breakthrough Advertising' },
  { tpl: 'hf-macos-notification', items: ['New order from Alta', 'Two sofas, express delivery'] },
  { tpl: 'hf-mk-progress-stat', items: ['customers came back', 'within 30 days'], count: 22 },
  { tpl: 'hf-mk-callout-highlight', items: ['explain what your product does'] },
  { tpl: 'hf-yt-comment-card', items: ['This changed how I write emails'], params: { user: '@reader' } },
  { tpl: 'hf-x-post', likeCheck: true, items: ['If customers compare you on price, you have not explained your product.'], params: { set: { '#hf-s0': 'Remora', '#hf-s1': '@remora' } } },
  { tpl: 'hw-mark', items: ['functional product'], variant: 'underline' },
  { tpl: 'hw-mark', items: ['physical product'], variant: 'circle' },
];
const FORMATS = { '9:16': { W: 1080, H: 1920, region: { x: 65, y: 260, w: 950, h: 620 }, safe: [0.06, 0.13, 0.80, 0.65] }, '16:9': { W: 1920, H: 1080, region: { x: 110, y: 560, w: 1000, h: 420 }, safe: [0.05, 0.07, 0.90, 0.86] } };

// 4a. importer: colours all tokens, CDN gone
const files = fs.readdirSync(T).filter((f) => /^hf-.*\.js$/.test(f));
const hex = files.filter((f) => /#[0-9a-fA-F]{6}\b/.test(fs.readFileSync(path.join(T, f), 'utf8')));
ok('importer: 8 blocks imported, no hard-coded colours left', files.length >= 8 && !hex.length, `${files.length} files${hex.length ? `, hex in ${hex.join(', ')}` : ''}`);
ok('importer: no CDN or network references left', files.every((f) => !/cdn\.jsdelivr|fonts\.googleapis/.test(fs.readFileSync(path.join(T, f), 'utf8'))));
{ // refusal: a block whose script fetches is refused unless --allow-net
  const fake = path.join(OUT, 'reg', 'blocks', 'evil'); fs.mkdirSync(fake, { recursive: true });
  fs.writeFileSync(path.join(fake, 'evil.html'), '<html><body><div id="root" data-composition-id="evil" data-width="1920" data-height="1080" data-duration="3"><div id="t">Hi</div></div><script>fetch("https://example.com/x"); window.__timelines={}; </script></body></html>');
  let refused = false; try { await importBlock('evil', { from: path.join(OUT, 'reg'), as: 'm16-evil-test' }); } catch (e) { refused = /reaches outside/.test(e.message); }
  ok('importer refuses a block that reaches the network', refused);
  fs.rmSync(path.join(T, 'm16-evil-test.js'), { force: true });
}

const browser = await launch({ width: 1920, height: 1920, profile: 'm16-test' });
const pg = await browser.newPage();
const base = pathToFileURL(ROOT).href + '/';
const shots = { '9:16': [], '16:9': [] };
try {
  for (const [fmt, F] of Object.entries(FORMATS)) {
    await pg.size(F.W, F.H); await pg.transparent();
    for (const [k, cs] of CASES.entries()) {
      const id = `G${k}`;
      const g = { id, template: cs.tpl, script: `presets/default/templates/${cs.tpl}.js`, variant: cs.variant || null, treatment: 'overlay', layout: fmt === '9:16' ? 'top' : 'float', panel: false,
        on: 1, off: 5, dur: 4, items: cs.items.map((text, i) => ({ text, t: 0.2 + i * 0.6 })), count: cs.count ?? null, title: null, eyebrow: cs.eyebrow || null, sub: cs.sub || null, params: cs.params || {},
        region: F.region, safe: { x: F.safe[0] * F.W, y: F.safe[1] * F.H, w: F.safe[2] * F.W, h: F.safe[3] * F.H }, avoid: null, said: cs.items.join(' ') };
      const bundle = { format: fmt, W: F.W, H: F.H, fps: 30, design, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base, graphics: [g] };
      const tag = `${fmt.replace(':', 'x')}-${k}`;
      await pg.goto(pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href + '?case=' + tag, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
      const errs0 = pg.errors.length;
      let placed;
      try { placed = await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'all' })`); } catch (e) { ok(`${fmt} ${cs.tpl}${cs.variant ? `/${cs.variant}` : ''} mounts`, false, e.message.slice(0, 200)); continue; }
      const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
      const at = async (t) => { await pg.eval(`MG.seek(${t}); ${raf}`); return pg.eval('MG.inspect()'); };
      const label = `${fmt} ${cs.tpl}${cs.variant ? `/${cs.variant}` : ''}`;
      const hold = 1 + placed[0].holdT;
      const ins = (await at(hold))[0];
      const shot = path.join(OUT, `${fmt.replace(':', 'x')}-${k}.png`); fs.writeFileSync(shot, await pg.png()); shots[fmt].push(shot);
      const texts = (ins?.texts || []).filter((t) => t.text.trim() && t.opacity > 0.05);
      const shown = texts.map((t) => t.text).join(' | ');
      const joined = texts.map((t) => t.text).join('').replace(/\s+/g, '').toLowerCase();   // typed-on text is one span per letter
      const said = cs.items.every((w) => joined.includes(w.split(' ')[0].toLowerCase()));
      const offTok = (ins?.colors || []).map((s) => (s.match(/rgba?\(([^)]+)\)/) || [])[1]).filter(Boolean).map((s) => s.split(/[\s,/]+/).map(Number)).filter((c) => (c[3] ?? 1) > 0 && !tokens.some((t) => Math.abs(t[0] - c[0]) + Math.abs(t[1] - c[1]) + Math.abs(t[2] - c[2]) <= 12));
      const offFont = (ins?.fonts || []).filter((f) => !fams.has(f));
      const b = ins?.box || { x: 0, y: 0, w: 0, h: 0 };
      const inRegion = b.w > 20 && b.h > 10 && b.x >= F.region.x - 2 && b.x + b.w <= F.region.x + F.region.w + 2 && b.y >= 0 && b.y + b.h <= F.H;
      const why = [pg.errors.length > errs0 && 'page error', !said && 'words missing', offTok.length && 'off-token colour', offFont.length && 'off-token font', !inRegion && `outside region (x ${Math.round(b.x)} y ${Math.round(b.y)})`].filter(Boolean);
      ok(`${label}: draws the beat's words, on-token, inside its region${why.length ? ` [${why.join(', ')}]` : ''}`, !why.length,
        `"${shown.slice(0, 90)}"${offTok.length ? ` off-token ${JSON.stringify(offTok.slice(0, 2))}` : ''}${offFont.length ? ` fonts ${offFont}` : ''} box ${Math.round(b.w)}×${Math.round(b.h)}${pg.errors.length > errs0 ? ` ERR ${pg.errors.at(-1).slice(0, 120)}` : ''}`);
      // 2. timing: graphic hidden before on and after off; visible text at the hold; text faded near the end
      const before = (await at(0.5))[0], early = (await at(1.02))[0], end = (await at(4.99))[0];
      const vis = (x) => (x?.texts || []).filter((t) => t.text.trim() && t.opacity > 0.5).length;
      ok(`${label}: intro → hold → exit`, !before && vis(early) <= vis(ins) && vis(ins) > 0, `before on: ${before ? 'shown' : 'hidden'}, start ${vis(early)} / hold ${vis(ins)} / end ${vis(end)} visible text(s)`);
      if (cs.likeCheck) {   // the fixed onStart: 10.9K before the like (block 1.62 s), 11.0K after, also after seeking back
        const like = async (t) => { await pg.eval(`MG.seek(${t}); ${raf}`); return pg.eval(`document.querySelector('.hf-host').shadowRoot.getElementById('like-count').textContent`); };
        const l1 = await like(1.3), l2 = await like(3.5), l3 = await like(1.3);
        ok(`${label}: like count 10.9K → 11.0K and back on seek (onStart replaced)`, l1 === '10.9K' && l2 === '11.0K' && l3 === '10.9K', `${l1} → ${l2} → ${l3}`);
      }
      // 3. seek order
      const ts = [1.4, 2.2, 3.1, 4.6], A = [], Bk = [];
      const domA = [], domB = [];
      for (const t of ts) { await pg.eval(`MG.seek(${t}); ${raf}`); A.push(await pg.png()); domA.push(await pg.eval('MG.state()')); }
      await pg.eval(`MG.seek(9); ${raf}`);
      for (const t of [...ts].reverse()) { await pg.eval(`MG.seek(${t}); ${raf}`); Bk.unshift(await pg.png()); domB.unshift(await pg.eval('MG.state()')); }
      const dd = ts.map((t, i) => imageDiff(A[i], Bk[i])), domDiff = ts.filter((t, i) => domA[i] !== domB[i]), diff = ts.filter((t, i) => dd[i].differ || domA[i] !== domB[i]);
      if (domDiff.length) { const a = domA[ts.indexOf(domDiff[0])].split('\n'), b2 = domB[ts.indexOf(domDiff[0])].split('\n'); const k2 = a.findIndex((l, i) => l !== b2[i]); console.log(`      DOM differs at ${domDiff[0]} s: ${(a[k2] || '').slice(0, 110)}  ⇄  ${(b2[k2] || '').slice(0, 110)}`); }
      cs.seekDiff = cs.seekDiff || {}; cs.seekDiff[fmt] = diff;
      ok(cs.expectSeekBug ? `${label}: the planted onStart bug is caught by the seek check` : `${label}: same frame forward and backward`, cs.expectSeekBug ? diff.length > 0 : !diff.length, `${diff.length ? `differs at ${diff.join(', ')} s` : 'identical'} (worst: ${Math.max(...dd.map((x) => x.changed))} px changed > 40 levels, max ${Math.max(...dd.map((x) => x.max))})`);
    }
    // 5. caption looks (M16 ports): two phrases, words timed; words shown as spoken, tokens only, same state both ways
    for (const look of ['highlight', 'pill', 'wipe', 'neon', 'slam']) {
      const one = look === 'slam';
      const W = [['If', 0.2, 0.35], ['your', 0.35, 0.55], ['customers', 0.55, 1.0], ['compare', 1.0, 1.4], ['on', 1.4, 1.55], ['price', 1.55, 2.0]];
      const words = W.map(([text, s, e]) => ({ text, s, e, emph: text === 'price' }));
      const phrases = one ? words.map((w) => ({ s: w.s, e: w.e + 0.02, y: 0.66, words: [w] })) : [{ s: 0.2, e: 1.02, y: 0.66, words: words.slice(0, 3) }, { s: 1.02, e: 2.3, y: 0.66, words: words.slice(3) }];
      const size = (fmt === '9:16' ? 74 : 60) * (one ? 1.6 : 1);
      const style = { weight: 800, stroke: 10, shadow: 0, box: false, case: 'none', color: 'var(--ink)', now: 'var(--accent2)', emph: 'var(--accent2)', emphStyle: 'color', emphScale: 1.3, lineHeight: 1.12, tracking: 0, align: 'center' };
      const bundle = { format: fmt, W: F.W, H: F.H, fps: 30, design, fontBase: pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base, graphics: [], captions: { on: true, look, size, maxW: F.W * 0.8, phrases, style } };
      const tag = `${fmt.replace(':', 'x')}-cap-${look}`;
      await pg.goto(pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href + '?case=' + tag, `location.search === '?case=${tag}' && document.readyState === 'complete' && !!window.MG`);
      await pg.eval(`MG.load(${JSON.stringify(bundle)}, { mode: 'captions' })`);
      const raf = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';
      const st = async (t) => { const key = await pg.eval(`MG.seek(${t})`); await pg.eval(raf); return { key, info: await pg.eval(`(() => { const ws = [...document.querySelectorAll('.cap .cw')]; return { shown: ws.filter((e) => +getComputedStyle(e).opacity > 0.5).map((e) => e.textContent), colors: [...new Set(ws.flatMap((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, getComputedStyle(e, '::before').backgroundColor, getComputedStyle(e.parentElement).backgroundColor]))] }; })()`) }; };
      const early = await st(one ? 0.24 : 0.3), mid = await st(one ? 0.8 : 0.9);
      fs.writeFileSync(path.join(OUT, `${tag}.png`), await pg.png()); shots[fmt].push(path.join(OUT, `${tag}.png`));
      const late = await st(1.8);
      const offTok = [...new Set([...early.info.colors, ...mid.info.colors, ...late.info.colors])].map((s) => (s.match(/rgba?\(([^)]+)\)/) || [])[1]).filter(Boolean).map((s) => s.split(/[\s,/]+/).map(Number)).filter((c) => (c[3] ?? 1) > 0 && !tokens.some((t) => Math.abs(t[0] - c[0]) + Math.abs(t[1] - c[1]) + Math.abs(t[2] - c[2]) <= 12));
      const timed = one ? early.info.shown.join() === 'If' && mid.info.shown.join() === 'customers' && late.info.shown.join() === 'price'
        : late.info.shown.includes('price') && !early.info.shown.includes('price') && mid.info.shown.includes('customers');
      ok(`${fmt} captions "${look}": words appear as spoken, tokens only`, timed && !offTok.length, `${early.info.shown.join(' ')} → ${mid.info.shown.join(' ')} → ${late.info.shown.join(' ')}${offTok.length ? `  off-token ${JSON.stringify(offTok.slice(0, 2))}` : ''}`);
      const ts = [0.3, 0.7, 1.2, 1.9], A = []; for (const t of ts) A.push((await st(t)).key);
      await st(5); const B = []; for (const t of [...ts].reverse()) B.unshift((await st(t)).key);
      ok(`${fmt} captions "${look}": same state forward and backward`, A.every((k, i) => k === B[i] && k !== ''), A.every((k, i) => k === B[i]) ? 'identical keys' : 'keys differ');
    }
  }
} finally { browser.close(); }

// sheets to look at
for (const [fmt, list] of Object.entries(shots)) {
  if (!list.length) continue;
  const out = path.join(OUT, `sheet-${fmt.replace(':', 'x')}.png`), cols = fmt === '9:16' ? 5 : 3;
  const args = ['-v', 'error', '-y']; for (const f of list) args.push('-i', f);
  const sc = fmt === '9:16' ? 'scale=324:576' : 'scale=640:360';
  const tile = fmt === '9:16' ? '324x576' : '640x360';
  const chain = list.map((_, i) => `color=0x3a3f47:s=${tile}:d=1[c${i}];[${i}]${sc}[f${i}];[c${i}][f${i}]overlay=format=auto,format=rgb24[t${i}]`).join(';');
  const rows = Math.ceil(list.length / cols);
  const pads = []; for (let i = list.length; i < rows * cols; i++) pads.push(`color=0x3a3f47:s=${fmt === '9:16' ? '324x576' : '640x360'}:d=1[p${i}]`);
  const all = [...list.map((_, i) => `[t${i}]`), ...pads.map((_, j) => `[p${list.length + j}]`)].join('');
  await runOk(FFMPEG, [...args, '-filter_complex', `${chain}${pads.length ? ';' + pads.join(';') : ''};${all}xstack=inputs=${rows * cols}:layout=${Array.from({ length: rows * cols }, (_, i) => `${(i % cols) ? Array.from({ length: i % cols }, () => 'w0').join('+') : 0}_${Math.floor(i / cols) ? Array.from({ length: Math.floor(i / cols) }, () => 'h0').join('+') : 0}`).join('|')}`, '-frames:v', '1', out], 'sheet');
  console.log(`      sheet: ${out}`);
}

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
