# Visual hook map: Blender templates vs the 46 visual hooks

Written 2026-12-12 (milestone B12 of the Short Form Academy brain). Source of the 46 hooks: the brain's `hooks.md` §6
(`Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\BRAINS\short-form-academy\brain\hooks.md`, tag [LegoDB]). This file
references the brain; it does not copy its rules. Update this map when a template is added or a gap is filled.

**Terms.** *Built* = a template in `templates/` serves it. *Spec only* = described in a storyboard or style spec, no
template. *Partial* = a template does part of it. *Not a Blender job* = it is shot on camera or done in the edit
(Benefic, HyperFrames `fx-*` skills); a Blender overlay can't make it.

## 1. What exists (inventory, 2026-12-12)

| Template / spec | Where | State | Beat role it serves | Visual hooks it serves (hooks §6) |
|---|---|---|---|---|
| Book turntable | `templates/book-turntable`, `storyboards/book-turntable` | built, beats waiting review | key visual (the book being discussed) | Small Image Drop Overlay · Image Overlay Motion · Holding Prop (partial: the prop without the hand) |
| Arc throw ("Old books, new inbox") | `templates/arc-throw`, `storyboards/old-books-new-inbox` | built, v1 approved 2026-11-30 | visual hook + series signature moment | Image Overlay Motion · Move In Frame (partial) · Text Slide In (partial: title word by word) · Unusual First Image/Scene |
| Flap reveal | `templates/flap-reveal`, `storyboards/flap-reveal` | built (v3 motion) | visual hook + signature moment | Snap/Pop Reveal · Unusual First Image/Scene · Image Overlay Motion · Move In Frame (partial) |
| Guess Less (rotary card file) | `templates/guess-less`, `storyboards/guess-less` | built 2026-12-11, beats draft | visual hook + series signature moment | Snap/Pop Reveal ("?" to title) · Interactive Title · Unusual First Image/Scene |
| Hot Take (paper burn) | `templates/hot-take`, `storyboards/hot-take` | built 2026-12-11, v2 stills waiting notes | visual hook + series signature moment | Interactive Title · Crazy Transitions (partial: the burn clears the screen) · Unusual First Image/Scene |
| Doodle TV / money / fix-TV | `templates/doodle`, `storyboards/doodle-tv-money`, style `storyboards/doodle-style` | built | key visual (literal visual of the line, editing §6) | Small Image Drop Overlay · Image Overlay Motion · Write on Screen (partial: lines assemble, no hand) |
| Tristan Jones line art | `storyboards/tristanjones-lineart/style.md` | **spec only** | key visual (lower field) | A vs B Comparison Graphics (spec only: "A / B" offer boxes) · Text/Arrow Pointer (spec only: arrow connector) · Write on Screen (spec only: draw-on) |
| `saas-animation` skill | `.claude/skills/saas-animation` | skill, one-off ads, not a template | signature moment / key visual for promos | Screen Recording w/ Motion could be made one-off; no reusable template |

## 2. All 46 items, by category

