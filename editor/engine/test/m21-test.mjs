// M21 Studio rebuild (VideoHub look) + several videos at once.   node engine/test/m21-test.mjs   (Studio running; jobs _m15-gfx, _test-raw)
// Done-when: the Studio has the rail / Films / Now / Renders / review layout with VideoHub's tools and keys, and the backend lets
// several videos be edited at once: machine locks across processes, one render queue for every job, Claude waiting on many jobs.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';
import { withLock, lockStatus, LOCK_DIR } from '../lib/lock.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port, BASE = `http://127.0.0.1:${PORT}`;
const api = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const A = '_m15-gfx', Bj = '_test-raw';
const OUT = path.join(ROOT, '.cache', 'tmp', 'm21-test'); fs.mkdirSync(OUT, { recursive: true });

// ---------- 1. machine locks across processes ----------
{
  const child = (tag) => new Promise((resolve) => {
    const code = `import('${pathToFileURL(path.join(ROOT, 'engine', 'lib', 'lock.mjs')).href}').then(async (L) => { await L.withLock('gpu-test', { job: '${tag}', what: 'test' }, async () => { process.stdout.write('start ' + Date.now() + '\\n'); await new Promise((r) => setTimeout(r, 1200)); process.stdout.write('end ' + Date.now() + '\\n'); }); });`;
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.on('close', () => resolve(out));
  });
  const [o1, o2] = await Promise.all([child('a'), child('b')]);
  const t = (o, k) => Number(new RegExp(`${k} (\\d+)`).exec(o)?.[1]);
  const [s1, e1, s2, e2] = [t(o1, 'start'), t(o1, 'end'), t(o2, 'start'), t(o2, 'end')];
  ok('two processes never hold a 1-slot lock at once (the second waits for the first)', s1 && s2 && (s2 >= e1 - 20 || s1 >= e2 - 20), `a ${s1}-${e1}, b ${s2}-${e2}`);
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  fs.writeFileSync(path.join(LOCK_DIR, 'gpu-test-0.lock'), JSON.stringify({ pid: 999999, job: 'dead', what: 'crashed', since: new Date().toISOString() }));
  const t0 = Date.now(); let ran = false; await withLock('gpu-test', { job: 't', what: 'takeover' }, async () => { ran = true; });
  ok('a lock left by a crashed process is taken over at once', ran && Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
  let inner = false; await withLock('gpu-test', {}, async () => { await withLock('gpu-test', {}, async () => { inner = true; }); });
  ok('locks are re-entrant inside one process (no self-deadlock)', inner);
  ok('nothing left held after the test', !lockStatus().some((x) => x.name === 'gpu-test'));
}

// ---------- 2. CLI: locks + batch ----------
{
  const run = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), ...args], { cwd: ROOT }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', (code) => resolve({ code, o })); });
  const L = await run(['locks', '--json']); let lj = null; try { lj = JSON.parse(L.o); } catch {}
  ok('benefic locks: slots and holders', lj?.slots?.gpu >= 1 && lj?.slots?.render >= 1 && Array.isArray(lj.held), JSON.stringify(lj?.slots));
  const b = await run(['batch', A, Bj, '--json']); let bj = null; try { bj = JSON.parse(b.o); } catch {}
  ok('benefic batch <a> <b>: both videos, side by side, each with its next step', bj?.jobs?.length === 2 && bj.jobs.every((x) => x.next?.id), bj?.jobs?.map((x) => `${x.job}: ${x.next?.id}`).join(' | '));
}

