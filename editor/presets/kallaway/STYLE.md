# Kallaway Marketing

**Status: draft** (measured, not yet looked at). Reference: kallaway-Dd1k8esReOo.mp4, kallaway-Dd33dEXugXQ.mp4, kallaway-Dd6KLqMRXjQ.mp4, kallaway-Dd8vo8IxamX.mp4, kallaway-DdjPoBjuPBD.mp4, kallaway-Ddl0CE0uflm.mp4, kallaway-DdoQB6gujLO.mp4, kallaway-Ddq61jfO8O9.mp4, kallaway-DeFA_f1uwLt.mp4, kallaway-DeJtbeIxxDV.mp4, kallaway-DePIvvKub8b.mp4, kallaway-base.mp4

## In words
_Written 2026-12-03 from 12 reels broken down frame by frame (`analysts/breakdown/`), checked against the measures._

**The idea:** a teacher at a whiteboard. Most of the reel the speaker sits small at the bottom while a diagram of exactly what
he is saying builds above him, word by word; he cuts to his face only to argue, turn, or land a point.

**Two layouts, hard cuts between them, always on a sentence start** (9-15 cuts a minute, nothing else: no B-roll, no
full-screen graphics, no transitions between layouts).
- **Panel (~70 %):** black ground, faint dot grid. The speaker's WIDE shot in a panel at the bottom (x 70-1010, top y 1408,
  top corners rounded, running off the bottom). He is cut out of his own footage, so the cap and raised hands break out above
  the panel edge onto the black. Above him: the title and the graphics canvas.
- **Full face (~30 %):** the same camera punched in to 9:16, a slow push. No title, no graphics, only the caption. Used for:
  commentary and opinion, "why it works", turns ("But here's the secret.", "Now here's why"), naming the payoff, the CTA.
  0.5-9 s; typically one every 8-15 s.

**Planning a script (what Claude does for every reel):**
1. Split the script into **sections** (hook, each point / list item, payoff, CTA). Each section gets a **title**: a Title-Case
   paraphrase of its takeaway, never the spoken line (a command, a named concept, or a claim). One emphasis per title: red bar
   for a claim, thin red underline for a section header, or a serif-italic phrase. The title types on with the speech.
2. Mark each **sentence** panel or face: a sentence with a concrete noun, a number, a list, a tool or an example = panel; a
   sentence of reasoning, feeling, a turn, a rule of thumb or a payoff name = face. Keep face 20-38 %.
