# D. Edit Studio pack study: long-form, multi-clip, carousels, HyperFrames diff, NLE handoff, trial reels

Read-only study of `Ajené Pinnock\EDIT STUDIO\AI-Editor-Package\skills\` (pack stamp `2026.11.01.1303`) plus `Waitlist-Bonuses\skills\`.
I did not run, install or edit anything in the pack, and I opened no `env.local` or `.env` files.
The baseline is the old pack (`Creator-Skill-Pack\`, summarised in `02-FEATURES.md` §9) and Benefic at M26 (M25 not built).

**Key findings (short):**
1. **Long-form gets four new 16:9 grammars.** None needs a new engine in Benefic. Each is a preset plus a few new templates:
   - Tips Breakdown: a list video with chapter markers.
   - Soft Teacher: a whiteboard lesson.
   - Minimal: text on black, real pictures, held punch-ins.
   - Lesson Steps: step titles and tilted cards.
2. **Two genuinely new techniques:**
   - **Screen + Camera:** it decides between full screen and a screen layout from head yaw (lens vs monitor) plus screen activity, and fits each section to a Tella-style layout.
   - **Ear-to-Ear captions:** a dynamic-programming grouping of words into left/right one-line sides around a tracked head.
3. **Vlog editor** is a whole new job type that Benefic cannot do today:
   - It orders clips by real capture time (QuickTime `creationdate`).
   - It has three vlog kinds: voiceover, timestamp, beat.
   - It cuts on a librosa beat grid with bar phase and a clarity score.
   - It offers a "watch then talk" record-along cut with a sync beep.
   - It hides faces per clip.
4. **Carousels and stories** are all drawn as **HTML in headless Chrome** (`--screenshot`, 2x device scale; CDP frame capture for MP4 slides). None use HyperFrames or PIL for the slides themselves; PIL is used only for sheets. Every one comes with:
   - a JSON spec;
   - a contact sheet;
   - a QA check: face/text overlap, overflow flag, or still scoring.
5. **The NLE handoff is new and fairly complete** (`edit-studio\scripts\export_timeline.py`, 676 lines):
   - FCP7 xmeml v4 (Premiere), FCPXML 1.10 (Resolve, Final Cut), CapCut (finished MP4 + SRT + graphics `.mov`) and SRT.
   - It is weaker than Benefic's FCPXML on audio (no SFX clips or stems).
   - It is stronger on reframe transforms, trial versions, faces hidden and CapCut fallback.
6. **Trial reels** are implemented (`make_trial.py`):
   - Versions are word-range lists in play order, cut from the finished render on word gaps, with remapped events.
   - There is a joins sheet and an optional rebuild clock.
   - Nothing "less waffle"-specific exists. The nearest is "Cut the intro and start straight on the first point".
7. **The pack's HyperFrames skills are OLDER than the user's installed copies.** The pack is pinned to `hyperframes@0.8.140` (Oct 10); the C: copies are from Oct 29. The C: copies already have `truepeak`, a master-bus fx chain, `timeline move|trim|split`, and about 450 registry items. The pack only adds workflow-orchestration docs (routes, frame packets, subagent dispatch).

---

## 0. What changed across all old skills (the pattern, not per skill)

| Change | What it is | Benefic equivalent |
|---|---|---|
| **Preview gate (720p first)** | Every style renders a 720p preview, registers it in **Edit Review** (`localhost:4190`, `register_review.py --id --preview --events --words`) and starts `review_wait.py` in the background. The final is rendered only after approval. "A creator's first edit in this style is always reviewed in Edit Review, whatever the review answer in their setup says." | Studio (M4/M21) already does this |
| **Edit Studio brief lines** | `ON-SCREEN TEXT`, `PICTURES`, `LONG-FORM` (agenda / stay / chapters / subscribe / ending), `CHAPTER CARDS`, `PLACED ON THE VIDEO` (each part's centre, dragged by the creator, in 1920x1080 px), `TEMPLATE SETTINGS`, `PACING` (less / more maps onto numbers) | **Missing:** creator-dragged positions and per-template knobs exposed in the UI |
| **`events.json` + `visual_fields.json`** | Each on-screen item carries `words` (with ` / ` at line breaks) and `emphasis`, so the app's Edit tab can retype graphic text. `WORDLESS = ("frame","browser","collage",…)` get no fields | Benefic has stable ids; **missing:** an editable text-fields schema per graphic |
| **Direct edits → plan edits** | `caption-text`, `graphic-text`, `caption-lines`, `caption-emphasis`, `move`, `remove`, `slot-media`, `layout`, `keep-version`, `sfx-mute`, `sfx-add`, `mix` are mapped per template onto `build.py` / `plan.json` literals | Studio edits exist; the vocabulary is worth aligning |
| **`--overlay <out.mov>`** | Graphics alone on transparent ProRes 4444, rendered chunk by chunk and joined with `concat -c copy` (`08_render.py`), for editable exports | Benefic already renders one alpha `.mov` per graphic |
| **`--remix [--picture]`** | Keeps the rendered picture and re-mixes only the sound | Benefic `sound` re-runs separately: OK |
| **`render_segment.py <proj> <from> <to> --base`** | Re-renders one stretch and splices it into the last render | Benefic has partial graphic re-renders, but **no splice of a picture stretch** |
| **`"holds": [[i, s]]` in drops.json** (`03_cut.py`) | "the pause after word i is left at s seconds … not shortened … and no breath is cut inside it (a chapter card sits on it)" | **Missing:** a held pause for a card |
| Windows shim | Each ffmpeg-calling script monkeypatches `subprocess.Popen` to swap `*_videotoolbox` for `libx264 -preset fast` off-Mac | n/a (Benefic is Windows-native) |
| HyperFrames pinned | `npx --yes hyperframes@0.8.140` everywhere; `HYPERFRAMES_SKIP_SKILLS=1 … init` "Without it `init` replaces this skill and its neighbours with GitHub's copies" | **Adopt this gotcha** if Benefic ever runs `init` |
| `studio_py.need("numpy",…)` | A plain `python3` re-runs itself under the Studio's venv when a module is missing | Benefic's engine already owns its Python |
| Loudness | Studio finals are levelled to **-16 LUFS** (`studio_finish.py --final`); clips go to **-14 LUFS / -1.5 dBTP** (`05_loudness.py`); raw calls sit at about -30 LUFS | Benefic: -14 ±1, TP ≤ -1: fine |

---

## 1. 16:9 and long-form

### 1.1 educational-youtube-editor (diff vs old)
- **In one line:** same five-state long-form engine (head / float / panel / 50-50 split / full) as before. **No new grammar.**
- **What's new:**
  - Studio integration: `02_transcribe.py --studio` reuses the Studio transcript, "no second ElevenLabs charge".
  - `06_new_project.py --no-cut --studio` reads the Studio's `edl_seconds.json` as joins (`big` = removed > 0.6 s), so punch-ins still land on real cuts.
  - `--overlay` and `--remix`, plus the held-pause feature above.
  - `look.json` carries a sound-effects switch.
  - `piece(..., words=)` extracts emphasis from `<i class="a">`.
  - Colours: `@@PAPER_RGB@@` replaces the hard-coded `242,240,236`, so light themes work.
- **Template knobs** (worth copying as preset fields):
  - `cardCorners`: sharp 6/4, soft 28/16, round 44/26.
  - `shadows` on/off; `depth3d` on/off.
  - `fullScreenSize`: `E.FILL['full']`, default 0.84, never above 0.92.
  - `pictureLook`: float / lift / polaroid.
- **Pacing:** "About 6-10 scenes in the first 45 s, then 3-7 a minute (the audit warns above 9 and below 1.5), punch-ins at most about 1.5 a minute".
- **Benefic lacks:** the held chapter pause and render-segment splice only. Its audit already covers the decision engine.

### 1.2 tips-breakdown-youtube (NEW)
- **In one line:** a 16:9 list video (tips, mistakes, steps; 2-10 points) built like a top educational channel. It has:
  - a trailer-dense intro;
  - a chapter marker per point;
  - frosted-glass side text;
  - impact words on the chest;
  - full-screen diagrams on a dark stage with an accent floor glow and arc.
- **Grammar and numbers:**
  - Two "angles" from one camera: hard cuts alternate wide and a **8-12 % punch-in** on sentence starts, every 5-15 s.
  - **Intro (first 30-45 s):** a graphic every 4-6 s, on screen about 75 %, chapter run-through in the first seconds.
  - **Body:** one graphic every 12-20 s (8-12 s under 5 min), with plain talking-head stretches.
  - Chapter marker on the words "number one is…", 1.8-3 s.
  - **Sizes on 1080p:** side text 26-46 px (sized for about 560 px, ≤30 characters a line); impact words 150-220 px, "one per point at most".
  - Music bed **28 dB under** the voice.
  - SFX thinned: "nothing within 0.45 s of the last sound, never the same role twice within 1.5 s".
- **Reference analysis** (`references/style.md`): about 110-120 graphics in 24 min; intro 3-4x denser than the body; 10-20 s plain stretches.
- **Engine:** `engine/tb_engine.py` + `tb_template.txt`, driven by `plan.json`, "no code to write per video".
  - Beat types: `over_chapter`, `side_text` (styles head / big / sm / italic / strike / box / pill, `tick_t`), `side_list`, `contrast` (myth card, only when the video is about myths), `example`, `stat`, `pills`, `impact`, `full_noise`, `full_flow`, `full_compare`, `full_levels`, `full_player`, `cta`, `custom` (`{{words@12.3}}` = timed words).
  - Every text field is `{"text", "t"}`. **The engine times each word from `words.json` by stem matching and prints WARN for words it can't find.**
- **Unique technique: a seeded look with history.**
  - It draws `chapter` (carousel / deck / drum / grid / rail), `motion` (blur / slide / wipe / pop), `card` (glass / post / notes / bubble), `impact` (stack / outline / box), `full_in` (blur / zoom / wipe) and `punch` (1.08 / 1.10 / 1.12).
  - The draw is seeded by `sha1(project name)` and saved in `plan.json "look"` so the preview equals the final.
  - It is logged in `notes/tips-breakdown-youtube-history.json` and avoids the last two videos' chapter and card choices (the rest: the last one).
  - Flags: `--lock-last` (a series), `--repick`, `--look chapter=deck,card=notes`, `--show-history`.
- **Assets/API:** none beyond the transcript; icons come from a fixed set (number, quote, question, target, chart, …).
- **Benefic lacks:**
  - the chapter-marker family (5 3D variants);
  - stem-matched word timing from text, where Benefic anchors by word index;
  - **a per-creator look history with no-repeat**;
  - glass side-text styles.

### 1.3 lesson-steps (NEW, SKILL only)
- **In one line:** a 16:9 lesson as a polished course. It has:
  - a blurred zoom-out opener (130 % → 100 %);
  - a 100 → 108 % zoom on every speaker block;
  - "Lesson N / TITLE" step titles on a **black** gradient glow (46 px label, 86 px bold-italic title, blur-to-sharp focus pull in, blur out);
  - tilted 3D panels with glowing edges and fanned real reel covers beside the head;
  - full-screen bokeh-glow graphics (red-to-yellow retention bars "with no numbers", 1-2-3 tiles that light in turn);
  - a bottom band for one key line.
- **Rules:** no running captions; "No invented analytics: bars are conceptual and carry no numbers"; switches on edit cuts; music bed 25 dB under.
- **Engine:** none of its own. Claude rewrites `seven-phase-reel/examples/worked-example/build_lesson_steps.py` at 1920x1080. Gotcha: "render it in sections of a few minutes (one project each) and join the renders with ffmpeg's concat; mix once".
- **Knobs:**
  - `stepTitleSize` (label = value·46/86, bottom = 146 + (value − 86));
  - `cardTilt` flat / tilted;
  - `cardGlow` soft (half) / strong (1.5x);
  - `bokeh` on/off.
- **Benefic lacks:** a step-title template and tilted-card kit. These are a small add to M24.

### 1.4 soft-teacher (NEW)
- **In one line:** a whiteboard lesson.
  - "The intro is packed, the middle is quiet, the board does the teaching."
  - It runs on the educational editor's scripts plus `soft_kit.py`.
- **Measured reference** (23:42 coach video, `style-breakdown.md`):
  - **Intro (0-0:46):**
    - the outcome line cold to camera;
    - a **backstory pile**: own photos on hard cuts, overlapping, offset down-right, 360-420 px wide, y 70-700, square corners, no border, all leaving together on the next cut;
    - a **proof pile** on the other side;
    - jump cuts alternating normal and a 5-8 % zoom;
    - an agenda **typed with a cursor**, lower left: about 72 px, lines 110 px apart, left edge 60 px, last line 130 px above the bottom;
    - a **stay line** (26 px) "only when it is true".
  - **Middle:** about 25 jump cuts in 17 min, nothing over the board.
  - **Chapter card:**
    - one frame of black;
    - a #0C0A0A rounded card (left 110, top 86, 1700x908, radius 48) over the darkened, blurred video;
    - the title typed at **about 22 letters/s**, 104 px, held about 2 s;
    - a hard cut to the other framing.
    - It covers a **1.5-1.9 s pause** (this is why `holds` exists: `[[i, 1.7, "chapter 2 card"]]`).
  - **Subscribe pop** about 3 times: like, then SUBSCRIBE → SUBSCRIBED on a cursor click, then the bell; about 3 s, on a calm moment.
  - **Ending:** the offer made physical (a phone mockup playing a screen recording) + "See the description below".
- **One-camera adaptation:** the chapter cut goes to a **115 % crop centred on the face** ("tight") or wide. Any chapter where they write stays wide.
- **Scripts:**
  - `find_pictures.py <slug> <words>` searches the creator's folders and writes a contact sheet, then tells them "exactly what is missing".
  - `music_level.py` prints the mean for `MUSIC_MEAN=… 08_render.py --music` (delivered with and without music).
  - `02_project.py --board x,y,w,h` keeps graphics off the writing area.
- **Benefic lacks:**
  - typed-text chapter cards with a held pause;
  - a picture-pile template;
  - an agenda typed with a cursor;
  - a board / writing-area exclusion zone, where Benefic only has face-safe placement;
  - "the stay line only when true" as an audit rule.

### 1.5 minimal-youtube-edit (NEW)
- **In one line:** a quiet YouTube edit.
  - "No motion graphics: text on a black screen, real pictures easing in beside them, punch-ins held over the passages they push, and a slow zoom."
  - Built on the educational editor plus `minimal_kit.py`.
- **Grammar and numbers:**
  - **First 30 s:** a change every 3-6 s, the first inside 3 s.
  - **Text screen:** a hard cut to black with a few words while the voice carries on, about 2-5 s, "Never a sentence of narration restated", quotes word for word with attribution.
  - **Outline:** whenever they say what's coming, the list is set word by word, left and low (or on black when said in under about 8 s), 2-5 words an item.
  - **Pictures:** for every named book / person / video / company / place, the real thing eases in from its own frame edge, decelerates, holds 3-8 s and eases out.
  - **Held punch-in:** **10 %**, hard in on the first word, hard out after the last, usually 4-20 s, at most about 1 a minute, ≥8 s apart.
  - **Slow zoom:** any stretch over a minute with no camera event gets one eased zoom (**7 % over 1 min up to 10 % over 2.5 min**). It resets only on a hidden moment, and the audit flags any reset in plain view. It is added by `MK.build()`, "never add them by hand".
  - No SFX, no music unless setup allows it (25 dB under), no burned captions.
- **Scripts:**
  - **`energy.py`:** each sentence's RMS against **the minute around it** (`--min-db 2.5`). Loud neighbours join into 2-22 s passages and go to `energy.json`. "Loudness is a hint, not a decision."
  - **`mentions.py`:** capitalised mid-sentence words plus cue words (book / author / called / podcast / study / quote / said / founder …), deliberately excluding "video" and "channel".
- **Benefic lacks:**
  - held punch-ins over measured emphasis passages (M22 punch-ins are short jabs from emphasis words);
  - **local-loudness passage detection**;
  - a mention scanner feeding a real-asset search (part of M25);
  - the automatic slow-zoom rule tied to the length of camera-quiet stretches;
  - a "text on black" template.

### 1.6 screen-camera-tutorial (NEW)
- **In one line:** a camera track plus a screen recording (Tella, Loom, OBS). The creator is **full screen when facing the lens**, and the screen sits in one of **15 Tella-modelled layouts** otherwise, with a spring move between them.
- **Decision (`plan.py`):**
  - "Apple Vision's head yaw at 5 fps. Facing the lens and facing the monitor give two clusters of yaw; the cut sits halfway between them (the lens is the cluster nearer zero)."
  - Full = facing **≥65 % of a 2 s window AND screen idle**.
  - Screen activity = frame difference on a 320x180 grey proxy > 0.0004.
  - Smoothing: glances under 1.2 s stay full; full stretches under `--min-full` (4 s) go back to the screen; screen slivers under 3 s merge.
  - Long screen sections split on their quietest 0.8 s RMS pause every `--max-hold` 60 s.
  - "when unsure, the screen wins".
  - `--force-full`, `--force-screen`, `--layout-at a-b=id`, `--yaw-cut` overrides; it warns when only one yaw cluster exists.
- **Auto layout choice:** screen **density** = share of sharp horizontal edges (>40 grey levels). "Small text and code score high." Dense screens get the most-screen layout; still, light screens let the creator be bigger. Never the same layout twice in a row.
- **Layouts** (`references/layouts.json`, boxes in % of 1920x1080, camera on the right, mirrored by `--side left`):
  - card, overlap-card, split, split-overlap, split-small, split-even (crops: "never for code"), split-perspective, bubble, bubble-full, tv, tv-full, cutout, popout (per-frame person matte), screen-center, screen-full.
  - Camera boxes are always portrait (9:16 to 2:3).
- **Move:** `ease(p) = (1-(1+9p)e^{-9p})/(1-10e^{-9})`, "a spring without overshoot (Tella's default move)", 0.5 s (`--move 0` = hard cut).
- **Audio (`audio.py`):**
  - mic: 70 Hz HPF, light de-noise, -16 LUFS linear gain, limiter;
  - **system audio replaces the mic wherever it plays: 50 ms RMS > -50 dBFS, held 0.4 s, gaps < 0.6 s merged, 60 ms ramps.**
- **Order of work:** render the base with both tracks, then the dialogue cut **on the rendered base**, so camera and screen stay in sync.
- **Other details:**
  - It crops the macOS menu bar.
  - It matches the Tella look via the Tella connector (`get_timeline` background image and crop).
  - Tella download uses a signed HLS `tella_dl.sh`.
  - "Not built: portrait 9:16 versions."
- **Assets/API:** Tella connector (optional); Apple Vision for yaw and matte, so Windows needs a replacement: YuNet's 5 landmarks give a usable yaw (eye-midpoint to nose offset over inter-ocular distance), and Benefic already runs YuNet.
- **Benefic lacks:** all of it. There is no two-track screen+camera job, no yaw-based mode switching, no layout set and no system-audio swap. **This is the highest-value long-form addition**, and it matches roadmap §3 "Screen recording capture".

### 1.7 split-screen-document-plus-animations (diff)
- **What's new:**
  - Studio knobs: `shortestFullScreen` (`01_split.py --min-full`, default 5);
  - `louder.py --target -19.8 LUFS --denoise 6` (an audio fix, only on approval);
  - `depth3d`.
- **Pacing:** "full screen is 25-40 % of the video with the shortest at 5 s; one illustration per full-screen window … none under about 6 s".
- The gaze-based split is the same as before. Screen-camera is the generalised successor.

### 1.8 lesson-doc-builder (unchanged)
- The 960 px white teaching "report" in HTML/CSS, rendered with `render.cjs` (Chrome) and `make-pdf.cjs`.
- Only the description changed.
- Benefic could render one as a document asset for screen recordings; low priority.

### 1.9 ear-to-ear-captions (NEW)
- **In one line:** 16:9 captions **either side of the tracked head at eye level**.
  - 2-4 words build on the left, then 2-4 on the right while the left stays, then both clear.
  - Words fade up one at a time (about 0.33 s, a few px rise).
  - Plain bold white with a soft shadow; no box or accent; full stops and commas dropped.
- **Auto-plan (`ear_to_ear.py plan`): DP over words with a side-alternating state.**
  - Cost by length: `{1:8, 2:1, 3:0, 4:0.5, 5:3}`.
  - A single long or hyphenated word costs 2.
  - **Must fit on one line or +1000** (room = head window ± `gap` 0.03, `edgeL/R` 0.02, measured with the real font).
  - Penalties: sentence break inside a side +8, clause +3, inner gap >0.5 s +4.
  - A pair ends on a full stop (right −1.5, left +3).
  - Weak last word ("to / the / a / of / with / going…") +2.5.
  - A left side followed by >1 s of silence +4.
  - Fillers removed.
- **Placement:** each pair is placed for **the widest the head gets while that pair is on screen** and then held still ("never drift with the head").
- **Plan keys:** `lead` 0.03 s, `hold` 1.2 s, per-pair `size` / `y` overrides, `show` (display words different from spoken), `em` (accent word).
- **Render and QA:**
  - Rendered with HyperFrames.
  - `sheet` gives one still per pair to check.
  - `overlay` = transparent ProRes 4444 at source size and fps "to lay on top of the original clip".
  - "Frame diff after any change: only the caption boxes may differ."
- **Benefic lacks:**
  - this caption look;
  - **DP-based phrase grouping with a measured-width constraint** (it would also improve Benefic's 9:16 caption line breaks);
  - head-window-aware placement.

---

## 2. Multi-clip and other

### 2.1 vlog-editor (NEW)
- **In one line:** a folder of phone or camera clips (and photos) becomes a vertical vlog of one of three kinds. The clips' own sound is **never** used.

| | Voiceover | Timestamp | Beat |
|---|---|---|---|
| Sound | voice + bed **21 dB under** | music | music |
| On screen | phrase captions | `DAY 2` / `8:35 am` | nothing |
| Clip length | mostly **0.6-1.2 s**; runs of the same thing **0.4-0.5 s** ×3-4; a few 1.5-2 s | **2 or 4 beats** (1.5-3 s) | **1-2 beats** (0.6-1.3 s), a 4-beat hold at the end |
| Length | **≤75 s** (a week-long trip: 81 clips averaging 0.76 s = 62 s) | 30-50 s | <30 s |

- **Ordering (`scan.py`):**
  - Capture time read in order from `com.apple.quicktime.creationdate` (local time; survives AirDrop and IG/Snap exports, whose `creation_time` is the export date), then EXIF, then the filename, then the file date (flagged).
  - Filming days are numbered 1, 2, 3 even across empty calendar days.
  - It warns about camera clocks changing time zone ("`creation_time` is still true UTC").
- **Look:**
  - `strips.py`: one row per clip, a frame every ~2.5 s. Claude writes `notes.json` "best seconds a-b".
  - **Photos** sit on a white page at about 50 % of the frame area with a 103 % push-in.
  - Shapes are never changed (contain + bars) unless `fit: cover`.
- **Beat grid (`beats.py`, librosa):**
  - `beat_track(tightness=120)`; **carries the grid back** over missed first beats.
  - **Bar phase = the 0-3 offset whose beats hit hardest on average.**
  - **clarity = (mean env on beats − mean between) / mean on beats.** Under about 0.25 means a soft track: cut on bars or pick another.
  - Rule: "one clip per beat when the beat is slower than ~0.55 s (under ~110 bpm), otherwise one clip per 2 beats".
  - Shift the start so a bar lands at 0.00.
  - Every cut is snapped to `round(t*fps)`.
- **Voiceover, two routes:**
  - **Voice first:** `vo_prep` → `vo_edits.json {"remove":[[a,b]], "max_pause": 0.3}` (keep the LAST good take) → `vo_cut` → `phrase_captions --fix`. Each clip starts on the phrase that names it (`"at"`).
  - **Watch, then talk:** a muted record-along cut with a **3-2-1 countdown + beep + white flash on frame 1**. The creator records over it on speakers; `vo_sync.py` finds the beep or clap. Default afterwards = clean the voice sharp, then **re-fit the draft's clips in sections** keyed to captions. Alternative `vo_cut along` = mistakes silenced in place, keeping the timing.
- **Face hiding (`assemble.py` + `faces.py`):**
  - `"hide_faces": "pixelate"|"blur"|"emoji:😎"` per shot.
  - Every face is tracked on every frame and covered from the clip's first frame to its last.
  - When it prints `NO FACE FOUND`, Claude gives `"face_boxes": [[frame,x,y,w,h]]` keyframes by eye and the cover interpolates.
- **QA:**
  - `verify.py` stops the render if any frame of the picture moved under the text layer.
  - `cutcheck.py` gives before | ON | after strips for every cut.
  - There is a build lock (`.building`, stale after 30 min) so two sessions can't write together.
- **Assets/API:**
  - librosa (about 270 MB).
  - Apple Vision for faces (Benefic has YuNet; it still needs a tracker plus pixelate).
  - ElevenLabs or local STT.
- **Benefic lacks:**
  - a multi-clip assembly job (Benefic is single-take talking-head);
  - capture-time ordering;
  - photo pages;
  - **beat-cut assembly** (M6 has a beat grid for graphics, but no clip-per-beat);
  - the record-along sync flow;
  - per-clip face anonymising.

### 2.2 coaching-call-clips and youtube-clips (diff vs old)
- **Ranking and prompts are unchanged:** score 1-5 on 8 criteria, rank /40; 30-60 s stories (up to about 90 s); the hook moved to the front; two prompts per clip (16:9 graphics beside the speaker with captions along the bottom; 9:16 full / split / full animation).
- **What's new:**
  1. A Studio handoff: a recording of 20 min or more in the Studio can be "Find the clips in the chat"; a stdin Python snippet finds the project by title or by `gate == "chat"`.
  2. **Batch review:** every clip × ratio previewed and registered under ONE batch (`--batch "<slug> clips"`).
     - The preview is rendered **with the final's sound**: draft → music/SFX → loudness → 720p (`scale='if(gt(iw,ih),1280,720)':-2`, 3 Mbps).
     - `events.json` covers hook, captions, graphic stages, punch-ins, mode switches, music, SFX and joins (`type: cut`), with ids stable across re-renders.
     - Notes are answered with `--reply <note-id>`; approved clips get `--mark-final`.
     - "**If they ticked 'apply my notes to the rest', turn the approved clip's notes into rules for the other clips**."
     - On the creator's first video, only ONE clip is built first; the rest follow its approved rules.
  3. Final: `-14 LUFS / -1.5 dBTP`; finals named "<Title> - 16x9.mp4" / "- 9x16.mp4"; phone copy `libx264 -preset slow -crf 26 -c:a aac 160k` (30 MB chat limit).
  4. "Every join … and every BIG cut … is hidden: on a mode switch or under a full-screen graphic in the vertical; on a punch-in/out or under a large graphic in the horizontal."
  5. A Windows soft-encoder shim; `requests` dropped.
- **Benefic lacks:**
  - a **batch review with propagate-notes-to-siblings**: Benefic clips are separate child jobs reviewed one by one;
  - the 16:9 + 9:16 double build per clip: Benefic reframes to 9:16 only.

### 2.3 personal-broll-library (unchanged except README)
- Known from §9.6: FTS5 BM25 + concepts + Claude rerank; `broll export --to xml|jsx|csv`.
- Token rule worth noting: 50+ clips are processed in batches of 10 with subagents (§8).
- Now consumed by the photo carousel, the story sequences and the vlog editor (`broll.py search … --min-quality 4`, clip ids `c_xxxx@81.5`).
- **This is Benefic M25.**

### 2.4 split-reel (diff)
- Remotion panels are unchanged.
- New: `add_music.py`; `composite.py --graphics <overlay.mov>`, which "is the whole reel in the split stretches (creator on top included) and transparent in the full-screen windows".
- Scenes carry `words` / `emphasis` for the Studio.
- `slot-media` crops a real picture or clip to the 1080x960 panel with no render.

### 2.5 video-to-written-content (unchanged in substance)
- Transcript → `transcript.md` → analysis → emails (subject options), YouTube Community, LinkedIn, X / Threads, plus a `content-index.md`, each with a `## Source`.
- "No engagement bait tacked onto every post".
- Benefic: roadmap §3; a cheap add later, since it is only text.

