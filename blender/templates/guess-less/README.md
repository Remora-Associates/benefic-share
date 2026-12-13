# guess-less template

Opener for "Guess Less" reels: a rotary card file arrives spinning, decelerates and stops, one card lifts out to
camera, its '?' becomes the campaign title, the file sinks and blurs, card and file drop out. 4 s, 30 fps, 1080x1920,
transparent, EEVEE. Built from code: `guessless_lib.py` + `template.json` + `render_guessless.py`.
Source: `storyboards/guess-less/stills.py --anim` (rendered 2026-12-03). The storyboard is left as it was.

## Render
```powershell
& ".\scripts\blender.ps1" render-guessless "Refer a Friend" -Category "Other evergreen" -Num "No. 01" -Preview
& ".\scripts\blender.ps1" render-guessless "Refer a Friend" -Category "Other evergreen" -Num "No. 01" -Mov
# or directly
Z:\BLENDER\blender.exe -b --factory-startup -P templates\guess-less\render_guessless.py -- --title "..." --category "..."
    --num "No. 35" [--params my.json] [--set fonts.title=myfont.ttf] [--slug name] [--pct 25] [--preview 40,62,90] [--mov]
```
Output: `renders/guess-less/<slug>/` (`<slug>_png/`, `<slug>_9x16_preview.mp4`, `<slug>_9x16.mov` with --mov).
Full quality ~5 min. Quick test: `--pct 25 --set render.samples=12` ~1.3 min.

## Parameters (template.json; override with `--params file.json` or `--set a.b=value`)
| key | what |
|---|---|
| `card.title`, `card.category`, `card.num` | the per-reel inputs (a row of `campaign-master.csv`); title wraps to 2 lines |
| `card.category_label`, `card.series`, `card.face`, `card.tab_colour` | printed category text, "GUESS LESS" line, '?' glyph, tab colour override |
| `categories` | the 7 category tab colours (sRGB) |
| `fonts.title/face/number/label` | **placeholders** (Georgia Bold, Consolas Bold, Arial Bold) |
| `text_sizes.*` | size of each text on the card |
| `colours.*` | card, ink, rule, metal, base (sRGB) |
| `frames`, `fps`, `timing.*` | duration (rescales every beat) and beat frames on the 120-frame base timeline |
| `wheel.*` | card count/size, which slot lands on top, total spin |
| `camera.*`, `render.*` | angle, distances, depth of field, EEVEE samples, motion blur |

## TODO (open decisions, not changed)
- `face_to_title.mode`: only `cut` exists. The '?' -> title change is a hard cut at `timing.face_to_title`; the
  planned wipe + glint was never built. Any other value stops with a message.
- `fonts.*`: placeholders.
- No batch over `campaign-master.csv` yet (one export per row with a reel).
- Frame 1 already shows the file (arriving from below-left), as in the 2026-12-03 render; the brief asked for an empty first frame.
