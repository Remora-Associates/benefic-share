# Motion defaults (M45, 2026-12-13)

Default durations, eases and travel for graphics when nothing better is known. Our own condensed tables; the numbers come
from two repos (read 2026-12-13, nothing installed):
- **[mm]** motionmaxxing (Tejas Makwana, Apache-2.0, NOTICE in `docs/CREDITS.md`): `references/motion.md` + `references/type.md`,
  measured on ~4,300 moves in 53 recreated pro **launch-film** moments (their "MEAS"; their `library/moments.jsonl` is marked
  "model-decoded: unverified" by its own docs). Section numbers below are theirs, e.g. [mm 1.1].
- **[cin]** cinetic (Leonxlnx, MIT): `references/motion/*.md` and `kit/scripts/frames.mjs motion` (its "typical" numbers).

**Who wins:** user notes > the style's measured numbers (the **Kallaway override** column, filled from K7 / M49 measurements of
real Kallaway reels) > these defaults. These are launch-film numbers, not talking-head reels: treat them as a starting point.
Frames are at 30 fps (f); kw-scene times are seconds (s = f / 30). Ease names = `MG.ease.<name>` (M46).

## 1. Duration by property [mm 1.1, 1.2]
| Property | Entry median (p25-p75) | Exit median (p25-p75) | Typical travel (p25 / median / p75) |
|---|---|---|---|
| translate x | 12 f (6-23) | 14 f (7-27) | 1.5 / 4.8 / 15 % of width |
| translate y | 12 f (6-22) | 13 f (7-24) | 2 / 8.5 / 25 % of height |
| scale | 11 f (6-22) | 10 f (5-24) | delta 0.11 / 0.25 / 0.55 |
| rotation | 10 f (5-25) | 10 f (5-20) | 11 / 25 / 124 deg |
| opacity | 6 f (4-12) | 7 f (4-12) | 0.73 / 0.96 / 1.0 |
| blur | 8 f (5-11) | 7 f (4-9) | 2.5 / 5 / 10 px |

All moves pooled: median 10 f (0.33 s); 13 % are 2-3 f snaps, 12 % run over 1 s. A film built on 20-30 f ease-outs everywhere
is slower than every film in the sample [mm R1.1].

## 2. By beat role [mm 1.2]
| Role | Move entry | Move exit | Opacity in/out | "Snap" curves | Ease-in share | Overshoot share |
|---|---|---|---|---|---|---|
| hook | 12-14 f | 10-12 f | 6 / 6 f | 17 % | 23 % | 12 % |
| turn | 12-15 f | 14-16 f | 5 / 6 f | 10 % | 33 % | 11 % |
| proof | 12-14 f | 12-16 f | 7 / 7 f | 11 % | 27 % | 6 % |
| cta | **6 f** (hero mark 18-30 f snapSettle) | 9-13 f | 4 / 6 f | **39 %** | 30 % | 4 % |

## 3. Landing decelerates, leaving accelerates [mm 1.3]
| Direction | Ease-out | Linear | In-out | Ease-in |
|---|---|---|---|---|
| Landing (ends at rest) | **58 %** | 14 % | 10 % | 16 % |
| Leaving (ends away) | 35 % | 17 % | 11 % | **37 %** |
| Scale leaving | 33 % | 15 % | 9 % | **42 %** |
| Blur leaving | 3 % | 19 % | 15 % | **63 %** |

Land with softLand 12 f / glide 10 f / snapSettle 11 f (hero); leave with accelExit 13 f / crashOut 17 f / gentleIn 9 f and
end at peak speed (peak at t ~0.9). Not every exit eases in: 23-29 % still ease out (shrink-to-centre, blur-outs, things the
camera sweeps away) [mm R1.4, R1.5]. Elements arrive and leave by **moving**, opacity is a 4-6 f helper (0.12-0.3 → 1), and a
"system event" (a UI row, a state) hard-cuts on in 1 f [mm 1.4, R1.6, R1.7].

