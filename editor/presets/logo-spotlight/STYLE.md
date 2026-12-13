# Logo spotlight

**Built (M31, card family, 9:16).** Face blocks broken by full-screen logo cards. Written from the study notes on the
seven-phase kit (`docs/planning/edit-studio-study/C-reel-styles.md` §2 D). Say: "edit this as logo-spotlight".

## In words
The speaker talks to camera in face blocks; each time a brand, tool, book or the creator's own brand is named, the frame cuts
to an off-white card: the logo swings in from 165 % and 35° over a pale circle in the accent, a thin set-up line and a bold
payoff land on their spoken words, the background drifts 100 → 106 %. One word of caption at a time, rising in at the chin
line. The reel opens on a blurred zoom-out (130 % → 100 %) under the hook block.

## The grammar (beat map)
- **A spotlight is earned by a name**: a brand, product, tool, book, or the creator's own brand / show. Nothing named → face.
- Beat: `"treatment": "fullscreen", "layout": "full", "kind": "spotlight"`, the anchor = the first word that carries the name
  (never a filler), items = the words as said: item 1 = thin set-up, item 2 = bold payoff, item 3 = a small line low down.
  When the name IS the logo (wordmark), leave it out of the items: the card already shows it.
- **2-5 a minute, each 2-6 s, every one on an edit cut**: start the beat on the first word after a cut (join), end it on
  the sentence before the next cut (the style's tail of 0.3 s snaps it onto that cut). Never two cards back to back; a face
  block between them (≥ 3 s). A face block may run up to ~45 s while nothing is named.
- **The logo**: gfx.json `params.logo` (a file in the job or Benefic folder, `lib:<id>`), else the job's client kit logo, else
  `profile.json` brand.logo (M25). No logo on disk for a brand → `params.brand` = its name, drawn as a wordmark. Never invent
  or download a logo; a logo not used before is shown to the creator first.
- **Variants** (gfx.json `variant`), change every card: `classic` (default), `ring` (outline draws), `ripple`, `dark` (black +
  accent glow: for a light / white logo, use its dark-background file), `orbit`, `card` (tilts flat), `iris` (clip reveal),
  `handoff` (two brands: `params.logo2`).
- **The opening**: `gfx.json` `"hook": { "lines": [two short lines in his words], "until": 3 }` over the blurred opener.
- Set `accent` (design) to the brand colour: the circle is the accent at ~24 % = a pale tint of it.

## Numbers
Ceilings `beatmap.json` (5 a minute, 1.6-6.2 s planned, tail 0.3, bare ≤ 45 s); camera `moves.json` (rules, A/B punches on
every 2-6 s clip, opener 1.3× blurred); gates `audit.json` (every MUST join hidden, holds 0.5 s, first card by 5 s, up to 5
spotlights in a row since the face blocks between them are the alternation).

## Never
A spotlight on a line that names nothing; a logo for a brand that isn't named; two cards back to back; a card that neither
starts nor ends on a cut.

## Not reproduced
The circle in the logo's own measured colour (it takes the accent token); the pack's static 20 %-tighter crop.
