# Minimal YouTube

**Built** (M31). A quiet long-form YouTube edit: "no motion graphics: text on a black screen, real pictures easing in beside the speaker, punch-ins held over the passages they push, and a slow zoom." No SFX, no music unless the setup asks (25 dB under), no burned captions (the SRT still comes out). 16:9.

## In words
A quiet long-form YouTube edit: a few words on black while you keep talking, real pictures beside you for what you name, punch-ins held over the passages you push, a slow zoom over still minutes; no motion graphics, no SFX, no burned captions.

## The grammar (beat-map step)
Most of the video is the face, and that is the style. Only three things ever change the screen:

1. **Text on black** (`"treatment": "fullscreen", "kind": "blackout", "layout": "full"`). A hard cut to black with **a few words** while the voice carries on: **2-5 s**, 1-3 short lines, each item on its word.
   - Use it for: the hook's key words in the first 3 s; a quote, **word for word**, with the attribution in gfx.json `"sub": "Eugene Schwartz"`; the two or three words the whole video turns on; a short outline said in under ~8 s.
   - **Never a sentence of narration restated.** Never two in the same 30 s. Score 4-5 only (it hides the face).
   - The items are the spoken words, exactly (no paraphrase): the check-page refuses a number that isn't said.
2. **Pictures beside the speaker** for every named book, person, video, company or place (`"treatment": "picture"`, slot `anchor: "side"`, `layout: "single"`, aspect `3:4` for a book or a person, `16:9` for a screen or a place). Each picture holds **3-8 s** (the style's minPictureHold 3, maxPictureDur 8). The real thing only: your library (`benefic broll search`), then the asset hunt; **never invent a picture of a real thing**. Nothing real found: leave the face.
3. **The camera** (no beat-map work: `benefic moves <job> --suggest --replace` does it from the style's moves.json):
   - a **held punch-in** (10 %) over each loud passage (`analysis/energy.json`: a sentence ≥ 2.5 dB over the minute around it, neighbours joined into 2-22 s passages; a levelled voice falls back to 1 dB and says so). Hard in on the first word (on the cut before it), hard out after the last (on the next cut). 4-20 s, about one a minute, ≥ 8 s apart. **Loudness is a hint, not a decision**: read each passage; one that isn't emphasis goes with gfx.json `"held": { "drop": [k] }`.
   - a gentle **5 % framing toggle** on every MUST-hide join (inside a held punch it toggles 10 / 15 %);
   - a **slow zoom** over any stretch longer than a minute with no camera event: 7 % over 1 min up to 10 % over 2.5 min, ending only where the next event or a cover hides the reset.

## Pacing
- First 30 s: a change every 3-6 s, the first inside 3 s (text on black or the held punch).
- After that: a text screen or a picture every 30-60 s at most; long plain stretches are right (mark a face stretch over 75 s `left_alone` with its why).
- Text on black and pictures are the only graphic kinds, so the same kind may come twice in a row (audit sameKindMax 2).

## Never
- No cards, boards, lower thirds, emoji, stickers, SFX, risers, burned captions.
- No punch cycle, opener blur or word steps (moves.json turns them off).
- No paraphrased text on black.
