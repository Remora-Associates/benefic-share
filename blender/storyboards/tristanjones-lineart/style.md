# Tristan Jones line-art ("the lower-field doodles")

Spec for rebuilding Tristan Jones's (@tristanjonesemail) layout-A graphics in Blender: the white hand-drawn line art that
draws itself in the black field under the speaker. Written 2026-12-04 from 5 reels broken down frame by frame. Evidence:
`OS SYSTEM\EDITOR\Benefic\presets\tristanjones\analysts\breakdown\ref-1..5.json` (exact frame ranges per graphic in each
`blender_notes`) + `ref-1-3.summary.md`, `ref-4-6.summary.md`. The Benefic style: `presets\tristanjones\STYLE.md`.

**Draw new doodles in this style; never trace his artwork out of the reels.** Same pipeline as `../doodle-style/style.md`
(Grease Pencil v3 strokes from code), with the differences listed at the bottom. Storyboard gate applies: beats + preview
stills approved before any full render.

## Frame and output
- Benefic composites the speaker (y 0-768), the title box and the captions. **Blender renders only the graphics field.**
- Render: **1080 x 710 px** (the field y 940-1650 of a 1080x1920 frame), transparent (ProRes 4444 / PNG sequence), so Benefic
  can drop it on #080808. A 1080x1920 preview on #080808 for storyboards.
- **Content-safe area inside the field (fix 2026-12-13, Matthew's yes).** The field's lowest 210 px (frame y 1440-1650) sit
  under the apps' bottom bar (caption, buttons). Every stroke, label, pictogram and prop **at rest** stays inside the 9:16
  safe box x 60-930 / y 220-1440 (Benefic M42 SAFE_ZONES union), which in field pixels (1080x710) is
  **x 60-930, y 0-500**. Keep the render size (1080x710 at field y 940) so Benefic's `presets/tristanjones/design.json`
  `graphics: {top: 940, bottom: 1650}` needs no change; just leave field y 500-710 empty.
  - Layout parameters: `safe_rect_px = [60, 0, 930, 500]` (field px, x0 y0 x1 y1); ground line at field y ≤ 470;
    pictogram grids, offer boxes and big glyphs scale to fit 870 x 500 (centre x 495, not 540: the right edge is 930).
  - Motion may cross the edges only in transit: the scene-swap slide (±1080 px), envelopes flying off, coins falling
    out of a wallet. Anything that **stops** must stop inside the rect; falling coins fade out by field y 500.
  - The 1080x1920 storyboard preview draws the safe box as a thin grey outline so stills are checked against it.
- **What the first test render must confirm (not run yet: storyboard gate):** composited at field y 940 in a 1080x1920
  frame with Benefic's safe-zone overlay, (1) no resting pixel below frame y 1440 or right of x 930, (2) the ground
  line and labels are readable above the caption band, (3) nothing important is cropped at the left 60 px, (4) the
  composition still reads as Tristan's "lower field" with the bottom ~30 % of the field empty (if it looks top-heavy,
  the fallback is moving the field up in Benefic's design.json, which needs Matthew's yes).
- **Animate at 25 fps** (his edits step every 2-3 frames in a 60 fps file); deliver at 25 and let Benefic conform.
- Orthographic camera, flat-on. **No perspective, no 3D tilt, no camera moves, no glow, no motion blur, no grain.**

## Look
| Token | Value | Use |
|---|---|---|
| Line | **#FFFFFF, 3.5 px** at 1080 wide | every outline, text strokes |
| Detail | #505252, 2 px | inner detail, secondary strokes |
| Inactive | #484848-#525252, same width as its line | suppressed / disengaged / dimmed things |
| Ground | #595959, ~4 px, soft | the floor line under a scene |
| Label | ~#6E6E6E, small semibold sans (Inter 600) | micro labels ("Suppressed", "Cart abandon") |
| Green | **#00B951** (lines/ticks #00A050, filled pills #00B852 with near-black text) | the ONLY accent: good / converted / winner |
| Red | #CC3742 (heavier X up to #E04745), 4-5 px | ONLY the two strokes of an X over the bad option |