// ---------- 3. server: one queue for every job ----------
{
  const set = await api('POST', '/api/settings', { parallel: 1 });
  ok('settings: renders side by side = 1', set.j.parallel === 1);
  const r1 = await api('POST', `/api/job/${A}/render`, { cmd: 'qa' }), r2 = await api('POST', `/api/job/${Bj}/render`, { cmd: 'qa' });
  ok('two videos queue: the first runs, the second waits its turn', r1.status === 200 && r2.status === 200 && r2.j.state === 'queued' && r2.j.position >= 1, `${r1.j.state} / ${r2.j.state} #${r2.j.position}`);
  const dup = await api('POST', `/api/job/${A}/render`, { cmd: 'qa' });
  ok('a second render for the same video is refused (409)', dup.status === 409, dup.j.error);
  await sleep(800);
  const q = await api('GET', '/api/queue'); const run1 = q.j.items.find((x) => x.id === r1.j.id), w2 = q.j.items.find((x) => x.id === r2.j.id);
  ok('the queue shows one running, one queued', run1?.state === 'running' && w2?.state === 'queued', `${run1?.state} · ${w2?.state} · "${(run1?.line || '').slice(0, 60)}"`);
  const c2 = await api('POST', `/api/queue/${r2.j.id}/cancel`); ok('a queued render can be removed', c2.j.state === 'cancelled');
  const c1 = await api('POST', `/api/queue/${r1.j.id}/cancel`); ok('a running render can be stopped (process tree killed)', c1.j.state === 'cancelled');
  await sleep(1500);
  const q2 = await api('GET', '/api/queue'); ok('nothing left running', !q2.j.items.some((x) => x.state === 'running' || x.state === 'queued'));
  const qf = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio-queue.json'), 'utf8'));
  ok('the queue is kept on disk (a Studio restart re-queues what was running)', qf.items.some((x) => x.id === r1.j.id));
}

// ---------- 4. overview, posters, Claude waiting on several videos ----------
{
  const ov = await api('GET', '/api/overview');
  const a = ov.j.jobs?.find((x) => x.job === A);
  ok('overview: every video with stages, notes, the edit loop, duration', ov.j.jobs?.length >= 2 && a && Array.isArray(a.stages) && a.notes && a.duration > 0, `${ov.j.jobs?.length} jobs; ${A} ${a?.duration}s, ${a?.edit?.done}/${a?.edit?.of}`);
  const p = await fetch(`${BASE}/api/poster/${A}`); const buf = Buffer.from(await p.arrayBuffer());
  ok('poster: a JPEG of the cut', p.status === 200 && buf[0] === 0xff && buf[1] === 0xd8, `${buf.length} bytes`);
  for (let i = 0; i < 10; i++) { const d = await (await fetch(`${BASE}/api/wait-any?jobs=${A},${Bj}&seconds=1`)).json(); if (!d.items?.length) break; }   // drain anything older
  const waiting = fetch(`${BASE}/api/wait-any?jobs=${A},${Bj}&seconds=20`).then((r) => r.json());
  await sleep(600);
  const n = await api('POST', `/api/job/${Bj}/notes`, { t: 1.0, text: 'M21 wait-any test note (deleted after)' });
  await api('POST', `/api/job/${Bj}/send`);
  const got = await waiting;
  ok('studio_wait_any: a note sent on the second video wakes Claude, named by job', got.job === Bj && got.items?.some((it) => it.type === 'notes' && it.notes?.some((x) => x.id === n.j.id)), `job ${got.job}`);
  await api('PATCH', `/api/job/${Bj}/notes/${n.j.id}`, { delete: true });
}

