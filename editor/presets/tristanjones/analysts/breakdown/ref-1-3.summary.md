# Tristan Jones reels: ref-1 to ref-3 breakdown summary (layout A, line-art split)

Source: 4 fps contact sheets of all three reels (19 sheets, all read), 15/30 fps strips at every hook, cut,
screenshot entrance, fill and X, full-res frames measured with numpy, a 60 fps frame-difference scan, and the WAV
speech onsets. Per-reel detail: `ref-1.json`, `ref-2.json`, `ref-3.json`. px are at 1080x1920 (source is 1440x2560).

## Same in all three reels
- **One fixed layout, never changes.** Speaker footage fills y 0-0.400 (0-768 px), full width. Below is flat
  #080808 for the rest of the reel. The seam is a hard edge with no line, gradient or radius. No fullface shots, no
  B-roll layout and no full-screen graphics. Measured at row 1024/2560 in every frame.
- **Speaker panel is static:** locked-off camera, no zooms, punch-ins, shake or slow push. It has only 1-3 jump cuts
  per reel (small reframes), and **every jump cut lands on a graphic change.**
- **Title box** (top of the reel only):
  - Sits over the speaker's chest, centred, bottom edge fixed at y 0.385 (740 px, 28 px above the seam). It grows
    upward with more lines.
  - Square corners, ~#1B1B1B at ~88% opacity, ~22 px vertical / ~30 px horizontal padding. The box hugs the text width.
  - White medium/semibold grotesk, cap height 42 px, line pitch 64 px.
  - Text: `Black Friday tip 2:` / `The Postman Email` (series format, lower-case "tip", colon), or one line
    `Better Pop-up = Lower CAC`.
  - **No entrance animation** (on at frame 0). **Removed on the first or second jump cut (8.4-10.1 s)** and never
    comes back.
- **Caption:**
  - One line, centred at y 0.456 (876 px), in the black area just under the seam.
  - White #FFFFFF semibold grotesk with a very large x-height (x/cap ≈ 0.77; Inter Display-like), cap ≈ 44 px.
  - No stroke, shadow or box.
  - 2-5 words (usually 3-4), cased and punctuated as spoken ("gonna", "wanna"). Numbers are digits.
  - Hard swap per phrase, with no pop or highlight. Blank in pauses.
- **Graphics zone:** y 0.49-0.86 (940-1650 px). Nothing overlaps the speaker or the caption.
- **Palette** (sampled):

  | Colour | Hex | Used for |
  |---|---|---|
  | Background | #080808 | Lower area |
  | White | #FFFFFF | Line art, text |
  | Grey | #505252 | Secondary strokes |
  | Ground line | #595959 | Soft |
  | Grey labels | ~#6E6E6E | Small labels |
  | Green | **#00B951** | Only accent: fills, "good" outcome |
  | Red | **#CC3742-#E04745** | Only for X strike-outs |

  No other colours, except the real screenshots.
- **Draw style:**
  - Hand-drawn, slightly wobbly white outline doodles (3 px main strokes, 2 px details) with imperfect corners and
    overshooting ends (cap brim, ellipse).
  - Pictogram people (round head, square torso, legs). Flat 2D, no perspective, no shading, and lines do not "boil".
- **Animation engine:**
  - The edit is a **25 fps timeline** delivered at 60 fps (picture changes every 2-3 frames).
  - Strokes build **sequentially by draw-on with ease-out** (fast start, slow tail). One outline takes 0.2-0.3 s;
    a whole scene builds in 0.5-1.0 s.
  - Fills switch on in 1-3 frames.
- **Scene logic:** each scene accumulates elements as they are named. It swaps out with a 2-8 frame
  fade/clear, or a push/slide when a real screenshot comes in.
- **Real screenshots** (an email, a pop-up, a Shopify chart) are dropped in to prove a point.
  - They **slide in from the right in 0.1-0.17 s** (ease-out), often pushing the doodle out left or over a dimmed
    previous screenshot.
  - Marked up with a green hand-drawn ellipse or underline, or a red X.
