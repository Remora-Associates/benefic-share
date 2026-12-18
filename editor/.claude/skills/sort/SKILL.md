---
name: sort
description: Benefic M33, sorting recordings into jobs. Takes the camera files and Audacity WAVs the user dropped in inbox/_drop (one long take with several scripts in it, or one file per script, any mix), transcribes them, matches every stretch to a RUBRIC Scripts script, shows the match for approval, then makes one inbox job per script (named by the script id, with script.txt) and marks those scripts Recorded in RUBRIC Scripts. Use when the user says "sort my footage", "I dropped the recordings", "match these to my scripts", "I recorded the to-record ones", "split this recording into the scripts", or approves a sort in the Studio's Sort tab (a studio_wait item of type "sort").
---

# Sort (M33)

## 1. A session
```
benefic sort                 → what is in inbox/_drop (+ new, · sorted before) and the sessions so far
benefic sort --new           → _sort-<stamp>: intake, fast transcript, match → sort-report.md   (run in the background: minutes)
```
Read `projects/<session>/sort-report.md` (not sort.json). Then open the Studio on `#/review/<session>` (the Sort tab opens by itself) and tell the user in a few lines: which scripts were found and how complete, the CHECK lines, what wasn't found, unmatched talk.

## 2. Judge the CHECK lines (you, before asking for the yes)
- **partial (< 60 %)**: they stopped early or ad-libbed. Play it or read the excerpt; say so, don't hide it.
- **not To record**: they recorded a script from another stage. Fine if they meant to; ask if unsure.
- **found in N places**: retakes far apart, or two scripts that open alike. Each place is listed with its excerpt: check it really is that script.
- **no hook found**: they opened with something new. The cut still has the body.
- **unmatched talk**: chatter, or a script that is not in RUBRIC Scripts. Only the user can assign it (Sort tab).

## 3. Apply (only after the user's yes: "Make the jobs" in the Studio, or yes in chat)
```
benefic sort <session> --apply [--only id,id] [--prep]
```
One job per script: `inbox/<script-id>/` (raw + audio pieces, `script.txt`), and the scripts go to **Recorded** in RUBRIC Scripts, and the used files move out of `_drop` to `inbox/_sorted/`. `--prep` starts intake + transcript on each in the background. Then each job is a normal edit (`.claude/skills/edit`); the cut finds every take of every line from `script.txt` and keeps the last clean one.

## Rules
- `inbox/_drop` = raw files nobody has started on (the user's rule, 2026-12-14). `--apply` moves the files it used (+ .aup3/.modd/XML) to `inbox/_sorted/<job>/` (or `<session>/` + WHERE.txt when one take fed several jobs); `benefic sort tidy [--dry-run]` does it for older sorts; `--keep-drop` skips it. Never rename or edit a file's content, never delete; files not yet sorted stay put.
- Never touch an existing job: a second recording of a script becomes `<id>-take2`.
- One recording with many scripts is the normal case: never ask the user to split files.
- If RUBRIC Scripts can't be marked (`--no-mark`, or an error), tell the user to mark them in the app.
- Tests point at their own paths (`BENEFIC_SORT_DROP`, `BENEFIC_SORT_LEDGER`, `BENEFIC_SORT_PREFIX`, `BENEFIC_RUBRIC_DATA`, `BENEFIC_RUBRIC_URL`): never run a test against the real RUBRIC data.
