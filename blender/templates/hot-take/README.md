# hot-take template

Opener for "Hot Take" reels: paper text burns in, holds, scorches, burns away with an ember edge, faint fire,
embers and smoke, empty end. 4 s, 30 fps, 1080x1920, transparent. Cycles (fire/smoke need it).
Built from code: `hottake_lib.py` (scene) + `template.json` (every look and timing number) + `render_hottake.py` (CLI).
Source: `storyboards/hot-take/stills.py` v2 (approved board, rendered 2026-12-03). The storyboard is left as it was.

## Render
```powershell
& ".\scripts\blender.ps1" render-hottake "OPEN RATES/LIE" -Preview     # 7 check frames over a checkerboard
& ".\scripts\blender.ps1" render-hottake "OPEN RATES/LIE" -Mov         # full: PNG seq + preview mp4 + ProRes 4444
# or directly
Z:\BLENDER\blender.exe -b --factory-startup -P templates\hot-take\render_hottake.py -- --text "HOT/TAKE" [--font path]
    [--params my.json] [--set fire.flame_emission=90] [--slug name] [--pct 25] [--preview 10,50,80] [--mov]
```
Output: `renders/hot-take/<slug>/` (`<slug>_png/`, `<slug>_9x16_preview.mp4`, `<slug>_9x16.mov` with --mov).
Fluid cache: `cache/hot-take/<slug>/` (wiped at the start of every run). Full quality ~27 min (OptiX, 13 s/frame).
Quick test: `--pct 25 --set fire.resolution=64 --set render.samples=12` renders all 120 frames in ~1.5 min.

## Parameters (template.json; override with `--params file.json` or `--set a.b=value`)
| key | what |
|---|---|
| `text.lines` | one string per line (`--text` splits on `/`) |
| `text.font` | font file. **Placeholder Arial Black** until the series font is picked |
| `text.size`, `text.line_gap`, `text.max_width_m` | letter size, line spacing; wider text is scaled down to fit |
| `colours.*` | paper, scorch, char, ember edge, ember particles, smoke, flame ramp (linear RGB) |
| `frames`, `fps` | duration; every frame number is on the 120-frame base timeline and is rescaled |
| `burn.reveal`, `burn.burn` | burn-in / burn-out seeds `[x, z, start, end, radius]`; stretched onto new text automatically |
| `burn.noise_*`, `ember_width`, `scorch_width`, `ember_strength` | edge look |
| `fire.on/peak/off`, `fuel_peak`, `smoke_density`, `dissolve_speed`, `resolution` | fire timing and sim |
| `embers.*` | particle density, life, size, glow |
| `camera.*`, `render.*` | framing, push-in, Cycles samples/device |

## TODO (open decisions, not changed)
- `fire.flame_emission` (70) / `fire.fuel_peak`: flames kept faint; intensity is the user's call (pending since 2026-12-03).
- `text.font`: placeholder.
- Very short or one-line text: seeds stretch to the text's box, so the burn-out can finish a little earlier
  than on HOT/TAKE (radii scale with the larger stretch). Check the preview.
