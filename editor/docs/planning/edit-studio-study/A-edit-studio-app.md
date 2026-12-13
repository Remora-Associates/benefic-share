# A. Edit Studio app: study for Benefic

Study date: 2026-11-29. Read-only: nothing in the pack was run, installed or edited; no env files opened.

Pack root used below: `PK = Ajené Pinnock\EDIT STUDIO\AI-Editor-Package\skills\edit-studio\` (233 files, pack stamp
`2026.11.01.1303`). Line refs are to that folder. Sizes: `app/public/studio.js` 2610 lines, `app/server.js` 1180,
`SKILL.md` 598, `references/protocol.md` 697, `catalog/catalog.json` 5762 (47 styles), `scripts/studio_state.py` 782.

**The one-line summary.** Edit Studio is a browser "steering wheel" (Node server on `localhost:4191`, vanilla JS UI, no
framework) where every stage arrives pre-filled with Claude's choice. The app never edits anything: it only writes
`choices.json` / `notes.json` / `edits.json` and appends a "press" to a queue. Claude, waiting on a background
`wait_for.py`, wakes on each press, reads a pre-digested text **brief**, and does the work with scripts and the style skills.
Mac only (Apple Vision, `fcntl`, `osascript`, Finder).

---

## 1. Stage flow

Stage ids (in order): `style · cut · hook · look · visuals · faces · preview · more` (`references/protocol.md:11`).
Statuses per stage: `waiting | working | ready | done | chat | failed` (`protocol.md:263`). `turn` = `you` when any stage is
`chat`, or a stage is `ready`/`failed` and none is `working`; else `claude`. URL per stage: `#/p/<id>/<stage>`.

Before the stages: **prep** (`scripts/studio_prep.py`, SKILL.md:89-110).
- `--quick` (~10 s): probe → `media.json` `{width,height,rotation,fps,fpsFloat,duration,codec,audio,aspect,hdr}`,
  `thumb.jpg`, audio `work/a48.wav|a16.wav|a16.flac`, transcript `work/el.json`, then `studio_cut.py` computes **every**
  silence variant (4 speeds x fillers on/off) into `cut.json`.
- `--rest` (background, ~0.5x real time): `proxy.mp4` (720p H.264, `-g 12` short GOP, crf 24 veryfast, AAC 128k,
  faststart; `studio_prep.py:214-222`), face tracking → `faces.json`, head-top measure → `media.json.headTop`.
- **Long-recording gate:** >= 20 min on a new project stops before transcribing, writes `gate.json {kind:"long",duration,at}`,
  and the app offers three buttons: find clips in the chat / edit as one long video here / remove (`protocol.md:567-583`).
- Then Claude reads the transcript + looks at `thumb.jpg` and some proxy frames, writes `mistakes.json`
  (`[{s,e,reason: retake|mistake|off-script, note}]`, "keep the LAST complete take"), runs `studio_cut.py`, then
  `studio_verify.py` (re-transcribes the cut; prints GAP / REPEAT / LISTEN lines and the edit as a script with ‖ at each cut)
  and loops until clean; writes `suggest.json`; sets `style`, `cut`, `look`, `hook` ready (SKILL.md:111-151).

| Stage | Shows / offers | Default | Reads | Writes (app) | Claude does on Next |
|---|---|---|---|---|---|
| **Style** | 3 tabs (Short-form / Long-form / Caption templates), "Your styles" first, recommendation banner + why + "Heard: …", "+ Mix in parts of another style", brand-kit picker, Trial reels switch with the hooks heard | `suggest.recommended[0]` | `catalog`, `suggest.json` | `choices.style`, `mix`, `trialReels`, `hooks`, `brandKit` | fill the style skill from the profile if never configured; write `hookOptions` if missing. Nothing built |
| **Rough cut** | transcript with every cut coloured, click any word/pause to put back/take out, silence speed seg, "Remove filler words" switch, Undo/Redo (200 steps), "Back to Claude's cut", stats (Raw / Cut / N cuts / N fillers), seamless cut player with "The cut / Original" toggle | speed `fast`, fillers removed | `cut.json`, `proxy.mp4` | `choices.cut {speed, fillers, restore:[[s,e]], remove:[[s,e]]}` | `studio_cut.py --final` → `work/edl.json`, `edl_seconds.json`, `cut_words.json`; start `studio_media.py` in background (full-res cut + 9:16 camera layers + cut-out); plan visuals now |
| **Hook** | "What it says": 3-5 hook cards (angle, why, "Hear it" plays an alternative opening line), "Write 3 more", free-text ask. "How it opens": 8 opening animations looping live on a real frame with this video's pictures; "Tweak this" on any card | `hookOptions[0]` + `hookVisual.pick` | `suggest.json` | `choices.hookPick`, `look.hookText`, `look.hookVisual`, notes | move the chosen opening line to the front (`work/moves.json`), re-cut, replan |
| **The look** | caption style per layout, hook style/words/size, filter, drag hook + captions on a phone frame, safe-zone overlays, layouts on/off, template settings, pacing, zooms, music (waveform start), SFX, sound mix, "Anything else?" note, Save as my look | template defaults | catalog, `faces.json` (auto-place clear of face) | `choices.look`, `choices.sound` | update affected visual slots; start caption layer render in background |
| **B-roll and graphics** | every slot as tiles drawn on a real frame of its moment, player that plays that moment with the option coming on/off, Covering/Above/Below switch, own-file tile with crop + start slider, graphic text fields, add/remove a moment, note per slot | slot `pick` | `visuals.json`, `/frame`, `/footage` | `choices.visuals {slot:idx}`, `visualNotes`, `slotMedia`, `placement`, `graphicText`, `slotsAdded/Removed` | make VISUAL NOTE requests; nothing rendered |
| **Faces** | each tracked person (thumb), Show / Blur / Pixelate / Emoji (8 solid emoji), live canvas preview on the proxy, "who stays in frame" | auto `done` with <= 1 person | `faces.json` | `choices.faces {p1: none|blur|pixelate|emoji:X}`, `framing` | **Build**: style render → `studio_finish.py` → read `review/look.jpg` → `set preview ready` |
| **Preview** | embedded review player (Edit Review v2) with timestamped notes, versions v1/v2…, compare, Edit tab for direct edits, QA chip | | `preview.json`, `review/timeline.json`, `qa.json` | `notes.json`, `edits.json` | notes/edits → partial re-render (`render_segment.py`) |
| **Export** (in Preview) | "Export 1080p" primary; "Continue editing with…" Premiere / Resolve / CapCut / FCP; 4K MP4 under them | | catalog `exports` | approve press `{exports:[id]}` | final render + `studio_finish --final`, or `export_timeline.py` |
| **More** | carousel (5 looks with a sample slide each), story sequence (4 types), trial reels (brief typed or tapped, count 1-10), Save as your own style | `suggest.trialIdeas` shown first | catalog | `more` make press | `make_trial.py`, carousel skills, `save_style.py` |

