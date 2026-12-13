// M27: process + token diet + optional services.   node engine/test/m27-test.mjs   (Studio running: benefic studio)
// Done-when (docs/06-EDIT-STUDIO-PLAN.md): CLAUDE.md is a short router and nothing from its old command table is lost
// (benefic help <cmd> prints it); benefic brief gives a job in ~15 lines and is far smaller than the files it replaces;
// studio_wait sends the long how-to once and a state line every time; services are off by default, a switched-on service
// without its key falls back to WhisperX and says why, the cost gate stops a paid call over the line; the Studio Settings
// page shows and switches them; a ≥ 20 min recording asks first; frames stay within the budget. Restores everything it touches.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openBrowser, ROOT, sleep } from './m21-browser.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const CLI = path.join(ROOT, 'engine', 'bin', 'benefic.mjs');
const cli = (args, env = {}) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { cwd: ROOT, env: { ...process.env, ...env } }); let o = '', e = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d)); p.on('close', (code) => resolve({ code, o, e })); });
const PROFILE = path.join(ROOT, 'profile.json');
const profileBefore = fs.existsSync(PROFILE) ? fs.readFileSync(PROFILE) : null;
const restoreProfile = () => { if (profileBefore) fs.writeFileSync(PROFILE, profileBefore); else fs.rmSync(PROFILE, { force: true }); };
delete process.env.ELEVENLABS_API_KEY; delete process.env.ASSEMBLYAI_API_KEY;   // the tests below assume no keys
const noKeys = { ELEVENLABS_API_KEY: '', ASSEMBLYAI_API_KEY: '' };
const TMPJOB = '_test-m27', TJ = path.join(ROOT, 'projects', TMPJOB);

