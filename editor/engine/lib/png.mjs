// Minimal PNG reader (8-bit RGB/RGBA, not interlaced: what Chrome's screenshots are) + a tolerant image comparison.
// M16: comparing screenshots byte for byte was too strict: blurred shadows and backdrop filters rasterise a few levels
// differently from one paint to the next (measured: max 6 of 255), while a real state difference (a changed number,
// a wrong frame) moves hundreds of pixels by far more.
import zlib from 'node:zlib';

export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, w = 0, h = 0, depth = 0, type = 0, inter = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; inter = d[12]; }
    else if (kind === 'IDAT') idat.push(d);
    else if (kind === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || inter || ![2, 6].includes(type)) throw new Error(`unsupported PNG (depth ${depth}, colour type ${type}, interlace ${inter})`);
  const ch = type === 6 ? 4 : 3, stride = w * ch, raw = zlib.inflateSync(Buffer.concat(idat)), out = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[row + x - ch] : 0, b = y ? out[up + x] : 0, c = x >= ch && y ? out[up + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[row + x] = v & 255;
    }
  }
  return { w, h, ch, data: out };
}

/** Pixels whose largest channel difference is over `level`; differ = more than `pixels` of them and more than `share` of the image
 *  (identical sizes required). Seek checks compare the DOM exactly first: this is for what only shows in pixels (canvas, WebGL). */
export function imageDiff(bufA, bufB, { level = 40, pixels = 150, share = 0.005 } = {}) {
  if (Buffer.compare(bufA, bufB) === 0) return { differ: false, changed: 0, max: 0 };
  const A = decodePng(bufA), B = decodePng(bufB);
  if (A.w !== B.w || A.h !== B.h || A.ch !== B.ch) return { differ: true, changed: Infinity, max: 255 };
  let changed = 0, max = 0;
  for (let i = 0; i < A.data.length; i += A.ch) {
    let m = 0; for (let k = 0; k < A.ch; k++) m = Math.max(m, Math.abs(A.data[i + k] - B.data[i + k]));
    if (m > max) max = m; if (m > level) changed++;
  }
  return { differ: changed > Math.max(pixels, share * A.w * A.h), changed, max };
}

/** What you see (premultiplied colour + alpha), compared within a 1-pixel neighbourhood: moving text that Chrome places a
 *  sub-pixel differently depending on how often it paints (measured: Studio vs render, M16) does not count, a different frame does.
 *  Returns { changed, near, share } (near = still different after the neighbourhood; share = near / pixels). */
export function seenDiff(bufA, bufB, level = 40) {
  const A = decodePng(bufA), B = decodePng(bufB);
  if (A.w !== B.w || A.h !== B.h || A.ch !== 4 || B.ch !== 4) return { changed: Infinity, near: Infinity, share: 1 };
  const pm = (D, i, c) => (c === 3 ? D.data[i + 3] : (D.data[i + c] * D.data[i + 3]) / 255);
  const d = (i, j) => { let m = 0; for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(pm(A, i, c) - pm(B, j, c))); return m; };
  let changed = 0, near = 0;
  for (let y = 1; y < A.h - 1; y++) for (let x = 1; x < A.w - 1; x++) {
    const i = (y * A.w + x) * 4; if (d(i, i) <= level) continue; changed++;
    let best = Infinity; for (let dy = -1; dy <= 1 && best > level; dy++) for (let dx = -1; dx <= 1; dx++) best = Math.min(best, d(i, ((y + dy) * A.w + x + dx) * 4));
    if (best > level) near++;
  }
  return { changed, near, share: near / (A.w * A.h) };
}
