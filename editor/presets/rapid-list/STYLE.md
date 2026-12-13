# Rapid list

**Built** (M31, board family, 9:16). Rebuilt from the study notes on the pack's rapid-list; no pack code.

## In words
"N things for your Y", read fast. A numbered list sits on the footage with **every number on screen from its first
frame and every name blank** (the open loop). Each name **hard-pops on its first word** (no card, no slide), about
**0.9 s an item** (0.7-1.1). A **9:16 example card** beside the list swaps to each item as it is said (its picture,
or its number and name on the accent). At 20+ items the list goes to **two columns** (rows pre-sized so the numbers
never move) with the card below. A title on top (words actually said). **No captions: the list is the captions.**
The ending: the card grows into a **blurred "full list" document** (the lead magnet), then a **comment-box pill**
rises and the **KEYWORD types** in, with a purple send button.

## Beat map (what Claude writes)
- **One board beat for the list and its ending**: `"treatment": "overlay"`, `"kind": "rapid_list"` (template `board`,
  variant `rapid`), ≤ 60 s, up to 50 items + the ending.
- Each item: `text` = the words as said (1-4 words), `word` = its first word. Numbers follow the spoken order (or
  `slot` = a number).
- The ending: one last item with `"slot": "cta"`, `text` = the keyword exactly as said ("swipe"), `word` = where it
  is said ("comment **swipe**"). End the beat ~2 s after it so the keyword finishes typing.
- `gfx.json` `"title"` = the list's name as said; `image` per item only for a real picture.
- Outside the list: a hook graphic by 1.5 s; captions stay off for the whole reel (`design.json`).

## Sound and camera
A tick per item, never a whoosh per item. Camera rules: 8/8/12 % punches alternating on every join, no word steps.

## Never
Invented items or keywords; a name before its word; captions; a list slower than ~1.5 s an item (that's a numbered
board, not a rapid list: use kind `numbered`).
