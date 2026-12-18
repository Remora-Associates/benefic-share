# Analyst: motion v2 (style "kallaway", K7, 2026-12-13)

_15 new Kallaway reels (Instagram, Nov-Dec 2026), studied for one question: what makes his panels captivating motion
graphics instead of text and lists. Inputs per reel, all in `reference/round2/<id>/`: the MP4 + info.json, a WhisperX
transcript, the rea-video breakdown (offline, M44: SHOTLIST.md, shotlist.json, VIDEO.md, storyboard.jpg), plus our own
frame-by-frame motion measure (OpenCV, `.cache/tmp/k7/measure.py`, numbers below) and 1 fps contact sheets + ten 2 s
bursts at the native frame rate (24 fps) that I looked at. Method from reverse-engineer-anything: every claim below is
an **observation** (seen in a frame / measured), an **inference** (marked "likely"), or **unknown**._

## The reels
| id | length | what it is |
|---|---|---|
| DgQ64ofO--7 | 87.8 s | 3 types of authority: list → meter → card grids → script doc build → light-theme tree → profile counters |
| DgQbZrvB9fn | 87.0 s | product demo (Visual Style Builder): real UI screen-recordings in tilted 3D layers, full-width speaker panel |
| DgNgHiDu3cv | 118.3 s | storytelling framework: hub-and-spoke chapter map (5 returns), docs, versus cards, gauge, water-glass icons |
| DgKyckoxQfg | 89.8 s | 2-step cheat code: retention graph + meter, real clips with progress bar, neon hawk → target → cone |
| DgJoQL2BlwV | 43.1 s | **different format**: podcast clip (Open Residency), voice over full-screen script cards, no speaker panel |
| DgIW1cmMIIe | 117.8 s | power words: red-highlight script doc, playing reel with live counters, brain + chips, neon buckets |
| DgFh7ies87v | 91.2 s | content types: timeline of years, category tree with camera tracking, clip carousel, callouts |
| Df7Qfs2sqa9 | 123.3 s | **modern content stack (email at the bottom)**: node triangle, calendar fill, phone feed, lanes race |
| Df4rQ4IM-S1 | 91.6 s | 3-2-1 content strategy: calendar, dot rings, cups/buckets, neon persona, crowd rings, bar chart, dashboard |
| Df2E7aDsFCZ | 82.6 s | unused formats: 3D thumbnail ring, dot swarm, red-flood grid, tool UI screen-recording |
| DfzlY0XMeeN | 38.8 s | script format: colour-coded script doc built line by line, outcome pills |
| Dfx2dzvuI2V | 108.3 s | text hooks: 01-05 list, example grid, phone + tree, equation, app UI, level brackets |
| DfsP1jSsdjn | 136.1 s | personal brand growth: orbit + rocket counter, echo rings, week grid, YouTube player cards, **funnel with loop** |
| DfpJ4UOMfkn | 123.8 s | smart kid problem: word-count doc, retention graph, **crowd % fill**, progress bars, lanes, typewriter quote |
| DfmjvZ4MN6e | 100.6 s | 3 elements of a hook: element list, crowd grid pick, vertical flow, doc with attached callouts, lens, proof |

**Skipped (not reels):** DgHCgn6jkiU, DgEYX_mDmkw, DgBsAkXjvya, Df85gS1Du-F, Df6MmMcDuFz, Df3qrYyDgQz are `/p/`
carousel posts; their only video slide is a 3.7-5.2 s animated cover (glowing wireframe crowd illustration, no speaker,
no panel), kept in their folders, not studied. None of the 21 ids is among the 12 round-1 reels or the 3 hold-outs.
All 21 are by Kallaway (`uploader` in info.json).

