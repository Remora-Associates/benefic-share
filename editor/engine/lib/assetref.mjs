// M25: what a beat's broll.asset may name, resolved in one place (beat map validate + stills, footage inserts):
//   "<media id>"            a B-roll file of this job (analysis/media.json, the old way)
//   "lib:<id>"              a clip from the user's own B-roll library (assets/broll/index.json)
//   "assets/found/B05/2-openverse.jpg"   a file inside the job (a found image or the user's own file), relative to the job
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './util.mjs';

/** BENEFIC_BROLL_DIR moves the whole library (index, sheets, describe batches): tests use a throwaway one. */
export const LIB_DIR = process.env.BENEFIC_BROLL_DIR ? path.resolve(process.env.BENEFIC_BROLL_DIR) : path.join(ROOT, 'assets', 'broll');
export const LIB_INDEX = path.join(LIB_DIR, 'index.json');
let libCache = null, libMtime = 0;
export function libIndexSync() {
  try { const m = fs.statSync(LIB_INDEX).mtimeMs; if (!libCache || m !== libMtime) { libCache = JSON.parse(fs.readFileSync(LIB_INDEX, 'utf8')); libMtime = m; } return libCache; } catch { return { clips: [] }; }
}
const IMG = /\.(jpe?g|png|webp|bmp|gif)$/i;

/** { has(ref), get(ref) → { id, path, probe: { kind, duration } } | null } over a job's media + the library + job files. */
export function assetRefs(media, pDir) {
  const brolls = (media?.assets || []).filter((a) => a.role === 'broll');
  const get = (ref) => {
    if (!ref) return null;
    const m = brolls.find((a) => a.id === ref) || (media?.assets || []).find((a) => a.id === ref);
    if (m) return m;
    if (String(ref).startsWith('lib:')) {
      const c = libIndexSync().clips?.find((x) => x.id === String(ref).slice(4));
      return c && !c.missing && fs.existsSync(c.path) ? { id: ref, path: c.path, probe: { kind: c.kind, duration: c.dur } } : null;
    }
    if (pDir && /[\\/]/.test(String(ref))) {
      const f = path.resolve(pDir, String(ref));
      if (f.startsWith(path.resolve(pDir)) && fs.existsSync(f)) return { id: ref, path: f, probe: { kind: IMG.test(f) ? 'image' : 'video', duration: null } };
    }
    return null;
  };
  return { has: (ref) => !!get(ref), get };
}
