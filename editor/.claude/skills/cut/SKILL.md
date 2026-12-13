---
name: cut
description: Benefic stage 3, the rough cut. Keeps the last clean take of every line and removes false starts, retakes, asides, fillers, doubled words and long pauses. Edges are snapped to real pauses in the mic audio, the cut is rendered frame-exact, camera audio stands in where the mic failed, and the result is verified by re-transcribing it. Use after transcription when the user says "cut", "rough cut", "next", "tighten it", "remove the retakes", or gives notes on a cut ("put back the line about…", "cut the bit where…").
---

# Rough cut (M3)

**Method brain (B7):** Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\BRAINS\short-form-academy\brain\editing.md §1, §3 steps 4-5, §4: best take by expression/intonation/flow, no dead space before the first word, trim breaths in the first half, keep some, cut fluff lines, eyes-closed test. User rules and the style win (docs/SFA-BRAIN.md).

## Before you run
- `projects/<job>/PLAN.md`: transcribe must be done. If the transcript has misheard names, fix `vocab.txt` and re-transcribe first (the verify step relies on the same words).

## 1. Detect
```
benefic cut <job> --suggest --json
```
This writes:
- `plan/cut-candidates.md`: every line numbered (`L001 #0-12`), marked `keep` or `DROP retake→L007 / false-start / aside`, with in-line `drop` (fillers, doubled words, restarts) and `note` lines (stutters, maybe-fillers, **uncovered voiced sound** = a hidden "um" or false start the transcript missed). It also has **mic health (L3)** (dropouts, clipping, no-mic stretches where camera audio will stand in) and the **A/V sync check** (mic vs picture, should be within ±20 ms).
- M15: **speech the transcript missed** (silero-vad islands with no words, each transcribed on its own): `note … heard on its own as "…"` under the line it sits in. These are restarts and mutters the whole-file transcriber skipped; check the keep around them. `--no-islands` skips this.
- M15: **a script** (`inbox/<job>/script.txt`, or `--script <file>`; numbered or plain lines): every attempt at every line is found by alignment (`## Script takes`: FULL/part, coverage, extra words) and the draft plan keeps the **last clean full take** of each line, in script order. Still read it: a FULL take with extra words is marked; a line marked NOT FOUND was never said.
- `plan/cut-plan.json`: the draft plan (all unflagged lines kept). An existing plan is never overwritten (the new draft goes to `cut-plan.auto.json`) unless you pass `--replan`.

## 2. Edit the plan (this is your job, not the script's)
Read `cut-candidates.md` top to bottom like an editor:
- **Last clean take wins.** For every group of retakes, keep the last *complete, fluent* one. If the last take is worse (stumbles, trails off), keep an earlier one and say why.
- Check every `DROP`: a false positive (two lines that legitimately start the same way) must be put back.
- Check lines the detectors kept: a retake can start differently, so read for meaning, not just matching words.
- Asides, slates ("video is recording"), swearing at a mistake, "okay, again": drop them.
- Keep the speaker's intended text exactly. Never stitch half-sentences from different takes unless the join is at a natural pause.
- Plan format (word indexes from `analysis/words/<clip>.json`; segments play in the order listed; a pickup is a segment from another clip placed where it belongs):
```json
{ "settings": { "maxPause": 0.5, "preAir": 0.08, "postAir": 0.12, "cutBursts": true, "backup": "auto" },
  "segments": [ { "clip": "raw01-c0001", "words": [137, 160], "drop": [142, [150, 151]], "why": "last clean take of the intro" } ],
  "cuts":     [ { "clip": "raw01-c0001", "words": [12, 136], "why": "intro retaken 11 times" } ],
  "audio":    [ { "clip": "raw01-c0001", "from": 61.2, "to": 63.0, "use": "camera" } ],
  "clips":    { "raw01-c0001": { "rotate": -90, "why": "camera mounted sideways" } } }
```
  - `maxPause`: pauses longer than this inside a keep are cut out (tighter = smaller). `preAir`/`postAir`: seconds of room tone kept before/after words.
  - `clips.<id>.rotate` (90 / -90 / 180): **look at the intake contact sheets first.** A Sony mounted sideways for vertical video writes no rotation metadata, so the footage arrives on its side. Check `conform/joins.jpg` after rendering to confirm it's upright.
  - `cuts[].why` explains removed stretches in the review. `audio` forces camera audio for a stretch (on top of the automatic L3 patches; `"backup": "off"` disables those).

### Face-scored takes (M26)
`--suggest` scores every retake of a line on the face **inside its own words** (YuNet face scan of only those frames, no new model): a blink in the words (the M15 closed-eye detector, or an eye-openness dip measured from the eye patch: vertical edge energy + dark pupil share, normalised per take), face found, head on the lens. **A take with a blink in its words loses to a clean one even when it is not the last**; among clean takes the last still wins; with none clean the best score wins. Candidates: the kept line + up to 3 earlier *complete* takes of the same line (no script), or the clean full takes of a script unit. What happened is in `cut-candidates.md` ("Face-scored takes"), the plan's `"takes"` (score, blinks, reason per take), the segment `why` ("face: L075 … instead of the later L076 …") and `cut-review.md`. Read it like any detector: a "blink" can be a look down; if you disagree, put the other take back by hand and say why. Off: `--no-face-takes` or `settings.faceTakes: false`. Cost: about 30-35 face frames a second (a 23-min take with ~40 retaken lines takes a few minutes).

