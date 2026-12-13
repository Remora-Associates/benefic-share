// M12: picture numbers shared by the style sampler (reference), the grade's "match" solver and --compare, so every side is
// measured the same way. Scene numbers (luma, saturation, warmth) depend on what is in front of the camera; the GRADE numbers
// are chosen to depend less on it: colourfulness relative to brightness, and the warmth of near-neutral pixels (white balance).
export function newAcc() { return { n: 0, L: 0, Sa: 0, Wm: 0, clip: 0, crush: 0, nn: 0, nw: 0 }; }
/** Add one pixel (0-255 RGB). */
export function addPx(a, r, g, b) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  a.n++; a.L += l; a.Sa += mx - mn; a.Wm += r - b;
  if (mx >= 252) a.clip++; if (mx <= 4) a.crush++;
  if (l > 45 && mx < 245 && (mx - mn) / mx < 0.18) { a.nn++; a.nw += ((r - b) / l) * 100; }   // near-neutral: walls, whites, greys
}
export function result(a) {
  const n = Math.max(1, a.n), L = a.L / n;
  return {
    luma: +L.toFixed(1), saturation: +(a.Sa / n).toFixed(1), warmth: +(a.Wm / n).toFixed(1),
    satRatio: +((a.Sa / n) / Math.max(1, L)).toFixed(3),                       // colourfulness for the brightness
    neutralWarmth: a.nn >= n * 0.01 ? +(a.nw / a.nn).toFixed(2) : null,        // % (R-B)/luma on near-neutral pixels: the white balance
    clipped: +((a.clip / n) * 100).toFixed(2), crushed: +((a.crush / n) * 100).toFixed(2),
  };
}
