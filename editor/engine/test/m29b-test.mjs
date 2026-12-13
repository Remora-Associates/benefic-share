// M29 (part 2): typed direct edits with a "done must be true" check, what's-in-it lanes, note tags + targets, approve with
// last notes, the Visuals step.   node engine/test/m29b-test.mjs   (Studio running: benefic studio)
// Done-when (docs/06-EDIT-STUDIO-PLAN.md): a typed caption edit is applied and verified in the rebuilt preview without Claude
// opening gfx.json. Uses a throwaway copy of _m15-gfx (projects/_test-m29b, removed at the end; only proxies/ and analysis
// media are hard-linked: every file a command writes is a real copy).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const run = (args) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT }); let o = '', e = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d)); p.on('close', (code) => { let j = null; try { j = JSON.parse(o); } catch {} resolve({ code, o, e, j }); }); });
const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port, BASE = `http://127.0.0.1:${PORT}`;
const api = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const OUT = path.join(ROOT, '.cache', 'tmp', 'm29b-test'); fs.mkdirSync(OUT, { recursive: true });
const T = '_test-m29b', TD = path.join(ROOT, 'projects', T);
const J = (rel) => JSON.parse(fs.readFileSync(path.join(TD, rel), 'utf8'));
const W = (rel, v) => { fs.mkdirSync(path.dirname(path.join(TD, rel)), { recursive: true }); fs.writeFileSync(path.join(TD, rel), JSON.stringify(v, null, 2)); };
const edits = () => (fs.existsSync(path.join(TD, 'review', 'edits.json')) ? J('review/edits.json') : []);
const inboxBefore = fs.readdirSync(path.join(ROOT, 'inbox')).join('|');
const waitRender = async (ms = 600000) => { const t0 = Date.now(); await sleep(1500); while (Date.now() - t0 < ms) { const q = (await api('GET', '/api/overview')).j.queue || []; if (!q.some((x) => x.job === T && (x.running || x.queued))) return q.filter((x) => x.job === T).pop(); await sleep(2000); } return null; };
const waitEdits = async (ids, ms = 900000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const L = edits().filter((e) => ids.includes(e.id)); if (L.length === ids.length && L.every((e) => ['done', 'failed'].includes(e.status))) return L; await sleep(2000); } return edits().filter((e) => ids.includes(e.id)); };
const frame = (video, t, out) => { spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', path.join(TD, video), '-frames:v', '1', '-vf', 'scale=-2:960', out]); return fs.existsSync(out); };
async function mcpWait(job, secs = 3) {   // the real MCP server, as Claude calls it
  const p = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'mcp.mjs')], { cwd: ROOT });
  let buf = '';
  const res = new Promise((resolve) => { p.stdout.on('data', (d) => { buf += d; for (const line of buf.split('\n')) { try { const m = JSON.parse(line); if (m.id === 2) resolve(m.result?.content?.[0]?.text || JSON.stringify(m)); } catch {} } }); });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'studio_wait', arguments: { job, seconds: secs } } }) + '\n');
  const t = await Promise.race([res, sleep((secs + 20) * 1000).then(() => '(no answer)')]); p.kill(); return t;
}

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