## Measured numbers
Source: `measure.py` on the 15 MP4s (every frame, graphics field = top 4-62 % of the frame). Panel/face from the
speaker-panel edge strip, checked against the sheets (DgQ64ofO--7: 0.78 measured vs ~0.80 counted by eye).
Medians over the **13 standard reels** (DgJoQL2BlwV has no speaker; DgQbZrvB9fn's full-width panel defeats the layout
test: its panel share is 0.80 by eye from the sheet, and it is left out of every median). Durations pool all 15.

| | median | range (p25-p75) | min-max |
|---|---|---|---|
| panel share (of the reel) | **0.80** | 0.78-0.82 | 0.74-0.95 |
| hard cuts / min (layout flips + scene cuts) | **14.8** | 12.3-16.7 | 10.5-26.8 |
| scene events / min of panel time | **24.4** | 18.3-27.3 | 14.7-41.1 |
| camera moves / min of panel time | **22.2** (measured) | 17.0-23.6 | 6.2-26.2 |
| camera move duration (n = 344) | **0.52 s** | 0.29-0.96 s | 0.12-3.67 s |
| element settle time (n = 466) | **0.38 s** | 0.10-0.79 s | 0.03-3.00 s |

- **Two sources disagree on cuts**: rea-video's shot list (SHOTLIST.md per reel) gives a median **10.5 cuts/min**
  (6.5-18.1) on the same 13 reels against our 14.8. rea-video counts camera shots (face ↔ panel); our meter also counts
  hard scene swaps inside the panel. Both are kept: ~10.5 layout cuts/min + ~4 in-panel scene cuts/min.
- **Scene event** = a rising edge of change in the graphics field (> 2.5× the last 0.33 s), ≥ 0.3 s apart, not a cut.
  Continuous motion (a counter rolling, an orbit) is one event, so this is a floor; by eye most panels change something
  every 1-2.5 s. DgJoQL2BlwV (graphics only): 41.9/min.
- **Camera moves**: kinds 114 pan, 104 pull-out, 74 push-in, 43 mixed, 9 fast whips. Checked by eye: DgQ64ofO--7 ~6/min
  (measured 6.2, agrees); Df7Qfs2sqa9 ~17/min in its first 60 s (measured 23.2): the meter over-counts by ~25 % on
  diagram reels because a single big element scaling in reads as a push. **Working band: 15-22 camera moves / min of
  panel, ≥ 6 in list/doc-heavy reels.** Most are short (0.3-1 s); slow drifts of 1-3.7 s run under them.
- **Easing (from the 10 bursts, 24 fps)**: every entrance and camera move is ease-out (fast start, long settle).
  **No overshoot or bounce was seen in any burst.** Durations:

| move | frames @24 | seconds | where measured |
|---|---|---|---|
| title word ghost (grey, soft) → white | 3-4 | 0.12-0.17 | DgQ64ofO--7 0:09.03-0:09.60, DfsP1jSsdjn 0:00.0-0:00.4 |
| list rows / chips / cards appear (fade + slight scale) | 2-3 | 0.08-0.12 | DgQ64ofO--7 0:09.03, 0:20.72 |
| stagger between items (on their words) | 3-10 | 0.12-0.42 | DgQ64ofO--7 0:09.44 / 0:09.98 / 0:10.32 (bars); 0:20.72-0:21.47 (cards) |
| list row flies up to the header (rest fades in 7 f) | 10 | 0.42 | DgQ64ofO--7 0:20.13-0:20.55 |
| diagram enters rotated in 3D and settles flat | ~18 | 0.75 | Df7Qfs2sqa9 0:11.35-0:12.10 |
| push-in on a node: fast phase, then slow drift | 10 + ≥29 | 0.42 + ≥1.2 | Df7Qfs2sqa9 0:59.73-1:01.40 |
| whip exit with horizontal motion blur | 6 | 0.25 | DgNgHiDu3cv 0:02.27-0:02.53 |
| slide between clips inside a player card | 5 | 0.21 | DfsP1jSsdjn 0:45.35-0:45.55 |
| new group flies in from depth (small + blurred → sharp) | 9 | 0.37 | DgNgHiDu3cv 0:02.57-0:02.94 |
| grid streaks in (horizontal blur → sharp) | 4 | 0.17 | DfpJ4UOMfkn 0:58.08-0:58.25 |
| bracket connector draws between two rows | 13 | 0.55 | DfmjvZ4MN6e 0:47.05-0:47.60 |
| card push-through (slow scale, then fast to full frame) | 18 + 6 | 0.75 + 0.25 | DgIW1cmMIIe 0:10.40-0:11.40 |
| colour state flip (grey → red) | 1-2 | 0.04-0.08 | DgNgHiDu3cv 0:03.82 |
| counter roll (linear, runs while the scene moves) | 38 | 1.6 (≈260K/s) | DfsP1jSsdjn 0:00.38-0:01.96 |
| % counter with crowd fill: 0→22 %, hold, 22→78 % | 8 / 12 / 15 | 0.35 / 0.5 / 0.65 | DfpJ4UOMfkn 0:58.54-0:59.96 |

