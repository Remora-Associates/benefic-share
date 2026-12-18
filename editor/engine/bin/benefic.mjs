#!/usr/bin/env node
// Benefic CLI. Every command accepts --json (machine output on stdout; progress on stderr).
// Errors print as {error, fix}.
import fs from 'node:fs';
import path from 'node:path';
import { BeneficError, setSilent, ensureDir, ROOT, fmtTime, readJSON, writeJSON } from '../lib/util.mjs';
import { doctor } from '../lib/doctor.mjs';
import { intake, newJob, listJobs } from '../lib/intake.mjs';
import { transcribeJob } from '../lib/stt.mjs';
import { cutSuggest, cutApply, approveStage } from '../lib/cut.mjs';
import { audioPolish } from '../lib/polish.mjs';
import { addMic } from '../lib/addmic.mjs';
import { planSuggest, planCheck } from '../lib/beatmap.mjs';
import { gfxSuggest, gfxBuild } from '../lib/gfx.mjs';
import { gradeSuggest, gradeApply } from '../lib/grade.mjs';
import { soundSuggest, soundBuild, soundRoles } from '../lib/sound.mjs';
import { qaRun } from '../lib/qa.mjs';
import { bakeRule } from '../lib/bake.mjs';
import { exportJob, installResolveCheck, resolveCheck } from '../lib/export.mjs';
import { listPresets, setPreset, presetCheck } from '../lib/preset.mjs';
import { styleSample, styleCompare } from '../lib/style.mjs';
import { editSetup, editStatus, editGo, editDone } from '../lib/edit.mjs';
import { fetchMedia } from '../lib/fetch.mjs';
import { clipsSuggest, clipsBuild, clipsMake } from '../lib/clips.mjs';

const HELP = `Benefic: Claude-driven video editor

  benefic edit <job> [setup]     M13: the whole edit, resumable (projects/<job>/edit.json + PLAN.md gates)
      --status       every step and the next one (default)
      --go           run the engine steps back to back until Claude or you are needed
      --done <step>  Claude marks a judgement step done (cut-plan, cut-check, beatmap-write, gfx-tune, grade-look, sound-check, qa-look)
      setup (asked once, kept): --preset <style>  --no-audio --no-graphics --no-captions --no-color --no-sfx --no-music --no-review
             --clean-cut (cut + audio only)  --music auto|none|<file>  --gates cut,beatmap,graphics,color,sound,review|none
             --auto-approve (no gates)  --exports shorts,vertical-4k  --no-resolve

  benefic help [command]         M27: one command in full (docs/COMMANDS.md + its flags); no command = one line each
  benefic brief <job>            M27: the job in ~15 plain lines, only what differs from the defaults (read this, not the JSON)
      --short        the state line only (next step, open notes)
  benefic edits <job>            M29: the user's typed edits (review/edits.json: caption-text, graphic-text, sfx-mute, remove, mix)
      --apply        write each open edit into its job file (gfx.json / cues.json / cut-plan.json / sound.json)
      --check        read the rebuilt outputs; an edit is done only if the change is really there, else failed + why
  benefic services               M27: optional cloud services (all off by default; keys only from environment variables)
      --on <id> / --off <id>     switch one (elevenlabs, assemblyai, groq, pexels)
  benefic frames <video|job>     M27: contact sheets within a fixed budget (<= 2 fps, <= 100 frames, 20 a sheet, times burnt in)
  benefic motion <video|job|folder>  M47 motion meter: cuts, pops, dead stops, hard starts, stepping, stills, tails,
                                 events + camera moves a minute → motion.json + strip PNG; --range a-b --crop x,y,w,h --out <dir>;
                                 M49 --track x,y,w,h --range a-b: follow one moving element, fit the measured eases
  benefic blog [<script|slug>]     M54-M57: RUBRIC script / finished reel -> blog post for remoraassociates.com
      --prep  --build  --check  --images  --video  --notes  --done <n> [--note txt]  --approve  --pr [--dry] [--no-check]   (--list = all)
  benefic replica <ref> --range a-b --job <job> --beat <id>  M50: our beat rendered at the reference's fps vs the
                                 reference: timing error per move (limit 80 ms), pixel mismatch, side-by-side sheet; rounds ≤ 5
      --section 1:02-1:10  only a range   --max N  frame cap (default 100)   --tile 320  tile width
  benefic styles [<job>]         M28: every whole-edit style (cards + 8 s samples); with a job: its recommendation
      --suggest      redo the engine's draft   --recommend a,b --why "reason a | reason b"   Claude's own pick
  benefic prep <job>             M28: intake + transcript + style recommendation (the Studio's New edit runs it)
  benefic head <job>             M30: the head over the whole cut: lowest chin, highest top, width, track (analysis/head.json)
  benefic matte <job> [--force]  M30: the person matte over the whole cut, once (GPU; cached by the cut) + head top from it
      --still <file> [--name n]  a still picture's background removed → assets/cutout/<n>.png (RGBA)
  benefic look <job>             M31: the style's seeded look for this video (plan/look.json; avoids the last two videos' picks)
      --repick  a new draw   --lock-last  the last video's look (a series)   --look chapter=deck,card=notes   --show-history
  benefic brand                  M25: your brand (answers, palette + contrast checks, the next interview question)
      answer <id> <value> / skip <id>   one question at a time   fonts [name]   fonts on this PC   site <url>   colours + logo
      --kit <id>     the same for a client kit
  benefic kit [new <id> | use <job> <id|none> | <id>]   M25: client brand kits, on one job only
      --name "Client"  --site https://…  (new)
  benefic broll [index | describe --apply | search "<line>" | use <job> <beat> <id>]   M25: your own B-roll library
      --dir "<folder>" (index)   --job <job> --n 5 --kind video|image (search)
  benefic assets <job>           M25: pictures for B-roll beats: own library → Openverse → Wikimedia → Pexels (if on); --archive = old public-domain film clips (M39)
      --beat B05 [--query "words"]   --n 3   --pick B05-2   --drop B05-2   --credits
  benefic sort                   M33: what waits in inbox/_drop (camera files + mic WAVs, any mix) and the sort sessions
      --new [--all] [--name x]   a session: intake + fast transcript + match to the RUBRIC scripts → sort-report.md
  benefic sort <session>         match again (scripts changed, or picks made in the Studio Sort tab)
  benefic sort tidy [--dry-run]  move already-sorted files (+ .aup3/.modd/XML) out of _drop → inbox/_sorted/<job|session>
                                 (--apply does this itself; --keep-drop skips it)
      --apply [--only a,b] [--prep] [--no-mark]   one inbox job per script (pieces cut by stream copy + script.txt),
                                 the scripts marked Recorded in RUBRIC Scripts; --prep starts intake + transcript on each
  benefic doctor                 check tools (and which milestone needs each)
  benefic new <job>              create inbox/<job>/{raw,audio,broll,music}
  benefic fetch <job> <url>      M14: download into the job (yt-dlp) with a .fetch.json sidecar (url, title, licence)
      --as broll|raw|music|sfx   where it goes (default broll; sfx → assets/sfx/fetched)   --section 1:02-1:10  one range
      --audio-only  --subs (captions .srt)  --chapters (one clip per chapter)  --thumb  --cookies firefox|edge
      --max-height 2160  --name <file name>  --force (download again)
  benefic jobs                   list inbox jobs and their intake status
  benefic intake <job> [opts]    M1: probe, sync audio, proxies, filmstrips, sheets
      --force        redo everything (ignore cache)
      --no-proxies   skip proxies/filmstrips/sheets
      --no-sync      skip separate-audio sync
      --no-sheets    skip contact sheets
      --jobs N       parallel proxy encodes (default 2)
  benefic transcribe <job> [opts]  M2: word-timed transcript from the best audio (mic > camera)
      --engine E     whisperx (default, local GPU) | assemblyai | elevenlabs (need API key env var)
      --model M      whisperx model (default large-v3; e.g. medium, large-v3-turbo)
      --fast         M14: large-v3-turbo (about 8x faster, a little less exact; also for cut verify and style --from)
      --language L   e.g. en (default: auto-detect)
      --device D     auto | cuda | cpu
      --clean        don't ask for verbatim fillers (default keeps um/uh/restarts for retake detection)
      --force        re-transcribe even if cached
  benefic cut <job> --suggest    M3: detect retakes/fillers/mic problems -> plan/cut-candidates.md + draft plan/cut-plan.json
      --replan       overwrite an existing cut-plan.json (default writes cut-plan.auto.json beside it)
      --no-face-takes  M26: skip the face-scored take choice (retakes of a line scored on blinks / face / lens in their words)
  benefic cut <job> --dry        resolve the plan, snap edges to the audio -> cut-review.md (nothing rendered)
  benefic cut <job> [opts]       render conform/cut.mp4 + timeline.json, then verify by re-transcribing
      --full         render from the original files at full size (default: fast review copy from proxies)
      --no-verify    skip the re-transcription check
  benefic approve <job> <stage>  approve a finished stage (e.g. cut) so the next one can start
  benefic audio <job> [opts]     M5: polish the cut's voice (breaths, hum, noise, de-ess, compression) to a loudness target
      --target L     loudness in LUFS (default -16; presets/default/audio.json)
      --no-denoise --no-hum --no-breaths --no-deess
      --enhance      M14: RNNoise speech denoise (arnndn) instead of the FFT denoise   --level  even out a drifting voice (speechnorm)
      --declip / --no-declip  (default auto: when clipped peaks are measured)   --declick  mouth clicks
  benefic add-mic <job> <file>   add the Audacity/external-mic recording to a job later: sync it, transcribe from it,
                                 move the cut plan onto the new transcript, re-render and verify
      --replace      set the job's current mic recording(s) aside (kept in the inbox, just not used)
  benefic plan <job> --suggest   M6: numbered words + candidates (counts, lists, names, B-roll) + music beat grid + draft
  benefic plan <job>             validate plan/beatmap.json against the ceilings, time it, storyboard stills → Studio
      --no-stills    skip the stills (faster while iterating)
  benefic audit <job>            M26: editorial audit of the beat map: every graphic beat has a reason (explain, demonstrate,
                                 evidence, example, simplify, curiosity, emphasis, momentum, memory) + a 1-5 score; a change
                                 in the first 3 s, something new every 2-5 s for 30 s; variety (150 s, 3 in a row, text-led
                                 <= 40 %); speaker visible >= 70 % -> audit-report.md, plan/audit.json   --strict  warnings fail
  benefic gfx --import-hf <block> [--as name] [--force]   M16: a HyperFrames registry block → presets/default/templates/hf-<block>.js
  benefic gfx <job> --suggest    M7: a template per graphic beat of the APPROVED beat map -> gfx/gfx.json + gfx/briefs.md
      --replan       start gfx.json again from the plan
  benefic gfx <job> [opts]       place (off the face), check-page, render changed graphics (alpha .mov) + captions,
                                 composite conform/cut-gfx.mp4, sheet gfx/sheet.jpg -> gfx-review.md
      --only B01,B03 re-render just these   --no-render  check only   --no-composite
  benefic grade <job> --suggest  M8: per-clip balance + every look on real frames -> grade/looks.jpg, grade/grade.json
  benefic grade <job> [opts]     grade the cut (one LUT = Studio preview = render) -> conform/cut-graded.mp4, measured
                                 before/after -> grade-report.md; graphics re-composited on top; grade/<job>.cube for Resolve
      --no-composite
  benefic sound <job> --suggest  M9: rule SFX cues for every graphic + the music plan -> sound/cues.json, sound/sound.json
      --replan       redo the rule cues (keeps your own and edited cues)   --roles  list the SFX roles
  benefic sound <job> [opts]     SFX stem + music bed (bars, drop on the reveal, ducked) -> master -14 LUFS / -1.5 dBTP,
                                 measured from the written file -> conform/cut-mix.mp4, sound/stems/*, sound-report.md
      --no-mux       stems + master only
  benefic qa <job> [--video f]   M10: check the finished video (black, frozen, flashes, graphic over face, text too short,
                                 repeats/retakes, lip sync, dropouts, clipping) + 10 fps sheets -> qa-report.md, qa/
  benefic clips <job> --suggest  M18: sentences + heuristic windows of a long recording -> clips/candidates.md + draft
                                 clips/clips.json (you score each clip on the rubric); --from raw|cut
  benefic clips <job>            validate, snap to sentences, rank -> clips/ranked.json, thumbs, sheet, clips-report.md
                                 (the Studio's Clips tab plays them; the user ticks keepers)
  benefic clips <job> --make C01,C03 [--format 9:16|16:9|same] [--reframe face|cursor|center|fit] [--force]
                                 one child job per clip (<job>-c01: media hard-linked, cut plan = the clip, 9:16 reframe)
  benefic bake <job> --note n3 --file <rule file> --rule "what changed"
                                 M10: log a note that became a rule (with the diff of the rule file) in NOTES_LOG.md
  benefic export <job> [opts]    M11: final MP4 from the camera originals (one encode: grade, graphics, captions, master),
                                 verified (probe, decode, loudness, every cut frame-exact vs the preview) + DaVinci Resolve
                                 timeline (FCPXML 1.10 + OTIO, media, LUT, SRT) -> exports/, export-report.md
      --preset shorts|reels|tiktok|vertical-4k|youtube|youtube-4k   --no-mp4   --no-resolve   --copy-originals   --no-captions-mov
      --resolve-check   install the one-click import check in Resolve (Workspace > Scripts), then: benefic resolve-check <job>
  benefic storyboards <job>     M37: send the review render to RUBRIC Storyboards (<id>-edit) + sync its comments with the
                                 Studio notes both ways (--force resend, --no-push sync only; needs the Studio running)
  benefic script [<job>] [opts]  M34: the job's RUBRIC script: show; --link <id> [--version a|b]; --unlink; --stage edited|posted [--force];
                                 no job = every script with its stage (--list)
  benefic safezone <job>        M42 Instagram safe zones: the app's UI in red on the video; captions/graphics under it FAIL
  benefic glossary <job>        M41 names glossary: --add "Term = misheard, …" · --fix corrects the words (texts only); captions checked
  benefic trial <job>           M40 trial reels: --styles a,b,c → 3 versions of the approved cut, one style each (own export + social)
  benefic retro <name>          M38 retro archive footage: --script f.txt → --search → --survey → --frames → --cut --pick 1A,2B
                                 (archive.org public-domain films; 9:16 rough cut, clean clips, shot list + licences)
  benefic breakdown <video|url|folder>  M44 rea-video shot-by-shot breakdown, offline: SHOTLIST.md + VIDEO.md + report under
                                 .cache/breakdowns/<id>/; --job <job> links it; folder + --style <name> = lighting/camera/SFX block
                                 in STYLE.md; --force redo; --vlm --yes-spend = paid vision model (asks first)
  benefic social <job|mp4>      Instagram/TikTok upload copy beside the export (1080x1920 H.264 RF 22, same fps constant,
                                 AAC 160k stereo, web optimized; checked). Every export makes one; --no-social skips it.
                                 B13: + <name>-post.md (caption draft, cover frame, posting checklist) + <name>-cover.jpg
  benefic posted <job> --views N B13: a posted reel's numbers (--hold3 % --hold5 % --ret50 % --shares N --saves N --follows N
                                 --conversions N) vs the brain's analytics rules + your earlier reels -> one PROPOSED rule
                                 change in review/rule-proposals.md (never applied; review/posted.json keeps the history)
  benefic deliver <job> [opts]   M26: from the finished export + the sound stems: with-music master, without-music master
                                 (voice + SFX, -14 LUFS), phone copy under 30 MB -> exports/deliver/, deliver-report.md
      --video <mp4>  which export (default: the newest exports/<job>-*.mp4)   --phone-mb N   size cap (default 30)
      --downloads    also copy the phone copy to your Downloads folder   --to <dir>  copy it there instead
  benefic preset                 M12: list the style presets (presets/<style>/)
  benefic preset --check <style> validate a preset (tokens, fonts, caption look, grade look, SFX roles)
  benefic preset <job> <style>   use a style for a job (marks the done stages after the cut stale; "default" = none)
  benefic style <name> --from <url|file> [--from ...]
                                 M12: measure a reference video (pacing, captions, colour, sound) -> draft preset
                                 presets/<name>/ + sheets + analyst briefs (finish it by looking; see .claude/skills/style)
      --section 0-60  only that part   --label "..."   --no-transcript
  benefic style <name> --compare <job> [--video f]
                                 measure the job's finished video the same way + side-by-side sheet -> compare.md
  benefic studio [job]           M4: open the Studio (browser preview, trims, notes to Claude) on 127.0.0.1
      --port N       first port to try (default 50300)   --no-open   don't open the browser
  benefic library [opts]         the effects library: every graphic, caption look, style, motus style, colour / finishing look,
                                 transition, move, B-roll, background and SFX role, grouped by source, with a preview rendered
                                 by the real engines -> assets/library/library.json + previews/ (the Studio's Effects page)
      --force        render every preview again (default: only what changed)   --only <id|type,...>   --no-sheet

  add --json to any command for machine-readable output
`;

