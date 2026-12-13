// Benefic colour core (M8). Shared, unchanged, by the renderer (Node) and the Studio (browser):
// the whole grade becomes ONE 3D LUT, so the live preview and the baked render apply the same numbers.
// Order per colour (display-referred RGB, 0..1):
//   balance (per-clip white balance + exposure, linear light) → temperature/tint → contrast (S-curve)
//   → look (built-in or a .cube) mixed by intensity → saturation (Rec.709 luma kept) → clamp
export const GRADE_DEFAULTS = {
  look: 'clean', intensity: 0.8, saturation: 1.1, contrast: 1.0, exposure: 0, temperature: 0, tint: 0,
  balance: 'auto', vignette: 0.12, size: 33,
};
const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mix = (a, b, t) => a + (b - a) * t;
const S = (x, k) => x - (k * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);           // soft S-curve, monotonic for |k| < 1
const toLin = (x) => Math.pow(clamp(x), 2.2), toDisp = (x) => Math.pow(clamp(x), 1 / 2.2);
function splitTone(r, g, b, sh, hi) {   // add colour to shadows / highlights by brightness
  const l = luma(r, g, b), ws = (1 - l) * (1 - l), wh = l * l;
  return [r + sh[0] * ws + hi[0] * wh, g + sh[1] * ws + hi[1] * wh, b + sh[2] * ws + hi[2] * wh];
}
function sat(r, g, b, s) { const l = luma(r, g, b); return [l + (r - l) * s, l + (g - l) * s, l + (b - l) * s]; }

/** Built-in looks: f(r, g, b) → [r, g, b]. Measured against nothing; they are starting points. */
export const LOOKS = {
  clean: { label: 'Clean', about: 'a little contrast and warmth, true skin', f: (r, g, b) => {
    [r, g, b] = [S(r, 0.18), S(g, 0.18), S(b, 0.18)];
    return splitTone(r, g, b, [0, 0, 0.004], [0.018, 0.006, -0.014]);
  } },
  'warm-film': { label: 'Warm film', about: 'lifted blacks, warm soft highlights, quiet greens', f: (r, g, b) => {
    [r, g, b] = [r, g, b].map((x) => 0.035 + S(x, 0.12) * 0.94);
    [r, g, b] = splitTone(r, g, b, [0.0, 0.01, 0.025], [0.035, 0.012, -0.03]);
    const gx = Math.max(0, g - Math.max(r, b)); g -= gx * 0.35;   // greens pulled back
    return sat(r, g, b, 0.92);
  } },
  'teal-orange': { label: 'Teal & orange', about: 'teal shadows, warm skin and highlights', f: (r, g, b) => {
    [r, g, b] = [S(r, 0.2), S(g, 0.2), S(b, 0.2)];
    [r, g, b] = splitTone(r, g, b, [-0.03, 0.025, 0.05], [0.04, 0.01, -0.035]);
    return sat(r, g, b, 1.05);
  } },
  autumn: { label: 'Autumn', about: 'warm, rich oranges, greens turned golden', f: (r, g, b) => {
    [r, g, b] = [r * 1.05, g * 1.0, b * 0.9];
    const gx = Math.max(0, g - Math.max(r, b)); r += gx * 0.6; g -= gx * 0.15;   // greens → gold
    [r, g, b] = [S(r, 0.16), S(g, 0.16), S(b, 0.16)];
    return sat(r, g, b, 1.08);
  } },
  moody: { label: 'Moody', about: 'deep contrast, cool shadows, muted colour', f: (r, g, b) => {
    [r, g, b] = [r, g, b].map((x) => S(clamp((x - 0.03) / 0.97), 0.32));
    [r, g, b] = splitTone(r, g, b, [-0.01, 0.005, 0.03], [0.01, 0.005, -0.005]);
    return sat(r, g, b, 0.78);
  } },
  mono: { label: 'Mono', about: 'black and white with contrast', f: (r, g, b) => { const l = S(luma(r, g, b), 0.25); return [l, l, l]; } },
};

