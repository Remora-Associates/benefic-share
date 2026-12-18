// M2 Transcription: one entry point, several engines, one word shape.
//   word = { i, text, start, end, p }   (seconds; p = confidence 0..1 or null)
// Source choice per clip follows the audio roles in docs/03-ROADMAP.md 1.3:
//   synced external mic (primary)  >  the clip's own camera mic (fallback)  >  none.
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ROOT, FFMPEG, PATHS, BeneficError, log, run, runOk, exists, readJSON, writeJSON, writeFileAtomic, ensureDir, fmtTime, whisperLang,
} from './util.mjs';
import { decodeMono } from './audio.mjs';
import { timeMap } from './sync.mjs';
import { loadClipAudio, micHealth } from './speech.mjs';
import { projectDir, inboxDir, loadProject, saveProject } from './project.mjs';
import { pickService, costGate, isServiceFailure, SERVICES } from './services.mjs';

export const PY = process.env.BENEFIC_PYTHON || path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'python.exe');
const VERBATIM_EN = 'Keep every filler word, repeat, false start and restart exactly as spoken (um, uh, I-I, so so).';

// ---------- engines ----------

export async function whisperx(wav, out, { model, language, prompt, device, batch, verbatim }) {
  if (!exists(PY)) throw new BeneficError('WhisperX Python environment not found', 'Run the M2 setup: see engine/py/README.md, or set BENEFIC_PYTHON.');
  const args = [path.join(ROOT, 'engine', 'py', 'transcribe.py'), wav, out, '--model', model, '--device', device || 'auto', '--batch', String(batch || 8)];
  if (whisperLang(language)) args.push('--language', whisperLang(language));   // BE1 #21: "eng" from ElevenLabs â†’ "en"
  if (prompt) args.push('--prompt', prompt);
  if (!verbatim) args.push('--no-verbatim');
  await ensureDir(PATHS.models);
  let buf = '';
  const r = await run(PY, args, {
    lock: 'gpu',
    // Temp, caches and model downloads come from STORAGE_ENV (util.run): all on the Benefic drive.
    env: { PYTHONIOENCODING: 'utf-8' },
    onStderr: (s) => { buf += s; let k; while ((k = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); if (line.startsWith('PROGRESS ')) log(`      ${line.slice(9)}`); } },
  });
  if (r.code !== 0) {
    const tail = r.stderr.trim().split(/\r?\n/).filter((l) => !l.startsWith('PROGRESS')).slice(-6).join(' | ');
    throw new BeneficError(`WhisperX failed: ${tail}`, /CUDA|cudnn|cublas/i.test(tail) ? 'GPU problem: retry with --device cpu, or reinstall CUDA torch (engine/py/README.md).' : 'See the error above; try --device cpu or a smaller --model.');
  }
  return readJSON(out);
}

async function smallMp3(wav) {
  const mp3 = wav.replace(/\.wav$/i, '.upload.mp3');
  await runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', '-i', wav, '-ac', '1', '-ar', '16000', '-b:a', '48k', mp3], 'upload encode');
  return mp3;
}

