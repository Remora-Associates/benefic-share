# bhairoo: split teardown (Richard Bhairoo)

Teardown reels in Remora's niche:
- the email or pop-up being redesigned sits in a charcoal top panel;
- one uncut talking-head take sits below;
- captions are one white line just under the seam;
- the reel ends on BEFORE / AFTER.

Studied frame by frame on 2026-12-16 from 4 reels. The full notes are in `.cache/breakdowns/_studies/richard-bhairoo/FRAME-STUDY.md`. Built in M63.

**Ask for these by name.** Matthew can say "use the email builder style for this" or "do a scroll tour, then the circle flip". Each name below says which reel it comes from and how to build it in `params.scene` of the `teardown` template (`templates/teardown.js`). Mix them freely within one reel; the source reels do too.

Reel key:
- **R1** = Dg3JsL0gYwh (welcome-email button)
- **R2** = DgqNJ7hh1RM (Ancient + Brave pop-up)
- **R3** = Dgx4gPntubV (Thurst us-vs-them email)
- **R4** = DgyQzvXSkua (scratch-card pop-up)

## 1. Layouts (the frame for the whole reel)

| Name | What it looks like | From | Built? |
|---|---|---|---|
| **Split teardown** | Top 56 % is the work on flat charcoal, bottom 44 % is the head; hard seam. | R3, R4 | ✅ the default (`design.json` "split": top 0.56) |
| **Card stage** | 50/50 split; one tall rounded card with a shadow over a dark maroon curtain. | R1 | ◐ `shots[].frame: "card"`, `radius`; the split is 0.50 in that job's gfx.json / design; the curtain ground isn't built for the panel |
| **Mockup row** | 40/60 split; title bar at the top; a phone mockup and a desktop pop-up side by side, with content swapping in both. | R2 | ◐ one shot can be a pre-made phone + desktop image; the side-by-side pair isn't built as two live mockups |
| **Full-frame opener** | The head fills the frame for 0–2.5 s, then the panel pushes up from the bottom. | R4 | ◐ start the split beat ~2.5 s in, first shot `enter: "push"` |
| **Talking-head close** | The panel dissolves away and the reel ends on a tighter full-frame head pointing at the lens. | R2 | ◐ end the split beat early; `benefic moves` for the punch-in |

## 2. Panel animation styles (what moves in the top panel)

**The reels animate the email by sections, not one flat picture.** Give the email as sections (a PNG per section, or one long PNG + `cuts`): the section moves below need it. Replica proof against R3: `node engine/test/m63-replica-r3.mjs` → `.cache/tmp/m63/replica-r3.mp4` (his | ours side by side).

| Name | What happens | From | How to build it |
|---|---|---|---|
| **Email builder** | The email rebuilds section by section while he talks. Headlines type in, buttons stack in, images and widgets slide in from the edge, and cursors work around it. | R1, R4 | `type` + `paste` (staggered `at`, `from`) + `cursor`, with `shots` swapping per section |
| **Section drag** | One section is selected, lifted (slight scale + shadow) and dragged to a new place; the email reflows around it and the camera follows it. ("Move the comparison table up into the hero.") | R3 f160-179 | a `sections` / `cuts` shot + op `move` (`after`; his house curve, 1.0 s by default), camera `follow` |
| **Squash away** | Gaps open between every section, then all but the kept one squash flat to thin lines and vanish; the kept one grows to full width. ("Remove anything else that is distracting.") | R3 f250-290 | op `remove` `keep: [...]` (spread 0.22 s, squash 0.3 s) + camera `w: "width"`, `follow` |
| **Section swap** | The old section (red outline) squashes away while its new version grows into the same slot; the camera follows the new one in, then a green outline lands on it. One section at a time, old email to new. | R3 (squash f252, 38 f) | op `replace` `ids: [old…]`, `id: new` (the new one `hidden: "gone"`), on his house curve over 1.0 s by default; start the camera `follow` of the new section at the same `at` with `dur: 1.0` and `aim: "end"` (so the camera runs the house curve too). Never an `insert` + `remove` at the same time (the stack runs one op at a time). |
| **Row delete** | A red outline lands on a row, the row fades out, the rows below close up; next row. | R3 f299-327 | rows as sections + `select` `tone: "red"` `sec` + op `remove` `style: "fade"` |
| **Piece-by-piece build** | A new layout appears and its pieces fade in one at a time (headline, second headline, logo, label, photos, sticker) as the green cursor moves to each. | R3 f346-414, R4 | a shot + `paste` pieces `enter: "fade"` (flat) + cursor path |
| **Scroll tour** | A long email scrolls up. It zooms in until the section he's on fills the width, then pulls back to the whole email as a thin strip. | R3 | `camera`: `w: "fit"` ⇄ `w: "width"` with `y` per section; every move runs his house curve, cubic-bezier(.4,0,.2,1), over 1.0 s by default (0.5–1.5 s), then holds about 0.6 s |
| **Spotlight** | Everything dims grey except the one element ("attention goes here"), holds 1–1.5 s, then lifts. | R3, R1 | `spotlight` `rect`, `at` / `out` (10 f fade) |
| **Selection box** | A thin blue outline with corner handles around the part being discussed. | R3, R4 | `select` `rect` (5 f in) |
| **Multiplayer cursors** | Arrows with coloured role tags ("Text" orange, "Strategy" blue, "Images" / "Designer" green) drift to what he names. **Click** (2026-12-17): the arrow presses and a ring pops from its tip, so the viewer knows where to look; used on every section swap. | all four | `cursor` `label`, `tone`, `path` (arrive on the word); `scale`, `clicks: [at…]`, `fly` |
| **Type-in headline** | New copy types letter by letter with a caret, over the old text. | R1, R4 | `type` `text`, `rect`, `size`, `bg` (covers the old copy) |
| **Button stack** | Answer / CTA buttons drop in one under another, ~4 f apart. | R4, R1 footer | several `paste` with `from: "bottom"`, `at` 0.13 s apart |
| **Wipe down** | The next version slides in from the top behind a soft dark edge, about 5 frames. | R1 | next shot `enter: "wipe"` (0.17 s) |
| **Dip** | The design fades to a white card, the card reshapes to the next design, which fades in (4 f out, 4 f in). | R3 | next shot `enter: "dip"` (0.3 s) |
| **Circle flip** | A circle grows from the button and floods the design into its new (often dark) version. | R4 | next shot `enter: "circle"`, `from: [x, y]` of the button |
| **Crossfade swap** | The design fades to its next version in 4–9 f (copy change, image removed, new step). | R2 | next shot `enter: "fade"`, `dur: 0.15–0.3` |
| **Paste-in** | A new element (calendar, coupon, card) slides in from the panel edge and settles. | R1 | `paste` `enter: "slide"`, `from: "right"` (10 f, softLand) |
| **Fly-in screenshot** | The first screenshot flies in from the top left, motion-blurred, and settles (5 f). | R4 | first shot `enter: "fly"` |
| **Push-up** | The next screen rises from the bottom into the panel. | R4 | shot `enter: "push"` |
| **Flow chart** | A line draws out of each answer button into the email it triggers ("Welcome" cards pop in). | R4 | ❌ not built yet |
| **VS compare** | Two phones side by side, a "VS" badge pops in with an overshoot, labels under each (A/B test). | R2 | ❌ not built yet (a pre-made image as a `paste` stands in) |
| **Ribbon / confetti** | Decorative draw-ons (a gift ribbon, paper scraps bursting). | R1, R4 | ❌ not built (rare; skip) |

