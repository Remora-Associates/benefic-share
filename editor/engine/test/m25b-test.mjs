// M25 (Studio half): the Brand page (interview one question at a time, the brand kit, client kits, your B-roll), the
// font / brand-file routes, a client kit on one job from the Guide's API, and the Visuals step's found pictures + library.
//   node engine/test/m25b-test.mjs
// Runs its OWN Studio on port 50391 with BENEFIC_BROLL_DIR pointing at a throwaway library (.cache/tmp/m25b-lib), so the
// real B-roll index is never touched; .cache/studio.json is put back byte-exact afterwards (the main Studio keeps running).
// Throwaway: kit assets/kits/zz-m25b-test, job projects/_test-m25b (a copy of _m15-gfx: conform/ and every written file
// copied, only proxies/ + analysis media hard-linked), .cache/tmp/m25b-*. profile.json is checked byte-identical at the end.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const PORT = 50391, BASE = `http://127.0.0.1:${PORT}`;
const api = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, type: r.headers.get('content-type') || '', j: await r.clone().json().catch(() => ({})), len: (await r.arrayBuffer().catch(() => new ArrayBuffer(0))).byteLength }; };
const OUT = path.join(ROOT, '.cache', 'tmp', 'm25b'); fs.mkdirSync(OUT, { recursive: true });
const LIB = path.join(ROOT, '.cache', 'tmp', 'm25b-lib'), FOOT = path.join(ROOT, '.cache', 'tmp', 'm25b-footage');
const KIT = 'zz-m25b-test', KD = path.join(ROOT, 'assets', 'kits', KIT);
const T = '_test-m25b', TD = path.join(ROOT, 'projects', T);
const PROFILE = path.join(ROOT, 'profile.json'), STATE = path.join(ROOT, '.cache', 'studio.json');
const J = (rel) => JSON.parse(fs.readFileSync(path.join(TD, rel), 'utf8'));
const W = (rel, v) => { fs.mkdirSync(path.dirname(path.join(TD, rel)), { recursive: true }); fs.writeFileSync(path.join(TD, rel), JSON.stringify(v, null, 2)); };
const kitJson = () => JSON.parse(fs.readFileSync(path.join(KD, 'kit.json'), 'utf8'));
const ff = (args) => spawnSync('ffmpeg', ['-v', 'error', '-y', ...args]).status === 0;

const profileBefore = fs.existsSync(PROFILE) ? fs.readFileSync(PROFILE) : null;
const stateBefore = fs.existsSync(STATE) ? fs.readFileSync(STATE) : null;
const inboxBefore = fs.readdirSync(path.join(ROOT, 'inbox')).join('|');
const fontsBefore = fs.readdirSync(path.join(ROOT, 'assets', 'fonts')).join('|');

function copyJob() {
  fs.rmSync(TD, { recursive: true, force: true });
  const SRC = path.join(ROOT, 'projects', '_m15-gfx');
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);   // never link a file a command writes
  const walk = (from, to, rel = '') => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && ['qa', 'exports', 'review'].includes(e.name)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      if (e.isDirectory()) walk(a, b, r); else if (LINK(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b);
    }
  };
  walk(SRC, TD);
  const pj = J('project.json'); pj.job = T; W('project.json', pj);
}

