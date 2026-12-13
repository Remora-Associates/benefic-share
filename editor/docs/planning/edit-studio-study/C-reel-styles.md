# C. Edit Studio pack: 9:16 talking-head reel styles (new + changed)

Study of `Ajené Pinnock\EDIT STUDIO\AI-Editor-Package\skills\` (pack `2026.11.01.1303`) against the older
`Creator-Skill-Pack\skills\` (summarised in `02-FEATURES.md` §9). Read-only: SKILL.md, references, script headers and
`edit-studio/catalog/catalog.json`. Nothing was run. Benefic's side is taken from `CLAUDE.md`, `03-ROADMAP.md` and
`assets/library/library.json` (131 items).

## 0. What is new and what changed

**Old pack: 31 skill folders. New pack: 70.** Of the 27 styles in scope, 25 are new folders. `ranking-format` and
`fitted-stacked-captions` are carried over.

**The "changed" styles changed in their plumbing, not their look.** These are business-short-form-reels,
explainer-panel-reel, glass-explainer-reel, depth-ui-reel, image-cluster-reel, cutout-backdrop/grid, ranking-format,
fitted-stacked-captions, personal-short-form-reels, broll-stacked and split-reel. Diffs run 31–66 lines each, and
almost every added line is one of these:
- **"Preview first, in Edit Review"** on every skill. Steps: a 720p preview, `register_review.py --events --words`,
  `review_wait.py` in the background, notes, then the final. A creator's first edit in a style is always reviewed.
- An **"In Edit Studio"** section. The Studio runs the transcript and rough cut, and the skill takes over at its plan
  step through `00_from_studio.py` / `studio_visuals.py prep|to-studio|from-studio`.
- A **direct-edit vocabulary** that every renderer accepts: `caption-text`, `caption-lines`, `caption-emphasis`,
  `move`, `remove`, `slot-add`, `slot-media`, `slot-remove`, `hook-timing`, `layout`. Each skill maps them onto its own
  plan file.
- **`TEMPLATE SETTINGS` / `PACING` blocks.** Each one maps a catalog UI setting to an exact instruction (see §4).
- **`graphics_layer.sh`** (business, personal): the graphics alone as a transparent MOV for editable NLE exports.
- New worked examples (`3c-hook-matrix-final`, `hook-rewriter-final`), `add_music.py`, and `needs_py.py`, which
  re-execs under the Studio's venv when Pillow or numpy is missing.
- depth-ui-reel: the footage is no longer dimmed by default (`darkenBackground` setting), plus panel corner and shadow
  settings.
- image-cluster-reel: Bing image search is demoted ("often returns unrelated pictures"), Openverse comes first, and an
  `imageBottom` band is enforced.

**Conclusion.** For Benefic the old §9 table still describes those looks. The value in this pack is the 25 new
styles and the shared machinery behind them.

## 1. Style families (by engine)

| Family | Styles | Engine | Shared parts |
|---|---|---|---|
| A. Phrase-picture (no matte, layer composited by frame number) | overhead-explainer, below-head-explainer, tiktok-style-edit, yap-and-show, voice-note-reaction | Pipeline 1 cut (`01_transcribe … 05b_cut_words`) + `07_frame.sh` 9:16 + one Python renderer (`oe_render.py` PIL/ffmpeg, or `08_layer.py` HyperFrames transparent layer + `09_render.py` frame-number overlay) | `fetch_images.py` (bing/openverse), `check_images.py`, `render_ui.sh` + `templates/ui-*.html`, `grid_still.sh`, `06a_draft_phrases.py` / `06_captions.py` |
| B. Cut-out depth (HyperFrames page, camera + matte) | big-type-stack, pop-out-stack, word-morph-reel, natural-story-reel, cinematic-type-reel | business-short-form-reels steps 1-3 + `07_crops.sh` (`cam_full.mp4` + `cam_fg.webm` VP9 alpha via `hyperframes remove-background`) → a Python engine module (`bigtype.py`, `popout_engine.py`, `morph_engine.py`, `cine.py`) whose `write()` emits `index.html` + `review_events.json` + `review_words.json` + `sfx.json` | business `engine/mix.py` (sfx.json + music bed), `new_project.sh`, `preview.sh` / `final.sh` |
| C. plan.json + chin line (fixed crop, no matte) | word-swap, line-by-line | business cut + `prep.py` (fixed crop at the median face, 720p proxy) + `chin.py` (Apple Vision, lowest chin) + `ws_build.py` / `lbl_build.py`, which must end with **"checks ok"** | `mix.py`, `references/plan-format.md` |
| D. Seven-phase kit | seven-phase-reel, flip-cards, glow-stack, logo-spotlight (+ lesson-steps) | `seven-phase-reel/scripts/mps.py` `Reel` class (one GSAP timeline): `opener / zoom / punch / captions / card / broll / hook / logo_anim / logo_var / write`; the other three skills ship **only SKILL.md + setup** and call the kit | `mix.py`, `render_preview.sh`, `render_final.sh` |
| E. One board, items timed to words | rapid-list, top-five-ranking, ranking-format, this-versus-that-format, if-then-grid-reel | business cut + `07_crops.sh NO_MATTE=1` → `plan.json` (items with `t_in` / `t_verdict`) → engine (`build_page.py`, `top5_engine.py`, `rank_engine.py`, `tvt_engine.py`, `grid_reel.py`) | `layout.py` + `face_boxes.swift` (face rule), `cut_times.py` (jump-cut punches) |
| F. Multi-take compositing | clone-versus-reel, dual-role-dialogue | Own pipeline: `stt.py` per take, `turns.json`, `measure_takes.py` / `composite2.py` (clone) or `split_lines.py` (dual) + HyperFrames layer | `placeholder.py` grey stand-ins |
| G. No talking head | monoline (voice only), origin-story-reel (photos + music) | `monoline_kit.py` (SVG line prefabs) / `render.py` story.json + `find_drop.py` + `music_grid.py` + `photos.py` | none |
| H. Caption templates | ear-to-ear-captions (16:9), fitted-stacked-captions | `ear_to_ear.py track/plan/sheet/preview/final/overlay` + `track_head.swift`; `fit_captions.py` | none |

## 2. Per-style blocks

Shorthand used below: **chin line** = one fixed caption y just under the lowest point the chin reaches anywhere in
the cut. **Head top** = the highest point of head, hair or hat. **Pipeline 1** = the business cut: RMS word edges,
gap 0.12 s, pads 35/25 ms, `flubs.json` (keep the last full take), `03_verify_cut` GAP/EDIT read-back.

### A. Phrase-picture family

**overhead-explainer.** A fast "news explainer": one real picture or clip at a time above the head, captions sitting
on the hair.
- *Grammar:* a new item on the **first word of every phrase** ("which/then/and/now", or a new name). Holds are
  **1.2–1.4 s** (range 0.8–2.1, never much over 3); a list runs at 0.6 s an item. Captions are **1–3 words (avg 2,
  ≤16 chars)**, one line, white bold with a soft shadow, at a fixed `cap_y` = head top × scale + 30. The media box is
  **bottom-anchored** at `media_bottom` = cap_y − 50 and grows upward to fit its own shape (landscape ~570×320, square
  340, portrait 230×340; top ≥ y 130). It hard-cuts in and out, with square corners, no shadow and no motion.
- *Zooms:* 2–3 **word steps** per reel (+5% per stressed word on hard cuts, then snap back). 1–2 **punch-ins** of
  15–20% under 1 s. At most **one eased push** (0.7 s to 112%). The picture is hidden during every zoom. Zooms anchor
  on the chin line. When there is no headroom, push in with the top edge pinned: `frame.scale` = min(1.3, 490 / head
  top), and scale × the biggest zoom stays ≤ 1.30.
- *Engine:* Pipeline 1, then `oe_render.py plan.json stills|preview|final`. It reads the 9:16 cut frame by frame,
  caches clip frames, and prints `CHECK` when the caption word count ≠ the transcript.
- *Assets:* own folders → profiles → bing (logos/products) / openverse → rebuilt UI from `templates/ui-screens.html`
  (Google Calendar, IG comments, Finder, Google Doc). Literal and real, never a metaphor.
- *Benefic lacks:* a per-phrase picture-slot renderer (B-roll is full/split inserts on cuts, not a small box
  rotating every 1.3 s); phrase-start detection; head-top measurement over the whole cut; a pinned-top push to make
  headroom; the "word step" zoom type; image search + watermark check (M25). It has: caption phrases, face boxes,
  punch-ins.

**below-head-explainer.** The same renderer (`oe_render.py`, byte-identical and checked by the pack build) with a
different plan.
- *Grammar:* no zoom at all (`frame.scale` 1.0). Captions sit on **one line at cap_y = lowest chin C + 36**. The
  picture box is **630×485 (aspect 1.3)** right under the captions; **every item is cropped to the same box**, aimed
  with `fy`. `media_bottom` ≤ y 1620 (platform UI). If the box comes out under 300 px tall, it says to use
  overhead-explainer instead. 2–3 word steps + 1–2 15% punch-ins (30% max), with `hide_media_on_zoom`.
- *Unique:* `measure_head.py` (Apple Vision, 2 fps over the whole clip): `chin_max`, `face_x`, and a snap to 0.5
  when within 0.05 of centre.
- *Benefic lacks:* as overhead. This is the cheapest of the pair to build first, since there is no zoom framing
  maths.

**tiktok-style-edit.** The "minimal" baseline: tight cut, TikTok outline captions, an optional boxed hook, and
occasional pictures.
- *Grammar:* captions are **2 lines × 2–5 words** (≤28 chars a line), never crossing a sentence end, and never ending
  on the/to/and/my. TikTok Sans Bold **50 px (never >60)**. The **outline is a ring of 32 text-shadows at
  0.05 × size**, not `-webkit-text-stroke`, which spikes on A/V/W/M. Full stops and commas are dropped; ?/! are kept.
  One fixed spot. The hook is **1–2 lines of 75 px in rounded boxes hugging the text** (black/white/brand), plus an
  optional **bracket line 40% smaller in inverted colours**, top y 150, held to the end of the first sentence.
  Pictures come **one every 4–6 s**, held 1.2–3 s, none in the first 0.8 s, hard cut, plain rectangles. Placement is
  `above` (580×340 from y 150, may overlap hair, never past the eyes) or `below` (760×450 under the captions to
  y 1690). "Mix" lets Claude choose per picture. Bottom 230 px and the right edge are reserved.
- *Engine:* Pipeline 1 + `06a_draft_phrases.py` (draft) → hand-fixed `phrases.txt` (` / ` splits screen lines,
  `#alias shown=heard`) → `06_captions.py` (fails loudly at the first misaligned word) → `08_layer.py` (HF
  transparent layer) → `09_render.py` (overlay by frame number, **verify every frame vs the picture**).
