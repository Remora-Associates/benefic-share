# Flip cards

**Built (M31, card family, 9:16).** Written from the study notes on the seven-phase kit
(`docs/planning/edit-studio-study/C-reel-styles.md` §2 D). Say: "edit this as flip-cards".

## In words
Face blocks broken by runs of full-screen flat cards. A run shows one word at a time, in a light sans, each on its spoken
word. A colour holds 2-3 s, then the card squashes shut and opens in its inverse (off-white with black words ↔ black with
white words; accent with white words ↔ white with accent words). The colour carries the meaning: black / white = the
problem, accent = the win. One word of caption at a time at the chin line on the face blocks (none over the cards).

## The grammar (beat map)
- Beat: `"treatment": "fullscreen", "layout": "full", "kind": "flip"`; anchor = the first word on a card; items = **one
  word each** (the stressed words of the line, in order, every item on its word; ≥ 0.34 s apart).
- **A run is ≤ 6 s**, starts on an edit cut (or opens the reel) and ends on the next cut (tail 0.3 s snaps it). Then back
  to the face. Up to 4 runs a minute, a face block (≥ 3 s) between runs.
- **Colour by meaning** (gfx.json `params.tone`, or per item `tone`): `struggle` for the problem, the cost, the mistake;
  `win` for the answer, the payoff, the method. A run longer than 3 s flips at least once by itself (every 2.5 s,
  `params.flip` 2-3).
- Per-word style (item `style`): `bold` for the stressed word, `it` (serif italic) for the word he leans on, `thinit`,
  `big` for the payoff word. One or two per run.
- The hook may be the first run (on by 1.5 s).
- Fast talker (words under 0.3 s): give an item 2-3 words instead of one.

## Numbers
Ceilings `beatmap.json` (4 runs a minute, 2-5.8 s planned, tail 0.3, bare ≤ 35 s); camera `moves.json` (rules, A/B
punches, blurred opener); gates `audit.json` (every MUST join hidden, holds 0.5 s, first switch by 1.5 s, up to 4 runs in a
row since the face blocks between them are the alternation).

## Never
A run over an emotional line said to camera (keep the face); a run over 6 s; two runs back to back; sentences on a card
(one word, two or three at most).

## Not reproduced
The accent gradient card (a flat accent fill); automatic chunking for fast talkers.