Navigation rules worth noting (`studio.js:37-48, 285-350`; `protocol.md:297-315`):
- Next on a later stage marks earlier still-`ready` stages `done` and sends them in `skipped` (Claude uses its own choice).
- When every stage after the current one is already done, Next becomes **"Build my preview"** and carries `build:true`.
- "Use Claude's picks for the rest" (`all skip`) = every stage not done → done, preview working. Offered only before a build.
- A finished edit opens read-only; changes come back as **"Make a new version"** (`<id>-vN`, copies choices/transcript/cut,
  hard-links proxy and audio, carries the old done edits + notes in `earlier.json` so Claude repeats them).
- Several videos dropped → "Step through each one here" or "Edit them together from the chat" (gives a paste line).
  "Use for every video in this batch" copies style/mix/look/sound/export/cut speed but keeps each video's hook text,
  note and face-clear positions (`protocol.md:632`).
- Home lists "In progress" / "Finished" cards with Rename, Make a new version, Open project folder, Remove (to Trash).

## 2. Style picking before the edit starts

**Gallery** (`studio.js:1036-1100`, css `.styleGrid/.scard`):
- Card = still (`app/public/styles/<id>.jpg`) with name, blurb, layout chips (`Full screen / Split screen / Full-screen
  animation`, or `9:16 · Captions only`). 16:9 templates get **wide cards** using a `<id>-wide.jpg` still.
- **Hover sample:** `playClip()` (1029-1035) appends one muted looping `<video src=styles/<id>.mp4>` over the card after a
  **120 ms delay** (a pointer passing over starts nothing), adds class `on` only on `playing` (still shows until frames
  arrive), one clip at a time, respects `prefers-reduced-motion`. User samples override pack ones
  (`$STUDIO_HOME/style-samples/<id>.mp4`). 37 mp4 samples ship; carousels have jpg only.
- **Badges** (one per card, 1089): `chatLabel` grey ("Chat only", "Chat only · photos + music", "Chat only · long
  recordings", "Start in the chat" for Vlog), shape mismatch grey ("Vertical videos" / "Horizontal videos" computed from
  `media.aspect` vs style `aspect`), "Recommended", "Not installed", "Yours". A `setupTag` overlay "First time: a few
  questions in the chat" when the style skill has never been filled. Greyed cards are clickable but only toast the reason.
- No initials art: a style without a picture gets a 2-letter glyph that skips small words ("Clips from a Call" = CC).
- Catalog style fields (47 styles): `id, name, kind (reel|long|clips|caption), voice, blurb, layouts, caption, hook, cues,
  lends, matte, tags, settings, pace, paceNote` plus optional `aspect, chatOnly, chatLabel, headroom, exports, cantEdit,
  soundDefaults, sfxCues, addMusic, stillsOnly, noMedia, editLayouts, bottomPanel…`. `tagNames` maps 26 content tags
  ("Ranking things best to worst", "Apps, software or screens"…).

**"Claude recommends"**: not an algorithm in the app. Claude writes `suggest.json` during prep:
`recommended: [{style, why}, {runner-up}]`, `detected` (what it heard), `recommendedMix`, `mixNote`. SKILL.md:137-147 is a
long hand-written decision table keyed on the transcript's content ("S tier", "I'd rank" → ranking-format; "always / never"
→ this-versus-that; "50 X for your Y" → rapid-list; close pairs disambiguated). Only installed, non-chat-only styles may be
recommended (checked via `GET /api/catalog`). Banner shows "Claude recommends X · why · Heard: …" with a "Use it" button when
the user picked something else.

**Mixing two styles** (`references/mixing.md`, `studio.js:424-516`): one **main** style is the engine; up to two lenders
each contribute named **parts** from `mixParts`: `captions, hook, graphics, backgrounds, broll, layout, sound`. Each style
declares what it `lends` with a sentence per part. The app enforces "one part from one style" and shows `mixConflicts`
(6 entries, e.g. Depth UI + Split Reel: "Pick one layout"). Caption templates and chat-only styles are never lenders.
Saved as `choices.mix: [{style, parts:[...]}]`; the brief prints `MIX:` lines. Claude may suggest a mix
(`recommendedMix`) but "never apply it without the creator choosing it".

**Save my look** (`studio.js:1816-1822`, `server.js:936`): button on The look → `PUT /api/my-look` →
`$STUDIO_HOME/my-look.json` = `{look: <choices.look minus hookText, hookBracket, clone, autoPos, note, hookOpts.fit,
my-* hookVisual>, sound: <choices.sound>}`. "Use my saved look" copies it into this video's choices but keeps this video's
words and face-clear positions. Single slot only (one saved look). Hint text: "Your look is everything on this page
(captions, hook style, filter, sound, layouts, zooms) except this video's own words". Distinct from **Save as your own style**
(More stage, `scripts/save_style.py`): a whole new skill folder `~/.claude/skills/my-style-<slug>/` with
`studio-style.json {name, description, base, baseSkill, layouts, look, sound, cut:{speed,fillers}, trialReels, export, mix,
savedFrom, created, updated}`, `SKILL.md`, `rules.md` (Claude writes `## Rules` generalised from a script-written
`## Evidence` list of every note, put-back, swap, moved position), `thumb.jpg` (eyes-open frame via `eyes_open.swift`),
`preview.mp4` (hover clip), `build/`. Name clash → exit 3 → stage `chat` → `--update <slug>` or `--new`.

