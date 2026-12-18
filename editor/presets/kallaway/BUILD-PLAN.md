# Kallaway style: build plan (2026-12-03, the user's go: "reverse engineer everything … replicate it … adapt to any recording or script")

Evidence: `analysts/breakdown/ref-*.json` + `*.summary.md` (12 reels, frame by frame), `analysts/*.answer.json` (type, captions, colour, audio).
Held-out reels for testing: `reference/holdout/` (3, never studied; moved out of .cache 2026-12-03 so a cleanup cannot remove them). The Downloads originals are not used by anything.

## The style in one paragraph
Two layouts, hard cuts between them on sentence starts. **Panel** (~70 %): black ground with a faint dot grid; the top ~70 % is
one graphics "canvas" (title + word-timed diagram parts, a camera that pans / pushes / pulls back); the speaker's WIDE shot in a
panel x 70-1010, top y 1408, top corners r≈36, running off the bottom; the speaker is matted so cap/head and raised hands break
out above the panel edge. **Full face** (~30 %): the same camera punched in to 9:16 (from the 4K original), slow push 1.0→1.15,
no title, no graphics; used for commentary, re-hooks, naming the payoff, CTA. Captions: 1-3 words, Inter ExtraBold ~52 px white,
hard swaps, baseline y≈1305 in both layouts, never hidden; a named concept = the whole phrase in Instrument Serif Italic
(1.5x on full face). Titles: Title-Case paraphrase per section, top y≈130, 2 lines, Inter ExtraBold ~56 px −0.035 em, one
emphasis per title: red bar #BC0000 behind a line / thin red underline / serif-italic phrase; types on word by word with a
red cursor while the bar wipes L→R (~0.5 s). Red = problem/attention, green = proof/result. No music; deep whooshes that END
on cuts, risers into full face / CTA, 8-12 a minute; voice heavily compressed, -14 LUFS.

## Milestones
- **K1 preset files** (main session): design.json tokens + captions, beatmap.json ceilings, sound.json, moves.json,
  STYLE.md "In words" + standing rules, notReproduced. Theme switch dark (default) / light (ref-12, ref-7 segments).
- **K2 engine: wide plate + Kallaway panel** (builder A): `presenter: { "variant": "kallaway" }` → panel geometry above;
  the footage in the panel comes from a wide (un-reframed) render of the same timeline (preview from the wide proxy, export from
  the originals) with its own matte; full-face beats = the normal 9:16 reframe with a slow push. Studio live view + export parity.
- **K3 graphics kit** (builder B): `presets/kallaway/templates/kw-*.js`: `kw-scene` (one canvas per panel beat: dot-grid
  ground, title, elements, camera keyframes, all a pure function of t) + the element kit (box/label typing, node+icon,
  dotted connector draw-on, chip list with blur→sharp reveal and fly-to-header, counter pill, pulse ring, phone mockup,
  card grid / ring, doc card, CTA card, image/clip card). Auto layout from the beat's items when no scene is written.
- **K4 planner** (main session): skill section + STYLE.md rules: script → sections → titles (paraphrase), layout per
  sentence (full face for commentary / pivots / re-hooks / payoff / CTA, 25-35 %), one element per named noun, numbers →
  counters, lists → chip list, the hook = panel with the topic graphic already moving, CTA pattern.
- **K5 sound**: whooshes placed to END on a cut / section change, risers into full face and CTA, no music bed; voice compression.
- **K6 proof**: a COPY of a real job (never the original) cut in the style; `benefic style kallaway --compare`; side by side with
  the held-out reels; the user's review.

## Round 2: "proper motion graphics" (Matthew, 2026-12-13, after the coupons reel)
Feedback: the panels read as plain text and simple lists, not captivating motion graphics. Cause, honestly: the first real edit
(book-zero-saving-coupons) used the kit's AUTO layout (chip lists) on 5 of 6 panels instead of written scenes; and the kit itself
still misses the reels' richest moves (see "Not yet like the reels" in STYLE.md).
- **K7 more references + motion study** (needs Matthew): 10-15 more Kallaway reels, graphics-heavy ones (diagrams, numbers,
  comparisons, processes, lists). Each through `benefic breakdown` (M44) + the style analysts + reverse-engineer-anything:
  per-shot element entrances, easing curves (measured overshoot/duration), camera moves per minute, scene events per minute,
  colour/glow use. Output: `analysts/motion-v2.md` with numbers, and a catalogue of every distinct graphic move with the frame range.
