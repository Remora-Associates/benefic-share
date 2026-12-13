---
name: edit
description: Benefic M13, the orchestrator ("drop and go"). Runs a whole job from inbox to the approved MP4 + DaVinci Resolve timeline, one stage at a time with PLAN.md gates, resumable, any layer skippable. Asks once at the start (style, layers, music, which stages the user approves), then loops benefic edit --go, does Claude's judgement steps with each stage's skill, and waits in the Studio for the user's approvals. Use when the user says "edit this", "edit my video", "do the whole thing", "drop and go", "make the video from inbox/<job>", "just clean cuts", "continue the edit", or names a job and says go.
---

# The whole edit (M13)

**Method brain (B7):** each stage reads its Short Form Academy sections (map + who wins: docs/SFA-BRAIN.md). In the review note, list where the brain and the style disagreed and which you followed.

The engine knows the order and the state; you bring the judgement; the user approves at the gates.
```
benefic edit <job> [setup flags]    # status: every step ✓ / → / ·, and NEXT
benefic edit <job> --go             # runs the engine steps back to back; stops when you or the user are needed
benefic edit <job> --done <step>    # you finished a judgement step
```
State: `projects/<job>/project.json` (stages) + `projects/<job>/edit.json` (the answers + your done steps). Resumable at any time from any session: just run `benefic edit <job>`. **Read the state with `benefic brief <job>`** (next step, setup changes, open notes, rules, services in ~15 lines), not the JSON files.

## 1. Ask once (one AskUserQuestion, up to 4 questions), then write the answers
Skip a question the user already answered in their message. Recommend first.
- **Style (M28: let the user SEE them first):** if the user hasn't named one, send them to the Studio's New edit page (`benefic studio`, then `#/new/<job>`): every style plays an 8 s sample on their footage, with the recommendation and Help me pick; their pick comes back through `studio_wait` ("The user picked the style X"). From the chat: `benefic styles <job>` prints the recommendation (engine draft); if you'd pick differently after reading the brief, `benefic styles <job> --recommend a,b --why "… | …"`. Mixing: `--mix captions=<style>` (see `benefic help styles`).
- **Style (names):** `benefic preset` lists them. Choices: default, a pack-* look, a style they sampled, or "make one from a reference" (then `.claude/skills/style` first).
- **Layers:**
  - full: graphics + captions + colour + SFX + music;
  - captions only (no graphics);
  - clean cut (cut + voice only);
  - or custom.
- **Music:** auto (from `inbox/<job>/music` or `assets/music`), none, or a named file.
- **Gates (what they approve themselves):** default cut, beat map, graphics, colour, sound, review. "Only the final" = `--gates review`. Fully hands-off = `--auto-approve` (still verified by measuring).

```
benefic edit <job> --preset soft-ugc --no-graphics --music none --gates cut,review
benefic edit <job> --clean-cut          # cut + audio polish only (+ export)
```
Formats: the edit's shape comes from the camera and the cut plan (9:16 / 16:9); extra deliverables of the same shape go in `--exports shorts,vertical-4k`.

**Engines (M20):** a new reel's engines come from `--engines benefic,motus:<style>` (or `--motus <style>`) > the queue (`benefic engines --use motus:ribbon-depth --next 5`) > the default (`benefic engines` shows them; the status line says where they came from). `benefic` = Benefic's own beat map → graphics → grade → sound; `motus:<style>` = that motus style draws the whole frame (its steps `motus-prep` … `motus-deliver` follow the audio; `.claude/skills/motus`). Several engines = one version each (step ids end `@<style>`). A motus-only reel skips the beat map / graphics / colour / sound stages. If the user names a motus style or "motus", ask which style before setting it. Tools switched off (`benefic engines --disable matte`) block what needs them with the fix.

**Several videos at once (M21):** `benefic batch <job> <job> --go` runs each job's loop side by side (or run `benefic edit <job> --go` in separate background shells); machine locks keep the GPU to one model at a time. Review them with `studio_wait_any` (all the job names).

## 1b. The guided Studio (M29)
A video started from New edit opens on the review page's **Guide** tab (Style → Rough cut → Hook → Look → Visuals → Preview → Export). The user steers before anything renders; the Studio writes their choices straight into the job's files (cut plan, gfx.json hook/captions/movesLevel, grade.json, sound.json) and `choices.json`. You get `guided` items through `studio_wait`: most say "nothing for you to do yet"; **build** means read `benefic brief <job>` (CHOICES = only what they changed from your picks) and run `benefic edit <job> --go` (gates: review only). Don't undo their choices; don't re-ask what the Guide already answered.
- **Hooks:** the Guide shows an engine draft until you write `plan/hooks.json` `{ "options": [{ "id": "H1", "text": "...", "angle": "contrarian | curiosity | stakes | result | question", "why": "...", "rank": 1, "open": null | { "clip", "in", "out", "cutT" } }] }`: 3-5 options, never invent a line the user didn't say when `open` is set (a lifted line must be their words).

