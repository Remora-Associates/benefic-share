// M69 batch still previews (Joseph's flow: still strips per batch, approved, before the full render; roadmap §2k).
// After the graphics check, the graphics are grouped into batches (the hook first, then by the line plan's section tags, else by threes);
// each batch gets a strip (3 frames per graphic: building, nearly there, held) composited over the cut, in gfx/batches/<id>.jpg, and a
// status in gfx/batches.json: pending | ok | note. A batch whose graphics changed (hash) goes back to pending; the others keep their
// verdict, so a note re-plans only its batch. The gate (presets/<style>/audit.json "batchGate": true, or project.json "batchGate")
// stops the moving render until every batch is ok; `benefic gfx <job> --batches ok all` skips it.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { splitGraph } from './split.mjs';
import { ROOT, FFMPEG, runOk, exists, ensureDir, readJSON, writeJSON, fmtTime } from './util.mjs';
const ghash = (g) => crypto.createHash('sha1').update(JSON.stringify([g.template, g.variant, g.params, g.items, g.title, g.on, g.off, g.layout])).digest('hex').slice(0, 12);

const pDir = (job) => path.join(ROOT, 'projects', job);

/** Pure: group graphics into batches. lines = the line plan's lines (for section tags), optional. */
export function groupBatches(graphics, lines = []) {
  const gs = [...graphics].filter((g) => !g.drop).sort((a, b) => a.on - b.on), out = [];
  const tagAt = (t) => { let tag = ''; for (const l of lines || []) { if (l.tag && l.t0 <= t + 0.05) tag = l.tag; } return tag; };
  const hookEnd = Math.max(4, Math.min(8, (gs[0]?.on ?? 0) + 4));
  const hook = gs.filter((g) => g.on < hookEnd);
  if (hook.length) out.push({ id: 'hook', label: 'Hook', graphics: hook.map((g) => g.id) });
  let cur = null;
  for (const g of gs.filter((x) => !hook.includes(x))) {
    const tag = tagAt(g.on);
    if (!cur || (tag ? tag !== cur.tag : cur.graphics.length >= 3)) { cur = { id: `b${out.length}`, label: tag || `${fmtTime(g.on)}`, tag, graphics: [] }; out.push(cur); }
    cur.graphics.push(g.id);
  }
  return out;
}

/** Build / refresh gfx/batches.json and the strips after a graphics check (spec = gfx/spec.json, stills in gfx/stills/). */
export async function makeBatches(job, spec, { base } = {}) {
  const dir = path.join(pDir(job), 'gfx'), file = path.join(dir, 'batches.json'), old = (await readJSON(file)) || { batches: [] };
  const lp = (await readJSON(path.join(pDir(job), 'plan', 'lineplan.json')))?.lines || [];
  const byId = Object.fromEntries(spec.graphics.map((g) => [g.id, g]));
  const groups = groupBatches(spec.graphics, lp), sdir = await ensureDir(path.join(dir, 'batches'));
  const batches = [];
  for (const b of groups) {
    const hash = b.graphics.map((id) => (byId[id] ? ghash(byId[id]) : id)).join('|');
    const prev = old.batches.find((x) => x.hash === hash);
    const rec = { ...b, hash, status: prev ? prev.status : 'pending', note: prev?.note || '', at: prev?.at || null, strip: `gfx/batches/${b.id}.jpg`, span: [byId[b.graphics[0]]?.on ?? 0, byId[b.graphics.at(-1)]?.off ?? 0] };
    if (!prev || !exists(path.join(pDir(job), rec.strip))) await strip(job, b.graphics.map((id) => byId[id]).filter(Boolean), path.join(sdir, `${b.id}.jpg`), base);
    batches.push(rec);
  }
  const out = { job, updated: new Date().toISOString(), batches };
  await writeJSON(file, out);
  return out;
}

async function strip(job, gs, out, base) {
  const tmp = await ensureDir(path.join(ROOT, '.cache', 'tmp', 'batches', job)), stills = path.join(pDir(job), 'gfx', 'stills');
  const tiles = [];
  for (const g of gs) for (const [suf, frac] of [['-a', 0.3], ['-b', 0.65], ['', 1]]) {
    const png = path.join(stills, `${g.id}${suf}.png`); if (!exists(png)) continue;
    const t = g.on + (g.holdT ?? 0.5) * frac, f = path.join(tmp, `${tiles.length}.jpg`);
    if (base && exists(base)) await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-ss', t.toFixed(3), '-i', base, '-i', png, '-frames:v', '1', '-filter_complex', `[0:v]${g.reframe?.y0 != null ? `split[a][b];${splitGraph(g.reframe, '[b]', '[a]', 'sq').join(';')};[sq]` : ''}scale=270:-2[v];[1:v]scale=270:-2[o];[v][o]overlay=0:0`, '-q:v', '3', f], `strip ${g.id}`);
    else await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', png, '-vf', 'scale=270:-2', '-q:v', '3', f], `strip ${g.id}`);
    tiles.push(f);
  }
  if (!tiles.length) return;
  for (const [k, f] of tiles.entries()) await fsp.rename(f, path.join(tmp, `t${String(k).padStart(3, '0')}.jpg`));
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-framerate', '1', '-i', path.join(tmp, 't%03d.jpg'), '-vf', `tile=${Math.min(9, tiles.length)}x${Math.ceil(tiles.length / 9)}:padding=6:margin=6:color=0x202020`, '-frames:v', '1', '-q:v', '3', out], 'batch strip');
  for (const f of fs.readdirSync(tmp)) await fsp.unlink(path.join(tmp, f));
}

/** Set a batch's verdict: ok | note (with text) | pending. id = a batch id or "all". */
export async function setBatch(job, id, status, note = '') {
  const file = path.join(pDir(job), 'gfx', 'batches.json'), B = await readJSON(file);
  if (!B) throw new Error(`No batches yet for ${job}: run benefic gfx ${job}`);
  if (!['ok', 'note', 'pending'].includes(status)) throw new Error('status must be ok, note or pending');
  const hit = B.batches.filter((b) => id === 'all' || b.id === id);
  if (!hit.length) throw new Error(`No batch ${id} (have ${B.batches.map((b) => b.id).join(', ')})`);
  for (const b of hit) { b.status = status; b.note = status === 'note' ? String(note).slice(0, 2000) : ''; b.at = new Date().toISOString(); }
  await writeJSON(file, B);
  return B;
}

/** Is the gate on for this job, and is it open? */
export async function gateState(job) {
  const project = await readJSON(path.join(pDir(job), 'project.json')), audit = await readJSON(path.join(ROOT, 'presets', project?.preset || 'default', 'audit.json'));
  const on = project?.batchGate ?? audit?.batchGate ?? false, B = await readJSON(path.join(pDir(job), 'gfx', 'batches.json'));
  const waiting = (B?.batches || []).filter((b) => b.status !== 'ok');
  return { on: !!on, open: !on || (B && !waiting.length), waiting, batches: B?.batches || [] };
}

export function formatBatches(B) {
  return (B.batches || []).map((b) => `${b.id.padEnd(5)} ${b.status.padEnd(7)} ${b.label} (${b.graphics.join(', ')})${b.note ? `  note: ${b.note}` : ''}  → ${b.strip}`).join('\n') || 'no batches';
}