async function assemblyai(wav, out, { language, vocab, verbatim }) {
  const key = process.env.ASSEMBLYAI_API_KEY;
  if (!key) throw new BeneficError('ASSEMBLYAI_API_KEY is not set', 'Set it as a Windows environment variable (never paste keys in chat), or use --engine whisperx.');
  const mp3 = await smallMp3(wav);
  const up = await fetch('https://api.assemblyai.com/v2/upload', { method: 'POST', headers: { authorization: key }, body: await fsp.readFile(mp3) });
  if (!up.ok) throw new BeneficError(`AssemblyAI upload failed (${up.status})`, 'Check the key and your connection.');
  const { upload_url } = await up.json();
  const body = { audio_url: upload_url, speech_models: ['universal-3-pro', 'universal-2'], disfluencies: true, punctuate: true, format_text: true };
  if (language) body.language_code = language; else body.language_detection = true;
  if (vocab.length) body.keyterms_prompt = vocab.slice(0, 100);
  if (verbatim && (!language || language.startsWith('en'))) body.prompt = VERBATIM_EN;
  const cr = await fetch('https://api.assemblyai.com/v2/transcript', { method: 'POST', headers: { authorization: key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!cr.ok) throw new BeneficError(`AssemblyAI request failed (${cr.status}): ${await cr.text()}`, 'Check the key/plan.');
  const { id } = await cr.json();
  let t;
  const MAX_MIN = 30, until = Date.now() + MAX_MIN * 60e3;   // BE1 low: the poll had no end (a stuck job hung forever)
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    if (Date.now() > until) { await fsp.rm(mp3, { force: true }); throw new BeneficError(`AssemblyAI did not finish transcript ${id} in ${MAX_MIN} min`, 'Try again later or use --engine whisperx. Its result may still arrive in your AssemblyAI dashboard under that id: re-running uploads (and charges) again.'); }
    t = await (await fetch(`https://api.assemblyai.com/v2/transcript/${id}`, { headers: { authorization: key }, signal: AbortSignal.timeout(30e3) })).json();
    if (t.status === 'completed') break;
    if (t.status === 'error') throw new BeneficError(`AssemblyAI error: ${t.error}`, 'Try again or use --engine whisperx.');
  }
  await fsp.rm(mp3, { force: true });
  const words = (t.words || []).map((w, i) => ({ i, text: w.text, start: w.start / 1000, end: w.end / 1000, p: w.confidence ?? null }));
  const res = { engine: 'assemblyai', model: t.speech_model || 'universal', language: t.language_code || language || null, words, segments: segmentsFrom(words) };
  await writeJSON(out, res);
  return res;
}

async function elevenlabs(wav, out, { language, vocab }) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new BeneficError('ELEVENLABS_API_KEY is not set', 'Set it as a Windows environment variable, or use --engine whisperx.');
  const mp3 = await smallMp3(wav);
  const data = await fsp.readFile(mp3);
  let j = null; let lastErr = '';
  for (const model of ['scribe_v2', 'scribe_v1']) {
    const fd = new FormData();
    fd.append('model_id', model); fd.append('timestamps_granularity', 'word'); fd.append('tag_audio_events', 'true');
    if (language) fd.append('language_code', language);
    if (model === 'scribe_v2') for (const k of vocab.slice(0, 50)) fd.append('keyterms', k);
    fd.append('file', new Blob([data], { type: 'audio/mpeg' }), 'audio.mp3');
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: fd });
    if (r.ok) { j = await r.json(); j._model = model; break; }
    lastErr = `${r.status} ${await r.text()}`;
    if (r.status === 401 || r.status === 403) break;
  }
  await fsp.rm(mp3, { force: true });
  if (!j) throw new BeneficError(`ElevenLabs failed: ${lastErr.slice(0, 200)}`, 'Check the key/plan.');
  const words = (j.words || []).filter((w) => w.type === 'word').map((w, i) => ({ i, text: w.text.trim(), start: w.start, end: w.end, p: w.logprob != null ? +Math.exp(w.logprob).toFixed(3) : null }));
  const res = { engine: 'elevenlabs', model: j._model, language: j.language_code || language || null, words, segments: segmentsFrom(words) };
  await writeJSON(out, res);
  return res;
}

const ENGINES = { whisperx, assemblyai, elevenlabs };

// ---------- helpers ----------

/** Group words into segments at sentence ends or gaps over 1.2 s (where retakes usually start). */
export function segmentsFrom(words, gap = 1.2) {
  const segs = []; let s = 0;
  for (let i = 0; i < words.length; i++) {
    const end = i === words.length - 1 || /[.?!]["')\]]?$/.test(words[i].text) || words[i + 1].start - words[i].end > gap;
    if (end) { segs.push({ start: words[s].start, end: words[i].end, text: words.slice(s, i + 1).map((w) => w.text).join(' '), words: [s, i] }); s = i + 1; }
  }
  return segs;
}

/** Names/terms to spell right: inbox/<job>/vocab.txt (one per line) + profile.json "vocab". */
export async function loadVocab(job) {
  // M41: the names glossary (profile vocab/glossary, inbox vocab.txt/glossary.txt, projects/<job>/glossary.txt), terms only
  return (await import('./glossary.mjs')).glossaryTerms(job);
}

/**
 * Pull word edges out of measured silence: ASR often stretches a word into the pause around it.
 * Silence = a run of ≥150 ms of 10 ms frames below clamp(floor + 14 dB, -60, -30).
 */
export async function snapWordsToSpeech(words, wav) {
  const rate = 8000, hop = 80; // 10 ms
  const s = await decodeMono(wav, rate);
  const n = Math.floor(s.length / hop);
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let e = 0; for (let k = i * hop; k < (i + 1) * hop; k++) e += s[k] * s[k]; db[i] = 10 * Math.log10(e / hop + 1e-12); }
  const sorted = Float32Array.from(db).sort();
  const floor = sorted[Math.floor(n * 0.1)] || -90;
  const thr = Math.min(-30, Math.max(-60, floor + 14));
  const silent = new Uint8Array(n);
  for (let i = 0; i < n;) {
    if (db[i] >= thr) { i++; continue; }
    let j = i; while (j < n && db[j] < thr) j++;
    if (j - i >= 15) silent.fill(1, i, j);
    i = j;
  }
  let moved = 0;
  for (const w of words) {
    let a = Math.floor(w.start * 100), b = Math.ceil(w.end * 100) - 1;
    const a0 = a, b0 = b;
    while (a < b - 2 && a < n && silent[a]) a++;
    while (b > a + 2 && b < n && b >= 0 && silent[b]) b--;
    if (a !== a0 || b !== b0) {
      moved++;
      w.start = +(a / 100).toFixed(3);
      w.end = +((b + 1) / 100).toFixed(3);
      w.snapped = true;
    }
  }
  return { moved, thresholdDb: +thr.toFixed(1), floorDb: +floor.toFixed(1) };
}