## 3. Text layers

| Name | What it looks like | Built? |
|---|---|---|
| **Seam captions** | One white bold line of 2–5 words, sentence case, just under the seam; hard swap per phrase, no box, no highlight. | ✅ `design.json` captions (`seam: "below"`) |
| **Claim box** | Coral boxes, one per line, white bold ("Agencies charge thousands for this. / I'll do it in 28 seconds."); on for the whole body, fades out before the finale. Sits over the head panel. | ✅ `scene.claim` `{ lines, out }` |
| **Title bar** | The same coral two-line boxes at the top of the panel instead ("The pop-up changes that took / a client from 3% to 20%"). | ✅ `scene.claim` with `y: 0.1` (numbers shown must be said in that beat, or they're a claim the user stands behind) |
| **BEFORE / AFTER labels** | BEFORE grey; AFTER green with a glow (emails) or yellow italic (pop-ups). | ✅ `teardown-end` `afterTone: "green" \| "yellow"` |

## 4. Endings

| Name | What happens | Built? |
|---|---|---|
| **Before / after finale** | The head fades out (5 f) under a dark maroon ground. BEFORE and AFTER strips slide in from the sides, the labels land (AFTER pops), and a question caption sits under the pair ("Which email would you buy from?"). Holds about 2 s with no end card. | ✅ `teardown-end` (its own beat, layout full, `capY` ~0.83) |
| **Talking-head close** | See Layouts. | ◐ |

## Rules the style always keeps
- **Head take:** the head is one uncut take while the split is up: no jump cuts and no punch-ins. The panel carries the pace.
- **Pace:** something changes in the panel every 0.5–2 s. With no move due, use `drift` (a slow scroll creep) or a cursor path.
- **First frame:** frame 0 is the full layout with a caption up. The first move lands by frame 3–10, with no intro or logo.
- **Motion:** ease-out moves with no overshoot; the camera and every section op (drag `move`, swap `replace`, `insert`, `remove`) always use the house curve, cubic-bezier(.4,0,.2,1) (`ease: "house"`, the teardown default; drags and swaps 1.0 s). The AFTER label is the one exception.
- **Sound:** no music (0 of 4 reels). rea also hears possible soft clicks and whooshes on moves; that needs an ear check, so SFX stay off.
- **Your own design:** the before and after are your own screenshots or Figma exports in `gfx/assets/`. A long full-email PNG works best for scroll tour.

## How a job is built (Claude)
1. **Beat map:**
   - One `fullscreen` beat with `layout: "split"` from the first word to the line before the reveal: `teardown`.
   - Then one `fullscreen` beat, `layout: "full"`, for the last 2.5–3.5 s: `teardown-end`.
   - A long reel can split the panel into 2–3 `teardown` beats (one per section) so each re-renders alone.
2. **Scene:** in `gfx/gfx.json` `graphics.<id>.params.scene`, pick the named styles above and time every move to the words in `conform/words.json`. An element lands on the word that names it.
3. **Check:**
   - Run `benefic gfx <job>` and look at the sheet.
   - Check that the panel is never still for more than about 1.5 s (`benefic motion <job>`), and that the claim / labels are readable.
4. **Captions:** captions under the seam come from the style. The finale's `capY` leaves them under the pair.