- **Timing vs the word**: the caption swap is the word onset proxy. The push-in on "email" starts 1 frame after the
  caption (Df7Qfs2sqa9 0:59.69 → 0:59.73); bar 1 fills on "3 types" (DgQ64ofO--7 0:09.44); the red crowd fill starts on
  "to increase" (DfpJ4UOMfkn 0:59.33); the counter starts on "to grow" (DfsP1jSsdjn 0:00.38). So: on the word, 0-2 frames.
- **Typical elements per panel scene** (by eye, 1 fps sheets): title + 3-6 elements; grids and crowds 9-60 tiles; a
  scene holds 2-6 s and gains an element every 0.5-2 s. Unknown: exact counts (not measured).
- **Colour and glow**: dark scenes use white/grey cards with a soft white outer glow; red is a glow halo behind the hero
  object (docs, phones, neon line art) and the state colour for "problem / old"; green flashes for "result / good";
  light theme (grey grid, black type, red accents) is switched in for one sub-topic in 4 reels. Blue/purple only in
  real screenshots (DgQbZrvB9fn, Df2E7aDsFCZ dots).
- **Secondary motion** (always on, under the main moves): orbits keep turning (DfsP1jSsdjn 0:00-0:01.4), dashed rings
  rotate (Df7Qfs2sqa9 0:59.9-1:01), dashes march along edges (Df7Qfs2sqa9 0:56-0:59), playing clips and live counters
  inside cards (DgIW1cmMIIe 0:10.4-0:12.2), a slow push/tilt of 2-3 % over 2 s on static docs (DfmjvZ4MN6e 0:46.3-0:48.3).

## Catalogue of graphic moves
Times are reel time. "Kit" = can today's `kw-scene` kit do it: yes / partly (which kind, what is missing) / no.
"Reels" = how many of the 15 use it.