- *Gotcha worth copying:* "Never put the picture inside the HyperFrames page", because browser seeking moved cuts by a
  frame or two. Benefic already composites alpha layers, which is good.
- *Benefic lacks:* the outline caption look (it has pop/karaoke/clean/highlight/pill/wipe/neon/slam/stacked); a boxed
  hook with a bracket line (its hook block is 2 lines); the above/below picture card placements. This is mostly
  *config* on existing pieces.

**yap-and-show.** Real proof rotating above the head in 5 fixed layouts.
- *Grammar:* layouts are `hook` (3×300² teaser squares from y 150 + 2-line 80 px boxed hook + 34 px one-line
  subheading in opposite colours), `single` 880×494, `trio` 3×262×466 (videos playing), `grid` 5×320×210 (3 over 2),
  and `screen` 800×500 (browser window / scrolling page). A section is **2.5–6 s and changes on a sentence**. All
  cards pop together, same size, in straight rows; rounded corners and a soft bottom-right shadow (~1/10 of the
  card). The head top must be at **y ≈ 590**: if not, `07b_headroom.py` zooms in with the top pinned (≤1.5×). Captions
  are the TikTok outline ones at chin + 40. The hook squares **tease** the payoff ("metaphors for the payoff, not
  literal copies").
- *Assets:* "three options per card"; own → profiles (connectors) → web screenshots → rebuilt UI (`ui-tiles.html`:
  app icon, IG comments sheet, Stripe payments list).
- *Benefic lacks:* multi-card proof layouts above the head (its graphics are single templates); a scrolling-screenshot
  "screen" card (doc-scroll is close); the teaser-squares hook; the pinned-top headroom zoom.

**voice-note-reaction.** The creator plays a received voice note on camera; a real WhatsApp/iMessage/glass bubble
with a synced waveform sits at the top.
- *Grammar:* the bubble is 900 px wide, top y 170, **on screen from frame 1 to the end**, and moves to
  `--bubble-at bottom` if it would reach the eyes. Waveform is `fill` (played bars light up) or `scroll` (slides past a
  fixed playhead). The timer counts up and **holds while paused**; a play that reaches the end resets. Every play is
  kept **whole** (from 0.12 s before its sound to its end) + a **reaction beat ≤0.8 s** (`03_cut.py --react`); the
  creator's talk is cut tight. Captions are **2–5 words on one line**, and the note's words are **tinted** (WhatsApp
  green, iMessage blue).
- *Unique:* the **file route** `02_sync.py` matches 24 frequency bands (survives a phone speaker or echo), then
  settles the offset on the waveform. It reports plays, parts NEVER PLAYED and parts played twice. The clean file
  replaces the speaker copy, with the camera ducked 18 dB. The **room route** `02r_from_room.py` uses diarization
  speaker labels. The optional **disguise** (`01v_disguise.py`) is −3.5 semitones, formants −2, and mutes the camera
  under the note.
- *Benefic lacks:* audio fingerprint sync of an external clip into a recording (it has mic↔camera sync in
  `add-mic`, so the same maths applies), a bubble template, a "kept-whole" span type in the cut plan, and a
  diarization-driven route. Niche; medium value.

### B. Cut-out depth family

**big-type-stack.** The hook's opening words go **huge behind the head**, and the rest of the sentence stacks
**fitted** on the chest.
- *Grammar:* `B.stack(pre, hero, post, where)`. The anchor (hero) fills **940 px behind / 860 in front**. Small words
  are **0.34× (behind) / 0.42× (front)** of the anchor and fitted into the **dips of its letter outline**, 4 px from
  the ink. The engine tries every break into ≤3 lines and keeps the most compact. The behind block's ink bottom sits
  **~60 px below the head top** (the head covers a sliver). Its colour is measured from the wall: white on mid/dark,
  near-black on light. **The hook is always a pair** (behind + front), then 1–2 more stacks a minute. Words rise in
  0.4–0.45 s with a slight blur; the stack holds **0.5 s after its last word**. Plain captions elsewhere are **3–5
  words**, and a sentence start always starts a new caption.
- *Pictures:* in a row of equal sizes above the head when there are **≥260 px** of room (tucked 25 px behind the
  cut-out), otherwise below the captions (above y 1500). Never beside the head. Each **eases in from its nearest screen
  edge** (0.95 s expo.out).
- *Camera:* clip <2 s: no change. Clip **2–6 s: punch cycle 10%, 10%, 15%**, then the next clip goes back wide. Clip
  ≥6 s: a slow zoom 100→110% over 8 s+.
- *Sound:* tick per small word at −40 dBFS peak (4 pitches, ≥0.1 s apart), anchor thud −33, picture whoosh −26.
  "Turned down three times in review."
- *Benefic lacks:* letter-outline fitting (its `stacked` look is two lines, small + 2.7× key word); text behind the
  head over the **whole reel** (matte is per chosen beat); wall-brightness colour pick; the clip-length punch cycle
  (its moves cap punch-ins at ≤1.5/min).

**pop-out-stack.** Real cut-out pictures **rise from behind the head** into the headroom and float with a white glow;
calm one-font stacked captions.
- *Grammar:* a picture rises ~230 px on a blur from its base, landing just ahead of the word. A slow bob, a soft white
  glow, tucked 60 px behind the head top. Pictures **act out the sentence**: rejected → grey + red X; "in between" →
  two at the sides, the third rises in the middle; "never" → drops back behind. Hero picture 270–400 wide, top ≥ y 50.
  Trio: sides at x 10–420 / 800–1010, tilted 5°. A chest card (≤1–2 per reel) at y 1008–1338, with captions shifting
  down 142 px. B-roll ≈ **a quarter of the reel, placed ON the cuts it hides**. Captions are a centred stack of 1–3
  lines, one font: **the stressed word Bold ×1.45, the rest medium**, words rising from a blur. **Hollow outlined
  type** for numbers and tech terms (≈2×, glow, ≤3–4 per reel). Camera **step 1.08–1.16 on a cut**, back to 1.0 on the
  next, pinned on the eyes.
- *Engine:* `popout_engine.py` (`P.pop / grey / xmark / flash / drop_behind / card / captions(groups, low=)`). The
  caption mini-language is `|` newline, `*bold*`, `{hollow}`, `+word` shares timing, `("words","11")` = big number
  left. Captions are hand-written ("this is where the style lives"), and the build stops on any word mismatch.
  `head_track.py` reads the head top from the **matte's alpha** (no ML: ffmpeg alphaextract 108×192, the first row
  over 128).
