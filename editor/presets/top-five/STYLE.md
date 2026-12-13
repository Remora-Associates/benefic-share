# Top five

**Built** (M31, board family, 9:16). Rebuilt from the study notes on the pack's top-five-ranking; no pack code.

## In words
A numbered board 1 (top) to 5 sits on the footage for the whole ranking, every number visible from its first frame
(gold, silver, bronze, then two greys). When an item is named, a 16:9 card with its name (or its picture) pops large
in the board; on its rank word it shrinks into its row (0.42 s), the name is written beside it and the row flashes.
**Out of order is the point**: the slots fill in the order spoken, not 5→1. Captions are 3-6 words on one line,
placed by the engine just above the board (or under the chin), never on the board or the face.

## Beat map (what Claude writes)
- **One board beat for the whole list**: `"treatment": "overlay"`, `"kind": "ranking"` (template `board`, variant
  `top5`), `first` = the word that opens the list (the board appears there and stays), `last` = a few words after the
  last item lands (the full board holds ≥ 0.7 s). Up to 5 items, ≤ 40 s.
- Each item: `text` = the words as said (a name, 1-4 words, never invented), `word` = the word its name starts on,
  `slot` = its rank 1-5, `verdict` = the word number of its rank word ("number **three**", "my **top** pick") when it
  is said; it may come before the name (then the card shrinks 0.8 s after the name). No rank twice.
- `image` per item when there is a real picture (a job file, `lib:<id>`, a B-roll id): the card becomes a 16:9 picture
  and a thumbnail stays in the row.
- Outside the list: a hook graphic on the first line (on screen by 1.5 s, a `tag` or `hero_word`), then the face with
  captions; one supporting graphic at most every 25-30 s; never two of the same template in a row. Earn every one
  (`reason` + `score`): the list is a 4.
- Title (`gfx.json` `"title"`): only words actually said ("the pattern").

## Layout
The layout tester places the board: **A** (inside the safe zone, y ~1000-1500) → **B** (pushed into the bottom zone,
the speaker above) → **C90 / C80** (B at 90 / 80 %), each tested on the worst frame of the stretch. It never moves the
footage; if no option keeps the head clear the build says NEEDS A LOOK: show the user, don't hide it.

## Camera and gates
M30 camera rules (punch cycle 10/10/15 %, A/B alternation on every join, a soft opener). `benefic audit --style-gates`:
every visible join hidden, holds ≥ 0.5 s, first switch by 1.5 s, no text on the face, every word captioned once.

## Never
A countdown read straight 5→1 when the speaker ranked out of order; a rank or name that wasn't said; a card that
shows < 0.5 s before it shrinks (end the item later or drop it); captions over the board.
