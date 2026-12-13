# Tristan Jones

**Status: draft** (measured + 18 reels broken down frame by frame 2026-12-04; T1 done, engine + graphics not built: BUILD-PLAN.md). Reference: Df0vb2_CFY0.mp4, Df2G2rni8jK.mp4, DfkLVkkCC1q.mp4, Dfmn-xoiXzu.mp4, DfzUYwwiLaP.mp4, DcgPMRfCRee.mp4, DdpT03Niy-B.mp4, DesSFlECBXA.mp4, DfmQducCqJG.mp4, Db3w9qqCY0l.mp4, Db8sVOeCQTk.mp4, DbTm68hiYZG.mp4, Dc8xRVVifPQ.mp4, DcCQVa7idWV.mp4, Dcd1o1EiJle.mp4, DdxKBOYCHLI.mp4, Df6suvcig-E.mp4, DgiPd8joVFn.mp4

## In words
_Written 2026-12-04 from 18 reels broken down frame by frame (`analysts/breakdown/ref-*.json` + 6 summaries), the key
numbers re-measured on full-res frames. Which reel is which: `reference/REFS.md`. The user chose 2026-12-04: **layout A is
the style; B and C are secondary layouts; montage / vlog / one-offs are not built.**_

**The idea:** an email designer explaining one tip while a quick doodle of exactly what he says draws itself underneath
him. Plain, honest, no hype: no music, no sound effects, no CTA, no zooms. The graphics do all the work, and green always
means "this is the good outcome".

### Layout A: line-art split (the style; his newest series, e.g. "Black Friday tip 2: The Postman Email")
- **One fixed split for the whole reel.** The speaker's footage fills **y 0-768 at full width** (a landscape shot cropped
  ~1.41:1, head top at 4-6 % of the height, locked off, never zoomed). Below: **flat #080808** to the bottom, a hard seam
  with no line or gradient. No face, B-roll or full-screen layouts; only 1-4 jump cuts per reel, and **every jump cut lands
  on a graphic change**.
- **Title box (the hook only):** white Inter-class semibold ~60 px in a **square black box at ~80 % opacity** hugging the
  text (pad ~32/22 px), **bottom edge fixed at y 735** over his chest, growing upward for 2 lines. Series format
  `Black Friday tip 2:` / `The Postman Email`, or one claim `Better Pop-up = Lower CAC`. On at frame 0, no animation,
  **hard off at the first sentence break / first jump cut (4.5-12 s), never returns.**
- **Caption:** one line centred at **y 0.455**, just under the seam: white semibold ~60 px, no stroke / shadow / box,
  2-5 words as spoken (punctuation kept, digits), hard swap per phrase, blank in pauses.
- **Graphics field (y 940-1650):** **white hand-drawn line art, 3.5 px**, slightly wobbly (imperfect corners, overshooting
  ends), flat 2D, no shading, no perspective, no glow. Grey #484848-#525252 = inactive. **Green #00B951 is the only accent**
  (fills, ticks, recoloured people, an ellipse on proof); **red #CC3742 only as an X** over the bad option.
- **How it moves (25 fps animation inside a 60 fps file):** strokes **draw on one after another with ease-out** (fast start,
  slow tail): an outline 0.2-0.35 s, a whole scene 0.5-1 s; fills and colour states switch in 1-3 frames; list items
  stagger ~0.1 s; pills pop 0.4→1.08→1.0 in 0.15 s. While he talks the scene **changes state** (people recolour left to
  right, envelopes fly in, a figure walks, a broom sweeps, a calendar ticks). At the sentence break it **fades out in
  ~0.2 s** and the next scene draws on.
- **Proof:** a real screenshot (Klaviyo, an email, a pop-up, a Shopify chart) **slides in from the right in 0.1-0.17 s**,
  usually on a jump cut, then gets a **green hand-drawn ellipse or underline** (or a red X). No border, no shadow.

**Planning a script (what Claude does for every reel):**
1. The **title** = the series line + the tip's name (or one short claim). Shown for the first sentence only.
2. **One scene per sentence** (~13 words, a new scene every 3.8-6 s). The scene is a simple metaphor of the sentence:
   people = the list / customers, an envelope = an email, a phone or window wireframe = a pop-up / an inbox, a shopfront =
   the brand, a calendar = timing, a tag / £ coins = money and offers.
3. **Every noun or number said gets drawn**, starting ~0.1 s (max 0.25 s) before its word; something new every 0.7-2.3 s.
   The "good" beat turns green on its word; the "bad" option gets a red X on its word. A repeated noun gets nothing new.
4. **Prove it:** at least one real screenshot per reel, sliding in on a jump cut, marked green.
5. **No CTA, no end card:** end 0.3-0.5 s after the last word on the payoff graphic.