- Hand-drawn feel: **a static wobble** (Noise modifier ~0.5-1 px, NOT animated: his lines do not boil), slightly imperfect
  corners, ends that overshoot a little (an ellipse that doesn't quite close, a cap brim).
- Flat 2D pictograms: people = circle head + square torso + two leg blocks; devices = rounded rect (phone r ≈ 25 px) with an
  inner screen, 2 grey "text" lines, a field rect and a pill button; email window = top bar with 3 dots + grey lines.
- No fills except green states and the red X; interiors stay transparent/black.

## Motion
- **Draw-on, sequential, ease-out** (fast start, slow tail). Build modifier: Sequential + Grow, with an ease-out curve on
  the factor. At 25 fps: short stroke 2-4 f, an outline 5-8 f (phone ~9 f, ring ~6 f, calendar ~8 f), a whole scene 12-25 f.
  Order: ground line (L→R) → big outlines one by one → inner details → labels (fade grey → white over ~4 f).
- **Land on the word:** start 2-3 f (max 6 f) before the word; the fill / X / green state completes on the word.
- **States:** material colour keyed white → #484848 (inactive) or → #00B951 (converted) in 1-3 f, constant interpolation.
  Groups recolour left to right, ~2-3 f per figure, or in random order over ~20 f.
- **Pop (pills, tags, hearts):** scale 0.4 → 1.08 → 1.0 over ~4 f.
- **Populations:** one pictogram instanced (Array / Geometry Nodes): appear staggered 1-2 f per icon row by row; walk = a
  2-pose leg swap every 3 f + x translation; swept off by a broom prop.
- **Props:** envelopes fly on short arcs (~8-12 f, ease-in-out) or drop in; a cursor moves then clicks (button brightens);
  £ coins fall with gravity out of a wallet / ad card; a price tag travels into a phone (~15 f) and becomes text.
- **Red X:** stroke 1 then stroke 2, ~2-3 f each, on the negative word; the struck thing dims to inactive grey.
- **Typed text:** characters revealed one per word-time with a green bar cursor.
- **Screenshot (proof):** an image plane (no border, no shadow, square or ~8 px corners, 0.68-0.87 of the width) slides in
  from x = +1080 px to rest in 3-4 f (ease-out) while the outgoing doodle collection slides −1080 px in the same frames;
  then a green hand-drawn ellipse (one loose overshooting stroke, ~3 f) or underline draws on.
- **Scene swap:** the outgoing collection's opacity 1 → 0 over ~5 f; the next scene starts drawing on the next frame.

## Scene recipes (the vocabulary)
1. Doodle metaphor scene (postman + door, house + card, shopfront, stick figure + wallet).
2. Device / UI wireframe (phone pop-up, sign-up card, email window, compose box, ad card).
3. Green state change / status pill ("Sale", "Live", "Unsuppressed", "Sign up").
4. Red X strike-out.
5. Person-icon population (fan tree from an envelope, 8x3 / 10x10 grid, queue, crowd).
6. Price tag ("%", "£", "35% off") and falling £ coins.
7. Arrow → green "=" connector.
8. Outline icon badge (% ring) and labelled offer boxes (5% off vs 10% off, A / B) with a tiny grey "vs".
9. Calendar / month strip J…D / checkbox grid that ticks off.
10. Proof screenshot + green ellipse.
11. Big glyph (bold "£" ~218 px, fades grey → white).

## Differences from `../doodle-style` (the finance-doodles house style)
| | doodle-style | tristanjones-lineart |
|---|---|---|
| Line | #F2F2F2, 4-6 px, pressure, hatching | **#FFFFFF, 3.5 px, even width, no hatching** |
| View | slight 3/4 with depth | **flat 2D pictograms** |
| Boil | yes (redraw every 2-3 f) | **no** (static wobble) |
| In | fragments snap together, 6-8 f | **sequential stroke draw-on, ease-out** |
| Out | breaks into dashes | **fades out ~5 f** (or slides out for a screenshot) |
| Colour | single colour | **green #00B951 states + red X only** |
| Background | grain, vignette | **flat #080808 (transparent render)** |
| Composition | one object centred | **a scene that keeps changing while he talks** |

## Build order (when the user gives the go)
1. A GP style rig: materials (line / detail / inactive / ground / green / red), Noise + Build modifiers, a helper that turns
   a 2D polyline list into strokes, the 25 fps transparent 1080x710 output.
2. A pictogram library: person, envelope, phone, email window, shopfront, house, tag, coin, calendar, broom, cursor.
3. One test scene from a real script line, storyboarded (animatic + every-3rd-frame filmstrip) before any full render.
