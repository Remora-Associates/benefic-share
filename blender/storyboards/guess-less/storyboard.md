# Storyboard: guess-less

**For:** Guess Less reel opener · **Length:** 4 s @ 30 fps (120 f) · **Aspect:** 9x16 · **Background:** transparent
**Swappable per export:** campaign title, category name, number, category tab colour
**Status:** draft, beats waiting for approval

**Idea:** a card file (index-card drawer / rolodex) of every campaign type. The cards flip past showing question marks (guessing),
slow down, and one card is pulled out to camera with the campaign named on it (guess less). Same motion every reel, only the
card changes.

| # | Frames | Object action | Camera | Easing / feel | Lighting | Inputs in play |
|---|--------|---------------|--------|---------------|----------|----------------|
| 1 | 1-15 | A rotary card file (cream index cards on a wheel, coloured tabs) swings in from below-left into the centre, already spinning | 85 mm, three-quarter view from slightly above, file centred low | Ease-out arrival, spin is continuous | One soft key top-left, warm; soft rim | Tab colours (all 7 categories mixed) |
| 2 | 15-45 | The cards flip past fast, each face shows a big "?" (plus blurred campaign names on a few), motion blur, the spin slows down steadily | Slow push in toward the top card | Spin decelerates on one long curve (no stepping) | Same | none |
| 3 | 45-55 | The wheel stops on one card: its tab is the category colour. A tiny settle of the card on its ring (no bounce back) | Push continues | Fast-then-slow stop | Same | Category colour |
| 4 | 55-70 | That card lifts out of the file and swings up to face the camera, flat and big; the "?" on its face flips/wipes away to the campaign title | Camera eases onto the card front-on | One continuous lift-and-turn curve, like the book's reveal | Key catches the card as it turns; a glint across it on arrival | Title |
| 5 | 70-100 | Hero: card front-on, slow drift. Text: tab = category ("Evergreen"), small "No. 01", big 2-line title ("Refer a Friend"), small "GUESS LESS" line at the bottom. The file behind drops out of focus and sinks away | Very slow push | Drift, no dead stop | Soft, readable, no glare | Title, category, number |
| 6 | 100-120 | The card tilts back and slides down out of frame (or the user's choice: stays for the cut) | Locked | Ease-in exit, quick | Same | none |

**Hold time readable:** card text is fully readable f65-105 (about 1.3 s), the length of the line "This is Guess Less. Evergreen email
number one: refer a friend" starts on the voice.

**Build plan (after approval):**
- `templates/guess-less/`: card file built from code (wheel, 24 cards, rings, base). The hero card's face is rendered text
  from `template.json` + a per-export JSON (title, category, seq, colour), so a batch can run straight from `campaign-master.csv`.
- EEVEE, motion blur, DOF on the background file only. Batch export like the book openers (about 1-2 min per campaign).
- Animatic + filmstrip before any full render.

**Notes / references used:**
- Rhymes with the Old Books opener (a physical object turning to reveal its face, glint on arrival), so the series feel related.
