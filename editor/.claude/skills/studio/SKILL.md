---
name: studio
description: Benefic M4/M21, the Studio. The VideoHub-style browser app (Films / Now / Renders / Effects / Tutorials pages, the review page with live playback of the edit, timeline, script, drawing tools and quick notes on frames, compare, trims, approvals) and the review loop with the user through the benefic-studio MCP tools (studio_open, studio_wait, studio_wait_any for several videos, studio_note_update, studio_ask). Use after a cut is rendered, or when the user says "open the studio", "let me see it", "preview", "I'll leave notes", "check my notes", reviews several videos at once, or pastes a "Benefic Studio notes" block.
---

# Studio (M4, rebuilt in M21)

## Open it
- With the MCP tools (preferred): `studio_open` with the job. The tools come from `.mcp.json` (server `benefic-studio`); if they're missing, the user needs to approve the project MCP server and restart Claude Code.
- By hand: `benefic studio <job>` (reuses a running server; http://127.0.0.1:50300).

The layout (M21, VideoHub look, lime on near-black): a left rail (Films = every video as a card with its status, Now = what is working / waiting for the user / Claude's turn / renders, Renders = the one queue for every video + the machine slots, the last video), the top bar with the Claude pill (opens the drawer: its question, the edit loop step by step). The review page (`#/review/<job>`; old links `#<job>` still work): a top row (video, Live edit / Rendered, compare Single / Side by side / Wipe / Difference against the rendered cut, GFX / Mix / Grade / Safe zones, stage pills), a tool rail (Note V, Pen P, Arrow A, Box R, Circle E, Text T, Pin, Eraser X, colour + width), the picture, the transport (round play, ±5 s, frames, typed time `1:23.45 · 83.4 · f1234 · +2 · +10f` with G, speed, I / O range, loop, zoom slider, follow), the side panel (Notes · Script · Plan · Grade · Sound · Clips · Checks; **Send to Claude** pinned at the bottom), the dock (edit bar + timeline with folding rows, M/S on the sound rows, overview bar). Splitters resize and remember; ? shows every key.

Two reference pages on the rail (no job needed):
- **Effects** (`#/effects`): every effect / look Benefic can do, a section per source (Ajené Pinnock, motus, HyperFrames, the tutorial, Inspirations, Digital Empire SFX, your own, Benefic originals) with a credit and licence line; each card has a preview (a still that plays a silent loop on hover; SFX cards play their sound in the detail), what it does, "use it when", and the exact setting (copy button). Filter by type, search; click for a big preview + full detail. Data: `assets/library/library.json` from `benefic library` (served at `/api/library`, previews at `/library/previews/`). When you add a template, style or SFX, run `benefic library` again (only the changed previews render). When the user points at an effect there, use its how-to line as written.
- **Tutorials** (`#/tutorials/<slug>`): `docs/tutorials/*.md` (file-name order, title = the first `# ` heading) rendered by the Studio's own Markdown renderer (`ui/md.js`: headings, lists, code with a copy button, tables, links to other tutorials, images from `docs/tutorials/`). Keep them true to the code when a command changes; a new topic = a new numbered file.
The rail's logo and the favicon are the Benefic turtle (`assets/brand/turtle.svg`, `turtle-512.png`; favicon `ui/turtle.svg`).

Tell the user in one or two sentences what they can do: play the edit (Live edit = straight from the proxies with the mic sound, no render; Rendered = the last cut.mp4), drag segment edges on the VIDEO lane to trim or restore, S to split, Delete to remove a segment, then **Apply & render**; **click the picture** where something should change (or N), type, Enter (Shift+Enter = new line; drawing tools on the left), I/O for a range note, then **Send to Claude**; Check fixes: Y approves, B flips before / after; **Approve** in the top bar when the stage is right.

## The loop (don't end your turn while the user is reviewing)
1. Call `studio_wait` (job). It blocks until the user sends something, then returns each item once:
   - **notes**: id, cut time, source clip + second, the word under it, the words being said, and the paths of the frame (full quality, with their drawing) and a close-up. **Read the pictures.**
   - **edit**: the user trimmed in the Studio. The plan now has exact `in`/`out` segments and a render already started. Nothing to do unless they also left notes.
   - **approved**: a stage was approved. Move on (tell the user what's next) and stop waiting.
   - **answer**: the reply to a `studio_ask`.
   - **plan-pick** / **plan-note** (M6 Plan tab): an option picked for a beat (already saved; the storyboard redraws itself) or a note on one beat (change `plan/beatmap.json`, run `benefic plan <job>`).
2. For each note: `studio_note_update` status `claude` (the Studio shows you're on it), change `plan/cut-plan.json` (segments in play order; Studio-edited segments use `in`/`out` source seconds; word-index segments still work), run `benefic cut <job>` (add `--note "note n3: …"` so the version history says why). The Studio reloads itself when `timeline.json` changes.
3. `studio_note_update` status `fixed` with a one-line reply saying what you changed (or `wontfix` with the reason).
   Every answer ends with `STATE …` (the job's next step and open notes, from `benefic brief --short`): use it instead of opening notes.json or project.json. The full how-to-fix text comes with the first notes of a session only; after that one line.
4. Call `studio_wait` again. If it times out with nothing, call it again unless the user said they're done.

### M29: typed edits, tags + targets, final notes
- **edit-done** (`Typed edit e3 … is DONE`): the user typed a change in the Studio's Edit box (caption text, a graphic's lines, mute a cue, remove the I-O range); the Studio applied it, rendered, and the check found it in the rebuilt preview. Nothing to do: don't open gfx.json, don't re-render.
- **edit-failed** (`… FAILED its check: <why>`): the change is not in the rebuilt output (the render failed, the phrase moved after a re-cut, the text differs). Read `benefic edits <job>`, fix it at that stage (usually: re-run the render it names), then `benefic edits <job> --check`; it is done only when the check says so. Never mark it done by hand.
- Notes may carry `Tag: Colour` (route it: Colour → grade, Audio → sound, Wording → captions / graphic text, Timing → cut or beat timing) and `about B07 (graphic)` / `cap-w123 (caption)` / `S04 (sound effect)`: fix that element only.
- **FINAL NOTES** (`finalNotes`): the user pressed **Approve + these notes**; the review is already approved. Apply each note, re-render only what changed, `benefic qa <job>`, mark each fixed, then `benefic edit <job> --go`: the export runs. No new review round: if a re-rendered stage asks for approval again, approve it yourself (`benefic approve <job> <stage>`).
- The review page also shows "what's in it": hover an item on the GFX / CAPS / B-ROLL / SFX lanes for its id and text; `[` / `]` jump to the previous / next graphic, B-roll or cue (speed moved to `{` / `}`).
- The Guide's **Visuals** step: option tiles per moment (a click = the Plan tab's pick), a mini player, and a drop zone for the user's own file → `projects/<job>/assets/own/` + a `gfx.json` `inserts` entry `own-<beat>` (layout `full` covering / `split` above / `below`; "instead of the graphic" adds the beat to `skip`). It shows from the next `benefic gfx`.

### M25: the Brand page, client kits, pictures for B-roll moments
- **Brand** (`#/brand`, `#/brand/<kit>`): the profile interview one question at a time (each answer saved at once into `profile.json`, or the kit's `kit.json`), the brand kit drawn from the tokens (logo on light / dark, swatches, contrast checks, fonts in real words, sample hook / caption / lower third), client kits, and **Your B-roll** (counts, Index now, search). Tutorial 18.
- Inbox items (`guided`): `part: look` "brand: the user put client kit "x" on this job … stale: graphics …" → redo the stale stages (the kit is already on the job; `benefic brief` shows `BRAND client kit`). `part: visuals` "the user asked for picture options for B05 …" (or "old-film (archive.org) options": the Studio's Old film button, M39; also read the archive survey sheet and set better frames with `--archive-frames`) → look at the hunt's look-sheet and `benefic assets <job> --drop` any with a watermark / text / wrong subject; "the user put … on B05 … Re-run the plan stage" → `benefic plan <job>` so the stills show it (the asset is already in `plan/beatmap.json`).
- Routes: `GET /api/brand?kit=` (report + interview + kits) · `POST /api/brand/answer {id, value, kit}` · `POST /api/brand/site {url, kit}` · `GET /api/brand/fonts?q=` · `GET /api/brand/font?family=&style=` (only fonts `diskFonts()` lists) · `POST /api/brand/logo?kit=&which=dark|light&name=` (raw body, 8 MB cap) · `POST /api/brand/logo-pick {file, which, kit}` (a logo the site scan found) · `GET /api/brand/file?path=` (assets/brand, assets/kits, the B-roll sheets only) · `GET/POST /api/kits` · `GET/POST /api/job/<job>/kit {kit|null}` · `GET /api/broll` · `GET /api/broll/search?q=&job=` · `POST /api/broll/index {dirs?}` (background; the page polls `GET /api/broll`) · `GET /api/job/<job>/visuals` (B-roll moments carry `asset`, `query`, `found`) · `POST /api/job/<job>/visuals/hunt {beat, query?}` · `POST /api/job/<job>/visuals/asset {option}` or `{beat, lib}`.

Use `studio_ask` when you need a choice (e.g. two takes): options can carry an image path under the project folder (a frame, `conform/joins.jpg`). Use `studio_refresh` with a short message after a change the file watch wouldn't catch.

## Several videos at once (M21)
- The user reviews two or more videos: call `studio_wait_any` with all the job names; it returns the first job that has something (named at the top). Handle it at that job, then call `studio_wait_any` again with the same list.
- Renders from the Studio (Apply & render, a saved grade or mix) go through one queue for every job: one per video, `parallel` side by side (Renders page, default 1); a second render for the same video is refused. Command-line runs share the machine slots (`benefic locks`), so starting `benefic edit a --go` and `benefic edit b --go` (or `benefic batch a b --go`) at once is safe: the GPU is used by one model at a time, the rest waits.

## M10: fix at the right stage, QA, Check fixes, bake it in
Notes aren't only about the cut: route each fix to its stage (cut, graphic, captions, grade, sound), run `benefic qa <job>`, and mark the note fixed (with `stage` + `target`) only after the render; the user checks fixes in the **Check fixes** tour and can approve with **make it a rule**. The full procedure is in `.claude/skills/review/SKILL.md`.

## Every note becomes a rule
If a note is a preference ("leave more air", "never cut my 'so'"), fix it and rewrite the matching rule in `.claude/skills/cut/SKILL.md` or the plan `settings` defaults, and log it in `docs/01-PLANNING-PROCESS.md`.

## Fallback without MCP
The **Copy comments** button puts every note (with frame paths) and any unsaved edits (as JSON segments) on the clipboard; the user pastes it into the chat.

## Files
`projects/<job>/review/`: `notes.json`, `notes/<id>.jpg` + `-close.jpg` + `-drawing.png`, `inbox.json` (what studio_wait reads), `versions.json` (every render: when, why, kept length, verify, segments). `plan/history/`: the plan before each Studio edit.

## RUBRIC Storyboards review (M37)
A job with a RUBRIC script (or a storyboard) is also reviewable in RUBRIC Storyboards: every review render is imported
there as `<script id>-edit` (shots = the beats), and comments sync both ways with the Studio notes (on opening the job,
after each Studio render, every 20 s while the job waits at the review gate, or `benefic storyboards <job>`). Notes that
came from there carry `"from": "storyboards"`; treat them exactly like Studio notes (they reach you through studio_wait).
Fixing a note (status fixed) closes the comment there with appliedIn; the user may also close or reopen it there.
Never delete a comment in Storyboards to tidy up: a deletion only unlinks. Off for a job: `project.json "storyboardReview"`
names another id; off everywhere: `settings.json "rubricStoryboards": { "review": false }`.