function parseArgs(argv) {
  const pos = []; const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      // BE1 #40: --x=y works (--preset=warm was ignored), and a value flag never takes the next flag as its value
      // (--check --json made "--json" the check value); with no value it reads true
      const eq = a.indexOf('='), k = eq > 2 ? a.slice(2, eq) : a.slice(2);
      const val = () => (eq > 2 ? a.slice(eq + 1) : argv[i + 1] != null && !argv[i + 1].startsWith('--') ? argv[++i] : true);
      if (k === 'jobs') flags.jobs = Number(val());
      else if (k === 'from') { const v = val(); if (v !== true) (flags.from = flags.from || []).push(v); }
      else if (['engine', 'model', 'language', 'device', 'batch', 'note', 'port', 'target', 'only', 'video', 'file', 'rule', 'preset', 'section', 'label', 'compare', 'check', 'done', 'music', 'gates', 'exports', 'as', 'cookies', 'max-height', 'name', 'script', 'import-hf', 'from', 'make', 'format', 'reframe', 'style', 'motus', 'engines', 'use', 'next', 'default', 'enable', 'disable', 'slots', 'to', 'phone-mb', 'crf', 'link', 'version', 'stage', 'on', 'off', 'max', 'tile', 'mix', 'recommend', 'why', 'kit', 'dir', 'site', 'beat', 'query', 'pick', 'drop', 'n', 'job', 'kind', 'still', 'look', 'line', 'film', 'collections', 'crop', 'archive-frames', 'styles', 'glossary', 'add', 'platform', 'views', 'hold3', 'hold5', 'ret50', 'shares', 'saves', 'follows', 'conversions', 'range', 'out', 'track', 'axis', 'rounds', 'ref', 'limit', 'mask', 'media', 'offset-limit', 'done'].includes(k)) flags[k] = val();
      else flags[k] = eq > 2 ? a.slice(eq + 1) : true;
    } else pos.push(a);
  }
  return { pos, flags };
}

/** M21: commands that render (encode, GPU) take one "render" slot for their whole run, so several jobs at once queue up
 *  instead of choking the machine (slots in settings.json; engine/lib/lock.mjs). Plans, checks and status never wait. */
function heavyCommand(cmd, pos, flags) {
  if (flags.suggest || flags.dry || flags.check || flags.status || flags['import-hf']) return false;
  if (['cut', 'audio', 'add-mic', 'gfx', 'grade', 'sound', 'export', 'qa', 'moves', 'deliver'].includes(cmd)) return !!pos[1];
  if (cmd === 'motus') { const sub = pos[2]; return !!pos[1] && (!sub || ['render', 'stills', 'deliver'].includes(sub)); }
  return false;
}

async function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  if (pos[1] && !String(pos[1]).startsWith('-')) process.env.BENEFIC_JOB = pos[1];
  if (flags['yes-spend']) process.env.BENEFIC_YES_SPEND = '1';   // M27: the user said yes to a paid call; child steps of edit --go inherit it
  if (heavyCommand(pos[0], pos, flags) && !process.env.BENEFIC_RENDER_HELD) {
    const { withLock } = await import('../lib/lock.mjs');
    return withLock('render', { job: pos[1], what: [pos[0], pos[2]].filter(Boolean).join(' ') }, () => { process.env.BENEFIC_RENDER_HELD = String(process.pid); return mainInner(); },
      { onWait: (h) => process.stderr.write(`  waiting for a render slot (${h.map((x) => `${x.job || '?'}: ${x.what}`).join(', ')})…
`) });
  }
  return mainInner();
}