**Remembered rules** (`app/custom.js`, `protocol.md:377`): every choices save records what this video changed from the
template, keyed by a hash of the recording. The **same change in the same style on a second video** raises a card "Save as my
rule"; either answer stops the offer. Rules live in `$STUDIO_HOME/rules.json {rules:[{id,style,key,value,text}], seen,
offered}`, are shown on The look with a per-video off switch, and are printed in the brief as `THEIR RULES`. Never applied by
the app, only by Claude.

## 3. Previewing

There are **three different players**; only the last shows a rendered video.

1. **Rough-cut player** (`cutPlayer`, `studio.js:1113-1171`): plays the cut **without rendering** from `proxy.mp4`. Two
   `<video>` elements of the same file take turns: the idle one is pre-seeked to the next keep's in-point, and at
   `t >= keep.end - 0.03` the app swaps visibility (`swapTo`) instead of seeking, falling back to a seek when the idle one
   isn't ready (`readyState < 2` or `seeking`). The keeps list is recomputed from `cut.json.variants[speed|fillers]` +
   restore/remove ranges on every click (`finalKeeps`, 1105), so changing speed is instant: all 8 variants were
   precomputed. Scrub bar marks cuts; "Original" mode plays the raw file with removed zones shaded. Keys: Space/K, J/L/arrows
   ±5 s, Home. **No audio smoothing**: the lesson text says "small jumps in the in-app player are smooth in the preview and
   final render" (the render adds 8 ms crossfades at joins, `studio_media.py` docstring). **Benefic M4 already has the same
   two-player swap** (and plays the Audacity mic), so this is not new for us.
2. **Visuals / Look players** (`visPlayer`, 2203-2240): the **locked cut's 9:16 camera layer** (`/footage/<id>/cam_full`,
   from `studio_media.py`) or a still frame (`/frame/<id>?t=` cut-clock frame, cached in `work/frames`) when the footage isn't
   made yet. The option is composited in DOM on top: image/video box at `place {x,y,w,h,cam,in,at,dur,behind,radius,fit,fy}`
   with a Web Animations entrance; behind-the-head options stack still + graphic + a cut-out PNG (`fg=1`); HTML motion
   options play in a scaled iframe via `/play/<id>?f=<html>&s=<secs>` with `motion.js` injected (25 lines: `data-in=rise|
   drop|left|right|pop|fade|wipe`, `data-at`, `data-dur`, `data-count` tick-up, loops the page's CSS animations). Caption
   preview drawn from the caption style's CSS at the layout's position. Plays slot `t0 - 0.7 s` to `t1 + 0.7 s` and loops
   with a 0.5 s pause; uses a 33 ms `setInterval`, not rAF, "so the slot's in and out stay on time when the pane is in the
   background".
3. **Preview stage**: a real **720p render** (`review/preview_720.mp4`) made by the style skill, then `studio_finish.py`.
   Embedded Edit Review v2 (`/v2/?embed=1&base=/rv&id=…`). Compare = earlier previews (`preview_vN.mp4` from
   `studio_state.py history add`), other trial versions, and `review/original_720.mp4` (the untouched cut from the camera
   layer + voice). "Keep … here" on a stretch writes a `keep-version` edit. Page reloads the player when `previewStat` (size +
   mtime) changes, so an overwrite of the same file is picked up.

**Pause tightness** (`catalog.json` `speeds`, used by `scripts/studio_cut.py:113-160`):

| id | Name in app | Hint | gap (cut pauses longer than) | padOut (air after word) | padIn (air before word) | breath (cut breaths longer than) |
|---|---|---|---|---|---|---|
| `slow` | Keep pauses | natural pauses stay in | 0.45 s | 0.16 s | 0.12 s | 0 (never) |
| `normal` | Short pauses | short pauses between sentences stay | 0.25 s | 0.08 s | 0.06 s | 0.35 s |
| `fast` | **Tight (default)** | no gaps between sentences | 0.12 s | 0.035 s | 0.025 s | 0.18 s |
| `fastest` | Tightest | every breath gone | 0.06 s | 0.02 s | 0.015 s | 0.12 s |

Silence detection (`studio_cut.py:13-20, 47-49`): word edges from full-band RMS, silence = >= 100 ms below `TH`, where
`TH = clamp(floor + 9 dB, -46, -30)` dBFS (adapts to a noisy room); a short gap with sustained sound above `TH + 6` is kept as
part of a word; breaths = unvoiced and quieter than `clamp(floor + 14, -30, -20)`. Fillers =
`um uh umm uhm uhh erm er ah ahh hmm hm mm mmm eh` (filler "like / you know" left to Claude's `mistakes.json`). A **word guard**
forbids any silence/breath cut from clipping a kept word's transcript span. Keeps under 0.06 s are dropped in the app.
Measured levels stored in `cut.json.levels {floor, silence, sustained, breath}`.

**Demo images**: `app/public/demos/head-rises-on.jpg` / `-off.jpg` are before/after cards for one template setting
(`headRisesAbovePanel` on the Panel/Glass explainer templates). Generic mechanism `CU_DEMO` (`app/public/custom.js:34-45`):
a setting id → `[value, words, picture?]`; without a picture the card is drawn in CSS in the creator's accent
(`headingLine2`: "On an accent block" vs "Plain with an underline"). Clicking the card presses that option.

Also: `motion_check.py <build> <from-to:frames>` makes a contact sheet of only the moving moments before a full render
("a full render to find an animation bug costs minutes; this costs seconds", SKILL.md:321).

## 4. The look panel: every option

All saved under `choices.look` / `choices.sound`; only what the user changed is written (missing = template default).
Option lists come from the catalog so the UI is data-driven.

**Text hook**
- Style (`hookStyles`): `white-block` (line 2 black on a squared white block, 84/80 px at 1080w), `block-accent` (line 2 on
  the accent block), `glass-pill` (Liquid Glass: `hookOpts.tint` dark/light/clear/accent, `shape` pill/card, `blur` px),
  `serif-headline` (serif italic accent line over caps), `stacked-caps` (last line accent), `lower-box` (TikTok box per line,
  `box-decoration-break: clone`), `none`. Box colour `hookOpts.box` white/black/accent/custom + `boxColor`/`textColor` hex.
- Words: two lines max, never wraps; a too-long line shrinks the hook (max 984 of 1080 px); `hookOpts.fit` records the size
  the app showed. Optional bracket third line (`hookBracket`), 40% smaller, opposite colours.
- Size `hookOpts.size` (scale). Position: drag → `look.pos.hook {x,y}` centre fractions; default `{0.5, 0.2}`; "Back to
  Claude's spot". Timing (More options): `hookTiming {in, hold, out}` seconds.
- Opening (from the Hook stage): `hookVisuals` = `still, text-fade, images-ease, images-then-text, text-then-images,
  behind-head, stack-split, pile-up`, each a data recipe `{images:{where,in,at,stagger,dur}, text:{where,in,at,dur}}`.

**Captions** (per layout: `look.capByLayout[full|split|anim]`, falling back to `look.caption`; tabs per layout, "Use this
style on every layout")
- Style (`captionStyles`, 19): `one-word` (1 word), `plain` (3), `karaoke` (6, 2 lines), `serif-emphasis` (4),
  `fitted-stack` (7, 3 lines), `bold-stack` (6, 3 lines, words rise), `boxed` (3), `chest-small` (2), `signature` (echo x3
  on stressed words), `outline` (8, 2 lines), `highlight`, `bold-caps`, `minimal`, `neon`, `hard-shadow`, `underline`,
  `ear-to-ear` (16:9 only), `clone-box`, `none`. Each entry carries preview CSS + default words/lines.
- Caption type `look.capType[layout]`: `font` and `emFont` (any installed font, `{family,file,index,ps}` or
  `{brand:"main"|"accent"}`; font menus search every font on the computer via `GET /api/fonts`), `spacing` slider -10..20
  (1/100 em added), `size` slider 70-140%, `words` (max per caption), `lines`, `accent` on/off ("Off: one font all the way
  through"), `color`, `accentColor`, `anim` (`captionAnims`: cut / pop / fade / words), `emAnim` (`emphasisAnims`: none /
  pop / fade / flicker / glow / echo).
- Position per layout: defaults `full {0.5, 0.66}`, `split {0.5, 0.5}`, `anim {0.5, 0.8}`; `autoPos` = placed clear of the
  face from `faces.json` boxes (`placeClearOfFace`, 1406).

**Zoom** (`studio.js:1711-1735`, `look.zoom`): Slow zoom chips per layout (`drift`, on for all but split), Strength
subtle (1.05) / medium (1.10), "Zoom in on new sentences" Off / 5 / 10 (default) / 15 / 20 %, Intro none / in / out with
"How far" 15 / 20 / 30 (default) / 40 % and "Intro length" 0.5-4.0 s (default 2); the intro origin is the median eye
position from the face track. Each option animates the preview video when picked.

**Colour** (`filters`, each a CSS filter for the preview **and** an ffmpeg chain for the render): `none` Original; `warm`
sepia .18 sat 1.12 / colorbalance; `cool`; `punch` contrast 1.14 sat 1.22; `film` (plus `noise=alls=6:allf=t`); `soft`;
`mono` Black & white. "Grade first, filter on top." Much simpler than Benefic's LUT + finish looks.

**Music / SFX / mix**: Music on/off (default on only with a music folder), `track: "auto" | path`, song list with waveform
(`GET /api/music/wave`), drag on the waveform → `trackStart`; auto start via `pick_start.py` (on a beat after any quiet
intro). SFX `off / key (hook, layout switches, graphics landing) / captions (tick per caption) / all`. Sound mix sliders
`{voice, music, sfx, duck}` dB; "Leave my voice as recorded" (`voiceRaw`). `add_music.py`: song 25 dB under the voice,
+6 dB when talking stops, 0.4 s fade in / 1.5 s out.

**Effects on/off & layout**: `layoutsOn {full, split, anim}` + `layoutsFor` (switching on a layout the template lacks is
allowed with a warning; at least one stays on). **This template** = catalog `settings` per style
`[{id,label,type: seg|slider|toggle|color, options, default, hint, setup, to}]` where `to` names the plan key Claude must set
(e.g. Business: "Agenda box for steps", "Text pills under the caption: Up to 2 / Up to 3", "Opening graphic"). **Pacing**
`look.pace {graphics, zooms, cuts, broll}` = less/normal/more, only rows the template declares, with a `paceNote` giving the
template's real numbers. **Move me down** (head too high for a headroom style): slider in px on the 1080x1920 frame, top rows
stretched live. **Safe zones** "Check for" Instagram / TikTok / Shorts (rects in §6). **Anything else?** free-text note.
16:9 long-form only: on-screen text (`anim`, `bg`, 7 positions, lines, case, align), pictures (`place`, `bg`, `enter`,
`stack`, size, corners, shadow), long-form parts (agenda, "stay till the end", chapter cards 8 looks, subscribe pop, ending).
The "More options" fold is remembered in `localStorage` only.

## 5. Claude ↔ app protocol and token saving

**Transport: a file queue + a background blocking script, not a server long-poll.**
- Every press: `POST /api/projects/<id>/next {stage, action, extra}` → server appends one JSON line
  `{seq, project, stage, action, at, ...extra}` to `<project>/handoff.jsonl` **and** `$STUDIO_HOME/handoff.jsonl`
  (max 64 KB per line; U+2028/2029/0085 escaped), sets the stage status and "Over to Claude…" message (`protocol.md:289-318`).
- Claude runs `wait_for.py` with `run_in_background: true` (SKILL.md:259-270). It polls the queue file **once a second**
  (`wait_for.py:76-94`), claims new lines under `.cursor.lock` (each press delivered once, even with two listeners;
  `.cursor.last` = count + fingerprint so an emptied/replaced queue still works), **sleeps 1.5 s after the first new line to
  batch a burst of clicks**, prints the presses **plus the brief of each project**, and exits, which wakes Claude. 8 h
  timeout. While it waits it writes `listening.json {pid, since, pids}` → the app's "Claude is connected" pill.
- Claude answers only through scripts: `studio_state.py <id> set <stage> <status> [--message --fix --pct --eta]`,
  `reply <note-id>`, `edit-done <edit-id> [--status failed --checked]`, `history add`. "Never write `state.json`,
  `choices.json`, `notes.json`, `edits.json` yourself" (SKILL.md:582-584). Every writer uses a `.lock` file (`O_EXCL`,
  stale after 5 s, retry 25 ms for 2 s, then write anyway) + temp-file rename (`protocol.md:278-287`).
- `claude.json` heartbeat lets the app show "queued behind <video>"; `studio_state.py keepalive 90` keeps the light green
  during long renders (else it drops after 15 min). "Hand the turn back": every press must end with a `set` (SKILL.md:310).
- The page itself polls `GET /api/projects/<id>` every **2 s** (`studio.js:160-191`). Benefic's SSE + MCP `studio_wait`
  (540 s long-poll) is already better on transport; what we lack is the **brief** and the **pre-filled stages**.

**What saves tokens (by design, not by stated rule)**
- **The brief** (`studio_state.py:452+ brief`): the project's choices printed as plain-language lines with defaults filled
  in and only what changed: `STYLE (-> run the skill X)`, `MIX`, `LANGUAGE`, `SAFE ZONES`, `LAYOUTS`, `LOOK`, `LOOK NOTE`,
  `ZOOMS`, `SOUND`, `FACES`, `PLACEMENT`, `VISUAL NOTE`, `SKIPPED`, `BUILD NOW`, `REVIEW NOTES (n)` with ids,
  `DIRECT EDITS (n)` with ids, `EARLIER CHANGES`, `THEIR RULES`, `TEMPLATE SETTINGS`, `PACING`, `EXPORT`, `TRIAL REELS`.
  Claude never reads `choices.json` (protocol.md:159).
- **Deterministic scripts** do everything without judgement: prep, all 8 silence variants, `studio_verify.py` (prints the
  edit as a readable script, so Claude reads text instead of listening), `studio_media.py` (full-res cut, camera layers,
  matte), `studio_finish.py` (level to -16 LUFS two-pass, original_720, preview.json, timeline, QA, `look.jpg` contact
  sheet of 12-36 frames), `studio_timeline.py` (stable event ids), `edit_check.py` (verifies a direct edit landed by
  comparing with `review/events.json`), `make_trial.py --words` (numbered kept words, so a reorder plan is word ranges).
- **Look at a sheet, not a video**: `review/look.jpg`, `joins_<id>.jpg`, `motion_check.py` sheets.
- **Partial re-render**: `render_segment.py <build> <from> <to> --base <last render>` (~0.3 s either side), full render
  only when timing/cut changes.
- **Pre-computation timing**: start footage at `cut next`, captions at `look next`, plan visuals while the user is on The
  look, so Build only renders.
- **Live HTML previews instead of renders** for animated options: "No render, so it costs a few words per element and no
  wait" (protocol.md:221-226).
- **Exact-value forms instead of notes**: direct edits (`caption-text`, `move {t0,t1}`, `layout`, `sfx-mute`…) are "exact
  instructions, not requests to interpret" (SKILL.md:306); graphic `fields` let the user change words with no note.
- **Never ask in chat what the app is there to ask** (SKILL.md:32); questions only via a `chat` stage.

Quoted rules about background work and batching (the skill has **no** subagent or token rules; the word "token" does
not appear):
- "**Never block on a render or a footage job.** Run them in the background and start `wait_for.py` straight after, so the
  app's presses reach you while it renders: act on other videos' handoffs … in the meantime." (SKILL.md:261)
- "Renders stay one at a time; everything else overlaps." (SKILL.md:264) / "One render at a time (a render uses every
  core, and two writing to an external drive fail)." (SKILL.md:585)
- "Batches: quick for every video first, then the rest one at a time." (SKILL.md:93)
- "Big batches are better done from the chat with a saved style (one session, reviewed in Edit Review) than stage by stage
  here" (SKILL.md:586).
- "Saved styles carry a build … Never write a build from scratch when one exists." (SKILL.md:319)

## 6. Settings and API toggles

`$STUDIO_HOME/config.json` (default `~/edit-studio`), `PUT /api/config` takes exactly 8 keys, rejects bad values with 400,
lists unknown keys as `ignored` (`server.js:61-95`, `protocol.md:50-77`):

| Key | Values | Default |
|---|---|---|
| `transcriber` | `elevenlabs` / `local` | `elevenlabs` (no key → on-device for that video with a note) |
| `language` | ISO 639-1 or `auto` | profile's, else `en` (auto mis-hears accented English) |
| `music_dir`, `sfx_dir` | folders | profile's; none = music/SFX off |
| `uploads_dir` | where dragged videos are copied; refused (not redirected) when the drive is unplugged | `$STUDIO_HOME/uploads` |
| `media_dir` | heavy footage per project | `<project>/media` |
| `notify` | bool (macOS notifications, throttled 1/45 s per video, 1/20 s overall) | true |
| `safe_zones` | subset of instagram / tiktok / shorts | `["instagram"]` |

Missing folders are reported in `missing` and shown as warnings, never changed.

**Transcription** (`scripts/stt.py`): one door returning ElevenLabs Scribe shape whatever ran. ElevenLabs Scribe
`scribe_v2` then `scribe_v1`, keyterms, diarize, audio events, via stdlib urllib; key only from env / shell rc files, never
typed in app or chat (`stt.py --key` says found/not). `local` = `npx hyperframes@0.8.140 transcribe` (Parakeet if
installed, else whisper.cpp `small(.en)`, ~500 MB once): audio split at pauses >= 0.5 s, 3 parts in parallel, quiet speech
(> 15 dB above floor for 0.3 s) gets its own parts, hallucination filters (`MADE_UP`: "thank you for watching"…), words
stretched over a pause flagged (1.8 x (0.08 + 0.065 s/letter)) as LISTEN lines. Failure kinds `no_key | bad_key |
no_credit | network | api | local`; any API failure falls back to local. The UI offers "Transcribe on this computer instead"
on a failed prep (sends `transcriber:"local"`). Cost note: every `studio_verify.py` run re-sends the cut to ElevenLabs.

**Other APIs**: none in this skill. No Groq, no stock API, no image search code. "Pinterest via Chrome" is only a tip in the
lesson text ("connect Pinterest with the Claude Chrome extension for better images", lesson 4) - the picture finding is done
by the style skills / Claude, not by the app. Chrome is used only headless for `visual_thumb.py`.

**Safe zones** (`catalog.safeZones`, fractions of 9:16): Instagram top bar t 0-0.08, buttons l 0.86-1 t 0.42-0.80, caption
area t 0.80-1; TikTok top tabs 0-0.075, buttons 0.86-1 x 0.36-0.78, caption 0.78-1; Shorts top 0-0.065, buttons 0.85-1 x
0.46-0.79, title 0.79-1.

**Brand kits** (`protocol.md:79-114`, `app/brandkits.js`, `app/public/brandkit.js`): `~/.claude/creator-profile/
brand-kits/<id>/kit.json {id, name, brandName, creatorName, logo:{light,dark}, avatar, accent, accentName, bg, paper, grey,
handle, platform, website, tagline, niche, voiceNote, fonts:{main,accent,caption}, watermark:{on,position}, sfxDir,
musicDir, updated}`, defaults `#D9772B / #050505 / #F2F0EC / #9A928A`. `default` mirrors profile.json; editing it re-fills
every skill (`apply_all.py`, debounced, one run at a time, on a private copy). A **client kit applies to one video only**:
`brand_kit.py for-video` makes private filled copies of the skills under `work/brand-kit/` and a `.profile/`, run with
`CREATOR_PROFILE_DIR` set - installed skills are never touched. Tints derived from the accent (`ACCENT_LIGHT/DARK/TINT/
GLOW…`), a test fails the release if the default orange appears as a literal. **A kit with no music/SFX folder has none**
(the creator's licensed music never leaks into a client video). Watermark: logo or handle, 64 px tall at 1080w, on a
rounded backing, moved out of ticked safe zones.

## 7. Export targets

Catalog `exports` (style may restrict via its own `exports`; Clone Versus / Voice Note / Overhead = MP4 only):
- `mp4-1080` (primary button): style's final render + mix → `studio_finish.py --final` (level to -16 LUFS, QA to
  `review/qa_final.json`). **A final with music always ships with a no-music copy.** Phone copy where the style makes one.
