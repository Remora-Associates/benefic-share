# Benefic: Reverse-Engineered Feature Catalog

This catalog lists every feature in the existing editing systems the user owns, and explains how each one works.
Benefic will be assembled from these parts. The companion file `ROADMAP.md` says what gets built, in what order, from which part.

*Compiled 2026-11-26 from a full read of 5 folders (three research agents), plus the transcript in
`YOUTUBE TUTORIALS\How to Fully Automate Your Video Editing with Claude (Full Course).md`.*

---

## 0. How to read this

- **Paths** are relative to each source's root, as listed in the index below.
- **"Steal"** means worth copying. **"Avoid"** means a known weakness.
- **Licences:** Benefic is personal use only and never distributed (user decision, 2026-11-26). The GPL / Remotion
  restrictions noted below don't apply, so code from any source can be reused directly. The licence column is kept for reference only.
- Section 11 holds the cross-source feature matrix, section 12 the data schemas, section 13 the gaps nothing covers yet.

### Source index

| # | Source | Root | What it is | Licence |
|---|---|---|---|---|
| 1 | **motus** v0.5.1 | `EDITOR\AI EMPLUYEE LAB\motus-main\motus-main\` | Full talking-head 9:16 editor: ingest → cut → plan → browser Studio → render. 7 style packs | check before copying code |
| 2 | **Claude-Video-FX** v1.1.0 | `EDITOR\AI EMPLUYEE LAB\Claude-Video-FX-v1.1.0\Claude-Video-FX\` | 24 effects for 9:16 talking heads + splicer (Remotion + Python) | Remotion licence limits; RVM model GPL-3 |
| 3 | **Motion-Graphic-AI-Employee** v1.0 | `EDITOR\AI EMPLUYEE LAB\Motion-Graphic-AI-Employee-v1.0\ai-motion-graphics-employee\` | Beat-synced 16:9 software promos, no footage (Remotion) | Remotion licence limits |
| 4 | **rubric-editor** v1.0 | `ROBONUGGET\robonuggets-rubric-editor\rubric-editor\` | `/cut` skill + browser review editor | CC BY 4.0 (credit "RUBRIC Editor by Jay E \| RoboNuggets"). **`env.local` holds real API keys: never copy it** |
| 5 | **Videohub** | `EDITOR\tensaikunai\Videohub-main\Videohub-main\` | Studio for films written as code; MCP review channel | MIT |
| 6 | **SnippStudio** v1.1.0 | `EDITOR\tensaikunai\SnippStudio-main\SnippStudio-main\` | Full offline Electron NLE with agent drafts | **GPL-3: copy ideas only, never code** |
| 7 | **Claude Code Club** | `EDITOR\CLUADE CODE CLUB\` | 8 step skills + PDF "How Claude Edits An Entire Video" | check before copying code |
| 8 | **Creator Skill Pack** | `EDITOR\Ajené Pinnock\Creator-Skill-Pack\` | 22 style/template skills + HyperFrames skills + `watch` | HyperFrames Apache-2.0; `watch` MIT; templates check |
| 9 | **Digital Empire SFX Pack** | `EDITOR\Ajené Pinnock\Digital_Empire_SFX_Pack\` | 234 WAV SFX in 10 folders | CC0 / original, commercial OK |
| 10 | **Tutorial** | `EDITOR\Benefic\YOUTUBE TUTORIALS\` | The YouTube course transcript | n/a |

**Big picture:**
- **No source exports a full edit to DaVinci Resolve** (or FCPXML, EDL or OTIO). The only editor-timeline export anywhere is an FCP7 XML for B-roll placement in the pack's `personal-broll-library`.
- **Most of #1, #7 and #8 is macOS-only** (Apple Vision, Swift, VideoToolbox, zsh). Benefic is Windows-first.

---

## 1. The tutorial: the target workflow

The course this project is modelled on. Its key ideas:

- **The editor is a project folder:** `CLAUDE.md` defines the editor agent, `.claude/skills/` holds one skill per step (an SOP each), and an orchestrator skill chains them.
- **Pipeline:** intake → rough cut → audio polish (+ optional enhance) → colour grade → graphics & captions → SFX → background music → human review/revisions → export.
- **Intake:** give a path or folder rather than drag and drop. Several clips at once is fine.
- **Rough cut:** local **WhisperX** (free, accurate word-level timestamps, so cuts land on word edges). Keep the **last good take**, remove outtakes, silences and ums.
- **Audio polish:** amplify, then a hard limiter at −6 dB. **Enhance** (optional): ClearerVoice-Studio removes buzz and room noise.
- **Colour grade:** a fixed preset (LUT such as "autumn", saturation 120, LUT intensity 80).
- **Graphics:**
  - HyperFrames writes HTML animations and records them to video.
  - Each graphic is **its own transparent `.mov`** on one layer over the A-roll, so a revision only swaps one file instead of re-rendering everything.
  - Captions are built the same way.
  - Process: plan → build → QA → rebuild.
- **Presets = taste:**
  - `presets/` holds the style.
  - **Style sampling:** yt-dlp downloads a reference video, Claude analyses it and writes a preset. For accuracy, recreate effects one at a time.
  - Finishing look: grain, scan lines, glow, chromatic aberration, lens distortion; alternate dark and light full-screen backgrounds.
- **SFX:** a library plus a placement protocol (e.g. a faint click as each caption word pops), or synthesize sounds in Python.
- **Music:** find copyright-free music (YouTube / Epidemic Sound MCP) and sit it under the voice.
- **Review in an NLE:** Premiere MCP bridge; **DaVinci Resolve 21.1+ ships an official MCP (paid Studio only)**; Final Cut via SpliceKit; Instagram Edits. A change only swaps one file instead of re-rendering a draft.
- **Learning loop:** after fixing things by hand, say *"look at my changes and bake them into the skill/preset so it comes out right first try next time."*
- **Export:** a single export at the right settings (no double re-encode), platform presets, and a copy to Downloads.
- **Model and effort:** Fable/Opus on high effort gives better graphics; "take as much time as you need" makes a difference.

---

## 2. motus v0.5.1 (the strongest base)

The closest thing to a complete editor among the sources.
- **Stack:** Node ≥22 with **zero npm dependencies**; ffmpeg/ffprobe; Chrome/Edge driven over a **hand-written DevTools Protocol client** (`engine/lib/cdp.mjs`); Python faster-whisper (`large-v3-turbo`); optional Swift / Apple Vision (macOS).
- Packaged as a Claude Code plugin (also installed here as the `motus:*` skills).
- **Three parts:** `engine/` (no creative decisions), `styles/<id>/` (style packs), `skills/` (agent procedures).

### 2.1 CLI (`engine/bin/motus.mjs`, every command takes `--json`; errors come back as `{error, fix}`)
- **App and agent loop:** `app`, `next` (blocking job claim), `say` (progress line), `done`.
- **Engine:** `doctor`, `styles`, `init`, `ingest`, `sheet`, `conform`, `capture`, `logo`, `validate`, `stills`, `studio`, `wait`, `ack`, `render`, `resolve`.

### 2.2 Pipeline

**1. init** (`lib/project.mjs`) probes the source and writes `project.json` (rational fps, stage status).

**2. ingest** (`lib/ingest.mjs`). Everything stays on the source timeline:
- `audio.wav` at 48 kHz with `aresample=async=1:first_pts=0`, so sample n is exactly time n/48000.
- **Silences:** `silencedetect=noise=-34dB:d=0.18` → `silences.json`.
- **Face track:** `swift/motus-vision.swift` (Apple Vision segmentation + landmarks) → `framing.json` (eyes, head top, chin). `chooseCrop` places a 9:16 window with the eyes above centre. **macOS only.**
- **Transcript** (`py/transcribe.py`):
  - faster-whisper with beam 5, word timestamps, VAD (min silence 300 ms), `condition_on_previous_text=False`, `initial_prompt` = the names to spell.
  - Audio is decoded by ffmpeg to 16 kHz float; falls back from CUDA to CPU.
  - Output `transcript.json` as `{words:[{i,w,start,end,p}], segments}`. Also accepts a supplied transcript, or an srt/txt as a spelling hint.
- **`snapWordsToSpeech`:** pulls word edges out of measured silences (≥0.15 s), because ASR stretches words into dead air.
- **Contact sheets:** 6×5 tiles with **the time burnt into each tile** (`drawtext`). This is what the vision model "watches".
- **`findRetakes` → `retakes.json`** (suggestions only): a phrase of ≥3 words repeated within 12 words (drop the first attempt); fillers; stutters.
- **`suggestCuts` → `cuts.suggested.json`:** pauses over 0.32 s are tightened to a 0.07 s handle each side; head and tail trimmed; minimum kept range 0.25 s.

**3. understand (agent)** reads every word (suspicious when `p` < 0.6), every sheet, the framing and the retakes, then writes `understanding.json` (topic, audience, promise, outline, claims, entities, asrFixes, evidence wishlist).

**4. cut + conform** (`lib/conform.mjs`). The agent writes `plan/cuts.json` as `[{in,out}]`.
- **Audio-checked cut rules:**
  - Re-transcribe with a disfluency prompt and no VAD.
  - Re-check any word longer than 0.5 s (it may hide a merged retake).
  - Cut points must sit in an **energy trough** (10 ms RMS, ≥20 dB under speech); never at a dip inside a word.
  - Pauses over ~0.18 s are trimmed to ~0.12 s.
  - Re-transcribe 5 s around every join afterwards.
- **Conform:**
  - Frame-exact `select='between(n,a,b)+…'` in one ffmpeg pass, 9:16 crop, CRF 12.
  - `voice.wav` with sample-accurate `atrim` and **8 ms fades at every join**.
  - **`retimeWords`:** each word goes to the kept range it overlaps most; dropped if less than 40% of it survives.
- **`timeline.json`:** `{fps:[num,den], frames, map:[{out,in,len,outFrame,inFrame,frames}], framing}`. A complete source→output map, effectively an EDL.
- **`packed.mp4` preview proxy:** footage, matte and wide view **side by side in one frame**, so a single decode keeps them in sync.

**5. plan (agent) → `plan/edit.json`:**
- Scenes **tile the transcript by word index**, so changing the cuts doesn't invalidate the plan.
- 2–4 genuinely different **options (A/B/C)** per scene, each with a layout, slots, elements and `beats[].at` (a word index, `{t}` or `{rel}`).
- `key` keeps an element on screen across scenes.
- `captions.fixes / emphasis / breaks / hide` keyed by word index.
- `audio {sfx, music, bed, musicGainDb}`.
- **Evidence gathering:**
  - `motus capture` screenshots a page and stores the **exact rectangles of the phrases** to highlight (DOM Range `getClientRects`).
  - `motus logo` fetches brand marks.
  - Product demo footage via yt-dlp, cut to 2–6 s.
- `lib/plan.mjs validateEdit` is strict: unknown fields are errors; word tiling; declared layouts only; assets must exist.

**6. self-review:** `stills --posters --sheet` renders option posters and sheets, checked against the style's checklist.

**7. Studio:** user review (2.4).

**8. render** (`lib/render.mjs`):
- **N parallel headless Chrome pages** each call `__motus.seekFrame(n)` and take a JPEG screenshot; ffmpeg encodes (H.264 high, CRF 15 / draft 23 at 540×960).
- **Mix:** voice to −14.5 LUFS + SFX events placed sample-accurately + music bed looped relative to the voice, then two-pass loudnorm to **−14 LUFS** with −3 dBTP PCM so the AAC stays under −2.

### 2.3 Style packs (`styles/<id>/`)
- **Files:**
  - `style.json`: manifest of layouts → slots → allowed elements → parameters → beats; look options; sfx; beds. Generated from element modules.
  - `STYLE.md`: the agent's planning guide, with numbers and rule IDs.
  - `style.js`: browser ES module with `setup(env)` and `compile(doc, env)`, returning `{el, seek(t), audio}`.
- **`seek(t)` must be pure** (no clocks, no randomness, no CSS transitions). **That is why the preview equals the render.**
- `src/tokens.js` holds every constant traced to `research/`. `env.kit` has easings, springs, seeded randomness, DOM helpers and text fitting. `env.footage.view()` composites the packed frame in WebGL.
- **7 styles:**
  - ribbon-depth (default)
  - editorial-proof (measured from 33 reels)
  - ember-brief
  - night-class
  - open-canvas
  - prop-room (22 code-drawn SVG props + `STANDARD.md` so the agent can draw new props)
  - seamline
- **New-style method** (`docs/ADDING_A_STYLE.md`, `skills/new-style`):
  1. 15–40 reference reels.
  2. **Nine parallel analyst sub-agents:** layout, type, hook, graphics, motion, structure, colour, audio, presenter.
  3. A verifier re-measures disputed numbers.
  4. Tokens → elements → frame-by-frame fidelity loop.
  5. Synthesized sounds.

### 2.4 App + Studio (local web UI)
- **App** (`lib/app.mjs`, `engine/app/`, port 4700):
  - Drop a video, choose cut mode (raw / locked), names to spell, and a look.
  - **Agent job queue** (`lib/workspace.mjs`): `claimJob`/`nextJob` block for up to 5 min, a heartbeat shows "Claude connected / working on…", and a claimed job resumes after a restart.
  - Writes require an `x-motus: 1` header (CSRF).
- **Studio** (`lib/server.mjs`, `engine/studio/`, 127.0.0.1 only, Host-header check, exits after 6 idle hours):
  - **Monitor:** iframe running `stage.html?mode=preview` plays `packed.mp4` and calls the style's `seek(videoTime)` every frame (same code as the render).
  - **Scene grid:** 9:16 tiles loop the picked option; hover A/B/C to preview; only on-screen tiles play.
  - **Per scene:** option cards, pick, note, lock. Safe-zone overlay (Instagram Reels).
  - **"Send notes to Claude"** posts `/api/submit`, which wakes `motus wait` / `next`. **"Render final"** is enabled once every scene is locked, with SSE progress.
  - **Keys:** J/K scenes, 1–4 pick, L lock, N note, Space, S safe zones, Cmd+Enter send.
  - State in `review/state.json` and `review/submissions/NNN.json`.

### 2.5 Folders
`motus-projects/<slug>/` contains:
- `project.json`
- `analysis/`: audio, transcript, silences, retakes, sheets, understanding
- `plan/`: cuts, edit
- `conform/`: timeline, words, footage, matte, packed, voice
- `assets/`: captures, logos, launch
- `review/`
- `renders/`

### 2.6 Steal / avoid
**Steal:**
- Plans anchored to word indexes.
- Source→output `timeline.json` with rational fps.
- Packed proxy.
- **Pure `seek(t)`, so preview = render.**
- CDP renderer (no Remotion licence).
- A/B/C options with lock and notes.
- **Agent job queue with heartbeat.**
- `snapWordsToSpeech`, `findRetakes`, `suggestCuts`, `retimeWords`.
- "Verify the cut on the audio" procedure.
- Burnt-timestamp sheets.
- Phrase-rectangle captures.
- Strict validator.
- Nine-analyst style method.
- Windows hardening.

**Avoid / gaps:**
- Matte and face tracking are macOS only.
- 9:16 only.
- No beat sync.
- No B-roll library.
- No NLE export.
- One JPEG screenshot per frame is slow.

---

## 3. Claude-Video-FX v1.1.0

- **What it is:** 24 named effects for 9:16 talking heads. Claude reads the transcript, writes a config JSON, checks a still, renders, then checks a contact sheet.
- **Stack:** Remotion 4.0.534 + React 19, ffmpeg-static, Fontsource fonts; Python venv with **pinned** `faster-whisper==1.2.1`, `ctranslate2==4.4.0`, `onnxruntime==1.18.1`, `numpy<2` (newer versions crashed on AMD Zen3), opencv-headless.
- **RVM matting model** `engine/models/rvm_mobilenetv3_fp32.onnx`. Already installed on this machine as the `fx-*` / `video-fx` skills.

### 3.1 CLI (`engine/fx.mjs`)
`list`, `info`, `doctor`, `words` (cached whole-file transcript), `prep`, `render`, `still`, `sheet` (ffmpeg tile contact sheet), `frame`, `splice`, `browser`.

### 3.2 Pipeline (`prepClip`, cached per source / size / mtime / range in `engine/jobs/<slug>-<sha1>/`)
1. **Normalize:** 1080×1920, 30 fps, CRF 15, exact frame count, silent audio added if missing. Landscape is centre-cropped.
2. **Transcribe** (`scripts/transcribe.py`): faster-whisper `small` on CPU int8, word timestamps, VAD, vocab prompt (`--vocab`). Slices an existing whole-file transcript instead of re-running Whisper.
3. **Matte** (`scripts/matte.py`):
   - RVM MobileNetV3 via onnxruntime CPU, **works on Windows**.
   - `matte.webm` is a VP9 copy of the speaker with alpha.
   - `subject.json` holds a per-frame bounding box plus a summary `{box, centerX, headTop, headY, coverage}`.
   - `--contours` adds OpenCV polygons per frame; `--subject-only` gives a fast head location.
4. **Clean plate** (`scripts/plate.py`): averages background pixels over 150 frames where the matte doesn't cover; `cv2.inpaint` TELEA fills holes → `plate.png`. Used for the Vertigo dolly zoom.
5. **Props:**
   - `deepMerge` of defaults and config.
   - Assets hard-linked into the run folder.
   - **`fixes`** map: a misheard phrase becomes one caption word covering the same time.
   - `joinFragments`.
   - `reportTimeRefs` prints where each "@word" resolves.
6. **Render:** cached Remotion bundle, H.264 CRF 17 (draft 23 at half size), concurrency 60% of cores. Progress prints one line per 25% (agent-friendly).

### 3.3 Key mechanisms
- **"@word" time grammar** (`src/lib/time.ts`): any time key accepts `2.5`, `-1` (from the end), `"@course"`, `"@course#2"` (second occurrence), `"@course+0.3"`, `"@course:end"`, multi-word `"@build_your_own"`, or `{word,nth,offset,edge}`. Falls back to a prefix match.
- **Effect window** (`src/lib/shell.tsx`): `window:[a,b]` means plain footage outside the window and the effect inside; `endsEarly` lets the effect exit gracefully.
- **Matte sandwich:** footage → graphics → `MatteVideo` (cut-out speaker) on top, so graphics sit **behind the head**.
- **Captions** (`src/lib/captions.tsx`):
  - A new phrase starts on a gap over 0.45 s, at 4 words or 22 characters, or after punctuation.
  - **Auto-emphasis:** the longest non-stopword of 5+ characters.
  - Words enter on their spoken time with a 5-frame fade, blur and rise.
  - **6 looks:** pop, caps, twoTier, serif (gold gradient + sparkles), tracked, box.
- **Splice:** `fx.mjs splice base --segments "a.mp4@12.5,…"` drops rendered segments back into the full video under the base's continuous audio. Recipe: captions over the whole file, then each effect on its range with `window:[0,len-0.4]`, then splice.
- **Skills generated from metadata:** `tools/build-skills.mjs` builds each SKILL.md from `skill-src/` plus `effects/*.json`.
- `tools/master-audio.py`: two-pass loudnorm to −14 LUFS.

### 3.4 The 24 effects
| Effect | Needs | Idea |
|---|---|---|
| orbit | matte | cards on a tilted 3D ring; far cards pass behind the body |
| couch-wall | matte | masonry wall of 9:16 thumbnails pops out from the head |
| ui-world | matte | chat-app UI takes over; clips fly into a dropzone; slash command types; footage slides to a bottom panel |
| frame-break | matte | shot springs into a Reels phone window; head and hands break past its edges |
| digital-zoom | none | 25–35% punch-ins on emphasised words with a stacked-copy radial blur (`ZoomBlur.tsx`) |
| phone-mockup | matte | CSS iPhone beside the head plays out a chat app |
| checklist | matte | frosted card; items type in with human typing jitter; tick bursts |
| headline-wall | matte | headline, quote and tweet cards pop behind the speaker; highlighter swipe |
| zoom-through-cut | 2nd clip optional | push in with radial blur and spin → hard cut → pull out; hides a jump cut |
| chart-grow | matte | line chart draws behind the head and spikes |
| pull-back-reveal | none | footage shrinks into an editor window; agent panel ticks; render bar fills |
| green-screen | matte | speaker over a new background |
| paper-cut | matte | scrapbook; speaker as a sticker; ransom letters; boiling scribbles |
| doodle-boil | matte + contours | chalk outline traced from contours, re-wobbled every 3 frames |
| vertigo | matte + plate | dolly zoom on the clean plate |
| cover-story | matte | giant magazine masthead; head covers the bottom of the letters |
| glass-type | matte | 3D refractive glass word (normal map + `feDisplacementMap`) |
| match-cut | none | article pages; one red-boxed word pinned to the same spot |
| shutter-strike | subject | grid-paper desk; cards slam in per beat; freeze-frames |
| screen-push-digital | none | macro LCD subpixel type, word by word |
| liquid-glass-graph | subject | frosted card; counter + Catmull-Rom line |
| screen-push | subject | ball-pour container fills and overflows |
| over-the-shoulder-zoom | subject | stat cards; camera pushes to the other shoulder on the payoff |
| stack | tiles | end-card CTA wall of looping clips |

### 3.5 Steal / avoid
**Steal:**
- "@word" grammar.
- Matte sandwich.
- **RVM matte (Windows-capable)** + `subject.json`.
- Clean plate.
- Window + splice.
- `fixes`.
- Skills generated from JSON.
- `doctor`.
- Agent-friendly progress.

**Avoid:**
- 9:16 at 30 fps only; landscape centre-cropped.
- No cutting, no beat sync.
- Matte cached per exact range.
- `splice` re-encodes everything.
- Remotion licence.
- Whisper `small` mishears names.

---

## 4. Motion-Graphic-AI-Employee v1.0

- **What it is:** brief → **beat-synced software promo**, 16:9 at 60 fps. Bright white stage, product UI as the storyteller, a camera that is always moving. **No footage.**
- **Code:** a Remotion project in `motion-studio/`.
- **Docs:** `CLAUDE.md`, `WORKFLOW.md` (10 steps + **11-item 1–5 review rubric**, fix anything under 4), `STYLE_BIBLE.md`.

### 4.1 Features
- **Beat detector** `scripts/beats.mjs` (pure JS):
  1. 22.05 kHz mono → log-energy flux onsets for the full band and the low band (150 Hz kick).
  2. **Tempo** by comb filter over candidate BPMs (0.25 BPM steps, fractional lags, phase search, +15% half-beat bonus).
  3. **Downbeat** = the beat phase with the most kick energy.
  4. Bars + per-bar dB. **Drops** = a jump of ≥3 dB over the previous 2 bars. **Confidence** = on-grid ÷ off-grid energy (>1.5 is solid).
  5. Writes `beats.json` and prints a sparkline.
- **Music cutter** `scripts/music.mjs`: cuts on bar lines; `--filter-intro` sweeps a lowpass 350 Hz → 9 kHz into `--drop-bar` to **manufacture a drop**; fades; RMS-match; soft limit → `music.wav` + `grid.json {bpm,beat,bar,bars[],drop,length}`.
- **Synthesizer** `scripts/audio.mjs` (zero dependencies):
  - `cues.json` → a full bed (kick, bass, chord pad, arp, hats, reverb, sidechain).
  - SFX: whoosh, swoosh, click, tick, pop, chime, impact, riser.
  - `"music": false` renders SFX only on a licensed track's grid.
- **Timing in bars/beats:** `src/lib/grid.ts useGrid` → `at(bar,beat)`; per-video `timing.ts` places each scene so its entrance lands on the downbeat (`FROM = at(bar) − HANDOFF_OVERLAP[enter]`). Re-timing to a new track is automatic.
- **Time base:** written in 30 fps base frames, rendered at 60 fps.
- **Camera** (`kit/camera.tsx`): keyframes with motion blur from speed; `frameRect()` punch-ins never crop the subject; a "living camera" drifts on every scene.
- **Transitions** `kit/transitions.tsx`: cut / push / whip / zoom / iris / flash / pan / rise, with per-type overlaps; `PixelBurst`.
- **~90 kit components:** BlurWords, TypeOn, PromptBar, Cursor, NumberSlam, charts, globe, checkout form, code card, chat, waveform…
- **Theme:** `makeTheme({brand,color,font})` produces brand tokens.
- **Review** `scripts/review.mjs`: contact sheets (`--every 0.4`), `--audio` level report (average/peak dBFS, clipping, per-second sparkline, silent gaps).
- **Per-video render entries:** one broken video can't break another. Each scene is also registered as its own Remotion composition for scrubbing.

### 4.2 Steal / avoid
**Steal:**
- **The beat detector**.
- Bar-line cutter with a manufactured drop.
- Synth for royalty-free beds and SFX.
- Bar/beat timing.
- Downbeat hand-off maths.
- Rubric self-review.
- Audio report.

**Avoid:** no footage, transcription or captions; each video is hand-written TSX; Remotion licence; fonts need the network.

---

## 5. rubric-editor v1.0 (RoboNuggets)

- **What it is:** a `/cut` skill plus a review editor in the browser.
- **Server:** `server.mjs`, Node 18 with no dependencies, `127.0.0.1:50002`.
- **Frontend:** `app/editor.html`, `app/editor-timeline.js`, `app/home.html`, `app/contact-sheet.html`, `app/shim.js`.
- **How Claude fits in:** clipboard + files. No MCP.

### 5.1 Transcription (`skills/cut/scripts/transcribe.mjs`)
- ffmpeg makes a small 16 kHz mono 48 kbps MP3 for a fast upload.
- **Engines:**
  - **AssemblyAI** (`universal-3-pro`, `disfluencies:true`, plus a **VERBATIM prompt** asking it to keep repeats, false starts and fillers).
  - **ElevenLabs Scribe v1** (word timestamps).
  - **Local Whisper** (`--word_timestamps True`).
- **Writes:**
  - `words.json` `[{text,start,end}]`
  - `recording.json`
  - **`sentences.txt`**, which starts a new line at sentence punctuation **or any gap over 1.2 s (where retakes start)**. This is what Claude reads to plan.

### 5.2 Cut planning and edge snapping
- **`plan.json`:** `{sections:[{title, keep:[[s,e]], why:{"7.0":"false start, said again at 16.7"}, exact, note}]}`.
- **Rules:**
  - **The last clean take wins**, played whole; never join halves of two takes.
  - Pauses over 0.6 s are cut, keeping 0.1 s of air.
  - Keep quiet stretches while something is shown.
  - When unsure, keep it and flag it.
  - Prefix a reason with `check:` where the timing looks garbled.
- **`scripts/cut.mjs` snaps every edge to the audio:**
  - dB every 10 ms; noise floor = 10th percentile; quiet threshold = `clamp(floor+14, −60, −30)`.
  - **Start edge:** if inside sound, walk back up to 0.8 s for a 120 ms quiet run, else forward up to 1.5 s to the first sound; then −0.1 s of air.
  - **End edge:** walk forward up to 1.2 s for a 250 ms quiet run; then +air.
  - Snapped to frame boundaries, allowing for the stream start offset.
  - `exact:true` keeps your edges but still warns when an edge sits inside sound.
- **Checks:**
  - an edge that cuts through a word;
  - **retakes left in** (repeated 4-word phrases more than 1 s apart);
  - empty keeps.
- **`--dry` writes `cut-review.md`:** KEEP/cut rows with their words, the full **KEPT TEXT**, CHECK lines, kept vs raw duration.
- **Render:** `filter_complex_script` per run of keeps (gaps ≤8 s grouped), trim/atrim/concat, 720p review copy. Writes `cuts/<id>-vN.mp4` + `vN.words.json`; `history.json` versions per section.

### 5.3 Project builder (`tools/make-project.mjs`)
- `spec.json` → video copy (stream copy if the browser can play it), poster, **filmstrip** (1 frame/s, 96×54 tiles), **waveform peaks** (`pow(m,0.6)`), **540p raw proxy** (keyframe every 15 frames, only the span used).
- Writes `reels-data.js`, `source-data.js`, `fixes.js`, `approvals.js`, `resolutions.js`, `rubric.json`.

### 5.4 Editor UI
- **Player:** two stacked `<video>` elements, the finished cut (`#video`) and the raw proxy (`#stVideo`).
  - **`buildPlan`** plays segments: the cut where it still matches your edits, the raw proxy for footage you dragged back in, skipping trimmed parts. **You hear your trims instantly with no render.**
- **Cut time ↔ raw time:**
  - `buildAnchors`/`buildKmap` align shared words (6-word look-ahead).
  - `fitKmapToSound` refines each part by **Pearson waveform correlation** in 5 ms steps within ±0.5 s, giving sync within ~15 ms.
- **Timeline lanes:** SEC / PINS / SCENE / CUTS (removed parts with reasons) / V1 filmstrip / V2 overlays (B-roll, eye toggle) / A1 waveform / WORDS / sound layers with Mute/Solo (Web Audio).
- **Editing:** drag an edge to restore or trim (the raw plays while you drag), `C` split, `Del`, `H` hide cuts, Ctrl/Shift+wheel zoom/pan.
- **Performance:** only the visible stretch is drawn, so hour-long recordings stay smooth.
- **Comments:** PIN (`{t,x,y,note}` on the picture), ADD (`A`, a span of raw), layer comments, per-clip and global notes, Approve per clip. Undo/redo of 200 steps.
- **Save:** `shim.js` mirrors localStorage to `POST /api/state/<id>` (400 ms debounce, retry, offline banner, keepalive on unload); atomic writes on the server.

### 5.5 Feedback export + learning loop
- **"Copy comments for this clip / ALL clips"** builds markdown:
  - source trims (`EXTEND… Restores: "words"`), with **the new kept ranges as a JSON block**;
  - numbered PIN/ADD items with `Saying: "<words>"`;
  - already-applied items.
- Footer **"For my agent: Teach my /cut…"**: Claude folds the *principle* behind each fix into `skills/cut/my-style.md` (not a dated log).

### 5.6 Export
- The UI saves a request; `tools/render-export.mjs` carries it out:
  - frame-exact cut from the **raw**, crop, `fps=` source;
  - **loudnorm I=−16 TP=−1.5**;
  - NVENC (p5 cq18) with libx264 CRF 18 fallback;
  - never overwrites;
  - ffprobe + full-decode verify; `export-log.json`.
- **Contact sheet** (`app/contact-sheet.html`): a catalogue of 16 editing styles with trigger phrases (style picker).

### 5.7 Steal / avoid
**Steal:**
- **Edge-snap-to-audio + frame snap.**
- `sentences.txt` 1.2 s split.
- 4-word retake detector.
- plan.json `why` / `check:`.
- **cut-review.md KEPT TEXT**.
- **Stacked-video playback without render**.
- Word + waveform sync.
- **Copy-comments markdown** + Teach loop.
- Export as a request.
- Visible-only drawing.

**Avoid:**
- Manual copy/paste (no MCP).
- Single track, cuts only.
- ~90 KB monolith files.
- No NLE export.

---

## 6. Videohub (MIT)

- **What it is:** a local studio for videos an agent writes **as code** (a page that draws frame t). Not a footage editor.
- **Stack:** Node 22, `@modelcontextprotocol/sdk`, `puppeteer-core`, `zod`.
- **Server:** `server/hub.js` (HTTP + SSE, `127.0.0.1:7788`).
- **MCP over stdio:** `server/mcp.js` exposes `server/tools.js`; the CLI equivalent is `node server/cli.js <tool> '<json>'`.

### 6.1 Agent channel (`server/channel.js`, `server/tools.js`), the best idea in this folder
- **`hub_wait` holds the agent's tool call open** until the user does something.
  - Long-poll up to 100 s, looped inside one call; per-client budgets (Claude 540 s); progress every 20 s; returns "nothing yet, call again" before the client times out.
  - **No copy/paste and no ended turn.**
- **Per film** (`.videohub/`):
  - `plan.json` (versions)
  - `questions.json`
  - `inbox.json` `{seq, delivered, items:[notes | scene-note | answer | plan-approved | scene-approved]}`, with a cursor so each item is delivered once.
- **Tools:**
  - `hub_plan` (scene cards to approve)
  - **`hub_ask` (click-to-answer questions with picture options)**
  - `hub_wait`, `hub_live`, `hub_workspace`, `hub_project`
  - `hub_notes`, `hub_note_update({status:'fixed',reply})`
  - `hub_render({mode:full|partial|preview})`, `hub_job`, `hub_register_version`, `hub_cleanup`, `hub_finish`
- `inboxText()` formats each note: id, status, time range, frames, chunks, kind, the text, **the narration at that moment**, and paths to the close-up / annotated / start / end frames.

### 6.2 Live preview (`server/live.js`, `ui/review/live.js`)
- **The contract:** the page defines `window.renderOut(t)` (draws time t synchronously, pure) and `window.READY=true`; optional `VH_SCENES`.
- **Reloads in place** when the file changes.
- The player is an iframe wrapped to behave like an HTMLVideoElement; **the audio is the clock** and slow frames are skipped.

### 6.3 Notes (`server/notes.js`)
- `{id, t, t2, kind: visual|timing|sound|text|general, layer, text, region, drawing, frame, frames, chunks, say, images:{frame,annotated,crop,start,end}, status, reply, fixedIn, history}`.
- **Frames are cut by ffmpeg from the original file by frame number**, never grabbed from the browser `<video>` (it can come back black). The drawing is overlaid and a **close-up of the drawn region** is cut (8% padding, ≤640 px).
- **Status flow:** open → claude → fixed → approved, or reopened ("still there").

### 6.4 Review UI
- **Transport:** frame step, a timecode box (`1:23.45`, `m:ss:ff`, `k1234`, `+10f`), J/K/L, I/O, loop.
- **Drawing:** pen, arrow, rectangle, ellipse, pin, text.
- **Compare:** side by side / **wipe** / **difference**.
- **Review proxy:** keyframe every 6 frames, so stepping back is instant.
- **Timeline rows:** Picture / Audio / Scenes / Notes / Text / stems / SFX clip lanes; the ruler shows **render chunk boundaries** and changed ranges.
- **"Check fixes" tour:** before/after for each fixed note → approve or reopen. **"Watch only the changes."**
- **Autoscan QA** (`ui/review/autoscan.js`): checks frame by frame in the open preview for black/white frames, flicker, one-frame pops, frozen picture, long holds and hard cuts. **No render, no tokens.**

### 6.5 Sound (`server/sound.js`, `vhsound.mjs`, `soundedit.js`, `tweaks.js`)
- **Stems** found by name (`vo.wav`, `music.wav`, `sfx.wav`, `stems/*`), each with level 0–200%, Mute and Solo; live Web Audio mix synced to the player.
- **Level curves:** 0.12 s smoothstep ramps; `duck:` entries multiply (a duck never reaches silence). "Apply to film" rebuilds `mix.wav` and keeps the original.
- **Added sounds** from a built-in synthesized library (`server/sfxlib.mjs`) or your folder: drag, trim, fade, loop. Stored in `tweaks.json`.
- **`tweaks.json`** is the layer of user edits the agent must never overwrite.

### 6.6 Render queue (`server/jobs.js`, `guard.js`, `encoders.js`)
- **One render at a time** on the whole computer.
- **Chunked renders:** a partial render re-renders **only the 2 s chunks a note touched**, checks frame counts, joins with stream copy, re-lays the sound, saves `_vN.mp4`, and records `versions.json` `{changedRanges, chunks, notes}`.
- **Encoder probe:** NVENC / AMF / QSV / VAAPI / VideoToolbox / x264. CPU affinity, RAM watchdog, presets.
- **Outputs** hard-linked into `outputs/YYYY-MM-DD/`.
- **Render script:** canvas pixels → Worker → WebSocket raw RGBA → ffmpeg (lossless).

### 6.7 Other
- **Watched-folder catalogue** (`server/scan.js`): roles broken / silent / web / preview / clip / final.
- **Cleanup** that never hard-deletes (`janitor.js`).
- **Now/Skills pages:** read Claude's own session JSONL to show progress with zero tokens.
- 27 thumbnail templates (JSON).

### 6.8 Steal / avoid
**Steal:**
- **`hub_wait` + inbox** (no copy/paste loop).
- `hub_ask` with pictures.
- Plan cards with per-scene approval.
- **ffmpeg-cut close-ups with the narration attached.**
- Note status machine + Check fixes tour.
- **Chunked partial re-render** + watch only the changes.
- Live code preview.
- Autoscan QA.
- Wipe/difference compare.
- `tweaks.json` user layer.
- Session-file progress.

**Avoid:** not built for footage (no cutting, ASR, captions or NLE export); big UI files.

---

## 7. SnippStudio v1.1.0 (GPL-3: ideas only)

- **What it is:** a full offline Windows Electron NLE. The agent edits as a **draft**, and you review only what changed before accepting.
- **Stack:** Electron 43, React 18, zustand, TypeScript, **mediabunny** (WebCodecs), `@huggingface/transformers` (Whisper ONNX in WASM).
- **MCP over HTTP** inside the app (`src/main/agent-server.ts`): 127.0.0.1, bearer token, off unless "Agent access" is switched on.

### 7.1 Model and editing
- **`src/renderer/src/types.ts`:** `Project` (tracks, clips, assets, captions, markers, notes, LUTs, templates, look); `Clip` (in/out, transform, keyframe channels, volume keyframes, auto-ducking, fades, transitionOut of ~16 types, speed + speed curve, grade, blend, anim, `agentLock`); `Caption` (words, layer, style, anim); `WorkNote`.
- **About 65 commands** (`commands/*.ts`). **Each is one schema that is both the undo unit and the agent tool.** Ripple engine `commands/ops/ripple.ts`.
- **Tools:** split, slip, cutter, snapping, magnetic tracks, linked A/V, compound clips, adjustment layers, keyframes, speed curves, J/K/L; keyboard presets in Premiere and CapCut style.
- Copy-on-write undo; session versions + change log.

### 7.2 Agent drafts (`agent/tools.ts`, `edit.ts`, `drafts.ts`, `replay.ts`)
- **Ten tools:** `project`, `transcript`, **`frames`** (1–12 moments in one grid image), **`changes since v`**, `analyze` (silences, fillers, repeats, beats, preflight, image_plan, broll_plan, keywords; each returns a **result id**), `edit`, `notes`, `job`, `code_clip`, `wait`.
- **`edit`:**
  - Many ops in one call, in the times of version `base`.
  - Times can be **word addresses** (`"<line>#i"`, `"<line>#i-j"`).
  - `{"op":"apply","result":id,"except":[…]}` applies an analysis result without copying numbers.
  - `region.claim/release` for team mode.
- **Content-based replay** (`replay.ts`): each op records the content it refers to, then finds it in the current project; **an op whose content is gone is dropped with a reason**.
- **Drafts:** accept all / accept selected / take one range out / reject. Each accept is one undo; "back to before the agent" is one undo too.
- **Review strip:** ◀ n/N ▶ plays each change with Before/After.
- **Safety and ergonomics:** `agentLock` on clips; notes limited to a stretch or clips; team-mode colours per subagent; a **command box** whose exact ready-job phrases ("cut silences") run locally for zero tokens; token meter.

### 7.3 Analysis and text editing
- **Transcript as document:** delete words to cut picture, sound and captions together.
- **Silences** (`audio/silence.ts`): auto threshold by sensitivity; kept pause by pace; keep-music option.
- **Fillers** (`analysis/fillers.ts`): matched by sound shape, plus **bursts of speech-level sound that no transcribed word covers**.
- **Repeats** (`analysis/repeats.ts`): LCS word-sequence similarity at sentence starts; drop the earlier take, with a certainty.
- **Captions follow their sound** (`subtitles/follow.ts`) through moves, trims, ripples and speed changes. **Notes follow their clip** too.

### 7.4 Captions (`subtitles/*`)
- **Local Whisper Medium** in a worker (~10 min of speech ≈ 8 min on 6 cores).
- **Cue grouping:** word count / auto / sentence-clause / clause + pauses.
- **`CaptionStyle`:** font, outline, box, **18 word-entrance styles**, **karaoke pill**, **auto keywords** (`keywords.ts`), marker highlights, "boil", gradient, blend, fit-to-width, emoji pack, Shorts style.
- SRT and word-SRT import/export; word timing editor.

### 7.5 Auto-placement, beats, audio, effects
- **Fit to voice** (`subtitles/fit-voice.ts`): numbered pictures onto numbered subtitle lines / even / range. **Auto B-roll by filename** (`subtitles/broll.ts`) when the file's name words are spoken.
- **Beats** (`audio/beats.ts`, `components/BeatSync.tsx`): low-weighted onsets → tempo and beats; **`cutOnBeats`**, **`transitionsOnBeats`**.
- **Audio:** volume keyframes, EQ, compressor, limiter; **voice clean** (spectral FFT noise removal + de-ess, `audio/clean.ts`); **auto-ducking** with adaptive voice detection (`audio/ducking.ts`); **EBU R128 loudness** (`audio/loudness.ts`); synthesized transition SFX/risers 8 dB under the voice (`audio/timeline-sfx.ts`).
- **GPU effects** (`playback/fxgl.ts`, WebGL2): chroma key, **LUT .cube**, duotone, sharpen, vignette, **grain**, **chromatic aberration**, exposure, tint, highlights/shadows, mosaic, colour isolate, **glow, halation**. **Preview and export call the same `applyPixelFx`.**
- Transitions incl. light leak / film burn; camera looks; cinematic pans; masks; trackers; backdrops.
- **31 template graphics** (`templates/*.ts`) with every word, number and colour editable. **Code clips** use the Videohub renderOut contract, with "Edit values".

### 7.6 Preview and export
- **Preview:**
  - Live playback uses pooled hidden `<video>` elements composited on a canvas.
  - **Paused/scrubbing decodes through mediabunny** (the export path), so long-GOP 4K seeks are fast.
  - 640 px proxies; scopes; before/after.
- **Export:**
  - **WebCodecs** MP4/WebM up to 4K, MP3/M4A/WAV/GIF.
  - **Encoder check first** (`export/encoder.ts`).
  - **Parallel render processes** (`export/parallel.ts`).
  - Preflight and verify; SRT.
  - **No NLE export.**

### 7.7 Steal (re-implement) / avoid
**Steal:**
- **Drafts + content-based replay.**
- Commands that are both undo unit and agent tool.
- Word addresses.
- Analysis applied by id with `except`.
- `frames` grid.
- `changes since v`.
- Captions and notes that follow their clip.
- Audio-burst fillers.
- LCS repeats.
- Fit-to-voice / auto B-roll by filename.
- **cut on beats**.
- Caption style system.
- Same GPU effects in preview and export.
- Encoder check.
- Zero-token ready jobs.
- agentLock.

**Avoid:**
- **GPL code.**
- Huge files (`replay.ts` is 149 KB).
- Bundling a 0.94 GB model.
- CPU-slow ASR.

---

## 8. Claude Code Club (8 skills + PDF)

### 8.1 The PDF: "How Claude Edits An Entire Video" (`CLUADE CODE CLUB\How Claude Edits An Entire Video _ Claude Code Club (1).pdf`)

**Give Claude one job at a time.** Each job has an output you can inspect and a checkpoint ("loop engineering": a task plus a test Claude can run on itself).

**The six jobs:**
1. **Research and script.** Study outlier openings (borrow the shape, never the words). Claude audits every claim against an openable source; anything unproven is **cut, not softened**.
2. **The cut.** Word timestamps; keep the last clean take; close dead air; measure lip-sync drift. Three failure modes:
   - **Clipped last word:** breathing pad after the last word, checked at every join.
   - **Hidden false start** inside a kept segment: check the final transcript for restarts.
   - **Double take** worded slightly differently: scan for phrases repeated within a short window.
3. **The plan.** Beat map (every sentence + what's on screen; 140 beats on one video); references; a storyboard approved before building. Rules: **key words only**, **real text/SVG rather than screenshots**, **one focus per scene**.
4. **Build.** One subagent per section (6 in parallel); HyperFrames; **Opus plans (xHigh), Sonnet builds (medium)**; queue renders; **motion blur off** (~3× faster); half-size drafts.
5. **Check like a viewer.** **10 fps, not 1.** Six defects:
   - an animation that plays twice;
   - a split-second flash;
   - text too late to read;
   - a graphic over the face;
   - a word said twice;
   - lip-sync drift.
   
   Leave gaps between contact-sheet tiles (touching tiles look like glitches). **Prove the checker finds a planted problem.**
6. **Every note becomes a rule.** Fix the video, find the rule that should have prevented it, **rewrite it** (never stack a second rule). 36 notes came from one cut.

**Cost:** ~1.4B tokens (~$445 API), ~12 h of Claude time.

**Target UI** (screenshot): a dark timeline with **VIDEO / B-ROLL / GFX / CAPS / MUSIC / SFX** lanes; "won't edit anything until you say yes".

### 8.2 Shared conventions
- Each skill has `SKILL.md`, `README-for-members.md`, `rules/*.md` and `NOTES_LOG.md`.
- Everything goes into `work/` next to the video; the original is never touched.
- One job, then STOP for OK.
- Settings are script flags, never copied into notes.
- **Note loop:** fix → find the rule → **rewrite** it → log `date | note | rule | new wording`.
- No API keys (Suno via kie.ai optional, paid, ask first).

### 8.3 make-my-video (conductor), `make-my-video\SKILL.md`, `rules\order.md`
- Edits nothing itself. Asks what the video is, which layers to run, and which beats get effects. Writes **`work/PLAN.md`** with each layer `todo | skipped | approved`, so it can resume.
- **Layers:**
  1. cut → `cut.mp4`, `words_cut.json`
  2. beat map → `beatmap_timed.json`
  3. storyboard stills
  4. build graphics → `graphics_draft.mp4`
  5. footage effects
  6. SFX → `sfx_only.mp4`
  7. music → `sound_draft.mp4`
  8. check at 10 fps → `check_report.txt`
  9. patch → `patched.mp4`
  10. master
- **Gate rules:** a beat map belongs to one cut; **a changed cut invalidates every later layer's timings**; small problems are patches, never rebuilds; no final without a check; a repeated problem rewrites the rule.

### 8.4 cut-my-video, `cut-my-video\scripts\`
- **`transcribe.py`:** Whisper `base.en` (`small.en` for long reads) with word timestamps, faster-whisper fallback; glues ",000" number tokens → `words.json [{w,s,e}]`.
- **`make_cutlist.py`** (flags `--pause 0.6 --keep-gap 0.25 --lead 0.08 --tail 0.1 --sentence-gap 0.5 --retake-sim 0.6`):
  - **Lines** end on `.?!` or a gap over 0.8 s.
  - **Retakes:** the first 5 normalised words of a line are compared with the next 4 lines (SequenceMatcher ≥0.6, head ≥3 words). The earlier one is dropped and **the last take wins**.
  - **Keep segments:** start = first word −lead; end = **`sound_end()`** + tail. `sound_end` walks 20 ms RMS frames above `max(150, floor×4)`, never past the next word or 0.4 s.
  - Kept lines with a gap ≤0.6 s merge. **Doubled words** get a hole punched.
  - **"Sound between words":** gaps with 4+ loud frames are flagged as possible hidden false starts.
  - Writes `cutlist.json` + `cutlist.txt`.
- **`measure_sync.py`** (unique):
  - 64×36 grey patches; per-patch motion correlated with the audio loudness change for lags −4…12 frames.
  - The top 12 patches (the mouth) vote; parabolic sub-frame fit.
  - **Per-30 s windows show drift.**
  - **`sync_strips.png`:** 12-frame strips around b/p/m words after a pause, with the sound onset boxed.
  - **Shift the picture, never the audio.**
- **`apply_cut.py`:** trim/atrim/concat with the sync shift and 10 ms fades; **re-times words** → `words_cut.json`.
- **`apply_pickup.py`:** transcribes a re-recorded line, finds the best-matching line (last on a tie), splices it in with its own sync and a 30 ms fade.

### 8.5 beat-map, `beat-map\scripts\`, `rules\`
- A plan keyed to **word numbers, never seconds.** Treatments: `face` (default), `overlay`, `fullscreen` (only for a count that needs its objects, or a mechanism with no footage). `kind` = hero_word / list / count / logos / tag.
- **Hard limits** (`beatrules.py`, only the user changes them):
  - **≤6 graphics/min**, **≤35% of runtime**
  - ≥3 s clean gap, ≤15 s bare stretch
  - graphics 1.4–8 s long, items ≥0.34 s apart, ≤6 items
  - lead 0.12 s, tail 0.6 s
  - filler words can't be anchors
- **`validate.py`:** coverage, treatment rules, anchors, durations, **spoken count must match `count` and the items**, no back-to-back graphics, rate and share caps. **Never change a limit to make a plan pass.**
- `resolve.py` → `beatmap_timed.json` (graphic start/end, anchor time, item times); `timeline.png` (waveform, beats, treatments, anchors, PASS/FAIL).

### 8.6 storyboard-and-graphics, `storyboard-and-graphics\scripts\graphics.py`, `design-system.md`
- **Design system:**
  - 3–5 references → `design-system.md`: one accent, serif + sans, motion numbers.
  - "Ash" example: forest/moss/sage/cream, accent mist `#C3D0C0`, big 170 / text 62, radius 34, safe margin 96, ease power2.out, in 0.75 s / out 0.45 s, stagger 0.22.
- **Briefs (Opus) → builders (Sonnet subagents, one per 2–3 briefs, given only the briefs + design system)** write HyperFrames `work/graphics/<id>/index.html`.
- **Page contract:** 1920×1080 transparent, token block pasted unchanged, `data-duration`, `data-still`, GSAP paused timeline in `window.__timelines`.
- **`check-page`** fails a page on:
  - a missing or altered token block, or a wrong size or duration;
  - **any colour not in the tokens**;
  - **any font not in the tokens**;
  - **any visible number not in the beat map or spoken text**.
  
  Unspoken words give a warning.
- **Stills over real frames** (+0.6 s after the anchor) with the spoken words under them → `contact.png` → STOP for approval.
- **Build:** half-size draft, motion blur off, **`.render.lock`** one render at a time, one **ProRes-alpha `.mov` per beat**.
- **Composite:** `-itsoffset` overlay chain; `--only` patches one graphic. Fallback templates exist; full-screen never hard-pops (0.35 s fade).

### 8.7 effects-pack (10), `effects-pack\<effect>\`
- **Footage effects** share `ash.py`: extract frames → Apple Vision matte (`person_matte.swift`) → clean-up `tmix=3,erosion,gblur=1.2` → head position → HyperFrames page → transparent `.mov` → composite **under / speaker / over**.
- **Effects:** apple-vision-cutout (VP9 alpha), behind-me-burst, karaoke-captions (ASS `\alpha` + `\t`, scrim), orbit-cards, text-behind-you, before-after, digit-roll, prompt-card, receipt-card, step-tiles.

### 8.8 sound-and-music, `sound-and-music\scripts\`, `sfx\`
- **Rule:** "Sound is felt, not heard."
- **Kit:** `sfx\make_kit.py` synthesizes click / blip / pop / type / shutter families (3 variants each, seed 7) plus singles (whoosh, impact, rise…).
- **`place_sfx.py`:**
  - Face beats are silent.
  - **Landing sound by kind** (list/logos/tag → pop; count/hero → whoosh; shot → shutter); **step sounds per item** (list → click; count → blip).
  - **Level relative to the voice's loudest 23 ms window** (whoosh −2.8 … type −16) **−8 dB overall**.
  - Whoosh 0.10 s early; **0.15 s minimum gap**; variants rotate.
  - Writes `sfx_cues.json`.
- **`mix_music.py`:**
  - `--drop-at` finds the track's biggest energy jump and offsets it so **the drop lands on the biggest reveal**.
  - Sidechain duck (ratio 2.5); bed **19.5 LU under** the voice; glue compressor; **two-pass loudnorm −14 LUFS / −1.5 dBTP**.
  - **Re-measures the written file** → `music_report.json`.

### 8.9 check-my-video, `check-my-video\scripts\`
- **`check_frames.py`:**
  - **10 fps contact sheets** (6×5 tiles = 3 s, **10 px white gaps**, true timestamps).
  - Scene-change detection; **two jumps within 0.5 s = possible flash**; repeated words; graphics under 0.5 s.
  - `--frame` for a full-size frame; **`--mouth`** gives 8 frames over 0.5 s for lip sync.
- **`patch_window.py`:** fix a window under 10 s with 0.3 s crossfades; total length and audio unchanged.

### 8.10 video-editor-starter
All in one: transcribe → cut → captions → graphics → draft → self-check → notes→rules → final.
- **`make_captions.py`** (ASS):
  - Phrase plan with an accent word.
  - Over 3 words splits into two lines.
  - **Unspoken words are present but invisible (`\alpha&HFF&`) so the layout doesn't jump.**
- **Graphics:** `title` / `list` in `dark` or `paper` style.
- **Rules:** a graphic stays ≥2 s + 0.35 s per word; never two at once.

### 8.11 Steal / avoid
**Steal:**
- **PLAN.md gate conductor.**
- **Notes→rule rewrite loop.**
- Word-number beat maps with ceilings.
- **Measured lip sync.**
- Pickup swap.
- **check-page token/number enforcement.**
- Opus brief / Sonnet build.
- Stills before render.
- Render lock.
- Patch windows.
- 10 fps gapped sheets.
- Voice-relative SFX.
- Drop alignment.
- Re-measured master.

**Avoid:**
- Whisper-only loose edges.
- 16:9 graphics only.
- No B-roll.
- No preview UI.
- No NLE export.
- Mac-only effects.

---

## 9. Creator Skill Pack (Ajené Pinnock)

22 template skills plus 9 HyperFrames engine skills plus `watch`, all installed as the user's skills.
- **Requirements:** macOS, Node 22+, HyperFrames, ffmpeg, yt-dlp, Python, Chrome.
- **Root:** `Creator-Skill-Pack\skills\`.

### 9.1 Shared profile and placeholder system (`creator-setup\`)
- **`~/.claude/creator-profile/profile.json`:** creator/brand names, handle, platform, niche, **accent, bg, paper, grey**, fonts in three roles (main / accent / caption), **transcriber**, folders (work_root, projects_root, sfx_dir, music_dir, proof_dir), music rule. Per-skill answers live under `skills.<name>`.
- **Fonts:** `{"file":…}` or `{"local":[…]}`. No fallback font is ever shipped.
- **`notes/<skill>.md` "## Style overrides"** (dated) **win over SKILL.md defaults**.
- **`setup/apply_profile.py`:**
  - Snapshots templated files to `.pristine/` and always re-renders `@@UPPER_SNAKE@@` from them, so answers can change.
  - **Derived tokens:** ACCENT_RGB, **ACCENT_LIGHT**, **ON_ACCENT** (contrast pick), ACCENT_DARK, ACCENT_TINT, FONT_*_SRC_CSS.
- `scripts\apply_all.py` fills every installed skill.
- **The interview** (`setup\SHARED-SETUP.md`):
  - One question per message; never guess or pull answers from memory; show swatches and font samples.
  - Brand colours read from a logo or site; fonts found on disk; **API keys never pasted in chat** (env var, checked without printing).
  - **References they love:** watch 2–3 videos, compare with the defaults, and turn the chosen differences into rules.

### 9.2 `stt.py`: one transcription entry point (copied into every skill)
- Always returns the **ElevenLabs Scribe shape** `{words:[{text,start,end,type,speaker_id}],text,_engine}`.
- **ElevenLabs:** `scribe_v2` → `v1`, word granularity, audio events, diarize, **keyterms**.
- **Local:** `npx hyperframes transcribe --json` (Parakeet or whisper.cpp).
- Engine from `$STT_ENGINE` or the profile. Never use a chat connector's transcribe tool.

### 9.3 Two frame-accurate tight-cut pipelines

**Pipeline 1** (business/personal reels, `business-short-form-reels\scripts\`):
1. `01_transcribe.py` → `el.json`.
2. `01b_el_to_tx.py` prints the script with pauses marked.
3. **Claude writes `flubs.json`** (failed takes; keep the last complete take) plus optional `protect.json` / `fix.json`.
4. **`02_cut.py`** (`--gap 0.12 --pad-out 0.035 --pad-in 0.025`, fps 24000/1001):
   - Word edges from **full-band RMS: boundary = ≥100 ms below −46 dBFS** (not Whisper's times).
   - Gaps over 0.12 s cut with pads.
   - Short sustained-sound gaps are kept as part of a word.
   - **Breath removal** by autocorrelation voicing (<0.45) + quiet (<−30 dB) for ≥0.18 s.
   - Writes **`edl.json {keeps:[[f0,f1]],dur,fps}` in source frames**.
5. `02b_guard_words.py`: no cut eats into a kept word.
6. **`03_verify_cut.py`:** **transcribes every removed gap that has sustained sound** (reveals hidden retakes), then transcribes the whole edit to read as a script.
7. `04_render_cut.py`: frame-accurate `select` in chunks of 50 terms, **8 ms audio crossfades**.
8. `05b_cut_words.py`: maps words through the EDL (no second transcription).
9. **`cut_times.py`:** each cut's frame, `switch = frame/fps − 0.002`, **jump magnitude** (<7.5 small, else "MUST switch or hide").
10. `check_cuts.py`: verifies the **rendered** reel's mode switches sit on edit cuts.

**Pipeline 2** (broll-stacked, panel, glass, essay, educational, clips, `scripts/cut/`):
1. `01_prep.py`: warns on **VFR** (prints the CFR fix) and **HDR**.
2. `02_transcribe.py` → numbered `words.txt`.
3. **Claude writes `drops.json {words:[[i,j,"reason"]], secs:[[a,b,"reason"]]}`.**
4. `03_cut.py` → `edl.json`, `cut_words.json`, `cuts.json` (joins, `big`).
5. **`04_verify.py`:** re-transcribes the edit and `difflib`-compares it with the intended words → **MISSING / EXTRA / CHANGED / PAUSE / REPEAT**, head/tail silence.

### 9.4 Shared conventions
- Setup gate every session.
- **Preview first** (720p), timestamped notes, `build_vN.py` / `plan_vN.json` versions.
- **`review_events.json`**: a stable id and time for every graphic and caption, so a note maps to one item.
- Report everything invented.
- **Real assets beat drawn ones:** `find_assets.py` search order; **tier ladder** (exact real example → screenshot → photo → illustration → custom → stock); `assets.json` ledger; checked by eye (watermarks, cookie walls, <800 px).
- **Look rules:** no watermarks; figures in the main font; green positive, red negative; no em dashes on screen.
- **Safe zone** y 270–1500, captions above 1250, side margins 65 px.
- **Phone copy:** two-pass H.264 under 30 MB.
- **Gotchas:** use `pathLength="1000"` for dash animations; GSAP resets CSS `translate`; `//` comments in injected JS kill the rest of the line; many ffmpeg builds have no drawtext, so all text is HTML.

### 9.5 The style skills
| Skill | Look | Engine |
|---|---|---|
| business-short-form-reels | 9:16 rotating FACE (slow zoom-out, one-word captions, real reels behind the head) / SPLIT (animation top, face bottom) / FULL animation; 2-line hook; Liquid Glass pills; real IG notification banners, Google Docs, Notion; **every mode switch on a real cut** | pipeline 1 → `07_crops.sh` (+ `hyperframes remove-background` cutout) → `engine\reel_engine.py` + `kit.py` (25 components) → `engine\mix.py` |
| personal-short-form-reels | fast FACE / own B-roll bursts 0.9–1.5 s / screen-recording split; word-held captions; every cut hidden by a window | pipeline 1 → `psf.py` over reel_engine |
| broll-stacked-text-edit | tight cut, library B-roll explains or hides cuts, every line captioned, selective stacked captions | pipeline 2 → B-roll catalogue → `07_text` → render |
| explainer-panel-reel | close-up ⇄ dot-grid panel with the speaker in a rounded bottom panel, head popping out; diagram explainers | pipeline 2 → `panel_engine` |
| glass-explainer-reel | panel edit + business graphics on rectangular Liquid Glass cards; signature metaphor; SFX on by default (~40 per 90 s) | `glass_engine` + `glass_kit` |
| visual-essay-reel | black studio, accent glow; cutout presenter lower 48%; **evidence wall** (claim → proof mapping table) | `essay_engine` |
| image-cluster-reel | presenter low; 1–3 found metaphor images hard-pop above the head; tiny left captions; grey-silhouette mode for scripts | `cluster_reel.py`, `fetch_images`, `check_images` (watermark check) |
| cutout-backdrop-reel | cutout over a full-bleed image per idea (1.5–3 s), jumping corners; opening collage + hook | `cutout_reel.py` |
| cutout-grid-reel | 2×2 grid changing together; cutout centred at 540 px; chest captions | `grid_reel.py` |
| depth-ui-reel | full frame; real UIs (YT grids, channel cards) behind the head; punch-ins on sentence cuts | `depth_engine` |
| ranking-format | S–F tier table; item cards pop and shrink into rows on the verdict; face-rule placement test | `rank_engine` + `layout.py` |
| fitted-stacked-captions | huge accent anchor word with small words fitted into its letter outline; ProRes 4444 overlay mode | `fit_captions.py` (Chrome canvas) |
| split-reel | face top, black diagram panels below (**Remotion**) | `kit\` Remotion + `composite.py` |
| educational-youtube-editor | **16:9** long form, 5 states (head / float / panel / 50-50 split / full); decision engine scores moments 1–5; intro density rules; motivated punch-ins; asset tiers; **audit** (`audit.json`); chunked render; `09_review` sheets + 21-question checklist | pipeline 2 → `content_map.json` → `yt_engine` + `yt_kit` |
| split-screen-document-plus-animations | document left / creator right; full screen when they look at the camera (gaze tracking); graphics only in full-screen parts; frame-mismatch checker | Tella tracks → `01_split` → `doc_kit` |
| lesson-doc-builder | 960 px white teaching "report" for screen-recorded lessons | HTML/CSS → `render.cjs` |
| coaching-call-clips | mine long calls: score 8 criteria /40 with gates; story-edit clips by word ranges; **two editing prompts per clip (16:9 + 9:16)**; face-protected reframing | diarized transcript → `clips.json` → `coach_engine` |
| youtube-clips | the same, from a YouTube URL (uses chapters and "most replayed") | yt-dlp → same pipeline |
| video-to-written-content | video → emails, community posts, LinkedIn, X threads in the creator's voice | transcript → writing |

### 9.6 B-roll library (`personal-broll-library\scripts\broll.py`)
- Semantic B-roll search: SQLite **FTS5 BM25** + quality blend + concept expansion + **Claude rerank**.
- `broll.py export` writes **FCP7 xmeml v4** + Premiere JSX + CSV. **The only NLE export in any source** (B-roll placement only: main video on V1, B-roll on V2, markers).

### 9.7 Sound (`business-short-form-reels\engine\mix.py`, `scripts\sfx_probe.py`)
- **`sfx_probe.py`:** walks the SFX folder, measures length and peak, **guesses roles from filename regexes** (woosh, swish, swoosh, pop, shine, swirl, slide, accept, access, dtext, data, whip) → `sfx_map.json`, to be corrected by hand.
- **`mix.py`:** SFX by role with fallback chains; level `lv − peak − 8.5`; ~40 per 90 s; **never on cuts or punch-ins**; glides rotate. Music bed at a mean of −39 dB; master and phone versions written with and without music.

### 9.8 HyperFrames skills (HeyGen, Apache-2.0)
- **CLI loop:** `init` → **`catalog --query`** (~400 registry items) → author → `lint` → `check` (runtime, layout, contrast, motion) → `snapshot --at` → **`preview --background`** (Studio web editor: click to edit, drag/trim, export) → `render --quality draft|looks|delivery`.
- **Also:** `remove-background`, `transcribe`, `tts`, **`beats`** (beat grid for a music track), `timeline --json`, `history begin/undo/end`, cloud/lambda/cloudrun render.
- **Audio:** `data-fx-chain` (EQ, compressor, limiter, reverb…), automation envelopes, ducking. The same Web Audio graph runs in preview and render.
- **Animation:** GSAP default (+Lottie, Three.js…); **22 blueprints**; ~50 rules (asr-keyword-glow, chromatic-glitch, kinetic-beat-slam…); transition families.
- **Creative:** 9 palettes; 13 frame presets with caption skins.
- **Core contract:** `data-start / data-duration / data-track-index`, sub-compositions, determinism, `window.__timelines`.

### 9.9 `watch` (MIT)
yt-dlp + auto-scaled frames (≤100, ≤2 fps) + captions or Groq/OpenAI Whisper transcript. Used to study reference videos.

### 9.10 Steal / avoid
**Steal:**
- **One profile + re-renderable placeholders + style-override notes.**
- **One `stt` shape.**
- **RMS −46 dBFS edges + breath detector + gap transcription for hidden retakes + difflib verify.**
- `edl.json` in source frames.
- Jump-magnitude per cut.
- `review_events.json` ids.
- Asset tier ladder + ledger.
- Face-protection maths.
- Educational audit metrics.
- Clip scoring /40.
- 18 ready looks.

**Avoid:**
- **macOS lock-in** (Vision/Swift, VideoToolbox, zsh, Chrome path).
- Scripts duplicated in every skill.
- Two different cut pipelines.
- No unified timeline model.
- No NLE export.
- Thin SFX role vocabulary.

---

## 10. Digital Empire SFX Pack

`Digital_Empire_SFX_Pack\Digital Empire SFX Pack\`: 234 WAVs, 48 kHz 16-bit stereo, peak −1 dB. **CC0/original, commercial and client use OK, no credit needed.**

| Folder | Count | Use | Families |
|---|---|---|---|
| 01 Whooshes & Transitions | 33 | cuts, zooms, scene changes | Whoosh_Air, Mega, Slow_Motion, Swish ×13, Synth, UI_Swipe_In/Out |
| 02 Impacts & Booms | 49 | reveals, hooks, text slams | Bell_Hit, Cinematic_Boom, Explosion, Glass_Break, Metal_Slam, Punch, Sub_Drop, Thud |
| 03 Risers & Tension | 20 | before a reveal | Riser, Riser_Power_Up ×10, Tension_Drone, Heartbeat |
| 04 Pops & Clicks | 38 | captions, list items, screen recordings | Click, Click_Mouse/Select/Switch, Pluck, Pop_Text ×11 |
| 05 Dings & Notifications | 22 | wins, DMs, mistakes | Ding_Correct, Notification, Question, Success_Chime, Wrong_Error |
| 06 Money | 13 | revenue | Cha_Ching, Chips_Collide, Coins |
| 07 Tech & Glitch | 28 | AI/tech, pattern breaks | Glitch, Computer_Noise, Machine, Scroll, Zap ×10 |
| 08 Camera & Paper | 11 | freeze frames, notes | Book, Camera_Shutter, Page_Flip, Paper_Rustle |
| 09 Funny & Reactions | 13 | comedy | Boing, Splash, Weird |
| 10 Time | 7 | urgency | Bell_Ring, Clock_Tick |

**Gap:** the pack's `sfx_probe.py` role regexes only map whooshes, swishes, clicks, text pops, risers and chimes. **Impacts, money, glitch, dings, camera and time sounds are never auto-mapped.** Benefic needs a role taxonomy matching these 10 folders.

---

## 11. Feature matrix: best source per pipeline stage

| Stage | Best approach | Sources (files) |
|---|---|---|
| **Project as Claude folder** | CLAUDE.md + one skill per step + orchestrator | Tutorial; Club `make-my-video` |
| **Setup / doctor** | per-OS checks with fixes; one profile | motus `doctor`; Video-FX `doctor`; pack `creator-setup` |
| **Intake** | watched folders; probe; VFR/HDR warnings; multi-file | Videohub `server/scan.js`; pack `01_prep.py`; motus `init` |
| **Separate audio sync** | *(none for camera↔recorder)*. Nearest: waveform correlation | rubric `fitKmapToSound`; Club `measure_sync.py` (lip sync) |
| **Transcription** | one entry point, one shape; verbatim cloud or local word-accurate | pack `stt.py`; rubric `transcribe.mjs` (AssemblyAI verbatim); motus `transcribe.py`; Tutorial WhisperX |
| **ASR repair** | vocab prompt + fixes map + edge snap to silence | Video-FX `fixes`; motus `snapWordsToSpeech` |
| **Take selection** | last clean take, with a reason per drop | rubric `plan.json`; pack `flubs/drops.json`; Club `make_cutlist.py` |
| **Retake detection** | 1.2 s sentence splits, 4-word repeats, LCS, 5-word heads, **gap transcription** | rubric; Snipp `analysis/repeats.ts`; Club; pack `03_verify_cut.py` |
| **Fillers** | sound-shape + uncovered speech bursts | Snipp `analysis/fillers.ts`; motus `findRetakes` |
| **Edge snapping** | RMS quiet runs + frame snap; −46 dBFS word edges | rubric `cut.mjs`; pack `02_cut.py` |
| **Breaths** | autocorrelation voicing detector | pack `02_cut.py` |
| **Cut verify** | re-transcribe + diff; KEPT TEXT review | pack `04_verify.py`; rubric `cut-review.md` |
| **Conform** | frame-exact select, 8 ms fades, retime words, source→output map | motus `conform.mjs`; pack `04_render_cut.py` |
| **Lip sync** | motion/envelope correlation with drift windows | Club `measure_sync.py` |
| **Audio polish** | loudness, limiter, denoise, de-ess | Tutorial (ClearerVoice); Snipp `audio/clean.ts`, `loudness.ts`; pack `05_loudness.py` |
| **Beat map (speech)** | word-number plan + hard ceilings + validator | Club `beat-map` |
| **Beat grid (music)** | flux onsets, comb tempo, downbeat, drops, confidence | MGAE `beats.mjs`; Snipp `audio/beats.ts`; HyperFrames `beats` |
| **Scene plan** | word-anchored scenes, A/B/C options | motus `edit.json` |
| **Graphics engine** | HyperFrames, one alpha .mov per graphic | Club storyboard; Tutorial; pack engines |
| **Design enforcement** | tokens + check-page | Club `graphics.py check-page`; MGAE `makeTheme` |
| **Effects library** | 24 FX + 10 effects + pack kits + motus elements | Video-FX; Club effects-pack; pack kits; motus styles |
| **Captions** | phrase builder + emphasis + word entrances + karaoke + fitted stacks | Video-FX `captions.tsx`; Snipp `CaptionStyle`; pack `fitted-stacked-captions`; Club ASS |
| **Matte / cutout** | RVM ONNX (Windows) / hyperframes remove-background | Video-FX `matte.py`; pack `07_crops.sh` |
| **Face-safe placement** | head box → largest clear scale; face-safe crops | Video-FX `subject.json`; pack `E.fit`, `layout.py` |
| **Colour** | LUT + sat/intensity; finishing look | Tutorial; Snipp `fxgl.ts` |
| **SFX** | role map + voice-relative levels + kind→family + min gap | Club `place_sfx.py`; pack `mix.py`/`sfx_probe.py`; Digital Empire pack |
| **Music** | bar cut, drop alignment, sidechain duck, −14 LUFS | MGAE `music.mjs`; Club `mix_music.py` |
| **B-roll** | semantic library search; auto by filename | pack `personal-broll-library`; Snipp `broll.ts` |
| **Preview** | play edit without render; preview = render | rubric `editor-timeline.js`; motus Studio (`seek(t)`); Snipp scrub decoder |
| **Review → Claude** | MCP long-poll inbox; ask with pictures; copy-comments fallback | Videohub `channel.js`; rubric copy markdown; motus job queue |
| **Notes** | ffmpeg close-ups + narration + status machine | Videohub `notes.js`; Snipp notes follow clips |
| **Agent edits** | drafts + content replay + partial accept | Snipp `agent/replay.ts` |
| **QA** | 10 fps gapped sheets, flash detector, autoscan, audits | Club `check_frames.py`; Videohub `autoscan.js`; pack `audit.json` |
| **Partial re-render** | per-graphic files / chunked renders / patch windows | Tutorial; Videohub `jobs.js`; Club `patch_window.py` |
| **MP4 export** | single encode, NVENC fallback, verify, platform presets | rubric `render-export.mjs`; Snipp encoder check |
| **NLE export** | **nothing complete**. Starting point: FCP7 xmeml writer | pack `broll.py`; motus `timeline.json` as data |
| **Learning loop** | notes rewrite rules; Teach my-style; bake into preset | Club notes→rule; rubric Teach; Tutorial |
| **Style creation** | reference → measured preset (9 analysts) | motus new-style; pack setup references; Tutorial |
| **Clip mining** | score /40, gates, story edit, two prompts per clip | pack `coaching-call-clips` |

---

## 12. Data schema index

| File | Shape | From |
|---|---|---|
| words (pack) | `{words:[{text,start,end,type,speaker_id}],_engine}` | pack `stt.py` |
| words (motus) | `{words:[{i,w,start,end,p}],segments}` | motus `transcribe.py` |
| words (Club) | `[{w,s,e}]` | Club `transcribe.py` |
| words (rubric) | `[{text,start,end}]` + `sentences.txt` | rubric |
| retakes / cuts suggested | `retakes.json`, `cuts.suggested.json` | motus ingest |
| cut plan | `{sections:[{keep:[[s,e]],why:{t:reason},exact}]}` | rubric `plan.json` |
| flubs / drops | `[[s,e]]` / `{words:[[i,j,reason]],secs:[[a,b,reason]]}` | pack |
| cut list | `[{start,end,first,last,pickup?}]` | Club |
| EDL | `{keeps:[[f0,f1]],dur,fps}` (source frames) | pack `edl.json` |
| timeline map | `{fps:[n,d],frames,map:[{out,in,len,outFrame,inFrame,frames}]}` | motus `timeline.json` |
| sync | `{shift_frames,windows,strength,confirmed_by_eye}` | Club `sync.json` |
| beat map | `{beats:[{id,first,last,treatment,kind,anchor,count,items,why}]}` → timed | Club |
| music grid | `{bpm,beat,firstDownbeat,confidence,bars[],barEnergy[],drops[]}` | MGAE `beats.json` |
| scene plan | `{scenes:[{id,words:[a,b],options:[{layout,slots}],pick}],captions,audio}` | motus `edit.json` |
| captions | `[{text,start,wend,end}]` / `[{say,accent}]` | pack / Club |
| sfx cues | `{cues:[{time,family,file,gain_db,why}]}` | Club `sfx_cues.json` |
| sfx map | `{dir,sounds:{role:{file,peak,max}}}` | pack `sfx_map.json` |
| review events | `[{id,kind,t0,t1,text/file}]` | pack |
| notes | `{id,t,t2,kind,region,images,say,status,reply}` | Videohub `notes.json` |
| inbox | `{seq,delivered,items:[{type,…}]}` | Videohub |
| export request | `{clips:[{source,keeps,trims}],width,height}` | rubric `:export` |
| profile | `profile.json` + `notes/*.md` | pack |
| PLAN | `work/PLAN.md` layer status | Club |

---

## 13. Gaps nothing covers yet (Benefic must build these)

1. **DaVinci Resolve export.** FCPXML (1.10+) and/or OTIO:
   - A-roll keeps referencing the original media;
   - B-roll on V2;
   - each graphic as an alpha `.mov` on its own track;
   - captions as SRT / a text track;
   - voice / SFX / music on separate audio tracks.
   
   Optional Resolve scripting/MCP for Studio users.
2. **Windows matte + face tracking.** motus, Club and pack all use Apple Vision. Use RVM (Video-FX) / `hyperframes remove-background` / MediaPipe.
3. **Separate camera audio ↔ recorder audio sync** at intake.
4. **Multi-clip and multi-camera intake** (all sources assume one clip).
5. **A unified timeline model** shared by preview, render and export.
6. **Beat-synced footage cutting** (music grid + word-anchored scenes).
7. **A rich SFX role taxonomy** for the 10-folder pack.
8. **Both 9:16 and 16:9 from one pipeline** (most sources are 9:16-only; the educational skill is the 16:9 exception).
9. **One cut pipeline**, instead of 5 slightly different ones.

---

## 14. Integration study 2 (2026-11-28): ten repos
Shallow clones (read only, nothing run) in `Z:\...\EDITOR\REFERENCE\<repo>`. Queue: `04-INTEGRATIONS-QUEUE.md`. Where each lands: §2b of `03-ROADMAP.md` (M14–M19).

### 14.1 ghost-editor (kurbaitaev, MIT; 7 MIT recipes from lemo-opuscar). The richest source.
A Claude Code skill (46 KB SKILL.md, about 80 scripts). The agent writes `reel.json`; `scripts/build.mjs` turns it into a HyperFrames 9:16 reel (19 styles). Leans macOS (mlx_whisper, MPS, Photos); Gemini is optional for vision QA.

**Transcription and takes:**
- `takes.py`: script lines aligned to the transcript by Smith-Waterman with fuzzy words. Every attempt is found, including partial ones, then face-scored from 0.30 s before its first word to 0.30 s after its last.
- `vad_pauses.py` + `islands_tx.py`: silero-vad v6 (MIT, 2 MB, CPU) finds speech islands. Each island is transcribed alone with 0.15 s padding, because a whole-file pass merges restarts.
- `subcheck.py`: splits each kept piece at silences ≥0.15 s and re-transcribes. It flags REPEAT when two parts open with the same two words, and words longer than 0.7 s.

**Cut edges** (`plan_cut.py`):
- 10 ms energy envelope; threshold = 8th-percentile floor + 14 dB.
- Lead 0.10 s / tail 0.18 s, never into a word (lead ≥0.03, tail ≥0.06).
- Pauses over 0.26 s are trimmed to about 0.18 s.
- **Blink-safe edges:** the edge slides 1–6 frames; otherwise a picture-only split of ≤4 frames.
- Split edits, snapped to the frame grid.

**Face** (`facescan.py`): MediaPipe FaceLandmarker gives yaw/pitch/roll, gaze, blink and jawOpen, using true frame PTS (phones run at about 29.9935 fps, so index/30 drifts).
- `cover_windows.py`: a glance ≤0.5 s within 12° of the median stays on screen. Anything else is covered, in this order: trim → punch-in → hold graphic → framed insert → full-screen stock.

**Voice:**
- `voice_smooth.py`: 35 ms equal-power crossfades at every join using real handles; per-take level matched to the median (±3 dB); one looped room-tone floor; de-ess; 2:1 compression; two-pass loudnorm −16 LUFS / −1.5 dBTP.
- `open_pause.py`: lets a take run on after a hard cut so a sound lands in air (the raw time comes from voice cross-correlation).

**Captions and safe zones:**
- `scripts/lib/safezone.mjs`, app chrome measured at 1080×1920:

  | App | Top | Bottom | Right |
  |---|---|---|---|
  | Instagram | 220 | 420 | 130 |
  | TikTok | 160 | 480 | 150 |
  | Shorts | 140 | 380 | 140 |

- Placement: below the chin (ideal y 1180) → above the head → under the mouth on a dark backing, with hysteresis so captions don't hop.

**Matte** (`matte.py`, `cutout_fx.py`):
- BiRefNet-portrait via rembg/ONNX (MIT weights); median-of-3 + EMA temporal filter; guided-filter upsample; edge decontamination; VP9 alpha; computed only for the ranges needed.
- Effects built on it: bg-swap, bokeh, selective colour, spotlight, sticker freeze, neon outline, clones, words behind the speaker.

**Transitions** (`transitions.py`): about 70 xfade-easing transitions on stock ffmpeg with cubic-bezier easing. Each junction renders as a short window clip; the voice stays a hard cut.

**Looks:** `film_look.py`, six film stocks with datasheet grain and halation.

**QA:**
- `framecheck.py`: render frames must be the same whatever order you seek in.
- Flicker ratio = mean(d(i−1,i), d(i,i+1)) / d(i−1,i+1); flag above 2.5.

**Taste and variety:**
- `components.py`: no component repeats within the last 7 reels.
- `taste.py`: a ledger of corrections that become defaults and measured checks.
- `own_footage.py`: SFace cosine ≥0.40 so only the user appears in own-footage B-roll.

**Measured editing grammar** (`docs/PLAYBOOK.md`): 113 of 119 transitions are hard cuts; median shot about 3 s; B-roll 20–35 % of runtime; 0.4–0.9 SFX per 10 s; at most 3 inserts per minute; face on screen ≥65 %.

**Steal:** everything above. Port to faster-whisper/WhisperX, YuNet/MediaPipe on CPU, and ONNX CPU/DirectML.

### 14.2 claude-shorts (agricidaniel, MIT; renders through Remotion)
Long video → 15–55 s vertical shorts.

**Clip scoring** (`references/scoring-rubric.md`):
- Five weighted dimensions: hook 0.30, standalone coherence 0.25, emotion 0.20, value density 0.15, payoff 0.10.
- Hook archetype bands: contrarian 80–100, curiosity gap 75–95 … "So today I want to talk about" 10–40. Add +5–10 for a specific number, a named entity or "I tested".
- Coherence red flags: "as I mentioned earlier", pronouns with no referent, ending mid-sentence.
- Selection: 8–12 candidates per 30–60 min, minimum score 60, sweet spot 25–40 s, topic diversity, at least 2 min apart.
- Each candidate gets two hook lines that don't repeat the first spoken words.

**Boundary snap** (`scripts/snap_boundaries.py`):
- Start snaps to a word, preferring a sentence start.
- The end extends to the next `.?!` if within 3 s, then gets 300 ms padding.
- silencedetect refines both; clips are clamped to 5–60 s.

**Reframe** (thin):
- One static crop (mean face x over 5 frames); no tracking, no speaker switching.
- Screen recordings get cursor tracking by frame difference: 2 fps, threshold 25, contours of 50–5000 px², moving average of 5, a keyframe only when the crop moves more than 2 %, zoom 0.55.
- Content type: ≥5 % face area and centred → talking head; ≥1.8 faces → podcast.

**Steal:** the rubric, the snap rules, the classifier and the cursor pan. Build a better reframe ourselves: a time-varying, smoothed crop from Benefic's YuNet boxes.

### 14.3 HyperFrames (heygen-com, Apache-2.0; GSAP has a non-OSI licence, fine for personal use)
v0.9.104. A composition is HTML with `data-start` / `data-duration`; its animation is a paused GSAP timeline on `window.__timelines[id]`.

**Render contract** (`docs/concepts/determinism.mdx`, `frame-adapters.mdx`): time = floor(frame)/fps, the same contract as Benefic's runtime. **The CLI sends PostHog telemetry.**

**Registry** (`registry/`): 210 blocks and 239 components, each a self-contained HTML file. Useful for talking-head edits:
- about 20 `caption-*` styles;
- handwritten marks: `hw-underline`, `hw-callout-circle`, `hw-arrow`;
- numbers and lists: `count-up`, `number-wheel`, `marker-highlight`, `marker-checklist-card`;
- social cards: `native-notification-pop`, `notification-stack`, `x-follow-card`, `social-proof-card`;
- finishing looks: `grain-overlay`, `light-sweep-pass`, `vignette`;
- `lt-*` (11 lower thirds), `x-post`, `yt-comment-card`, `light-leak`, `data-chart`;
- 3D: `orbit-card`, `product-turntable`, `cuboid-carousel`. `blocks/orbit-card/assets/` vendors three.js r185 (MIT) plus GSAP; WebGL release is in `engine/src/services/webglRelease.ts`.

**Decision:** no second render path through the CLI. Instead:
- vendor GSAP and add `MG.tplGsap` (`seek` = `tl.totalTime(t)`);
- add an async `ready` hook;
- write an importer that turns a registry block into a Benefic template (shadow root, local GSAP and fonts, hex colours → tokens, text → `g.items`);
- port 4–6 caption styles.

### 14.4 motion-skills (iart-ai, MIT). Thin.
An index of 19 separate skill-pack repos plus marketing for a paid MCP.
- **The one trick:** pause `gsap.globalTimeline` and call `.time(t)` to seek any GSAP page (`tools/showcase-to-gif.mjs`).
- Packs to clone later if wanted: lower-thirds, b-roll, kinetic-typography, tiktok-video.

### 14.5 threejs-skills (cloudai-x, MIT)
13 SKILL.md knowledge files (three.js r186); no code. Value: the "Common Mistakes" lists.

**Deterministic 3D in Benefic:**
- vendored three (copy HyperFrames' r185);
- all state computed from `t` in `seek` (`mixer.setTime(t)`, seeded randomness);
- a synchronous `render()` before the screenshot;
- the `ready` hook for glTF loads;
- `alpha:true` with clear alpha 0, and check edge halos;
- headless Edge renders through ANGLE/D3D11 on the GPU;
- `dispose()` + `forceContextLoss()` per graphic (~16-context cap);
- a `data-text` mirror so check-page can read canvas text.

**Template ideas:** 3D stat slam, orbiting cards, phone/screenshot turntable, rising 3D bars.

### 14.6 yt-dlp (Unlicense)
Already used by `style.mjs` `fetchRef`. More uses:
- `--download-sections` (a time range);
- `-x --audio-format wav` (music/SFX);
- `--write-auto-subs --convert-subs srt` (a free reference transcript);
- `--split-chapters`, `--write-thumbnail`;
- `--cookies-from-browser` (firefox or edge, since Chrome locks its cookie database while open);
- `-S "vcodec:h264,res:2160,fps,acodec:aac"`;
- `--download-archive`.

YouTube now needs a JS runtime: pass `--js-runtimes node`.

### 14.7 Whisper (openai, MIT): no new engine
faster-whisper already maps `large-v3-turbo` (about 8× faster, slightly less accurate). WhisperX alignment beats Whisper's own word times.
- **Use:** `--fast` for reference transcripts and the verify pass; keep large-v3 for the master transcript.

### 14.8 ffmpeg (Changelog 7.0 → next; the installed 9.0.2 gyan build has whisper, libplacebo, libvmaf, nvenc)
Unused filters that are already present:
- `arnndn` (RNNoise; needs a `.rnnn` model);
- `adeclip` / `adeclick`;
- `speechnorm`;
- `whisper` (no word alignment; needs a ggml model);
- `scdet`;
- `libplacebo` HDR → bt709 tonemapping;
- `libvmaf`;
- `freezedetect` / `blackdetect` / `silencedetect`.

Missing until 9.1: `fruc_vulkan`, `gainmap`. RTX 30 has no AV1 encoder.

### 14.9 MotionClone (no LICENSE file; SD1.5 + AnimateDiff v3): not doing
- **Output:** 512×512, 16 frames at 8 fps, i.e. 2 s.
- **Dependencies:** 8–10 GB of weights plus its own torch 2.0.1/cu118 environment; triton and decord build poorly on Windows.
- **VRAM:** guidance backpropagates through the UNet, so very likely more than 8 GB (estimated, not measured).
- **Verdict:** impractical on the RTX 3070 laptop. Get B-roll from `benefic fetch` or a hosted model instead.

### 14.10 awesome-claude-video-skills (CC0 list; 564 repos graded automatically, unverified)
No vendored code: the size is preview GIFs plus `.git`.
- **Worth cloning next if wanted (check each licence):**
  1. `ghost1412/shorts-generator`: active-speaker reframe.
  2. `kvrancic/cutroom`: clip mining.
  3. `argus-metis/hermes-video-editing`: stabilise, scene detection.
  4. `lemomo-ai/lemo-opuscar`: 99 film styles.
  5. `Vibha-Ramprakash/claude-video-effects`: 51 face-tracked effects.
  6. `JimLiu/baocut`: translate and dub.
  7. `ZiadAbdelkarim/beat-synced-edit`.

### 14.11 Correction to §13.2
Prefer **BiRefNet-portrait (MIT)** with temporal filtering over RVM for the matte.

## 15. Edit Studio pack (Ajené Pinnock AI Editor Package, studied 2026-11-29)
A newer, larger version of §9: 70 skills, the Edit Studio app (guided stages, pre-filled), Edit Review, the editing-styles gallery and 25 new 9:16 styles, plus new 16:9 and vlog styles, carousels and 9 bonus skills. Paid, no licence file: ideas only, no code or sample assets copied. Findings with file references: `docs/planning/edit-studio-study/A-edit-studio-app.md`, `B-review-styles-setup.md`, `C-reel-styles.md`, `D-longform-clips-carousels.md`. What Benefic takes and the milestones: `docs/06-EDIT-STUDIO-PLAN.md`.
