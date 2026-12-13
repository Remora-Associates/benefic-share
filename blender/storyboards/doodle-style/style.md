# Doodle style ("white ink on black")

House style for single-object doodle animations. When the user says a noun ("TV", "laptop", "rocket"),
make **that object as a doodle in this style**. Reference: `refs/finance-doodles-reference.mp4` (a commercial
stock pack preview, "Finance Doodles Pack", 53.8 s, 1920x1080, 30 fps) plus stills in `refs/`.

**Do not lift the icons out of the reference video.** It is someone else's paid product. Draw new doodles in the
same style. (If the user wants those exact icons, they need to buy the pack.)

## Look
- **Line:** white (#F2F2F2, not pure white), hand-inked marker/brush pen. Weight ~4-6 px at 1080p for outlines,
  ~2-3 px for inner detail. Pressure varies along a stroke; ends taper a little; corners slightly overshoot.
- **Drawing:** simple, readable object; slight 3/4 view so it has depth (coin rim, side of the cash stack, side of the
  safe). Thickness shown with **short parallel hatch lines** on the side faces (coin edge, stack of bills, coin stack).
  Some outlines doubled/re-traced (sketchy double line). Small details as symbols: $, €, %, keypad grid, "BANK".
  Optional accents: little 4-point sparkles (gold bars), a coin dropping into a slot (piggy bank).
- **No fill.** Interiors stay black. Single colour; no shading other than hatching.
- **Size:** object ~25-30% of frame width, centred. Pairs: two objects side by side, ~1/3 and 2/3 across.
- **Background:** near-black (#0B0B0B) with faint paper grain and a few tiny white dust specks; very subtle
  vignette. For overlays, render the doodle on transparent alpha and keep the grain as an optional separate layer.

## Motion
- **Line boil:** lines redraw every 2-3 frames (on twos/threes, stop-motion feel): ~1-2 px wobble, tiny width change.
  The object itself does not move, scale or rotate during the hold.
- **In (draw-in / assemble), ~6-8 frames:** dashes and small arc fragments appear scattered loosely around the
  object's footprint, then snap together into the finished drawing. Some secondary lines (swoosh marks) flick out
  around it as it lands, then vanish.
- **Hold:** ~2-3 s with boil running.
- **Out (break-up), ~6-8 frames:** the drawing breaks into short dashes/dots (lines turn dotted, starting from one
  side or the bottom), fragments drift outward a little and disappear. Black for 1-3 frames before the next one.
- **Scribble wipe (title/hero only):** a fast loose pen-scribble that scrawls across the frame and clears it.
- **Title card style:** heavy condensed brush-marker font, keyword in green (#6BE06B), second line white, over a
  dense tiled wallpaper of the doodles. All caps, slight tilt/jitter.

## How to build it in Blender (5.3)
Grease Pencil (v3) strokes built from code: one stroke list per object (polylines in a 2D unit box, + hatch
groups), white material, Thickness + Noise modifier (Noise step 2-3 frames = boil), Build modifier or
per-stroke fragment animation for draw-in/break-up. Complex 3D objects: model a simple mesh and use a
Line Art modifier to get the 3/4 outline, then add noise. Output: transparent ProRes 4444, 16x9 and 9x16,
plus a still PNG of the held pose. Storyboard gate applies (preview stills before any full render).
