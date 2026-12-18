// M27: optional cloud services. Local is the default and always works offline; each paid/cloud service is an opt-in
// switch in profile.json "services" (a job's project.json "services" overrides it; a command flag overrides both).
// Keys come ONLY from environment variables (never .env files, env.local or shell profiles). A key is never printed,
// written or asked for in the chat: the user sets it with `setx NAME value` in their own terminal and restarts Claude Code.
// Paid calls over the confirm threshold need an explicit yes (--yes-spend). A failing service falls back to the local
// default and says why; no retries (each retry would be a new charge).
import path from 'node:path';
import { ROOT, readJSON, readJSONStrict, writeJSON, BeneficError } from './util.mjs';

export const PROFILE = path.join(ROOT, 'profile.json');

/** id → what it is. `usdPerHour` is an estimate (set your own in profile.json services.<id>.usdPerHour). */
export const SERVICES = {
  elevenlabs: { label: 'ElevenLabs Scribe', env: 'ELEVENLABS_API_KEY', uses: ['transcribe'], local: 'WhisperX large-v3', paid: true, usdPerHour: 0.22,
    gives: 'speaker labels on calls, key terms', privacy: 'your audio is sent to ElevenLabs', keyTip: 'elevenlabs.io → API Keys → tick Speech to Text only' },
  assemblyai: { label: 'AssemblyAI', env: 'ASSEMBLYAI_API_KEY', uses: ['transcribe'], local: 'WhisperX large-v3', paid: true, usdPerHour: 0.15,
    gives: 'verbatim fillers and restarts', privacy: 'your audio is sent to AssemblyAI', keyTip: 'assemblyai.com → API keys' },
  groq: { label: 'Groq Whisper', env: 'GROQ_API_KEY', uses: ['reference'], local: 'yt-dlp captions, then WhisperX --fast', paid: false, usdPerHour: 0,
    gives: 'faster transcripts of reference videos', privacy: 'reference audio is sent to Groq', keyTip: 'console.groq.com/keys' },
  pexels: { label: 'Pexels / Pixabay images', env: 'PEXELS_API_KEY', uses: ['images'], local: 'your own library, then Openverse and Wikimedia (no key)', paid: false, usdPerHour: 0,
    gives: 'more stock photos and clips for beats', privacy: 'search words are sent to Pexels', keyTip: 'pexels.com/api' },
  // M58: OpenSEO runs locally (Docker, Z:\TOOLS\open-seo, 127.0.0.1:3001; MCP "openseo" in .mcp.json). Its data comes from
  // DataForSEO, pay per call, so it is a paid switch. OPENSEO_API_KEY = the local app's key (free); the DataForSEO
  // credential lives only in the container's .env (DATAFORSEO_API_KEY), never here.
  openseo: { label: 'OpenSEO (DataForSEO data)', env: 'OPENSEO_API_KEY', uses: ['blog'], local: 'no search data: the blog keyword is a judgement call', paid: true, usdPerHour: 0,
    gives: 'keyword volume + difficulty, top-10 SERP brief, site audit, rank tracking for blog posts', privacy: 'keywords and the site URL are sent to DataForSEO', keyTip: 'local OpenSEO → Settings → API keys (already set 2026-12-16); DataForSEO top-up needs Matthew\'s yes' },
};
export const SERVICE_DEFAULTS = { confirmOverUsd: 0.25 };

const hasKey = (id) => !!(process.env[SERVICES[id]?.env] || '').trim();

/** The merged switches: defaults (all off) ← profile.json ← the job's project.json. */
export async function serviceSettings(job) {
  const prof = (await readJSON(PROFILE))?.services || {};
  const projS = job ? (await readJSON(path.join(ROOT, 'projects', job, 'project.json')))?.services || {} : {};
  const out = { confirmOverUsd: prof.confirmOverUsd ?? SERVICE_DEFAULTS.confirmOverUsd };
  for (const id of Object.keys(SERVICES)) out[id] = { on: false, usdPerHour: SERVICES[id].usdPerHour, ...(prof[id] || {}), ...(projS[id] || {}) };
  return out;
}

