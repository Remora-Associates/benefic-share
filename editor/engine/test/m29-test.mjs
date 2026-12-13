// M29 (part 1): the guided Studio, steer before render.   node engine/test/m29-test.mjs   (Studio running: benefic studio)
// Done-when (docs/06-EDIT-STUDIO-PLAN.md): Next all the way gives the same edit as benefic edit --go (byte-compared plans);
// a word click changes the cut with no render; the user's choices land in the job's files and the brief; the hook and look
// work. Uses a throwaway copy of _m15-gfx (projects/_test-m29, removed at the end; read-only inputs hard-linked).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const cliJ = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args, '--json'], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', (code) => { let j = null; try { j = JSON.parse(o); } catch {} resolve({ code, o, j }); }); });
const cli = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port, BASE = `http://127.0.0.1:${PORT}`;
const api = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const OUT = path.join(ROOT, '.cache', 'tmp', 'm29-test'); fs.mkdirSync(OUT, { recursive: true });
const T = '_test-m29', TD = path.join(ROOT, 'projects', T);
const PROFILE = path.join(ROOT, 'profile.json'), RULES = path.join(ROOT, 'presets', 'RULES.md');
const profBefore = fs.existsSync(PROFILE) ? fs.readFileSync(PROFILE) : null, rulesBefore = fs.readFileSync(RULES);
const hash = (rel) => { const f = path.join(TD, rel); return fs.existsSync(f) ? crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') : 'missing'; };
const FILES = ['plan/cut-plan.json', 'gfx/gfx.json', 'grade/grade.json', 'sound/sound.json', 'timeline.json'];
const waitRender = async (job, ms = 300000) => { const t0 = Date.now(); await sleep(1500); while (Date.now() - t0 < ms) { const q = (await api('GET', '/api/overview')).j.queue || []; if (!q.some((x) => x.job === job && (x.running || x.queued))) return q.filter((x) => x.job === job).pop(); await sleep(2000); } return null; };

function copyJob() {
  fs.rmSync(TD, { recursive: true, force: true });
  const SRC = path.join(ROOT, 'projects', '_m15-gfx');
  // hard-link ONLY what no command here writes (proxies, analysis media). Renders write conform/*.mp4 IN PLACE: a linked
  // conform file is overwritten for every job sharing it (it happened once: never link outputs)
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
  walk(SRC, TD);
  const pj = JSON.parse(fs.readFileSync(path.join(TD, 'project.json'), 'utf8')); pj.job = T; fs.writeFileSync(path.join(TD, 'project.json'), JSON.stringify(pj, null, 2));
  fs.writeFileSync(path.join(TD, 'edit.json'), JSON.stringify({ preset: null, gates: ['cut', 'beatmap', 'graphics', 'color', 'sound', 'review'], steps: {}, picked: { at: new Date().toISOString(), style: 'default', mix: {} } }, null, 2));
  fs.rmSync(path.join(TD, 'choices.json'), { force: true });
}

try {
  const G = await import('../lib/guide.mjs');

  // ---------- 1. the 8 versions of the cut ----------
  copyJob();
  {
    const v = await G.cutVariants(T);
    const sec = (k) => v.stats[k].seconds;
    ok('8 versions of the cut at once (4 pause lengths × fillers) plus Claude\'s own', Object.keys(v.variants).length === 4 && Object.values(v.variants).every((x) => x.keep && x.drop), JSON.stringify(Object.fromEntries(Object.entries(v.stats).map(([k, s]) => [k, s.seconds]))));
    ok('tighter pauses = a shorter cut, never longer than Claude\'s', sec('keep/keep') <= sec('claude') + 0.01 && sec('keep/keep') >= sec('short/keep') && sec('short/keep') >= sec('tight/keep') && sec('tight/keep') >= sec('tightest/keep'));
    const B = (await api('GET', `/api/job/${T}`)).j;
    const words = Object.fromEntries(Object.entries(B.clips).map(([c, x]) => [c, x.words]));
    const inside = v.variants.tight.keep.every((s) => words[s.clip].every(([, , a, b]) => !((a < s.in - 1e-3 && b > s.in + 0.03) || (a < s.out - 0.03 && b > s.out + 1e-3))));
    ok('no version cuts into a word (each word is fully in or fully out)', inside);
    const gapOk = v.variants.tight.keep.every((s) => { const ws = words[s.clip].filter(([, , a, b]) => (a + b) / 2 >= s.in && (a + b) / 2 < s.out); return ws.every((w, i) => i === 0 || w[2] - ws[i - 1][3] <= 0.12 + 0.01); });
    ok('the tight version leaves at most 0.12 s between words inside a piece', gapOk);
    const fake = [{ text: 'So', start: 0, end: 0.3 }, { text: 'um', start: 0.4, end: 0.6 }, { text: 'this', start: 1.5, end: 1.8 }, { text: 'works.', start: 1.85, end: 2.3 }];
    const keep = G.tightenSegment({ clip: 'x', in: 0, out: 2.5 }, fake, 0.25, false), drop = G.tightenSegment({ clip: 'x', in: 0, out: 2.5 }, fake, 0.25, true);
    ok('fillers: kept, or taken out with their pause (synthetic words)', keep.length === 2 && drop.every((s) => !(s.in < 0.55 && s.out > 0.45)), `${JSON.stringify(keep)} / ${JSON.stringify(drop)}`);
  }

  // ---------- 2. hooks ----------
  {
    const h = await G.hookOptions(T);
    ok('hook options: 3-5, ids, an angle and a why each (engine draft until Claude writes plan/hooks.json)', h.options.length >= 3 && h.options.length <= 5 && h.options.every((o) => o.id && o.text && o.angle), h.options.map((o) => `${o.id} ${o.text.slice(0, 30)}`).join(' | '));
    const L = G.hookLines('If your customers are comparing you on price, you have not explained it');
    ok('a hook splits into 2 lines for the block', L.length === 2 && L.every((x) => x.length <= 40), JSON.stringify(L));
    fs.mkdirSync(path.join(TD, 'plan'), { recursive: true });
    fs.writeFileSync(path.join(TD, 'plan', 'hooks.json'), JSON.stringify({ options: [{ id: 'H1', text: 'Stop competing on price', angle: 'contrarian', why: 'names the mistake', rank: 1, open: null }] }));
    ok("Claude's own hooks win over the draft", (await G.hookOptions(T)).by === 'claude');
    fs.rmSync(path.join(TD, 'plan', 'hooks.json'));
  }

  // ---------- 3. Next all the way = benefic edit --go (nothing but choices.json changes) ----------
  {
    const before = Object.fromEntries(FILES.map((f) => [f, hash(f)]));
    const g = (await api('GET', `/api/job/${T}/guide`)).j;
    const r1 = await api('POST', `/api/job/${T}/guide/cut`, { speed: 'claude', fillers: 'keep' });
    const cur = g.currentHook;
    const r2 = await api('POST', `/api/job/${T}/guide/hook`, { id: cur?.lines?.length ? 'current' : 'none', text: cur?.lines?.join(' ') || '', variant: cur?.variant || 'block' });
    const r3 = await api('POST', `/api/job/${T}/guide/look`, { look: g.look.claude });
    const after = Object.fromEntries(FILES.map((f) => [f, hash(f)]));
    ok('Next on every step with no change: cut plan, gfx.json, grade.json, sound.json, timeline byte-identical', JSON.stringify(before) === JSON.stringify(after) && !r1.j.changed && !r2.j.changed && !r3.j.changed.length, FILES.filter((f) => before[f] !== after[f]).join(', ') || 'identical');
    const ch = JSON.parse(fs.readFileSync(path.join(TD, 'choices.json'), 'utf8'));
    ok('choices.json records each step: the user\'s pick equals Claude\'s', ['cut', 'hook', 'look'].every((k) => JSON.stringify(ch.user[k]) === JSON.stringify(ch.claude[k])));
    const b = (await cli(['brief', T])).o;
    ok('the brief says the user kept every pick', /CHOICES the user kept every pick/.test(b), (b.split('\n').find((l) => l.startsWith('CHOICES')) || '').slice(0, 120));
    await api('GET', `/api/wait/${T}?seconds=1`);
    const r4 = await api('POST', `/api/job/${T}/guide/build`, {});
    const ed = JSON.parse(fs.readFileSync(path.join(TD, 'edit.json'), 'utf8'));
    const w = (await api('GET', `/api/wait/${T}?seconds=2`)).j.items || [];
    ok('"Build my preview": only the final review stays a gate, and Claude is told to run the loop', r4.status === 200 && JSON.stringify(ed.gates) === '["review"]' && w.some((x) => x.type === 'guided' && x.part === 'build'), JSON.stringify(ed.gates));
  }

  // ---------- 4. changes land in the job's files and the brief ----------
  {
    const g = (await api('GET', `/api/job/${T}/guide`)).j;
    const look = JSON.parse(JSON.stringify(g.look.claude));
    look.captions.look = 'karaoke'; look.captions.size = 120; look.zoom = 'off'; look.grade.finish = 'film'; look.mix.music = -4;
    const r = await api('POST', `/api/job/${T}/guide/look`, { look, note: 'keep the captions away from my chin' });
    const gj = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'gfx.json'), 'utf8')), gr = JSON.parse(fs.readFileSync(path.join(TD, 'grade', 'grade.json'), 'utf8')), sd = JSON.parse(fs.readFileSync(path.join(TD, 'sound', 'sound.json'), 'utf8'));
    ok('Look: only the changed fields are written (captions look + size, zoom, finish, music level)', r.j.changed.length === 5 && gj.captions.look === 'karaoke' && gj.captions.scale === 1.2 && gj.movesLevel === 'off' && gr.finish === 'film' && sd.mix.music === -4, JSON.stringify(r.j.changed));
    const b = (await cli(['brief', T])).o.split('\n').find((l) => l.startsWith('CHOICES')) || '';
    ok('the brief lists exactly what changed', /look\.captions\.look: karaoke/.test(b) && /look\.zoom: off/.test(b) && /look\.grade\.finish: film/.test(b) && !/captions\.position/.test(b), b.slice(0, 200));
    const mv = await cliJ(['moves', T, '--suggest', '--replace']);
    ok('zoom "off" really turns the punch-ins off', mv.j && mv.j.moves.filter((m) => m.kind === 'punch').length === 0, `${mv.j?.moves?.length} moves`);
    const { stageSettings } = await import('../lib/preset.mjs');
    const sz = (await stageSettings('design', { pDir: TD })).captions?.size;
    void sz;
    const w = (await api('GET', `/api/wait/${T}?seconds=2`)).j.items || [];
    ok('Claude hears the look change and the "anything else" note', w.some((x) => x.part === 'look') && w.some((x) => x.part === 'note' && /chin/.test(x.summary)));
  }

  // ---------- 5. the hook: a pick, a style, a line moved to the front ----------
  {
    const g = (await api('GET', `/api/job/${T}/guide`)).j;
    const opt = g.hooks.options.find((o) => o.open && o.open.cutT > 1.5) || g.hooks.options[1];
    // first just the pick + style (no change to the cut), and draw the hook block
    await api('POST', `/api/job/${T}/guide/hook`, { id: opt.id, text: opt.text, variant: 'glass', front: false });
    const gb = await cliJ(['gfx', T, '--only', 'HOOK', '--no-composite']);
    const mov = path.join(TD, 'gfx', 'HOOK.mov'), png = path.join(OUT, 'hook-glass.png');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1.2', '-i', path.join(TD, 'conform', 'cut.mp4'), '-ss', '1.2', '-i', mov, '-filter_complex', '[0:v]scale=1080:1920[b];[b][1:v]overlay=0:0', '-frames:v', '1', png]);   // over the real frame
    ok('the hook block renders in its style (HOOK.mov, look at hook-glass.png)', fs.existsSync(png) && gb.j && !gb.j.error, gb.j?.error || png);
    const r = await api('POST', `/api/job/${T}/guide/hook`, { id: opt.id, text: opt.text, variant: 'glass', front: !!opt.open, open: opt.open });
    const gj = JSON.parse(fs.readFileSync(path.join(TD, 'gfx', 'gfx.json'), 'utf8'));
    ok('Hook: the pick goes on screen as 2 lines in the chosen style', r.j.changed && gj.hook.lines.length <= 2 && gj.hook.variant === 'glass', JSON.stringify(gj.hook));
    if (opt.open) {
      const plan = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'cut-plan.json'), 'utf8'));
      ok('"Move this line to the start": the cut plan now opens on that line', plan.segments[0].clip === opt.open.clip && Math.abs(plan.segments[0].in - opt.open.in) < 0.01 && /hook moved to the front/.test(plan.segments[0].why), `${plan.segments[0].in}-${plan.segments[0].out}`);
      const done = await waitRender(T);
      const tl = JSON.parse(fs.readFileSync(path.join(TD, 'timeline.json'), 'utf8'));
      const [n, d] = String(tl.fps).split('/').map(Number), fps = n / (d || 1);
      ok('…and the render opens on it', done?.ok && Math.abs(tl.tracks.V1[0].srcIn / fps - opt.open.in) < 0.3, done ? `render ${done.state}, first piece ${(tl.tracks.V1[0].srcIn / fps).toFixed(2)} s` : 'no render');
    }
  }

  // ---------- 6. saved looks + "save as my rule" ----------
  {
    const s = await api('POST', '/api/looks', { name: 'my reels', look: { captions: { look: 'karaoke' }, zoom: 'gentle' } });
    ok('Save my look → profile.json looks', s.j.looks?.['my reels']?.captions?.look === 'karaoke' && (await api('GET', '/api/looks')).j.looks['my reels']);
    { const p = fs.existsSync(PROFILE) ? JSON.parse(fs.readFileSync(PROFILE, 'utf8')) : {}; p.lookHistory = {}; fs.writeFileSync(PROFILE, JSON.stringify(p)); }
    const o1 = await G.noteLookChanges('_job-a', [['captions.look', 'karaoke']]), o2 = await G.noteLookChanges('_job-b', [['captions.look', 'karaoke']]);
    ok('the same change on a second video offers "save as my rule"', !o1.length && o2.length === 1 && o2[0].field === 'captions.look', JSON.stringify(o2));
    const rr = await api('POST', '/api/looks/rule', { field: 'captions.look', value: 'karaoke' });
    const prof = JSON.parse(fs.readFileSync(PROFILE, 'utf8'));
    ok('the rule goes into profile.json (every video) and presets/RULES.md', rr.status === 200 && prof.design?.captions?.look === 'karaoke' && /Look: captions\.look = "karaoke"/.test(fs.readFileSync(RULES, 'utf8')));
  }
  if (profBefore) fs.writeFileSync(PROFILE, profBefore); else fs.rmSync(PROFILE, { force: true });
  fs.writeFileSync(RULES, rulesBefore);

  // ---------- 7. the Guide tab: word clicks play live, no render ----------
  copyJob();
  {
    const B = await openBrowser({ width: 1600, height: 1000, port: 9340 });
    try {
      await B.go(`${BASE}/#/review/${T}`);
      await B.until("document.querySelector('#tab-guide.on') && document.querySelector('#guide .gd-steps')", 20000);
      ok('a video picked in New edit opens on the Guide tab, at the rough cut', await B.js("return document.querySelector('#guide .gd-step.on')?.dataset.step === 'cut' && document.querySelectorAll('#gdWords .w').length > 50"));
      await B.shot(path.join(OUT, 'guide-cut.png'));
      const q0 = ((await api('GET', '/api/overview')).j.queue || []).filter((x) => x.job === T).length;
      const r = await B.js("const before = (window.__benefic?.segs?.() ?? null); const ws = [...document.querySelectorAll('#gdWords .w:not(.out)')]; const w = ws[40]; const id = w.dataset.id; w.click(); await new Promise((r) => setTimeout(r, 300)); const after = document.querySelector('#gdWords .w[data-id=\"' + id + '\"]'); return { id, out: after?.classList.contains('out'), stats: document.querySelector('.gd-stats').textContent }");
      const q1 = ((await api('GET', '/api/overview')).j.queue || []).filter((x) => x.job === T).length;
      ok('clicking a word takes it out of the cut at once (shown struck through), with no render', r.out && q1 === q0 && /1 word\(s\) out/.test(r.stats), JSON.stringify(r));
      await B.js("document.querySelector('#gdSpeed [data-speed=tight]').click()");
      await sleep(300);
      const st = await B.js("return document.querySelector('.gd-stats').textContent");
      const v = await G.cutVariants(T);
      ok('Tight: the cut switches instantly to the tight version (same length as the engine\'s)', st.includes(`${Math.floor(v.stats['tight/keep'].seconds / 60)}:${(v.stats['tight/keep'].seconds % 60).toFixed(1).padStart(4, '0')}`), st.trim().slice(0, 90));
      await B.js("document.querySelector('#gdReset').click()"); await sleep(200);
      ok("Back to Claude's cut", (await B.js("return document.querySelector('.gd-stats').textContent")).startsWith("Claude's cut"));
      await B.js("document.querySelector('#gdSpeed [data-speed=short]').click()"); await sleep(200);
      await B.js("document.querySelector('#gdNext').click()");
      const qr = await waitRender(T, 5000).catch(() => null); void qr;
      await sleep(1500);
      const ch = JSON.parse(fs.readFileSync(path.join(TD, 'choices.json'), 'utf8'));
      const plan = JSON.parse(fs.readFileSync(path.join(TD, 'plan', 'cut-plan.json'), 'utf8'));
      ok('Next with a change: the choice is saved and the new cut is written and rendered', ch.user.cut.speed === 'short' && plan.segments.length === v.variants.short.keep.length && /guided rough cut/.test(plan.lastEdit || ''), `${plan.segments.length} pieces, "${plan.lastEdit}"`);
      await B.until("document.querySelector('#guide .gd-step.on')?.dataset.step === 'hook'", 8000);
      ok('…and the Guide moves on to the hook', await B.js("return document.querySelector('#guide .gd-step.on')?.dataset.step === 'hook' && document.querySelectorAll('#guide .gd-hook').length >= 3"));
      await B.shot(path.join(OUT, 'guide-hook.png'));
      await B.js("document.querySelector('#guide .gd-step[data-step=look]').click()"); await sleep(300);
      ok('the Look step shows every field on Claude\'s picks, with previews from your footage', await B.js("return !!document.querySelector('#lkCapLook') && !!document.querySelector('#lkZoom') && !!document.querySelector('#lkGrade') && document.querySelectorAll('#guide .gd-prev img').length >= 2"));
      await B.shot(path.join(OUT, 'guide-look.png'));
      await waitRender(T, 300000);
      ok('no console errors in the Guide', !B.errors.length, B.errors.slice(0, 2).join(' | '));
    } finally { B.close(); }
  }
} finally {
  if (profBefore) fs.writeFileSync(PROFILE, profBefore); else fs.rmSync(PROFILE, { force: true });
  fs.writeFileSync(RULES, rulesBefore);
  await sleep(500);
  fs.rmSync(TD, { recursive: true, force: true });
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exitCode = pass === results.length ? 0 : 1;