## 3. Dry run and read the review
```
benefic cut <job> --dry --json
```
Read `cut-review.md` completely: every `KEEP`/`cut` row, the **KEPT TEXT** (read it as the viewer will hear it), and every `CHECK` line:
- `kept twice` = a retake left in (or a phrase the speaker really repeats: decide).
- `cuts into "word"` / `no pause between` = an edge inside speech: move the segment boundary to a sentence end.
- `filler kept`, `uncovered voiced sound kept`: drop it or accept it.
- **Blink-safe edges (M15)**: the review says how many edges opened or closed on shut eyes and which were slid off (≤ 6 frames, only through quiet audio). The detector catches clear blinks, not every lowered lid (measured on _test-raw: it fixed 2 of ~8 edges that showed shut or lowered eyes). **Look at `plan/edge-eyes-<clip>.jpg`** (the eyes at every segment's first and last frame). For an edge on shut eyes, set the segment's exact `"in"`/`"out"` a few frames into the pause, or leave it for a cover (B-roll or punch-in).
Fix the plan and dry-run again until the CHECKs are resolved or deliberately accepted.

## 4. Render + verify
```
benefic cut <job> --json            # fast review copy from the 540p proxies
benefic cut <job> --full --json     # full quality from the originals (slow on CPU; for checking picture)
```
Outputs: `conform/cut.mp4`, `timeline.json` (V1 picture, A1 mic voice, A1cam camera scratch muted, backup patches, joins), `conform/words.json` (words on the cut's clock, each anchored to its source word), `conform/verify.md`.
- **Look at `conform/joins.jpg`** (frame before | after every join): picture problems (sideways, wrong clip, a blink at a cut) only show here.
- **Verify** re-transcribes the cut and compares it with the plan's words. Only issues **near a join** matter (MISSING = a clipped word, EXTRA = leftover junk, REPEAT = retake left in); differences away from joins are transcriber noise on untouched audio. CHANGED = heard as a similar word (not a cut problem). Runs of 3+ missing words get a second listen; anything still unheard fails. Edge CHECKs in the review are marked `verify heard it intact ✔` or `✖`: listen to every ✖.
- **Mic failures (L3):** where the Audacity mic went digitally silent or wasn't recording, transcription already filled the words from the camera mic (`audio: "camera"` in the words file) and the render plays camera audio there (level-matched, 10 ms crossfades). Clipping is patched the same way. `mic-silent` notes (mic at its noise gate while the camera hears voice) are usually off-mic muttering: patched only if a kept word is inside.
- Jump cuts: `big`/`visible` joins are listed in the review and timeline; later stages hide them with B-roll or punch-ins.
- **M19 transitions** (sparingly: a new section, a reveal; a talking head lives on hard cuts): plan `"transitions": [{ "join": 3, "type": "dissolve", "dur": 0.4, "ease": "inout" }]` (join k = between segment k and k+1; or `"at": <cut seconds>`). Types: `dissolve` (hide a jump cut), `dip` (black: new section), `flash` (white: reveal), `smooth-left`, `smooth-up`, `slide-left`, `push-up`, `wipe`, `circle`, `zoom`, `blur`, `pixelize`; eases `linear`, `in`, `out`, `inout`, `expo`. Picture only: the window is centred on the join from source handles (the outgoing shot runs on, the incoming one starts early), the **voice stays a hard cut** and the length never changes. Short handles shrink it (CHECK in the log). Recorded in `timeline.json` "transitions"; the export renders them again from the originals; QA measures each one (no pop, steady, eased); the Studio's live edit shows them from the rendered cut.
- Re-renders are incremental: unchanged segments are reused.
- **Chapters (M30):** for a list or long video, hold the pause before each new point: `"holds": [[<last word # before the point>, 1.7, "<short title, 2-6 words>"]]` on that segment; the graphics stage puts a chapter card on it. Pick a real pause (≥ 1.4 s natural is best: nothing is frozen, only kept).
- **M15 voice joins:** every join is a 35 ms equal-power crossfade made from real audio handles (`settings.xfadeMs`; length unchanged, no dip to silence). Each take's speech level is matched to the median (±3 dB, `settings.levelMatch: false` to turn off). The review's "Voice joins" line gives the spread and the worst join.
- **M15 hidden restarts:** verify also splits every kept piece at its pauses and transcribes each part on its own (turbo). A `RESTART` row (two parts opening with the same words) is a retake inside a keep that the whole-file listen merged away: drop the earlier attempt. `RESTART-ACROSS-JOIN` = the same across a join. Verify fails until they're gone or accepted.
- **M15 look-away:** `conform/look.json` lists the moments the speaker isn't on the lens. `keep` = a blink, glance or small nod (stays on screen). `cover` = a real look-away: head turned past 12° for 3+ frames, eyes shut over 0.5 s, or face lost. `timeline.json` "cover" carries them to the beat map, so B-roll, a punch-in or a held graphic goes there.

## Report (short)
Kept length vs raw, number of segments, what was removed (retakes / asides / fillers in a sentence), the verify result, any camera-audio patches and A/V sync result, and the CHECKs you accepted and why. Then ask the user to watch `conform/cut.mp4`.

## Notes from the user
Apply the note to the plan, re-run, and if the note is a preference (e.g. "leave more air", "keep my 'so' at the start"), make it a rule: change the plan `settings` default in `engine/lib/cut.mjs` DEFAULTS or add the rule to this skill (rewrite, don't stack), and log it in `docs/01-PLANNING-PROCESS.md`.

When the user approves: `benefic approve <job> cut`. A re-cut after later stages marks them stale.