async function mainInner() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const cmd = pos[0];
  const json = !!flags.json;
  if (flags.quiet) setSilent(true);
  const out = (human, data) => { if (json) process.stdout.write(JSON.stringify(data, null, 2) + '\n'); else process.stdout.write(human + '\n'); };

  await ensureDir(path.join(ROOT, 'inbox'));
  await ensureDir(path.join(ROOT, 'projects'));

  switch (cmd) {
    case 'doctor': {
      const r = await doctor();
      const lines = r.checks.map((c) => `${c.ok ? '✔' : c.need === 'now' ? '✖' : '·'} ${c.name.padEnd(26)} ${String(c.need).padEnd(8)} ${c.detail}${c.fix ? `\n    fix: ${c.fix}` : ''}`);
      out(`${lines.join('\n')}\n\n${r.ok ? 'Ready: intake (M1), transcribe (M2), cut (M3), studio (M4), audio (M5), plan (M6), gfx (M7), grade (M8), sound (M9), qa + bake (M10), export (M11), preset + style (M12) and edit (M13).' : 'Fix the ✖ items above.'}`, r);
      process.exitCode = r.ok ? 0 : 1;
      break;
    }
    case 'new': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic new <job>');
      const r = await newJob(pos[1]);
      out(`Created ${r.inbox}\nDrop files into:\n${r.folders.map((f) => `  ${f}`).join('\n')}\nThen run: benefic intake ${pos[1]}`, r);
      break;
    }
    case 'fetch': {
      if (!pos[1] || !pos[2]) throw new BeneficError('Missing job or URL', 'benefic fetch <job> <url> [--as broll|raw|music|sfx] [--section 1:02-1:10]');
      const r = await fetchMedia(pos[1], pos[2], { as: flags.as, section: flags.section, audioOnly: !!flags['audio-only'], subs: !!flags.subs, chapters: !!flags.chapters, thumb: !!flags.thumb, cookies: flags.cookies, maxHeight: flags['max-height'], name: flags.name, force: !!flags.force });
      const m = r.media;
      out([`${r.cached ? 'Already fetched' : 'Fetched'}: ${r.title || r.url}${r.uploader ? ` (${r.uploader})` : ''}${r.licence ? `, licence: ${r.licence}` : ''}`,
        ...r.files.map((f) => `  ${f}`), m ? `  ${m.video ? `${m.video.width}×${m.video.height} ${m.video.codec}${m.video.hdr ? ' HDR' : ''}, ` : ''}${m.duration != null ? `${m.duration.toFixed(1)} s` : ''}` : '',
        ...(r.extras || []).map((f) => `  extra: ${f}`), `Sidecar: ${r.sidecar}`, r.as === 'sfx' ? '' : `Next: benefic intake ${pos[1]}`].filter(Boolean).join('\n'), r);
      break;
    }
    case 'jobs': {
      const r = await listJobs();
      out(r.length ? r.map((j) => `${j.job.padEnd(30)} ${j.intake.padEnd(12)} ${j.note}`).join('\n') : 'No jobs in inbox/. Create one: benefic new <job>', r);
      break;
    }
    case 'intake': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic intake <job>');
      const r = await intake(pos[1], {
        force: !!flags.force, proxies: !flags['no-proxies'], sync: !flags['no-sync'], sheets: !flags['no-sheets'],
        jobs: Number.isFinite(flags.jobs) && flags.jobs > 0 ? flags.jobs : 2,
      });
      const syncLines = Object.entries(r.sync).map(([id, s]) => `  ${id}: ${s.status === 'synced' ? `synced to ${s.audio} @ ${fmtTime(s.offsetSec)} (${s.confidence})` : s.status}`);
      const warn = r.warnings.filter((w) => w.level !== 'info').map((w) => `  ${w.level === 'error' ? '✖' : '⚠'} ${w.id}: ${w.msg}`);
      out([
        `Files: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(', ')}  ·  clip order by ${r.orderBasis}`,
        syncLines.length ? `Sync:\n${syncLines.join('\n')}` : '',
        warn.length ? `Warnings:\n${warn.join('\n')}` : 'No warnings.',
        `Report: ${r.report}`,
      ].filter(Boolean).join('\n'), r);
      break;
    }
    case 'transcribe': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic transcribe <job>');
      const r = await transcribeJob(pos[1], {
        engine: flags.engine, yesSpend: !!flags['yes-spend'], model: flags.fast ? 'large-v3-turbo' : flags.model || 'large-v3', language: flags.language,
        device: flags.device, batch: flags.batch ? Number(flags.batch) : 8, verbatim: !flags.clean, force: !!flags.force,
      });
      out([
        ...r.clips.map((c) => `  ${c.clip}: ${c.status === 'ok' ? `${c.words} words from ${c.audio === 'mic' ? `external mic (${c.source})` : 'camera mic'}${c.lowConfidence ? `, ${c.lowConfidence} unsure` : ''}` : 'no audio'}`),
        `Transcript: ${r.transcript}`, ...(r.service ? [`Note: ${r.service}`] : []),
      ].join('\n'), r);
      break;
    }
    case 'cut': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic cut <job> --suggest');
      if (flags.suggest) {
        const r = await cutSuggest(pos[1], { replan: !!flags.replan, script: flags.script ? path.resolve(flags.script) : null, islands: !flags['no-islands'], faceTakesOn: !flags['no-face-takes'] });
        out([`${r.lines} lines: ${r.drops} dropped (retakes, false starts, asides), ${r.inline} in-line drops (fillers, doubled words), ${r.health} mic problem(s)`,
          `Candidates: ${r.candidates}`, `Plan: ${r.plan}${r.planIsNew ? '' : '  (cut-plan.json already existed and was kept; use --replan to replace it)'}`,
          `Next: review the plan, then benefic cut ${pos[1]} --dry`].join('\n'), r);
        break;
      }
      const r = await cutApply(pos[1], { dry: !!flags.dry, full: !!flags.full, verify: !flags['no-verify'], model: flags.fast ? 'large-v3-turbo' : flags.model, device: flags.device, note: flags.note });
      out([`${r.segments} segments, ${fmtTime(r.keptSec)} kept, ${r.checks.length} CHECK line(s)`,
        ...r.checks.slice(0, 12).map((c) => `  CHECK ${c}`), r.checks.length > 12 ? `  … ${r.checks.length - 12} more in cut-review.md` : '',
        r.cut ? `Cut: ${r.cut}` : `Review: ${r.review}  (dry run: nothing rendered)`,
        r.verify ? `Verify: ${r.verify.pass ? 'PASS' : 'NEEDS A LOOK'} (${r.verify.clippedAtJoins} clipped at joins, ${r.verify.repeats} repeats, ${r.verify.extraAtJoins} extra at joins, agreement ${(r.verify.agreement * 100).toFixed(1)}%)` : '',
        r.patches?.length ? `Camera audio patches: ${r.patches.length}` : '',
        r.cut ? `When happy: benefic approve ${pos[1]} cut` : ''].filter(Boolean).join('\n'), r);
      break;
    }
    case 'studio': {
      const { spawn } = await import('node:child_process');
      // already running? just open it
      try {
        const st = JSON.parse((await import('node:fs')).readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8'));
        const ok = (await (await fetch(`http://127.0.0.1:${st.port}/api/ping`, { signal: AbortSignal.timeout(1500) })).json()).app === 'benefic-studio';
        if (ok) {
          const url = `http://127.0.0.1:${st.port}/${pos[1] ? `#${pos[1]}` : ''}`;
          if (!flags['no-open']) spawn('cmd', ['/c', 'start', '', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
          out(`Studio already running: ${url}`, { url, running: true });
          break;
        }
      } catch {}
      const a = [path.join(ROOT, 'engine', 'studio', 'server.mjs')];
      if (flags.port) a.push('--port', String(flags.port));
      if (!flags['no-open']) a.push('--open', pos[1] || '');
      const child = spawn(process.execPath, a, { stdio: 'inherit', cwd: ROOT });
      await new Promise((r) => child.on('close', r));
      break;
    }
    case 'audio': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic audio <job>');
      const cli = {};
      if (flags.target) cli.targetLufs = Number(flags.target);
      if (flags['no-denoise']) cli.denoise = 'off';
      if (flags['no-hum']) cli.hum = 'off';
      if (flags['no-breaths']) cli.breaths = { reduceDb: 0 };
      if (flags['no-deess']) cli.deess = 0;
      if (flags.enhance) cli.enhance = 'rnnoise';
      if (flags['no-enhance']) cli.enhance = 'off';
      if (flags.declip) cli.declip = 'on';
      if (flags['no-declip']) cli.declip = 'off';
      if (flags.declick) cli.declick = true;
      if (flags.level) cli.level = 'speechnorm';
      const r = await audioPolish(pos[1], cli);
      const f1 = (v) => (v == null ? 'n/a' : v.toFixed(1));
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: ${f1(r.before.lufs)} → ${f1(r.after.lufs)} LUFS, peak ${f1(r.after.truePeak)} dBTP, room noise ${f1(r.before.floorDb)} → ${f1(r.after.floorDb)} dBFS`,
        `Hum: ${r.humHz ? `${r.humHz} Hz removed` : 'none found'} · ${r.enhance ? 'RNNoise enhance' : `denoise ${r.denoise ? 'on' : 'off (already quiet)'}`}${r.declip ? ` · declipped ${r.before.clip.runs} peaks` : ''}${r.level === 'speechnorm' ? ' · level evened' : ''} · ${r.breaths} breath(s) turned down`,
        `Report: ${r.report}`, r.cut ? `Watch: ${r.cut}` : '', `When happy: benefic approve ${pos[1]} audio`].filter(Boolean).join('\n'), r);
      break;
    }
    case 'add-mic': {
      if (!pos[1] || !pos[2]) throw new BeneficError('Missing job or file', 'benefic add-mic <job> "<path to the mic WAV>"');
      const r = await addMic(pos[1], pos[2], { replace: !!flags.replace, verify: !flags['no-verify'] });
      out([`Added ${r.added} → ${r.asset}`, r.setAside.length ? `Set aside (still in the inbox): ${r.setAside.join(', ')}` : '',
        ...r.clips.map((c) => `  ${c.clip}: ${c.status === 'synced' ? `synced @ ${fmtTime(c.offsetSec)} (${c.confidence})` : c.status}`),
        r.plan ? `Cut plan moved onto the mic transcript: ${r.plan.matched}% of words matched, ${r.plan.segments} segment(s)${r.plan.approx ? `, ${r.plan.approx} edge(s) placed by time` : ''}` : 'No cut plan yet: run benefic cut ' + pos[1] + ' --suggest',
        r.cut ? `Re-rendered: ${r.cut.segments} segments, verify ${r.cut.verify ? (r.cut.verify.pass ? 'PASS' : 'NEEDS A LOOK') : 'skipped'}` : ''].filter(Boolean).join('\n'), r);
      break;
    }
    case 'plan': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic plan <job> --suggest');
      if (flags.suggest) {
        const r = await planSuggest(pos[1], { replan: !!flags.replan });
        out([`${r.words} words, ${r.sentences} sentences, ${r.candidates} with candidates (${r.format})${Object.keys(r.music).length ? ` · music: ${Object.entries(r.music).map(([k, v]) => `${k} ${v.bpm} BPM (confidence ${v.confidence})`).join(', ')}` : ''}${r.brolls ? ` · ${r.brolls} B-roll file(s)` : ''}`,
          `Words + candidates: ${r.listing}`, `Plan: ${r.plan}${r.planIsNew ? '' : '  (beatmap.json already existed and was kept; --replan replaces it)'}`, `Next: write the beats, then benefic plan ${pos[1]}`].join('\n'), r);
        break;
      }
      const r = await planCheck(pos[1], { noStills: !!flags['no-stills'] });
      const seen = {};
      out([`${r.pass ? 'PASS' : `FAIL (${r.errors.length})`}${r.stats.beats ? `: ${r.stats.beats} beats, ${r.stats.graphicBeats} graphic (ceiling ${r.stats.cap}), on screen ${Math.round(r.stats.graphicShare * 100)}%` : ''}`,
        ...r.errors.filter((e) => (seen[e.check] = (seen[e.check] || 0) + 1) <= 3).map((e) => `  FAIL [${e.check}] ${e.msg}`),
        r.rebased ? `Re-based on the changed cut (${r.rebased.changed} beat(s) moved)` : '',
        ...(r.cueChecks || []).map((c) => `  CHECK ${c}`),
        r.storyboard ? `Storyboard: ${r.storyboard} (${r.stills} still(s))` : '', `Review: ${r.review}`, r.pass ? `Approve in the Studio (Plan tab) or: benefic approve ${pos[1]} beatmap` : ''].filter(Boolean).join('\n'), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'audit': {   // M26: the editorial decision-engine audit of the beat map (why + score, intro, variety, text-led, speaker visible)
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic audit <job> [--strict] [--json]');
      const r = await (await import('../lib/editorial.mjs')).auditJob(pos[1], { strict: !!flags.strict, gates: !!flags['style-gates'] });   // M30: --style-gates forces the style gates
      const NLa = String.fromCharCode(10), S = r.stats;
      out([`${r.pass ? 'PASS' : 'FAIL'}: ${r.errors.length} error(s), ${r.warnings.length} warning(s) · ${S.moments} moments · first change ${S.firstChange ?? '-'} s · text-led ${Math.round(S.textLedShare * 100)} % · speaker visible ${Math.round(S.speakerVisible * 100)} %`,
        ...r.errors.map((e) => `  ERROR [${e.check}] ${e.msg}`), ...r.warnings.map((w) => `  WARN  [${w.check}] ${w.msg}`), `Report: ${r.report}`].join(NLa), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'storyboards': {   // M37: send the review render to RUBRIC Storyboards + sync comments ↔ Studio notes (through the running Studio)
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic storyboards <job> [--force] [--no-push]');
      let port = null; try { port = JSON.parse(fs.readFileSync(path.join(ROOT, '.cache', 'studio.json'), 'utf8')).port; } catch {}
      if (!port) throw new BeneficError('The Studio is not running', 'benefic studio (the Studio owns the notes, so the sync runs there)');
      const r = await (await fetch(`http://127.0.0.1:${port}/api/job/${encodeURIComponent(pos[1])}/storyboards`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-benefic': '1' }, body: JSON.stringify({ push: !flags['no-push'], force: !!flags.force }) })).json();
      const s = r.sync || {}, NLb = String.fromCharCode(10);
      out([r.skipped || `Storyboards project ${s.id || r.push?.id || '?'}`, r.push ? `  render: ${r.push.error || r.push.skipped || `sent (${r.push.shots} shots) → ${r.push.url}`}` : '',
        s.error ? `  sync: ${s.error}` : s.skipped ? `  sync: ${s.skipped}` : `  sync: ${['pulled', 'pushed', 'edited', 'closedThere', 'closedHere', 'reopened'].map((k) => `${k} ${s[k]?.length || 0}`).join(' · ')}`].filter(Boolean).join(NLb), r);
      break;
    }
    case 'script': {   // M34: the job's RUBRIC script: show / --link <id> [--version a|b] / --unlink / --stage <s> [--force] / --list
      const RB = await import('../lib/rubric.mjs'), NLs = String.fromCharCode(10);
      if (flags.list || !pos[1]) { const A = await RB.loadRubric(), I = await RB.scriptIndex(); out(A.map((s) => `${s.id.padEnd(40)} ${String(I[s.id]?.status || s.status).padEnd(9)} ${s.version.toUpperCase()}  ${s.title}${I[s.id]?.post ? `  (post ${I[s.id].post})` : ''}`).join(NLs), A); break; }
      if (flags.stage) { const ln = await RB.scriptFor(pos[1]); if (!ln) throw new BeneficError(`${pos[1]} has no script`, `benefic script ${pos[1]} --link <id>`); const r = await RB.setStage([ln.id], flags.stage, { force: !!flags.force }); out(r.ids.length ? `${ln.id} → ${flags.stage} (${r.via})` : `${ln.id} left at ${r.skipped[0]?.was} (use --force to move it back)`, r); break; }
      const r = await RB.linkScript(pos[1], { id: flags.link || null, version: flags.version || null, unlink: !!flags.unlink });
      out(r.script ? [`${r.job} → script ${r.script.id} "${r.script.title}" version ${String(r.script.version).toUpperCase()}${r.script.hook ? `, hook ${r.script.hook}` : ''}`, r.now ? `  in RUBRIC Scripts: ${r.now.status}${r.now.post ? ` · post ${r.now.post}` : ''}` : '  (not found in RUBRIC Scripts now)'].join(NLs) : `${r.job} has no script (benefic script ${r.job} --link <id>)`, r);
      break;
    }
    case 'retro': {   // M38: retro archive footage from archive.org (public domain films) → frame sheet → picks → rough cut
      if (!pos[1]) throw new BeneficError('Missing name', 'benefic retro <name> --script file.txt | --search | --survey | --frames | --cut --pick 1A,2B');
      const R = await import('../lib/retro.mjs'), NLr = String.fromCharCode(10), name = pos[1];
      if (flags.script) { const r = await R.startRetro(name, flags.script); out([`${r.dir}: ${r.lines.length} lines`, ...r.lines.map((l) => `  ${l.n}. ${l.text}`), 'Next: write lines[].looks (2-3 real things a camera could film, 1920-1970) in lines.json, then --search'].join(NLr), r); break; }
      if (flags.search) { const r = await R.searchFilms(name, { collections: flags.collections || null, allow: !!flags['allow-unlicensed'], line: flags.line || null, n: flags.n ? Number(flags.n) : 5 }); out([`Films per line → ${r.md}`, ...r.lines.map((l) => `  ${l.n}. ${l.film || 'NO FILM'}  (${(l.candidates || []).length} candidates)`), 'Next: --survey'].join(NLr), r); break; }
      if (flags.survey) { const r = await R.surveyFilms(name, { line: flags.line || null, film: flags.film || null, n: flags.n ? Number(flags.n) : 36, seek: !!flags.seek }); out([...r.lines.map((l) => l.error ? `  ${l.n}. ${l.film}: ${l.error}` : `  ${l.n}. ${l.title} (${l.year || '?'}, ${l.len} s, ${l.licence}) → ${l.sheet}`), 'Look at each sheet; write lines[].shots: [seconds x3] (different shots that fit the line, no titles/logos/black/damage); then --frames'].join(NLr), r); break; }
      if (flags.frames) { const r = await R.pickFrames(name); out([`NEEDS A LOOK: ${r.sheet}  (check each sharp frame is the shot you chose)`, `Table: ${r.md}`, 'Show the user the sheet + table and STOP for their picks (e.g. 1A, 2B, 3C).'].join(NLr), r); break; }
      if (flags.cut) { const crops = {}; for (const c of String(flags.crop || '').split(',').filter(Boolean)) { const [k, v] = c.split('='); crops[k.toUpperCase()] = Number(v); }
        const r = await R.cutRetro(name, { picks: flags.pick || null, format: flags.format || null, crops, toLibrary: !!flags['to-library'] });
        out([`Rough cut: ${r.rough}  (${r.seconds.toFixed(1)} s)`, `Clean clips: ${r.clips.length} in ${path.dirname(r.clips[0])}`, `Shot list: ${r.shotlist}`, `NEEDS A LOOK: ${r.sheet} (1 frame a second: wrong shots, bars, black)`, ...r.checks.map((c) => `  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.got}`), r.library ? `Library: ${r.library.added.length} clips → ${r.library.dir}${r.library.joined ? ' (added to brollDirs; run benefic broll index)' : ''}` : ''].filter(Boolean).join(NLr), r);
        if (r.checks.some((c) => !c.ok)) process.exitCode = 1; break; }
      out(R.formatStatus(await R.readLines(name)), await R.readLines(name));
      break;
    }
    case 'social': {   // 2026-12-02: Instagram/TikTok upload copy of a finished export (also made by every export)
      if (!pos[1]) throw new BeneficError('Missing job or file', 'benefic social <job | export.mp4> [--crf 22]');
      const { socialCopy } = await import('../lib/social.mjs');
      let src = pos[1];
      if (!/\.mp4$/i.test(src)) { const d = path.join((await import('../lib/project.mjs')).projectDir(src), 'exports'); const c = fs.existsSync(d) ? fs.readdirSync(d).filter((n) => /\.mp4$/i.test(n) && !/-social\.mp4$/i.test(n)).map((n) => path.join(d, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs) : []; if (!c.length) throw new BeneficError(`No export in ${d}`, `benefic export ${src} first`); src = c[0]; }
      const r = await socialCopy(src, { crf: flags.crf ? Number(flags.crf) : undefined });
      try { r.post = await (await import('../lib/postkit.mjs')).postKit(r.file, { job: /\.mp4$/i.test(pos[1]) ? undefined : pos[1] }); } catch (e) { r.post = { error: e.message }; }   // B13 post kit
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: ${r.file}  ${r.info.mb.toFixed(1)} MB (export ${r.info.masterMb.toFixed(1)} MB)`, ...r.checks.map((c) => `  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.got}`), r.post?.file ? `Post kit: ${r.post.file}` : `Post kit not made: ${r.post?.error}`].join(String.fromCharCode(10)), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'posted': {   // B13: a posted reel's numbers -> a proposed rule change (never applied)
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic posted <job> --views N [--hold3 %] [--hold5 %] [--ret50 %] [--shares N] [--saves N] [--follows N] [--conversions N]');
      const num = (k) => (flags[k] == null || flags[k] === true ? null : Number(String(flags[k]).replace(/[,%]/g, '')));
      const nums = Object.fromEntries(['views', 'hold3', 'hold5', 'ret50', 'shares', 'saves', 'follows', 'conversions'].map((k) => [k, num(k)]));
      const r = await (await import('../lib/posted.mjs')).postedJob(pos[1], nums);
      out([`${r.verdict.toUpperCase()}: ${pos[1]}`, ...r.lines.map((l) => `  ${l}`), `Proposed (confidence ${r.proposal.conf}; ${r.proposal.brain}): ${r.proposal.change}`, ...(r.proposal.note ? [`  ${r.proposal.note}`] : []), `Not applied. Written to ${r.file}${r.note ? ` + Studio note ${r.note}` : ""}`].join(String.fromCharCode(10)), r);
      break;
    }
    case 'deliver': {   // M26: with- and without-music masters + a phone copy (< 30 MB) from the finished export and the sound stems
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic deliver <job> [--video <export.mp4>] [--downloads] [--to <dir>] [--phone-mb 30]');
      const r = await (await import('../lib/deliver.mjs')).deliverJob(pos[1], { video: flags.video || null, downloads: !!flags.downloads || !!flags.to, to: flags.to || null, phoneMb: flags['phone-mb'] ? Number(flags['phone-mb']) : undefined });
      const NLd = String.fromCharCode(10);
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: ${r.files.length} file(s) in ${r.dir}`, ...r.files.map((f) => `  ${f.name}  ${(f.bytes / 1048576).toFixed(1)} MB${f.lufs != null ? `  ${f.lufs} LUFS / ${f.truePeak} dBTP` : ''}${f.note ? `  (${f.note})` : ''}`),
        ...r.checks.map((c) => `  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.got}`), ...(r.copied || []).map((c) => `  copied → ${c}`), `Report: ${r.report}`].join(NLd), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'gfx': {
      if (flags.batches && pos[1]) {   // M69: benefic gfx <job> --batches [ok|note|pending <id|all> ["note text"]]
        const BT = await import('../lib/batches.mjs'), [verb, id, ...rest] = pos.slice(2);
        const B = verb ? await BT.setBatch(pos[1], id || 'all', verb, rest.join(' ')) : await readJSON(path.join(ROOT, 'projects', pos[1], 'gfx', 'batches.json'));
        out(B ? BT.formatBatches(B) : `No batches yet: run benefic gfx ${pos[1]}`, B || {}); break;
      }
      if (flags['import-hf']) {   // M16: benefic gfx --import-hf <block> [--as name] [--from dir] [--force] [--allow-net]
        await (await import('../lib/engines.mjs')).needTool('hyperframes', 'benefic gfx --import-hf');
        const { importBlock } = await import('../lib/hfimport.mjs');
        const r = await importBlock(String(flags['import-hf']), { as: flags.as, from: flags.from ? path.resolve(flags.from) : undefined, force: !!flags.force, allowNet: !!flags['allow-net'] });
        out([`Imported ${r.block} (${r.width}×${r.height}, ${r.duration} s) → ${r.file}`, `Template: "${r.name}"  (gfx.json: { "template": "${r.name}" })`,
          `Text slots: ${r.slots.map((x) => `${x.sel} "${x.demo.slice(0, 30)}"`).join(', ') || 'none'}`, r.config ? `CONFIG keys: ${r.config.join(', ')}` : '',
          `Colours → tokens: ${r.colours.slice(0, 8).join('; ')}${r.colours.length > 8 ? ' …' : ''}`, r.assets.length ? `Assets: ${r.assets.join(', ')}` : '',
          ...r.warnings.map((w) => `  CHECK ${w}`)].filter(Boolean).join('\n'), r);
        break;
      }
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic gfx <job> --suggest');
      if (flags.suggest) {
        const r = await gfxSuggest(pos[1], { replan: !!flags.replan });
        out([`${r.graphics} graphic beat(s): templates in ${r.config}`, `Briefs: ${r.briefs}`, `Next: edit gfx.json if needed, then benefic gfx ${pos[1]}`].join('\n'), r);
        break;
      }
      const r = await gfxBuild(pos[1], { only: flags.only ? String(flags.only).split(',') : null, noRender: !!flags['no-render'], noComposite: !!flags['no-composite'] });
      const seen = {};
      out([`${r.pass ? 'PASS' : `FAIL (${r.errors.length})`}: ${r.graphics} graphic(s), ${r.captions} caption phrase(s); rendered ${r.rendered.join(', ') || 'nothing'}${r.reused.length ? `; reused ${r.reused.length}` : ''}`,
        ...r.errors.filter((e) => (seen[e.check] = (seen[e.check] || 0) + 1) <= 3).map((e) => `  FAIL [${e.check}] ${e.msg}`),
        ...r.warnings.slice(0, 6).map((w) => `  CHECK [${w.check}] ${w.msg}`),
        r.sheet ? `Sheet: ${r.sheet}` : '', r.composite ? `Watch: ${r.composite}` : '', `Review: ${r.review}`, r.pass && r.composite ? `Approve in the Studio or: benefic approve ${pos[1]} graphics` : ''].filter(Boolean).join('\n'), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'grade': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic grade <job> --suggest');
      if (flags.suggest) {
        const r = await gradeSuggest(pos[1]);
        out([`Looks on real frames: ${r.sheet}  (rows: ${r.looks.join(', ')})`, `Balance: ${Object.entries(r.balance).map(([c, b]) => `${c} exposure ${b.exposure >= 0 ? '+' : ''}${b.exposure}`).join(', ')}`, `Settings: ${r.settings}`, `Next: pick a look in grade.json (or the Studio Grade tab), then benefic grade ${pos[1]}`].join(String.fromCharCode(10)), r);
        break;
      }
      const r = await gradeApply(pos[1], { noComposite: !!flags['no-composite'] });
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: ${r.look}; brightness ${r.before.luma} → ${r.after.luma}, saturation ${r.before.saturation} → ${r.after.saturation}, clipped ${r.before.clipped}% → ${r.after.clipped}%${r.after.skinHue != null ? `, skin hue ${r.before.skinHue}° → ${r.after.skinHue}°` : ''}`,
        ...r.warnings.map((w) => `  CHECK ${w}`), `Watch: ${r.composite || r.graded}`, `Resolve LUT: ${r.lut}`, `Report: ${r.report}`, `Approve in the Studio or: benefic approve ${pos[1]} color`].join(String.fromCharCode(10)), r);
      break;
    }
    case 'sound': {
      if (flags.roles) { const r = await soundRoles(); out(r.map((x) => `${x.role.padEnd(10)} ${String(x.count).padStart(3)}  ${x.about}`).join(String.fromCharCode(10)), r); break; }
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic sound <job> --suggest');
      if (flags.sheet) {   // M70: the readable cue sheet (sound/cue_sheet.md) and --sheet apply → sound/cues.json
        const CS = await import('../lib/cuesheet.mjs');
        if (pos[2] === 'apply') { const r = await CS.applySheet(pos[1]); out(`${r.cues} cue(s) from the sheet → sound/cues.json${r.kept ? ` (+ ${r.kept} of your own kept)` : ''}${r.unknown.length ? `; unknown sound names (not applied): ${r.unknown.join(', ')}` : ''}. Next: benefic sound ${pos[1]}`, r); break; }
        const r = await CS.writeSheet(pos[1]); out(`${r.rows} row(s) → ${r.file} (edit the Sound column, then benefic sound ${pos[1]} --sheet apply)`, r); break;
      }
      if (flags.suggest || flags.replan) {
        const r = await soundSuggest(pos[1], { replan: !!flags.replan });
        out([r.kept ? `Cues already planned (${r.cues}): ${r.file}  (--replan to redo the rule cues)` : `${r.cues} SFX cue(s) -> ${r.file}${r.reveal ? ` (reveal: ${r.reveal})` : ''}`, ...(r.dropped || []).map((d) => `  dropped: ${d}`),
          r.music ? `Music: ${r.music.file} (${r.music.bpm} BPM, confidence ${r.music.confidence})` : 'Music: none', r.settings ? `Settings: ${r.settings}` : '', `Next: benefic sound ${pos[1]}`].filter(Boolean).join(String.fromCharCode(10)), r);
        break;
      }
      const r = await soundBuild(pos[1], { noMux: !!flags['no-mux'] });
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: ${r.cues} SFX, master ${r.lufs} LUFS / ${r.truePeak} dBTP${r.music ? `, music ${r.music.bpm} BPM${r.music.duckDb != null ? `, ducks ${r.music.duckDb} dB` : ''}` : ''}`,
        ...r.checks.filter((c) => !c.ok).map((c) => `  FAIL ${c.name}: ${c.got}`), ...r.warnings.map((w) => `  CHECK ${w}`), r.mix ? `Watch: ${r.mix}` : '', `Report: ${r.report}`, r.pass ? `Approve in the Studio or: benefic approve ${pos[1]} sound` : ''].filter(Boolean).join(String.fromCharCode(10)), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'qa': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic qa <job>');
      const r = await qaRun(pos[1], { video: flags.video || null });
      out([`${r.pass ? 'PASS' : `FAIL (${r.fails})`}, ${r.checks} to look at${r.sync ? `; lip sync ${r.sync.lagMs >= 0 ? "+" : ""}${r.sync.lagMs} ms (${r.sync.agree}/${r.sync.of} windows agree)` : ''}`,
        ...r.issues.slice(0, 25).map((x) => `  ${x.sev === 'fail' ? 'FAIL' : 'CHECK'} ${x.id} ${x.t.toFixed(1)}s [${x.kind}] ${x.msg}`), `Sheets: ${r.sheets}`, `Report: ${r.report}`].join(String.fromCharCode(10)), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'clips': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic clips <job> --suggest');
      await (await import('../lib/engines.mjs')).needTool('clips', 'benefic clips');
      if (flags.suggest) {
        const r = await clipsSuggest(pos[1], { from: flags.from || 'auto' });
        out([`${r.sentences} sentences (from the ${r.from}), ${r.windows} windows`, `Read: ${r.candidates}`, `Score: ${r.clips} (rubric in .claude/skills/clips), then: benefic clips ${pos[1]}`].join(String.fromCharCode(10)), r);
      } else if (flags.make) {
        const r = await clipsMake(pos[1], String(flags.make).split(',').map((x) => x.trim()).filter(Boolean), { format: flags.format || '9:16', reframe: flags.reframe || 'face', force: !!flags.force });
        out([...r.made.map((m) => `${m.id} → ${m.job} (${m.sec.toFixed(0)} s, ${m.format}${m.reframe ? `, reframe ${m.reframe}` : ''})`), `Next: benefic cut <child> --dry, read cut-review.md, then benefic edit <child>`].join(String.fromCharCode(10)), r);
      } else {
        const r = await clipsBuild(pos[1]);
        out([`${r.pass ? 'PASS' : `FAIL (${r.errors.length})`}: ${r.clips.length} clip(s) ranked${r.dropped ? `, ${r.dropped} under 60` : ''}`, ...r.errors.map((e) => `  FAIL ${e}`),
          ...r.clips.map((c) => `  #${c.rank} ${c.id} ${c.score}  ${fmtTime(c.start)}-${fmtTime(c.end)} (${c.dur.toFixed(0)} s)  ${c.title}${c.warn.length ? `  [${c.warn.join('; ')}]` : ''}`), `Report: ${r.report}`].join(String.fromCharCode(10)), r);
        if (!r.pass) process.exitCode = 1;
      }
      break;
    }
    case 'bake': {
      if (!pos[1] || !flags.file || !flags.rule) throw new BeneficError('Missing job, --file or --rule', 'benefic bake <job> --note n3 --file presets/default/sound.json --rule "money sound only for revenue words"');
      const r = await bakeRule(pos[1], { note: flags.note || null, file: flags.file, rule: flags.rule });
      out([`Logged in ${r.log}: ${r.rule}`, r.diff ? r.diff : '(no change in the file since the last snapshot)'].join(String.fromCharCode(10)), r);
      break;
    }
    case 'export': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic export <job> [--preset shorts]');
      if (flags['resolve-check']) { const r = await installResolveCheck(pos[1]); out([`Installed in Resolve: ${r.script}`, 'In DaVinci Resolve: Workspace > Scripts > Benefic Check Import (it makes its own project, imports, renders).', `Then: benefic resolve-check ${pos[1]}`].join(String.fromCharCode(10)), r); break; }
      const r = await exportJob(pos[1], { preset: flags.preset || null, mp4: !flags['no-mp4'], resolve: !flags['no-resolve'], copyOriginals: !!flags['copy-originals'], captionsMov: !flags['no-captions-mov'], social: !flags['no-social'] });
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: ${r.file || '(no MP4)'}`, ...r.checks.map((c) => `  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.got}`), ...r.warnings.map((w) => `  CHECK ${w}`),
        r.resolve ? `Resolve: ${r.resolve.fcpxml}  (File > Import > Timeline; see README.txt there)` : '', `Report: ${r.report}`].filter(Boolean).join(String.fromCharCode(10)), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'resolve-check': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic resolve-check <job>');
      const r = await resolveCheck(pos[1]);
      out([`${r.pass ? 'PASS' : 'NEEDS A LOOK'}: the Resolve round trip`, ...r.checks.map((c) => `  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.got}`)].join(String.fromCharCode(10)), r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'edit': {
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic edit <job> [--go]');
      const job = pos[1];
      const setupKeys = ['preset', 'motus', 'engines', 'music', 'gates', 'exports', 'auto-approve', 'clean-cut', 'no-resolve', 'long-edit', 'mix', ...['audio', 'graphics', 'captions', 'color', 'sfx', 'music', 'review'].map((k) => `no-${k}`)];
      if (setupKeys.some((k) => flags[k] != null) || !(await import('node:fs')).existsSync(path.join(ROOT, 'projects', job, 'edit.json'))) await editSetup(job, flags);
      if (flags.done) { const r = await editDone(job, flags.done, flags.note || ''); out(`Marked ${r.id} done`, r); break; }
      const show = (st) => [`${job}: ${st.done}/${st.of} steps · style ${st.settings.preset || 'default'} · layers ${Object.entries(st.settings.layers).filter(([, v]) => v).map(([k]) => k).join(', ')} · gates ${st.settings.gates.join(', ') || 'none (auto-approve)'}`,
        ...st.steps.map((x) => `  ${x.done ? '✓' : x.id === st.next.id ? '→' : '·'} ${x.id.padEnd(15)} ${x.kind.padEnd(6)} ${x.text}`),
        '', st.next.kind === 'done' ? `✔ ${st.next.text}` : `NEXT (${st.next.kind}): ${st.next.text}${st.next.kind === 'run' ? `
  → benefic edit ${job} --go` : ''}${st.next.skill ? `
  skill: .claude/skills/${st.next.skill}` : ''}`].join(String.fromCharCode(10));
      if (flags.go) {
        const r = await editGo(job);
        out([r.ran.length ? `Ran: ${r.ran.map((x) => `${x.ok ? '' : '✖ '}${x.id} (${x.seconds} s)`).join(', ')}` : 'Nothing to run.', r.failed ? `STOPPED: ${r.failed.id} did not finish: ${r.failed.why}` : '', show(r.status)].filter(Boolean).join(String.fromCharCode(10)), r);
        if (r.failed) process.exitCode = 1;
        break;
      }
      const st = await editStatus(job); out(show(st), st);
      break;
    }
    case 'moves': {   // M22: footage moves (punch-in / push / drift), B-roll inserts, hook block: suggest into gfx.json, then build with the graphics
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic moves <job> --suggest [--replace]   then: benefic moves <job>');
      const M = await import('../lib/moves.mjs');
      if (flags.suggest) {
        const r = await M.movesSuggestJob(pos[1], { replace: !!flags.replace });
        const NLc = String.fromCharCode(10);
        out([`${r.suggested} move(s) suggested${r.kept && !flags.replace ? ` (kept your ${r.kept}; --replace to take the suggestions)` : ''} → ${r.file}`,
          ...r.moves.map((m) => `  ${m.kind.padEnd(5)} ${String(m.from).padStart(7)}-${String(m.to).padEnd(7)} ×${m.scale0 != null ? `${m.scale0}→` : ''}${m.scale}  ${m.why || ''}`),
          ...M.formatCamera(r.camera),
          r.hook ? `  hook: "${r.hook.lines.join(' / ')}" for ${r.hook.until} s (from clip.json)` : '',
          ...r.check.errors.map((e) => `FAIL [${e.check}] ${e.msg}`), ...r.check.warnings.map((w) => `CHECK [${w.check}] ${w.msg}`),
          `Then: benefic moves ${pos[1]}   (renders them with the graphics: conform/cut-gfx.mp4)`].filter(Boolean).join(NLc), r);
        break;
      }
      const r = await gfxBuild(pos[1], { only: flags.only ? String(flags.only).split(',') : null });
      out(`${r.pass ? 'PASS' : 'FAIL'}: moves + B-roll + hook rendered with the graphics (gfx-review.md)${r.errors.length ? String.fromCharCode(10) + r.errors.map((e) => `FAIL [${e.check}] ${e.msg}`).join(String.fromCharCode(10)) : ''}`, r);
      if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'batch': {   // M21: several videos at once: one `benefic edit <job> --go` per job, side by side (GPU / render locks keep them civil)
      const jobs = pos.slice(1).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean);
      if (!jobs.length) throw new BeneficError('Which jobs?', 'benefic batch <job> <job> ... [--go]   (without --go: status of each)');
      const { spawn } = await import('node:child_process');
      const NL = String.fromCharCode(10);
      const one = (job) => new Promise((resolve) => {
        const a = [path.join(ROOT, 'engine', 'bin', 'benefic.mjs'), 'edit', job, '--json', ...(flags.go ? ['--go'] : [])];
        const child = spawn(process.execPath, a, { cwd: ROOT, windowsHide: true, env: { ...process.env, BENEFIC_RENDER_HELD: '' } });
        let so = '', buf = '';
        child.stdout.on('data', (d) => { so += d; });
        child.stderr.on('data', (d) => { buf += d; let k; while ((k = buf.indexOf(NL)) >= 0) { const line = buf.slice(0, k).trimEnd(); buf = buf.slice(k + 1); if (line.trim()) process.stderr.write(`[${job}] ${line}${NL}`); } });
        child.on('close', (code) => { let r = null; try { r = JSON.parse(so); } catch {} resolve({ job, code, r }); });
      });
      const t0 = Date.now(), res = await Promise.all(jobs.map(one));
      const rows = res.map(({ job, code, r }) => { const st = r?.status || r; const n = st?.next; return { job, ok: code === 0, ran: (r?.ran || []).map((x) => x.id), stop: r?.stop || null, failed: r?.failed || null, next: n ? { id: n.id, kind: n.kind, text: n.text } : null, error: r?.error || null, done: st?.done, of: st?.of }; });
      out([`${jobs.length} job(s)${flags.go ? `, ${((Date.now() - t0) / 1000).toFixed(0)} s` : ''}:`, ...rows.map((x) => `  ${x.ok ? '✓' : '✖'} ${x.job.padEnd(18)} ${x.done ?? '?'}/${x.of ?? '?'}  ${x.error ? `ERROR ${x.error}` : x.failed ? `STOPPED at ${x.failed.id}: ${x.failed.why}` : x.next ? `NEXT (${x.next.kind}) ${x.next.id}` : ''}${x.ran.length ? `  · ran ${x.ran.join(', ')}` : ''}`)].join(String.fromCharCode(10)), { jobs: rows });
      if (rows.some((x) => !x.ok)) process.exitCode = 1;
      break;
    }
    case 'locks': {   // M21: who holds the GPU / render slots; --slots gpu=1,render=2 changes them
      const L = await import('../lib/lock.mjs');
      if (flags.slots) {
        const cur = (await readJSON(L.SETTINGS_FILE)) || {};
        cur.slots = { ...(cur.slots || {}) };
        for (const kv of String(flags.slots).split(',')) { const [k, v] = kv.split('='); if (!['gpu', 'render'].includes(k) || !(Number(v) >= 1 && Number(v) <= 8)) throw new BeneficError(`Bad slot setting "${kv}"`, 'benefic locks --slots gpu=1,render=2   (1-8 each)'); cur.slots[k] = Math.floor(Number(v)); }
        await writeJSON(L.SETTINGS_FILE, cur);
      }
      const held = L.lockStatus(), slots = { gpu: L.lockSlots('gpu'), render: L.lockSlots('render') };
      out([`slots: gpu ${slots.gpu} · render ${slots.render}   (benefic locks --slots gpu=1,render=2)`, ...(held.length ? held.map((x) => `  ${x.name}#${x.slot}  ${x.job || '?'}  ${x.what}  since ${String(x.since).slice(11, 19)}  pid ${x.pid}${x.stale ? '  (stale: its process is gone)' : ''}`) : ['  nothing held']) ].join(String.fromCharCode(10)), { slots, held });
      break;
    }
    case 'preset': {
      if (flags.check) { const r = await presetCheck(flags.check); out([`${r.pass ? 'PASS' : `FAIL (${r.errors.length})`}: preset ${r.name} (${r.chain.join(' → ')})`, ...r.errors.map((e) => `  FAIL ${e}`), ...r.warnings.map((w) => `  CHECK ${w}`)].join(String.fromCharCode(10)), r); if (!r.pass) process.exitCode = 1; break; }
      if (pos[1] && pos[2]) { const { parseMix } = await import('../lib/styles.mjs'); const r = await setPreset(pos[1], pos[2], flags.mix != null ? { mix: await parseMix(flags.mix, pos[2]) } : {}); out([`${pos[1]} now uses preset "${r.preset}" (was ${r.was})${Object.keys(r.mix).length ? ` + ${Object.entries(r.mix).map(([p, f]) => `${p} from ${f}`).join(', ')}` : ''}`, r.stale.length ? `Stale (re-run in order): ${r.stale.join(', ')}` : 'Nothing to redo', r.parked.length ? `Set aside (they held the old style's numbers): ${r.parked.join(', ')}` : ''].filter(Boolean).join(String.fromCharCode(10)), r); break; }
      const r = await listPresets();
      out(r.map((p) => `${p.name.padEnd(24)} ${p.status.padEnd(9)} ${p.format.padEnd(5)} ${p.source.padEnd(10)} ${p.label !== p.name ? p.label + ' · ' : ''}${p.about}`.trimEnd()).join(String.fromCharCode(10)), r);
      break;
    }
    case 'styles': {   // M28: the styles gallery catalog; a job's recommendation
      const S = await import('../lib/styles.mjs');
      if (pos[1] && flags.recommend) { const r = await S.recommendStyles(pos[1], flags.recommend, flags.why || ''); out(`Recommended for ${pos[1]}: ${r.picks.map((p) => `${p.style}${p.why ? ` (${p.why})` : ''}`).join(', ')}`, r); break; }
      if (pos[1]) {
        const r = flags.suggest || !(await import('node:fs')).existsSync(path.join(ROOT, 'projects', pos[1], 'suggest.json')) ? await S.suggestStyles(pos[1]) : await readJSON(path.join(ROOT, 'projects', pos[1], 'suggest.json'));
        out([`Recommended for ${pos[1]} (${r.by === 'claude' ? 'by Claude' : 'engine draft: keyword match'}${r.aspect ? `, ${r.aspect}` : ''}): ${r.picks.map((p) => `${p.style} (${p.why})`).join(' · ')}`, `Heard: "${r.heard}"`,
          r.by === 'claude' ? '' : `Claude: if you'd pick differently, benefic styles ${pos[1]} --recommend <a>,<b> --why "<reason a> | <reason b>" (the Studio shows it).`].filter(Boolean).join('\n'), r);
        break;
      }
      const c = await S.styleCatalog();
      out([...c.styles.map((s) => `${s.id.padEnd(22)} ${s.aspect.padEnd(5)} ${s.kind.padEnd(7)} ${s.from.padEnd(14)} ${s.sampleLoop ? '▶' : s.still ? '▫' : ' '} ${s.blurb.slice(0, 90)}`), '', '▶ = 8 s sample on your footage (benefic library makes them); the Studio Styles page (#/styles) shows them. Mix: benefic edit <job> --preset A --mix captions=B'].join('\n'), c);
      break;
    }
    case 'prep': {   // M28: the engine's head start while the user picks a style: intake + transcript + the style recommendation
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic prep <job>');
      const S = await import('../lib/styles.mjs');
      const fsm = await import('node:fs');
      const P = path.join(ROOT, 'projects', pos[1], 'project.json');
      const st = fsm.existsSync(P) ? JSON.parse(fsm.readFileSync(P, 'utf8')).stages || {} : {};
      const ok = (k) => ['done', 'approved'].includes(st[k]?.status);
      // intake + transcribe are cached per file, so running them again only picks up footage added since (never after the cut started)
      if (!ok('cut')) { await intake(pos[1], { proxies: true, sync: true, sheets: true, jobs: 2 }); await transcribeJob(pos[1], { yesSpend: !!flags['yes-spend'] }); }
      const r = await S.suggestStyles(pos[1]);
      out(`${pos[1]} is ready to style: ${r.picks.map((p) => p.style).join(' or ')} recommended. Pick in the Studio (#/new/${pos[1]}) or: benefic edit ${pos[1]} --preset <style>`, r);
      break;
    }
    case 'style': {
      if (!pos[1]) throw new BeneficError('Missing style name', 'benefic style <name> --from <url|file>   or   benefic style <name> --compare <job>');
      if (flags.compare) {
        const r = await styleCompare(pos[1], flags.compare, { video: flags.video || null });
        out([`${r.pass ? 'MATCHES' : 'DIFFERS'}: ${r.passed}/${r.of} measures within tolerance`, ...r.rows.map((x) => `  ${x.ok == null ? 'n/a ' : x.ok ? 'ok  ' : 'DIFF'} ${x.what}: edit ${x.edit ?? '-'} / reference ${x.reference ?? '-'}`), `Sheet: ${r.sheet}`, `Report: ${r.report}`].join(String.fromCharCode(10)), r);
        break;
      }
      const r = await styleSample(pos[1], { from: flags.from || [], section: flags.section || null, label: flags.label || null, transcript: !flags['no-transcript'], model: flags.fast ? 'large-v3-turbo' : flags.model || 'large-v3' });
      const M = r.measure;
      out([`Drafted preset "${r.name}" → ${r.dir}`, `  pacing: ${M.pacing.cutsPerMin} cuts/min, ${M.pacing.wpm ?? '-'} wpm`, `  captions: ${M.captions.found ? `y ${M.captions.y}, ~${M.captions.sizePx}px, ${M.captions.wordsPerCaption != null ? `~${M.captions.wordsPerCaption} words a phrase` : 'words a phrase unknown (no transcript)'}, outline ${M.captions.outline ?? 'unsure'}` : 'none found'}`,
        `  colour: luma ${M.colour.luma}, saturation ${M.colour.saturation}, warmth ${M.colour.warmth}`, `  sound: ${M.sound.lufs} LUFS, music ${M.sound.music == null ? 'unsure' : M.sound.music ? `~${M.sound.bedUnderDb} dB under` : 'no'}, SFX ${M.sound.sfxPerMin == null ? `unsure (${M.pacing.words ? `only ${M.sound.gapSeconds} s of pauses` : 'no transcript'})` : `${M.sound.sfxPerMin}/min`}`,
        ...(r.study ? [`  study of ${r.study.reels} reels: ${r.study.exceptions.length} exception(s); 3 things that make it different:`, ...r.study.distinct.map((d, i) => `    ${i + 1}. ${d.say}`), ...r.study.exceptions.slice(0, 8).map((e) => `    exception ${e.reel}: ${e.say}`), `  STYLE.md: study block + ${r.rules?.added?.length || 0} new standing rule(s)`] : []),
        `  check: ${r.check.pass ? 'PASS' : r.check.errors.join('; ')}`, `Sheets: ${r.sheets.map((x) => `${x.sheet}, ${x.hook}`).join('; ')}`, `Next: look at the sheets, run the analysts (presets/${r.name}/analysts/*.md), finish the preset, then: benefic preset <job> ${r.name}`].join(String.fromCharCode(10)), r);
      break;
    }
    case 'motus': {   // M20: motus style packs (engine/vendor/motus) driven from a Benefic job
      const M = await import('../lib/motus.mjs');
      const job = pos[1], sub = pos[2];
      if (!job || job === 'styles') {
        const s = await M.motusStyles();
        out(s.map((x) => `${x.id.padEnd(16)} ${x.name} ${x.version}${x.wide ? '  (frames a panel from a horizontal shot)' : ''}\n${' '.repeat(17)}${x.layouts} layouts, ${x.elements} elements; guide: ${path.relative(ROOT, x.guide)}`).join('\n'), s);
        break;
      }
      if (!sub || sub.startsWith('--')) {
        const r = await M.motusPrep(job, { style: flags.style, matte: !flags['no-matte'] && (await (await import('../lib/engines.mjs')).toolOn('matte')), force: !!flags.force });
        const words = await M.motusWords(job, r.style);
        out([`motus project ready: ${r.dir}`, `  style ${r.name} (${r.style}); ${r.frames} frames, ${r.duration} s at ${r.fps} fps; matte ${r.hasMatte ? 'yes' : 'no'}; wide view ${r.wide || 'no'}`,
          `  speaker: ${r.framing ? `eyes at ${r.framing.eyeX},${r.framing.eyeY}, face ${r.framing.faceW} px, head top ${r.framing.headTopY}` : 'no face found'}`, `  redone: ${r.steps.join(', ') || 'nothing (cached)'}`,
          ...r.notes.map((n) => `  NOTE ${n}`), `Next: read ${path.relative(ROOT, r.guide)}, write ${path.relative(ROOT, r.plan)} from ${path.relative(ROOT, words)}, then: benefic motus ${job} validate --style ${r.style}`].join('\n'), { ...r, wordsFile: words });
        break;
      }
      const stripStyle = (a) => { const o = []; for (let i = 0; i < a.length; i++) { if (a[i] === '--style') { i++; continue; } o.push(a[i]); } return o; };
      const style = await M.resolveStyle(job, flags.style);
      if (sub === 'deliver') { const r = await M.motusDeliver(job, style); out(`Delivered ${r.file}: ${r.width}x${r.height}, ${r.frames} frames, ${r.lufs} LUFS, ${r.truePeak} dBTP`, r); break; }
      // everything else goes to the vendored motus engine unchanged, on this job's motus project
      const raw = stripStyle(process.argv.slice(process.argv.indexOf(sub) + 1));
      const r = await M.motusCli([sub, M.motusDir(job, style), ...raw]);
      process.exitCode = r.code || 0;
      break;
    }
    case 'capture':
    case 'logo': {   // M20: motus page capture / brand mark into the job's motus assets
      const M = await import('../lib/motus.mjs');
      const job = pos[1], what = pos[2];
      if (!job || !what) throw new BeneficError(`Missing job or ${cmd === 'capture' ? 'URL' : 'brand'}`, cmd === 'capture' ? 'benefic capture <job> <url> --name page [--find "text"] [--width 1200] [--dark] [--full]' : 'benefic logo <job> <brand> [--domain site.com] [--mono]');
      const style = await M.resolveStyle(job, flags.style);
      const name = (flags.name && flags.name !== true ? flags.name : (cmd === 'logo' ? what : 'page')).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      const outF = cmd === 'capture' ? path.join(M.motusDir(job, style), 'assets', `${name}.png`) : path.join(M.motusDir(job, style), 'assets', 'logos', `${name}.png`);
      await ensureDir(path.dirname(outF));
      const raw = process.argv.slice(process.argv.indexOf(what) + 1);
      const keep = []; for (let i = 0; i < raw.length; i++) { if (raw[i] === '--name' || raw[i] === '--style') { i++; continue; } keep.push(raw[i]); }
      const r = await M.motusCli([cmd, what, '--out', outF, ...keep]);
      process.exitCode = r.code || 0;
      break;
    }
    case 'library': {   // the effects library: catalog + previews for the Studio's Effects page
      const r = await (await import('../lib/library.mjs')).libraryBuild({ force: !!flags.force, only: flags.only ? String(flags.only).split(',') : null, sheet: !flags['no-sheet'] });
      const NLl = String.fromCharCode(10);
      out([`Effects library: ${r.items} items (${r.rendered.length} rendered, ${r.reused} unchanged${r.failed.length ? `, ${r.failed.length} FAILED` : ''}) in ${r.seconds} s · previews ${(r.bytes / 1048576).toFixed(1)} MB`,
        `By source: ${Object.entries(r.counts.bySource).map(([k, v]) => `${k} ${v}`).join(', ')}`, `By type: ${Object.entries(r.counts.byType).map(([k, v]) => `${k} ${v}`).join(', ')}`,
        ...r.failed.map((f) => `  FAILED ${f.id}: ${f.error}`), `Catalog: ${r.file}`, r.sheets.length ? `Contact sheets (look at them): ${r.sheets.join(', ')}` : '', 'In the Studio: the Effects page (#/effects).'].filter(Boolean).join(NLl), r);
      if (r.failed.length) process.exitCode = 1;
      break;
    }
    case 'engines': {   // M20: which engines/tools Benefic uses
      const E = await import('../lib/engines.mjs');
      const changes = { use: flags.use, next: flags.next, default: flags.default, enable: flags.enable, disable: flags.disable, clear: flags.clear };
      if (Object.values(changes).some((v) => v != null)) await E.setEngines(changes);
      const r = await E.enginesStatus();
      out([`Default engines for a new reel: ${r.default.join(' + ')}`,
        r.queue.length ? `Queue: ${r.queue.map((q) => `${q.engines.join(' + ')} for the next ${q.left} reel${q.left === 1 ? '' : 's'}${q.used.length ? ` (used: ${q.used.join(', ')})` : ''}`).join('; ')}` : 'Queue: empty (new reels use the default)',
        'Tools:', ...r.tools.map((t) => `  ${t.on ? 'on ' : 'OFF'} ${t.tool.padEnd(12)} ${t.what}`),
        `Engines: ${r.engines.join(', ')}`,
        'Change: --use <engine[,engine]> --next N | --default <engines> | --enable/--disable <tool[,tool]> | --clear (empties the queue)'].join(String.fromCharCode(10)), r);
      break;
    }
    case 'brand': {   // M25: the creator profile interview, fonts on this PC, colours + logo from a website
      const B = await import('../lib/brand.mjs');
      const kit = flags.kit && flags.kit !== true ? flags.kit : null, sub = pos[1];
      if (sub === 'answer' || sub === 'skip') {
        if (!pos[2]) throw new BeneficError('Which question?', `benefic brand answer <id> <value> [--kit <id>] · ids: ${B.QUESTIONS.map((q) => q.id).join(', ')}`);
        const r = await B.answer(pos[2], sub === 'skip' ? null : (pos.slice(3).join(' ') || null), { kit });
        out([`saved ${r.id}: ${r.value == null ? '(skipped)' : typeof r.value === 'object' ? JSON.stringify(r.value) : r.value}`, r.next ? `NEXT QUESTION (${r.next.id}): ${r.next.q}${r.next.def ? ` [default: ${r.next.def}]` : ''}${r.next.suggest ? ` [from the site: ${r.next.suggest.map((s) => s.file || s).join(', ')}]` : ''}` : 'All questions answered: show the user the Brand page (#/brand).'].join('\n'), r);
        break;
      }
      if (sub === 'fonts') {
        const f = await B.diskFonts(), q = (pos[2] || '').toLowerCase(), list = f.filter((x) => !q || x.family.toLowerCase().includes(q));
        out([`${list.length} font famil${list.length === 1 ? 'y' : 'ies'} on this PC${q ? ` matching "${q}"` : ''}:`, ...list.slice(0, 60).map((x) => `  ${x.family}  (${x.faces.map((y) => y.style).slice(0, 6).join(', ')})`), list.length > 60 ? `  … ${list.length - 60} more (benefic brand fonts <part of a name>)` : ''].filter(Boolean).join('\n'), { fonts: list });
        break;
      }
      if (sub === 'site') {
        if (!pos[2]) throw new BeneficError('Missing URL', 'benefic brand site https://example.com [--kit <id>]');
        const r = await B.answer('website', pos[2], { kit }); const rep = await B.brandReport({ kit });
        out(rep.text, { ...r, report: rep });
        break;
      }
      const r = await B.brandReport({ kit });
      out(r.text, r);
      break;
    }
    case 'kit': {   // M25: client brand kits, applied to one job only
      const B = await import('../lib/brand.mjs');
      const sub = pos[1];
      if (!sub) { const ks = await B.listKits(); out(ks.length ? ['Client kits:', ...ks.map((k) => `  ${k.id.padEnd(18)} ${k.name}${k.accent ? ` · ${k.accent}` : ''}${k.site ? ` · ${k.site}` : ''}`), 'Use on one job: benefic kit use <job> <id> · back to yours: benefic kit use <job> none'].join('\n') : 'No client kits yet: benefic kit new <id> --name "Client" [--site https://…]', { kits: ks }); break; }
      if (sub === 'new') {
        if (!pos[2]) throw new BeneficError('Missing kit id', 'benefic kit new <id> --name "Client" [--site https://…]');
        const k = await B.newKit(pos[2], { name: flags.name && flags.name !== true ? flags.name : null, site: flags.site && flags.site !== true ? flags.site : null });
        const rep = await B.brandReport({ kit: k.id }); out(rep.text, { kit: k, report: rep });
        break;
      }
      if (sub === 'use') {
        if (!pos[2] || !pos[3]) throw new BeneficError('Missing job or kit', 'benefic kit use <job> <kit id | none>');
        const r = await B.setJobKit(pos[2], pos[3] === 'none' ? null : pos[3]);
        out([`${r.job}: ${r.kit ? `client kit "${r.kit}"` : 'your own brand'} (was ${r.was || 'your own brand'})`, r.stale.length ? `Stale (re-run in order): ${r.stale.join(', ')}` : r.restored?.length ? `Back as they were: ${r.restored.join(', ')}` : 'Nothing to redo'].join('\n'), r);
        break;
      }
      const rep = await B.brandReport({ kit: sub }); out(rep.text, rep);
      break;
    }
    case 'broll': {   // M25: the personal B-roll library
      const L = await import('../lib/broll.mjs');
      const sub = pos[1];
      if (sub === 'index') {
        const r = await L.indexLibrary({ dirs: flags.dir && flags.dir !== true ? [flags.dir] : null });
        out([`Library: ${r.clips} clip(s) · ${r.indexed} new/changed · ${r.unchanged} unchanged${r.missing ? ` · ${r.missing} gone` : ''}`, ...r.failed.map((f) => `  WARN ${f}`),
          r.batches.length ? `${r.undescribed} clip(s) to describe: one Sonnet subagent per batch, all in one message (${r.batches.join(', ')}), then benefic broll describe --apply` : 'Every clip is described.'].join('\n'), r);
        break;
      }
      if (sub === 'describe') { const r = await L.applyDescriptions(); out([`Described ${r.described} clip(s); ${r.undescribed} still to do`, ...r.problems.map((p) => `  WARN ${p}`), r.batches.length ? `Batches left: ${r.batches.join(', ')}` : ''].filter(Boolean).join('\n'), r); break; }
      if (sub === 'search') {
        const q = pos.slice(2).join(' '); if (!q) throw new BeneficError('Search for what?', 'benefic broll search "the line or what it shows" [--job <job>] [--n 5]');
        const r = await L.searchLibrary(q, { n: Number(flags.n) || 5, job: flags.job && flags.job !== true ? flags.job : null, kind: flags.kind && flags.kind !== true ? flags.kind : null });
        out(L.formatSearch(r), r);
        break;
      }
      if (sub === 'use') {
        if (!pos[2] || !pos[3] || !pos[4]) throw new BeneficError('Missing job, beat or clip', 'benefic broll use <job> <beat> <lib id>');
        const r = await L.useClip(pos[2], pos[3], pos[4]);
        out(`${r.beat} now shows your clip ${r.name} (${r.asset}). Re-run the plan stage (benefic plan ${r.job}) so the beat map and stills pick it up.`, r);
        break;
      }
      const idx = await L.readIndex();
      out([`Your B-roll library: ${idx.clips.filter((c) => !c.missing).length} clip(s), ${idx.clips.filter((c) => !c.missing && !c.desc).length} not described${idx.at ? `, indexed ${idx.at.slice(0, 16).replace('T', ' ')}` : ''}`, `Folders: ${(await L.libraryDirs()).join(' ; ') || '(none set: benefic brand answer brollDirs "<folder>")'}`, 'benefic broll index · broll search "<line>" · broll use <job> <beat> <id>'].join('\n'), idx);
      break;
    }
    case 'safezone': {   // M42: Instagram's UI zones in red on the video + captions/graphics that sit in them
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic safezone <job> [--file exports/x.mp4] [--platform instagram|tiktok|shorts]');
      const SZ = await import('../lib/safezone.mjs');
      const r = await SZ.zoneSheet(pos[1], { file: flags.file && flags.file !== true ? flags.file : null, platform: flags.platform && flags.platform !== true ? flags.platform : 'instagram' });
      out(SZ.formatZones(r, pos[1]), r); if (r.issues?.length) process.exitCode = 1;
      break;
    }
    case 'breakdown': {   // M44: rea-video shot-by-shot breakdowns (engine/lib/breakdown.mjs)
      if (!pos[1]) throw new BeneficError('Missing video', 'benefic breakdown <video|url|folder> [--job <job>] [--style <name>] [--force] [--vlm --yes-spend]');
      const BD = await import('../lib/breakdown.mjs'), NLb = String.fromCharCode(10);
      const o = { job: flags.job && flags.job !== true ? flags.job : null, vlm: !!flags.vlm, yesSpend: !!flags['yes-spend'], force: !!flags.force, cookies: flags.cookies && flags.cookies !== true ? flags.cookies : null };
      const isDir = fs.existsSync(pos[1]) && fs.statSync(pos[1]).isDirectory();
      if (isDir || (flags.style && flags.style !== true)) {
        if (!flags.style || flags.style === true) throw new BeneficError('A folder needs --style <name>', 'benefic breakdown <folder> --style <name> (or give one video)');
        const r = await BD.breakdownStudy(pos[1], flags.style, { ...o, max: flags.max ? Number(flags.max) : 12 });
        out([`${r.reels.length} reels broken down: ${r.reels.map((x) => `${x.name} (${x.shots} shots)`).join(', ')}`, `rea block → ${path.relative(ROOT, r.md)}${r.inPreset ? '' : ` (no preset "${r.style}" yet: run benefic style ${r.style} --from <folder> first to put it in STYLE.md)`}`, ...r.study.rules.map((x) => `  ${x}`), 'NEEDS A LOOK: check the rules against the storyboards before the user confirms them.'].join(NLb), r);
        break;
      }
      const r = await BD.breakdownOne(pos[1], o);
      out([`${r.shots} shots (${r.list.cutsPerMin} cuts/min)${r.cached ? ', cached' : ''} → ${path.relative(ROOT, r.dir)}`, `  ${path.relative(ROOT, r.shotlist)} · VIDEO.md · report.html · storyboard.jpg`, ...(r.linked ? [`  linked: ${path.relative(ROOT, r.linked)}`] : []), (() => { const S = BD.reaStudy([{ name: r.id, list: r.list, map: r.map }]); return `  look (per shot): light ${S.light[0]?.k || '-'}; mostly ${S.shotSizes[0]?.k || '-'}; camera ${S.camera[0]?.k || '-'}`; })(), `  sound: music ${r.map.music.present ? 'yes' : 'no'}${r.map.music.bpm ? ` ${r.map.music.bpm} BPM` : ''}, ${r.map.sfx.length} SFX candidates; captions ${r.map.captions.srt || 'none'}`].join(NLb), r);
      break;
    }
    case 'glossary': {   // M41: names spelled right: terms, mishearings in the words, caption spelling
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic glossary <job> [--add "Term = misheard, misheard"] [--fix]');
      const G = await import('../lib/glossary.mjs');
      const r = await G.glossaryJob(pos[1], { fix: !!flags.fix, add: flags.add && flags.add !== true ? flags.add : null });
      out(G.formatGlossary(r, !!flags.fix), r); if (r.captions.some((c) => c.sev === 'fail')) process.exitCode = 1;
      break;
    }
    case 'trial': {   // M40: trial reels: one approved cut → 3 versions in 3 styles
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic trial <job> --styles a,b,c | benefic trial <job>');
      const T = await import('../lib/trial.mjs');
      if (flags.styles && flags.styles !== true) { const r = await T.makeTrial(pos[1], flags.styles, { force: !!flags.force }); out([`${r.job}: 3 trial versions made`, ...r.versions.map((v) => `  t${v.k} ${v.job}: ${v.style}`), ...r.warnings.map((w) => `CHECK ${w}`), 'Next: benefic edit <version> --go for each (they start at the beat map).'].join('\n'), r); break; }
      const r = await T.trialStatus(pos[1]); out(T.formatTrial(r), r); if (r.exported === 3 && !r.pass) process.exitCode = 1;
      break;
    }
    case 'assets': {   // M25: the asset hunt ladder for B-roll beats (own → Openverse → Wikimedia → Pexels if on)
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic assets <job> [--beat B05] [--query "words"] [--archive] | --archive-frames "B05=a@83.2,b@140" | --pick B05-2 | --drop B05-2 | --credits');
      const A = await import('../lib/assets.mjs');
      if (flags.pick && flags.pick !== true) { const r = await A.pickOption(pos[1], flags.pick); out(`${r.beat} ← ${r.asset} (${r.source}). Re-run the plan stage (benefic plan ${pos[1]}) so the beat map and stills pick it up.`, r); break; }
      if (flags.drop && flags.drop !== true) { const r = await A.dropOption(pos[1], flags.drop); out(`Dropped ${r.dropped}; ${r.left} option(s) left (benefic assets ${pos[1]} --beat ${r.dropped.replace(/-\d+$/, '')} hunts again)`, r); break; }
      if (flags['archive-frames'] && flags['archive-frames'] !== true) { const r = await A.archiveFrames(pos[1], flags['archive-frames']); out([`${r.beat}: ${r.options.length} option(s)`, ...r.options.map((o) => `  ${o.id}  ${o.tier.padEnd(7)} ${o.title}`), `NEEDS A LOOK: ${r.sheets.join(', ')}; then --pick ${r.beat}-N`].join('\n'), r); break; }
      if (flags.credits) { const c = await A.credits(pos[1]); out(c.length ? ['Credits (put in the description where the licence asks for it):', ...c].join('\n') : 'No outside pictures are used.', { credits: c }); break; }
      const r = await A.huntAssets(pos[1], { beat: flags.beat && flags.beat !== true ? flags.beat : null, query: flags.query && flags.query !== true ? flags.query : null, n: Number(flags.n) || 3, archive: !!flags.archive });
      out(A.formatHunt(r), r);
      break;
    }
    case 'head': {   // M30: head metrics over the whole cut (chin line, head top, width, track)
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic head <job>');
      const Hd = await import('../lib/head.mjs');
      const r = await Hd.headMetrics(pos[1], { force: !!flags.force });
      out(Hd.formatHead(r), r);
      break;
    }
    case 'matte': {   // M30 piece 4: the whole-reel matte (+ head top) / a still picture cut out
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic matte <job> [--force]   or   benefic matte <job> --still <file> [--name n]');
      const Mt = await import('../lib/matte.mjs');
      if (flags.still) { const r = await Mt.cutoutStill(pos[1], String(flags.still), { name: flags.name || null }); out(Mt.formatCutout(r), r); break; }
      const r = await Mt.reelMatte(pos[1], { force: !!flags.force });
      out(Mt.formatReelMatte(r), r);
      break;
    }
    case 'look': {   // M31: the seeded look per video (engine/lib/looks.mjs)
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic look <job> [--repick] [--lock-last] [--look k=v,k=v] [--show-history]');
      const Lk = await import('../lib/looks.mjs');
      const { projectDir: pd } = await import('../lib/project.mjs');
      const pDir = pd(pos[1]);
      const r = await Lk.lookFor(pDir, { repick: !!flags.repick, lockLast: !!flags['lock-last'], force: flags.look && flags.look !== true ? Lk.parseForce(flags.look) : {} });
      const hist = flags['show-history'] && r ? await Lk.readHistory(Lk.historyFile(r.style)) : null;
      out(Lk.formatLook(r, hist), { look: r, history: hist });
      break;
    }
    case 'sort': {   // M33: dropped footage + mic files → matched to the RUBRIC scripts → one job per script
      const S = await import('../lib/sort.mjs');
      if (flags.new) {
        const r = await S.sortNew({ all: !!flags.all, name: flags.name, model: flags.model || 'large-v3-turbo' });
        out([`Session: ${r.session}`, ...r.found.map((f) => `  ✔ ${f.title} (${f.script}): ${Math.round(f.coverage * 100)} % of the script, hook ${f.hookUsed || 'not found'}${f.flags.length ? `\n      CHECK ${f.flags.join('\n      CHECK ')}` : ''}`),
          r.unmatched ? `  ${r.unmatched} stretch(es) of talk matched no script` : '', ...r.missing.map((m) => `  ✖ not found: ${m.title} (${m.script})`),
          ...(r.skipped || []).map((s) => `  skipped: ${s}`), `Report: ${r.report}`, `Review in the Studio: #/review/${r.session} (Sort tab), then: benefic sort ${r.session} --apply`].filter(Boolean).join('\n'), r);
        break;
      }
      if (!pos[1]) {
        const r = await S.sortStatus();
        out([`Drop folder: ${r.drop}`, ...(r.files.length ? r.files.map((f) => `  ${f.sorted ? '·' : '+'} ${f.file}${f.sorted ? ` (sorted in ${f.sorted.session})` : ''}`) : ['  (empty)']),
          `Sessions: ${r.sessions.length ? '' : 'none'}`, ...r.sessions.map((s) => `  ${s.session}: ${s.found} script(s)${s.applied ? `, applied ${s.applied.slice(0, 16).replace('T', ' ')}` : ', not applied'}`),
          r.files.some((f) => !f.sorted) ? 'Next: benefic sort --new' : ''].filter(Boolean).join('\n'), r);
        break;
      }
      if (flags.tidy || pos[1] === 'tidy') {   // move sorted files out of inbox/_drop into inbox/_sorted/<job|session>
        const r = await S.sortTidy({ only: pos[1] && pos[1] !== 'tidy' ? pos[1] : null, dryRun: !!flags['dry-run'] });
        out([`${r.dryRun ? 'Would move' : 'Moved'} ${r.moves.length} file(s) out of _drop:`, ...r.moves.map((m) => `  ${m.from} → ${m.to}`), ...r.left.map((s) => `  left: ${s}`)].join('\n'), r);
        break;
      }
      if (flags.apply) {
        const r = await S.sortApply(pos[1], { only: flags.only, prep: !!flags.prep, noMark: !!flags['no-mark'], keepDrop: !!flags['keep-drop'] });
        out([...r.jobs.map((j) => `  ${j.script} → inbox\\${j.job} (${j.files.length} file(s) + script.txt)`),
          ...(r.tidy ? [`Moved ${r.tidy.moves.length} file(s) out of _drop → inbox\\_sorted`, ...r.tidy.left.map((s) => `  left in _drop: ${s}`)] : []),
          r.marked.via === 'skipped' ? 'RUBRIC Scripts not changed (--no-mark)' : `Marked Recorded in RUBRIC Scripts (${r.marked.via === 'app' ? 'through the app' : 'state.json'}): ${r.marked.ids.join(', ')}`,
          `Next: benefic edit <job> for each${flags.prep ? ' (prep started in the background)' : ''}`].join('\n'), r);
        break;
      }
      const r = await S.sortMatch(pos[1]);
      out([...r.found.map((f) => `  ✔ ${f.title} (${f.script}): ${Math.round(f.coverage * 100)} %${f.flags.length ? ` · CHECK ${f.flags.join(' · ')}` : ''}`), ...r.missing.map((m) => `  ✖ not found: ${m.title}`), `Report: ${r.report}`].join('\n'), r);
      break;
    }
    case 'help': {   // M27
      const { help } = await import('../lib/help.mjs');
      out(help(HELP, pos[1]), { help: help(HELP, pos[1]) });
      break;
    }
    case 'brief': {   // M27
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic brief <job>');
      const { brief } = await import('../lib/brief.mjs');
      const r = await brief(pos[1], { short: !!flags.short });
      out(r.text, r);
      break;
    }
    case 'edits': {   // M29
      if (!pos[1]) throw new BeneficError('Missing job name', 'benefic edits <job> [--apply] [--check]');
      const { editsCli } = await import('../lib/edits.mjs');
      const argv = process.argv.slice(2);
      const r = await editsCli(pos[1], { apply: argv.includes('--apply'), check: argv.includes('--check') });
      out(r.text, r);
      break;
    }
    case 'services': {   // M27
      const { serviceStatus, setService } = await import('../lib/services.mjs');
      if (flags.on || flags.off) await setService(flags.on || flags.off, !!flags.on);
      const rows = await serviceStatus();
      out([...rows.map((x) => `${x.on ? (x.key ? '●' : '◐') : '○'} ${x.id.padEnd(11)} ${x.state.padEnd(14)} ${x.label}: ${x.gives}${x.paid ? ` (about $${x.usdPerHour}/h)` : ' (free tier)'}; off = ${x.local}${x.on && !x.key ? `\n    set ${x.env} yourself: setx ${x.env} <key> in your own terminal, then restart Claude Code (${x.keyTip}); never paste a key in the chat` : ''}`),
        '', 'Local is the default. benefic services --on <id> / --off <id>; the Studio Settings page does the same.'].join('\n'), { services: rows });
      break;
    }
    case 'frames': {   // M27
      if (!pos[1]) throw new BeneficError('Missing video or job', 'benefic frames <video|job> [--section 1:02-1:10]');
      const { frames } = await import('../lib/frames.mjs');
      const r = await frames(pos[1], { section: flags.section, max: flags.max ? Number(flags.max) : 100, tile: flags.tile ? Number(flags.tile) : 320 });
      out(`${r.frames} frames at ${r.fps} fps from ${r.from.toFixed(1)}-${r.to.toFixed(1)} s → ${r.sheets.length} sheet(s):\n${r.sheets.map((s) => '  ' + s).join('\n')}`, r);
      break;
    }
    case 'motion': {   // M47: the motion meter (engine/lib/motion.mjs); M49 --track: ease fit of one moving element
      if (!pos[1]) throw new BeneficError('Missing video, job or folder', 'benefic motion <video|job|folder> [--range a-b] [--crop x,y,w,h] [--out <dir>] [--beat B03]');
      const M = await import('../lib/motion.mjs'), NLm = String.fromCharCode(10), outDir = flags.out && flags.out !== true ? path.resolve(flags.out) : null;
      const range = M.parseRange(flags.range), crop = flags.crop && flags.crop !== true ? flags.crop : null;
      if (flags.track) {
        const r = await M.trackFit(pos[1], { range, crop: crop || (flags.track !== true ? flags.track : null), outDir, axis: flags.axis && flags.axis !== true ? flags.axis : null });
        out(M.formatTrack(r), r); break;
      }
      const isDir = fs.existsSync(pos[1]) && fs.statSync(pos[1]).isDirectory();
      if (isDir) { const r = await M.motionFolder(pos[1], { outDir, range, crop }); out([`${r.rows.length} videos → ${r.outDir}`, r.md].join(NLm), { outDir: r.outDir, rows: r.rows.map((x) => ({ file: x.file, json: x.json, strip: x.strip, summary: x.summary })) }); break; }
      if (fs.existsSync(pos[1])) { const r = await M.motionVideo(pos[1], { range, crop, outDir }); out(M.formatMotion(r), r); break; }
      const r = await M.motionJob(pos[1], { outDir, crop, beats: flags.beat && flags.beat !== true ? String(flags.beat).split(',') : null });
      out([`${r.job}: ${r.beats.length} graphic beats of ${path.relative(ROOT, r.video)} (graphics field)`, ...r.beats.map((b) => `${b.beat} ${M.formatMotion(b)}`)].join(NLm), { job: r.job, beats: r.beats.map((b) => ({ beat: b.beat, json: b.json, strip: b.strip, summary: b.summary })) });
      break;
    }
    case 'blog': {   // M54-M57 + M60 local: RUBRIC scripts / finished reels -> blog posts on remoraassociates.com (engine/lib/blog.mjs)
      const BL = await import('../lib/blog.mjs'), NLb = String.fromCharCode(10);
      if (flags.list || !pos[1]) { const L = await BL.list(); out(L.length ? L.map((m) => `${m.slug.padEnd(44)} ${String(m.state).padEnd(9)} ${m.check ? (m.check.ok ? 'checks ok' : `${m.check.fails} FAIL`) : 'no draft '}  ${m.words ? m.words + ' w' : ''}${m.openNotes ? `  ${m.openNotes} open note(s)` : ''}${m.pr ? `  ${m.pr}` : ''}`).join(NLb) : 'No blog posts yet: benefic blog <script-id> --prep', L); break; }
      if (flags.prep) { const r = await BL.prep(pos[1], { force: !!flags.force }); out(`blog/${r.slug}/source.md written (${r.transcript ? (r.exported ? 'from the exported reel' : 'from the cut, not exported') : 'script only'}; ${r.pictures} picture(s)). Next: write blog/${r.slug}/post.md (skill .claude/skills/blog), then benefic blog ${r.slug} --build`, r); break; }
      const slug = await BL.resolveSlug(pos[1]); if (!slug) throw new BeneficError(`No blog post for "${pos[1]}"`, `benefic blog ${pos[1]} --prep`);
      if (flags.check) { const c = await BL.checkPost(slug); out([`${slug}: ${c.ok ? 'PASS' : 'FAIL'} (${c.words} words)`, ...c.results.map((r) => `  ${r.level.padEnd(4)} [${r.id}] ${r.msg}`)].join(NLb), { ok: c.ok, words: c.words, results: c.results }); if (!c.ok) process.exitCode = 1; break; }
      if (flags.build) { const r = await BL.build(slug), c = r.check; out([`blog/${slug}/post.json + preview.html + check.md: ${c.ok ? 'PASS' : 'FAIL'} (${c.words} words)`, ...c.results.map((x) => `  ${x.level.padEnd(4)} [${x.id}] ${x.msg}`)].join(NLb), { ok: c.ok, words: c.words, results: c.results }); if (!c.ok) process.exitCode = 1; break; }
      if (flags.video) { const r = await BL.video(slug); out(`  video/reel.mp4  ${r.mb} MB (crf ${r.crf}) · poster ${r.posterKb} KB`, r); break; }
      if (flags.images) { const r = await BL.images(slug); out(r.made.map((m) => `  images/${m.f}  ${m.kb} KB`).join(NLb), r); break; }
      if (flags.notes) { const n = await BL.loadNotes(slug); const o = n.notes.filter((x) => !x.done); out(o.length ? o.map((x) => `#${x.id}${x.block ? ` [block ${x.block}${x.quote ? `: "${x.quote}"` : ''}]` : ''} ${x.text}`).join(NLb) : `${slug}: no open notes`, o); break; }
      if (flags.done) { const x = await BL.doneNote(slug, flags.done, typeof flags.note === 'string' ? flags.note : ''); out(`note #${x.id} done`, x); break; }
      if (flags.approve) { const m = await BL.setState(slug, 'approved'); out(`${slug} approved`, m); break; }
      if (flags.pr) { const more = []; for (const x of pos.slice(2)) { const sx = await BL.resolveSlug(x); if (!sx) throw new BeneficError(`No blog post for "${x}"`, `benefic blog ${x} --prep`); more.push(sx); } const r = await BL.openPr([slug, ...more], { dry: !!flags.dry, check: !flags['no-check'] }); out(r.dry ? `branch ${r.branch} committed locally (${r.tests}); not pushed (--dry)` : `Draft PR: ${r.pr} (${r.tests}). Merging it publishes the post.`, r); break; }
      throw new BeneficError('What should blog do?', 'benefic help blog');
    }
    case 'boards': {   // M64-M67 style boards (engine/lib/boards.mjs)
      if (!pos[1]) throw new BeneficError('Missing style', 'benefic boards <style> --stills | --library | --figma | --pull');
      const BD = await import('../lib/boards.mjs');
      if (flags.stills) { const r = await BD.sceneStills(pos[1], { force: !!flags.force, only: flags.only && flags.only !== true ? String(flags.only).split(',') : null }); out(BD.formatStills(r), r); break; }
      if (flags.library) { const r = await BD.sceneLibrary(pos[1], { force: !!flags.force }); out(`${r.style}: ${r.made.length} scene folders → presets/${r.style}/scenes/ (INDEX.md)${r.gaps.length ? `; not buildable yet: ${r.gaps.join(', ')}` : ''}`, r); break; }
      if (flags.pace) { const r = await BD.paceFromReferences(pos[1]); const P = r.pace; out([`${r.style}: speaker-alone share band ${Math.round(P.arollShare[0] * 100)}-${Math.round(P.arollShare[1] * 100)} % (median ${Math.round(P.medians.arollShare * 100)} %), motion ${P.eventsPerMin[0]}-${P.eventsPerMin[1]} events/min (median ${P.medians.eventsPerMin}) → presets/${r.style}/audit.json pace`, ...P.reels.map((x) => `  ${x.ref}: ${Math.round(x.arollShare * 100)} % speaker alone, ${x.eventsPerMin} events/min`)].join(String.fromCharCode(10)), r); break; }
      if (flags.pull) { const r = await BD.pullBoard(pos[1], { from: [flags.from].flat().find((x) => typeof x === 'string') || null, apply: !!flags.apply }); out(BD.formatPull(r), r); break; }
      throw new BeneficError('What should boards do?', 'benefic help boards');
    }
    case 'replica': {   // M50: replica check of one beat against a reference clip (engine/lib/replica.mjs)
      if (!pos[1]) throw new BeneficError('Missing reference video', 'benefic replica <ref.mp4> --range a-b [--crop x,y,w,h] --job <job> --beat <id> [--limit 80] [--reset]');
      const RP = await import('../lib/replica.mjs'), M = await import('../lib/motion.mjs');
      const r = await RP.replica(pos[1], { range: M.parseRange(flags.range), crop: flags.crop && flags.crop !== true ? flags.crop : null, job: flags.job, beat: flags.beat, limitMs: flags.limit ? Number(flags.limit) : 80, maxRounds: flags.rounds ? Number(flags.rounds) : 5, reset: !!flags.reset,
        mask: flags.mask && flags.mask !== true ? flags.mask : null, media: flags.media === 'keep' ? 'keep' : 'auto', judgeOffset: !flags['offset-free'], offsetLimitMs: flags['offset-limit'] ? Number(flags['offset-limit']) : 80 });
      out(RP.formatReplica(r), r); if (!r.pass) process.exitCode = 1;
      break;
    }
    case 'approve': {
      if (!pos[1] || !pos[2]) throw new BeneficError('Missing job or stage', 'benefic approve <job> <stage>');
      const r = await approveStage(pos[1], pos[2]);
      out(`${pos[2]} approved for ${pos[1]}`, r);
      break;
    }
    default: {   // M27: the one-line index (benefic help <command> for one in full)
      const { help } = await import('../lib/help.mjs');
      out(help(HELP), { help: HELP });
    }
  }
}

main().catch((e) => {
  const err = { error: e.message, fix: e instanceof BeneficError ? e.fix : 'Unexpected error; see the stack trace with --debug.' };
  process.stdout.write(JSON.stringify(err, null, 2) + '\n');
  if (process.argv.includes('--debug')) console.error(e.stack);
  process.exitCode = 1;
});