- **Sound:** speech only. No music and no visible SFX. -14 LUFS.
- **No CTA, no end card:** each reel ends 0.3-0.5 s after the last word, on the payoff graphic (ref-3 dims it).

## What differs
- **Set:** ref-1/2 were shot the same day (cap, white tee, kitchen wall, laptop), with more headroom. ref-3 is an
  evening room (hoodie, podcast mic, lamp), a tighter head-and-shoulders shot, and darker footage. The split, the
  title and the graphics are identical, so the template does not depend on the shoot.
- **Title:** 2-line series title (ref-1/2) vs 1-line claim with "=" (ref-3). The title survives one cut in ref-3
  (5.07) and goes at the next (8.37).
- **Hook graphic:**
  - ref-1 opens on a carried-over calendar (it is cut from a longer series video and starts mid-sentence).
  - ref-2 starts tracing a phone at frame 2, before any word.
  - ref-3 keeps the zone **empty for 1.25 s** until the first number ("50,000").
- **Screenshot share:** ref-1 has 1 screenshot, ref-2 has 2, ref-3 has 4 of 7 scenes (data-heavy topic).
- **Red value:** #CC3742 (ref-1/2, thinner X) vs #E04745 (ref-3, thicker X). Probably one swatch.
- **Caption sync:** ref-1/3 captions sit 0-0.2 s ahead of whisper. In ref-2, captions and graphics lead the voice by
  ~0.3 s throughout (confirmed by the speech-energy onset).

## Graphic vocabulary (every type seen)
1. **Doodle scene / metaphor** (postman + door, house + card, stick figure + wallet, storefront):
   - Anatomy: white 3 px wobbly outlines on a grey soft ground line, small grey labels.
   - Recipe: ground line first, L→R; then big outlines traced one by one; then details; ~0.1-0.2 s per stroke, ease-out.
2. **Device wireframe** (phone pop-up, email window, ad card):
   - Anatomy: rounded-rect outline (phone r≈25 px), inner screen rect, 2 thin "text" lines, a field rect and a pill
     button. Email window: top bar with 3 dots and grey text lines.
   - Recipe: outline as one continuous clockwise stroke (0.25-0.4 s), then the inside parts. Text lines can "type"
     L→R with a blinking green cursor.
3. **Green state change** (the "good" beat):
   - Anatomy: an outline gets a solid #00B951 fill with black bold text ("Sale", "Sitewide sale", "Biggest sale",
     "Sign up"), or white strokes recolour green (people, lines, envelope). Labels go green ("Tomorrow",
     "Everyone else", "Your list").
   - Recipe: 1-3 frame switch, landing on the word.
4. **Red X strike-out:**
   - Anatomy: two diagonal red strokes, ~4-5 px, over a whole element (screenshot, phone, wallet, ad card, excluded
     people). The struck element often dims to grey.
   - Recipe: stroke 1 then stroke 2, ~0.1 s each, landing on the negative word ("exclude", "discount", "possible",
     "retargeting").
5. **Pictogram population:**
   - Anatomy: rows or grids of person icons (fan tree from an envelope, 8x3 grid, 10x10 grid, crowd, queue).
   - Recipe: pop in staggered (~1 icon per 1-2 frames at 25 fps, row by row). Then a subset converts: green plus a
     small envelope above the head, in random order. The rest may walk off. Converted people can fall into an
     envelope or walk into a green door.
6. **Price tag:**
   - Anatomy: a tilted tag with a hole. Green fill with "%", or a white outline with "£", or a green outline with
     "35% off".
   - Recipe: pops at an element's corner. It can travel into a phone (0.6 s ease-in-out) and become text.
7. **Money motion:**
   - Anatomy: small "£" coins (a circle with £).
   - Recipe: coins fall out of a wallet or ad card with gravity, or loop out of shopping bags on curved arrows
     (money leaving).
8. **Arrow / equals connector:**
   - Anatomy: a short white arrow between two objects (store → phone, house → tag). It can be replaced by a green "=".
   - Recipe: drawn L→R.
