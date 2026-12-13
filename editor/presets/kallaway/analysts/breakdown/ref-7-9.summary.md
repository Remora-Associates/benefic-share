# Kallaway ref-7, ref-8, ref-9: frame-by-frame summary

Sources: 4 fps timestamped contact sheets of all three reels, 20 fps bursts at the hard moments, word-timed
transcripts. Detail per reel in `ref-7.json`, `ref-8.json`, `ref-9.json`.

## Constant across all three
- **Two layouts only.** Panel (graphics field on top, speaker panel bottom) is the base layer: 62-76% of the runtime.
  Fullface is a 1-7.5 s cutaway, 6-13 per reel. No B-roll, no screen recordings full-frame, no fullgraphic shots.
- **Panel geometry is fixed:** x 0.066-0.934, top edge y~0.735, bleeds off the bottom, top corners ~28 px radius.
  The cap/head is always above the top edge; raised hands/arms break out up to ~0.12 H. The matte is a rough
  rotoscope (stepped edge on the arm at ref-7 66.5 s), no feather or glow.
- **Fullface gets the argument, panel gets the mechanism.** Fullface = credential ("I've built three seven-figure
  businesses"), caveat ("PDFs aren't really working"), consequence ("you're cooked"), "this means..." lines.
  Naming an item, a list, a number, an example = panel. Cuts always land on a sentence start.
- **Opens on the panel at frame 0** with the title typing; first fullface at 1.25 / 17.9 / 3.4 s.
- **Title = 2 lines, top-centred, types in word by word** (each word fades up from ~30-40% in ~80 ms, about one word
  per 0.1-0.25 s, usually slightly ahead of speech). One emphasis device per title: a red bar under one line or
  phrase, and/or one serif-italic word. The red bar wipes L->R (often it starts as a small red square).
- **New section = new title** on the cut that starts it. Titles are paraphrases, editor-invented concept names
  ("The Borrowed Authority Trap"), imperatives ("Stop Being More Of The Same"), or quotes of a line spoken
  seconds LATER or in the PREVIOUS fullface.
- **List reels use the hook title as a chapter card**: it comes back and is re-typed at every "Number N" (ref-8 at
  14.9/39.2/53.8, ref-9 at 8.9/32.8/76.8, recap 112.7). The current list row resolves from a blurred placeholder
  with a shine sweep on (or 0.2 s before) the spoken label, then **slides up into the header slot** while the title
  fades (shared-element promotion: ref-7 20.25, ref-9 13.5/35.6/81.0).
- **Graphics build on the noun**, 0-0.25 s before it: one element per spoken term, every 0.5-1.5 s. Vocabulary:
  dark glass cards with white glow, outlined pills, dotted/curved connectors that draw on, real screenshots
  (IG/YouTube profiles, SaaS pages, Claude app), his own reels playing inside frames, document mockups with
  typewriter text, rolling counters with drawing line charts, rings of person icons, red pulse rings.
- **Captions:** 1-2 words (3 for a named term), white bold tight grotesk, as spoken with punctuation, hard swaps
  (no pop/scale), never hidden. Panel y~0.665-0.68 (just above the panel, the cap overlaps it); fullface y~0.64
  (mid-chest). Coined terms sometimes in serif italic ("Borrowed Authority.", "AI context upgrade").
- **Transitions:** hard cuts between layouts; inside the field: fades, fly-out + scale-to-centre focus, shared-element
  promotion, regroup of earlier elements for the recap, and (ref-9) camera moves across a large canvas (pull-back
  to a grid at 29.0, pan along a dotted line at 69.3, push-in at 48.5). No whips, no zoom-through.
- **CTA:** "Comment "<keyword>" To Get The Doc", keyword serif italic in curly quotes, doc pages dropping into a
  glass card (ref-7/8) or a video clip in a red-glow frame (ref-9).

## What varies
| | ref-7 | ref-8 | ref-9 |
|---|---|---|---|
| Structure | 3 types defined + example script | listicle of 4 | 3 reasons + recap |
| Fullface share | 24% | 31% | 38% |
| Field | black + 2 LIGHT off-white segments (0-1.25, 60-68) | black | pure black |
| Red | #BB0001 | #99122B crimson | #B90001 |
| Red bar on | line 2 of hook only | line 1 of hook/CTA | inline highlight / line 2 |
| Running header | promoted list rows | tiny "Lead Magnet 0N" label | promoted rows / pills |
| Signature move | typewriter script doc 26 s | red pulse rings, floating glass cards | scanners, counters, camera moves |
| Speaker | black tee | black tee | black hoodie |

- On the light canvas, titles and captions flip to black (ref-7). It is used for the hook and one "villain" beat.
- Fullface shots get occasional jump-zoom reframes (ref-7 3.0, ref-8 32.2); not on every cut.

## The two study flags, explained
- **ref-7 satRatio 0.21 is content, not grade.** satRatio = mean saturation / mean luma. The two light-canvas
  segments (luma ~142, near-zero saturation) alone pull it from 0.278 to 0.212, and the 26 s greyscale "Video
  Script" graphic (field satRatio 0.026) pulls the rest. Fullface footage measures 0.43-0.44, the same grade as
  ref-8/9 (0.46-0.48). Don't use whole-reel satRatio as a grade target; measure fullface frames only.
- **ref-9 captions at 0.50 is a detector artifact.** The band detector keeps the highest-scoring non-static white
  text per frame. In ref-9, 122 of 238 frames pick title/list/pill text at 0.10-0.50 (re-typed titles and
  re-revealed lists are not filtered as static) and 116 pick the caption at 0.60-0.70; the median of that bimodal
  set falls in the gap (0.495). The real caption is at 0.68 (panel) / 0.64 (fullface) every time. Fix: limit the
  search to y > 0.55, follow the previous frame's band, or report the mode.

## Hard to rebuild
- The breakout matte: per-frame person segmentation of the landscape footage so the head/hands go over the panel
  edge (rough edges are acceptable, as in the source).
- The volume and specificity of bespoke graphics: ~10-20 diagram states per reel, each tied to a word, with real
  screenshots and his own reels. Needs a library of reusable parts (glass card, pill, connector, counter, ring,
  scanner, doc mockup, list-with-promotion) driven from word times.
- Camera moves across one big canvas (pull-back, pan) need the field built as one scene, not a series of slides.
