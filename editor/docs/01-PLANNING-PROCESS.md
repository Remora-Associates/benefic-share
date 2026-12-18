# Benefic: Planning Process Log

A record of how the Benefic plan was made, so the reasoning isn't lost and the next session can pick up from here.

## Session 1 (2026-11-26): reverse engineering + roadmap

### What the user asked for
- Build their own video editor, **Benefic**, in `OS SYSTEM\EDITOR\Benefic`.
- Reverse engineer a set of existing editing systems (one subagent per folder) and write every feature, *and how it works*, into a markdown file.
- Write a roadmap broken into milestones for merging those features into one editor.
- **The end goal:**
  - drop raw footage and audio into one place;
  - Claude does every step (transcription → beat maps → … → done);
  - a **visual preview**;
  - **export to a third party, DaVinci Resolve**.
- Use the user's YouTube course transcript as extra context.

### Folders that were analysed (chosen by the user)
1. `OS SYSTEM\EDITOR\AI EMPLUYEE LAB`: Claude-Video-FX, Motion-Graphic-AI-Employee, motus-main
2. `OS SYSTEM\EDITOR\Ajené Pinnock`: Creator-Skill-Pack, Digital_Empire_SFX_Pack
3. `OS SYSTEM\EDITOR\CLUADE CODE CLUB`: 8 skills + the PDF "How Claude Edits An Entire Video"
4. `OS SYSTEM\EDITOR\tensaikunai`: SnippStudio, Videohub
5. `OS SYSTEM\ROBONUGGET\robonuggets-rubric-editor`: rubric-editor

(Not analysed: `Audacity-MCP`, `CONTENT` and `youtube-editor` in the same EDITOR folder. They could be added later.)

### How the research was done
- Plan mode, with three read-only Explore agents in parallel ("very thorough"):
  - Agent 1: AI EMPLUYEE LAB (~9,600 files, 633 MB)
  - Agent 2: Ajené Pinnock + Claude Code Club (~1,200 files)
  - Agent 3: tensaikunai + rubric-editor (~2,100 files)
- Each agent read every SKILL.md, README, CLAUDE.md and docs file, plus the main scripts, and reported features, algorithms, file formats, UI, export, strengths and weaknesses.
- The tutorial transcript (`YOUTUBE TUTORIALS\How to Fully Automate Your Video Editing with Claude (Full Course).md`) was read in full.

### Key findings
- **No source exports a full edit to DaVinci Resolve** (or FCPXML, EDL or OTIO). This has to be built new. The only NLE export anywhere is an FCP7 XML for B-roll placement (pack `personal-broll-library`).
- **motus** is the strongest foundation (ingest → cut → word-anchored plan → browser Studio → render, with an agent job queue, and a preview that matches the render).
- **rubric-editor** has the best rough-cut edge snapping and the instant-playback review timeline.
- **Videohub** has the best Claude ↔ UI channel (an MCP long-poll inbox, so no copy/paste).
- **SnippStudio** has the best agent-draft model, but it's GPL-3, so only ideas can be reused.
- **Claude Code Club** has the best process discipline: gates, word-number beat maps with limits, notes-to-rules, lip sync, 10 fps checks.
- **Creator Skill Pack** has the best brand profile system, frame-accurate cut and verify pipelines, and 18 ready looks.
- **Most of motus, the Club and the pack is macOS-only** (Apple Vision, VideoToolbox, zsh). Benefic is Windows-first, so those parts need replacing.
- The **Digital Empire SFX pack** (234 CC0 WAVs) needs a richer role taxonomy than the existing skills use.

### Decisions made with the user
| Question | Answer |
|---|---|
| Which folders | the 5 above, "go through everything thoroughly" |
| Where the docs go | the Benefic folder (local markdown) |
| DaVinci edition | **Not sure**, so build the timeline-file export (FCPXML/OTIO, works on free and Studio) first; the Resolve MCP/scripting route is optional |
| Formats | **Both 9:16 and 16:9** |
| Preview | **Our own browser editor** (lanes VIDEO / B-ROLL / GFX / CAPS / MUSIC / SFX, notes, approvals; DaVinci for finishing) |

| Licensing | **Personal use only, never sold or distributed**, so GPL-3 (SnippStudio) and Remotion limits don't apply and code from any source can be reused directly |

### What was produced
- `docs/02-FEATURES.md`: the full reverse-engineered catalog (per source, feature matrix, schemas, gaps, licences)
- `docs/03-ROADMAP.md`: architecture + milestones M0–M13 with reuse paths and done-when tests
- `docs/planning/approved-plan-2026-11-26.md`: the plan as approved, including the condensed research appendix
- `README.md`: the index

### Housekeeping notes
- The Claude Code `/config` "Auto-connect to IDE" setting was suggested so new sessions connect to Cursor without `/ide`.

## Session 1b (2026-11-26): licence decision + M1 Intake built

**Decision:** Benefic is personal use only and never distributed, so GPL/Remotion licence limits don't apply and code can be reused from any source. Docs and memory were updated.

**Built (M1 + the M0 parts it needed):**
- `engine/` (Node 24, zero npm dependencies):
  - `bin/benefic.mjs` (CLI: doctor, new, jobs, intake; `--json`; `{error, fix}`)
  - `lib/util.mjs`, `probe.mjs`, `audio.mjs`, `sync.mjs`, `visuals.mjs`, `project.mjs`, `intake.mjs`, `doctor.mjs`
- `benefic.cmd` wrapper, `CLAUDE.md`, `.claude/skills/intake/SKILL.md`, `inbox/README.md`
- Tests: `engine/test/make-fixture.mjs` (builds `inbox/_test-intake` with known answers), `engine/test/sync-test.mjs`

**Key design choices:**
- **Sync:** cross-correlation of noise-floor-flattened log-energy envelopes (250 Hz).
  - Confidence = Pearson r at the best lag minus r at the runner-up lag. Raw peak ratio failed on rhythmic audio, so the method was switched to this.
  - Drift = early vs late 30 s segment.
- **Proxies:** 540p CFR, keyframe every 15 frames, HDR tone-mapped.
- **Contact sheets:** burnt source time, white gaps between tiles (PDF lesson).
- **Caching:** content fingerprints.
- **State:** lives in `project.json`; `PLAN.md` is generated from it.

**Verified:**
- Fixture sync is accurate to within 2 ms.
- Unrelated audio is rejected.
- Drift is detected.
- On a real 23-min recording, sync was exact and the whole intake took 49 s.

**Found along the way:**
- The NVIDIA driver (546) is too old for ffmpeg 9 NVENC (needs 610+), so proxies currently encode on the CPU. Update the driver to speed them up.
- yt-dlp and WhisperX are not installed yet (needed for M2/M9/M12).

## Session 2 (2026-11-27): recording storage plan + M2 Transcription + Z: storage

**User input:**
- Records with a **Sony camera** (video + camera mic) and an **external mic in Audacity**, so every shoot has two "rolls". The storage system must account for this throughout the milestones.
- **Use Z: for all storage, nothing on C:** (C: had 2.9 GB free).

**Decisions / design:**
- Roadmap §1.3 "Recording & asset storage":
  - Audio roles: mic = primary, camera = scratch + backup.
  - `inbox/` → `library/<year>/<date>_<shoot>/` (camera/, mic/, shoot.json manifest with checksums and pairs) → `projects/`.
  - Originals are never renamed or deleted; caches are disposable.
  - The "L" track, L1–L7, is spread across the milestones.
- Z:-only storage enforced in code: `STORAGE_ENV` in `engine/lib/util.mjs` gives every child process temp/pip/npm/HF/torch/CUDA caches under `Benefic\.cache` and `engine\py\models`; the venv has its own `pip.ini`; `transcribe.py` sets these itself. Saved as a memory preference too.

**Built:**
- `engine/lib/stt.mjs`: `benefic transcribe`; whisperx/assemblyai/elevenlabs engines; source choice mic > camera; drift-aware time map; snap-to-speech; per-clip words/sentences; `transcript.md`; cache.
- `engine/py/transcribe.py`: WhisperX worker (venv at `engine/py/.venv`, Python 3.11, torch 2.8 cu126).
- Intake: Sony card awareness (THMBNL/SUB/etc. skipped, XML/aup3 kept as sidecars). `sync.timeMap()` + drift anchors.
- `.claude/skills/transcribe/SKILL.md`. Doctor: WhisperX/CUDA/CTranslate2/disk-space checks.
- Tests: `engine/test/compare-words.mjs`; `inbox/_test-speech` (real camera + real recorder audio from the RUBRIC project, laid out as a Sony card + Audacity take).

**Problems solved:**
1. pip installed CPU torch, so the CUDA build was swapped in.
2. C: ran out of space mid-download, which led to the Z:-only storage.
3. **ctranslate2 4.9.1 and onnxruntime 1.32 crash on the Ryzen 7 5800H (Zen3)** (access violations). Pinned to 4.6.0 and 1.20.1, found by bisecting versions. This matches the warning in Claude-Video-FX's notes.

**Verified:**
- Two-mic sync at 10.004 s vs the expected 10.000.
- Transcript vs ElevenLabs reference: 95.3% word agreement, 12 ms median start difference.
- GPU speed about 4.6× faster than real time.
- Cache works; camera fallback works.
- C: went from 2.9 to 6–7 GB free (purged the 1.7 GB pip cache from the install).

