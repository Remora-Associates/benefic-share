# Tristan Jones style: build plan (2026-12-04)

The user's ask: download his reels, analyse them frame by frame and create a new style, like Kallaway, that Benefic and
Blender can replicate. The user chose (2026-12-04): **layout A (line-art split) is the style; B (design split) and C
(selfie + title box) are secondary layouts; montages / vlog / one-offs are studied only.**

Evidence: `analysts/breakdown/ref-*.json` (18 reels frame by frame) + `ref-1-3`, `ref-4-6`, `ref-7-9`, `ref-10-12`,
`ref-13-15`, `ref-16-18` summaries; key numbers re-measured on full-res frames (design.json `_measured`). Reels map:
`reference/REFS.md`. Held out for testing: `reference/holdout/` (one per layout, never studied).

## The style in one paragraph
One fixed split: the speaker's footage in y 0-768 at full width (never zoomed, 1-4 jump cuts, each on a graphic change),
flat #080808 below. A square black ~80 % title box (bottom at y 735) for the first sentence only; one caption line of
2-5 words at y 0.455, white Inter-class 600 ~60 px, no stroke or box, hard swaps. In the field below, white 3.5 px
hand-drawn line art draws itself stroke by stroke (ease-out, 25 fps) for every noun and number he says, about 0.1 s before
the word; green #00B951 = the good outcome, a red X = the bad option; a scene per sentence that changes state while he
talks and fades out at the break; real screenshots slide in from the right on jump cuts, circled green. No music, no
SFX, no CTA, no zooms.

## Milestones (T1 done; T2+ wait for the user's go: CLAUDE.md hard rule 10)
- **T1 preset files** ✅ 2026-12-04: design.json (tokens, Inter, captions plain-3-5 at y 0.455, split + titleBox geometry),
  beatmap.json (scene / element density, landing lead), sound.json (no SFX, no music), STYLE.md "In words",
  `BLENDER\storyboards\tristanjones-lineart\style.md` (the Blender spec).
- **T2 engine: the split frame** (builder): `presenter: { "variant": "split" }` (or a style default): the 9:16 frame = the
  speaker's wide shot cropped ~1.41:1 into y 0-768 (head top at 4-6 %, `conform/wide.mp4` from K2 reused), flat paper below,
  hard seam; title box (square, rgba(0,0,0,0.8), bottom 735, grows up, off at the first sentence break or jump cut);
  captions at y 0.455. Preview + export parity, Studio live view. Reuses K2's wide plate; no matte needed.
- **T3 line-art kit** (builder): `presets/tristanjones/templates/tj-scene.js`: strokes as SVG paths with a static wobble,
  sequential ease-out draw-on (stroke-dashoffset, stepped to 25 fps), states (inactive grey / green / red X), pop, the 11
  types in STYLE.md (person population with recolour + walk, devices, pills, tags + coins, calendar, typed text, screenshot
  slide-in + green ellipse), scene fade-out; auto layout from a beat's items when no scene is written; a pure function of t.
- **T4 planner** (main session): skill section + STYLE.md rules: script → title (series + tip name) → one scene per sentence
  → one element per noun / number on its word → green good beat / red X bad → at least one proof screenshot on a jump cut
  → no CTA.
- **T5 secondary layouts**: B (design half from a screen recording or a board canvas, seam label / caption bar, phone-mockup
  momentum scroll, music under a silent build); C (phone-app title box with joined rounded line boxes + outlined subtitle,
  single-frame proof cards in the headroom, cut-out speaker with overlays behind the head, checklist chips).
- **T6 Blender**: the GP rig + pictogram library from the Blender spec, one storyboarded test scene (animatic +
  filmstrip), then templates Benefic can call for a beat (transparent 1080x710 at 25 fps).
- **T7 proof**: a COPY of a real job cut in the style; `benefic style tristanjones --compare`; side by side with the 3
  held-out reels; the user's review.

## Open questions (for the user)
- Brand: his look (black / white / green) or the Remora kit like Kallaway (green → a Remora accent)?
- The auto-written standing rules "about 11 words per caption, words appear as spoken" and "a music bed" are wrong for
  layout A (2-5 words, hard swap; no music). Change them? (Standing rules change only on the user's word.)
- Graphics in Benefic (HTML, fast, every reel) vs Blender (richer, slower)? Suggested: Benefic for every reel, Blender for
  hero scenes / reusable icon templates.
