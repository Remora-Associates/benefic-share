# Tristan Jones reels: ref-4 to ref-6 breakdown summary

Source: 4 fps contact sheets of all three reels (23 sheets, all read), 10-30 fps strips at every hook, title exit,
graphic entrance and canvas move, and full-res frames measured with numpy (seam row, box edges and alpha, stroke
run-lengths, modal colours). Per-reel detail: `ref-4.json`, `ref-5.json` (layout A), `ref-6.json` (layout B).
All px are at 1080x1920.

## Same in all three reels
- **The split never changes.** One layout for the whole reel, no fullface cut-aways, no full-screen graphics, no
  B-roll over the speaker. Every change happens inside the graphics area.
- **The speaker is never zoomed.** Locked-off camera, no punch-ins, no shake. The only cuts are jump cuts that remove
  pauses (ref-4: 4, ref-5: 2, ref-6: 0). In A a jump cut often coincides with a hard graphic swap.
- **Caption font:** a tight neo-grotesk, semibold/bold (Instagram Sans / Inter / SF Pro class), white, no stroke,
  shadow or pop. ~59 px (A) / ~63 px (B). Hard swap per phrase chunk, ~0.1-0.2 s before the first word. Blank in pauses.
- **No CTA.** All three end on the payoff graphic and the last spoken word.
- **No sound design.** No whooshes, pops or dings at graphic changes. A is voice only; B maybe has a very quiet bed.
- **One mark per noun.** Each new noun or claim gets its own element (a box, a person, a check, a circle), landing
  on that word. Enumerations get one element each, staggered ~0.1-0.3 s.
- **Green = good / converted / winner** in both layouts (green CTA button, green check, green ellipse, "Unsuppressed",
  "Engaged", green circles in B). Red only appears in B, as the "no / this one" marker.

## Layout A: line-art split (ref-4, ref-5)
- **Speaker** on top, y 0-0.400 (0-768 px), full width, a medium shot of a landscape camera cropped to 1.41:1. Head
  centred, top of head at ~0.04-0.06 H.
- **Lower area** is flat `#080808`, with a hard seam at y = 0.400. No line, glow or gradient at the seam.
- **Title box** (first sentence only):
  - Look: white semibold text in a **black ~68% opacity box with square corners**, hugging the text (padding
    ~35 px side, ~22 px top). Text is the same size as the caption (~59 px).
  - Position: **bottom-anchored at y = 0.385**, so it overlaps the speaker's chest ~28 px above the seam. It grows
    upward for 2 lines (ref-5: "Black Friday tip 1: / Unsuppress Your List"; ref-4: "Does size matter??").
  - Timing: on from frame 0, then hard off at the first sentence break (4.47 s, 12.0 s). It never returns.
- **Caption:** centred at y = 0.454 (0.054 H below the seam), 2-5 words, up to ~0.62-0.75 W, wraps to 2 lines if
  needed. Punctuation kept ("than you think.", "My first tip,").
- **Graphics zone:** y 0.50-0.87, centred. Elements are top-aligned ~0.045 H under the caption.
- **Line art:**
  - Strokes: pure white, 4.5 px (0.004 W), a slight hand-drawn wobble (rough/Excalidraw-like). Inactive elements are
    `#484848`-`#525252` at the same width.
  - Fills: only green `#00A050` (strokes and checks) and `#00B852` (filled pills and buttons).
- **Grammar:** each sentence builds a small scene piece by piece, mutates it while he talks (recolour, add envelopes,
  walk a figure across, sweep with a broom, tick a calendar), then fades out in ~0.2 s before the next sentence's
  scene draws on.
- **Proof screenshots:** real Klaviyo or email screenshots cut in hard (no border, no shadow, square corners),
  usually on a speaker jump cut. They are annotated with a green hand-drawn ellipse or underline.

## Layout B: design split (ref-6), and how it relates to A
B is **A flipped and lightened**:
- **Graphic on top:** a light-grey whiteboard canvas `#EEEEEE` with a faint 43 px grid, y 0-0.453.
- **Caption bar at the seam:** a solid black bar `#020202`, y 0.453-0.567 (218 px), with the caption centred in it.
  The caption has 3-6 words on one line up to 0.93 W, lowercase, no punctuation.
- **Speaker below:** a phone selfie, y 0.567-1.0, almost no headroom, never zoomed.
- **What replaces A's pieces:**
  - The black void becomes the canvas.
  - Drawn line-art becomes **pasted real images** (logos, product-page screenshots, stock photos, cartoons, UI)
    annotated **live with a marker**: red `#A20A16` X's, underlines, loops and ticks, and green `#0A6024` circles and
    checks. A pen-nib cursor is visible.
  - The title box becomes a pasted black headline on the canvas.
  - A's fades become the canvas's own camera moves: pans (~0.5 s), scrolls (~0.4 s), a zoom-in reveal (~0.6 s), and
    a zoom-out then a hard cut.
- **It looks like a screen recording of a whiteboard app** (FigJam/Freeform), not keyframed graphics.

## Graphic vocabulary (every type seen)
1. **Outline icon badge** (ref-4 % ring): white outer circle 4.5 px + grey inner circle + bold glyph. Outer ring
   draws clockwise in 0.25 s, then the inner ring and glyph fade in over 0.1 s. A scaled-down copy draws next to it
   for "less" (size comparison).
