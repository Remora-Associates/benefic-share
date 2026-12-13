# Kallaway breakdown: ref-4, ref-5, ref-6 (listicle reels)

All three are listicles ("3 hacks", "6 formats", "5 tricks") cut in the same two layouts, layout A (panel) and layout B (fullface).
The sources are 4 fps contact sheets, full-res stills and 10-15 fps strips, tied to the word-timed transcripts. Details are in `ref-N.json`.

## The caption-height "exceptions" are a measuring error, not a new layout
- Real caption centre: **~0.67-0.68 in panel** (just above the panel top at 0.73) and **~0.635-0.66 in fullface**,
  the same in all three reels. Checked on full-res frames (ref-6 at 9.0 s: caption 0.677, panel top 0.732).
- ref-4 (0.49) and ref-6 (0.35) have the most white text in the graphics field: master title, 3/5-row list
  chips, section chip at y~0.05, outlined label boxes, calendars, bank statements and doc pages. The detector averages that
  text in. ref-6's "caption width 0.52" is the list/title width.
- **Fix in measure:** only look for captions in the y 0.55-0.75 band, or only on fullface frames.

## Layouts (shared)
- **Panel (68-73% of runtime):** black canvas with a faint dot grid (~22-24 px pitch). The speaker's landscape shot sits in a
  panel at x 0.065-0.935, top y~0.73, running off the bottom of the frame, with only the top corners rounded (r~30 px). The person is
  matted over the top edge: the cap breaks out by 0.02-0.04 of frame height and raised hands reach up to ~0.62. The graphics field is y 0-0.62.
- **Fullface (27-32%):** the same camera, punched in to 9:16, with a fixed crop and no animated zoom. Caption on the chest.
- No B-roll, no full-screen graphics and no transitions between layouts. **Every layout change is a hard cut on a sentence start.**
  Cuts per minute: 12 (ref-4), 9 (ref-5), 15 (ref-6). Median shot 3.3-5.5 s.

## Script → edit grammar (the strongest pattern)
1. **Hook (0-4 s) is always panel.** The title types on word by word with the opening sentence, and a ring of orbiting
   thumbnails or a profile phone mockup proves the claim. A light-streak whip-pan lands on the next element within 1-2 s.
   The first cut to fullface comes on the payoff phrase ("in literally 1 Month.", "Psychology Attention Triggers.").
2. **Master title + numbered list** come back at every "Number N". The rows' labels are **blurred** (a curiosity gap) and each
   row sharpens exactly on its spoken name. The active chip then **flies to the top as a section header** and the title fades
   out for that section.
3. **Section body = panel graphics** that change every 1-2.5 s, each element appearing on the noun that names it.
4. **Fullface = commentary**: why it works, rules of thumb ("the more X, the better"), opinion and objection. A section's
   payoff phrase is shown whole in **serif italic Title Case** ("Trust And Expertise.", "Insane Leads.").
   Not every item gets a fullface. Some sections run panel → panel through the list.
5. **Recap list** (all items sharp, turning green or getting a red ripple) just before the CTA in ref-4 and ref-6.
6. **CTA:** a fullface stacked caption "Comment / "X" / and…", then panel with the headline `Comment "X" To Get …` and a
   preview of the lead magnet (doc pages or a guide screenshot). Ends on panel (ref-5) or on a short fullface outro (ref-4, ref-6).

## Titles
- White bold neo-grotesk (Inter Display / SF Pro Display Bold-like), Title Case, 1-2 lines, centred at y 0.03-0.17, with a
  soft glow. The key phrase is set in **serif italic** (Instrument Serif / Playfair italic-like).
- **The red highlight bar moves**: on line 2 (ref-4), on line 1 ("*5 Psychology*" in ref-6), mid-line ("Get Your *First
  Million*"), or replaced by a thin red underline rule (ref-5 master title, sub-titles, CTAs). The bar usually sits behind
  the serif-italic phrase.
- Entrance: word-by-word, each word fading from grey/blur to white over ~0.2 s, in sync with the speech; the bar wipes
  left → right. The same entrance replays every time the list returns.
- ref-6 adds **example headlines**: each example's own title or claim takes over the title slot
  ("60 Days Of *Content Strategy*", "*$342,000 Spent* On Private Jets").

## Graphics vocabulary (all on the black dot grid)
- Glossy dark **chips** with a red left stripe; **outlined white label boxes** whose text types on word by word; **red pills**
  with tiny red sub-tags ("Desired Outcome", "Common Problem").
- **Vertical clip cards** (real example videos playing, white 1 px border with soft glow), **phone mockups** (IG profiles,
  in ref-6 even this reel itself), **thumbnail grids**, **orbiting rings** of cards or round avatars, **crowd circles** of person
  icons that turn red.
- **Node trees** left → right ("Frames → Blocked → Solves"), elbow **callout lines** from a red dot, dashed and arc connectors.
- **Counters** (followers, views, $, 30:00 timer) land on the spoken value and turn **green** at the top. Charts **draw on**
  with the words describing the change.
- **Ripple pulse:** a red (sometimes green) translucent disc with a white rim pops from ~40 px to ~2.5x in ~0.3 s while fading.
  It sits on the punch word of a beat, about every 5-15 s: the clearest SFX spot.
- **Colour code:** red = attention, target, problem or "words"; green = proof, success, sameness or "numbers".
- Moving from one graphic to the next: a **light-streak whip-pan** (a glowing horizontal line leads the camera sideways, 0.25-0.4 s), a lateral pan,
  a push-in on a card, or a pull-back that pulls earlier elements together into one diagram. Graphics live on one big canvas.

## Captions
- White, bold, same sans, no stroke, very soft shadow. **1-2 words**, case as spoken, punctuation kept, numerals
  ("No.1", "$10M"). Hard swaps with no pop, no karaoke and no colour. They are **never hidden**, even over busy graphics.
- Emphasis = the whole key phrase in serif italic: lower case in the panel layout ("identity labels.") and Title Case in fullface.

## What varies
- Title treatment (bar vs underline rule, which line), whether there are example headlines (ref-6 only), and whether a
  fullface outro comes after the CTA.
- Pace: ref-6 is fastest (26 cuts in 102 s, longest panel stretch 14.5 s); ref-5 is calmest (5.5 s median).
- Ripple colour (green variant in ref-6), and push-in moves on clips (ref-5 at 25.75 s, ref-4 at 26.0 s).

## Hard to rebuild in Benefic
- **Head/hands breaking out over the panel edge**: needs per-frame person segmentation (a matte) composited above the panel border.
- **Word-synced, content-specific motion graphics** (trees, crowd circles, counters, typed callouts): every reel's graphics are
  made by hand from the script. Templating needs a graphic-component library plus a script → component planner (word times).
- **One-canvas camera moves** (streak whip-pans, push-ins, pull-back recomposes) across many elements.
- **Blurred-then-sharpened list chips** and label typewriting synced to word timings (easy once word times are passed in).
- Real example assets (the subject's profile, reels, view counts, screenshots) must be gathered for each video.