## 1c. Brand + assets (M25)
- `benefic brief` says `BRAND not set up` → before the first edit, ask the user the brand questions **one at a time** (`benefic brand` prints the next one with its default; save each with `benefic brand answer <id> <value>`; offer the Studio Brand page for colours, fonts and logo). Never re-ask an answered one.
- A client's video: `benefic kit new <id> --name "…" --site <url>` once, then `benefic kit use <job> <id>` (that job only).
- `ASSETS` in the brief = B-roll beats with no picture: follow the beat-map skill's picture order (own library → `benefic assets` → graphic). New library clips: `benefic broll index`, then one Sonnet subagent per describe batch, all in one message, then `benefic broll describe --apply`.

## 2. The loop
1. `benefic edit <job> --go`. Long runs (intake/transcribe/cut/export take minutes): run it in the background and wait for the notification. While it runs, tell the user in one line what it is doing.
2. It stops on one of these:
   - **claude**: do it with the named skill (`.claude/skills/<skill>`), then `benefic edit <job> --done <step>`.

     | Step | What you do |
     |---|---|
     | cut-plan | edit `plan/cut-plan.json` from `cut-candidates.md` |
     | cut-check | read `cut-review.md`, `verify.md`, `joins.jpg`; re-cut if needed |
     | beatmap-write | write `plan/beatmap.json` within the style's ceilings |
     | gfx-tune | set the text in `gfx/gfx.json`; bespoke graphics → Sonnet subagents |
     | grade-look | look at `grade/looks.jpg`; the style decides; change only what a frame demands |
     | sound-check | read `sound-report.md` |
     | qa-look | read `qa-report.md`, look at the sheets, fix FAILs at their stage, then `benefic qa` again |

   - **gate**: the user approves the stage in the Studio.
     - Start it if needed (`benefic studio <job>`), then `studio_open`.
     - Tell the user in one or two lines what to look at (the step's text says).
     - Then `studio_wait`: their notes come back. Fix each at its stage (see `.claude/skills/studio` and `review`), then continue when the stage is approved.
     - The Studio's review page shows the edit's next step as a pill ("you: approve …" = the user); the Films page and the Claude drawer show it for every video.
   - **long-recording** (M27, a recording ≥ 20 min): ask the user, one question: find the best clips (`.claude/skills/clips`) or edit it as one long video (`benefic edit <job> --long-edit`, then `--go`).
   - **a paid service's estimate** (M27, the transcribe step stops with "would cost about $X"): ask the user; on a yes run `benefic edit <job> --go --yes-spend`; on a no `benefic services --off <id>` and `--go` (local, free).
   - **failed**: a command errored, or its own check said NEEDS A LOOK/FAIL. Read the stage's report, fix the cause (never the check), and `--go` again.
   - **finished**: the deliverables are in `exports/`. Tell the user the MP4 path and size and the Resolve folder, plus the export checks in one line.
3. Never skip a gate the user kept, and never approve on their behalf. Auto-approval only happens for stages they took out of the gates, and only when the stage's own checks passed (`done`).

## 3. Changing course
- **"Skip the music" / "no graphics after all":** `benefic edit <job> --no-music` (or `--no-graphics`). The stage is marked ⏭ skipped; the export leaves it out.
- **"Use another style":** `benefic edit <job> --preset X`. The `style` step re-runs `benefic preset`, the stages after the cut go stale, and the loop redoes them.
- **A note that changes the cut:** fix the plan, `benefic cut`. Everything after it goes stale and the loop walks through it again (beat map re-based, graphics, grade, sound, review).

## Model routing
- **The main session (Opus) plans and judges:**
  - the cut plan;
  - the beat map;
  - reading reports and frames;
  - talking to the user.
- **Sonnet subagents build:**
  - each bespoke graphic template (one subagent per beat, briefed with the beat, tokens and region; `check-page` gates the result);
  - style analysts (`.claude/skills/style`).
- No subagent for anything a single command does.

## Done when
`benefic edit <job>` says ✔ finished. The user approved every gate they kept. The export report says PASS. The Resolve folder exists (unless `--no-resolve`).