let B = null;
try {
  copyJob();
  // ---------- 1. the caption builder: stable ids + typed edits (synthetic words) ----------
  {
    const { buildPhrases, CAPTION_DEFAULTS } = await import('../lib/captions.mjs');
    const words = [['So', 0, 0.3], ['um', 0.35, 0.5], ['this', 0.6, 0.9], ['works.', 0.95, 1.3], ['Then', 2, 2.3], ['we', 2.35, 2.5], ['ship', 2.55, 2.9], ['it.', 2.95, 3.2]].map(([text, start, end], i) => ({ i, text, start, end }));
    const o = { ...CAPTION_DEFAULTS };
    const a = buildPhrases(words, o, '9:16'), b = buildPhrases(words, o, '9:16');
    ok('every phrase gets cap-w<N> = the index of its first word (fillers skipped), the same on a rebuild', a.map((p) => p.id).join() === 'cap-w0,cap-w4' && a.map((p) => p.id).join() === b.map((p) => p.id).join(), a.map((p) => p.id).join());
    const c = buildPhrases(words, { ...o, edits: { w4: 'Then we really deliver it' } }, '9:16');
    const d = buildPhrases(words, { ...o, edits: { w0: '' } }, '9:16');
    ok('captions.edits replaces a phrase\'s words in its own time (5 words over 4) and "" hides it; the id stays', c[1].id === 'cap-w4' && c[1].words.map((w) => w.text).join(' ') === 'Then we really deliver it' && c[1].s === 2 && c[1].words.at(-1).e <= 3.2 && d.length === 1 && d[0].id === 'cap-w4', JSON.stringify(c[1].words.map((w) => [w.text, w.s, w.e])));
  }

  // ---------- 2. a real gfx render writes the ids into spec.json ----------
  const g0 = await run(['gfx', T, '--json']);
  const spec0 = J('gfx/spec.json'), words = J('conform/words.json').words;
  const ids0 = spec0.captions.phrases.map((p) => p.id);
  ok('benefic gfx writes a stable id into every caption phrase of gfx/spec.json (cap-wN = first word of the phrase in conform/words.json)', g0.code === 0 && ids0.every(Boolean) && spec0.captions.phrases.every((p) => words[+p.id.slice(5)].text.replace(/[,.;:]+$/, '') === p.words[0].text), `${ids0.length} phrases, e.g. ${ids0.slice(0, 4).join(' ')}${g0.j?.error ? ` ERROR ${g0.j.error}` : ''}`);

  // ---------- 3. the review page: what's in it, [ ], note auto-attach + tags, the Edit box (a typed caption edit end to end) ----------
  B = await openBrowser({ width: 1600, height: 1000, port: 9341 });
  await B.go(`${BASE}/#/review/${T}`);
  await B.until('window.__benefic?.S?.B?.gfx?.captions?.length && window.__benefic.S.active', 20000);
  await B.js("window.__benefic.tab('notes')");
  {
    const L = await B.js('return window.__benefic.whatsIn().map((i) => ({ kind: i.kind, id: i.id, on: i.on }))');
    ok("what's in it: every graphic and caption with its id (GFX, CAPS lanes)", L.some((i) => i.kind === 'graphic' && i.id === 'B07') && L.filter((i) => i.kind === 'caption').length === ids0.length, `${L.length} items`);
    await B.js('window.__benefic.pauseAll(); window.__benefic.seek(0.5)');
    await B.key(']'); await sleep(250);
    const s1 = await B.js("return { T: window.__benefic.S.T, sel: window.__benefic.S.selItem, tip: document.querySelector('#tlTip').hidden ? '' : document.querySelector('#tlTip').textContent }");
    await B.key(']'); await sleep(250);
    const s2 = await B.js('return { T: window.__benefic.S.T, sel: window.__benefic.S.selItem }');
    await B.key('['); await sleep(250);
    const s3 = await B.js('return { T: window.__benefic.S.T, sel: window.__benefic.S.selItem }');
    const g = Object.fromEntries(spec0.graphics.map((x) => [x.id, x]));
    ok('] jumps to the next item (B01, then B03) and shows its id + text; [ goes back', s1.sel === 'B01' && Math.abs(s1.T - g.B01.on) < 0.05 && /B01/.test(s1.tip) && /PRICE/.test(s1.tip) && s2.sel === 'B03' && s3.sel === 'B01', `${JSON.stringify(s1)} → ${s2.sel} → ${s3.sel}`);
    const pt = await B.js("const b = window.__benefic, r = document.querySelector('#tl').getBoundingClientRect(), it = b.whatsIn().find((i) => i.id === 'B07'), [y, h] = b.laneY('gfx'); b.S.scroll = Math.max(-1, it.on - 5); b.drawTL(); return { x: r.left + b.tx(it.on + 0.8), y: r.top + y + h / 2 }");
    await B.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y }); await sleep(250);
    const tip = await B.js("return document.querySelector('#tlTip').hidden ? '' : document.querySelector('#tlTip').textContent");
    ok('hovering an item on its lane shows its id and text (B07 · cards · its two lines)', /B07/.test(tip) && /Physical product/.test(tip), tip.slice(0, 90));
    await B.shot(path.join(OUT, 'review-whats-in-it.png'));
  }
  let capId, capT, gT;
  {
    const r = await B.js("const b = window.__benefic; const L = b.whatsIn().filter((i) => i.kind === 'caption' && !i.hidden && i.on > 6); let one = null; for (const c of L) { const t = (c.on + c.off) / 2; if (b.onScreen(t).length === 1) { one = { id: c.id, t }; break; } } const g = b.whatsIn().find((i) => i.id === 'B09'); const gt = g.on + 0.6; return { one, gt, many: b.onScreen(gt).map((i) => i.id) }");
    capId = r.one.id; capT = r.one.t; gT = r.gt;
    await B.js(`const b = window.__benefic; b.pauseAll(); b.seek(${capT}); b.startNote()`); await sleep(200);
    const n1 = await B.js("return { target: window.__benefic.S.note.target?.id, line: document.querySelector('#noteTarget').textContent, tags: [...document.querySelectorAll('#noteTags button')].map((b) => b.textContent) }");
    ok('a note on a moment with one thing on screen attaches to it (the caption id) by itself', n1.target === capId && /only thing on screen/.test(n1.line), JSON.stringify(n1).slice(0, 140));
    ok('the note composer has the 8 tag chips', n1.tags.join() === 'Wording,Timing,Colour,Remove,Add,Image,Design,Audio');
    await B.js("document.querySelector('#noteTags button[data-tag=Wording]').click(); document.querySelector('#noteText').value = 'say price, not cost'");
    await B.shot(path.join(OUT, 'note-tags.png'));
    await B.js('await window.__benefic.saveNote()'); await sleep(500);
    await B.js(`const b = window.__benefic; b.pauseAll(); b.seek(${gT}); b.startNote()`); await sleep(200);
    const n2 = await B.js("return { target: window.__benefic.S.note.target?.id || null, chips: [...document.querySelectorAll('#noteTarget button')].map((b) => b.dataset.target) }");
    await B.js("document.querySelector('#noteTarget button[data-target=B09]').click(); document.querySelector('#noteTags button[data-tag=Design]').click(); document.querySelector('#noteText').value = 'cards a bit lower'");
    await B.js('await window.__benefic.saveNote()'); await sleep(500);
    ok('with several things on screen it asks which (graphic, caption, or a general note)', n2.target === null && n2.chips.includes('B09') && n2.chips.includes(''), JSON.stringify(n2));
    const N = J('review/notes.json').notes;
    ok('notes.json keeps the tag and the target (n.tag, n.target)', N.some((n) => n.tag === 'Wording' && n.target === capId && n.targetKind === 'caption') && N.some((n) => n.tag === 'Design' && n.target === 'B09' && n.targetKind === 'graphic'), N.map((n) => `${n.id} ${n.tag}/${n.target}`).join(', '));
  }
  // the Edit box: the caption on screen → a text box → POST /edits (apply + gfx render + check)
  const NEW_CAP = 'Typed edits really work';
  {
    await B.js(`const b = window.__benefic; b.pauseAll(); b.seek(${capT}); document.querySelector('#editBtn').click()`); await sleep(300);
    const f = await B.js("const f = document.querySelector('#editForm'); return { open: !f.hidden, target: f.querySelector('#edCap')?.dataset.target, text: f.querySelector('#edCap')?.value }");
    ok('Edit at the playhead offers the caption on screen as a text box', f.open && f.target === capId, JSON.stringify(f));
    await B.js(`document.querySelector('#edCap').value = ${JSON.stringify(NEW_CAP)}`);
    await B.shot(path.join(OUT, 'edit-box.png'));
    await B.js("document.querySelector('#edCapGo').click()"); await sleep(1500);
    const e1 = edits()[0];
    ok('the edit is saved with its id, from-snapshot and status, and written into gfx.json for the caption builder (Claude never touches it)', e1?.type === 'caption-text' && e1.target === capId && e1.status === 'applied' && J('gfx/gfx.json').captions.edits[capId.slice(4)] === NEW_CAP && e1.from, JSON.stringify(e1).slice(0, 200));
    // a graphic's lines, while that render runs (it waits, then renders after)
    await B.js(`const b = window.__benefic; b.pauseAll(); b.seek(${gT}); document.querySelector('#editBtn').click()`); await sleep(300);
    const gl = await B.js("return [...document.querySelectorAll('#editForm .edLine')].map((i) => i.value)");
    await B.js("const i = document.querySelector('#editForm .edLine'); i.value = 'Right for me?'; document.querySelector('#editForm button[data-target=B09]').click()"); await sleep(1500);
    ok('Edit offers a graphic\'s lines too (B09: 2 lines) and queues it behind the running render', gl.length === 2 && edits().find((e) => e.type === 'graphic-text')?.status === 'applied', JSON.stringify(gl));
  }
  {
    const L = await waitEdits(['e1', 'e2']);
    const spec = J('gfx/spec.json'), p = spec.captions.phrases.find((x) => x.id === capId), g9 = spec.graphics.find((x) => x.id === 'B09');
    ok('after the gfx render the check marks the caption edit DONE (edits.json), verified in the rebuilt spec.json', L.find((e) => e.id === 'e1')?.status === 'done' && p.words.map((w) => w.text).join(' ') === NEW_CAP, `${L.map((e) => `${e.id} ${e.status}${e.why ? ` (${e.why})` : ''}`).join(', ')}; spec: "${p?.words.map((w) => w.text).join(' ')}"`);
    ok('…and the graphic edit too (its own render, started by itself after the first)', L.find((e) => e.id === 'e2')?.status === 'done' && g9.items[0].text === 'Right for me?' && g9.items[1].text === 'Is it worth my money?');
    const ids1 = spec.captions.phrases.map((x) => x.id);
    ok('caption ids are stable across the re-render (same ids, same order)', ids1.join() === ids0.join(), `${ids1.length} vs ${ids0.length}`);
    const comp = fs.statSync(path.join(TD, 'conform', 'cut-gfx.mp4')).mtimeMs > Date.parse(L[0].appliedAt);
    const img = path.join(OUT, 'caption-after.jpg');
    ok('the rebuilt preview (conform/cut-gfx.mp4) is newer than the edit; frame saved to look at', comp && frame('conform/cut-gfx.mp4', (p.s + p.e) / 2, img), img);
    const txt = await mcpWait(T, 3);
    ok('Claude hears "edit-done" in studio_wait (short text, told not to open gfx.json)', /Typed edit e1 \(caption-text on cap-w\d+/.test(txt) && /DONE/.test(txt) && /don't open gfx\.json/.test(txt) && /Typed edit e2/.test(txt), txt.split('\n').filter((l) => /Typed edit/.test(l)).join(' | ').slice(0, 300));
    const br = (await run(['brief', T])).o;
    ok('benefic brief no longer lists the done edits', !/EDIT e1 /.test(br) && !/EDIT e2 /.test(br), (br.split('\n').find((l) => l.startsWith('EDIT')) || 'no EDIT lines'));
    await B.go(`${BASE}/#/review/${T}`); await B.until('window.__benefic?.S?.B?.edits?.length', 15000); await B.js("window.__benefic.tab('notes')"); await sleep(400);
    ok('the Notes tab shows each typed edit and that it is done', await B.js("return [...document.querySelectorAll('#editsList .ed.done')].length === 2"));
    await B.shot(path.join(OUT, 'edits-done.png'));
  }
  // ---------- 4. "done must be true": a planted wrong edit fails --check ----------
  {
    const other = J('gfx/spec.json').captions.phrases.find((p) => p.id !== capId && p.y != null);
    const L = edits(); L.push({ id: 'e99', type: 'caption-text', target: other.id, from: null, to: 'words that are not there', status: 'applied', at: new Date(Date.now() - 600000).toISOString(), appliedAt: new Date(Date.now() - 600000).toISOString(), cmd: 'gfx' });
    W('review/edits.json', L);
    const r = await run(['edits', T, '--check']);
    const e99 = edits().find((e) => e.id === 'e99');
    ok('a planted edit whose text is not in the rebuilt captions gets FAILED by --check, with why (only actionable lines printed)', e99.status === 'failed' && /shows "/.test(e99.why) && /^FAIL e99/m.test(r.o) && !/e1 /.test(r.o.replace(/DONE.*$/m, '')), r.o.trim().slice(0, 200));
    const L2 = edits(); L2.push({ id: 'e98', type: 'graphic-text', target: 'B07', from: ['a', 'b'], to: ['Changed later'], status: 'applied', at: new Date().toISOString(), appliedAt: new Date(Date.now() + 5000).toISOString(), cmd: 'gfx' });
    W('review/edits.json', L2);
    await run(['edits', T, '--check']);
    const e98 = edits().find((e) => e.id === 'e98');
    ok('an edit applied after the last render fails as "not rebuilt since the edit" with the command to run', e98.status === 'failed' && /not rebuilt since the edit: run benefic gfx/.test(e98.why), e98.why);
    const br = (await run(['brief', T])).o;
    ok('the brief lists the failed ones (EDIT <id> <type> → <target>)', /EDIT e99 caption-text → cap-w\d+/.test(br), (br.split('\n').find((l) => l.startsWith('EDIT e99')) || '').slice(0, 120));
  }
  // ---------- 5. sfx-mute + mix: written to cues.json / sound.json, checked against the rendered mix ----------
  {
    const E = await import('../lib/edits.mjs');
    W('sound/cues.json', { cues: [{ id: 'S01', t: 2, role: 'whoosh', file: null }, { id: 'S02', t: 27.5, role: 'pop', file: null }] });
    W('sound/sound.json', { mix: { voice: 0, sfx: 0, music: 0 } });
    const made = await E.addEdits(T, [{ type: 'sfx-mute', target: 'S02' }, { type: 'mix', to: { music: -6 } }]);
    const ap = await E.applyEdits(T, { ids: made.map((e) => e.id) });
    ok('sfx-mute and mix are written to sound/cues.json (off) and sound/sound.json (mix), needing a sound render', J('sound/cues.json').cues.find((c) => c.id === 'S02').off === true && J('sound/sound.json').mix.music === -6 && ap.cmds.join() === 'sound');
    await sleep(50);
    W('sound/sound.applied.json', { at: new Date().toISOString(), cues: [{ id: 'S01', role: 'whoosh', hit: 2 }], settings: { mix: { voice: 0, sfx: 0, music: -6 } } });   // what benefic sound writes (stand-in: this fixture has no music)
    const c1 = await E.checkEdits(T, { cmd: 'sound' });
    W('sound/sound.applied.json', { at: new Date().toISOString(), cues: [{ id: 'S01', role: 'whoosh', hit: 2 }, { id: 'S02', role: 'pop', hit: 27.5 }], settings: { mix: { voice: 0, sfx: 0, music: -2 } } });
    W('review/edits.json', edits().map((e) => (made.some((m) => m.id === e.id) ? { ...e, status: 'applied' } : e)));   // as if re-applied: check again against a mix without the change
    const c2 = await E.checkEdits(T, { ids: made.map((e) => e.id) });
    ok('the check passes when the rendered mix has the cue gone and the level, and fails when not', c1.done.length === 2 && c2.failed.length === 2 && /still in the rendered mix/.test(c2.failed[0].why) && /music -2 dB/.test(c2.failed[1].why), c2.failed.map((e) => e.why).join(' | ').slice(0, 200));
    fs.rmSync(path.join(TD, 'sound'), { recursive: true, force: true });
    W('review/edits.json', edits().filter((e) => !made.some((m) => m.id === e.id)));
  }
  // ---------- 6. Approve + these notes ----------
  {
    const pj = J('project.json'); pj.stages.review = { status: 'done', at: new Date().toISOString(), note: 'test' }; W('project.json', pj);
    await B.go(`${BASE}/#/review/${T}`); await B.until("window.__benefic?.S?.B && !document.querySelector('#approveFinalBtn').hidden", 15000);
    const label = await B.js("return document.querySelector('#approveFinalBtn').textContent.trim()");
    await B.js("document.querySelector('#approveFinalBtn').click()"); await sleep(200);
    const armed = await B.js("return document.querySelector('#approveFinalBtn').textContent.trim()");
    await B.shot(path.join(OUT, 'approve-final.png'));
    await B.js("document.querySelector('#approveFinalBtn').click()"); await sleep(1500);
    const p2 = J('project.json'), N = J('review/notes.json').notes;
    ok('"Approve + these notes" (click, then click again) approves the review and sends the drafts as final notes', /these 2 note/.test(label) && /Click again/.test(armed) && p2.stages.review.status === 'approved' && N.filter((n) => n.final && n.status === 'sent').length === 2, `${label} → ${armed}; review ${p2.stages.review.status}`);
    const txt = await mcpWait(T, 3);
    ok('Claude gets them flagged final: apply, re-render, then the export, no new review round (with tag + target per note)', /FINAL NOTES/.test(txt) && /No new review round/.test(txt) && /Tag: Wording · about cap-w\d+ \(caption\)/.test(txt) && /Tag: Design · about B09 \(graphic\)/.test(txt) && /APPROVED the review stage with 2 final note/.test(txt), txt.split('\n').slice(0, 3).join(' | ').slice(0, 260));
  }
  // ---------- 7. the Visuals step: moments, option tiles on the real frame, the mini player, your own file ----------
  {
    await B.js("window.__benefic.tab('guide')"); await B.until("document.querySelector('#guide .gd-steps')", 10000);
    await B.js("document.querySelector('#guide .gd-step[data-step=visuals]').click()");
    await B.until("document.querySelectorAll('#guide .gd-moment').length", 10000); await sleep(1200);
    const v = await B.js("return { n: document.querySelectorAll('#guide .gd-moment').length, b01: [...document.querySelectorAll('.gd-moment[data-beat=B01] .gd-tile[data-opt]')].map((t) => ({ opt: t.dataset.opt, on: t.classList.contains('on'), img: t.querySelector('img')?.naturalWidth || 0 })) }");
    const nb = J('plan/beatmap.timed.json').beats.filter((b) => b.treatment !== 'face').length;
    ok('Visuals lists every graphic / B-roll moment with its options as tiles on the real frame (storyboard stills)', v.n === nb && v.b01.length === 2 && v.b01.every((t) => t.img > 0) && v.b01.find((t) => t.opt === 'A').on, JSON.stringify(v));
    await B.js("document.querySelector('.gd-moment[data-beat=B07] .gd-playm').click()"); await sleep(1800);
    const mp = await B.js("const m = document.querySelector('#gdMini'); return { shown: !m.hidden, from: +m.dataset.from, to: +m.dataset.to, t: m.currentTime, beat: m.dataset.beat }");
    const b7 = J('plan/beatmap.timed.json').beats.find((b) => b.id === 'B07');
    ok('the mini player plays the moment from 0.7 s before to 0.7 s after', mp.shown && Math.abs(mp.from - (b7.on - 0.7)) < 0.01 && Math.abs(mp.to - (b7.off + 0.7)) < 0.01 && mp.t >= mp.from && mp.t <= mp.to + 0.1, JSON.stringify(mp));
    await B.shot(path.join(OUT, 'visuals.png'));
    await B.js(`const card = document.querySelector('.gd-moment[data-beat=B13]'); card.querySelector('.gd-ownrow button[data-lay=below]').click();
      const blob = await (await fetch('/media/${T}/plan/stills/B09.jpg')).blob(); const f = new File([blob], 'my own pic.jpg', { type: 'image/jpeg' });
      const dt = new DataTransfer(); dt.items.add(f); card.querySelector('.gd-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))`);
    let ins = null; for (let i = 0; i < 20 && !ins; i++) { await sleep(300); ins = (J('gfx/gfx.json').inserts || []).find((x) => x.beat === 'B13'); }
    ok('dropping your own file on a moment saves it in projects/<job>/assets/own (not the inbox) and sets it as that beat\'s insert, below the speaker', ins && ins.layout === 'below' && ins.file === 'assets/own/my own pic.jpg' && fs.existsSync(path.join(TD, 'assets', 'own', 'my own pic.jpg')) && fs.readdirSync(path.join(ROOT, 'inbox')).join('|') === inboxBefore, JSON.stringify(ins));
    const g2 = await run(['gfx', T, '--json']);
    const sb = J('gfx/spec.json').broll.find((x) => x.id === 'own-B13'), img = path.join(OUT, 'own-below.jpg');
    ok('the next gfx render puts it in (bottom half, the speaker above); frame saved to look at', g2.code === 0 && sb?.layout === 'below' && frame('conform/cut-gfx.mp4', (sb.on + sb.off) / 2, img), `${g2.j?.error || ''} ${img}`);
  }
  // ---------- 8. remove: a typed cut edit, checked on the new timeline + transcript ----------
  {
    const tl = J('timeline.json'), fps = 25, dur = tl.frames / fps;
    const r = await api('POST', `/api/job/${T}/edits`, { type: 'remove', target: { from: 60, to: 61.6 } });
    const id = r.j.edits?.[0]?.id;
    const L = await waitEdits([id]);
    const tl2 = J('timeline.json');
    ok('remove: the range comes out of the cut plan, the cut re-renders, and the check confirms the length and the words', r.status === 200 && r.j.cmds?.join() === 'cut' && L[0]?.status === 'done' && Math.abs(tl2.frames / fps - (dur - 1.6)) < 0.3, `${dur.toFixed(2)} → ${(tl2.frames / fps).toFixed(2)} s; ${L[0]?.status}${L[0]?.why ? `: ${L[0].why}` : ''}`);
  }
  // ---------- 9. picking a tile = the Plan tab's pick ----------
  {
    await B.js("document.querySelector('.gd-moment[data-beat=B01] .gd-tile[data-opt=B]').click()"); await sleep(1200);
    ok('clicking an option tile picks it in plan/beatmap.json (the plan-pick route)', J('plan/beatmap.json').beats.find((b) => b.id === 'B01').pick === 'B');
    ok('no console errors on the review page', !B.errors.length, B.errors.slice(0, 2).join(' | '));
  }
} catch (e) { console.error(e); ok('test ran to the end', false, e.message); }
finally {
  try { B?.close(); } catch {}
  await waitRender(120000).catch(() => {});
  await sleep(6000);   // the plan re-check after a pick
  for (let i = 0; i < 10; i++) { try { fs.rmSync(TD, { recursive: true, force: true }); break; } catch { await sleep(1500); } }
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exitCode = pass === results.length ? 0 : 1;
