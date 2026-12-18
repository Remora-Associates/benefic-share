# Richard Bhairoo: frame-by-frame study (2026-12-16)

Source: 4 reels (Dg3JsL0gYwh, DgqNJ7hh1RM, Dgx4gPntubV, DgyQzvXSkua) in `.cache/downloads/ig-style-2026-12-16/`. All 3,891 frames are on contact sheets in `.cache/tmp/ig-style-frames/<id>/` (30 frames a sheet). Each reel was read sheet by sheet, and the key claims were checked on 8 full-size frames.

## Layout
- 9:16 hard split, with no border, gap or rounded seam.
  - Top: the "work" panel (email or pop-up). Bottom: the talking head, cropped from the same 16:9/4K frame.
  - Split height varies by reel: 56/44 (most common, seam y≈1075), 50/50 or 40/60.
- Top background: flat charcoal #262626–#2a2a2a. The finale moves to a dark maroon/brown curtain gradient (#1a0a08→#4a1a12).
- Talking head: medium close-up with lots of headroom. Room is warm and practical-lit (fairy lights, framed prints, plants). Teal/orange grade. Lav mic visible.

## Text
- Captions:
  - White bold grotesque (SF Pro Display / Inter Bold look), sentence case, punctuation kept, slight dark shadow, no box, no word highlight.
  - One line of 2–5 words, centred, sitting about 40–50 px below the seam (at the top of the head panel).
  - Hard cut per phrase, 12–60 frames each (avg about 23 f).
- Optional claim block:
  - Coral/red #e0334f–#E8505B rounded boxes, one per line (different widths), white bold text, 2 lines.
  - Static the whole reel, either under the caption or at the top of the panel. It fades out in about 4–5 f before the finale.
  - Used in 2 of 4 reels.
- No title cards, logos, end cards or CTA graphics.

## Top-panel motion (the whole pace of the reel)
- A change every 0.5–2 s:
  - scroll through a long email
  - zoom in until the discussed section fills the width, then pull back to a thin full-email strip
  - type a headline in left to right
  - stack buttons in 4 f apart
  - crossfade a design swap in 4–9 f
  - circle wipe from a button to invert the colours
  - grey dim "spotlight" leaving one element bright
