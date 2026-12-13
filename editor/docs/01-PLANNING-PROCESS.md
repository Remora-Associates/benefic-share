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