- `mp4-4k`: `render_4k.py` copies the HyperFrames build, swaps every camera video for a 4K cut of `cut_master.mp4`, renders
  `portrait-4k`/`landscape-4k`, muxes the approved 1080 mix; a sub-4K source prints NOTE ("stays soft"); styles with their
  own renderer get `--upscale` and must say so.
- `premiere`: **Final Cut Pro 7 XML (`xmeml version 4`)**, File > Import (also opens in Resolve).
- `resolve`: **FCPXML 1.10**. `fcpx`: the same FCPXML 1.10 with a Final Cut read-me (FCP 10.6+).
- `capcut`: **no draft file**: "CapCut has no timeline import that works reliably" → `<title> - clean cut.mp4` (9:16,
  framed on face, faces hidden, in sync) + `.srt` + graphics layer `.mov` + read-me (`export_timeline.py:9-12`).
- Timeline contents (`export_timeline.py:1-40`): V1 camera = the reel's pre-framed camera layers copied beside the timeline
  (`- camera.mp4`, `- camera, split screen.mp4` with black top half, A1 `- voice.m4a`), or `--camera source` = the original,
  one clip per keep with scale/position so cuts can be dragged open; faces hidden via a rendered `- camera, faces
  hidden.mov` (frames > 3 s from the cut blacked out to save time). V2 = only real B-roll/images, already reflecting sent
  direct edits from `edits.json`; V3 = transparent graphics layer (HyperFrames ProRes 4444 with the `<video>` tag removed:
  "a camera hidden with CSS still gives a fully opaque layer"); A2 music; `.srt` 2-4 words a line with caption edits applied;
  split/animation stretches marked; timecode `--tc auto|source|none`; read-me named after the apps chosen.
