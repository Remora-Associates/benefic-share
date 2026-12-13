// M25 (engine): brand profile + client kits + the personal B-roll library + the asset hunt ladder.   node engine/test/m25-test.mjs
// Done-when (docs/06-EDIT-STUDIO-PLAN.md): a script line finds the user's own clip; a beat gets 3 real image options with
// sources; a client kit changes one job's look and nothing else.
// Throwaway: kit assets/kits/_test-m25, job projects/_test-m25 (a COPY of _m15-gfx: outputs copied, never linked), a library
// in .cache/tmp/m25-test (BENEFIC_BROLL_DIR). profile.json, the fixtures and the real library are compared byte-for-byte.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, '.cache', 'tmp', 'm25-test');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
process.env.BENEFIC_BROLL_DIR = path.join(OUT, 'lib');   // before any engine import: the library lives here for this test
const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const cli = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT, env: process.env }); let o = '', e = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d)); p.on('close', (code) => resolve({ code, o, e })); });
const T = '_test-m25', TD = path.join(ROOT, 'projects', T), KIT = 'zz-test-m25';   // kit ids are slugs (no leading _)
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing');
const PROFILE = path.join(ROOT, 'profile.json'), REAL_LIB = path.join(ROOT, 'assets', 'broll', 'index.json');
const guard = { profile: sha(PROFILE), lib: sha(REAL_LIB), m15: sha(path.join(ROOT, 'projects', '_m15-gfx', 'project.json')), m15plan: sha(path.join(ROOT, 'projects', '_m15-gfx', 'plan', 'beatmap.json')), raw: sha(path.join(ROOT, 'projects', '_test-raw', 'project.json')) };
const fontsBefore = new Set(fs.readdirSync(path.join(ROOT, 'assets', 'fonts')));
const ff = (args) => spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8' });

function copyJob() {
  if (!process.env.M25_KEEP) fs.rmSync(TD, { recursive: true, force: true });   // M25_KEEP=1 leaves the copy to look at (delete projects/_test-m25 after)
  const SRC = path.join(ROOT, 'projects', '_m15-gfx');
  const LINK = (r) => r.startsWith('proxies/') || /^analysis\/.*\.(wav|mp4|jpg)$/.test(r);   // never link outputs (renders write in place)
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
  const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.job = T; delete pj.kit;
  if (!['done', 'approved'].includes(pj.stages?.graphics?.status)) pj.stages.graphics = { status: 'done', at: new Date().toISOString(), note: 'test: graphics finished (the fixture may be mid-check)' };   // the kit test needs finished graphics on the copy
  fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
}
/** Share of a frame's pixels near a colour (graphic over black). */
function share(mov, t, hex) {
  const png = path.join(OUT, `f-${crypto.randomBytes(3).toString('hex')}.raw`);
  ff(['-ss', String(t), '-i', mov, '-frames:v', '1', '-vf', 'scale=270:-2,format=rgb24', '-f', 'rawvideo', png]);
  if (!fs.existsSync(png)) return -1;
  const b = fs.readFileSync(png), [R, G, B] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let n = 0; for (let i = 0; i < b.length; i += 3) if (Math.abs(b[i] - R) + Math.abs(b[i + 1] - G) + Math.abs(b[i + 2] - B) < 70) n++;
  return n / (b.length / 3);
}