## 4. The 12 measured eases [mm 2]
Share of travel done at 10 / 25 / 50 / 75 % of the time (checked by `engine/test/m46-eases-test.mjs` within 3 points).
| Ease | Shape 10/25/50/75 | Default f (p25-p75) | Use for |
|---|---|---|---|
| `cruise` | 10/25/50/75 (linear) | 9 (6-16) | fades, drift, camera creep, counters |
| `glide` | 16/39/69/91 | 10 (7-18) | all-purpose medium lands, blur-in, camera push |
| `softInOut` | 4/17/50/83 | 9 (6-16) | opacity, blur, colour/ground ramps |
| `house` | 3/24/78/96 | 30 (16-45) | the bhairoo camera: cubic-bezier(.4,0,.2,1), fitted to 37 measured moves (docs/studies/richard-bhairoo.md, 2026-12-16); the teardown camera default |
| `softLand` | 30/59/85/95 | 12 (6-21) | the workhorse: text rises, panels, cards, scale-ins |
| `gentleIn` | 1/6/24/55 | 9 (6-17) | fade-out / blur-out starts, push into a cut |
| `snapSettle` | 54/84/96/98 | 11 (6-29) | hero entry, CTA, logo from oversize (18-30 f) |
| `whip` | 23/52/83/97 | 7 (true whips 7-8; all whip-shaped moves 8-21, median 13) | big fast moves, the arriving half of a whip |
| `accelExit` | 0/3/16/47 | 13 (9-19) | leaving: scale exits, pans off frame |
| `crashOut` | 0/0/6/32 | 17 (11-31) | pull-offs and exits that end in a hard cut |
| `popOver` | 10/46/96/108 (peak 1.08 at t 0.72) | 15 (11-27) | the late lean past the mark; ≤ 1 per beat |
| `crashIn` | 91/118/110/103 (peak 1.18 at t 0.27) | 10 (9-27) | slams that pass the mark at once |
| `bounceHard` | 13/62/138/139 (peak 1.48 at t 0.62) | 22 (11-28) | the one big physical reward; rare |

Pick-the-ease shortcuts [mm 2.1]: card/panel landing softLand 12 f; whole-word arrival softLand 12-15 f (hero first word
snapSettle 10-18 f); camera push glide/cruise 10-22 f; camera pull accelExit/crashOut 13-17 f; whip in = whip 7-8 f, whip out =
accelExit 6-10 f; fade cruise 4-7 f; blur-in glide 4-8 f (12 → 0 px in 4 f); blur-out gentleIn 7 f; counter = stepped values
with shrinking steps over 7-23 f.

## 5. Word cadence, stagger, holds [mm type 2.1, mm 1.5, mm type R10.1]
| Situation | Gap between onsets |
|---|---|
| Fast hook inside a phrase | 2-4 f (0.07-0.12 s) |
| Standard headline | 4-6 f (0.12-0.20 s), accelerating to the end |
| Voice-led, thoughtful | 8-12 f (0.25-0.40 s), irregular |
| Before the payoff word | 1.5-2× the base gap, once |
| Listed rows tied to the voice | on the spoken word (0.7-1.0 s apart) |
| Siblings (letters, tiles, avatars, rows) | 1-3 f, uneven (e.g. 3,2,2,2), each move ~2× the gap so tails overlap |
| CTA stack | ~8 f |

**Voice wins in a talking-head reel:** a word or element lands on the spoken word (kw-scene `at` from word times); these gaps
only fill what the voice does not set. Holds: 0.45 s floor after a line is complete, ~0.2 s per word for 2-5 words, a single
number 0.5-1.2 s.

## 6. Overshoot and springs [mm 1.6, R1.10, R1.11, R7.3]
Under 9 % of moves overshoot, mostly late (peak after 35 % of the time, median t 0.65-0.70) and small (median 19 % of the move's
travel). popOver as a lean at most once per beat (hook/turn ~1 in 8 moves, proof/CTA ~1 in 18). **One visible spring per
film**: the payoff (snap to 0.9×, spring to 1.0 over ~0.17 s, children on 2 f stagger). bounceHard only there, if at all.
cinetic agrees: overshoot ~0.15 for a brisk UI tail, ~0.3 only for a playful accent, never above 0.4 [cin entrances rule 4].

## 7. Arrive from oversize [mm 3.3, R3.6, R3.6b, R3.7]
An object with identity (logo, word, card, stamp, cursor) starts **bigger** and comes down to rest, never grows from zero, never
only fades up: logo 3.5-3.75× → 1 (39 % of the drop in frame 1, 86 % by 6 f, 1.0 at ~20 f: snapSettle 18-30 f); calm brand
mark 1.86× → 1; first kinetic word 1.94× → 1.31 at 0.30 s → 1.0 at 0.67 s. Spend it once per film, not every beat. Growing from
small is fine only for 1-f-apart cascades, a thing that becomes the next scene, or identity objects starting ≥ 0.3-0.6×.

