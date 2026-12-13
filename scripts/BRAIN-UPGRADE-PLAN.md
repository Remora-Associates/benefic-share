# RUBRIC Scripts upgrade plan (from the Short Form Academy brain)

## Context
- **The brain.** The Short Form Academy course is distilled into `EDITOR\BRAINS\short-form-academy\brain\` (10 files). Its rules, checklists, metrics and formats are listed in index.md, hooks.md, scripts.md, examples.md, formats-ideas.md, positioning.md, editing.md, growth.md, glossary.md and decisions.md.
- **The gap.** Today the brain only reaches RUBRIC Scripts through Claude's writing (the skill). The app itself knows nothing of it: it shows hooks, body, caption, refs, comments, A/B and stages, and that is all.
- **The aim.** The app should use the course method itself:
  - check scripts against it as you review;
  - structure the hook the way the course defines it;
  - carry the retention storyboard;
  - help you record and post;
  - close the loop with post metrics, so winners feed the next batch.
- **Benefic.** Benefic frames the app (`#/scripts`) and reads its data through `engine/lib/rubric.mjs` and `cues.mjs`, so each milestone says what Benefic gets from it.

Milestone ids are **R1–R11**, so they don't clash with Benefic's M-numbers or the brain's B-numbers. As with Benefic, each one is built only on your go.

## Ground rules for every milestone
- **No AI inside the app.** Deterministic checks run in code. Judgement items arrive pre-filled by Claude in `scripts.json`, and you tick or override them in `state.json`.
- **The brain is defaults, not law.** Order of precedence: your rules (content-plan, /tone) > brain > app defaults. Thresholds live in one editable `rules.json` that is generated from the brain, with each rule citing its section.
- **Old scripts keep working.** New fields are optional. Old `[SHOW: text "…" over …]` hooks are parsed into the new fields.
- **Tests and checks.**
  - Run against a copy of the data (`RUBRIC_SCRIPTS_DATA`).
  - `check.mjs` must still print OK.
  - Every app change is tested in the Benefic iframe too.
- **Reuse, don't duplicate.** Each milestone uses what is already there: `Store`, `findRange`/`paint`, `renderVersions`, `exportText`, `exportEditor`, and `rubric.mjs resolve()`.

---

## R0: Finish the Brain rewrite already running (operational, not app code) - DONE 2026-12-03

