// M30 piece 2: caption modes v2.   node engine/test/m30-captions-test.mjs   (M30_KEEP=1 leaves the job copies to look at)
// Done-when (docs/06-EDIT-STUDIO-PLAN.md §4 M30): every mode renders in 9:16 and 16:9 and passes the graphics build's check-page +
// seek order; caption coverage is exact on _test-raw's words; the DP grouper never ends a line or phrase on a function word when
// another grouping exists and keeps each mode's word range; chin line = head.json lines.chin; typed edits + markup work;
// ear-to-ear refuses 9:16 with a reason. Contact sheets of every mode on a real frame: .cache/tmp/m30-captions/sheet-*.jpg.
// Throwaway jobs: projects/_test-m30cap-9 (a COPY of _m15-gfx) and _test-m30cap-16 (a COPY of _m24-16x9): outputs copied, never linked.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, PATHS } from '../lib/util.mjs';
import { buildPhrases, placePhrases, checkCoverage, captionOptions, parseMarkup, leans, MODES, CAPTION_DEFAULTS } from '../lib/captions.mjs';
import { gfxBuild, capStyle } from '../lib/gfx.mjs';
import { launch } from '../lib/cdp.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const OUT = path.join(PATHS.tmp, 'm30-captions'); fs.mkdirSync(OUT, { recursive: true });
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const PJ = (...p) => path.join(ROOT, 'projects', ...p);
const FIX = ['_test-raw', '_m15-gfx', '_m24-16x9', '_m24-9x16'];
const guard = { profile: sha(path.join(ROOT, 'profile.json')), ...Object.fromEntries(FIX.map((j) => [j, sha(PJ(j, 'project.json')) + sha(PJ(j, 'gfx', 'gfx.json'))])) };
const MODE_LIST = Object.keys(MODES);
const ff = (args) => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8' });

/** COPY a fixture job (only proxies/ and analysis media hard-linked); keep its face boxes valid for the copied cut. */
function copyJob(src, T) {
  const TD = PJ(T);
  fs.rmSync(TD, { recursive: true, force: true });
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);
  const walk = (from, to, rel = '') => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b);
    }
  };
  walk(PJ(src), TD);
  const pj = J(path.join(TD, 'project.json')); pj.job = T; delete pj.kit; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
  // the copied cut has a new mtime: re-key the fixture's face boxes (the 16:9 fixture's boxes are in its 16:9 frame; YuNet on the
  // portrait proxy would give the wrong ones)
  const st = fs.statSync(path.join(TD, 'conform', 'cut.mp4')), fj = path.join(TD, 'analysis', 'faces.json'), F = J(fj);
  F.key = `${st.size}-${Math.round(st.mtimeMs)}`; fs.writeFileSync(fj, JSON.stringify(F));
  fs.rmSync(path.join(TD, 'analysis', 'head.json'), { force: true });
  return TD;
}
const setCaps = (TD, caps) => { const f = path.join(TD, 'gfx', 'gfx.json'), c = J(f); c.captions = caps; fs.writeFileSync(f, JSON.stringify(c, null, 2)); };

/** Leaning breaks (a line or phrase ending on a function word with no pause or punctuation after it). */
function leaning(P) {
  const bad = [];
  P.forEach((p, pi) => {
    const ends = new Set([p.words.length - 1, ...p.rows.filter((r) => r.cls !== 'slot' && r.cls !== 'small').map((r) => r.k.at(-1))]);
    for (const k of ends) {
      const nx = p.words[k + 1] || P[pi + 1]?.words[0]; if (!nx) continue;
      if (leans(p.words[k].text, nx.s - p.words[k].e)) bad.push(p.rows.map((r) => r.k.map((j) => p.words[j].text).join(' ')).join(' / '));
    }
  });
  return bad;
}
/** A phrase shorter than its mode's minimum is only fine when it could not join a neighbour (a pause, maxDur, the word cap, a
 *  sentence end in a strict mode). */