- Each export press adds to `exports.json {files:[{label,path}], made:[ids], note}`; the app marks those "Made ✓".
- **Carousels**: 5 looks (video stills + subtitles, interface, diagram, photo, tweet cards), each in its own folder
  `more/<style>[-2]/`; only installed ones offered. **Story sequences**: lore / case-study / shame / launch (5-6 slides).
- **Trial reels** (`scripts/make_trial.py`): `--words` numbers the kept words; Claude writes `trial.json {versions:[{id,
  label, keep:[[w0,w1],...] (word ranges in play order), filter}]}`; each version is **cut from the finished render on word
  gaps** with its own preview, original, words, events, timeline, QA and a `joins_<id>.jpg` sheet of frames either side of
  each join (to spot a chopped graphic). `rebuild:true` re-cuts the build's camera (`trial_clock.py: mp(t), remap(W)`) for
  versions needing a new hook. Default with no brief: one version per recorded hook; vary one or two graphics per version
  "so Instagram treats them as different reels". `suggest.trialIdeas` pre-fills taps like "Reorder the list, create 5 trial
  versions".

## 8. Faces

- Tracker `scripts/faces_track.swift` (Apple **Vision** framework via AVFoundation, 5 samples/s): detections → tracks →
  people grouped by `VNFeaturePrintObservation`; output `faces.json {people:[{id,label,first,last,boxes,thumb,share,
  detections}], width, height, duration, sps}` + `faces/p<N>.jpg`. Compiled on first use with `swiftc` into
  `$STUDIO_HOME/bin/<name>-<sha10>` (rebuilt when the source changes). Cut-outs use `person_mask.swift` (Vision person
  segmentation). Needs Xcode command-line tools. **No Windows path at all**: SKILL.md:598 "Mac only for now (Windows is
  planned: the face tracker uses Apple Vision)". `wait_for.py` and `studio_media.py` also `import fcntl` (Unix only);
  `studio_media.py` does swap VideoToolbox for libx264 off-Mac.
