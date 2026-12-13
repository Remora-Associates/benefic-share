# This versus that

**Built** (M31, board family, 9:16). Rebuilt from the study notes on the pack's this-versus-that-format; no pack code.

## In words
A two-column T-chart is on screen for the whole comparison from its first frame: the two bucket names as headers in the
serif italic, a rule under them, a divider down the middle. Each item comes up **centred on the accent with a focus
pull** (blur → sharp, 0.45 s); on its **verdict word** it shrinks and travels into its column (0.45 s), turns the text
colour, and that column's header pulses once. Short captions (3-5 words) sit off the chart and the face.

## Beat map (what Claude writes)
- **One board beat for the whole comparison**: `"treatment": "overlay"`, `"kind": "tchart"` (template `board`, variant
  `tchart`), up to 12 items, ≤ 40 s. `gfx.json` `params.columns` = the two bucket names **taken from the speaker's own
  repeated verdict words** ("feature" / "benefit", "keep" / "drop"); if you'd have to invent them, the take doesn't
  fit this style.
- Each item: `text` = the words as said, `word` = its first word, `slot` = its column name, `verdict` = the word number
  where the speaker sorts it (it must be ≥ 0.5 s after the name, else the item lands 0.8 s after the name).
- **Never cut between an item's name and its verdict**: if a join falls there, move the verdict, pick the next item
  start, or ask for a different cut. (The test checks it.)
- Outside the comparison: a hook graphic by 1.5 s, then face + captions, a supporting graphic at most every 25-30 s.

## Camera
Every visible cut alternates the camera **100 % / 107 %**, growing from the **head top** (`moves.json` anchor `top`),
so the head never rises into the chart; no slow pushes, no word steps.

## Layout
The layout tester places the chart off the head (A → B → C90 → C80 on the worst frame). The pack's above-the-head
"fade" layout (footage moved down into a faded box) is not reproduced: Benefic never moves the footage for a board.

## Never
Bucket names the speaker didn't say; a verdict across a cut; two items landing < 0.5 s apart.
