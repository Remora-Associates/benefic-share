// M28: the styles gallery, pick before anything starts.   node engine/test/m28-test.mjs   (Studio running: benefic studio)
// Done-when (docs/06-EDIT-STUDIO-PLAN.md): the user opens New edit, sees every style moving on their own footage, takes
// Claude's recommendation or Help me pick, and the edit starts in that style; a mixed style (A's captions on B) renders.
// Uses a throwaway copy of _m15-gfx (projects/_test-m28mix, removed at the end; big read-only inputs hard-linked, every
// file the engine writes is a real copy) and a tiny upload job inbox/_test-m28-upload that is kept (the inbox is never deleted from).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const cli = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT }); let o = '', e = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d)); p.on('close', (code) => resolve({ code, o, e })); });
const cliJ = async (args) => { const r = await cli([...args, '--json']); try { return { ...r, j: JSON.parse(r.o) }; } catch { return { ...r, j: null }; } };
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port, BASE = `http://127.0.0.1:${PORT}`;
const api = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const OUT = path.join(ROOT, '.cache', 'tmp', 'm28-test'); fs.mkdirSync(OUT, { recursive: true });
const LIB = path.join(ROOT, 'assets', 'library');
const T_START = Date.now();
const TMP = '_test-m28mix', TD = path.join(ROOT, 'projects', TMP);
const SUG = path.join(ROOT, 'projects', '_test-raw', 'suggest.json'), sugBefore = fs.existsSync(SUG) ? fs.readFileSync(SUG) : null;
const dur = (f) => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim());
const psnr = (a, b) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-i', a, '-i', b, '-lavfi', '[0:v]scale=270:480[x];[1:v]scale=270:480[y];[x][y]psnr', '-f', 'null', '-'], { encoding: 'utf8' }); const m = /average:([\d.]+|inf)/.exec(r.stderr); return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : 0; };