## 8. Tails, holds and dead frames [cin entrances "smooth motion", cin frames.mjs, mm 1.7, R1.12]
- **Arrive fast, settle long**: position lands in 5-8 f, the tail (focus, scale creep, drift) runs 15-30 f more; focus is
  decoupled from position (lands in 7 f, still sharpening at 22 f) [cin entrances rules 1-2].
- **Every landing has a soft tail**: a settling move keeps 84-90 % of its speed frame to frame (half-life 4-7 f) and runs 12-20 f
  from its peak to rest; a tail under 4 f reads as a dead stop [cin entrances 1].
- **Never stop dead; no dead hold**: a hold over 3 f keeps one living thing (drift 1-3 px/f, 0.5-1 % scale creep, a sweep, a caret,
  a counter tick) [mm R1.12]. cinetic's gate: **FAIL** a still stretch > 15 f before the last 1.5 s, or > 15 % of frames fully
  still; well-made films: ~7 % still (6.9 %), median tail ~9.5 f, ~46.5 pop candidates/min (information, not limits)
  [cin frames.mjs motion]. Human-made whole films are calmer than the 3-7 s moments: mean frame-to-frame luma motion median 6.8
  (IQR 4.4-9.8) [mm 1.7]. Allowed stills: the payoff the viewer must read, < ~1 s (hero figure ≤ 1.2 s).
- End a clip mid-motion; the cut is the edit [mm R1.13].

## 9. Camera [mm 6, cin camera]
| Move | Numbers | Ease | Source |
|---|---|---|---|
| Push / pull size by length | 1.25× for a 6 f punch, 1.4× for 12-18 f, 1.5× for 20-45 f, 2.4× only for slow drifts; reveal pull 1.8× ease-in | glide (push), accelExit (pull) | [mm 6.5, R6.12] |
| Zoom over ~1.5× | interpolate log(scale): the same ratio every frame (kw-scene already does) | any | [cin camera rule 3], [mm R6.13] |
| Reveal / reframe snap | one-frame step (ratio 0.56-0.77), then a decelerating tail 9-18 f | snap + softLand | [mm 6.2, R6.3] |
| Whip | 7-8 f arriving (`whip`), 6-10 f departing (`accelExit`); cut at peak speed; new content on the same vector | whip / accelExit | [mm 6.4, R6.9] |
| Motion blur | only at the peaks of whips / rushes / zooms (4-6 f); holds razor sharp; smear length 0.5-1× that frame's travel, < 0.15 W | - | [cin camera rule 5], [mm R4.2] |
| Pan across the scene | two pushes with different accelerations, never one ease | glide then cruise | [mm R6.4] |
| Parallax | layers at 2-2.4× speed ratios | cruise | [mm R6.5] |
| Hold | camera keeps moving ≥ ~1 px/f (micro-drift); a held shot creeps 0.6-0.9 % over 20 f (expo-out) | cruise / softLand | [mm R6.14], [cin camera 1.1] |
| Pull-back establishing | zoom 0.90 over 23 f in log space | cruise | [cin camera 3.1] |
| Context before a zoom | show the whole before pushing into a detail; never zoom out before the result is read | - | [cin camera rule 9] |

## 10. Kallaway kit: K8 recipes and K9 moves (defaults until K7 measures them)
Names from `presets/kallaway/BUILD-PLAN.md` (K8 examples, K9 list). "Kallaway override" = measured on real Kallaway reels
(K7 `analysts/motion-v2.md`, M49 `benefic motion --track`): fill it, never edit the default row. Times: f @30 (s).

