# Storyboard: hot-take (v2, paper burn)

**For:** Hot Take reel opener · **Length:** 4 s @ 30 fps (120 f) · **Aspect:** 9x16 · **Background:** transparent
**Swappable per export:** text (default HOT TAKE), font, paper colour, ember tint
**Status:** v2 stills (after the paper-burn ref) waiting for notes. v1 (charcoal letters, bottom-up burn, big fire) kept as stills.v1.py / frames_v1 / board.v1.json.

| # | Frames | Object action | Camera | Easing / feel | Lighting | Inputs |
|---|--------|---------------|--------|---------------|----------|--------|
| 1 | 1-22 | Burn in: the words appear from 4 spots, holes grow outward with ember edges + sparks | Locked 85 mm, slight low angle | Ease-out reveal | Warm key top-left | Text, font |
| 2 | 22-40 | Hero read, clean cream paper | Slow push (3% over the shot) | Continuous | Same | |
| 3 | 40-50 | Scorch spreads on TAKE's A, a hole opens | Push | Slow | Edge glow | |
| 4 | 50-62 | New burn spots on HOT and the outer letters, sparks | Push | Slow catch | | |
| 5 | 62-74 | Holes race outward, scorch halo, ember line | Push | Accelerating | | |
| 6 | 74-86 | Last scraps, sparks thickest | Push | Fast | | |
| 7 | 86-98 | Paper gone, sparks drift up and wink out, faint smoke | Push | Fade | | |
| 8 | 98-120 | Empty | Push eases out | | | |

**How it's built (stills.py):** one burn field d = min_i(|p - seed_i| - r_i(t)) + noise, used by the paper shader and by a Geometry Nodes
band (remeshed text copy) that feeds the Mantaflow fire flow and a GN simulation-zone ember system. Seeds and radii at the top of stills.py.
Open choice: flames/smoke faint like the ref, or turned up.