- *Benefic lacks:* a continuous matte + behind-head pictures; cut-out of the pictures themselves (it has BiRefNet,
  so the same model works); the caption mini-language; hollow type. Its matte and moves are the closest base.

**word-morph-reel.** Every graphic **is the word being said, turned into an object** inside glowing accent corner
brackets.
- *Grammar (the ladder, first rung that fits):* brand → real logo in a bracket box; product/site → real interface
  card behind the head; list → boxes counted 01 02 03; number → bracket boxes or a ticking counter; money → price
  tag/receipt; time → scrubber/timer; status → a pill that changes state; broken → it cracks/greys/gets an X; more →
  a meter fills a segment per word; choose → a toggle flips; copy → a ghost split; merge → slide together; AI → scan
  sweep + sparkles; asking → typing bubble; acronym → letters drop in; feeling → glyph (skull/gamepad).
  **Continuity before variety** (same object, new state). **One takeover** (the card pushes full screen, zooms, and a
  real field TYPES the spoken words, 2–3 s). A **callback ending**. Something lands **every 1–2 s, 0.04 s ahead** of
  the word, and holds ≥0.5 s.
- *Captions:* on the chest in two sizes: a small line revealed word by word, then the **key word UPPERCASE with a glow
  56 px below, holding until the next key word swaps into the same slot (hold 1.6 s)**. cap_top is just under the
  lowest chin. Camera: a hook pull-out 1.10→1.0, then steps 1.0 / 1.05–1.09 per sentence cut, with the end tightest
  (1.10→1.13). `flash()` only on topic changes. SFX ≥1.3 s apart, never the same one within 5 s.
- *Engine:* `morph_engine.py` with ~25 pieces (`box, pill, price_tag, meter, crack, switch, bubble, uicard, scan,
  spark, takeover`…). "Add new pieces to the engine when a reel needs them, so the next reel has them."
- *Benefic lacks:* a word→object mapping table; a key-word "slot swap" caption mode; the takeover-with-typing
  transition; the piece kit. It has charts/checklist/notion/ig templates that could become pieces.

**natural-story-reel.** A calm story: the speaker cut out but **in their real room**, with pictures **behind the head
and beside the face**.
- *Grammar (pattern library):* P1 crown trio (one above 420–520 w, tucked 40 px behind the crown, plus two flanking
  at eye level, inner edges behind the hair; builds one per phrase on a spoken list of three). P2 single square
  380–460 (40–55% of moments). P3 wide banner 580–700×230–300 (people, places, moving clips). P4 quote card (black,
  emphasis font, real quotes only). P5 proof screenshot on a white card. P6 archival/literal. P7 **breathing room
  1.5–3 s** (≤1 per 25 s). P8 outro (frame dimmed to 35%, CTA + handle, the IG glyph flashes the gradient). A new
  moment every **1.5–4 s (median 3)**; ~1/3 are short muted clips. Hard cuts; square boxes, no border or shadow.
- *Variation rules:* never the same pattern 3× running, never the same P1 layout twice in a reel; offset/staggered/
  flank-pair variants, ±20% size. It **reads the last reel's plan.json so the next one differs**. One **visual family
  per reel**, appended to every search query.
- *Captions:* 40 px, lower case, no punctuation, 3–6 words, one line at y 1306. Big ×1.9 for the hook and list items.
  Head top ≈ 40–42% (y ≈ 780).
- *Assets:* "write the IDEA, not the noun" (a clock melting, not "man being told"); Pinterest in the user's logged-in
  browser in 3–4 query batches, then Openverse; ask once per batch before downloading.
- *Benefic lacks:* a whole-reel matte with the room kept; the pattern library; cross-reel variation memory;
  family-consistent image search. Its `behind: true` handles words, not picture sets.

**cinematic-type-reel.** A picture change **every ~2.2 s** across a rotation of full-frame "windows".
- *Windows:* face (push 1.0→1.035, framing alternating 1.0/1.12); cinematic B-roll; **B&W B-roll** (`grayscale(1)
  contrast(1.22)` + a top gradient, captions huge at the top: 156 px, key words 190); teal/warm B-roll; **accent type
  card** (a serif italic headline + sans line **building word by word in place, stacked**, can hold a ticking
  number); grey canvas `#EEE` + a floating white UI card (3D tilt-in, black captions); accent glow + profile cards
  with a posting grid filling up; a card over the head; a **depth ending** (the background blurs 16 px behind the
  cut-out + a big quoted title behind the head).