---

## 3. Carousels and stories (how stills are made)

**Common engine.** Every carousel and story is HTML/CSS drawn by **headless Chrome**:
- Statics: `--headless=new --force-device-scale-factor=2 --virtual-time-budget=5000 --window-size=1080,1350 --screenshot`, giving **2160x2700** (4:5) or 2160x2160. Stories are 1080x1920.
- Animated slides: **one Chrome over CDP**, seeking a page clock `at(t)`, screenshotting every frame and piping to ffmpeg.
- Contact sheets come from ffmpeg (tile) or PIL.
- None use HyperFrames.
- The only macOS-specific parts are the Apple Vision face, eye and head helpers (`facescore.swift`, `heads.swift`, `faces.swift`) and the Chrome path. Benefic's Edge-over-CDP renderer (`engine/lib/cdp.mjs`) already does the same job.

| Skill | Look | Spec / renderer | QA gate | Unique |
|---|---|---|---|---|
| **tweet-carousel** | Each slide is an X post: avatar, bold name + blue badge, grey handle, 56 px text shrinking to ≥34 px, `**bold**`; X themes light / dim / dark; counter 3/7; **no likes or dates** ("made-up numbers") | `slides.json {slides:[{text}], theme, size, counter, verified}` → `make_tweets.py` (Chrome, ThreadPool) | flags >320 characters a slide ("split rather than shrink"); `contact.jpg` | text only; a picture only when asked, chosen with `focus` 0-100 |
| **video-caption-carousel** | 2 stacked video stills per 4:5 slide, a serif caption 40 px above each still's bottom, darkened + vignette; emphasis in italic, not colour; ≤55 characters a line, 1-2 lines | `spec.json {video, slides:[[{t,text}]]}` → `build.sh` = `pickframes.py --apply` → `make.js` → `audit.py` | `audit.jpg` face close-ups; `review/<panel>.jpg` ranked #1-6; `--set s2-p1=3` | **still scoring** (below); `frameRef=[seek, frameIndex]` gives a pixel-identical frame |
| **interface-carousel** | A recreated **real interface** per slide: cream windows (#FAF9F5) on a warm dark canvas, system font; a **Figma-style accent cursor with a label tag** (one a slide); italic lead (96 px, ≤3 words) over a bold payoff (92 px, ≤22 characters) | one HTML page, `#sN` = one slide; `new.py`, `render.py`, `animate.js` | `review/qa_N.png` strips | **MP4 slides:** "motion only at the start, then it holds still" (about 3 s of motion + a 2.5 s hold, `FPS=24 FRAMES=78`); typed text (`window.TYPED {text,start,cps}`), a tool-call tick at 2.9 s; `_still.png` fallback; **list every invented UI text** |
| **diagram-carousel** | Dark grain, caps headline with 1-2 glowing accent words, one diagram a slide. **V1 Classic** (dashed boxes, Caveat handwritten notes + curved arrows, tilted receipt or name tag); **V2 Glass** (kicker above, frosted cards, iOS mock-ups, mind map, formula tiles); **V3 Cinema** cover (a generated stippled faceless figure, one accent object) | one HTML, 24 components (`components.md`, `gallery.html` G1-G23) | contact sheet | **callbacks** ("blank name tag → filled", a problem chat answered later: "the strongest move in the style"); no component twice; alternate dense and light slides; V3 needs an image generator with **a cost check before calling** |
| **photo-carousel** | ONE photo of the creator behind every slide at the same framing (`data-at=".5,.6"`): text upper-middle from y 200 (80 px bold + 36 px sub), the visual under the face at y 990-1260; cover line 2 on an accent block | `carousel.html` + `photos.py grab/use/inject` + `render.sh` | **cover face check:** nothing on the eyes, nose or mouth or under the chin; exits non-zero; `data-keepface` | candidate sheets with flags (BLINK, TALKING, +N PEOPLE, SMALL, NOPERSON / SMILE, PROFILE, BACK, HANDS); sources = reel `camera.mp4@t`, B-roll `c_id@t`, HEIC |
| **instagram-story-sequences** | 1080x1920 picture full bleed; lines in rounded boxes (54 px bold; `w` white statement, `r` key line ≤1 a slide, `k` black aside); safe zone top 250 / bottom 340; placeholder proof card `[ CLIENT RESULT SCREENSHOT ]` | `story.json` → `build_story.py`; `frames.py` (3 frames a clip + sheet) | **70 px margin round every detected face**, exit non-zero; `overview.png` | **4 sequence shapes:** Lore (6), Case Study (5), Shame (5: "attack the practice, never a named person"), Launch (5); picture-to-line mapping (struggle = desk / dark, result = lifestyle, credential and CTA = facing camera); always asks 2 questions first |
| Waitlist: big-type, proof-wall, panorama, this-vs-that, tier-list | big words fitted to width over a B&W still; proof cards stacking (earlier ones dimmed); **one long stage `width = n·1080`, each slide a window, a big number or picture straddling each join**; vs columns filling; S-F table filling | a shared `engine.py` (same in each) + `make.py` per style | the page sets `data-overflow` and the renderer reads it back with `--dump-dom` and **warns "too much to fit"**; `FIT_JS` shrinks text to fit | **progressive-reveal carousels** (one item a swipe, the full chart on the last) |

**Still scoring (`pickframes.py`)**: about 6 fps over ±8 s around the line, with Apple Vision eyes / mouth / smile / hands. Inputs:
- `loud` = RMS ±0.2 s (pauses = composed face);
- `mm` = mouth-box pixel change between neighbouring frames;
- `gap` = lip gap (`min(mouth/0.07, 2) + 4 if mouth > 0.085`);
- `eye` (<0.23 = blink);
- `b` = body motion;
- `s` = Laplacian sharpness.

The score is:

```
score = 4 − 2.0·loud − 1.6·mm − 1.6·gap − 1.8·eye − 1.0·b − 1.2·hands + 0.6·s + (0.5 if closed-mouth smile)
```

(normalised terms). Picks stay ≥1.5 s apart. Fast talkers need `--window 15`.

**Benefic lacks:** any still or carousel output. It also lacks still scoring. M26 has "face-scored take choice" for blinks, and that could be extended to this formula. The render path exists (Edge/CDP plus the gfx tokens), so a `benefic carousel <job> --kind tweet|caption|interface|story` is mostly templates plus a JSON spec.

---

## 4. HyperFrames engine skills: what changed vs the installed copies

The comparison is against `C:\Users\User\.claude\skills\hyperframes*` (read-only). **The pack copies are an older branch** (SKILL dated 2026-10-10, CLI pinned 0.8.140); the installed copies are from 2026-10-29.

| Skill | Status | Notes |
|---|---|---|
| hyperframes-core, -animation, -creative, -keyframes, -studio | **identical** | nothing new |
| hyperframes-cli | the pack is older | The installed copy has `timeline move/trim/split/set/duplicate/delete/apply/undo` with receipts, `media-treatment`, `normalize-audio`, `present`, `open`, `catch-up`, `usage`, and `audio <file> --only beats`. The pack's `beats` analyses in **headless Chrome** (installed: ffmpeg) and routes beat-synced films to a `/music-to-video` workflow (`audiomap.json`). The pack adds the rule `HYPERFRAMES_SKIP_SKILLS=1` on `init` and "never run `hyperframes skills update`". |
| hyperframes-audio | the pack is older | The installed copy has **`truepeak`** (a lookahead true-peak limiter; "set the ceiling at least 2 dB below" because noise can overshoot by 1.7 dB) and a **master bus** (`data-fx-chain` on the top-level root). The pack lacks both. |
| hyperframes-registry | the pack is older | Installed: "About 450 ready-made blocks", plus `search.md`. |
| hyperframes (entry) | **different structure** | Pack-only: an intent layer (`intent-interview.md`, `pitch-round.md` (a divergent "sampling gate"), `capability-menu.md`, `brief-contract.md`), **routes** (`talking-head-recut`, `embedded-captions`, `faceless-explainer`, `music-to-video`, `product-launch-video`, `pr-to-video`, `slideshow`, `motion-graphics`, `general-video`, `remotion-to-hyperframes`), **`subagent-dispatch.md`**, **`frame-worker-core.md`** + `scripts/lib/frame-packets-core.mjs`, `production-loop.md`, `review-loop.md`, `npx hyperframes usage --json` checks. Installed-only: captions / film / format / look / motion / overlays / sound / spec / story / storyboard / types references. |

**What is worth taking:**
- the frame-packet pattern (§8);
- the `HYPERFRAMES_SKIP_SKILLS` gotcha;
- the idea of the talking-head-recut and embedded-captions routes. Benefic already covers both via `gfx` and captions.

There are no new blocks, keyframe features or registry items. Benefic should keep tracking the installed (newer) copies.

---

## 5. NLE handoff (grep over the whole pack: fcpxml, xmeml, capcut, draft_content, prproj, otio, edl)

There are **no** `.prproj`, CapCut `draft_content.json`, OTIO or CMX EDL writers anywhere. `edl.json` everywhere is the pack's own keep-list.

Two writers exist:

**A. `edit-studio/scripts/export_timeline.py` (NEW).** Usage: `--premiere --resolve --fcpx --capcut --srt --graphics <mov> --music <f> [--music-start] --shape 9:16|source --tc auto|source|none --camera layers|source`.

| Output | Format | Contents |
|---|---|---|
| `--premiere` | **FCP7 xmeml v4** (`<!DOCTYPE xmeml>`, timebase 24/25/30/60 + NTSC flag for 1001) | V1 camera clipitems with **Basic Motion** (scale % + centre) and **Crop** filters for the reframe and split; V2 B-roll and pictures (picture only); V3 graphics `.mov`; A1 voice; A2 music; `<marker>` for split / full-screen stretches |
| `--resolve` / `--fcpx` | **FCPXML 1.10** (rational `n/ds` times on the frame grid) | `<asset>` per file (camera, split camera, voice `.m4a`, B-roll, stills `duration="0s"`, graphics, music); spine `asset-clip` with connected clips on lanes (graphics lane 2, voice lane −1, music); fill + position transforms; `<marker value= note=>`; a QuickTime **tmcd timecode** sets the source start (Sony embedded TC ignored, "the way Final Cut ignores it"); a read-me per editor |
| `--capcut` | no timeline: "CapCut has no timeline import that works reliably" | `<title> - clean cut.mp4` (play order, in sync, framed, faces hidden) + `.srt` + `graphics.mov` + read-me |
| `--srt` | SRT | 2-4 words a cue from the kept words, with the creator's caption edits applied |

- **Camera modes:**
  - **`layers`:** the already-framed `cam_full.mp4` / `cam_split.mp4`. The split is padded into a full 1080x1920 frame, black above, "so no editor has to move or scale anything (apps read Premiere's Basic Motion centre and Resolve's scaling differently)". It is cut and can't be dragged open.
  - **`source`:** the original recording, one clip per keep, with transforms. Every cut can be dragged open. If faces are hidden, it points at a "faces hidden.mov" copy on the source clock, blacked out >3 s from the cut when the cut uses <70 %.
- **Layout source:** in priority order, `review/events.json` `layout`, then `timeline.json` sections, then `visuals.json`. An edge within 3 frames of a cut snaps to that cut.
- It refuses to write any timeline if a camera copy fails.

**B. `personal-broll-library` `broll export` (old, unchanged):** FCP7 xmeml v4 (V1 main, V2 B-roll trimmed and video-only, markers per placement and per gap), an experimental Premiere ExtendScript `.jsx` (clones the sequence, `createSubClip` takeAudio=0, `overwriteClip`), and CSV.
- `premiere.md` is honest per app: Resolve via FCP7 XML; Final Cut needs SendToX or a Resolve round-trip; CapCut gets the CSV.
- It also lays out a non-destructive "automation roadmap" for a future Premiere MCP: read → plan → confirm → duplicate the sequence → place on an empty track → read back and verify.

**Compared with Benefic M11 FCPXML 1.10 + OTIO:**

| | Pack | Benefic |
|---|---|---|
| SFX as individual clips at mix level | no (music stem only) | **yes** (within a sample) |
| Stems (voice / sfx / music) | voice + music only | **yes** |
| Raw mic ranges muted for re-picking takes | no | **yes** |
| Grade `.cube` | no | **yes** |
| Independent parser test | no | **yes** (`fcpxml-test.mjs` 10/10) |
| **FCP7 xmeml for Premiere** | **yes** | no |
| **Reframe / split transforms (Basic Motion, fill+position)** | **yes** | partial (9:16 children are exported from reframed originals; check whether transforms are in the FCPXML) |
| Faces-hidden camera copy for the NLE | **yes** | no (no face hiding) |
| tmcd source timecode | yes | Sony XML sidecar planned (L4) |
| CapCut fallback package | **yes** | no |
| Editable SRT with the creator's caption edits | yes | yes (captions.srt) |
| Trial versions exportable | via `make_trial --final` MP4s | no |

**What Benefic should take:**
1. An **xmeml v4 writer** for Premiere, mirroring its FCPXML (about 150 lines).
2. A `--camera layers|source` choice, with pre-framed padded layers for any NLE.
3. A **CapCut package**.
4. A per-NLE read-me.

---

## 6. Trial reels, versions, deliverables

- **`make_trial.py`** (Edit Studio, *More → Trial reels*):
  - `--words` prints kept words numbered, 10 a line or at punctuation.
  - `trial.json {"versions":[{"id":"b","label":"B: cold open","keep":[[64,72],[0,63],[73,95]],"filter":"warm","rebuild":false}]}`
  - **Word ranges in PLAY order**, so a list can be reordered, a stretch dropped or an ending moved. `id "a"` = the approved edit.
  - **Edges sit in the gap between words:** `t0 = max(s_i − 0.06, mid-gap)`, `t1 = min(e_j + 0.09, mid-gap)`, with 8 ms fades. Touching stretches are joined.
  - The **default cut comes from the finished render**, so captions and graphics travel with their words.
  - It writes `preview_<id>.mp4`, `original_<id>.mp4`, `words_<id>.json` (its own clock) and `events_<id>.json` (every event remapped, cuts at joins).
  - **`joins_<id>.jpg`:** "the frames either side of each join … a graphic chopped by a join is the one thing this can't see."
  - `filter` = a catalog ffmpeg filter id, "to vary the look".
  - **`rebuild: true`** copies the HyperFrames project with camera videos re-cut and writes `trial_clock.py` with `SEGS`, `DUR`, `CUTS`, `mp(t)` (old cut time → new, or None if dropped) and `remap(W)`. `build.py` re-times through these for a new hook or graphic.
  - `--final <approved> --out-dir`: the same cut of the final, levelled and QA'd.
- **Brief rules** (edit-studio SKILL §3): "the creator's brief comes first: make `count` versions the way it says".
  - "Reorder the list, create 5 trial versions" = the same items in five orders, each still making sense, **hook and CTA kept in place**.
  - "cut the part about pricing" = out of every version.
  - With no brief: one version per kept hook.
  - "**vary one or two graphics (colour, which interface, the order of B-roll) so Instagram treats them as different reels**".
  - If a brief can't work, make the closest and say why.
  - The trial switch appears only when Claude "heard two or more hooks". Never offered for long-form.
- **Suggestion chips** (`studio.js`):
  - "Reorder the list, create 5 trial versions" (only if listy);
  - "One version for each hook I recorded (N hooks)";
  - "Same body, a different text hook on each version" (3);
  - "**Cut the intro and start straight on the first point**" (2): the closest thing to "less waffle";
  - "Change the hook style, caption colour and B-roll order on each" (3).
  - Plus Claude's own `trialIdeas` from `suggest.json`. Count 1-10.
- **Two recorded closings = two versions** in `preview.json`, "never trial reels".
- **Music and phone copies** (exports §4):
  - "**A final with music always comes with a no-music copy, on every template**" (`add_music.py --keep-dry`).
  - `studio_finish.py --final` levels and checks every sibling copy (`(no music)`, `(no SFX)`, `(with music)`, `(phone)`); mono becomes stereo; it warns if a copy differs from the final.
  - "Only what `exports.json` lists is left beside the delivery."
  - Phone copy: `crf 26`, AAC 160k.
- **Benefic has** with/without music and the phone copy (`benefic deliver`).
- **Benefic lacks:**
  - **word-range versions** cut from the finished render with remapped events and a joins sheet;
  - a rebuild clock;
  - a "no-SFX" copy;
  - a per-version review in the Studio.

---

## 7. Other reusable numbers and rules (quick reference)

| Rule | Value | Source |
|---|---|---|
| Long-form scene density | 6-10 in the first 45 s, then 3-7 a minute; audit warns >9, <1.5 | educational |
| Punch-ins (long-form) | ≤1.5 a minute (educational); held 10 % for 4-20 s, ≤1 a minute, ≥8 s apart (minimal); 8-12 % alternating every 5-15 s (tips) | |
| Slow zoom | 7 % over 1 min → 10 % over 2.5 min, reset only on a hidden moment | minimal |
| Music bed | 21 dB (vlog VO), 25 dB (lesson / soft / minimal), 28 dB (tips) under the voice | |
| Chapter card | covers a 1.5-1.9 s held pause; typed 22 letters/s; holds about 2 s | soft-teacher |
| Screen/camera | facing ≥65 % of 2 s + idle screen; min full 4 s; max hold 60 s; spring 0.5 s | screen-camera |
| System audio swap | 50 ms RMS > -50 dBFS, hold 0.4 s, merge <0.6 s, 60 ms ramps | screen-camera |
| Ear-to-ear | 2-4 words a side, gap 0.03 W, edges 0.02 W, lead 0.03 s, hold 1.2 s | ear-to-ear |
| Beat cutting | 1 clip/beat if beat >0.55 s, else 1 per 2 beats; clarity <0.25 = soft | vlog |
| Carousel copy | tweet ≤320 characters a slide; caption ≤55 characters a line; interface payoff ≤22 characters at 92 px; story 2-4 lines | carousels |
| Story safe zone | top 250 px, bottom 340 px; 70 px face margin | stories |
| MP4 carousel slide | about 3 s of motion then a 2.5 s hold, 24 fps, 78 frames | interface |

---

## 8. Token-efficiency patterns (with quotes)

1. **Deterministic engines driven by a JSON plan; Claude writes data, not code.**
   - Tips: "Engine: `engine/tb_engine.py` + `engine/tb_template.txt`, driven by `plan.json` (no code to write per video)."
   - Also: ear-to-ear `plan.json`, vlog `edit.json` ("`assemble.py`'s docstring has every field"), carousel `slides.json` / `spec.json` / `story.json`, trial `trial.json`.
   - Contrast lesson-steps: "There is no engine for this style: Claude rewrites build_lesson_steps.py". That is the expensive path.
2. **Scripts do the measuring and give Claude a short list to judge.**
   - `energy.py`: "Loudness is a hint, not a decision: read each passage and keep the ones that are emphasis…"
   - `mentions.py`: "A starting list for the picture plan, not the plan."
   - `pickframes.py`: "The scores are a shortlist, not the final judgement."
3. **The docstring is the spec.** Each script's `__doc__` is printed on a bad call (`len(sys.argv) >= 2 or sys.exit(__doc__)`), so the SKILL.md stays short and the format lives where it is read.
4. **References are loaded lazily, once.**
   - "Read `references/style.md` once before the first plan."
   - "`references/components.md` … **Read it before planning.**"
   - "read that guide before the first clip of a session".
   - Worked examples are "a structure reference only: never reuse its wording".
5. **The setup gate is a cheap status call.** `apply_profile.py --status` returns `{"configured": …}`. Only then does Claude read the profile and the notes file; the interview runs only when needed.
6. **Subagents in batches, with the main agent doing validation.**
   - B-roll: "Large backlogs (50+ clips): process in batches of 10, and use the Agent tool to analyse batches in parallel, giving each subagent the clip ids, the sheet paths, the template paths, `references/analysis-guide.md` and the never-use list. You run `ingest` yourself afterwards and spot-check a few."
7. **Frame packets: each worker sees only its slice** (HyperFrames `frame-worker-core.md`).
   - "You never open the shared `STORYBOARD.md` … the packet carries your exact `## Frame N` block."
   - The packet inlines only the selected blueprint and rule recipes.
   - "WAIT — a step's completion criterion is always the expected artifact existing on disk … never the harness's completion notification."
   - "A harness concurrency limit reduces parallelism, not work … dispatch in waves of the cap size."
8. **Reuse paid work.**
   - "`02_transcribe.py <slug> --studio` (it reuses the Studio's transcript, so ElevenLabs isn't charged twice)".
   - The educational `--refresh` updates words, engine and face "without touching build.py".
   - Trial versions are "cut from the finished render, so captions and graphics come with their words" (no rebuild).
9. **Partial work.**
   - `--only 3` (one slide); `render_scenes.sh <only the scenes you changed>`; `08_render.py --only 0,3` (chunks); `--remix` (sound only); `render_segment.py` (one stretch).
   - "The preview renders in under a minute, so `preview.sh` is the route."
10. **Background plus a wake-up, no polling.** "Start `review_wait.py` with `run_in_background: true` (it wakes you when they press…) … Do not render finals and do not poll."
11. **One approved clip teaches the batch.** "On the creator's first video, where only ONE clip is built first … write what they say into their notes file, then build and register the rest."
12. **Contact sheets instead of watching video.**
    - strips (one row per clip); `sheet` (one still per caption pair); `joins_<id>.jpg`; `cutcheck` before | ON | after; `face-check.jpg`; `audit.jpg`.
    - Claude reads one image, not N frames.
13. **Cost gates on paid calls.** V3 cinema: "say roughly what it will cost and wait for a yes … Never re-run a call to 'retry': each call is a new charge."

Benefic already does 1, 2, 5, 9, 10 and 12. **Worth adding:**
- 3: `--help` as the spec everywhere;
- 6 and 7: batch subagents for B-roll indexing (M25) and graphics builds, each worker given only its slice;
- 11: one clip first, then rules for the batch;
- 13: a cost prompt before any paid image or video generation.

---

## 9. Adopt into Benefic (ranked by value ÷ effort)

| # | What | Why | Effort | Where |
|---|---|---|---|---|
| 1 | **Trial versions from word ranges**: `benefic versions <job> --plan versions.json`. Play-order word ranges, edges in word gaps with 8 ms fades, cut from the finished export, events / captions / graphics remapped, a joins sheet, each version reviewable in the Studio; chips for "reorder the list ×N", "one per hook", "cut the intro, start on point 1", "different text hook" | cheap multiplier for every reel; the timeline is already word-anchored | **S-M** | new `engine/lib/versions.mjs`; deliver per version |
| 2 | **Held pause for cards** (`holds: [[wordIndex, sec]]` in the cut plan: no shortening, no breath cut) + a **typed chapter-card template** (22 letters/s, about 2 s hold, rounded dark card over darkened video, then a hard cut to the alternate framing) | makes long-form chapters clean; tiny cut change | **S** | `cut.mjs`, gfx template `chapter` |
| 3 | **FCP7 xmeml v4 writer + CapCut package + per-NLE read-me** (and check that reframe transforms reach the FCPXML) | Premiere users; Benefic's FCPXML is already richer on audio | **S-M** | `export.mjs` |
| 4 | **Ear-to-ear captions** + the **DP phrase grouper** (cost table, width-fits-or-1000, weak-word and sentence penalties) reused for all caption line breaks | a new 16:9 caption look plus better 9:16 breaks; face boxes already exist | **M** | `captions` module; YuNet head window |
| 5 | **Minimal long-form preset**: text-on-black screens, side-eased real pictures, **held punch-ins from local-loudness passages** (`energy`: sentence RMS against ±30 s, ≥2.5 dB, 2-22 s joins), auto slow zoom (7-10 % across camera-quiet stretches over 60 s, reset on hidden moments), `mentions` scanner → asset list | a calm YouTube look Benefic lacks; mostly preset + moves rules | **M** | `moves.mjs`, preset `minimal`, M25 assets |
| 6 | **Screen + Camera job**: two tracks; yaw-cluster lens-vs-monitor (YuNet landmarks) + screen activity/density → `segs.json`; layouts JSON (15 boxes) with a no-overshoot spring; base render, then cut; system-audio swap | biggest new long-form capability (roadmap §3 screen recording); fully local | **L** | new `engine/lib/screencam.mjs` + layouts in presets |
| 7 | **Tips-breakdown preset**: chapter-marker family (carousel / deck / drum / grid / rail), glass side-text styles, impact words, dark-stage full-screen diagrams; **seeded look per video + creator look history that avoids recent picks** (`--lock-last`, `--repick`) | variety without manual choices; the history idea applies to every preset | **M** (history S) | M24 library + `preset.mjs` |
| 8 | **Batch clip review**: all clips × ratios in one Studio batch; "apply my notes to the rest" turns one clip's notes into rules for the siblings; first video builds one clip first | removes the per-child-job grind of M18 | **M** | Studio + `clips.mjs` |
| 9 | **Carousels/stills**: `benefic carousel <job> --kind tweet|caption|interface|story` on the existing Edge/CDP renderer at 2x; JSON specs; contact sheet; overflow read-back (`data-overflow` via dump-DOM); story face-margin gate (70 px, safe zone 250/340); **still scoring** (formula §3, extending M26 face-scored takes); MP4 slides (about 3 s motion + 2.5 s hold) | "more from this video" for every job | **M** per 2 kinds; scoring **S** | new `engine/lib/carousel.mjs` |
| 10 | **Vlog job**: capture-time ordering (`creationdate` → EXIF → name), strips, `edit.json` shots by beats or seconds or `at`, librosa beats with bar phase + clarity, photo white page, contain+bars, frame-grid cuts, timestamp text, record-along countdown + beep sync, per-clip face pixelate with keyframed manual boxes | a whole new job type; reuses intake, beat grid, captions | **L** | new `engine/lib/vlog.mjs` |
| 11 | **Picture pile + typed agenda + subscribe pop + board exclusion zone** (soft-teacher pieces) as M24 templates | cheap once #2 exists | **S** | gfx templates |
| 12 | **Template knobs exposed in the Studio** (corners, shadows, depth, full-screen size, picture look, tilt, glow) + **creator-dragged positions** (`pos` fractions) honoured by placement | lets the user steer without notes | **M** | Studio "look" panel |
| 13 | **Per-graphic text fields** (`words` with ` / ` line breaks, `emphasis`, `fields[]`) so the Studio can retype graphic text directly | faster revisions, fewer Claude turns | **S** | gfx.json schema + Studio |
| 14 | Token rules: `--help` docstring as spec; batch subagents (10/batch) for M25 B-roll analysis with the main agent ingesting; one clip first then propagate; cost gate before paid generation; `HYPERFRAMES_SKIP_SKILLS=1` if `init` is ever used | cheaper runs | **S** | CLAUDE.md / skills |
| 15 | `render-segment` splice (re-render one picture stretch into the last export) | faster note loops on long-form | **M** | `export.mjs` |

## 10. Skip (and why)

- **The Edit Studio and Edit Review apps themselves** (`localhost:4190/4191`, `studio_state.py`, `wait_for.py`, `choices.json` / `edits.json` protocol): Benefic's Studio (M21) already fills this role. Take only the vocabulary and the knobs.
- **Apple Vision / Swift helpers** (`gaze.swift`, `matte.swift`, `faces_track.swift`, `facescore.swift`, `heads.swift`), VideoToolbox, `avconvert`, `sips`, QuickTime recording steps: macOS only. Replace them with YuNet landmarks, RVM matte (M19) and ffmpeg.
- **The pack's HyperFrames copies**: older than the installed ones (no truepeak, master bus or timeline-edit verbs, and fewer blocks). Keep the installed copies. Take only the frame-packet / subagent-dispatch idea and the skip-skills gotcha.
- **split-reel's Remotion kit**: a second renderer. Benefic's own gfx renderer and HyperFrames cover split panels (M16 / M24).
- **Tella connector + HLS download**: the user records with a Sony camera plus Audacity, not Tella. If screen recording happens, plain OBS files via intake are enough.
- **ExtendScript `.jsx` Premiere placer**: experimental, with ExtendScript being replaced by UXP. xmeml covers Premiere.
- **Diagram-carousel V3 "cinema" cover**: needs a paid image generator and a specific illustrated look. Only on request.
- **Fake-UI realism rules that invent text** (interface carousel prices and notification titles): keep only with the "list every invented text" rule. Never invent metrics (lesson-steps' "bars carry no numbers" is the right default).
- **lesson-doc-builder**: it builds the document the creator scrolls while recording, before the shoot rather than during the edit. Out of Benefic's scope unless the user starts doing document lessons.
- **video-to-written-content**: useful, but text-only and no editor work. Leave it on the roadmap's "later" list; any general Claude session can do it from Benefic's transcript.
- **Per-skill duplicated `stt.py` / `apply_profile.py` / `SHARED-SETUP.md`**: the same duplication as in the old pack. Benefic keeps one engine.
