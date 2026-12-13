# Glow stack

**Built (M31, card family, 9:16).** Written from the study notes on the seven-phase kit
(`docs/planning/edit-studio-study/C-reel-styles.md` §2 D). Say: "edit this as glow-stack".

## In words
No graphics: the captions are the graphics. Each sentence or half-sentence (4-12 words) becomes a stack at the chin line,
its lines staggered left / right / centre inside ~940 px. One key word per stack is the heaviest weight, uppercase,
~140 px, in the accent with a glow; the small words are light white; words blur in as they are said and the stack leaves
together. Every edit cut flips the framing between 100 % and a punch-in, so no jump cut shows.

## The grammar (beat map)
- **All face.** One face beat over the whole cut, `left_alone: true` with a why. No graphic beats (the ceilings are 0).
- The opening: `gfx.json` `"hook": { "lines": [two short lines in his words], "until": 3, "variant": "serif" }`.
- The key word: the engine picks it (numbers, names, words you list, else the longest content word). To choose it
  yourself, list words in `gfx.json` `captions.emphasis`, or mark one in a typed caption edit as `*word*`; `|` forces a line
  break (`captions.edits`, M29/M30).
- The camera does the rest (`moves.json`: one punch size 12 %, A/B alternation on every cut, slow push on long clips).

## Numbers
Captions `design.json` (look `glow-stack`, position `chin`, blur entrance); camera `moves.json`; gates `audit.json` (every
MUST join hidden by the framing flip, holds 0.5 s, the first framing switch on the first cut, captions cover every word,
never on the face).

## Never
A graphic over the stacks; two key words in one stack; a stack over the face.

## Not reproduced
Per-weight optical measuring of the words (the DP grouper balances the lines by width instead).
