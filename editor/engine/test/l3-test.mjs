// L3 test: inbox/_test-l3 has the _test-speech camera clip + its mic take with a 2 s digital dropout
// (mic 20-22 s = clip 10-12 s) and a 1.5 s stretch boosted into clipping (mic 40-41.5 s = clip 30-31.5 s).
import path from 'node:path';
import { readJSON } from '../lib/util.mjs';
import { projectDir } from '../lib/project.mjs';
import { loadClipAudio, micHealth } from '../lib/speech.mjs';
const p = projectDir('_test-l3');
const media = await readJSON(path.join(p, 'analysis', 'media.json')), sync = await readJSON(path.join(p, 'analysis', 'sync.json'));
const byId = new Map(media.assets.map((a) => [a.id, a]));
const ca = await loadClipAudio(p, byId.get('raw01-c0001'), byId, sync.clips);
const ev = await micHealth(ca);
console.log(ev);
const near = (e, kind, s, t) => e.kind === kind && e.start <= s + 0.3 && e.end >= t - 0.3 && e.start >= s - 0.5 && e.end <= t + 0.5;
const drop = ev.some((e) => near(e, 'dropout', 10, 12)), clip = ev.some((e) => e.kind === 'clipped' && e.start < 31.5 && e.end > 30);
const extra = ev.filter((e) => !(near(e, 'dropout', 10, 12) || (e.kind === 'clipped' && e.start < 31.6 && e.end > 29.9)));
console.log(`dropout found: ${drop ? 'PASS' : 'FAIL'} · clipping found: ${clip ? 'PASS' : 'FAIL'} · false alarms: ${extra.length ? 'FAIL ' + JSON.stringify(extra) : 'PASS'}`);
process.exitCode = drop && clip && !extra.length ? 0 : 1;