/** Parse a .cube file (3D only) → { size, min, max, data: Float32Array r-fastest }. */
export function parseCube(text) {
  let size = 0, min = [0, 0, 0], max = [1, 1, 1]; const vals = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim(); if (!l || l.startsWith('#')) continue;
    if (/^LUT_3D_SIZE/i.test(l)) size = +l.split(/\s+/)[1];
    else if (/^DOMAIN_MIN/i.test(l)) min = l.split(/\s+/).slice(1).map(Number);
    else if (/^DOMAIN_MAX/i.test(l)) max = l.split(/\s+/).slice(1).map(Number);
    else if (/^LUT_1D_SIZE/i.test(l)) throw new Error('1D LUTs are not supported; use a 3D .cube');
    else if (/^[-\d.]/.test(l)) { const p = l.split(/\s+/).map(Number); if (p.length >= 3) vals.push(p[0], p[1], p[2]); }
  }
  if (!size || vals.length !== size * size * size * 3) throw new Error(`not a valid 3D .cube (size ${size}, ${vals.length / 3} entries)`);
  return { size, min, max, data: Float32Array.from(vals) };
}
/** Trilinear sample of a parsed cube. */
export function sampleCube(c, r, g, b) {
  const n = c.size - 1, q = (x, i) => clamp((x - c.min[i]) / (c.max[i] - c.min[i])) * n;
  const x = q(r, 0), y = q(g, 1), z = q(b, 2);
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), x1 = Math.min(n, x0 + 1), y1 = Math.min(n, y0 + 1), z1 = Math.min(n, z0 + 1);
  const fx = x - x0, fy = y - y0, fz = z - z0, N = c.size, D = c.data;
  const at = (i, j, k, ch) => D[(i + j * N + k * N * N) * 3 + ch];
  const out = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const c00 = mix(at(x0, y0, z0, ch), at(x1, y0, z0, ch), fx), c10 = mix(at(x0, y1, z0, ch), at(x1, y1, z0, ch), fx);
    const c01 = mix(at(x0, y0, z1, ch), at(x1, y0, z1, ch), fx), c11 = mix(at(x0, y1, z1, ch), at(x1, y1, z1, ch), fx);
    out[ch] = mix(mix(c00, c10, fy), mix(c01, c11, fy), fz);
  }
  return out;
}

/** The whole grade as one function. `cube` = parsed .cube when the look is a file; `bal` = { gains: [r,g,b], exposure } */
export function gradeFn(s, cube = null, bal = null) {
  const lookF = cube ? (r, g, b) => sampleCube(cube, r, g, b) : (LOOKS[s.look] || LOOKS.clean).f;
  const gains = bal?.gains || [1, 1, 1], expo = Math.pow(2, (bal?.exposure || 0) + (s.exposure || 0));
  const t = s.temperature || 0, ti = s.tint || 0, k = Math.max(-0.6, Math.min(0.8, (s.contrast ?? 1) - 1));
  const tg = [1 + 0.08 * t, 1 - 0.04 * ti, 1 - 0.08 * t];
  return (r, g, b) => {
    // balance + exposure in linear light
    let R = toDisp(toLin(r) * gains[0] * expo * tg[0]), G = toDisp(toLin(g) * gains[1] * expo * tg[1]), B = toDisp(toLin(b) * gains[2] * expo * tg[2]);
    if (k) { R = S(R, k); G = S(G, k); B = S(B, k); }
    if (s.look !== 'none' && (s.intensity ?? 1) > 0) {
      const L = lookF(clamp(R), clamp(G), clamp(B)), it = s.intensity ?? 1;
      R = mix(R, L[0], it); G = mix(G, L[1], it); B = mix(B, L[2], it);
    }
    [R, G, B] = sat(R, G, B, s.saturation ?? 1);
    return [clamp(R), clamp(G), clamp(B)];
  };
}
/** Evaluate the grade on an N³ grid → Float32Array (r fastest), the same layout as .cube and a WebGL 3D texture. */
export function buildLut(fn, N = 33) {
  const d = new Float32Array(N * N * N * 3); let o = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const c = fn(r / (N - 1), g / (N - 1), b / (N - 1)); d[o++] = c[0]; d[o++] = c[1]; d[o++] = c[2];
  }
  return d;
}
export function toCube(data, N, title = 'Benefic grade') {
  const lines = [`TITLE "${title}"`, `LUT_3D_SIZE ${N}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0'];
  for (let i = 0; i < data.length; i += 3) lines.push(`${data[i].toFixed(6)} ${data[i + 1].toFixed(6)} ${data[i + 2].toFixed(6)}`);
  return lines.join('\n') + '\n';
}
/** Vignette gain at (u, v) in 0..1, identical in the render (mask image) and the Studio (shader). */
export const vignetteAt = (u, v, amount, aspect) => {
  const dx = (u - 0.5) * (aspect >= 1 ? 1 : aspect) * 2, dy = (v - 0.5) * (aspect >= 1 ? 1 / aspect : 1) * 2;
  const d = Math.sqrt(dx * dx + dy * dy) / Math.SQRT2;
  const t = Math.min(1, Math.max(0, (d - 0.35) / 0.65));
  return 1 - amount * t * t * (3 - 2 * t);
};