Checked 2026-12-11: Benefic `docs/01-PLANNING-PROCESS.md` (2026-12-03 evening) says all 61 unfilmed scripts carry a Brain
Version B + a retention board. `app/data/scripts.json` now has 66 scripts, 65 with `versions.b`; the one without
(`book-strongest-claim`) is tagged "Post 3 Dec". `BRAINS\short-form-academyoards\` holds 65 boards.

Four writer batches stopped when plan mode came on. Hot Takes is fully staged, Old Books has its files written but not checked, and both Guess Less batches stopped with their output still in generator scripts.

Steps:
1. Check whether the two `scratchpad\gen.mjs` files collided (two agents used the same name).
2. Resume each batch from its plan notes.
3. Run the last 29 scripts in 4 more batches.
4. Merge everything with `scratchpad\merge-brain.mjs` (backup first, one write), then run `check.mjs`.
5. Push the boards to Storyboards one by one.

Lessons the writers surfaced that later milestones fix:
- No outlier comp was named on any script. R6 adds outlier capture.
- A and B share one caption. R1 fixes this.
- The series line pushes first value past 4 s. R2 flags it and leaves the call to you.

## R1: Foundation fixes (small, unblocks the rest) - DONE 2026-12-03

Built: public/shared.mjs (stages, spoken(), cues(), applyOps/diffOps; /shared.js for the page), POST /api/state/patch (page + Benefic setStage), versions.b.caption + source, skill fixes. Added on request: SHOW/SAY display (cue lines in blue SHOW boxes, SAY tags), 'Across all Brain versions' note (state.noteB), Board button on the script page and Script button on Storyboards boards (inside Benefic they switch Benefic pages). Tests: scratchpad r1test (patch merge, Benefic setStage, page render, links both ways).
- **Safe saves.** Today any 409 conflict throws away your last change, and Benefic's stage moves cause them. Add `POST /api/state/patch {rev, ops:[{id, path, value}]}` that applies per-item changes onto the state on disk. `Store.flush` sends patches, and Benefic `rubric.mjs setStage` uses the patch too.
- **One shared module** `public/shared.mjs`, imported by server, check, common and Benefic, holding:
  - STAGES;
  - `spoken()`, which exists 4 times today;
  - cue parsing, the same rules as `cues.mjs parseCues`.
- **Versioned caption.** Add `versions.b.caption`, and keep `versions.b.source`, which `loadScripts` drops today.
- **Skill fixes.** Fix the broken CONTRAST path in SKILL.md step 3c, and the stale Workflow D text.
- Benefic gets: no lost stage moves, and a caption that follows the picked version (`captionText`).

## R2: Brain lint panel (deterministic, no AI) ⭐ best value first
Add a "Brain check" side panel on the script page, with each line clickable to highlight the words. It uses the existing `paint` marks in a new colour. Checks, each citing its brain section:
- **Length:** words and estimated seconds at 3.8 words/s, against your series limits (Hot Take 25–40 s) or the brain's 45–60 s.
- **Hook:**
  - 1–4 spoken lines;
  - title text 3–5 words;
  - banned openers (hooks §11);
  - a contrast word in the first 2 sentences;
  - "you" more than "I".
- **First value under 4 s:** you click "value lands here" on a word, and the app times it.
- **Re-hooks:** gaps of 5 or more sentences with no re-hook word, the "but" count, a micro re-hook every 3–4 sentences and a macro one every 20–30 s.
- **Rhythm:**
  - sentences of 20+ words;
  - 3 sentences of the same length in a row;
  - "and then";
  - the same word in back-to-back sentences;
  - a reading-grade badge.
- **Gaps:** `[PROOF…]`/`[fill in]` tokens are listed. The **To record** step warns, or blocks if set in rules.json, while any remain.
- **Cues:** at least one `[SHOW]` per body bucket, a CTA present in the last 2 lines, and the last line echoes the hook (shown side by side).

Where it lives:
- `public/lint.mjs` holds the checks;
- `rules.json` holds the thresholds;
- `check.mjs --lint` prints a summary;
- the homepage shows a lint badge on each card.

Benefic gets: the same `lint.mjs` runs in `benefic audit` beside the sfa-* warnings, so one rule set covers both.

## R3: Four-part hook cards
Each hook gets 4 fields, as hooks.md §2 asks: **spoken**, **title text**, **visual**, **audio**. It also gets:
- a **question-pop** line (hooks §1);
- an **archetype/brick** tag (hooks §4–5).

Fields come from the existing `[SHOW: text "…" over …]` when not set. Live checks:
- the title text is not the spoken line;
- no question in the text with the answer in speech;
- word limits.

Also:
- **Silent preview:** text and visual only. **Eyes-closed:** the Listen player reads the hook only. Both are the hooks §9 B checks.
- Data: `hooks[].parts {text, visual, audio, question, archetype}` (optional).

Benefic gets: `cues.mjs hookCue()` reads `parts` first, so the title text, opening visual and opening SFX come straight from the card.

## R4: Checklists and script fit (Claude pre-fills, you tick)
- Add a panel with three lists:
  - hooks §9 gates (12);
  - scripts §10 pre-flight (15);
  - positioning §4.4 script-fit (12).
- **Claude pre-fills it.** The writer (rubricscripts step 3b) writes `brainCheck: {items:{id:{pass, note}}, gaps[], disagreements[]}` into the script. This is what the writers already return, but in structured form.
- **You override it.** Your ticks go in `state.items.<id>.checks`.
- **What blocks:** fit items 1–6 failing marks the script **Rework**. A failure on items 7–12 only warns.
- **Header fields:** target emotion (dropdown), shock score 0–100 (gate at 90), and "brain vs /tone disagreements" shown as notes.
- The hand-off copy (`exportText`) includes overridden items, so Claude learns from them.

## R5: Format, structure, series and batches
- **Picker.** Choose from the 20 formats and story structures. The structure's beats appear as faint section markers in the body; you tag lines, then the app checks every beat has text. The picker also shows a Trust/Vibes badge and close-pair tips.
- **Tags.** Add pillar and series tags (hard or soft), and a batch id.
- **Batch view.** A batch of 10 shows:
  - the 3/3/4 format mix;
  - exact/close copy, with a link to the source outlier;
  - one required "iterative focus" field;
  - filters by format, series and batch.

## R6: Idea bank
- **The shortlist moves into the app.** An **Ideas** tab comes before Scripts. Each idea has:
  - topic (2–3 words);
  - seed (one line + link);
  - substance notes;
  - idea pipe (6 sources);
  - format guess.
- **Outlier score.** You enter views and the channel average; the app shows 5× / 10× / 50× labels. This fixes the "no outlier comp" gap every writer hit.
- **Priority sort,** per formats-ideas §6: time-sensitive with a 48 h timer → own winner → strongest data → most interesting.
- **"Write these" button.** It copies `/rubricscripts` with the chosen idea ids. `shortlist.md` stays in sync so the skill keeps working.

## R7: Storyboard inside the script page
- **A Board tab** reads `boards/<id>/plan.json` and `frames/NN.jpg`, served read-only through a new `/boards/` route. It shows:
  - the shot strip with timing;
  - layout, title text, versus;
  - Blender `make:` items;
  - a link to Storyboards `:5303/#<id>`.
- **Out-of-date warning.** It shows when the picked version's words differ from the plan's `say` lines, for example after you edit the script.
- **Rebuild request.** A "Rebuild board" button adds a request to the hand-off copy.
- **Editor folder.** `exportEditor` adds HANDOFF.md to the FOR EDITOR doc.
- **Blender to-do roll-up.** Every `make:` across scripts goes on one page. It is grouped, because one Marketing Metrics opener serves 3 reels.

