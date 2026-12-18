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
