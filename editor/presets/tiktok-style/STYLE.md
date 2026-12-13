# TikTok style (phrase-picture family)

The minimal baseline: a tight cut, TikTok outline captions, an optional boxed hook, and a plain picture now and then.
Built from the study notes (`docs/planning/edit-studio-study/C-reel-styles.md` §2 A), no pack code.
Say: **edit this as tiktok-style**.

## In words
The minimal TikTok edit: a tight cut that keeps its jumps, outlined two-line captions at one fixed spot, an optional boxed hook up top held to the end of the first sentence, and a plain picture above the head every 4-6 s for 1-3 s. No zooms.

## The beat map (Claude writes this)
- Mostly **face** beats. A **picture beat** every **4–6 s** (from start to start), each its own beat with ONE picture held
  **1.2–3 s** (the beat's words span ~0.6–2.4 s; the slot stays 0.6 s past the last word), **none in the first 0.8 s**, and with a hook none until the hook is gone (an above picture would sit under it).
- The slot, per picture:
  - `above` (the default): `{ "anchor": "overhead", "aspect": "580:340", "w": 580, "h": 340, "layout": "single", "style": "plain", "pictures": [{ "asset": "...", "from": <word> }] }`
    (from the top of the safe area down to the above-head line, never on the eyes)
  - `below`: `{ "anchor": "card-below", "aspect": "760:450", "w": 760, "h": 450, ... }` (under the captions, to the safe floor):
    only when the plan check says it fits (a big, low head leaves no room).
  - "Mix": choose per picture, above for things, below when the head is high in the frame.
- Plain rectangles, hard cut, real pictures of what is said (own library → asset hunt).

## The hook (gfx.json, optional)
`"hook": { "lines": ["Line one", "Line two"], "until": "sentence", "top": 0.078, "params": { "size": 75, "bracket": "(a smaller line)" } }`
= 1–2 lines of 75 px in rounded boxes hugging the text (variant default black-on-white tokens, or `"variant": "accent"`), the
optional bracket line 40 % smaller in inverted colours under them, the block's top at y 150, held to the end of the first
sentence. Lines ≤ 34 characters.

## Captions (design.json)
Look `tiktok`: 2 lines × 2–5 words (≤ 28 chars a line), 56 px (never over 60), the outline a ring of text-shadows (no
`-webkit-text-stroke`), never across a sentence end, never ending on the/to/and/my, full stops and commas dropped (?/! kept),
**one fixed spot**: the chin line. Fix a phrase with `captions.edits` (`|` breaks the line).

## Camera
None: no punch-ins, no word steps, no opener (moves.json rules on with every move off). The jumps show; that is the look.

## Gates (audit.json)
`joins: "none"` (the tight cut keeps its jumps on purpose); holds ≥ 0.5 s, the first picture by 6 s, text off the face,
every word captioned once; `sameKindMax` 99.

## Never
A picture in the first 0.8 s or under the hook, two pictures closer than ~4 s, a picture past the eyes, zooms, a hook over 2 lines.
