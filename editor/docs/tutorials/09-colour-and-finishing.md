# Colour and finishing looks

## 1. See every look on your own footage

```
benefic grade my-video --suggest
```

balances each camera clip and renders every look on real frames into `grade\looks.jpg`. Claude looks at it and picks (the style preset decides unless a frame demands otherwise).

## 2. Set it

In `grade\grade.json`, or in the Studio's **Grade** tab (live on the picture; press **C** for before / after):

```
{ "look": "warm-film", "intensity": 0.8, "saturation": 1.1, "vignette": 0.12 }
```

| Look | Feel |
|---|---|
| `clean` | a little contrast and warmth, true skin (default) |
| `warm-film` | lifted blacks, warm soft highlights, quiet greens |
| `teal-orange` | teal shadows, warm skin and highlights |
| `autumn` | warm, rich oranges, greens turned golden |
| `moody` | deep contrast, cool shadows, muted colour |
| `mono` | black and white with contrast |

Your own LUTs: put `.cube` files in `assets\luts\` and use `"look": "file:<name>.cube"`.

```
benefic grade my-video
```

renders `conform\cut-graded.mp4` under the graphics, measures before / after (`grade-report.md`) and writes `grade\my-video.cube` for DaVinci Resolve. What you see live in the Studio is exactly what gets rendered.

## 3. Finishing looks

A finishing texture on top of the colour, the same in the preview and the export:

```
"finish": "film"
```

| Preset | What it adds |
|---|---|
| `tutorial` | the tutorial's recipe: grain, scan lines, glow, chromatic aberration, lens |
| `film` | grain, halation, a light leak |
| `vhs` | grain, strong scan lines, chromatic aberration, a little glow |
| `soft` | a gentle glow and fine grain |
| `dream` | strong glow, halation, light leak, grain |

Tune any part (0 = off, 1 = strong):

```
"finish": { "preset": "film", "grain": 0.6, "leak": 0 }
```

The parts: `grain`, `halation`, `glow`, `ca` (chromatic aberration), `scanlines`, `lens`, `leak` (light leak).

Every look and finish is on the **Effects** page with a preview.
