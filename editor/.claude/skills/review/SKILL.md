---
name: review
description: Benefic stage 9 (M10), review and revisions. Automatic QA of the finished video (black or frozen picture, flashes, a graphic over the face, text on screen too short to read, repeated words / retakes left in, lip sync, dropouts, clipping, 10 fps contact sheets), the notes round with the user in the Studio (fix at the right stage, re-render only what changed, "Check fixes" tour with before/after), and "bake it in": an approved note becomes a rewritten rule, logged with its diff in NOTES_LOG.md. Use after the sound (or any rendered stage) when the user says "check it", "QA", "review", "I left notes", "make that a rule", "remember that for next time", or "next" after the mix.
---

# Review & revisions (M10)

**Method brain (B7):** run Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\BRAINS\short-form-academy\brain\editing.md §14 (editor QA checklist) on the review render, plus a silent watch and an eyes-closed listen; benefic audit adds sfa-* warnings. Cite the brain section in each note. User rules and the style win (docs/SFA-BRAIN.md).
**Hook check (B10, 2026-12-12):** `benefic qa` adds `hook` CHECKs from the first ~3 s of speech + the title text (opener phrases read from hooks.md §11; title missing / over 5 words / echoing the speech / a question; no shared word = possible misalignment, hooks §2). Look at the hook frames, then write ONE line in the review note judging what no script can: on-target, a curiosity loop from contrast, the silent check and the eyes-closed check (hooks.md §9 A-B), and whether the reel stays inside its signature style (editing.md §11). Posting and analytics after export: the post kit and `benefic posted` (docs/SFA-BRAIN.md, B13).

Goal: one or two rounds of notes take the edit from about 85% to done, and the editor learns from each.

## 1. QA first (no tokens)
```
benefic qa <job>                 # the finished video (cut-mix.mp4, else the newest picture)
benefic qa <job> --video <file>  # any other render
```
`qa-report.md` + `qa/qa.json` (each issue: time, kind, FAIL or CHECK, a frame in `qa/frames/`), `qa/sheets/sheet-NNN.jpg` (10 fps, 3 s per sheet: sheet N starts at (N−1)×3 s, white gaps).
- **FAIL** = must fix: black picture, frozen picture ≥ 1 s, a flash (the picture jumps away and back within 0.5 s), a graphic over ≥ 30% of the face, sound dropout inside a word, clipping, lip sync off by > 80 ms (median of 30 s windows, mouth motion vs the sound level; the planted 160 ms delay measures +162 ms).
- **CHECK** = look and decide: two hard changes close together, a graphic over 12–30% of the face, text on screen shorter than about 1 s + 0.3 s per word, a caption under 0.35 s, a doubled word, a 3-word phrase said twice within 6 s (a retake left in, or just emphasis).
- **Look at the frames and the sheets around each issue yourself** before telling the user anything. Fix FAILs at their stage; for CHECKs say what you decided.
- The planted-defect test (`node engine/test/qa-test.mjs`) proves every detector: re-run it if you change qa.mjs.

QA also fails (M41) a caption or graphic that spells a glossary name wrong (`benefic glossary <job>`) and (M42) a caption or graphic under Instagram's UI (`benefic safezone <job>` draws it in red).

## 2. The notes round (Studio)
Open the Studio (`studio_open`) and loop on `studio_wait` (see the studio skill). Each note now carries **what they saw**: a frame of the finished video (graphics, grade and captions in it) besides the source frame and close-up.
For each note: `studio_note_update` status `claude` → fix it **at the right stage, re-rendering only what changed**:
| The note is about | Change | Run |
|---|---|---|
| the cut (a word, a pause, a take) | `plan/cut-plan.json` | `benefic cut <job>` (the later stages turn stale: redo them) |
| a graphic | `gfx/gfx.json` (that beat) | `benefic gfx <job> --only B07` (only that graphic re-renders) |
| captions | `gfx/gfx.json` captions | `benefic gfx <job>` (captions reuse unchanged states) |
| the colour | `grade/grade.json` | `benefic grade <job>` |
| a sound / the music | `sound/cues.json`, `sound/sound.json` | `benefic sound <job>` |
Then `benefic qa <job>` (nothing new may FAIL), then `studio_note_update` status `fixed` with `stage`, `target` and a one-line reply. Marking it fixed (after the render!) grabs the **after** frame at the note's moment in the new cut (mapped through its source clip, so a re-cut can't lose it).
The user presses **▶ Check fixes (watch only the changes)**: each fixed note plays from 2 s before to 2 s after its moment, with before/after side by side; **Approve** (optionally **make it a rule**) or **Reopen** with what is still wrong (it comes back to you through `studio_wait`).

## 3. Bake it in
When a note comes back approved with **make it a rule** (or the user says "always…", "never…", "remember that"):
1. Find the rule it implies and **rewrite** it where it lives: `presets/default/<stage>.json` (sound keywords/levels, beat-map ceilings, design tokens, grade, audio), `.claude/skills/<skill>/SKILL.md` (how you decide), or `profile.json`. Rewrite the existing rule; never add a second rule that contradicts it.
2. Log it: `benefic bake <job> --note n3 --file presets/default/sound.json --rule "money sound only for revenue words"` → `NOTES_LOG.md` gets the note, the rule and the **diff** of the file (against its snapshot from when the notes were sent), and the note shows the rule in the Studio.
3. Tell the user the rule in one sentence. Also add a line to the session log in `docs/01-PLANNING-PROCESS.md`.

## Done
When every note is approved and QA has no FAIL, ask the user to approve **review** (top bar). Next: export (M11).

## RUBRIC Storyboards review (M37)
A job with a RUBRIC script (or a storyboard) is also reviewable in RUBRIC Storyboards: every review render is imported
there as `<script id>-edit` (shots = the beats), and comments sync both ways with the Studio notes (on opening the job,
after each Studio render, every 20 s while the job waits at the review gate, or `benefic storyboards <job>`). Notes that
came from there carry `"from": "storyboards"`; treat them exactly like Studio notes (they reach you through studio_wait).
Fixing a note (status fixed) closes the comment there with appliedIn; the user may also close or reopen it there.
Never delete a comment in Storyboards to tidy up: a deletion only unlinks. Off for a job: `project.json "storyboardReview"`
names another id; off everywhere: `settings.json "rubricStoryboards": { "review": false }`.