| id | name | what happens | where (examples) | reels | kit |
|---|---|---|---|---|---|
| R01 | Title type-on | Title Case, 1-2 lines, word by word, each word grey/soft for 3-4 f then white; one serif-italic word; red bar / underline | DgQ64ofO--7 0:09.0-0:09.6, DfsP1jSsdjn 0:00.0-0:00.4, Df7Qfs2sqa9 0:11.4-0:12.0 | 15 | yes (title) |
| R02 | Numbered chapter list | 01-05 rows with red edge, labels blurred until said, active row highlighted, green/red bar fills | DgQ64ofO--7 0:09-0:15, DgIW1cmMIIe 0:52-0:57, Dfx2dzvuI2V 0:10-0:15, DfpJ4UOMfkn 0:09-0:17, DfmjvZ4MN6e 0:11-0:16, DfsP1jSsdjn 0:35-0:36 | 6 | yes (list) |
| R03 | Row promotes to header | active row flies up (0.42 s) as the rest fades; the next scene builds under it | DgQ64ofO--7 0:20.1-0:20.8, DgIW1cmMIIe 1:05-1:08, DfmjvZ4MN6e 0:19-0:21, Dfx2dzvuI2V 1:09-1:10 | 4 | yes (list active) |
| R04 | Recurring chapter map | the same hub/diagram comes back at every chapter with the next spoke unblurred / lit | DgNgHiDu3cv 0:07-0:11, 0:34-0:36, 1:01-1:02, 1:25-1:28, 1:45-1:47; Df7Qfs2sqa9 0:04, 0:35, 0:55, 1:10, 1:46, 1:51 | 2 (11 returns) | partly (node+line+blur; no saved map state) |
| R05 | Node network that lives | icon nodes in ringed discs, dotted/solid edges; enters rotated in 3D and settles (0.75 s); edges turn to marching dashes flowing to one node; edges flash red neon; "?" in the middle | Df7Qfs2sqa9 0:00-0:01, 0:11.35-0:12.1, 0:12.4-0:15, 0:56-0:59, 1:21-1:23; DfpJ4UOMfkn 0:05-0:08 | 2 | partly (node, line; no 3D settle, marching dashes, neon) |
| R06 | Tree with camera tracking | root → elbow connectors → labelled leaves; camera tracks down/along the branch as each leaf is named | DgFh7ies87v 0:07-0:10, 0:19-0:22, 0:36-0:46, 0:51-0:55; Dfx2dzvuI2V 0:19-0:26, 1:33-1:38; DfsP1jSsdjn 0:16-0:18, 1:21; Df4rQ4IM-S1 0:22-0:33; DfmjvZ4MN6e 0:40-0:44 | 6 | partly (line route elbow + camera; no tree layout) |
| R07 | Timeline axis | horizontal axis with ticks, years, red dots; camera slides year to year; a tree drops from the current year | DgFh7ies87v 0:05-0:07, 0:16-0:18, 0:32-0:37 | 1 | partly (line + text by hand) |
| R08 | Document that builds | script/doc card: lines type in, coloured section markers (Hook/Body/CTA), words highlight red/yellow, side tags attach with dashed leaders, word-count counter | DgQ64ofO--7 0:31-0:57; DfzlY0XMeeN 0:00-0:29; DgIW1cmMIIe 0:03-0:08, 1:27-1:32; DfmjvZ4MN6e 0:45-0:50, 0:56-1:03; DfpJ4UOMfkn 0:19-0:24, 0:45-0:49; DgNgHiDu3cv 0:26-0:33; DgJoQL2BlwV 0:05-0:33 | 7 | partly (doc typed lines; no markers, highlight sweep, tags) |
| R09 | Live counter on a moving thing | red pill / stat counter rolls while its object moves (orbit, rocket, playing reel, profile, word count) | DfsP1jSsdjn 0:00.4-0:03; DgIW1cmMIIe 0:01-0:02, 0:10.4-0:12.2; DgQ64ofO--7 1:12-1:14, 1:17-1:20; DfpJ4UOMfkn 0:19-0:24; DgFh7ies87v 0:02 | 6 | partly (counter; not attached to a moving object) |
| R10 | Crowd fill with a % counter | grid of person icons; a % header counts while icons flip white, then a red fill sweeps; or rings of people turn red → green | DfpJ4UOMfkn 0:58-1:01; Df4rQ4IM-S1 0:40-0:44; DfmjvZ4MN6e 0:21-0:24 | 3 | partly (crowd redAt; no % link, no sweep order) |
| R11 | Meter / gauge / progress | gradient Best-Worst meter grows; speedometer needle swings to red; progress bars trade (85 %→15 % vs 15 %→90 %); donut ring fills green; loading ring | DgQ64ofO--7 0:16-0:19; DgNgHiDu3cv 1:03-1:04, 1:22-1:24; DfpJ4UOMfkn 0:37-0:41, 1:15-1:19, 1:41-1:44; DfsP1jSsdjn 0:34, 0:53-0:55 | 4 | no |
| R12 | Bar chart compare | bars grow from 0, one turns red and shrinks or one turns green; avatars ride the bar tops | Df4rQ4IM-S1 1:02-1:04; DfsP1jSsdjn 2:03-2:06; DfpJ4UOMfkn 1:30-1:31; DgKyckoxQfg 0:08-0:09 | 4 | no |
| R13 | Line chart draws on | glass card, retention / revenue curve draws left to right in red | DgKyckoxQfg 0:05-0:09; Df4rQ4IM-S1 0:34-0:38; DfpJ4UOMfkn 0:33-0:36; DfmjvZ4MN6e 0:03 | 4 | partly (counter card chart) |
| R14 | Phone that does things | phone mockup: profile, feed that scrolls, app UI with taps, playing reel with like/comment counters | DgIW1cmMIIe 0:19-0:24, 0:32-0:35; Df7Qfs2sqa9 0:38-0:43; Df2E7aDsFCZ 0:13-0:16, 0:26-0:29, 0:40-0:43; Dfx2dzvuI2V 0:30-0:42, 0:56-1:05, 1:15-1:20; DfsP1jSsdjn 1:31-1:35; DfmjvZ4MN6e 0:08-0:10 | 8 | partly (phone profile only) |
| R15 | Card push-through | a clip card scales slowly, then pushes until it fills the frame (counters stay pinned), then whips out | DgIW1cmMIIe 0:00-0:02, 0:10.4-0:12.3; DgFh7ies87v 0:23-0:29; DgQ64ofO--7 1:04-1:07 | 3 | partly (card + push; no fill-frame) |
| R16 | Ring / orbit in 3D | thumbnails or avatars on a tilted ring that turns; tags fly in among them | Df2E7aDsFCZ 0:00-0:05; DgKyckoxQfg 0:00-0:02; DgNgHiDu3cv 1:05-1:07; DfsP1jSsdjn 0:00-0:01.4; Df4rQ4IM-S1 0:02; Dfx2dzvuI2V 0:00-0:01; DgQ64ofO--7 0:04-0:06 (curved carousel) | 7 | partly (ring spin, flat) |
| R17 | Grid multiplies + flood | 1 → 2 → 6 cards / 6 → 12 pages as the camera pulls back; then the whole grid floods red or flashes green | DgQ64ofO--7 0:21-0:23; DfpJ4UOMfkn 0:23-0:24; Df2E7aDsFCZ 0:19-0:22, 0:31-0:35; DgKyckoxQfg 0:40-0:42; DfsP1jSsdjn 1:26-1:29; DgNgHiDu3cv 0:03-0:04 | 6 | partly (grid + flash; no multiply/pull-back) |
| R18 | Depth fly-through | the group blurs past camera / whips off; the next group flies in from depth, small and blurred → sharp | DgNgHiDu3cv 0:02.27-0:02.94; DfsP1jSsdjn 0:01.40-0:01.75; DfpJ4UOMfkn 0:58.0-0:58.25 | 3 | no |
| R19 | Whip pan | 0.21-0.25 s with heavy directional blur, also inside a player card | DgNgHiDu3cv 0:02.27; DgIW1cmMIIe 0:12.23; DfsP1jSsdjn 0:45.35; DfpJ4UOMfkn 0:58.0 | 4 | yes (camera whip) |
| R20 | Push-in on a node | 0.42 s fast push on the word, a dashed ring appears and turns, then ≥ 1.2 s slow drift | Df7Qfs2sqa9 0:16-0:17, 0:33-0:34, 0:59.73-1:01.4; DgKyckoxQfg 0:50-0:53 | 2 | partly (camera ease; no two-stage, no ring) |
| R21 | Neon line art | white outline drawing (persona, hawk, cone, triangle) with red glow, filling or pulsing red | Df4rQ4IM-S1 0:19-0:39; DgKyckoxQfg 0:54-1:09; Df7Qfs2sqa9 0:13-0:15 | 3 | no |
| R22 | Funnel / buckets | funnel with a views counter and offers, a loop arrow back to the top; trapezoid buckets filled with chips that turn green; cups | DfsP1jSsdjn 1:45-1:53; DgIW1cmMIIe 1:08-1:23; DgKyckoxQfg 1:03-1:09; Df4rQ4IM-S1 0:10-0:14 | 4 | no |
| R23 | Calendar fill | month / 60-day / week grid; days fill red in a sweep, then recolour by format with a legend; week columns hold thumbnails | Df7Qfs2sqa9 0:22-0:26, 0:45-0:48, 1:03-1:05; Df4rQ4IM-S1 0:00-0:01, 0:14, 0:45-0:55; DfsP1jSsdjn 0:19-0:23 | 3 | no |
| R24 | Versus cards | Old belief / New reveal side by side; Less > More; Action vs Rewards | DgNgHiDu3cv 0:31-0:33, 0:51-0:56; DfpJ4UOMfkn 0:31-0:32, 1:30-1:31; DfmjvZ4MN6e 0:10 | 3 | partly (B3 versus, boxes) |
| R25 | Tag chips light up | blurred chips around a glyph light green one by one / red pills stack | DgIW1cmMIIe 0:13-0:18, 0:44-0:47; DfpJ4UOMfkn 0:53-0:55; Df4rQ4IM-S1 0:54-0:55; Df2E7aDsFCZ 1:03-1:04 | 4 | partly (chip; no sequential glow) |
| R26 | 3D glyph that changes state | rotating wireframe brain turns red/green, fills with a progress %, dissolves | DgIW1cmMIIe 0:13-0:18; DfpJ4UOMfkn 0:05-0:08, 0:37-0:41, 1:02-1:07; DgKyckoxQfg 0:23-0:25; DfsP1jSsdjn 0:23-0:24; DgNgHiDu3cv 0:01 | 5 | partly (flat brain icon) |
| R27 | Real UI in a device frame | screen recording / screenshot of a tool or dashboard with cursor, hovered row highlighted green | DgQbZrvB9fn 0:02-1:22; Df2E7aDsFCZ 0:44-1:12; Df4rQ4IM-S1 1:18-1:24; Dfx2dzvuI2V 0:50-0:54; DgIW1cmMIIe 0:23-0:24 | 5 | partly (card image/video; needs files) |
| R28 | Player card with live clip | YouTube-style player; clips change by sliding inside it; kinetic text in the clip; view counter | DfsP1jSsdjn 0:42-0:51, 0:57-1:03, 2:09-2:15; Df7Qfs2sqa9 1:29-1:32 | 2 | partly (card video) |
| R29 | Annotation | serif-italic notes beside a clip, red hand-drawn curly arrow, bracket, dashed leader to a tag | DgFh7ies87v 0:27-0:29; Dfx2dzvuI2V 0:08-0:09; DfmjvZ4MN6e 0:47-0:48, 1:01-1:03; DgIW1cmMIIe 1:29-1:32 | 4 | partly (text, line; no hand-drawn arrow/bracket) |
| R30 | Light-theme interlude | one sub-topic switches to grey grid / black type / red accents, then back | DgQ64ofO--7 1:00-1:07; DgNgHiDu3cv 1:29-1:33, 1:50-1:57; Df7Qfs2sqa9 0:20-0:26; DfsP1jSsdjn 0:30-0:31, 0:42-0:47, 1:40-1:44 | 4 | yes (theme light) |
| R31 | Pill state change with glow | grey pill → red with a radial glow burst; "Best Formats" tags | DfpJ4UOMfkn 1:52-1:54; Df2E7aDsFCZ 0:01-0:05; DfmjvZ4MN6e 1:24-1:26; DgFh7ies87v 0:20 | 4 | partly (pill + pulse) |
| R32 | Lanes / guardrails | markers race up vertical lanes (speed compare); a ball between rails, one rail flashes red | Df7Qfs2sqa9 1:36-1:40; DfpJ4UOMfkn 1:48-1:51 | 2 | no |
| R33 | Kinetic big type | "STEP 1" glowing, stacked "THIS WILL NOT WORK" wipe, numbered tiles 1 / 2 | Df4rQ4IM-S1 0:10-0:12; Df7Qfs2sqa9 1:34-1:35; DgKyckoxQfg 0:13-0:16, 0:50-0:51 | 3 | partly (text) |
| R34 | Typewriter quote | quote box types with a cursor | DfpJ4UOMfkn 1:36-1:40 | 1 | partly (doc) |
| R35 | Platform logos | Instagram / Facebook / TikTok / LinkedIn / X badges pop, or link to a central glyph | Df7Qfs2sqa9 0:20-0:21; DfpJ4UOMfkn 0:05-0:08; DfsP1jSsdjn 0:16-0:18 | 3 | partly (icons; no brand logos) |
| R36 | Equation | A + B = result card, result flashes green | Dfx2dzvuI2V 0:27-0:29; DfpJ4UOMfkn 1:05-1:07 | 2 | partly |
| R37 | Profile cards drop in | creator profile rows stack one per name | DfsP1jSsdjn 0:07-0:10; DfmjvZ4MN6e 1:15-1:17; DgQ64ofO--7 0:21-0:26 | 3 | partly (card) |
| R38 | Particle / dot fields | dots converge into a circle; orbit rings of green/red dots (leads vs sales); target rings with red echo dots | Df2E7aDsFCZ 0:17-0:18; Df4rQ4IM-S1 0:08-0:09; DfsP1jSsdjn 0:13-0:15; DfmjvZ4MN6e 1:27 | 4 | no |
| R39 | Lens / spotlight | red magnifier circle over part of a card | DfmjvZ4MN6e 1:14; DgNgHiDu3cv 1:38 | 2 | no |
| R40 | CTA doc grid | `Comment "Keyword"` title, pages drop into a grid, one page highlighted | every standard reel, last 5-10 s | 14 | yes (cta) |
| R41 | 3D tokens over video | numbered hexagons float over a clip | DfsP1jSsdjn 1:02-1:03 | 1 | no |
| R42 | Decision tree | Question → options → sub-options branch out; one path turns red | DfpJ4UOMfkn 1:20-1:26 | 1 | partly |
| R43 | Cycle loop | items on a loop with arrows | Df4rQ4IM-S1 0:56-0:57 | 1 | no |