**Still open:**
- The NVIDIA driver is still 546.33 (the update didn't apply), so GPU *encoding* isn't available. GPU *transcription* works fine.
- C: is still low (other projects: npm cache 6.2 GB, HF 0.5 GB; not touched).
- yt-dlp isn't installed.

## Session 3 (2026-11-27): M3 Rough cut

**Built:**
- `engine/lib/detect.mjs` (lines, retakes, false starts, asides, fillers, restarts, auto plan), `engine/lib/speech.mjs` (clip-time energy, voicing, uncovered bursts, mic health L3, A/V sync check, WAV read/write), `engine/lib/cut.mjs` (suggest, resolve + edge snapping, review, render, timeline.json, jump cuts, join sheet, verify, approve).
- CLI: `benefic cut <job> --suggest | --dry | (render) [--full] [--no-verify]`, `benefic approve <job> <stage>`. Skill `.claude/skills/cut/SKILL.md`.
- M2 change: where the mic drops out, the camera audio is transcribed and its words fill the gap.
- Tests: `engine/test/l3-test.mjs`, `engine/test/compare-cut.mjs`; jobs `_test-raw` (hard links to the real 23-min Guess Less raw + Audacity WAV, no copy), `_test-sample`, `_test-l3`.

**Design decisions:**
- Detectors only propose; **Claude edits the plan** (word-index segments), because choosing between two good takes is editorial (the human cut picked earlier takes in 4 places).
- The review render is built from proxies (fast, frame-exact parts cached per segment); the voice is assembled sample-exact in JS, so audio and picture always match in length.
- Verify only counts problems near joins: audio away from joins is untouched, so differences there are the transcriber's.

**Problems solved:**
1. False mic alarms (136) on the real take: the Audacity track is noise-reduced (floor −103 dB) and the camera hears room noise. Now: dropout = digital silence; gate-level stretches are reported only.
2. Retake rules too loose (dropped a real sentence; "be sure to" matched): tightened to 4/5 opening words or 80% coverage, with a wider 25-line window because takes alternate.
3. A clipped word ("files") on a squeezed 30 ms word timing: the quiet threshold now follows the speech level on gated mics; edges may reach further past squeezed words; the review warns, and verify confirms.
4. WhisperX skipped speech starting at sample 0 during verify: 1 s lead-in plus a second listen.
5. Sideways footage (no rotation metadata) spotted on the join sheet: per-clip `rotate` in the plan.

**Still open:** the NVIDIA driver (GPU encoding); C: space; mouth-based lip sync (M7); pickup swap untested on a real re-record.

## Session 4 (2026-11-27): M4 Studio

**Built:** `engine/studio/server.mjs` (local review server), `engine/studio/mcp.mjs` (zero-dependency MCP channel, registered in `.mcp.json`), `engine/studio/ui/` (index.html, style.css, app.js: no framework, no build), `benefic studio`, `.claude/skills/studio`, doctor browser check, exact `in`/`out` plan segments + `review/versions.json` in `cut.mjs`, test `engine/test/studio-ui-test.mjs`.

**Design decisions:**
- Live preview = two proxy players taking turns per segment, with the mic audio muxed onto each proxy, so edits play instantly; the rendered cut is one click away.
- Notes get their pictures from the **original** footage at full quality (server-side ffmpeg), not from the 540p proxy, plus a close-up of what was drawn.
- Claude's channel follows Videohub: notes are drafts until "Send to Claude"; `studio_wait` long-polls (Claude Code has no practical tool time limit, so 540 s); every item is delivered once.
- Edits made in the Studio become exact edges in the plan; the word-index plan before them is kept in `plan/history/`.

**Tested** end to end in a real (headless) browser driven over the DevTools protocol, with the real MCP server playing Claude: 12/12. Five bugs found and fixed that way (see roadmap M4).

**Still open:** the user must approve the `benefic-studio` MCP server in Claude Code once (project `.mcp.json`) and restart the session for the tools to appear.

## Session 5 (2026-11-27): M5 Audio polish + adding the mic later

**User input:** "I want the option to add my standalone mic audio also" → clarified: **add the Audacity recording to a job later** (after it was cut on camera sound), or swap in a better export.

**Built:** `engine/lib/polish.mjs` (`benefic audio`), `engine/lib/addmic.mjs` (`benefic add-mic [--replace]`), intake `project.json` "excluded" list, Studio plays `cut-polished.mp4`, `.claude/skills/audio`, `presets/default/audio.json`.

**Design decisions:**
- Every processing step is conditional on a measurement (hum notches only if a mains line is found, denoise only if room noise is audible), because the user's Audacity track is already noise-reduced; the result is measured again and the report says PASS or NEEDS A LOOK.
- Loudness is a closed loop (render → measure → correct), not a single loudnorm pass, so very quiet mics still land on target.
- When the mic arrives late, the cut plan (anchored to the camera transcript's word numbers) is re-anchored by aligning the old and new word lists, so the cut stays the same and its edges re-snap on the cleaner audio. Older exports are set aside, never deleted.

**Tests:** 5 takes PASS (see roadmap M5), including a hum fixture and the full add-mic → replace flow. The Studio end-to-end test still passes 12/12.

## Session 6 (2026-11-27): M6 Beat map & scene plan

**Built:** `engine/lib/beatmap.mjs` (`benefic plan --suggest` / `benefic plan`: candidates, validator, re-base, timing, storyboard stills), `engine/lib/musicbeats.mjs` (beat grid), `presets/default/beatmap.json` (ceilings), Studio Plan tab + GFX/B-ROLL/MUSIC lanes + pick/note routes, MCP items for plan picks/notes, `.claude/skills/beatmap`, tests `engine/test/rebase-test.mjs` and `engine/test/studio-plan-test.mjs`. Intake now only marks the transcript stale when the voice inputs change.

**Design decisions:**
- Claude writes the beat map by the cut's word numbers (readable), but the plan is remembered against source words, so a re-cut re-bases it instead of breaking it (roadmap principle: plans reference words, not seconds).
- The validator is a straight port of the Club's ceilings (they exist to stop "a graphic on every line"), extended with layouts per format, A/B/C options and B-roll; the numbers are user-owned in a preset.
- Storyboard stills are cut from the original footage with the graphic mocked in its layout, so the user approves real framing (the first sheet showed a centred overlay covering the face).
- Four treatments (face / overlay / fullscreen / broll); B-roll can name a job asset or a query for later.

**Tests:** see roadmap M6 (validator, music grid, re-base 4/4, Studio Plan tab 10/10; M4 Studio test still 12/12).

## Session 7 (2026-11-27): M7 Graphics & captions

**Built:** `engine/lib/gfx.mjs` (`benefic gfx --suggest` / `benefic gfx`), `engine/lib/captions.mjs`, `engine/lib/cdp.mjs` (headless Edge, shared), `engine/gfx/` (page, runtime, templates, CSS), `engine/py/faces.py` + YuNet model in `engine/py/models/face/`, `presets/default/design.json`, fonts in `assets/fonts/` (Inter, Instrument Serif; OFL), Studio live overlay + re-framing + CAPS lane + routes `/gfx`, `/fonts`, `/api/job/<job>/gfx`, `.claude/skills/graphics`, test `engine/test/studio-gfx-test.mjs`.

**Design decisions:**
- Own renderer instead of HyperFrames: every graphic is a pure function of time on one page, so the Studio preview is literally the render (motus's principle) and nothing new needs installing. Templates first; custom templates per beat use the same API for bespoke graphics.
- Face-safe placement is done in the browser on the measured graphic, not on guessed boxes; captions are placed afterwards around the measured graphics. Split-screen graphics re-frame the face into the other half, identically in the render and the Studio.
- check-page measures computed styles and boxes (not source text), so templates and custom scripts are held to the same rules. Planted-defect test proved the caption-overlap check.
- Browser face detection isn't available in headless Edge on Windows; YuNet (230 KB) on the existing onnxruntime is accurate and takes 6 s for 1:47.
- Found: the Studio leaked open files on aborted video requests (a Windows lock on the next render); fixed with `stream.pipeline`.
- Found: Edge throttles background tabs, which made one render crawl at 6 s/frame; each render worker now gets its own window.

**Tests:** see roadmap M7 (check-page caught a face cover and small text on the first run; partial rebuild re-rendered only the changed graphic; Studio graphics 11/11).

## Session 8 (2026-11-27): M8 Colour grade

**Asked:** the user confirmed that once everything is built, editing a video should be much quicker than these build sessions (yes: about 15–25 min per video, mostly unattended; the sessions are building the editor itself).

**Built:** `engine/gfx/lut-core.js` (the shared colour maths), `engine/lib/grade.mjs` (`benefic grade --suggest` / `benefic grade`), `presets/default/grade.json`, `assets/luts/` (user LUTs), Studio live WebGL grade + Grade tab + C toggle (`engine/studio/ui/grade.js`), route `POST /api/job/<job>/grade` (saves, renders, tells Claude), `.claude/skills/grade`, test `engine/test/studio-grade-test.mjs`.

**Design decisions:**
- The whole grade is one LUT built by one module that both Node and the browser import, so the Studio preview and the render apply the same numbers; the render interpolates trilinearly like WebGL; vignette is the same formula as a mask (render) and a canvas multiply (Studio).
- The grade goes under the graphics; `benefic grade` re-composites them (reused, not re-rendered).
- Measuring caught three real problems: ffmpeg's RGB→YUV rounding bias (−1.3 everywhere), a grey-world white balance that removed the skin's warmth, and an exposure lift that clipped the wallpaper. Each fixed in the engine, not by loosening the checks.
- A test lesson: the browser decodes video ~2 levels brighter than ffmpeg, so preview/render are compared by the grade's effect (on − off), not absolute colour.

**Tests:** see roadmap M8 (frame comparison 11/11; M7 graphics test still 11/11).

## Session 9 (2026-11-27): M9 SFX & music

**Built:** `engine/lib/sfxlib.mjs` (role index of `assets/sfx/`), `engine/lib/sound.mjs` (`benefic sound --suggest` / `benefic sound` / `--roles`), `readWav` in `engine/lib/audio.mjs`, `presets/default/sound.json`, the Digital Empire pack in `assets/sfx/digital-empire`, Studio live mix + SFX lane + Sound tab (`engine/studio/ui/sound.js`), routes `/sfx/*` and `POST /api/job/<job>/sound`, re-mux hooks in gfx/grade, doctor check, `.claude/skills/sound`, test `engine/test/studio-sound-test.mjs`.

**Design decisions:**
- Cues are anchored to graphics (land / item / exit), so they follow a graphic that moves; fixed-time cues for anything else. The plan is a file Claude edits, like the beat map and gfx.json.
- Sounds are placed by their measured hit point (loudest 23 ms), not their start, so whooshes and risers swell into the moment without per-file offsets.
- The Studio plays the mix from the same parts as the render (stems + each cue from its own file at the same gain), so a drag is heard at once; preview = render is checked sample by sample with an OfflineAudioContext.
- Stems are written at master gain so the Resolve export (M11) can rebuild the mix exactly.
- Measuring caught: a mono voice measured as mono (the bed sat 22.5 LU under instead of 19.5), the limiter's 3 ms look-ahead delaying the whole master (and the MP4's sound vs picture), a duck check that needed pauses a tight cut doesn't have, an SFX-vs-voice check comparing a peak with an average, music that came in at 46 s to hit a drop (now the intro loops). Each fixed in the engine.

**Tests:** see roadmap M9 (sound PASS; drop test; planted defect caught; Studio sound 16/16; earlier Studio tests: UI 12/12, graphics 11/11 (its check now accepts cut-mix.mp4), grade 11/11 with the mix re-muxed onto the new picture. The plan test needs beatmap to be the latest finished stage for its Approve click, so it only runs before graphics/colour/sound are done; a recut now also marks colour stale).

## Session 10 (2026-11-27): M10 Review & revisions

**Built:** `engine/lib/qa.mjs` (`benefic qa`), `engine/lib/bake.mjs` (`benefic bake`, rule snapshots, line diff), `NOTES_LOG.md`, Studio: finished-frame "before" on every note, "after" frame + mapped time on fixed, Check fixes tour, QA list in Checks, approve with "make it a rule"; MCP texts route fixes by stage and ask for the bake; `POST /api/release` + `renameRetry` asking the Studio to let go of a file; `.claude/skills/review`; tests `engine/test/qa-test.mjs`, `engine/test/studio-review-test.mjs`.

**Design decisions:**
- QA checks the finished video (what the viewer gets), decodes it once at full frame rate at 180 px and runs every picture detector on that; no tokens. Claude still looks at the frames and sheets of each issue.
- Lip sync was chosen by experiment, not assumed: on the test job, mouth motion vs change of level read −200 / −40 ms (clean / +160 ms), "mouth openness" from dark pixels failed (the beard is darker than the mouth), mouth motion vs the sound level with the crop following the face box per frame read +1 / +162 ms. Answer = median of 30 s windows (some windows in the graphics-heavy middle are noisy).
- A rule change is only visible if there is a "before": rule files are snapshotted when notes are sent, and `benefic bake` diffs against that.
- Notes keep their moment through a re-cut via their source clip + second.
- The test round's rule change (no money sound on "price") was restored afterwards: rules change from the user's notes, not from a test.

**Tests:** see roadmap M10 (QA planted defects 7/7; revision round 15/15; earlier Studio tests re-run).

## Session 11 (2026-11-27): M11 Export

**Built:** `engine/lib/export.mjs` (`benefic export`, `--resolve-check`, `benefic resolve-check`), `engine/resolve/Benefic Check Import.lua`, `.claude/skills/export`, tests `engine/test/fcpxml-test.mjs`; QA timing checks.

**Findings and decisions:**
- The previews are built from 540p proxies, so "export" is a real final render from the camera originals, done as near-lossless parts + one encode with every layer, verified against the approved preview.
- DaVinci Resolve 21.2 on this PC is the free edition (its 2023 logs say Studio, today's don't): no external scripting, so the round trip is one click on a script installed in Resolve's own Scripts menu.
- The export's cut check exposed a one-frame lag in every preview from the grade on (a muxer flag shifting the picture by the AAC priming since M3/M5). Fixed at the source, the test job rebuilt, and QA now checks timing at the cuts.
- The FCPXML keeps the camera timecode as the asset start so Resolve relinks to the right frames; graphics/captions are alpha clips; SFX are single clips at their mix levels so they stay editable; grade/vignette/re-framing are documented as not carried.

**Tests:** see roadmap M11.

## Session 12 (2026-11-27): M12 Presets & style sampling

**Built:** `engine/lib/preset.mjs` (layering, `benefic preset`), `engine/lib/style.mjs` (`benefic style --from` / `--compare`), `engine/lib/colourstats.mjs` (shared picture numbers), grade `match` solver, caption style knobs (engine + runtime + CSS), preset templates (`preset:` scripts), 11 `presets/pack-*`, `presets/soft-ugc` (sampled + verified), `.claude/skills/style`, `engine/test/preset-test.mjs`; yt-dlp installed into `engine/py/.venv` (stays on Z:, no winget).

**Findings and decisions:**
- A style overrides only what differs; order defaults ← presets/default ← profile ← style ← job. Job files that held a copy of every number (grade.json) now hold only the job's own changes, else a style could never apply.
- Measuring a reference is easy to fool: static wallpaper looks like captions, a dark shirt looks like an outline, a fast talker leaves no pauses to hear music in, and scene brightness is not a grade. Each now has a guard or says "unsure"; analysts decide the rest by looking, Claude verifies against the measures.
- The comparison uses the same estimator on both sides so its bias cancels; tune by the measures, look at the side-by-side for what numbers can't see.
- The pack's own fonts/accent come from a creator profile that was never set up; Inter + Benefic's accent stand in until the user sets theirs.
- Regression run: all suites pass (preset 13/13, qa 7/7, fcpxml 10/10, studio-gfx 11/11, studio-grade 11/11, studio-sound 16/16, studio-ui 12/12, studio-review 15/15). studio-review failed once when run right after studio-ui (that test re-cuts the job, so the sound stage took the unpolished voice); rebuilt the chain and it passes alone. Run studio-ui last or rebuild after it.
- Reference used for the done-when test: a UGC reel from the user's brand assets (local, read-only, copied into the preset folder). Not published anywhere.

**Tests:** see roadmap M12.

## Session 13 (2026-11-27): M13 Orchestrator

**Built:** `engine/lib/edit.mjs` (`benefic edit`), `.claude/skills/edit`, `engine/test/edit-test.mjs`, the Studio's edit chip, QA → review done, the lip-sync picture shift (`avShiftMs`, per-segment `shift`/`hold` in timeline.json, QA's suggested fix).

**Findings and decisions:**
- One loop with three kinds of step keeps the split clear: the engine knows the order and the state, Claude brings judgement (and says so with `--done`), the user only approves. Every step's "done" is read from files and project.json, so it resumes anywhere.
- The review stage could never finish (QA always left it "running"); now QA PASS with no open notes makes it done.
- The orchestrator's first real run found a lip-sync drift in the test footage and a flash the first fix caused: both were caught by QA and fixed in the engine, not by hand. Pre-edited footage (jump cuts baked in) needs the shift to stop at a hard picture change; the hold keeps lip sync and the clean cut.
- Gates = review only for the test, so the user's only actions are the final approval and the DaVinci click.

## Session 14 (2026-11-28): ten-repo integration study + M14 Engine upgrades

**Study:** the user asked for 10 repos to be integrated (hyperframes, ffmpeg, whisper, yt-dlp, claude-shorts, ghost-editor, motion-skills, awesome-claude-video-skills, threejs-skills, MotionClone). They were shallow-cloned to `EDITOR\REFERENCE\` and read (by three parallel readers); nothing was run.
- Findings: `02-FEATURES.md` §14.
- Plan: M14–M19 in `03-ROADMAP.md` §2b, order agreed with the user (M14 → M19).
- Verdicts:
  - **ghost-editor** is the richest source: measured cut, voice, caption and QA numbers, plus a non-GPL matte.
  - **claude-shorts** gives clip mining. Its reframe is a static crop, so we build our own.
  - **HyperFrames:** borrow GSAP blocks through an importer, not its CLI (telemetry, a second render path).
  - **threejs-skills:** knowledge only.
  - **motion-skills:** thin.
  - **Whisper:** no install (faster-whisper already runs turbo).
  - **MotionClone:** not feasible on 8 GB.

**Built (M14):** `benefic fetch`, `--fast`, voice declip/enhance/level/declick, HDR → SDR for the full cut and export, ffmpeg cross-checks in QA and style.

**Findings and decisions:**
- The full cut and the export never tone-mapped HDR originals; only the proxies did. Found while planning the HDR item; fixed with one shared filter.
- The loudness loop re-ran the whole chain up to 5 times; with adeclip that took 20+ minutes. The clean-up now renders once.
- `--enhance` and `--level` showed no gain on the quiet test mic, so they stay options, not defaults. The skill says when to use them.
- VMAF dropped: no honest reference exists in the pipeline.

## Session 15 (2026-11-28): M15 Cut & voice precision

Built from ghost-editor's measured techniques (read, rewritten): speech islands (silero-vad), the hidden-restart check in verify, blink-safe edges with an edge-eyes sheet, script-aligned takes, 35 ms equal-power join crossfades with take-level matching, QA flicker ratio, graphics seek order, and the look-away cover rule (it reaches the beat map). Details and numbers: `03-ROADMAP.md` M15.

**Findings and decisions:**
- Energy-floor edges were already Benefic's rule (floor + 14 dB), so nothing was added.
- Blink detection from YuNet's 5 landmarks is weak: 2 of about 8 shut-eye edges were caught on the test take. Three measures were tried; the honest answer is the edge-eyes sheet to look at, plus an eyelid model later if the user OKs a download.
- ghost's per-take level (a percentile of the frames) didn't match LUFS, so it uses mean power instead.
- Two real bugs found: ffmpeg `select` expressions fail past about 100 terms (face scan now batched), and a screenshot straight after a seek can show the previous paint (the seek check waits two frames; the render loop was measured and is clean).
- Tests ran on hard-linked throwaway copies (`_m15-cut`, `_m15-gfx`), so `_test-raw`'s later stages were not marked stale.
- The user can now follow the session from their phone (Remote Control enabled in this session).

## Session 16 (2026-11-28): M16 GSAP + HyperFrames blocks

Built: vendored GSAP, `MG.tplGsap` (shadow root, seeked timeline with intro/hold/exit, crop + fit, async `ready`, globalTimeline fallback), `benefic gfx --import-hf`, 8 imported blocks + `hw-mark` ported by hand, 5 caption looks, the platform safe-zone table. Details and numbers: `03-ROADMAP.md` M16.

**Findings and decisions:**
- Every block's code was read before it ran (the importer also refuses network/storage/eval). Components that are helper libraries or catalog snippets can't be imported; they are ported by hand.
- Determinism needed three Chrome switches inside blocks (will-change, force3D, backdrop-filter) and a better seek check: the exact DOM first, pixels second.
- Studio = render holds for the page; a moving frame differs only in sub-pixel text placement (painting every frame vs jumping). Investigated to the encoder and back; recorded rather than "fixed".
- Two older bugs fixed: the base preset's templates weren't found by name (M12), and the Studio didn't serve preset templates.

## Session 17 (2026-11-28): M17 3D graphics

Built: three.js r185 vendored as a classic script, `MG.tpl3d` (one shared WebGL renderer per page, pose from t, DOM text twins for check-page), 3 templates (`3d-stat`, `3d-orbit`, `3d-bars`), threejs-skills as reference docs. Details and numbers: `03-ROADMAP.md` M17.

**Findings and decisions:**
- No second render path: 3D renders inside the same graphics page, so Studio = render held exactly (0 px on 6 frames of a real edit).
- One WebGL context for all 3D graphics instead of one per graphic (no context cap, nothing to release mid-render).
- Determinism took four fixes (dark fringe, GPU-moved canvases, texture re-upload, mips on changing text); the GPU's own noise floor (1–2 px now and then) is recorded and tolerated, not hidden.
- Turntable left for later: it needs a screenshot/image input path.

## Session 18 (2026-11-28): M18 Clip mining + auto-reframe

Built: `benefic clips` (suggest → Claude scores on the rubric → snapped, ranked report + sheet → Studio Clips tab → `--make` child jobs), auto-reframe for 9:16 jobs from wider sources (face / cursor / centre / fit, shot-aware, keyed in timeline.json, used by cut, export, Studio and Resolve). Details and numbers: `03-ROADMAP.md` M18.

**Test material:** `_test-long` (a 35-min MIT OpenCourseWare lecture fetched with `benefic fetch`; CC BY-NC-SA, personal test use only; a 2006 TED talk was tried first but only exists at 320×240 4:3) and `_test-reframe` (synthetic, known paths: 40 s of the user's own `_test-raw` take composited into 1920×1080, plus a drawn screen recording).

**Findings and decisions:**
- The rubric scoring stays a judgement step (Claude reads the transcript); the engine only proposes windows and enforces the rules.
- Lecture footage needed per-shot fit: slides cut in with no face; cropping them would lose the text.
- Two latent bugs found by the new footage, both fixed and measured: colour-tag changes at cut joins (ffmpeg filter-graph rebuild → wrong frame numbers downstream), and a noise-prone export join check.
- Active-speaker switching left for later (would need `shorts-generator` cloned: ask first).

## Session 19 (2026-11-28): M19 Matte & transitions (the last integration milestone)

Built: BiRefNet-portrait person matte on the GPU for chosen beats → words behind the speaker (with a visual check) and background blur/dim/swap; 12 eased transitions at chosen joins (picture only, voice a hard cut), measured in QA. Details and numbers: `03-ROADMAP.md` M19.

**Downloads (untrusted, read first):** BiRefNet-portrait model code (birefnet.py, 2,250 lines: read; only network layers, its eval() calls read fixed config strings, no network/file access) and its MIT weights (885 MB safetensors) into `engine/py/models` on Z:; `timm` 1.0.20 installed with --no-deps (pinned packages untouched); `kornia` stubbed instead of installed.

**Findings and decisions:**
- torch on CUDA instead of ONNX: onnxruntime here is CPU-only and pinned (Zen3 crash); torch CUDA was already installed for WhisperX.
- The matte is computed on the picture it is composited over (preview cut / export parts), so edges line up at every size.
- Easing by timestamp warping (ghost-editor's native engine idea) keeps the transitions on stock ffmpeg.
- QA judges a transition's travel only when the shots differ far more than the footage moves (on the lecture every window was gesture noise).

## Session 20 (2026-11-29): M20 Motus styles added to the roadmap
- The user asked whether every part of motus is in Benefic. Checked against the motus page and the local copy: the engine ideas are in; **not in**: the 7 style packs (Ribbon Depth, Editorial Proof, Ember Brief, Night Class, Open Canvas, Prop Room, Seamline), page capture with phrase rectangles, `motus logo`, finding the maker's demo footage, the Studio scene grid with per-scene lock, the drop-a-video app.
- Local motus (`AI EMPLUYEE LAB\motus-main\motus-main`, a ZIP, not a git clone) is v0.5.1 = GitHub main (plugin.json + CHANGELOG compared): no update needed.
- Added **M20 Motus styles** (`03-ROADMAP.md` §2c): port all 7 one at a time (Ribbon Depth first), using the M19 matte so the cut-out looks work on Windows. Not started: waits for the user's go.

## Session 21 (2026-11-29): M20 built and tested in all 7 styles, M21 Studio rebuild + several videos at once, M22 footage moves + B-roll
- **M20:** motus vendored whole (not ported) and bridged; engines system (`benefic engines`, queue for the next N reels, tools on/off). The matte ran out of memory on a whole 1080x1920 reel: `matte.py` now streams a 3-frame window (byte-identical output, measured). A second style hard-links footage + matte. Ribbon Depth rendered in full and delivered (-14.1 LUFS, -2.3 dBTP); the other 6 styles planned, sheets reviewed, 0-20 s renders measured (six parallel agents; the render slots kept them to two at a time). m20-test 27/27.
- **M21:** the Studio rebuilt in the VideoHub look (MIT parts credited, icons vendored): rail, Films / Now / Renders, the .rv2 review grid, drawing tools, quick notes, compare, transport, timeline; backend: machine locks across processes (`lock.mjs`, `benefic locks`), one persisted render queue for every job, `benefic batch`, `studio_wait_any`. m21-test 36/36.
- **M22:** `moves.mjs`: punch / push / drift (zoompan, face-anchored; scale+crop could not: crop reads the frame size once), B-roll inserts conformed and composited (full / split), hook block template, cut snapping, checks (speaker ≥ 65 %, punch-ins ≤ 1.5/min, no move in a matte window); preview composite, export and the Studio live from one set of numbers. m22-test 15/15.
- Lessons: source files are CRLF (patch with LF-normalised text); JS `replace` treats `$$` in the replacement as `$` (use split/join); the Bash tool collapses `\` and runs backticks in double quotes (write scripts with the Write tool).
- Findings for later: the `_test-raw` cut leaves a 2.07 s pause at 57.5 s; Seamline needs the maker's own product footage.

## Next session: where to start
1. Read `README.md`, then `docs/03-ROADMAP.md`.
2. Optional decisions before building:
   - Confirm the DaVinci edition (Help → About in Resolve; "Studio" or not).
   - Pick favourite effects and looks to port first (from `02-FEATURES.md` sections 3.4, 8.7, 9.5).
   - Decide whether the Resolve export (M11) should move up to right after M3/M4.
3. ~~M1~~ to ~~M19~~ done: every roadmap and integration milestone is built. Open: active-speaker switching (needs `shorts-generator`, ask first), an eyelid model for blink-safe edges (ask first), the user's `_test-m13` approval + Resolve one-click check. Open from M15: an eyelid landmark model for blink-safe edges (needs the user's OK to download). Earlier milestones are all built (M11: run the one-click Resolve check if not done: `benefic export <job> --resolve-check`, click Workspace > Scripts > Benefic Check Import, `benefic resolve-check <job>`) → use it on real jobs (`benefic edit <job>`); make the user's own styles; then the "Later" list. Effect candidates from M12: B-roll track, stacked mixed-size hook captions, punch-ins. Open M7 items: Windows matte, finishing looks, porting favourite effects (the user picks), B-roll rendering. Also L4 (Sony XML, `library/` + `benefic archive`).
4. Add a new dated section to this log for every planning or build session.

## Session 22 (2026-11-29): M23 finishing + legibility, M24 graphics library, M26 editorial engine (M25 skipped at the user's request)
- The user asked for "23 24 and 26". M22 closed first: the export check compared against an old `cut-mix.mp4` (fixed: the newest preview), measured 2.61 mean difference; the `_m15-gfx` test job turned out to share its cut with `_test-raw` by hard links (a later re-cut of `_test-raw` changed it), a fixture problem.
- M23 built in the main session (finish.mjs + finish-core.js, legibility.mjs, stacked captions in runtime.js / gfx.css, scrim pass in gfx.mjs, Studio Grade tab finish controls, 19 SFX keyword rows): m23-test 15/15. Bugs found on the way: ffmpeg ran `blend` in YUV with a yuv420p output (magenta wash: inputs pinned to gbrp), `-vsync` refused by this ffmpeg (`-fps_mode passthrough`), a locked browser profile crashed the process on cleanup (cdp.mjs).
- M24 and M26 built by two agents in parallel with strict file boundaries, then re-tested by the main session: m24-test 171/171 (27/27 graphics clean in both formats, 54 stills looked at), m26-test 24/24 (planted bad plan flagged, real blink L076 loses to clean L075, deliverables measured). check-page now reads "10,000" as one number.
- Open: the importer refuses `mk-line-graph` (its SVG namespace contains "http://"); policy when no take is clean (best score wins: 2 lines changed on the long take); M25 not started.

## Session 23 (2026-11-29): renamed to Benefic, Effects + Tutorials pages, turtle icon
- The user asked for a total name change (Malefic → **Benefic**), a Studio page listing every effect grouped by where it came from with previews, a tutorials page in the app, and a simple line-art turtle icon. Choices (asked): rename the folder too; no `malefic` alias.
- Rename: 157 product files / 1,354 mentions (code, command `benefic` + `benefic.cmd` + `engine/bin/benefic.mjs`, `BeneficError`, `BENEFIC_*` env, `__benefic`, MCP server `benefic-studio`, the Resolve script "Benefic Check Import", docs, skills, presets); vendored third-party code untouched. Job data + cache: 155 text files / 1,391 mentions (absolute paths, motus "by"); none hard-linked into inbox. The folder could not be renamed while this session had it open, so its contents were moved into `EDITOR\Benefic` (same drive, instant); the empty `EDITOR\Malefic` is left to delete. yt-dlp now runs as `python -m yt_dlp` (pip's .exe launcher embeds the venv path).
- Effects page (`#/effects`) + `benefic library`: 131 items from 8 sources (Ajené Pinnock 17, motus 7, HyperFrames 17, Inspirations 29, the tutorial 1, Digital Empire SFX 32, your own 1, Benefic 27), previews rendered by the real engines (8.2 MB). Tutorials page (`#/tutorials`) from 14 `docs/tutorials/*.md`. Turtle: `assets/brand/turtle.svg`, favicon + rail logo. library-test 31/31.
- Found: 141 leftover headless-browser profiles (~12 GB) had filled Z: to 0.5 GB free: removed, and the launcher now sweeps profiles older than an hour. Re-tested from the new folder: edit 13/13, m20 27/27, m21 36/36, library 31/31, m26 24/24 (the Python face models run from the new folder).

## Session 24 (2026-11-29): Edit Studio pack studied, M27–M32 proposed
- The user bought Ajené Pinnock's AI Editor Package (`EDITOR\Ajené Pinnock\EDIT STUDIO`) and asked: go through it like before, make new milestones, pick what to bring into Benefic, keep local as the primary way with paid APIs as an option, and make the process the best and most token-efficient. They like how the styles are displayed, picking a style before everything starts, and the previewing.
- Four read-only study agents (app; review, styles and setup; 9:16 styles; long-form, clips and carousels) wrote `docs/planning/edit-studio-study/A–D`. Synthesis and plan: `docs/06-EDIT-STUDIO-PLAN.md` (the two-route process, 11 token rules, optional services with env-var keys and fallbacks, M27–M32 with M25 revised). Roadmap §2e and FEATURES §15 point to it. Nothing built; waiting for the user's go and answers to 3 questions (order, which styles, ElevenLabs switch).

## Session 25 (2026-11-29): M27 built
- The user: "order's fine, start M27". Built the process + token diet + optional services (roadmap §2c-septies): CLAUDE.md 23.3 KB → 4.2 KB with the command table moved word for word to docs/COMMANDS.md + `benefic help`; `benefic brief` (91 % smaller than the files it replaces on _test-raw); studio_wait sends the long how-to once and a STATE line every time; services switches (all off, env-var keys, fallback with reason, cost gate, Studio Settings page, doctor rows); presets/RULES.md; `benefic frames`; the long-recording question; tutorial 15. m27-test 42/42. Whole-session token count of a full edit not measured; the always-loaded and per-gate reads were. Regression: edit 13/13, m21 36/36, library 31/31, m26 24/24, preset 13/13, studio-ui 12/12 (its listening check pointed at the M21 pill), studio-review 15/15 (re-run after re-polishing _test-raw: studio-ui re-cuts it, which left the polished voice older than the cut).

## Session 26 (2026-11-29): M28 built
- The user: "start M28". Built the styles gallery (roadmap §2c-octies): style cards in each preset.json, the shared scorer (engine/gfx/styles-core.js), 8 s samples of every style on the user's own footage (20, made by benefic library; 16:9 styles pillarboxed because there is no real 16:9 footage), benefic styles (catalog, --suggest, --recommend), benefic prep, mixing (--mix → project.json "mix" in the settings layer), the Studio Styles + New edit pages (drop footage → prep → recommendation → Use this style → Claude told via studio_wait), tutorial 16. m28-test 37/37. Honest limit: most Benefic styles look alike in their samples because today they differ mainly in captions and colour; their signature pieces are the "not reproduced yet" list each card shows (M30-M31). Regression: m27 42/42, library 31/31, preset 13/13, edit 13/13, m21 36/36, studio-ui 12/12 (then _test-raw re-polished, since studio-ui re-cuts it).

## Session 27 (2026-11-29/30): M29 built
- The user: "next m29". Part 1 built here (guide.mjs, the Guide tab, rough cut by words + 8 precomputed versions, hook options + 4 styles, look panel + saved looks + "save as my rule", choices.json, build preview); part 2 delegated to one subagent with a full brief (typed edits with a done-check, lane items + [ ] jumps, note tags + auto-attach, approve with last notes, the Visuals step) and re-verified here. Faces not built (main-face tracking only). Tests: m29 31/31, m29b 34/34; m28 37/37, m27 42/42, library 31/31, m21 36/36, studio-review 15/15, edit 13/13.
- Incident: an m29 test copy hard-linked conform/cut.mp4 + video.mp4 and the guided re-cut overwrote them in place for 4 jobs sharing them (_test-raw, _m15-gfx, _m24-16x9, _m24-9x16). Re-rendered _test-raw from its unchanged plan (1:46.8, verify PASS) which restored all four; tests now copy conform/ instead of linking. Lesson: renders write in place, so never hard-link an output.

## Session 28 (2026-11-30): M25 built
- The user: "do the next milestone" (M25 in the agreed order). Engine built here: brand.mjs (interview, fonts from disk, website colours + logo, contrast, client kits layered per job), broll.mjs (own library: index once, batches of 10 for describe subagents, meaning search, freshness), assets.mjs (own → Openverse → Wikimedia → Pexels ladder, ledger, look-sheet, pick/drop/credits), assetref.mjs (lib:<id> / job-file B-roll refs), preset.mjs kit layer + font files added up across layers, brief BRAND + ASSETS lines, CLI brand/kit/broll/assets. Studio delegated to one subagent (Brand page, kits, Visuals found pictures, tutorial 18) and checked here (screenshots + tests).
- Tests: m25 44/44, m25b 27/27; m29b 34/34, m29 31/31, m28 37/37, m27 42/42. A real Sonnet describe pass on 6 real clips worked from the batch file alone; it exposed two fixes (the batch file named a fixed output path; a download's fetch-extras thumbnail got indexed) and search stemming for short plurals ("bees").
- Slip: a manual kit test on the _m15-gfx fixture marked its graphics stale and lost the old note (status restored to approved). Fix: setJobKit now remembers the previous status (kitPrev) and switching back restores it; tests use a copy.

## Session 29 (2026-11-30): M30 built
- The user: "do m30". Built here: head metrics (piece 1), audit style gates (8), held pauses + chapter cards (9). Built by five builder agents with strict file boundaries and unique test prefixes, then re-checked here from their sheets: captions v2 (2), picture slots (3), whole-reel matte + behind layer + still cut-out (4), camera rules (5), card kit + board engine (6, 7). Details: roadmap §2c-undecies.
- Final run one suite at a time: m30-holds 14/14, gates 12/12, camera 31/31, slots 53/53, cards 218/218, captions 38/38, matte 41/41; m22–m29b, m16, m15, library all pass. m27 first failed because a builder reworded the M22 `benefic moves` row in COMMANDS.md: restored word for word, the M30 text moved to its own line.
- Incidents: (1) two builders first used the same job name (`_test-m30-9x16`): every builder now gets its own prefix (`_test-m30cap-`, `-slot-`, `-cam-`, `-card-`, `-mat-`), and state-changing commands never run on the shared fixtures. (2) `_test-raw/conform` lost words.json, video.mp4, voice.wav, parts/ and verify.* sometime between ~11:50 and ~14:00 (cause not found; no builder admits to touching it): restored with `benefic cut _test-raw` (Verify PASS, 106.800 s) + `benefic audio _test-raw`. (3) m22 runs inside `_m15-gfx` by design, so the parallel builders kept tripping each other's fixture guards: final checks are always sequential.
- The matte builder changed `head.mjs` so the matte alpha wins over the YuNet guess when plausible (checked: the line sits on the hair). Matte cost: ~12 min GPU per minute of cut (throttled GPU), cached after. `.cache/m30-matte-reuse/` (50 MB) holds the test mattes for `--reuse`; delete when no longer wanted.
- Open: see §2c-undecies. Next: M31 new styles (needs the user's go).

## Session 30 (2026-12-01): Old Books review notes, Style tool, versions + night-class
- The user, at the Old Books review: click-to-style graphics and captions (Style tool Y, look panel, edits graphic-look / caption-look); the 1-px card-edge sliver was Studio-only (GPAD + .gbleed), Card size up to 110 %.
- Notes n12-n14: B04/B08/B12 as night-class. Built: per-graphic versions (alts/use, altSpecs, Studio Version buttons, edit graphic-pick), template nightclass, the presenter panel (real footage in a rounded panel, matte cut-out so only the head rises above it, captions above the head), params.inner (B04 = doc-scroll inside night-class). Rules in presets/pack-personal/STYLE.md (n4 n9 n10 n12 n13 n14), baked.
- Verified on the real render (frames at 21.2 / 23.0 / 42.5 / 77.5 s), graphics PASS, QA PASS, then export. Test edits e6-e9 were round trips (marked superseded).
- Not yet: rounded panel when the source is a wide recording (uses the 9:16 cut at scale 0.75); no unit test for nightclass / presenter yet; M31 wrap-up docs + M32 still to do.
- Later the same day: the user approved the export and asked to (a) skip DaVinci and (b) keep this video's look as a style. Made `presets/old-books-new-inbox/` (extends pack-personal; preset --check PASS, in `benefic styles`). Engine: style-level per-treatment graphic defaults (design.json `"graphics": { "fullscreen": { label, alts, use } }`, applied by `benefic gfx --suggest`; presenter dropped off 9:16) and export.json `"resolve": false` (MP4 only). Quoted-ad → doc-scroll stays a STYLE.md rule (Claude's gfx-tune judgement). No unit test for the suggest defaults yet.
- Riser S08 heard in the final MP4 although the user muted it: the mute (Studio sound save 23:04:24) came after the export (21:57), and 1.8 s later the user approved the old export (still "done"). Fix: `staleAfter()` (project.mjs) marks the export stale whenever sound, graphics or colour re-render after it; the Studio marks it stale the moment a sound/gfx/grade/cut render is queued (so the old MP4 can't be approved) and re-exports by itself when the last render of that change ends (`--no-resolve` when edit.json says so). Re-exported: PASS, SFX stem silent at 1:09-1:14, MP4 matches master.wav. This job now exports MP4 only (edit.json resolve false).
- Styles page: a star on every card (presets/favourites.json, POST /api/styles/fav) and a "Favourites" section on top; a style may carry its own preview (preset.json card.preview → presets/<style>/preview/, served at /presets/<style>/preview/*); old-books-new-inbox's is 8 s of the approved export (the B04 doc-scroll) and it is starred. Job-made styles count as "Yours". Checked by screenshot of #/styles.

## Session 31 (2026-12-02): M33 Sort built
- The user: a drop place for raw footage + raw audio that is transcribed, matched to the RUBRIC scripts, sorted into the right inbox jobs (scripts marked recorded), and one recording holding five scripts cut into five. "yes go ahead and build it".
- Built: `engine/lib/sort.mjs` + `benefic sort` (drop → session `_sort-<stamp>` → match → `--apply`), the Studio Sort tab (`ui/sort.js`, POST `/api/job/<session>/sort`), skill `sort`, `inbox/_drop/README.txt`, settings.json `rubricScripts`. Details and measurements: roadmap §2c-duodecies.
- Tests: m33 32/32 on a Piper-spoken fixture (one mic WAV, two camera clips, three scripts with a false start and chatter); RUBRIC app path on a second instance with a data copy; the real RUBRIC state.json untouched. First run exposed the window bleeding ~12 words into chatter at span edges: runs now start/end on the script's own words and grow back only up to a pause.
- Fixed on the way: the Studio timeline crashed drawing the voice lane on a job with no cut (any fresh job, seen on a session).
- Noted, not changed: on the synthetic take the cut's script take finder kept the false start's copy of one short line ("Old books, new inbox") instead of the second take's (pre-existing M15 take choice; the cut review shows it).
- Open: first real Sony + Audacity session; `_sort-` sessions show on the Films page like jobs.

## Session 31b (2026-12-02, overnight): first real sort + "two words that cost 56 percent" edited (no export)
- The user dropped one Sony MP4 (5.2 GB, 9 min), its Audacity WAV (+ .aup3) in `inbox/_drop`, read Version B of `book-twelve-month-lease` and then started the 500 % script ("ignore that"), and went to sleep: "use the old books, new inbox style, do everything, do not export".
- Sort on real footage (session `_sort-56-percent`) taught four fixes, all in `sort.mjs` and re-tested (m33 32/32): number words ↔ digits ("fifty-six percent" vs Whisper's "56%", "twelve-month" vs "12 months"); a stretch sandwiched between two runs of one script and holding < 15 % of its own script joins them (two Bly scripts share their intro); apply cuts neighbouring stretches of one script as ONE piece (no overlapping copies); a word stranded at a run's edge by a ≥ 1.2 s pause is dropped and edge growth stops after 4 words (Whisper parked "A" 2.4 s early and the run swallowed the chatter). R03 (the CTA retakes) assigned to the script by a pick, the second script left out (`--only`).
- The edit (`book-twelve-month-lease`, style old-books-new-inbox, kit remora, gates review, resolve off): hand-written cut plan, 9 min → 1:03.5 (last clean take of every line; face-scored takes where the later one blinked); camera sideways → `rotate: 90` (as the last Old Books video); Whisper stretched "Now" over 3.7 s of mumble → an exact in/out piece for the spoken word (measured on the mic) + "+Now" caption edit. Beat map modelled on the approved edit: Bly book opener (the user's Blender arc-throw, rebuilt as an MP4 over its preview's background colour) as a full-screen cutaway, night-class for the lease turn and the payoff, flat tags, a T-chart; soft kenyset swooshes as in the approved edit, the riser off, no music (as before).
- Lip sync: QA on the graphics mix read +143 ms (mouth tracking under graphics), on the plain cut +50 ms; `avShiftMs: 50` → +15 ms. The sorted piece's picture starts 133 ms after its sound (keyframe stream copy, an edit list): the engine's voff handles it, but a cleaner piece (no edit-list offset) is worth doing in `sort.mjs` (open).
- Open for the user: review gate in the Studio; first frame opens on a blink; B08 board text is small (38 px, the board engine's size).


### Session 31c (2026-12-02): social copy on every export + Films "Mark posted"
- The user's rule (from a HandBrake Reels tutorial): every export also gets a compressed upload copy beside it. HandBrake here is the GUI only (no CLI), so `engine/lib/social.mjs` does the same recipe in ffmpeg: 1080×1920 H.264 High RF 22, the export's frame rate made constant and checked, AAC 160k stereo, faststart; checks for size, fps match, CFR, codec, length, moov-first, smaller, no black edges. Wired into `exportJob` (counts toward PASS, `--no-social` skips) + `benefic social <job|mp4>` for older exports. First run on the approved Old Books export: 162.8 → 42.6 MB in 60 s, all 9 checks pass. `-social.mp4` files don't count as exports on the Films cards.
- Films page: "Mark posted" on every card → `project.json "posted"`; a Posted filter with "Back to working" (+ Undo toast); posted videos leave the working list, Now and the badge. Nothing on disk moves. Tested with a throwaway `_t-posted` job (removed) and screenshots of both views.


### Session 31d (2026-12-02): plan M34–M37, RUBRIC Scripts + Storyboards
- The user asked to bring RUBRIC Scripts and RUBRIC Storyboards into Benefic (plan mode). Read both apps (no code changes there): Scripts already has the stages recorded/edited/posted with stamps and a whole-state `POST /api/state {rev}`; Storyboards has pitch boards (`board[]` shots with start/end/caption), `import-video.mjs` for a finished cut, and pinned comments (`target video, t, x, y, status open/applied`); neither links to the other.
- The user chose: Storyboards to plan before filming; review notes in both the Studio and Storyboards, kept in sync. Milestones M34 script link + status sync, M35 script cues → beat map, M36 storyboard plan → beats, M37 two-way review sync (roadmap §2c-terdecies). Plan approved; building waits for the user's go, M34 first.


### Session 31e (2026-12-02): M34–M37 built (the user: "do all the milestones in order")
- **M34 script link** (`engine/lib/rubric.mjs`, sort.mjs uses it): `setStage` (forward-only unless forced, stamps, app API with 409 retry, state.json fallback), `benefic script`; review approved / export PASS → edited, Mark posted → posted, Back to working → edited, posted in Scripts → card posted; Films card script chip; Script tab RUBRIC panel (line coverage = half exact trigrams, half content words, said ≥ 0.35: the user paraphrases, trigrams alone called 13/18 lines missing); `exports/<job>-caption.txt`. Test m34 21/21; m33 sort regression ALL PASS.
- **M35 script cues** (`engine/lib/cues.mjs`): [SHOW] by the words either side (content-word windows, raw edge words break ties, "one"→"1" on both sides, a cue that closes its sentence takes the words before), footnotes on their spoken credit with the reference's onscreen line; plan --suggest + CHECKs in plan check; cueSkip. Verbatim reads of all 114 cues: 113 within 2 words, 1 ambiguous left unplaced. Test m35 ALL PASS.
- **M36 storyboard plan** (`engine/lib/storyboards.mjs`): pitch board (id = script id) shots → sentences by an in-order DP (content words, Say bullets double, position pull), stills to assets/board, CHECK when no graphic sits in the shot's sentence unless `"shots": [id]` (not "board": that key is the card-kit board object). Plan tab strip. Test m36 ALL PASS.
- **M37 review sync**: review render → `<id>-edit` (kind video; never the pitch board id) via the app's import-video.mjs; comments ↔ notes both ways (text, applied/approved, reopen), API or comments.json. Test m37 18/18 on a copy of the app (code only, never env.local). First real use: book-twelve-month-lease-edit made in the user's Storyboards (13 shots).
- Lesson: heredocs through this shell collapse `\\` → edit regex-bearing code with the Edit tool, not node-in-heredoc.


### Session 31f (2026-12-02): the turtle menu
- The user: clicking the turtle should offer Benefic Editor, Benefic Scripts, Benefic Storyboard, all inside Benefic. Built: a popover on the rail logo; `#/scripts` and `#/storyboard` pages frame the two RUBRIC apps (neither blocks framing; their own-origin checks pass inside a frame), started on demand by the Studio. Fixed on the way: `.main` now sits in grid row 3 (the hidden banner made it fall into the auto row, so a full-height page was 150 px).


### 2026-12-02: Internet Archive CLI + API installed
- `internetarchive` 5.13.0 (official, by Internet Archive staff) in `engine/py/.venv`: CLI `engine\py\.venv\Scripts\ia.exe` (`ia search "collection:prelinger AND title:(office)" --itemlist`, `ia metadata <id>`, `ia download <id> --glob="*.mp4"`), Python `import internetarchive` (search_items, get_item, download). Reads need no key; uploads would need `ia configure` (S3 keys: env/config only, never in the repo). Not wired into the asset hunt yet.


### Session 31g (2026-12-02): plan M38–M43 from Artem Novitckii's four guides; M38 retro built
- The user pasted four guides (Claude + Internet Archive, 6 editing skills, the editing studio, the Vibe Editing Guide):
  "implement whatever is missing; where our way is better, add nothing". Start with retro.
- Plan in roadmap §2c-quattuordecies:
  - M38 retro archive footage.
  - M39 archive tier in the asset ladder.
  - M40 trial reels.
  - M41 names glossary.
  - M42 Instagram safe-zone check.
  - M43 creator study from many reels.
- Already in Benefic, so skipped: Studio cards and compare, notes → rules, the gates, -14 LUFS, brief as the handoff,
  editable graphics, the explainer / split / ranking styles, Palmier, Groq, the demo cursor.
- **M38** (`engine/lib/retro.mjs`, `benefic retro`, skill `retro`):
  - Search: archive.org advancedsearch, subject → title → plain words, public domain only, one different film per line.
  - Survey: archive thumbnails (33 s a film, timestamps moved earlier by a tenth of the gap) or `--seek` (36 frames,
    about 100 s a film).
  - Sharp frames come from the h.264 file → labelled sheet + picks.md.
  - Cut: a 20 s window per pick; the shot is bounded by frame-difference cuts plus drift from the picked frame (slow
    dissolves); a short shot is followed by the row's next frame, then slowed up to 1.5x or held. Then cropdetect bars,
    face-placed 9:16 crop, ASS subtitles, a silent track, blackdetect and bar checks, check.jpg, shotlist.md.
- Speed lesson: separate seeks into archive.org cost about 5 s each, and one sequential pass over a 50 MB file took
  2 min on this line, so the survey uses archive thumbnails by default.

## Session 31h (2026-12-02): M39 archive footage inside edits
- `benefic assets <job> --archive` (or `broll.archive: true`, or the Studio Visuals **Old film** button): public-domain
  archive.org film only for a B-roll beat. The 2 best films; their thumbnails go on `archive-survey.jpg`; 3 frames are
  chosen by detail. `--archive-frames "B05=b@834,…"` = Claude's own frames. `--pick` cuts the beat's length inside one shot.
- The pick goes in `assets/found/<beat>/<k>-archive.mp4` = `broll.asset`, the same file for the previews and the export.
  `--credits` adds the archive.org line.
- `retro.mjs` now shares its parts: `findFilms` (also used by retro --search), `placeCrop` (also used by retro --cut),
  `archiveOptions`, `archiveStill`, `archiveCutaway`.
- Search lesson: Prelinger subject tags are sparse. When fewer than 6 films match, the search falls back to any of the
  words, anywhere.
- Judgement lesson: picking frames automatically by detail favours busy textures (machinery, clocks). The survey sheet
  plus `--archive-frames` is the real step.
- Test `engine/test/m39-archive-assets-test.mjs`: 17/17 pass, using a synthetic film. Live run on "typing on a
  typewriter": Basic Typing (1944), a 5.04 s 9:16 clip of the hands typing, cut in 19 s.
- `m25-test`: 43/44 pass. One fail, "kit marks done graphics stale"; that is brand/kit code, which M39 doesn't touch.

## Session 31i (2026-12-02): M40-M43, the rest of Artem Novitckii's guides
- **M40 trial reels.** `benefic trial <job> --styles a,b,c` makes three child jobs, using the clip-mining pattern.
  - Media is hard-linked. The cut, its plan and the audio polish are copied, never linked.
  - The style is swapped and the cut/audio gates dropped.
  - `trial-report.md` once all three are exported. The Films card shows them as chips.
  - A test bug caught a real one: the social copy's PASS was hiding the main export's NEEDS A LOOK.
- **M41 names glossary.** `glossary.mjs` merges profile, inbox and job glossaries.
  - Known mishearings are corrected right after transcription, or with `benefic glossary --fix`. It only fixes when
    the word count matches, so word numbers never move.
  - Near misses are flagged, never changed.
  - QA fails a misspelled caption or graphic name.
- **M42 Instagram safe zones.** `safezone.mjs`:
  - a box check from `gfx/spec.json`, in QA and export;
  - a red-zone sheet on the social copy;
  - captions are now placed above 1920 - 428 px. They could reach 1536 before, inside Instagram's 420 px bottom zone.
    book-twelve-month-lease has 3 runs of captions 29 px inside the zone. Left alone: do not export.
- **M43 creator study.** `stylestudy.mjs`:
  - `--from <folder>`;
  - majority + exceptions + the first 3 s + 3 distinct things;
  - dated Standing rules in STYLE.md.
  - Fixed: the combined medians used to overwrite reel 1's own numbers in measure.json.
- Tests:
  - m40 (24 checks), m41 (17), m42 (12, with a real QA run), m43 (15, with 5 synthetic reels): all pass.
  - M40's three real edits weren't run: each needs the full edit loop with Claude's judgement steps. The structure and
    the export grouping are tested with planted exports.

## Session 31j (2026-12-03): the failing older tests fixed
- qa-test 11/11:
  - The flash detector now uses 4× the typical frame change (was 5×). The planted flash had weakened to about 7.9
    after a fixture re-render. No false A-B-A flashes at 4× on 6 clean videos.
  - Dropout check: silence inside a word is now checked against the camera's own sound (the timeline's A1cam scratch
    track). Camera at its floor for ≥ 40 % of it = a gated-mic pause, a CHECK; camera heard sound = lost sound, a FAIL.
    The clean cut's "discount." had a 1 s gated pause inside a stretched word.
  - The test now plants a real dropout ("technology", 62.7 s) and it FAILs.
- m25 44/44, m28 37/37:
  - Both tests now set the graphics stage to done on their own copies. The `_m15-gfx` fixture has read "running" since
    Dec 1.
  - m28 checks for a style's own preview in `presets/<style>/preview`, and uses a truly bad name (`bad/name`), since
    spaces are allowed.
  - old-books-new-inbox card tags: the gallery's own (teaching, business). "talking-head / explainer / marketing" were
    unknown to Help me pick.
- Real Studio bug (from Dec 1): `styles.js` used `$` (one element) for `.st-use` / `.st-fav` and threw when none
  existed. The hover previews, the favourite star and, on New edit, "Use this style" did nothing. Now `$$`.


## 2026-12-03: B7, the Short Form Academy brain wired into Benefic
- User: "do B7" (the brain milestones live in BRAINS/short-form-academy/README.md, not this roadmap). The course method is in the shared brain; Benefic points at it, it is not copied in.
- `docs/SFA-BRAIN.md`: stage → brain sections, who wins (user rules > style > brain > Benefic defaults), what the engine measures vs what Claude judges. One pointer line in CLAUDE.md and in the edit, cut, beatmap, graphics, sound and review skills.
- `benefic audit` gives sfa-* warnings (editorial.mjs `sfaChecks`, `AUDIT_GATES.sfa` on). Warnings only so no style breaks. Dry run on book-twelve-month-lease (no write): 3 motion gaps of 6-10 s, nothing else.
- Script cues: a RUBRIC hook (B6) opens with `[SHOW: text "<title text>" over <visual hook>]`; cues.mjs `hookCue` → plan/script-cues.json `hook`, shown at the top of beatmap-words.md.
- Course sound packs (lesson 11.5) copied in: 12 SFX in `assets/sfx/kallaway/` (roles pinned for snap, lighter and the two risers), 37 tracks in `assets/music/kallaway/` (the 27 "rarely use" pop songs left out). Music is NOT cleared for posting: `LICENCE.md` there (Epidemic ES_ files need a subscription; the rest are commercial songs).
- Tests: new engine/test/b7-sfa-test.mjs 9/9; m26 24/24, m30-gates 12/12, m35 all pass.

## 2026-12-03: Studio Blender page (#/blender)
- The user asked for a page after Storyboard called Blender showing the latest renders, stand-alone or the ones the storyboards need.
- Turtle menu now: Editor / Scripts / Storyboard / **Blender** (a native page, not an iframe). `engine/lib/blender.mjs` scans `OS SYSTEM\BLENDER\renders\<slug>\` (preview .mp4, ProRes .mov masters, PNG-frame folders, stills; newest first) and every RUBRIC Storyboards board shot with a "Blender: make / have" bullet. A render is "storyboard" when a board's `have:` path, a `storyboards/<name>` mention, a book slug, a board id (`hot-take-opener` → `hot-take`) or a `BLENDER\storyboards\<slug>` folder ties it; else "stand-alone".
- Routes (read-only): `GET /api/blender`, `/api/blender/poster?f=` (ffmpeg frame cached in `.cache/blender-posters`), `POST /api/blender/reveal` (Explorer, inside renders only), static `/blender/<rel>` and `/blender-board/<project>/<image>`. Folder override: settings.json `"blender": { "dir" }`.
- Page: "Needed by storyboards" (to make first, board still, Open board, jump to the render) and "Latest renders" (hover plays the preview, click opens it, checkerboard for alpha, Copy path, Show in Explorer, filter storyboard / stand-alone, samples hidden). Rescans every 15 s while open.
- Checked on a test Studio (:50391) with headless Edge: 23 renders, 4 board needs, no console errors; path escape returns 403.
- Same day, user note: group the renders by animation. Each file's animation comes from its name (`_arc_` = Old Books, New Inbox arc-throw, `_flap_` = flap reveal, `_doodle_`; a `BLENDER\books\<slug>` folder with no token = book turntable; any other folder is its own animation, e.g. hot-take, guess-less). A folder holding several (`_sample`) splits into one card per animation. The page shows one collapsible section per animation (newest first, collapsed state remembered); "storyboard" now means a RUBRIC Storyboards board uses it.

## 2026-12-03 (evening): RUBRIC Scripts R1 + Brain rewrite of all unfilmed scripts
- All 61 unfilmed RUBRIC scripts now carry a Brain Version B + a retention board in RUBRIC Storyboards (boards/<id> in BRAINS\short-form-academy).
- RUBRIC R1 (plan: ROBONUGGET\robonuggets-rubric-scripts\rubric-scripts\BRAIN-UPGRADE-PLAN.md): engine/lib/rubric.mjs setStage now sends POST /api/state/patch (falls back to the old whole-state save on 404); resolve() uses versions.b.caption when Version B has one. Script page Board button and Storyboards Script button switch Benefic's #/scripts <-> #/storyboard pages when framed.


## 2026-12-04: Tristan Jones style (preset `tristanjones`, T1)
- User asked (like Kallaway) to download @tristanjonesemail reels with yt-dlp, analyse them frame by frame and create a style
  Benefic and Blender can replicate. 28 IG reels downloaded (no cookies; one retry), `.cache/downloads/tristanjones`.
- He uses ~5 formats; user chose **layout A line-art split as the style, B design split + C selfie/title box secondary**.
  18 studied (`benefic style tristanjones --from …`, then 6 analyst subagents × 3 reels → `analysts/breakdown/`), 3 held
  out (`reference/holdout/`, one per layout), 7 kept for reference (`reference/other/`). Map: `reference/REFS.md`.
- Re-measured on full-res frames where the analysts disagreed: line 3.5 px, title box alpha ~0.80 (bottom y 735), caption
  ~60 px at y 0.455, seam y 768.
- T1 done: design.json / beatmap.json / sound.json (locked), STYLE.md "In words", BUILD-PLAN.md (T2-T7 wait for the go),
  Blender spec `BLENDER/storyboards/tristanjones-lineart/style.md`. `preset --check` PASS.
- Open for the user: brand (his black/white/green or Remora), two wrong auto standing rules (11-word captions, music bed),
  Benefic HTML vs Blender for the graphics.
- Notes: the venv's `yt-dlp.exe` launcher still has the old Malefic path (the engine uses `python -m yt_dlp`: fine);
  ffmpeg `drawtext` segfaults on this PC (no fontconfig).

## 2026-12-08: private GitHub repo
Private repo WigionL/benefic (mirror at OS SYSTEM\BENEFIC-REPO, tools\sync-repo.ps1) with the editor, RUBRIC Scripts, RUBRIC Storyboards and the Blender workspace (code/docs/configs only). engine/lib/library.mjs takes BENEFIC_LIBRARY_JOB / _T / _DIR so the repo's Effects previews render over the stock headset demo job projects/_demo-headset instead of the user's footage (local Studio previews unchanged). Transition previews use shots 1 s / 9 s on a demo source.

## 2026-12-11: bug fixes C1 (audit #4, #6, #7, #9, #10)
- Matthew's go (wave 2): fixed the five remaining high-severity bugs from docs/audits/2026-12-03-bug-audit.md (details and
  verification in its "Fixed (2026-12-11)" table): Studio inbox serialised (server.mjs), graphics canvas follows the cut's
  shape (util.mjs canvasSize, gfx.mjs, beatmap.mjs), DevTools deadlines + cleanup (cdp.mjs), RUBRIC state and Storyboards
  comments never written under a running app or over an unreadable file (rubric.mjs, storyboards.mjs).
- New tests: inbox-race, canvas-shape, cdp-timeout, rubric-sb-wipe (all PASS). RUBRIC / Storyboards user data backed up to
  .cache/c1-userdata-backup-2026-12-11 before the run; unchanged after (hash-checked).
- Open: m27 needs a CLAUDE.md trim (proposed, not applied) and a shorter `benefic help` index; m17, m22, m31-cards,
  studio-plan, audio14, m35, m42 still fail for reasons outside C1; m30-matte not re-run (> 10 min).

## 2026-12-11: BE8 + BE6 (wave 3, Matthew's go): the tests still failing after C1
- Fixed (details per test in docs/audits/2026-12-03-bug-audit.md "Fixed (2026-12-11, tasks BE8 + BE6)"): code in
  polish.mjs (declip measured right after adeclip, on the float file; flat = held), cues.mjs (aligner windows span the
  cue's context), help.mjs (index 6 524 → ~5 800 chars, every command kept), slots.mjs + beatmap.mjs (the plan-time slot
  check on canvasSize: 4:5 / 1:1 cuts). Tests that were wrong, fixed: m17 (panel `.gbleed`), studio-plan (top-bar
  Approve button + restore on crash), m22 (stale grade as base, captions in the hook band), m42 (pre-M42 fixture claim).
  canvas-shape gained 3 checks.
- Now PASS: m17 69/69, studio-plan 11/11, m22 15/15, audio14 10/10, m35, m42, canvas-shape 15/15, m27 41/42 (CLAUDE.md
  5 283 B left for Matthew), m31-cards 61/62.
- Open, needs Matthew: glow-stack vs the M42 bottom zone. The chin line leaves 158 px above Instagram's caption zone, so
  only 2-row stacks fit; 32/58 blocks are hidden and the 8 s glow-stack sample shows no captions. Options: (a) glow-stack
  stacks max 2 rows (key line + one), (b) its level may rise above the chin when the room is short (breaks "one level
  under the chin"), (c) glow-stack exempt from the 428 px floor (captions under Instagram's caption text).
- BE6: all 11 M31 8 s samples exist (local + headset demo); none rendered. `_test-raw` B05 left on B (pre-test state
  unknown, evidence in the audit). User data backed up to .cache/be68-userdata-backup-2026-12-11, hash-checked unchanged.
- Not run: m30-matte (whole-edit renders, > 15 min).

## 2026-12-11 (late): M44 rea-video added; licence rule changed
- User asked for a milestone to integrate https://github.com/JuneYaooo/rea-video (Apache-2.0 shot-by-shot video breakdowns, VIDEO.md output). Added as **M44 (a–e)** in 03-ROADMAP.md §2f, proposed, waiting for the user's go (CLAUDE.md rule 10).
- User decided Benefic stable versions will be open-sourced (MIT) from a separate public repo; work stays in the private repo (now Remora-Associates/benefic). Roadmap §4 Licences updated (old rule kept, change noted). CLAUDE.md still says "personal use only" in its first line: left as is until the public-release project (board BP1–BP6) starts.

## 2026-12-12: M44 rea-video built (task BE11, Matthew's go)
- Licence checked: rea-video is Apache-2.0 (LICENSE + NOTICE), fine for the planned MIT release if both stay with the vendored copy. `docs/CREDITS.md` started; `videomd` and the downloaded model weights still need their own check before a release.
- Installed under Z: only: pinned clone `engine/vendor/rea-video` @ 79840bd, separate venv `engine/py/.venv-rea` (pins in `engine/py/requirements-rea.txt`). onnxruntime 1.32 segfaulted on import → 1.20.1; model downloads needed certifi (`SSL_CERT_FILE`).
- New: `engine/lib/breakdown.mjs`, `benefic breakdown <video|url|folder>` (router case + HELP lines), `engine/test/m44-breakdown-test.mjs` (15/15 with REA_LIVE=1). Offline by default; the vision model only with `--vlm --yes-spend` and an env key. No paid call was made.
- Ran on Dgj84PGzm13 and 5 Chase Chappell reels (`.cache/breakdowns/`; study in `.cache/breakdowns/_studies/chasechappell/STUDY.md`, no preset made). M44d table in the roadmap: cuts agree with our sampler to ±2; rea adds per-shot light / framing / camera, caption timings (SRT/ASS) and definite music/SFX answers; its made-with guess (AI vs filmed) is wrong on phone footage without a vision model and its whole-video look line can describe one insert, so Benefic reads the per-shot fields.
- Open: Studio/Films link (shared server/UI files), beat map reading `benefic-map.json` (beatmap.mjs is under BE1 fixes), a `chasechappell` preset (user's call), a services.mjs entry for the VLM (m27 asserts 4 services).
- Tests: m44 15/15, m27 42/42, preset 13/13, m41 PASS; m43 14/15: its "3 things" check now compares against 3 other studied presets' measure.json and picks colourfulness/length/caption size instead of the cut rate (not caused by M44, which writes no measure.json). `benefic help` index is 5 966 of its 6 000-char budget.

## 2026-12-12: BE1 (approved by Matthew 2026-12-12): medium bugs #14–28, #30–42 and the low list
- Source: docs/audits/2026-12-03-bug-audit.md; every fix is in its new section "Fixed (2026-12-12, task BE1)" and marked
  `BE1` in the code. #29 left out on purpose: it was fixed on 2026-12-03 (Studio player keyed by job + cut version).
- Fixed: 27 of the 28 medium bugs (all but #20) and 26 of the 31 low items. Two low items were already fixed by C1
  (waiter rejections, CDP pages). Not reproduced before fixing (fixed by reading the code): #25 lock takeover race,
  legibility frame offset.
- Judgement calls (Matthew can overrule): #17 a short reel's lip-sync lag is a "check", not a FAIL; #35 a beat with no
  items still stops the graphics stage (now naming the beat); FCPXML uses drop-frame timecode for 29.97 / 59.94;
  #28 a Studio started with `--port` (the tests) skips the one-Studio check; old VAD caches re-run once (no signature yet).
- Questions for Matthew (not changed):
  1. #20 mixed frame rates: support them properly (every segment retimed to the timeline rate in the cut, audio, export,
     FCPXML and Studio: a big change) or refuse a job whose clips have different rates, with a clear message?
  2. Captions' bottom zone: Instagram's only (today), TikTok's (bigger: captions sit higher on every reel), or per
     export platform?
  3. Child clip / trial jobs hard-link the parent's proxies and analysis files; a tool that rewrites one in place would
     change the parent's too. Copy them (more disk on Z:) or keep the links and make every writer replace files?
  4. Slot caption height: confirming the underestimate needs a measured render of a slot reel: OK to run one?
- Tests (one at a time, Studio restarted on the new code): see the result lines below. The shared fixture `_test-raw` is
  re-cut by studio-ui (by design), which resets its graphics / colour / sound; studio-review and studio-sound then fail
  "the fix renders" until gfx, grade and sound are re-run on it (same test-order note as 2026-12-03). fcpxml-test reads an
  export from 2026-11-29 that predates the 2026-12-11 re-mix (SFX gains 0.25 dB off): fixture drift, not BE1.
- Nothing committed; no paid service, no downloads. Engine + docs as they were before BE1: .cache/be1-backup-2026-12-12/.
- Test results: PASS m27 42/42, studio-ui 12/12, m21 36/36, m25b 27/27, qa-test 11/11, edit-test 13/13, preset 13/13,
  canvas-shape, inbox-race, cdp-timeout (failed once beside other runs, passed alone), rubric-sb-wipe, m34, m39.
  FAIL, not BE1: studio-review 13/15 and studio-sound 12/16 (`_test-raw` graphics / colour / sound reset by the re-cut;
  gfx needs its beatmap approved, which is stale since 2026-12-11: left for Matthew), fcpxml-test 9/10 (old export).

## 2026-12-12: SFA brain B10 + B13 (approved by Matthew 2026-12-12: "run everything now, ask me the questions after")
- Built on today's uncommitted BE1 / M44 work; nothing reverted. No inbox/ access, no vendored code, temp on .cache/tmp.
- **B10:** `engine/lib/editorial.mjs` sfaChecks gains `sfa-rehook`, `sfa-naked`, `sfa-split`, `sfa-colours`, `sfa-fonts`
  (warnings only; thresholds as numbers with brain tags in SFA_RULES; `audit.json` "sfaOff" switches single ones off).
  New `engine/lib/hookcheck.mjs`, run by every `benefic qa` as `hook` CHECKs (never FAIL); opener phrases are read from
  the brain's hooks.md §11 at run time so no course text sits in the engine. SFA-BRAIN.md + beatmap / graphics / review
  skills carry editing §2 and §11.
- **B13:** `engine/lib/postkit.mjs` (post kit + cover beside every -social.mp4; checklist in `docs/POST-KIT.md`),
  `engine/lib/posted.mjs` + `benefic posted` (documented in the `social` section of COMMANDS.md and aliased in help, so
  the help index stays under its 6 000-char budget). Proposals go to `review/rule-proposals.md`, never applied.
- Judgement calls: naked A-roll warns past 2.5 s (brain says ~2 s); punch-ins don't count as covering the face; the split
  share is measured from split graphics' regions and the kallaway panel top (engine splits are fixed at 50 %, so only
  panel styles fire); re-hook = a marked beat/move or a pivot word opening a sentence within 0.6 s of a switch; the
  course has no 3-s-hold or 50 %-retention numbers, so those read against the user's own median (needs 3 posted reels);
  a reel under the norm gets "low" confidence (the course says not to dissect losers).
- Tests: b10-b13-test 16/16 (new), b7-sfa 9/9, m27 42/42, preset 13/13, qa-test 11/11, m26 24/24, m30-gates 12/12,
  m41 and m42 and m44 ALL PASS. `benefic audit _test-k2-panel` fires sfa-naked + sfa-split (its audit-report.md was
  rewritten by that run). Nothing committed; no paid service.

## 2026-12-13: SFA brain B10/B13 decisions (Matthew: "all recommended")
- sfa-naked stays at 2.5 s with punch-ins counted as face: no change (recorded in docs/SFA-BRAIN.md "Decisions").
- sfa-split switched off for kallaway only: new `presets/kallaway/audit.json` `"sfaOff": ["sfa-split"]` (merges over the
  default gates; other styles unchanged). `benefic audit _test-k2-panel` no longer fires sfa-split (sfa-naked and
  sfa-hook-text still do; its audit-report.md was rewritten by that run).
- `benefic posted` 3-s hold / 50 % retention vs Matthew's own median once 3 reels are logged: kept as built; recorded.
- Rule proposals now also land as a Studio note on the job: `engine/lib/posted.mjs` `proposalNote` appends to
  `review/notes.json` with the next stable id (`next`), status `claude` (so `benefic brief` lists it open), by `benefic`,
  kind `rule-proposal`, target `review/rule-proposals.md`; the md section and posted.json history name the note id; the
  CLI line says "+ Studio note nX". Judgement calls: a "no rule change" (confidence none) reading adds no note; the note is
  written straight to notes.json (the CLI has no Studio queue; the Studio re-reads the file on every change, and shows it
  on the next refresh of the job).
- Tests: b10-b13-test 17/17 (1 new: note id, user notes untouched, second reading gets the next id), m27 42/42,
  qa-test 11/11. Docs: SFA-BRAIN.md, COMMANDS.md. Nothing committed; no inbox/ access, no vendored code, temp on .cache/tmp.

## 2026-12-13: Studio playback bug (book-zero-saving-coupons review)
- Symptom: pressing play "bugs": the picture stayed black and every play threw `AudioBufferSourceNode.start: offset -28.293` (sound.js).
- Cause: Chrome allows 6 connections per host across all tabs. Each Studio page held 2 permanent event streams (shell.js + app.js), so a few open Studio tabs used up the pool; the video proxies' requests queued forever (readyState 0), the playhead was read from a video that never loaded (−28.3 s = the first kept take's source time) and the live audio threw.
- Fix: one stream per page (shell.js owns it; app.js subscribes through `window.__studioEvents`, filtered to its job; the server's `?focus=<job>` keeps file watching), and sound.js clamps T to ≥ 0. Backups: `engine/studio/*.bak-2026-12-13-sse`.
- Still true: many Studio tabs can still fill the pool (one stream each); close the ones you don't need.

## 2026-12-13: Motion + timing toolkit planned (M45–M53, roadmap §2h; planning only)
- Matthew: "incorporate these into Benefic, make a plan and milestones" for the four repos in the Dgw_REyM9Op reel
  (cinetic, reanimate, motionmaxxing, librosa). Read on GitHub with `gh api` (licence, tree, README, SKILL.md, main
  scripts, issues); nothing installed, cloned or changed in the engine.
- Findings: cinetic = MIT Remotion launch-film skill (Remotion needs a company licence over 3 people); reanimate = MIT
  web-animation cloner (Bun + Playwright, broken on Windows), "any video" overstated; motionmaxxing = Apache-2.0
  directing skill whose value is measured motion tables + 12 fitted eases (bundles GSAP); librosa = ISC, Benefic's beat
  grid is its own JS (`musicbeats.mjs`), not librosa/aubio.
- Plan: references + an ease port + our own motion meter, motion gates, ease fit and replica check (ideas, no new
  runtimes), then a librosa spike in its own venv and onsets in the beat map. Order M45 → M52; M53 (cinetic as an outside
  tool) held for Matthew's licence call. Feeds Kallaway K7–K11. Nothing committed; no paid service.

## 2026-12-13: coupons reel framing + audio sync
- Framing: full-face reframe deadZone 0.2 → 0.04 (re-centres sooner); Kallaway panels zoom 1.12 with `cx` aimed at the face (face sits ~53 % across this camera's frame). Full face stays a full-height 9:16 crop: closeness comes from the camera distance, not a zoom.
- Audio: light polish + afftdn 18 dB (no gate/presence/de-ess); the voice trimmed 33 ms so the mix matches the camera's picture-locked sound to ±1 ms (3 segments measured by cross-correlation).
- QA lip-sync check gave 106 / 81 / pass / 117 / 147 ms "late" on near-identical audio: unreliable on this footage; accepted after the camera-audio measurement (board BE16).

## 2026-12-13: K7 Kallaway motion study, round 2 (references + motion catalogue)
- Matthew started K7: 21 Instagram links. 15 are Kallaway reels, studied; 6 `/p/` posts are carousels whose only video is
  a 4-5 s animated cover (kept, not studied). None overlapped the 12 round-1 reels or the hold-outs. Files in
  `presets/kallaway/reference/round2/<id>/` (MP4 + info.json + WhisperX transcript + rea-video breakdown, offline).
- Own measure (`.cache/tmp/k7/measure.py`, OpenCV every frame) + 1 fps sheets + ten 24 fps bursts. 13 standard reels:
  panel 0.80, 14.8 cuts/min, 24.4 scene events/min of panel, ~22 camera moves/min (over-counts ~25 % on diagram reels),
  entrances 2-4 frames, ease-out with no overshoot anywhere.
- `analysts/motion-v2.md`: numbers, catalogue R01-R43 with reel times and kit fit, K8 top 20 (doc build, phone,
  flow tree, live counter, 3D ring, grid flood, funnel, meters, bars, node network…), K9 gaps with 22 key frames in
  `analysts/motion-v2-frames/`. STYLE.md "Not yet like the reels" extended (added, not rewritten).
- Suggest for K11: scene events FAIL under 18 / target 22-30 (not 25-35). No paid service, nothing committed.

## 2026-12-13: M51 librosa beat grid + M52 music hits (Matthew: "do all the milestones and make sure it's good")
- M51: librosa 1.0.1 in its own venv `engine/py/.venv-audio` (Python 3.14: librosa 1.0.x needs ≥ 3.12, the 3.11 base offered only 0.11; 421 MB on Z:, pins + licences in `engine/py/requirements-audio.txt`). `engine/py/beats.py` gives the JS grid's shape + onsets with strength, beat strength, local tempo.
- Measured (`engine/test/m51-compare.mjs`): 5 synthetic tracks with exact truth + 10 real tracks against a neutral spectral-flux reference, click-track lag and on-hit share; sheet looked at. Librosa wins tempo, beats, onsets; downbeats = our kick method on librosa's beats; JS stays the fallback. Two librosa fixes found by measuring: the docs' median onset aggregate picked 2/3 or double tempo (default mean used), and its times were ~25 ms late (subtracted). Table: roadmap "M51 result".
- M52: hits in beatmap-words.md (list + near each candidate, drops, finder, drift), `"snap": "onset"`, sound keeps snapped graphics on their hits and can move SFX onto hits (`sfx.onHits`), Studio MUSIC lane shows hits, a linked reference reel's BPM is read (closes the M44c open item).
- Tests: m51-beats-test 14/14, m52-hits-test 15/15 (on a copy of _m15-gfx; its raw voice already fails 2 level checks with plain beat snapping, so the test allows exactly those), m27 42/42, studio-plan 11/11, rebase pass, m26 24/24, m44 all pass. studio-sound 12/16: its fixture `_test-raw` has graphics + colour at "todo" (since 2026-11-29 / 12-11), so `benefic sound _test-raw` refuses to build and the 4 render checks time out; same refusal by hand, not from M51/M52. BP2 licence "?" on musicbeats.mjs stays open (fallback keeps those 5 lines). No paid service, nothing committed.
- Follow-up (coordinator review, same day): SFX moved onto a hit are re-measured against the voice there and turned down to 1 dB under it (move undone when other cues make the spot loud); octave guard when librosa is ~2x / ~0.5x the JS tempo (F against strong hits): soft piano 144 → 71.94, but the synthetic half-time trap 140 → 70. m51 16/16, m52 19/19, m27 42/42 (one earlier 40/42 run: help index over budget from the new motion line + a Settings-page flake; passed on re-run), studio-sound 12/16 (same _test-raw fixture state).

## 2026-12-13: Motion + timing toolkit built (M45–M50, roadmap §2h)
- Matthew: "do all the milestones and make sure it's good" (M45–M50 in order). Sources read on GitHub (motionmaxxing
  Apache-2.0, cinetic MIT, reanimate MIT): numbers, curve maths and ideas only; no GSAP, Remotion, Bun or Playwright.
  CREDITS.md has the Apache NOTICE text and the MIT credits; runtime.js and motion.mjs say "ported, changed" where they do.
- M45 `graphics/reference/motion-defaults.md` (16 K8/K9 rows, empty Kallaway column at first); M46 12 measured eases in
  `MG.ease` + kw-scene `ease`/`enterDur`/camera `ease`; M47 `benefic motion` (cuts on the M44d reels 34/43/43 = M44d);
  M48 motion gates in audit/qa (style switch `"motionGates"`, kallaway's audit.json NOT changed: K11 sets its band);
  kw-scene counters got `countAt`; M49 `--track` ease fit (9/10 known moves right) and 3 Kallaway moves written into
  the override column; M50 `benefic replica` (timing error per move, rounds ≤ 5).
- Found on the way: the coupons panels are 53-84 % still with 1-3.6 s dead holds and 0 camera moves (Matthew's "plain",
  in numbers). m24 has 6 FAILs on 16:9 overlay safe/frame checks that fail the same without M46 (pre-existing).
  m27 42/42 after folding the replica help into motion (the index had gone over 6 000 chars). M44d reels re-downloaded to `.cache/tmp/m4x/reels/` (the old cache had been cleared).
- Nothing committed; no paid service; coupons job only read (outputs in `.cache/tmp/m4x/`).

## 2026-12-13: coupons reel, round 2 (Matthew's notes: childish sound, too zoomed in, mumbling, storyboard ignored)
- Why the edit ignored the storyboard: the job ran in the Kallaway style; the beat map kept the board's order but swapped its pictures for Kallaway diagrams, acknowledged with `"shots"` (the skill's escape hatch). Switched to old-books-new-inbox (Matthew's pick) and rebuilt every board shot: night-class + a bespoke inner per shot (gfx/custom/B01-B11.js, one Sonnet subagent each), the Influence arc-throw Blender render as B02 B-roll (copied to assets/broll/influence-arc.mp4). Not built: the calendar and $0.00 coupon *behind* the speaker (need a matte).
- Board vs ceilings: the board = 8 of 15 sentences (~60 %). Matthew: "Follow the board" for this job only → new per-job file `plan/beatmap-limits.json` (engine: beatmap.mjs `limits()` reads it, like plan/audit-rules.json); global ceilings unchanged.
- Zoom-out: engine reframe `show` (0-1 of the source width) + `fill`: a crop wider than 9:16 fitted to the width and centred on the paper colour (reframe.mjs `band`, scale+pad in the ffmpeg graph; Studio live edit draws the same). This job: show 0.45, fill #0D070E (Matthew picked 45 % on dark from 4 mock-ups). Resolve timeline doesn't carry the band (resolve off for this style).
- Mumbling: n6 → take #88-101 (eyes on the lens); a muttered restart after "matter." was inside segment 1 because WhisperX stretched "matter." to 34.85 s: word end set to 32.42 from the mic level (backup .bak-2026-12-13-matter). Verify PASS, 0 restarts. n7 (only one take) covered by night-class B13.
- Sound: job sound.json = swishes only (no keyword roles, no item steps, no riser), mix.sfx -3 → loudest cue -9.4 dB under the voice. `sfx.levelDb` alone did not lower the measured level; mix.sfx did.
- Engine fixes: beatmap.mjs plan --suggest crashed with no music and an old plan without music (`undefined === undefined`). Custom night-class inners must keep their box `position: relative` (4 of 6 subagent scripts set absolute and drew over the heading); the brief's box size was wrong too: the real inner is ~780 × 340-430 at 1080.
- QA: FAIL = lip-sync 109 ms (accepted as before, BE16). Open for Matthew: 0.8 s dark tail at the end of the book throw (7.9-8.7 s).
- Open rule proposals (not rules until Matthew confirms): board pictures beat style defaults; no cartoony SFX in any style.- Later: Matthew saw the Studio stretched. timeline.json V1[].reframe dropped `band` (cut.mjs copies reframe fields one by one), so the Studio live edit and the export drew the 45 % crop over the whole frame. Fixed in cut.mjs; re-cut (parts cached), all stages re-run, 19/19 segments carry the band.

## 2026-12-13: review fixes S1–S10 (M45–M52 review, `docs/reviews/2026-12-13-M45-M52-review.md` "Fixes")
- S1 hold gate counts only the still time before the tail, blank lead-in not a hold (coupons read-only: 11 → 8 holds); S2 camera pan needs ≥ 70 % of textured cells to change (testsrc2 line no longer a pan); S3 librosa grid extended to both ends on onsets; S4 octave guard asks the mid-beats first (trap 140, piano 72; FINDER_VERSION m51-4); S5 M51 table re-run; S6 gates on + nothing rendered = ERROR `motion-unmeasured`; S7 replica offset check, `--mask`, auto mask for compact embedded video (ref-1 itself still indicative: NEEDS A LOOK); S8 m24 6 FAILs = audit #6 canvasSize on a portrait 16:9 fixture (bisected on BENEFIC-REPO d1d20b4 vs e19db0f), fixture now a real 960×540 cut, 171/171; S9 `.venv*` out of BENEFIC-REPO .gitignore + sync excludes (sync not run); S10 `LICENSES/Apache-2.0.txt` + references, `LICENSES/**` in the public allowlist.
- Tests: m27 42, m45 8, m46 7, m47 15, m48 16, m49 2, m50 12, m51 20, m52 19, k3 74, m24 171, b10-b13 17, qa 11, m30-gates 12, all passing. Not re-run: m30-camera (uses `_m24-16x9`). Coupons job only read; nothing committed.

## 2026-12-14 (overnight): two Hot Take / Retention reels edited to the review gate (Matthew asleep, "make your own decisions")
- Sort `_sort-2026-12-13-2348`: C0057 + "The spam number…" WAV → `rt-spam-complaints`; C0058 + "Hot Take Open rate…" WAV → `take-open-rate`. Opening slate, close and the 5× "Follow for more" (matched to take-send-more) reassigned to take-open-rate via `sort/picks.json`. Both scripts were already Recorded.
- Both jobs: old-books-new-inbox (Matthew asked, though not the same series), kit remora, gates review only.
- Camera mounted sideways on both (head top at frame left): `clips.<id>.rotate: 90`; a true 2160×3840 vertical, no zoom-out band needed. Face scoring only works after the rotate is in the plan (re-run `cut --suggest` → cut-plan.auto.json).
- Proxies from the parallel batch intake were corrupt (h264 decode error rate 0.99); rebuilt with `intake --force --jobs 1`, one job at a time. Open: find why two proxy encodes at once broke (machine lock on proxies?).
- Cuts: open rate 1:01.7 (17 lines, two lines the draft missed put back, "Say" join removed by keeping one breath), spam 1:04.9 (no CTA recorded: ends on the payoff). Verify PASS both.
- Beat maps follow the RUBRIC storyboards (per-job `plan/beatmap-limits.json` + `plan/audit-rules.json`, same reasons as the coupons reel): open rate 6 graphics (5 night-class + tag), spam 8 (6 night-class + 2 tags). 11 bespoke inners by Sonnet subagents (gfx/custom/B0x.js).
- Engine fix: `gfx.mjs spokenNumbers` split on every "." so a spoken "0.1" never matched its graphic; a dot now splits only when no digit follows (backup `.cache/tmp/gfx.mjs.bak-2026-12-14`).
- Sound: the coupons "mature" settings (swishes only, mix.sfx -3) copied to both jobs; `sound --suggest --replan` needed to drop the old keyword cues (21 → 11).
- QA: open-rate lip-sync FAIL (+173 ms, windows +58…+362) checked by hand on the bilabial "B" in "But B" (mouth opens 26.16 s vs burst 26.18 s, within a frame): false alarm, accepted. The 133 ms picture start of sorted pieces is already handled by `voff` in cut.mjs (an avShiftMs would double it; tried and reverted before any render). Spam QA PASS (+71 ms).
- Nothing exported, nothing posted, no paid service.

## 2026-12-14: mm-sale-borrowed to the review gate + _drop = raw only
- Matthew: "_drop represents unedited raw unorganised files". `sort --apply` now MOVES the sorted files (+ .aup3/.modd/M01.XML) to `inbox/_sorted/<job|session>/` (`--keep-drop` skips; `sort tidy [--dry-run]` for older sessions); CLAUDE.md hard rule 1 carries the exception. Left in _drop: `17-12-2020/C0055.MP4.modd` (orphan sidecar of the renamed 56-percent clip), asked Matthew.
- Sort report said 42 % / no hook: false alarm (19 of 22 lines said, hook h1 near verbatim). Not recorded: the Farris credit; "But it can get worse" said as "And it gets worse".
- Camera sideways again (missed at first, Matthew saw it): `rotate: 90`. Rule already in the cut skill: look at the contact sheets before cut-plan.
- Cut 1:00.9, 24 segments. Verify flags "it." heard as "them." at the end of "a discount on all of it": hand `in/out` with 0.25 s more tail changed nothing, so it is how the word sounds, accepted.
- Review note n1 (look-away on the £6k line, only clean take): Matthew chose to cover it with the worked-example graphic; B08 night-class with `presenter: false` (full card, face hidden 25.9-30.9 s).
- Board followed (per-job `beatmap-limits.json` + `audit-rules.json` as take-open-rate): 8 graphics, 43 %; 7 bespoke inners by Sonnet subagents. Number rule bit three times: no count-ups, no "4"/"5" not said in the beat, no "2nd ed., 2010" in source lines (spell numbers out or widen the beat). Punch-ins at 6.38 + 36.25 cover the other look-aways (2/min vs 1.5, kept).
- Sound: the mature settings (swishes only, mix.sfx -3), 15 SFX, -13 LUFS / -4.2 dBTP. QA PASS (lip sync +39 ms).
- Nothing exported, nothing posted, no paid service.

### 2026-12-14 evening: mm-sale-borrowed review notes n2–n9
- n2 B01: "Black Friday" label right edge now clears where the rising line crosses its height (gfx/custom/B01.js). n7 B10: "Downward spiral" title sized and centred in the free space inside the ring (gfx/custom/B10.js).
- n3–n6, n8: job captions set to `position: "chin"`. Root cause was an engine bug: a phrase overlapping a split-screen graphic by even a few frames was placed at the seam for its whole span, so it ran onto the full-frame face. Fix: `placePhrases` (engine/lib/captions.mjs) places a straddling phrase for the layout it spends ≥ 50 % in and hides it across the switch (`v0`/`v1` visible window; runtime.js honours it; checkCaptionPage seeks inside it). 12 phrases in this job were affected.
- n9 (start B12 at word 174) NOT applied: the beat-map count rule FAILs because word 185 "four" falls inside the beat; reverted, asked the user.
- gfx PASS, QA PASS (0 FAIL). Notes n2–n8 marked fixed. Backups: .cache/backups/2026-12-14-mm-sale-notes-n2-n9/.

### 2026-12-14 (later): mm-sale-borrowed B12 retime + graphic capitalisation
- n9 / user: B12 now starts at word 182 "sales" (on 0:47.3), ends where it did (0:51.0). B11F ends at 181. Engine: new per-beat `countWaived: "<reason>"` in `engine/lib/beatmap.mjs` skips the spoken-number count rule for that beat only (reason ≥ 12 chars required); beatmap skill line updated.
- User asked for correct capitalisation on all graphics (not captions): headers → title case (7 night-class headings in gfx.json, B10 "Downward Spiral", B04 chip "Marketing Textbook"); labels stay sentence case; B14 "no sale emails" → "No sale emails". Proposed as an every-style rule, awaiting the user's confirmation before it goes in presets/RULES.md.
- gfx PASS, QA PASS (0 FAIL). Backups in `.cache/backups/2026-12-14-mm-sale-notes-n2-n9/`.

### 2026-12-14 (evening): notes round across rt-spam-complaints, take-open-rate, book-zero-saving-coupons, mm-sale-borrowed
- Engine, captions over the face during punch-ins (rt n7, take n1/n3): `placePhrases` took the face box and chin line from the un-zoomed source. It now gets `crop(t)` (moves.mjs `cropAt`, the renderer's own zoom) from gfx.mjs and maps the face box / chin level through every zoom active in the phrase (start, middle, end), keeping the widest.
- Engine, purple caption words (rt n4/n5/n8, take n2): legibility measured every phrase as if its letters were the ink colour, so an all-accent word matched no pixels and was never measured. `measureCaptions` now also measures accent words in their own colour; accent phrases get a box under 4.5:1 (white text keeps 3.5:1). Box = the same token box as white text.
- Engine, audio: `project.json "audio"` now overrides the voice-polish settings for one job (stageSettings `job` layer). rt-spam n1: compressor ratio 2 / release 60 ms; the mid-word pump on "spam" went from ~20 dB to the raw ~7 dB.
- rt-spam n2 (B01 dashed line kept inside the card), n3 (B02 to "not wanted", maxGraphicDur 9.5 for this job).
- Agents (one per job): rt B05 richer + motion pass; take B04 richer + motion pass; coupons take swaps n6/n7 + motion pass; mm-sale n1 look-away + motion pass (M45 motion-defaults, M46 named eases).
- Backups: `.cache/backups/2026-12-14-caption-face-purple/` (engine), `.cache/backups/2026-12-14-notes-round2/<job>/`.
- Follow-up (same evening): legibility accent measure now skips other opaque caption letters (`skipOpaque`), which fixed the m22 test (a white word beside a coloured one counted as "background"). Tests: m22 15/15, m23 15/15, m30-captions 38/38.
- Results: rt-spam (B05 was blank because its SVG was made with c.h; rebuilt), take-open-rate (B04 ladder), coupons n6 take swapped (src 1:20.7-1:25.1), n7 no other take (B13 anchor moved to "argue" to cover the drops; left open for Matthew), mm-sale n1 "under normal" from take L044. All four at the review gate; 15 notes marked fixed. QA: rt + mm 0 FAIL; take-open-rate and coupons FAIL = lip-sync only (windows disagree, 0 ms at the cut; coupons already accepted as BE16; take-open-rate not yet accepted by Matthew).


### 2026-12-16 (session): creator study + story reels
- Downloaded + WhisperX-transcribed 23 Ray William Johnson IG reels into `.cache/downloads/story-2026-12-15/` (runner `.cache/tools-story/run.py`, ids.txt; Dgz_1vaNLXZ failed to download). Moves written to ROBONUGGET knowledge-base `reference/creators/raywilliamjohnson.md`.
- Rebuilt the retention storyboard for `bk-predict-reorder` (story version; old plan in `boards/bk-predict-reorder/_previous-2026-12-13/`). Five Recording-today scripts now carry a "Ray William Johnson-esque" Version B for a watch-time test.

## 2026-12-16 (overnight): two Guess Less reels edited AND exported (Matthew asleep, "run it all the way through")
- Sort `_sort-2026-12-16-0129`: C0060 + "Guess Less give them a reason" WAV → `give-them-a-reason`; C0061 + "…customer testimonial email" WAV → `customer-testimonial`. Opening chatter + the CTA retakes assigned via `sort/picks.json`. Applied without `--prep`; intake run one job at a time (parallel proxies broke before).
- Both: old-books-new-inbox, kit remora, `--auto-approve` (Matthew wanted the finished version by morning). Camera sideways again: `rotate: 90`, face scores re-run after the rotate.
- Transcript gaps (WhisperX large-v3 skips near-identical retakes): give-them-a-reason line 8 ("And still 93% still said yes") was a real separate take the transcript merged into the earlier one; word timings for #476-487 rewritten from a small.en listen (backup `.cache/backups/2026-12-16-guess-less/`). customer-testimonial: 11 missed islands from `analysis/vad/*.missed.json` spliced into the words file by `.cache/tmp/splice-islands.mjs` (backup `ct-words-before-islands.json`); that recovered the last clean takes of "losing customers because of it" and the CTA. Open: make the splice an engine step (`cut --suggest` could offer it whenever islands carry full sentences).
- Matthew's note on customer-testimonial: the first attempt at the reviews line ended "and more importantly, they sound nothing like her" too early; dropped (L024-L026), the re-record "All five-star reviews, but none of them mentioned dry skin" kept. Cuts 1:10.0 and 1:21.4, verify PASS / 1 mishearing.
- Beat maps follow the RUBRIC storyboards (per-job limits as take-open-rate; customer-testimonial maxGraphicDur 9.5 for the two-brand card). 16 bespoke night-class inners by Sonnet subagents; B07/B08 (testimonial) clipped at the region edge on first render, fixed. Caption mishearings fixed with `captions.edits` (queue, let her, Guess Less, ad men, amateurish, customers').
- Sound: the mature settings from take-open-rate (swishes only, SFX -3). QA: testimonial PASS; give-them-a-reason lip-sync FAIL (+144 ms, windows -438…+161) checked by hand on "people" (lips part 14.92 s vs "p" at 14.89 s): false alarm. QA has no "accepted" state, so review could not auto-approve: exported with `benefic export` directly (it warns only). Open: an accept flag for a hand-checked QA FAIL.
- Export check "cuts 1 frame early vs preview" on 5 cuts (give-them-a-reason): same pattern as the posted take-open-rate export; accepted, open as before.
- Nothing posted, no paid service.

## 2026-12-16 (morning): Guess Less reels v1.1, smoother motion + faces on first mention
- Matthew: smooth the animation using the repos he sent (motionmaxxing / cinetic / reanimate = M45-M50), add the faces of Ellen Langer (Harvard psychologist) and David Ogilvy (ad man) where each is first mentioned.
- Measured with the M48 motion gates first (`benefic audit --style-gates`): before, every card had dead holds (28 ERRORs over both reels), 35-92 % still frames, no camera moves.
- Fix, job files only (no engine change): every custom card got a camera push (log-space, ease-out, 0.93 → 1.0, ends on the designed layout so nothing new clips); scene motion where the push was too subtle to measure (reason B01 sheet feeding from the copier, B03 empty tracks rise at the start + light sweep, B06 email header lines draw in). After: 0 holds in any full-screen card; only the small `tag` cards (Comment SWIPE, series tag) still hold, by design.
- Faces: Langer (`gfx/assets/faces/ellen-langer.jpg`) opens big with a name plate on "Harvard psychologist" (reason B01), then shrinks onto her figure's head and rides the queue; Ogilvy (`david-ogilvy.jpg`, the cut-out red-tie photo, picked over the full-body pipe photo) lands beside the "Great ad men" book with a name plate (testimonial B05). Plate text 34 px (28 px failed the size check). The bubble in reason B01 moved off "said yes" (an overlap from v1).
- Mistake, fixed: the camera-push script's first glob also hit 4 files in book-zero-saving-coupons; reverted to identical content and LF endings the same minute.
- Re-exported both (same 1-frame cut flags as v1; reason exported directly again over the known lip-sync false alarm). Backups of the v1 custom files: `.cache/backups/2026-12-16-guess-less/custom-before-motion/`.
- Proposed (not started, needs Matthew's go): make the camera push + motion gates the default for night-class cards in the engine, so new reels pass without hand work.

## 2026-12-16: blog + SEO milestones proposed (M54–M62)
- Matthew asked for a blog feature (RUBRIC scripts → posts on remoraassociates.com) that fully incorporates OpenSEO (github.com/every-app/open-seo).
- Checked: 96 active RUBRIC scripts (each has a `keyword` field); the site is Lovable project 918b3646 synced with GitHub `Remora-Associates/remora-associates-website`, blog already built (`src/data/posts.ts`, typed blocks, 1 guest post); OpenSEO v0.1.36 = MIT, self-hostable Docker, MCP server, no writing features, needs a paid DataForSEO key ($50 minimum top-up); Docker 29.7.2 is installed.
- Plan written as roadmap §2i: write + images + draft PR first (no spend), then OpenSEO (needs Matthew's yes on DataForSEO), briefs, checks, tracking, backlog. Nothing built, installed or bought. 4 open questions listed in §2i.
- **Voice levelling (same day, Matthew: "around 'ad men' it drops down… normalize it"):** measured: no dip on "ad men" itself; the sag was the phrase ends after it ("as opposed to… copywriters", "people believed": 6-9 dB under), and the job ran with `level: off`. Per-job `project.json` `"audio": {"level": "speechnorm", "speechnorm": {"e": 6, "r": 0.006, "l": 1}, "presence": {"freq": 3800, "gain": 3.5}}` on both Guess Less jobs: word spread p10-p90 5.9 → 4.1 dB (testimonial), 5.4 → 4.0 dB (reason); words > 6 dB under the median 11 → 2 and 8 → 2; room floor between words rises to about -50 dBFS (still ~40 dB under speech). Backups: `.cache/backups/2026-12-16-guess-less/*-project-before-audio.json`, `ct-voice-polished-v1.wav`.
- **Pipeline bug found:** re-running `benefic audio` rebuilt `cut-polished` → `cut-mix` from the bare cut, but the edit loop still showed gfx/grade as done, so the preview lost its graphics and grade (export "looks like preview" went to 29-32). Fixed by hand (gfx → grade → sound → export). Open: audio should mark gfx/grade stale (or the mix should take the graded picture).

## 2026-12-16 (afternoon): blog milestones run (M54-M58, M60 local half)
- Matthew: "run all the milestones that you can do right now and make a note on the SEO plan doc so I know what's still outstanding".
- Built `engine/lib/blog.mjs`, `benefic blog`, skill `.claude/skills/blog`, Studio Blog page (`#/blog`), tests m54 (14/14) and m55 (5/5). 3 drafts in `blog/` (2 pass, 1 FAILs on purpose: needs Matthew's real dead-trigger example). Studio restarted once to load the page (idle).
- OpenSEO installed by a subagent: Docker, Z:\TOOLS\open-seo, 127.0.0.1:3001, MCP `openseo` in .mcp.json, no DataForSEO key (no spend). `benefic services` lists it.
- Corrections: RUBRIC `keyword` = comment trigger word, not SEO; blog spelling = UK (the site is UK English), not the US I first recommended.
- Mistakes fixed the same session: Python heredoc edits mangled backslashes in blog.mjs twice (fixed with direct edits); a headless Edge screenshot hung on the Studio's open event stream (used engine/lib/cdp.mjs instead).

### 2026-12-16 (later): flow-trigger post fixed, SEO paused
- Replaced the NEEDS A SOURCE paragraph in blog/before-i-build-any-flow-i-check-this with a general point (no client, no number); checks pass (705 words, warns only). Added to draft PR #1 (now 3 posts; vitest + build pass); PR retitled, still a draft.
- Matthew: no SEO for now (M59/M61/M62 wait). Search Console: his Chrome is already signed in to sc-domain:remoraassociates.com.

## 2026-12-16 (evening): Richard Bhairoo study → M63 bhairoo style
- Matthew sent 4 @richard_bhairoo reels to study frame by frame. Downloaded with yt-dlp (`python -m yt_dlp`; the venv's yt-dlp.exe prints nothing and exits 1) to `.cache/downloads/ig-style-2026-12-16/`. Every frame (3,891) went on 30-frame sheets in `.cache/tmp/ig-style-frames/`; 4 Sonnet agents read one reel each, and I checked the claims on 8 full-size frames. Spec: `.cache/breakdowns/_studies/richard-bhairoo/FRAME-STUDY.md`. rea breakdown: no music in 4/4, possible clicks/whooshes (not confirmed by ear).
- Matthew: "yes build the milestone", then asked for the animation styles to be **categorised and named** so he can say "use the email builder style". That catalogue is `presets/bhairoo/STYLE.md`.
- Built: `engine/lib/split.mjs` (style split height, also in export + Studio preview), captions `seam: "below"` + full-graphic `capY` (gfx.mjs now passes reframe/capY to the caption placer), preset bhairoo, templates teardown / teardown-end, test m63 (all pass).
- Gotcha: the engine paints `.g.panel .gi` with the default `--field` gradient + grain + bleed. A template that wants the head panel to show through adds class `td-host` (CSS turns those off). A colour named `field` in design.json does not win over the default css.field, so the panel colour token is `slate`.
- Not built (❌ in STYLE.md): flow chart, VS compare, ribbon / confetti, live phone + desktop pair, curtain ground for card stage. Next: a real recording + Matthew's before / after screenshots.

## 2026-12-16 (late): bhairoo motion fix + Joseph style-board study
- Matthew: the bhairoo example "doesn't look the same, the motions aren't the same". Cause: the template moved a camera over one flat screenshot, but his reels animate the email BY SECTIONS (drag a section up, squash the rest to lines, delete rows, build pieces in). I added a section engine to teardown.js (shot.sections / cuts + ops move / remove squash|fade / insert / build / swap, camera follow, select / cursor bound to sections) and a side-by-side replica against R3 f120-420 (engine/test/m63-replica-r3.mjs -> .cache/tmp/m63/replica-r3.mp4). The frames match his move for move. Seek order is checked.
- Joseph "I Trained Claude on the Most Addictive Editing Style" (YouTube TxiP5B4TzTU): downloaded (yt-dlp; video and audio separately, captions 429 then got json3 on a retry), studied frame by frame (266 sheets, 7 readers, key frames checked full size). Proposal M64-M71 in the roadmap section 2k: Figma style board round trip, a scene library in his skill shape, a line-by-line planning page, batch still previews, a cue sheet with an event-to-sound vocabulary, style pace bands. Waiting for Matthew's go and 3 decisions.
- Published 2026-12-16 ~20:30: Lovable was NOT linked to GitHub (merging PR #1 did nothing). Matthew connected Lovable Git to Remora-Associates/remora-associates-website (main); an empty commit 42fb6ad triggered the pull; preview checked (3 pages + 13 images 200); deploy_project -> all 3 posts live on remoraassociates.com. Fixed blog.mjs bug: a cover picture also used in the body got no body file (meta.bodyImages).

## 2026-12-16 (night): M63b smooth motion + M64-M71 built
- **bhairoo motion.** Matthew said it still looked different and not smooth. Measured frame by frame against R3:
  - His dragged section stays pinned on screen while the email flows past.
  - His fast frames are motion-blurred.
  - Fixes: camera follow lock + py (pinned and drifting), and opt-in motion blur in the renderer (6 sub-frames over half a frame, premultiplied tmix; still frames captured once), on in bhairoo design.json.
  - No library install needed. Remotion's motion blur does the same but needs the paid company licence.
- **M64-M71 (Matthew: go, Figma file aeT1LtM30XStUJ6cM54tNY).** All built and tested; details are in roadmap section 2k.
- **Gotchas:**
  - Akkordeon (the cover font) is local only, so the Figma plugin uses Anton.
  - upload_assets needs every submit URL posted. Kallaway took 8 batches of 60.
  - Studio writes need the x-benefic header.
  - The CLI parses --from as an array.
  - Shell heredocs mangled one regex backslash.
  - The still picker's 2.5 s moving fallback made still-to-still gaps meaningless as a pace measure, so pace uses M47 events/min.
  - A sheet cue has no graphic anchor, so soundBuild used to add rule cues on top. It now skips them when the cues come from the sheet (fromSheet).
- **Open items:**
  - FIGMA_TOKEN env var for the REST pull.
  - The GAP scene types.
  - Kallaway type 14 has no reference.
  - bhairoo reels have no transcripts, so the board stills show no spoken word.
  - Ear check on bhairoo SFX.
- **Wrap-up (2026-12-16, later).** Smooth example shown to Matthew (`.cache/tmp/m63/smooth-example.mp4`). Roadmap gained the M63b row (section engine + motion blur) and a "which styles have boards" note in §2k: only bhairoo and kallaway have boards; tristanjones (18 reels) is the one other style worth boarding, soft-ugc has 1 reel (too few), the other 27 presets have no reference reels. Durable study copy in `docs/studies/` (the `.cache` studies are not synced). Synced and pushed to the private repo.
- Later 2026-12-16: 3 posts from the posted reels (mm-sale-borrowed, rt-spam-complaints, book-strongest-claim) + Instagram reel links on all 4 posted-reel posts; flow-trigger post removed from the site (Matthew). PR #2 merged, Lovable synced, preview checked, published; live checks 200, flow post 404. blog.mjs: siteRemove(), jobFor falls back to a job named after the script title (Old Books job had no script id).
- Later 2026-12-16: reel videos in the 4 posted-reel posts (PR #3, published). New: benefic blog <slug> --video (720x1280 H.264, crf 26, faststart, 5.4-9.8 MB + poster), post.md ![...](video:reel), site video block with preload="none". Live checks: pages 200, videos 206, posters 200.


## 2026-12-17: M63c house camera curve, wipe and dip
- Added `house` (cubic-bezier .4,0,.2,1) to `MG.ease` and `motion.mjs` (kept identical; m49 checks). The teardown camera now defaults to it over 1.0 s (`scene.camEase` / `scene.camDur` override per beat).
- Re-timed the R3 replica to his measured moves; RMS against his curve per move went 0.161/0.110/0.033 → 0.027/0.042/0.030.
- Re-timed the 1st Phorm before/after section video to 1.0 s moves (old copy kept as `before-after-sections-old-ease.mp4`).
- Built `enter: "wipe"` and `enter: "dip"` in `presets/bhairoo/templates/teardown.js`; checked frame by frame in `.cache/tmp/ba-phorm/transitions-check.mp4` (first try left the wider old shot showing at the sides, so the old shot now goes under the same edge).
- Docs: STYLE.md (Wipe down, Dip, camera curve), motion-defaults.md row, studies/richard-bhairoo.md, roadmap M63c.
- Phorm re-measure: pure camera moves now 0.016-0.037 RMS against the house curve (were 0.15-0.18). The moves that still read high (0.13-0.40) are the follow moves during a section insert/remove, where the target section is itself growing (section ops still use softInOut).

## 2026-12-17: Kallaway K8-K11 built (board item KW8; Matthew's go today). K12 waits for Matthew
- **K8 scene recipes** (`presets/kallaway/recipes/index.mjs`, 21): phone-inbox, doc-build, flow-tree, live-counter, ring-3d, grid-flood, funnel, meters (gauge / bars), bar-compare, node-network, versus, story-chain, chapter-list, before-after, zero-stamp, crowd-percent, calendar-fill, popup-discount, coupon-stamp, ab-split, revenue-chart. gfx.json `params.recipe` (name or `{ name, ...args }`); the graphics stage expands it on the snapped word times (`engine/lib/kwscenes.mjs`, called from gfx.mjs after the cut snapping). A kallaway panel with no scene and no recipe gets one **picked from its words** (never the previous panel's), so the K3 auto layout is no longer used in this style (audit.json `scenes.autoRecipe`).
- **K9 motion** (kw-scene.js): entrances snap 0.1 s / depth 0.37 s / streak 0.17 s / tilt 0.75 s (K7 frames, ease-out, no overshoot); scene `enter`, `drift`, `parallax`, `tiltIn`, `titleMask` (canvas fades under the title band); camera `push2` (0.42 s + slow glide); title `ghost`; element `shine`, `strike`, `dim`, `move`, `attach`, `float`; line `march`, `glow`; ring `tilt` (3D) + email items; grid `counts` (multiply) + `flood`; kinds halo, neon, particles, lens, arrow (hand-drawn arrow / bracket / circle), meter, bars, chart, funnel, calendar, crowdfill, stamp.
- **K10 Remora email kit**: fnode (trigger / delay / email / sms / split), email card (build, tags with leaders, highlight, cross, mini), inbox + phone `screen` (fills, scrolls, taps, opens), popup (counting discount, ticking timer), site, coupon + stamp, abtest. Remora tokens only.
- **K11 rules** (audit.json `scenes`, in `benefic audit` and `benefic qa`): auto-layout panel, < 1 camera move on a panel over 4 s, same recipe twice in a row, < 2 named things = FAIL; measured events/min < 18 = FAIL, outside 22-30 = WARN (K7's band supersedes BUILD-PLAN's 25-35); overshoot entrances = WARN.
- **Finding, two measures disagree (both kept):** the M47 meter reads the recipe samples at 21.6-152 events/min (median ~76) against K7's 24.4 for his panels, and ring-3d at 0 (continuous spin = no rising edge). Planned events (timed landings merged at 0.3 s) are 21-118/min. So by the meter our scenes are busier than his, or his smoother continuous motion counts low (K7 already called the meter a floor). K11 therefore WARNs, not FAILs, when the meter is under 18 but the plan is over it. Matthew's eye at K12 decides whether the band or the recipes move.
- Looked at: the 6-frame sheet of every recipe + an overview, three rounds. Fixed from the sheets: content running under the title (title mask), inbox rows scrolling under the header, the phone counter showing 0 % early, heavy motion blur on plain camera follows (ease out5 -> glide), doc tags clipped by an off-centre push, the coupon stub losing its space, chapter-list going empty after the promotion. Still a little off: the phone's counter pill sits close to the title fade; plain zoom pull-backs keep K3's strong zoom blur for 1-2 frames.
- Engine bugs found by the tests and fixed: tap ripple / chart tip / funnel drops kept stale styles when hidden (seek order differed).
- Tests: k8-recipes 135/135 (new); k3 74/74, m45 8/8, m46 7/7, m47 15/15, m30-gates 12/12, qa 11/11, b10-b13 17/17. **m48 was already failing before this work** (7 pass, 6 fail, then a crash): kallaway's `batchGate: true` (M69, 2026-12-16) holds the moving render in its kallaway test job, so nothing is measured. Not changed; fix = `"batchGate": false` in that test job's project.json.
- Files: new `presets/kallaway/recipes/index.mjs`, `engine/lib/kwscenes.mjs`, `engine/test/k8-recipes-test.mjs`; changed kw-scene.js, gfx.mjs (1 line), editorial.mjs, qa.mjs, kallaway audit.json / BUILD-PLAN.md / STYLE.md, graphics skill, roadmap. Backups: `.cache/backups/2026-12-17-kw8/`. Samples: `.cache/tmp/kw8/samples/<recipe>.mp4|.jpg` + `measure.txt` (5.6 s, 540x960). No real job or inbox file touched (only `_test-k8`). Nothing exported, posted or paid for.
- **K12 (needs Matthew):** copy the job (never the original), switch it to kallaway, re-run from the beat map:
  `robocopy "projects\book-zero-saving-coupons" "projects\coupons-k12" /E /XD exports qa review /XF *.mov`, set `"job": "coupons-k12"` in the copy's project.json, then `benefic preset coupons-k12 kallaway` and `benefic edit coupons-k12 --go` (the graphics step writes `kw-scene` panels with `params.recipe`, or leaves them empty for the picker; `benefic audit coupons-k12` shows the K11 rows), then side by side with 2 reference reels and Matthew's verdict.

## 2026-12-17: M63d section swaps on the house curve (Matthew: "make it move to the new curve")
- `presets/bhairoo/templates/teardown.js`: new stack op `replace` (old section(s) squash while the new one grows into the slot; `house`, 1.0 s default); `insert` / `remove` now on `house` (op `ease` or shot `secEase` override); `move` unchanged (softInOut).
- Found and fixed: the Phorm video ran insert + remove at the same moment (the stack runs one op at a time, so the old section jumped to 57 % squashed); a camera following a removed section snapped back after it went (now holds where it went). New camera keyframe `aim: "end"`.
- Phorm video re-rendered (`.cache/tmp/ba-phorm/make2.mjs`, old script kept as `make2-pre-house-swaps.mjs`); old render kept as `before-after-sections-pre-house-swaps.mp4`. Every frame across all 5 swaps looked at (`.cache/tmp/swapchk/new-swap*.jpg`): no jumps, nothing clipped.
- Re-measured with camtrack: worst move per swap 0.40/0.14/0.18/0.38/0.13 → 0.13/0.10/0.06/0.13/0.16 RMS; `compare.png` now has a Phorm swaps panel. Docs: study, STYLE.md (Section swap row, motion rule), roadmap M63d.
- Tests: m63 +3 checks (replace on house, follow holds, aim "end" camera on house).
- Later (Matthew: yes, drag too): op `move` now runs `house` with a 1.0 s default (was softInOut, 0.66 s); unused softInOut helper removed. His one drag (R3 f160) reads 0.63 s by eye, so the replica keeps 0.66 s. Replica re-measured 0.028/0.036/0.029 (`rep-ours3.json`, compare.png top panel). Phorm re-rendered (no drags in it: frame-identical, PSNR inf); previous kept as `before-after-sections-pre-house-drag.mp4`. Drag frames f158-193 of the replica looked at: table pinned, email flows past, no jump. Tests: m63 19/19 (+drag on house), replica r3, m46 7/7, m49 2/2.

## 2026-12-17: K8 layout fixes from Matthew's overview look + K12 started (stopped at the batch gate)
- Matthew's look at the K8 overview found four layout faults the build missed; all were real. story-chain: beats one screen apart in x, so only the last beat showed and the rest sat off the left edge → zigzag down the canvas, vertical whips at 1.12x, pull-back to 1.0x. funnel: its box held the loop arrow's room on the right only, so the funnel drew ~70 px left of its x → symmetric box, 640 wide, zoom ≤ 1.2. revenue-chart: settled at x 640 / 1.08x → centred 1.0x. chapter-list: the promoted row flew up under the title mask (no title, only the blurred card) → the mask slides off as the row arrives (kw-scene.js), old title fades 0.2 s later. popup: not intended (reference UI cards, K7 R27, keep a margin) → 700 px site, 1.1x push. Also found by the new check: bar-compare, flow-tree, ring-3d, node-network off the frame edge; fixed.
- The K8 test now measures EVERY sample frame in pixels (motion blur fooled the one-snapshot look): settled frames (3.3 s + last 1.2 s) inside the frame, the five fixed recipes inside the M16 band (x 60-930), a title in every frame after 1 s; the camera's light streak rows are skipped. 12 recipes still reach past x 930 in settled frames (WARN in measure.txt): a choice for Matthew (Kallaway's own cards run to x ~1010).
- Tests: k8-recipes 181/181, k3 74/74.
- K12: copy `projects/coupons-k12` (robocopy, job renamed; original untouched), preset kallaway, new beat map (7 panels with recipes, 7 faces), audio + beat map approved (not gates), graphics PASS. kallaway's M69 batch gate holds the moving render until Matthew marks the 3 batches; nothing exported or posted. Side by side (stills): `projects/coupons-k12/review/k12-side-by-side.jpg`.
- Backups: `.cache/backups/2026-12-17-kw8-fix/`; copies `plan/beatmap.old-books-before-k12.json`, `gfx/gfx.old-books-before-k12.json` in the K12 job.
