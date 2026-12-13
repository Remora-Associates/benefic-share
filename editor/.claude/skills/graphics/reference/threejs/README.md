# three.js reference (M17)

Copied from cloudai-x/threejs-skills (MIT, `LICENSE.txt`), one file per topic (renamed from `skills/threejs-*/SKILL.md` so
they don't load as separate skills). Written for three.js r186; Benefic vendors **r185** (`engine/gfx/vendor/three.min.js`):
the API is the same for what templates use. Read a topic when writing a 3D template; the "Common Mistakes" lists are the
useful part.

**Benefic's rules win over these docs** (a template is a pure function of time, rendered frame by frame):
- No render loop, `requestAnimationFrame`, `Clock` / `Timer`, `setAnimationLoop` or controls: `MG.tpl3d` calls your
  `update(t)` and renders once per seek. Animation mixers: `mixer.setTime(t)`, never `update(delta)`.
- Randomness only from `x.rng(seed)`. Never `Math.random()` or `Date.now()`.
- `WebGLRenderer` only (the shared one: never make your own); no WebGPU / TSL; no post-processing passes (they keep
  history between frames).
- Colours only from tokens (`x.color('accent')`), text only through `x.label` + `x.textMat` + `x.mirror`.
- No loaders that reach the network. glTF/textures only from files in the job or `assets/`, awaited before `build` returns
  (ask before adding a loader to the vendored build).
