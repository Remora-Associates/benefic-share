# Overhead explainer (phrase-picture family)

A fast "news explainer": one real picture or clip at a time ABOVE the head, captions sitting on the hair. Built from the
study notes (`docs/planning/edit-studio-study/C-reel-styles.md` §2 A), no pack code. Say: **edit this as overhead-explainer**.

## In words
A fast news-style explainer: one real picture at a time above the head, bottom-anchored in its own shape, a new one on the first word of every phrase (~1.3 s each); 1-3 word white captions sitting on the hair; two quick punch-ins and a few word steps, the picture hidden during every zoom.

## The beat map (Claude writes this)
- Almost every line is a **picture beat** (`treatment: "picture"`, M30 slots). One slot = up to ~10 s of the cut (ceiling
  `maxPictureDur` 12 incl. the 0.15 s tail); leave ≥ 0.5 s of clean face before the next slot (`minCleanGap`), so the box blinks
  off for a moment between slots, never flickers.
- The slot, always the same:
  `"slot": { "anchor": "overhead", "aspect": "auto", "w": 570, "h": 340, "layout": "single", "style": "plain", "hide_media_on_zoom": true, "onCut": true, "pictures": [...] }`
  = bottom-anchored on the above-head line, growing upward to each picture's own shape (landscape ~570×320, square 340,
  portrait ~230×340), hard cut in and out, square corners, no shadow, no motion.
- **A new picture on the first word of every phrase** ("which / then / and / now", or a new name): `from` = the word that
  starts a caption phrase (the picture snaps to the phrase start anyway). Holds **1.2–1.4 s** (0.8–2.1, never much over 3).
  A phrase that starts right after a cut always gets a new picture: that hides the jump.
- Pictures are **literal and real, never a metaphor**: the brand, the product, the place, the book, the person named.
  Order: the user's own folders/library (`lib:<id>`) → the asset hunt (`"query"`, then `benefic assets <job> --beat <id>`)
  → a rebuilt UI (M24 interface kits as a graphic beat instead).
- No text graphics, no cards, no split screens: the pictures and the captions are the whole style.

## Captions (design.json)
`phrase-1-3`: 1–3 words (avg 2, ≤ 16 chars), one line, white bold with a soft shadow, no outline, the phrase at once,
**position `hair`** = the block's top just under the above-head line for the whole reel, the picture right above it.

## Camera (moves.json, rules on)
- 2–3 **word steps** (+5 % on a stressed word, then back), 1–2 **punch-ins** of 15 % that snap back in 0.9 s (`punchMax` 2,
  `punchLen` 0.9, on the most visible joins), **no** opener, no drift, at most one eased push (the rules plan none).
- **The picture is hidden during every zoom** (punch, push and word step; slots do it).
- Zooms anchor on the chin line. **No headroom** (head top above y 490 at 1920): the pinned-top push (`headroom`: headTop
  0.255, max 1.3, × the biggest zoom ≤ 1.30) moves the person down to make room for the picture.

## Gates (audit.json)
Every MUST join hidden (a picture cutting in on it, a punch, a step), every landed state and every picture window ≥ 0.5 s,
the first switch by 1.5 s, text off the face, every word captioned once. `sameKindMax` 99: one slot after another IS the style.

## Never
A picture on the face; a picture held over ~3 s; a picture visible during a zoom; the same picture twice in a row; a box under
the caption line; more than 2 punch-ins.
