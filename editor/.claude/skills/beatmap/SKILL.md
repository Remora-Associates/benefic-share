---
name: beatmap
description: Benefic stage 5 (M6), the beat map and scene plan. Decides what appears on screen and when (clean face, an overlay, a full-screen graphic, or B-roll) for every part of the cut, anchored to the words, checked against hard ceilings, and shown as storyboard stills over real frames for the user to approve in the Studio before any graphic is built. Use after the cut (and audio) when the user says "plan the graphics", "beat map", "storyboard", "what goes on screen", "next" after an approved audio stage, or gives notes on the plan ("drop the B07 graphic", "use option B").
---

# Beat map & scene plan (M6)

**Method brain (B7):** Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\BRAINS\short-form-academy\brain\editing.md §5-§7, §9 and hooks.md §2, §6: hook switches every 1-2 s, first value under 4 s, body switch every 3-5 s, motion every 2-3 s, naked A-roll ~2 s max, split ~50 % with full screen only for talking beats / hook line 2 / re-hooks, re-hook every 20-30 s at but/therefore, literal visuals (video > photo > text). User rules and the style win (docs/SFA-BRAIN.md).
**B10 (2026-12-12):** give every beat one of the 10 editing components (editing.md §2) and stack them; mark each re-hook beat `"rehook": true` (or land the "but" / "therefore" sentence on a switch); keep naked A-roll (face + captions only) to ~2 s. `benefic audit` warns `sfa-rehook`, `sfa-naked` and `sfa-split` (split far from ~50 %, editing §7).

## 1. Suggest
```
benefic plan <job> --suggest --json
```
Writes `plan/beatmap-words.md`: every word of the cut numbered, by sentence, with **candidates** (spoken counts, ordinals/lists, names and brands, numbers/%, B-roll filename matches, and M15 **look-away** windows from the cut: the speaker is off the lens there, so put B-roll, a punch-in or a graphic on that sentence) and the **music beat grid** of any track in the job (tempo, downbeats, drops, confidence). Also an all-face draft `plan/beatmap.json` (kept if one exists; `--replan` replaces it).

