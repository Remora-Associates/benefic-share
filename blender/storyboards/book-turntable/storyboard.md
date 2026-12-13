# Storyboard: book-turntable

**For:** featuring a book in talking-head / YouTube videos (overlay) · **Length:** 6 s @ 30 fps (180 f) · **Aspect:** 16x9 + 9x16 · **Background:** transparent
**Swappable per export:** front cover (required), spine scan, back scan, spine title, edge colour
**Status:** v1 built 2026-11-30 from the plan; beats are waiting for the user's review

| # | Frames | Object action | Camera | Easing / feel | Lighting | Inputs in play |
|---|--------|---------------|--------|---------------|----------|----------------|
| 1 | 1-45 | Book glides in from behind and slightly below while turning from -75° to front-on | Fixed 85 mm, 6° above, f/4 focus on book | Long ease-out landing, motion blur | Key from front-left, rim from back-right | front, spine (seen briefly) |
| 2 | 45-75 | Hero: front cover faces camera and keeps drifting slowly (0° to 22°) with a slight float | Same | Very slow drift, gives a "breathing" hold | Gloss highlight crosses the cover | front |
| 3 | 75-140 | Full turn: spine (about f90), then back cover (about f110), then around | Same | Speeds up in the middle and eases at both ends | Rim catches the edges | spine, back, pages edge |
| 4 | 140-180 | Comes back to front-on (360°) and settles; float settles to rest | Same | Long ease-in to a full stop, held from f165 | Same | front |

**Notes:** all numbers are in `templates/book-turntable/template.json` (motion keys in [frame, degrees]).
