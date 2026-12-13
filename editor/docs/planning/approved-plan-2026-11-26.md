# Benefic — Plan: feature catalog + roadmap

## Context
The user wants their own Claude-driven video editor, **Benefic**, in
`Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\Benefic`. They drop raw footage, audio, B-roll and music into one
inbox. Claude runs every step (transcript → rough cut → audio → beat map → graphics/captions → SFX/music → review),
shows a visual preview, and exports an MP4 and a DaVinci Resolve timeline. First, 5 existing systems were reverse
engineered (3 research agents, done) and a YouTube course transcript was studied. This plan turns that into two documents.

**Decisions from the user:** handle both 9:16 and 16:9; build our own browser editor for preview and review;
DaVinci edition unknown, so the timeline-file export (works on free and Studio) comes first and the Resolve MCP/scripting
route is optional later.

## What gets written (the only actions in this task; nothing else is built yet)
Two files in the Benefic folder:

### 1. `Benefic\FEATURES.md`: the reverse-engineered catalog
Built from the Findings appendix below, expanded with file paths:
1. How to read it, plus a source index (8 projects, paths, licences).
2. One section per source (motus, Claude-Video-FX, Motion-Graphic-AI-Employee, rubric-editor, Videohub, SnippStudio,
   Claude Code Club + PDF, Creator Skill Pack, Digital Empire SFX, the tutorial). Each covers what it is, every feature
   and *how it works* (algorithms, numbers, file formats), preview/UI, export, and what to steal or avoid.
3. **Feature matrix by pipeline stage** (intake, ASR, cut, audio, beat map, graphics, captions, matte/face, color, SFX,
   music, preview, review loop, QA, render, NLE export, learning loop) showing which source does it best and which file to look at.
4. Data-schema index (words, cuts/EDL, beat map, captions, sfx cues, notes, profile).
5. Gaps no source covers: DaVinci/FCPXML/OTIO export, Windows matte/face, separate-audio sync, multi-clip intake,
   beat-synced footage cuts, a unified timeline model, a rich SFX role taxonomy.
6. Licence notes: SnippStudio is GPL-3 (ideas only, no code); rubric is CC BY (credit); Remotion has commercial licence
   limits; HyperFrames is Apache-2; Videohub is MIT; check motus and Club licences before copying code.
   rubric `env.local` holds real keys and must never be copied.

### 2. `Benefic\ROADMAP.md`: milestones to one editor
Contents: the target architecture, folder layout, the canonical timeline model, then the milestones below. Each
milestone gets a goal, a feature checklist, which source to reuse (file paths), outputs, and a **"done when" check**.

## Target architecture (goes into ROADMAP.md)
- **Benefic is a Claude Code project folder** (as in the tutorial): `CLAUDE.md` (the editor agent) + `.claude/skills/`
  (one skill per step + an orchestrator) + `engine/` + `studio/` + `presets/` + `assets/` (sfx, music, luts, fonts).
  **Windows-first.**
- **Engine:** Node 22 with few dependencies (motus pattern) plus Python for ASR, audio and matte. ffmpeg throughout.
- **Inbox:** `Benefic/inbox/<job>/` with `raw/`, `audio/`, `broll/`, `music/`. Typing "go" or a folder watcher
  (Videohub-style scan) creates `projects/<job>/` (motus-style folders: analysis/ plan/ conform/ assets/ review/
  renders/ exports/). Source files are never modified.
