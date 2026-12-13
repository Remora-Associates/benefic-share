# Cinematic type

**Built (M31, card family, 9:16).** Written from the study notes (`docs/planning/edit-studio-study/C-reel-styles.md` §2 B,
"cinematic-type-reel"). Say: "edit this as cinematic-type".

## In words
A picture change every ~2-3 s across a rotation of full-frame windows: the face (framing alternating 1.0 / 1.12 on the
cuts, long clips pushing in), colour B-roll, **black-and-white B-roll** (grey + contrast 1.22), teal or warm B-roll, an
**accent type card** (a serif italic headline + a sans line building word by word in place), a **grey canvas with a
floating white UI card** tilting in. Never two windows of the same kind in a row. One word of caption at a time at the chin
line; about 1 word in 6 swaps to a big serif italic.

## The grammar (beat map)
- Windows: `broll` beats (`"broll": { "asset": "<id | lib:<id> | job file>", "tint": "bw" | "teal" | "warm" }`, no tint =
  colour), `typecard` and `uicard` cards (`"treatment": "fullscreen", "layout": "full"`, items on their words; uicard
  `title` in gfx.json). Face windows need no beat.
- **Rotate**: face → window → face → another kind of window… never the same kind twice in a row (B&W after colour B-roll is
  a change; the same clip twice in a row is not). Three changes in the first few seconds: a type card on the first line, back
  to the face, a B&W window on the next stressed phrase.
- Each window 1-4.5 s, starting on a word and ending 0.3 s after its last word (snaps onto a cut when one is near); a face
  window between them (≥ 0.8 s). Full-frame windows ≤ 35 % of the runtime: the speaker stays on screen ≥ 65 %.
- **Which window**: a stressed phrase or a turn → B&W B-roll; an example, a place, a product → colour / teal / warm B-roll;
  a name, a claim, the hook, the CTA → type card; a rule, a definition, a label → grey canvas + UI card.
- **Captions**: list ~1 in 5-8 of the spoken words (the content words he leans on) in `gfx.json` `captions.emphasis`; names
  and numbers are emphasised on their own. They render in the serif italic, 1.5× big.

## Numbers
Ceilings `beatmap.json` (14 a minute, 1-4.5 s, gap ≥ 0.8 s, tail 0.3, bare ≤ 15 s); camera `moves.json` (rules, punch 12 %,
push 3.5 %, blurred opener); gates `audit.json` (same kind ≤ 1, holds 0.5 s, first window by 1 s, MUST joins hidden).

## Engine piece (M31)
Per-insert B-roll tint: `"tint"` on a broll beat's `broll`, its gfx.json `broll` entry, or a gfx.json insert; applied in the
conform after the match to the speaker, so the preview and the export are the same (`engine/lib/moves.mjs` BROLL_TINTS).

## Not reproduced
Captions jumping huge to the top over B&W windows; the profile cards / posting grid window; the depth ending (needs the
whole-reel matte); the red neon negative word; ticking numbers inside the type card.