function sentencesTxt(words, segs) {
  return segs.map((sg) => `${sg.start.toFixed(2).padStart(8)}-${sg.end.toFixed(2).padStart(8)}  ${sg.text}`).join('\n') + '\n';
}
function wordsTxt(words) {
  return words.map((w) => `${String(w.i).padStart(5)}  ${w.start.toFixed(2).padStart(8)}  ${w.text}${w.p != null && w.p < 0.6 ? '  (?)' : ''}`).join('\n') + '\n';
}

// ---------- the job ----------

/**
 * Transcribe a job.
 * opts: { engine (omit = M27 services: local WhisperX unless a cloud service is switched on), model='large-v3', language, device, batch, verbatim=true, force, yesSpend }
 */
export async function transcribeJob(job, opts = {}) {
  const pick = await pickService('transcribe', { job, flag: opts.engine, localName: 'whisperx' });
  const o = { model: 'large-v3', verbatim: true, batch: 8, ...opts, engine: pick.engine };
  let serviceNote = pick.fallback ? pick.reason : '';
  if (serviceNote) log(`  ⚠ ${serviceNote}`);
  if (!ENGINES[o.engine]) throw new BeneficError(`Unknown engine "${o.engine}"`, `Use one of: ${Object.keys(ENGINES).join(', ')}`);
  const pDir = projectDir(job);
  const media = await readJSON(path.join(pDir, 'analysis', 'media.json'));
  const sync = await readJSON(path.join(pDir, 'analysis', 'sync.json')) || { clips: {} };
  if (!media) throw new BeneficError(`"${job}" hasn't been through intake yet`, `Run: benefic intake ${job}`);
  const t0 = Date.now();
  const project = await loadProject(job);
  const prevStage = project.stages.transcribe;
  project.stages.transcribe = { status: 'running', at: new Date().toISOString() };
  await saveProject(project);

  const byId = new Map(media.assets.map((a) => [a.id, a]));
  const clips = media.rawOrder.map((id) => byId.get(id)).filter(Boolean);

  // Plan: which audio source feeds each clip.
  const plan = clips.map((c) => {
    const s = sync.clips?.[c.id];
    if (s?.status === 'synced' && byId.get(s.audio)?.outputs?.wav) return { clip: c, source: byId.get(s.audio), kind: 'mic', map: timeMap(s), sync: s };
    if (c.outputs?.wav) return { clip: c, source: c, kind: 'camera', map: { a: 0, b: 1 } };
    return { clip: c, source: null, kind: 'none' };
  });
  const sources = [...new Map(plan.filter((p) => p.source).map((p) => [p.source.id, p.source])).values()];
  const vocab = await loadVocab(job);
  const prompt = vocab.length ? `Names and terms: ${vocab.join(', ')}.` : '';
  if (SERVICES[o.engine]?.paid) {   // M27 cost gate: an estimate first, and a yes over the confirm line
    const hours = sources.reduce((t, s) => t + (s.probe?.duration || 0), 0) / 3600;
    let c;
    try { c = await costGate(o.engine, hours, { job, yes: o.yesSpend || !!process.env.BENEFIC_YES_SPEND }); }
    catch (e) { if (prevStage) project.stages.transcribe = prevStage; else delete project.stages.transcribe; await saveProject(project); throw e; }
    log(`  ${SERVICES[o.engine].label}: about $${c.usd.toFixed(2)} for ${(hours * 60).toFixed(0)} min of audio`);
  }
  log(`▶ Transcribe "${job}": ${clips.length} clip(s) from ${sources.length} audio source(s), engine ${o.engine}${o.engine === 'whisperx' ? ` ${o.model}` : ''}${vocab.length ? `, ${vocab.length} vocab term(s)` : ''}`);

  // 1. Transcribe each source once (cached by content + settings).
  const tDir = await ensureDir(path.join(pDir, 'analysis', 'transcripts'));
  const transcripts = new Map();
  const getTranscript = async (src, why = '') => {
    if (transcripts.has(src.id)) return transcripts.get(src.id);
    const wav = path.join(pDir, src.outputs.wav);
    const key = crypto.createHash('sha1').update(JSON.stringify([src.fingerprint, o.engine, o.model, o.language || '', prompt, o.verbatim])).digest('hex').slice(0, 16);
    const out = path.join(tDir, `${src.id}.json`);
    let tr = !o.force && await readJSON(out);
    if (tr && tr.cacheKey === key) { log(`  ${src.id}: cached (${tr.words.length} words)`); transcripts.set(src.id, tr); return tr; }
    log(`  ${src.id}: transcribing ${fmtTime(src.probe.duration)} of ${src.role === 'audio' ? 'external-mic' : 'camera'} audio${why}…`);
    try {
      tr = await ENGINES[o.engine](wav, out, { model: o.model, language: o.language, prompt, vocab, device: o.device, batch: o.batch, verbatim: o.verbatim });
    } catch (e) {   // M27: a cloud service that fails falls back to local WhisperX (no retry: a retry is a new charge), unless it was asked for by name
      if (o.engine === 'whisperx' || pick.explicit || !isServiceFailure(e)) throw e;
      serviceNote = `${SERVICES[o.engine]?.label || o.engine} failed (${String(e.message).slice(0, 120)}): used WhisperX instead`;
      log(`  ⚠ ${serviceNote}`);
      o.engine = 'whisperx';
      tr = await ENGINES.whisperx(wav, out, { model: o.model, language: o.language, prompt, vocab, device: o.device, batch: o.batch, verbatim: o.verbatim });
    }
    tr.words.forEach((w, i) => { w.i = i; });
    tr.snap = await snapWordsToSpeech(tr.words, wav);
    tr.segments = segmentsFrom(tr.words);
    tr.cacheKey = key; tr.source = src.id; tr.sourceRole = src.role; tr.created = new Date().toISOString();
    await writeJSON(out, tr);
    log(`    ${tr.words.length} words, ${tr.snap.moved} edge(s) snapped out of silence`);
    transcripts.set(src.id, tr);
    return tr;
  };
  for (const src of sources) await getTranscript(src);

  // 2. Map words onto each camera clip's own timeline.
  const wDir = await ensureDir(path.join(pDir, 'analysis', 'words'));
  const summary = [];
  const md = [`# Transcript: ${job}`, '', `Engine: ${o.engine}${o.engine === 'whisperx' ? ` (${o.model})` : ''} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, ''];
  for (const p of plan) {
    const c = p.clip;
    if (!p.source) {
      summary.push({ clip: c.id, status: 'no-audio' });
      md.push(`## ${c.id}`, '', '_No audio to transcribe (no camera sound and no synced mic)._', '');
      continue;
    }
    const tr = transcripts.get(p.source.id);
    const dur = c.probe.duration;
    const { a, b } = p.map;
    let words = [];
    for (const w of tr.words) {
      const s = (w.start - a) / b, e = (w.end - a) / b;
      const mid = (s + e) / 2;
      if (mid < 0 || mid > dur) continue;
      words.push({ i: words.length, text: w.text, start: +Math.max(0, s).toFixed(3), end: +Math.min(dur, e).toFixed(3), p: w.p, src: w.i });
    }
    // L3: where the mic dropped out (digital silence) or wasn't recording, the mic transcript has no words.
    // Transcribe this clip's camera audio and fill those stretches with its words (marked audio: "camera");
    // the cut keeps them and plays the camera audio there.
    let backup = [];
    if (p.kind === 'mic' && c.outputs?.wav) {
      const ca = await loadClipAudio(pDir, c, byId, sync.clips);
      backup = (await micHealth(ca)).filter((e) => e.kind === 'dropout' || e.kind === 'no-mic');
      if (backup.length) {
        const ctr = await getTranscript(c, ` (mic ${backup.map((e) => e.kind).join('/')} in ${backup.length} place(s))`);
        const inside = (w) => { const m = (w.start + w.end) / 2; return backup.some((e) => m >= e.start - 0.25 && m <= e.end + 0.25); };   // a word either side too: edge words are often half-lost
        const filled = ctr.words.filter(inside).map((w) => ({ text: w.text, start: +w.start.toFixed(3), end: +w.end.toFixed(3), p: w.p, src: null, audio: 'camera', camSrc: w.i }));
        words = [...words.filter((w) => !inside(w)), ...filled].sort((x, y) => x.start - y.start);
        words.forEach((w, i) => { w.i = i; });
        log(`    ${c.id}: ${filled.length} word(s) taken from the camera mic where the external mic failed`);
      }
    }
    // M41: known mishearings of glossary names corrected (texts only); near misses listed in the report
    const GL = await import('./glossary.mjs'), gfix = GL.fixWords(words, await GL.loadGlossary(job));
    if (gfix.fixed.length) log(`    ${c.id}: ${gfix.fixed.length} name(s) corrected from the glossary (${[...new Set(gfix.fixed.map((x) => `${x.from} → ${x.to}`))].slice(0, 4).join('; ')})`);
    const segs = segmentsFrom(words);
    const lowConf = words.filter((w) => w.p != null && w.p < 0.6).length;
    const doc = {
      clip: c.id, duration: dur, language: tr.language, engine: tr.engine, model: tr.model,
      source: { asset: p.source.id, kind: p.kind, map: { recorderTime: `${a.toFixed(4)} + ${b.toFixed(8)} × clipTime` } },
      words, segments: segs, ...(backup.length ? { backup: backup.map((e) => ({ kind: e.kind, start: e.start, end: e.end })) } : {}),
      ...(gfix.fixed.length || gfix.checks.length ? { glossary: { at: new Date().toISOString(), fixed: gfix.fixed, checks: gfix.checks } } : {}),
    };
    await writeJSON(path.join(wDir, `${c.id}.json`), doc);
    await writeFileAtomic(path.join(wDir, `${c.id}.words.txt`), wordsTxt(words));
    await writeFileAtomic(path.join(wDir, `${c.id}.sentences.txt`), sentencesTxt(words, segs));
    summary.push({ clip: c.id, status: 'ok', source: p.source.id, audio: p.kind, words: words.length, lowConfidence: lowConf });
    md.push(`## ${c.id}  ·  ${fmtTime(dur)}  ·  audio: ${p.kind === 'mic' ? `external mic (${p.source.id})` : 'camera mic'}`, '');
    for (const sg of segs) md.push(`\`${fmtTime(sg.start)}\` ${sg.text}  `);
    md.push('');
    for (const x of gfix.fixed) md.push(`- Glossary: \`${fmtTime(x.t)}\` "${x.from}" → "${x.to}"`);
    for (const x of gfix.checks) md.push(`- CHECK glossary: \`${fmtTime(x.t)}\` "${x.word}" ~ "${x.term}" (${x.why})`);
    if (gfix.fixed.length || gfix.checks.length) md.push('');
  }
  await writeFileAtomic(path.join(pDir, 'transcript.md'), md.join('\n') + '\n');

  const fails = summary.filter((s) => s.status !== 'ok').length;
  project.stages.transcribe = {
    status: 'done', at: new Date().toISOString(),
    note: `${summary.filter((s) => s.status === 'ok').length}/${clips.length} clip(s), ${o.engine}${fails ? `, ${fails} without audio` : ''}${serviceNote ? ` (${serviceNote})` : ''}`,
  };
  if (['done', 'approved'].includes(project.stages.cut?.status)) project.stages.cut.status = 'stale';
  await saveProject(project);
  log(`✔ Transcribe done in ${((Date.now() - t0) / 1000).toFixed(1)} s → transcript.md`);
  return { job, engine: o.engine, ...(serviceNote ? { service: serviceNote } : {}), clips: summary, transcript: path.join(pDir, 'transcript.md') };
}