/** Status rows for doctor and the Studio Settings page. Never includes a key, only whether its variable is set. */
export async function serviceStatus(job) {
  const s = await serviceSettings(job);
  return Object.entries(SERVICES).map(([id, d]) => {
    const on = !!s[id].on, key = hasKey(id);
    return { id, label: d.label, env: d.env, uses: d.uses, local: d.local, gives: d.gives, privacy: d.privacy, keyTip: d.keyTip, paid: d.paid,
      usdPerHour: s[id].usdPerHour, on, key, state: !on ? 'off' : key ? 'on, key found' : 'on, no key' };
  });
}

/** Turn a service on or off in profile.json (the Studio Settings page and `benefic services --on/--off`). */
export async function setService(id, on) {
  if (!SERVICES[id]) throw new BeneficError(`Unknown service "${id}"`, `One of: ${Object.keys(SERVICES).join(', ')}`);
  const p = (await readJSONStrict(PROFILE)) || { _about: 'Your settings for every job (Benefic). "services": optional cloud services, all off by default; keys come only from environment variables.' };
  p.services = p.services || {};
  p.services[id] = { ...(p.services[id] || {}), on: !!on };
  await writeJSON(PROFILE, p);
  return (await serviceStatus()).find((r) => r.id === id);
}

/**
 * Which engine does `use` (e.g. "transcribe") get? `flag` = an explicit command-line choice (wins, errors if its key is
 * missing). Otherwise the first switched-on service for that use with a key; a switched-on service with no key falls back
 * to local with a reason. Returns { engine: 'local' | <id>, reason, explicit }.
 */
export async function pickService(use, { job, flag, localName = 'local' } = {}) {
  if (flag && flag !== localName) {
    if (!SERVICES[flag]) return { engine: flag, explicit: true, reason: '' };
    if (!hasKey(flag)) throw new BeneficError(`${SERVICES[flag].env} is not set`, `Set it as a Windows user environment variable in your own terminal (setx ${SERVICES[flag].env} <key>), restart Claude Code, or leave out --engine to use ${SERVICES[flag].local}. Never paste keys in the chat.`);
    return { engine: flag, explicit: true, reason: 'chosen on the command line' };
  }
  if (flag === localName) return { engine: localName, explicit: true, reason: 'chosen on the command line' };
  const s = await serviceSettings(job);
  const cands = Object.keys(SERVICES).filter((id) => SERVICES[id].uses.includes(use) && s[id].on);
  for (const id of cands) if (hasKey(id)) return { engine: id, explicit: false, reason: `${SERVICES[id].label} is switched on` };
  if (cands.length) return { engine: localName, explicit: false, fallback: true, reason: `${SERVICES[cands[0]].label} is switched on but ${SERVICES[cands[0]].env} is not set: used ${SERVICES[cands[0]].local} instead` };
  return { engine: localName, explicit: false, reason: '' };
}

/** Cost gate: throws (with the estimate) when a paid call is over the threshold and the user hasn't said yes. */
export async function costGate(id, hours, { job, yes } = {}) {
  const d = SERVICES[id]; if (!d?.paid) return { usd: 0 };
  const s = await serviceSettings(job);
  const usd = Math.round(hours * (s[id].usdPerHour ?? d.usdPerHour) * 100) / 100;
  if (usd > s.confirmOverUsd && !yes) {
    throw new BeneficError(`${d.label} would cost about $${usd.toFixed(2)} for ${(hours * 60).toFixed(0)} min of audio (over your $${s.confirmOverUsd.toFixed(2)} confirm line)`,
      `Ask the user. If they say yes, run the same command with --yes-spend (benefic edit <job> --go --yes-spend in the loop); or switch the service off to use ${d.local} for free.`);
  }
  return { usd };
}

/** True when an error from a cloud call means "don't retry, fall back" (auth, credit, network). */
export const isServiceFailure = (e) => /401|403|402|429|quota|credit|unauthor|forbidden|fetch failed|ENOTFOUND|ECONN|timed? ?out|is not set/i.test(String(e?.message || e));