3. In every panel stretch, **one element per named thing, on its word** (within 0.1 s; up to 0.25 s early): nouns → labelled
   boxes / nodes / cards; relations → a dotted connector drawing on; numbers → counters landing on the spoken value (green
   when it's a result); people → person icons / rings; a profile / app → a phone mockup; examples → clip cards / grids.
   Something changes every 1-2.5 s. Related ideas stay on one canvas: the camera whips sideways, pushes in or pulls back
   to show the whole structure; unrelated ideas swap with a quick fade.
4. **Lists:** a master title + numbered chips; labels blurred until said; at each "Number N" the list comes back, the row
   sharpens on its name and flies up to become the section header.
5. **Withhold, then reveal:** a blurred label early, sharp when named. **Callback:** the hook graphic returns before the payoff.
6. **Punctuation:** a red tap-pulse on the punch word of a beat (every 5-15 s). Red = problem / attention, green = proof / result.
7. **Hook (0-3 s):** panel from frame 0, the title typing in by ~0.5 s over a graphic of the whole topic already moving
   (diagram, profile with a counter, ring of thumbnails), 1-2 pulses, first cut to the face on the payoff phrase (~2.8-3.5 s).
8. **CTA:** full face with a stacked caption `Comment` / `"Keyword"` (serif italic) / …, then the panel with the title
   `Comment "Keyword" To Get …` over document pages dropping in.

**Captions:** 1-3 words as spoken (case and punctuation kept, numbers as digits), Inter 800 ~52 px white, no stroke or box,
hard swaps, baseline y≈1305 in BOTH layouts, never hidden. A named concept = the whole phrase in Instrument Serif Italic
(1.5x on full face).

**Sound:** no music. Deep whooshes whose peak lands on the cut or the section change, a riser into a full face or the CTA,
8-12 a minute. Voice heavily compressed, -14 LUFS.

**Themes:** dark (default). Light (older reels): grey grid ground, black titles and captions, emphasis = red text, no bar.

**What it needs from the user per video:** real screenshots for any profile / app / result that is named (else neutral
placeholders), and the CTA keyword + lead magnet.

## Brand: Remora Associates (2026-12-03, the user's ask)
Kallaway's layout, motion, pacing and planning rules are kept; the colours and type are the Remora kit
(`assets/kits/remora/kit.json` + `CONTRAST.md`). His own measured values are in design.json `_kallawayReference`.
| Kallaway | Remora | Why |
|---|---|---|
| black ground `#000` | paper `#0D070E` + ink dots | kit ground |
| red bar `#BC0000` behind the title line, white text | glow `#6D2F75` bar, ink text (8.5:1) | light text on the bright accent is 2.78:1 (CONTRAST B1 "never") |
| red pills / pulses / connector dots | glow `#6D2F75` fills | one accent pop per frame (B4) |
| green = proof, results, numbers | accent `#C571D8` (6.4:1; dark text on it) | B1: numbers and the reality side |
| red text = problem | muted `#AD9FB1` (token `warnText`) | B3 versus: the belief / old-way side |
| Inter ExtraBold | Manrope 800 (titles), DM Sans (captions, labels) | kit fonts |
| Instrument Serif Italic emphasis | kept | the kit has no serif; it's the style's signature. Drop for all-sans |
| captions, no stroke | ink with a thin black stroke | B5 |
| light theme grey `#E1E1DE`, red text | ink `#F5F0F6` ground, core purple `#581D5B` emphasis (12:1) | kit light header |
Never: core purple `#581D5B` as text, numbers or thin lines on the dark ground (1.65:1). A stated contrast in the script uses the
versus device (B3): belief in muted with a strike drawn on the "But", reality in accent, bold.

## Measured
| | |
|---|---|
| Format | 9:16, 1080×1920, 25 fps, 69.16 s |
| Pacing | 12 cuts (12.1/min, median shot 4.72 s) [ffmpeg scdet: 10, 83 % of ours confirmed], 217 words/min, 0.9 pauses/min |
| Captions | centre at 64% of the height (10-90%: 9-67%), ~44px, on 99% of frames, 94.7 changes/min (~4.6 words per phrase, words appear as spoken), outline/box 0.48, yellow 0 |
| Colour | luma 34, saturation 11.7 (0.4 of the brightness), white balance 4.4% warm, contrast 138.2, clipped 0.8%, crushed 34.9% |
| Sound | -14.1 LUFS, music not detected, SFX ~6.1/min (onsets in pauses) |

## Not reproduced yet
_Effects the engine cannot do (list them; each one is an effect-by-effect recreation task)._

## Graphics kit (K3)
Every panel beat is one `kw-scene` graphic (`presets/kallaway/templates/kw-scene.js`; spec + kinds in the graphics skill, "K3
graphics kit"). What it reproduces from the 12 reels:
- **Ground**: black (`--paper`) with a faint dot grid (`--dots`, `--dotPitch` 20 px) that moves with the camera; light theme =
  grey `#E1E1DE` with a square grid, black titles, emphasis in red text, no bar.
- **Title**: Title Case, 1-2 lines, Inter 800 −0.035 em 56 px, top y 132, one emphasis (red bar behind line 2 by default, thin
  red underline, or a `*serif italic*` phrase); types on word by word with a red cursor while the bar wipes (~0.5 s); hard cut out.
- **One canvas, a camera**: elements at canvas positions, each landing on its word; whip pans (0.3 s, motion blur, light streak),
  push-ins and fast pull-backs (ease-out) between ideas instead of slide changes.
- **The kit**: outlined label boxes (typed), nodes with red joint dots, anchor/brain/… icons in a ringed disc, dotted "Relating To"
  connectors that draw on, red/green pills, glossy chips with a red edge, a blurred list that sharpens per item and promotes the
  active row to the header, counters (red pill / glass card with a line chart / big number, green when good), the red tap pulse,
  phone profile mockups, clip cards with a 1 px white border + glow, card grids with a green flash, orbiting rings, crowds of
  person icons turning red, typed doc cards, the grey `Comment "Keyword"` CTA card with pages dropping in, green/red scanners.
- **Auto layout** when the planner writes no scene: counter / chip list / chain of boxes from the beat's items.
- **K8-K10 (2026-12-17)**: every panel is a named recipe (`recipes/index.mjs`: phone-inbox, doc-build, flow-tree, live-counter,
  ring-3d, grid-flood, funnel, meters, bar-compare, node-network, versus, story-chain, chapter-list, before-after, zero-stamp,
  crowd-percent, calendar-fill, popup-discount, coupon-stamp, ab-split, revenue-chart), never the auto layout. Built since K7: ghost
  letters, shine sweep, depth fly-through + motion blur on entrances, 3D settle, tilted 3D ring, two-stage push-in, drift / grid
  parallax / marching dashes / turning rings / orbits, live counters riding moving objects, crowd fill tied to a % counter, meters /
  gauges / donuts, bar charts, line charts, funnels with drops and a loop, calendar fills, neon line art, dot fields, lens, hand-drawn
  arrows / brackets / circles, phones that fill, scroll, tap and open; the Remora email kit (flow steps, email cards, inbox, pop-up,
  coupon + stamp, A/B cards).
- **Not yet like the reels** (what is still missing, 2026-12-17): real thumbnails, profile screenshots, playing clips and real UI in
  a device frame (placeholders unless the job gives files); the recurring chapter map that returns with the next spoke lit (R04: no
  saved map state between panels); card push-through to full frame (R15); implode / depth-swap of a whole group (only per-element
  depth entrances + camera zoom blur); 3D glyphs that change state (R26); lanes / guardrails (R32); timeline axis and decision tree
  as recipes (R07, R42: buildable by hand from lines + boxes); platform logos (R35: no brand logos by rule).

<!-- study:start (benefic style: rewritten on every study) -->
## Study of 12 reels (2026-12-03)

Reels: ref-1 kallaway-Dd1k8esReOo.mp4, ref-2 kallaway-Dd33dEXugXQ.mp4, ref-3 kallaway-Dd6KLqMRXjQ.mp4, ref-4 kallaway-Dd8vo8IxamX.mp4, ref-5 kallaway-DdjPoBjuPBD.mp4, ref-6 kallaway-Ddl0CE0uflm.mp4, ref-7 kallaway-DdoQB6gujLO.mp4, ref-8 kallaway-Ddq61jfO8O9.mp4, ref-9 kallaway-DeFA_f1uwLt.mp4, ref-10 kallaway-DeJtbeIxxDV.mp4, ref-11 kallaway-DePIvvKub8b.mp4, ref-12 kallaway-base.mp4

### What most reels do
| | Majority |
|---|---|
| length (s) | 91.21 |
| cuts per minute | 12.1 |
| median shot (s) | 3.96 |
| words per minute | 217 |
| caption centre (share of height) | 0.637 |
| caption size (px at 1080) | 44 |
| words per caption | 4.6 |
| colourfulness (satRatio) | 0.369 |
| white balance (% warm) | 4.41 |
| SFX per minute | 6.1 |
| burnt-in captions | yes (12 of 12) |
| caption words appear as spoken | yes (12 of 12) |
| a music bed | yes (1 of 1) |

### The first 3 seconds
| | Majority |
|---|---|
| cuts in the first 3 s | 0 |
| first word at (s) | 0.05 |
| words in the first 3 s | 12 |
| captions on screen from the first second | yes (12 of 12) |

### Exceptions (the reels that break the pattern)
- **ref-4 kallaway-Dd8vo8IxamX.mp4**: caption centre (share of height) 0.49 (most: 0.64)
- **ref-6 kallaway-Ddl0CE0uflm.mp4**: caption centre (share of height) 0.35 (most: 0.64)
- **ref-9 kallaway-DeFA_f1uwLt.mp4**: caption centre (share of height) 0.5 (most: 0.64)
- **ref-12 kallaway-base.mp4**: caption centre (share of height) 0.42 (most: 0.64)
- **ref-12 kallaway-base.mp4**: caption size (px at 1080) 80 (most: 44)
- **ref-7 kallaway-DdoQB6gujLO.mp4**: colourfulness (satRatio) 0.21 (most: 0.37)
- **ref-12 kallaway-base.mp4**: colourfulness (satRatio) 0.1 (most: 0.37)

### 3 things that make it different
1. length (s): 91.21 (more than usual: ~45)
2. words per minute: 217 (more than usual: ~165)
3. caption size (px at 1080): 44 (less than usual: ~64)

_Measured. Claude checks these against the sheets (reference/*-sheet.jpg, *-hook.jpg) and fixes anything the frames disagree with._
<!-- study:end -->

## Standing rules
_Dated; a re-study adds, never rewrites. Change one only on the user's word (then date the change)._
- (2026-12-03, corrected on the user's word the same day) Captions on, 1-3 words as spoken, baseline just above the speaker panel (y≈0.67) in both layouts, hard swaps, never hidden. (The study's "64 %, about 5 words" counted titles and list rows as captions.)
- (2026-12-03) About 12 cuts a minute (median shot 3.96 s).
- (2026-12-03) Talks at about 217 words a minute.
- (2026-12-03) First word by 0.05 s, 0 cut(s) in the first 3 s, captions from the first second.
- (2026-12-03, corrected on the user's word the same day) No music bed (11 of 12 reels): deep whooshes swelling into the cuts, a riser into a full face or the CTA. (The study's "music bed" came from one reel.)
- (2026-12-03, the user's choice) Script length and re-hooks come from the course, not his reels: 45-60 s (over 90 s is too long), about 3 "But" re-hooks in a 45-60 s script; list chapters ("Number N") and turns ("Now here's why") count as re-hooks too. His reels run ~90 s with ~1.4 "But"s a minute: the LOOK follows him, the LENGTH follows the course (brain scripts.md).
