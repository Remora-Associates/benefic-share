// M23 finishing presets + settings: shared by the render (engine/lib/finish.mjs) and the Studio's live preview (studio/ui/grade.js).
export const FINISH_KEYS = ['grain', 'halation', 'glow', 'ca', 'scanlines', 'lens', 'leak'];
export const FINISH_PRESETS = {
  none: {},
  // the tutorial's finishing recipe: grain, scan lines, glow, chromatic aberration, lens distortion
  tutorial: { grain: 0.35, scanlines: 0.3, glow: 0.35, ca: 0.45, lens: 0.35 },
  film: { grain: 0.45, halation: 0.55, leak: 0.3 },
  vhs: { grain: 0.5, scanlines: 0.55, ca: 0.8, glow: 0.2 },
  soft: { glow: 0.3, grain: 0.15 },
  dream: { glow: 0.55, halation: 0.3, leak: 0.45, grain: 0.2 },
};

/** grade settings → { grain, halation, ... } numbers 0..1 (missing = 0), plus .preset. */
export function finishSettings(s) {
  let f = s?.finish;
  if (!f) return { preset: 'none' };
  if (typeof f === 'string') f = { preset: f };
  const base = FINISH_PRESETS[f.preset || 'none'];
  if (!base) throw new Error(`Unknown finish preset "${f.preset}" (use ${Object.keys(FINISH_PRESETS).join(', ')})`);
  const o = { preset: f.preset || 'custom' };
  for (const k of FINISH_KEYS) { const v = f[k] != null ? +f[k] : base[k] || 0; if (v > 0) o[k] = Math.min(1, Math.max(0, v)); }
  return o;
}
export const finishActive = (fin) => FINISH_KEYS.some((k) => fin?.[k] > 0);
export const finishLabel = (fin) => (finishActive(fin) ? `${fin.preset} (${FINISH_KEYS.filter((k) => fin[k] > 0).map((k) => `${k} ${fin[k]}`).join(', ')})` : 'none');