try {
  const B = await import('../lib/brand.mjs');
  const L = await import('../lib/broll.mjs');
  const A = await import('../lib/assets.mjs');

  // ---------- 1. colours, contrast, fonts ----------
  ok('contrast: white on black is 21:1, the default accent on the card passes for big text', B.contrast('#FFFFFF', '#000000') === 21 && B.contrast('#FF5A36', '#0E0F12') >= 3);
  const ck = B.contrastChecks({ ink: '#FFFFFF', paper: '#0E0F12', accent: '#FFE600', accent2: '#FFD23F' });
  ok('contrast checks flag white text on a yellow pill as LOW', ck.find((c) => c.fg === 'ink' && c.bg === 'accent').verdict === 'LOW', JSON.stringify(ck.map((c) => `${c.fg}/${c.bg} ${c.ratio}`)));
  const inter = B.fontNames(path.join(ROOT, 'assets', 'fonts', 'Inter-Variable.ttf'));
  ok('font names read from the file itself (Inter, variable)', inter?.family === 'Inter' && inter.variable, JSON.stringify(inter));
  const fams = await B.diskFonts();
  ok('fonts on this PC listed (Windows fonts + assets/fonts)', fams.length > 20 && fams.some((f) => f.family === 'Arial') && fams.some((f) => f.family === 'Inter'), `${fams.length} families`);
  const rc = B.rankColors(['body{color:#333;background:#fff} .btn{background:#1E88E5} .x{color:#1E88E6} .y{color:rgb(255, 87, 34)}'], ['#00A86B']);
  ok('site colours: the declared theme colour first, greys and near-duplicates dropped', rc[0] === '#00A86B' && rc.includes('#1E88E5') && !rc.includes('#1E88E6') && !rc.includes('#333333'), rc.join(' '));

  // ---------- 2. the interview, on a client kit (one question at a time, asked once) ----------
  fs.rmSync(path.join(B.KITS_DIR, KIT), { recursive: true, force: true });
  await B.newKit(KIT, { name: 'Test Client' });
  let iv = await B.interview({ kit: KIT });
  ok('a new kit starts at the first unasked question (the brand name was given)', iv.next?.id === 'creatorName' && iv.rows.find((r) => r.id === 'brandName').asked);
  let r = await B.answer('creatorName', 'Sam Rivera', { kit: KIT });
  ok('an answer is saved and the next question comes back', r.next?.id === 'handle', r.next?.id);
  await B.answer('handle', 'samrivera', { kit: KIT });
  await B.answer('platform', 'tiktok', { kit: KIT });
  let k = await B.readKit(KIT);
  ok('handle gets its @, the platform sets the safe zones', k.brand.handle === '@samrivera' && k.design.safe?.platform === 'tiktok');
  let threw = false; try { await B.answer('creatorName', null, { kit: KIT }); } catch { threw = true; }
  ok('a required question with no default cannot be skipped', threw);
  await B.answer('niche', 'small business money tips', { kit: KIT });
  await B.answer('website', null, { kit: KIT });
  await B.answer('accent', '00c853', { kit: KIT });
  await B.answer('accent2', '#ffd23f', { kit: KIT });
  k = await B.readKit(KIT);
  ok('optional question skipped; colours normalised into the design tokens', k.brand.asked.includes('website') && k.brand.website === undefined && k.design.colors.accent === '#00C853' && k.design.colors.accent2 === '#FFD23F');
  const segoe = fams.find((f) => f.family === 'Segoe UI') ? 'Segoe UI' : 'Arial';
  await B.answer('display', segoe, { kit: KIT });
  k = await B.readKit(KIT);
  const ffiles = (k.design.fontFiles || []).map((x) => x.file);
  ok(`a font from the PC (${segoe}) becomes usable: copied into assets/fonts + listed in fontFiles; headline + body use it`, k.design.fonts.display.family === segoe && k.design.fonts.text.family === segoe && ffiles.length && ffiles.every((f) => fs.existsSync(path.join(ROOT, 'assets', 'fonts', f))), ffiles.join(', '));
  threw = false; try { await B.answer('display', 'No Such Font Family 123', { kit: KIT }); } catch { threw = true; }
  ok('a font that is not on the PC is refused (with close matches)', threw);
  iv = await B.interview({ kit: KIT });
  ok('asked questions are not asked again', iv.next?.id === 'caption', iv.next?.id);

  // ---------- 3. a website's colours + logo ----------
  try {
    const s = await B.scanSite('https://www.python.org', path.join(OUT, 'site'));
    ok('a real website: its brand colours (python.org yellow + blue) and logo files', s.colors.some((c) => /^#FF[CD]/.test(c)) && s.colors.includes('#3776AB') && s.logos.length >= 1 && s.logos[0].kind === 'logo on the page', `${s.colors.join(' ')} · ${s.logos.map((x) => x.kind).join(', ')}`);
  } catch (e) { ok('a real website: its brand colours and logo files (needs the internet)', false, e.message); }

  // ---------- 4. a client kit changes one job's look and nothing else ----------
  copyJob();
  const { stageSettings } = await import('../lib/preset.mjs');
  const { DESIGN_DEFAULTS } = await import('../lib/gfx.mjs');
  const { _about, ...dd } = DESIGN_DEFAULTS; void _about;
  const before = await stageSettings('design', { pDir: TD, defaults: dd });
  const sk = await B.setJobKit(T, KIT);
  const after = await stageSettings('design', { pDir: TD, defaults: dd });
  const other = await stageSettings('design', { pDir: path.join(ROOT, 'projects', '_m15-gfx'), defaults: dd });
  ok('the kit is on the copy only: its accent + font there, the original job keeps its own', after.colors.accent === '#00C853' && after.fonts.display.family === segoe && other.colors.accent === before.colors.accent && other.fonts.display.family === before.fonts.display.family, `${before.colors.accent} → ${after.colors.accent}; _m15-gfx ${other.colors.accent}`);
  ok('font files add up across layers (the style\'s own fonts are still there)', (before.fontFiles || []).every((f) => after.fontFiles.some((g) => g.file === f.file)) && after.fontFiles.length > before.fontFiles.length);
  ok('putting a kit on marks the done graphics stale', sk.stale.includes('graphics'), JSON.stringify(sk));
  const br = await cli(['brief', T]);
  ok('the brief says whose brand the job wears', /BRAND client kit "zz-test-m25" \(Test Client\) on this job only/.test(br.o));
  const g = await cli(['gfx', T, '--only', 'B07', '--no-composite']);
  const mine = path.join(TD, 'gfx', 'B07.mov'), orig = path.join(ROOT, 'projects', '_m15-gfx', 'gfx', 'B07.mov');
  const spec = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8')), b7 = spec.graphics.find((x) => x.id === 'B07'), tMid = b7 ? Math.min(1.6, (b7.off - b7.on) * 0.6) : 1;
  const gNew = share(mine, tMid, '#00C853'), gOld = share(orig, tMid, '#00C853'), oNew = share(mine, tMid, before.colors.accent), oOld = share(orig, tMid, before.colors.accent);
  ok('the rendered graphic really changes colour: the kit green appears, the old accent goes', g.code === 0 && gNew > 0.002 && gNew > gOld * 5 && oNew < oOld, `green ${gOld.toFixed(4)} → ${gNew.toFixed(4)}, ${before.colors.accent} ${oOld.toFixed(4)} → ${oNew.toFixed(4)}${g.code ? ` · ${g.o.slice(-300)}` : ''}`);
  ok('the original job\'s graphic file is untouched', sha(orig) === sha(path.join(ROOT, 'projects', '_m15-gfx', 'gfx', 'B07.mov')) && sha(path.join(ROOT, 'projects', '_m15-gfx', 'project.json')) === guard.m15);
  const back = await B.setJobKit(T, null);
  ok('kit off again: the stages it staled come back as they were', back.restored.includes('graphics') || back.stale.length === 0, JSON.stringify(back));

  // ---------- 5. the personal B-roll library: index once, describe in batches of 10, find by meaning ----------
  const CL = path.join(OUT, 'clips'); fs.mkdirSync(path.join(CL, 'city'), { recursive: true });
  const CLIPS = [['laptop-desk-night.mp4', 'Hands typing on a laptop keyboard at a desk, lit by the screen at night', ['laptop', 'typing', 'desk', 'night', 'work']],
    ['espresso-pour.mp4', 'Close-up of coffee pouring from an espresso machine into a cup', ['coffee', 'espresso', 'cafe', 'cup', 'morning']],
    ['city/traffic-timelapse.mp4', 'Timelapse of car traffic on a busy downtown street at dusk', ['city', 'traffic', 'street', 'cars', 'timelapse']],
    ['beach-waves.mp4', 'Waves rolling onto an empty sandy beach', ['beach', 'ocean', 'waves', 'calm', 'nature']],
    ['gym-deadlift.mp4', 'A man lifting a heavy barbell in a gym', ['gym', 'workout', 'barbell', 'strength']],
    ['phone-scroll.mp4', 'A thumb scrolling a social media feed on a smartphone', ['phone', 'scroll', 'social', 'feed', 'hand']],
    ['cash-count.mp4', 'Hands counting a stack of dollar bills on a table', ['money', 'cash', 'counting', 'dollars']],
    ['team-meeting.mp4', 'Four people talking around a table in a bright office meeting room', ['team', 'meeting', 'office', 'people']],
    ['notebook-writing.mp4', 'Writing a to-do list in a paper notebook with a pen', ['writing', 'notebook', 'pen', 'list', 'plan']],
    ['sunset-drone.mp4', 'Aerial drone shot over hills at golden-hour sunset', ['sunset', 'aerial', 'hills', 'golden', 'landscape']],
    ['airport-walk.mp4', 'A traveller pulling a suitcase through an airport terminal', ['airport', 'travel', 'suitcase', 'walking']],
    ['kitchen-chop.mp4', 'Chopping vegetables on a wooden board in a home kitchen', ['kitchen', 'cooking', 'vegetables', 'food']]];
  const COLS = ['0x3355aa', '0x885522', '0x555555', '0x2288aa', '0x993333', '0x7744aa', '0x228833', '0xaaaa33', '0xcc8844', '0xdd6622', '0x446688', '0x66aa44'];
  CLIPS.forEach(([f], i) => ff(['-f', 'lavfi', '-i', `testsrc2=s=320x180:d=2:r=25,hue=h=${i * 30}`, '-f', 'lavfi', '-i', `color=c=${COLS[i]}:s=320x180:d=2`, '-filter_complex', '[0][1]blend=all_mode=overlay', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(CL, f)]));
  ff(['-f', 'lavfi', '-i', 'color=c=0x225588:s=640x360', '-frames:v', '1', path.join(CL, 'logo-board.jpg')]);
  ff(['-f', 'lavfi', '-i', 'color=c=0x882255:s=640x360', '-frames:v', '1', path.join(CL, 'city', 'skyline-photo.jpg')]);
  let ix = await L.indexLibrary({ dirs: [CL] });
  ok('index: every clip and picture probed with a sheet; new ones split into describe batches of 10', ix.clips === 14 && ix.indexed === 14 && ix.batches.length === 2 && ix.undescribed === 14, JSON.stringify({ c: ix.clips, b: ix.batches }));
  const idx0 = await L.readIndex();
  ok('sheets exist; file-name words searchable before any description', idx0.clips.every((c) => fs.existsSync(path.join(ROOT, c.sheet))) && (await L.searchLibrary('espresso')).results[0]?.name === 'espresso-pour.mp4');
  const md = fs.readFileSync(path.join(ROOT, ix.batches[0]), 'utf8');
  ok('a batch file says exactly what to look at and what JSON to write', /batch-01\.json/.test(md) && (md.match(/ sheet: /g) || []).length === 10 && /"desc"/.test(md));
  // what the describe subagents write (simulated here; the real run is one Sonnet agent per batch)
  const byName = new Map(idx0.clips.map((c) => [c.name, c]));
  const batchIds = ix.batches.map((b) => [...fs.readFileSync(path.join(ROOT, b), 'utf8').matchAll(/^- (\w+) /gm)].map((m) => m[1]));
  batchIds.forEach((ids, bi) => fs.writeFileSync(path.join(process.env.BENEFIC_BROLL_DIR, 'describe', `batch-0${bi + 1}.json`), JSON.stringify(ids.map((id) => { const c = idx0.clips.find((x) => x.id === id); const d = CLIPS.find(([f]) => path.basename(f) === c.name); return d ? { id, desc: d[1], tags: d[2], shot: 'medium', people: 1 } : { id, desc: c.name.includes('skyline') ? 'A photo of a city skyline with tall buildings' : 'A flat blue board, no subject', tags: c.name.includes('skyline') ? ['city', 'skyline', 'buildings'] : ['plain', 'blue'] }; }))));
  const ap = await L.applyDescriptions();
  ok('descriptions merged; nothing left to describe', ap.described === 14 && ap.undescribed === 0 && !ap.problems.length, JSON.stringify(ap.problems));
  const lines = [['I was up answering emails on my computer until midnight', 'laptop-desk-night.mp4'], ['first thing I do is make a strong latte', 'espresso-pour.mp4'], ['getting your finances in order and saving more income', 'cash-count.mp4'], ['I fly out to see clients most weeks', 'airport-walk.mp4'], ['plan your week on paper', 'notebook-writing.mp4']];
  const found = [];
  for (const [line, want] of lines) { const s = await L.searchLibrary(line); found.push(`${s.results[0]?.name === want ? '✓' : '✗'} "${line.slice(0, 28)}…" → ${s.results[0]?.name || 'nothing'}`); }
  ok('a script line finds the user\'s own clip (by meaning: computer→laptop, latte→espresso, finances→cash, fly→airport)', found.every((x) => x.startsWith('✓')), found.join(' | '));
  const none = await L.searchLibrary('a giraffe standing at the zoo');
  ok('a line with nothing like it in the library finds nothing (no forced match)', none.results.length === 0, none.results.map((x) => x.name).join(','));
  ix = await L.indexLibrary({ dirs: [CL] });
  ok('index again: unchanged files are skipped (index once)', ix.indexed === 0 && ix.unchanged === 14);
  fs.rmSync(path.join(CL, 'kitchen-chop.mp4'));
  ix = await L.indexLibrary({ dirs: [CL] });
  ok('a deleted file is marked gone, not forgotten (its history stays)', ix.missing === 1 && ix.clips === 13 && (await L.readIndex()).clips.some((c) => c.name === 'kitchen-chop.mp4' && c.missing));

  // ---------- 6. own clip on a beat + freshness ----------
  const plan = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.json'), 'utf8'));
  const lap = (await L.searchLibrary('laptop typing')).results[0];
  const u = await L.useClip(T, 'B09', lap.id);
  const p2 = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.json'), 'utf8')), b9 = p2.beats.find((b) => b.id === 'B09');
  ok('a library clip goes on a beat (broll.asset = lib:<id>, treatment broll)', u.asset === `lib:${lap.id}` && b9.treatment === 'broll' && b9.broll.asset === `lib:${lap.id}` && !b9.items);
  const fr = (await L.searchLibrary('laptop typing', { job: 'another-job' })).results[0], inj = (await L.searchLibrary('laptop typing', { job: T })).results[0];
  ok('freshness: a clip used lately ranks lower for other videos; in its own job it is flagged as already used', fr.fresh < 1 && fr.score < fr.raw && inj.inJob, `fresh ${fr.fresh}, ${fr.raw} → ${fr.score}`);
  void plan;

  // ---------- 7. the hunt ladder: own → Openverse → Wikimedia, 3 options with sources ----------
  const p3 = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.json'), 'utf8'));
  const toBroll = (id, q) => { const b = p3.beats.find((x) => x.id === id); b.treatment = 'broll'; for (const kk of ['items', 'count', 'options', 'pick']) delete b[kk]; b.kind = 'cutaway'; b.layout = 'full'; b.broll = { query: q }; };
  toBroll('B13', 'busy city street traffic'); toBroll('B15', 'honey bee on a flower');   // one the library can answer, one it can't
  fs.writeFileSync(path.join(TD, 'plan', 'beatmap.json'), JSON.stringify(p3, null, 2));
  const h = await A.huntAssets(T, {});
  const led = await A.readLedger(T), own13 = led.slots.B13?.options || [], opts = led.slots.B15?.options || [];
  ok('every waiting beat gets 3 picture options', own13.length === 3 && opts.length === 3, A.formatHunt(h).split('\n').filter((x) => /^B1[35]/.test(x)).join(' | '));
  const tierRank = { own: 0, open: 1, stock: 2 };
  ok('ladder order: the user\'s own clips first (the city line finds their traffic clip), then free open sources', own13[0]?.tier === 'own' && own13[0].title === 'traffic-timelapse.mp4' && [...own13, ...opts].every((o, i, a) => i === 0 || a[i - 1].id.slice(0, 3) !== o.id.slice(0, 3) || tierRank[a[i - 1].tier] <= tierRank[o.tier]), `B13: ${own13.map((o) => `${o.tier}/${o.source}`).join(', ')} · B15: ${opts.map((o) => `${o.tier}/${o.source}`).join(', ')}`);
  ok('a line the library can\'t answer goes to the web: real photos from Openverse / Wikimedia', opts.every((o) => o.tier === 'open' && o.file));
  ok('every found picture has its source, licence and page logged, and the file is a real image ≥ 480 px', opts.filter((o) => o.file).every((o) => o.source && o.licence && o.landing && fs.existsSync(path.join(TD, o.file)) && Math.min(o.w, o.h) >= 480), opts.map((o) => `${o.source}: ${o.licence}`).join(' · '));
  ok('a look-sheet to check for watermarks / wrong pictures, flagged NEEDS A LOOK', h.sheets.length === 1 && fs.existsSync(path.join(ROOT, h.sheets[0])) && /NEEDS A LOOK/.test(A.formatHunt(h)));
  ok('no stock-site (watermarked) result is ever taken', opts.every((o) => !/shutterstock|istock|getty|alamy|dreamstime/i.test(`${o.landing} ${o.ref}`)));
  const web = opts[0];
  const dr = await A.dropOption(T, opts[2].id);
  ok('Claude can drop an option it rejected on the sheet (its file goes)', dr.left === 2 && (!opts[2].file || !fs.existsSync(path.join(TD, opts[2].file))));
  const pk = await A.pickOption(T, web.id);
  const p4 = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.json'), 'utf8'));
  ok('picking an option puts the picture on the beat (a file inside the job)', pk.asset === web.file && p4.beats.find((b) => b.id === 'B15').broll.asset === web.file);
  await A.pickOption(T, 'B13-1');
  const pl = await cli(['plan', T]);
  const stills = fs.readdirSync(path.join(TD, 'plan', 'stills')).filter((f) => /^B1[35]/.test(f));
  ok('the beat map accepts the library clip and the found picture (validate + timed + stills)', pl.code === 0 && stills.length >= 1 && !/is not in this job/.test(pl.o + pl.e), (pl.o + pl.e).split('\n').filter((x) => /FAIL|B1[35]|B09/.test(x)).slice(0, 3).join(' | '));
  const timed = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'beatmap.timed.json'), 'utf8'));
  const { brollPlan } = await import('../lib/moves.mjs');
  const media = JSON.parse(fs.readFileSync(path.join(TD, 'analysis', 'media.json'), 'utf8'));
  const ins = brollPlan(timed, media, {}, 30, [], [], TD);
  const i9 = ins.find((x) => x.id === 'B09'), i13 = ins.find((x) => x.id === 'B13'), i15 = ins.find((x) => x.id === 'B15');
  ok('footage inserts resolve to real files (library clips + the found picture)', i9?.file === lap.path && i13?.file?.endsWith('traffic-timelapse.mp4') && i15?.file === path.join(TD, web.file), `${i9?.file} · ${i13?.file} · ${i15?.file}`);
  const cr = await A.credits(T);
  ok('credits list the outside picture with its licence (the own clip needs none)', cr.length === 1 && cr[0].startsWith('B15') && cr[0].includes(web.licence));
  const br2 = await cli(['brief', T]);
  ok('the brief lists B-roll beats still waiting for a picture (none now)', !/ASSETS B-roll beat\(s\) with no picture/.test(br2.o));
} catch (e) { ok('no crash', false, e.stack); }
finally {
  if (!process.env.M25_KEEP) fs.rmSync(TD, { recursive: true, force: true });   // M25_KEEP=1 leaves the copy to look at (delete projects/_test-m25 after)
  fs.rmSync(path.join(ROOT, 'assets', 'kits', KIT), { recursive: true, force: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'fonts'))) if (!fontsBefore.has(f)) fs.rmSync(path.join(ROOT, 'assets', 'fonts', f), { force: true });   // fonts the test copied in
  ok('profile.json, the real library and the fixtures are untouched', sha(PROFILE) === guard.profile && sha(REAL_LIB) === guard.lib && sha(path.join(ROOT, 'projects', '_m15-gfx', 'project.json')) === guard.m15 && sha(path.join(ROOT, 'projects', '_m15-gfx', 'plan', 'beatmap.json')) === guard.m15plan && sha(path.join(ROOT, 'projects', '_test-raw', 'project.json')) === guard.raw);
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} passed`);
  process.exitCode = pass === results.length ? 0 : 1;
}