- *Grammar:* 3 changes in the first 2.5 s; **never two windows of the same kind in a row**; every visible edit cut is a
  window edge (`finish()` prints `WARN EDIT CUT`); every landed state holds ≥0.5 s (`WARN HOLD`). Counts ease over
  ~0.22 s per cell (Day 1–7 over 0.75 s, then hold 0.6 s). Captions are ONE word at ~54% height, 96 px; **1 in 5–8**
  swapped to a condensed serif italic 150 px with a 0.18 s blur-in. At most one **red neon negative word** per reel.
- *Engine:* `cine.py` (`C.face/broll/typecard/grey/player/stack/ending/finish`); `prep.py` makes cam_full, cam_fg,
  voice, words and `cuts.json` (each cut with **how visible the jump is**). Never name a font family "Serif": it
  renders in a snapshot and falls back in the render.
- *Benefic lacks:* B&W/teal tints per B-roll insert (grade is per job); the type-card and grey-canvas windows; a
  "same kind twice" checker; jump-visibility per cut (it has the timeline + QA, so this is easy). The closest of all to
  a Benefic preset + templates.

### C. plan.json + chin-line family

**word-swap.** **The picture replaces the word**: the caption drops a named thing and its logo/photo pops on that word.
Feelings become full-screen paper cards.
- *Decision rules:* brand → logo badge (the word and a trailing filler leave the caption: `replaces`); person → face
  badge (circle, white ring, frames from their own videos); a verb the thing can act out → **drop** (the badge falls
  out of frame on "took it down"); an abstract or emotional line → **paper card**; the concrete noun inside it → the
  card's object (crowd, desk calendar flipping to N years, real cut-out object); the stressed word → big line;
  **one theme = the accent colour, nothing else**; connective → small line only; hook payoff → big line under a slow
  push.
- *Numbers:* small line 52 px + big line 106 px (−0.05em), at one level just under the lowest chin; badges ~228 px
  below. Cards come **one per 6–10 s, never two back to back**; everything lands **≥0.5 s before the card ends**.
  The card **morph** (text shrinks up `{y:-430, scale:0.6}` as the object arrives) is "the strongest move". Cards use
  baked fabric paper (an SVG lighting filter bleeds in the renderer, so it is baked to JPG), ghosts at the corners,
  and an accent disc. The crop is fixed (never head-tracked); zooms anchor on `chin_low`, with a reset or punch on
  every edit cut.
- *Check:* `ws_build.py` must print "checks ok" = **every spoken word is on screen or replaced**; every item carries
  a `why`, shown in review.
- *Benefic lacks:* a "replaces" caption mechanic (a word hidden while its badge shows); the badge/drop/card objects;
  the coverage check (its captions already hold the place of unspoken words, so that is close).

**line-by-line.** **Each line picks its treatment from a table.**
- *Rules:* direct address → face (framing A 1.0 / B 1.16, alternating); a gesture showing size → face, no graphic;
  stressed word → accent CAPS caption; claim/rule/contrast → **black statement card** (words in groups sized L 150 /
  M 118 / S 88, key word in the accent); hook punchline → **payoff word on an accent block at ~1.5–2 s**; named
  idea → white **caps stack** (2 lines, line 2 accent); group or proportion → **people icons** popping in one by one,
  then fading/blurring to show the stat (`keep`); system or steps → **layers** filling with the accent on each named
  tier; its later payoff → **the same layers with the missing one going grey** (callback); a turn while a diagram is
  up → captions **jump above↔below** (`pivot`); story/feeling → own B-roll, one shot per step; last line → face.
- *Pacing:* first switch off the face by ~1.5 s; nothing holds over ~7 s unless a diagram changes every 1–2 s; never
  the same treatment 3× in a row. **Every dialogue join must land on a block edge or sit under a card/B-roll: the
  builder refuses otherwise.** Captions 104 px, 1–2 words at the chin line; on diagrams black 100 px at y 380/1360. No
  SFX, no transitions.
- *Benefic lacks:* the "every join hidden" builder gate (M26 audit checks variety, not join coverage); statement /
  caps / icons / layers templates (checklist and funnel are near); the caption pivot.

### D. Seven-phase kit (one engine, four styles)

The kit `mps.py` `Reel(title, words, dur, cam_src, cap_top)` is one GSAP timeline. Static 9:16 crop, about 20%
tighter than full height and raised, never head-tracked. The **opener** is a blurred zoom-out (130%→100%, blur→sharp)
on frame 1. Captions are **one word at a time**, rising 24 px over 0.24 s, at the chin line, with numbers as figures.
Fonts come in families `KitLight/Thin/Reg/Med/Semi/Bold/Heavy/Black/Cap` (+`It`) measured with Pillow for balance.
The CLI has `mps.py new|words|cuts`.

**seven-phase-reel.** The formula: (1) cut and pace, (2) one-word captions, (3) a **stacked hook** (one key word huge,
uppercase, accent with glow; fillers thin; lines staggered L/C/R), (4) **flip cards**, (5) **B&W B-roll with one
white word at y ≈1150** + a slow push (never darkened: a stronger text shadow does that job), (6) a **logo
spotlight** animation, (7) post (opener, smooth zoom per section, a punch to hide a jump, a music bed 25 dB under).
The rotation (30–40 s): hook → gradient cards → face → B&W words → face → logo anim → face → white cards. Each mode is
**2–6 s**, never more than one card run or animation in a row, and every switch lands on or covers an edit cut. Voice
−17 LUFS. *Benefic lacks:* the kit itself. It has punch/push, B-roll inserts, and the hook block.

**flip-cards.** Full-screen flat cards with one word at a time (light weight 72 px at y ≈918). A colour holds **2–3 s,
then FLIPS to its inverse** (white #F4F3F1 / dark-grey words ↔ matte black / white; accent gradient / white ↔ white /
accent words), **≤6 s per run**, then back to the face. Colour carries meaning: white/black = struggle, accent =
wins. Per-word styles are `bold | it | thinit | big(96)`. Fast talkers → `chunk=2–3` (words under 0.3 s flicker).
Never over an emotional line said to camera. *Benefic lacks:* a full-screen card sequence driven by words; colour by
sentence meaning.

**glow-stack.** The stacks **are** the captions: one block per sentence or half-sentence (4–12 words) at the chin
line. **One key word**: heaviest weight, uppercase, **120–160 px, accent with a glow (shadows 22 + 54 px)**. Fillers
light 50–64 px white; a couple semibold for rhythm. Lines **staggered left/right/centre** in a block ≤940 px. Words
rise + blur-in ≤0.32 s and all leave together (0.2 s blur-out). Every edit cut alternates 100% / punch-in. *Benefic
lacks:* a staggered multi-line block layout with per-word entrance (its `stacked` look is close but two-line);
whole-reel cut-alternating punches.

