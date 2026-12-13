# Storyboard: flap-reveal ("Old books, new inbox" opener, variant 2)

**For:** social media (Reels/TikTok/Shorts) · **Length:** 4.0 s @ 30 fps (120 f) · **Aspect:** 9:16
**Swappable per export:** front cover (same `books/<slug>/` folders as the arc throw). **Output:** transparent PNG sequence, no title (the user adds it in their editor), plus a preview mp4.
**Brief (2026-11-30):** "very similar to" the arc throw, but instead of rising and spinning the book flaps like a bird, then reveals itself, then falls flat down.
**v3 (2026-11-30): motion redone; see storyboard.png, filmstrip.png and animatic/ (the beat table below is v2 and is out of date).** Earlier status: v2 board (user notes on v1: replace the flat face-up fall with a clap and a natural spine-first fall), waiting for approval. Board: `storyboard.png` (from `storyboard.html`); stills from `stills.py`.

| # | Time / frames | What happens | Motion | Into next |
|---|---|---|---|---|
| 1 | 0.0-0.4 s · f1-12 | Empty frame, then the book flaps in from bottom-left, spine forward like a bird's body | Fast entry, banked into the climb | Already flapping |
| 2 | 0.4-0.75 s · f12-23 | Upstroke: wings sweep up, pale pages flash to camera | Slower stroke, slight glide/sink | Straight into the downstroke |
| 3 | 0.75-1.1 s · f23-33 | Downstroke: cover art faces camera, book surges up the arc | Quick strong stroke, lift on each beat | Straightens toward centre |
| 4 | 1.1-1.45 s · f33-44 | Last big flap at dead centre, coming toward camera, wings highest | Hover at the top of the beat | Wings come down and keep closing |
| 5 | 1.45-1.8 s · f44-54 | Clap and reveal: wings clap shut while the book swings upright to camera | One move (close + turn), fast in, eased out | Lands front-on, tiny overshoot |
| 6 | 1.8-2.9 s · f54-87 | **Hero (1.1 s, the longest beat):** front cover flat to camera, centre, largest. Glint sweep plus 4 stars | Tiny float, no hard stop | Covers start to open |
| 7 | 2.9-3.15 s · f87-95 | Last clap: covers puff open and clap shut, book turns slightly | Quick open, snappy close | The clap knocks it off balance |
| 8 | 3.15-3.5 s · f95-105 | Rolls over to the left, spine swinging down, starts to drop | Ease-in (gravity) | Keeps rolling until the spine points down |
| 9 | 3.5-4.0 s · f105-120 | Falls spine first like a real dropped book, covers drifting open from the air, still turning slightly; ends on an empty frame | Fastest, motion blur | Loops to beat 1 |

**Build notes (once approved):** new `templates/flap-reveal/` reusing `book_lib` + `arc_lib` (glint, stars, Hermite keys). The page block is split into two
halves hinged at the spine (`HINGE_F` / `HINGE_B`, as in `stills.py`). Wing angle, the bird-to-upright blend and the roll/tip are keyed per frame from `template.json`.
To fix in the build: the inner page faces blow out to white on the upstroke (beat 2), so tone down the pages there.