9. **Real screenshot card:**
   - Anatomy: full-colour UI capture, square (or ~8 px) corners, no border or shadow, ~0.68-0.87 W.
   - Recipe: slide in from the right in 0.1-0.17 s on a jump cut or a new sentence. Then mark it up with a green
     ellipse (one loose overshooting stroke, ~0.1 s), a green underline, or a red X. Exit: dim to ~30-60%, then
     swap.
10. **Big glyph:** a solid white bold "£" (~218 px tall) that fades grey→white, used as the topic icon of the closing beat.
11. **Calendar / timeline:**
    - Anatomy: a row of rounded day or month boxes with grey labels, one highlighted (white border + envelope), the
      next one filled green "Sale".
    - Recipe: boxes draw L→R ~1 frame apart.

## Timing rules
- **New scene every ~3.8 s** (ref-1: 10 scenes in 38.5 s, ref-2: 12 in 46 s). ref-3 has fewer, longer scenes (7 in
  41.5 s, ~5.9 s) because its scenes contain long animations (crowd walk, grid walk-off).
- **About one scene per sentence or clause: ~13 words per scene** (ref-1 13.5, ref-2 12.7; ref-3 21.7).
- **A new element or state change every 0.7-1.2 s inside a scene.** Every noun or number that is said gets drawn
  ("card", "home", "tomorrow", "biggest sale", "50,000", "3%", "20%").
- **Landing:** elements start 0-0.15 s before the word's whisper start (ref-1: postman −0.05, Sale fill 0.00, tag
  fill −0.09, X −0.1, heart 0.00). In ref-2/3 they lead by 0.2-0.4 s, with captions leading by the same amount. Rule:
  **start the draw-on ~0.1 s before the word, and let the fill or X complete on the word.**
- **Scene swaps happen in sentence gaps** (caption blank), or exactly **on a camera jump cut** (ref-1 10.10, 13.38;
  ref-2 9.05; ref-3 5.07, 8.37, 29.57). A cut is the cue for a screenshot to slide in.
- **Title lives ~8-10 s,** dropped on a jump cut.
- **Hook:** the split, title and caption are on screen from frame 0. The first doodle is drawn within 0-1.3 s, at the
  first concrete noun or number. No sound or visual effect.

## Blender recipe
1. **Frame:** 1080x1920 at **25 fps**, an orthographic camera on the lower 60% of the frame.
   - Composite the speaker plate (0-768 px) and the caption/title in Benefic. Blender renders only the graphics
     zone (y 940-1650) on #080808, or with transparency.
2. **Strokes:** Grease Pencil, flat (no lighting).
   - Widths: main 3 px #FFFFFF, detail 2 px #505252, ground ~4 px soft #595959, red X ~4-5 px #CC3742/#E04745,
     green 3 px #00B951.
   - Draw by hand, or add a static Noise modifier (≈0.5-1 px, NOT animated) for the wobble.
3. **Draw-on:** Build modifier → Sequential / Grow, with ease-out.
   - Durations at 25 fps: short stroke 2-4 frames, outline 5-8 frames, whole scene 15-25 frames.
   - Start 2-3 frames before the word.
   - For curves instead: bevel depth 0, then keyframe the end factor 0→1.
4. **Fills / green states:** separate fill strokes or a material swap, keyed over 1-3 frames.
   - Heart and tags: a 3-frame scale pop 0.8→1.0 with no overshoot.
5. **Populations:** a pictogram GP object instanced by Array or Geometry Nodes.
   - Visibility stagger: 1-2 frames per icon.
   - Conversion: material swap + envelope pop, in random order over ~20 frames.
   - Walking: a 2-pose leg swap every 3 frames + x translation.
6. **Screenshots:** image planes, keyed from x = +1080 px to rest in 3-4 frames (ease-out). The outgoing doodle
   collection translates −1080 px in the same frames, or the outgoing plane's emission drops to 0.3.
7. **Scene swap:** the outgoing collection's opacity goes 1→0 over 2-3 frames while the next build starts.
8. **No 3D tilt, no perspective, no camera moves, no glow, no motion blur.** Everything faces the camera.