**logo-spotlight.** Full-screen logo animations between face blocks, **2–5 a minute, each 2–6 s on an edit cut**. The
recipe: off-white #F4F3F1 drifting 100→106%; a **real logo entering from 165% scale and a 35° turn** to 100% in
0.75 s; a **560 px circle in a pale tint of the logo's own colour** (`tint(colour, 0.7)`) + two half-off-edge
circles; text in dark grey: thin set-up line 50 px, bold payoff 66 px, optional small line at y 1500, each on its
spoken word. Eight variants: classic, ring (outline draws), ripple, dark (black + accent glow, for white logos),
orbit, card (tilts flat), iris (clip-path reveal), handoff (two logos, the circle changes colour). "A logo not used
before is shown to the creator before it goes in." *Benefic lacks:* a logo fetch + colour extraction (`benefic logo`
exists only for motus assets); this template. **The best single-template win in the pack.**

### E. One board, items timed to words

**rapid-list.** "50 X for your Y" read fast. All numbers are **on screen from frame 0** with blank names (the open
loop). Each name **hard-pops on its first word**; ~**0.9 s per item** (0.7–1.1). Two columns for ≥20 items (x 11% /
61%, from 17% to 68% height; rows ~36 px, text 26–28 px for 25 per column); wraps are pre-computed so numbers never
move. A title block on the accent at 12%. **A 9:16 example card (~25% width) at 64–89% height swaps on each item.**
No captions (the list is the captions). The ending: the card becomes a **blurred document** (the "full list", lead
magnet), then a **comment-box pill** with the avatar, the KEYWORD typed and a purple send button. Ticks only, never a
whoosh per item. The face check is the union of face boxes on the worst frames vs the column boxes. It can **script
the list from a topic** before recording. *Benefic lacks:* the list board + example card; a per-item word anchor
(trivial with its transcript); the comment-box ending.

**top-five-ranking.** A numbered board 1 (top) to 5, all numbers visible from second one (gold #FFD54A, silver
#D9DDE3, bronze #E3A46F, then two greys), rows 96 px, board 760×500. A 16:9 item card (560×315) **pops on the name**;
on the **number word** it shrinks into its slot (0.42 s), the name is written beside it and the row flashes. **Out of
order is the point.** If the number comes before the name, `t_rank` = name end + 0.8 s. The engine refuses duplicate
ranks and warns on <0.5 s shows. Captions 3–6 words, **78 px above the board** (they move with it).
- *Face rule:* `layout.py` tests **A** (inside the safe zone y 1000–1500) → **B** (pushed into the bottom UI zone) →
  **C90/C80** (10/20% smaller) on the worst frame. If the recommendation is not A, it **stops and shows
  `layout_options.jpg`**. Never move the footage; move the board.
- *Benefic lacks:* a board engine and the A/B/C placement tester (it has face boxes and safe-zone tables, so
  `layout.py` is a small port).

**ranking-format** (carried over, unchanged look). The S–F tier table on the same engine shape as top-five (shared key
names `table_in/out`, `#rank/#table` "so review notes and tools read the same in both formats"). Benefic's
`pack-ranking` preset says the table is "Not reproduced": the same board engine fills that gap.

**this-versus-that-format.** A two-column T-chart above the head, on screen from frame 1: headers in the emphasis
font at 66 px, a rule at y 318, a divider down the middle. An item comes up **centred in the accent with a focus pull
(blur→sharp 0.45 s)**; on the verdict word it **shrinks to 61% and travels into its column** (0.45 s), turns the text
colour, and its header pulses once. Bucket names **come from the speaker's repeated verdict words**; positive = green,
negative = red, or `paper/accent` when neutral. Layout: head top ≤ y 760 → `full` (the wall darkened by `shade` 0.55
behind the chart); else `fade` (footage in a 1080×1300 box at y 620, its top edge fading into the background).
**Every visible cut alternates the camera 100%/107%, growing from the head top** so the head never rises into the
chart. "Never cut between an item's name and its verdict." *Benefic lacks:* the board engine (its `versus`
template is a static VS badge); the fade layout.

**if-then-grid-reel.** A 4-column chain table (salmon #F4A396 / blue #1C9CEB / yellow #F6EC5A / green #1FE35B, navy
labels, deliberately **not** brand colours). One row per point, **one cell at a time**: it lights to full colour and
its label focuses **0.25 s before its word**. A white outline **pointer glides** to the cell; a slow push from each
row's third cell. **Split by default** (grid top, presenter bottom), switching on a real cut ~2 s before the first
cell, and back to full for the CTA. With no hiding switches available, it uses a **108% punch on every cut**. Fit
test: every label must be words actually said (≤16 chars); if you would have to invent them, "the script does not
fit". *Benefic lacks:* a grid template; a split layout with a seam caption (it has broll-split and seam captions, so
this is close).

### F. Multi-take compositing

**clone-versus-reel.** One locked tripod: the person stands on the left for all the L lines, then on the right for
the R lines. The two takes are **stacked with a blended seam**; **only the speaker moves, the other side holds a
frozen frame**. Titles are 2 lines of 58 px in the accent + a 34 px bracket line, over each head the whole time.
Captions are 2–4 words, 46 px, in a **square box (white box for one side, accent box for the other)** at chest height
(~y 790). Graphics pop on the word (≤0.1 s) on the speaker's side and stay while the other answers; both clear at the
pair's end. Turns are cut **0.05 s before the first word / 0.1 s after the last**. Push ≤103.5% on the closing
exchange only. The characters never talk to each other (mirrored first-person lines).
- *Unique:* `measure_takes.py` finds the **seam x in the empty wall gap** (not 0.5) and a **colour gain** for the
  right take, with a check sheet. `composite2.py` uses a soft feather, warns if anyone crosses the band, and notes
  that "a `maskedmerge` on yuv ghosts both people". A shoot brief and a `placeholder.py` grey mock-up are included.
- *Benefic lacks:* everything (a two-take composite). Its cut and sync are reusable. Niche; needs a special shoot.