try {
  // ---------- 1. CLAUDE.md router + benefic help ----------
  {
    const c = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
    const before = fs.readFileSync(path.join(ROOT, 'docs', 'planning', 'CLAUDE-before-M27.md'), 'utf8');
    ok('CLAUDE.md is a router under 5 KB (was 23 KB)', Buffer.byteLength(c) < 5000, `${Buffer.byteLength(before)} → ${Buffer.byteLength(c)} bytes (${Math.round(100 - Buffer.byteLength(c) / Buffer.byteLength(before) * 100)} % less loaded every session)`);
    ok('it keeps the hard rules (inbox read-only, Z: storage, keys in env vars, previews ≠ deliverable, vendored code)', ['inbox/', 'Z:', 'environment variables', 'benefic export', 'vendor'].every((w) => c.includes(w)));
    const cmds = fs.readFileSync(path.join(ROOT, 'docs', 'COMMANDS.md'), 'utf8');
    const rows = before.split(/\r?\n/).filter((l) => /^\| `?\(?(benefic|M19)/.test(l) || /^\| \(M19/.test(l));
    const lost = rows.filter((r) => !cmds.includes(r.replace(/^\| (.+?) \| (.+) \|$/, '$2')));
    ok('every row of the old command table is in docs/COMMANDS.md word for word', rows.length > 30 && !lost.length, `${rows.length} rows${lost.length ? `, lost: ${lost[0].slice(0, 80)}` : ''}`);
    const src = fs.readFileSync(CLI, 'utf8');
    const cases = [...src.matchAll(/case '([a-z-]+)':/g)].map((m) => m[1]).filter((x) => x !== 'help');
    const idx = (await cli(['help'])).o;
    const missing = [];
    for (const k of cases) { const r = (await cli(['help', k])).o; if (/^No command/.test(r)) missing.push(k); }
    ok('benefic help <command> answers for every command the CLI has', !missing.length, missing.length ? `missing: ${missing.join(', ')}` : `${cases.length} commands`);
    const t = (await cli(['help', 'transcribe'])).o;
    ok('benefic help transcribe = its reference + its flags only', t.includes('# benefic transcribe') && t.includes('--engine') && !t.includes('benefic cut') && t.length < 2500, `${t.length} chars`);
    ok('benefic help (no command) is one line per command', idx.split('\n').filter((l) => /^ {2}\S/.test(l)).length >= 30 && idx.length < 6000, `${idx.length} chars`);
  }

  // ---------- 2. benefic brief ----------
  {
    const r = await cli(['brief', '_test-raw']);
    const lines = r.o.trim().split('\n');
    ok('brief _test-raw: the job, the next step and who does it, setup, rules, services', r.code === 0 && /^JOB _test-raw/.test(lines[0]) && lines.some((l) => l.startsWith('NEXT ')) && lines.some((l) => l.startsWith('SETUP ')) && lines.some((l) => l.startsWith('RULES ')) && lines.some((l) => l.startsWith('SERVICES ')), lines.slice(0, 2).join(' | '));
    ok('brief is about 15 lines or fewer', lines.length <= 16, `${lines.length} lines`);
    const files = ['edit.json', 'project.json', 'review/notes.json', 'PLAN.md'].map((f) => path.join(ROOT, 'projects', '_test-raw', f)).filter((f) => fs.existsSync(f));
    const raw = files.reduce((t, f) => t + fs.statSync(f).size, 0);
    ok('brief is far smaller than the files it replaces (target ≥ 80 % less)', Buffer.byteLength(r.o) < raw * 0.2, `${Buffer.byteLength(r.o)} bytes vs ${raw} bytes in ${files.length} files (${Math.round(100 - Buffer.byteLength(r.o) / raw * 100)} % less)`);

    // a planted job: notes, choices, an edit, a global rule
    fs.rmSync(TJ, { recursive: true, force: true }); fs.mkdirSync(path.join(TJ, 'review'), { recursive: true }); fs.mkdirSync(path.join(TJ, 'analysis'), { recursive: true });
    const p13 = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', '_test-m13', 'project.json'), 'utf8')); p13.job = TMPJOB;
    for (const k of ['cut', 'audio', 'beatmap', 'graphics', 'color', 'sound', 'review', 'export']) delete p13.stages[k];
    p13.preset = 'pack-business';   // the style step is done; intake + transcribe done, the cut not started
    fs.writeFileSync(path.join(TJ, 'project.json'), JSON.stringify(p13, null, 2));
    fs.writeFileSync(path.join(TJ, 'edit.json'), JSON.stringify({ preset: 'pack-business', layers: { music: false }, music: 'none', gates: ['review'], steps: {} }, null, 2));
    fs.writeFileSync(path.join(TJ, 'review', 'notes.json'), JSON.stringify({ next: 3, notes: [
      { id: 'n1', status: 'sent', t: 12.4, text: 'The caption covers my chin here', said: 'and that is why it works', frame: 'review/notes/n1.jpg', tag: 'Design', target: 'captions' },
      { id: 'n2', status: 'approved', t: 30, text: 'old note, done' }] }, null, 2));
    fs.writeFileSync(path.join(TJ, 'review', 'inbox.json'), JSON.stringify({ seq: 1, cursor: 0, items: [{ seq: 1, at: new Date().toISOString(), type: 'notes', ids: ['n1'] }] }, null, 2));
    fs.writeFileSync(path.join(TJ, 'choices.json'), JSON.stringify({ claude: { style: 'pack-business', cut: { speed: 'tight' }, captions: { lines: 2 } }, user: { style: 'pack-business', cut: { speed: 'tightest' }, captions: { lines: 2 } } }, null, 2));
    fs.writeFileSync(path.join(TJ, 'review', 'edits.json'), JSON.stringify([{ id: 'e1', type: 'caption-text', target: 'cap-014', to: 'Here is how it works', status: 'open' }], null, 2));
    const media = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects', '_test-raw', 'analysis', 'media.json'), 'utf8'));
    fs.writeFileSync(path.join(TJ, 'analysis', 'media.json'), JSON.stringify(media));
    const b = (await cli(['brief', TMPJOB])).o;
    ok('brief shows the open note with id, tag, target, words and picture; not the approved one', /NOTE n1 \(sent, Design\) 0:12 on captions: The caption covers my chin/.test(b) && b.includes('n1.jpg') && !b.includes('NOTE n2'), (b.split('\n').find((l) => l.startsWith('NOTE')) || '').slice(0, 120));
    ok('brief shows only what the user changed from Claude\'s picks', /CHOICES cut\.speed: tightest/.test(b) && !/captions\.lines/.test(b));
    ok('brief shows the open typed edit', /EDIT e1 caption-text → cap-014/.test(b));
    ok('brief shows setup changes only (style, music off, gates)', /SETUP .*preset: pack-business.*music: none/.test(b) && !/layers\.audio/.test(b), (b.split('\n').find((l) => l.startsWith('SETUP')) || '').slice(0, 140));
    ok('brief warns about a ≥ 20 min recording with no decision yet', b.includes('LONG RECORDING'));
    const rulesBefore = fs.readFileSync(path.join(ROOT, 'presets', 'RULES.md'), 'utf8');
    fs.appendFileSync(path.join(ROOT, 'presets', 'RULES.md'), '- Never put text over the speaker\'s mouth.\n');
    const b2 = (await cli(['brief', TMPJOB])).o;
    fs.writeFileSync(path.join(ROOT, 'presets', 'RULES.md'), rulesBefore);
    ok('brief prints the global rules from presets/RULES.md', /RULES \(1\) Never put text over the speaker's mouth/.test(b2));
    const s = (await cli(['brief', TMPJOB, '--short'])).o.trim();
    ok('brief --short is one line: next step + note counts', s.split('\n').length === 1 && /NEXT .* notes: 1 open/.test(s), s);

    // ---------- 3. the long-recording question in the edit loop ----------
    const st = JSON.parse((await cli(['edit', TMPJOB, '--json'])).o);
    ok('edit stops at "long-recording" for a 23 min recording', st.next?.id === 'long-recording' && st.next.kind === 'claude', `next: ${st.next?.id}`);
    const st2 = JSON.parse((await cli(['edit', TMPJOB, '--long-edit', '--json'])).o);
    ok('--long-edit answers it (the loop moves on)', st2.next?.id !== 'long-recording' && !st2.steps.find((x) => x.id === 'long-recording' && !x.done), `next: ${st2.next?.id}`);
    const s13 = JSON.parse((await cli(['edit', '_test-m13', '--json'])).o);
    ok('a short recording never asks', !s13.steps.some((x) => x.id === 'long-recording'));

    // ---------- 4. studio_wait: the how-to once, a state line every time ----------
    const mcp = spawn(process.execPath, [path.join(ROOT, 'engine', 'studio', 'mcp.mjs')], { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = ''; const waiting = new Map(); let id = 0;
    mcp.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(line); waiting.get(m.id)?.(m); } catch {} } });
    const rpc = (method, params) => new Promise((r) => { const k = ++id; waiting.set(k, r); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method, params }) + '\n'); });
    await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'm27-test', version: '1' } });
    const w1 = (await rpc('tools/call', { name: 'studio_wait', arguments: { job: TMPJOB, seconds: 5 } })).result?.content?.[0]?.text || '';
    const ib = JSON.parse(fs.readFileSync(path.join(TJ, 'review', 'inbox.json'), 'utf8'));
    ib.seq++; ib.items.push({ seq: ib.seq, at: new Date().toISOString(), type: 'notes', ids: ['n1'], reopened: true }); fs.writeFileSync(path.join(TJ, 'review', 'inbox.json'), JSON.stringify(ib));
    const w2 = (await rpc('tools/call', { name: 'studio_wait', arguments: { job: TMPJOB, seconds: 5 } })).result?.content?.[0]?.text || '';
    mcp.kill();
    ok('studio_wait: the first notes carry the full how-to-fix text', w1.includes('Look at the pictures') && w1.includes('n1'), `${w1.length} chars`);
    ok('studio_wait: later notes get one line instead', !w2.includes('Look at the pictures') && w2.includes('Same as before') && w2.length < w1.length - 500, `${w2.length} chars (was ${w1.length})`);
    ok('studio_wait: every answer ends with the job\'s STATE line', /STATE NEXT .*notes: 1 open/.test(w1) && /STATE NEXT/.test(w2), (w2.split('\n').pop() || '').slice(0, 100));
  }

  // ---------- 5. services: off by default, fallback, cost gate ----------
  {
    restoreProfile(); fs.rmSync(PROFILE, { force: true });
    const S = await import('../lib/services.mjs');
    const st = await S.serviceStatus();
    ok('every service is off by default', st.length === 4 && st.every((x) => !x.on && x.state === 'off'), st.map((x) => x.id).join(', '));
    ok('the status never carries a key value, only whether its variable is set', st.every((x) => typeof x.key === 'boolean' && !JSON.stringify(x).match(/sk_|gsk_|[A-Za-z0-9]{32,}/)));
    let p = await S.pickService('transcribe', { localName: 'whisperx' });
    ok('transcription picks local WhisperX when nothing is switched on', p.engine === 'whisperx' && !p.fallback);
    await S.setService('elevenlabs', true);
    p = await S.pickService('transcribe', { localName: 'whisperx' });
    ok('ElevenLabs on but no key → WhisperX, and it says why', p.engine === 'whisperx' && p.fallback && /ELEVENLABS_API_KEY is not set/.test(p.reason), p.reason);
    process.env.ELEVENLABS_API_KEY = 'test-not-a-real-key';
    p = await S.pickService('transcribe', { localName: 'whisperx' });
    ok('ElevenLabs on with its key set → ElevenLabs', p.engine === 'elevenlabs');
    let threw = null; try { await S.costGate('elevenlabs', 2); } catch (e) { threw = e; }
    ok('cost gate: 2 h of audio (~$0.44) stops with the estimate and the fix', threw && /about \$0\.44/.test(threw.message) && /--yes-spend/.test(threw.fix), threw?.message);
    ok('cost gate: a yes lets it through', (await S.costGate('elevenlabs', 2, { yes: true })).usd === 0.44);
    ok('cost gate: under the line it just goes', (await S.costGate('elevenlabs', 0.5)).usd === 0.11);
    delete process.env.ELEVENLABS_API_KEY;
    let ex = null; try { await S.pickService('transcribe', { flag: 'elevenlabs', localName: 'whisperx' }); } catch (e) { ex = e; }
    ok('--engine elevenlabs with no key is an error with the setx fix (asked for by name: no silent fallback)', ex && /setx ELEVENLABS_API_KEY/.test(ex.fix));
    ok('auth / credit / network errors count as "fall back, don\'t retry"', ['HTTP 401 Unauthorized', 'quota exceeded', 'fetch failed', 'ENOTFOUND api.elevenlabs.io'].every(S.isServiceFailure) && !S.isServiceFailure(new Error('bad audio file')));

    // end to end: the real transcribe command on a cached job, ElevenLabs switched on, no key → WhisperX + the reason in the note
    const pj = path.join(ROOT, 'projects', '_test-raw', 'project.json'); const pjBefore = fs.readFileSync(pj);
    const tr = await cli(['transcribe', '_test-raw', '--json'], noKeys);
    fs.writeFileSync(pj, pjBefore);
    let tj = null; try { tj = JSON.parse(tr.o); } catch {}
    ok('benefic transcribe with ElevenLabs on and no key: WhisperX (cached), reason reported', tj && tj.engine === 'whisperx' && /used WhisperX large-v3 instead/.test(tj.service || '') && /⚠/.test(tr.e), tj ? `${tj.engine}; ${tj.service}` : tr.o.slice(0, 200));
    // the gate inside the real command: a fake key, a tiny confirm line → stops before any call, stage not left "running"
    const prof = JSON.parse(fs.readFileSync(PROFILE, 'utf8')); prof.services.confirmOverUsd = 0.01; fs.writeFileSync(PROFILE, JSON.stringify(prof));
    const g = await cli(['transcribe', '_test-raw', '--json'], { ELEVENLABS_API_KEY: 'test-not-a-real-key' });
    const after = JSON.parse(fs.readFileSync(pj, 'utf8')); fs.writeFileSync(pj, pjBefore);
    let gj = null; try { gj = JSON.parse(g.o); } catch {}
    ok('benefic transcribe over the confirm line stops with the estimate before any upload', g.code === 1 && gj && /would cost about \$0\.0[89]/.test(gj.error) && after.stages.transcribe.status !== 'running', gj?.error);
    const d = await cli(['doctor', '--json'], noKeys);
    let dj = null; try { dj = JSON.parse(d.o); } catch {}
    const row = dj?.checks.find((c) => c.name === 'Service: elevenlabs');
    ok('benefic doctor lists the services (elevenlabs: on, no key, with the fix)', row && row.detail.startsWith('on, no key') && /setx/.test(row.fix), row ? row.detail : '');
    restoreProfile();
  }

  // ---------- 6. Studio Settings page ----------
  {
    const PORT = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port, BASE = `http://127.0.0.1:${PORT}`;
    const OUT = path.join(ROOT, '.cache', 'tmp', 'm27-test'); fs.mkdirSync(OUT, { recursive: true });
    const B = await openBrowser({ width: 1400, height: 900, port: 9337 });
    try {
      await B.go(`${BASE}/#/settings`);
      const shown = await B.until("document.querySelectorAll('#page-settings .svc').length === 4");
      ok('Settings page: a row per service, all off', shown && await B.js("return [...document.querySelectorAll('#page-settings .svc input')].every((i) => !i.checked)"));
      ok('the rail has a Settings button that is lit on this page', await B.js("return !!document.querySelector('.rail-btn[data-page=settings].on')"));
      await B.shot(path.join(OUT, 'settings-off.png'));
      await B.js("document.querySelector('#page-settings .svc[data-id=elevenlabs] input').click()");
      const on = await B.until("document.querySelector('#page-settings .svc[data-id=elevenlabs] .svc-chip')?.textContent.includes('on')");
      const prof = fs.existsSync(PROFILE) ? JSON.parse(fs.readFileSync(PROFILE, 'utf8')) : {};
      ok('switching ElevenLabs on saves it to profile.json and shows its state + privacy line', on && prof.services?.elevenlabs?.on === true && await B.js("return document.querySelector('#page-settings .svc[data-id=elevenlabs] .svc-privacy')?.textContent.includes('audio is sent')"), await B.js("return document.querySelector('#page-settings .svc[data-id=elevenlabs] .svc-chip').textContent"));
      await B.shot(path.join(OUT, 'settings-on.png'));
      await B.js("document.querySelector('#page-settings .svc[data-id=elevenlabs] input').click()");
      const off = await B.until("document.querySelector('#page-settings .svc[data-id=elevenlabs] .svc-chip')?.textContent === 'off'");
      ok('switching it off again works', off && JSON.parse(fs.readFileSync(PROFILE, 'utf8')).services.elevenlabs.on === false);
      ok('no console errors on the Settings page', !B.errors.length, B.errors.slice(0, 2).join(' | '));
    } finally { B.close(); restoreProfile(); }
  }

  // ---------- 7. frames: the budget ----------
  {
    const { frameBudget } = await import('../lib/frames.mjs');
    const a = frameBudget(20), bb = frameBudget(1393), c = frameBudget(2);
    ok('budget: 20 s → 2 fps, 40 frames; 23 min → 100 frames; never under 4 for a 2 s clip', a.fps === 2 && a.count === 40 && bb.count === 100 && bb.fps <= 0.08 && c.count >= 4, `${JSON.stringify(a)} ${JSON.stringify(bb)} ${JSON.stringify(c)}`);
    const r = JSON.parse((await cli(['frames', '_test-raw', '--json'])).o);
    ok('benefic frames on a whole preview: ≤ 100 frames on ≤ 5 sheets', r.frames <= 100 && r.sheets.length <= 5 && r.sheets.every((f) => fs.existsSync(f)), `${r.frames} frames, ${r.sheets.length} sheets, ${r.fps} fps`);
  }
} finally {
  restoreProfile();
  fs.rmSync(TJ, { recursive: true, force: true });
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} passed`);
process.exitCode = pass === results.length ? 0 : 1;
