// M8 Studio grade: the same LUT as the render (built by engine/gfx/lut-core.js), applied live with WebGL2.
// The render bakes LUT + vignette with ffmpeg (lut3d trilinear, multiply mask); this does the same per frame.
import { gradeFn, buildLut, parseCube, vignetteAt } from '/gfx/lut-core.js';
import { FINISH_PRESETS, finishSettings, finishActive } from '/gfx/finish-core.js';

const VS = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D v; uniform sampler3D lut; uniform float n;
in vec2 uv; out vec4 o;
void main() {
  vec3 c = texture(v, uv).rgb;
  o = vec4(texture(lut, c * ((n - 1.0) / n) + 0.5 / n).rgb, 1.0);
}`;

export function createGrader() {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  const G = { ok: !!gl, settings: null, balance: {}, looks: [], applied: null, cubes: {}, N: 33, gen: 0, luts: new Map(), mask: null };
  if (!gl) return { ...G, apply: (el) => el };
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const vtex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, vtex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(gl.getUniformLocation(prog, 'v'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'lut'), 1);
  const nLoc = gl.getUniformLocation(prog, 'n');

  function lutTex(clip) {
    const key = `${clip}:${G.gen}`;
    if (G.luts.has(key)) return G.luts.get(key);
    const s = G.settings, cube = G.cubes[s.look] || null;
    const data = buildLut(gradeFn(s, cube, s.balance === 'off' ? null : G.balance[clip]), G.N);
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);   // WebGL2 refuses a 3D upload while flip-Y (set for the video) is on
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, G.N, G.N, G.N, 0, gl.RGB, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    G.luts.set(key, t);
    return t;
  }
  async function ensureCube(look) {
    if (!String(look).startsWith('file:') || G.cubes[look]) return;
    G.cubes[look] = parseCube(await (await fetch(`/luts/${encodeURIComponent(look.slice(5))}`)).text());
  }
  function invalidate() { for (const t of G.luts.values()) gl.deleteTexture(t); G.luts.clear(); G.gen++; }
  return Object.assign(G, {
    async setBundle(B) { G.settings = { ...B.settings }; G.balance = B.balance || {}; G.looks = B.looks || []; G.applied = B.applied; await ensureCube(G.settings.look); invalidate(); },
    async set(k, v) { G.settings[k] = v; if (k === 'look') await ensureCube(v); invalidate(); },
    /** Grade one video frame; returns a canvas to draw instead of the video element. */
    apply(el, clip) {
      const w = el.videoWidth, h = el.videoHeight; if (!w || !G.settings) return el;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, vtex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, lutTex(clip));
      gl.uniform1f(nLoc, G.N);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return cv;
    },
    /** M23 finishing look, live (an approximation of the render's ffmpeg graph: glow / halation, scan lines, grain, light leak;
     *  chromatic aberration and lens show after Save & render). Draws over the picture in the view rectangle. */
    finishDraw(g, view, dpr, T) {
      let fin; try { fin = finishSettings(G.settings || {}); } catch { return; }
      if (!finishActive(fin)) return;
      const x = view.x, y = view.y, w = view.w, h = view.h, u = Math.min(w, h) / 1080;
      for (const [k, op, tint] of [['glow', 0.5, null], ['halation', 0.6, 'sepia(1) saturate(4) hue-rotate(-25deg)']]) {
        if (!fin[k]) continue;
        g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = fin[k] * op;
        g.filter = `brightness(0.7) contrast(2.2) ${tint || ''} blur(${Math.max(2, 14 * u * 4)}px)`;
        g.drawImage(g.canvas, x, y, w, h, x, y, w, h); g.restore();
      }
      if (fin.leak) {
        const p = 0.5 - 0.5 * Math.cos(2 * Math.PI * (T || 0) / 11), cx = x + w * (0.2 + 0.6 * p), gr = g.createRadialGradient(cx, y + h * 0.3, 0, cx, y + h * 0.3, h * 0.45);
        gr.addColorStop(0, 'rgba(255,130,50,0.9)'); gr.addColorStop(1, 'rgba(255,60,30,0)');
        g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = fin.leak * 0.55; g.fillStyle = gr; g.fillRect(x, y, w, h); g.restore();
      }
      if (fin.scanlines) {
        const per = Math.max(2, Math.round(4 * h / 1920));
        if (!G.scan || G.scan.per !== per || G.scan.a !== fin.scanlines) {
          const c = document.createElement('canvas'); c.width = 4; c.height = per; const cg = c.getContext('2d');
          cg.fillStyle = '#fff'; cg.fillRect(0, 0, 4, per); const d = Math.round(255 * (1 - 0.38 * fin.scanlines)); cg.fillStyle = `rgb(${d},${d},${d})`; cg.fillRect(0, Math.ceil(per / 2), 4, per - Math.ceil(per / 2));
          G.scan = { per, a: fin.scanlines, c };
        }
        g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(G.scan.c, 'repeat'); g.translate(x, y); g.fillRect(0, 0, w, h); g.restore();
      }
      if (fin.grain) {
        if (!G.grain) G.grain = [0, 1, 2, 3].map(() => { const c = document.createElement('canvas'); c.width = c.height = 192; const cg = c.getContext('2d'), im = cg.createImageData(192, 192); for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } cg.putImageData(im, 0, 0); return c; });
        g.save(); g.globalCompositeOperation = 'overlay'; g.globalAlpha = Math.min(1, fin.grain * 0.45); g.fillStyle = g.createPattern(G.grain[Math.floor((T || 0) * 25) % 4], 'repeat'); g.translate(x, y); g.fillRect(0, 0, w, h); g.restore();
      }
    },
    /** The vignette mask (same formula as the render's), drawn with 'multiply' over the picture. */
    vignette(w, h) {
      const a = +(G.settings?.vignette || 0); if (!(a > 0) || w < 2 || h < 2) return null;
      w = Math.round(w); h = Math.round(h);
      const key = `${w}x${h}:${a}`;
      if (G.mask?.key === key) return G.mask.c;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.round(255 * vignetteAt((x + 0.5) / w, (y + 0.5) / h, a, w / h)), o = (y * w + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255; }
      g.putImageData(img, 0, 0); G.mask = { key, c };
      return c;
    },
  });
}

const SLIDERS = [
  ['intensity', 'Look strength', 0, 1, 0.05], ['saturation', 'Saturation', 0.5, 1.6, 0.05], ['contrast', 'Contrast', 0.6, 1.6, 0.05],
  ['exposure', 'Exposure (stops)', -1, 1, 0.05], ['temperature', 'Warm ↔ cool', -1, 1, 0.05], ['tint', 'Tint', -1, 1, 0.05], ['vignette', 'Vignette', 0, 0.5, 0.01],
];
/** The Grade tab: looks + sliders change the live picture at once; Save & render writes grade.json and renders. */
export function renderGradeTab(root, G, { onChange, onSave }) {
  root.innerHTML = '';
  if (!G.settings) { root.innerHTML = '<p class="muted small">No grade yet. Ask Claude: "grade it".</p>'; return; }
  const s = G.settings;
  const top = document.createElement('div'); top.className = 'muted small';
  top.textContent = G.applied ? `Rendered: ${G.applied.look} · ${G.applied.pass ? 'measured OK' : 'needs a look'} · ${new Date(G.applied.at).toLocaleTimeString()}${G.applied.warns?.length ? ` · ${G.applied.warns.join('; ')}` : ''}` : 'Not rendered yet. Changes show live; Save & render bakes them.';
  root.appendChild(top);
  const looks = document.createElement('div'); looks.className = 'looks';
  for (const L of [{ id: 'none', label: 'None', about: 'balance only' }, ...G.looks]) {
    const b = document.createElement('button'); b.className = `look${s.look === L.id ? ' on' : ''}`; b.title = L.about || ''; b.textContent = L.label; b.dataset.look = L.id;
    b.onclick = async () => { await G.set('look', L.id); renderGradeTab(root, G, { onChange, onSave }); onChange(); };
    looks.appendChild(b);
  }
  root.appendChild(looks);
  for (const [k, label, mn, mx, st] of SLIDERS) {
    const row = document.createElement('label'); row.className = 'gslider';
    const val = document.createElement('b'); val.textContent = Number(s[k] ?? 0).toFixed(2);
    const r = document.createElement('input'); Object.assign(r, { type: 'range', min: mn, max: mx, step: st, value: s[k] ?? 0 }); r.dataset.k = k;
    r.oninput = async () => { val.textContent = Number(r.value).toFixed(2); await G.set(k, Number(r.value)); onChange(); };
    row.append(label, r, val); root.appendChild(row);
  }
  // M23 finishing look: a preset, then each amount (0 = off)
  const fh = document.createElement('div'); fh.className = 'muted small'; fh.textContent = 'Finishing look (grain, glow, scan lines… CA and lens show after Save & render)'; root.appendChild(fh);
  let fin; try { fin = finishSettings(s); } catch { fin = { preset: 'none' }; }
  const fl = document.createElement('div'); fl.className = 'looks';
  for (const id of Object.keys(FINISH_PRESETS)) {
    const b = document.createElement('button'); b.className = `look${fin.preset === id ? ' on' : ''}`; b.textContent = id; b.dataset.finish = id;
    b.onclick = async () => { await G.set('finish', id === 'none' ? 'none' : { preset: id }); renderGradeTab(root, G, { onChange, onSave }); onChange(); };
    fl.appendChild(b);
  }
  root.appendChild(fl);
  for (const [k, label] of [['grain', 'Grain'], ['glow', 'Glow'], ['halation', 'Halation'], ['ca', 'Chromatic aberration'], ['scanlines', 'Scan lines'], ['lens', 'Lens'], ['leak', 'Light leak']]) {
    const row = document.createElement('label'); row.className = 'gslider';
    const val = document.createElement('b'); val.textContent = Number(fin[k] || 0).toFixed(2);
    const r = document.createElement('input'); Object.assign(r, { type: 'range', min: 0, max: 1, step: 0.05, value: fin[k] || 0 }); r.dataset.fin = k;
    r.oninput = async () => { val.textContent = Number(r.value).toFixed(2); const cur = typeof s.finish === 'object' && s.finish ? { ...s.finish } : { preset: fin.preset === 'none' ? 'none' : fin.preset }; cur[k] = Number(r.value); await G.set('finish', cur); onChange(); };
    row.append(label, r, val); root.appendChild(row);
  }
  const bal = document.createElement('label'); bal.className = 'gslider';
  const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = s.balance !== 'off';
  cb.onchange = async () => { await G.set('balance', cb.checked ? 'auto' : 'off'); onChange(); };
  bal.append('Auto balance per clip', cb); root.appendChild(bal);
  const row = document.createElement('div'); row.className = 'row';
  const save = document.createElement('button'); save.className = 'accent'; save.id = 'gradeSave'; save.textContent = 'Save & render'; save.onclick = () => onSave({ ...G.settings });
  const hint = document.createElement('span'); hint.className = 'muted small'; hint.textContent = 'C: before / after';
  row.append(save, hint); root.appendChild(row);
}