2. **Labelled offer box** (5% off / 10% off, A / B): rounded rect (radius ~0.012 W), bold white label, optional faint
   input underline. The outline traces in ~0.2 s and the label fades grey to white. Pairs get a tiny grey "vs"
   between them. Rows get micro grey labels ("One brand").
3. **Device / UI wireframe** (phone, sign-up card, compose window, profile rows): white outline container draws on
   (0.25-0.35 s), then nested parts draw inside it one by one (card, field, header lines). The single filled element
   is the green CTA or status pill.
4. **Status pill** ("Live", "Unsuppressed"): filled `#00B852` rounded pill with dark text. It either pops (scale
   0.4 to 1.08 to 1.0 in 0.15 s) or flips from a grey outline to green fill, staggered 0.1 s.
5. **Person icon set**: circle head, torso and two leg blocks, ~4 px. Rows or columns pop in staggered 0.1 s.
   States: white (active), grey `#484848` (suppressed/disengaged), green (converted).
   - Recolour runs left to right, 0.1 s per figure.
   - Figures can hold an envelope, walk (2-3 stepped leg poses while translating), or be swept away.
   - A bracket line with a micro label sits under a group ("Suppressed" becomes "Unsuppressed" becomes
     "Re-engaged").
6. **Prop icons** acting on the people: broom (slides in, sweeps along the baseline), envelopes (fly on short arcs
   or drop onto a box, opening flap + rising letter), arrow cursor (moves and clicks, button brightens), loop circle
   with arrowheads (a cycle/ecosystem), luggage tag rotated -8 deg (Black Friday).
7. **Calendar / time strip**: outline draws, then a checkbox grid fills row by row, then ticks fill in sequence and
   the last one goes green. A month strip draws J...D boxes left to right.
8. **Typed text**: bold white copy typed character by character in sync with the spoken words, with a bar cursor
   (ref-5 "Hey, / By the way, we").
9. **Proof screenshot**: a real UI or email image hard-cut in, then annotated with a green ellipse or underline that
   draws in ~0.2-0.3 s.
10. **Reaction clip**: a meme video (ref-4 dachshund side-eye) hard-cut into the zone for a beat. Seen once.
11. **(B) Pasted image card + live marker**: images laid out on the canvas, marked with an X (2 strokes, ~0.25 s
    each), an underline (~0.3 s), a loop/ellipse (0.3-1.0 s), small ticks per item, or an arrow along a chart.
    Red = negate or point at; green = positive.
12. **(B) Canvas camera**: horizontal pan to the next topic, vertical scroll within a column, zoom-in reveal from
    ~40%, and zoom-out followed by a hard cut.

## Timing rules
- **Element density:**
  - A: one graphic event every ~2.1-2.3 s (~1 per 7-8 spoken words); a new scene every ~4.7 s (ref-4) to ~6.3 s
    (ref-5).
  - B: one marker or image event every ~2.6 s; a new canvas position every ~8 s.
- **Landing:**
  - A: an element starts drawing **0.1-0.25 s before** its word; the build finishes on or just after it. The first
    graphic starts at frame 0.
  - B's live marker lands within ±0.4 s of the noun and sometimes lags by up to ~0.5 s.
- **Scene changes:** at sentence boundaries. The old scene fades out in ~0.2 s, then the new one draws on the next
  frame. In A, a hard swap happens when the speaker jump-cuts at the same moment.
- **Title:** only for the first sentence (4.5-12 s), then gone for good.
- **Holds:** an element can hold 5+ s while the speaker restates it (ref-4 10% box). There is no new graphic for a
  repeated noun.
- **Captions:** A uses 2-5 words with punctuation; B uses 3-6 words without punctuation; both hard-swap.

## Blender recipe
- **Rig:** 1080x1920, ortho camera, 60 fps for A (30 for B).
  - A: speaker video plane at y 0-0.40, an emission plane `#080808` below, and the title as a text object on a black
    plane at 68% alpha with its bottom edge at y 0.385. Captions are best left to Benefic.
  - B: a big `#EEEEEE` canvas plane with a 43 px grid, a black bar plane at y 0.453-0.567, and the speaker plane below.
- **Line art (A):** Grease Pencil, white, thickness = 4.5 px at 1080 width, a small static Noise modifier for wobble.
  - Build modifier (Sequential, Grow): box 12 f, ring 15 f, phone 21 f, calendar 18 f plus a staggered grid.
  - Start 6-15 f before the word. Labels fade grey to white over 9 f after their container closes.
- **States:** one person or icon GP object instanced. Keyframe material colour white / `#484848` / `#00A050` with
  6 f stagger. Pills are filled `#00B852` and pop on a 0.4 to 1.08 to 1.0 scale over 9 f.
- **Motion:** stepped walk cycles, a linear broom sweep, envelopes on short arcs (18 f). Exits fade opacity over 12 f.
  Everything is flat and front-on: no 3D tilt, perspective, depth or shadows.
- **Screenshots and photos:** image planes cut in on one frame. Green or red GP marker strokes go on a layer above,
  with Build (X = 2 x 8 f, underline 9 f, loop 15-30 f).
- **B camera:** animate the camera, not the cards. Pan 15 f ease in-out, scroll 12 f, zoom-in reveal ortho scale
  2.5x to 1x over 18 f, zoom-out 8 f then cut. An optional pen-nib sprite rides the active stroke tip.