## 2. Write the plan (your job): the rules
Read the whole listing first. Then:
- **Most of the video is a clean face, and that is correct.** A graphic on every line is failure. When in doubt: face.
- **A graphic is earned**: a thing the words name (a person, brand, book, product), a **count** or list, a number/stat, or a mechanism with no footage. "It would look nice" is not a reason.
- Treatments: `face` (default) · `overlay` (the face stays fully visible; one small thing lands on it) · `fullscreen` (hides or splits the face; only for a count that needs its objects, or a mechanism) · `broll` (cutaway footage: `broll.asset` = a job B-roll id, `lib:<id>` from the user's own library, or a file in the job; or `broll.query` = what to find).
- **M25 pictures for B-roll beats, in this order:** (1) the user's own library: `benefic broll search "<the line>" --job <job>`, read the descriptions, `benefic broll use <job> <beat> <id>` for a real fit; (2) otherwise write `broll.query` (2-4 concrete visual words, not the sentence) and run `benefic assets <job>`: 3 options per beat (own → Openverse → Wikimedia → Pexels if on), then look at the NEEDS A LOOK sheet, `--drop` watermarked / wrong ones, `--pick` the best (or leave the pick to the user in the Studio Visuals step); (2b) M39 old film: when the style or the user wants a retro / archive feel (or nothing modern fits), set `broll.archive: true` or run `benefic assets <job> --beat B05 --archive`: public-domain archive.org film only (no library, no images); the query must be what a 1940-60s camera filmed ("hands typing on a typewriter", not "productivity"). The automatic 3 frames are often weak: read `assets/found/<beat>/archive-survey.jpg` (every thumbnail, `a@<s>` / `b@<s>`) and set your own with `--archive-frames "B05=b@834,a@297,a@657"`; `--pick` cuts only the beat's seconds inside one shot (about 20 s); `--credits` adds the archive.org line; (3) nothing fits: a graphic or the face. Then re-run `benefic plan <job>`. Never invent a picture of a real person, product or place the words name.
- **M30 picture slots** (`"treatment": "picture"`): real pictures in a box by the head while the face stays fully visible, one per phrase. Use one when the line names concrete things in quick succession (categories, products, places, proof: a screenshot, a result) and a full-frame cutaway would hide the speaker too long; not for an idea with nothing literal to show. Pick the anchor from `benefic head <job>`: `overhead` when the room above the head is big enough (a landscape box), `chin` / `card-below` for below-head explainers, 16:9 = `side` (beside the head). Layout `single` (hard cuts, a new picture on the first word of each phrase, 0.8-2 s each), `trio` / `grid` for "these three / four" (cards appear on their words), `screen` for a screenshot or web page.
  ```json
  { "id": "B09", "first": 130, "last": 155, "treatment": "picture", "why": "show: each thing he lists, as it is said",
    "slot": { "anchor": "overhead", "aspect": "16:9", "layout": "single",
              "pictures": [ { "asset": "assets/found/B09-P1/1-openverse.jpg", "from": 130 }, { "asset": "lib:abc", "from": "cap-w138", "in": 1 }, { "query": "espresso cup", "from": 147, "fy": 0.4 } ] } }
  ```
  `from` = a word number or caption id `cap-w<N>` (the start snaps to its phrase); `asset` like a B-roll beat's, or `query` → `benefic assets <job>` hunts it (`--pick B09-P3-1`); clips play muted (`in` = start second); `fx`/`fy` aim the crop. It counts as a graphic beat for the ceilings. A box that doesn't fit (too small in the room by the head, over the face) is a FAIL with the reason: change the anchor, aspect or layout. `"z": "behind"` (+ `tuck`) puts the box behind the person instead (the head over the bottom of the box, the cut-out depth look of big-type / pop-out / natural-story styles): use it when the room above the head is tight or the style is a depth style, not as a way round a box that would hide the face in a plain style; it costs the whole-reel matte once per cut (GPU minutes). A cut-out product or logo (`benefic matte <job> --still <file>`) works as a slot picture and floats see-through. Full shape: `benefic help slots`.
- **M31 phrase-picture styles** (overhead-explainer, below-head-explainer, tiktok-style): read the style's STYLE.md first; it gives the exact slot object. Explainers: picture beats back to back (≤ ~10 s each, ≥ 0.5 s clean between), a new picture on the first word of every phrase and ALWAYS on a phrase right after a cut (that hides the jump in their gates); below-head refused with "use overhead-explainer instead" = switch the style. tiktok-style: one short picture beat every 4-6 s (1.2-3 s, none before 0.8 s) and the boxed hook in gfx.json.
- **Land on the word.** `anchor` = the word carrying the picture ("two", "Alta", "price"), never a filler word. Items land one per word (`items[].word`), never before the anchor.
- **A count must match**: if the words say "two", `count: 2` and exactly two items. Never invent content the speaker didn't say (no made-up "three reasons"). When the number is not a count of things ("plus four weeks after" on a card that already reads "Sale + four weeks"), set `"countWaived": "<why>"` on that beat instead of shrinking its span (user, 2026-12-14, mm-sale-borrowed n9).
- **M30 cards and boards** (kinds that pick the template; `benefic help gfx` has the params):
  - Full-screen cards (`"treatment": "fullscreen"`, `"layout": "full"`): `flip`, `statement`, `caps`, `payoff`, `typecard`, `paper`, `spotlight` (logo), `uicard`. Items are the words as said, each on its word; item extras: `tone` (flip), `size` / `key` (statement), `style`, `image` (paper object). Earned like any full-screen graphic: a claim, a payoff, a named brand, a turn; 2-6 s, on a cut, never two in a row.
  - Boards (`"treatment": "overlay"`): `ranking` (top 5), `tier`, `tchart`, `ifthen`, `numbered`. Earned when the video IS a list: a ranking, a tier list, this-versus-that, if/then steps, "N things". One beat holds the whole list (up to 40 s, 12 items); every item needs `word` (its name), optionally `verdict` (the word number of its rank / verdict, may come before the name), `slot` (rank 1-5, tier S-F, column), `image` (`lib:<id>`, a job B-roll id or a job file). The count rule doesn't apply to boards; the validator refuses a rank or slot given twice.
  ```json
  { "id": "B11", "first": 188, "last": 278, "treatment": "overlay", "kind": "ranking", "anchor": 189, "layout": "lower", "why": "example: five things he names, one board",
    "items": [ { "text": "Alta", "word": 189, "image": "assets/found/alta.jpg" }, { "text": "Moku", "word": 223, "image": "lib:abc" }, { "text": "Snow", "word": 240 }, { "text": "One feature", "word": 266 }, { "text": "A little bit of proof", "word": 275 } ] }
  ```
  A board-led video spends far more of its runtime on graphics than the default ceilings allow: that is a style decision (the style's `beatmap.json`), never a reason to edit the ceilings for one job.
  - M31 card styles (`logo-spotlight`, `flip-cards`, `glow-stack`, `line-by-line`, `cinematic-type`; each STYLE.md has the table): start a card / B-roll window on the first word after a cut and end it on the sentence before the next cut (their tail is 0.3 s, so it snaps onto that cut); the audit takes the built (snapped) times from gfx/spec.json. glow-stack = all face + the hook. cinematic-type: rotate window kinds (B-roll `"tint": "bw" | "teal" | "warm"`, typecard, uicard), never the same kind twice running, full-frame windows ≤ 35 % of the runtime, ~1 in 6 words in `gfx.json` `captions.emphasis` (the serif swap). Any graphic beat whose words say a number needs a count: leave number words out of a card's span or end it before them.
  - M31 long-form styles (`ear-to-ear`, `minimal-youtube`, `tips-breakdown`; 16:9, each STYLE.md has the grammar): ear-to-ear = mostly face, overlays only high in the frame (never at eye level beside the head, where the captions sit); minimal-youtube = only text on black (`"kind": "blackout"`, a fullscreen beat, the words exactly as said, 2-5 s), pictures beside the speaker (`anchor: "side"`, 3-8 s) and the camera (held punches come from `analysis/energy.json`, not from the beat map); tips-breakdown = a dense intro (a graphic every 4-6 s), `"kind": "chapter_marker"` on each point (gfx.json `params: { n, of }`), `side_text`, `impact`, never a `variant` for those three (the video's seeded look, `benefic look`, sets it).
  - M31 board styles (`top-five`, `pack-ranking`, `this-versus-that`, `rapid-list`; each STYLE.md has the grammar): one board beat for the whole list; kind `rapid_list` = the rapid board (an item `"slot": "cta"` on the spoken keyword is its comment-box ending). With the style gates on, put every graphic's start and end on a cut or ≥ 0.5 s from one (two switches closer than 0.5 s fail `hold`): move the anchor or the last word, and start a board on the sentence before its first item when the first name sits just after a cut.
- **Space them**: never two graphic beats in a row; a clean face between graphics; no very long bare stretch (the validator knows the numbers; don't state them anywhere else).
- **Layouts fit the format** (from the cut): 9:16 overlay `top|center|lower`, fullscreen/broll `split|full`; 16:9 overlay `float|panel`, fullscreen/broll `split|full`. Keep overlays out of the bottom caption zone and **off the face**: look at the stills (a `center` overlay on a centred talking head covers the face).
- **Options**: give 2-3 genuinely different `options` (`{id, layout, look}`) on the beats where the choice matters, and a `pick`. The user chooses in the Studio.
- Music (if the job has a track): `"music": {"asset": "...", "offset": 0, "snap": true}` makes graphics start on the nearest beat (within 0.15 s); `"snap": "onset"` (M52) puts them on the nearest strong music hit instead (else the beat): use it when the track has clear hits listed in beatmap-words.md (`Music hits`, and `hits …` / `DROP bar N` on candidates) and a graphic should land with the music. The grid comes from librosa when `engine/py/.venv-audio` exists (M51), else the JS finder; the music line says which.
- Every beat has a one-sentence `why`. Beats tile the words: every word in exactly one beat, in order.
Format and an example: the header of `engine/lib/beatmap.mjs`.

## 3. Check
```
benefic plan <job> --json          # --no-stills while iterating
```
- The validator fails the plan on: coverage gaps/overlaps, filler anchors, items before the anchor or too close, counts that don't match the words, durations outside the limits, graphics back to back, too little clean face between graphics, a long bare stretch, too many graphics per minute, too much of the runtime or too many sentences with a graphic, layouts that don't fit the format, B-roll that isn't in the job.
- **Fix the plan, never the ceilings.** They live in `presets/default/beatmap.json` (and `profile.json` `"beatmap"`) and belong to the user.
- On PASS it times every beat (`plan/beatmap.timed.json`) and draws **storyboard stills over real frames** (`plan/stills/`, sheet `plan/storyboard.jpg`): one per option, 0.6 s after the anchor, the graphic mocked in its layout, the words underneath. **Look at the sheet yourself** before showing the user: anything over the face, unreadable, or not earned gets fixed first.
- If the cut changes later, the next `benefic plan` **re-bases** the plan onto the new words automatically (anchors follow their source words; words put back go to the neighbouring face beat) and says so.

## 3b. Editorial audit (M26): `benefic audit <job>`
The decision engine on top of the validator (from the pack's educational decision engine). Every **graphic beat** carries `"reason"` from the fixed vocabulary `explain · demonstrate · evidence · example · simplify · curiosity · emphasis · momentum · memory` (or starts its `why` with it: `"why": "explain: …"`) and `"score"` 1-5 (5 hook / promise / key framework or conclusion · 4 new section, comparison, list, story · 3 supporting · 1-2 usually nothing). A face stretch that is a decision gets `"left_alone": true` + a why (a story, a feeling, a strong line). `"textLed": true/false` overrides the text-led guess.
- **Errors:** no reason / not in the vocabulary / no score; a left_alone with no why; nothing changes on screen in the first 3 s (a graphic, B-roll, punch-in or the hook block counts); speaker visible under 65 %.
- **Warnings:** a gap over 5 s with nothing new in the first 30 s; the same component/template again within 150 s; 3 moments in a row in the same state (overlay / split / full / broll-full / punch); more than 40 % text-led; speaker visible under 70 %; a 1-2 given full/split, a 5 given only an overlay after 45 s; over a third "momentum"; body over 9 moments a minute; a face stretch over 75 s not marked left_alone.
- Speaker visible: full-screen graphics and full-frame B-roll (beat-map broll beats + `gfx.json` `inserts`) hide the speaker; split layouts keep them. Punch-ins from `gfx.json` `moves` count as visual changes.
- Report: `audit-report.md` + `plan/audit.json` (`--json`, `--strict` = warnings fail too). Fix the plan, never the rules (`AUDIT_RULES` in `engine/lib/editorial.mjs`; a deliberate per-job change goes in `plan/audit-rules.json` and is said out loud).

## 4. Approve in the Studio
Open the Studio (`studio_open`), tell the user: the **Plan** tab has a card per graphic with its stills; click a still to pick that option; type a note on a beat; **Approve** (top bar, beatmap) when it's right. Then `studio_wait`: picks (already saved, storyboard redrawn), beat notes (change `plan/beatmap.json`, run `benefic plan`), and the approval come back to you. The GFX / B-ROLL lanes show the beats; the MUSIC lane shows the beat grid.

## Report (short)
Number of graphic beats vs the ceiling, share of runtime, what each graphic is (one line each), the options offered, PASS. Then ask for approval in the Studio. M7 builds the graphics only from an approved plan.

## Notes become rules
A preference ("fewer graphics", "never full-screen", "always tag names") goes into this file's rules (rewrite, don't stack) or, for numbers, into `profile.json` `"beatmap"` with the user's OK; log it in `docs/01-PLANNING-PROCESS.md`.

## Script cues (M35)
A job with a RUBRIC script (`project.json "script"`, from `benefic sort` or `benefic script <job> --link <id>`) gets its
script's own cues placed on the cut by `benefic plan <job> --suggest` → `plan/script-cues.json` and a "Script cues"
section in `beatmap-words.md`; the draft beat over each says so (`"cues": ["C2"]`).
- `[SHOW: Billie, the gift bundle at the top]` = the user planned a visual there: B-roll, a picture slot or a screen of
  that thing on those words. Find it (own library, the job's B-roll, the asset hunt) before inventing something else.
- A footnote (`[FOOTNOTE 1: say "…"]`) = a spoken credit: show the reference's `onscreen` line (in script-cues.json) as a
  calm source tag while it is said, or a cutaway of the book (Old Books style) over it.
- `benefic plan <job>` re-places the cues on the current cut and prints `CHECK script cue …` for any cue with no
  non-face beat over its anchor. Either give it a visual or add `"cues": ["C1"], "cueSkip": "<why>"` to the beat.
  An unplaced cue (its words were cut, or two spots match) is listed too: place it by reading, or cueSkip it.

## Storyboard plan (M36)
If the user made a pitch board in RUBRIC Storyboards for this video (project id = the script id, or `project.json
"storyboard"`), `benefic plan <job> --suggest` maps each shot onto the cut (`plan/board.json`; shots with a "Say" /
"Line" bullet match hardest; a shot with no shared words is placed by its planned position and marked "by position"),
copies the stills to `assets/board/<shot>.jpg` and lists the shots + open board comments in `beatmap-words.md`.
The board is the user's plan: build each shot on its sentence (the still can be the picture itself, or the brief for a
graphic / B-roll), or put `"shots": ["<shot>"]` on the beat that covers it with the reason in `why`. `benefic plan`
prints `CHECK board shot …` for a shot with no graphic in its sentence and no acknowledgement. The Plan tab shows the
board as a strip (click = go there; dashed = placed by position, check it). No board = nothing changes.