// ---------- 5. the UI ----------
const B = await openBrowser({ width: 1600, height: 1000 });
try {
  await B.go(`${BASE}/#/`); await B.until(`document.querySelector('#page-films .grid, #page-films .empty')`, 20000);
  await B.js(`if (!document.querySelector('#fTests').checked) document.querySelector('#fTests').click();`); await sleep(500);
  const films = await B.js(`return { cards: document.querySelectorAll('#page-films .card').length, rail: [...document.querySelectorAll('.rail-btn')].map((b) => b.textContent.trim()).filter(Boolean), accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), pills: document.querySelectorAll('#page-films .pill .i').length }`);
  ok('Films: a card per video, the rail, the lime accent, pills with icons', films.cards >= 2 && films.accent === '#b6f067' && films.pills >= films.cards && films.rail.some((x) => /Films/.test(x)), JSON.stringify(films));
  await B.shot(path.join(OUT, 'films.png'));
  await B.js(`[...document.querySelectorAll('#page-films .card')].find((c) => c.dataset.job === '${A}').click()`);
  ok('a card opens the review page (#/review/<job>)', await B.until(`location.hash === '#/review/${A}' && window.__benefic?.S.B && __benefic.S.job === '${A}' && __benefic.S.segs.length`, 20000));
  await sleep(1200);
  const lay = await B.js(`const g = (s) => document.querySelector(s).getBoundingClientRect(); return { top: g('#rvTop').height, tools: g('#toolRail').width, side: g('#side').width, dock: g('.rv2-dock').height, tl: g('#tl').height, play: g('#playBtn').width, tc: document.querySelector('#tc').textContent }`);
  ok('review: VideoHub grid (top, tool rail, side panel full height, dock under the stage), round play, m:ss.cc · frame', lay.tools > 30 && lay.side >= 260 && lay.dock >= 120 && lay.play >= 34 && /\d:\d\d\.\d\d · frame \d+/.test(lay.tc), JSON.stringify(lay));
  const pt = await B.js(`const p = __benefic.parseTime; __benefic.seek(10); return [p('1:23.45', 10), p('83.4', 10), p('f250', 10), p('+2', 10), p('-0.5', 10), p('+10f', 10), p('1:02:03', 10), p('nonsense', 10)]`);
  const fps = await B.js(`return __benefic.S.fps`);
  ok('typed timecode: the 7 forms', Math.abs(pt[0] - 83.45) < 1e-6 && pt[1] === 83.4 && Math.abs(pt[2] - 250 / fps) < 1e-6 && pt[3] === 12 && pt[4] === 9.5 && Math.abs(pt[5] - (10 + 10 / fps)) < 1e-6 && pt[6] === 3723 && pt[7] === null, JSON.stringify(pt));
  await B.js(`__benefic.seek(5); __benefic.markIn(); __benefic.seek(8); __benefic.markOut();`);
  const rng = await B.js(`return document.querySelector('#rangeInfo').textContent`);
  ok('I / O range shows frames and seconds', /frame \d+ → \d+ · 3\.00 s/.test(rng), rng);
  await B.js(`__benefic.zoomToRange()`); const span = await B.js(`const S = __benefic.S; return (document.querySelector('#tl').clientWidth - 128) / S.zoom`);
  ok('Z zooms the timeline to the range', span > 3 && span < 4, `${span.toFixed(2)} s visible`);
  // drawing tools: pen + arrow + box + text on a note, saved as one note with the drawing
  await B.js(`const M = __benefic; M.seek(12); M.setTool('note'); M.startNote({ x: 0.5, y: 0.3 }); const S = M.S;
    S.note.shapes.push({ tool: 'pen', color: '#ff4d4d', width: 2, pts: [[0.2, 0.2], [0.25, 0.25], [0.3, 0.22]] }, { tool: 'arrow', color: '#ffb02e', width: 2, pts: [[0.6, 0.6], [0.5, 0.4]] }, { tool: 'box', color: '#5aa9ff', width: 1, pts: [[0.1, 0.7], [0.4, 0.9]] }, { tool: 'text', color: '#ffffff', width: 2, pts: [[0.1, 0.1]], text: 'here' });
    document.querySelector('#noteText').value = 'M21 UI test note (deleted after)';`);
  await B.shot(path.join(OUT, 'drawing.png'));
  const qb = await B.js(`const f = document.querySelector('#noteForm'), r = f.getBoundingClientRect(), m = document.querySelector('#monitor').getBoundingClientRect(); return { shown: !f.hidden, inside: r.left >= m.left && r.right <= m.right + 1 && r.top >= m.top - 1, w: Math.round(r.width) }`);
  ok('the quick box opens beside the pin, inside the picture (270 px)', qb.shown && qb.inside && qb.w === 270, JSON.stringify(qb));
  await B.js(`document.querySelector('#noteText').focus()`); await B.key('Enter');
  ok('Enter saves the note (with the drawing) and it shows in the Notes tab', await B.until(`(__benefic.S.B.notes || []).some((n) => n.text === 'M21 UI test note (deleted after)' && n.drawn)`, 60000));
  await B.until('!__benefic.S.note', 60000);
  const nid = await B.js(`return __benefic.S.B.notes.find((n) => n.text === 'M21 UI test note (deleted after)')?.id`);
  const card = await B.js(`const c = document.querySelector('.note[data-id="${nid}"]'); return c ? { pill: c.querySelector('.pill')?.textContent, img: !!c.querySelector('img') } : null`);
  ok('note card: status pill + the frame picture', card?.pill === 'draft' && card.img, JSON.stringify(card));
  await B.js(`__benefic.seek(0); __benefic.nextNote(1)`); const sel = await B.js(`return __benefic.S.selNote`);
  ok('"." jumps to the next note and selects it', !!sel, sel);
  // compare (needs a rendered cut, no unsaved edits)
  const hasCut = await B.js(`return !!__benefic.S.B.cut`);
  if (hasCut) {
    await B.js(`__benefic.setCmp('wipe')`); await sleep(1500);
    const cmp = await B.js(`return { wipe: !document.querySelector('#wipe').hidden, tagB: !document.querySelector('#tagB').hidden }`);
    ok('compare: wipe the live edit against the rendered cut', cmp.wipe && cmp.tagB, JSON.stringify(cmp));
    await B.shot(path.join(OUT, 'wipe.png'));
    await B.js(`__benefic.setCmp('side')`); await sleep(800);
    const side = await B.js(`const M = __benefic; return M.view().x + M.view().w <= document.querySelector('#monitor').clientWidth / 2 + 1`);
    ok('compare: side by side puts the live edit in the left half', side);
    await B.js(`__benefic.setCmp('off')`);
  }
  // splitters persist; help; drawer; keys
  await B.js(`localStorage.setItem('ms-side-w', '420'); window.dispatchEvent(new Event('resize'));`);
  await B.js(`document.querySelector('#xsplit').dispatchEvent(new MouseEvent('dblclick'))`);
  const sw = await B.js(`return [localStorage.getItem('ms-side-w'), getComputedStyle(document.querySelector('#rv2')).getPropertyValue('--side-w')]`);
  ok('double-click a splitter resets it', sw[0] === null && /px/.test(sw[1]), JSON.stringify(sw));
  await B.key('?'); const help = await B.js(`return !document.querySelector('#helpModal').hidden && document.querySelectorAll('#helpBody div').length`);
  const act = await B.js(`return document.activeElement.tagName + '#' + document.activeElement.id`);
  ok('? shows the keyboard help', help > 20, `${help} keys; focus ${act}`);
  await B.key('Escape');
  await B.js(`document.querySelector('#agentPill').click()`); await sleep(400);
  const dr = await B.js(`return { open: document.querySelector('#drawer').classList.contains('open'), steps: document.querySelectorAll('#drBody .step').length }`);
  ok('the Claude drawer opens with the edit loop, step by step', dr.open && dr.steps > 5, JSON.stringify(dr));
  await B.js(`document.querySelector('#scrim').click()`);
  await B.go(`${BASE}/#/now`); await sleep(1200);
  ok('Now page renders its sections', await B.js(`return document.querySelectorAll('#page-now h2').length >= 4`));
  await B.shot(path.join(OUT, 'now.png'));
  await B.go(`${BASE}/#/renders`); await sleep(1200);
  ok('Renders page: tiles, machine slots, history', await B.js(`return !!document.querySelector('#parSel') && document.querySelectorAll('#page-renders h2').length >= 3`));
  await B.shot(path.join(OUT, 'renders.png'));
  await B.go(`${BASE}/#${A}`);
  ok('old links (#<job>) open the review page', await B.until(`location.hash === '#/review/${A}'`, 5000));
  await api('PATCH', `/api/job/${A}/notes/${nid}`, { delete: true });
  ok('no console errors on any page', !B.errors.length, B.errors.slice(0, 3).join(' | '));
} finally { B.close(); }

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