| Recipe / move | Parts and default timing | Ease | Source | Kallaway override |
|---|---|---|---|---|
| myth-vs-truth versus | two cards land 12 f (0.40 s) each on their word; VS badge slams 10 f; the losing side blurs 0 → 12 px and dims over 7 f | softLand · crashIn · gentleIn | [mm 2.1], [cin exits 3.3] | |
| story chain with a camera whip | nodes land 12 f; connector draws 10-15 f; camera whip 7-8 f in at peak speed, blur only on the 4-6 peak frames | softLand · glide · whip | [mm 2.1, 6.4], [cin camera rule 5] | |
| number reveal with counter + chart | number arrives 11 f from blur 12-17 px; values step per frame with shrinking steps over 7-23 f; chart line draws ~23-50 f; hold the number 0.5-1.2 s | snapSettle · cruise (steps) · softInOut | [mm 2.1, R4.7, type R10.1] | |
| list that promotes rows to the header | rows land 12 f on their spoken word; the chosen row flies up 10-18 f while the title leaves 13 f | softLand · glide · accelExit | [mm 2.1, 1.3], [mm type 2.1] | row fly-up: **softLand ~20 f @24 (0.83 s, ≈25 f @30), no overshoot**; next best whip 16 f (M49 track, DgQ64ofO--7 20.10-20.75 s, err 0.008; K7 counted 10 f by eye: the fit includes the long settle) |
| process / flow with connectors | node lands 12 f, connector draws 10 f from the node edge, next node 1.5-2× the base gap before the payoff step | softLand · glide | [mm 2.1], [cin entrances 1.6], [mm type 2.1] | connector draw: **softInOut 10 f @24 (0.42 s, ≈12.5 f @30)**, overshoot ~1 % (M49 track, DfmjvZ4MN6e 47.00-47.70 s, err 0.023; K7 eye 13 f) |
| before / after split | divider wipe 10 f; the before dims/strikes 7 f; the after lands 12 f | softLand · gentleIn | [cin text 2.7], [mm 2.1] | |
| "zero" stamp | stamp from 1.8-2× down to 1.0 in 10 f, passing the mark once (peak 1.18); one-frame camera nudge allowed (≤ 1 per film) | crashIn | [mm 3.3, R3.6, 2.1], [mm R5.5] | |
| ring / crowd turning red | members cascade 1-3 f apart, each 6 f; colour change accent → red 6 f, 1-2 f apart | softLand · cruise | [mm 1.5 R1.8, 3.1 colour] | |
| phone / inbox mockup | phone rises from 0.6 H below, 62-72 % of travel in the first 4 f (11 f); notification rows land 12 f on the word; a scroll accelerates 6 → 250 px/f over ~1.8 s and settles 9 f | snapSettle · softLand · gentleIn → softLand | [mm 3.1 cards/panels, R6.7] | |
| ghost letters before type-on (K9) | each word resolves in place: blur 12 → 0 px, opacity 0.1 → 1, 4 f a word, back-to-back | glide | [mm R4.4] | |
| shine sweep on rows / cards (K9) | a light band crosses in 10-11 f (fast over the start), parks on the key word ~30 f or leaves | softLand | [cin text 2.5] | |
| implode / depth-swap camera (K9) | old view shrinks to ~0.3 on an ease-in over 7 f (cut before it ends), one-frame snap (ratio 0.56-0.77), tail 12 f | accelExit · softLand | [mm 3.2, 6.2 R6.3], [cin exits 1.4] | |
| motion blur on fast entrances (K9) | directional blur along travel on the first frame only, halving each frame over 2-4 f; length 0.5-1× the frame's travel, < 0.15 W | (decay, no ease) | [mm R4.2], [cin camera rule 5] | group from depth: cards cascade in, the group's spread fills in **~5 f @24 (0.21 s), gentleIn** (M49 track, DgNgHiDu3cv 2.55-3.10 s, err 0.018; measures the cascade, not one card: weak) |
| secondary motion: drift (K9) | linear drift 1-3 px/f or 0.5-1 % scale creep on anything held > 3 f; camera creep 0.6-0.9 % over 20 f | cruise | [mm R1.12, R6.14], [cin camera 1.1] | |
| secondary motion: grid parallax (K9) | dot grid at 1/2-1/2.4 of the content's speed (2-2.4× ratio); on a hold the grid creeps 0.02 W per ~87 f (2.9 s) | cruise | [mm R6.5, 1.7] | |
| 3D ring of real thumbnails (K9) | thumbnails cascade 1-3 f apart (softLand 12 f each); orbit ~40° over ~65 f, accelerating into a push | softLand · gentleIn | [mm R1.8], [cin camera 5.1] | |

**kw-scene today vs these defaults** (for K9 work; changing a default is a style change, not a bug fix): camera `whip` 0.3 s
(9 f) on an in-out curve (measured whips: 7-8 f, ease-out arriving); `ease` 0.6 s (18 f) in-out (push 10-22 f, glide); `enter`
`pop` 0.3 s with a back-out overshoot on every element (measured: overshoot on < 9 % of moves); `rise` 0.6 s. M46 lets a scene
name a measured ease and duration per element/keyframe without changing these defaults.