- Hiding (`faces.py apply`, Pillow per frame, `faces.py:249-295`): `blur` = soft blur strength 9, `pixelate`, `emoji:X` =
  heavy blur (4) **under** the emoji always ("a see-through or small glyph never shows the face"); unknown mode still blurs.
  Emoji list restricted to solid round glyphs `😎 🙂 😶 😊 🙈 🌝 🟠 ⚫` (studio.js:2316) and older picks are migrated.
  No emoji font → solid disc. Layers are recognised by path so crop and clock are mapped automatically
  (`--timeline source|cut`, `--layer full|split`, `--crop`).
- One person or none → Faces stage marked done by prep ("Only you on camera"). Tracker merges look-alike small/dark faces
  across vlog clips; `split-faces` separates them. Posters/photos on a wall (on screen < 2% of the time) → force done.
- "Who stays in frame" (`choices.framing.person`) re-frames the 9:16 camera layers on another person.
- UI: live canvas preview over the proxy ("The real one is drawn into the final render").
- Benefic equivalent: YuNet (already in M15/M26) + BiRefNet matte (M19) replace Vision on Windows.

## 9. UI design notes

**Copy**
- Shell (`index.html`): 58 px header = brand "Edit *Studio*" (serif italic accent word), video picker dropdown with status
  dot (accent = your turn, blue = Claude, green = done), **Claude pill** ("Checking… / Claude is connected / isn't
  connected"), spacer, quiet "Use Claude's picks for the rest", primary **Next** that relabels itself ("Build my preview",
  "Build a new preview"). 46 px stage nav below with fade edges when it scrolls. No modal dialogs anywhere: every confirm is
  in-page, so it works in an embedded browser pane.
- Tokens (`studio.css:2-12`): dark `--bg #0a0a0a, --surface #0e0e0e, --panel #141414, --raised #1b1b1b, --line #262626`;
  text `#f2f2f2 / #a0a0a0 / #6b6b6b`; one accent from the creator's brand with derived `--accent2/--accentBg/--accentLine`
  via `color-mix`; status `--ok #3ccf7a, --warn #f0b43c, --bad #ff7a6b, --blue #6aa8ff`; radius 12; Playfair italic for
  headline accent words ("Pick a *style*", "The *look*", "Hide *faces*").
- **Every option is a moving preview on the user's own footage, never just a word** (`protocol.md:360`): caption chips
  rendered in their fonts, zoom options animate the frame, intro zoom demo, filter = CSS filter on the real video, hook
  openings loop on a real frame, visuals tiles on the real frame at their moment.
- Rough-cut transcript legend: grey cut (silence), amber filler, red retake/mistake (with a clickable tag "retake"), green
  you put back, blue you took out; pauses >= 0.3 s shown inline as `⋯0.8s` chips; the spoken word highlighted and the
  transcript box (not the page) scrolls to follow.
- Progress everywhere: `--pct` / `--eta` → bar with time left on the stage, the card and the header; "queued behind X".
- Plain-language states: "Claude is watching your video", "Your turn: The look", tab title "● Your turn · Edit Studio" when
  hidden. Errors are `{message, fix}` pairs with "Ask Claude to try again".