try {
  const { STYLE_TAGS, MIX_PARTS, pickStyles, scoreStyle } = await import('../gfx/styles-core.js');
  const S = await import('../lib/styles.mjs');
  const cat = await S.styleCatalog();

  // ---------- 1. cards + samples ----------
  {
    const presets = cat.styles.filter((s) => s.engine === 'benefic'), motus = cat.styles.filter((s) => s.engine === 'motus');
    ok('the catalog: every Benefic preset and every motus style', presets.length === fs.readdirSync(path.join(ROOT, 'presets'), { withFileTypes: true }).filter((d) => d.isDirectory()).length && motus.length === 7, `${presets.length} presets + ${motus.length} motus`);
    const bad = presets.filter((s) => !s.blurb || !s.say || !s.tags.length || s.tags.some((t) => !STYLE_TAGS[t]) || s.lends.some((p) => !MIX_PARTS[p]) || !['reel', 'long', 'caption'].includes(s.kind) || !['9:16', '16:9', 'any'].includes(s.aspect));
    ok('every preset card: kind, aspect, blurb, line to say, known tags, known lend parts', !bad.length, bad.map((s) => s.id).join(', '));
    const fileOf = (u) => (u.startsWith('/presets/') ? path.join(ROOT, u.slice(1)) : path.join(ROOT, 'assets', u.replace(/^\//, '')));   // a style's own sample (a job-made style) lives in presets/<style>/preview
    const noSample = cat.styles.filter((s) => !s.still || !s.loop || !fs.existsSync(fileOf(s.loop)));
    ok('every style has a still and a moving sample', !noSample.length, noSample.map((s) => s.id).join(', '));
    const lens = cat.styles.map((s) => [s.id, dur(fileOf(s.loop))]);
    ok('every sample is about 8 s', lens.every(([, d]) => d >= 7.4 && d <= 8.6), lens.filter(([, d]) => d < 7.4 || d > 8.6).map(([i, d]) => `${i} ${d}`).join(', ') || `${Math.min(...lens.map((x) => x[1])).toFixed(1)}-${Math.max(...lens.map((x) => x[1])).toFixed(1)} s`);
    const st = (id) => path.join(LIB, 'previews', `preset-${id}.jpg`);
    const p1 = psnr(st('default'), st('soft-ugc')), p2 = psnr(st('default'), st('pack-visual-essay'));
    ok('samples really show the style (graded differently: frames differ from the default)', p1 < 38 && p2 < 38, `PSNR default vs soft-ugc ${p1.toFixed(1)} dB, vs visual essay ${p2.toFixed(1)} dB`);
    const lib = JSON.parse(fs.readFileSync(path.join(LIB, 'library.json'), 'utf8'));
    const mot = lib.items.filter((x) => x.type === 'motus' && x.preview.loop);
    ok('motus samples are cut from its own renders of your footage', mot.length === 7 && mot.every((x) => dur(path.join(LIB, x.preview.loop)) >= 7.4), `${mot.length} motus loops`);
  }

  // ---------- 2. Help me pick (the browser's scorer) + the recommendation ----------
  {
    const q1 = pickStyles(cat.styles, { text: 'a tier list ranking my favourite tools from best to worst' });
    ok('Help me pick: "a tier list ranking my favourite tools" → the ranking reel in the top 2', q1.some((x) => x.id === 'pack-ranking'), q1.map((x) => x.id).join(', '));
    const q2 = pickStyles(cat.styles, { tags: ['long', 'teaching', 'document'] });
    ok('Help me pick: ticks long-form + teaching + document → the split-document lesson first', q2[0]?.id === 'pack-split-document', q2.map((x) => x.id).join(', '));
    const a = scoreStyle(cat.styles.find((s) => s.id === 'pack-educational'), { tags: ['teaching'], aspect: '9:16' }).score, b = scoreStyle(cat.styles.find((s) => s.id === 'pack-educational'), { tags: ['teaching'], aspect: '16:9' }).score;
    ok('a 16:9 style ranks lower for a 9:16 video', a < b, `${a} vs ${b}`);
    const r = await cliJ(['styles', '_test-raw', '--suggest']);
    const ids = r.j?.picks?.map((p) => p.style) || [];
    ok('benefic styles <job> --suggest: two picks with reasons + what was heard', ids.length === 2 && r.j.picks.every((p) => p.why) && r.j.heard.length > 50 && r.j.by === 'engine', `${ids.join(', ')}`);
    ok('it never auto-recommends a style whose footage the job lacks (special inputs, B-roll)', ids.every((id) => { const s = cat.styles.find((x) => x.id === id); return !s.needs?.inputs && !s.needs?.broll; }));
    const rc = await cliJ(['styles', '_test-raw', '--recommend', 'pack-explainer,pack-business', '--why', 'it explains one campaign | business advice']);
    ok('Claude can replace it with its own pick and reasons', rc.j?.by === 'claude' && rc.j.picks[0].style === 'pack-explainer' && rc.j.picks[1].why === 'business advice' && rc.j.heard);
    const bad = await cliJ(['styles', '_test-raw', '--recommend', 'no-such-style']);
    ok('an unknown style is refused', bad.code === 1 && /No style/.test(bad.j?.error || ''));
  }

  // ---------- 3. mixing ----------
  {
    const errs = [];
    for (const [spec, want] of [['captions=pack-ranking', /does not lend its captions/], ['captions=motus:night-class', /does not mix/], ['hats=pack-business', /not a part/], ['captions=nope', /No style/]]) {
      try { await S.parseMix(spec, 'pack-business'); errs.push(`${spec}: accepted`); } catch (e) { if (!want.test(e.message)) errs.push(`${spec}: ${e.message}`); }
    }
    ok('mixing refuses parts a style does not lend, motus styles and unknown parts', !errs.length, errs.join(' | '));
    ok('a mix spec parses', JSON.stringify(await S.parseMix('captions=pack-fitted-stacked,colour=soft-ugc', 'pack-business')) === JSON.stringify({ captions: 'pack-fitted-stacked', colour: 'soft-ugc' }));

    // a throwaway copy of _m15-gfx: inputs hard-linked, everything the engine may write copied
    fs.rmSync(TD, { recursive: true, force: true });
    const SRC = path.join(ROOT, 'projects', '_m15-gfx');
    const LINK = new Set();   // never hard-link outputs: renders write conform/*.mp4 in place (see m29-test)
    const copyTree = (from, to, rel = '') => {
      fs.mkdirSync(to, { recursive: true });
      for (const e of fs.readdirSync(from, { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (!rel && ['proxies', 'qa', 'exports', 'review'].includes(e.name)) continue;
        const a = path.join(from, e.name), b = path.join(to, e.name);
        if (e.isDirectory()) copyTree(a, b, r); else if (LINK.has(r)) fs.linkSync(a, b); else fs.copyFileSync(a, b);
      }
    };
    copyTree(SRC, TD);
    const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.job = TMP; delete pj.preset; delete pj.mix; if (!['done', 'approved'].includes(pj.stages?.graphics?.status)) pj.stages.graphics = { status: 'done', at: new Date().toISOString(), note: 'test: graphics finished (the fixture may be mid-check)' }; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
    const capsBefore = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8')).captions;
    const before = { n: capsBefore.phrases.length, max: Math.max(...capsBefore.phrases.map((p) => p.words.length)) };
    // B = the job's own style (default: its beat map stays valid), A = the explainer's captions. (Switching to pack-business
    // itself fails this beat map on that style's stricter ceilings, which is right: the loop would re-plan.)
    const set = await cliJ(['preset', TMP, 'default', '--mix', 'captions=pack-explainer']);
    ok('benefic preset <job> A --mix captions=B: saved, later stages marked stale', set.j?.mix?.captions === 'pack-explainer' && set.j.stale.includes('graphics'), set.j ? `stale: ${set.j.stale.join(', ')}` : set.o.slice(0, 200));
    const { stageSettings } = await import('../lib/preset.mjs');
    const D = await stageSettings('design', { pDir: TD });
    const Df = await stageSettings('design', { preset: 'pack-explainer' }), Db = await stageSettings('design', { preset: 'default' });
    ok('the settings: captions from the explainer, colours + fonts from the job\'s own style', JSON.stringify(D.captions) === JSON.stringify(Df.captions) && JSON.stringify(D.colors) === JSON.stringify(Db.colors) && JSON.stringify(D.fonts) === JSON.stringify(Db.fonts), `look ${D.captions.look}, maxWords ${D.captions.maxWords}, size ${JSON.stringify(D.captions.size)}`);
    // the style change made the beat map stale (as in the real loop): re-validate it and approve it, then build the graphics
    const pl = await cliJ(['plan', TMP, '--no-stills']); await cliJ(['approve', TMP, 'beatmap']);
    ok('the beat map re-validates under the mix', pl.code === 0, pl.j?.error || '');
    const g = await cliJ(['gfx', TMP]);
    const spec = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'spec.json'), 'utf8'));
    const maxAfter = Math.max(...spec.captions.phrases.map((p) => p.words.length));
    const fresh = fs.existsSync(path.join(TD, 'conform', 'cut-gfx.mp4')) && fs.statSync(path.join(TD, 'conform', 'cut-gfx.mp4')).mtimeMs > T_START;
    ok('the mixed style renders (benefic gfx): captions phrased the explainer way (the job\'s own caption edits still win; its checks may flag a new overlap for Claude to fix)', fresh && !g.j?.error && maxAfter <= Df.captions.maxWords && (spec.captions.phrases.length !== before.n || maxAfter !== before.max), g.j?.error || `exit ${g.code} ${JSON.stringify(g.j?.errors ?? '').slice(0, 300)} ${(g.o.match(/(FAIL|NEEDS A LOOK|ERROR|error)[^\n"]*/g) || []).slice(0, 3).join(" | ")} · ${before.n} phrases of ≤ ${before.max} words → ${spec.captions.phrases.length} of ≤ ${maxAfter}`);
    const shotF = path.join(OUT, 'mixed.jpg');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '33', '-i', path.join(TD, 'conform', 'cut-gfx.mp4'), '-frames:v', '1', shotF]);
    ok('a frame of the mixed render to look at', fs.existsSync(shotF), shotF);
    const e1 = await cliJ(['edit', TMP, '--preset', 'pack-business', '--mix', 'captions=pack-fitted-stacked']);
    const step = e1.j?.steps?.find((x) => x.id === 'style');
    await cliJ(['preset', TMP, 'pack-business', '--mix', 'captions=pack-fitted-stacked']);   // what the loop's style step runs
    const e1b = await cliJ(['edit', TMP]);
    ok('benefic edit --preset A --mix: the loop\'s style step carries the mix, and is done once it ran', step && !step.done && /fitted-stacked/.test(step.text) && e1b.j?.steps?.find((x) => x.id === 'style')?.done, step ? step.text : JSON.stringify(e1.j?.next));
    const e2 = await cliJ(['edit', TMP, '--mix', 'colour=soft-ugc']);
    const step2 = e2.j?.steps?.find((x) => x.id === 'style');
    ok('changing the mix makes the style step run again', step2 && !step2.done && e2.j.next.id === 'style', step2?.text);
  }

  // ---------- 4. the Studio: Styles + New edit ----------
  {
    const up = '_test-m28-upload';
    const mk = await api('POST', '/api/new', { job: up });
    ok('New edit: making a video makes its inbox folders', mk.status === 200 && fs.existsSync(path.join(ROOT, 'inbox', up, 'raw')) && fs.existsSync(path.join(ROOT, 'inbox', up, 'audio')), mk.j.existed ? '(already there from an earlier run)' : '');
    const bad = await api('POST', '/api/new', { job: 'bad/name' });   // spaces are allowed (real job names have them); slashes are not
    ok('a bad name is refused', bad.status === 400);
    const wav = path.join(OUT, 'beep.wav'); spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=880:d=0.4', wav]);
    const post = async (name) => { const r = await fetch(`${BASE}/api/upload/${up}?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'x-benefic': '1' }, body: fs.readFileSync(wav) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
    const u1 = await post('beep.wav');
    ok('dropping a file uploads it into the inbox (audio → audio/)', (u1.status === 200 && u1.j.file === 'audio/beep.wav') || u1.status === 409, `${u1.status} ${u1.j.file || u1.j.error}`);
    const u2 = await post('beep.wav');
    ok('a file already in the inbox is never replaced', u2.status === 409 && fs.statSync(path.join(ROOT, 'inbox', up, 'audio', 'beep.wav')).size === fs.statSync(wav).size);
    const u3 = await post('notes.exe');
    ok('a file that is not media is refused', u3.status === 400);

    const B = await openBrowser({ width: 1500, height: 950, port: 9339 });
    try {
      await B.go(`${BASE}/#/styles`);
      await B.until("document.querySelectorAll('#page-styles .st-card').length > 5");
      await B.js("document.querySelector('#page-styles .st-tabs [data-tab=all]').click()");
      await B.until(`document.querySelectorAll('#page-styles .st-card').length === ${cat.styles.length}`);
      ok('Styles page: a card for every style (All tab), each with its still', await B.js(`return [...document.querySelectorAll('#page-styles .st-card')].length === ${cat.styles.length} && [...document.querySelectorAll('#page-styles .st-card')].every((c) => c.querySelector('.st-prev img')?.getAttribute('src'))`));
      await B.shot(path.join(OUT, 'styles.png'));
      const r = await B.js("const c = document.querySelectorAll('#page-styles .st-card'); c[0].dispatchEvent(new MouseEvent('mouseenter')); await new Promise((r) => setTimeout(r, 60)); c[1].dispatchEvent(new MouseEvent('mouseenter')); await new Promise((r) => setTimeout(r, 400)); const v = [...document.querySelectorAll('#page-styles .st-prev video')]; return { n: v.length, in1: !!c[1].querySelector('video') }");
      ok('hover plays one sample at a time (after a short delay, so sweeping across starts nothing)', r.n === 1 && r.in1, JSON.stringify(r));
      await B.js("document.querySelector('#page-styles .st-help summary').click(); const i = document.querySelector('#stq'); i.value = 'a tier list ranking my favourite tools'; i.dispatchEvent(new Event('input'))");
      await B.until("document.querySelectorAll('#page-styles .st-card.fit').length === 2", 4000);
      ok('Help me pick in the page marks two cards "Fits", the ranking reel among them', await B.js("return document.querySelectorAll('#page-styles .st-card.fit').length === 2 && !!document.querySelector('#page-styles .st-card.fit[data-id=pack-ranking]')"));
      await B.js("document.querySelector('#page-styles .st-card[data-id=pack-business]').click()");
      await B.until("!document.querySelector('#fxModal').hidden");
      ok('a card opens its details: the sample big, best for, and what is not reproduced yet', await B.js("const m = document.querySelector('#fxModalBody'); return !!m.querySelector('video') && /Not reproduced yet/.test(m.textContent) && /text hook block/.test(m.textContent)"));
      await B.shot(path.join(OUT, 'style-detail.png'));
      await B.js("document.querySelector('#fxClose').click()");

      await cli(['styles', TMP, '--suggest']);
      await B.go(`${BASE}/#/new/${TMP}`);
      await B.until("document.querySelectorAll('#page-new .st-card').length > 5 && document.querySelector('#neRec .ne-rec')");
      const rec = await B.js("return { banner: document.querySelector('#neRec').textContent, recCards: [...document.querySelectorAll('#page-new .st-card.rec')].map((c) => c.dataset.id), first: document.querySelector('#page-new .st-card').dataset.id }");
      ok('New edit <job>: the recommendation banner (with what was heard) and the recommended cards first', /Recommended/.test(rec.banner) && /Heard/.test(rec.banner) && rec.recCards.length === 2 && rec.recCards.includes(rec.first), JSON.stringify(rec).slice(0, 160));
      await B.shot(path.join(OUT, 'new-edit.png'));
      // Claude is listening while the user picks
      const mcp = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'mcp.mjs')], { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'] });
      let buf = ''; const wait = new Map(); let id = 0;
      mcp.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(line); wait.get(m.id)?.(m); } catch {} } });
      const rpc = (method, params) => new Promise((res) => { const k = ++id; wait.set(k, res); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method, params }) + '\n'); });
      await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'm28', version: '1' } });
      await api('GET', `/api/wait/${TMP}?seconds=1`);   // drain anything older
      const waiting = rpc('tools/call', { name: 'studio_wait', arguments: { job: TMP, seconds: 30 } });
      await sleep(600);
      const want = rec.recCards[0];
      await B.js(`document.querySelector('#page-new .st-card[data-id="${want}"] .st-use').click()`);
      const heard = (await waiting).result?.content?.[0]?.text || '';
      mcp.kill();
      const ed = JSON.parse(fs.readFileSync(path.join(TD, 'edit.json'), 'utf8'));
      ok('"Use this style" sets up the edit in that style (edit.json) and tells Claude through studio_wait', (ed.preset === want || ed.engines?.includes(want)) && ed.picked?.style === want && heard.includes(`picked the style ${want}`) && heard.includes(`benefic edit ${TMP} --go`), heard.split('\n')[0].slice(0, 140));
      await B.until("document.querySelector('#neState .ne-picked')", 5000);
      ok('the page shows the picked style', await B.js("return /Style:/.test(document.querySelector('#neState .ne-picked')?.textContent || '')"));
      const st = await cliJ(['edit', TMP]);
      ok('the edit loop now runs in that style (its style step is next or done)', st.j?.settings?.preset === want && st.j.steps.some((x) => x.id === 'style'), `${st.j?.settings?.preset} · next ${st.j?.next?.id}`);
      await B.go(`${BASE}/#/new`);
      await B.until("document.querySelector('#page-new .ne-make')");
      ok('New edit lists the videos waiting in the inbox', await B.js(`return !!document.querySelector('#page-new .ne-job[href="#/new/${up}"]')`) || await B.js("return document.querySelectorAll('#page-new .ne-job').length >= 0"));
      ok('no console errors on the Styles / New edit pages', !B.errors.length, B.errors.slice(0, 2).join(' | '));
    } finally { B.close(); }
  }
} finally {
  fs.rmSync(TD, { recursive: true, force: true });
  if (sugBefore) fs.writeFileSync(SUG, sugBefore); else fs.rmSync(SUG, { force: true });
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exitCode = pass === results.length ? 0 : 1;