## Build first for K8 (ranked)
Ranked by reels × how much it moves the eye × fit for Remora's email topics. Each = one parameterised scene recipe.
1. **R08 Document that builds** (7 reels) → an email draft: subject, preheader, hero, body, CTA rows with section markers, highlight sweep, attached tags.
2. **R14 Phone that does things** (8) → inbox on a phone: emails drop in, one opens, open/click counters tick.
3. **R06 Tree with camera tracking** (6) → a Klaviyo-style flow: trigger → delays → splits → emails, camera follows the path.
4. **R09 Live counter on a moving thing** (6) → revenue / list-size counter riding a rising object.
5. **R16 Ring / orbit in 3D** (7) → ring of email designs or subscriber avatars.
6. **R17 Grid multiplies + flood** (6) → one email → a campaign calendar's worth; flood red (unsent) / green (sent).
7. **R22 Funnel / buckets** (4) → pop-up → list → flow → revenue, with a loop arrow back.
8. **R11 Meter / gauge / progress** (4) → open rate gauge, deliverability meter, "time spent vs results" bars.
9. **R12 Bar chart compare** (4) → A/B results, one bar turns green.
10. **R05 Node network that lives** (2, highest-impact single move; email is literally a node in Df7Qfs2sqa9) → owned-channel stack with flow dashes into the inbox node and the push-in.
11. **R13 Line chart draws on** (4) → revenue / retention curve.
12. **R10 Crowd fill with a % counter** (3) → "% of your list that …".
13. **R23 Calendar fill** (3) → send calendar coloured by campaign type.
14. **R24 Versus cards** (3) → A vs B email, old way vs new way.
15. **R02 + R03 chapter list with promotion** (6 / 4) → keep, but as a recipe with bar fills (not the auto chip list).
16. **R04 Recurring chapter map** (2 reels, 11 returns) → the reel's skeleton diagram returns at every chapter.
17. **R27 Real UI in a device frame** (5) → Klaviyo dashboard screenshot with a highlighted row (needs the job's files).
18. **R31 Pill state change with glow** (4) → coupon stamp / "WELCOME10" pill turning red.
19. **R29 Annotation** (4) → hand-drawn arrow and serif note on an email.
20. **R15 Card push-through** (3) → push into an email card until it fills the frame.

## Missing effects for K9 (with the frames that show them)
- **Depth fly-through + motion blur on entrances** (R18): `motion-v2-frames/R18-DgNgHiDu3cv-2.70.jpg`, `R19-DgNgHiDu3cv-2.40.jpg`.
- **3D perspective**: diagram rotate-in (`R05-Df7Qfs2sqa9-11.40.jpg`), tilted rings (`R16-Df2E7aDsFCZ-1.50.jpg`), slow doc tilt (DfmjvZ4MN6e 0:47-0:48).
- **Secondary motion**: marching dashes (`R05-Df7Qfs2sqa9-58.00.jpg`), rotating dashed ring + slow drift after a push (`R20-Df7Qfs2sqa9-59.90.jpg`), orbits that never stop (`R09-DfsP1jSsdjn-1.70.jpg`), live counters inside cards (`R15-DgIW1cmMIIe-11.40.jpg`).
- **Neon line art with glow** (R21): `R21-Df4rQ4IM-S1-24.00.jpg`.
- **Particles / dot fields** (R38): `R38-Df4rQ4IM-S1-8.00.jpg`.
- **Meters, gauges, bar charts** (R11, R12): `R11-DgNgHiDu3cv-64.00.jpg`, `R12-DfsP1jSsdjn-126.00.jpg`.
- **Funnel and calendar shapes** (R22, R23): `R22-DfsP1jSsdjn-107.00.jpg`, `R23-Df7Qfs2sqa9-46.00.jpg`.
- **Crowd fill linked to a % counter** (R10): `R10-DfpJ4UOMfkn-59.70.jpg`.
- **Lens / spotlight** (R39) and **hand-drawn arrows / brackets** (R29): `R29-DfmjvZ4MN6e-62.00.jpg`.
- Other key frames: `R06-DgFh7ies87v-20.00.jpg` (tree), `R07-DgFh7ies87v-6.00.jpg` (timeline), `R08-DfzlY0XMeeN-16.00.jpg` (doc), `R14-DgIW1cmMIIe-20.00.jpg` (phone), `R26-DfpJ4UOMfkn-40.00.jpg` (3D brain + progress), `R27-Df2E7aDsFCZ-55.00.jpg` (real UI).
- Not seen in round 2 (from round 1's list, still unverified): a shine sweep across rows. Unknown whether he still uses it.

## What this changes for the plan
- K11's band "25-35 scene events / min" is a little high for this meter: the 13 standard reels measure 24.4 median
  (p25-p75 18.3-27.3). Suggest FAIL under 18, target 22-30, and camera moves 15-22 / min of panel (≥ 6 on doc reels).
- Ease-out everywhere, no overshoot: K8 recipes should not use back/elastic eases.
- Entrances are fast (2-4 frames) and the time goes into the camera and secondary motion, not into slow fades.