- Data-driven controls: template settings, pacing rows, exports, layouts, `cantEdit` reasons all come from the catalog, so
  a new template needs no UI code. A control the template can't honour is hidden or replaced by its reason before the user
  sends an edit that would fail late.
- "Nothing is written until the creator changes something, and setting a control back removes it" - Next all the way =
  identical to the chat edit; diffs from defaults are exactly what the brief prints.
- Keyboard: ⌘↩ Next, ? shortcut sheet, ⌘Z/⇧⌘Z on the cut, J/K/L.

**Clever**
- Precomputing all 8 cut variants so the speed seg is instant; the word guard; noise-floor-adaptive thresholds.
- Stable event ids `<type>-<t0>-<sha1(text)[:6]>` so a note's `eventId` survives re-renders and points at nothing (never
  the wrong thing) once that element changes (`protocol.md:409-413`).
- Notes merge by id + `updatedAt` with Claude's `reply/repliedAt` always from disk; 503 + client retry on a half-written
  file (`protocol.md:458-506`).
- `edit-done` refuses to mark an edit done unless the new `events.json` (newer than the edit) shows it; exit 3 + WARNING.
- QA gate before the user sees anything (`studio_qa.py`): fail on no sound, < -32 LUFS, > +1 dBTP, >= 0.3 s black at start,
  >= 1.5 s black mid, frozen camera >= 3 s or anything >= 8 s, A/V 0.5 s apart, length > 0.5 s off the cut.
- "Hear it" for an alternative opening line plays exactly `open.t0-t1` of the recording; hook rules: Clear / Curious / Stakes,
  never a spoken line they didn't record, 7 angles table (`references/hooks.md`).
- Long-recording gate, batch "apply to all but keep per-video words", "Make a new version" with `earlier.json`.

**Bad / do not copy**
- 2 s page polling + 1 s file polling; a single global `handoff.jsonl` queue. Benefic's SSE + MCP long-poll is better.
- Monolith files: `studio.js` 2610 lines with many 300-900-char one-liners; hard to maintain.
- Mac lock-in throughout (Vision, `osascript` pickers and notifications, Finder `open -R`, `fcntl`, zsh rc files).
- Huge SKILL.md + protocol.md (~70 KB): every run pays to load it. The decision table for recommending styles is prose.
- One saved look only; no naming or several looks.
- Preview stage still needs a full 720p render for any look change; there is no live composite of captions/hook over the
  cut on Preview (Benefic M7-M9 already plays graphics, grade and sound live).
- ElevenLabs default (paid), verify re-bills; local fallback relies on HyperFrames' bundled whisper.cpp small model.

## 10. Licence / copyright

- No licence file, no copyright headers in any JS/PY/CSS/HTML in the folder (grep for licen/copyright/©/All rights found
  nothing relevant). Only mentions: "the pack's open-licence Playfair Display Italic" (`references/effects-example.html:12`)
  and music "often licensed to them alone" (`kit_sound.py:5`).
- `.pack.json` = `{files: {<path>: sha1}, pack: "2026.11.01.1303"}` - a file manifest used by `update_templates.py`
  to detect edited/behind files, not a licence. `catalog/pack.json` = per-skill short hashes. The pack is a purchased
  commercial product; INSTALL.md states it ships no music/SFX/footage and only open-licence fonts (Playfair Display, Caveat;
  Inter, EB Garamond, JetBrains Mono inside HyperFrames).
- For Benefic (personal use, never distributed, roadmap §4): rebuild ideas in our own code; don't copy the sample videos,
  style sample mp4/jpg tiles or long code blocks wholesale. Credit the source in `docs/CREDITS.md` / `02-FEATURES.md`.

---

## Adopt into Benefic (ranked)

Benefic already has: two-player seamless cut playback (M4), MCP long-poll inbox (M4), version history, compare
wipe/side/difference (M21), LUT + finish grades (M8, M23), caption looks (M7, M16, M23), safe zones (M16), live
graphics/sound lanes, multi-job queue (M21), FCPXML 1.10 + OTIO Resolve export (M11), with/without-music + phone copy
(M26), face-scored takes (M26). Ranked by value for the user's workflow against that baseline:

1. **Guided pre-render wizard with every stage pre-filled (M).** A Studio "Guided" page per job:
   Style → Rough cut → Hook → Look → Visuals → (Faces) → Build preview → Export/More, each showing Claude's choice, with
   Next / "Use Claude's picks for the rest" / auto-skip of done stages / "Build my preview" relabelling. Today Benefic's
   gates approve finished *renders* stage by stage; this lets the user steer *before* anything renders, and "Next all the
   way = the same edit as `benefic edit --go`". Map onto existing `edit.json` steps: choices go to a `choices.json` that
   the stage commands read. Look at `SKILL.md` §2 table, `protocol.md` Handoffs, `studio.js:37-48, 285-350, 517-541`.
2. **Edit the cut by clicking words, with precomputed tightness variants (M).** Benefic M21 lists "edit by deleting words"
   as not built. Precompute keeps for 4 speeds x fillers on/off at `cut --suggest`, store in the cut plan, and let the
   transcript toggle words/pauses (`restore`/`remove` ranges), undo stack, "Back to Claude's cut", stats, colour legend.
   Instant because nothing re-renders; the existing two-player preview plays it. Use the exact speed table (§3) as a
   starting point, tuned to our mic. Files: `scripts/studio_cut.py:13-160`, `studio.js:1102-1295`, `catalog.json speeds`.
3. **The brief: choices printed as plain lines for Claude (S).** `benefic brief <job>` prints style, look, sound, notes
   with ids, direct edits with ids, skipped stages, rules - only what differs from defaults. `studio_wait` returns it with
   each item, so Claude never opens big JSON. Biggest token saver of the pack and cheap to build. File:
   `scripts/studio_state.py:452-780` (`_brief`), `wait_for.py:80-91`.
4. **Hook stage: 3-5 written hooks + alternative opening lines + live opening recipes (M).** Benefic has a hook block
   (M22) but no choice screen. Claude writes `hookOptions [{id,text,angle,why,rank,open:{t0,t1}}]`; "Hear it" plays the
   lifted line; picking one moves it to the front in the cut plan. Openings as data recipes
   (`{images:{where,in,at,stagger,dur},text:{...}}`) previewed live over a real frame. Files: `references/hooks.md`
   (whole file: angles table, Clear/Curious/Stakes, never invent a spoken line), `catalog.json hookVisuals`,
   `studio.js:2032-2178`.