- Fake multiplayer cursors: arrow plus a coloured role tag ("Text" orange #e8603c, "Strategy" blue #2d8cf0, "Images"/"Designer" green #22a55a). They drift to what is being discussed.
- Easing is mostly ease-out with no overshoot. The one exception is the AFTER label, which pops with a small overshoot.
- Fly-ins are motion-blurred, about 5–10 f.

## Head panel
- One continuous take, with no jump cuts and no punch-ins while split.
- The opener may be full-frame head for 0–80 f, then the panel pushes up from the bottom (about 10 f).
- The closer may cut to full-frame head with a punch-in.

## Hook and ending
- Frame 0 is already the full layout with the caption up, and the first motion comes by frame 3–10.
- Finale:
  - The head crossfades out in about 5 f and the background turns maroon.
  - BEFORE and AFTER email strips slide in side by side.
  - Labels: BEFORE in grey extended bold (italic on pop-ups); AFTER in green #9be37a with outline and glow, or yellow #FFE600 italic. They fade in about 5 f.
  - A question caption sits under the strips ("Which email would you buy from?").
  - Holds 1.4–2 s, then ends with no end card.

## Measured by rea-video (offline, 4 reels)
Reels: Dg3JsL0gYwh, DgqNJ7hh1RM, Dgx4gPntubV, DgyQzvXSkua. 15 shots, 4.6 cuts/min (median), median shot 12.88 s. Measured offline by rea-video 79840bd; nothing here was looked at yet.

| | Share of shot time (all reels) |
|---|---|
| Lighting | soft light, frontal, warm 31 %, soft light, frame left, warm 22 %, medium-soft, frame left, warm 22 %, hard light, frame left, neutral 20 % |
| Shot size | medium close-up 99 %, close-up 1 % |
| Camera | fixed 66 %, moving, push-in 20 %, moving, pull-out 11 %, moving 4 % |
| Transitions (share of cuts) | wipe 64 %, jump 18 %, cut 18 % |
| SFX | 42 candidates/min (median); types click 31 %, whoosh 28 %, other 20 %, ding 11 % |
| Music | 0 of 4 reels |

### Suggested rules (draft: Claude checks them against the sheets, the user confirms before they become standing rules)
- Light: soft light, frontal, warm (31 % of shot time across 4 reels).
- Framing: mostly medium close-up (medium close-up 99 %, close-up 1 %).
- Camera: fixed 66 %, moving, push-in 20 %, moving, pull-out 11 %.
- Transitions: wipe 64 %, jump 18 %, cut 18 %.
- SFX: about 42 candidate hits a minute (click 31 %, whoosh 28 %, other 20 %); confirm by ear before copying the density.
- No music bed in 4 of 4 reels.

## What it took to match him (2026-12-16 lessons)
1. **First try looked wrong** because the email moved as one flat picture. His reels move the email **by sections**: drag one section (lift, the rest reflows), squash all others to thin lines, delete rows with a red outline, build a card piece by piece. → the section engine (roadmap M63b).
2. **Second try was not smooth** because the camera chased the dragged section and every fast move was a crisp 30 fps step. Fix: camera `lock` (the dragged section stays pinned on screen while the email flows past, with a gentle zoom) + **motion blur** (6 sub-frames over half a frame). No install needed; Blender rejected (2D UI motion, the gap was the moves).
3. Proof files: `.cache/tmp/m63/replica-r3.mp4` (his R3 | ours), `.cache/tmp/m63/smooth-example.mp4` (our panel alone). Test: `node engine/test/m63-replica-r3.mjs`.
4. Still open: the email in the replica is a mock; a real edit needs Matthew's before/after screenshots (one PNG per section, or a long PNG + cut points) and a talking-head take. Not built: flow chart, VS compare, ribbon/confetti. SFX density (42 candidates/min measured) waits for Matthew's ear check.

## Camera and transitions, measured (2026-12-16)
Every frame of the top panel of the 4 reels was feature-tracked (ORB + RANSAC, OpenCV in the Benefic venv). Scripts and results are in `docs/studies/bhairoo-camera/`. Run `python -I camtrack.py <video> <out> 0.38`, then `fitease.py` and `timeline.py`. The board is the Figma page "🎥 bhairoo · camera & transitions" in "Remora Associates Editor".
- **The house ease:**
  - Every camera move (punch in, pull back, scroll, pan) follows `cubic-bezier(0.4, 0, 0.2, 1)`. It matches his median move within RMS 0.009, and each single move within 0.044.
  - Speed peaks at 28 % of the move, and the camera is 95 % of the way there by 75 %. There is no overshoot.
  - Benefic's `softInOut` is off by 0.16 and `glide` by 0.099. This is why the replica felt different.
- **Durations:** the median move is 1.03 s (37 moves; range 0.53–1.50 s).
- **Holds between moves:** median 0.60 s (middle half 0.23–0.93 s).
- **Zoom per move:** median 1.19×, 75th percentile 1.59×, maximum 5.6×.
- **Time moving:** the camera moves 48–56 % of the time in R1, R3 and R4. R2 (the mock-up row) moves only 5 %.
- **The rhythm:** punch in on a section, hold, pull back to the whole strip, then punch into the next part.
- **Transitions are rare (7 in 4 reels):**
  - swap in place (1 frame);
  - wipe down with a soft edge (about 5 f; built 2026-12-17 as `enter: "wipe"`);
  - dip fade, out 4 f then in 4 f while the frame narrows (built 2026-12-17 as `enter: "dip"`);
  - circle wipe from the CTA (about 7 f);
  - type-on headline (one letter per frame).
- **Built 2026-12-17 (Matthew's go):**
  - `house` ease (cubic-bezier .4,0,.2,1) in `MG.ease` and `motion.mjs` `EASES`; the teardown camera default, 1.0 s.
  - Replica re-timed to his measured moves and re-measured with `camtrack.py` (RMS against the house curve, per move):
    before 0.161 / 0.110 / 0.033 (softInOut, peak at 0.38–0.42), now 0.027 / 0.042 / 0.030 (peak at 0.28–0.33; his 0.21–0.32).
    Chart: `bhairoo-camera/compare.png`.
  - `wipe` and `dip` shot entrances in `presets/bhairoo/templates/teardown.js`.
- **Section swaps on the house curve (2026-12-17, Matthew: "make it move to the new curve"):**
  - His section changes measure like his camera moves: the R3 squash-away (f252) reads as one 38 f move peaking at 0.30, and his section moves median 1.03 s. So a swap runs `house` over 1.0 s.
  - New op `replace` (old section(s) squash while the new one grows into the same slot, both on `house`); `insert` and `remove` also moved to `house`. Then, on Matthew's yes, the drag (`move`) too, default 1.0 s (was softInOut, 0.66 s). His one measured drag (R3 f160) reads 0.63 s by eye (f160–179); camtrack sees it as one 48 f move together with the pinned-camera zoom. The replica keeps its 0.66 s drag; re-measured, its 3 moves read RMS 0.028 / 0.036 / 0.029 against house (were 0.027 / 0.042 / 0.030; `bhairoo-camera/rep-ours3.json`). The Phorm video has no drag, so its re-render is frame-identical (PSNR inf).
  - Bug found: the Phorm video ran an `insert` and a `remove` at the same moment, but the stack runs one op at a time, so the old section jumped to 57 % squashed the frame the insert ended. Also, a camera following a removed section snapped back once it was gone; it now holds where the section went.
  - Camera keyframes take `aim: "end"`: aim at where the followed section lands, so a section growing under the camera doesn't bend the camera off its curve.
  - Phorm re-measured (`camtrack.py`, worst move per swap, RMS against house): before 0.40 / 0.14 / 0.18 / 0.38 / 0.13 (two of the swaps split into two moves), now 0.13 / 0.10 / 0.06 / 0.13 / 0.16 (one move each). Plain camera moves stay at 0.016–0.037.
  - What is left is not the camera: the page test reads the camera itself at 0.000 from house. The tracker sees the section squashing and growing (not a rigid move) as content motion. Data: `bhairoo-camera/ba-swaps-before.json`, `ba-swaps-house.json`; chart: lower half of `bhairoo-camera/compare.png`.