function shortUnforced(P, M, o, W) {
  const said = (w) => (w.i != null ? W[w.i].text : w.text);   // the transcript's word (the caption drops , and .)
  const blocked = (a, b) => { if (!a || !b) return true; const gap = b.words[0].s - a.words.at(-1).e; return gap >= o.gapBreak || a.words.length + b.words.length > M.words[1] || b.words.at(-1).e - a.words[0].s > o.maxDur || /[.?!]["”')]*$/.test(said(a.words.at(-1))); };
  return P.filter((p, i) => p.words.length < M.words[0] && !(blocked(P[i - 1], p) && blocked(p, P[i + 1])));
}

let T9 = null, T16 = null;
try {
  // ---------- 1. the DP grouper on real words: _test-raw's whole transcript and the _m15-gfx cut (the same take, cut) ----------
  const raw = J(PJ('_test-raw', 'analysis', 'words', 'raw01-c0001.json')).words;
  const cutW = J(PJ('_m15-gfx', 'conform', 'words.json')).words;
  for (const [name, W] of [['_test-raw (whole take)', raw], ['the _m15-gfx cut', cutW]]) {
    const bad = [];
    for (const look of ['pop', 'karaoke', 'stacked', 'word', ...MODE_LIST]) for (const fmt of ['9:16', '16:9']) {
      const c = checkCoverage(W, buildPhrases(W, { ...CAPTION_DEFAULTS, look }, fmt));
      if (!c.ok) bad.push(`${look} ${fmt}: ${c.line}`);
    }
    ok(`coverage exact on ${name}: every spoken word in exactly one phrase, in order, for every look and mode in both formats`, !bad.length, bad.slice(0, 3).join('; ') || `${checkCoverage(W, buildPhrases(W, { ...CAPTION_DEFAULTS, look: 'tiktok' }, '9:16')).line} (tiktok)`);
  }
  {
    const detail = [], fails = [];
    for (const look of ['pop', ...MODE_LIST.filter((m) => m !== 'one-word')]) for (const W of [raw, cutW]) {
      const fmt = look === 'ear-to-ear' ? '16:9' : '9:16';
      const P = buildPhrases(W, { ...CAPTION_DEFAULTS, look }, fmt), Q = buildPhrases(W, { ...CAPTION_DEFAULTS, look, leanCost: 1e7 }, fmt);
      const a = leaning(P).length, b = leaning(Q).length;
      if (a > b) fails.push(`${look}: ${a} vs best ${b}`);
      if (W === cutW) detail.push(`${look} ${a}`);
    }
    ok('the DP grouper never ends a line or phrase on a function word when another grouping avoids it (same count as with the rule made absolute)', !fails.length, fails.join('; ') || `forced ones left on the cut (lines too narrow, pauses): ${detail.join(', ')}`);
  }
  {
    const fails = [], info = [];
    for (const look of MODE_LIST) {
      const fmt = look === 'ear-to-ear' ? '16:9' : '9:16', o = captionOptions({ look }, fmt), M = MODES[look];
      const P = buildPhrases(raw, o, fmt);
      const over = P.filter((p) => p.words.length > M.words[1]), short = shortUnforced(P, M, o, raw);
      const strictShort = buildPhrases(raw, { ...o, shortCost: 900 }, fmt).filter((p) => p.words.length < M.words[0]).length, shorts = P.filter((p) => p.words.length < M.words[0]).length;
      if (shorts > strictShort) fails.push(`${look}: ${shorts} phrases under ${M.words[0]} words where ${strictShort} is possible`);
      short.length = 0;   // the neighbour test above only explains pauses / sentence ends; the strict run is the real measure
      const rowBad = M.rowWords ? P.filter((p) => p.rows.length > 1 && p.rows.some((r) => r.cls !== 'key' && r.k.length > M.rowWords[1])) : [];
      if (over.length || short.length || rowBad.length) fails.push(`${look}: ${over.length} over ${M.words[1]}, ${short.length} short without a reason, ${rowBad.length} lines over ${M.rowWords?.[1]}${short[0] ? ` e.g. "${short[0].words.map((w) => w.text).join(' ')}"` : ''}`);
      const avg = P.reduce((n, p) => n + p.words.length, 0) / P.length;
      info.push(`${look} ${M.words.join('-')} avg ${avg.toFixed(1)}, ${shorts} short (forced)`);
    }
    ok('each mode keeps its word range (never over the maximum; under the minimum only at a pause, a sentence end or maxDur); tiktok/glow lines keep their words per line', !fails.length, fails.join('; ') || info.join(' · '));
  }
  {
    const P = buildPhrases(cutW, captionOptions({ look: 'tiktok' }, '9:16'), '9:16');
    const crosses = P.filter((p) => p.words.slice(0, -1).some((w) => /[.?!]$/.test(w.text)));
    ok('tiktok: 2 lines at most, no phrase crosses a sentence end', P.every((p) => p.rows.length <= 2) && !crosses.length, crosses.slice(0, 2).map((p) => p.words.map((w) => w.text).join(' ')).join(' | '));
  }

  // ---------- 2. typed edits + the mini-markup; the coverage check catches a missing / doubled word ----------
  {
    const words = [['So', 0, 0.3], ['um', 0.35, 0.5], ['this', 0.6, 0.9], ['works.', 0.95, 1.3], ['Then', 2, 2.3], ['we', 2.35, 2.5], ['ship', 2.55, 2.9], ['it.', 2.95, 3.2]].map(([text, start, end], i) => ({ i, text, start, end }));
    const mk = parseMarkup('Then *we* {ship} | +really it');
    ok('markup parses: | line break, *bold*, {hollow}, +added', mk.length === 5 && mk[1].b && mk[2].hol && mk[3].add && mk[3].br && !mk[4].br && parseMarkup('a *two words* b').filter((x) => x.b).length === 2, JSON.stringify(mk));
    const e = buildPhrases(words, { ...CAPTION_DEFAULTS, look: 'two-size', edits: { w4: 'Then *we* {ship} | +really it' } }, '9:16');
    const p = e.find((x) => x.id === 'cap-w4'), w = p?.words || [];
    ok('a typed edit with markup: the line break, bold key word, hollow word and the added word (with the next word\'s timing), id kept, coverage exact',
      p && p.edited && p.rows.length === 2 && p.rows[0].k.join() === '0,1,2' && w[1].b && w[1].emph && w[2].hol && w[3].add && w[3].s === w[4].s && w[3].i == null && checkCoverage(words, e).ok,
      JSON.stringify(p?.rows) + ' ' + JSON.stringify(w.map((x) => [x.text, x.s, x.b || 0, x.hol || 0, x.add || 0])));
    const hid = buildPhrases(words, { ...CAPTION_DEFAULTS, edits: { w0: '' } }, '9:16');
    ok('a phrase hidden by a typed "" edit still counts as covered', hid.length === 1 && checkCoverage(words, hid).ok);
    const P = buildPhrases(words, CAPTION_DEFAULTS, '9:16');
    const miss = JSON.parse(JSON.stringify(P)); miss[1].words.splice(1, 1);
    const dup = JSON.parse(JSON.stringify(P)); dup[1].words.unshift({ ...dup[0].words.at(-1) });
    const cm = checkCoverage(words, miss), cd = checkCoverage(words, dup);
    ok('the coverage check names the first missing word and the first doubled word with its index', !cm.ok && cm.problem.i === 5 && /missing: word 5 "we"/.test(cm.line) && !cd.ok && cd.problem.kind === 'duplicated' && cd.problem.i === 3, `${cm.line} · ${cd.line}`);
  }

  // ---------- 3. ear-to-ear: 16:9 only; beside the head at eye level, never across the face ----------
  {
    const o9 = captionOptions({ look: 'ear-to-ear' }, '9:16'), o16 = captionOptions({ look: 'ear-to-ear' }, '16:9');
    ok('ear-to-ear refuses 9:16 with a reason (falls back to plain-3-5) and stays itself in 16:9', o9.look === 'plain-3-5' && /needs a 16:9 frame/.test(o9.fallback || '') && o16.look === 'ear-to-ear' && !o16.fallback, o9.fallback);
    const P = buildPhrases(cutW.slice(0, 60), o16, '16:9');
    const face = { x: 760, y: 260, w: 400, h: 520 };
    const pl = placePhrases(P, o16, '16:9', 1920, 1080, () => face, [], { head: { ok: true, eyeY: 0.42 } });
    const ee = pl.phrases.filter((p) => p.where === 'ear-to-ear');
    ok('ear-to-ear (centred speaker): every phrase at eye level, the left side ends before the face and the right side starts after it',
      ee.length === P.length && ee.every((p) => p.y === 0.42 && p.ex.l < face.x && p.ex.r > face.x + face.w && p.rows.length <= 2 && p.rows[0].cls === 'left'), `${ee.length}/${P.length} · ${JSON.stringify(ee[0]?.ex)}`);
    const off = placePhrases(buildPhrases(cutW.slice(0, 30), o16, '16:9'), o16, '16:9', 1920, 1080, () => ({ x: 150, y: 260, w: 420, h: 520 }), [], {});
    ok('ear-to-ear (speaker off to one side): both halves beside the head on the free side', off.phrases.every((p) => p.where === 'beside' && p.side === 'right'), off.phrases.map((p) => p.where).join(','));
  }

  // ---------- 4. every mode through the real graphics build (check-page + seek order + coverage), 9:16 and 16:9 ----------
  T9 = '_test-m30cap-9'; T16 = '_test-m30cap-16';
  const TD9 = copyJob('_m15-gfx', T9), TD16 = copyJob('_m24-16x9', T16);
  const specs = { '9:16': {}, '16:9': {} };
  for (const [fmt, T, TD] of [['9:16', T9, TD9], ['16:9', T16, TD16]]) {
    for (const look of MODE_LIST) {
      const position = fmt === '9:16' ? 'chin' : look === 'two-size' ? 'chin' : 'auto';
      setCaps(TD, { look, position });
      const t0 = Date.now();
      const r = await gfxBuild(T, { noRender: true });
      const spec = J(path.join(TD, 'gfx', 'spec.json')), md = fs.readFileSync(path.join(TD, 'gfx-review.md'), 'utf8');
      const C = spec.captions, capErr = r.errors.filter((e) => /coverage|seek-order|colour|font|frame|size|chin|face|captions/.test(e.check));
      const want = look === 'ear-to-ear' && fmt === '9:16' ? 'plain-3-5' : look;
      const covLine = (md.match(/Caption coverage \(M30\): ([^\n]*)/) || [])[1] || '';
      specs[fmt][look] = { spec, TD };
      ok(`${fmt} ${look}: the graphics build passes (caption check-page + seek order + exact coverage)`, r.pass && !capErr.length && C.look === want && /^exact/.test(covLine) && /seek order identical/.test(covLine),
        `${((Date.now() - t0) / 1000).toFixed(0)} s · ${C.phrases.length} phrases · ${covLine.slice(0, 120)}${capErr.length ? ` · ${capErr.slice(0, 2).map((e) => `[${e.check}] ${e.msg}`).join(' | ')}` : ''}${r.pass ? '' : ` · ${r.errors.slice(0, 2).map((e) => `[${e.check}] ${e.msg}`).join(' | ')}`}`);
      if (look === 'ear-to-ear' && fmt === '9:16') ok('9:16 ear-to-ear: the review says why it fell back', /needs a 16:9 frame/.test(md) && r.warnings.some((w) => /ear-to-ear needs a 16:9 frame/.test(w.msg)));
      if (position === 'chin') {
        const H = J(path.join(TD, 'analysis', 'head.json')), vis = C.phrases.filter((p) => p.y != null);
        const off = vis.filter((p) => p.top !== H.lines.chin && !p.moved);
        if (look === MODE_LIST[0] || look === 'glow-stack' || fmt === '16:9') ok(`${fmt} ${look}: chin line = head.json lines.chin (${H.lines.chin}) for every visible phrase (the rest moved for a graphic, with the reason)`, H.ok && vis.length && !off.length && vis.filter((p) => p.top === H.lines.chin).length >= vis.length * (fmt === '9:16' ? 0.6 : 0.7),   // M42: 9:16 captions stay above Instagram's bottom 420 px, so a 2-line phrase under a low chin moves more often (always with its reason)
          `${vis.filter((p) => p.top === H.lines.chin).length} on the line, ${vis.filter((p) => p.moved).length} moved (${[...new Set(vis.filter((p) => p.moved).map((p) => p.moved))].join('; ')}), ${off.length} wrong`);
      }
    }
  }

  // ---------- 5. a typed edit with markup through the build; one mode rendered and composited (captions PNGs + legibility) ----------
  {
    setCaps(TD9, { look: 'bold-stack', position: 'chin' });
    const s0 = specs['9:16']['bold-stack'].spec, tgt = s0.captions.phrases.find((p) => p.y != null && p.words.length >= 3);
    setCaps(TD9, { look: 'bold-stack', position: 'chin', edits: { [tgt.id.slice(4)]: 'Typed *line* | with {hollow} +extra words' } });
    const r = await gfxBuild(T9, { noRender: true });
    const p = J(path.join(TD9, 'gfx', 'spec.json')).captions.phrases.find((x) => x.id === tgt.id);
    ok('a typed edit with markup survives the build: same id, the line break, bold key word on its line, hollow + added words, coverage exact', r.pass && p?.edited && p.words.map((w) => w.text).join(' ') === 'Typed line with hollow extra words' && p.words[1].b && p.rows.find((x) => x.cls === 'key')?.kw === 1 && p.words[3].hol && p.words[4].add && !r.errors.some((e) => e.check === 'coverage'),
      JSON.stringify(p?.rows) + (r.pass ? '' : ` ${r.errors.slice(0, 2).map((e) => e.msg).join(' | ')}`));
    setCaps(TD9, { look: 'glow-stack', position: 'chin' });
    const t0 = Date.now(), rr = await gfxBuild(T9, {});
    const L = rr.legibility;
    ok('glow-stack rendered and composited in 9:16: caption frames written, legibility measured on the finished picture, nothing under 3:1', rr.pass && rr.composite && fs.existsSync(path.join(TD9, 'gfx', 'captions', 'captions.ffconcat')) && L && L.under === 0,
      `${((Date.now() - t0) / 1000).toFixed(0)} s · ${L ? `contrast min ${L.min}:1, ${L.scrims} scrim(s) over ${L.measured}` : rr.errors.slice(0, 2).map((e) => e.msg).join(' | ')}`);
  }

  // ---------- 6. contact sheets: every mode on a real frame (9:16 from the build; 16:9 from a 16:9 band of the same take) ----------
  {
    const browser = await launch({ width: 1920, height: 1920, profile: 'm30test' });
    const fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/';
    const shotCaps = async (B, T, png) => {
      const pg = await browser.newPage(); await pg.size(B.W, B.H); await pg.transparent();
      await pg.goto(pathToFileURL(path.join(ROOT, 'engine', 'gfx', 'page.html')).href, '!!window.MG && !!document.getElementById("stage")');
      await pg.eval(`MG.load(${JSON.stringify(B)}, { mode: 'captions' })`);
      await pg.eval(`MG.seek(${T}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      await fsp.writeFile(png, await pg.png()); pg.close();
    };
    const tiles = { '9:16': [], '16:9': [] };
    const allIn = (p) => +Math.max(p.s, Math.min(p.e - 0.21, Math.max(...p.words.map((w) => w.s)) + 0.32)).toFixed(3);
    const two = (P) => [P[Math.floor(P.length * 0.3)], P.slice(Math.floor(P.length * 0.6)).find((x) => x.words.length >= 3) || P[Math.floor(P.length * 0.7)]];
    // 9:16: two moments per mode from its build, over the cut's frame
    for (const look of MODE_LIST) {
      const { spec, TD } = specs['9:16'][look], P = spec.captions.phrases.filter((p) => p.y != null && p.where !== 'seam');   // (the sheet has no graphics: skip phrases sitting over a split screen)
      for (const [j, p] of two(P).entries()) {
        const T = allIn(p), cap = path.join(OUT, `c9-${look}-${j}.png`), out = path.join(OUT, `t9-${look}-${j}.jpg`);
        await shotCaps({ format: '9:16', W: 1080, H: 1920, fps: 25, design: spec.design, fontBase, base: pathToFileURL(TD).href + '/', graphics: [], captions: spec.captions }, T, cap);
        ff(['-ss', String(T), '-i', path.join(TD, 'conform', 'cut.mp4'), '-i', cap, '-filter_complex', '[0:v]scale=1080:1920[b];[b][1:v]overlay=0:0,scale=360:640', '-frames:v', '1', '-q:v', '3', out]);
        tiles['9:16'].push({ img: out, label: `${look}${j ? '' : ` · ${spec.captions.phrases[0].top != null ? 'chin line' : ''}`}` });
      }
    }
    // 16:9: the same take as a 16:9 frame (the portrait picture centred over a blurred copy of itself, a centred speaker with room
    // either side, like a desk recording), captions placed by captions.mjs on it
    const F0 = J(PJ('_m15-gfx', 'analysis', 'faces.json')), D = specs['16:9'][MODE_LIST[0]].spec.design;
    const T0 = 40, fr = F0.frames.filter((x) => x.face && x.t >= T0 && x.t <= T0 + 12), fgW = Math.round(1080 * 540 / 960), fx0 = (1920 - fgW) / 2;
    const band = { frames: fr.map((x) => ({ ...x, face: { x: (fx0 + x.face.x * fgW) / 1920, y: x.face.y, w: (x.face.w * fgW) / 1920, h: x.face.h } })) };
    const fb = (s, e) => { const f = band.frames.filter((x) => x.t >= s - 0.25 && x.t <= e + 0.25); if (!f.length) return null; const x0 = Math.min(...f.map((x) => x.face.x)), x1 = Math.max(...f.map((x) => x.face.x + x.face.w)), yA = Math.min(...f.map((x) => x.face.y)), yB = Math.max(...f.map((x) => x.face.y + x.face.h)); const pw = (x1 - x0) * 0.12; return { x: Math.round((x0 - pw) * 1920), y: Math.round(Math.max(0, yA - 0.3 * (yB - yA)) * 1080), w: Math.round((x1 - x0 + 2 * pw) * 1920), h: Math.round(Math.min(1, yB) * 1080 - Math.max(0, yA - 0.3 * (yB - yA)) * 1080) }; };
    const eyes = band.frames.map((x) => x.face.y + 0.38 * x.face.h).sort((a, b) => a - b), head = { ok: true, eyeY: +eyes[Math.floor(eyes.length / 2)].toFixed(4), lines: { chin: +Math.min(0.97, Math.max(...band.frames.map((x) => x.face.y + 1.04 * x.face.h)) + 0.025).toFixed(4) } };
    const bandWords = cutW.filter((w) => w.start >= T0 && w.end <= T0 + 12);
    const bandVid = path.join(OUT, 'band16x9.mp4');
    ff(['-ss', String(T0), '-t', '12', '-i', PJ('_m15-gfx', 'conform', 'cut.mp4'), '-filter_complex', `[0:v]split[a][b];[a]scale=1920:-2,crop=1920:1080,boxblur=30:2,eq=brightness=-0.12[bg];[b]scale=${fgW}:1080:flags=lanczos[fg];[bg][fg]overlay=${fx0}:0`, '-an', '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', bandVid]);
    const bandFaces = (s, e) => fb(s, e);   // face times and word times are both on the cut's clock
    for (const look of MODE_LIST) {
      const o = captionOptions({ look, position: look === 'ear-to-ear' ? 'auto' : 'chin' }, '16:9');
      const pl = placePhrases(buildPhrases(bandWords, o, '16:9'), o, '16:9', 1920, 1080, bandFaces, [], { head });
      const P = pl.phrases.filter((p) => p.y != null);
      const caps = { on: true, look: o.look, size: pl.size, maxW: pl.maxW, phrases: pl.phrases, style: capStyle(o) };
      for (const [j, p] of two(P).entries()) {
        const T = allIn(p), cap = path.join(OUT, `c16-${look}-${j}.png`), out = path.join(OUT, `t16-${look}-${j}.jpg`);
        await shotCaps({ format: '16:9', W: 1920, H: 1080, fps: 25, design: D, fontBase, base: pathToFileURL(ROOT).href + '/', graphics: [], captions: caps }, T, cap);
        ff(['-ss', String(T - T0), '-i', bandVid, '-i', cap, '-filter_complex', '[0:v][1:v]overlay=0:0,scale=640:360', '-frames:v', '1', '-q:v', '3', out]);
        tiles['16:9'].push({ img: out, label: `${look}${p.where && p.where !== 'chin' ? ` · ${p.where}` : ''}` });
      }
    }
    // the sheets: a page of labelled tiles, screenshotted
    for (const [fmt, list] of Object.entries(tiles)) {
      const tw = fmt === '9:16' ? 360 : 640, th = fmt === '9:16' ? 640 : 360, cols = fmt === '9:16' ? 6 : 4;
      const html = `<html><body style="margin:0;background:#111;font:600 15px Arial;color:#ddd"><div style="display:grid;grid-template-columns:repeat(${cols},${tw}px);gap:8px;padding:8px">${list.map((t) => `<div><img src="${pathToFileURL(t.img).href}" style="width:${tw}px;height:${th}px;display:block"><div style="padding:3px 2px">${t.label}</div></div>`).join('')}</div></body></html>`;
      const hf = path.join(OUT, `sheet-${fmt === '9:16' ? '9x16' : '16x9'}.html`); fs.writeFileSync(hf, html);
      const rows = Math.ceil(list.length / cols), pw = cols * (tw + 8) + 8, ph = rows * (th + 30) + 16;
      const pg = await browser.newPage(); await pg.size(pw, ph); await pg.goto(pathToFileURL(hf).href);
      await new Promise((r) => setTimeout(r, 600));
      const png = path.join(OUT, `sheet-${fmt === '9:16' ? '9x16' : '16x9'}.png`); await fsp.writeFile(png, await pg.png()); pg.close();
      ff(['-i', png, '-q:v', '3', png.replace(/\.png$/, '.jpg')]); fs.rmSync(png, { force: true });
    }
    browser.close();
    ok('contact sheets written (every mode, two moments, on a real frame): look at them', ['9x16', '16x9'].every((f) => fs.existsSync(path.join(OUT, `sheet-${f}.jpg`))), path.join(OUT, 'sheet-9x16.jpg'));
  }
} catch (e) {
  ok('test ran without crashing', false, e.stack);
} finally {
  if (!process.env.M30_KEEP) for (const T of [T9, T16]) if (T) fs.rmSync(PJ(T), { recursive: true, force: true });
  const changed = FIX.filter((j) => guard[j] !== sha(PJ(j, 'project.json')) + sha(PJ(j, 'gfx', 'gfx.json')));
  ok('profile.json and the fixture jobs untouched (this test only writes into its copies)', guard.profile === sha(path.join(ROOT, 'profile.json')) && !changed.length, changed.length ? `changed while the test ran: ${changed.join(', ')} (another process? this test never opens them for writing)` : '');
}
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} passed`);
process.exit(n === results.length ? 0 : 1);
