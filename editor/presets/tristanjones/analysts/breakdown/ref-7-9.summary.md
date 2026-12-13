# Tristan Jones reels: ref-7 to ref-9 breakdown summary (layout B, design split)

Source: 16 contact sheets at 4 fps (all read), 10-15 fps strips at the hooks, the ref-7 email entrance, the ref-8 ending
and the ref-9 reveal, full-res frames for geometry and colour, per-half cut detection at 30 fps, and scroll speeds from
row-profile cross-correlation. Per-reel detail is in `ref-7.json`, `ref-8.json` and `ref-9.json`.

## Same in all three
- **A two-band split with a hard horizontal seam.** One band is a screen recording of the design, the other is the
  speaker filmed by a locked-off camera. There is no divider line, gap or shadow. The halves are never animated: no
  slide, wipe or resize until the end.
- **The design band is a full-bleed crop of a real screen recording** (Figma, or an annotation canvas in ref-7). The
  Figma UI is left in: the right Design panel, the floating toolbar, the cursor, blue selection boxes with size badges,
  colour pickers and context menus. It is never a static screenshot and never a cleaned-up render.
- **The build is a sped-up time-lapse cut into 0.27-0.7 s pieces**, building the email top to bottom. Every 3-4 s a
  cut goes to a zoomed-out view of the whole email (a "progress check"). In ref-9 the zoom-out also shows the old email
  beside the new one.
- **The speaker band never cuts during the build.** It is one continuous take: watching the screen (ref-7, ref-9) or a
  wide time-lapse of the room (ref-8). The design band carries all the cut rhythm (55-87 cuts/min measured).
- **Cuts are not on the beat.** Phase coherence between cut times and the detected beat is R 0.09-0.19. Intervals
  cluster at 0.27-0.6 s, with runs of exactly 0.267 s (8 frames at 30 fps) in ref-9.
- **No SFX** were seen on cuts. Music carries every silent stretch.
- **No CTA card or end screen.** Each reel ends on the finished email (static, scrolled, or in a mockup).

## What differs
| | ref-7 | ref-8 | ref-9 |
|---|---|---|---|
| speaker band | TOP 0-0.317 (608 px), talking head | BOTTOM 0.467-1 (1024 px), wide room time-lapse | BOTTOM 0.488-1 (983 px), still desk shot |
| seam y (1080x1920) | 608 | 896 | 937 |
| voice | yes (82 words): talk, silent build, talk | none, music only | none, music only |
| label | none | `POV: emails your customers actually read`, opaque black, radius 18, centred on the seam | `re-designing an email for CAPHUNTERS`, 74% black, square, 15 px below the seam |
| captions | 1 word, white + thin black outline, y 0.345 (just under the seam) | none | none |
| design opener | reference images annotated live with a red pen | empty frame + moodboard | the OLD email, zoomed in and scrolled |
| ending | walkthrough scroll of the finished email in Figma, then a static hold | still building the footer | hard cut to a full-frame iPhone mockup on white, 3 momentum scrolls |
| music | none under the opening talk; enters on the cut into the silent build | low-pass intro opens at 6.2 s | beat drops ~2.4 s |

## Visual vocabulary (element types)
1. **Split frame.** Two stacked bands with a hard seam: speaker band 1/3 (top) or 1/2 (bottom), design band the
   rest. Static for the whole reel.
   *Recipe:* two video layers cropped (not scaled down) to their bands. No animation.
2. **Figma time-lapse band.** A screen recording sped up and cut into 0.27-0.7 s pieces. Each piece shows one visible
   change (a block placed, text typed, recoloured, resized). A zoom-out to the whole email every ~3-4 s. The cursor
   and Figma chrome stay visible.
   *Recipe:* hard cuts only, no transitions; each cut changes the zoom level a little.
3. **Seam label, opaque (ref-8).** White bold sentence-case text in a pure black #000000 rounded box. Box 967x82 px,
   radius 18, padding ~22 px left/right, centred on the seam and in x, 89% of the frame width. Text ~46 px.
   *Recipe:* on from frame 0 to the end, no entrance or exit.
4. **Seam label, translucent (ref-9).** White medium text with tight tracking, lowercase with the brand name in
   caps, in a square box filled black at ~74%. Box 1021x116 px, top edge 15 px below the seam, padding ~28 px, text
   ~56 px.
   *Recipe:* on from frame 0; removed only by the hard cut to the reveal.
