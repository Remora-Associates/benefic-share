# Ranking (pack)

**Imported** from the Creator Skill Pack skill `ranking-format` (9:16); **M31: the tier table is built** (status
`built`) on the M30 board engine, variant `tier`.

## In words
Sentence-case phrases of 3-6 words on one line at 46 px (weight 500) just above a tier table that is on screen the
whole list. The S-F table: every tier row from the first frame (S on the accent, A on accent2, then ink, muted, F
outlined). When an item is named its card pops large in the board, then shrinks into its tier row (0.42 s) and its
chip lights.

## Beat map (what Claude writes)
- **One board beat for the whole ranking**: `"treatment": "overlay"`, `"kind": "tier"` (template `board`, variant
  `tier`), up to 12 items, ≤ 40 s.
- Each item: `text` = the words as said, `word` = its first word, `slot` = its tier (S, A, B, C, D, F; `params.tiers`
  for other names), `verdict` = the word number where the tier is said, when it is; `image` for a real picture.
- Outside the list: a hook graphic by 1.5 s, then face + captions, a supporting graphic at most every 25-30 s.
- Camera: M30 rules (punch cycle, A/B alternation on every join). Gates on (`audit.json`).

## Older jobs
Jobs that used this style before M31 keep working: the card, captions and colours are unchanged; only the camera rules
and the style gates are new (the gates run in `benefic audit --style-gates`).

Fonts: the pack's main and caption fonts come from your creator profile, which is not set up, so Inter stands in.
Playfair Display Italic (the pack's emphasis font) is in assets/fonts. The accent colour is Benefic's until you set
yours (profile.json "design.colors.accent").