| Category | Item | Status | Template |
|---|---|---|---|
| Subject Motion (19) | Point To Visual | not a Blender job | — |
| | Move In Frame | partial | arc-throw, flap-reveal |
| | Camera Whip | not a Blender job | — |
| | Jump In | not a Blender job | — |
| | Snap/Pop Reveal | **built** | flap-reveal, guess-less |
| | Clone/Body Double | not a Blender job | — |
| | Fly on Wall | not a Blender job | — |
| | Anticipated Disaster | **gap** | — |
| | Object Catch | **gap** (arc-throw throws, nothing catches) | — |
| | Using Random Product (Pope in the Pool) | not a Blender job | — |
| | Setting Down Phone | not a Blender job | — |
| | Holding Prop | partial | book-turntable |
| | Many of Same Prop | **gap** | — |
| | Framebreaker | **gap** (EDITOR has an `fx-frame-break` skill; not inspected) | — |
| | Jump Switch | not a Blender job | — |
| | 3P Crash Zoom | not a Blender job | — |
| | Fridge POV (gimmick) | not a Blender job | — |
| | Write on Screen | partial | doodle; tristanjones (spec) |
| | Mirror | not a Blender job | — |
| Graphic/Text Overlays (8) | A vs B Comparison Graphics | **gap** (spec only) | tristanjones (spec) |
| | Text Slide In | partial | arc-throw |
| | Interactive Title | **built** | hot-take, guess-less |
| | Text/Arrow Pointer | **gap** (spec only) | tristanjones (spec) |
| | Small Image Drop Overlay | **built** | book-turntable, doodle |
| | Screen Recording w/ Motion | **gap** | — |
| | Image Overlay Motion | **built** | book-turntable, arc-throw, flap-reveal, doodle |
| | Countdown (weak) | **gap** | — |
| Visual Selection (4) | High Motion Base B-Roll | not a Blender job | — |
| | Unusual First Image/Scene | **built** | flap-reveal, guess-less, hot-take, arc-throw |
| | Silent Reaction PIP | not a Blender job | — |
| | Visual Mistake (gimmick) | **gap** | — |
| Pattern Interrupt / Visual Switching (6) | Viral Stitch Linked Reaction (weak) | not a Blender job | — |
| | Match Cut | **gap** (EDITOR has `fx-match-cut`; not inspected) | — |
| | Visual Switch | not a Blender job | — |
| | Beat Match Visual Switch | not a Blender job | — |
| | Viral Stitch Motion Match | not a Blender job | — |
| | Viral Stitch Unlinked Switch | not a Blender job | — |
| Visual Effect / Transition (9) | Speed Ramp | not a Blender job | — |
| | The Zoom In | not a Blender job (Benefic zooms) | — |
| | Look Up At Camera / Top Down | not a Blender job | — |
| | Sudden Danger 1P POV (gimmick) | **gap** | — |
| | Fish Eye | not a Blender job | — |
| | Frame Collapse | **gap** | — |
| | Crazy Transitions | partial | hot-take |
| | Experimental (Interactive) | **gap** (the brain gives no description) | — |
| | Color Switch (B&W to colour on a beat) | **gap** | — |

**Totals (counted from the table above):** 46 items. Built 5 · partial 5 · gap a Blender template could fill **14**
(12 with nothing, 2 spec only) · not a Blender job 22. 5 + 5 + 14 + 22 = 46.
**Category with no Blender template at all:** Pattern Interrupt / Visual Switching (0 of 6; only Match Cut is Blender-buildable).

## 3. Gap list, ranked (Blender-buildable only)

Ranked by what the brain says about strength first, then by how often the idea appears across `brain/`
(term counts from a grep of `brain/*.md` on 2026-12-12; counts include non-hook mentions, so they are a rough signal only).