- **K8 scene recipes**: 15-20 named scene recipes built from K7 (e.g. myth-vs-truth versus, story chain with a camera whip,
  number reveal with counter + chart, list that promotes rows to the header, process/flow with connectors, before/after split,
  "zero" stamp, ring/crowd turning red, phone/inbox mockup). Each = a parameterised scene generator + a sample render.
  The planner picks a recipe per panel from the beat (never auto layout in this style). ✅ 2026-12-17: 21 recipes in `recipes/index.mjs`, expanded by `engine/lib/kwscenes.mjs`; samples `.cache/tmp/kw8/samples/`. **Fix round 2026-12-17 (Matthew's look at the overview):** story-chain sat off the left edge (beats one screen apart in x) → zigzag down the canvas, vertical whips at 1.12x, pull-back to 1.0x; funnel drew ~70 px left of centre (the loop arrow's room sat on one side of its box) → symmetric box, 640 wide, zoom ≤ 1.2; revenue-chart settled at x 640 (left edge cut) → settles centred at 1.0x; chapter-list's promoted row flew up under the title mask (no title) → the mask slides off as the row arrives, the old title fades 0.2 s later; popup site was full bleed at 1.25x → 700 px site, push 1.1x (reference UI cards, K7 R27, keep a margin). Also off the frame edge: bar-compare (push to the winner), flow-tree (branch followed), ring-3d (1.12x end push), node-network (1.45x hub push threw the other nodes out, seen on K12). The test now checks EVERY sample frame in pixels: settled frames inside the frame (the five above: inside the M16 band x 60-930), a title in every frame after 1 s; 181/181. Still past x 930 (WARN, not fixed): doc-build, flow-tree, ring-3d, grid-flood, meters-gauge, bar-compare, versus, before-after, crowd-percent, calendar-fill, coupon-stamp, picked.
- **K9 missing motion**: ghost letters before type-on, shine sweep on rows/cards, implode / depth-swap camera, motion blur on fast
  entrances, secondary motion (drift, grid parallax), 3D ring of real thumbnails; measured against K7 numbers. ✅ 2026-12-17: in `templates/kw-scene.js` (real thumbnails still need job files).
- **K10 Remora email kit**: graphic elements for our subject matter: inbox list, email card, pop-up with a ticking discount,
  coupon with a stamp, Klaviyo-style flow diagram, A/B split cards, revenue counter with chart; Remora tokens. ✅ 2026-12-17: fnode, email, inbox, phone screen, popup, site, coupon + stamp, abtest; revenue = recipe revenue-chart.
- **K11 motion QA**: kallaway audit rules: scene events/min in the measured band (25-35), ≥1 camera move per panel over 4 s,
  no auto-layout panel, element count per panel, no two panels with the same recipe in a row. FAIL below the band. ✅ 2026-12-17: audit.json `scenes`, run by `benefic audit` + `benefic qa`. Band superseded by K7: FAIL < 18, target 22-30 scene events/min of panel (the 25-35 above was the first guess).
- **K12 proof**: re-edit book-zero-saving-coupons (a copy) with K8-K11; side by side with 2 reference reels; Matthew's verdict;
  then style status draft → approved. ⏸ 2026-12-17: copy `projects/coupons-k12` re-planned in kallaway (7 recipe panels / 7 faces: coupon-stamp, story-chain, versus, node-network, before-after, chapter-list, calendar-fill), graphics PASS; stopped at kallaway's M69 batch gate (stills; the moving render waits for Matthew's "looks right" in the Studio Line plan page `#/plan/coupons-k12`, then `benefic edit coupons-k12 --go` renders and stops at the review gate). Side by side with 2 held-out reels (stills): `projects/coupons-k12/review/k12-side-by-side.jpg`. Not exported, original job untouched.
