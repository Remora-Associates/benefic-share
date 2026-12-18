# BLENDER: 3D animation templates for the user's videos

You build Blender animations as **reusable templates**: one smooth animation, many exports with swapped
inputs (e.g. a different book cover each time). Output is normally a **transparent overlay** (ProRes 4444 .mov
with alpha) that the user composites in their editor.

## Where things are
- Blender 5.3: `Z:\BLENDER\blender.exe` (not on PATH, bundled Python 3.13 with numpy). ffmpeg is on PATH.
- `scripts/blender.ps1`: wrapper (`render-book`, `build-template`, `run`). `scripts/storyboard_stills.py`: preview contact sheets.
- `templates/<name>/`: one folder per template. The scene is **built from code** (`*_lib.py` + `template.json`);
  any `.blend` there is a generated, editable copy, not the source of truth.
- `books/<slug>/`: inputs for the book template (front/spine/back scans + book.json). `_sample` = placeholder.
- `storyboards/<name>/`: brief.md, refs/, storyboard.md, frames/, contact-sheet.png. `_TEMPLATE` to copy.
- `storyboards/doodle-style/style.md`: house **doodle style** (white ink on black, line boil, assemble/break-up).
  When the user just names an object ("TV"), make that object as a doodle in this style.
- `storyboards/tristanjones-lineart/style.md`: Tristan Jones's flat line-art (3.5 px white, green #00B951 states, red X,
  sequential ease-out draw-on, NO boil / motion blur / perspective) for Benefic's `tristanjones` preset; transparent
  1080x710 at 25 fps. Its no-motion-blur, stepped look overrides rule 6 for that style.
- `docs/VISUAL-HOOK-MAP.md`: which template serves which of the brain's 46 visual hooks, and the ranked gap list (B12,
  2026-12-12). Every brief names its beat role (visual hook / key visual / re-hook punch / signature moment) with a brain
  tag; see `storyboards/_TEMPLATE/brief.md` and the blender-storyboard skill's beat-role checklist.
- `renders/<slug>/`: exports. `docs/LOG.md`: dated session log; **add an entry at the end of each working session.**
- `vendor/`: the official Blender Lab MCP source (add-on + server); its add-on is installed in Blender. Leave as is.

## Skills (`.claude/skills/`)
- `blender-storyboard`: any new animation or motion change: brief, refs, beats, **gate**, build, stills, **gate**, render.
- `book-render`: swap covers on the book turntable and export.
- `saas-animation` (user's own skill, v2, added 2026-11-30; original package in `docs/skill-packages/`): short
  SaaS/app/product/brand ads (8-20 s) built as code: browser 3D/2D (HTML to 4K) or Blender (level 3), numbered
  storyboard first, sound design. Its `references/style-rules.md` is the house motion style for **all** animations
  here. Its Blender scripts expect Blender on PATH: use `Z:\BLENDER\blender.exe`. On Windows use `python`, not `python3`.
  Which skill to use: a swappable-input 3D template, `blender-storyboard`; a one-off ad or promo, `saas-animation`.

## Live Blender (MCP)
Server `blender` in `.mcp.json` (official Blender Lab MCP, venv at `Z:\BLENDER\mcp-venv`). It only works while
Blender is open (the add-on auto-starts its server on localhost:9876; "Allow Online Access" is on). Use it to
inspect or tweak a scene with the user, take screenshots of their window, and look up API docs. Renders still run
headless by script.

## Rules
1. **Storyboard before render.** No full render of a new or changed animation until the beats and the preview stills are approved.
2. Inputs (`books/`, `refs/`) are read-only: copy in, never edit or delete originals.
3. Everything on Z: (C: is nearly full): temp frames, caches, venvs.
4. Renders: `-b --factory-startup`, EEVEE by default, Cycles on request. Long renders run in the background.
5. Look at your own previews (checkerboard composites) before showing the user; verify finals with ffprobe.
6. Smooth motion by default: Bezier eases, motion blur, no linear moves unless asked.