**Graphic vocabulary (11 types; anatomy + recipe in `analysts/breakdown/ref-1-3.summary.md` and `ref-4-6.summary.md`):**
doodle metaphor scene (postman + door, house, shopfront, stick figure + wallet) · device / UI wireframe (phone, sign-up
card, email window, compose box, ad card) · green state change / status pill ("Sale", "Live", "Unsuppressed") · red X ·
person-icon population (rows / grids that pop in, recolour, carry envelopes, walk off, get swept) · props (broom, envelope,
cursor click, loop arrows, luggage tag) · price tag / "%" / "£" coins falling · arrow → green "=" · outline icon badge and
labelled offer boxes ("5% off" vs "10% off", A / B) · calendar / month strip / checkbox grid · typed text with a bar
cursor · real screenshot + green ellipse · big "£" glyph.

### Layout B: design split (secondary: "POV: emails your customers actually read", re-designs, Patagonia whiteboard)
- The frame is split in two at a hard seam: **the design half is a real screen recording** (Figma with its UI, cursor and
  selection boxes left in, sped up and cut every 0.27-0.7 s top to bottom with a zoom-out to the whole email every 3-4 s;
  or a whiteboard canvas #EEEEEE with a faint 43 px grid where real images are marked live with a red #A20A16 / green
  #0A6024 pen). The speaker half is one take (on top, seam y 0.32; or below, seam y 0.45-0.49).
- A **label on the seam**: "POV: …" in a black rounded box (r ~18, white bold ~46 px) or "re-designing an email for X"
  (square, black ~74 %), or a solid black caption bar (lowercase, no punctuation). On from frame 0, never animates.
- Payoff: the finished email in a **flat iPhone mockup on white**, momentum scrolls (1.1-1.4 s, ease-in 0.4 s, long
  ease-out, motion blur). Music only here, under a silent build.

### Layout C: selfie + title box (secondary: older and walk-and-talk reels)
- A phone selfie (often walking outdoors, or locked off at a desk), hard jump cuts on sentence ends (2-7 a minute), pauses
  left in, no captions in the older reels, phone-app auto captions low (y ~0.78) in the newest.
- **Title box** in the phone app's own text style: each line in its own rounded black box (r ~15) joined by concave corners,
  white semibold ~60 px, sentence case, at y 0.12-0.26, often ending with an emoji 📈; an optional line under it in white
  with a thin outline: `(Tweak your discount codes)` / `*exact playbook at 46 seconds*`. Only during the hook.
- **Proof cards pop on and off on a single frame** (no animation, no shadow, r 12-18) in the headroom above his head, on the
  word that names them, held for the whole point; he **points at the empty spot just before** a card appears. The newest
  reels cut him out so logos / screenshots sit **behind his head**; checklist chips (dark translucent, green #02BF72 tick)
  stack one per criterion; a comment-reply sticker opens a reply reel; a numbered list (1.-29.) fills item by item.

### Not built (studied only, `reference/other/`)
Email montages (fanned / scrolling 3D email designs over B-roll), the event vlog, the 360p collage, the garden reel.

## Measured
| | |
|---|---|
| Format | 9:16, 1440×2560, 60 fps, 38.47 s |
| Pacing | 2 cuts (5.1/min, median shot 10.1 s) [ffmpeg scdet: 1, 50 % of ours confirmed], 210 words/min, 15.7 pauses/min |
| Captions | centre at 46% of the height (10-90%: 46-46%), ~44px, on 100% of frames, 60.8 changes/min (~15 words per phrase, words appear as spoken), outline/box null, yellow 0 |
| Colour | luma 96.8, saturation 28.9 (0.3 of the brightness), white balance 3.5% warm, contrast 192.4, clipped 2.1%, crushed 0.8% |
| Sound | -14.1 LUFS, music not detected, SFX ~4.9/min (onsets in pauses) |

## Not reproduced yet
_Effects the engine cannot do yet; each is a milestone in `BUILD-PLAN.md`._
- Layout A split frame (speaker plate cropped into y 0-768 + the lower field) → T2.
- The line-art kit (sequential ease-out draw-on of wobbly strokes, state changes, populations, props) → T3 (Benefic) and
  `BLENDER-SPEC.md` (Blender).
- Screenshot slide-in from the right + hand-drawn green ellipse / underline → T3.
- Layout B (design half from a screen recording, seam label, phone-mockup momentum scroll) → T5.
- Layout C (phone-app title box with joined line boxes, single-frame proof cards, behind-the-head overlays) → T5.

<!-- study:start (benefic style: rewritten on every study) -->
## Study of 18 reels (2026-12-04)

Reels: ref-1 Df0vb2_CFY0.mp4, ref-2 Df2G2rni8jK.mp4, ref-3 DfkLVkkCC1q.mp4, ref-4 Dfmn-xoiXzu.mp4, ref-5 DfzUYwwiLaP.mp4, ref-6 DcgPMRfCRee.mp4, ref-7 DdpT03Niy-B.mp4, ref-8 DesSFlECBXA.mp4, ref-9 DfmQducCqJG.mp4, ref-10 Db3w9qqCY0l.mp4, ref-11 Db8sVOeCQTk.mp4, ref-12 DbTm68hiYZG.mp4, ref-13 Dc8xRVVifPQ.mp4, ref-14 DcCQVa7idWV.mp4, ref-15 Dcd1o1EiJle.mp4, ref-16 DdxKBOYCHLI.mp4, ref-17 Df6suvcig-E.mp4, ref-18 DgiPd8joVFn.mp4

### What most reels do
| | Majority |
|---|---|
| length (s) | 56.31 |
| cuts per minute | 5.1 |
| median shot (s) | 10.1 |
| words per minute | 210 |
| caption centre (share of height) | 0.456 |
| caption size (px at 1080) | 44 |
| words per caption | 10.9 |
| colourfulness (satRatio) | 0.302 |
| white balance (% warm) | 3.55 |
| SFX per minute | 4.9 |
| burnt-in captions | yes (13 of 18) |
| caption words appear as spoken | yes (9 of 13) |
| a music bed | yes (6 of 7) |

### The first 3 seconds
| | Majority |
|---|---|
| cuts in the first 3 s | 0 |
| first word at (s) | 0.17 |
| words in the first 3 s | 10 |
| captions on screen from the first second | yes (13 of 18) |

### Exceptions (the reels that break the pattern)
- **ref-16 DdxKBOYCHLI.mp4**: length (s) 103.75 (most: 56.31)
- **ref-7 DdpT03Niy-B.mp4**: cuts per minute 54.9 (most: 5.1)
- **ref-8 DesSFlECBXA.mp4**: cuts per minute 87.2 (most: 5.1)
- **ref-9 DfmQducCqJG.mp4**: cuts per minute 66.4 (most: 5.1)
- **ref-15 Dcd1o1EiJle.mp4**: cuts per minute 56.2 (most: 5.1)
- **ref-18 DgiPd8joVFn.mp4**: cuts per minute 12.8 (most: 5.1)
- **ref-2 Df2G2rni8jK.mp4**: median shot (s) 36.97 (most: 10.1)
- **ref-7 DdpT03Niy-B.mp4**: median shot (s) 0.5 (most: 10.1)
- **ref-8 DesSFlECBXA.mp4**: median shot (s) 0.6 (most: 10.1)
- **ref-9 DfmQducCqJG.mp4**: median shot (s) 0.57 (most: 10.1)
- **ref-11 Db8sVOeCQTk.mp4**: median shot (s) 18.2 (most: 10.1)
- **ref-12 DbTm68hiYZG.mp4**: median shot (s) 21.9 (most: 10.1)
- **ref-15 Dcd1o1EiJle.mp4**: median shot (s) 0.77 (most: 10.1)
- **ref-16 DdxKBOYCHLI.mp4**: median shot (s) 27.33 (most: 10.1)
- **ref-17 Df6suvcig-E.mp4**: median shot (s) 3.33 (most: 10.1)
- **ref-18 DgiPd8joVFn.mp4**: median shot (s) 4.9 (most: 10.1)
- **ref-7 DdpT03Niy-B.mp4**: words per minute 96 (most: 210)
- **ref-9 DfmQducCqJG.mp4**: words per minute 295 (most: 210)
- **ref-17 Df6suvcig-E.mp4**: words per minute 275 (most: 210)
- **ref-8 DesSFlECBXA.mp4**: caption centre (share of height) 0.19 (most: 0.46)
- **ref-9 DfmQducCqJG.mp4**: caption centre (share of height) 0.23 (most: 0.46)
- **ref-15 Dcd1o1EiJle.mp4**: caption centre (share of height) 0.34 (most: 0.46)
- **ref-16 DdxKBOYCHLI.mp4**: caption centre (share of height) 0.78 (most: 0.46)
- **ref-17 Df6suvcig-E.mp4**: caption centre (share of height) 0.75 (most: 0.46)
- **ref-18 DgiPd8joVFn.mp4**: caption centre (share of height) 0.78 (most: 0.46)
- **ref-8 DesSFlECBXA.mp4**: caption size (px at 1080) 98 (most: 44)
- **ref-17 Df6suvcig-E.mp4**: caption size (px at 1080) 62 (most: 44)
- **ref-7 DdpT03Niy-B.mp4**: words per caption 1.8 (most: 10.9)
- **ref-9 DfmQducCqJG.mp4**: words per caption 2.3 (most: 10.9)
- **ref-15 Dcd1o1EiJle.mp4**: words per caption 3.8 (most: 10.9)
- **ref-18 DgiPd8joVFn.mp4**: words per caption 24.1 (most: 10.9)
- **ref-3 DfkLVkkCC1q.mp4**: colourfulness (satRatio) 0.15 (most: 0.3)
- **ref-4 Dfmn-xoiXzu.mp4**: colourfulness (satRatio) 0.14 (most: 0.3)
- **ref-6 DcgPMRfCRee.mp4**: colourfulness (satRatio) 0.14 (most: 0.3)
- **ref-7 DdpT03Niy-B.mp4**: colourfulness (satRatio) 0.12 (most: 0.3)
- **ref-9 DfmQducCqJG.mp4**: colourfulness (satRatio) 0.15 (most: 0.3)
- **ref-10 Db3w9qqCY0l.mp4**: colourfulness (satRatio) 0.49 (most: 0.3)
- **ref-11 Db8sVOeCQTk.mp4**: colourfulness (satRatio) 0.41 (most: 0.3)
- **ref-14 DcCQVa7idWV.mp4**: colourfulness (satRatio) 0.45 (most: 0.3)
- **ref-17 Df6suvcig-E.mp4**: colourfulness (satRatio) 0.57 (most: 0.3)
- **ref-1 Df0vb2_CFY0.mp4**: white balance (% warm) 10.79 (most: 3.55)
- **ref-2 Df2G2rni8jK.mp4**: white balance (% warm) 10.31 (most: 3.55)
- **ref-5 DfzUYwwiLaP.mp4**: white balance (% warm) 10.77 (most: 3.55)
- **ref-16 DdxKBOYCHLI.mp4**: white balance (% warm) -2.69 (most: 3.55)
- **ref-18 DgiPd8joVFn.mp4**: white balance (% warm) 10.11 (most: 3.55)
- **ref-7 DdpT03Niy-B.mp4**: SFX per minute 57.2 (most: 4.9)
- **ref-14 DcCQVa7idWV.mp4**: SFX per minute 0.8 (most: 4.9)
- **ref-16 DdxKBOYCHLI.mp4**: SFX per minute 1.2 (most: 4.9)
- **ref-10 Db3w9qqCY0l.mp4**: no burnt-in captions (13 of 18 have)
- **ref-11 Db8sVOeCQTk.mp4**: no burnt-in captions (13 of 18 have)
- **ref-12 DbTm68hiYZG.mp4**: no burnt-in captions (13 of 18 have)
- **ref-13 Dc8xRVVifPQ.mp4**: no burnt-in captions (13 of 18 have)
- **ref-14 DcCQVa7idWV.mp4**: no burnt-in captions (13 of 18 have)
- **ref-7 DdpT03Niy-B.mp4**: no caption words appear as spoken (9 of 13 have)
- **ref-8 DesSFlECBXA.mp4**: no caption words appear as spoken (9 of 13 have)
- **ref-9 DfmQducCqJG.mp4**: no caption words appear as spoken (9 of 13 have)
- **ref-15 Dcd1o1EiJle.mp4**: no caption words appear as spoken (9 of 13 have)
- **ref-10 Db3w9qqCY0l.mp4**: no a music bed (6 of 7 have)
- **ref-8 DesSFlECBXA.mp4**: cuts in the first 3 s 2 (most: 0)
- **ref-9 DfmQducCqJG.mp4**: cuts in the first 3 s 5 (most: 0)
- **ref-15 Dcd1o1EiJle.mp4**: cuts in the first 3 s 2 (most: 0)
- **ref-9 DfmQducCqJG.mp4**: first word at (s) 3.42 (most: 0.17)
- **ref-8 DesSFlECBXA.mp4**: words in the first 3 s 0 (most: 10)
- **ref-9 DfmQducCqJG.mp4**: words in the first 3 s 0 (most: 10)
- **ref-13 Dc8xRVVifPQ.mp4**: words in the first 3 s 5 (most: 10)

### 3 things that make it different
1. median shot (s): 10.1 (more than usual: ~4.72, 2 studied styles)
2. words per caption: 10.9 (more than usual: ~6.5, 2 studied styles)
3. cuts per minute: 5.1 (less than usual: ~21.4, 2 studied styles)

_Measured. Claude checks these against the sheets (reference/*-sheet.jpg, *-hook.jpg) and fixes anything the frames disagree with._
<!-- study:end -->

## Standing rules
_Dated; a re-study adds, never rewrites. Change one only on the user's word (then date the change)._
- (2026-12-04) Captions on, centred at 46 % of the height, about 11 words each, words appear as spoken.
- (2026-12-04) About 5 cuts a minute (median shot 10.1 s).
- (2026-12-04) Talks at about 210 words a minute.
- (2026-12-04) First word by 0.17 s, 0 cut(s) in the first 3 s, captions from the first second.
- (2026-12-04) A music bed under the voice.