let srv = null, B = null;
try {
  // ---------- setup: a throwaway library + footage, our own Studio on it ----------
  for (const d of [LIB, FOOT]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
  fs.rmSync(KD, { recursive: true, force: true });
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-t', '2', '-pix_fmt', 'yuv420p', path.join(FOOT, 'city-street-traffic.mp4')]);
  ff(['-f', 'lavfi', '-i', 'color=c=0x6b4a2b:size=640x480', '-frames:v', '1', path.join(FOOT, 'coffee-cup-on-desk.jpg')]);
  srv = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'server.mjs'), '--port', String(PORT)], { cwd: ROOT, env: { ...process.env, BENEFIC_BROLL_DIR: LIB }, stdio: 'ignore' });
  let up = false; for (let i = 0; i < 60 && !up; i++) { await sleep(250); try { up = (await (await fetch(`${BASE}/api/ping`)).json()).port === PORT; } catch {} }
  if (!up) throw new Error('the test Studio did not start');
  if (stateBefore) fs.writeFileSync(STATE, stateBefore);   // the main Studio stays the one benefic / the MCP talk to

  // ---------- 1. routes: kits, brand state, fonts, brand files ----------
  const nk = await api('POST', '/api/kits', { id: KIT, name: 'M25b Test' });
  ok('POST /api/kits makes a client kit (assets/kits/<id>/kit.json) and lists it', nk.status === 200 && fs.existsSync(path.join(KD, 'kit.json')) && nk.j.kits.some((k) => k.id === KIT), JSON.stringify(nk.j.kit));
  const bs = await api('GET', `/api/brand?kit=${KIT}`);
  ok('GET /api/brand?kit= gives the report, the interview (next question) and the kits', bs.status === 200 && bs.j.interview?.next?.id === 'creatorName' && bs.j.checks?.length === 4 && bs.j.kits.some((k) => k.id === KIT), `next ${bs.j.interview?.next?.id}`);
  const fl = await api('GET', '/api/brand/fonts?q=instrument');
  ok('GET /api/brand/fonts lists the fonts on this PC with their styles (no file paths sent)', fl.status === 200 && fl.j.families.some((f) => f.family === 'Instrument Serif') && !JSON.stringify(fl.j).includes('.ttf'), `${fl.j.total} families`);
  const f1 = await api('GET', '/api/brand/font?family=Instrument%20Serif');
  const f2 = await api('GET', '/api/brand/font?family=Instrument%20Serif&style=Italic');
  const f3 = await api('GET', `/api/brand/font?family=${encodeURIComponent('C:\\Windows\\win.ini')}`);
  const f4 = await api('GET', `/api/brand/font?family=${encodeURIComponent('../../profile.json')}`);
  const f5 = await api('GET', '/api/brand/font?family=Instrument%20Serif&style=..%2F..%2Fsettings.json');
  ok('the font route serves a font that is on the PC (and a named style), refuses anything it does not list', f1.status === 200 && /font\//.test(f1.type) && f1.len > 10000 && f2.status === 200 && f3.status === 404 && f4.status === 404 && f5.status === 404, `${f1.status} ${f1.type} ${f1.len}B · italic ${f2.status} · path ${f3.status} ${f4.status} ${f5.status}`);
  const b1 = await api('GET', '/api/brand/file?path=assets/brand/turtle.svg');
  const b2 = await api('GET', `/api/brand/file?path=${encodeURIComponent('assets/brand/../../profile.json')}`);
  const b3 = await api('GET', `/api/brand/file?path=${encodeURIComponent('assets/kits/../../settings.json')}`);
  const b4 = await api('GET', '/api/brand/file?path=engine/studio/server.mjs');
  const b5 = await api('GET', `/api/brand/file?path=${encodeURIComponent(path.join(ROOT, 'settings.json'))}`);
  ok('the brand-file route serves assets/brand + kits + B-roll sheets only; ".." and other folders are refused', b1.status === 200 && b2.status === 403 && b3.status === 403 && b4.status === 403 && b5.status === 403, `${b1.status} ${b2.status} ${b3.status} ${b4.status} ${b5.status}`);
  const noHdr = await fetch(`${BASE}/api/brand/answer`, { method: 'POST', body: JSON.stringify({ id: 'creatorName', value: 'x', kit: KIT }) });
  ok('a POST without the x-benefic header is refused', noHdr.status === 403);

  // ---------- 2. the library: index in the background, search, sheets ----------
  const ix = await api('POST', '/api/broll/index', { dirs: [FOOT] });
  let sum = null; for (let i = 0; i < 120; i++) { await sleep(500); sum = (await api('GET', '/api/broll')).j; if (!sum.indexing?.running) break; }
  ok('POST /api/broll/index runs in the background and GET /api/broll reports the result', ix.j.started && sum.clips === 2 && sum.videos === 1 && sum.images === 1 && sum.undescribed === 2 && fs.existsSync(path.join(LIB, 'index.json')), JSON.stringify({ clips: sum.clips, undescribed: sum.undescribed, batches: sum.batches, err: sum.indexing?.error }));
  const sr = await api('GET', `/api/broll/search?q=${encodeURIComponent('busy city street')}&job=${T}`);
  const top = sr.j.results?.[0];
  const sh = top?.sheetUrl ? await api('GET', top.sheetUrl) : { status: 0 };
  ok('GET /api/broll/search finds the clip by its words and its sheet is served', sr.status === 200 && top?.name === 'city-street-traffic.mp4' && top.ref === `lib:${top.id}` && sh.status === 200 && /image\/jpeg/.test(sh.type) && !('path' in top), `${top?.name} ${top?.score} · sheet ${sh.status}`);

  // ---------- 3. the Brand page: the interview through the UI on the throwaway kit ----------
  B = await openBrowser({ width: 1500, height: 1100, port: 9343 });
  await B.go(`${BASE}/#/brand/${KIT}`);
  await B.until("document.querySelector('#page-brand .br-q')", 15000);
  const q1 = await B.js("const q = document.querySelector('#page-brand .br-q'); return { id: q.dataset.q, step: q.querySelector('.br-step').textContent, text: q.querySelector('.br-qtext').textContent, kits: [...document.querySelectorAll('#brKits .fx-chip')].map((x) => x.textContent.trim()) }");
  ok('the Brand page renders the interview: one question with its progress, and the kit switcher', q1.id === 'creatorName' && q1.step === '1 of 13' && /name do you go by/.test(q1.text) && q1.kits.includes('Your brand') && q1.kits.includes('M25b Test') && q1.kits.includes('New client kit'), JSON.stringify(q1));
  await B.js("const i = document.querySelector('#qVal'); i.value = 'Test Person'; document.querySelector('#qSave').click()");
  await B.until("document.querySelector('#page-brand .br-q')?.dataset.q === 'handle'", 10000);
  ok('answering in the page saves it to the kit straight away and moves to the next question', kitJson().brand.creatorName === 'Test Person' && await B.js("return document.querySelector('.br-q').dataset.q") === 'handle', `creatorName=${kitJson().brand.creatorName}`);
  await B.js("document.querySelector('#qVal').value = 'testperson'; document.querySelector('#qSave').click()");
  await B.until("document.querySelector('#page-brand .br-q')?.dataset.q === 'platform'", 10000);
  await B.js("[...document.querySelectorAll('#qVal button')].find((b) => b.dataset.v === 'tiktok').click(); document.querySelector('#qSave').click()");
  await B.until("document.querySelector('#page-brand .br-q')?.dataset.q === 'niche'", 10000);
  ok('a text answer is normalised (@handle) and a choice chip is saved', kitJson().brand.handle === '@testperson' && kitJson().brand.platform === 'tiktok', `${kitJson().brand.handle} ${kitJson().brand.platform}`);
  // colour: reopen it from the Answers list, type a hex, save
  await B.js("document.querySelector('.br-ans[data-q=accent]').click()");
  await B.until("document.querySelector('.br-q')?.dataset.q === 'accent' && document.querySelector('#qColor')", 5000);
  await B.js("const v = document.querySelector('#qVal'); v.value = '#1f8a70'; v.dispatchEvent(new Event('input')); document.querySelector('#qSave').click()");
  await B.until("document.querySelector('.br-q')?.dataset.q === 'niche'", 10000);
  ok('clicking an answer reopens that question; a colour saves as #RRGGBB and the swatches show it', kitJson().design.colors.accent === '#1F8A70' && await B.js("return [...document.querySelectorAll('.br-swatch span')].some((s) => s.textContent === '#1F8A70')"), kitJson().design.colors.accent);
  // font: reopen the headline font, search, every visible name drawn in its own face, pick one
  await B.js("document.querySelector('.br-ans[data-q=display]').click()");
  await B.until("document.querySelectorAll('#qFonts .br-font').length > 20", 15000);
  await B.js("const q = document.querySelector('#qFontQ'); q.value = 'instrument'; q.dispatchEvent(new Event('input'))");
  await B.until("document.querySelector('#qFonts .br-font[data-family=\"Instrument Serif\"]')", 5000); await sleep(1500);
  const fp = await B.js("const b = document.querySelector('#qFonts .br-font[data-family=\"Instrument Serif\"]'); const ff = getComputedStyle(b.querySelector('.nm')).fontFamily; return { ff, loaded: document.fonts.check('16px ' + ff.split(',')[0]), sample: b.querySelector('.smp').textContent }");
  await B.shot(path.join(OUT, 'brand-interview.png'));
  await B.js("document.querySelector('#qFonts .br-font[data-family=\"Instrument Serif\"]').click(); document.querySelector('#qSave').click()");
  await B.until("document.querySelector('.br-q')?.dataset.q !== 'display'", 10000); await sleep(500);
  ok('the font picker lists the fonts on this PC, each name in its own face (loaded lazily) with a sample in the brand name; picking one saves it', /^['"]?bf-\d+/.test(fp.ff) && fp.loaded && /M25b Test/.test(fp.sample) && kitJson().design.fonts.display?.family === 'Instrument Serif', JSON.stringify(fp));
  // logo: drop a PNG on "for dark backgrounds" (the upload route), then it shows on the kit view
  ff(['-f', 'lavfi', '-i', 'color=c=white:size=240x80', '-frames:v', '1', path.join(LIB, 'logo.png')]);
  const lg = await fetch(`${BASE}/api/brand/logo?kit=${KIT}&which=dark&name=logo.png`, { method: 'POST', headers: { 'x-benefic': '1' }, body: fs.readFileSync(path.join(LIB, 'logo.png')) });
  const lj = await lg.json();
  const lbad = await fetch(`${BASE}/api/brand/logo?kit=${KIT}&which=light&name=evil.exe`, { method: 'POST', headers: { 'x-benefic': '1' }, body: 'x'.repeat(100) });
  ok('a logo upload is saved into the kit (assets/kits/<id>/logo-dark.png) and anything not a picture is refused', lg.status === 200 && lj.logo?.dark === `assets/kits/${KIT}/logo-dark.png` && fs.existsSync(path.join(KD, 'logo-dark.png')) && lbad.status === 400 && !fs.readdirSync(path.join(ROOT, '.cache', 'tmp')).some((f) => /^logo-\d+-/.test(f)), `${lg.status} ${lj.logo?.dark} · bad ${lbad.status}`);
  await B.go(`${BASE}/#/brand`); await sleep(300); await B.go(`${BASE}/#/brand/${KIT}`);
  await B.until("document.querySelector('#brKit .br-logoshow img')?.naturalWidth > 0", 10000);
  const kv = await B.js("return { logos: [...document.querySelectorAll('#brKit .br-logoshow img')].map((i) => i.naturalWidth), checks: [...document.querySelectorAll('#brKit .br-verdict')].map((x) => x.textContent), hd: getComputedStyle(document.querySelector('#brKit .br-fontshow .hd')).fontFamily, l3: document.querySelector('#brKit .br-l3').textContent, hook: !!document.querySelector('#brKit .br-hook'), cap: !!document.querySelector('#brKit .br-frame .br-cap') }");
  ok('the brand kit view: logo on light and dark, contrast chips, the headline in the display font, sample hook / caption / lower third', kv.logos.length === 2 && kv.logos.every((w) => w > 0) && kv.checks.length === 4 && kv.checks.every((c) => ['PASS', 'OK for big text', 'LOW'].includes(c)) && /Instrument Serif/.test(kv.hd) && /Test Person/.test(kv.l3) && /@testperson/.test(kv.l3) && kv.hook && kv.cap, JSON.stringify(kv));
  await B.js("document.querySelector('#brKit').scrollIntoView({ block: 'start' })"); await sleep(600);
  await B.shot(path.join(OUT, 'brand-kit.png'));
  // the B-roll section on the page: counts and a search with sheets
  await B.until("document.querySelector('#brSearch')", 8000);
  await B.js("const s = document.querySelector('#brSearch'); s.value = 'coffee'; s.dispatchEvent(new Event('input'))");
  await B.until("document.querySelector('#brResults .br-res img')?.naturalWidth > 0", 8000);
  const br = await B.js("return { stats: [...document.querySelectorAll('.br-bstats b')].map((b) => b.textContent), res: [...document.querySelectorAll('#brResults .br-res b')].map((b) => b.textContent), line: document.querySelector('#brBroll').textContent.includes('batches of 10') }");
  ok('Your B-roll on the Brand page: counts, the batches-of-10 line, search results with their sheets', br.stats[0] === '2' && br.stats[3] === '2' && br.res[0] === 'coffee-cup-on-desk.jpg' && br.line, JSON.stringify(br));
  await B.js("document.querySelector('#brBroll').scrollIntoView({ block: 'start' })"); await sleep(400);
  await B.shot(path.join(OUT, 'brand-broll.png'));

  // ---------- 4. a client kit on ONE job (a throwaway copy) ----------
  copyJob();
  const st0 = J('project.json').stages.graphics.status;
  const k1 = await api('POST', `/api/job/${T}/kit`, { kit: KIT });
  const brief = spawnSync(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'brief', T], { cwd: ROOT, encoding: 'utf8' }).stdout || '';
  const ib = J('review/inbox.json').items.at(-1);
  ok('POST /api/job/<job>/kit puts the kit on the copy: graphics go stale, the brief shows BRAND client kit, Claude hears it', k1.status === 200 && k1.j.kit === KIT && k1.j.stale.includes('graphics') && J('project.json').kit === KIT && J('project.json').stages.graphics.status === 'stale' && brief.includes(`BRAND client kit "${KIT}"`) && ib.type === 'guided' && ib.summary.includes(KIT) && ib.summary.includes('stale: graphics'), `was ${st0} · stale ${k1.j.stale?.join(',')} · inbox "${ib?.summary?.slice(0, 90)}"`);
  const k2 = await api('POST', `/api/job/${T}/kit`, { kit: null });
  ok('setting it back to your own brand restores the stage as it was', k2.status === 200 && k2.j.kit === null && k2.j.restored.includes('graphics') && J('project.json').stages.graphics.status === st0 && !J('project.json').kit, `restored ${k2.j.restored?.join(',')} → ${J('project.json').stages.graphics.status}`);
  const gk = await api('GET', `/api/job/${T}/kit`);
  ok('GET /api/job/<job>/kit gives the job\'s kit and the kits to choose from', gk.status === 200 && gk.j.kit === null && gk.j.kits.some((k) => k.id === KIT));

  // ---------- 5. the Guide: Brand on the Look step, found pictures + library on the Visuals step ----------
  // B05 becomes a B-roll moment; the ledger is seeded with one found picture (no network)
  const bm = J('plan/beatmap.json'), tm = J('plan/beatmap.timed.json');
  for (const P of [bm, tm]) { const b = P.beats.find((x) => x.id === 'B05'); b.treatment = 'broll'; b.layout = 'full'; for (const k of ['items', 'count', 'kind', 'options', 'pick']) delete b[k]; b.broll = { query: 'city street' }; }
  W('plan/beatmap.json', bm); W('plan/beatmap.timed.json', tm);
  fs.mkdirSync(path.join(TD, 'assets', 'found', 'B05'), { recursive: true });
  ff(['-f', 'lavfi', '-i', 'testsrc=size=640x640', '-frames:v', '1', path.join(TD, 'assets', 'found', 'B05', '1-openverse.jpg')]);
  W('assets/assets.json', { benefic: 1, slots: { B05: { query: 'city street', at: new Date().toISOString(), pick: null, tried: ['openverse 1'], options: [{ id: 'B05-1', ref: 'assets/found/B05/1-openverse.jpg', file: 'assets/found/B05/1-openverse.jpg', tier: 'open', source: 'openverse', title: 'Test street', creator: 'someone', licence: 'CC BY 4.0', landing: 'https://example.org', w: 640, h: 640, kind: 'image' }] } } });
  const vis = await api('GET', `/api/job/${T}/visuals`);
  const m5 = vis.j.moments?.find((m) => m.id === 'B05');
  ok('GET visuals: a B-roll moment carries its asset, query and the found options with URLs the page can show', m5?.treatment === 'broll' && m5.query === 'city street' && m5.asset === null && m5.found?.options?.[0]?.url === `/media/${T}/assets/found/B05/1-openverse.jpg`, JSON.stringify(m5?.found?.options?.[0] || m5 || vis.j).slice(0, 200));
  await B.go(`${BASE}/#/review/${T}`);
  await B.until('window.__benefic?.S?.B', 20000);
  await B.js("window.__benefic.tab('guide')"); await B.until("document.querySelector('#guide .gd-steps')", 10000);
  await B.js("document.querySelector('#guide .gd-step[data-step=look]').click()");
  await B.until("document.querySelector('#lkKit') && !document.querySelector('#lkKit').disabled", 10000);
  const lk = await B.js("return [...document.querySelector('#lkKit').options].map((o) => o.value + '=' + o.textContent)");
  await B.js(`const s = document.querySelector('#lkKit'); s.value = '${KIT}'; s.dispatchEvent(new Event('change'))`);
  let kitOn = false; for (let i = 0; i < 20 && !kitOn; i++) { await sleep(250); kitOn = J('project.json').kit === KIT; }
  await B.until("/redo: graphics/.test(document.querySelector('#lkKitNote')?.textContent || '')", 8000);   // the page reloads once (the job changed); the note stays
  const note = await B.js("return document.querySelector('#lkKitNote').textContent + (document.querySelector('#toast .err') ? ' / error: ' + document.querySelector('#toast .err').textContent : '')");
  ok('Look step: the Brand select lists your brand + the kits; choosing one puts it on the job and says what gets redone', lk[0] === '=Your brand' && lk.some((x) => x.startsWith(`${KIT}=`)) && kitOn && /redo: graphics/.test(note), `${lk.join(' | ')} · "${note}"`);
  await api('POST', `/api/job/${T}/kit`, { kit: null });
  await B.until("document.querySelector('#guide .gd-steps')", 10000); await sleep(800);
  await B.js("document.querySelector('#guide .gd-step[data-step=visuals]').click()");
  await B.until("document.querySelector('.gd-moment[data-beat=B05] .gd-tile[data-fopt] img')?.naturalWidth > 0 && document.querySelector('.gd-moment[data-beat=B05] .gd-lib .gd-tile[data-lib]')", 15000);
  const vt = await B.js("const c = document.querySelector('.gd-moment[data-beat=B05]'); return { found: [...c.querySelectorAll('.gd-tile[data-fopt]')].map((t) => t.querySelector('.cap').textContent), lib: [...c.querySelectorAll('.gd-lib .gd-tile')].map((t) => t.dataset.lib), hunt: !!c.querySelector('.gd-hunt'), drop: !!c.querySelector('.gd-drop') }");
  ok('Visuals step: the found picture as a tile (source + licence), Find pictures, From your library tiles, the own-file drop zone still there', vt.found.length === 1 && /openverse/.test(vt.found[0]) && /CC BY/.test(vt.found[0]) && vt.lib[0] === top.id && vt.hunt && vt.drop, JSON.stringify(vt));
  await B.js("document.querySelector('.gd-moment[data-beat=B05] .gd-tile[data-fopt]').click()");
  let a1 = null; for (let i = 0; i < 20 && !a1; i++) { await sleep(250); a1 = J('plan/beatmap.json').beats.find((b) => b.id === 'B05').broll?.asset || null; }
  const on1 = await B.js("return document.querySelector('.gd-moment[data-beat=B05] .gd-tile[data-fopt]').classList.contains('on')");
  ok("clicking a found picture sets the beat's broll.asset in the copy's plan/beatmap.json and highlights it", a1 === 'assets/found/B05/1-openverse.jpg' && on1 && J('assets/assets.json').slots.B05.pick === 'B05-1', `${a1} on=${on1}`);
  await B.js("document.querySelector('.gd-moment[data-beat=B05] .gd-lib .gd-tile[data-lib]').click()");
  let a2 = null; for (let i = 0; i < 20; i++) { await sleep(250); a2 = J('plan/beatmap.json').beats.find((b) => b.id === 'B05').broll?.asset; if (a2?.startsWith('lib:')) break; }
  const ib2 = J('review/inbox.json').items.slice(-2).map((x) => x.summary);
  const libUse = JSON.parse(fs.readFileSync(path.join(LIB, 'index.json'), 'utf8')).clips.find((c) => c.id === top.id).uses;
  ok('clicking a library tile puts lib:<id> on the beat, logs the use, and Claude is told to re-run the plan stage', a2 === `lib:${top.id}` && libUse.some((u) => u.job === T && u.beat === 'B05') && ib2.every((s) => /re-run the plan stage/i.test(s)), `${a2} · ${ib2.map((s) => s.slice(0, 60)).join(' | ')}`);
  await B.js("document.querySelector('.gd-moment[data-beat=B05]').scrollIntoView({ block: 'center' })"); await sleep(400);
  await B.shot(path.join(OUT, 'visuals.png'));
  ok('no errors in the page console', !B.errors.length, B.errors.slice(0, 3).join(' | '));
}
catch (e) { ok('test ran to the end', false, e.stack); }
finally {
  if (B) B.close();
  if (srv) { srv.kill(); await sleep(800); }
  if (stateBefore) fs.writeFileSync(STATE, stateBefore); else fs.rmSync(STATE, { force: true });
  for (let i = 0; i < 10; i++) { try { fs.rmSync(TD, { recursive: true, force: true }); break; } catch { await sleep(1500); } }
  for (const d of [KD, LIB, FOOT]) fs.rmSync(d, { recursive: true, force: true });
  // the profile must be exactly as it was (nothing in this test writes it; if something did, put it back)
  const after = fs.existsSync(PROFILE) ? fs.readFileSync(PROFILE) : null;
  const same = profileBefore ? !!after && after.equals(profileBefore) : !after;
  if (!same) { if (profileBefore) fs.writeFileSync(PROFILE, profileBefore); else fs.rmSync(PROFILE, { force: true }); }
  ok('profile.json byte-identical after the test (or still absent)', same);
  ok('nothing in inbox/ changed, no font file added, throwaway kit / job / library removed', fs.readdirSync(path.join(ROOT, 'inbox')).join('|') === inboxBefore && fs.readdirSync(path.join(ROOT, 'assets', 'fonts')).join('|') === fontsBefore && !fs.existsSync(KD) && !fs.existsSync(TD) && !fs.existsSync(LIB));
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} passed`);
  process.exit(pass === results.length ? 0 : 1);
}
