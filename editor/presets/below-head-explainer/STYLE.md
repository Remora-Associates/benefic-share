# Below-head explainer (phrase-picture family)

The overhead explainer's twin with the pictures UNDER the head: one-line captions on the chin line, a fixed 630×485 picture
box right under them. Built from the study notes (`docs/planning/edit-studio-study/C-reel-styles.md` §2 A), no pack code.
Say: **edit this as below-head-explainer**.

## In words
A fast news-style explainer with the pictures under the head: one-line white captions on the chin line and right under them a 630x485 box, every picture cropped to it, changing on every phrase; two quick punch-ins and a few word steps, the box hidden during every zoom.

## First: does it fit?
The box needs room under the chin captions. Write one picture beat and run `benefic plan`: if the slot is refused with
"under this style's 300 px minimum height: use overhead-explainer instead", **switch the job to overhead-explainer**
(`benefic preset <job> overhead-explainer`). A big, low head (chin line under ~62 % of the height) never fits.

## The beat map (Claude writes this)
- Almost every line is a **picture beat** (`treatment: "picture"`, M30 slots), up to ~10 s each, ≥ 0.5 s of clean face
  between slots.
- The slot, always the same:
  `"slot": { "anchor": "card-below", "aspect": "630:485", "w": 630, "minH": 300, "instead": "overhead-explainer", "layout": "single", "style": "plain", "hide_media_on_zoom": true, "onCut": true, "pictures": [...] }`
  = right under the caption card on the chin line, **every item cropped to the same box**, aimed with `fy` (faces and
  products: fy 0.3–0.45), bottom ≤ the 9:16 safe floor.
- **A new picture on the first word of every phrase**, holds 1.2–1.4 s; a phrase right after a cut always gets a new
  picture (it hides the jump). Literal, real pictures only (own library → asset hunt).
- No text graphics, no cards, no split screens.

## Captions (design.json)
`phrase-1-3`, one line, white bold, soft shadow, no outline, the phrase at once, **position `chin`** (the block's top on
the lowest chin + a gap, for the whole reel).

## Camera (moves.json, rules on)
No headroom frame, no opener, no push. 2–3 word steps (+5 %), 1–2 punch-ins of 15 % snapping back in 0.9 s, anchored on
the chin; the box is hidden during every zoom.

## Gates (audit.json)
As overhead-explainer: every MUST join hidden, holds ≥ 0.5 s (pictures too), first switch by 1.5 s, text off the face,
caption coverage; `sameKindMax` 99.

## Never
A box smaller than 300 px tall (use overhead-explainer); a box over the captions; pictures of different shapes; a picture
during a zoom.