## R8: Record mode (To record stage)
- **Teleprompter.** Shows the picked version one line at a time, cues hidden, with a 1 s hold cue and an "energy +50%" reminder (editing §1). It has keyboard and clicker paging and adjustable size and mirror.
- **Shoot-spec checklist:** 4K/24, 16:9 for split-screen, mic and clap, B-roll list from the board.
- Benefic gets: `sort` matches better, because the takes follow the shown lines. No change is needed there.

## R9: Posting kit
- **Per-platform captions** from one master caption, per growth §1:
  - IG: 7–10 hashtags;
  - TikTok: 5 or fewer;
  - YouTube: #Shorts plus the script;
  - LinkedIn: no URLs.

  Each gets a count check and a copy button.
- **CTA type** picker: 10 templates, with a warning on tag CTAs.
- **ManyChat keyword:** a uniqueness check across all scripts, plus variants.
- **Lead-magnet library:** 3–5 live magnets, picked per script. The SWIPE file is the first.
- **Cover-frame note** and a native-upload reminder.
- Benefic gets: export writes `exports/<job>-caption-<platform>.txt` instead of one caption.txt.

## R10: Performance loop ⭐ the course's core habit
- **Metrics form.** The Posted stage gets one form per post, typed in by hand (an import can come later). Fields:
  - views, shares, saves, comments, follows;
  - activations;
  - average view duration;
  - 5-second view rate.
- **Calculated from it:**
  - conversions/view (the #1 rank);
  - share rate, with the 1% and 3% lines;
  - outlier badge against a rolling baseline (5×/10×/50×);
  - hook-version results.
- **Batch review** unlocks once a batch has 10 posted:
  - winners get a brick post-mortem (format, idea, hook, structure, CTA, layout, plus a comments note);
  - the others get one "what did I do differently" question;
  - "never analyse losers" stays the default.
- **"Make follow-up"** clones a winner into Ideas, linked to its parent (juice the winner). The next batch is planned 1/3 replicate, 2/3 test.
- **Repost reminders:** +24 h story repost, and 4–6 months on 10× winners.
- **Learning feeds back:** winning archetypes and formats are summed up in the hand-off copy, so /hooks and the brain learn from your own data.
- Benefic gets: Films "Mark posted" opens the metrics form for that script.

## R11: Growth dashboard (optional, last)
- **Cadence:** posts per week against your tier (3–4 / 7 / 14) and a streak.
- **Stage banner:** focus by follower count (5K / 10K lines) and by video count (80/20 edits until about 50–100).
- **Creator list:** 20–30 accounts with "research due every 2–4 weeks".
- **Glossary tooltips** on the terms the UI uses, paraphrased (the brain is internal only).

---

## Recommended order
R0 → R1 → R2 → R3 → R4 → R7 → R10 → R5 → R6 → R9 → R8 → R11

- R2–R4 make every review better straight away and cost no data entry.
- R7 shows the boards being made now.
- R10 is the course's main loop, but it is only worth it once posts are flowing.

## Critical files
- **App** (`ROBONUGGET\robonuggets-rubric-scripts\rubric-scripts\app\`):
  - `server.mjs`: routes, `loadScripts`, `exportEditor`/`videoDoc`, new patch and boards routes;
  - `public/script.html`: `render*`, `renderVersions`, panels;
  - `public/common.js`: `Store.flush`, `exportText`, `STAGES`;
  - `public/index.html`: badges, Ideas tab, batch view;
  - `check.mjs`;
  - new `public/shared.mjs`, `public/lint.mjs`, `rules.json`.
- **Skill:** `C:\Users\User\.claude\skills\rubricscripts\SKILL.md` and `references/data.md`. New fields, and the structured `brainCheck` written by step 3b.
- **Benefic:**
  - `engine/lib/rubric.mjs`: `setStage` via patch, versioned caption, metrics;
  - `engine/lib/cues.mjs`: `hookCue` reads `parts`;
  - `benefic audit` (editorial.mjs): uses `lint.mjs`;
  - `export.mjs`: per-platform captions;
  - Studio "Mark posted".
- **Brain tools:** `short-form-academy\tools\retention-board.mjs`, which R7 reads.

## Verification, per milestone
- **Data checks:** `node check.mjs` prints OK on a copy of the data (`RUBRIC_SCRIPTS_DATA`), plus each milestone's new `check.mjs` cases.
- **In the browser:** open `http://localhost:50011/s/<id>` and the Benefic iframe `#/scripts/<id>` in headless Edge (CDP, as the Benefic tests do). Screenshot the new panel on 3 scripts: one Hot Take, one Old Books, one Guess Less.
- **R1:** two tabs plus a Benefic `setStage` saving at once; no change is lost.
- **R2:** the lint results match hand counts on the 3 B8 scripts. `benefic audit` shows the same lines.
- **R3:** an old `[SHOW]` hook converts to fields. Benefic `hookCue` gives the same title text before and after.
- **R10:** enter dummy metrics on a copied data set, then check the ratios, outlier badges and the batch-review unlock.