| Rank | Item | Why this rank (brain) | Fit for Remora content |
|---|---|---|---|
| 1 | **A vs B Comparison Graphics** (**next template**, queued 2026-12-13, storyboard stage) | A vs B is a format with high trust [formats-ideas #8, 6.4 20:00]; "use contrast wherever possible" [formats-ideas]; spoken brick 9 Comparison [hooks §5]; ~20 mentions of comparison / A vs B | A/B tests, offer vs offer, flow vs no flow. Example brief: `storyboards/ab-compare-example/` |
| 2 | **Text/Arrow Pointer** | arrows point at the thing discussed, mostly early [editing §9, 17.3AR 27:55]; hook gate "visual angled toward the title text (arrow or hand)" [hooks §9B, Checklist]; ~15 mentions | any hook with title text; check Benefic's own arrows first |
| 3 | **Screen Recording w/ Motion** | screen recordings are the easiest good B-roll [editing §6, 11.7 03:38] | Klaviyo / inbox screens on a 3D device or window; EDITOR has `fx-phone-mockup` / `fx-screen-push` (names only, not inspected) |
| 4 | **Match Cut** | "good for educational" [hooks §6, 8.6 13:10]; ending frame matching the first drives rewatches [editing §9, 8.1b 30:25] | object morph (old book to inbox); `fx-match-cut` exists on the edit side |
| 5 | **Color Switch** | on a beat; pairs with the music-drop rule [editing §10, 17.3AR 07:04] | grade job in the edit unless the template owns the colour |
| 6 | Framebreaker | listed only [LegoDB] | 3D object breaking out of a frame; `fx-frame-break` exists |
| 7 | Many of Same Prop | listed only | many inboxes / many emails |
| 8 | Object Catch | listed only | reuse arc-throw's throw |
| 9 | Anticipated Disaster | listed only (set up danger, cut away) | e.g. a domino line of emails |
| 10 | Frame Collapse | listed only | transition |
| 11 | Experimental (Interactive) | listed only, no description | needs a definition from Matthew |
| 12 | Countdown | marked **weak** [LegoDB] | low priority |
| 13 | Visual Mistake | marked **gimmick** | low priority |
| 14 | Sudden Danger 1P POV | marked **gimmick** | low priority |

## 4. Findings while mapping
- Every built template is an **opener or overlay** (visual hook or key visual). None is built as a **re-hook punch**
  (lands on the "but..." pivot, editing §9). A short punch-in version of an existing opener would cover it cheaply.
- The Tristan Jones field is y 940-1650 at 1080x1920. Benefic's 9:16 union safe box ends at **y 1440** (bottom zone 480 px,
  TikTok), Instagram's at y 1500. So the field's lowest 150-210 px sit under the app's caption and buttons. **Fixed in the
  spec 2026-12-13:** content at rest stays in field px x 60-930, y 0-500 (`storyboards/tristanjones-lineart/style.md`);
  a test render still has to confirm it.
- **Rule since 2026-12-13 (Matthew): every template shows its image from frame 1** (no blank first frame; blender-storyboard
  skill checklist + `storyboards/_TEMPLATE/brief.md` "Frame 1 shows"). Audit of the built templates, measured from the
  alpha of existing renders' first frames (no new renders):
  | Template | Frame 1 today | Change |
  |---|---|---|
  | book-turntable | image (book in frame, 9 % of pixels; `_sample_9x16.mov`) | none |
  | guess-less | image (30 %; `guess-less_9x16.mov`) | none |
  | doodle | strokes assembling (about half the segments drawn on f1, from `doodle_art.py`; no alpha render to measure) | none |
  | arc-throw | **blank f1-5** (`influence_arc_png` first ink f6; `_sample_arc_9x16.mov` f3): the book starts off-screen (`motion.sx` -0.36, frame half-width 0.253) and the title faded in from 0.05 s | **done (parameter):** `title.in_start_s` -0.15 (4 s) / -0.2 (8 s): the first title word is ~3/4 in on f1 (title layer f1 measured 2 % opaque). **Later build:** start the book inside the frame (motion keys = approved v1 motion, so storyboard gate) |
  | flap-reveal | **blank f1-6** (`_sample_flap_png` first ink f7): book enters from off-screen (`path.sx` -0.36, `path.sz` -0.62) | **later build:** new path start keys inside the frame; no title layer to lean on. Storyboard gate |
  | hot-take | **blank f1-3** (`hot-take_9x16.mov` first ink f4): the text reveal circles start at radius -0.2, hard-coded in `hottake_lib.py` `key_radius` | **later build:** start the reveal radius above 0 on f1 (code change, not a parameter) |
- **Comparison hooks hide the winner by default (Matthew, 2026-12-13).** A comparison template's default export is the
  hook and never shows which option wins; the winner is a separate payoff export (e.g. A vs B `reveal=A|B`) placed at
  the payoff or a re-hook. Keeps the curiosity loop open (hooks §1).