**dual-role-dialogue** (chat-only, 2 inputs). Novice (wider, off-centre, big reactions, plain 52 px phrase captions)
vs source (≈1.15× tighter, centred, still; a `✦ Name ✦` label in emphasis italic with accent sparkles + a white serif
line). A fixed 2-line **POV header** in tight white rounded boxes. **One shot per line, 1–3 s, ~2 frames of air**;
reactions are their own shots. Each line is loudness-matched to −14 LUFS; a light colour match (wardrobe differs,
grade doesn't). It ends on the source's last line, cut to black. Script templates: the "6-part flip" (14–20 lines,
35–50 s) and the "interjection arc" (for a product). *Benefic lacks:* a two-source interleave (the cut plan supports
several clips, so this is mostly a turns.json + per-role framing/caption looks). Medium-low value.

### G. No talking head

**monoline.** Faceless motion essay from a voiceover. White 1–2.4 px lines and dots on black with a glow; **one hero
shape morphs continuously** through every beat (no cuts, no fades to black). **One visual analogy per idea (2–4 s)**
that reads with the sound off (`references/metaphor-library.md`: 11 signed-off prefabs, e.g. moon/compass/
footprints/grid/pop/crowd/light_wave/shine/gem, plus dozens of ideas). **No text** after a typed two-line title card.
Every move eases in and out over 0.5–1.4 s; one camera move per scene; **one accent moment** (the payoff).
Stepped-band wipe in and out so the reel loops. `flash_check.py` rejects any frame of the card showing between wipe
and black (a past user complaint). The storyboard is shown before building. *Benefic lacks:* a no-footage
composition mode; SVG morph prefabs. Separate product; low priority.

**origin-story-reel** (chat-only, photos + music). ~30 s (or 60–90 s, 3 acts), no voice. **Before = still photos,
after = video**. The **music drop lands on the cut to the first video** (cut ~0.15 s before the hit; `find_drop.py`:
bass <150 Hz jumps ≥5 dB and stays). Shots run 2.0–4.6 s (mean 3), with the lowest moment the longest (~4.5 s).
`music_grid.py` beat-locks the cuts (`steps` per shot). One sentence per shot (4–15 words, ≥2 s, one CAPS word), a
year only when it changes before the drop and repeated on every win after. Hard cuts; landscape letterboxed with the
text in the black. **A one-question-per-message interview first; never invent the story.** `photos.py` reads Apple
Photos read-only. *Benefic lacks:* a stills+clips montage job type; beat-locked shot lengths (M9 already cuts music on
bars and puts the drop on the reveal, so the inverse is cheap).

### H. Caption templates

**ear-to-ear-captions** (16:9, not a reel). Words sit **either side of the head at eye level**: 2–4 build on the
left (right-aligned to end just before the head), then 2–4 on the right while the left stays, then both clear. One
line per side, always; each word fades up ~0.33 s (lead 0.03 s). Each pair is placed for the **widest the head gets
while that pair is up** + `gap` 0.03 of the width, and placed pairs never drift. `hold` ≤1.2 s. Rules: break at phrase
ends, never end a side on a leaning word, never split a pair across a long silence, drop fillers. It also outputs a
**transparent ProRes 4444 overlay** for NLEs. *Benefic lacks:* per-pair head-width placement (its faces.json + YuNet
boxes can drive it). A good 16:9 look for the user's YouTube work; small.

**fitted-stacked-captions** (carried over). Benefic has the `pack-fitted-stacked` preset as a look but not the
letter-outline fitting. That fitting algorithm (now also inside big-type-stack, ported to Python + Pillow) is the
piece to port once, then reuse.

## 3. Cross-cutting

### 3.1 Shared building blocks observed

| Block | Used by | How it is done |
|---|---|---|
| Tight cut with read-back | all talking-head styles | Pipeline 1 (business scripts) reused across skills, never re-implemented; "verify the cut before any graphics". The Studio passes its own locked cut in place of the cut step |
| Words on the cut's clock | all | `05b_cut_words.py` maps raw words through the EDL, "so the transcript is paid for once" |
| Caption grouping + alignment check | A, C, E, H | Draft automatically (`06a_draft_phrases`), hand-fix `phrases.txt`, then a strict aligner that **fails at the first mismatched word**. Coverage: "every spoken word exactly once" (`CHECK`, "checks ok") |
| Chin line / head top | below-head, word-swap, line-by-line, seven-phase kit, word-morph, glow-stack, flip-cards, voice-note, top5 | Apple Vision face boxes (`chin.swift`, `track_head.swift`, `face_boxes.swift`), or the **matte's alpha** (`head_track.py`), or a `grid_still.sh` read by eye as the fallback. Always the **extreme over the whole cut** (lowest chin, highest head top) so text never moves |
| Headroom fix | overhead, yap-and-show, Studio `move_down.py` | Pinned-top zoom (≤1.3–1.5×) or a seamless stretch of the top rows to move the person down |
| Matte | big-type, pop-out, word-morph, natural-story, cinematic, depth-ui | `hyperframes remove-background` → VP9-alpha webm; layers are camera → behind → cut-out → front |
| Real-asset hunt | ~all | own folders → profiles → web (bing for brands, openverse for photos, Wikimedia for people/covers, Pinterest in the user's browser) → rebuilt real-looking UI → never AI. `check_images.py` contact sheet + **look for watermarks**; **3 options per slot**; every source in the report |
| Hook designs | business, tiktok, yap, big-type, seven-phase, glow, cinematic | Boxed 1–2 lines + bracket; teaser squares; behind/front pair; stacked glow word; serif headline; Studio `hookVisuals` (still, text-fade, images-ease, behind-head, stack-split, pile-up) |
| Camera grammar | most | Punch on cuts to hide jumps; A/B alternation; word steps; chin- or eye-anchored scaling; blurred opener; slow push on long clips |
| Decision table (line → treatment) | word-morph, word-swap, line-by-line, cinematic, natural-story, seven-phase | A markdown table in SKILL.md; the model labels every line and writes `why` into the plan |
| Builder gates | line-by-line, word-swap, cinematic, top5, tvt, monoline | Joins hidden; words covered; HOLD ≥0.5 s; no same kind twice; dup ranks; FLASH; label length |
| Events for review | all | `review_events.json` / `events.json` (stable id, type, t0, t1, text, words, emphasis, why) + `review_words.json` |
| Sound | B, D | `sfx.json` written by the engine, then one shared `mix.py`. Music 25–28 dB under the voice; voice levelled only (−16/−17 LUFS, `voiceRaw`); SFX spacing rules |
| Placeholder mock-up | clone, dual, voice-note, tvt, if-then, natural, rapid | Grey stand-ins acting a script, to sell the format before filming |

### 3.2 The 10 engine pieces that would unlock most of these in Benefic

Ordered by how many styles each unlocks. "Has" = existing Benefic piece to extend.

1. **Head metrics over the whole cut** (`analysis/head.json`: lowest chin, highest head top, face_x, per-second
   track, head width). Has: faces.json (M7) and YuNet boxes (M18); add the extremes and a matte-alpha head top.
   Unlocks every chin-line caption, the overhead/below placement, board face rules and ear-to-ear. **S.**
2. **Caption modes v2** in `captions.mjs`:
   - modes: `one-word`, `phrase-1-3`, `tiktok-2x(2-5)` with a 32-shadow outline ring, `plain-3-5`, `two-size`
     (small + big), `bold-stack` (stressed word bold ×1.45), `keyword-slot` (small line + key word swapping in place),
     `glow-stack` (staggered L/C/R, key word 120–160 px glow);
   - a `chinLine` anchor ("one level, the whole reel");
   - per-word rise/blur entrances;
   - a mini-markup for manual captions (`|`, `*bold*`, `{hollow}`, `+word`);
   - strict coverage (every spoken word once, or `replaces`).

   Has: phrases, emphasis, 9 looks, stacked. **M.**
3. **Picture-slot renderer** ("phrase-picture"): one box at a time, a fixed anchor line (above head / below chin /
   above/below caption card), `aspect` + `fx/fy` crop, hard cut, clips playing muted inside, phrase-start snapping,
   `hide_media_on_zoom`. Also covers the multi-card layouts (yap single/trio/grid/screen) and the board example card.
   Has: B-roll inserts + alpha graphics. Unlocks overhead, below-head, tiktok, yap, rapid-list cards,
   natural-story boxes. **M.**
4. **Asset hunt + ledger** (this is M25): a query file → image search (openverse, bing for brands, wikimedia),
   contact sheet, watermark look-sheet, 3 options per slot, `assets.json` ledger with source and tier, real-UI rebuild
   templates. **M.** Prerequisite for most picture styles.
5. **Logo fetch + brand colour** (an official logo by brand name, tight crop, dominant colour → `tint()`), with
   "show a new logo once" in the Studio. Has: `benefic logo` (motus). Unlocks logo-spotlight, word-swap badges,
   word-morph logos. **S.**
6. **Whole-reel matte + behind-layer.** Run BiRefNet on the full cut once (cached); a `behind` z-slot for pictures and
   type; head-top from alpha; cut-out of still pictures. Has: matte per chosen beat. Unlocks big-type, pop-out,
   natural-story, cinematic depth ending, word-morph. **M** (GPU time is the cost).
7. **Camera rules engine** in `moves`:
   - punch cycle by clip length (<2 s none, 2–6 s 10/10/15%, ≥6 s slow 100→110%);
   - A/B alternation per cut;
   - word steps (+5% per stressed word);
   - chin- or eye-anchored origin;
   - pinned-top headroom push;
   - blurred zoom-out opener;
   - a per-cut **jump-visibility** score (`cut_times` "small vs MUST hide").

   Has: punch/push/drift, ≤1.5/min check (must become per-style). **S–M.**
8. **Board engine** (items `{label, image, t_in, t_verdict, slot}` → card pops, shrinks into a slot; boards: tier S–F,
   top-5, T-chart, if/then grid, numbered list) + **layout tester** (A safe zone → B bottom zone → C90/C80, drawn on
   the worst frame). Unlocks 5 styles plus the `pack-ranking` gap. **M.**
9. **Full-screen card kit** (word-driven): flip cards (colour by meaning, flip at 2–3 s, ≤6 s), statement cards (L/M/S
   tiers), caps stack, payoff block, type card building in place, paper card with object + morph, logo spotlight (8
   variants), grey canvas + UI card. Has: GSAP template system (M16) and chart/checklist templates. **M** (many small
   templates).
10. **Style gates in `benefic audit`**: every visible join hidden (edge, card or B-roll); every landed state holds
    ≥0.5 s; never the same window kind twice (or 3× for line-by-line); first switch ≤1.5 s; text never over the face;
    word coverage. Has: M26 audit (reason, score, variety, speaker share). **S.**

Optional 11–12: **placeholder mock-up** from a script (grey stand-in + real overlays; good for pre-shoot planning);
**music drop alignment** (`find_drop` + beat grid to place cuts; M9 already has the bar grid).

### 3.3 Token-efficiency patterns (worth copying into Benefic skills)

- **Scripts do the deterministic work; the model only judges.** The model writes small JSON (`flubs.json`,
  `turns.json`, `plan.json`, `images.json`, `show.json`). Everything measurable is a script: "`oe_render.py` draws the
  whole reel from `$W/plan.json`; its header documents every field." The format lives in the **script's docstring**,
  not the SKILL.md, so the long field reference is read only when writing the plan.
- **One renderer, many styles.** below-head says "It is the same renderer as Overhead Explainer's: this style is a
  different plan, not a different engine." flip-cards, glow-stack and logo-spotlight ship *no scripts*, just
  "Exactly as `seven-phase-reel` workflow steps 1-3". Skills point at another skill's steps instead of copying them
  (business steps 1–3 are referenced by ~15 styles).
- **Pay for the transcript once:** `05b_cut_words.py` "from the transcript you already have, … nothing is sent
  twice".
- **Fail loudly at the exact spot, and print only actionable lines.** `06_captions.py` "fails loudly at the first word
  that does not line up"; `finish()` prints `WARN HOLD` / `WARN EDIT CUT`; the builders end with "checks ok"; `CHECK`
  lines; `FLASH` "is a bug: fix it before anyone sees the preview". The model reads a few lines, not a render.
- **Look at one contact sheet, not a video.** `stills` mode renders one tile per change into `sheet.jpg`; `snapshot
  --at <times>`; `grid_still.sh` (a 100 px grid, yellow every 500) to read the head top and chin off one image.
  Checklists of what to look for are given per sheet.
- **References load on demand:** `references/plan-format.md` (word-swap), `metaphor-library.md` (monoline),
  `hooks.md` / `mixing.md` / `protocol.md` (Studio) are pointed to, not inlined. The Studio's TEMPLATE SETTINGS rule:
  "the brief prints only what the creator changed … Unset = the default below, so do nothing."
- **Decision tables instead of prose** (word-morph ladder, word-swap rules, line-by-line rules, natural-story
  patterns): compact, and the plan carries `why` per item, so review notes map to a rule.
- **Never block, never poll:** "Run them in the background and start `wait_for.py` straight after … Uses nothing while
  it waits; wakes you when they press something." Heavy footage jobs (`studio_media.py`) start early and in
  parallel with planning.
- **Stable ids** in `events.json`, so a note maps to one item across re-renders ("Keep ids stable between re-renders so
  review notes stay attached").
- **Partial rebuilds:** "09 re-renders the layer only when `index.html` changed"; `render_segment.py` patches a stretch
  for direct edits; clip frames are cached in `$W/cache`.
- **Rules learned become dated overrides:** `notes/<skill>.md ## Style overrides` win over SKILL.md defaults ("A new
  rule given while working is written into the notes file, dated, the moment it is said"). That is Benefic's "every
  note becomes a rule" in a per-style file.
- *Not used:* no subagent briefs in these style skills. Parallelism is background processes, not agents (Benefic's
  analyst subagents are already ahead here).

### 3.4 Style metadata (how a style declares itself)

- **SKILL.md frontmatter** has only `name` + a long `description`. The description doubles as the trigger list ("Use
  when the creator says …") and the **negative routing** ("Not for … (depth-ui-reel)"). There are no category, aspect
  or chat-only fields in frontmatter.
- **`.pack.json`** (every skill) = `{files: {path: sha1}, pack: "2026.11.01.1303"}`. It is an integrity and update
  manifest, not metadata. `edit-studio/catalog/pack.json` maps skill → short hash.
- **The style registry is `edit-studio/catalog/catalog.json`** (47 styles). Per style:
  - identity: `id`, `name`, `kind` (`reel` | `caption`), `aspect` ("9:16" / "16:9"; omitted = 9:16);
  - layout and defaults: `layouts` (full/split/anim), `caption` (a captionStyles id: one-word, plain, karaoke,
    serif-emphasis, fitted-stack, bold-stack, boxed, chest-small, signature, outline, clone-box, ear-to-ear…),
    `hook` (white-block, block-accent, glass-pill, serif-headline, stacked-caps, lower-box, none);
  - routing: `blurb`, `cues` (when it fits; used by "Help me pick" with `tags` → `tagNames`), `lends` (what it can
    donate to a mix: captions/hook/graphics/backgrounds/broll/layout/sound);
  - footage needs: `matte`, `headroom` (the head top the style needs, as a fraction of the frame) + `headroomAuto`,
    `overhead`;
  - `voice` (level/raw), `settings[]` (each `{id, label, type: toggle|seg|…, default, hint, to}`, where **`to` is the
    exact instruction Claude applies**), `pace` + `paceNote` (what "less/more" means for graphics/zooms/cuts/broll),
    `sfxCues`, `soundDefaults`, `noMedia`, `stillsOnly`, `tail`;
  - chat-only: `chatOnly` (the reason text) + `chatLabel` (the badge: "Chat only · 2 videos"), `inputs: 2`,
    `startInChat`, `clone`;
  - export: `exports`, `noExport` (why there is no editable timeline).
- **Add-on styles** (overhead, below-head, pop-out, monoline…) carry `references/catalog-entry.json` with
  `extra: true`, merged into the catalog on install.
- **"Line to say":** only `moreSkills` entries and youtube-clips have a `say` field ("Find the best clips in this
  YouTube video"). For styles the line is generic: *attach your video(s) and say "edit these in <style name>"*
  (editing-styles). Styles are also triggered by phrases in the description.
- **Samples:** `edit-studio/app/public/styles/<id>.mp4` (an 8 s muted loop, 404×720 or 720×404, cut from a real
  edit), `<id>.jpg` (440×782 card), `<id>-wide.jpg` (640×360, for 16:9), `sketch/<id>.svg` (accent-coloured
  placeholder); the creator's own samples override them from `~/edit-studio/style-samples/`. All 27 styles here have a
  `.mp4` + `.jpg`.
- **Mix rules:** `mixParts`, `mixConflicts`; caption templates are a caption *choice*, not a mix part; chat-only
  styles can't lend.
- **Per-style setup:** `setup/questions.json` (`{key, scope: shared|skill, ask, default, required}`), with shared keys
  answered once for the whole pack; `@@UPPER_SNAKE@@` placeholders filled by `apply_profile.py`.

**For Benefic:** `library.json` items + `presets/<style>/preset.json` already hold source/what/when/how. To match the
pack, add `aspect`, `needs` (matte, headroom fraction, inputs, noMedia), `cues` + `tags` for a "help me pick",
`lends` for mixing, `settings[].to` (UI knob → instruction) and `pace` (less/more semantics), plus an 8 s sample loop
per style (the library already renders ≤3 s loops).

## 4. Adopt into Benefic (ranked by value ÷ effort, given the shared pieces)

Effort assumes the §3.2 piece it depends on is built once and shared. The numbers in brackets refer to §3.2.

| # | Style | Value | Effort | Needs | Why |
|---|---|---|---|---|---|
| 1 | **logo-spotlight** template (+ the seven-phase opener) | High | **S** | (5) logo fetch, (9) one GSAP template | Clean, premium, reusable inside any style as a full-screen beat on a cut; 8 variants = variety for free |
| 2 | **below-head-explainer** | High | **S–M** | (1) chin line, (3) picture slots, (4) assets | Works on the user's normal framing with no zoom; one picture per phrase is the strongest "explain what I name" look |
| 3 | **overhead-explainer** | High | **S** after #2 | + pinned-top push, word steps (7) | Same renderer, different plan |
| 4 | **tiktok-style-edit** | High | **S** | (2) outline mode, boxed hook + bracket, (3) above/below cards | The everyday default; mostly caption/hook config on what exists |
| 5 | **glow-stack** + **flip-cards** (seven-phase kit) | High | **M** | (2) glow-stack mode, (9) flip-card sequence, (7) blurred opener + cut alternation | Caption-led styles, no assets needed (`noMedia`), so they work on any clip immediately |
| 6 | **Board engine** → top-five-ranking, ranking-format (closes the pack-ranking gap), this-versus-that, rapid-list | High | **M** (then S each) | (8), (1) | Four formats from one engine; strong retention formats; rapid-list doubles as a lead magnet |
| 7 | **line-by-line** | High | **M** | (9) statement/caps/icons/layers, (10) join gate, (2) | Its treatment table maps onto Benefic's M26 `reason` field almost one to one |
| 8 | **cinematic-type-reel** | Med-High | **M** | per-insert tint (B&W/teal), type card, grey canvas, (10) | Closest to a Benefic preset + templates; uses the user's own B-roll |
| 9 | **big-type-stack** | Med-High | **M–L** | letter-outline fitting (port once from fitted-stacked), (6) matte, (7) | Port fitting once and it upgrades `pack-fitted-stacked` too |
| 10 | **word-swap** | Med | **M** | `replaces` captions, badges (5), paper cards (9) | Distinctive; relies on logos and the user's own face frames |
| 11 | **yap-and-show** | Med | **M** | (3) multi-card layouts, (4), teaser-squares hook | Great for proof and results reels once assets exist |
| 12 | **pop-out-stack** | Med | **M** | (6) whole-reel matte, picture cut-out, bold-stack captions | Premium look; GPU cost per reel |
| 13 | **ear-to-ear-captions** (16:9) | Med | **S** | (1) head width per pair | Cheap win for the user's YouTube/16:9 work |
| 14 | **word-morph-reel** | Med | **L** | ~25 object pieces + takeover | Highest craft ceiling; build pieces opportunistically from #7/#10 |
| 15 | **natural-story-reel** | Med | **M–L** | (6), pattern library, family-consistent search | Calm story reels; needs a good image hunt (M25) first |
| 16 | **if-then-grid-reel** | Low-Med | **S** after #6 | board engine grid + split | Narrow script shape |
| 17 | **seven-phase-reel** (full rotation) | Med | **S** after #1, #5 | B&W B-roll words | Falls out of the kit once its parts exist |
| 18 | **voice-note-reaction** | Low-Med | **M** | band-matching sync (reuse add-mic maths), bubble template | Niche content type |

**Pieces to build first** (they unlock 1–8): head metrics (1), caption modes v2 (2), camera rules (7), audit gates
(10), then picture slots (3) + M25 asset hunt (4), then the board engine (8) and the card kit (9).

## 5. Skip (for now)

- **clone-versus-reel.** It needs a special two-position tripod shoot plus seam/colour compositing. The user's
  setup (Sony + Audacity, one position) doesn't produce it. Revisit only if they film for it.
- **dual-role-dialogue.** Two recordings, character comedy; low fit with the user's teaching and business reels.
  Cheap later (turns.json over the existing cut) if wanted.
- **monoline.** A separate faceless product (an SVG morph prefab library and a storyboard step); no footage reuse.
  High craft cost for one style.
- **origin-story-reel.** Photos + music montage driven by an Apple Photos library (macOS-only `photos.py`) and an
  interview. Only the `find_drop` / beat-locked shots idea is worth lifting into M9.
- **The "changed" old styles.** Their looks are unchanged; take only the plumbing ideas (direct-edit vocabulary,
  `settings[].to`, a transparent graphics layer for NLE export, which Benefic already has via Resolve export).
- **Mac-only mechanics** (Apple Vision `*.swift`, the `say` voices, SF Pro, `brew rubberband`). Use Benefic's YuNet
  and BiRefNet (Windows, GPU) for the same jobs. Never copy pack code; rebuild from these notes (the pack is untrusted
  and licensed).