- **Canonical `timeline.json`** (OTIO-like, rational fps, anchored to words so a re-cut doesn't break plans):
  V1 A-roll, V2 B-roll, V3 GFX (alpha .mov), V4 captions, A1 voice, A2 SFX, A3 music, plus the source→output map.
  The single source of truth for preview, MP4 render and the DaVinci export.
- **Graphics:** HyperFrames (already installed, Apache). **One transparent .mov per graphic**, so a revision re-renders
  only that graphic. Opus plans, Sonnet builds.
- **Studio:** a local browser app (127.0.0.1) with the PDF's lanes (VIDEO / B-ROLL / GFX / CAPS / MUSIC / SFX), live
  playback without re-rendering (rubric's stacked videos + layered alpha overlays), notes, approvals, and gates.
- **Claude ↔ Studio:** an MCP channel (Videohub `hub_wait` / `hub_ask` / inbox) so notes reach Claude with no
  copy/paste. "Copy comments" markdown (rubric) as the fallback.
- **Taste:** shared `profile.json` + `presets/<style>/` (Creator-pack profile + motus style-pack idea) + a
  "bake it in" loop (Club notes→rule, rubric Teach, tutorial).

## Milestones (goes into ROADMAP.md)
| # | Milestone | Key features | Reuse from | Done when |
|---|---|---|---|---|
| M0 | Foundations | folder skeleton, CLAUDE.md, `doctor` (ffmpeg, node, python, whisperx, hyperframes, yt-dlp, GPU), profile.json, presets skeleton, Windows fixes | motus doctor, Video-FX doctor, creator-setup profile | `benefic doctor` all green |
| M1 | Intake | inbox drop, probe, VFR/HDR warnings, multi-clip ordering, **separate audio → picture sync** (waveform correlation), proxies, burnt-timestamp contact sheets | motus ingest, pack 01_prep, rubric proxies | a mixed folder becomes a project with synced proxies |
| M2 | Transcription | one `stt` entry point: WhisperX local (default), AssemblyAI verbatim, ElevenLabs; one word shape; snap words to speech; vocab/fixes | pack stt.py, rubric transcribe.mjs, motus snapWordsToSpeech, Video-FX fixes | word-timed transcript ±30 ms on test clip |
| M3 | Rough cut | last-clean-take plan with `why`, retake/filler/doubled/hidden-retake detection, edges snapped to audio energy, breath trim, verify by re-transcription diff, `cut-review.md`, conform with 8 ms fades, lip-sync measure | rubric cut.mjs, pack pipelines 1/2 (verify, gap transcribe), Club make_cutlist + measure_sync, motus conform/retimeWords | no clipped words or retakes left in on 3 test takes |
| M4 | Studio v1 (preview) | local server, lanes, filmstrip/waveform, play edit without render, drag edges to restore, script panel, pins/range notes with frame close-ups, approve gate, MCP channel | rubric editor-timeline, motus Studio, Videohub channel/notes | user trims + leaves a note in browser and Claude receives it |
| M5 | Audio polish | voice loudness, limiter −6, denoise/enhance (ClearerVoice or afftdn), breath control, before/after | tutorial, Club mix_music, Snipp clean/loudness | voice hits target LUFS with no hum |
| M6 | Beat map & plan | word-number beat map + validator ceilings, music beat grid, scene A/B/C options, storyboard stills gate | Club beat-map, MGAE beats.mjs, motus edit.json, Snipp beats | plan validates; stills approved in Studio |
| M7 | Graphics & captions | HyperFrames per-graphic alpha .mov, design tokens + check-page, caption engine (looks, emphasis, word timing), Windows matte (RVM) + face-safe placement, effect library port in priority order | Club storyboard-and-graphics, Video-FX captions/effects/matte, pack kits/engines, motus styles | graphics render + composite; fix one graphic without full re-render |
| M8 | Colour grade | LUT + saturation/intensity presets (ffmpeg lut3d), finishing look (grain, scanlines, glow, CA, lens), carried into export | tutorial, Snipp fxgl | grade preset applied in preview + render identically |
| M9 | SFX & music | SFX role taxonomy over the Digital Empire pack, voice-relative placement, music find/cut-on-bar/drop-align/duck, −14 LUFS master | Club place_sfx/mix_music, pack mix.py/sfx_probe, MGAE music.mjs, Videohub stems | SFX on every graphic, mastered mix measured |
| M10 | Review & revisions | notes→Claude, status machine + "check fixes" tour, partial re-render of touched items, 10 fps autoscan QA, **bake-it-in** to skills/presets | Videohub notes/jobs/autoscan, Club check-my-video + notes→rule, rubric Teach | one revision round end to end |
| M11 | Export | MP4 platform presets (YouTube 16:9, Shorts 9:16), single encode, verify; **DaVinci timeline: FCPXML 1.10 (+OTIO)** with A-roll ranges referencing the originals, GFX alpha movs on V2+, SFX/music stems, SRT; optional Resolve MCP/scripting if Studio | rubric render-export, motus mix, pack broll.py xmeml as starting point | timeline imports into Resolve and matches the MP4 |
| M12 | Presets & style sampling | reference URL → preset (yt-dlp + frames + transcript), effect-by-effect recreation, multi-analyst measured style method | motus new-style, pack setup references, tutorial | a new preset made from a reference video drives an edit |
| M13 | Orchestrator | "edit this" skill runs all stages with `PLAN.md` gates, resumable, skip any layer | Club make-my-video, tutorial orchestrator | inbox drop → approved export with only gate approvals |

Order rationale: M0–M4 give a usable cut-and-review loop early. M11's DaVinci export depends only on M3, so it can be
pulled forward right after M4 if wanted.

## Verification (of this task)
- Both files exist in `Benefic\`, render as clean markdown, and every source/feature in the Findings appendix appears
  in FEATURES.md with its file paths.
- Every milestone in ROADMAP.md has reuse paths and a "done when" check.
- Spot-check 5 cited paths exist on disk.

---
# Appendix (source material for FEATURES.md)

## Tutorial context (YOUTUBE TUTORIALS\How to Fully Automate Your Video Editing with Claude)
The system is a project folder: `CLAUDE.md` (the agent's identity) + `.claude/skills/` (one skill per step) + an
orchestrator skill that chains them.
- **Pipeline:** intake → rough cut → audio polish (+ optional enhance) → color grade → graphics & captions →
  SFX → background music → human review / revisions → export.
- **Intake:** pass file paths or folders, not drag-and-drop; handles several clips at once.
- **Rough cut:** local WhisperX (free, word-level timestamps, so cuts land on word edges). Keep the *last good take*,
  drop outtakes, silences and ums.
- **Audio polish:** amplify + hard limiter at -6 dB. **Enhance:** ClearerVoice-Studio (open source) to remove buzz and noise.
- **Color grade:** LUT (e.g. "autumn"), saturation 120, LUT intensity 80, kept as a preset.
- **Graphics/captions:** HyperFrames (HTML → video), rendered as **transparent .mov, one file per graphic**, one layer
  over the A-roll, so a revision only swaps one file instead of re-rendering everything. Plan → build → QA → rebuild.
  Captions are built the same way.
- **Presets folder = taste.** Style sampling: yt-dlp downloads a reference video, Claude analyzes it and writes a preset.
  For accuracy, recreate effects one at a time. Finishing look: grain, scan lines, glow, chromatic aberration,
  lens distortion, with light and dark full-screen backgrounds alternating.
- **SFX:** a library with a placement protocol (e.g. a faint click on each word pop), or synthesize sounds in Python.
- **Music:** find copyright-free music (YouTube / Epidemic MCP) and duck it under the voice.
- **NLE:** Premiere MCP bridge / **DaVinci Resolve 21.1 ships an official MCP (paid Studio)** / Final Cut (SpliceKit)
  / Edits. Working inside the NLE avoids full re-renders on every revision.
- **Learning loop:** after manual fixes, say "look at my changes and bake them into the skill/preset" so the next
  video comes out right first try.
- **Export:** one export at the correct settings (no re-encode), platform presets (YouTube, vertical), plus a copy to Downloads.
- Graphics quality depends on model and effort level (Opus high is a good default).

## Findings

### A. AI EMPLUYEE LAB (done). None of the three has NLE export; all render H.264 MP4 only.
**Claude-Video-FX v1.1.0** (`Claude-Video-FX-v1.1.0\Claude-Video-FX\engine\`). Remotion 4 + Python, 9:16 only.
- `fx.mjs` CLI: list/info/doctor/words/prep/render/still/sheet/frame/splice.
- `prepClip`: normalize (1080x1920, 30fps) → faster-whisper small with word timestamps + VAD + vocab prompt
  → `matte.py` RVM ONNX (**works on Windows**; VP9 alpha + `subject.json` head box + contours) → `plate.py` clean plate (inpaint).
- **"@word" time grammar** (`@course#2+0.3:end`) in `src/lib/time.ts`.
- **Matte sandwich**: footage → graphics → cut-out speaker on top, for behind-the-head graphics.
- Captions (`src/lib/captions.tsx`): phrase builder, auto-emphasis, 6 looks.
- 24 effects (orbit, couch-wall, ui-world, frame-break, digital-zoom, phone-mockup, checklist, headline-wall,
  zoom-through-cut, chart-grow, pull-back-reveal, green-screen, paper-cut, doodle-boil, vertigo, cover-story, glass-type,
  match-cut, shutter-strike, screen-push(-digital), liquid-glass-graph, over-the-shoulder-zoom, stack).
- `window` + `splice`: drop rendered segments into the long video under continuous audio.
- `fixes` map repairs ASR errors. Skills are generated from effect JSON (`tools/build-skills.mjs`). `master-audio.py` masters to -14 LUFS.

**Motion-Graphic-AI-Employee** (`motion-studio\`). Remotion, beat-synced 16:9 promos, no footage.
- `scripts/beats.mjs`: zero-dependency beat detector (flux onsets, comb-filter tempo, downbeat from kick energy,
  bars, drops at ≥3 dB jump, confidence) → `beats.json`.
- `music.mjs`: cuts music on bar lines, can manufacture a drop with a filter sweep → `grid.json`.
- `audio.mjs`: procedural synth for the music bed + SFX (whoosh, click, pop, impact, riser…).
- Timing written in bars/beats (`useGrid`, `L(id)(bar,beat)`). Camera rig with motion blur, ~90 UI kit components,
  `makeTheme` brand tokens, `review.mjs` contact sheets + `--audio` level report, 11-point review rubric,
  `STYLE_BIBLE.md` measured grammar.

**motus-main v0.5.1** (`motus-main\motus-main\engine\`). The strongest base. Node 22 with no npm dependencies,
ffmpeg, a hand-written CDP renderer, faster-whisper large-v3-turbo.
- Pipeline: init → ingest (silencedetect, face track via Apple Vision [macOS only], transcript with probabilities,
  `snapWordsToSpeech`, burnt-timestamp contact sheets, `findRetakes`, `suggestCuts`) → understand
  (`understanding.json`) → cut (`cuts.json`; cut points in energy troughs; re-transcribe around each join)
  → conform (frame-exact select, 8 ms audio fades, `retimeWords`, `timeline.json` source→output map,
  **packed.mp4** proxy) → plan (`edit.json`: scenes tile word indexes, A/B/C options, slots/elements/beats)
  → self-review stills → Studio → render (parallel Chrome pages run `seek(frame)` → JPEG → ffmpeg;
  −14 LUFS mix with SFX events and music bed).
- Style packs: `style.json` manifest + `STYLE.md` + `style.js` with a pure `seek(t)` (**preview = render**).
  7 styles, each measured from 1–33 reference reels. A 9-analyst sub-agent method for making new styles.
- Studio (`engine/studio/`, localhost): monitor iframe uses the same runtime as the render; scene grid with A/B/C
  hover; pick, lock, note; safe-zone overlay; "Send notes to Claude"; render button with SSE progress.
- App (`engine/app/`): upload, then an **agent job queue** (`motus next/say/done`, heartbeat).
- Gaps: matte macOS-only, 9:16 only, no beat sync, no B-roll library, no NLE export. `timeline.json` is
  effectively an EDL, so FCPXML export is a small add.

**Missing from all three:** FCPXML/EDL/OTIO, multi-file/separate-audio intake, beat-synced footage cuts,
16:9, cloud ASR, stems + alpha renders for Resolve.

### B. Ajené Pinnock + CLUADE CODE CLUB (done). Mostly macOS-only (Apple Vision/Swift, VideoToolbox, zsh).
NLE export: only `personal-broll-library/scripts/broll.py` (FCP7 xmeml, B-roll placement only).

**PDF ("How Claude Edits An Entire Video")**: give Claude one job at a time, each with a checkpoint.
- The 6 jobs: research/script (fact audit) → cut (last clean take, lip-sync drift) → plan (beat map + references + storyboard
  approved first) → build (one subagent per section; **Opus plans, Sonnet builds**; queue renders, motion blur off,
  half-size drafts) → check at **10 fps with gaps between contact-sheet tiles** (6 defects; plant a problem to prove the checker works)
  → **every note rewrites a rule**.
- Target UI shown: dark timeline with VIDEO / B-ROLL / GFX / CAPS / MUSIC / SFX lanes; "plans first, won't edit until you say yes".

**Claude Code Club** (8 skills; Python + ffmpeg + Whisper + HyperFrames; no API keys). Each skill has `rules/*.md` + `NOTES_LOG.md`.
- `make-my-video`: conductor with **`work/PLAN.md` layer gates** (todo/skipped/approved, resumable).
  10 layers: cut → beat map → storyboard stills → build graphics → footage effects → SFX → music → check → patch → master.
  A changed cut invalidates every later layer's timings.
- `cut-my-video`: `make_cutlist.py` (retakes = first 5 words with ≥0.6 similarity within the next 4 lines, keep the last;
  `sound_end` RMS walk; doubled-word holes; flags unexplained sound between words as possible false starts);
  **`measure_sync.py`** (correlates mouth-patch motion with the audio envelope, per-30 s drift, b/p/m lip strips;
  shift the picture, never the audio); `apply_cut.py` (re-times words → `words_cut.json`); `apply_pickup.py` (swaps in a re-recorded line).
- `beat-map`: plan keyed to **word numbers** (face / overlay / fullscreen + kind), `validate.py` with hard ceilings
  (≤6 graphics/min, ≤35% of runtime, ≥3 s clean gap, ≤15 s bare stretch, 1.4–8 s length, spoken count must match items),
  `resolve.py` → `beatmap_timed.json`, `timeline.png`.
- `storyboard-and-graphics`: `design-system.md` tokens; Opus writes per-beat briefs → Sonnet builder subagents write HyperFrames
  `index.html`; **`check-page`** fails on off-token colours or fonts and numbers that weren't spoken; stills over real frames for
  approval; render lock; one ProRes-alpha `.mov` per beat; `composite` with `-itsoffset`.
- `effects-pack`: 10 effects (cutout, behind-me-burst, karaoke-captions via ASS, orbit-cards, text-behind-you, before-after,
  digit-roll, prompt-card, receipt-card, step-tiles). Matte layer order: under / speaker / over.
- `sound-and-music`: synthesized kit (`make_kit.py`); `place_sfx.py` (kind→family table, levels relative to the voice's loudest
  23 ms window −8 dB, whoosh 0.1 s early, 0.15 s minimum gap, rotate variants); `mix_music.py` (**drop lands on the biggest reveal**,
  sidechain duck, bed 19.5 LU under, two-pass loudnorm −14 LUFS, re-measures the written file).
- `check-my-video`: 10 fps gapped sheets, scene-change flash detector, `--mouth` sync frames; `patch_window.py`
  (fix a window under 10 s with 0.3 s crossfades, total length unchanged).
- `video-editor-starter`: all-in-one; ASS captions with invisible unspoken words so the layout holds.

**Creator Skill Pack** (22 template skills + HyperFrames skills + `watch`). Already installed as the user's skills.
- **One shared `creator-profile/profile.json`** (brand, colours, fonts, transcriber, folders, SFX/music) + `notes/<skill>.md`
  "Style overrides" that win over defaults; `apply_profile.py` renders `@@PLACEHOLDERS@@` from pristine snapshots
  (derived tokens such as ACCENT_LIGHT and ON_ACCENT); a one-question-at-a-time setup interview; reference-video study.
- **`stt.py`**: one entry point, ElevenLabs Scribe v2/v1 (keyterms, diarize) or local via `hyperframes transcribe`;
  always returns the same shape.
- **Two frame-accurate tight-cut pipelines.**
  - Pipeline 1 (`flubs.json` → `02_cut.py`): edges from RMS at −46 dBFS / 100 ms, gaps over 0.12 s cut, pads 35/25 ms,
    autocorrelation breath detector, `edl.json` frame keeps; `02b_guard_words`; `03_verify_cut` **transcribes removed gaps to find
    hidden retakes**; `04_render_cut` with 8 ms crossfades; `05b_cut_words`; `cut_times.py` (jump-cut magnitude, switch = frame/fps −0.002).
  - Pipeline 2 (`drops.json` by word index + reason → `03_cut` → `04_verify` difflib MISSING/EXTRA/REPEAT).
- 18 style skills (business / personal reels, broll-stacked-text, explainer-panel, glass-explainer, visual-essay, image-cluster,
  cutout-backdrop, cutout-grid, depth-ui, ranking, fitted-stacked-captions, split-reel [Remotion], educational-youtube
  [16:9, 5 visual states, decision engine, audit], split-screen-document, lesson-doc, coaching-call-clips, youtube-clips,
  video-to-written-content). Engines are Python that writes HyperFrames compositions (`reel_engine.py`, `kit.py`, `yt_engine.py`…).
- Shared conventions: preview first; `review_events.json` (stable ids per graphic/caption); `build_vN` versioning; real assets
  before drawn ones (`find_assets.py`, tier ladder, `assets.json` ledger); safe zones; face-protection maths; mode switches on real cuts.
- `personal-broll-library`: semantic B-roll search (FTS5 BM25 + Claude rerank) + FCP7 XML / Premiere JSX export.
- `mix.py`: SFX by role through `sfx_map.json` (`sfx_probe.py` guesses roles from filenames), peak-relative trim, about 40 per 90 s,
  never on cuts; music bed −39 dB mean; versions with and without music.
- HyperFrames skills: CLI loop (`catalog`, `lint`, `check`, `snapshot`, **`preview` Studio editor**, `render`, `remove-background`,
  `transcribe`, `tts`, **`beats`**), audio fx chains, 22 blueprints, palettes, registry.

**Digital Empire SFX Pack**: 234 WAVs (CC0/original, commercial OK) in 10 folders (whooshes, impacts, risers, pops/clicks,
dings, money, tech/glitch, camera/paper, funny, time). The current role vocabulary can't map impacts, money, glitch, dings,
camera or time sounds, so Benefic needs a richer role taxonomy.

### C. tensaikunai + RUBRIC editor (done). None exports to an NLE.
**rubric-editor** (`ROBONUGGET\robonuggets-rubric-editor\rubric-editor\`). Node 18 with no npm dependencies,
`server.mjs` on 127.0.0.1:50002, CC BY 4.0. Its `env.local` holds real keys: never copy it.
- `/cut` skill (`skills/cut/scripts/`).
  - `transcribe.mjs`: AssemblyAI universal-3-pro with disfluencies and a VERBATIM prompt / ElevenLabs Scribe /
    local Whisper → `words.json`. Also writes `sentences.txt`, which starts a new line at gaps over 1.2 s to expose retakes.
  - Claude writes `plan.json` (`sections[].keep [[s,e]]`, `why`, `check:` flags; the last clean take wins).
  - `cut.mjs`: snaps each edge to the audio (10 ms dB, noise floor +14, quiet runs of 120/250 ms, 0.1 s of air,
    frame snap), checks for a split word, finds retakes left in (repeated 4-word phrases), writes a `--dry`
    `cut-review.md`. Renders a 720p review copy and `history.json` versions.
- `tools/make-project.mjs`: `spec.json` → filmstrip, waveform peaks, 540p raw proxy, `reels-data.js`/`source-data.js`.
- Editor UI (`app/editor.html`, `editor-timeline.js`):
  - Two stacked videos (the cut + the raw proxy) play the new edit with no re-render (`buildPlan`).
  - Cut time ↔ raw time is matched by word alignment plus waveform correlation.
  - Lanes: SEC / PINS / SCENE / CUTS (with reasons) / V1 filmstrip / V2 overlays / A1 waveform / WORDS / sound layers.
  - Drag edges to restore footage; split; only the visible stretch is drawn.
- Comments: PIN (x,y), ADD (a span of raw), layer comments, approve per clip. A shim mirrors localStorage to disk.
- **"Copy comments" markdown** (trims + new keeps as JSON + numbered notes with the words being said)
  + "Teach my /cut" → `my-style.md` learning loop.
- Export request → `tools/render-export.mjs`: frame-exact cut from raw, crop, loudnorm −16, NVENC with x264
  fallback, ffprobe check. Contact-sheet style catalogue. `references/ai-video-editing-system/` = the tutorial pipeline.

**Videohub** (`tensaikunai\Videohub-main\`). MIT. Node 22 + MCP SDK + puppeteer. A studio for films written as code.
- **`hub_wait` long-poll MCP**: the agent's call stays open until the user acts, fed from `inbox.json`, so there is no copy/paste.
  `hub_plan` (scene cards with approval), `hub_ask` (click-to-answer questions with picture options), `hub_render` partial.
- Live preview: `window.renderOut(t)` + `READY` contract; the audio is the clock; reloads in place on file change.
- Notes: frames cut by ffmpeg, the drawing overlaid, a **close-up of the drawn region**, the narration at that moment;
  status open → claude → fixed → approved/reopened; a "Check fixes" before/after tour.
- Compare (side-by-side / wipe / difference), review proxy with a keyframe every 6 frames, J/K/L, frame-exact timecode.
- Sound: stems with level/mute/solo, live Web Audio mix, level curves with duck entries, synthesized SFX library, `tweaks.json`.
- Chunked render with **partial re-render of only the chunks a note touched**; "watch only the changes"; versions.json; hard-linked outputs.
- Autoscan QA (black frames, flicker, freezes) with no tokens. Reads Claude's session files to show progress.
  Cleanup that never hard-deletes.

**SnippStudio** (`tensaikunai\SnippStudio-main\`). **GPL-3: copy ideas, not code.** Electron + React + mediabunny/WebCodecs.
- Full NLE model (`types.ts`): tracks, clips, keyframes, transitions, grade, speed curves, captions, notes, markers.
- About 65 commands, each one schema that serves as both the undo unit and the agent tool. Ripple engine.
- **Agent drafts + content-based replay** (`agent/replay.ts`): agent edits land as a draft you accept all or part of; an op whose
  content has gone is dropped with a reason. Word addresses (`line#i`). Analysis results applied by id with `except`.
  `frames` grid image. `changes since v`. agentLock. Team-mode colours. Ready jobs run locally for zero tokens.
- Text-based editing (delete words = cut). Silences, fillers (including sound bursts no word covers), repeats via LCS.
  Subtitles and notes follow their clip.
- Local Whisper medium (ONNX/WASM). Caption system with 18 word entrances, karaoke pill, auto keywords, boil, emoji.
- Fit-to-voice / numbered images / **auto B-roll by filename**. **Beats** (`audio/beats.ts`): cut on beats, transitions on beats.
- Audio: noise clean, de-ess, auto-duck, EBU R128 loudness, synthesized transition SFX/risers.
- GPU effects that are identical in preview and export (LUT, grain, chromatic aberration, glow, halation…). 31 template graphics. Code clips.
- Export with WebCodecs, an encoder check first, parallel render processes, preflight/verify. SRT. No NLE export.

## Roadmap
(pending)
