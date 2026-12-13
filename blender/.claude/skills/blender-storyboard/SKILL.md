---
name: blender-storyboard
description: Plan a new Blender animation (or a change to an existing template) with the user before anything is built or rendered - brief, references, a beat-by-beat storyboard, then cheap preview stills - and only after approval build it as a reusable template. Use when the user says "storyboard", "/blender-storyboard", "new blender animation", "I want an animation of...", "make a template for...", describes a 3D motion graphic for a video, or drops reference images/links for an animation.
---

# Blender storyboard

Nothing goes to a full render until the user has approved **the beats** and **the preview stills**.
Everything lives in `storyboards/<name>/` (kebab-case name). Templates live in `templates/<name>/`.

## Steps (each ends at a gate)

1. **Brief** - ask only what is not already said, in one go (AskUserQuestion, at most 4):
   what video it's for, length (default 6 s at 30 fps), aspect (default 16x9 + 9x16),
   background (default transparent overlay, ProRes 4444), mood/pace, what must be swappable per export
   (images, text, colours). Write `brief.md`. Done when brief.md exists.

2. **References** - the user drops images/videos into `storyboards/<name>/refs/` or pastes links
   (use the `watch` skill for video links). For each one write one line in `brief.md` under
   "What we take from each ref": camera, lighting, motion feel, material. Never copy a specific
   branded asset or another creator's exact animation; take the qualities.

3. **Storyboard** - write `storyboard.md` from `storyboards/_TEMPLATE/storyboard.md`:
   4-8 beats, each with frames, what the object does, camera, easing, lighting, and the
   swappable inputs in play. Show the beat table to the user in chat.
   **Gate: user approves the beats** (or gives notes -> revise -> ask again).

4. **Build** - existing template: change its `template.json` (motion keys, camera, lights).
   New animation: create `templates/<name>/` modelled on `templates/book-turntable/`:
   - `<name>_lib.py` builds the whole scene from code (reset -> objects -> materials -> animation ->
     lights -> camera -> render settings). Swappable images are Image Texture nodes named `TEX_<ROLE>`;
     swappable text and colours come from a per-export JSON. Never hand-edit a .blend as the source of truth.
   - `template.json` holds every tunable number (frames, keys, camera, lights).
   - `render_<name>.py` takes `--input <folder> --out <folder> --aspect --preview --cycles`.
   - `build_template.py` saves an editable `.blend`.

5. **Animatic + filmstrip (the user wants to SEE the motion, not just key poses; 2026-11-30)** - before any full render,
   render every frame cheaply (40% res, ~12 samples, ~1 min) into `storyboards/<name>/animatic/`, make `animatic.mp4` +
   `animatic_half_speed.mp4` (frame number burned in), and a filmstrip of every 3rd frame with beat colour bars
   (`scripts/filmstrip.py <frames> <out.png> 3 10 "start:end:label:#hex,..."`). Put the filmstrip on the board.
   Before showing it, print per-frame rotation/move/wing speeds and look for dead stops, spikes and reversals
   (see `templates/flap-reveal/render_flap.py --animatic`). Key-pose stills alone hid a v1 that felt mechanical.
   Older single-still step, still fine for a first look at poses:
   `Z:\BLENDER\blender.exe -b templates/<name>/<file>.blend -P scripts/storyboard_stills.py -- --frames 1,45,... --labels "Arrive,Hero,..." --out storyboards/<name>/frames`
   Read `storyboards/<name>/contact-sheet.png` yourself first. Check for: object in frame in
   every beat, nothing clipped by frame edges, no z-fighting/black faces, textures not stretched,
   colours close to the source image. Fix, then show the sheet path to the user.
   **Gate: user approves the stills.**

6. **Render + verify** - full render to `renders/<input>/`. Verify with ffprobe: frame count,
   fps, duration, `pix_fmt yuva444p10le` (alpha present), decodes to the end. Look at 3 frames
   over a checkerboard. Then add a dated entry to `docs/LOG.md` (what was built, decisions, render time).

## Style
Follow `.claude/skills/saas-animation/references/style-rules.md` (one continuous curve per move, no direction
reversals, fast then slow for longer, one key light, shallow depth of field, important thing dead centre) and its
`references/blender.md` (model check shots against reference before animating, long lens, transparent renders).
For a one-off ad or promo rather than a reusable template, use the `saas-animation` skill itself.

## Rules
- Blender is `Z:\BLENDER\blender.exe` (not on PATH). Always `-b --factory-startup` for renders so the
  user's add-ons/prefs can't change output.
- All files on Z:. Inputs in `books/` / `refs/` are never modified or deleted.
- Motion should feel smooth: Bezier keys (auto-clamped), long eases, motion blur on, nothing linear unless asked.
- The live Blender MCP (server `blender`, needs Blender open; the add-on auto-starts) is for inspecting
  or poking at a scene with the user. Templates are always built and rendered by script.
