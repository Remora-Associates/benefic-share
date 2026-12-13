// Audio-to-audio sync: find where a camera clip sits inside a separate recorder file.
// Method: FFT cross-correlation of sync envelopes (see audio.syncEnvelope), Pearson
// confidence at the best lag, peak-to-sidelobe ratio, parabolic sub-sample refinement,
// and a drift check (early vs late segment) for long clips.

/** In-place iterative radix-2 complex FFT. Length must be a power of two. */
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (2 * Math.PI) / len * (inverse ? 1 : -1);
    // Precompute twiddles per stage (more accurate than a running recurrence on long FFTs).
    const twr = new Float64Array(half), twi = new Float64Array(half);
    for (let k = 0; k < half; k++) { twr[k] = Math.cos(ang * k); twi[k] = Math.sin(ang * k); }
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const vr = re[b] * twr[k] - im[b] * twi[k];
        const vi = re[b] * twi[k] + im[b] * twr[k];
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

const nextPow2 = (x) => 1 << Math.ceil(Math.log2(Math.max(2, x)));

/** Pearson correlation of a[lag + i] vs b[i] over their overlap. */
export function pearsonAt(a, b, lag) {
  const i0 = Math.max(0, -lag), i1 = Math.min(b.length, a.length - lag);
  const n = i1 - i0; if (n < 8) return { r: 0, n: 0 };
  let sa = 0, sb = 0;
  for (let i = i0; i < i1; i++) { sa += a[i + lag]; sb += b[i]; }
  const ma = sa / n, mb = sb / n;
  let num = 0, da = 0, db = 0;
  for (let i = i0; i < i1; i++) { const x = a[i + lag] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return { r: da && db ? num / Math.sqrt(da * db) : 0, n };
}

/**
 * Full cross-correlation. Returns the lag L (in envelope samples) such that a[n + L] ≈ b[n],
 * i.e. b starts L samples into a (negative = b starts before a).
 */
export function xcorr(a, b, { minOverlap = 1 } = {}) {
  const N = nextPow2(a.length + b.length);
  const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
  ar.set(a); br.set(b);
  fft(ar, ai); fft(br, bi);
  for (let k = 0; k < N; k++) { // A * conj(B)
    const r = ar[k] * br[k] + ai[k] * bi[k];
    const i = ai[k] * br[k] - ar[k] * bi[k];
    ar[k] = r; ai[k] = i;
  }
  fft(ar, ai, true);
  const lagAt = (k) => (k <= N / 2 ? k : k - N);
  const overlap = (L) => Math.min(b.length, a.length - L) - Math.max(0, -L);
  let best = -Infinity, bestK = 0;
  for (let k = 0; k < N; k++) {
    const L = lagAt(k);
    if (L > a.length - 1 || L < -(b.length - 1)) continue;
    if (overlap(L) < minOverlap) continue;
    if (ar[k] > best) { best = ar[k]; bestK = k; }
  }
  return { lag: lagAt(bestK), score: best, corr: ar, N, lagAt, overlap };
}

/**
 * Sync clip envelope `clip` (rate envRate) into recorder envelope `rec`.
 * Returns offsetSec: recorder time at which clip time 0 occurs.
 */
export function syncEnvelopes(rec, clip, envRate) {
  const minOverlap = Math.min(Math.round(10 * envRate), Math.floor(Math.min(rec.length, clip.length) * 0.5));
  const x = xcorr(rec, clip, { minOverlap });
  const L = x.lag;

  // Parabolic refinement around the peak.
  const kOf = (lag) => (lag >= 0 ? lag : lag + x.N);
  const y0 = x.corr[kOf(L - 1)] ?? 0, y1 = x.corr[kOf(L)], y2 = x.corr[kOf(L + 1)] ?? 0;
  const den = y0 - 2 * y1 + y2;
  const frac = den !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / den)) : 0;

  // Runner-up: best raw score outside ±0.5 s of the peak. Its Pearson r tells us how
  // distinct the winner is (raw peak heights are misleading for rhythmic audio).
  const excl = Math.round(0.5 * envRate);
  let second = -Infinity, secondLag = null;
  for (let k = 0; k < x.N; k++) {
    const lag = x.lagAt(k);
    if (Math.abs(lag - L) <= excl) continue;
    if (lag > rec.length - 1 || lag < -(clip.length - 1) || x.overlap(lag) < minOverlap) continue;
    if (x.corr[k] > second) { second = x.corr[k]; secondLag = lag; }
  }
  const { r, n } = pearsonAt(rec, clip, L);
  const r2 = secondLag != null ? pearsonAt(rec, clip, secondLag).r : 0;
  const margin = r - Math.max(0, r2);
  const ratio = second > 0 ? y1 / second : Infinity;
  const offsetSec = (L + frac) / envRate;
  const overlapSec = n / envRate;
  const confidence = r >= 0.5 && margin >= 0.2 ? 'strong' : r >= 0.3 && margin >= 0.1 ? 'ok' : 'none';
  return {
    offsetSec, pearson: +r.toFixed(3), runnerUp: +r2.toFixed(3), margin: +margin.toFixed(3),
    peakRatio: Number.isFinite(ratio) ? +ratio.toFixed(2) : null, overlapSec: +overlapSec.toFixed(2), confidence,
  };
}