5. **Structured direct edits with a "done must be true" check (M).** Benefic notes are free text. Add typed edits from the
   timeline: `caption-text`, `caption-lines`, `caption-emphasis`, `move {t0,t1}`, `remove`, `layout`, `hook-timing`,
   `slot-media`, `graphic-text`, `sfx-mute/add`, `mix`, `keep-version`, each with `target` = stable event id and `from`
   snapshot; Claude answers with a command that refuses to mark done unless the rebuilt events show it. Files:
   `protocol.md:508-565`, `app/public/v2/edits.js`, `scripts/edit_check.py`, stable ids `protocol.md:409-413`.
6. **Visuals stage: 3+ options per moment shown on the real frame, own-file drop with crop (M).** Benefic's B-roll (M22)
   and graphics are planned in JSON; the user can't pick between alternatives. Slot schema
   `{id,t0,t1,kind,layout,label,line,pick,options:[...],place:{x,y,w,h,cam,in,at,dur,behind,radius,fit,fy}}`, tiles on a
   `/frame` still, a mini player that plays `t0-0.7 .. t1+0.7` with the option entering, Covering/Above/Below,
   add/remove moment, graphic `fields` form. Files: `protocol.md:197-240`, `studio.js:2179-2300`, `app/public/motion.js`.
7. **Style gallery with hover samples, badges and "Claude recommends" (S-M).** Benefic's Effects page already plays
   previews by source; add a *picker* for a job: tabs short/long/captions, 120 ms hover delay, one clip at a time,
   recommended/yours/not-available/shape badges with the reason on click, recommendation banner with why + "Heard: …".
   The recommendation itself is Claude writing `suggest.json` (cue table SKILL.md:137-147 + `tagNames`). Files:
   `studio.js:1017-1100`, `catalog.json` style fields.
8. **Mix parts of two styles with declared `lends` and `mixConflicts` (M).** Fits Benefic's presets + motus engines:
   main engine + borrowed `captions|hook|graphics|backgrounds|broll|layout|sound`. Start data-only (preset declares what it
   lends; conflicts list), apply in the settings layer. Files: `references/mixing.md`, `catalog.json mixParts,
   mixConflicts, lends`, `studio.js:424-516`.
9. **Look panel on the user's own frame + named saved looks (M).** Benefic has the pieces (caption looks, safe zones,
   grade) but not one panel: caption style per layout with drag position and auto face-clear spot, hook style/size/drag,
   zoom choices with live demo, filter, music waveform start, SFX mode, mix sliders, "Anything else?" note. Improve on the
   pack with **several named looks** (it has one). Schema to copy: `choices.look` / `my-look.json` (§2, §4); files
   `studio.js:1297-1830`, `catalog.json captionStyles, captionAnims, emphasisAnims, zoomIntros`.
10. **Rules offered from repeated UI choices (S).** Same change, same style, second video → "Save as my rule" card;
    rules shown with a per-video off switch and printed in the brief. Complements Benefic's "every note becomes a rule".
    Files: `app/custom.js` (track/offer), `protocol.md:377`.
11. **Trial reels from the finished render by word ranges (M).** `trial.json` versions as kept-word ranges in play order,
    cut on word gaps from the approved export, per-version QA and a joins contact sheet; `rebuild` only when a version
    needs a new hook. Fast because it re-uses the render. Files: `scripts/make_trial.py`, SKILL.md:486-492, lesson 7 text.
12. **Premiere XML (xmeml v4) and a CapCut package (S).** Benefic exports FCPXML 1.10 + OTIO for Resolve. Add `xmeml`
    for Premiere and the honest CapCut route (clean framed MP4 + SRT + transparent graphics .mov + read-me). Reuse the
    trick: remove the `<video>` element (not CSS-hide) for a truly transparent graphics layer. File:
    `scripts/export_timeline.py:1-40, 470-600`.
13. **Template settings + Pacing declared in data with a `to` mapping (S).** Each preset declares
    `settings [{id,label,type,options,default,hint,to}]` and `pace` rows with a `paceNote` in its own numbers; the Studio
    draws them, the brief prints `TEMPLATE SETTINGS -> <plan key>`. Before/after demo cards (`CU_DEMO`) for settings that
    are hard to describe. Files: `app/public/custom.js:1-80`, `catalog.json` style `settings/pace`.
14. **Small things (S each):** long-recording gate at >= 20 min (clips in `benefic clips` vs edit as one); "Make a new
    version" carrying `earlier.json`; "Use for every video in this batch" keeping per-video words; "● Your turn" tab title
    and per-stage `--pct/--eta` bars; `cantEdit` reasons instead of failing late; faces emoji = heavy blur underneath +
    solid-glyph whitelist; head-room "Move me down" with stretched top rows (`scripts/move_down.py`); a client brand kit
    that applies to one job only and never uses the user's licensed music folders (`kit_sound.py`); `motion_check.py`
    sheet of moving moments before a full render.

## Skip (with reasons)

- **`wait_for.py` file queue + 2 s page polling**: Benefic's SSE + MCP `studio_wait`/`studio_wait_any` long-poll is
  already better and Windows-safe (`wait_for.py` needs `fcntl`).
- **Rough-cut double-video swap player**: Benefic M4 has the same technique, with the Audacity mic.
- **Apple Vision face tracker, `person_mask.swift`, `eyes_open.swift`, `osascript` pickers/notifications, Finder
  reveal**: Mac only. Use YuNet / BiRefNet (already in Benefic) and Windows toasts / Explorer `/select`.
- **ElevenLabs-by-default transcription**: Benefic is local-first with WhisperX large-v3; keep ElevenLabs/AssemblyAI as
  opt-in only. Do borrow two local-transcript ideas if not already covered by M15: hallucination phrase filter and the
  "word stretched over a pause" LISTEN flag.
- **HyperFrames `npx` transcription and HyperFrames as the only renderer**: Benefic's ffmpeg composite + its own GSAP
  runtime cover this; pinning another HyperFrames copy adds a moving dependency.
- **The 7 CSS/ffmpeg filters**: weaker than Benefic's LUT grade + finish looks; at most add them as quick presets.
- **Running each style as a separate Claude skill driven by a long prose SKILL.md**: costly to load every run; Benefic's
  presets + engine commands are the better base. Take the data (catalog fields), not the prose.
- **Embedding a second review player (Edit Review v2) inside the Studio**: Benefic's M21 review page already does notes,
  drawing, compare and versions; integrate the Edit tab ideas (#5) there instead.
- **Carousels / story sequences**: separate skills, not part of the editor; park for "Later" (roadmap §3, video → written
  content).
- **Sample project, style mp4/jpg tiles, Playfair font file**: purchased assets; render our own previews with
  `benefic library`.
