#!/usr/bin/env node
// Benefic Studio MCP server (stdio, no dependencies). Claude Code starts it from .mcp.json.
// stdout belongs to the protocol (newline-delimited JSON-RPC 2.0); logs go to stderr.
// It talks to the Studio server (engine/studio/server.mjs), starting it if it isn't running.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const STATE = path.join(process.env.BENEFIC_STORAGE || ROOT, '.cache', 'studio.json');
// Claude Code has no practical tool-call limit unless MCP_TOOL_TIMEOUT (ms) is set (Videohub docs/AGENT-WAIT.md measured 650 s).
const WAIT_DEFAULT = +process.env.MCP_TOOL_TIMEOUT > 0 ? Math.max(20, Math.min(540, Math.floor(+process.env.MCP_TOOL_TIMEOUT / 1000 * 0.9))) : 540;
const log = (...a) => process.stderr.write(a.join(' ') + '\n');

// ---------- the Studio server ----------
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return null; } };
async function ping(port) { try { const r = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(1500) }); const j = await r.json(); return j.app === 'benefic-studio'; } catch { return false; } }
async function ensureServer() {
  const s = readState();
  if (s && await ping(s.port)) return s.port;
  const child = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 200)); const t = readState(); if (t && (t.pid === child.pid || t.pid !== s?.pid) && await ping(t.port)) return t.port; }   // BE1 #28: or the Studio another start made
  throw new Error('The Studio server did not start. Run it by hand to see why: node engine/studio/server.mjs');
}
async function api(method, p, body, timeoutMs = 30000, signal) {
  const port = await ensureServer();
  const r = await fetch(`http://127.0.0.1:${port}${p}`, {
    method, headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: body ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Studio answered ${r.status}`);
  return { port, data: j };
}
const enc = encodeURIComponent;
const mmss = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

function noteText(n) {
  const L = [`- **${n.id}** (${n.status}) at ${mmss(n.t)}${n.t2 != null ? `-${mmss(n.t2)}` : ''} of the cut (version ${n.version ?? '?'})`
    + (n.source ? `; source ${n.source.clip} @ ${n.source.srcSec.toFixed(2)} s` : '') + (n.at?.word != null ? `, word #${n.at.word} "${n.at.text}"` : '')];
  if (n.tag || n.target) L.push(`  ${n.tag ? `Tag: ${n.tag}` : ''}${n.tag && n.target ? ' · ' : ''}${n.target ? `about ${n.target}${n.targetKind ? ` (${n.targetKind})` : ''}: fix that element only` : ''}`);
  L.push(`  Note: ${n.text || '(no text: see the drawing)'}`);
  if (n.said) L.push(`  Being said: ${n.said}`);
  if (n.pin) L.push(`  Pin at x ${(n.pin.x * 100).toFixed(0)}%, y ${(n.pin.y * 100).toFixed(0)}% of the frame`);
  if (n.frame) L.push(`  Frame${n.drawn ? ' with the drawing' : ''}: ${n.frame}`);
  if (n.closeup) L.push(`  Close-up: ${n.closeup}`);
  if (n.before?.frame) L.push(`  What they saw (finished video, graphics in): ${n.before.frame}`);
  if (n.fix) L.push(`  Fixed at ${mmss(n.fix.t)} of the new cut${n.fix.frame ? `, after: ${n.fix.frame}` : ''}`);
  for (const r of n.replies || []) L.push(`  ${r.by === 'claude' ? 'You' : 'User'} replied: ${r.text}`);
  return L.join('\n');
}
// M27 token diet: the long how-to-fix-notes text goes once per job per session; later answers get one line, and every
// answer ends with the job's state from `benefic brief --short` (next step, open notes) so Claude needn't open any JSON.
const told = new Set();
async function stateLine(job) {
  try { const { brief } = await import('../lib/brief.mjs'); return (await brief(job, { short: true })).text; } catch { return ''; }
}
function itemsText(job, items) {
  const L = [];
  for (const it of items) {
    if (it.type === 'notes' && it.finalNotes) { L.push(`FINAL NOTES: the user APPROVED the review with these ${it.notes.length} last note(s). Apply them at their stage, re-render only what changed, benefic qa ${job}, mark each fixed (studio_note_update), then carry on with benefic edit ${job} --go: the export runs next. No new review round (if a re-rendered stage asks for approval again, approve it yourself: benefic approve ${job} <stage>).`); for (const n of it.notes) L.push(noteText(n)); }
    else if (it.type === 'notes') { L.push(`${it.reopened ? 'Note reopened' : `${it.notes.length} note(s) sent`} from the Studio:`); for (const n of it.notes) L.push(noteText(n)); }
    else if (it.type === 'edit-done') L.push(`Typed edit ${it.id} (${it.editType}${it.target ? ` on ${typeof it.target === 'object' ? `${it.target.from}-${it.target.to} s` : it.target}` : ''} → ${JSON.stringify(it.to)}) is DONE: applied and verified in the rebuilt preview. Nothing to do (don't open gfx.json).`);
    else if (it.type === 'edit-failed') L.push(`Typed edit ${it.id} (${it.editType}${it.target ? ` on ${typeof it.target === 'object' ? `${it.target.from}-${it.target.to} s` : it.target}` : ''} → ${JSON.stringify(it.to)}) FAILED its check: ${it.why}. Fix it at that stage (\`benefic edits ${job}\` lists it), re-render, then \`benefic edits ${job} --check\` (done only when the rebuilt output shows it).`);
    else if (it.type === 'edit') L.push(`The user edited the cut in the Studio (${it.segments} segments, ${it.keptSec} s; "${it.note}"). The plan was rewritten with exact edges and a re-render started.`);
    else if (it.type === 'approved') L.push(it.finalNotes ? `The user APPROVED the ${it.stage} stage with ${it.finalNotes} final note(s) (above): apply them, then the export.` : `The user APPROVED the ${it.stage} stage.`);
    else if (it.type === 'note-approved') L.push(it.rule
      ? `The user approved your fix for note ${it.id} ("${it.text || ''}"; you: ${it.reply || '-'}) and asked to MAKE IT A RULE. Bake it in: rewrite the rule this note implies in the right file (the job's style preset presets/<style>/<stage>.json when project.json has a "preset" and the note is about that look, else presets/default/<stage>.json; .claude/skills/<skill>/SKILL.md or profile.json; rewrite the existing rule, never stack a contradicting one), then log it: \`benefic bake ${job} --note ${it.id} --file <that file> --rule "<the rule in one line>"\` (it records the diff in NOTES_LOG.md). Tell the user the rule in one sentence.`
      : `The user approved your fix for note ${it.id}.`);
    else if (it.type === 'plan-note') L.push(`Note on beat ${it.beat} of the beat map: ${it.text}  → change plan/beatmap.json, run \`benefic plan ${job}\` (it re-validates and redraws the storyboard; the Studio reloads).`);
    else if (it.type === 'sound') L.push(`The user changed the mix in the Studio (${it.cues?.length ? `cues ${it.cues.join(', ')}` : 'no cue changes'}${it.mix ? `; levels voice ${it.mix.voice} / SFX ${it.mix.sfx} / music ${it.mix.music} dB` : ''}); saved in sound/cues.json + sound/sound.json and already rendering (benefic sound). Read sound-report.md when it finishes; if they keep moving the same kind of cue, change the rule in presets/default/sound.json.`);
    else if (it.type === 'grade') L.push(`The user set the colour grade in the Studio (${Object.entries(it.settings || {}).map(([k, v]) => `${k} ${v}`).join(', ')}); saved in grade/grade.json and already rendering (benefic grade). Read grade-report.md when it finishes.`);
    else if (it.type === 'plan-pick') L.push(`The user picked option ${it.option} for beat ${it.beat} (already saved in plan/beatmap.json; the storyboard is being redrawn).`);
    else if (it.type === 'guided') L.push(it.part === 'build'
      ? `Guided Studio: ${it.summary}. Read \`benefic brief ${job}\` (CHOICES = what they changed from your picks; it is already in the job's files), then run \`benefic edit ${job} --go\` (only the review stays a gate) and carry on with the loop.`
      : it.part === 'note' ? `Guided Studio, ${it.summary}: take it into account at the right stage (rewrite the rule if it is a lasting preference).`
      : `Guided Studio: ${it.summary}. Nothing for you to do yet (already saved; the stages read it).`);
    else if (it.type === 'style') L.push(`The user picked the style ${it.preset}${Object.keys(it.mix || {}).length ? ` with ${Object.entries(it.mix).map(([p, f]) => `${p} from ${f}`).join(', ')}` : ''} in the Studio (saved in edit.json). Start the edit: \`benefic edit ${job} --go\` (in the background), then carry on with the edit loop.`);
    else if (it.type === 'answer') L.push(`Answer to "${it.question}": ${it.label}${it.text ? ` (${it.text})` : ''}`);
    else L.push(JSON.stringify(it));
  }
  const hasNotes = items.some((it) => it.type === 'notes');
  if (hasNotes && told.has(job)) L.push('', `Same as before: look at the pictures, studio_note_update "claude", fix each at its stage, benefic qa ${job}, studio_note_update "fixed" with a one-line reply, then studio_wait again.`);
  if (!hasNotes || told.has(job)) return L.join('\n');
  told.add(job);
  L.push('', `Look at the pictures (Read the paths: the finished frame shows what they saw, graphics included). For each note: studio_note_update status "claude", then fix it at the right stage: the cut (plan/cut-plan.json → \`benefic cut ${job}\`), a graphic (gfx/gfx.json → \`benefic gfx ${job} --only B07\`: only that graphic re-renders), captions (gfx.json captions → \`benefic gfx ${job}\`), the grade (grade/grade.json → \`benefic grade ${job}\`), the sound (sound/cues.json → \`benefic sound ${job}\`). When the render is done, run \`benefic qa ${job}\` (nothing new may FAIL), then studio_note_update status "fixed" with stage, target and a one-line reply (the Studio grabs the after picture for its Check fixes tour). Then call studio_wait again. Don't end your turn while the user is reviewing.`);
  return L.join('\n');
}

// ---------- tools ----------
const job = { type: 'string', description: 'Job name (the folder under projects/)' };
const TOOLS = {
  studio_open: {
    description: 'Open the Benefic Studio (the browser preview/editor) for a job: starts the local server if needed and opens the browser. Returns the URL. Then tell the user to watch, trim and leave notes, and call studio_wait.',
    schema: { type: 'object', properties: { job, browser: { type: 'boolean', description: 'Open a browser window (default true)' } }, required: ['job'] },
    async run(a) {
      const port = await ensureServer();
      const url = `http://127.0.0.1:${port}/#/review/${encodeURIComponent(a.job)}`;
      if (a.browser !== false) spawn('cmd', ['/c', 'start', '', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
      return `Studio open at ${url}. Ask the user to review there and press "Send to Claude"; then call studio_wait with job "${a.job}".`;
    },
  },
  studio_wait: {
    description: 'Wait for the user in the Studio instead of ending your turn. Returns as soon as they send notes (with times, the words being said, and frame + close-up picture paths), edit the cut, approve a stage, or answer a question. Each thing comes back once. If nothing arrives within `seconds`, it says so: call it again.',
    schema: { type: 'object', properties: { job, seconds: { type: 'number', description: `Max seconds to wait (default ${WAIT_DEFAULT})` } }, required: ['job'] },
    async run(a, signal) {
      const secs = Math.max(5, Math.min(WAIT_DEFAULT, +a.seconds || WAIT_DEFAULT));
      const { data } = await api('GET', `/api/wait/${enc(a.job)}?seconds=${secs}`, null, (secs + 30) * 1000, signal);
      if (!data.items?.length) return `Nothing from the user in ${secs} s. They may still be watching: call studio_wait again (or stop if they said they are done).`;
      const st = await stateLine(a.job);
      return itemsText(a.job, data.items) + (st ? `\n\nSTATE ${st}` : '');
    },
  },
  studio_wait_any: {
    description: 'M21: several videos at once. Wait for the user on ANY of these jobs; returns the first job that has something (notes, edits, approvals, answers), named at the top. Handle it, then call studio_wait_any again with the same list.',
    schema: { type: 'object', properties: { jobs: { type: 'array', items: { type: 'string' }, description: 'Job names' }, seconds: { type: 'number', description: `Max seconds to wait (default ${WAIT_DEFAULT})` } }, required: ['jobs'] },
    async run(a, signal) {
      const secs = Math.max(5, Math.min(WAIT_DEFAULT, +a.seconds || WAIT_DEFAULT));
      const { data } = await api('GET', `/api/wait-any?jobs=${enc(JSON.stringify(a.jobs || []))}&seconds=${secs}`, null, (secs + 30) * 1000, signal);
      if (!data.items?.length) return `Nothing from the user on ${a.jobs.join(', ')} in ${secs} s: call studio_wait_any again (or stop if they said they are done).`;
      const st = await stateLine(data.job);
      return `JOB ${data.job}\n${itemsText(data.job, data.items)}${st ? `\n\nSTATE ${st}` : ''}`.replace(/call studio_wait again/g, `call studio_wait_any again with jobs [${a.jobs.join(', ')}]`);
    },
  },
  studio_notes: {
    description: 'List the review notes of a job (optionally only one status: draft, sent, claude, fixed, wontfix, approved).',
    schema: { type: 'object', properties: { job, status: { type: 'string' } }, required: ['job'] },
    async run(a) {
      const { port, data } = await api('GET', `/api/job/${enc(a.job)}/notes`);
      const list = data.filter((n) => !a.status || n.status === a.status).map((n) => { const abs = (r) => (r ? path.join(ROOT, 'projects', a.job, r) : null); return { ...n, frame: abs(n.frame), closeup: abs(n.closeup), ...(n.before ? { before: { ...n.before, frame: abs(n.before.frame) } } : {}), ...(n.fix ? { fix: { ...n.fix, frame: abs(n.fix.frame) } } : {}) }; });   // BE1 #23
      void port;
      return list.length ? list.map(noteText).join('\n') : 'No notes.';
    },
  },
  studio_note_update: {
    description: 'Answer a review note: set its status ("claude" = working on it, "fixed", "wontfix") and add a short reply the user sees in the Studio. Mark "fixed" only AFTER the re-render finished: the Studio then grabs the after picture for its Check fixes tour (before/after side by side, plays only the changed moments).',
    schema: { type: 'object', properties: { job, id: { type: 'string' }, status: { type: 'string', enum: ['claude', 'fixed', 'wontfix'] }, reply: { type: 'string' }, stage: { type: 'string', description: 'Which stage the fix changed: cut, audio, plan, graphics, color, sound, other (the Check fixes tour shows it)' }, target: { type: 'string', description: 'What was changed, e.g. B07, S05, cue-plan segment 12' } }, required: ['job', 'id'] },
    async run(a) { const { data } = await api('POST', `/api/job/${enc(a.job)}/notes/${enc(a.id)}/agent`, { status: a.status, reply: a.reply, stage: a.stage, target: a.target }); return `Note ${data.id} is now ${data.status}.`; },
  },
  studio_ask: {
    description: 'Ask the user a question in the Studio with clickable options (e.g. which of two takes to keep). Options may have an image (a path under the job\'s project folder, e.g. "conform/joins.jpg"). Waits for the click.',
    schema: { type: 'object', properties: { job, question: { type: 'string' }, options: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, detail: { type: 'string' }, image: { type: 'string' } }, required: ['label'] } }, seconds: { type: 'number' } }, required: ['job', 'question', 'options'] },
    async run(a, signal) {
      const secs = Math.max(5, Math.min(WAIT_DEFAULT, +a.seconds || WAIT_DEFAULT));
      const { data } = await api('POST', `/api/job/${enc(a.job)}/ask`, { question: a.question, options: a.options, seconds: secs }, (secs + 30) * 1000, signal);
      return data.answer ? `The user chose: ${data.answer.label}${data.answer.text ? ` (${data.answer.text})` : ''}` : 'No answer yet (the question stays open in the Studio; its answer will come through studio_wait).';
    },
  },
  studio_refresh: {
    description: 'Tell the Studio a new version is ready (it also reloads by itself when timeline.json changes) with a short message shown to the user.',
    schema: { type: 'object', properties: { job, message: { type: 'string' } }, required: ['job'] },
    async run(a) { await api('POST', `/api/job/${enc(a.job)}/refresh`, { message: a.message || '' }); return 'Studio told to reload.'; },
  },
};

// ---------- JSON-RPC over stdio ----------
const out = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const inflight = new Map();
async function onMessage(m) {
  if (m.method === 'initialize') return out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'benefic-studio', version: '0.4.0' } } });
  if (m.method === 'ping') return out({ jsonrpc: '2.0', id: m.id, result: {} });
  if (m.method === 'tools/list') return out({ jsonrpc: '2.0', id: m.id, result: { tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.schema })) } });
  if (m.method === 'notifications/cancelled') { inflight.get(m.params?.requestId)?.abort(); return; }
  if (m.method === 'tools/call') {
    const t = TOOLS[m.params?.name];
    if (!t) return out({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: `Unknown tool ${m.params?.name}` } });
    const ac = new AbortController(); inflight.set(m.id, ac);
    try { const text = await t.run(m.params.arguments || {}, ac.signal); out({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text }] } }); }
    catch (e) { if (!ac.signal.aborted) out({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }); }
    finally { inflight.delete(m.id); }
    return;
  }
  if (m.id != null && m.method) out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } });
}
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d; let k;
  while ((k = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch { log('bad JSON from client'); continue; }
    onMessage(m).catch((e) => log(e.stack || e));
  }
});
process.stdin.on('end', () => process.exit(0));
