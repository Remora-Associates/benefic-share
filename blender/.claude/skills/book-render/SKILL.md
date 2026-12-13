---
name: book-render
description: Render the book turntable template for one or more books - swaps the cover scans (front, optional spine and back) onto the smooth 6-second 3D book animation and exports transparent ProRes 4444 overlays in 16x9 and/or 9x16. Use when the user says "render the book animation for X", "book render", "/book-render", "swap the cover", "do the book turntable for <book>", "render all the books", or drops new cover scans.
---

# Book render

Template: `templates/book-turntable/` (`book_lib.py` builds the scene, `template.json` holds all numbers).
Wrapper: `scripts/blender.ps1` (call with `&` and the full path).

## 1. Set up the book folder
`books/<slug>/` (kebab-case slug from the title):
- `front.png|jpg` **required**: flat, trimmed front cover scan (no background/bleed). The book's width
  comes from this image's aspect ratio, so a badly cropped scan = a wrongly shaped book.
- `spine.png|jpg` optional: spine strip, upright (top of book at top; back-cover side on the left).
  If present it also sets the thickness.
- `back.png|jpg` optional: back cover.
- `book.json` optional: `{ "spine_title": "TITLE", "thickness_mm": 25, "edge_colour": [r,g,b 0-1 sRGB], "spine_text_colour": [r,g,b] }`
  With no spine scan, the spine/back/edges use the colour sampled from the cover's left edge, plus `spine_title` text if given.

If the user gives files elsewhere, copy them in (never move or edit originals). Warn if the front is
under 1500 px tall (it will look soft at 9x16).

## 2. Preview first (about 30 s)
`& "<BLENDER>\scripts\blender.ps1" render-book <slug> -Aspect 16x9 -Preview`
Writes `renders/<slug>/<slug>_16x9_{hero,spine,back}.png` plus `_check.png` versions over a checkerboard.
Read the three `_check.png` files yourself: cover not stretched or mirrored, colours close to the scan,
spine readable, nothing cut off. Then show the user the hero check image path. **Wait for a yes.**

## 3. Full render (about 5-10 min per aspect with EEVEE)
`& "<BLENDER>\scripts\blender.ps1" render-book <slug> [-Aspect 16x9,9x16] [-Cycles] [-SaveBlend]` (run it in the background).
Output: `renders/<slug>/<slug>_<aspect>.mov`: ProRes 4444 with alpha, 1920x1080 / 1080x1920, 30 fps, 180 frames.
`-Cycles` = higher quality, slower (OptiX on the RTX 3070). `-SaveBlend` also saves the scene for opening in Blender.
Batch: `render-book -All` renders every `books/*` folder except ones starting with `_`.

## 4. Verify
`ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,nb_frames,pix_fmt -of csv=p=0 <mov>`
Expect `yuva444p10le` and 180 frames. Report the paths to the user.

## "Old books, new inbox" opener (arc throw, 9:16)
The series opener for social media: `templates/arc-throw/`, with the fixed title "Old books, new inbox." The same book folders work.
- Preview: `blender.ps1 render-arc <slug> -Preview` writes 10 check frames (`renders/<slug>/<slug>_arc_fNNNN_check.png`);
  frame 112 shows the glint and stars.
- Full: `blender.ps1 render-arc <slug>` (or `-All`) writes the **user's chosen deliverable (2026-11-30): a transparent PNG
  sequence with NO title**, `renders/<slug>/<slug>_arc_png/<slug>_0001-0120.png` (about 100 MB). They add the
  "Old books, new inbox" text in their own editor. It also writes `<slug>_arc_9x16_preview.mp4` (dark backdrop).
  `-Title` burns the title in; `-Mov` adds a ProRes 4444 .mov.
- Covers for the REMORA KNOWLEDGE library come from `Z:\COPYWRITING\BOOKS\REMORA KNOWLEDGE` via
  `scripts/extract_covers.py` (page 1 of each PDF/EPUB, but **Influence uses page 2**; covers inside white margins are trimmed).
  Run it with `Z:\BLENDER\tools-venv\Scripts\python.exe`. The Robert Collier Letter Book is an .azw3 file and doesn't render, so it needs a cover image. 4 s, 120 frames (the user's choice, 2026-11-30), loops seamlessly.
  The earlier 8 s timing is saved as `templates/arc-throw/template.8s.json`; copy it over `template.json` to use it again.

## "Flap reveal" opener (variant 2, 9:16, 4 s)
**PAUSED 2026-11-30, NOT approved for batch rendering.** The motion is still in storyboard: v9 animatic in `storyboards/flap-reveal/animatic/`,
board `storyboards/flap-reveal/storyboard.png`, history in `docs/LOG.md`. Resume by showing the user the v9 animatic. Do not run `-All` until they approve.
`templates/flap-reveal/` (storyboard: `storyboards/flap-reveal/`). The book flaps in from bottom-left like a bird
(covers as wings), claps shut and swings round to the hero (glint + stars), gives one last clap, rolls over and falls spine first out of the bottom.
Same book folders. All timing in `templates/flap-reveal/template.json` (Hermite keys: sx, sz, depth, wing, bird_*, mix, up_*).
- Preview: `blender.ps1 render-flap <slug> -Preview` writes 12 check frames (`renders/<slug>/<slug>_flap_fNNNN_check.png`).
- Full: `blender.ps1 render-flap <slug>` (or `-All`) writes `renders/<slug>/<slug>_flap_png/<slug>_0001-0120.png` (transparent, no title)
  plus `<slug>_flap_9x16_preview.mp4`. `-Mov` adds ProRes 4444. About 1.5 min per book.

## Tweaks
Motion, camera, lights and materials live in `templates/book-turntable/template.json` (rotation keys in degrees, frame
numbers at 30 fps). For a change to the motion itself, use the `blender-storyboard` skill (beats, then stills, then render).
