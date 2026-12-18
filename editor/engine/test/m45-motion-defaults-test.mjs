// M45 motion defaults reference: every K8 recipe name and K9 move named in presets/kallaway/BUILD-PLAN.md has a row in
// .claude/skills/graphics/reference/motion-defaults.md with a default duration (frames), an ease (a real MG.ease name) and a
// source; the Kallaway override column exists; the graphics skill links the file; docs/CREDITS.md lists both repos.
//   node engine/test/m45-motion-defaults-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/util.mjs';

const results = []; const ok = (n, pass, d = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${n}${d ? `  ${d}` : ''}`); };
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const REF = read('.claude', 'skills', 'graphics', 'reference', 'motion-defaults.md');
const PLAN = read('presets', 'kallaway', 'BUILD-PLAN.md').replace(/\r?\n\s*/g, ' ');
const EASES = ['cruise', 'glide', 'softInOut', 'softLand', 'gentleIn', 'snapSettle', 'whip', 'accelExit', 'crashOut', 'popOver', 'crashIn', 'bounceHard'];

// names from the build plan: K8 "(e.g. a, b, …)", K9 "**K9 missing motion**: a, b (c, d), …; measured"
const splitTop = (s) => { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
const expand = (n) => { const m = n.match(/^(.+?)\s*\((.+)\)$/); return m ? m[2].split(',').map((x) => `${m[1].trim()}: ${x.trim()}`) : [n]; };
const k8 = (PLAN.match(/\*\*K8 scene recipes\*\*.*?\(e\.g\. (.+?)\)\. /) || [])[1];
const k9 = (PLAN.match(/\*\*K9 missing motion\*\*: (.+?); measured/) || [])[1];
ok('BUILD-PLAN K8 and K9 lists found', !!k8 && !!k9);
const names = [...splitTop(k8 || ''), ...splitTop(k9 || '').flatMap(expand)];
const norm = (s) => s.toLowerCase().replace(/\(k9\)/g, '').replace(/[^a-z0-9:+]/g, '');

const rows = REF.split(/\r?\n/).filter((l) => l.startsWith('| ')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
const table = rows.filter((r) => r.length === 5);
const header = REF.split(/\r?\n/).find((l) => /\| Recipe \/ move \|/.test(l)) || '';
ok('recipe table has a "Kallaway override" column', /Kallaway override/.test(header));
const miss = [], weak = [];
for (const n of names) {
  const r = table.find((x) => norm(x[0]) === norm(n));
  if (!r) { miss.push(n); continue; }
  const dur = /\d+\s*f\b/.test(r[1]), ease = EASES.some((e) => r[2].includes(e)) || /no ease/.test(r[2]), src = /\[(mm|cin)[^\]]*\]/.test(r[3]);
  if (!dur || !ease || !src) weak.push(`${n}: ${!dur ? 'no duration ' : ''}${!ease ? 'no ease ' : ''}${!src ? 'no source' : ''}`);
}
ok(`every K8 recipe + K9 move (${names.length}) has a row`, names.length >= 14 && !miss.length, miss.length ? `missing: ${miss.join(' | ')}` : names.join(' | '));
ok('each row has a default duration (f), a measured ease name and a source', !weak.length, weak.join('; '));
ok('the 12 eases are all in the ease table', EASES.every((e) => new RegExp('\\| `' + e + '` \\|').test(REF)));
ok('every section cites a source', (REF.match(/^## /gm) || []).length >= 9 && /\[mm /.test(REF) && /\[cin /.test(REF));
const skill = read('.claude', 'skills', 'graphics', 'SKILL.md');
const k3 = skill.slice(skill.indexOf('## K3 graphics kit'));
ok('graphics skill links it in the K3 section', k3.includes('reference/motion-defaults.md'));
const cred = read('docs', 'CREDITS.md');
ok('CREDITS.md lists motionmaxxing (Apache-2.0 + NOTICE) and cinetic (MIT)', /motionmaxxing.*Apache-2\.0.*NOTICE/s.test(cred) && /Made by Tejas Makwana/.test(cred) && /cinetic.*MIT/.test(cred));

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
