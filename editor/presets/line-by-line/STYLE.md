# Line by line

**Built (M31, card family, 9:16).** Written from the study notes (`docs/planning/edit-studio-study/C-reel-styles.md` §2 C,
"line-by-line"). Say: "edit this as line-by-line".

## In words
Every line picks its treatment from a table, so the picture changes with the thought: the face (framing A 1.0 and B 1.16
alternating on every cut), black statement cards with the key word in the accent, white caps stacks with line 2 in the
accent, the payoff word on an accent block, own B-roll for a story. Big 1-2 word captions at the chin line. No SFX, no
transitions, hard cuts.

## The treatment table (beat map: one beat per line)
| The line is… | Treatment |
|---|---|
| direct address, a gesture showing size, the last line | face (no beat: the camera alternates A / B) |
| a claim, a rule, a contrast | `statement` card: items in groups sized `S` 88 / `M` 118 / `L` 150 (item `size`), the key word (item `key`) in the accent |
| a named idea, a label | `caps` stack: two lines, line 2 in the accent |
| the hook punchline, a payoff | `payoff`: earlier items = the small set-up line, the last item = the word on the accent block |
| a story, a feeling, an example | `broll` beat: the user's own clip, one shot per step |
| a stressed word on the face | nothing extra: the caption carries it (emphasis colour) |
Cards: `"treatment": "fullscreen", "layout": "full", "kind": "statement" | "caps" | "payoff"`, items on their words.

## Pacing (the gates enforce these)
- **Off the face by 1.5 s**: the first beat is the hook punchline (`payoff`) landing on its set-up word.
- **Never the same treatment 3 times in a row** (face lines between them don't reset it: vary card / caps / payoff / B-roll).
- **Every join hidden**: a card or B-roll starts on the first word after a cut and ends on the sentence before the next cut
  (tail 0.3 s snaps it on); joins inside face lines are hidden by the A / B framing. The audit gate (joins "must") fails
  otherwise.
- Nothing holds over ~7 s; a face line between cards (≥ 3 s); never more than 15 s without a new treatment.

## Numbers
Ceilings `beatmap.json` (8 a minute, 1.4-7 s, tail 0.3, bare ≤ 15 s); camera `moves.json` (rules, punch 16 %, alternate, no
opener, no word steps); gates `audit.json` (joins must, first switch 1.5 s, same kind ≤ 2, holds 0.5 s).

## Not reproduced
People icons for a group or a proportion; the layers diagram with its grey callback; the caption pivot above / below a
diagram (no M30 template for them yet).
