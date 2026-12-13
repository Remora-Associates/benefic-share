// M17: build engine/gfx/vendor/three.min.js (a classic script that sets window.THREE) from the official three.js r185 ES module
// build HyperFrames vendors (registry/blocks/orbit-card/assets: three.core.min.js + three.module.min.js, MIT, read before use).
// Why: the renderer opens page.html from file://, where Chrome refuses ES module imports. No code is changed, only the
// import/export lines are turned into an object hand-over.   node engine/tools/build-three.mjs [assetsDir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.argv[2] || path.join(HERE, '..', '..', '..', 'REFERENCE', 'hyperframes', 'registry', 'blocks', 'orbit-card', 'assets');
const OUT = path.join(HERE, '..', 'gfx', 'vendor', 'three.min.js');
const core = fs.readFileSync(path.join(SRC, 'three.core.min.js'), 'utf8');
const mod = fs.readFileSync(path.join(SRC, 'three.module.min.js'), 'utf8');
const pairs = (body) => body.split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const m = s.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/); if (!m) throw new Error(`can't read "${s}"`); return [m[1], m[2] || m[1]]; });
// core: one trailing export { local as Name, ... }
const ce = core.match(/\nexport\s*\{([^}]*)\};?\s*$/); if (!ce) throw new Error('core: no trailing export');
const coreBody = core.slice(0, ce.index);
if (/^\s*(import|export)\b/m.test(coreBody)) throw new Error('core: more import/export lines than expected');
const coreExp = pairs(ce[1]);
// module: import {...} from core; export {...} from core; ...code...; export {...}
const im = mod.match(/^((?:\/\*[\s\S]*?\*\/\s*)?)import\s*\{([^}]*)\}\s*from\s*"\.\/three\.core\.min\.js";/); if (!im) throw new Error('module: no core import');
let rest = mod.slice(im[0].length);
const re = rest.match(/^\s*export\s*\{([^}]*)\}\s*from\s*"\.\/three\.core\.min\.js";/); if (!re) throw new Error('module: no re-export');
rest = rest.slice(re[0].length);
const me = rest.match(/\nexport\s*\{([^}]*)\};?\s*$/); if (!me) throw new Error('module: no trailing export');
const modBody = rest.slice(0, me.index);
if (/^\s*(import|export)\b/m.test(modBody)) throw new Error('module: more import/export lines than expected');
const imports = pairs(im[2]), reexp = pairs(re[1]), modExp = pairs(me[1]);
const out = `${im[1]}/* Benefic: three.js r185 (MIT, Copyright 2010-2026 three.js authors) as a classic script, built by engine/tools/build-three.mjs from the official ES module build. */
(function () {
"use strict";
const __core = (function () {
${coreBody}
return { ${coreExp.map(([l, n]) => `${n}: ${l}`).join(', ')} };
})();
const { ${imports.map(([n, l]) => `${n}: ${l}`).join(', ')} } = __core;
${modBody}
window.THREE = Object.freeze({ ${[...reexp.map(([l, n]) => `${n}: __core.${l}`), ...modExp.map(([l, n]) => `${n}: ${l}`)].join(', ')} });
})();
`;
fs.writeFileSync(OUT, out);
console.log(`${OUT}: ${(out.length / 1024).toFixed(0)} KB, ${reexp.length + modExp.length} names (core ${coreExp.length}, imported ${imports.length})`);
