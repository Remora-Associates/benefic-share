---
name: grade
description: Benefic stage 7 (M8), the colour grade. One look for the whole video built as a single 3D LUT (per-clip balance, exposure/contrast/temperature, a look, intensity, saturation) that the Studio applies live with WebGL and the render bakes with ffmpeg, so preview and render match; measured before/after (brightness, saturation, clipping, skin hue); the graphics are re-composited on top; a .cube for DaVinci. Use after the cut (any time after graphics too) when the user says "grade it", "colour", "make it warmer/moodier", "use my LUT", or "next" after approved graphics.
---

# Colour grade (M8)

The grade sits **under** the graphics and captions (they are re-composited on top automatically). Gate: the cut is done.

## 1. Suggest
```
benefic grade <job> --suggest
```
Measures a **per-clip balance** from the footage the cut uses (white balance from near-neutral pixels only, never skin, half strength, ±8%, nothing if under 3% of the picture is neutral; exposure lift only up to the highlight headroom) → `grade/balance.json`, and draws **every look on three real frames** → `grade/looks.jpg` (columns: Original, Clean, Warm film, Teal & orange, Autumn, Moody, Mono, then any `.cube` in `assets/luts/`), listed in `grade/looks.md`. Writes `grade/grade.json` from the defaults if missing. **Look at the sheet** and suggest one or two looks to the user with a reason (skin, room, mood of the piece).

## 2. Set the grade
`grade/grade.json`: `look` (built-in id, `none`, or `file:<name>.cube` from `assets/luts/`), `intensity` 0–1, `saturation`, `contrast`, `exposure` (stops), `temperature`, `tint` (−1…1), `balance` `auto`/`off`, `vignette` 0–0.5. Or the user does it in the **Studio Grade tab**: looks and sliders change the live picture at once; **Save & render** writes grade.json and renders (you get a `grade` item from `studio_wait`; read the report when it finishes).

## 3. Render + measure
```
benefic grade <job>          # --no-composite to skip re-compositing the graphics
```
- Renders `conform/cut-graded.mp4` (BT.709 stated on decode and encode, accurate rounding: an all-neutral grade measures equal before and after), per-clip LUTs in `grade/luts/`, the job LUT `grade/<job>.cube` for Resolve.
- `grade-report.md` measures 10 frames before/after: brightness, saturation, clipped highlights, crushed blacks, **skin hue at the face centre**. CHECK (NEEDS A LOOK) when clipping rises over 0.5 points, crush over 1 point, skin hue moves over 10° or leaves the natural range (about 5–45°).
- **Fix the grade, not the checks**: lower exposure/contrast/intensity, or pick another look.
- If graphics were built, `conform/cut-gfx.mp4` is re-composited on the graded picture (graphics reused, not re-rendered).

## Studio
The grade shows **live** over the edit (same LUT as the render, WebGL), **C** toggles before/after, the **Grade** button too. "Rendered" plays the graded file without grading it twice. Approve: **color**.

## Notes become rules
A taste note ("always warmer", "never this much contrast") changes `presets/default/grade.json` with the user's OK (or `profile.json` `"grade"`), logged in `docs/01-PLANNING-PROCESS.md`. Their own LUTs go in `assets/luts/`.

## M23: finishing look (in `grade/grade.json` "finish")
- `"finish": "tutorial"` (the tutorial's recipe: grain, scan lines, glow, chromatic aberration, lens) · `film` (grain, halation, light leak) · `vhs` · `soft` · `dream` · `none`; or `{ "preset": "film", "grain": 0.6, "ca": 0.2 }` (each 0-1, 0 = off). Keys: grain, halation, glow, ca, scanlines, lens, leak.
- One ffmpeg graph (`engine/lib/finish.mjs`) used by the grade preview (`conform/cut-graded.mp4`, 540p) and the export (delivery size): amounts scale with the frame so both look the same at one size (measured in `engine/test/m23-test.mjs`). It sits under the graphics and captions (they stay clean). Not in the Resolve .cube (say so if they grade in Resolve).
- `grade-report.md` measures it before → after: fine detail (grain), scan-line ripple, red/blue edge offset (CA), brightness lift (glow/halation/leak), edge-vs-centre change (lens). If a number didn't move, the effect isn't showing: raise it.
- Studio Grade tab: finish preset buttons + a slider per effect; glow, halation, scan lines, grain and leak show live (approximate); CA and lens show after Save & render.
- Taste: keep it subtle on talking heads (grain ≤ 0.4, CA ≤ 0.5); scan lines/VHS for a retro bit, film/dream for warm lifestyle. Look at a still before saying it's done.