/** Local search: best lag of clip segment [s0,s1) inside rec around expectedLag ± radius (samples). */
export function localLag(rec, clip, s0, s1, expectedLag, radius) {
  const seg = clip.subarray(s0, s1);
  let best = -Infinity, bestL = expectedLag;
  for (let L = expectedLag - radius; L <= expectedLag + radius; L++) {
    const start = L + s0; if (start < 0 || start + seg.length > rec.length) continue;
    let s = 0; for (let i = 0; i < seg.length; i++) s += rec[start + i] * seg[i];
    if (s > best) { best = s; bestL = L; }
  }
  return bestL;
}

/**
 * Drift: measure the offset on an early and a late 30 s segment of the clip.
 * Returns null for short clips. driftMs > 0 means the recorder runs slow relative to camera.
 */
export function measureDrift(rec, clip, envRate, offsetSec) {
  const segLen = Math.round(30 * envRate);
  if (clip.length < segLen * 3) return null;
  const L0 = Math.round(offsetSec * envRate);
  const radius = Math.round(0.3 * envRate);
  const e0 = Math.round(clip.length * 0.1), l0 = clip.length - segLen - Math.round(clip.length * 0.1);
  const a = localLag(rec, clip, e0, e0 + segLen, L0, radius);
  const b = localLag(rec, clip, l0, l0 + segLen, L0, radius);
  const driftSec = (b - a) / envRate;
  const spanSec = (l0 - e0) / envRate;
  // Anchors: segment centres in clip time and the recorder time they line up with.
  const c0 = (e0 + segLen / 2) / envRate, c1 = (l0 + segLen / 2) / envRate;
  return {
    driftMs: +(driftSec * 1000).toFixed(1), overSec: +spanSec.toFixed(1), ppm: +((driftSec / spanSec) * 1e6).toFixed(1),
    anchors: [[+c0.toFixed(4), +(c0 + a / envRate).toFixed(4)], [+c1.toFixed(4), +(c1 + b / envRate).toFixed(4)]],
  };
}

/**
 * Clip↔recorder time map from a sync result: recorderTime = a + b * clipTime.
 * Uses the drift anchors when the drift is meaningful (> 1 frame-ish), else a constant offset.
 */
export function timeMap(clipSync) {
  const d = clipSync.drift;
  if (d && d.anchors && Math.abs(d.driftMs) >= 8) {
    const [[x0, y0], [x1, y1]] = d.anchors;
    const b = (y1 - y0) / (x1 - x0);
    return { a: y0 - b * x0, b };
  }
  return { a: clipSync.offsetSec, b: 1 };
}