5. **One-word caption (ref-7, talking parts only).** White, heavy geometric sans (~46 px), thin black outline, no
   box. Centred 54 px below the seam, at the top of the design band. Cased as spoken.
   *Recipe:* hard swap on every word, 0-0.25 s before the word starts. Hidden while nobody talks.
6. **Live pen annotation (ref-7).** A hand-drawn red #F60002 circle or arrow on the reference image, drawn over
   ~0.5 s on the noun ("Muhammad Ali", "motorcycle brand").
   *Recipe:* draw-on stroke; it stays until the next cut.
7. **Canvas zoom snaps (ref-7 intro).** The viewport jumps to the image being named in 3-6 frame zooms
   (0.1-0.2 s), with a pan to the next image on the next noun. A zoom-out on the closing question.
8. **Finished-email entrance (ref-7 33.8).** The email column slides up from below the band in ~0.3 s (ease-out),
   then pushes in slowly over ~0.9 s (0.27 W to 0.65 W).
9. **Walkthrough scroll (ref-7).** Mouse-wheel flicks: 3-7 frame bursts of 200-400 px (peak ~3000 px/s), then
   0.3-1.0 s holds. Each section scrolls into view on its spoken name ("hero", "bridge", "review").
10. **Device reveal (ref-9).** A hard cut to a full frame: white #FFFFFF background and a flat-on black iPhone
    mockup with a soft shadow (x 0.135-0.872, y 0.068-0.922). The finished email scrolls in 1.1-1.4 s momentum
    scrolls (ease-in ~0.4 s, long ease-out, ~1000-1500 px each, motion blur at peak) with 1-1.6 s holds. It ends on
    the footer.
11. **Before → after.** ref-9 opens on the old email, and the canvas zoom-outs show old and new side by side.

## Timing rules
- The design band changes every 0.27-0.7 s while building. There is a full-email zoom-out every ~3-4 s.
- The speaker band does not cut during a build. In talk sections, jump cuts fall only on speech pauses (ref-7 2.27,
  9.7).
- Section changes (talk → build → walkthrough → end) cut both bands on the same frame.
- With voice, each design move lands on its noun (lead 0-0.3 s). Without voice, the cuts ignore the beat.
- Labels are static from frame 0. Captions swap per word and vanish in silent spans.
- Reel lengths: 23-51 s. Payoff = finished email (a walkthrough or a device scroll). No CTA text.

## Blender recipe (design band)
1. Output 1080x1920. Use an orthographic camera per band, rendered as separate scenes/view layers and composited
   into the two bands. The seam is a hard edge.
2. Canvas: a flat plane (#A9A6AA for the ref-7 canvas, #1E1E1E-#3B383C for the dark Figma UI). The email is ONE long
   image plane (the full email PNG, e.g. 600 x 4000 px, emission shader, no lighting).
3. Build look: stack section PNGs as separate planes and reveal one per cut (visibility keyed on constant
   interpolation every 8-20 frames). Alternate the camera ortho_scale between a "close" value (email ≈ 0.5 of the band
   width) and an "overview" value every ~3-4 s. Overlay a cursor sprite and 1 px #0D99FF selection boxes. Better
   still: keep the real sped-up recording on a video-texture plane and use Blender only for the walkthrough and
   reveal.
4. Walkthrough: animate camera Y in bursts (4-6 frames, expo-out, 200-400 px), with 10-30 frame holds. For the
   entrance, the email plane rises from below in 9 frames, then a 27-frame scale push.
5. Reveal: white world (Standard view transform so #FFFFFF stays white). An iPhone model or a bezel PNG, flat-on with
   no tilt, and a soft shadow catcher. The email texture scrolls through a screen mask via UV offset: 33-42 frames per
   scroll at 30 fps, 12-frame ease-in, 25-frame ease-out, motion blur shutter ~0.5, 30-48 frame holds.
6. Labels are camera-parented planes (see vocabulary 3/4). Captions are better done in Benefic's HTML layer than in
   Blender.

## Notes for Benefic
- Transcripts: ref-8 has no words, and ref-9's WhisperX words are song lyrics. Do not drive captions from them.
- ref-7's captions follow the real audio ("And that's a banger email"), not WhisperX ("That is a banger email").
- ref-9 is 1440x2560 at 60 fps. Fractions above are resolution-independent; px are given at 1080x1920.
- The measured `cutsPerMin` counts design-band cuts. The speaker band cuts at most ~5 times per reel.
