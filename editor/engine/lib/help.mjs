// M27: `benefic help [command]`. The full reference lives in docs/COMMANDS.md (one "## <command>" section each) and the
// flag list in the CLI's HELP text; this prints only the part asked for, so CLAUDE.md can stay a short router.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './util.mjs';

const ALIAS = { 'resolve-check': 'export', posted: 'social',   // B13: posted lives in the social section (keeps the index under its budget)
  logo: 'capture', 'add-mic': 'add-mic', approve: 'approve', replica: 'motion', blog: 'social' };   // M54 blog lives in the social section   // M50 replica lives in the motion section

function sections() {
  const t = fs.readFileSync(path.join(ROOT, 'docs', 'COMMANDS.md'), 'utf8').split(/\r?\n/);
  const out = new Map(); let k = null;
  for (const l of t) { const m = l.match(/^## (\S+)/); if (m) { k = m[1]; out.set(k, []); } else if (k) out.get(k).push(l); }
  for (const [key, v] of out) out.set(key, v.join('\n').trim());
  return out;
}

/** The HELP lines for one command: its "  benefic <cmd>" lines and their indented continuations. */
function flagLines(HELP, cmd) {
  const L = HELP.split('\n'); const out = []; let on = false;
  for (const l of L) {
    if (/^ {2}benefic /.test(l)) on = new RegExp(`^ {2}benefic ${cmd}(\\s|$)`).test(l) || (cmd === 'gfx' && /^ {2}benefic gfx/.test(l));
    else if (!/^ {3,}/.test(l)) on = false;
    if (on) out.push(l);
  }
  return out.join('\n');
}

export function help(HELP, cmd) {
  const S = sections();
  if (!cmd) {
    const L = ['Benefic commands (benefic help <command> for one in full; benefic help layout / presets for the files):', ''];
    for (const [k, v] of S) {
      if (k === 'layout' || k === 'presets') continue;
      const first = v.split('\n').find((l) => l.startsWith('- ')) || '';
      // drop only the "- `benefic x <args>`: " signature (a section that opens with prose keeps its start); ≤ 92 chars of
      // text a line (BE8 2026-12-11: the index was over its 6 000-char budget; every command still listed)
      const what = first.replace(/^- `[^`]*`[^:]*?: /, '').replace(/^- /, '').replace(/[`*]/g, '').replace(/\s+/g, ' ');
      L.push(`  ${k.padEnd(12)} ${what.length > 92 ? what.slice(0, 91) + '…' : what}`);
    }
    return L.join('\n');
  }
  const key = S.has(cmd) ? cmd : ALIAS[cmd];
  if (!key || !S.has(key)) return `No command "${cmd}". benefic help lists them all.`;
  const flags = flagLines(HELP, key);
  return [`# benefic ${key}`, S.get(key), ...(flags ? ['', 'Flags:', flags] : [])].join('\n');
}
